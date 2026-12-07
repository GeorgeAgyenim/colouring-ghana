/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * Age & History's survival questions came from Colouring London with buttons that laid the Ordnance Survey's
 * 1890s map of London over the map. Over Ghana that map shows nothing, so the page no longer offers it. The
 * survival questions stay: they compare a building with any historical map. The inferred age map's note no
 * longer says London's street networks were used.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { Category } from '../../../config/categories-config';
import { categoryMapsConfig } from '../../../config/category-maps-config';
import { categoryUiConfig } from '../../../config/category-ui-config';
import { Building } from '../../../models/building';

const building = {
    building_id: 1,
    geometry_id: 1,
    revision_id: '1',
    verified: {},
} as unknown as Building;

function ageHistoryOnServer(): string {
    const Container = categoryUiConfig[Category.AgeHistory];
    // `sc=7` opens the Survival Tracking group, where the 1890s map buttons were.
    return renderToStaticMarkup(
        <StaticRouter location={`/edit/${Category.AgeHistory}/1?sc=7`} context={{}}>
            <Container
                title={Category.AgeHistory}
                cat={Category.AgeHistory}
                intro=""
                help=""
                mode="edit"
                building={building}
                user_verified={{}}
                onBuildingUpdate={() => undefined}
                onUserVerifiedUpdate={() => undefined}
                mapColourScale={undefined}
                onMapColourScale={() => undefined}
            />
        </StaticRouter>
    );
}

describe('Age & History, as the server renders it', () => {
    const page = ageHistoryOnServer();

    test('still asks about the building\'s survival', () => {
        expect(page).toContain('Survival status');
    });

    test('does not offer the 1890s Ordnance Survey map of London', () => {
        expect(page).not.toMatch(/1890s/);
        expect(page).not.toMatch(/OS historical map/);
    });
});

describe('Age & History\'s maps', () => {
    test('the automatically inferred age map\'s note does not speak of London', () => {
        const legend = categoryMapsConfig[Category.AgeHistory]
            .find(map => map.mapStyle === 'age_inferred').legend;

        expect(legend.disclaimer).toBe(
            'This map shows age data that has been automatically inferred from other kinds of data.'
        );
    });
});
