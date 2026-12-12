/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 * ADR-0050
 *
 * The render inputs name what decides a tile's pixels apart from the data. A style release (here, a new
 * footprint colour in the map style file) must change them; nothing changing must leave them the same.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import { getRenderInputs } from '../renderInputs';

const STYLE_FILE = path.join(__dirname, '..', '..', '..', 'map_styles', 'polygon.xml');

describe('render inputs', () => {
    let dir: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-inputs-'));
    });

    afterEach(() => {
        fs.rmdirSync(dir, { recursive: true });
    });

    function styleCopy(name: string, edit: (style: string) => string = style => style): string {
        const copy = path.join(dir, name);
        fs.writeFileSync(copy, edit(fs.readFileSync(STYLE_FILE, 'utf8')));
        return copy;
    }

    it('stay the same when nothing that is drawn has changed', () => {
        expect(getRenderInputs(styleCopy('a.xml'))).toBe(getRenderInputs(styleCopy('b.xml')));
    });

    it('change when a style release changes the night-mode footprint colour', () => {
        const before = styleCopy('before.xml');
        const after = styleCopy('after.xml', style => style.replace(
            '<PolygonSymbolizer fill="#303044" />',
            '<PolygonSymbolizer fill="#404058" />'
        ));
        expect(fs.readFileSync(after, 'utf8')).toContain('#404058');

        expect(getRenderInputs(after)).not.toBe(getRenderInputs(before));
    });

    it('change when the release brings new database migrations', () => {
        const style = styleCopy('style.xml');
        const previous = process.env.MIGRATIONS_APPLIED;
        try {
            process.env.MIGRATIONS_APPLIED = 'hash of migrations 001 to 068';
            const before = getRenderInputs(style);
            process.env.MIGRATIONS_APPLIED = 'hash of migrations 001 to 069';

            expect(getRenderInputs(style)).not.toBe(before);
        } finally {
            if (previous === undefined) {
                delete process.env.MIGRATIONS_APPLIED;
            } else {
                process.env.MIGRATIONS_APPLIED = previous;
            }
        }
    });
});
