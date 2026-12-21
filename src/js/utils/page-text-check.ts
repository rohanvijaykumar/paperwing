/**
 * Whether a page already says what it says in text, or is a scan whose
 * words are still only in its picture: for OCR (ocr.ts), Compare's OCR,
 * and the notices of Redact and Read aloud. A stamp, a Bates number, a
 * header or a footer typed on a scan doesn't make it text (#116), and
 * where such text is read again by OCR it isn't added twice. Light: no
 * OCR engine, no PDF writer, no PDF.js (what a page draws comes from its
 * PDF.js operator list, read with its codes).
 */

/** PDF.js's operator codes (its OPS), as far as they're read here; passed
 *  in so this file doesn't load PDF.js */
export type OperatorCodes = Record<
  | 'save'
  | 'restore'
  | 'transform'
  | 'setTextRenderingMode'
  | 'setGState'
  | 'paintFormXObjectBegin'
  | 'paintFormXObjectEnd'
  | 'paintImageXObject'
  | 'paintInlineImageXObject'
  | 'paintImageMaskXObject'
  | 'showText'
  | 'showSpacedText'
  | 'nextLineShowText'
  | 'nextLineSetSpacingShowText',
  number
>;

/**
 * A page already has text when its own text adds up to at least this many
 * characters other than spaces: more than a page number, a date or a short
 * stamp on a scan. Invisible text counts too (an earlier OCR's), so OCR run
 * again doesn't add a second copy.
 */
export const MIN_PAGE_TEXT_CHARS = 20;

/**
 * On a scan (a page mostly covered by pictures, SCAN_IMAGE_COVER), text
 * counts as the page's own only from this many characters other than
 * spaces. Less is a stamp, a Bates number, a header or a footer put on the
 * scan, and the scan itself still has to be read.
 */
export const MIN_SCAN_TEXT_CHARS = 200;

/** A page is a scan when its pictures cover at least this much of it */
export const SCAN_IMAGE_COVER = 0.5;

/** How many characters other than spaces the text has */
export function textChars(text: string): number {
  return text.replace(/\s/gu, '').length;
}

/** The text is more than a stray page number or stamp
 *  (MIN_PAGE_TEXT_CHARS) */
export function hasOwnText(text: string): boolean {
  return textChars(text) >= MIN_PAGE_TEXT_CHARS;
}

/** What a page draws, as far as deciding whether it's a scan goes */
export interface PageMarks {
  /** The part of the page (0 to 1) that its pictures cover */
  imageCover: number;
  /** Characters other than spaces in text that isn't seen: an earlier
   *  OCR's (drawn invisible, or fully transparent) */
  hiddenChars: number;
}

/**
 * The text is what the page says, so it's left as it is: more than a stray
 * page number (hasOwnText), and on a scan (SCAN_IMAGE_COVER) more than a
 * stamp or a header (MIN_SCAN_TEXT_CHARS), unless it's an earlier OCR's,
 * which is never seen. `marks` (pageMarksOf) is only asked for when it
 * decides.
 */
export async function isOwnTextEnough(
  text: string,
  marks: () => Promise<PageMarks>
): Promise<boolean> {
  const chars = textChars(text);
  if (chars < MIN_PAGE_TEXT_CHARS) return false;
  if (chars >= MIN_SCAN_TEXT_CHARS) return true;
  let found: PageMarks;
  try {
    found = await marks();
  } catch {
    // (what it draws can't be read: as before, its text counts)
    return true;
  }
  return (
    found.imageCover < SCAN_IMAGE_COVER ||
    found.hiddenChars >= MIN_PAGE_TEXT_CHARS
  );
}

/**
 * The page is a scan whose words are only in its picture: nothing but a
 * little typed text on it (a stamp, a page number, a header; or none) and
 * no earlier OCR's text. `marks` (pageMarksOf) is only asked for when the
 * text is short enough to decide.
 */
export async function isUnreadScan(
  text: string,
  marks: () => Promise<PageMarks>
): Promise<boolean> {
  if (textChars(text) >= MIN_SCAN_TEXT_CHARS) return false;
  const { imageCover, hiddenChars } = await marks();
  return imageCover >= SCAN_IMAGE_COVER && hiddenChars < MIN_PAGE_TEXT_CHARS;
}

