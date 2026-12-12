/**
 * The viewer's measuring state, as the "measuring state for Paperwing"
 * viewer patch hands it over (reskin/viewer-patches-measure.ts): its
 * scales (one list per document, the active one used where no scale area
 * applies), scale areas (the page's /VP viewports), calibration, the
 * measurement being drawn or selected, snapping. null in a build without
 * the patch: the measuring tools still work, Paperwing's panel shows less.
 */

export type Unit = 'in' | 'mm' | 'cm' | 'pt' | 'ft' | 'm' | 'yd' | 'km' | 'mi';

/** Decimal places (1, 0.1, 0.01…) or, below zero, a fraction (-16 = 1/16) */
export type Precision = number;

export interface ScalePreset {
  id: string;
  name: string;
  /** "1 in on the page…" */
  page: { value: number; unit: Unit };
  /** "…is 10 ft in the world" */
  world: { value: number; unit: Unit };
  precision: Precision;
  /** Values also in a second unit (feet and inches) */
  showSecondary: boolean;
  secondary?: { unit: Unit; precision?: Precision };
  /** Up and down at another scale */
  vertical?: {
    page: { value: number; unit: Unit };
    world: { value: number; unit: Unit };
  };
}

export interface ScaleState {
  presets: ScalePreset[];
  activePresetId: string;
}

export interface NumberFormat {
  U: string;
  C: number;
  F: 'D' | 'F' | 'R' | 'T';
  D: number;
  FD?: boolean;
  RT?: string;
  RD?: string;
  PS?: string;
  SS?: string;
  O?: 'S' | 'P';
}

export interface ScaleArea {
  pageIndex: number;
  index: number;
  /** PDF user space, origin bottom left */
  box: { left: number; bottom: number; right: number; top: number };
  name: string;
  /** scale: measured with its own; unscaled: the page's; other: a map or
   *  data the viewer can't use */
  kind: 'scale' | 'unscaled' | 'other';
  preset: ScalePreset | null;
}

export interface ScaleContext {
  preset: ScalePreset;
  userUnit: number;
  area: ScaleArea | null;
}

export type MeasureKind = 'distance' | 'perimeter' | 'area';

/** The measurement being drawn (preview) or selected */
export interface MeasureSnapshot {
  toolId: MeasureKind;
  /** In the preset's world unit (area: squared) */
  rawPdfUnits: number;
  angleDeg?: number;
  deltaX?: number;
  deltaY?: number;
  preset: ScalePreset;
  areaName?: string;
}

/** A point, top-down page coordinates (as annotations hold them) */
export interface Pos {
  x: number;
  y: number;
}

export interface MeasurePointer {
  documentId: string;
  pageIndex: number;
  /** top-down page coordinates */
  x: number;
  y: number;
}

export interface LoupeSnapshot {
  documentId: string;
  pageIndex: number;
  pdfX: number;
  pdfY: number;
  snap: {
    kind: SnapKind;
    pdfX: number;
    pdfY: number;
    label: string;
  } | null;
}

export type SnapKind = 'path' | 'endpoint' | 'midpoint' | 'intersection';

export interface SnapSettings {
  enabled: boolean;
  loupe: boolean;
  path: boolean;
  endpoint: boolean;
  midpoint: boolean;
  intersection: boolean;
}

export interface CalibrationState {
  phase: 'idle' | 'placing-first' | 'placing-second' | 'confirming';
}

type Unsub = () => void;

