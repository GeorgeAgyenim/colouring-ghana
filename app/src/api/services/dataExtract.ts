/**
 * Open data extracts: the bulk_extracts rows and the download links the downloads page shows.
 *
 * Ticket: docs/tickets/data-extracts/issues/01-generate-ghana-extract.md (ADR 0009)
 */
import { promises as fs } from 'fs';
import path from 'path';

import db from '../../db';
import { logErrorSafely } from '../logError';

/**
 * The folder holding the extract files, written there by maintenance/extract_data/extract_data.py;
 * unset when this setup has none. Absolute, because the app and that script run from different folders.
 */
const extractsDirectory = process.env.EXTRACTS_DIRECTORY || undefined;

export interface DataExtractRow {
    extract_id: number;
    extracted_on: Date;
    extract_path: string;
}

interface DataExtract {
    extract_id: number;
    extracted_on: Date;
    download_path: string;
}

async function listDataExtracts(): Promise<DataExtract[] | undefined> {
    try {
        const extractRecords = await db.manyOrNone<DataExtractRow>(
            `SELECT
                extract_id, extracted_on, extract_path
            FROM bulk_extracts
            ORDER BY extracted_on DESC`
        );

        const served = await keepServedExtracts(extractRecords, extractsDirectory);
        return served.map(getDataExtractFromRow);
    } catch (err) {
        logErrorSafely('Error listing data extracts:', err);
        return undefined;
    }
}

async function getDataExtractById(extractId: number): Promise<DataExtract | undefined> {
    try {
        const extractRecord = await db.one<DataExtractRow>(
            `SELECT 
                extract_id, extracted_on, extract_path
            FROM bulk_extracts
            WHERE extract_id = $1
            `, [extractId]);

        return await isServed(extractRecord, extractsDirectory) ? getDataExtractFromRow(extractRecord) : undefined;
    } catch (err) {
        logErrorSafely('Error getting data extract:', err);
        return undefined;
    }
}

/**
 * The extracts whose file the app serves, in the order given; none when no folder is set.
 * A database copied from another machine can list extracts whose files did not come with it,
 * and a link to one of those would open "Page not found".
 */
async function keepServedExtracts(rows: DataExtractRow[], extractsDir: string | undefined): Promise<DataExtractRow[]> {
    const onDisk = await Promise.all(rows.map(row => isServed(row, extractsDir)));
    return rows.filter((_row, i) => onDisk[i]);
}

/**
 * Whether the app serves this extract's file: a file of that name in `extractsDir` (EXTRACTS_DIRECTORY),
 * not hidden, since the app does not serve hidden (dot) files (app/src/server.tsx).
 */
async function isServed(row: DataExtractRow, extractsDir: string | undefined): Promise<boolean> {
    const fileName = extractFileName(row);
    if (!extractsDir || fileName.startsWith('.')) {
        return false;
    }
    try {
        return (await fs.stat(path.join(extractsDir, fileName))).isFile();
    } catch {
        return false;
    }
}

/** The extract's file name, the same in EXTRACTS_DIRECTORY and in its download link. */
function extractFileName(row: DataExtractRow): string {
    return path.basename(row.extract_path);
}

function getDataExtractFromRow(er: DataExtractRow): DataExtract {
    return {
        extract_id: er.extract_id,
        extracted_on: er.extracted_on,
        download_path: getDownloadLinkForExtract(er)
    };
}

/** Where the app serves the files in extractsDirectory (app/src/server.tsx). */
const extractDownloadsPath = '/downloads';

function getDownloadLinkForExtract(extract: DataExtractRow): string {
    return `${extractDownloadsPath}/${encodeURIComponent(extractFileName(extract))}`;
}

export {
    extractDownloadsPath,
    extractsDirectory,
    keepServedExtracts,
    listDataExtracts,
    getDataExtractById
};
