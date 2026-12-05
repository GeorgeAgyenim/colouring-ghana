/**
 * @jest-environment node
 */
/*
 * Ticket: docs/tickets/location-search/issues/30-heritage-question-for-ghana.md (ADR-0037)
 *
 * The API takes the national monument source fields everywhere, but the community-importance fields only
 * where the city setting communityHeritageQuestion is on: a hidden form is not enough to keep sacred places
 * off a site that has not switched the question on. No database is needed: validateFieldChange only reads the
 * field configs.
 */
import fs from 'fs';
import path from 'path';

const realConfig = jest.requireActual('../../../../cc-config.json');

const communityFields: [string, unknown][] = [
    ['heritage_community_importance', true],
    ['heritage_community_recognised_by', { chief_or_traditional_council: true }],
    ['heritage_community_importance_why', 'Where the chief sits in state'],
    ['heritage_community_importance_source_type', 'Assessed by eye/personal knowledge of the building'],
    ['heritage_community_importance_source_links', ['https://example.org']],
];

/** validateFieldChange, loaded with the city setting given. */
function validatorWith(communityHeritageQuestion: boolean): (field: string, value: unknown) => void {
    let validate: (field: string, value: unknown) => void;
    jest.isolateModules(() => {
        jest.doMock('../../../../cc-config.json', () => ({ ...realConfig, communityHeritageQuestion }));
        // a fresh copy of the field configs, so that they read the mocked setting
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        validate = require('../../domainLogic/validateUpdate').validateFieldChange;
    });
    return validate;
}

function rejection(fn: () => void): string | undefined {
    try {
        fn();
    } catch(error) {
        return error.message;
    }
    return undefined;
}

describe('heritage fields in the API', () => {
    beforeEach(() => {
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('the live site has the community question switched off', () => {
        expect(realConfig.communityHeritageQuestion).toBe(false);
    });

    test('accepts the national monument source whatever the setting', () => {
        for (const setting of [false, true]) {
            const validate = validatorWith(setting);
            expect(() => validate('planning_listed_source_type', 'Central government record/online database')).not.toThrow();
            expect(() => validate('planning_listed_source_links', ['https://gmmb.gov.gh/'])).not.toThrow();
        }
    });

    test.each(communityFields)('refuses %s while the setting is off', (field, value) => {
        expect(rejection(() => validatorWith(false)(field, value))).toBe('Field is not editable');
    });

    test.each(communityFields)('accepts %s when the setting is on', (field, value) => {
        expect(() => validatorWith(true)(field, value)).not.toThrow();
    });

    test('accepts only the listed groups for "who recognises it"', () => {
        const validate = validatorWith(true);

        expect(rejection(() => validate('heritage_community_recognised_by', { ethnic_group: true })))
            .toBe('Invalid format of data sent');
        expect(() => validate('heritage_community_recognised_by', { other: null })).not.toThrow();
    });

    test('keeps the reason short', () => {
        expect(rejection(() => validatorWith(true)('heritage_community_importance_why', 'x'.repeat(301))))
            .toBe('Invalid format of data sent');
    });
});

describe('verifying the community answer', () => {
    /** verifyBuildingAttributes for a building that holds a yes, loaded with the city setting given. */
    function verifyWith(communityHeritageQuestion: boolean): Promise<unknown> {
        let verify: (buildingId: number, userId: string, patch: Record<string, unknown>) => Promise<unknown>;
        jest.isolateModules(() => {
            jest.doMock('../../../../cc-config.json', () => ({ ...realConfig, communityHeritageQuestion }));
            jest.doMock('../../../dataAccess/building', () => ({
                getBuildingData: () => Promise.resolve({ heritage_community_importance: true }),
            }));
            jest.doMock('../../../dataAccess/verify', () => ({
                updateBuildingUserVerifiedAttribute: () => Promise.resolve(),
            }));
            // a fresh copy of the field configs, so that they read the mocked setting
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            verify = require('../../building/verify').verifyBuildingAttributes;
        });
        return verify(1, 'user', { heritage_community_importance: true });
    }

    test('is refused while the setting is off', async () => {
        await expect(verifyWith(false)).rejects.toThrow('cannot be verified');
    });

    test('is accepted when the setting is on', async () => {
        await expect(verifyWith(true)).resolves.toEqual({ heritage_community_importance: true });
    });
});

describe('no map colours the community question', () => {
    const src = path.join(__dirname, '../../../..');

    test.each([
        'frontend/config/category-maps-config.ts',
        'tiles/dataDefinition.ts',
        'frontend/config/tileserver-config.ts',
        '../map_styles/polygon.xml',
    ])('%s does not use it', file => {
        expect(fs.readFileSync(path.join(src, file), 'utf8')).not.toContain('heritage_community');
    });
});
