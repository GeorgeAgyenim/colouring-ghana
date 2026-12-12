/**
 * Cache tiles (PNG images generated from database)
 *
 * Frequency of change:
 * - base layer tiles change rarely - on changes to underlying geometry table
 * - visualisation layer tiles change frequently - with almost any edit to the buildings table
 *
 * Cost of generation and storage:
 * - low zoom tiles are more expensive to render, containing more features from the database
 * - high zoom tiles are cheaper to rerender, and changes are more visible
 * - there are many more high zoom tiles than low: 4 tiles at zoom level n+1 for each tile
 *   at zoom level n
 *
 */

// Using node-fs package to patch fs
// for node >10 we could drop this in favour of fs.mkdir (which has recursive option)
// and then use stdlib `import fs from 'fs';`
import { Image } from 'mapnik';
import fs from 'node-fs';
import { promisify } from 'util';

import { BoundingBox, TileParams } from './types';
import { formatParams, getXYZ } from './util';

// TODO: switch to modern node and use built-in fs with promise-based API
const readFile = promisify(fs.readFile),
    writeFile = promisify(fs.writeFile),
    mkdir = promisify(fs.mkdir),
    unlink = promisify(fs.unlink);
// fs.rm exists from Node 14.14 (the app runs on Node 18) but is missing from this project's @types/node 12
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rm: (path: string, options: { recursive: boolean; force: boolean }) => Promise<void> =
    promisify((fs as any).rm);

/** File in the cache folder naming the render inputs the cache was filled with (ADR-0050). */
const RENDER_INPUTS_FILE = '.render-inputs';
/** Prefix of the hidden folder an emptied cache's tiles are moved to before deletion. */
const STALE_PREFIX = '.stale-';

interface CacheLocation {
    /**
     * Cache file directory path
     */
    dir: string;

    /**
     * Full path to cache file
     */
    fname: string;
}

interface CacheDomain {
    /**
     * An array of tileset names to cache
     */
    tilesets: string[];

    /**
     * The lowest zoom level to cache
     */
    minZoom: number;

    /**
     * The highest zoom level to cache
     */
    maxZoom: number;

    /**
     * An array of scale factors to cache
     */
    scales: number[];
}

class TileCache {
    constructor(
        /** Base path in filesystem to store the cache */
        private basePath: string,
        /** Domain definition for the cache */
        private cacheDomain: CacheDomain,
        /** Function for defining custom caching rules (optional) */
        private shouldCacheFn?: (TileParams) => boolean,
        /** Function for defining whether the tileset should be cleared when clearing cache for bounding box */
        private shouldBulkClearTilesetFn?: (tileset: string) => boolean
    ) {}

    async get(tileParams: TileParams): Promise<Image> {
        if (!this.shouldUseCache(tileParams)) {
            throw new Error(`Skip cache get ${formatParams(tileParams)}`);
        }
        const location = this.cacheLocation(tileParams);
        return readFile(location.fname);
    }

    /**
     * Store a tile. A tile outside the cache's domain is not stored, and that is not an error.
     */
    async put(im: Image, tileParams: TileParams): Promise<void> {
        if (!this.shouldUseCache(tileParams)) {
            return;
        }
        
        const location = this.cacheLocation(tileParams);
        try {
            await writeFile(location.fname, im, 'binary');
        } catch(err) {
            if(err.code === 'ENOENT') {
                await mkdir(location.dir, 0o755, true);
                await writeFile(location.fname, im, 'binary');
            } else throw err;
        }
    }

    async remove(tileParams: TileParams): Promise<void> {
        const location = this.cacheLocation(tileParams);
        try {
            await unlink(location.fname);
        } catch(err) {}
        //console.log(`Expire cache ${formatParams(tileParams)}`);
    }

