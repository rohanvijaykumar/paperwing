import Tesseract from 'tesseract.js';
import { OPS } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type OptionalContentConfig = Awaited<
  ReturnType<PDFDocumentProxy['getOptionalContentConfig']>
>;
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRef,
  StandardFonts,
  rgb,
  PDFFont,
  degrees,
  drawLinesOfText,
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
import {
  isOwnTextEnough,
  isOwnTextReadAgain,
  pageMarksOf,
  textQuadsOf,
  type PlacedTextPiece,
  type TextQuad,
} from './page-text-check.js';

export {
  MIN_PAGE_TEXT_CHARS,
  MIN_SCAN_TEXT_CHARS,
  SCAN_IMAGE_COVER,
  hasOwnText,
  isOwnTextEnough,
  isOwnTextReadAgain,
  isUnreadScan,
  pageMarksOf,
  readsAsPartOf,
  textQuadsOf,
} from './page-text-check.js';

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
  /** Stops it: performOcr then fails with an AbortError */
  signal?: AbortSignal;
  /** Pages read at once (each takes a processor core and 100-300 MB); by
   *  default as many as this computer can well spare, up to 4 */
  workers?: number;
  /** A page being read with no sign of life for this long is given up on */
  stallTimeoutMs?: number;
  /** The same for drawing a page */
  drawTimeoutMs?: number;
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

/**
 * Puts the text just drawn on the page (pdf-lib's content stream for it)
 * before the page's own content. Text drawn after a stamp, a page number
 * or a header lower on the page is read by the viewer's engine run into
 * it ("4821000001"); drawn first, it's read as a line of its own. It's
 * also drawn from the page's own coordinates, whatever the rest of the
 * page leaves changed.
 */
function drawnFirst(page: PDFPage): void {
  const ref = (page as unknown as { contentStreamRef?: PDFRef })
    .contentStreamRef;
  const contents = page.node.Contents();
  if (!ref || !(contents instanceof PDFArray)) return;
  const at = contents.indexOf(ref);
  if (at === undefined || at <= 0) return;
  contents.remove(at);
  contents.insert(0, ref);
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
  // One entry for each font and one for "not seen", used by every word:
  // drawText would add its own to the page for each (thousands of them)
  const fontKeys = new Map<PDFFont, PDFName>();
  let unseen: PDFName | undefined;
  const draw = (
    text: string,
    font: PDFFont,
    size: number,
    x: number,
    y: number,
    rotate: ReturnType<typeof degrees>
  ) => {
    const encoded = font.encodeText(text);
    let key = fontKeys.get(font);
    if (!key) {
      key = page.node.newFontDictionary(font.name, font.ref);
      fontKeys.set(font, key);
    }
    unseen ??= page.node.newExtGState(
      'GS',
      page.doc.context.obj({ Type: 'ExtGState', ca: 0 })
    );
    page.pushOperators(
      ...drawLinesOfText([encoded], {
        color: rgb(0, 0, 0),
        font: key,
        size,
        rotate,
        xSkew: degrees(0),
        ySkew: degrees(0),
        x,
        y,
        lineHeight: size,
        graphicsState: unseen,
      })
    );
  };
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
        const p = at(transform.x, transform.y);
        draw(text, font, transform.fontSize, p.x, p.y, lineRotation);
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
            const p = at(spaceTransform.x, spaceTransform.y);
            draw(' ', font, spaceTransform.fontSize, p.x, p.y, lineRotation);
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

/** Drawing a page for Tesseract takes a second or two (a dense map longer);
 * past this it has
 *  stopped */
const DEFAULT_DRAW_TIMEOUT_MS = 3 * 60 * 1000;
/** Tesseract says how far it is several times a second; finding the lines
 *  first, without a word, can take a slow computer some 20 s */
const DEFAULT_STALL_TIMEOUT_MS = 90 * 1000;
/** A page with more pixels than this (A4 at 300 dpi has 8.7 million) gets
 *  that much longer */
const STALL_PIXELS = 9e6;
/** This many pages in a row given up on: the engine isn't coming back */
const MAX_TIMEOUTS_IN_A_ROW = 3;
/** No limit (a language's data may take long to download), but stoppable */
const MAX_WAIT_MS = 2 ** 31 - 1;

const timedOut = (timeoutMs: number) => {
  const error = new Error(
    trText('OCR recognize timed out after {{timeoutMs}}ms', { timeoutMs })
  );
  error.name = 'OcrTimeoutError';
  return error;
};
const isTimeout = (err: unknown) =>
  err instanceof Error && err.name === 'OcrTimeoutError';

const stopped = () => {
  const error = new Error('Text recognition was stopped');
  error.name = 'AbortError';
  return error;
};
const throwIfStopped = (signal?: AbortSignal) => {
  if (signal?.aborted) throw stopped();
};

/**
 * `work`'s result, unless it's stopped, takes longer than `ms`, or, with
 * `lastSign` (when it last gave a sign of life), is silent for `stallMs`:
 * waiting for ever for a drawing or a worker that has stopped lost a
 * night's scanning (#61).
 */
function within<T>(
  work: Promise<T>,
  ms: number,
  signal?: AbortSignal,
  silence?: { lastSign: () => number; stallMs: number }
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      done();
      reject(stopped());
    };
    const check = () => {
      const now = Date.now();
      const left = start + ms - now;
      const quiet = silence
        ? Math.max(start, silence.lastSign()) + silence.stallMs - now
        : Infinity;
      if (left <= 0 || quiet <= 0) {
        done();
        reject(timedOut(left <= 0 ? ms : silence!.stallMs));
        return;
      }
      timer = setTimeout(check, Math.min(left, quiet));
    };
    if (signal?.aborted) return reject(stopped());
    signal?.addEventListener('abort', onAbort);
    check();
    work.then(
      (value) => {
        done();
        resolve(value);
      },
      (err) => {
        done();
        reject(err);
      }
    );
  });
}

