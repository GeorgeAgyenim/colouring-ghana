/**
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * Each Age & History section with its own map has a button that colours the map by that section's answers.
 * Survival Tracking lost its buttons with London's 1890s map, so it gets one of its own: "Click to show
 * survival status." It is not shown while the map already shows survival status.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import { Category } from '../../../config/categories-config';
import { BuildingMapTileset } from '../../../config/tileserver-config';
import { categoryUiConfig } from '../../../config/category-ui-config';
import { Building } from '../../../models/building';
import { apiGet } from '../../../apiHelpers';

// The section also asks the server for the building's latest edits; here the answer is an empty history.
jest.mock('../../../apiHelpers');
(apiGet as jest.MockedFunction<typeof apiGet>).mockResolvedValue({ history: [] });

const BUTTON_TEXT = 'Click to show survival status.';

describe('Survival Tracking\'s map button', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
    });

    /** Shows Age & History with Survival Tracking open, the map coloured by the given map. */
    async function showSurvivalTracking(
        mapColourScale: BuildingMapTileset,
        onMapColourScale: (map: BuildingMapTileset) => void
    ): Promise<void> {
        const Container = categoryUiConfig[Category.AgeHistory];
        // Waits for the section's edit history request to settle too.
        await act(async () => {
            ReactDOM.render(
                <MemoryRouter initialEntries={[`/view/${Category.AgeHistory}/1?sc=7`]}>
                    <Container
                        title={Category.AgeHistory}
                        cat={Category.AgeHistory}
                        intro=""
                        help=""
                        mode="view"
                        building={{ building_id: 1, revision_id: '1', verified: {} } as unknown as Building}
                        user_verified={{}}
                        onBuildingUpdate={() => undefined}
                        onUserVerifiedUpdate={() => undefined}
                        mapColourScale={mapColourScale}
                        onMapColourScale={onMapColourScale}
                    />
                </MemoryRouter>,
                container
            );
        });
    }

    function survivalButton(): HTMLButtonElement | undefined {
        return Array.from(container.querySelectorAll('button'))
            .find(button => button.textContent.trim() === BUTTON_TEXT);
    }

    test('colours the map by survival status', async () => {
        const onMapColourScale = jest.fn();
        await showSurvivalTracking('date_year', onMapColourScale);

        expect(survivalButton()).toBeDefined();
        act(() => {
            survivalButton().click();
        });

        expect(onMapColourScale).toHaveBeenCalledWith('survival_status');
    });

    test('is not shown while the map already shows survival status', async () => {
        await showSurvivalTracking('survival_status', () => undefined);

        expect(survivalButton()).toBeUndefined();
    });
});
