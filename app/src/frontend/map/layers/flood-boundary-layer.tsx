/**
 * The flood zones map layer: Oforikrom's flood risk zones, drawn on every map page while the "Flood zones" switch
 * is on, like the Regions and Districts layers. Each zone is coloured by its risk level and keyed in the legend; the
 * source is credited in the map's corner while the layer is on. The zones take no taps: a tap reaches the map, which
 * selects the building under it, as everywhere (product owner, 7 Dec 2026: no popup).
 * Implements FR-7.1 (flood-prone zones in the layer options) and FR-7.2 (provenance); see ADR-0029 (flood zones are a
 * platform map layer) and ADR-0039 (the map's layer order).
 * Ticket: docs/tickets/location-search/issues/32-flood-zones-layer.md
 *
 * The data (`public/geometries/flood_zones_oforikrom.geojson`, supplied by the product owner) has two MultiPolygon
 * features, whose only property, `DN`, is the risk level: 4 high, 5 very high. Its source is the Geomatic
 * Engineering Department, KNUST (Kwame Nkrumah University of Science and Technology), working with the Oforikrom
 * Municipal Assembly: a final-year student project, not an official hazard map. Its licence, method, date and
 * accuracy: Unknown — to be confirmed by the product owner (docs/data/flood-zones-oforikrom.md).
 *
 * The file is downloaded the first time the layer is switched on (layer-download.tsx). The map puts the layer in
 * the zone pane, over the boundaries and under the buildings (map.tsx, ADR-0039), so its see-through fill never
 * tints a building's colour.
 */
import type { PathOptions } from 'leaflet';
import React, { useCallback } from 'react';
import { GeoJSON } from 'react-leaflet';

import { MapTheme } from '../../config/map-config';
import { useDisplayPreferences } from '../../displayPreferences-context';
import { LayerDownloadFailure, useLayerDownload } from './layer-download';

const FLOOD_ZONES_URL = '/geometries/flood_zones_oforikrom.geojson';

/** Who made the data. The licence is to be added here when the product owner gives it. */
const FLOOD_ZONES_SOURCE = 'Geomatic Engineering Department, KNUST';

/** The credit in the map's corner while the layer is on. */
export const FLOOD_ZONES_ATTRIBUTION = `Flood zones: ${FLOOD_ZONES_SOURCE}`;

/** The risk levels the data holds (its `DN` property), as the legend names them (product owner, 7 Dec 2026). */
export const FLOOD_LEVELS: { dn: number, label: string }[] = [
    { dn: 4, label: 'High flood risk zone' },
    { dn: 5, label: 'Very high flood risk zone' }
];

/**
 * A level's look on each map theme: high light blue and dashed, very high strong blue and solid, so the two
 * levels differ without colour too. Outlines are at least 3:1 against the neutral buildings (WCAG 2.1, 1.4.11):
 * on the light map #0369a1 3.7:1 and #1e3a8a 6.5:1 against #cccccc; on the night map #7dd3fc 7.7:1 and #3b82f6
 * 3.5:1 against #303044.
 */
export function floodStyle(dn: unknown, theme: MapTheme): PathOptions {
    const light = theme === 'light';
    if (dn === 5) {
        const colour = light ? '#1e3a8a' : '#3b82f6';
        return { color: colour, fillColor: colour, fillOpacity: 0.5, weight: 2, opacity: 1 };
    }
    const colour = light ? '#0369a1' : '#7dd3fc';
    return { color: colour, fillColor: colour, fillOpacity: 0.35, weight: 2, opacity: 1, dashArray: '6 4' };
}

export function FloodBoundaryLayer(): JSX.Element {
    const { flood, darkLightTheme } = useDisplayPreferences();
    const download = useLayerDownload(flood, FLOOD_ZONES_URL, 'flood zones layer');

    // A new function when the theme changes, so react-leaflet restyles the drawn zones.
    const style = useCallback(
        (feature: { properties?: { DN?: number } }) => floodStyle(feature?.properties?.DN, darkLightTheme),
        [darkLightTheme]
    );

    if (flood !== 'enabled') {
        return null;
    }
    if (download.failed) {
        return <LayerDownloadFailure text="Could not load the flood zones. Check your connection." download={download} />;
    }
    if (download.data == null) {
        return null;
    }
    return (
        <GeoJSON
            attribution={FLOOD_ZONES_ATTRIBUTION}
            data={download.data}
            style={style}
            interactive={false}
        />
    );
}

/** The legend's keys for the flood zones while the layer is on: one per risk level, drawn as on the map. */
export const FloodLegendKeys: React.FC = () => {
    const { flood, darkLightTheme } = useDisplayPreferences();
    if (flood !== 'enabled') {
        return null;
    }
    return (
        <ul className="data-legend flood-legend" aria-label="Flood zones">
            {FLOOD_LEVELS.map(level => {
                const style = floodStyle(level.dn, darkLightTheme);
                return (
                    <li key={level.dn}>
                        <div className="key" style={{
                            // the fill as see-through as on the map, the edge solid or dashed as on the map
                            background: `${style.fillColor}${Math.round(style.fillOpacity * 255).toString(16).padStart(2, '0')}`,
                            border: `2px ${style.dashArray ? 'dashed' : 'solid'} ${style.color}`
                        }} />
                        {level.label}
                    </li>
                );
            })}
        </ul>
    );
};
