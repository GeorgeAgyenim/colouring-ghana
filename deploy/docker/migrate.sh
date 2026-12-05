#!/bin/bash
# colouring-ghana-migrate: applies the database migrations (migrations/*.up.sql) that the database has
# not had yet. start.sh runs it on every container start, before the app; it can also be run by hand
# inside the container (`railway ssh -- colouring-ghana-migrate`). See migrations/README.md, "How
# deployments apply migrations", and ADR-0038.
#
# - Which migrations a database has had is recorded in its table public.schema_migrations: one row
#   per file, with the file's SHA-256 checksum and whether it was run here ('ran') or was already in
#   the data the database was loaded from ('baseline').
# - A database without that table yet must have been loaded from the data file named at the top of
#   migrations-in-first-dump.txt (DB_DUMP_SHA256 says which file it was): the table is created and the
#   files in that list are recorded as 'baseline', not run. Any other data file stops the start.
# - A migration runs only if its file name is not recorded. Files run in the order of their names
#   without ".up.sql", so a file's follow-on part (059.x-1) runs after its first part (059.x).
# - Each migration and the row recording it are one transaction: if the migration fails, the database
#   is left as it was and nothing is recorded. (A file with its own COMMIT is atomic only up to that
#   COMMIT; see migrations/README.md.)
# - Before running any migration, the whole database is saved to /data/backups (the newest 3 are
#   kept), in case a migration succeeds but changes data wrongly.
# - Migrations run as the app's login (APP_DB_USER), so it owns what they create, as it owns the rest.
# - A recorded file whose contents have changed since is reported, never run again.
#
# Settings (environment variables, the container's own):
#   APP_DB_USER     the app's login, which owns the data (required)
#   APP_DB_NAME     the database (default: cgdb)
#   DB_DUMP_SHA256  checksum of the data file the database was loaded from (needed only the first time)
#
# Exit status: 0 when the database is up to date, 1 when something failed (the logs say what).
set -euo pipefail

say() { echo "Colouring Ghana: $*"; }

: "${APP_DB_USER:?Set APP_DB_USER: the login that owns the data}"
APP_DB_NAME="${APP_DB_NAME:-cgdb}"
MIGRATIONS_DIR=/migrations
BASELINE_LIST=/usr/local/share/colouring-ghana/migrations-in-first-dump.txt
BACKUP_DIR=/data/backups
BACKUPS_KEPT=3

# The database superuser logs in over the socket as the matching system account, so run as that account.
if [ "$(id -u)" = 0 ]; then
    mkdir -p "$BACKUP_DIR"
    chown postgres:postgres "$BACKUP_DIR"
    chmod 700 "$BACKUP_DIR"
    exec gosu postgres "$0" "$@"
fi

export PGHOST=/var/run/postgresql PGUSER=postgres PGDATABASE="$APP_DB_NAME"
unset PGPASSWORD PGOPTIONS
# Values reach SQL only as psql variables (:'name', :"name"), which psql quotes; never by pasting text.
# Their names start with migrate_ so they cannot clash with anything a migration file says.
psql_run=(psql --no-psqlrc --quiet -v ON_ERROR_STOP=1 -v migrate_app_user="$APP_DB_USER")
sha256_of() { sha256sum "$1" | cut -d' ' -f1; }

