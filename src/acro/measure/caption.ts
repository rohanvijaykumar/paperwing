/**
 * A measurement's caption as the viewer draws it ("measurement leaders and
 * captions", reskin/viewer-patches-measure.ts): its label before the value
 * (the value is always worked out from the drawing, never typed), and for
 * a distance, the caption on the line or above it, moved by its caption
 * offset (/CO).
 */

/** What Paperwing keeps in a measurement's own data (/EPDFCustom) */
export interface MeasureCustom {
  /** Written before the value: "Kitchen: 12 ft 6 in" */
  label?: string;
  captionPosition?: 'inline' | 'top';
}

type Pt = { x: number; y: number };

interface Captioned {
  /** (MeasureCustom, among the rest of its own data) */
  custom?: Record<string, unknown> | null;
  captionOffset?: { dx: number; dy: number } | null;
  /** Above the line in the file (/CP /Top: another app's choice) */
  captionTop?: boolean;
}

/** Whether a distance's caption goes above its line: Paperwing's choice
 *  if it made one, else the file's (/CP) */
export function captionAbove(a: Captioned): boolean {
  const own = a.custom?.captionPosition;
  return own === 'top' || own === 'inline' ? own === 'top' : !!a.captionTop;
}

export function labelOf(a: Captioned): string {
  const l = a.custom?.label;
  return typeof l === 'string' ? l.trim() : '';
}

/** The caption's text: the label, then the value */
export function captionText(a: Captioned, value: string): string {
  const label = labelOf(a);
  if (!label) return value;
  return value ? `${label}: ${value}` : label;
}

/**
 * Where a distance's caption goes. `mid` is the middle of the measuring
 * line, `deg` the text's angle (screen, y down, within ±90°). On the line
 * (inline, no offset): null, the viewer's own place, with a gap in the
 * line. Otherwise the caption is off the line (`off`: the line is drawn
 * whole): above it ("top", 8 pt from the line to the text's middle),
 * then moved by the caption offset, dx along the text and dy up from it.
 */
export function captionPlace(
  a: Captioned,
  mid: Pt,
  deg: number
): { anchor: Pt; off: true } | null {
  const top = captionAbove(a);
  const dx = Number(a.captionOffset?.dx) || 0;
  const dy = Number(a.captionOffset?.dy) || 0;
  if (!top && !dx && !dy) return null;
  const r = (deg * Math.PI) / 180;
  const along = { x: Math.cos(r), y: Math.sin(r) };
  const up = { x: Math.sin(r), y: -Math.cos(r) };
  const lift = (top ? 8 : 0) + dy;
  return {
    anchor: {
      x: mid.x + along.x * dx + up.x * lift,
      y: mid.y + along.y * dx + up.y * lift,
    },
    off: true,
  };
}

type Globals = {
  __pwLabel?: (a: Captioned, value: string) => string;
  __pwCaption?: (
    a: Captioned,
    value: string,
    mid: Pt,
    deg: number
  ) => { text: string; anchor?: Pt; off?: boolean } | null;
};

export function installCaptions(): void {
  const g = globalThis as Globals;
  g.__pwLabel = (a, value) => captionText(a ?? {}, value);
  g.__pwCaption = (a, value, mid, deg) => {
    const place = captionPlace(a ?? {}, mid, deg);
    return { text: captionText(a ?? {}, value), ...(place ?? {}) };
  };
}
