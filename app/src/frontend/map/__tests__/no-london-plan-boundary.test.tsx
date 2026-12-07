/**
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * The map came from Colouring London with an outline of the London Plan boundary, drawn on every page.
 * Over Ghana it shows nothing, so it is neither drawn nor shipped.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import { apiGet } from '../../apiHelpers';
import { DisplayPreferencesProvider } from '../../displayPreferences-context';
import { ColouringMap } from '../map';

jest.mock('../../apiHelpers');

const LONDON_PLAN_BOUNDARY = '/geometries/boundary-detailed.geojson';

describe('the map has no London Plan boundary', () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const apiGetMock = apiGet as jest.MockedFunction<typeof apiGet>;

    let container: HTMLDivElement;

    beforeEach(async () => {
        // jsdom has no canvas; Leaflet may draw on one. Any drawing call is a no-op.
        HTMLCanvasElement.prototype.getContext = (() =>
            new Proxy({}, { get: () => () => undefined })) as unknown as typeof originalGetContext;

        apiGetMock.mockReset();
        apiGetMock.mockImplementation(() => Promise.resolve({ type: 'FeatureCollection', features: [] }));

        container = document.createElement('div');
        document.body.appendChild(container);
        await act(async () => {
            ReactDOM.render(
                <MemoryRouter>
                    <DisplayPreferencesProvider>
                        <ColouringMap
                            mode="view"
                            revisionId="1"
                            onBuildingAction={() => undefined}
                            mapColourScale={undefined}
                            onMapColourScale={() => undefined}
                            categoryMapDefinitions={[]}
                        />
                    </DisplayPreferencesProvider>
                </MemoryRouter>,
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
    });

    test('the map does not download the London Plan boundary', () => {
        expect(apiGetMock).not.toHaveBeenCalledWith(LONDON_PLAN_BOUNDARY);
    });

    test('the site does not ship the London Plan boundary file', () => {
        expect(fs.existsSync(path.join(__dirname, '../../../../public', LONDON_PLAN_BOUNDARY))).toBe(false);
    });
});
