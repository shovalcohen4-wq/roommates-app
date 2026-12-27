import { describe, it, expect } from 'vitest';
import { detectExpenseIntent } from './expenseIntent';

describe('detectExpenseIntent', () => {
  it('detects amount and category', () => {
    const p = detectExpenseIntent('קניתי חומרי ניקוי ב-45 ש״ח');
    expect(p?.amount).toBe(45);
    expect(p?.category).toBe('חומרי ניקוי');
  });

  it('handles ₪ and decimals', () => {
    const p = detectExpenseIntent('שילמתי 120.5₪ על חשמל');
    expect(p?.amount).toBe(120.5);
    expect(p?.category).toBe('חשבונות');
  });

  it('ignores ordinary chat', () => {
    expect(detectExpenseIntent('מי בבית ב-8?')).toBeNull();
    expect(detectExpenseIntent('קניתי חלב')).toBeNull();
  });
});
