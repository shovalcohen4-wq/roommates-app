import type { Listing } from './types';

export interface ListingFilter {
  city: string;
  maxPrice: string;
  minRooms: string;
  type: '' | Listing['publisher_type'];
}

export const EMPTY_FILTER: ListingFilter = { city: '', maxPrice: '', minRooms: '', type: '' };

/** שדה ריק = ללא סינון */
export function filterListings(items: Listing[], f: ListingFilter): Listing[] {
  const city = f.city.trim().toLowerCase();
  return items.filter((l) =>
    (!city || l.city.toLowerCase().includes(city))
    && (!f.maxPrice || l.price <= Number(f.maxPrice))
    && (!f.minRooms || l.rooms >= Number(f.minRooms))
    && (!f.type || l.publisher_type === f.type));
}