/** How many pages to read at once here: half the processor's threads,
 *  leaving some for the app, fewer with little memory, up to 4 */
export function ocrWorkerCount(pages: number): number {
  const nav =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & { deviceMemory?: number });
  const cores = nav?.hardwareConcurrency || 2;
  const memory = nav?.deviceMemory ?? 8;
  const most = memory < 4 ? 1 : memory < 8 ? 2 : 4;
  // (starting one takes a second or so: not for a page or two)
  return Math.max(
    1,
    Math.min(most, Math.floor(cores / 2), Math.ceil(pages / 2))
  );
}

/** Which layers show on the screen, for a page drawn as printed (a layer can
 *  be shown in one and not in the other); undefined: the same in both */
async function layersAsShown(
  pdf: PDFDocumentProxy
): Promise<OptionalContentConfig | undefined> {
  try {
    const [shown, printed] = await Promise.all([
      pdf.getOptionalContentConfig({ intent: 'display' }),
      pdf.getOptionalContentConfig({ intent: 'print' }),
    ]);
    let same = true;
    for (const id of layerIds(printed)) {
      const show = shown.getGroup(id)?.visible;
      if (show === undefined || show === printed.getGroup(id)?.visible)
        continue;
      printed.setVisibility(id, show, false);
      same = false;
    }
    return same ? undefined : printed;
  } catch {
    return undefined;
  }
}
const layerIds = (layers: OptionalContentConfig): string[] =>
  [...(layers as unknown as Iterable<[string, unknown]>)].map(([id]) => id);

/** One of the engines reading pages, and how far it is */
interface Reader {
  worker: Tesseract.Worker | null;
  /** The page (1-based) it's reading; 0: none */
  page: number;
  /** How much of it, 0-1 */
  part: number;
  lastSign: number;
  /** The page is still being drawn for it */
  drawing: boolean;
}

