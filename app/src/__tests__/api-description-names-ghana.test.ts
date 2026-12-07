/**
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * The site publishes a description of its API (public/openapi.yml). It came from Colouring London with
 * London's title and London's server address; it names Colouring Ghana and points at the site that serves it.
 */
import fs from 'fs';
import path from 'path';

const description = fs.readFileSync(path.join(__dirname, '../../public/openapi.yml'), 'utf8');

describe('the published API description', () => {
    test('is titled Colouring Ghana API', () => {
        expect(description).toMatch(/^ {2}title: Colouring Ghana API$/m);
    });

    test('names no London server', () => {
        expect(description).not.toMatch(/London|colouring\.london/i);
    });

    // Relative to where the description is served, so it also holds when the site is served from a sub-path.
    test('points at the API of the site that serves it', () => {
        expect(description).toMatch(/^servers:\n {2}- url: api$/m);
    });
});
