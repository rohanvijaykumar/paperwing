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

export type Measure = (text: string, font: RedactFont) => number;

/** The width of `text` at 1pt, by a canvas in the window (or estimated) */
export const measureText: Measure = (() => {
  let ctx: CanvasRenderingContext2D | null | undefined;
  const css: Record<RedactFont, string> = {
    helvetica: 'Helvetica, Arial, sans-serif',
    times: '"Times New Roman", Times, serif',
    courier: '"Courier New", Courier, monospace',
  };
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
    ctx.font = `100px ${css[font]}`;
    return ctx.measureText(text).width / 100;
  };
})();

/**
 * Auto-size text: the size that fits `text` across the mark (with a little
 * room each side) and within its height; 4pt at the least, 72 at most.
 */
export function fitFontSize(
  text: string,
  width: number,
  height: number,
  font: RedactFont,
  measure: Measure = measureText
): number {
  if (!text) return 0;
  const w = measure(text, font);
  const across = w > 0 ? (width * 0.9) / w : 72;
  const tall = height * 0.75;
  const size = Math.min(across, tall, 72);
  return Math.max(4, Math.floor(size * 2) / 2);
}

/** The largest size repeated overlay text is auto-sized to (a line of
 *  body text: an area mark is filled with rows of it, not one big word) */
const REPEAT_MAX = 12;

/**
 * Auto-size text with Repeat overlay text on: small enough that the text
 * shows at least twice across the mark (else repeating it would change
 * nothing), within the mark's height and no bigger than body text; 4pt at
 * the least.
 */
export function fitRepeatSize(
  text: string,
  width: number,
  height: number,
  font: RedactFont,
  measure: Measure = measureText
): number {
  if (!text) return 0;
  // (two copies and the space between them)
  const twice = measure(`${text} ${text}`, font);
  const across = twice > 0 ? (width * 0.9) / twice : REPEAT_MAX;
  const size = Math.min(across, height * 0.75, REPEAT_MAX);
  return Math.max(4, Math.floor(size * 2) / 2);
}

interface RectLike {
  origin: { x: number; y: number };
  size: { width: number; height: number };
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
  return Math.min(
    ...lines.map((r) => fit(words, r.size.width, r.size.height, font, measure))
  );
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

const FONT_OF: Record<number, RedactFont> = {
  0: 'courier',
  4: 'helvetica',
  8: 'times',
};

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
      FONT_OF[rest.fontFamily as number] ?? 'helvetica',
      lines,
      !!rest.overlayTextRepeat,
      measure
    ),
  } as unknown as T;
}

const PROPS_KEY = 'paperwing:redact-props';

export function loadProps(): RedactProps {
  try {
    return cleanProps(JSON.parse(localStorage.getItem(PROPS_KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_PROPS };
  }
}

export function saveProps(p: RedactProps): void {
  try {
    localStorage.setItem(PROPS_KEY, JSON.stringify(p));
  } catch {
    /* storage full or off: they last until the app closes */
  }
}
