/**
 * Render inputs (ADR-0050): everything, apart from the data, that decides a tile's pixels.
 *
 * A tile cached by a release with different render inputs may look different from what this release draws, so
 * the tile cache is emptied at start when they change (TileCache.resetIfRenderInputsChanged). Covered: the map
 * style file, the SQL of every tileset, the renderer settings, the Mapnik versions and, when the deployment sets
 * MIGRATIONS_APPLIED (deploy/docker/start.sh does), the database migrations the release applied, since a
 * migration may change outlines or demolitions. Not covered: other changes to renderer code (for example how
 * low-zoom tiles are stitched), and data changed in the database by hand; see ADR-0050.
 *
 * Ticket: docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 */
import crypto from 'crypto';
import fs from 'fs';
import mapnik from 'mapnik';

import { getBuildingLayerNames, getDataConfig } from './dataDefinition';
import { IMAGE_FORMAT, PROJ4_STRING, STYLE_PATH, TILE_BUFFER_SIZE } from './renderers/renderDataSourceTile';
import { TILE_SIZE } from './util';

/** The SHA-256 (hex) of the render inputs. `stylePath` is the map style file; tests pass a copy. */
function getRenderInputs(stylePath: string = STYLE_PATH): string {
    const tilesetSql = getBuildingLayerNames().map(tileset => [tileset, getDataConfig(tileset).table]);
    const settings = {
        tileSize: TILE_SIZE,
        bufferSize: TILE_BUFFER_SIZE,
        projection: PROJ4_STRING,
        imageFormat: IMAGE_FORMAT,
        mapnik: { binding: mapnik.version, libraries: mapnik.versions }
    };
    const migrations = process.env.MIGRATIONS_APPLIED ?? null;

    return crypto.createHash('sha256')
        .update(fs.readFileSync(stylePath))
        .update(JSON.stringify({ tilesetSql, settings, migrations }))
        .digest('hex');
}

export {
    getRenderInputs
};
