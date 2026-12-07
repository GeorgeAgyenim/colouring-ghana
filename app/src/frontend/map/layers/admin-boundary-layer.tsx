import type { GeoJSON as LeafletGeoJSON, PathOptions } from 'leaflet';
import React, { useEffect, useRef, useState } from 'react';
import { GeoJSON, useMap, useMapEvent } from 'react-leaflet';

import { LayerEnablementState } from '../../config/map-config';
import { useDisplayPreferences } from '../../displayPreferences-context';
import { LayerDownloadFailure, useLayerDownload } from './layer-download';

const BOUNDARY_ATTRIBUTION = 'Administrative boundaries from <a href=https://data.humdata.org/dataset/cod-ab-gha>Ghana administrative boundaries (OCHA/GSS)</a>';

// Region names read well at country/region scale but clutter closer views,
// where the district labels take over.
const REGION_LABEL_MAX_ZOOM = 11;
// 261 districts would be unreadable at country scale, so their labels only
// appear once zoomed in far enough that just a handful are in view.
const DISTRICT_LABEL_MIN_ZOOM = 12;

interface AdminBoundaryLayerProps {
    enabled: LayerEnablementState;
    /** How the failure message names the layer. */
    layerName: 'region' | 'district';
    /** Path (under public/) of the GeoJSON file to draw. */
    geometryUrl: string;
    /** Feature property holding the name shown as a label. */
    nameProperty: string;
    labelClassName: string;
    showLabelsAtZoom: (zoom: number) => boolean;
    style: PathOptions;
}

/**
 * A toggleable administrative boundary layer with zoom-dependent labels.
 *
 * Its file is downloaded the first time the layer is switched on and kept, and a failed download is reported over
 * the map with "Try again" (layer-download.tsx, shared with the flood zones layer).
 */
function AdminBoundaryLayer({
    enabled,
    layerName,
    geometryUrl,
    nameProperty,
    labelClassName,
    showLabelsAtZoom,
    style,
}: AdminBoundaryLayerProps) {
    const download = useLayerDownload(enabled, geometryUrl, 'boundary layer');
    const boundaryGeojson = download.data;
    const layerRef = useRef<LeafletGeoJSON>(null);

    const map = useMap();
    const [showLabels, setShowLabels] = useState(showLabelsAtZoom(map.getZoom()));
    useMapEvent('zoomend', () => setShowLabels(showLabelsAtZoom(map.getZoom())));

    // Permanent tooltips auto-open whenever their layer is added to the map,
    // so re-sync them with the zoom rule after every render that could
    // (re-)add the layer, as well as on zoom changes.
    useEffect(() => {
        layerRef.current?.eachLayer(layer => {
            if (showLabels) {
                layer.openTooltip();
            } else {
                layer.closeTooltip();
            }
        });
    }, [enabled, boundaryGeojson, showLabels]);

    if (enabled !== 'enabled') {
        return null;
    }

    if (download.failed) {
        return <LayerDownloadFailure text={`Could not load the ${layerName} boundaries. Check your connection.`} download={download} />;
    }

    if (boundaryGeojson === null) {
        return null;
    }

    return (
        <GeoJSON
            ref={layerRef}
            attribution={BOUNDARY_ATTRIBUTION}
            data={boundaryGeojson}
            style={style}
            onEachFeature={(feature, layer) => {
                const name = feature?.properties?.[nameProperty];
                if (name) {
                    layer.bindTooltip(name, {
                        permanent: true,
                        direction: 'center',
                        className: `boundary-label ${labelClassName}`,
                    });
                }
            }}
        />
    );
}

export function RegionBoundaryLayer(): JSX.Element {
    const { region } = useDisplayPreferences();
    return (
        <AdminBoundaryLayer
            enabled={region}
            layerName="region"
            geometryUrl="/geometries/Gh_adm_bnd_L1.geojson"
            nameProperty="ADM1_EN"
            labelClassName="region-label"
            showLabelsAtZoom={zoom => zoom <= REGION_LABEL_MAX_ZOOM}
            // heavier than the districts' line, so it still reads as a region boundary where a district boundary
            // is drawn over it (ADR-0039)
            style={{color: '#e05a00', fill: false, weight: 4, opacity: 1}}
        />
    );
}

export function DistrictBoundaryLayer(): JSX.Element {
    const { district } = useDisplayPreferences();
    return (
        <AdminBoundaryLayer
            enabled={district}
            layerName="district"
            geometryUrl="/geometries/Gh_adm_bnd_L2.geojson"
            nameProperty="labels"
            labelClassName="district-label"
            showLabelsAtZoom={zoom => zoom >= DISTRICT_LABEL_MIN_ZOOM}
            style={{color: '#888', fill: false, weight: 1, opacity: 1}}
        />
    );
}