type Matrix = [number, number, number, number, number, number];

function multiply(m: readonly number[], n: readonly number[]): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** A PDF.js operator list, as far as it's read here */
interface OperatorList {
  fnArray: readonly number[];
  argsArray: readonly unknown[];
}

/** The state the drawing of a page keeps (PDF graphics state), as far as
 *  it's read here */
interface DrawState {
  ctm: Matrix;
  /** Text rendering mode (3 and 7 draw nothing) */
  textMode: number;
  /** Fill opacity */
  fillAlpha: number;
}

/** Characters other than spaces in the glyphs a text operator shows */
function glyphChars(glyphs: unknown): number {
  if (!Array.isArray(glyphs)) return 0;
  let n = 0;
  for (const g of glyphs) {
    const u = (g as { unicode?: unknown } | null)?.unicode;
    if (typeof u === 'string') n += textChars(u);
  }
  return n;
}

/**
 * What a page draws (PageMarks), from its PDF.js operator list: how much of
 * the page (its view box) its pictures cover, each filling the unit square
 * of the transform it's drawn with (overlaps counted once each, so capped
 * at 1), and how much of its text isn't seen.
 */
export function pageMarksOf(
  ops: OperatorList,
  view: readonly number[],
  OPS: OperatorCodes
): PageMarks {
  const showing = new Set(
    [
      OPS.showText,
      OPS.showSpacedText,
      OPS.nextLineShowText,
      OPS.nextLineSetSpacingShowText,
    ].filter((op) => op !== undefined)
  );
  const [vx0, vy0, vx1, vy1] = view;
  const pageArea = (vx1 - vx0) * (vy1 - vy0);
  let st: DrawState = { ctm: [1, 0, 0, 1, 0, 0], textMode: 0, fillAlpha: 1 };
  const stack: DrawState[] = [];
  let covered = 0;
  let hiddenChars = 0;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[] | null;
    if (showing.has(fn)) {
      if (st.textMode === 3 || st.textMode === 7 || st.fillAlpha === 0)
        hiddenChars += glyphChars(args?.[args.length - 1]);
      continue;
    }
    switch (fn) {
      case OPS.save:
        stack.push(st);
        st = { ...st };
        break;
      case OPS.restore:
        st = stack.pop() ?? st;
        break;
      case OPS.transform:
        if (args && args.length >= 6)
          st = { ...st, ctm: multiply(st.ctm, args as number[]) };
        break;
      case OPS.setTextRenderingMode:
        if (typeof args?.[0] === 'number') st = { ...st, textMode: args[0] };
        break;
      case OPS.setGState: {
        const pairs = args?.[0];
        if (!Array.isArray(pairs)) break;
        for (const pair of pairs)
          if (
            Array.isArray(pair) &&
            pair[0] === 'ca' &&
            typeof pair[1] === 'number'
          )
            st = { ...st, fillAlpha: pair[1] };
        break;
      }
      case OPS.paintFormXObjectBegin: {
        stack.push(st);
        const m = args?.[0];
        st =
          Array.isArray(m) && m.length >= 6
            ? { ...st, ctm: multiply(st.ctm, m) }
            : { ...st };
        break;
      }
      case OPS.paintFormXObjectEnd:
        st = stack.pop() ?? st;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject: {
        const m = st.ctm;
        const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]];
        const ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
        const w =
          Math.min(vx1, Math.max(...xs)) - Math.max(vx0, Math.min(...xs));
        const h =
          Math.min(vy1, Math.max(...ys)) - Math.max(vy0, Math.min(...ys));
        if (w > 0 && h > 0) covered += w * h;
        break;
      }
    }
  }
  return {
    imageCover: pageArea > 0 ? Math.min(1, covered / pageArea) : 0,
    hiddenChars,
  };
}

/**
 * Where a piece of the page's own text is seen, in points from the top left
 * of the page as shown: the corner where its baseline starts, the way along
 * its baseline (as long as the text) and the way up (as tall as the font).
 */
export interface TextQuad {
  str: string;
  origin: [number, number];
  along: [number, number];
  up: [number, number];
}

