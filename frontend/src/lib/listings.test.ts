import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterListings } from './listings';
import type { Listing } from './types';

const make = (id: string, city: string, price: number, rooms: number, publisher_type: Listing['publisher_type']): Listing => ({
  id, city, price, rooms, publisher_type, publisher_id: 'u', description: '', entry_date: null,
  contact_name: '', contact_phone: '0501234567', created_at: '',
  smoking: false, pets: false, parking: false, closed_at: null, closed_name: null, closed_start: null, tour_rooms: 0,
});
const items = [
  make('a', 'תל אביב', 7000, 3, 'landlord'),
  make('b', 'תל אביב', 3000, 4, 'tenants'),
  make('c', 'חיפה', 4000, 2.5, 'landlord'),
];
const ids = (f: Partial<typeof EMPTY_FILTER>) => filterListings(items, { ...EMPTY_FILTER, ...f }).map((l) => l.id);

describe('filterListings', () => {
  it('returns everything when no filter is set', () => expect(ids({})).toEqual(['a', 'b', 'c']));
  it('matches part of the city name', () => expect(ids({ city: ' אביב ' })).toEqual(['a', 'b']));
  it('includes listings exactly at the price and room limits', () => {
    expect(ids({ maxPrice: '4000' })).toEqual(['b', 'c']);
    expect(ids({ minRooms: '3' })).toEqual(['a', 'b']);
  });
  it('combines filters', () => expect(ids({ city: 'תל אביב', maxPrice: '5000', type: 'tenants' })).toEqual(['b']));
});
