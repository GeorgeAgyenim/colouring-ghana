/**
 * The flood zones map layer: Oforikrom's flood risk zones, drawn on every map page while the "Flood zones" switch
 * is on, like the Regions and Districts layers. Each zone is shaded by its risk level and keyed in the legend; the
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
import React from 'react';
import { GeoJSON } from 'react-leaflet';

import { useDisplayPreferences } from '../../displayPreferences-context';
import { LayerDownloadFailure, useLayerDownload } from './layer-download';

const FLOOD_ZONES_URL = '/geometries/flood_zones_oforikrom.geojson';

/** Who made the data. It has no licence for now (product owner, 7 Dec 2026; docs/data/flood-zones-oforikrom.md). */
const FLOOD_ZONES_SOURCE = 'Geomatic Engineering Department, KNUST';

/**
 * The credit in the map's corner while the layer is on, with the data's caveat beside it: shown exactly while the
 * zones are, and the legend stays colour keys only (product owner, 7 Dec 2026; ADR-0041).
 */
export const FLOOD_ZONES_ATTRIBUTION = `Flood zones: ${FLOOD_ZONES_SOURCE} (not an official hazard map)`;

/** The risk levels the data holds (its `DN` property), as the legend names them (product owner, 7 Dec 2026). */
export const FLOOD_LEVELS: { dn: number, label: string }[] = [
    { dn: 4, label: 'High flood risk zone' },
    { dn: 5, label: 'Very high flood risk zone' }
];

/**
 * The flood zones' one colour, the same on both map themes so a level means the same on either (ADR-0041):
 * blue-indigo, near the blue that flood maps conventionally use, and the bluest colour that is still ΔE 19 (CIE76
 * colour difference) from every building colour in map_styles/polygon.xml; true blues are within ΔE 14 of the
 * Location category's. Against the neutral buildings it is 3.2:1 on the light map (#cccccc) and 2.5:1 on the night
 * map (#303044): below WCAG 2.1's 3:1 there, accepted by the product owner for one meaning on both themes.
 */
export const FLOOD_COLOUR = '#6263c3';

/**
 * A level's look: both with a solid edge; high a 25% tint, very high a 65% one (product owner, 7 Dec 2026). Over the
 * night map's buildings the two tints are ΔE 20 apart (35% and 60% were 13: too close to tell apart at a glance).
 */
export function floodStyle(dn: unknown): PathOptions {
    if (dn === 5) {
        return { color: FLOOD_COLOUR, fillColor: FLOOD_COLOUR, fillOpacity: 0.65, weight: 2, opacity: 1 };
    }
    return { color: FLOOD_COLOUR, fillColor: FLOOD_COLOUR, fillOpacity: 0.25, weight: 2, opacity: 1 };
}

function zoneStyle(feature: { properties?: { DN?: number } }): PathOptions {
    return floodStyle(feature?.properties?.DN);
}

export function FloodBoundaryLayer(): JSX.Element {
    const { flood } = useDisplayPreferences();
    const download = useLayerDownload(flood, FLOOD_ZONES_URL, 'flood zones layer');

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
            style={zoneStyle}
            interactive={false}
        />
    );
}

/** The legend's keys for the flood zones while the layer is on: one per risk level, drawn as on the map. */
export const FloodLegendKeys: React.FC = () => {
    const { flood } = useDisplayPreferences();
    if (flood !== 'enabled') {
        return null;
    }
    return (
        <ul className="data-legend flood-legend" aria-label="Flood zones">
            {FLOOD_LEVELS.map(level => {
                const style = floodStyle(level.dn);
                return (
                    <li key={level.dn}>
                        <div className="key" style={{
                            // the fill as see-through as on the map, the edge solid as on the map
                            background: `${style.fillColor}${Math.round(style.fillOpacity * 255).toString(16).padStart(2, '0')}`,
                            border: `2px solid ${style.color}`
                        }} />
                        {level.label}
                    </li>
                );
            })}
        </ul>
    );
};
