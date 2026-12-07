/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/data-extracts/issues/01-generate-ghana-extract.md
 *
 * The downloads page lists only extracts whose file the app serves. A database copied to another
 * machine keeps its bulk_extracts rows but not the files; listing those gave "Page not found" links.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import { DataExtractRow, keepServedExtracts } from '../dataExtract';

jest.mock('../../../db', () => ({ __esModule: true, default: {} }));

function row(extract_id: number, extract_path: string): DataExtractRow {
    return { extract_id, extracted_on: new Date('2026-11-25T10:55:00Z'), extract_path };
}

describe('keepServedExtracts()', () => {
    let extractsDir: string;

    beforeEach(() => {
        extractsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'extracts-'));
        fs.writeFileSync(path.join(extractsDir, 'data-extract-present.zip'), 'zip');
        fs.mkdirSync(path.join(extractsDir, 'a-folder.zip'));
        fs.writeFileSync(path.join(extractsDir, '.data-extract-hidden.zip'), 'zip');
    });

    afterEach(() => {
        fs.rmdirSync(extractsDir, { recursive: true });
    });

    it('keeps extracts whose file is in the served folder, wherever the row says it was written', async () => {
        const rows = [
            row(2, '/elsewhere/data-extract-missing.zip'),
            row(1, '/another/machine/data-extract-present.zip')
        ];

        const served = await keepServedExtracts(rows, extractsDir);

        expect(served.map(r => r.extract_id)).toEqual([1]);
    });

    it('drops a row that names a folder, not a file', async () => {
        const served = await keepServedExtracts([row(3, '/x/a-folder.zip')], extractsDir);

        expect(served).toEqual([]);
    });

    it('drops a hidden (dot) file, which the app does not serve', async () => {
        const served = await keepServedExtracts([row(6, '/x/.data-extract-hidden.zip')], extractsDir);

        expect(served).toEqual([]);
    });

    it('keeps the order it was given', async () => {
        fs.writeFileSync(path.join(extractsDir, 'data-extract-older.zip'), 'zip');
        const rows = [row(5, '/x/data-extract-present.zip'), row(4, '/x/data-extract-older.zip')];

        const served = await keepServedExtracts(rows, extractsDir);

        expect(served.map(r => r.extract_id)).toEqual([5, 4]);
    });

    it('lists nothing when no folder is served', async () => {
        const rows = [row(1, path.join(extractsDir, 'data-extract-present.zip'))];

        expect(await keepServedExtracts(rows, undefined)).toEqual([]);
        expect(await keepServedExtracts(rows, '')).toEqual([]);
    });
});
