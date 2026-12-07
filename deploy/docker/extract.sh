#!/bin/bash
# colouring-ghana-extract: makes an open data extract of the live data, if the data changed since the
# newest extract, and lists it on the site's Downloads page. start.sh runs it once after the app starts
# and then every day at 03:00 UTC; it can also be run by hand inside the container
# (`railway ssh -- colouring-ghana-extract`, add `--force` to make one even if nothing changed).
# See ADR-0044 and the deployment guide (DEPLOY.md).
#
# - The generator is maintenance/extract_data/extract_data.py, the same script used outside the
#   container. It writes the zip into EXTRACTS_DIRECTORY (on the volume), where the app serves it,
#   and adds its row to bulk_extracts.
# - It runs as the app's system account and database login: the files belong to the app, and the
#   login already owns the data it reads.
# - One run at a time: a second run started while one is going says so and makes nothing.
#
# Settings (environment variables, the container's own):
#   APP_DB_USER, APP_DB_PASSWORD  the app's database login (required)
#   APP_DB_NAME                   the database (default: cgdb)
#   EXTRACTS_DIRECTORY            where extracts are kept (set in the image: /data/extracts)
#
# Exit status: 0 when an extract was made or nothing changed, otherwise the generator's (the logs say why).
set -euo pipefail

say() { echo "Colouring Ghana: $*"; }

: "${APP_DB_USER:?Set APP_DB_USER: the database login of the app}"
: "${APP_DB_PASSWORD:?Set APP_DB_PASSWORD: the password for APP_DB_USER}"
: "${EXTRACTS_DIRECTORY:?Set EXTRACTS_DIRECTORY: where data extracts are kept}"

mkdir -p "$EXTRACTS_DIRECTORY"
chown app "$EXTRACTS_DIRECTORY"

# A hidden file, so the app never serves it. The generator inherits descriptor 9 through the exec below,
# so the lock is held until it ends.
exec 9> "$EXTRACTS_DIRECTORY/.extract.lock"
if ! flock --nonblock 9; then
    say "a data extract is already being made; not starting another"
    exit 0
fi

say "making a data extract if the data changed"
# The login goes in through the environment, never the command line, so the password does not show in the
# process list; the generator does not get the other secrets.
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE="${APP_DB_NAME:-cgdb}" PGUSER="$APP_DB_USER" \
    PGPASSWORD="$APP_DB_PASSWORD" HOME=/app
exec env -u POSTGRES_PASSWORD -u APP_DB_PASSWORD -u APP_COOKIE_SECRET \
    -u DB_DUMP_ACCESS_KEY_ID -u DB_DUMP_SECRET_ACCESS_KEY \
    gosu app python3 /opt/colouring-ghana/extract_data/extract_data.py "$@"
