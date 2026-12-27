import { describe, expect, it } from 'vitest';
import { DEMO_LISTINGS } from './demoListings';
import { EMPTY_FILTER, filterListings } from './listings';

describe('DEMO_LISTINGS', () => {
  it('has unique ids and no contact details', () => {
    expect(new Set(DEMO_LISTINGS.map((l) => l.id)).size).toBe(DEMO_LISTINGS.length);
    expect(DEMO_LISTINGS.every((l) => !l.contact_phone && !l.contact_name)).toBe(true);
  });
  it('works with the search filters', () =>
    expect(filterListings(DEMO_LISTINGS, { ...EMPTY_FILTER, city: 'תל אביב' })).toHaveLength(2));
});
