/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 * ADR-0050
 *
 * The tile cache lives on a volume that survives redeploys. When a release changes what is drawn (the map
 * style, a tileset's SQL, the renderer settings or Mapnik), tiles drawn by the previous release must not be
 * served again: the cache is emptied when the app starts with different render inputs. With the same inputs,
 * the cache is kept.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import { getTileWithCaching } from '../renderers/getTileWithCaching';
import { TileCache } from '../tileCache';
import { TileParams } from '../types';

const OLD_TILE = Buffer.from('footprint drawn by the previous release');
const NEW_TILE = Buffer.from('footprint drawn by this release');
const FOOTPRINT: TileParams = { tileset: 'base_night', z: 16, x: 32000, y: 31000, scale: 2 };

function makeCache(basePath: string) {
    return new TileCache(
        basePath,
        { tilesets: ['base_night', 'age_amalgamated'], minZoom: 9, maxZoom: 19, scales: [1, 2] }
    );
}

function serve(cache: TileCache, tile: TileParams = FOOTPRINT) {
    return getTileWithCaching(tile, {}, cache, async () => NEW_TILE);
}

describe('emptying the tile cache when the render inputs change', () => {
    let basePath: string;

    beforeEach(() => {
        basePath = fs.mkdtempSync(path.join(os.tmpdir(), 'tilecache-inputs-'));
    });

    afterEach(() => {
        fs.rmdirSync(basePath, { recursive: true });
    });

    async function fillWithPreviousRelease(inputs: string) {
        const cache = makeCache(basePath);
        await cache.resetIfRenderInputsChanged(inputs).oldTilesDeleted;
        await cache.put(OLD_TILE, FOOTPRINT);
        await cache.put(OLD_TILE, { ...FOOTPRINT, tileset: 'age_amalgamated' });
    }

    it('keeps serving cached tiles when the app starts with the same render inputs', async () => {
        await fillWithPreviousRelease('release A');

        const cache = makeCache(basePath);
        const { reset, oldTilesDeleted } = cache.resetIfRenderInputsChanged('release A');
        await oldTilesDeleted;

        expect(reset).toBe(false);
        expect(await serve(cache)).toEqual(OLD_TILE);
    });

    it('draws tiles afresh, for every tileset, when the app starts with different render inputs', async () => {
        await fillWithPreviousRelease('release A');

        const cache = makeCache(basePath);
        const { reset, oldTilesDeleted } = cache.resetIfRenderInputsChanged('release B');
        await oldTilesDeleted;

        expect(reset).toBe(true);
        expect(await serve(cache)).toEqual(NEW_TILE);
        expect(await serve(cache, { ...FOOTPRINT, tileset: 'age_amalgamated' })).toEqual(NEW_TILE);
    });

    it('empties a cache filled before render inputs were recorded', async () => {
        const legacy = makeCache(basePath);
        await legacy.put(OLD_TILE, FOOTPRINT);

        const cache = makeCache(basePath);
        const { reset, oldTilesDeleted } = cache.resetIfRenderInputsChanged('release B');
        await oldTilesDeleted;

        expect(reset).toBe(true);
        expect(await serve(cache)).toEqual(NEW_TILE);
    });

    it('leaves alone anything in the folder that is not a tileset of the cache', async () => {
        await fillWithPreviousRelease('release A');
        fs.mkdirSync(path.join(basePath, 'postgres'));
        fs.writeFileSync(path.join(basePath, 'postgres', 'PG_VERSION'), '18');

        await makeCache(basePath).resetIfRenderInputsChanged('release B').oldTilesDeleted;

        expect(fs.readFileSync(path.join(basePath, 'postgres', 'PG_VERSION'), 'utf8')).toBe('18');
    });

    it('empties the cache at the next reset once the recorded inputs have been forgotten', async () => {
        await fillWithPreviousRelease('release A');
        // a start with revalidation off forgets the inputs, as tiles it caches are not checked against them
        makeCache(basePath).forgetRenderInputs();

        const cache = makeCache(basePath);
        const { reset, oldTilesDeleted } = cache.resetIfRenderInputsChanged('release A');
        await oldTilesDeleted;

        expect(reset).toBe(true);
        expect(await serve(cache)).toEqual(NEW_TILE);
    });

    it('deletes the previous release\'s tiles from disk, and remembers the new inputs across restarts', async () => {
        await fillWithPreviousRelease('release A');

        await makeCache(basePath).resetIfRenderInputsChanged('release B').oldTilesDeleted;
        const afterRestart = makeCache(basePath).resetIfRenderInputsChanged('release B');
        await afterRestart.oldTilesDeleted;

        expect(afterRestart.reset).toBe(false);
        expect(fs.readdirSync(basePath).sort()).toEqual(['.render-inputs']);
    });
});
