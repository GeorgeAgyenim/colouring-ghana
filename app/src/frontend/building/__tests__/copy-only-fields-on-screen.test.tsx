/**
 * "Copy" in a building category copies only fields the contributor can see in that category, and pastes
 * exactly the ones they left ticked.
 * Ticket: docs/tickets/location-search/issues/35-copy-pastes-fields-not-on-screen.md
 *
 * What "Copy selected" links to is what a paste writes: the paste page sends the link's `data` to every
 * building clicked. So most tests read that link; one follows it to the paste page and pastes.
 *
 * Every category is rendered with its real fields, in view and edit mode, for a building that has a value in every
 * field. A field is on screen when the category shows it with a "Copy" tick box. Fields inside a closed
 * group count: the group is one click away and its fields are on the page.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { parse as parseQuery } from 'query-string';

import { App } from '../../app';
import { categoryUiConfig } from '../../config/category-ui-config';
import { dataFields } from '../../config/data-fields-config';
import { Building } from '../../models/building';

/** The paste page's map, which cannot be loaded here: a stand-in that keeps the click callback it is given. */
let mockMapProps: { onBuildingAction: (building: Building) => void };

jest.mock('../../map/map', () => ({
    ColouringMap: (props) => {
        mockMapProps = props;
        return null;
    }
}));

/** A building with a value in every field the site defines. */
function buildingWithEveryField(values: Record<string, unknown> = {}): Building {
    const building = { building_id: 123, revision_id: '1', verified: {} };
    for (const key of Object.keys(dataFields)) {
        building[key] = dataFields[key].example;
    }
    // official planning applications come from a data feed, with real dates; the example has empty ones
    building['planning_data'] = [];
    Object.assign(building, values);
    return building as unknown as Building;
}

