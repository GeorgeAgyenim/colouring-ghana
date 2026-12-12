/**
 * Browser revalidation of footprint tiles (ADR-0050).
 *
 * Revalidation: the browser keeps its copy of a tile but asks the server before each use whether it is still
 * current; if it is, the server answers 304 Not Modified with no body instead of sending the PNG again.
 *
 * The switch FOOTPRINT_REVALIDATION=true turns it on for the tilesets below, and turns on the tile-cache reset
 * it relies on (TileCache.resetIfRenderInputsChanged). Unset or anything else: tiles are answered as before.
 *
 * Ticket: docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 */
import crypto from 'crypto';

import { parseBooleanExact } from '../helpers';

/** Tilesets answered with a validator. Only the night-mode footprints, as the evaluation brief asks. */
const REVALIDATED_TILESETS = ['base_night'];

function isFootprintRevalidationOn(): boolean {
    return parseBooleanExact(process.env.FOOTPRINT_REVALIDATION) ?? false;
}

function isRevalidatedTileset(tileset: string): boolean {
    return REVALIDATED_TILESETS.includes(tileset);
}

/**
 * A strong ETag: the SHA-256 of the PNG bytes. Two answers share an ETag only if their bytes are identical,
 * so a 304 can never confirm a copy that differs from what the server would send.
 */
function tileEtag(png: Buffer): string {
    return `"${crypto.createHash('sha256').update(png).digest('hex')}"`;
}

export {
    isFootprintRevalidationOn,
    isRevalidatedTileset,
    tileEtag
};
