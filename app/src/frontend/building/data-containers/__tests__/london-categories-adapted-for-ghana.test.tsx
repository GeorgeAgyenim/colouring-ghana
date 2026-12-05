/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/28-ghana-adaptation-leftovers.md (ADR-0036)
 *
 * Planning & Conservation and Energy Performance came from the London project. What does not fit Ghana is gone
 * (GLA planning zones, England's heritage registers, UK energy certificates, BREEAM); what does is kept and
 * worded for Ghana (national monuments, World Heritage Sites, conservation areas, the Physical Planning
 * Department's applications, solar panels). The categories and their maps' legends are checked as the server
 * renders them, with every yes/no answered "yes" so that the follow-up questions are drawn too.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { Category } from '../../../config/categories-config';
import { categoryMapsConfig } from '../../../config/category-maps-config';
import { categoryUiConfig } from '../../../config/category-ui-config';
import { Building } from '../../../models/building';

const recentApplication = {
    uprn: '1',
    building_id: 1,
    data_source: 'Physical Planning Department',
    status: 'Submitted',
    decision_date: null,
    registered_with_local_authority_date: new Date().toISOString().slice(0, 10),
    description: 'Extension',
    address: 'Adum, Kumasi',
};

const building = {
    building_id: 1,
    geometry_id: 1,
    revision_id: '1',
    verified: {},
    planning_data: [recentApplication],
    planning_crowdsourced_site_completion_status: true,
    planning_missing_data: true,
    planning_heritage_at_risk: true,
    planning_world_heritage_site: true,
    planning_listed: true,
    planning_local_list: true,
    planning_in_conservation_area: true,
    planning_in_apa: true,
    planning_scientific_interest: true,
    planning_historic_area_assessment: true,
    energy_solar: true,
} as unknown as Building;

function renderOnServer(cat: Category): string {
    const Container = categoryUiConfig[cat];
    return renderToStaticMarkup(
        <StaticRouter location={`/edit/${cat}/1`} context={{}}>
            <Container
                title={cat}
                cat={cat}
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

/** The category's markup and its maps' legends, as one text. */
function categoryAndLegends(cat: Category): string {
    return renderOnServer(cat) + JSON.stringify(categoryMapsConfig[cat]);
}

const londonWords = [
    'London',
    'GLA',
    'Greater London',
    'Historic England',
    'Heritage List for England',
    'Datahub',
    'borough',
    'local authority',
    'local authorities',
    'Listed building',
    'listed building',
    'Grade I',
    'Archaeological Priority',
    'Scientific Interest',
    'Heritage at Risk',
    'Housing Zone',
    'Enterprise Zone',
    'Protected Vista',
    'EPC',
    'Display Energy',
    'DEC Rating',
    'BREEAM',
];

describe.each([
    Category.PlanningConservation,
    Category.EnergyPerformance,
])('%s, as the server renders it', cat => {
    const page = categoryAndLegends(cat);

    test.each(londonWords)('does not contain "%s"', word => {
        expect(page).not.toMatch(new RegExp(`\\b${word}\\b`));
    });
});

describe('Planning & Conservation keeps what fits Ghana', () => {
    const page = renderOnServer(Category.PlanningConservation);

    test('asks whether the building is a national monument declared by the GMMB', () => {
        expect(page).toContain('Is this building a national monument (declared by the Ghana Museums and Monuments Board)?');
    });

    test('asks about World Heritage Sites and conservation areas', () => {
        expect(page).toContain('Is the building part of a World Heritage Site?');
        expect(page).toContain('Is the building in a conservation area?');
    });

    test('shows the Physical Planning Department\'s applications', () => {
        expect(page).toContain('Official Data');
        expect(page).toContain('Physical Planning Department');
        expect(page).toContain('Extension');
    });

    test('the protected buildings map shows national monuments', () => {
        const legend = categoryMapsConfig[Category.PlanningConservation]
            .find(map => map.mapStyle === 'planning_combined').legend;

        expect(legend.elements.map(key => ('text' in key) ? key.text : key.subtitle)).toEqual([
            'In Conservation Area',
            'National monument',
            'In World Heritage Site',
        ]);
    });
});

describe('Energy Performance keeps solar panels', () => {
    test('asks whether the building has solar panels, and maps them', () => {
        expect(renderOnServer(Category.EnergyPerformance)).toContain('Does the building have solar panels?');
        expect(categoryMapsConfig[Category.EnergyPerformance].map(map => map.mapStyle)).toEqual(['energy_solar']);
    });
});
