/**
 * Downloading a map layer's GeoJSON file the first time it is switched on, shared by the Regions, Districts and
 * Flood zones layers. Moved here from admin-boundary-layer.tsx when the flood zones layer came; the only change is
 * that the console message names the layer it failed for.
 * Tickets: docs/tickets/location-search/issues/02-boundary-layer-blank-after-quick-toggle.md,
 * docs/tickets/location-search/issues/12-boundary-download-failure-is-shown.md
 *
 * The file is fetched the first time the layer is switched on and then kept, so the files are never downloaded
 * for visitors who never turn the layer on. A response that arrives while the layer is switched off is kept too, so
 * switching it back on draws it without a second download. If the download fails, or the answer is not a feature
 * collection, the layer says so in a message over the map with a "Try again" button, for as long as it is switched
 * on. Switching it off and on again also tries again.
 */
import type { GeoJsonObject } from 'geojson';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { useMap } from 'react-leaflet';

import { apiGet } from '../../apiHelpers';
import { LayerEnablementState } from '../../config/map-config';
import { getMapMessageBox } from '../map-messages';

export interface LayerDownload {
    /** The file, once it has arrived; null until then. */
    data: GeoJsonObject | null;
    /** The last download failed while the layer was on: say so. */
    failed: boolean;
    /** A download is on its way: "Try again" says so rather than starting another. */
    downloading: boolean;
    /** Starts the download again (the "Try again" button). */
    retry: () => void;
}

/**
 * The layer's file at `geometryUrl` (under public/, through apiGet so the site's base path is kept), fetched once
 * the layer is first `enabled`. `description` names the layer in the console when a download fails.
 */
export function useLayerDownload(enabled: LayerEnablementState, geometryUrl: string, description: string): LayerDownload {
    const [data, setData] = useState<GeoJsonObject>(null);
    const [failed, setFailed] = useState(false);
    // true while a download is on its way; "Try again" says so instead of starting another
    const [downloading, setDownloading] = useState(false);
    const requestedRef = useRef(false);
    const mountedRef = useRef(true);
    // whether the layer is switched on now, read when a download fails
    const enabledRef = useRef(enabled);

    // Only removal of the component makes a late response unwanted; switching
    // the layer off does not.
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    // Starts the download unless one is on its way or the file is already
    // here. Used when the layer is switched on and by the "Try again" button.
    const download = useCallback(() => {
        if (requestedRef.current) {
            return;
        }
        requestedRef.current = true;
        // The message, if shown, stays until the outcome is known: the button
        // keeps the keyboard focus, and a second failure needs no new message.
        setDownloading(true);

        apiGet(geometryUrl)
            .then(answer => {
                // apiGet does not look at the HTTP status, so an error written
                // as JSON arrives here as well. Only layer data is kept.
                if (answer?.type !== 'FeatureCollection' || !Array.isArray(answer.features)) {
                    throw new Error('The answer is not a GeoJSON feature collection');
                }
                if (mountedRef.current) {
                    setData(answer as GeoJsonObject);
                    setFailed(false);
                    setDownloading(false);
                }
            })
            .catch(err => {
                // Allow another try rather than staying blank for good.
                requestedRef.current = false;
                console.error(`Failed to load ${description} ${geometryUrl}`, err);
                if (mountedRef.current) {
                    setDownloading(false);
                    // A failure while the layer is switched off is not shown:
                    // switching it on tries again anyway.
                    if (enabledRef.current === 'enabled') {
                        setFailed(true);
                    }
                }
            });
    }, [geometryUrl, description]);

    useEffect(() => {
        enabledRef.current = enabled;
        if (enabled === 'enabled') {
            download();
        } else {
            // A failure belongs to the switch-on it happened in. Forgetting it
            // when the layer is switched off means the old message is not put
            // back on the map, and announced again, at the next switch-on.
            setFailed(false);
        }
    }, [enabled, download]);

    return { data, failed, downloading, retry: download };
}

/** The message over the map when a layer's file could not be downloaded, with "Try again". */
export const LayerDownloadFailure: React.FC<{ text: string, download: LayerDownload }> = ({ text, download }) => {
    const map = useMap();
    return ReactDOM.createPortal(
        <div className="map-message alert alert-warning" role="alert">
            {text}
            <button
                className="btn btn-sm btn-outline-dark"
                type="button"
                aria-disabled={download.downloading}
                onClick={download.retry}
            >
                {download.downloading ? 'Trying again…' : 'Try again'}
            </button>
        </div>,
        getMapMessageBox(map)
    );
};
