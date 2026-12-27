import { describe, expect, it } from 'vitest';
import { clock, isNow, nightsInMonth, overlaps, quietRange, untilTime, visitRange } from './house';

const t = (s: string) => new Date(s).getTime();
const visit = (starts_on: string, nights: number, arrives_at: string | null = null) => ({ starts_on, nights, arrives_at });

describe('guests and quiet time', () => {
  it('a visit lasts until midnight, or until noon after the last night', () => {
    expect(visitRange(visit('2026-12-31', 0, '20:00:00'))).toEqual([t('2026-12-31T20:00'), t('2027-01-01T00:00')]);
    expect(visitRange(visit('2026-12-30', 2))).toEqual([t('2026-12-30T00:00'), t('2027-01-01T12:00')]);
  });

  it('finds a visit during quiet time, but not right after it', () => {
    const q = quietRange({ starts_at: new Date('2026-12-30T18:00').toISOString(), ends_at: new Date('2026-12-30T22:00').toISOString() });
    expect(overlaps(visitRange(visit('2026-12-30', 0)), q)).toBe(true);
    expect(overlaps(visitRange(visit('2026-12-29', 2)), q)).toBe(true);
    expect(overlaps(visitRange(visit('2026-12-30', 0, '22:00')), q)).toBe(false);
    expect(overlaps(visitRange(visit('2026-12-29', 1)), q)).toBe(false);
    expect(isNow(q, t('2026-12-30T21:59'))).toBe(true);
    expect(isNow(q, t('2026-12-30T22:00'))).toBe(false);
  });

  it('counts only the nights inside the month', () => {
    expect(nightsInMonth(visit('2026-12-30', 4), '2026-12')).toBe(2);
    expect(nightsInMonth(visit('2026-12-30', 4), '2027-01')).toBe(2);
    expect(nightsInMonth(visit('2026-12-30', 0), '2026-12')).toBe(0);
  });

  it('"until" an hour that already passed means tomorrow', () => {
    const now = new Date('2026-12-31T21:30');
    expect(untilTime(now, '22:00')).toEqual(new Date('2026-12-31T22:00'));
    expect(untilTime(now, '01:00')).toEqual(new Date('2027-01-01T01:00'));
    expect(clock(new Date('2026-12-31T22:00').toISOString(), now)).toBe('22:00');
    expect(clock(new Date('2027-01-01T01:00').toISOString(), now)).toBe('1.1 01:00');
  });
});
