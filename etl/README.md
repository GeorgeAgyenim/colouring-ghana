# Extract, transform and load

ETL (extract, transform and load) scripts fetch data from outside sources, reshape it, and load it into the
Colouring Ghana database. This folder holds the scripts that build Colouring Ghana's map search. It also holds
scripts inherited from [colouring-core](https://github.com/colouring-cities/colouring-core), written for
Colouring London's data; Colouring Ghana does not use those (see the last section).

# Contents

- [Before you start](#before-you-start)
- [Building outlines](#building-outlines)
- [Map search](#map-search)
- [The database package](#the-database-package)
- [Scripts Colouring Ghana does not use](#scripts-colouring-ghana-does-not-use)

# Before you start

You need:

- `psql`, the PostgreSQL command-line client;
- a database with the migrations applied (see [`migrations/README.md`](../migrations/README.md));
- a database account that can write. A read-only account will fail.

The scripts connect with PostgreSQL's standard environment variables. Set them for your database:

```bash
export PGHOST=<host>
export PGPORT=<port>
export PGDATABASE=<database>
export PGUSER=<account>
export PGPASSWORD=<password>
```

# Building outlines

The platform managers bring the building outlines (footprints), from whichever source they choose, and credit
that source as its licence requires. There is no required source. Today's outlines come from
[OpenStreetMap](https://www.openstreetmap.org) (OSM), under the Open Database Licence (ODbL), credited as
"© OpenStreetMap contributors".

Outlines are loaded in two steps, on a database whose `geometries` and `buildings` tables are still empty.
You also need [GNU Parallel](https://www.gnu.org/software/parallel/) (`parallel`).

**1. Prepare the outlines.** Put them in one or more CSV files whose names end in `.3857.csv`, all in one
folder. Each file has a header row and two columns, in this order:

- the outline as text, in the Web Mercator projection (EPSG:3857), starting `SRID=3857;`, for example
  `"SRID=3857;POLYGON((-178000 745000, ...))"`;
- the outline's identifier in its source (for OSM, the element's ID), at most 30 characters.

To try the platform with a small area of OSM outlines instead, `get_test_polygons.py` downloads the buildings
within about 600 metres of a point and writes `test_buildings.3857.csv` in this folder. Its point is set to
latitude 6.67137, longitude -1.53958, in Ghana; edit `point` (latitude, longitude) to choose another area. It
needs the Python packages in `requirements.txt`:

```bash
pip install -r requirements.txt
python get_test_polygons.py
```

**2. Load the outlines and create a building for each.** Run both from this folder:

```bash
./load_geometries.sh <folder with the .3857.csv files>
./create_building_records.sh
```

`load_geometries.sh` copies every outline into the `geometries` table and drops repeats of the same
identifier. `create_building_records.sh` creates one record in the `buildings` table for every outline; run it
once only, as a second run creates every building twice.

# Map search

The map's search box finds towns, villages, building names, GhanaPost GPS addresses and streets. Its index is
the `search_locations` table, built in two steps.

**1. Load the place names.** This downloads every populated place in Ghana from
[GeoNames](https://www.geonames.org), a free gazetteer (a directory of place names with their locations), under
the CC BY 4.0 licence. It loads them into `reference_tables.places`. It needs migration 062, and `curl` and
`unzip`.

```bash
./load_geonames_places.sh
```

The downloaded files are kept in `geonames_gh/`; delete them to download fresh copies.

**2. Rebuild the search index.** This fills `search_locations` from those places and from the names, GPS
addresses and streets contributors have given buildings. It needs migrations 062 to 064.

```bash
./load_search_locations.sh
```

The rebuild runs in one transaction, so if it fails, the previous index stays in place. Building names and GPS
addresses are also updated in the index each time a contributor saves them; run the rebuild after bulk imports,
or after loading new place names.

# The database package

A ready-made copy of the Colouring Ghana database, and the notes on how it is rebuilt, are kept by the platform
managers. Ask them for it.

# Scripts Colouring Ghana does not use

These came from colouring-core and were written for Colouring London's data: the Ordnance Survey's MasterMap
(Britain's national map of building outlines), London's postcodes, its planning applications and its boundary.
They are kept so that updates from colouring-core merge cleanly. Do not run them on the Colouring Ghana
database.

- `extract_mastermap.sh`, `filter_mastermap.py`, `filter_transform_mastermap_for_loading.sh`
- `load_new_geometries.sh`, `add_new_geometries.sh`
- `drop_outside_limit.sh`, `drop_outside_limit_new_geometries.sh`
- `create_new_building_records.sh`, `mark_demolitions.sh`
- `load_postcodes.sh`, `run_all.sh`, `run_clean.sh`
- `join_building_data/`, `planning_data/`
