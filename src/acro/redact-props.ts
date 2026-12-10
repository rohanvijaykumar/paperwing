/**
 * Redaction properties (Acrobat's Redaction Tool Properties): how an
 * applied redaction looks (its fill, and the overlay text drawn on it) and
 * how a mark waiting to be applied is outlined. The viewer's redaction
 * marks are PDF Redact annotations, and these are their own keys: the fill
 * is /IC, the overlay text /OverlayText with /Repeat, /DA (font, size,
 * colour) and /Q (alignment), the outline /C. Applying a mark (PDFium)
 * draws the fill and the overlay text into the page.
 */

export type RedactFont = 'helvetica' | 'times' | 'courier';
export type RedactAlign = 'left' | 'center' | 'right';

export interface RedactProps {
  /** The applied redaction's colour; '' for none (the area is left blank) */
  fill: string;
  /** The outline of a mark waiting to be applied */
  outline: string;
  /** Use overlay text */
  overlay: boolean;
  /** Custom text, or a redaction code */
  overlayKind: 'custom' | 'code';
  text: string;
  codeSet: string;
  code: string;
  font: RedactFont;
  fontSize: number;
  /** Auto-size text: fit the text to each mark */
  autoSize: boolean;
  fontColor: string;
  /** Repeat overlay text, to fill the mark */
  repeat: boolean;
  align: RedactAlign;
}

export const DEFAULT_PROPS: RedactProps = {
  fill: '#000000',
  outline: '#E44234',
  overlay: false,
  overlayKind: 'custom',
  text: '',
  codeSet: 'foia',
  code: '(b)(6)',
  font: 'helvetica',
  fontSize: 10,
  autoSize: true,
  fontColor: '#FFFFFF',
  repeat: false,
  align: 'center',
};

/**
 * Redaction codes: the reason or law each redaction is made under, as
 * Acrobat Pro comes with them (U.S. FOIA and U.S. Privacy Act).
 */
export const CODE_SETS: { id: string; name: string; codes: string[] }[] = [
  {
    id: 'foia',
    name: 'U.S. FOIA',
    codes: [
      '(b)(1)',
      '(b)(2)',
      '(b)(3)',
      '(b)(4)',
      '(b)(5)',
      '(b)(6)',
      '(b)(7)',
      '(b)(7)(A)',
      '(b)(7)(B)',
      '(b)(7)(C)',
      '(b)(7)(D)',
      '(b)(7)(E)',
      '(b)(7)(F)',
      '(b)(8)',
      '(b)(9)',
    ],
  },
  {
    id: 'privacy',
    name: 'U.S. Privacy Act',
    codes: [
      '(d)(5)',
      '(j)(1)',
      '(j)(2)',
      '(k)(1)',
      '(k)(2)',
      '(k)(3)',
      '(k)(4)',
      '(k)(5)',
      '(k)(6)',
      '(k)(7)',
    ],
  },
];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown, fallback: string) =>
  typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : fallback;

/** Properties read back (from storage, or anywhere): anything missing or
 *  wrong is the default */
export function cleanProps(v: unknown): RedactProps {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_PROPS;
  const set = CODE_SETS.find((s) => s.id === o.codeSet) ?? CODE_SETS[0];
  const size = Number(o.fontSize);
  return {
    fill: o.fill === '' ? '' : hex(o.fill, d.fill),
    outline: hex(o.outline, d.outline),
    overlay: typeof o.overlay === 'boolean' ? o.overlay : d.overlay,
    overlayKind: o.overlayKind === 'code' ? 'code' : 'custom',
    text: typeof o.text === 'string' ? o.text.slice(0, 200) : d.text,
    codeSet: set.id,
    code:
      typeof o.code === 'string' && set.codes.includes(o.code)
        ? o.code
        : set.codes.includes(d.code)
          ? d.code
          : set.codes[0],
    font: o.font === 'times' || o.font === 'courier' ? o.font : 'helvetica',
    fontSize:
      Number.isFinite(size) && size >= 4 && size <= 72
        ? Math.round(size * 2) / 2
        : d.fontSize,
    autoSize: typeof o.autoSize === 'boolean' ? o.autoSize : d.autoSize,
    fontColor: hex(o.fontColor, d.fontColor),
    repeat: typeof o.repeat === 'boolean' ? o.repeat : d.repeat,
    align: o.align === 'left' || o.align === 'right' ? o.align : 'center',
  };
}

