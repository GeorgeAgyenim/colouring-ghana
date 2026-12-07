/**
 * The map's layer order (ADR-0039), bottom to top: the base map, region boundaries, district boundaries, zones
 * (the flood zones), the buildings without data, the buildings' colours, then the overlays (selected building,
 * numbers). Checked with every switchable layer on, a building selected and the map at street zoom (the numbers
 * show from zoom 17), and again after the map theme is switched, so the order cannot depend on which file arrives
 * first or which pane was made last. Each layer is found by what it draws, not by the pane it should be in.
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md
 *
 * Leaflet draws the outlines and zones on a canvas here (jsdom cannot build its SVG renderer); the canvas, like the
 * SVG in a browser, goes in the layer's pane, so the panes the layers land in are what is checked.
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

const [lat, lng] = initialMapViewport.position;

/** One small square around the map's centre: enough for each layer to draw something. */
const square = {
    type: 'FeatureCollection',
    features: [{
        type: 'Feature',
        properties: { DN: 4, ADM1_EN: 'Ashanti', labels: 'Oforikrom' },
        geometry: { type: 'Polygon', coordinates: [[[lng - 0.01, lat - 0.01], [lng + 0.01, lat - 0.01], [lng + 0.01, lat + 0.01], [lng - 0.01, lat + 0.01], [lng - 0.01, lat - 0.01]]] }
    }]
};

describe('<ColouringMap /> layer order', () => {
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
        apiGetMock.mockImplementation(() => Promise.resolve(square));

        container = document.createElement('div');
        document.body.appendChild(container);
        await act(async () => {
            ReactDOM.render(
                <MemoryRouter>
                    <DisplayPreferencesProvider>
                        <ColouringMap
                            mode="view"
                            revisionId="1"
                            selectedBuildingId={7}
                            onBuildingAction={() => undefined}
                            mapColourScale="date_year"
                            onMapColourScale={() => undefined}
                            categoryMapDefinitions={[{ mapStyle: 'date_year', legend: { title: 'Year built', elements: [] } }]}
                        />
                    </DisplayPreferencesProvider>
                </MemoryRouter>,
                container
            );
        });
        await act(async () => container.querySelector<HTMLButtonElement>('.layer-options-toggle button').click());
        // switched on in the reverse of their order, so the files arrive in the reverse order too
        for (const name of ['Flood zones', 'Districts', 'Regions']) {
            const button = Array.from(container.querySelectorAll<HTMLButtonElement>('.map-layer-options button'))
                .find(candidate => candidate.textContent.startsWith(name));
            await act(async () => button.click());
        }
        await act(async () => { map.setZoom(17, { animate: false }); });
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
        HTMLCanvasElement.prototype.getContext = originalGetContext;
        jest.restoreAllMocks();
    });

    /** The pane a layer is drawn in, by what it draws: a canvas for outlines and zones, tile images by their address. */
    function paneOf(selector: string): HTMLElement {
        const element = container.querySelector(selector);
        expect(element).not.toBeNull();
        return element.closest<HTMLElement>('.leaflet-pane');
    }

    function zIndex(pane: HTMLElement): number {
        return Number(pane.style.zIndex);
    }

    /** The z-index of each layer's pane, bottom to top as ADR-0039 orders them. */
    function stackOfLayers(): number[] {
        const regions = container.querySelector('.leaflet-cc-region-pane-pane');
        const districts = container.querySelector('.leaflet-cc-district-pane-pane');
        const zones = container.querySelector('.leaflet-cc-zone-pane-pane');
        // each switched-on outline or zone layer is drawn in a pane of its own
        expect(regions.querySelector('canvas')).not.toBeNull();
        expect(districts.querySelector('canvas')).not.toBeNull();
        expect(zones.querySelector('canvas')).not.toBeNull();
        return [
            paneOf('img[src^="https://tile.openstreetmap.org/"]'),
            regions as HTMLElement,
            districts as HTMLElement,
            zones as HTMLElement,
            paneOf('img[src*="/tiles/base_night/"], img[src*="/tiles/base_light/"]'),
            paneOf('img[src*="/tiles/date_year/"]'),
            paneOf('img[src*="/tiles/highlight/"]'),
            paneOf('img[src*="/tiles/number_labels/"]')
        ].map(zIndex);
    }

    function inOrder(stack: number[]): void {
        // strictly rising, except that the highlight and the numbers may share the overlays' pane
        const [base, region, district, zone, buildings, colours, highlight, numbers] = stack;
        expect([base, region, district, zone, buildings, colours]).toEqual([...new Set([base, region, district, zone, buildings, colours])].sort((a, b) => a - b));
        expect(highlight).toBeGreaterThan(colours);
        expect(numbers).toBeGreaterThan(colours);
    }

    test('bottom to top: base map, regions, districts, flood zones, buildings, buildings\' colours, then the selected building and the numbers', () => {
        inOrder(stackOfLayers());
    });

    test('the order holds after the map theme is switched', async () => {
        const themeSwitch = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
            .find(button => button.textContent.startsWith('Switch to light mode'));
        await act(async () => themeSwitch.click());

        inOrder(stackOfLayers());
    });

    test('the buildings are drawn in their own panes, apart from the base map', () => {
        expect(paneOf('img[src*="/tiles/base_night/"]').classList).toContain('leaflet-cc-building-base-pane-pane');
        expect(paneOf('img[src*="/tiles/date_year/"]').classList).toContain('leaflet-cc-building-data-pane-pane');
    });
});