describe('copying from a building category', () => {
    const originalFetch = global.fetch;

    let container: HTMLDivElement;

    beforeEach(() => {
        // the category asks the API for the building's latest edit; no answer matters here
        global.fetch = jest.fn(() => new Promise(() => undefined)) as unknown as typeof fetch;

        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
        global.fetch = originalFetch;
    });

    function showCategory(cat: string, values: Record<string, unknown> = {}, mode: 'view' | 'edit' = 'edit'): void {
        const Container = categoryUiConfig[cat];
        act(() => {
            ReactDOM.render(
                <MemoryRouter initialEntries={[`/${mode}/${cat}/123`]}>
                    <Container
                        title=""
                        cat={cat}
                        intro=""
                        help=""
                        mode={mode}
                        building={buildingWithEveryField(values)}
                        user_verified={{}}
                        user={{ username: 'test-user' }}
                        onBuildingUpdate={() => undefined}
                        onUserVerifiedUpdate={() => undefined}
                        mapColourScale={undefined}
                        onMapColourScale={() => undefined}
                    />
                </MemoryRouter>,
                container
            );
        });
    }

    function click(element: Element): void {
        act(() => {
            element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
    }

    function startCopying(): void {
        const copyButton = Array.from(container.querySelectorAll('.section-header .icon-button.copy'))
            .find(button => button.textContent === 'Copy');
        click(copyButton);
    }

    /** The "Copy" tick boxes on screen, by the field each one belongs to. */
    function tickBoxes(): Map<string, HTMLInputElement> {
        const boxes = new Map<string, HTMLInputElement>();
        container.querySelectorAll('.data-title').forEach(title => {
            const box = title.querySelector<HTMLInputElement>('.icon-button.copy input[type="checkbox"]');
            if (box) {
                boxes.set(title.querySelector('label[for]').getAttribute('for'), box);
            }
        });
        return boxes;
    }

    /** The values "Copy selected" would paste, read from its link the way the paste page reads it. */
    function copySelectedLink(): string {
        return Array.from(container.querySelectorAll('a.icon-button.copy'))
            .find(a => a.textContent === 'Copy selected')
            .getAttribute('href');
    }

    function valuesToPaste(): Record<string, unknown> {
        const href = copySelectedLink();
        // the paste page reads the address after the router has split off any "#..." part
        const search = href.slice(href.indexOf('?')).split('#')[0];
        return JSON.parse(parseQuery(search).data as string);
    }

    /** The fields "Copy selected" would paste. */
    function fieldsToPaste(): string[] {
        return Object.keys(valuesToPaste()).sort();
    }

    function tickedFields(): string[] {
        return Array.from(tickBoxes()).filter(([, box]) => box.checked).map(([slug]) => slug).sort();
    }

    const everyCategoryInEveryMode = Object.keys(categoryUiConfig)
        .flatMap(cat => ['view', 'edit'].map(mode => [cat, mode] as [string, 'view' | 'edit']));

    test.each(everyCategoryInEveryMode)('%s (%s): pastes exactly the fields ticked on screen', (cat, mode) => {
        showCategory(cat, {}, mode);
        startCopying();

        expect(tickBoxes().size).toBeGreaterThan(0);
        expect(fieldsToPaste()).toEqual(tickedFields());
    });

    test('a field labelled with the category in the field definitions but not shown there is not pasted', () => {
        // planning_housing_zone is defined under Urban Infrastructure, which does not show it
        expect(dataFields.planning_housing_zone.category).toBe('urban-infrastructure');

        showCategory('urban-infrastructure');
        startCopying();

        expect(tickBoxes().has('planning_housing_zone')).toBe(false);
        expect(fieldsToPaste()).not.toContain('planning_housing_zone');
    });

    test('a field shown in the category but labelled with another one is ticked, and pasted', () => {
        // context_street_width is defined under Energy Performance, and shown in Urban Infrastructure
        expect(dataFields.context_street_width.category).toBe('energy-performance');

        showCategory('urban-infrastructure');
        startCopying();

        expect(tickBoxes().get('context_street_width').checked).toBe(true);
        expect(fieldsToPaste()).toContain('context_street_width');
    });

    test('pasting onto a building sends exactly the ticked fields shown in the category', async () => {
        showCategory('urban-infrastructure');
        startCopying();
        click(tickBoxes().get('context_street_width'));
        const ticked = tickedFields();
        const pastePage = copySelectedLink();

        // follow the link to the paste page, signed in, and click building 7 on the map
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        const sentBodies: { attributes: Record<string, unknown> }[] = [];
        global.fetch = jest.fn((url: string, options: RequestInit) => {
            if (options.method === 'POST') {
                sentBodies.push(JSON.parse(options.body as string));
                return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ revision_id: '2' }) });
            }
            const body = url.endsWith('/api/users/me') ? { username: 'test-user' } : {};
            return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve(body) });
        }) as unknown as typeof fetch;
        await act(async () => {
            ReactDOM.render(
                <MemoryRouter initialEntries={[pastePage]}>
                    <App revisionId="1" user={{ username: 'test-user' }} />
                </MemoryRouter>,
                container
            );
        });
        await act(async () => {
            mockMapProps.onBuildingAction({ building_id: 7 } as Building);
        });

        expect(sentBodies).toHaveLength(1);
        expect(Object.keys(sentBodies[0].attributes).sort()).toEqual(ticked);
        expect(ticked).not.toContain('context_street_width');
        expect(ticked).not.toContain('planning_housing_zone');
    });

    test('a field the contributor unticks is not pasted, and is pasted again when ticked', () => {
        showCategory('urban-infrastructure');
        startCopying();

        click(tickBoxes().get('context_street_width'));
        expect(tickBoxes().get('context_street_width').checked).toBe(false);
        expect(fieldsToPaste()).not.toContain('context_street_width');

        click(tickBoxes().get('context_street_width'));
        expect(fieldsToPaste()).toContain('context_street_width');
    });

    // found while fixing ticket 35: before, the values went into the paste address as they were, so "&" or "#"
    // in a value cut the copied data short and the paste failed
    test('a copied link with "&", "#", "+" or "%" in it is pasted as it was', () => {
        const link = 'https://example.gh/plans?id=1&page=2+3%20#top';
        showCategory('urban-infrastructure', {
            context_street_width_source_type: 'Website (non-profit)',
            context_street_width_source_links: [link]
        });
        startCopying();

        expect(valuesToPaste().context_street_width_source_links).toEqual([link]);
    });
});
