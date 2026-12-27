import { describe, expect, it } from 'vitest';
import { computeMeter, METER_LEVELS, type DoneTask } from './meter';

const at = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString();
const a = { user_id: 'a', joined_at: at(1) }, b = { user_id: 'b', joined_at: at(1) };
const t = (who: string | null, day: number): DoneTask => ({ assigned_to: who, done_at: at(day) });

describe('computeMeter', () => {
  it('starts at level 1 with nothing done', () =>
    expect(computeMeter([a, b], [])).toMatchObject({ level: 1, pts: 0, need: 20, missing: ['a', 'b'] }));
  it('does not level up until every roommate contributed', () => {
    expect(computeMeter([a, b], [t('a', 2), t('a', 3), t('a', 4)])).toMatchObject({ level: 1, pct: 100, missing: ['b'] });
    expect(computeMeter([a, b], [t('a', 2), t('a', 3), t('a', 4), t('b', 5)])).toMatchObject({ level: 2, pts: 20 });
  });
  it('keeps the level when a new roommate joins later', () => {
    const done = [t('a', 2), t('b', 3)];
    expect(computeMeter([a, b], done).level).toBe(2);
    expect(computeMeter([a, b, { user_id: 'c', joined_at: at(10) }], done)).toMatchObject({ level: 2, need: 40 });
  });
  it('stops at the top level', () => {
    const many = Array.from({ length: 200 }, (_, i) => t(i % 2 ? 'a' : 'b', i + 2));
    expect(computeMeter([a, b], many)).toMatchObject({ level: METER_LEVELS.length, max: true, pct: 100 });
  });
});
