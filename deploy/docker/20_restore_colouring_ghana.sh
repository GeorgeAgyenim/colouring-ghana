#!/bin/bash
# First start only: downloads the Colouring Ghana data and loads it into a new database.
# Run by the PostgreSQL image's entrypoint (as the database superuser) while the volume is still empty;
# never again after that. See the deployment guide (DEPLOY.md).
#
# Settings (environment variables):
#   APP_DB_USER, APP_DB_PASSWORD  login the web app uses; it owns all the data (required)
#   APP_DB_NAME                   database to create (default: cgdb)
#   DB_DUMP_URL                   where to download the data (a pg_dump custom-format file) (required)
#   DB_DUMP_SHA256                the file's SHA-256 checksum; the load stops if it differs (required)
#   DB_DUMP_ACCESS_KEY_ID, DB_DUMP_SECRET_ACCESS_KEY
#                                 S3-style keys for a private bucket (e.g. Cloudflare R2); leave both
#                                 unset for a link that needs no login
set -euo pipefail

: "${APP_DB_USER:?Set APP_DB_USER: the login the web app will use}"
: "${APP_DB_PASSWORD:?Set APP_DB_PASSWORD: the password for APP_DB_USER}"
: "${DB_DUMP_URL:?Set DB_DUMP_URL: where to download the Colouring Ghana data}"
: "${DB_DUMP_SHA256:?Set DB_DUMP_SHA256: the data file checksum}"
APP_DB_NAME="${APP_DB_NAME:-cgdb}"
if [ "$APP_DB_USER" = "$POSTGRES_USER" ]; then
    echo "Colouring Ghana: APP_DB_USER must not be '$POSTGRES_USER' (the superuser); choose another name" >&2
    exit 1
fi
# The data loads into a temporary database that gets its real name only at the very end, so an
# interrupted or failed load can never be mistaken for a complete one.
LOADING_DB="${APP_DB_NAME}_loading"

dump="$(mktemp -d)/cgdb.dump"
trap 'rm -rf "$(dirname "$dump")"' EXIT

echo "Colouring Ghana: downloading the data"
curl_args=(--fail --silent --show-error --location --retry 3 --output "$dump")
if [ -n "${DB_DUMP_ACCESS_KEY_ID:-}" ] || [ -n "${DB_DUMP_SECRET_ACCESS_KEY:-}" ]; then
    : "${DB_DUMP_ACCESS_KEY_ID:?Set DB_DUMP_ACCESS_KEY_ID as well as DB_DUMP_SECRET_ACCESS_KEY}"
    : "${DB_DUMP_SECRET_ACCESS_KEY:?Set DB_DUMP_SECRET_ACCESS_KEY as well as DB_DUMP_ACCESS_KEY_ID}"
    # signed S3 request (region "auto" suits Cloudflare R2); the keys go in through stdin, not the
    # command line, so they never show in the process list
    printf 'user = "%s:%s"\n' "$DB_DUMP_ACCESS_KEY_ID" "$DB_DUMP_SECRET_ACCESS_KEY" \
        | curl "${curl_args[@]}" --aws-sigv4 "aws:amz:${DB_DUMP_REGION:-auto}:s3" --config - "$DB_DUMP_URL"
else
    curl "${curl_args[@]}" "$DB_DUMP_URL"
fi

actual="$(sha256sum "$dump" | cut -d' ' -f1)"
if [ "$actual" != "${DB_DUMP_SHA256,,}" ]; then
    echo "Colouring Ghana: the downloaded file's checksum is $actual, not DB_DUMP_SHA256; stopping" >&2
    exit 1
fi

export PGUSER="$POSTGRES_USER"
psql_super=(psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet)

echo "Colouring Ghana: creating login '$APP_DB_USER' and database '$APP_DB_NAME'"
# The values come from the environment inside psql (\getenv), not the command line, so the password
# never shows in the process list; a failing statement is not logged, so it never reaches the logs.
LOADING_DB="$LOADING_DB" "${psql_super[@]}" --dbname=postgres <<'SQL'
\getenv user APP_DB_USER
\getenv pw APP_DB_PASSWORD
\getenv db LOADING_DB
SET log_min_error_statement = 'panic';
-- md5, not the default SCRAM: the app's map-tile renderer (mapnik) bundles an old database client
-- that cannot log in with SCRAM ("authentication method 10 not supported"), so tiles would fail.
SET password_encryption = 'md5';
CREATE ROLE :"user" LOGIN PASSWORD :'pw';
CREATE DATABASE :"db" OWNER :"user" TEMPLATE template0 ENCODING 'UTF8' LOCALE 'en_US.utf8';
SQL

# Extensions need the superuser; everything else is created by the app's login, so it owns it.
"${psql_super[@]}" --dbname="$LOADING_DB" <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
SQL

# The dump's own extension entries are left out (made above). PostGIS's spatial_ref_sys belongs to
# the extension, so any rows the dump holds for it are loaded by the superuser.
list="$(dirname "$dump")/list"
superuser_list="$(dirname "$dump")/superuser_list"
pg_restore -l "$dump" | grep -v -E ' EXTENSION | SCHEMA - public | TABLE DATA public spatial_ref_sys ' > "$list"
pg_restore -l "$dump" | grep -E ' TABLE DATA public spatial_ref_sys ' > "$superuser_list" || true

echo "Colouring Ghana: loading the data (this takes a minute)"
pg_restore --dbname="$LOADING_DB" --no-owner --role="$APP_DB_USER" \
    --exit-on-error --use-list="$list" "$dump"
if [ -s "$superuser_list" ]; then
    pg_restore --dbname="$LOADING_DB" --no-owner --exit-on-error --use-list="$superuser_list" "$dump"
fi

"${psql_super[@]}" --dbname="$LOADING_DB" -c 'ANALYZE;'
# the last step: only a complete load gets the name the app uses
"${psql_super[@]}" --dbname=postgres -v from="$LOADING_DB" -v to="$APP_DB_NAME" <<'SQL'
ALTER DATABASE :"from" RENAME TO :"to";
SQL
echo "Colouring Ghana: database '$APP_DB_NAME' is ready"
