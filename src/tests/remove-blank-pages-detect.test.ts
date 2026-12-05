import { describe, expect, it } from 'vitest';
import {
  isBlankImage,
  maxNonWhitePercent,
  nonWhitePercent,
} from '../acro/tools/custom/remove-blank-pages-detect';

/** An RGBA image of `n` pixels, `dark` of them black */
function image(n: number, dark: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(n * 4).fill(255);
  for (let i = 0; i < dark; i++) data.set([0, 0, 0, 255], i * 4);
  return data;
}

describe('Remove blank pages: BentoPDF detection', () => {
  it('uses the BentoPDF threshold', () => {
    expect(maxNonWhitePercent(0)).toBeCloseTo(5);
    expect(maxNonWhitePercent(100)).toBeCloseTo(0.1);
    expect(maxNonWhitePercent(80)).toBeCloseTo(1.08);
  });
  it('counts pixels darker than 240 as not white', () => {
    const data = image(4, 0);
    data.set([239, 239, 239, 255], 0);
    data.set([240, 240, 240, 255], 4);
    expect(nonWhitePercent(data)).toBe(25);
  });
  it('a white page is blank; a page with a little on it depends', () => {
    expect(isBlankImage(image(1000, 0), 100)).toBe(true);
    // 1% not white: blank at 80% (limit 1.08%), not at 100% (0.1%)
    expect(isBlankImage(image(1000, 10), 80)).toBe(true);
    expect(isBlankImage(image(1000, 10), 100)).toBe(false);
    expect(isBlankImage(image(1000, 60), 0)).toBe(false);
  });
});