/** What was read on a page, to be written on it */
interface PageRead {
  text: string;
  hocr: string;
  /** The page's size as it was drawn, in points */
  width: number;
  height: number;
  view: readonly number[];
  rotate: number;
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
    signal,
    workers,
    stallTimeoutMs = DEFAULT_STALL_TIMEOUT_MS,
    drawTimeoutMs = DEFAULT_DRAW_TIMEOUT_MS,
  } = options;
  const progress = onProgress || (() => {});
  const pageTimeoutMs = perPageTimeoutMs ?? DEFAULT_PER_PAGE_TIMEOUT_MS;
  const warnings: OcrWarning[] = [];
  const input =
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  throwIfStopped(signal);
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

  const readers: Reader[] = [];
  let ended = false;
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
        throwIfStopped(signal);
        try {
          const page = await within(pdf.getPage(i), drawTimeoutMs, signal);
          try {
            const items = (
              await within(page.getTextContent(), drawTimeoutMs, signal)
            ).items as PlacedTextPiece[];
            const text = textOfItems(items);
            const enough = await isOwnTextEnough(text, async () =>
              pageMarksOf(
                await within(page.getOperatorList(), drawTimeoutMs, signal),
                page.view,
                OPS
              )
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
          } finally {
            page.cleanup();
          }
        } catch {
          // (its text can't be read: it's recognised)
          throwIfStopped(signal);
        }
        if (i % PDF_CLEANUP_INTERVAL_PAGES === 0)
          await within(
            Promise.resolve(pdf.cleanup()),
            drawTimeoutMs,
            signal
          ).catch(() => throwIfStopped(signal));
      }
    }

    const toRead: number[] = [];
    for (let i = 1; i <= pageCount; i++) if (!ownText.has(i)) toRead.push(i);

    // A page's recognition counts as a part of the whole, so the progress
    // goes once from 0 to 100%
    let finished = skippedPages.length;
    const report = () => {
      const under = readers.reduce((n, r) => n + (r.page ? r.part : 0), 0);
      progress(
        trText('Processing page {{i}} of {{numPages}}', {
          i: Math.min(pageCount, finished + 1),
          numPages: pageCount,
        }),
        Math.min(1, (finished + under) / pageCount)
      );
    };

    const startEngine = async (reader: Reader) => {
      const worker = await createConfiguredTesseractWorker(
        language,
        1,
        (m: { status: string; progress: number }) => {
          reader.lastSign = Date.now();
          if (m.status === 'recognizing text' && reader.page > 0) {
            reader.part = m.progress || 0;
            report();
          } else if (reader === readers[0] && finished === skippedPages.length)
            progress(engineStatus(m.status), m.progress || 0);
        }
      );
      // (stopped while it was starting)
      if (ended) {
        void worker.terminate();
        throw stopped();
      }
      reader.worker = worker;
      await worker.setParameters({
        tessedit_pageseg_mode: psm ?? Tesseract.PSM.AUTO,
      });
      if (whitelist)
        await worker.setParameters({ tessedit_char_whitelist: whitelist });
    };
    /** An engine that stopped answering is replaced */
    const restartEngine = async (reader: Reader) => {
      const old = reader.worker;
      reader.worker = null;
      void Promise.resolve(old?.terminate()).catch(() => {});
      await untilStopped(startEngine(reader));
    };
    const untilStopped = <T>(work: Promise<T>) => {
      // (nobody waits for it once stopped)
      work.catch(() => {});
      return within(work, MAX_WAIT_MS, signal);
    };

    // PDF.js lets go of the pages' pictures and fonts now and then, but not
    // while it's drawing one: that page would lose the fonts it's drawn with
    let drawing = 0;
    let cleanupDue = false;
    let cleaning: Promise<void> | null = null;
    const cleanUpIfIdle = () => {
      if (!cleanupDue || drawing > 0 || cleaning) return;
      cleanupDue = false;
      cleaning = within(Promise.resolve(pdf.cleanup()), drawTimeoutMs, signal)
        .catch(() => {})
        .finally(() => (cleaning = null));
    };
    const layers = await layersAsShown(pdf);

    /** The page drawn for Tesseract, and what it read on it */
    const readPage = async (reader: Reader, i: number): Promise<PageRead> => {
      reader.drawing = true;
      while (cleaning) await cleaning;
      drawing++;
      let drawn = false;
      const doneDrawing = () => {
        if (drawn) return;
        drawn = true;
        drawing--;
        cleanUpIfIdle();
      };
      let page: PDFPageProxy | undefined;
      const canvas = document.createElement('canvas');
      try {
        page = await within(pdf.getPage(i), drawTimeoutMs, signal);
        const viewport = page.getViewport({ scale: resolution });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const context = canvas.getContext('2d');
        if (!context)
          throw new Error(trText('Failed to create canvas context'));

        // As printed: drawn for the screen, PDF.js waits for the screen's
        // next frame, which never comes while the display is off or locked
        const task = page.render({
          canvasContext: context,
          viewport,
          canvas,
          intent: 'print',
          ...(layers && {
            optionalContentConfigPromise: Promise.resolve(layers),
          }),
        });
        try {
          await within(task.promise, drawTimeoutMs, signal);
        } catch (err) {
          task.cancel?.();
          throw err;
        }

        if (binarize) binarizeCanvas(context);
        reader.drawing = false;
        doneDrawing();

        // (a poster's lines take far longer to find than a letter's)
        const large = Math.max(
          1,
          (canvas.width * canvas.height) / STALL_PIXELS || 1
        );
        const result = await within(
          reader.worker!.recognize(canvas, {}, { text: true, hocr: true }),
          pageTimeoutMs,
          signal,
          { lastSign: () => reader.lastSign, stallMs: stallTimeoutMs * large }
        );
        return {
          text: result.data.text ?? '',
          hocr: result.data.hocr ?? '',
          width: viewport.width / resolution,
          height: viewport.height / resolution,
          view: page.view,
          rotate: page.rotate,
        };
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page?.cleanup();
        doneDrawing();
      }
    };

    let fonts: { primaryFont: PDFFont; latinFont: PDFFont } | null = null;
    /** Writes the text on its page; the page's text */
    const writePage = (i: number, read: PageRead): string => {
      if (!read.hocr || !fonts) return read.text;
      let pageText = read.text;
      const ocrPage = parseHocrDocument(read.hocr);
      // The page as it was drawn for Tesseract: its view box, turned
      scaleOcrPageToPdfPoints(ocrPage, read.width, read.height);
      // (a stamp or page number on it is there already: not twice)
      const stamp = stampText.get(i);
      if (stamp) {
        dropOwnTextReadAgain(ocrPage, stamp.quads);
        const words = ocrPage.lines
          .map((line) => line.words.map((w) => w.text).join(' '))
          .join('\n');
        pageText = [words, stamp.text.trim()].filter(Boolean).join('\n');
      }
      const target = doc.getPage(i - 1);
      const drawStats = drawOcrTextLayer(
        target,
        ocrPage,
        { view: read.view, rotate: read.rotate, height: read.height },
        fonts.primaryFont,
        fonts.latinFont
      );
      drawnFirst(target);
      drawnPages++;
      if (drawStats.droppedWords > 0 || drawStats.droppedSpaces > 0) {
        warnings.push({
          page: i,
          kind: 'draw-error',
          message: `${drawStats.droppedWords} word(s) and ${drawStats.droppedSpaces} space(s) failed to render in the text layer`,
        });
      }
      return pageText;
    };

    // Several pages are read at once, but written in their order (the file
    // comes out the same however quick each was)
    const reads = new Map<number, PageRead | OcrWarning>();
    let toWrite = 1;
    const writeReady = () => {
      for (; toWrite <= pageCount; toWrite++) {
        const own = ownText.get(toWrite);
        const read = reads.get(toWrite);
        if (own === undefined && !read) return;
        reads.delete(toWrite);
        if (own !== undefined) fullText += own;
        else if (read && 'hocr' in read)
          try {
            fullText += writePage(toWrite, read);
          } catch (err) {
            // (the page stays in the document as it was)
            const message = err instanceof Error ? err.message : String(err);
            warnings.push({ page: toWrite, kind: 'page-error', message });
          }
        else if (read) warnings.push(read as OcrWarning);
        fullText += '\n\n';
      }
    };

    let next = 0;
    let timeoutsInARow = 0;
    const readPages = async (reader: Reader) => {
      while (next < toRead.length) {
        throwIfStopped(signal);
        const i = toRead[next++];
        reader.page = i;
        reader.part = 0;
        report();
        let outcome: PageRead | OcrWarning;
        if (timeoutsInARow >= MAX_TIMEOUTS_IN_A_ROW)
          // (what was read is kept: the rest stay as they were)
          outcome = {
            page: i,
            kind: 'recognize-timeout',
            message: 'Text recognition stopped responding',
          };
        else
          try {
            try {
              outcome = await readPage(reader, i);
            } catch (err) {
              if (!isTimeout(err)) throw err;
              // The engine (or the drawing) has stopped: once more, with
              // another engine
              await restartEngine(reader);
              reader.part = 0;
              outcome = await readPage(reader, i);
            }
            timeoutsInARow = 0;
          } catch (err) {
            throwIfStopped(signal);
            const timeout = isTimeout(err);
            if (timeout) timeoutsInARow++;
            if (timeout || !reader.worker)
              await restartEngine(reader).catch(() => {
                throwIfStopped(signal);
                timeoutsInARow = MAX_TIMEOUTS_IN_A_ROW;
              });
            outcome = {
              page: i,
              kind: timeout
                ? 'recognize-timeout'
                : reader.drawing
                  ? 'page-error'
                  : 'recognize-error',
              message: err instanceof Error ? err.message : String(err),
            };
          }
        reader.page = 0;
        finished++;
        reads.set(i, outcome);
        writeReady();
        if (finished % PDF_CLEANUP_INTERVAL_PAGES === 0) {
          cleanupDue = true;
          cleanUpIfIdle();
        }
      }
    };

    if (toRead.length) {
      const newReader = (): Reader => {
        const reader: Reader = {
          worker: null,
          page: 0,
          part: 0,
          lastSign: 0,
          drawing: false,
        };
        readers.push(reader);
        return reader;
      };
      const first = newReader();
      await untilStopped(startEngine(first));
      progress(trText('Loading fonts...'), 0);
      fonts = await untilStopped(embedOcrFonts(doc, language, embedFullFonts));

      const count = Math.min(
        toRead.length,
        Math.max(1, workers ?? ocrWorkerCount(toRead.length))
      );
      const more = Array.from({ length: count - 1 }, async () => {
        const reader = newReader();
        try {
          await untilStopped(startEngine(reader));
        } catch (err) {
          // (no room for another: those there read on)
          throwIfStopped(signal);
          console.warn('OCR: reading fewer pages at once', err);
          return;
        }
        await readPages(reader);
      });
      await Promise.all([readPages(first), ...more]);
    }
    writeReady();
    throwIfStopped(signal);
  } finally {
    ended = true;
    await Promise.all(
      readers.map((r) => Promise.resolve(r.worker?.terminate()).catch(() => {}))
    );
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