export interface MeasureBridge {
  scale: {
    get(doc: string): ScaleState;
    set(doc: string, state: ScaleState): void;
    active(doc: string): ScalePreset;
    setActive(doc: string, id: string): void;
    add(doc: string, preset?: Partial<ScalePreset>): string;
    update(doc: string, id: string, patch: Partial<ScalePreset>): void;
    remove(doc: string, id: string): void;
    sub(doc: string, fn: () => void): Unsub;
  };
  mode: {
    get(doc: string): MeasureKind | null;
    set(doc: string, mode: MeasureKind | null): void;
    sub(doc: string, fn: () => void): Unsub;
  };
  calibration: {
    get(doc: string): CalibrationState;
    start(doc: string, target?: unknown): void;
    reset(doc: string): void;
    sub(doc: string, fn: () => void): Unsub;
  };
  areas: {
    get(doc: string, page: number): readonly ScaleArea[];
    ensure(doc: string): void;
    reload(doc: string): Promise<void>;
    sub(doc: string, fn: () => void): Unsub;
    /** true: read; false: the engine can't; null: not yet */
    ready(doc: string): boolean | null;
    userUnit(doc: string, page: number): number;
    at(doc: string, page: number, p: Pos | null): ScaleArea | null;
    label(area: ScaleArea): string;
    arm(doc: string): void;
    armed(doc: string): boolean;
    disarm(doc: string): void;
    dialog(doc: string, d: unknown): void;
  };
  scaleAt(doc: string, page: number, p: Pos | null): ScaleContext;
  annotationScale(doc: string, a: unknown): ScaleContext;
  length(points: readonly Pos[], ctx: ScaleContext): number;
  areaOf(points: readonly Pos[], ctx: ScaleContext): number;
  snapshot(
    kind: MeasureKind,
    points: readonly Pos[],
    ctx: ScaleContext
  ): MeasureSnapshot | null;
  parsePreset(measureJson: string, userUnit?: number): ScalePreset | null;
  format: {
    value(raw: number, chain: readonly NumberFormat[]): string;
    distance(p: ScalePreset): NumberFormat[];
    area(p: ScalePreset): NumberFormat[];
    ratio(p: ScalePreset): string;
    dict(p: ScalePreset, userUnit?: number): unknown;
    units: readonly Unit[];
    toIn: Readonly<Record<Unit, number>>;
  };
  preview: {
    get(): MeasureSnapshot | null;
    sub(fn: (s: MeasureSnapshot | null) => void): Unsub;
  };
  selected: {
    get(): MeasureSnapshot | null;
    sub(fn: (s: MeasureSnapshot | null) => void): Unsub;
  };
  pointer: { get(): MeasurePointer | null; sub(fn: () => void): Unsub };
  loupe: { sub(fn: (s: LoupeSnapshot | null) => void): Unsub };
  snap: {
    get(doc: string): SnapSettings;
    set(doc: string, patch: Partial<SnapSettings>): void;
    sub(doc: string, fn: () => void): Unsub;
    /** The page whose lines snapping has read (one at a time), if any */
    lines?(): {
      documentId: string;
      pageIndex: number;
      count: number;
      enabled: boolean;
    } | null;
  };
  /** A page's viewports (/VP) in the file, written straight in (no Undo
   *  step): `index` -1 adds one (its index back, null if it failed) */
  vp?: {
    set(
      doc: string,
      page: number,
      index: number,
      box: { left: number; bottom: number; right: number; top: number },
      name: string,
      preset: ScalePreset | null
    ): Promise<number | null>;
    remove(doc: string, page: number, index: number): Promise<boolean>;
    move(doc: string, page: number, from: number, to: number): Promise<boolean>;
    /** Whether two scales measure the same */
    same(a: ScalePreset, b: ScalePreset): boolean;
  };
  pageMeta(
    doc: string,
    page: number
  ): {
    pageWidthPdf: number;
    pageHeightPdf: number;
    pageCssScale: number;
  } | null;
}

/** The viewer's measuring state, once the viewer has loaded (null before,
 *  or in a build without the patch) */
export function measureBridge(): MeasureBridge | null {
  const b = (globalThis as { __pwMeasure?: MeasureBridge }).__pwMeasure;
  return b && typeof b.scale?.get === 'function' ? b : null;
}

/** The measuring tools' annotation intents, by kind */
export const INTENT_OF: Record<MeasureKind, string> = {
  distance: 'LineDimension',
  perimeter: 'PolyLineDimension',
  area: 'PolygonDimension',
};

export const KIND_OF_INTENT: Record<string, MeasureKind> = {
  LineDimension: 'distance',
  PolyLineDimension: 'perimeter',
  PolygonDimension: 'area',
};

/** The viewer annotation tool each kind draws with */
export const TOOL_OF: Record<MeasureKind, string> = {
  distance: 'line',
  perimeter: 'polyline',
  area: 'polygon',
};

export const COMMAND_OF: Record<MeasureKind, string> = {
  distance: 'annotation:add-distance',
  perimeter: 'annotation:add-perimeter',
  area: 'annotation:add-area',
};
