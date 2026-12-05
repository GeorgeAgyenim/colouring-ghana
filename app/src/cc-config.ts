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
}

