import { describe, expect, it } from 'vitest';
import { withPercent } from '../acro/tools/progress-label';

describe('withPercent (progress words and percentage)', () => {
  it('keeps a page number and the percentage apart', () => {
    expect(withPercent('Processing page 6 of 34', 15.2)).toBe(
      'Processing page 6 of 34 · 15%'
    );
  });
  it('adds the percentage to plain words', () => {
    expect(withPercent('Compressing…', 40)).toBe('Compressing… 40%');
  });
  it('leaves the words alone without a percentage', () => {
    expect(withPercent('Processing page 6 of 34')).toBe(
      'Processing page 6 of 34'
    );
    expect(withPercent('Working', NaN)).toBe('Working');
  });
});
