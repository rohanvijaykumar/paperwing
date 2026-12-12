/**
 * Measuring without leaving a markup ("Keep measurements on the page"
 * off, prefs.ts): the viewer hands each finished measurement here instead
 * of adding it ("measuring without a markup",
 * reskin/viewer-patches-measure.ts). Its value is kept for the info card
 * (info.ts), which shows it until the next measurement starts; the
 * document doesn't change and there's no Undo step.
 */
import {
  measureBridge,
  type MeasureKind,
  type MeasureSnapshot,
} from './bridge';
import { angleLock } from './constrain';
import { measurePrefs } from './prefs';

type Pos = { x: number; y: number };

interface Drawn {
  type?: number;
  linePoints?: { start: Pos; end: Pos };
  vertices?: Pos[];
}

/** The annotation types the measuring tools make, by kind */
const TYPE_OF: Record<MeasureKind, number> = {
  distance: 4,
  perimeter: 8,
  area: 7,
};

export interface Readout {
  docId: string;
  pageIndex: number;
  snapshot: MeasureSnapshot;
}

let last: Readout | null = null;
const listeners = new Set<() => void>();

/** The last measurement read out but not kept, if it's still shown */
export function lastReadout(docId?: string | null): Readout | null {
  return last && (!docId || last.docId === docId) ? last : null;
}

export function clearReadout(): void {
  if (!last) return;
  last = null;
  listeners.forEach((fn) => fn());
}

export function onReadout(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The points a finished measurement was drawn through */
export function drawnPoints(a: Drawn): Pos[] {
  if (a.linePoints) return [a.linePoints.start, a.linePoints.end];
  return a.vertices ? [...a.vertices] : [];
}

/** True if the viewer is to drop this measurement (read out instead) */
export function takeMeasurement(
  docId: string,
  pageIndex: number,
  a: Drawn
): boolean {
  if (measurePrefs().keep) return false;
  const b = measureBridge();
  const kind = b?.mode.get(docId);
  if (!b || !kind || a?.type !== TYPE_OF[kind]) return false;
  const pts = drawnPoints(a);
  if (pts.length < (kind === 'area' ? 3 : 2)) return true;
  const snapshot = b.snapshot(kind, pts, b.scaleAt(docId, pageIndex, pts[0]));
  if (snapshot) {
    last = { docId, pageIndex, snapshot };
    listeners.forEach((fn) => fn());
  }
  return true;
}

export function installTransient(): void {
  (
    globalThis as {
      __pwMeasureCommit?: (doc: string, page: number, a: Drawn) => boolean;
    }
  ).__pwMeasureCommit = (doc, page, a) => {
    try {
      const taken = takeMeasurement(doc, page, a);
      // (no markup is made: the next measurement starts afresh all the same)
      if (taken) angleLock.reset();
      return taken;
    } catch {
      return false;
    }
  };
}
