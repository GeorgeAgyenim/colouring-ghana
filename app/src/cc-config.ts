import { StringNullableChain } from "lodash";

export interface CCConfig
{
    cityName: string;                           // City name (i.e. "Colouring {City Name}")
    institution: string;                        // Institution responsible for managing the local platform (i.e. "The University of...")
    projectBlurb: string;                       // Description used on homepage
    siteUrl: string;                            // Public address of the site, without a trailing slash; link previews (og:url, og:image) are built from it
    
    githubURL: string;                          // URL of the project's GitHub repository
    manualURL: string;                          // Link to the project's page in the Open Manual (i.e. https://github.com/colouring-cities/manual/wiki/M3.-COLOURING-BRITAIN)
    privacyStatement: string;                   // Privacy statement, including where data is stored
    
    initialMapPosition: [number, number];       // Initial location of the map [latitude, longitude]
    initialZoomLevel: number;                   // Initial Zoom Level 

    postcode: string;                           // Alternative for "Postcode" text (i.e. "Zip Code")

    bbox: [number, number, number, number];     // Bounding box of generated tiles, in CRS epsg:3857 in form: [w, s, e, n]
    basemapTileUrl: string;
    baseAttribution: string;

    communityHeritageQuestion?: boolean;        // Show and accept the question on a building's importance to a community (can reveal sacred places; ADR-0037)

    /**
     * Town boundaries for the Towns map layer, drawn as outlines between the districts and the zones (ADR-0039,
     * ADR-0040). Leave it out while there is no town file: the map then has no Towns switch. To add towns, put the
     * GeoJSON file (WGS 84 longitude/latitude, a FeatureCollection of Polygon or MultiPolygon features; points and
     * lines in it are left out) under public/geometries/, fill in all three values, and redeploy. An entry with a
     * value missing stops the site at start, rather than draw towns uncredited. Every town's name is placed on the
     * map from zoom 14, so the file suits up to a few hundred towns, like the districts file (261); thousands would
     * first need labels limited to the towns in view.
     */
    townBoundaries?: {
        url: string;                            // Path of the file under public/, e.g. "/geometries/towns.geojson"
        nameProperty: string;                   // Feature property holding the town's name, shown as its label
        attribution: string;                    // Credit for the data, shown in the map's corner while the layer is on (HTML allowed)
    };
}

