# Colouring Ghana: the web app and its PostgreSQL/PostGIS database in one container.
# On its first start, with an empty volume at /data, the container downloads the building data
# (DB_DUMP_URL) and loads it; after that it starts in seconds. Each start applies any new database migrations
# before the app starts. How to deploy: the deployment guide (DEPLOY.md), kept by the project team with the data file.

# ---- Stage 1: build the app ----
# Base images are pinned by digest, so Railway builds exactly what was tested. To update one, take the new
# digest from `docker buildx imagetools inspect <image:tag>` and test again.
FROM node:18-bookworm-slim@sha256:f9ab18e354e6855ae56ef2b290dd225c1e51a564f87584b9bd21dd651838830e AS build
WORKDIR /app
# install first (cached until the lockfile changes); mapnik and sharp download prebuilt binaries
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
# razzle fixes the port (3000) and paths at build time, so build and run both use /app
RUN npm run build && npm prune --omit=dev

# ---- Stage 2: database + app ----
FROM postgis/postgis:18-3.6@sha256:4a43e3c3e5d55b9208240fc71db543b79c638766280c625a425bd0a2390989c4

# curl downloads the data on the first start; python3 and psycopg2 run the data extract generator
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates python3 python3-psycopg2 \
    && rm -rf /var/lib/apt/lists/*

# Node.js from the same image the app was built with
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app /app

# the app runs as its own unprivileged user, with a fixed id so files it wrote to the volume stay its own
# after any image update
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid 10001 --home-dir /app --shell /usr/sbin/nologin app

COPY deploy/docker/start.sh /usr/local/bin/colouring-ghana-start
COPY deploy/docker/20_restore_colouring_ghana.sh /docker-entrypoint-initdb.d/
# database migrations, applied on each start by colouring-ghana-migrate (see migrations/README.md)
COPY migrations/ /migrations/
COPY deploy/docker/migrate.sh /usr/local/bin/colouring-ghana-migrate
COPY deploy/docker/migrations-in-first-dump.txt /usr/local/share/colouring-ghana/
# open data extracts: made by colouring-ghana-extract, which start.sh runs (see deploy/docker/extract.sh)
COPY maintenance/extract_data/ /opt/colouring-ghana/extract_data/
COPY deploy/docker/extract.sh /usr/local/bin/colouring-ghana-extract
RUN chmod 755 /usr/local/bin/colouring-ghana-start /usr/local/bin/colouring-ghana-migrate \
        /usr/local/bin/colouring-ghana-extract /docker-entrypoint-initdb.d/20_restore_colouring_ghana.sh

# Everything that must survive a redeploy lives in one volume at /data:
# the database files, the map tile cache and the open data extracts.
# Database logins: over the socket only the matching system account (peer), over TCP a password (md5) for
# everyone. md5 rather than SCRAM because the app's tile renderer (mapnik) cannot log in with SCRAM.
ENV NODE_ENV=production \
    PGDATA=/data/postgres \
    TILECACHE_PATH=/data/tilecache \
    EXTRACTS_DIRECTORY=/data/extracts \
    POSTGRES_INITDB_ARGS="--auth-local=peer --auth-host=md5" \
    POSTGRES_HOST_AUTH_METHOD=md5

EXPOSE 3000
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/colouring-ghana-start"]
