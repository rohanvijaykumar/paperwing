// Ctrl/⌘ + wheel zoom (src/acro/wheel-zoom.ts): how a wheel event becomes a
// zoom step. The zooming itself runs in the desktop app (bench/check-zoom.mjs).
import { describe, expect, it } from 'vitest';
import {
  ZOOM_STEP,
  deltaForFactor,
  isPinch,
  wheelPixels,
  zoomFactor,
} from '../acro/wheel-zoom';

const ev = (
  deltaY: number,
  more: Partial<Parameters<typeof isPinch>[0]> = {}
) => ({
  deltaX: 0,
  deltaY,
  deltaMode: 0,
  ctrlKey: true,
  metaKey: false,
  ...more,
});

describe('wheel zoom', () => {
  it('one Windows notch is one step, the same out and in', () => {
    expect(zoomFactor(ev(100), false, false)).toBeCloseTo(1 / ZOOM_STEP, 6);
    expect(zoomFactor(ev(-100), false, false)).toBeCloseTo(ZOOM_STEP, 6);
    // out then in: back where it was
    expect(
      zoomFactor(ev(100), false, false) * zoomFactor(ev(-100), false, false)
    ).toBeCloseTo(1, 9);
  });

  it('never scales by zero, however far the wheel turns', () => {
    for (const dy of [100, 250, 1000, 100000]) {
      const f = zoomFactor(ev(dy), false, false);
      expect(f).toBeGreaterThan(0.5);
      const p = zoomFactor(ev(dy), true, true);
      expect(p).toBeGreaterThan(0);
    }
    // a wild spin counts as four notches at most
    expect(zoomFactor(ev(5000), false, false)).toBeCloseTo(ZOOM_STEP ** -4, 6);
  });

  it('a high-resolution wheel adds up to the same step', () => {
    let f = 1;
    for (let i = 0; i < 8; i++) f *= zoomFactor(ev(12.5), false, false);
    expect(f).toBeCloseTo(1 / ZOOM_STEP, 6);
  });

  it('lines and pages count as pixels', () => {
    expect(wheelPixels({ deltaY: 3, deltaMode: 1 })).toBe(120);
    expect(wheelPixels({ deltaY: 1, deltaMode: 2 })).toBe(800);
    expect(wheelPixels({ deltaY: 7, deltaMode: 0 })).toBe(7);
  });

  it('a Mac notch is a line', () => {
    expect(zoomFactor(ev(40), false, true)).toBeCloseTo(1 / ZOOM_STEP, 6);
  });

  it('tells a pinch from a wheel', () => {
    // ctrlKey without the key held, tiny deltas: a pinch
    expect(isPinch(ev(-2), false, false)).toBe(true);
    // the key held: the wheel
    expect(isPinch(ev(-2), true, false)).toBe(false);
    // ⌘ held, or no ctrlKey at all
    expect(isPinch(ev(-2, { metaKey: true }), false, true)).toBe(false);
    expect(isPinch(ev(-2, { ctrlKey: false }), false, false)).toBe(false);
    // a quick pinch (12% in one event, or events merged): still a pinch
    expect(isPinch(ev(-12), false, false)).toBe(true);
    expect(isPinch(ev(20), false, false)).toBe(true);
    // a notch-sized delta on Windows is a wheel even if the key went unseen
    // (100 px; 33 px with the wheel set to one line a notch)
    expect(isPinch(ev(100), false, false)).toBe(false);
    expect(isPinch(ev(-33.3), false, false)).toBe(false);
    // a Mac sends pinches of any size
    expect(isPinch(ev(30), false, true)).toBe(true);
    // lines, or sideways: not a pinch
    expect(isPinch(ev(-2, { deltaMode: 1 }), false, false)).toBe(false);
    expect(isPinch(ev(-2, { deltaX: 3 }), false, false)).toBe(false);
  });

  it('a pinch follows the fingers', () => {
    expect(zoomFactor(ev(-3), true, false)).toBeCloseTo(Math.exp(0.03), 9);
  });

  it('hands the viewer the delta for a scale (it scales by 1 − dy/100)', () => {
    for (const f of [0.5, 0.87, 1, 1.15, 2]) {
      expect(1 - 0.01 * deltaForFactor(f)).toBeCloseTo(f, 9);
    }
  });
});
