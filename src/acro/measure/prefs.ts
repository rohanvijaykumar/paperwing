/**
 * Measuring preferences, kept for every document: whether measurements
 * stay on the page, how new distances are drawn (leader lines, caption),
 * how near the pointer snaps and the colour of the snap mark, the
 * pointer's position in the info card, and the rulers. The viewer reads
 * the ones it draws with through globals ("snap sensitivity and colour",
 * "measurement leaders and captions", reskin/viewer-patches-measure.ts).
 */
import { captionAbove } from './caption';

export type CaptionPosition = 'inline' | 'top';

/** How a distance is drawn (PDF points; /LL /LLE /LLO /CO, the caption's
 *  place in Paperwing's data) */
export interface LeaderStyle {
  /** Leader line length: the measuring line stands this far off the
   *  measured points (negative: the other side) */
  ll: number;
  /** Leader lines run this far past the measuring line */
  lle: number;
  /** A gap between the measured points and the leader lines */
  llo: number;
  caption: CaptionPosition;
  /** The caption moved along the line (dx) and up from it (dy) */
  co: { dx: number; dy: number };
}

export interface MeasurePrefs {
  /** Measurements are added to the document (else only read out) */
  keep: boolean;
  leader: LeaderStyle;
  /** How near (screen pixels) the pointer snaps */
  snapPx: number;
  /** The snap mark's colour ('' for the app's accent) */
  snapColor: string;
  /** The pointer's position on the page in the info card */
  pointerXY: boolean;
  /** Rulers along the page view */
  rulers: boolean;
}

export const LEADER_DEFAULT: LeaderStyle = {
  ll: 0,
  lle: 0,
  llo: 0,
  caption: 'inline',
  co: { dx: 0, dy: 0 },
};

export const PREFS_DEFAULT: MeasurePrefs = {
  keep: true,
  leader: LEADER_DEFAULT,
  snapPx: 8,
  snapColor: '',
  pointerXY: false,
  rulers: false,
};

/** The snap distances offered (px) */
export const SNAP_PX = { min: 2, max: 24 };

/** Snap mark colours offered: the accent, then plain ones */
export const SNAP_COLORS: { value: string; name: string }[] = [
  { value: '', name: 'Accent' },
  { value: '#e5484d', name: 'Red' },
  { value: '#f76b15', name: 'Orange' },
  { value: '#30a46c', name: 'Green' },
  { value: '#0090ff', name: 'Blue' },
  { value: '#d6409f', name: 'Pink' },
];

const KEY = 'paperwing:measure-prefs';

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;

/** Prefs from what was stored, each value checked */
export function cleanPrefs(raw: unknown): MeasurePrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const l = (
    r.leader && typeof r.leader === 'object' ? r.leader : {}
  ) as Record<string, unknown>;
  const co = (l.co && typeof l.co === 'object' ? l.co : {}) as Record<
    string,
    unknown
  >;
  return {
    keep: typeof r.keep === 'boolean' ? r.keep : true,
    leader: {
      ll: num(l.ll, 0, -500, 500),
      lle: num(l.lle, 0, 0, 200),
      llo: num(l.llo, 0, 0, 200),
      caption: l.caption === 'top' ? 'top' : 'inline',
      co: { dx: num(co.dx, 0, -500, 500), dy: num(co.dy, 0, -500, 500) },
    },
    snapPx: Math.round(num(r.snapPx, 8, SNAP_PX.min, SNAP_PX.max)),
    snapColor:
      typeof r.snapColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.snapColor)
        ? r.snapColor
        : '',
    pointerXY: r.pointerXY === true,
    rulers: r.rulers === true,
  };
}

let cached: MeasurePrefs | null = null;

export function measurePrefs(): MeasurePrefs {
  if (cached) return cached;
  try {
    cached = cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    cached = cleanPrefs({});
  }
  return cached;
}

const listeners = new Set<(p: MeasurePrefs) => void>();

export function setMeasurePrefs(patch: Partial<MeasurePrefs>): MeasurePrefs {
  const next = cleanPrefs({ ...measurePrefs(), ...patch });
  cached = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage off: for this session */
  }
  publish(next);
  listeners.forEach((fn) => fn(next));
  return next;
}

export function onMeasurePrefs(fn: (p: MeasurePrefs) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

type Globals = {
  __pwSnapPx?: number;
  __pwSnapColor?: string;
  __pwLeaderDefaults?: () => Record<string, unknown>;
};

/** The annotation fields a new distance gets */
export function leaderFields(l: LeaderStyle): Record<string, unknown> {
  return {
    leaderLength: l.ll,
    leaderExtension: l.lle,
    leaderOffset: l.llo,
    ...(l.co.dx || l.co.dy ? { captionOffset: { ...l.co } } : {}),
    ...(l.caption === 'top' ? { custom: { captionPosition: 'top' } } : {}),
  };
}

/** A distance as the viewer holds it (the fields its lines are drawn by) */
export interface LeaderFields {
  leaderLength?: number;
  leaderExtension?: number;
  leaderOffset?: number;
  captionOffset?: { dx: number; dy: number } | null;
  custom?: Record<string, unknown> | null;
  captionTop?: boolean;
}

/** A distance's leader lines and caption, as the panel shows them */
export function leaderOf(a: LeaderFields): LeaderStyle {
  const n = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return {
    ll: n(a.leaderLength),
    lle: n(a.leaderExtension),
    llo: n(a.leaderOffset),
    caption: captionAbove(a) ? 'top' : 'inline',
    co: { dx: n(a.captionOffset?.dx), dy: n(a.captionOffset?.dy) },
  };
}

/** The change to a distance for these leader lines and caption (its own
 *  data kept) */
export function leaderPatch(a: LeaderFields, l: LeaderStyle): LeaderFields {
  return {
    leaderLength: l.ll,
    leaderExtension: l.lle,
    leaderOffset: l.llo,
    captionOffset: { dx: l.co.dx, dy: l.co.dy },
    custom: { ...(a.custom ?? {}), captionPosition: l.caption },
  };
}

/** Hands the viewer what it draws with */
function publish(p: MeasurePrefs) {
  const g = globalThis as Globals;
  g.__pwSnapPx = p.snapPx;
  g.__pwSnapColor = p.snapColor || undefined;
  g.__pwLeaderDefaults = () => leaderFields(measurePrefs().leader);
}

export function installMeasurePrefs(): void {
  publish(measurePrefs());
}
