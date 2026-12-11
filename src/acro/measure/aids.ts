/**
 * The measuring aids: snapping to the page's drawing (its paths, their
 * ends and middles, where they cross) and the magnifier by the pointer.
 * One setting for every document (Paperwing's preference), handed to the
 * viewer for each document it measures in. The viewer keeps its own per
 * document, in localStorage under "measurement:snap:<document id>", and
 * reads it when measuring starts there; with the measuring bridge it's
 * told at once.
 */
import { measureBridge, type SnapSettings } from './bridge';

export const SNAP_DEFAULT: SnapSettings = {
  enabled: true,
  loupe: true,
  path: true,
  endpoint: true,
  midpoint: true,
  intersection: true,
};

const SNAP_PREF = 'paperwing:measure-aids';

export function readAids(): SnapSettings {
  try {
    return {
      ...SNAP_DEFAULT,
      ...JSON.parse(localStorage.getItem(SNAP_PREF) ?? '{}'),
    };
  } catch {
    return { ...SNAP_DEFAULT };
  }
}

const listeners = new Set<(s: SnapSettings) => void>();

/** Keeps the aids and hands them to the viewer's document `docId` */
export function writeAids(s: SnapSettings, docId?: string | null): void {
  try {
    localStorage.setItem(SNAP_PREF, JSON.stringify(s));
  } catch {
    /* storage full or off: the viewer's defaults (all on) stay */
  }
  if (docId) applyAids(docId, s);
  listeners.forEach((fn) => fn(s));
}

/** The viewer's document `docId` measures with the aids */
export function applyAids(docId: string, s: SnapSettings = readAids()): void {
  try {
    localStorage.setItem(`measurement:snap:${docId}`, JSON.stringify(s));
  } catch {
    /* (as above) */
  }
  measureBridge()?.snap.set(docId, s);
}

/** The aids changed (in another panel) */
export function onAidsChange(fn: (s: SnapSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Their names and what they do, in the panels' order */
export const AID_LABELS: {
  key: keyof SnapSettings;
  label: string;
  hint?: string;
  /** Needs Snap on */
  sub?: boolean;
}[] = [
  { key: 'enabled', label: 'Snap', hint: 'Measurements snap to the drawing.' },
  { key: 'path', label: 'Snap to paths', sub: true },
  { key: 'endpoint', label: 'Snap to endpoints', sub: true },
  { key: 'midpoint', label: 'Snap to midpoints', sub: true },
  { key: 'intersection', label: 'Snap to intersections', sub: true },
  {
    key: 'loupe',
    label: 'Magnifier',
    hint: 'A close-up beside the pointer as you measure.',
  },
];
