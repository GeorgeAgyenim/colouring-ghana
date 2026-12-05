/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/28-ghana-adaptation-leftovers.md (ADR-0036)
 *
 * The UPRN and TOID are Ordnance Survey identifiers for buildings in Great Britain; Ghana has neither. The
 * building page does not ask for them, the API has no endpoints that look buildings up by them, and the
 * Ordnance Survey licence page is gone. The server's own page route (src/frontendRoute.tsx) is used; the
 * database is replaced, so nothing here can reach one.
 */
import { Request, Response } from 'express';

import buildingsRouter from '../api/routes/buildingsRouter';

const assetsManifest = '/test-assets-manifest.json';

jest.mock('/test-assets-manifest.json', () => ({ client: { js: '/static/js/client.js' } }), { virtual: true });

// A building that still holds a TOID in the database, as some do from the London import.
const building = {
    building_id: 1,
    geometry_id: 1,
    revision_id: '1',
    ref_toid: 'osgb1000000000000001',
    ref_osm_id: '123456',
    verified: {},
};

jest.mock('../api/services/building/base', () => ({
    getBuildingById: (id: number) => Promise.resolve(id === 1 ? { ...building } : undefined),
    getBuildingPlanningDataById: () => Promise.resolve([]),
    getLatestRevisionId: () => Promise.resolve('1'),
    getUserVerifiedAttributes: () => Promise.resolve({}),
}));

jest.mock('../api/services/user', () => ({
    getUserById: () => Promise.resolve(undefined),
}));

/** The part of the page React drew, for a visitor who is not signed in. */
async function drawnPage(address: string): Promise<string> {
    const frontendRoute = (await import('../frontendRoute')).default;
    const html: string = await new Promise((resolve, reject) => {
        const res = {
            status() { return res; },
            send(sent: string) { resolve(sent); return res; },
            redirect(to: string) { reject(new Error(`redirected to ${to}`)); return res; },
        };
        const req = { url: address, session: {} };
        frontendRoute(req as unknown as Request, res as unknown as Response, reject);
    });
    return html.slice(html.indexOf('<div id="root">'), html.indexOf('window.__PRELOADED_STATE__'));
}

const ordnanceSurveyWords = /UPRN|TOID|Ordnance Survey|ordnancesurvey/i;

describe('Ordnance Survey identifiers', () => {
    const originalEnv = { ...process.env };

    beforeAll(() => {
        // read when the page route is loaded, so set before the first drawnPage
        process.env.RAZZLE_ASSETS_MANIFEST = assetsManifest;
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('the building\'s location section asks for the OpenStreetMap ID only', async () => {
        const page = await drawnPage('/view/location/1?sc=3');

        expect(page).toContain('Individual Building/Property ID');
        expect(page).toContain('123456');
        expect(page).not.toMatch(ordnanceSurveyWords);
    });

    test('the Ordnance Survey licence page is not found', async () => {
        const page = await drawnPage('/ordnance-survey-licence.html');

        expect(page).toContain('Page not found');
        expect(page).not.toMatch(ordnanceSurveyWords);
    });

    test('the API has no endpoints that look buildings up by UPRN or TOID', () => {
        const paths = buildingsRouter.stack.map(layer => layer.route?.path);

        expect(paths).toContain('/:building_id.json');
        expect(paths).not.toContain('/reference');
        expect(paths).not.toContain('/:building_id/uprns.json');
    });
});
