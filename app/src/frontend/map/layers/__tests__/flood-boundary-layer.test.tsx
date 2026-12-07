/**
 * The flood zones map layer: switched on and off like the Regions and Districts layers; the file downloaded once,
 * the first time it is switched on; the two risk levels (DN 4 high, 5 very high) drawn in one colour at two
 * densities, the same on both map themes, and keyed in the legend; taps pass through to the map (no popup); the source
 * credited, with its caveat (not an official hazard map), in the map's corner while it is on; colours kept apart from
 * every building colour (ADR-0041).
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md (ADR-0029)
 *
 * The real map (Leaflet) is rendered on a canvas that records the colours it is given, since jsdom has neither a
 * canvas nor what Leaflet's SVG renderer needs. The switch's place in the layer options is checked in
 * map-layer-options.test.tsx.
 */
import fs from 'fs';
import L from 'leaflet';
import path from 'path';
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MapContainer, Pane } from 'react-leaflet';

import { apiGet } from '../../../apiHelpers';
import { DisplayPreferencesProvider, useDisplayPreferences } from '../../../displayPreferences-context';
import { FloodSwitcher } from '../../boundary-switcher';
import ThemeSwitcher from '../../theme-switcher';
import { FLOOD_COLOUR, FLOOD_ZONES_ATTRIBUTION, FloodBoundaryLayer, FloodLegendKeys, floodStyle } from '../flood-boundary-layer';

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
    let alphas: number[];

    beforeEach(() => {
        fills = [];
        strokes = [];
        alphas = [];
        HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, {
            get: () => () => undefined,
            set: (_, property, value) => {
                if (property === 'fillStyle') {fills.push(String(value));}
                if (property === 'strokeStyle') {strokes.push(String(value));}
                if (property === 'globalAlpha') {alphas.push(Number(value));}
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

    test('switched on: downloaded once, both levels drawn in the flood colour at their own density, keyed in the legend, and credited in the corner', async () => {
        await pressFloodSwitch();

        expect(floodSwitch().textContent).toBe('Flood zones on');
        expect(apiGetMock).toHaveBeenCalledTimes(1);
        expect(apiGetMock).toHaveBeenCalledWith(FLOOD_URL);
        const high = floodStyle(4);
        const veryHigh = floodStyle(5);
        // one colour, both edges solid; the levels differ by how dense the tint is
        expect(fills).toContain(FLOOD_COLOUR);
        expect(strokes).toContain(FLOOD_COLOUR);
        expect(veryHigh.fillOpacity).toBeGreaterThan(high.fillOpacity);
        expect(alphas).toEqual(expect.arrayContaining([high.fillOpacity, veryHigh.fillOpacity]));
        expect([high.dashArray, veryHigh.dashArray]).toEqual([undefined, undefined]);
        expect(Array.from(container.querySelectorAll<HTMLElement>('.flood-legend .key')).map(key => key.style.borderStyle))
            .toEqual(['solid', 'solid']);
        expect(legendKeys()).toEqual(['High flood risk zone', 'Very high flood risk zone']);
        expect(attribution()).toContain('Flood zones: Geomatic Engineering Department, KNUST (not an official hazard map)');

        await pressFloodSwitch();
        expect(legendKeys()).toEqual([]);
        expect(attribution()).not.toContain(FLOOD_ZONES_ATTRIBUTION);

        await pressFloodSwitch();
        expect(legendKeys()).toEqual(['High flood risk zone', 'Very high flood risk zone']);
        expect(apiGetMock).toHaveBeenCalledTimes(1);
    });

    test('the zones and their legend keys look the same on both map themes', async () => {
        await pressFloodSwitch();
        const zoneLooks = () => {
            const found: string[] = [];
            map.eachLayer(layer => {
                if (layer instanceof L.Path) {found.push(`${layer.options.color} ${layer.options.fillOpacity}`);}
            });
            return found.sort();
        };
        const keyLooks = () => Array.from(container.querySelectorAll<HTMLElement>('.flood-legend .key')).map(key => key.getAttribute('style'));
        const before = { zones: zoneLooks(), keys: keyLooks() };
        expect(before.zones).toHaveLength(2);

        await switchTheme();

        expect({ zones: zoneLooks(), keys: keyLooks() }).toEqual(before);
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

    test('the flood colour stays apart from every building colour', () => {
        const styles = fs.readFileSync(path.join(__dirname, '../../../../../map_styles/polygon.xml'), 'utf8');
        const buildingColours = Array.from(new Set(styles.match(/fill="#[0-9a-fA-F]{6}"/g).map(fill => fill.slice(6, 13))));
        expect(buildingColours.length).toBeGreaterThan(100);

        const nearest = Math.min(...buildingColours.map(building => colourDifference(FLOOD_COLOUR, building)));
        // 15 and over reads as a different colour at a glance; the old blues were 2 to 14 (ADR-0041)
        expect(nearest).toBeGreaterThanOrEqual(15);
    });

    test('the two levels\' tints can be told apart over the buildings on both map themes', () => {
        // the neutral buildings of the light and the night map (map_styles/polygon.xml)
        for (const building of ['#cccccc', '#303044']) {
            const high = overlay(FLOOD_COLOUR, floodStyle(4).fillOpacity, building);
            const veryHigh = overlay(FLOOD_COLOUR, floodStyle(5).fillOpacity, building);
            expect(colourDifference(high, veryHigh)).toBeGreaterThanOrEqual(15);
        }
    });
});

/** A #rrggbb colour laid at an opacity over another, as the map draws a see-through fill. */
function overlay(colour: string, opacity: number, under: string): string {
    const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const under255 = channels(under);
    return '#' + channels(colour)
        .map((value, i) => Math.round(opacity * value + (1 - opacity) * under255[i]).toString(16).padStart(2, '0'))
        .join('');
}

/** The CIE76 colour difference (ΔE) of two #rrggbb colours, in CIE Lab with a D65 white. */
function colourDifference(a: string, b: string): number {
    const [l1, a1, b1] = toLab(a);
    const [l2, a2, b2] = toLab(b);
    return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

function toLab(hex: string): [number, number, number] {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
