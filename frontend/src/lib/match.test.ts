import { describe, expect, it } from 'vitest';
import { EMPTY_PREFS, matchScore, passesHard } from './match';
import type { Listing } from './types';

const l = { city: 'תל אביב', price: 5000, rooms: 3, entry_date: '2027-01-01', smoking: false, pets: false, parking: true } as Listing;
const p = (x: Partial<typeof EMPTY_PREFS>) => ({ ...EMPTY_PREFS, ...x });

describe('matchScore', () => {
  it('has no score without preferences', () => expect(matchScore(l, EMPTY_PREFS)).toBeNull());
  it('gives 100 when everything fits', () =>
    expect(matchScore(l, p({ city: 'תל אביב', budget: 5000, rooms: 3, entry: '2027-01-01' }))).toBe(100));
  it('drops as the price passes the budget', () => expect(matchScore(l, p({ budget: 4000 }))).toBe(38));
  // אותו מקרה נבדק מול חישוב ה-SQL ב-backend/test/prd.test.ts
  it('matches the SQL score used for alerts', () =>
    expect(matchScore({ ...l, city: 'חיפה 1', price: 4400, entry_date: '2027-03-11' }, p({ city: 'חיפה', budget: 4000, rooms: 3, entry: '2027-03-01' }))).toBe(83));
  it('treats a flexible entry date as a full match', () =>
    expect(matchScore({ ...l, entry_date: null }, p({ entry: '2027-06-01' }))).toBe(100));
});

describe('passesHard', () => {
  it('hides listings that miss a must-have', () => {
    expect(passesHard(l, p({ noSmoking: true, parking: true }))).toBe(true);
    expect(passesHard(l, p({ pets: true }))).toBe(false);
    expect(passesHard({ ...l, smoking: true }, p({ noSmoking: true }))).toBe(false);
  });
});
