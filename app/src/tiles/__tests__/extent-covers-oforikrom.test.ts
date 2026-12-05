/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/31-tile-box-cuts-oforikrom-south.md
 *
 * The tile server draws nothing outside the city's extent box (`bbox` in cc-config.json). The box
 * must hold the whole of Oforikrom, the district the platform covers, so that at every zoom the map
 * draws the buildings along its boundary. The boundary comes from the district boundary file
 * the map already loads (public/geometries/Gh_adm_bnd_L2.geojson).
 */
import fs from 'fs';
import path from 'path';

import SphericalMercator from '@mapbox/sphericalmercator';

import { CCConfig } from '../../cc-config';
import { getXYZ, isOutsideExtent, TILE_SIZE } from '../util';

const config: CCConfig = require('../../cc-config.json');
const mercator = new SphericalMercator({ size: TILE_SIZE });

function oforikromVertices(): [number, number][] {
    const file = path.join(__dirname, '../../../public/geometries/Gh_adm_bnd_L2.geojson');
    const districts = JSON.parse(fs.readFileSync(file, 'utf8'));
    const oforikrom = districts.features.filter(f => f.properties.DIST_NAME === 'OFORIKROM');
    expect(oforikrom).toHaveLength(1);

    const vertices: [number, number][] = [];
    const walk = (coords: any) => {
        if (typeof coords[0] === 'number') {
            vertices.push(mercator.forward(coords));
        } else {
            coords.forEach(walk);
        }
    };
    walk(oforikrom[0].geometry.coordinates);
    return vertices;
}

describe('the tile extent box', () => {
    const vertices = oforikromVertices();
    const extremes = {
        west: vertices.reduce((a, b) => (b[0] < a[0] ? b : a)),
        east: vertices.reduce((a, b) => (b[0] > a[0] ? b : a)),
        south: vertices.reduce((a, b) => (b[1] < a[1] ? b : a)),
        north: vertices.reduce((a, b) => (b[1] > a[1] ? b : a)),
    };

    it.each(Object.keys(extremes))('holds the %s edge of Oforikrom at zooms 9 to 19', (edge) => {
        const [x, y] = extremes[edge];
        for (let z = 9; z <= 19; z++) {
            const tile = getXYZ([x, y, x, y], z);
            expect({ z, outside: isOutsideExtent({ tileset: 'date_year', z, x: tile.minX, y: tile.minY, scale: 1 }, config.bbox) })
                .toEqual({ z, outside: false });
        }
    });
});
