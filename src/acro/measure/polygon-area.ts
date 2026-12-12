/**
 * The area inside a measured outline. One whose sides cross (a bow tie,
 * a figure eight) read 0 or less than it encloses: the shoelace formula
 * takes one loop from the other. It's split where its sides cross into
 * simple loops, and their areas added. The viewer's area measurement
 * calls it ("areas whose sides cross", reskin/viewer-patches-measure.ts).
 */

export interface Pt {
  x: number;
  y: number;
}

/** The shoelace area, signed */
function signedArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Where sides i (pts[i]→pts[i+1]) and j cross, strictly inside both */
function crossing(pts: readonly Pt[], i: number, j: number): Pt | null {
  const n = pts.length;
  const a = pts[i];
  const b = pts[(i + 1) % n];
  const c = pts[j];
  const d = pts[(j + 1) % n];
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  const eps = 1e-9;
  if (t <= eps || t >= 1 - eps || u <= eps || u >= 1 - eps) return null;
  return { x: a.x + t * rx, y: a.y + t * ry };
}

/** The outline split where its sides cross: simple loops */
export function simpleLoops(pts: readonly Pt[], budget = 256): Pt[][] {
  const out: Pt[][] = [];
  const todo: Pt[][] = [[...pts]];
  while (todo.length) {
    const p = todo.pop()!;
    const n = p.length;
    if (n < 3) continue;
    let split = false;
    if (budget > 0) {
      search: for (let i = 0; i < n; i++)
        for (let j = i + 2; j < n; j++) {
          // (the last side and the first meet at a corner)
          if (i === 0 && j === n - 1) continue;
          const x = crossing(p, i, j);
          if (!x) continue;
          budget--;
          todo.push([x, ...p.slice(i + 1, j + 1)]);
          todo.push([...p.slice(0, i + 1), x, ...p.slice(j + 1)]);
          split = true;
          break search;
        }
    }
    if (!split) out.push(p);
  }
  return out;
}

/** The area enclosed (each loop's, added), in the points' units squared */
export function enclosedArea(pts: readonly Pt[]): number {
  if (pts.length < 3) return 0;
  return simpleLoops(pts).reduce((s, l) => s + Math.abs(signedArea(l)), 0);
}

/** Puts it where the viewer looks for it */
export function installEnclosedArea(): void {
  (
    globalThis as { __pwEnclosedArea?: (pts: readonly Pt[]) => number }
  ).__pwEnclosedArea = (pts) => enclosedArea(pts);
}
