// Split view (src/acro/split-view.ts): its zoom steps, the share of the
// stage it may take, and where its pages go.
import { describe, expect, it } from 'vitest';
import {
  SPLIT_ZOOMS,
  clampShare,
  columnLayout,
  stepZoom,
} from '../acro/split-view';

describe('split view', () => {
  it('zooms a step at a time, from any level, within its levels', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(1.1, 1)).toBe(1.25);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(0.1, -1)).toBe(SPLIT_ZOOMS[0]);
    expect(stepZoom(9, 1)).toBe(SPLIT_ZOOMS.at(-1));
    expect(stepZoom(SPLIT_ZOOMS.at(-1)!, 1)).toBe(SPLIT_ZOOMS.at(-1));
  });
  it('takes a fifth of the stage at least, four fifths at most', () => {
    expect(clampShare(0.5)).toBe(0.5);
    expect(clampShare(0.05)).toBe(0.2);
    expect(clampShare(0.95)).toBe(0.8);
    expect(clampShare(Number.NaN)).toBe(0.5);
  });
  it('lays the pages out in a column, 10 px apart, at the zoom', () => {
    const boxes = columnLayout(
      [
        { width: 612, height: 792 },
        { width: 792, height: 612 },
      ],
      0.5
    );
    expect(boxes).toEqual([
      { top: 16, width: 306, height: 396 },
      { top: 16 + 396 + 10, width: 396, height: 306 },
    ]);
    expect(columnLayout([], 1)).toEqual([]);
  });
});