/** A text piece as PDF.js reads it, with where it is (TextItem) */
export interface PlacedTextPiece {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
  height?: number;
}

/** Where the page's own text pieces are seen (TextQuad); `toShown` is the
 *  page's viewport at scale 1 (convertToViewportPoint) */
export function textQuadsOf(
  items: readonly PlacedTextPiece[],
  toShown: (x: number, y: number) => number[]
): TextQuad[] {
  const quads: TextQuad[] = [];
  for (const item of items) {
    const t = item.transform;
    if (!item.str?.trim() || !t || t.length < 6) continue;
    const runs = Math.hypot(t[0], t[1]);
    const rises = Math.hypot(t[2], t[3]);
    if (!(runs > 0) || !(rises > 0)) continue;
    const width = item.width ?? 0;
    const height = item.height || rises;
    if (!(width > 0)) continue;
    const at = (x: number, y: number): [number, number] => {
      const [sx, sy] = toShown(x, y);
      return [sx, sy];
    };
    const origin = at(t[4], t[5]);
    const end = at(t[4] + (t[0] / runs) * width, t[5] + (t[1] / runs) * width);
    const top = at(
      t[4] + (t[2] / rises) * height,
      t[5] + (t[3] / rises) * height
    );
    quads.push({
      str: item.str,
      origin,
      along: [end[0] - origin[0], end[1] - origin[1]],
      up: [top[0] - origin[0], top[1] - origin[1]],
    });
  }
  return quads;
}

/** A TextQuad for text in an upright box (x, y its top left, y down), as
 *  Compare keeps it */
export function quadOfBox(
  str: string,
  box: { x: number; y: number; width: number; height: number }
): TextQuad {
  return {
    str,
    origin: [box.x, box.y + box.height],
    along: [box.width, 0],
    up: [0, -box.height],
  };
}

/** The point is on the text (a little past its ends, and below its baseline
 *  as far as letters hang) */
function onQuad(q: TextQuad, x: number, y: number): boolean {
  const [ax, ay] = q.along;
  const [ux, uy] = q.up;
  const det = ax * uy - ay * ux;
  if (Math.abs(det) < 1e-9) return false;
  const dx = x - q.origin[0];
  const dy = y - q.origin[1];
  // (where the point is along the text and up it, 0 to 1 on the text)
  const s = (dx * uy - dy * ux) / det;
  const t = (ax * dy - ay * dx) / det;
  const slack = (0.5 * Math.hypot(ux, uy)) / Math.hypot(ax, ay);
  return s >= -slack && s <= 1 + slack && t >= -0.35 && t <= 1.2;
}

/** Letters and digits only, lower case: how a word is compared */
function letters(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** The word is somewhere in the text, give or take a few misread letters
 *  (one in three) */
export function readsAsPartOf(word: string, text: string): boolean {
  const w = letters(word);
  const t = letters(text);
  if (!w) return true;
  const allowed = Math.floor(w.length / 3);
  // (edit distance from the word to the best stretch of the text)
  let prev = Array.from({ length: w.length + 1 }, (_, i) => i);
  if (prev[w.length] <= allowed) return true;
  for (let j = 1; j <= t.length; j++) {
    const row = [0];
    for (let i = 1; i <= w.length; i++)
      row[i] = Math.min(
        prev[i] + 1,
        row[i - 1] + 1,
        prev[i - 1] + (w[i - 1] === t[j - 1] ? 0 : 1)
      );
    if (row[w.length] <= allowed) return true;
    prev = row;
  }
  return false;
}

/**
 * A recognised word is the page's own text read again (a stamp, a page
 * number, a header): it's on that text and reads as part of it. A word of
 * the scan that only lies under the text (a watermark across it) stays.
 * The box is in points from the top left of the page as shown.
 */
export function isOwnTextReadAgain(
  word: {
    text: string;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  },
  quads: readonly TextQuad[]
): boolean {
  const { x0, y0, x1, y1 } = word.bbox;
  const y = (y0 + y1) / 2;
  const on = quads.filter((q) =>
    [0.15, 0.5, 0.85].some((f) => onQuad(q, x0 + (x1 - x0) * f, y))
  );
  if (on.length === 0) return false;
  return readsAsPartOf(word.text, on.map((q) => q.str).join(''));
}
