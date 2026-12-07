#!/bin/bash
# Tests, in Docker, that the deployment image applies database migrations on start (colouring-ghana-migrate).
# Builds the image, then starts it again and again on one test volume, checking each time:
#   0. the data file is not the one the baseline list describes: the start stops, nothing recorded
#   1. first start with the right file: the migrations already in the data are recorded as baseline,
#      every other migration file runs, and the app serves a building
#   2. restart: nothing runs again
#   3. new migrations arrive (one out of number order, one with its own BEGIN/COMMIT): each runs once,
#      as the app's login, after a backup; a colouring-core migration and a Colouring Ghana one named by
#      date and time (migrations/README.md) arrive together: colouring-core's runs first
#   4. a broken migration: the app does not start and the database is left as it was; once it is
#      removed, the next start works
#   5. an applied migration file is edited: reported, not run again
#
# Usage: deploy/docker/test-migrations.sh <data file> [build folder]
#   <data file>     a pg_dump custom-format file like the one DB_DUMP_URL points at
#   [build folder]  what to build the image from (default: this repo); e.g. a checkout with another
#                   branch merged in, to test the migrations that branch brings
# Needs Docker. Leaves nothing behind: the test container, volume and image are removed at the end.
set -euo pipefail

dump="$(realpath "${1:?Usage: $0 <data file> [build folder]}")"
context="$(realpath "${2:-$(dirname "$0")/../..}")"

tag="colouring-ghana-migrate-test:$$"
volume="colouring-ghana-migrate-test-$$"
container="colouring-ghana-migrate-test-$$"
work="$(mktemp -d)"
app_user=cgapp
failures=0

cleanup() {
    docker rm -f "$container" >/dev/null 2>&1 || true
    docker volume rm "$volume" >/dev/null 2>&1 || true
    docker image rm "$tag" >/dev/null 2>&1 || true
    rm -rf "$work"
}
trap cleanup EXIT

pass() { echo "  ok: $*"; }
fail() { echo "  FAIL: $*"; failures=$((failures + 1)); }
check() { # check <description> <expected> <actual>
    if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (expected '$2', got '$3')"; fi
}

random() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9'; }
pg_password="$(random)"
app_password="$(random)"
cookie_secret="$(random)"
dump_sha="$(sha256sum "$dump" | cut -d' ' -f1)"

# start [extra docker run arguments]: runs the image on the test volume; returns once the app is serving
# (0) or the container has stopped (1)
start() {
    docker rm -f "$container" >/dev/null 2>&1 || true
    docker run -d --name "$container" -v "$volume:/data" -v "$dump:/dump/cgdb.dump:ro" \
        -e POSTGRES_PASSWORD="$pg_password" -e APP_DB_USER="$app_user" -e APP_DB_PASSWORD="$app_password" \
        -e APP_COOKIE_SECRET="$cookie_secret" -e DB_DUMP_URL=file:///dump/cgdb.dump -e DB_DUMP_SHA256="$dump_sha" \
        "$@" "$tag" >/dev/null
    for _ in $(seq 1 300); do
        if [ "$(docker inspect -f '{{.State.Running}}' "$container")" != "true" ]; then
            return 1
        fi
        if docker exec "$container" curl -fsS -o /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
            return 0
        fi
        sleep 1
    done
    echo "  the app did not start within 5 minutes"
    return 1
}
stop() { docker stop -t 30 "$container" >/dev/null; }
logs() { docker logs "$container" 2>&1; }
check_log() { # check_log <description> <text the logs must hold>
    if grep -qF -- "$2" <<<"$(logs)"; then pass "$1"; else fail "$1 (no '$2' in the logs)"; fi
}
sql() { docker exec "$container" gosu postgres psql --no-psqlrc -tA -d cgdb -c "$1"; }
column_exists() { # the name goes in as a psql variable, never pasted into the SQL
    docker exec -i "$container" gosu postgres psql --no-psqlrc -tA -d cgdb -v col="$1" \
        <<<"SELECT count(*) FROM information_schema.columns WHERE table_name = 'buildings' AND column_name = :'col';"
}

# migrations: the image's own files, and a copy to which test migrations are added (mounted over them)
baseline_list="$context/deploy/docker/migrations-in-first-dump.txt"
expected_baseline="$(grep -cvE '^(#|$)' "$baseline_list")"
expected_ran=0
for path in "$context"/migrations/*.up.sql; do
    grep -qxF "$(basename "$path")" "$baseline_list" || expected_ran=$((expected_ran + 1))
done
mkdir "$work/migrations"
cp "$context"/migrations/*.up.sql "$work/migrations/"
mount_migrations=(-v "$work/migrations:/migrations:ro")

echo "Building the image from $context"
docker build -q -t "$tag" "$context" >/dev/null

echo "0. Data file differs from the one the baseline list describes"
sed 's/^# Data file SHA-256: .*/# Data file SHA-256: '"$(printf '0%.0s' $(seq 64))"'/' "$baseline_list" > "$work/other-list.txt"
if start -v "$work/other-list.txt:/usr/local/share/colouring-ghana/migrations-in-first-dump.txt:ro"; then
    fail "the app started"; stop
else
    pass "the app did not start"
fi
check_log "the logs say why" 'this database has no record of its migrations'

