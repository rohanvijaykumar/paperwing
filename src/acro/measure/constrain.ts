/**
 * Straight measurements: with Shift held (or "Lock angles" on), a
 * measurement's line keeps to 0°, 45° or 90°, from where it started (a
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

/**
 * The hook's state: one gesture at a time. A distance starts where the
 * pointer goes down and ends where it comes up; a perimeter or area's
 * corners are clicks, the next side starting at the last.
 */
export class AngleLock {
  private anchor: Pt | null = null;
  private kind: string | null = null;
  /** "Lock angles": every line keeps to the steps, Shift or not */
  always = false;

  /** A measurement was made or abandoned: the next starts afresh */
  reset(): void {
    this.anchor = null;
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
      const q = constrainAngle(this.anchor, p);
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
    // A perimeter or area: corners are clicks
    if (phase === 'click') {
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

/** Puts the hook where the viewer looks for it */
export function installAngleLock(): void {
  angleLock.always = lockAnglesPref();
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