# migration files in run order: sorted by name without ".up.sql", byte order
mapfile -t files < <(
    for path in "$MIGRATIONS_DIR"/*.up.sql; do
        [ -f "$path" ] || continue
        name="$(basename "$path")"
        printf '%s\t%s\n' "${name%.up.sql}" "$name"
    done | LC_ALL=C sort | cut -f2
)
if [ "${#files[@]}" -eq 0 ]; then
    say "no migration files in $MIGRATIONS_DIR; the image is incomplete" >&2
    exit 1
fi
declare -A file_sum=()
for name in "${files[@]}"; do
    file_sum["$name"]="$(sha256_of "$MIGRATIONS_DIR/$name")"
done

has_table="$("${psql_run[@]}" -tA <<'SQL'
SELECT to_regclass('public.schema_migrations') IS NOT NULL;
SQL
)"

if [ "$has_table" != "t" ]; then
    list_dump_sha="$(sed -n 's/^# Data file SHA-256: *\([0-9a-f]\{64\}\).*/\1/p' "$BASELINE_LIST")"
    if [ -z "$list_dump_sha" ] || [ "${DB_DUMP_SHA256:-}" = "" ] || [ "${DB_DUMP_SHA256,,}" != "$list_dump_sha" ]; then
        cat >&2 <<MSG
Colouring Ghana: this database has no record of its migrations (no schema_migrations table), and it
  was not loaded from the data file that migrations-in-first-dump.txt describes (DB_DUMP_SHA256 is
  '${DB_DUMP_SHA256:-unset}'), so which migrations it already has is unknown. Nothing was changed.
  Use a data file exported from a database that has schema_migrations, or give the data file its
  own list of the migrations it holds.
MSG
        exit 1
    fi
    # one line per listed migration: name, tab, checksum of the file if this image has it
    baseline=""
    while IFS= read -r name; do
        case "$name" in ''|'#'*) continue ;; esac
        baseline+="$name"$'\t'"${file_sum[$name]:-}"$'\n'
    done < "$BASELINE_LIST"
    "${psql_run[@]}" --single-transaction -v migrate_baseline="$baseline" -f - <<'SQL'
SET ROLE :"migrate_app_user";
CREATE TABLE public.schema_migrations (
    filename   text PRIMARY KEY,
    sha256     text,
    applied_at timestamptz NOT NULL DEFAULT now(),
    how        text NOT NULL CHECK (how IN ('ran', 'baseline'))
);
COMMENT ON TABLE public.schema_migrations IS
    'Migrations (migrations/*.up.sql) this database has had. Written by colouring-ghana-migrate; see migrations/README.md.';
INSERT INTO public.schema_migrations (filename, sha256, how)
SELECT split_part(line, E'\t', 1), nullif(split_part(line, E'\t', 2), ''), 'baseline'
FROM unnest(string_to_array(:'migrate_baseline', E'\n')) AS line
WHERE line <> '';
SQL
    say "started recording migrations: $(grep -cvE '^(#|$)' "$BASELINE_LIST") already in the loaded data"
fi

# read in full first, so a failed read stops here instead of making every file look new
recorded_rows="$("${psql_run[@]}" -tA -F $'\t' <<'SQL'
SELECT filename, coalesce(sha256, '') FROM public.schema_migrations;
SQL
)"
declare -A recorded=()
while IFS=$'\t' read -r name sum; do
    [ -n "$name" ] && recorded["$name"]="$sum"
done <<< "$recorded_rows"

pending=()
for name in "${files[@]}"; do
    if [ -n "${recorded[$name]+set}" ]; then
        if [ -n "${recorded[$name]}" ] && [ "${recorded[$name]}" != "${file_sum[$name]}" ]; then
            say "warning: $name has changed since it was applied; it is not run again (put changes in a new migration)" >&2
        fi
    else
        pending+=("$name")
    fi
done

if [ "${#pending[@]}" -eq 0 ]; then
    say "no new migrations"
    exit 0
fi

say "${#pending[@]} new migration(s): ${pending[*]}"

backup="$BACKUP_DIR/before-migrations-$(date -u +%Y%m%dT%H%M%SZ).dump"
say "saving the database to $backup first"
trap 'rm -f "$backup.partial"' EXIT
pg_dump --format=custom --file="$backup.partial" "$APP_DB_NAME"
mv "$backup.partial" "$backup"
# keep the newest few
ls -1t "$BACKUP_DIR"/before-migrations-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f --

for name in "${pending[@]}"; do
    say "applying $name"
    # The record comes first, so a file that has its own BEGIN ... COMMIT commits it together with
    # its changes (psql warns that a transaction is already in progress; that is expected).
    if ! { printf '%s\n' \
            'SET ROLE :"migrate_app_user";' \
            "INSERT INTO public.schema_migrations (filename, sha256, how) VALUES (:'migrate_name', :'migrate_sum', 'ran');"
           cat "$MIGRATIONS_DIR/$name"
           printf '\n'
         } | "${psql_run[@]}" --single-transaction \
                 -v migrate_name="$name" -v migrate_sum="${file_sum[$name]}" -f -; then
        say "migration $name failed (the reason is above); it was rolled back and nothing after it ran" >&2
        exit 1
    fi
    say "applied $name"
done

say "database is up to date (${#pending[@]} migration(s) applied)"
