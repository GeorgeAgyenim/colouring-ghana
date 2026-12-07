/*
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * Four zone questions came from Colouring London with help texts quoting the Greater London Authority (GLA)
 * and the London Plan. Their help texts are gone; the questions' titles and saved answers are kept. The land
 * parcel question no longer points to England's land parcel data (INSPIRE index polygons on gov.uk).
 */
import { dataFields } from '../data-fields-config';

const helpTexts: [string, string][] = Object.entries(dataFields)
    .flatMap(([slug, field]) =>
        ('tooltip' in field && typeof field.tooltip === 'string') ? [[slug, field.tooltip] as [string, string]] : []);

describe('help texts', () => {
    test.each(helpTexts)('%s does not quote the GLA or the London Plan', (slug, text) => {
        expect(text).not.toMatch(/\bGLA\b|London Plan|Mayor/);
    });

    test.each(helpTexts)('%s does not point to England\'s government data', (slug, text) => {
        expect(text).not.toMatch(/gov\.uk|INSPIRE/);
    });

    test.each([
        'planning_flood_zone',
        'planning_housing_zone',
        'planning_enterprise_zone',
        'planning_protected_vista',
    ])('%s keeps its question', slug => {
        expect(dataFields[slug].title).toMatch(/^Is the building (inside|in|within) a /);
    });
});
