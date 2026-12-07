/**
 * The Towns layer, for a city with a town file (`townBoundaries` in cc-config.json, ADR-0040): a "Towns" switch
 * between Districts and Flood zones; the configured file downloaded the first time it is switched on; outlines in
 * their own pane, above the districts and under the zones (ADR-0039); the lightest of the boundary lines; names
 * from the configured property; the configured credit in the map's corner. Without a town file there is no switch
 * (map-layer-options.test.tsx, which runs with the real cc-config.json).
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md
 *
 * Leaflet draws the outlines on a canvas here (jsdom cannot build its SVG renderer).
 */
import L from 'leaflet';
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import { apiGet } from '../../apiHelpers';
import { initialMapViewport } from '../../config/map-config';
import { DisplayPreferencesProvider } from '../../displayPreferences-context';
import { ColouringMap } from '../map';

jest.mock('../../apiHelpers');
jest.mock('../../../cc-config.json', () => ({
    ...jest.requireActual<Record<string, unknown>>('../../../cc-config.json'),
    townBoundaries: {
        url: '/geometries/test-towns.geojson',
        nameProperty: 'TOWN_NAME',
        attribution: 'Towns: test source'
    }
}));

const TOWNS_URL = '/geometries/test-towns.geojson';
const [lat, lng] = initialMapViewport.position;

