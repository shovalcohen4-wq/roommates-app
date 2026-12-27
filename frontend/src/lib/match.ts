import type { Listing } from './types';

/** העדפות חיפוש. שדות "חובה" מסתירים מודעות; השאר רק משפיעים על הציון */
export interface SearchPrefs {
  city: string;
  budget: number | null;
  rooms: number | null;
  entry: string;
  noSmoking: boolean;
  pets: boolean;
  parking: boolean;
}
export const EMPTY_PREFS: SearchPrefs = { city: '', budget: null, rooms: null, entry: '', noSmoking: false, pets: false, parking: false };

export const passesHard = (l: Listing, p: SearchPrefs) =>
  !(p.noSmoking && l.smoking) && !(p.pets && !l.pets) && !(p.parking && !l.parking);

/** אותו חישוב נמצא גם ב-SQL (listing_match, להתראות על דירה חדשה) — לשנות את שניהם יחד.
 * ציון 0–100 לפי ההעדפות שמולאו בלבד; null כשלא הוגדרה אף העדפה גמישה */
export function matchScore(l: Listing, p: SearchPrefs): number | null {
  const parts: [score: number, weight: number][] = [];
  if (p.budget) parts.push([l.price <= p.budget ? 100 : Math.max(0, 100 - ((l.price - p.budget) / p.budget) * 250), 45]);
  if (p.entry) {
    // כניסה גמישה מתאימה לכל תאריך
    const days = l.entry_date ? Math.abs(Date.parse(l.entry_date) - Date.parse(p.entry)) / 86_400_000 : 0;
    parts.push([Math.max(0, 100 - days * 2.5), 25]);
  }
  if (p.city.trim()) parts.push([l.city.includes(p.city.trim()) ? 100 : 40, 20]);
  if (p.rooms) parts.push([l.rooms >= p.rooms ? 100 : 50, 10]);
  const weight = parts.reduce((s, [, w]) => s + w, 0);
  return weight ? Math.round(parts.reduce((s, [v, w]) => s + v * w, 0) / weight) : null;
}
