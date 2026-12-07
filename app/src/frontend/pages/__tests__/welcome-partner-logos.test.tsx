/**
 * Ticket: docs/tickets/location-search/issues/29-remaining-london-leftovers.md
 *
 * The welcome page's partners image came from Colouring London with four logos: The Bartlett UCL, Ordnance
 * Survey, Historic England and the Greater London Authority ("Supported by Mayor of London"). Only The Bartlett
 * UCL's logo is kept, cropped into its own image, and it sits beside Loughborough University's logo. Each
 * image's description (alt text), which screen readers read out, names only the logo it shows.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import Welcome from '../welcome';

const UCL = 'Colouring Cities collaborating organisations: The Bartlett UCL';
const LOUGHBOROUGH = 'Colouring Cities collaborating organisations: Loughborough University';

/** The welcome page as the server renders it. */
function welcomePage(): HTMLElement {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(
        <StaticRouter location="/">
            <Welcome />
        </StaticRouter>
    );
    return page;
}

function imageWithDescription(page: HTMLElement, description: string): HTMLImageElement {
    const image = Array.from(page.querySelectorAll('img')).find(img => img.getAttribute('alt') === description);
    expect(image).toBeDefined();
    return image;
}

describe('the welcome page\'s partner logos', () => {
    test('show The Bartlett UCL and Loughborough University side by side, in one row', () => {
        const page = welcomePage();

        const ucl = imageWithDescription(page, UCL);
        const loughborough = imageWithDescription(page, LOUGHBOROUGH);

        expect(ucl.parentElement).toBe(loughborough.parentElement);
        expect(ucl.parentElement.querySelectorAll('img')).toHaveLength(2);
    });

    test('no longer show Ordnance Survey, Historic England or the Greater London Authority', () => {
        const page = welcomePage();
        const images = Array.from(page.querySelectorAll('img'))
            .map(img => `${img.getAttribute('alt')} ${img.getAttribute('src')}`).join(' ');

        expect(images).not.toMatch(/Ordnance Survey|Historic England|Greater London Authority|\bGLA\b|Mayor/);
        expect(images).not.toContain('supporter-logos.png');
    });
});
