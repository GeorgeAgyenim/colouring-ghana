/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 * ADR-0050
 *
 * With FOOTPRINT_REVALIDATION=true, a night-mode footprint tile (base_night) is answered with a validator
 * (ETag) and must be revalidated before reuse (Cache-Control: no-cache); a browser that already holds the
 * same bytes gets 304 with no body. Other tilesets, and every tileset with the switch off, are answered as
 * before. The real tiles router is used, over HTTP on a local port; making the tile is replaced.
 */
import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';

jest.mock('../rendererDefinition', () => ({
    allTilesets: ['base_night', 'age_amalgamated'],
    renderTile: jest.fn()
}));

const FOOTPRINT = Buffer.from('footprint png bytes');
const CHANGED_FOOTPRINT = Buffer.from('footprint png bytes after a release');
// SHA-256 of 'footprint png bytes', worked out independently with `printf %s ... | sha256sum`
const FOOTPRINT_ETAG = '"794b1bff96e2fcedaab594c0ce3f7a0ace40a14e34dde77a15f87ca9abff8ef2"';

interface Answer {
    status: number;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
}

function setSwitch(value: string | undefined) {
    if (value === undefined) {
        delete process.env.FOOTPRINT_REVALIDATION;
    } else {
        process.env.FOOTPRINT_REVALIDATION = value;
    }
}

function startServer(switchValue: string | undefined): Promise<{ server: http.Server; renderTile: jest.Mock }> {
    let tileserver: express.Router;
    let renderTile: jest.Mock;
    const previous = process.env.FOOTPRINT_REVALIDATION;
    setSwitch(switchValue);
    // the switch is read when the tiles router is loaded, so each setting gets a fresh copy of it
    jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        tileserver = require('../tileserver').default;
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        renderTile = require('../rendererDefinition').renderTile;
    });
    setSwitch(previous);

    const app = express();
    app.use('/tiles', tileserver);
    return new Promise(resolve => {
        const server = app.listen(0, '127.0.0.1', () => resolve({ server, renderTile }));
    });
}

function get(server: http.Server, path: string, headers: http.OutgoingHttpHeaders = {}): Promise<Answer> {
    const port = (server.address() as AddressInfo).port;
    return new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port, path, headers }, response => {
            const chunks: Buffer[] = [];
            response.on('data', chunk => chunks.push(chunk));
            response.on('end', () => resolve({
                status: response.statusCode,
                headers: response.headers,
                body: Buffer.concat(chunks)
            }));
        }).on('error', reject);
    });
}

const FOOTPRINT_PATH = '/tiles/base_night/16/32000/31000@2x.png';
const AGE_PATH = '/tiles/age_amalgamated/16/32000/31000@2x.png?rev=41';

describe('footprint tiles with revalidation switched on', () => {
    let server: http.Server;
    let renderTile: jest.Mock;

    beforeAll(async () => {
        ({ server, renderTile } = await startServer('true'));
    });

    afterAll(() => new Promise(resolve => server.close(resolve)));

    beforeEach(() => {
        renderTile.mockReset();
        renderTile.mockResolvedValue(FOOTPRINT);
    });

    it('sends the tile with an ETag of its bytes and asks the browser to revalidate before reuse', async () => {
        const answer = await get(server, FOOTPRINT_PATH);

        expect(answer.status).toBe(200);
        expect(answer.headers['content-type']).toBe('image/png');
        expect(answer.headers['etag']).toBe(FOOTPRINT_ETAG);
        expect(answer.headers['cache-control']).toBe('no-cache');
        expect(answer.body).toEqual(FOOTPRINT);
    });

    it('answers 304 with no body when the browser already holds the same bytes', async () => {
        const answer = await get(server, FOOTPRINT_PATH, { 'If-None-Match': FOOTPRINT_ETAG });

        expect(answer.status).toBe(304);
        expect(answer.headers['etag']).toBe(FOOTPRINT_ETAG);
        expect(answer.headers['cache-control']).toBe('no-cache');
        expect(answer.body.length).toBe(0);
    });

    it('sends the new image in full when the tile has changed since the browser got its copy', async () => {
        renderTile.mockResolvedValue(CHANGED_FOOTPRINT);

        const answer = await get(server, FOOTPRINT_PATH, { 'If-None-Match': FOOTPRINT_ETAG });

        expect(answer.status).toBe(200);
        expect(answer.body).toEqual(CHANGED_FOOTPRINT);
        expect(answer.headers['etag']).not.toBe(FOOTPRINT_ETAG);
    });

    it('sends the tile in full on a hard reload, which asks for no cached copy', async () => {
        const answer = await get(server, FOOTPRINT_PATH, {
            'If-None-Match': FOOTPRINT_ETAG,
            'Cache-Control': 'no-cache'
        });

        expect(answer.status).toBe(200);
        expect(answer.body).toEqual(FOOTPRINT);
    });

    it('answers a data-layer tile as before: no validator, never 304', async () => {
        const answer = await get(server, AGE_PATH, { 'If-None-Match': FOOTPRINT_ETAG });

        expect(answer.status).toBe(200);
        expect(answer.headers['etag']).toBeUndefined();
        expect(answer.headers['cache-control']).toBeUndefined();
        expect(answer.body).toEqual(FOOTPRINT);
    });
});

describe.each([
    ['unset', undefined],
    ['false', 'false'],
    ['not exactly true', 'TRUE']
])('footprint tiles with the switch %s', (_name, switchValue) => {
    let server: http.Server;
    let renderTile: jest.Mock;

    beforeAll(async () => {
        ({ server, renderTile } = await startServer(switchValue));
        renderTile.mockResolvedValue(FOOTPRINT);
    });

    afterAll(() => new Promise(resolve => server.close(resolve)));

    it('answers as before: the full tile, no validator, even when the browser offers one', async () => {
        const answer = await get(server, FOOTPRINT_PATH, { 'If-None-Match': FOOTPRINT_ETAG });

        expect(answer.status).toBe(200);
        expect(answer.headers['content-type']).toBe('image/png');
        expect(answer.headers['etag']).toBeUndefined();
        expect(answer.headers['cache-control']).toBeUndefined();
        expect(answer.body).toEqual(FOOTPRINT);
    });
});
