import { describe, expect, it } from 'vitest';
import { edgeDepth, edgeSpeed } from '../acro/drag-scroll';

describe('scrolling while text is dragged near the edge', () => {
  it('only within the band at either edge', () => {
    expect(edgeDepth(300, 0, 600, 40)).toBe(0);
    expect(edgeDepth(580, 0, 600, 40)).toBe(20);
    expect(edgeDepth(10, 0, 600, 40)).toBe(-30);
  });
  it('past the edge counts as further in', () => {
    expect(edgeDepth(650, 0, 600, 40)).toBe(90);
    expect(edgeDepth(-50, 0, 600, 40)).toBe(-90);
  });
  it('faster the further in, never past the limit', () => {
    expect(edgeSpeed(0, 40)).toBe(0);
    const a = edgeSpeed(5, 40);
    const b = edgeSpeed(40, 40);
    const c = edgeSpeed(120, 40);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(edgeSpeed(10000, 40)).toBe(60);
  });
});
