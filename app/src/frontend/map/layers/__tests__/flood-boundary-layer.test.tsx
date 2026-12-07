/**
 * The flood zones map layer: switched on and off like the Regions and Districts layers; the file downloaded once,
 * the first time it is switched on; the two risk levels (DN 4 high, 5 very high) drawn in their own colours,
 * restyled with the map theme and keyed in the legend; taps pass through to the map (no popup); the source
 * credited in the map's corner while it is on.
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md (ADR-0029)
 *
 * The real map (Leaflet) is rendered on a canvas that records the colours it is given, since jsdom has neither a
 * canvas nor what Leaflet's SVG renderer needs. The switch's place in the layer options is checked in
 * map-layer-options.test.tsx.
 */
import L from 'leaflet';
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MapContainer, Pane } from 'react-leaflet';

import { apiGet } from '../../../apiHelpers';
import { DisplayPreferencesProvider, useDisplayPreferences } from '../../../displayPreferences-context';
import { FloodSwitcher } from '../../boundary-switcher';
import ThemeSwitcher from '../../theme-switcher';
import { FLOOD_ZONES_ATTRIBUTION, FloodBoundaryLayer, FloodLegendKeys, floodStyle } from '../flood-boundary-layer';

jest.mock('../../../apiHelpers');

const FLOOD_URL = '/geometries/flood_zones_oforikrom.geojson';
const CENTRE: [number, number] = [6.67, -1.57];