echo "1. First start with the right data file"
if start; then pass "the app started"; else fail "the app did not start"; logs | tail -40; exit 1; fi
check "migrations recorded as already in the data" "$expected_baseline" "$(sql "SELECT count(*) FROM schema_migrations WHERE how = 'baseline'")"
check "migrations run (files not in the baseline list)" "$expected_ran" "$(sql "SELECT count(*) FROM schema_migrations WHERE how = 'ran'")"
check "schema_migrations is owned by the app's login" "$app_user" "$(sql "SELECT tableowner FROM pg_tables WHERE tablename = 'schema_migrations'")"
logs | grep -E 'Colouring Ghana: (started recording|[0-9]+ new migration|applied|no new)' | sed 's/^/    /'
building="$(sql "SELECT building_id FROM buildings ORDER BY building_id LIMIT 1")"
if docker exec "$container" curl -fsS -o /dev/null "http://127.0.0.1:3000/api/buildings/$building.json"; then
    pass "the app serves building $building (its query reads every building column the code expects)"
else
    fail "the app could not serve building $building"
fi
stop

echo "2. Restart: nothing runs again"
backups_before="$(docker run --rm -v "$volume:/data" --entrypoint sh "$tag" -c 'ls /data/backups | wc -l')"
start || fail "the app did not start"
check_log "reports no new migrations" 'Colouring Ghana: no new migrations'
check "migration records unchanged" "$((expected_baseline + expected_ran))" "$(sql "SELECT count(*) FROM schema_migrations")"
stop
check "no backup made when nothing runs" "$backups_before" \
    "$(docker run --rm -v "$volume:/data" --entrypoint sh "$tag" -c 'ls /data/backups | wc -l')"

echo "3. New migrations arrive"
echo "ALTER TABLE buildings ADD COLUMN migrate_test_late integer;" > "$work/migrations/900.test-late.up.sql"
printf 'BEGIN;\nALTER TABLE buildings ADD COLUMN migrate_test_own_tx integer;\nCREATE TABLE migrate_test_table (id integer);\nCOMMIT;\n' \
    > "$work/migrations/950.test-own-transaction.up.sql"
start "${mount_migrations[@]}" || fail "the app did not start"
check "the new migrations ran" "2" "$(sql "SELECT count(*) FROM schema_migrations WHERE filename LIKE '9%test%' AND how = 'ran'")"
check "first new migration's column exists" "1" "$(column_exists migrate_test_late)"
check "own-transaction migration's column exists" "1" "$(column_exists migrate_test_own_tx)"
check "a table made by a migration is owned by the app's login" "$app_user" "$(sql "SELECT tableowner FROM pg_tables WHERE tablename = 'migrate_test_table'")"
check "a backup was saved first" "$((backups_before + 1))" "$(docker exec "$container" sh -c 'ls /data/backups/before-migrations-*.dump | wc -l')"
stop
# 800 sorts before migrations already applied: it still runs, as it is not recorded
echo "ALTER TABLE buildings ADD COLUMN migrate_test_out_of_order integer;" > "$work/migrations/800.test-out-of-order.up.sql"
start "${mount_migrations[@]}" || fail "the app did not start"
check "a migration numbered below applied ones still runs" "1" "$(column_exists migrate_test_out_of_order)"
check "only that one ran" "1" "$(logs | grep -c 'Colouring Ghana: applying')"
stop
# The next colouring-core migration (three digits) and a Colouring Ghana one named by date and time, which
# depends on it, arrive together. Name order runs colouring-core's first, so the date-named one succeeds.
echo "ALTER TABLE buildings ADD COLUMN migrate_test_upstream_next integer;" > "$work/migrations/069.test-upstream-next.up.sql"
echo "ALTER TABLE buildings RENAME COLUMN migrate_test_upstream_next TO migrate_test_ghana_dated;" \
    > "$work/migrations/202612071430.test-ghana-dated.up.sql"
start "${mount_migrations[@]}" || fail "the app did not start"
check "a date-named migration runs after a colouring-core one that arrives with it" "1" "$(column_exists migrate_test_ghana_dated)"
check "both ran" "2" "$(logs | grep -c 'Colouring Ghana: applying')"
stop

echo "4. A broken migration"
printf 'ALTER TABLE buildings ADD COLUMN migrate_test_broken integer;\nSELECT 1/0;\n' > "$work/migrations/990.test-broken.up.sql"
if start "${mount_migrations[@]}"; then fail "the app started despite a broken migration"; stop; else pass "the app did not start"; fi
check "the container exited with an error" "1" "$(docker inspect -f '{{.State.ExitCode}}' "$container")"
check_log "the logs name the failed migration" 'migration 990.test-broken.up.sql failed'
rm "$work/migrations/990.test-broken.up.sql"
start "${mount_migrations[@]}" || fail "the app did not start once the broken migration was removed"
check "the broken migration left no column" "0" "$(column_exists migrate_test_broken)"
check "the broken migration was not recorded" "0" "$(sql "SELECT count(*) FROM schema_migrations WHERE filename = '990.test-broken.up.sql'")"
stop

echo "5. An applied migration file is edited"
echo "-- edited after it was applied" >> "$work/migrations/900.test-late.up.sql"
start "${mount_migrations[@]}" || fail "the app did not start"
check_log "the change is reported" 'warning: 900.test-late.up.sql has changed'
check_log "it is not run again" 'Colouring Ghana: no new migrations'
stop

if [ "$failures" -eq 0 ]; then
    echo "All checks passed."
else
    echo "$failures check(s) failed."
    exit 1
fi
