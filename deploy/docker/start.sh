#!/bin/bash
# Starts Colouring Ghana in one container: the PostgreSQL/PostGIS database, then the web app.
# The container's main process. Settings: see the deployment guide (DEPLOY.md).
#
# - The database is started through the PostgreSQL image's own entrypoint, which on the first start
#   (empty volume) runs 20_restore_colouring_ghana.sh to download and load the data.
# - On every start, colouring-ghana-migrate then applies any database migrations the data has not had
#   yet (see migrations/README.md); if one fails, the app is not started.
# - The database listens on 127.0.0.1 only: nothing outside this container can reach it.
# - If either the database or the app stops, the other is stopped too and the container exits with an
#   error, so the platform restarts it.
# - On SIGTERM (a redeploy or `docker stop`) the app stops first, then the database shuts down cleanly.
set -euo pipefail

say() { echo "Colouring Ghana: $*"; }

for name in POSTGRES_PASSWORD APP_DB_USER APP_DB_PASSWORD APP_COOKIE_SECRET; do
    if [ -z "${!name:-}" ]; then
        say "the setting $name is missing; see the deployment guide (DEPLOY.md)" >&2
        exit 1
    fi
done
APP_DB_NAME="${APP_DB_NAME:-cgdb}"

mkdir -p "$TILECACHE_PATH"
chown app "$TILECACHE_PATH"

app_pid=""
db_pid=""
db_ready=""

stop_all() {
    if [ -n "$app_pid" ] && kill -0 "$app_pid" 2>/dev/null; then
        say "stopping the app"
        kill -TERM "$app_pid" 2>/dev/null || true
        wait "$app_pid" 2>/dev/null || true
    fi
    if [ -n "$db_pid" ] && kill -0 "$db_pid" 2>/dev/null; then
        say "stopping the database"
        if [ -z "$db_ready" ]; then
            # still in first-start setup: the PostgreSQL entrypoint is a shell waiting on the data load,
            # so interrupt every process in the container (the load never gets its final name, and
            # the next start reports that)
            kill -INT -1 2>/dev/null || true
        else
            # SIGINT = PostgreSQL's "fast" shutdown: ends sessions and writes everything to disk
            kill -INT "$db_pid" 2>/dev/null || true
        fi
        wait "$db_pid" 2>/dev/null || true
    fi
}
on_signal() {
    trap - TERM INT
    stop_all
    exit 0
}
trap on_signal TERM INT

say "starting the database"
docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 &
db_pid=$!

# The server answers on 127.0.0.1 only once first-start setup has finished (setup uses a socket).
until pg_isready -q -h 127.0.0.1 -p 5432 -U postgres; do
    if ! kill -0 "$db_pid" 2>/dev/null; then
        wait "$db_pid" || true
        say "the database did not start; see the messages above" >&2
        exit 1
    fi
    sleep 1
done

db_ready=1

if ! has_db="$(gosu postgres psql --no-psqlrc -h /var/run/postgresql -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '${APP_DB_NAME//\'/\'\'}'")"; then
    say "could not check the database; see the messages above" >&2
    stop_all
    exit 1
fi
if [ "$has_db" != "1" ]; then
    cat >&2 <<MSG
Colouring Ghana: the database '$APP_DB_NAME' does not exist.
  The first start set up the volume but did not finish loading the data (the reason is in the logs of
  that first start), and setup never runs twice on the same volume. To try again: fix the cause, delete
  the volume (on Railway: delete the service's volume and add a new one at /data), and redeploy.
MSG
    stop_all
    exit 1
fi

# New code may need new database columns, so the app starts only once every migration has been applied.
# Run in the background and waited for, so a redeploy's SIGTERM is handled at once.
say "checking for new database migrations"
APP_DB_NAME="$APP_DB_NAME" colouring-ghana-migrate &
migrate_pid=$!
if ! wait "$migrate_pid"; then
    cat >&2 <<MSG
Colouring Ghana: the database migrations did not finish, so the app was not started.
  The logs above say which step failed and what was kept. Fix the cause and deploy again, or redeploy
  the previous version of the code.
MSG
    stop_all
    exit 1
fi

say "starting the app on port 3000"
cd /app
# the app gets only the settings it needs: not the superuser or download credentials
env -u POSTGRES_PASSWORD -u DB_DUMP_ACCESS_KEY_ID -u DB_DUMP_SECRET_ACCESS_KEY \
    PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE="$APP_DB_NAME" \
    PGUSER="$APP_DB_USER" PGPASSWORD="$APP_DB_PASSWORD" \
    gosu app node build/server.js &
app_pid=$!

# Whichever stops first, stop the other and report it.
set +e
wait -n "$app_pid" "$db_pid"
status=$?
set -e
if kill -0 "$app_pid" 2>/dev/null; then
    say "the database stopped unexpectedly (exit $status)" >&2
else
    say "the app stopped unexpectedly (exit $status)" >&2
fi
stop_all
exit 1
