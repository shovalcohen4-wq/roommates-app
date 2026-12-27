import { describe, it, expect } from 'vitest';
import { computeBalances, computeTransfers } from './settlement';

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe('settlement', () => {
  it('equal split: one payer', () => {
    const b = computeBalances(['a', 'b', 'c'], [{ created_by: 'a', amount: 300 }]);
    expect(b.find((r) => r.userId === 'a')!.balance).toBe(200);
    const t = computeTransfers(b);
    expect(t).toEqual([
      { from: 'b', to: 'a', amount: 100 },
      { from: 'c', to: 'a', amount: 100 },
    ]);
  });

  it('uneven payers net out with minimal transfers', () => {
    const b = computeBalances(['a', 'b', 'c'], [
      { created_by: 'a', amount: 120 },
      { created_by: 'b', amount: 60 },
      { created_by: 'a', amount: 30 },
    ]);
    // total 210, share 70: a +80, b -10, c -70
    const t = computeTransfers(b);
    expect(t).toHaveLength(2);
    expect(sum(t.map((x) => x.amount))).toBe(80);
    expect(t.every((x) => x.to === 'a')).toBe(true);
  });

  it('balances are zero-sum (up to rounding)', () => {
    const b = computeBalances(['a', 'b', 'c'], [{ created_by: 'b', amount: 100 }]);
    expect(Math.abs(sum(b.map((r) => r.balance)))).toBeLessThanOrEqual(0.02);
  });

  it('rounds to agorot', () => {
    const b = computeBalances(['a', 'b', 'c'], [{ created_by: 'a', amount: 10 }]);
    expect(b[0].share).toBe(3.33);
    const t = computeTransfers(b);
    t.forEach((x) => expect(Math.round(x.amount * 100)).toBe(x.amount * 100));
  });

  it('nothing to settle', () => {
    expect(computeTransfers(computeBalances(['a', 'b'], []))).toEqual([]);
    expect(computeBalances([], [{ created_by: 'a', amount: 5 }])).toEqual([]);
  });

  it('ignores expenses of non-members', () => {
    const b = computeBalances(['a', 'b'], [{ created_by: 'x', amount: 50 }]);
    expect(computeTransfers(b)).toEqual([]);
  });
});
