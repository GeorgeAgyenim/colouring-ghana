import { CCConfig } from '../../cc-config';
let config: CCConfig = require('../../cc-config.json')

/**
 * The city's `townBoundaries` entry, checked (ADR-0040): undefined when there is none; an error naming the missing
 * value when one is missing or empty, so towns are never drawn without their credit or their names.
 */
export function readTownBoundaries(entry: unknown): CCConfig['townBoundaries'] {
    if (entry == undefined) {
        return undefined;
    }
    for (const key of ['url', 'nameProperty', 'attribution']) {
        const value = (entry as Record<string, unknown>)[key];
        if (typeof value !== 'string' || value.trim() === '') {
            throw new Error(`cc-config.json: townBoundaries.${key} must be filled in (see townBoundaries in src/cc-config.ts)`);
        }
    }
    return entry as CCConfig['townBoundaries'];
}

/** The city's town boundaries, if it has a file of them (cc-config.json, ADR-0040); undefined if not. */
export const townBoundaries = readTownBoundaries(config.townBoundaries);

interface MapViewport {
    position: [number, number];
    zoom: number;
}

export const initialMapViewport: MapViewport = {
  position: [config.initialMapPosition[0], config.initialMapPosition[1]], // lat,lng
  zoom: config.initialZoomLevel,
};

export type MapTheme = 'light' | 'night' | 'night_outlines';

export type LayerEnablementState = 'enabled' | 'disabled';

export const mapBackgroundColor: Record<MapTheme, string> = {
    light: '#F0EEEB',
    night: '#162639',
    night_outlines: '#162639',
};
