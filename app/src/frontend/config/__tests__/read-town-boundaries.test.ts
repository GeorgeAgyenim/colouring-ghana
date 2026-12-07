/**
 * The city's `townBoundaries` entry is checked when the site starts (ADR-0040): no entry means no Towns layer; an
 * entry with a value missing or empty stops the site with a message naming it, so towns are never drawn without
 * their credit or their names.
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md
 */
import { readTownBoundaries } from '../map-config';

const complete = { url: '/geometries/towns.geojson', nameProperty: 'name', attribution: 'Towns: a source' };

describe('readTownBoundaries', () => {
    test('no entry: no town boundaries', () => {
        expect(readTownBoundaries(undefined)).toBeUndefined();
    });

    test('a complete entry is used as it is', () => {
        expect(readTownBoundaries(complete)).toEqual(complete);
    });

    for (const key of ['url', 'nameProperty', 'attribution']) {
        test(`an entry without ${key}, or with it empty, stops the site and names it`, () => {
            const { [key]: _left, ...without } = complete as Record<string, string>;
            expect(() => readTownBoundaries(without)).toThrow(`townBoundaries.${key} must be filled in`);
            expect(() => readTownBoundaries({ ...complete, [key]: ' ' })).toThrow(`townBoundaries.${key} must be filled in`);
        });
    }
});