    async removeAllAtBbox(bbox: BoundingBox): Promise<void[]> {
        const removePromises: Promise<void>[] = [];
        for (const tileset of this.cacheDomain.tilesets) {
            if(!this.shouldBulkClearTileset(tileset)) continue;

            for (let z = this.cacheDomain.minZoom; z <= this.cacheDomain.maxZoom; z++) {
                let tileBounds = getXYZ(bbox, z);
                for (let x = tileBounds.minX; x <= tileBounds.maxX; x++) {
                    for (let y = tileBounds.minY; y <= tileBounds.maxY; y++) {
                        for (const scale of this.cacheDomain.scales) {
                            removePromises.push(this.remove({tileset, z, x, y, scale}));
                        }
                    }
                }
            }
        }
        return Promise.all(removePromises);
    }
    

    /**
     * Empty the cache if it was filled with different render inputs (ADR-0050).
     *
     * The cache sits on a volume that survives redeploys, so tiles drawn by a previous release would otherwise
     * be served after a release that changes what is drawn. `renderInputs` names everything that decides a
     * tile's pixels apart from the data (see renderInputs.ts); it is kept in RENDER_INPUTS_FILE.
     *
     * Returns once the cache is empty: each tileset folder of the cache domain has been moved into one hidden
     * folder, which is cheap. Nothing else in `basePath` is touched, so a misconfigured path cannot remove other
     * data. The hidden folder is deleted in the background (`oldTilesDeleted`); one left by an interrupted start
     * is deleted on the next. Call before the first tile is served.
     */
    resetIfRenderInputsChanged(renderInputs: string): { reset: boolean; oldTilesDeleted: Promise<void> } {
        fs.mkdirSync(this.basePath, 0o755, true);
        const inputsFile = `${this.basePath}/${RENDER_INPUTS_FILE}`;
        const recorded = fs.existsSync(inputsFile) ? fs.readFileSync(inputsFile, 'utf8') : undefined;

        const reset = recorded !== renderInputs;
        if (reset) {
            const staleDir = `${this.basePath}/${STALE_PREFIX}${Date.now()}`;
            fs.mkdirSync(staleDir);
            for (const tileset of this.cacheDomain.tilesets) {
                if (fs.existsSync(`${this.basePath}/${tileset}`)) {
                    fs.renameSync(`${this.basePath}/${tileset}`, `${staleDir}/${tileset}`);
                }
            }
            // written last: if the start is interrupted before this, the next start empties the cache again
            fs.writeFileSync(inputsFile, renderInputs);
        }

        const staleDirs = fs.readdirSync(this.basePath).filter(entry => entry.startsWith(STALE_PREFIX));
        const oldTilesDeleted = Promise.all(
            staleDirs.map(dir => rm(`${this.basePath}/${dir}`, { recursive: true, force: true }))
        ).then(() => undefined);

        return { reset, oldTilesDeleted };
    }

    /**
     * Forget the recorded render inputs, so the next resetIfRenderInputsChanged empties the cache. For a start
     * without the reset: tiles it caches are not checked against the inputs, so the record no longer vouches for
     * the cache.
     */
    forgetRenderInputs(): void {
        try {
            fs.unlinkSync(`${this.basePath}/${RENDER_INPUTS_FILE}`);
        } catch (err) {
            if (err.code !== 'ENOENT') throw err;
        }
    }

    private cacheLocation({tileset, z, x, y, scale}: TileParams): CacheLocation {
        const dir = `${this.basePath}/${tileset}/${z}/${x}`;
        const scaleSuffix = scale === 1 ? '' : `@${scale}x`;
        const fname = `${dir}/${y}${scaleSuffix}.png`;
        return { dir, fname };
    }

    private shouldUseCache(tileParams: TileParams): boolean {
        return this.cacheDomain.tilesets.includes(tileParams.tileset) &&
            this.cacheDomain.minZoom <= tileParams.z &&
            this.cacheDomain.maxZoom >= tileParams.z &&
            this.cacheDomain.scales.includes(tileParams.scale) &&
            (this.shouldCacheFn == undefined || this.shouldCacheFn(tileParams));
    }

    private shouldBulkClearTileset(tileset: string): boolean {
        return this.shouldBulkClearTilesetFn == undefined || this.shouldBulkClearTilesetFn(tileset);
    }
}

export {
    TileCache
};
