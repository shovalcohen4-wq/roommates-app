import { describe, expect, it } from 'vitest';
import { answerFromListing } from './listingAgent';
import type { Listing } from './types';

const l = {
  city: 'חיפה', price: 3200, rooms: 3, entry_date: null, description: 'דירה שקטה. קומה 2 עם מעלית.\nמרוהטת חלקית', smoking: false, pets: true, parking: false,
  contact_name: 'דנה', contact_phone: '0501234567',
} as Listing;
const ask = (q: string) => answerFromListing(l, q);

describe('answerFromListing', () => {
  it('answers from the listing fields', () => {
    expect(ask('כמה זה עולה?')).toContain('3,200');
    expect(ask('כמה חדרים יש?')).toContain('3 חדרים');
    expect(ask('אפשר להביא כלב?')).toMatch(/^כן/);
    expect(ask('יש חנייה לרכב?')).toContain('אין חניה');
    expect(ask('מתי אפשר להיכנס?')).toContain('גמישה');
  });
  it('quotes the description for topics without a field', () => {
    expect(ask('יש מעלית?')).toBe('במודעה כתוב: "קומה 2 עם מעלית".');
    expect(ask('הדירה מרוהטת?')).toContain('מרוהטת חלקית');
  });
  it('does not confuse a train with a parking question', () => expect(ask('זה קרוב לרכבת?')).toBeNull());
  it('leaves unpublished or negotiable topics to the publisher', () => {
    for (const q of ['מה הכתובת המדויקת?', 'אפשר הנחה במחיר?', 'כמה ערבות צריך?', 'יש מזגן?', 'מה שלומך?']) expect(ask(q)).toBeNull();
  });
});
