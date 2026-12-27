import { describe, expect, it } from 'vitest';
import { computeBalances, computeTransfers } from './settlement';
import { calendarItems, monthGrid } from './calendar';
import { daysLeft, isPremium } from './premium';
import { inviteLink } from './invite';

describe('leaving', () => {
  it('the preview shows what the leaver owes and is owed before the split changes', () => {
    const t = computeTransfers(computeBalances(['a', 'b', 'c'], [{ created_by: 'a', amount: 30 }, { created_by: 'c', amount: 270 }]));
    expect(t).toEqual([{ from: 'b', to: 'c', amount: 100 }, { from: 'a', to: 'c', amount: 70 }]);
  });
});

describe('premium', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  it('is active only until its end date', () => {
    expect(isPremium(null)).toBe(false);
    expect(isPremium({ premium_until: null }, now)).toBe(false);
    expect(isPremium({ premium_until: '2026-12-31T23:59:59Z' }, now)).toBe(false);
    expect(isPremium({ premium_until: '2027-01-03T12:00:00Z' }, now)).toBe(true);
    expect(daysLeft({ premium_until: '2027-01-03T12:00:00Z' }, now)).toBe(3);
  });
});

describe('calendar', () => {
  it('weeks start on Sunday and cover the whole month', () => {
    const g = monthGrid('2027-02-01'); // 1.2.2027 הוא יום שני
    expect(g.slice(0, 2)).toEqual([null, '2027-02-01']);
    expect(g.filter(Boolean)).toHaveLength(28);
    expect(g.length % 7).toBe(0);
  });
  it('merges events, bills and tasks by day and hour', () => {
    const items = calendarItems(
      [{ id: '1', title: 'סרט', event_date: '2027-02-02', event_time: '20:30:00' }],
      [{ id: '1', title: 'כלים', due_date: '2027-02-02', assigned_to: 'a' }],
      [{ id: '1', title: 'מים', due_date: '2027-02-01' }, { id: '2', title: 'בלי תאריך', due_date: null }],
      () => 'נועה');
    expect(items.map((i) => i.title)).toEqual(['לתשלום: מים', 'כלים · נועה', 'סרט']);
    expect(items[2].time).toBe('20:30');
  });
});

it('builds an invite link', () => expect(inviteLink('AB12CD', 'https://x.test')).toBe('https://x.test/?join=AB12CD'));
