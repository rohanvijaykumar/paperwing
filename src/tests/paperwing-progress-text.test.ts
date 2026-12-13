import { describe, expect, it } from 'vitest';
import { percentInText } from '../reskin/engine';

describe('percentInText (a percent from "n of N" words)', () => {
  it('counts the pages before the one being worked on', () => {
    expect(percentInText('Processing page 1 of 4')).toBe(0);
    expect(percentInText('Processing page 3 of 4')).toBe(50);
    expect(percentInText('Converting 2/5...')).toBe(20);
  });
  it('says nothing when the words give no count, or a wrong one', () => {
    expect(percentInText('Initializing PDF engine...')).toBeUndefined();
    expect(percentInText('page 5 of 0')).toBeUndefined();
    expect(percentInText('page 7 of 3')).toBeUndefined();
  });
});