/** The words drawn on each redaction ('' for none) */
export function overlayWords(p: RedactProps): string {
  if (!p.overlay) return '';
  return (p.overlayKind === 'code' ? p.code : p.text).trim();
}

/** The engine's standard fonts (PdfStandardFont) */
const FONT_ID: Record<RedactFont, number> = {
  courier: 0,
  helvetica: 4,
  times: 8,
};
/** Text alignment (PdfTextAlignment) */
const ALIGN_ID: Record<RedactAlign, number> = { left: 0, center: 1, right: 2 };

/** Average glyph widths (of the font size), when there's nothing to
 *  measure with */
const AVG_WIDTH: Record<RedactFont, number> = {
  helvetica: 0.56,
  times: 0.5,
  courier: 0.6,
};

/** The fonts as the page shows them (metric-compatible with PDF's own:
 *  Arial and Liberation Sans with Helvetica, and so on) */
export const FONT_CSS: Record<RedactFont, string> = {
  helvetica: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  times: '"Times New Roman", Times, "Liberation Serif", serif',
  courier: '"Courier New", Courier, "Liberation Mono", monospace',
};

export type Measure = (text: string, font: RedactFont) => number;

/** The width of `text` at 1pt, by a canvas in the window (or estimated) */
export const measureText: Measure = (() => {
  let ctx: CanvasRenderingContext2D | null | undefined;
  return (text, font) => {
    if (ctx === undefined) {
      try {
        ctx =
          typeof document !== 'undefined'
            ? document.createElement('canvas').getContext('2d')
            : null;
      } catch {
        ctx = null;
      }
    }
    if (!ctx) return text.length * AVG_WIDTH[font];
    ctx.font = `100px ${FONT_CSS[font]}`;
    return ctx.measureText(text).width / 100;
  };
})();

/* -- Laying out overlay text ----------------------------------------- */

/**
 * The height of a row of overlay text, of the font size. PDFium sets rows
 * the font's ascent plus descent apart: 1.116 (Helvetica), 1.106 (Times),
 * 1.132 (Courier). Rows are fitted at a little more, so they always fit.
 */
export const LINE_HEIGHT = 1.15;
/** The row height PDFium gives each font (the page shows it the same) */
export const ENGINE_LINE: Record<RedactFont, number> = {
  helvetica: 1.116,
  times: 1.106,
  courier: 1.132,
};
/** The smallest overlay text: anything smaller isn't drawn at all */
export const MIN_SIZE = 4;
const MAX_SIZE = 72;
/** Of the room across, what the text may take (the rest: slack for the
 *  engine measuring a letter a little wider than the window does, so a
 *  row never wraps) */
const ACROSS = 0.95;

const half = (n: number) => Math.floor(n * 2 + 1e-9) / 2;

interface RectLike {
  origin: { x: number; y: number };
  size: { width: number; height: number };
}

/** Where a line's (or area's) overlay text goes: in whole points inside
 *  it (the engine rounds a rect it's given down to whole points), with 5%
 *  of its width left at each side */
