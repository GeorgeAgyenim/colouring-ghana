# Database setup

Initial setup, on first connection (replacing hostname, username, port, dbname as required):

```bash
$ psql "host={hostname} user={username} port={port} sslmode=require dbname=postgres"
> create database colouringlondon;
> \c colouringlondon
> create extension postgis;
> create extension pgcrypto;
> create extension pg_trgm;
> \q
```

To run all up migrations:

```bash
$ ls ./*.up.sql 2>/dev/null | while read -r migration; do psql < $migration; done;
```

Or all down migrations in reverse order:

```bash
$ ls -r ./*.down.sql 2>/dev/null | while read -r migration; do psql < $migration; done;
```

Create an app user:

```sql
-- role for server-side of front end (HTTP POST)
CREATE ROLE appusername WITH LOGIN;
-- create/update, authenticate and authorise users
GRANT SELECT, UPDATE, INSERT, DELETE ON TABLE users, user_sessions TO appusername;
-- join users against categories and access levels
GRANT SELECT ON TABLE user_access_levels, user_categories TO appusername;
-- read/write building data
GRANT SELECT, UPDATE ON TABLE buildings TO appusername;
GRANT SELECT, INSERT, DELETE ON TABLE building_user_likes TO appusername;
GRANT SELECT ON TABLE building_properties TO appusername;
-- read geometry data
GRANT SELECT ON TABLE geometries TO appusername;
-- read/append to logs
GRANT SELECT, INSERT ON TABLE logs to appusername;
-- use id sequences
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public to appusername;
-- use postgis/pgcrypto functions
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO appusername;
-- read map search locations, and write name/gps rows synced on building edit
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE search_locations to appusername;
-- read GeoNames place gazetteer for town search/autofill
GRANT SELECT ON TABLE reference_tables.places TO appusername;
-- add/save user building attribute verification
GRANT SELECT, INSERT, DELETE ON TABLE building_verification TO appusername;
```

Set or update passwords:

```bash
psql -c "ALTER USER appusername WITH PASSWORD 'longsecurerandompassword';"
```

## File naming syntax

Initial up and down migrations as `###.name.up.sql` file number should be sequential
and incremental to last migrations file number is same for up/down.

If adjusting a prior migration syntax is:

    ###.name.up.sql

Syntax for adding to existing migration:

    0##.filename-extension-#.up.sql

### Colouring Ghana's own migrations: date and time names

The three-digit numbers above belong to colouring-core, the project Colouring Ghana is copied from. A new
migration written for Colouring Ghana is named by the date and time it was written, in UTC, as 12 digits
(year, month, day, hour, minute):

    YYYYMMDDHHMM.name.up.sql      e.g. 202612071430.add_roof_material.up.sql
    YYYYMMDDHHMM.name.down.sql

- Migrations run in the order of their names, so these run after every colouring-core migration (until
  colouring-core passes number 202; it is at 060) and in the order they were written.
- Two branches can each add a migration without agreeing numbers, and a merge from colouring-core cannot
  take a name Colouring Ghana already uses.
- Never rename a migration once a database has run it: the deployment records migrations by file name, so it
  would see a renamed file as new and run it again. Colouring Ghana's migrations from before this rule
  (061 to 068) keep their numbers.
- Write each migration so that it still works if a later colouring-core migration runs before it. A new
  database runs every colouring-core migration first; a deployed one runs them in the order they arrive.


## Derived tables

`search_locations` (the map search index) is derived data: `etl/load_search_locations.sh`
empties and rebuilds it from `reference_tables.places` and `buildings`. After a migration that
changes it (063, 064), rebuild it. After the down migration of 064, rebuild it with the code
version that matches, since 064's rebuild stores town names without their region.
Migration 064 adds a unique index on `(building_id, search_class)`; it first deletes any
duplicate name/GPS rows, keeping the newest of each.


## How deployments apply migrations

The deployment image (`Dockerfile`) applies new migrations by itself. On every start, before the app
starts, `deploy/docker/migrate.sh` (installed in the image as `colouring-ghana-migrate`):

- reads which migrations the database has had from its table `schema_migrations` (one row per file:
  name, SHA-256 checksum of the file, when, and `ran` or `baseline`)
- runs every top-level `*.up.sql` here that is not recorded (`unreleased/` is never run), in the
  order of their names without `.up.sql` (so `059.x` before `059.x-1`), each together with the row
  recording it in one transaction
- saves the whole database to `/data/backups` first, when anything is to run (the newest 3 are kept).
  These copies hold everything, contributor accounts included; only the database's system account
  can read the folder
- runs them as the app's database login, so that login owns what they create
- stops the start if a migration fails: that migration changes nothing, and the app does not start
- reports, and does not run again, a recorded file whose contents have changed

A database without `schema_migrations` must have been loaded from the data file of 2026-12-01
(`DB_DUMP_SHA256` says so); the first run records the migrations already in that data, listed in
`deploy/docker/migrations-in-first-dump.txt`, without running them. With any other data file the start
stops, since which migrations it holds is unknown.

When writing a migration that a deployment will apply:

- Add a new file; never change one that has been applied (put the change in a new migration).
- Wrap it in one `BEGIN; … COMMIT;` at most, with nothing after the `COMMIT`, or leave transaction
  control out. The runner already runs each file in a transaction.
- It runs as the app's login, not as the superuser: `CREATE EXTENSION` belongs in
  `deploy/docker/20_restore_colouring_ghana.sh`.
- Steps outside SQL (such as rebuilding `search_locations`, see "Derived tables") are not run for you.

To run it by hand inside the deployed container: `railway ssh -- colouring-ghana-migrate`.
To test it in Docker: `deploy/docker/test-migrations.sh <data file> [build folder]`.
