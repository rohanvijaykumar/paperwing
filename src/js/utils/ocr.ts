import Tesseract from 'tesseract.js';
import { OPS } from 'pdfjs-dist';
import {
  PDFDocument,
  PDFPage,
  StandardFonts,
  rgb,
  PDFFont,
  degrees,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { getFontForLanguage } from './font-loader.js';
import { languageToFontFamily } from '../config/font-mappings.js';
import { OcrPage, OcrLine } from '@/types';
import {
  parseHocrDocument,
  calculateWordTransform,
  calculateSpaceTransform,
  scaleOcrPageToPdfPoints,
} from './hocr-transform.js';
import { getPDFDocument } from './helpers.js';
import { loadPdfDocument } from './load-pdf-document.js';
import { createConfiguredTesseractWorker } from './tesseract-runtime.js';

import { trText } from '../i18n/i18n.js';

export interface OcrOptions {
  language: string;
  resolution: number;
  binarize: boolean;
  whitelist: string;
  embedFullFonts?: boolean;
  psm?: Tesseract.PSM;
  perPageTimeoutMs?: number;
  /** Pages that already have text are recognised too (their text is then
   *  in the file twice). Off (the default), they're left as they are, and
   *  on the pages that are recognised, words that are the page's own text
   *  read again (a stamp on a scan) are left out */
  redoTextPages?: boolean;
  onProgress?: (status: string, progress: number) => void;
}

export interface OcrWarning {
  page: number;
  kind: 'recognize-timeout' | 'recognize-error' | 'draw-error' | 'page-error';
  message: string;
}

export interface OcrResult {
  pdfBytes: Uint8Array;
  pdfDoc: PDFDocument;
  fullText: string;
  warnings: OcrWarning[];
  /** How many pages the document has */
  pageCount: number;
  /** The pages (1-based) left as they were: they already have text */
  skippedPages: number[];
}

/**
 * A page already has text when its own text adds up to at least this many
 * characters other than spaces: more than a page number, a date or a short
 * stamp on a scan. Invisible text counts too (an earlier OCR's), so OCR run
 * again doesn't add a second copy.
 */
export const MIN_PAGE_TEXT_CHARS = 20;

/** A piece of a page's text as PDF.js reads it (TextItem; TextMarkedContent
 *  has no str) */
interface TextPiece {
  str?: string;
  hasEOL?: boolean;
}

/** A page's own text, from PDF.js's getTextContent items, lines kept */
export function textOfItems(items: readonly TextPiece[]): string {
  let text = '';
  for (const item of items) {
    if (typeof item.str === 'string') text += item.str;
    if (item.hasEOL) text += '\n';
  }
  return text;
}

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
function textChars(text: string): number {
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
  const { imageCover, hiddenChars } = await marks();
  return imageCover < SCAN_IMAGE_COVER || hiddenChars >= MIN_PAGE_TEXT_CHARS;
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

const TEXT_SHOWING = new Set(
  [
    OPS.showText,
    OPS.showSpacedText,
    OPS.nextLineShowText,
    OPS.nextLineSetSpacingShowText,
  ].filter((op) => op !== undefined)
);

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
  view: readonly number[]
): PageMarks {
  const [vx0, vy0, vx1, vy1] = view;
  const pageArea = (vx1 - vx0) * (vy1 - vy0);
  let st: DrawState = { ctm: [1, 0, 0, 1, 0, 0], textMode: 0, fillAlpha: 1 };
  const stack: DrawState[] = [];
  let covered = 0;
  let hiddenChars = 0;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[] | null;
    if (TEXT_SHOWING.has(fn)) {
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
interface PlacedTextPiece extends TextPiece {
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

/** Leaves out of the recognised page the words that are its own text read
 *  again (isOwnTextReadAgain), and lines left with none. How many went */
function dropOwnTextReadAgain(
  ocrPage: OcrPage,
  quads: readonly TextQuad[]
): number {
  if (quads.length === 0) return 0;
  let dropped = 0;
  ocrPage.lines = ocrPage.lines.filter((line) => {
    const words = line.words.filter((w) => !isOwnTextReadAgain(w, quads));
    dropped += line.words.length - words.length;
    line.words = words;
    return words.length > 0;
  });
  return dropped;
}

/**
 * Where a point of the page as shown (in points from its bottom left
 * corner, the page turned as it's shown) is in the page's own coordinates:
 * the page's view box (PDF.js's `view`, the crop box within the media box,
 * which needn't start at 0 0) and its turn (/Rotate, clockwise).
 */
export function shownToPage(
  x: number,
  y: number,
  view: readonly number[],
  rotate: number
): { x: number; y: number } {
  const [x0, y0, x1, y1] = view;
  switch ((((rotate % 360) + 360) % 360) as 0 | 90 | 180 | 270) {
    case 90:
      return { x: x1 - y, y: y0 + x };
    case 180:
      return { x: x1 - x, y: y1 - y };
    case 270:
      return { x: x0 + y, y: y1 - x };
    default:
      return { x: x0 + x, y: y0 + y };
  }
}

/** A page as it's shown: its view box, its turn and its height shown (in
 *  points), for the text layer to be drawn where the words are seen */
interface ShownPage {
  view: readonly number[];
  rotate: number;
  height: number;
}

function binarizeCanvas(ctx: CanvasRenderingContext2D) {
  const imageData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const brightness =
      0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const color = brightness > 128 ? 255 : 0;
    data[i] = data[i + 1] = data[i + 2] = color;
  }
  ctx.putImageData(imageData, 0, 0);
}

function drawOcrTextLayer(
  page: PDFPage,
  ocrPage: OcrPage,
  shown: ShownPage,
  primaryFont: PDFFont,
  latinFont: PDFFont
): { droppedWords: number; droppedSpaces: number } {
  let droppedWords = 0;
  let droppedSpaces = 0;
  const pageHeight = shown.height;
  // (the words are placed on the page as shown, then turned with the page:
  // a word's corner and its angle together)
  const at = (x: number, y: number) =>
    shownToPage(x, y, shown.view, shown.rotate);
  ocrPage.lines.forEach(function (line: OcrLine) {
    const words =
      line.direction === 'rtl' ? [...line.words].reverse() : line.words;
    const lineRotation = degrees(
      shown.rotate -
        line.textangle +
        Math.atan(line.baseline.slope) * (180 / Math.PI)
    );

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const text = word.text.replace(/[\p{Cc}\p{Cf}]/gu, '');

      if (!text.trim()) continue;

      const hasNonLatin = /[^\p{ASCII}]/u.test(text);
      const font = hasNonLatin ? primaryFont : latinFont;

      if (!font) {
        droppedWords++;
        continue;
      }

      const transform = calculateWordTransform(
        word,
        line,
        pageHeight,
        (txt: string, size: number) => {
          try {
            return font.widthOfTextAtSize(txt, size);
          } catch {
            return 0;
          }
        }
      );

      if (transform.fontSize <= 0) continue;

      try {
        page.drawText(text, {
          ...at(transform.x, transform.y),
          font,
          size: transform.fontSize,
          color: rgb(0, 0, 0),
          opacity: 0,
          rotate: lineRotation,
        });
      } catch {
        droppedWords++;
      }

      if (line.injectWordBreaks && i < words.length - 1) {
        const nextWord = words[i + 1];
        const spaceTransform = calculateSpaceTransform(
          word,
          nextWord,
          line,
          pageHeight,
          (size: number) => {
            try {
              return font.widthOfTextAtSize(' ', size);
            } catch {
              return 0;
            }
          }
        );

        if (spaceTransform && spaceTransform.horizontalScale > 0.1) {
          try {
            page.drawText(' ', {
              ...at(spaceTransform.x, spaceTransform.y),
              font,
              size: spaceTransform.fontSize,
              color: rgb(0, 0, 0),
              opacity: 0,
              rotate: lineRotation,
            });
          } catch {
            droppedSpaces++;
          }
        }
      }
    }
  });
  return { droppedWords, droppedSpaces };
}

/** The OCR engine's own status words ("loading language traineddata"),
 *  said plainly */
function engineStatus(status: string): string {
  if (/language traineddata/.test(status))
    return trText('Loading language data...');
  if (/tesseract core/.test(status)) return trText('Loading OCR engine...');
  if (/^initiali[sz]/.test(status)) return trText('Starting OCR engine...');
  return status;
}

const DEFAULT_PER_PAGE_TIMEOUT_MS = 5 * 60 * 1000;
const PDF_CLEANUP_INTERVAL_PAGES = 25;

function recognizeWithTimeout(
  worker: Tesseract.Worker,
  canvas: HTMLCanvasElement,
  timeoutMs: number
): Promise<Tesseract.RecognizeResult> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error(
        trText('OCR recognize timed out after {{timeoutMs}}ms', { timeoutMs })
      );
      error.name = 'OcrTimeoutError';
      reject(error);
    }, timeoutMs);
    worker
      .recognize(canvas, {}, { text: true, hocr: true })
      .then((result) => {
        clearTimeout(timer);
        resolve(result);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/** The fonts the text layer is written in, for these languages, embedded
 *  in the document (Helvetica if they can't be loaded) */
async function embedOcrFonts(
  doc: PDFDocument,
  language: string,
  embedFullFonts: boolean | undefined
): Promise<{ primaryFont: PDFFont; latinFont: PDFFont }> {
  doc.registerFontkit(fontkit);

  const selectedLangs = language.split('+');
  const cjkLangs = ['jpn', 'chi_sim', 'chi_tra', 'kor'];
  const indicLangs = [
    'hin',
    'ben',
    'guj',
    'kan',
    'mal',
    'ori',
    'pan',
    'tam',
    'tel',
    'sin',
  ];
  const priorityLangs = [...cjkLangs, ...indicLangs, 'ara', 'rus', 'ukr'];

  const primaryLang =
    selectedLangs.find((l) => priorityLangs.includes(l)) ||
    selectedLangs[0] ||
    'eng';

  const hasCJK = selectedLangs.some((l) => cjkLangs.includes(l));
  const hasLatin =
    selectedLangs.some((l) => !priorityLangs.includes(l)) ||
    selectedLangs.includes('eng');
  const primaryFontFamily = languageToFontFamily[primaryLang] ?? 'Noto Sans';
  const latinFontFamily = languageToFontFamily['eng'] ?? 'Noto Sans';
  const sharesLatinFamily = primaryFontFamily === latinFontFamily;
  const needsSeparateLatinFont =
    priorityLangs.includes(primaryLang) &&
    hasLatin &&
    !hasCJK &&
    !sharesLatinFamily;

  try {
    if (needsSeparateLatinFont) {
      const [scriptFontBytes, latinFontBytes] = await Promise.all([
        getFontForLanguage(primaryLang),
        getFontForLanguage('eng'),
      ]);
      const primaryFont = await doc.embedFont(scriptFontBytes, {
        subset: !embedFullFonts,
      });
      const latinFont = await doc.embedFont(latinFontBytes, {
        subset: !embedFullFonts,
      });
      return { primaryFont, latinFont };
    }
    const fontBytes = await getFontForLanguage(primaryLang);
    const primaryFont = await doc.embedFont(fontBytes, {
      subset: !embedFullFonts,
    });
    return { primaryFont, latinFont: primaryFont };
  } catch (e) {
    console.error('Font loading failed, falling back to Helvetica', e);
    const primaryFont = await doc.embedFont(StandardFonts.Helvetica);
    return { primaryFont, latinFont: primaryFont };
  }
}

/**
 * Makes a PDF searchable: each page is drawn, read by Tesseract, and its
 * words are written on the page as invisible text, where they're seen.
 *
 * The text goes onto the pages of the document itself, so everything else
 * in it stays as it was: bookmarks, properties, language, page labels, the
 * form, links between pages, comments, page turns and page boxes. Pages
 * that already have text (isOwnTextEnough) are left as they are unless
 * `redoTextPages` is on; on a scan, a stamp or header put on it doesn't
 * count (an earlier OCR's text does), and where Tesseract reads it again
 * it's left out (dropOwnTextReadAgain); their own text is in `fullText`, so it is the whole
 * document's text either way. A page that can't be drawn or read stays as
 * it was, with a warning. When nothing was added, the bytes are returned as
 * they came.
 */
export async function performOcr(
  pdfBytes: Uint8Array | ArrayBuffer,
  options: OcrOptions
): Promise<OcrResult> {
  const {
    language,
    resolution,
    binarize,
    whitelist,
    embedFullFonts,
    psm,
    perPageTimeoutMs,
    redoTextPages,
    onProgress,
  } = options;
  const progress = onProgress || (() => {});
  const pageTimeoutMs = perPageTimeoutMs ?? DEFAULT_PER_PAGE_TIMEOUT_MS;
  const warnings: OcrWarning[] = [];
  const input =
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  const doc = await loadPdfDocument(input);
  // (still encrypted: qpdf couldn't decrypt it. Text added to it would be
  // unreadable, as it isn't encrypted the way the rest is)
  if (doc.isEncrypted)
    throw new Error(
      trText('This PDF is encrypted. Remove its password, then try again.')
    );
  // (PDF.js gets a copy: it may keep the bytes it's given for its worker)
  const pdf = await getPDFDocument({ data: input.slice() }).promise;
  const pageCount = pdf.numPages;

  // The page being read, and how many: a page's recognition reports as
  // the page of the whole, so the progress goes once from 0 to 100%
  let pageNow = 0;
  let worker: Tesseract.Worker | null = null;
  let fullText = '';
  let drawnPages = 0;
  const skippedPages: number[] = [];

  try {
    // The pages that already have text, and what it says; on the others,
    // where the little text they have is (a stamp on a scan, a page number)
    const ownText = new Map<number, string>();
    const stampText = new Map<number, { text: string; quads: TextQuad[] }>();
    if (!redoTextPages) {
      progress(trText('Looking for pages that already have text...'), 0);
      for (let i = 1; i <= pageCount; i++) {
        const page = await pdf.getPage(i);
        try {
          const items = (await page.getTextContent())
            .items as PlacedTextPiece[];
          const text = textOfItems(items);
          const enough = await isOwnTextEnough(text, async () =>
            pageMarksOf(await page.getOperatorList(), page.view)
          );
          if (enough) {
            ownText.set(i, text);
            skippedPages.push(i);
          } else if (text.trim()) {
            const viewport = page.getViewport({ scale: 1 });
            stampText.set(i, {
              text,
              quads: textQuadsOf(items, (x, y) =>
                viewport.convertToViewportPoint(x, y)
              ),
            });
          }
        } catch {
          // (its text can't be read: it's recognised)
        } finally {
          page.cleanup();
        }
        if (i % PDF_CLEANUP_INTERVAL_PAGES === 0) pdf.cleanup();
      }
    }

    let fonts: { primaryFont: PDFFont; latinFont: PDFFont } | null = null;
    if (skippedPages.length < pageCount) {
      worker = await createConfiguredTesseractWorker(
        language,
        1,
        function (m: { status: string; progress: number }) {
          if (m.status === 'recognizing text' && pageNow > 0)
            progress(
              trText('Processing page {{i}} of {{numPages}}', {
                i: pageNow,
                numPages: pageCount,
              }),
              (pageNow - 1 + (m.progress || 0)) / pageCount
            );
          else progress(engineStatus(m.status), m.progress || 0);
        }
      );

      await worker.setParameters({
        tessedit_pageseg_mode: psm ?? Tesseract.PSM.AUTO,
      });

      if (whitelist) {
        await worker.setParameters({
          tessedit_char_whitelist: whitelist,
        });
      }

      progress(trText('Loading fonts...'), 0);
      fonts = await embedOcrFonts(doc, language, embedFullFonts);
    }

    for (let i = 1; i <= pageCount; i++) {
      pageNow = i;
      progress(
        trText('Processing page {{i}} of {{numPages}}', {
          i,
          numPages: pageCount,
        }),
        (i - 1) / pageCount
      );

      const own = ownText.get(i);
      if (own !== undefined || !worker || !fonts) {
        // (left as it is: its own text is the page's text)
        fullText += (own ?? '') + '\n\n';
        continue;
      }

      const pdfJsPage = await pdf.getPage(i);
      try {
        const viewport = pdfJsPage.getViewport({ scale: resolution });

        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const context = canvas.getContext('2d');
        if (!context)
          throw new Error(trText('Failed to create canvas context'));

        await pdfJsPage.render({ canvasContext: context, viewport, canvas })
          .promise;

        if (binarize) {
          binarizeCanvas(context);
        }

        let pageText = '';
        let pageHocr = '';
        try {
          const result = await recognizeWithTimeout(
            worker,
            canvas,
            pageTimeoutMs
          );
          pageText = result.data.text ?? '';
          pageHocr = result.data.hocr ?? '';
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          warnings.push({
            page: i,
            kind:
              err instanceof Error && err.name === 'OcrTimeoutError'
                ? 'recognize-timeout'
                : 'recognize-error',
            message,
          });
        }

        canvas.width = 0;
        canvas.height = 0;

        if (pageHocr) {
          const ocrPage = parseHocrDocument(pageHocr);
          // The page as it was drawn for Tesseract: its view box, turned
          const shownWidth = viewport.width / resolution;
          const shownHeight = viewport.height / resolution;
          scaleOcrPageToPdfPoints(ocrPage, shownWidth, shownHeight);
          // (a stamp or page number on it is there already: not twice)
          const stamp = stampText.get(i);
          if (stamp) {
            dropOwnTextReadAgain(ocrPage, stamp.quads);
            const read = ocrPage.lines
              .map((line) => line.words.map((w) => w.text).join(' '))
              .join('\n');
            pageText = [read, stamp.text.trim()].filter(Boolean).join('\n');
          }
          const drawStats = drawOcrTextLayer(
            doc.getPage(i - 1),
            ocrPage,
            {
              view: pdfJsPage.view,
              rotate: pdfJsPage.rotate,
              height: shownHeight,
            },
            fonts.primaryFont,
            fonts.latinFont
          );
          drawnPages++;
          if (drawStats.droppedWords > 0 || drawStats.droppedSpaces > 0) {
            warnings.push({
              page: i,
              kind: 'draw-error',
              message: `${drawStats.droppedWords} word(s) and ${drawStats.droppedSpaces} space(s) failed to render in the text layer`,
            });
          }
        }

        fullText += pageText + '\n\n';
      } catch (err) {
        // (the page stays in the document as it was)
        const message = err instanceof Error ? err.message : String(err);
        warnings.push({ page: i, kind: 'page-error', message });
        fullText += '\n\n';
      } finally {
        pdfJsPage.cleanup();
      }

      if (i % PDF_CLEANUP_INTERVAL_PAGES === 0) {
        pdf.cleanup();
      }
    }
  } finally {
    await worker?.terminate();
    void Promise.resolve(pdf.destroy?.()).catch(() => {});
  }

  // (nothing added: every page already had text, or none could be read)
  const out =
    drawnPages > 0
      ? new Uint8Array(await doc.save({ updateFieldAppearances: false }))
      : input;

  return {
    pdfBytes: out,
    pdfDoc: doc,
    fullText,
    warnings,
    pageCount,
    skippedPages,
  };
}
