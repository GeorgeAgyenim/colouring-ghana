/**
 * Code links go to the Colouring Ghana repository, and no page links to GitHub issues or discussions.
 * The Colouring Ghana repository has Issues and Discussions turned off, so such links would lead to a
 * missing page; people reach the Department of Geomatic Engineering by email instead (PM, 2026-12-07).
 * The map's credit line names Colouring Ghana contributors and OpenStreetMap, which supplies the
 * building footprints and the basemap.
 *
 * Each page is read from the HTML the server would send (the whole app, header included).
 * Ticket: docs/tickets/location-search/issues/20-privacy-policy-and-contact-page.md (comment of 7 December 2026)
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { App } from '../frontend/app';
import { User } from '../frontend/models/user';
import { CCConfig } from '../cc-config';
const config: CCConfig = require('../cc-config.json');

const ghanaRepository = 'https://github.com/GeorgeAgyenim/colouring-ghana';

const loggedInUser = {
    username: 'test-user',
    email: 'test-user@example.org',
    registered: new Date(0),
    api_key: 'test-key'
} as User;

/** Addresses of every link on the page at the given address, as the server sends it. */
function linkAddressesAt(address: string, user?: User): string[] {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(
        <StaticRouter location={address} context={{}}>
            <App user={user} revisionId="0" />
        </StaticRouter>
    );
    return Array.from(page.querySelectorAll('a')).map(a => a.getAttribute('href') ?? '');
}

test('the map credits Colouring Ghana contributors and OpenStreetMap for footprints and basemap', () => {
    expect(config.baseAttribution).toBe(
        'Building attribute data © Colouring Ghana contributors. Building footprints and basemap © '
        + '<a href=https://www.openstreetmap.org/copyright>OpenStreetMap contributors</a>.'
    );
});

describe.each([
    ['welcome', '/', undefined],
    ['log-in', '/login.html', undefined],
    ['sign-up', '/sign-up.html', undefined],
    ['account', '/my-account.html', loggedInUser],
    ['contact', '/contact.html', undefined],
    ['privacy policy', '/privacy-policy.html', undefined],
    ['data extracts', '/data-extracts.html', undefined],
])('the %s page', (_name, address, user) => {
    const links = linkAddressesAt(address, user);

    test('has no link to GitHub issues or discussions', () => {
        const issueOrDiscussionLinks = links.filter(href =>
            href.includes('github.com') && /\/(issues|discussions)\b/.test(href)
        );
        expect(issueOrDiscussionLinks).toEqual([]);
    });

    test('has no link to the upstream code repository', () => {
        expect(links.filter(href => href.includes('colouring-cities/colouring-core'))).toEqual([]);
    });

    test('links the open code to the Colouring Ghana repository (header menu)', () => {
        expect(links).toContain(ghanaRepository);
    });
});

test('the data extracts page licenses and credits the data to Colouring Ghana, not Colouring Cities', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(
        <StaticRouter location="/data-extracts.html" context={{}}>
            <App revisionId="0" />
        </StaticRouter>
    );
    const text = page.querySelector('.main-col').textContent;
    expect(text).toContain('(ODbL) by Colouring Ghana contributors');
    expect(text).toContain('credit Colouring Ghana and our contributors');
    expect(text).not.toContain('Colouring Cities');
});