function squareAround(half: number, properties: Record<string, unknown>) {
    return {
        type: 'FeatureCollection',
        features: [{
            type: 'Feature',
            properties,
            geometry: { type: 'Polygon', coordinates: [[[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]] }
        }]
    };
}

/** Each file the map asks for, nested as the real ones are: region around district around town around zone. */
const files: Record<string, unknown> = {
    '/geometries/Gh_adm_bnd_L1.geojson': squareAround(0.04, { ADM1_EN: 'Ashanti' }),
    '/geometries/Gh_adm_bnd_L2.geojson': squareAround(0.03, { labels: 'Oforikrom' }),
    [TOWNS_URL]: {
        type: 'FeatureCollection',
        features: [
            ...squareAround(0.02, { TOWN_NAME: 'Ayeduase' }).features,
            // a numeric name, a name with markup in it, and a point: real files can hold any of these
            ...squareAround(0.015, { TOWN_NAME: 42 }).features,
            ...squareAround(0.01, { TOWN_NAME: '<b>Kotei</b>' }).features,
            { type: 'Feature', properties: { TOWN_NAME: 'A point' }, geometry: { type: 'Point', coordinates: [lng, lat] } }
        ]
    },
    '/geometries/flood_zones_oforikrom.geojson': squareAround(0.005, { DN: 4 })
};

describe('<ColouringMap /> with a town file', () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const apiGetMock = apiGet as jest.MockedFunction<typeof apiGet>;
    let container: HTMLDivElement;
    let map: L.Map;

    beforeAll(() => {
        L.Map.mergeOptions({ preferCanvas: true });
        L.Map.addInitHook(function (this: L.Map) { map = this; });
    });

    afterAll(() => {
        L.Map.mergeOptions({ preferCanvas: false });
    });

    beforeEach(async () => {
        HTMLCanvasElement.prototype.getContext = (() =>
            new Proxy({}, { get: () => () => undefined })) as unknown as typeof originalGetContext;
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
        jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
        apiGetMock.mockReset();
        apiGetMock.mockImplementation((url: string) => Promise.resolve(files[url] ?? { type: 'FeatureCollection', features: [] }));

        container = document.createElement('div');
        document.body.appendChild(container);
        await act(async () => {
            ReactDOM.render(
                <MemoryRouter>
                    <DisplayPreferencesProvider>
                        <ColouringMap
                            mode="view"
                            revisionId="1"
                            onBuildingAction={() => undefined}
                            mapColourScale={undefined}
                            onMapColourScale={() => undefined}
                            categoryMapDefinitions={[]}
                        />
                    </DisplayPreferencesProvider>
                </MemoryRouter>,
                container
            );
        });
        await act(async () => container.querySelector<HTMLButtonElement>('.layer-options-toggle button').click());
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
        HTMLCanvasElement.prototype.getContext = originalGetContext;
        jest.restoreAllMocks();
    });

    function switches(): string[] {
        return Array.from(container.querySelectorAll<HTMLButtonElement>('.map-layer-options button')).map(button => button.textContent);
    }

    async function press(name: string): Promise<void> {
        const button = Array.from(container.querySelectorAll<HTMLButtonElement>('.map-layer-options button'))
            .find(candidate => candidate.textContent.startsWith(name));
        await act(async () => button.click());
    }

    /** The outline layers Leaflet holds for a pane (one per feature). */
    function outlinesIn(pane: string): L.Path[] {
        const found: L.Path[] = [];
        map.eachLayer(layer => {
            if (layer instanceof L.Path && layer.options.pane === pane) {
                found.push(layer);
            }
        });
        return found;
    }

    function zIndexOf(pane: string): number {
        return Number(map.getPane(pane).style.zIndex);
    }

    test('a Towns switch sits between Districts and Flood zones, and nothing is downloaded until it is on', () => {
        const listed = switches();
        expect(listed.indexOf('Towns off')).toBe(listed.indexOf('Districts off') + 1);
        expect(listed.indexOf('Flood zones off')).toBe(listed.indexOf('Towns off') + 1);
        expect(apiGetMock).not.toHaveBeenCalledWith(TOWNS_URL);
    });

    test('switched on: the configured file is drawn, named and credited', async () => {
        await press('Towns');
        await act(async () => { map.setZoom(15, { animate: false }); });

        expect(switches()).toContain('Towns on');
        expect(apiGetMock).toHaveBeenCalledWith(TOWNS_URL);
        expect(outlinesIn('cc-town-pane')).toHaveLength(3);
        expect(Array.from(container.querySelectorAll('.town-label')).map(label => label.textContent))
            .toEqual(['Ayeduase', '42', '<b>Kotei</b>']);
        expect(container.querySelector('.town-label b')).toBeNull();
        // the point is left out, not drawn as a marker above the buildings
        expect(container.querySelectorAll('.leaflet-marker-pane > *')).toHaveLength(0);
        expect(container.querySelector('.leaflet-control-attribution').textContent).toContain('Towns: test source');

        await press('Towns');
        expect(outlinesIn('cc-town-pane')).toHaveLength(0);
        expect(container.querySelector('.leaflet-control-attribution').textContent).not.toContain('Towns: test source');
    });

    test('town names show from zoom 14, and not further out', async () => {
        await press('Towns');
        await act(async () => { map.setZoom(13, { animate: false }); });
        expect(outlinesIn('cc-town-pane')).toHaveLength(3);
        expect(container.querySelectorAll('.town-label')).toHaveLength(0);

        await act(async () => { map.setZoom(14, { animate: false }); });
        expect(container.querySelectorAll('.town-label')).toHaveLength(3);
    });

    test('towns sit above the districts and under the zones, with the lightest line of the boundaries', async () => {
        // switched on in the reverse of their order, so the files arrive in the reverse order too
        for (const name of ['Flood zones', 'Towns', 'Districts', 'Regions']) {
            await press(name);
        }

        expect(zIndexOf('cc-region-pane')).toBeLessThan(zIndexOf('cc-district-pane'));
        expect(zIndexOf('cc-district-pane')).toBeLessThan(zIndexOf('cc-town-pane'));
        expect(zIndexOf('cc-town-pane')).toBeLessThan(zIndexOf('cc-zone-pane'));

        const [region] = outlinesIn('cc-region-pane');
        const [district] = outlinesIn('cc-district-pane');
        const [town] = outlinesIn('cc-town-pane');
        expect(town).toBeDefined();
        expect(outlinesIn('cc-zone-pane')).toHaveLength(1);
        expect(region.options.weight).toBeGreaterThan(district.options.weight);
        expect(district.options.weight).toBeGreaterThan(town.options.weight);
        // each boundary in a colour of its own
        expect(new Set([region.options.color, district.options.color, town.options.color]).size).toBe(3);
    });
});
