/**
 * Straight measurements: with Shift held (or "Lock angles" on), a
 * measurement's line keeps to 0°, 45° or 90° (or only 0° and 90°: "Level
 * and upright only"), from where it started (a
 * distance) or from the last corner placed (a perimeter or area). The
 * viewer calls the hook with each point it's about to use, after snapping
 * ("measuring with Shift", reskin/viewer-patches-measure.ts).
 */

export interface Pt {
  x: number;
  y: number;
}

/** `p` moved onto the nearest line at a multiple of `stepDeg` through
 *  `from`, as far along it as `p` reaches */
export function constrainAngle(from: Pt, p: Pt, stepDeg = 45): Pt {
  const dx = p.x - from.x;
  const dy = p.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return { x: p.x, y: p.y };
  const step = (stepDeg * Math.PI) / 180;
  const a = Math.round(Math.atan2(dy, dx) / step) * step;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const along = dx * ux + dy * uy;
  // (cos/sin of a multiple of 90° give tiny remainders: 0 exactly)
  const clean = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
  return { x: from.x + clean(along * ux), y: from.y + clean(along * uy) };
}

type Phase = 'down' | 'move' | 'up' | 'click';

/** Two clicks this close (page units) are the same corner clicked twice */
const SAME_CLICK = 3;

/**
 * The hook's state: one gesture at a time. A distance starts where the
 * pointer goes down and ends where it comes up; a perimeter or area's
 * corners are clicks, the next side starting at the last.
 */
export class AngleLock {
  private anchor: Pt | null = null;
  /** Where the last corner's click really was (before it was moved) */
  private lastClick: Pt | null = null;
  private kind: string | null = null;
  /** "Lock angles": every line keeps to the steps, Shift or not */
  always = false;
  /** The steps (45°; 90° for level and upright lines only) */
  step = 45;

  /** A measurement was made or abandoned: the next starts afresh */
  reset(): void {
    this.anchor = null;
    this.lastClick = null;
    this.kind = null;
  }

  /** The viewer's point `p` (changed in place); true if it was moved */
  handle(phase: Phase, p: Pt, shift: boolean, kind: string): boolean {
    if (kind !== this.kind) {
      this.reset();
      this.kind = kind;
    }
    const lock = this.always || shift;
    const move = () => {
      if (!lock || !this.anchor) return false;
      const q = constrainAngle(this.anchor, p, this.step);
      const moved = q.x !== p.x || q.y !== p.y;
      p.x = q.x;
      p.y = q.y;
      return moved;
    };
    if (kind === 'line') {
      if (phase === 'down') {
        this.anchor = { x: p.x, y: p.y };
        return false;
      }
      if (phase === 'move') return move();
      if (phase === 'up') {
        const moved = move();
        this.anchor = null;
        return moved;
      }
      return false;
    }
    // A perimeter or area: corners are clicks. A click where the last
    // one was (the second click of the double-click that finishes it) is
    // that corner again, not a new side from it: the viewer then doesn't
    // add it.
    if (phase === 'click') {
      const raw = { x: p.x, y: p.y };
      const again =
        !!this.anchor &&
        !!this.lastClick &&
        Math.hypot(raw.x - this.lastClick.x, raw.y - this.lastClick.y) <
          SAME_CLICK;
      this.lastClick = raw;
      if (again && this.anchor) {
        const moved = p.x !== this.anchor.x || p.y !== this.anchor.y;
        p.x = this.anchor.x;
        p.y = this.anchor.y;
        return moved;
      }
      const moved = move();
      this.anchor = { x: p.x, y: p.y };
      return moved;
    }
    if (phase === 'move') return move();
    return false;
  }
}

export const angleLock = new AngleLock();

const LOCK_PREF = 'paperwing:measure-lock-angles';

export function lockAnglesPref(): boolean {
  try {
    return localStorage.getItem(LOCK_PREF) === '1';
  } catch {
    return false;
  }
}

export function setLockAnglesPref(on: boolean): void {
  angleLock.always = on;
  try {
    localStorage.setItem(LOCK_PREF, on ? '1' : '0');
  } catch {
    /* storage off: for this session */
  }
}

const ORTHO_PREF = 'paperwing:measure-ortho';

/** Level and upright lines only (90° steps, no 45°) */
export function orthoPref(): boolean {
  try {
    return localStorage.getItem(ORTHO_PREF) === '1';
  } catch {
    return false;
  }
}

export function setOrthoPref(on: boolean): void {
  angleLock.step = on ? 90 : 45;
  try {
    localStorage.setItem(ORTHO_PREF, on ? '1' : '0');
  } catch {
    /* storage off: for this session */
  }
}

/** Puts the hook where the viewer looks for it */
export function installAngleLock(): void {
  angleLock.always = lockAnglesPref();
  angleLock.step = orthoPref() ? 90 : 45;
  (
    globalThis as {
      __pwMeasureConstrain?: (
        phase: Phase,
        p: Pt,
        e: { shiftKey?: boolean } | undefined,
        kind: string
      ) => boolean;
    }
  ).__pwMeasureConstrain = (phase, p, e, kind) =>
    angleLock.handle(phase, p, !!e?.shiftKey, kind);
}
