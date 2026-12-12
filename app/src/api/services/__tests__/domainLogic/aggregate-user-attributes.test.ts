/**
 * @jest-environment node
 */
/*
 * Found while testing docs/tickets/footprint-revalidation/issues/01-evaluate-footprint-revalidation.md
 *
 * The building edit API takes `user_attributes` as optional (it defaults to null). An edit of shared attributes
 * without it must save them, not fail with a server error.
 */
import { aggregateUserAttributes } from '../../domainLogic/aggregateUserAttributes';

describe('aggregating user attributes for an edit', () => {
    it('keeps the shared attributes when the edit has no user attributes', async () => {
        const result = await aggregateUserAttributes(13846, 'contributor', {
            attributes: { date_year: 1925 },
            userAttributes: null
        });

        expect(result).toEqual({ date_year: 1925 });
    });
});