export interface Plate {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function overlayPlate(r: RectLike): Plate | null {
  const e = 1e-3;
  const x0 = Math.ceil(r.origin.x - e);
  const y0 = Math.ceil(r.origin.y - e);
  const x1 = Math.floor(r.origin.x + r.size.width + e);
  const y1 = Math.floor(r.origin.y + r.size.height + e);
  const w = x1 - x0;
  const h = y1 - y0;
  if (!(w > 0 && h > 0)) return null;
  const pad = Math.floor(w * 0.05);
  return { x: x0 + pad, y: y0, width: w - 2 * pad, height: h };
}

/** Words into rows no wider than `width` at `size` (whole words: null if
 *  one is wider on its own) */
function wrap(
  words: string[],
  size: number,
  width: number,
  font: RedactFont,
  measure: Measure
): string[] | null {
  const rows: string[] = [];
  let row = '';
  for (const w of words) {
    if (measure(w, font) * size > width) return null;
    const next = row ? `${row} ${w}` : w;
    if (row && measure(next, font) * size > width) {
      rows.push(row);
      row = w;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}

export interface OverlayLayout {
  /** The font size */
  size: number;
  /** The rows, top to bottom (each fits across; all of them fit the
   *  height) */
  rows: string[];
}

/**
 * Overlay text laid out in a box `width` by `height` (a plate's): at
 * `size` or smaller, never outside the box, never a word broken. Repeated,
 * the box is filled with whole rows of the text; once, the largest size
 * (up to `size`) its words fit at, wrapped at spaces, or as many whole rows
 * as fit. Null when not even one word fits at the smallest size: nothing
 * is drawn then (rather than letters one under another).
 */
export function layoutOverlay(
  text: string,
  width: number,
  height: number,
  font: RedactFont,
  size: number,
  repeat: boolean,
  measure: Measure = measureText
): OverlayLayout | null {
  const words = text.split(/\s+/).filter(Boolean);
  const across = width * ACROSS;
  if (!words.length || !(across > 0) || !(height > 0)) return null;
  const top = half(Math.min(size || MAX_SIZE, MAX_SIZE, height / LINE_HEIGHT));
  if (top < MIN_SIZE) return null;
  const rowsAt = (s: number) => Math.floor(height / (s * LINE_HEIGHT) + 1e-9);
  if (repeat) {
    const unit = words.join(' ');
    const w = measure(unit, font);
    const s = half(Math.min(top, w > 0 ? across / w : top));
    if (s >= MIN_SIZE) {
      const gap = measure(' ', font);
      const per = Math.max(1, Math.floor((across / s + gap) / (w + gap)));
      const row = Array(per).fill(unit).join(' ');
      return { size: s, rows: Array(rowsAt(s)).fill(row) };
    }
    // (not even once across: wrapped at its spaces, as if not repeated)
  }
  for (let s = top; s >= MIN_SIZE; s -= 0.5) {
    const rows = wrap(words, s, across, font, measure);
    if (rows && rows.length <= rowsAt(s)) return { size: s, rows };
  }
  // It doesn't all fit: the rows that do, at the largest size every word
  // fits across at
  const longest = Math.max(...words.map((w) => measure(w, font)));
  const s = half(Math.min(top, longest > 0 ? across / longest : top));
  if (s < MIN_SIZE) return null;
  const rows = wrap(words, s, across, font, measure) ?? [];
  return { size: s, rows: rows.slice(0, rowsAt(s)) };
}

/**
 * Auto-size text: the largest size (72pt at most) the text fits the box
 * at, wrapped at its spaces if that's bigger; 4pt at the least.
 */
export function fitFontSize(
  text: string,
  width: number,
  height: number,
  font: RedactFont,
  measure: Measure = measureText
): number {
  if (!text) return 0;
  const l = layoutOverlay(text, width, height, font, MAX_SIZE, false, measure);
  return l ? l.size : MIN_SIZE;
}

/** The largest size repeated overlay text is auto-sized to (a line of
 *  body text: an area mark is filled with rows of it, not one big word) */
const REPEAT_MAX = 12;

/**
 * Auto-size text with Repeat overlay text on: body text (12pt at most),
 * smaller only for a row to fit the mark's height or the text to fit once
 * across it; the mark is then filled with as many rows and copies as fit
 * (a line of text gets one row, an area rows of it). 4pt at the least.
 */
export function fitRepeatSize(
  text: string,
  width: number,
  height: number,
  font: RedactFont,
  measure: Measure = measureText
): number {
  if (!text) return 0;
  const once = measure(text, font);
  const size = Math.min(
    REPEAT_MAX,
    height / LINE_HEIGHT,
    once > 0 ? (width * ACROSS) / once : REPEAT_MAX
  );
  return Math.max(MIN_SIZE, half(size));
}

/** Auto-size text for a mark: what fits its smallest line (a text mark's
 *  lines, or an area's one rect) */
export function autoFontSize(
  words: string,
  font: RedactFont,
  lines: RectLike[],
  repeat: boolean,
  measure: Measure = measureText
): number {
  const fit = repeat ? fitRepeatSize : fitFontSize;
  const sizes = lines
    .map(overlayPlate)
    .filter((p): p is Plate => !!p)
    .map((p) => fit(words, p.width, p.height, font, measure));
  return sizes.length ? Math.min(...sizes) : MIN_SIZE;
}

/**
 * A mark's own keys for these properties (the viewer's Redact annotation
 * object). `rects` are the mark's lines (a text mark) and size its overlay
 * text when Auto-size text is on: it has to fit the shortest line.
 */
export function markFields(
  p: RedactProps,
  rect: RectLike,
  rects: RectLike[] = [],
  measure: Measure = measureText
): Record<string, unknown> {
  const words = overlayWords(p);
  const lines = rects.length ? rects : [rect];
  let fontSize = p.fontSize;
  if (words && p.autoSize)
    fontSize = autoFontSize(words, p.font, lines, p.repeat, measure);
  return {
    color: p.fill || 'transparent',
    strokeColor: p.outline,
    opacity: 1,
    overlayText: words,
    overlayTextRepeat: p.repeat,
    fontFamily: FONT_ID[p.font],
    fontSize: words ? fontSize : p.fontSize,
    fontColor: p.fontColor,
    overlayColor: p.fontColor,
    textAlign: ALIGN_ID[p.align],
  };
}

/** Set on the redact tool's defaults while Auto-size text is on: a mark
 *  drawn by hand comes with it, and is fitted as it's made (fitDrawnMark) */
export const FIT_KEY = 'pwAutoSize';

/** The redact tool's defaults (marks drawn by hand): sized as set, or
 *  marked to be fitted to the mark once it's drawn (Auto-size text) */
export function toolDefaults(p: RedactProps): Record<string, unknown> {
  const words = overlayWords(p);
  return {
    color: p.fill || 'transparent',
    strokeColor: p.outline,
    opacity: 1,
    overlayText: words,
    overlayTextRepeat: p.repeat,
    fontFamily: FONT_ID[p.font],
    fontSize: p.fontSize,
    fontColor: p.fontColor,
    overlayColor: p.fontColor,
    textAlign: ALIGN_ID[p.align],
    [FIT_KEY]: !!(words && p.autoSize),
  };
}

/** A standard font's family (PdfStandardFont: 0-3 Courier, 4-7
 *  Helvetica, 8-11 Times, each in its bold and italic too) */
export function fontOf(id: unknown): RedactFont {
  const n = Number(id);
  if (n >= 0 && n <= 3) return 'courier';
  if (n >= 8 && n <= 11) return 'times';
  return 'helvetica';
}

/**
 * A Redact annotation drawn by hand, as it's made: with Auto-size text on
 * (the tool's defaults say so: FIT_KEY), its overlay text sized to fit it
 * as a found mark's is. The key itself is taken off (it's no PDF key).
 * Anything else is returned as it is.
 */
export function fitDrawnMark<T extends Record<string, any>>(
  a: T,
  measure: Measure = measureText
): T {
  if (!a || !(FIT_KEY in a)) return a;
  const { [FIT_KEY]: fit, ...rest } = a;
  const words = typeof rest.overlayText === 'string' ? rest.overlayText : '';
  const lines: RectLike[] = rest.segmentRects?.length
    ? rest.segmentRects
    : rest.rect
      ? [rest.rect]
      : [];
  if (!fit || !words || !lines.length) return rest as unknown as T;
  return {
    ...rest,
    fontSize: autoFontSize(
      words,
      fontOf(rest.fontFamily),
      lines,
      !!rest.overlayTextRepeat,
      measure
    ),
  } as unknown as T;
}

const PROPS_KEY = 'paperwing:redact-props';
/**
 * Saved properties carry this. Those saved without it (by 2.2.0's test
 * builds) had overlay text kept on from one try of it, so every mark after
 * that, right-clicked ones too, came with words on: read back, their
 * overlay text is off (its words, font and the rest are kept for when it's
 * turned on again). Turned on from now on, it stays on.
 */
const PROPS_VERSION = 2;

export function loadProps(): RedactProps {
  try {
    const raw = JSON.parse(localStorage.getItem(PROPS_KEY) ?? 'null');
    const p = cleanProps(raw);
    if (raw?.v !== PROPS_VERSION) p.overlay = false;
    return p;
  } catch {
    return { ...DEFAULT_PROPS };
  }
}

export function saveProps(p: RedactProps): void {
  try {
    localStorage.setItem(PROPS_KEY, JSON.stringify({ ...p, v: PROPS_VERSION }));
  } catch {
    /* storage full or off: they last until the app closes */
  }
}