function square([lat, lng]: [number, number], half: number): number[][][] {
    return [[[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]];
}

const HIGH_AT: [number, number] = [CENTRE[0], CENTRE[1] - 0.002];
const VERY_HIGH_AT: [number, number] = [CENTRE[0], CENTRE[1] + 0.002];

/** Shaped like the real file: two MultiPolygon features with only a DN property (4 high, 5 very high). */
const floodGeojson = {
    type: 'FeatureCollection',
    features: [
        { type: 'Feature', properties: { DN: 4 }, geometry: { type: 'MultiPolygon', coordinates: [square(HIGH_AT, 0.001)] } },
        { type: 'Feature', properties: { DN: 5 }, geometry: { type: 'MultiPolygon', coordinates: [square(VERY_HIGH_AT, 0.001)] } }
    ]
};

/** The theme switch as the map has it, so the test can change the theme. */
const Theme: React.FC = () => {
    const { darkLightTheme, darkLightThemeSwitch } = useDisplayPreferences();
    return <ThemeSwitcher currentTheme={darkLightTheme} onSubmit={darkLightThemeSwitch} />;
};

describe('<FloodBoundaryLayer />', () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const apiGetMock = apiGet as jest.MockedFunction<typeof apiGet>;
    let container: HTMLDivElement;
    let map: L.Map;
    let fills: string[];
    let strokes: string[];

    beforeEach(() => {
        fills = [];
        strokes = [];
        HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, {
            get: () => () => undefined,
            set: (_, property, value) => {
                if (property === 'fillStyle') {fills.push(String(value));}
                if (property === 'strokeStyle') {strokes.push(String(value));}
                return true;
            }
        })) as unknown as typeof originalGetContext;
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
        jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
        apiGetMock.mockReset();
        apiGetMock.mockImplementation(() => Promise.resolve(floodGeojson));
        container = document.createElement('div');
        document.body.appendChild(container);
        act(() => {
            ReactDOM.render(
                <DisplayPreferencesProvider>
                    <FloodSwitcher />
                    <Theme />
                    <div className="map-legend"><FloodLegendKeys /></div>
                    <MapContainer center={CENTRE} zoom={16} preferCanvas whenCreated={created => { map = created; }}>
                        {/* in its own pane, as on the map (map.tsx) */}
                        <Pane name="cc-zone-pane" style={{ zIndex: 150 }}>
                            <FloodBoundaryLayer />
                        </Pane>
                    </MapContainer>
                </DisplayPreferencesProvider>,
                container
            );
        });
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
        HTMLCanvasElement.prototype.getContext = originalGetContext;
        jest.restoreAllMocks();
    });

    function floodSwitch(): HTMLButtonElement {
        return container.querySelector<HTMLButtonElement>('form.map-button button');
    }

    async function pressFloodSwitch(): Promise<void> {
        await act(async () => floodSwitch().click());
        // Leaflet's canvas draws on the next animation frame
        await act(() => new Promise(resolve => setTimeout(resolve, 50)));
    }

    async function switchTheme(): Promise<void> {
        await act(async () => container.querySelectorAll<HTMLButtonElement>('form.map-button button')[1].click());
        await act(() => new Promise(resolve => setTimeout(resolve, 50)));
    }

    function legendKeys(): string[] {
        return Array.from(container.querySelectorAll('.map-legend .flood-legend li')).map(item => item.textContent);
    }

    function attribution(): string {
        return container.querySelector('.leaflet-control-attribution').textContent;
    }

    /** Taps the map at a place, on the zones' canvas, as a finger would. */
    async function tap([lat, lng]: [number, number]): Promise<void> {
        const point = map.latLngToContainerPoint([lat, lng]);
        await act(async () => {
            container.querySelector('.leaflet-cc-zone-pane-pane canvas')
                .dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: point.x, clientY: point.y }));
        });
    }

    test('nothing is downloaded or drawn until the layer is switched on', () => {
        expect(floodSwitch().textContent).toBe('Flood zones off');
        expect(apiGetMock).not.toHaveBeenCalled();
        expect(legendKeys()).toEqual([]);
        expect(attribution()).not.toContain(FLOOD_ZONES_ATTRIBUTION);
    });

    test('switched on: downloaded once, both levels drawn in their own colours, keyed in the legend, and credited in the corner', async () => {
        await pressFloodSwitch();

        expect(floodSwitch().textContent).toBe('Flood zones on');
        expect(apiGetMock).toHaveBeenCalledTimes(1);
        expect(apiGetMock).toHaveBeenCalledWith(FLOOD_URL);
        const high = floodStyle(4, 'night');
        const veryHigh = floodStyle(5, 'night');
        expect(high.fillColor).not.toBe(veryHigh.fillColor);
        expect(fills).toEqual(expect.arrayContaining([high.fillColor, veryHigh.fillColor]));
        expect(strokes).toEqual(expect.arrayContaining([high.color, veryHigh.color]));
        expect(legendKeys()).toEqual(['High flood risk zone', 'Very high flood risk zone']);
        expect(attribution()).toContain('Flood zones: Geomatic Engineering Department, KNUST');

        await pressFloodSwitch();
        expect(legendKeys()).toEqual([]);
        expect(attribution()).not.toContain(FLOOD_ZONES_ATTRIBUTION);

        await pressFloodSwitch();
        expect(legendKeys()).toEqual(['High flood risk zone', 'Very high flood risk zone']);
        expect(apiGetMock).toHaveBeenCalledTimes(1);
    });

    test('switching the map theme redraws the zones in that theme\'s colours', async () => {
        await pressFloodSwitch();
        fills = [];

        await switchTheme();

        expect(fills).toEqual(expect.arrayContaining([floodStyle(4, 'light').fillColor, floodStyle(5, 'light').fillColor]));
        expect(fills).not.toContain(floodStyle(4, 'night').fillColor);
    });

    test('a tap on a zone opens nothing and reaches the map, which selects the building under it', async () => {
        await pressFloodSwitch();
        const mapTaps: L.LatLng[] = [];
        map.on('click', (event: L.LeafletMouseEvent) => mapTaps.push(event.latlng));

        await tap(HIGH_AT);

        expect(container.querySelector('.leaflet-popup')).toBeNull();
        expect(mapTaps).toHaveLength(1);
        expect(mapTaps[0].lat).toBeCloseTo(HIGH_AT[0], 4);
        expect(mapTaps[0].lng).toBeCloseTo(HIGH_AT[1], 4);
    });

    test('a failed download says so over the map, with Try again', async () => {
        apiGetMock.mockImplementation(() => Promise.reject(new Error('offline')));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        await pressFloodSwitch();

        const message = container.querySelector('.map-message');
        expect(message.textContent).toContain('Could not load the flood zones. Check your connection.');
        apiGetMock.mockImplementation(() => Promise.resolve(floodGeojson));
        await act(async () => message.querySelector('button').click());
        expect(apiGetMock).toHaveBeenCalledTimes(2);
        expect(container.querySelector('.map-message')).toBeNull();
        expect(legendKeys()).toEqual(['High flood risk zone', 'Very high flood risk zone']);
    });
});
