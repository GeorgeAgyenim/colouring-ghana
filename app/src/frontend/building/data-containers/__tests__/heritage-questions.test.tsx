/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/30-heritage-question-for-ghana.md (ADR-0037)
 *
 * The national monument question is asked in plain words, and how the contributor knows goes in a source type
 * (with links for a record or website). A second question asks whether a community, chief, religious group or
 * district assembly regards the building as important. It can reveal sacred places, so it is shown only when
 * the city setting communityHeritageQuestion is on, and no map colours it.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { commonSourceTypes, dataFields } from '../../../config/data-fields-config';
import { Category } from '../../../config/categories-config';
import { categoryMapsConfig } from '../../../config/category-maps-config';

const realConfig = jest.requireActual('../../../../cc-config.json');

const personalKnowledge = commonSourceTypes[0];
const governmentRecord = 'Central government record/online database';

/** The Planning & Conservation category as the server renders it, with the city setting given. */
function planningPage(building: Record<string, unknown>, communityHeritageQuestion: boolean): string {
    let page = '';
    jest.isolateModules(() => {
        jest.doMock('../../../../cc-config.json', () => ({ ...realConfig, communityHeritageQuestion }));
        // a fresh copy of the containers, so that they read the mocked setting
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { categoryUiConfig } = require('../../../config/category-ui-config');
        const Container = categoryUiConfig[Category.PlanningConservation];
        page = renderToStaticMarkup(
            <StaticRouter location={`/edit/${Category.PlanningConservation}/1`} context={{}}>
                <Container
                    title="Planning"
                    cat={Category.PlanningConservation}
                    intro=""
                    help=""
                    mode="edit"
                    building={{ building_id: 1, geometry_id: 1, revision_id: '1', verified: {}, ...building }}
                    user_verified={{}}
                    onBuildingUpdate={() => undefined}
                    onUserVerifiedUpdate={() => undefined}
                    mapColourScale={undefined}
                    onMapColourScale={() => undefined}
                />
            </StaticRouter>
        );
    });
    return page;
}

describe('the national monument question', () => {
    test('is asked in plain words and names no body as the one that declares', () => {
        const page = planningPage({}, false);

        expect(page).toContain('Is this building a national monument?');
        expect(page).not.toContain('declared by the Ghana Museums and Monuments Board');
    });

    test('gives as examples only buildings confirmed as national monuments', () => {
        // Forts and castles and the Asante shrine houses are confirmed by UNESCO and the GMMB; no source
        // checked shows the northern mosques (Larabanga) were formally declared.
        const tooltip = dataFields.planning_listed.tooltip;

        expect(tooltip).toContain('the forts and castles');
        expect(tooltip).toContain('the Asante shrine houses');
        expect(tooltip).not.toContain('Larabanga');
    });

    test('asks for no source until it is answered', () => {
        expect(planningPage({}, false)).not.toContain('id="planning_listed_source_type"');
    });

    test('once answered, asks how the contributor knows from the standard source list', () => {
        const page = planningPage({ planning_listed: false }, false);

        expect(page).toContain('id="planning_listed_source_type"');
        for (const source of commonSourceTypes) {
            expect(page).toContain(source);
        }
    });

    test('asks for links for a government record, not for personal knowledge', () => {
        expect(planningPage({ planning_listed: true, planning_listed_source_type: governmentRecord }, false))
            .toContain('id="planning_listed_source_links"');
        expect(planningPage({ planning_listed: true, planning_listed_source_type: personalKnowledge }, false))
            .not.toContain('id="planning_listed_source_links"');
    });
});

describe('the Ghana Museums and Monuments Board', () => {
    const whoItIs = 'the government agency that looks after Ghana\'s museums and national monuments';

    test('is explained where the building page names it', () => {
        // the server writes the apostrophe as an HTML entity
        const page = planningPage({}, false).replace(/&#x27;/g, '\'');

        expect(page).toContain(`Ghana Museums and Monuments Board</a>, ${whoItIs}`);
    });

    test('is never shortened to GMMB', () => {
        const legends = JSON.stringify(categoryMapsConfig[Category.PlanningConservation]);

        expect(planningPage({}, true) + legends + JSON.stringify(dataFields)).not.toMatch(/\bGMMB\b/);
    });
});

describe('the World Heritage Site identifier', () => {
    test('shows a Ghanaian property as its example', () => {
        // 34 is Forts and Castles, Volta, Greater Accra, Central and Western Regions (whc.unesco.org/en/list/34).
        // The London value, 488, is the Tower of London.
        expect(dataFields.planning_world_list_id.example).toBe('34');
    });
});

describe('the question on importance to a community', () => {
    const answered = {
        heritage_community_importance: true,
        heritage_community_importance_source_type: governmentRecord,
    };

    test('is not shown while the city setting is off', () => {
        const page = planningPage(answered, false);

        expect(page).not.toContain('culturally or historically important');
        expect(page).not.toContain('Who recognises it?');
        expect(page).not.toContain('custodians');
        expect(page).not.toContain('heritage_community');
    });

    test('is shown with its guidance when the setting is on', () => {
        const page = planningPage({}, true);

        expect(page).toContain('Do local people, a chief or traditional council, a religious community or the district assembly regard this building as culturally or historically important?');
        expect(page).toContain('Please do not add places that their custodians want kept private, and do not write personal names.');
        expect(page).not.toContain('Who recognises it?');
    });

    test('once answered yes, asks who recognises it, why, and how the contributor knows', () => {
        const page = planningPage(answered, true);

        expect(page).toContain('Who recognises it? (tick any that apply)');
        for (const who of [
            'Chief or traditional council',
            'Family or clan',
            'Religious community',
            'Local residents',
            'District or municipal assembly',
            'Other',
        ]) {
            expect(page).toContain(who);
        }
        expect(page).toContain('Why is it important? (optional)');
        expect(page).toContain('maxLength="300"');
        expect(page).toContain('id="heritage_community_importance_source_type"');
        expect(page).toContain('id="heritage_community_importance_source_links"');
    });
});
