/**
 * Compare files: BentoPDF's compare engine (src/js/compare/), driven for
 * Paperwing's own viewer. Pairing, page models, OCR, the text, image and
 * annotation diffs and the export are BentoPDF's; what's lifted here is only
 * what was tangled with its page (the loader, the download), plus fixes for
 * the bugs PLACEMENT.md lists (see custom-notes-compare.md).
 *
 * Every custom/*.ts file is imported up front (custom.ts), so this file only
 * imports types statically: pdf.js, Tesseract, pixelmatch and pdf-lib load
 * the first time Compare is used.
 */
import type {
  PDFDocumentProxy,
  PDFPageProxy,
  PageViewport,
  RenderTask,
} from 'pdfjs-dist';
import type {
  CompareCaches,
  ComparePageModel,
  ComparePagePair,
  ComparePageResult,
  ComparePageSignature,
  ComparePdfExportMode,
  CompareRectangle,
  CompareTextChange,
  CompareTextItem,
  CompareWordToken,
} from '../../../js/compare/types';

async function importAll() {
  const [
    pdfjs,
    ,
    signatures,
    workerApi,
    extract,
    compareModels,
    ocr,
    normalization,
    visual,
    content,
    lru,
    config,
    render,
    pdfLib,
    loader,
    decrypt,
    textCheck,
  ] = await Promise.all([
    import('pdfjs-dist'),
    import('../../../js/utils/setup-pdf-worker.js'),
    import('../../../js/compare/engine/page-signatures'),
    import('../../../js/compare/worker-api'),
    import('../../../js/compare/engine/extract-page-model'),
    import('../../../js/compare/engine/compare-page-models'),
    import('../../../js/compare/engine/ocr-page'),
    import('../../../js/compare/engine/text-normalization'),
    import('../../../js/compare/engine/visual-diff'),
    import('../../../js/compare/engine/compare-content'),
    import('../../../js/compare/lru-cache'),
    import('../../../js/compare/config'),
    import('../../../js/logic/compare-render'),
    import('pdf-lib'),
    import('../../../js/utils/load-pdf-document.js'),
    import('../../../js/utils/pdf-decrypt.js'),
    import('../../../js/utils/page-text-check.js'),
  ]);
  return {
    pdfjs,
    extractDocumentSignatures: signatures.extractDocumentSignatures,
    pairPagesAsync: workerApi.pairPagesAsync,
    extractPageModel: extract.extractPageModel,
    comparePageModelsAsync: compareModels.comparePageModelsAsync,
    recognizePageCanvas: ocr.recognizePageCanvas,
    isLowQualityExtractedText: normalization.isLowQualityExtractedText,
    renderVisualDiff: visual.renderVisualDiff,
    detectBackgroundChanges: content.detectBackgroundChanges,
    buildCategorySummary: content.buildCategorySummary,
    LRUCache: lru.LRUCache,
    config,
    getPageModelCacheKey: render.getPageModelCacheKey,
    getComparisonCacheKey: render.getComparisonCacheKey,
    PDFDocument: pdfLib.PDFDocument,
    rgb: pdfLib.rgb,
    loadPdfDocument: loader.loadPdfDocument,
    decryptPdfBytes: decrypt.decryptPdfBytes,
    isUnreadScan: textCheck.isUnreadScan,
    pageMarksOf: textCheck.pageMarksOf,
  };
}

export type Lib = Awaited<ReturnType<typeof importAll>>;

let lib: Promise<Lib> | null = null;
export function loadLib(): Promise<Lib> {
  lib ??= importAll().catch((err) => {
    lib = null;
    throw err;
  });
  return lib;
}

export function newCaches(L: Lib): CompareCaches {
  const max = L.config.COMPARE_CACHE_MAX_SIZE;
  return {
    pageModelCache: new L.LRUCache(max),
    comparisonCache: new L.LRUCache(max),
    comparisonResultsCache: new L.LRUCache(max),
    ocrModelCache: new L.LRUCache(max),
  };
}

/* Opening PDFs ---------------------------------------------------------- */

export class LockedError extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? 'wrong password' : 'password needed');
  }
}

/** A PDF in pdf.js (throws LockedError for a password it needs or that's
 *  wrong) */
export async function openPdf(
  L: Lib,
  data: ArrayBuffer,
  password?: string
): Promise<PDFDocumentProxy> {
  try {
    return await L.pdfjs.getDocument({
      data: new Uint8Array(data.slice(0)),
      password,
      wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
      isEvalSupported: false,
    }).promise;
  } catch (err) {
    if ((err as { name?: string })?.name === 'PasswordException')
      throw new LockedError(
        (err as { code?: number }).code ===
          L.pdfjs.PasswordResponses.INCORRECT_PASSWORD
      );
    throw err;
  }
}

/** A locked PDF unlocked, as BentoPDF's password prompt does: checked with
 *  pdf.js, then decrypted (the export copies its pages with pdf-lib) */
export async function unlockPdf(
  L: Lib,
  data: ArrayBuffer,
  password: string
): Promise<{ doc: PDFDocumentProxy; bytes: ArrayBuffer }> {
  const check = await openPdf(L, data, password);
  try {
    const out = await L.decryptPdfBytes(
      new Uint8Array(data.slice(0)),
      password
    );
    const bytes = new Uint8Array(out.bytes).slice().buffer as ArrayBuffer;
    const doc = await openPdf(L, bytes);
    void check.destroy();
    return { doc, bytes };
  } catch {
    // (couldn't decrypt: compare it as it is; the export may then fail)
    return { doc: check, bytes: data };
  }
}

/* Pairing ----------------------------------------------------------------- */

export async function pairDocuments(
  L: Lib,
  left: PDFDocumentProxy,
  right: PDFDocumentProxy,
  onProgress: (side: 'left' | 'right', page: number, total: number) => void
): Promise<ComparePagePair[]> {
  const a: ComparePageSignature[] = await L.extractDocumentSignatures(
    left,
    (p, t) => onProgress('left', p, t)
  );
  const b: ComparePageSignature[] = await L.extractDocumentSignatures(
    right,
    (p, t) => onProgress('right', p, t)
  );
  return L.pairPagesAsync(a, b);
}

/* One pair compared ------------------------------------------------------ */

export interface CompareContext {
  left: PDFDocumentProxy | null;
  right: PDFDocumentProxy | null;
  caches: CompareCaches;
  useOcr: boolean;
  ocrLanguage: string;
  /** OCR's progress ("Reading page 3 (OCR)…") */
  onOcr?: (side: 'left' | 'right', page: number, percent: number) => void;
  /** OCR couldn't run (no language data offline): the page was compared
   *  from its own text */
  onOcrFailed?: (err: unknown) => void;
}

// (from compare-render.ts, where they're private)
function rescaleRect(
  rect: CompareRectangle,
  sx: number,
  sy: number
): CompareRectangle {
  return {
    x: rect.x * sx,
    y: rect.y * sy,
    width: rect.width * sx,
    height: rect.height * sy,
  };
}
function rescaleToken(t: CompareWordToken, sx: number, sy: number) {
  return { ...t, rect: rescaleRect(t.rect, sx, sy) };
}
function rescaleItem(
  item: CompareTextItem,
  sx: number,
  sy: number
): CompareTextItem {
  return {
    ...item,
    rect: rescaleRect(item.rect, sx, sy),
    charMap: item.charMap?.map((c) => ({ x: c.x * sx, width: c.width * sx })),
    wordTokens: item.wordTokens?.map((t) => rescaleToken(t, sx, sy)),
    fragments: item.fragments?.map((f) => rescaleItem(f, sx, sy)),
  };
}
function rescaleModel(
  model: ComparePageModel,
  w: number,
  h: number,
  tw: number,
  th: number
): ComparePageModel {
  const sx = tw / Math.max(w, 1);
  const sy = th / Math.max(h, 1);
  return {
    ...model,
    width: tw,
    height: th,
    textItems: model.textItems.map((i) => rescaleItem(i, sx, sy)),
  };
}

interface LoadedSide {
  model: ComparePageModel | null;
  canvas: HTMLCanvasElement | null;
}

/** compare-render.ts's loadComparisonPage (its off-screen path, the scale
 *  BentoPDF's export uses), with OCR's progress reported and an OCR that
 *  can't run falling back to the page's own text */
async function loadSide(
  L: Lib,
  doc: PDFDocumentProxy | null,
  pageNum: number | null,
  side: 'left' | 'right',
  ctx: CompareContext
): Promise<LoadedSide> {
  if (!doc || !pageNum || pageNum > doc.numPages)
    return { model: null, canvas: null };
  const scale = L.config.COMPARE_RENDER.OFFLINE_SCALE;
  const page = await doc.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d');
  if (!context)
    throw new Error('Could not create offscreen comparison canvas.');
  const key = L.getPageModelCacheKey(side, pageNum, scale);
  const cached = ctx.caches.pageModelCache.get(key);
  const [extracted] = await Promise.all([
    cached ?? L.extractPageModel(page, viewport),
    page.render({ canvasContext: context, viewport, canvas }).promise,
  ]);
  let model = extracted;
  // (a scan with only a stamp or a page number typed on it is read too,
  // its typed text kept: #116)
  const stamped = async () =>
    extracted.hasText &&
    (await L.isUnreadScan(extracted.plainText, async () =>
      L.pageMarksOf(await page.getOperatorList(), page.view, L.pdfjs.OPS)
    ).catch(() => false));
  if (
    !cached &&
    ctx.useOcr &&
    (!extracted.hasText ||
      L.isLowQualityExtractedText(extracted.plainText) ||
      (await stamped()))
  ) {
    const ocrKey = `${side}-${pageNum}`;
    const had = ctx.caches.ocrModelCache.get(ocrKey);
    if (had) {
      model = rescaleModel(
        had.model,
        had.width,
        had.height,
        viewport.width,
        viewport.height
      );
      model.pageNumber = pageNum;
      model.annotations = extracted.annotations;
      model.images = extracted.images;
    } else {
      try {
        ctx.onOcr?.(side, pageNum, 0);
        const ownText = L.isLowQualityExtractedText(extracted.plainText)
          ? []
          : extracted.textItems;
        const read = await L.recognizePageCanvas(
          canvas,
          ctx.ocrLanguage,
          (_status, progress) => ctx.onOcr?.(side, pageNum, progress * 100),
          ownText
        );
        // (its comments and pictures are still compared)
        model = {
          ...read,
          pageNumber: pageNum,
          annotations: extracted.annotations,
          images: extracted.images,
        };
        ctx.caches.ocrModelCache.set(ocrKey, {
          model,
          width: viewport.width,
          height: viewport.height,
        });
      } catch (err) {
        ctx.onOcrFailed?.(err);
      }
    }
  }
  if (!cached) ctx.caches.pageModelCache.set(key, model);
  return { model, canvas };
}

/** compare-render.ts's computeComparisonForPair, off screen, plus the
 *  background check BentoPDF never called (its Backgrounds count was
 *  always 0) and change type counts that include image and annotation
 *  changes */
export async function comparePair(
  L: Lib,
  pair: ComparePagePair,
  ctx: CompareContext
): Promise<ComparePageResult> {
  const key = L.getComparisonCacheKey(pair, ctx.useOcr);
  const had = ctx.caches.comparisonCache.get(key);
  if (had) return had;
  const left = await loadSide(L, ctx.left, pair.leftPageNumber, 'left', ctx);
  const right = await loadSide(
    L,
    ctx.right,
    pair.rightPageNumber,
    'right',
    ctx
  );
  const result: ComparePageResult = await L.comparePageModelsAsync(
    left.model,
    right.model
  );
  result.confidence = pair.confidence;
  try {
    if (left.model && right.model && left.canvas && right.canvas) {
      const diff = L.renderVisualDiff(
        left.canvas,
        right.canvas,
        document.createElement('canvas')
      );
      result.visualDiff = diff;
      const textRects = result.changes
        .filter((c) => c.category !== 'image' && c.category !== 'annotation')
        .flatMap((c) => [...c.beforeRects, ...c.afterRects]);
      const bg: CompareTextChange[] = L.detectBackgroundChanges(
        left.model,
        right.model,
        diff.mismatchRatio,
        textRects,
        result.changes.length
      );
      if (bg.length) {
        result.changes.push(...bg);
        result.categorySummary = L.buildCategorySummary(result.changes);
        result.status = 'changed';
      }
    }
  } catch (err) {
    // (the visual check is extra: the text, image and annotation diff stand)
    console.warn('compare: visual check failed', err);
  } finally {
    for (const c of [left.canvas, right.canvas]) if (c) c.width = c.height = 0;
  }
  result.summary = countTypes(result.changes);
  ctx.caches.comparisonCache.set(key, result);
  return result;
}

/** Change type counts from every change (BentoPDF counted text changes
 *  only); Deleted and Added include whole pages, as its filter does */
export function countTypes(changes: CompareTextChange[]) {
  const s = { added: 0, removed: 0, modified: 0, moved: 0, styleChanged: 0 };
  for (const c of changes) {
    if (c.type === 'added' || c.type === 'page-added') s.added++;
    else if (c.type === 'removed' || c.type === 'page-removed') s.removed++;
    else if (c.type === 'modified') s.modified++;
    else if (c.type === 'moved') s.moved++;
    else if (c.type === 'style-changed') s.styleChanged++;
  }
  return s;
}

/* Geometry ------------------------------------------------------------- */

export interface PageGeometry {
  /** Unrotated size (PDF points), as the viewer's page box */
  width: number;
  height: number;
  /** Shown size (PDF points, the page's /Rotate applied) */
  shownWidth: number;
  shownHeight: number;
  /** Its viewport at the comparison's scale, for converting rects */
  viewport: PageViewport;
  view: number[];
}

export async function pageGeometry(
  L: Lib,
  doc: PDFDocumentProxy,
  pageNum: number
): Promise<PageGeometry> {
  const page = await doc.getPage(pageNum);
  const shown = page.getViewport({ scale: 1 });
  const flat = page.getViewport({ scale: 1, rotation: 0 });
  return {
    width: flat.width,
    height: flat.height,
    shownWidth: shown.width,
    shownHeight: shown.height,
    viewport: page.getViewport({
      scale: L.config.COMPARE_RENDER.OFFLINE_SCALE,
    }),
    view: page.view,
  };
}

/** A rect from the comparison (px at its scale, the page as shown) in PDF
 *  points from the unrotated page's top left (the viewer's page box) */
export function toUnrotated(
  g: PageGeometry,
  r: CompareRectangle
): CompareRectangle {
  const [ax, ay] = g.viewport.convertToPdfPoint(r.x, r.y);
  const [bx, by] = g.viewport.convertToPdfPoint(r.x + r.width, r.y + r.height);
  const x0 = Math.min(ax, bx) - g.view[0];
  const x1 = Math.max(ax, bx) - g.view[0];
  const y0 = g.view[3] - Math.max(ay, by);
  const y1 = g.view[3] - Math.min(ay, by);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** A rect from the comparison in PDF points on the page as shown */
export function toShown(L: Lib, r: CompareRectangle): CompareRectangle {
  const s = L.config.COMPARE_RENDER.OFFLINE_SCALE;
  return { x: r.x / s, y: r.y / s, width: r.width / s, height: r.height / s };
}

/* Drawing a page ------------------------------------------------------- */

export interface PageRender {
  canvas: HTMLCanvasElement;
  done: Promise<boolean>;
  cancel(): void;
}

/** A page drawn at `scale` px per point (sharp on this screen), as shown
 *  or unrotated (laid on the viewer's unrotated page box) */
export function drawPage(
  doc: PDFDocumentProxy,
  pageNum: number,
  scale: number,
  unrotated = false
): PageRender {
  const canvas = document.createElement('canvas');
  let task: RenderTask | null = null;
  let cancelled = false;
  const done = (async () => {
    const page: PDFPageProxy = await doc.getPage(pageNum);
    if (cancelled) return false;
    const dpr = window.devicePixelRatio || 1;
    const opts = unrotated ? { rotation: 0 } : {};
    const css = page.getViewport({ scale, ...opts });
    const vp = page.getViewport({ scale: scale * dpr, ...opts });
    canvas.width = Math.max(1, Math.ceil(vp.width));
    canvas.height = Math.max(1, Math.ceil(vp.height));
    // (unless the caller sized it already)
    canvas.style.width ||= `${css.width}px`;
    canvas.style.height ||= `${css.height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    task = page.render({ canvasContext: ctx, viewport: vp, canvas });
    try {
      await task.promise;
      return true;
    } catch {
      return false;
    }
  })();
  return {
    canvas,
    done,
    cancel() {
      cancelled = true;
      task?.cancel();
      canvas.width = canvas.height = 0;
    },
  };
}

/* Export ------------------------------------------------------------------ */

export interface ExportOptions {
  overlayOpacity?: number;
  showOverlayDocument?: boolean;
  includeChange: (change: CompareTextChange) => boolean;
}

/**
 * BentoPDF's exportComparePdf (reporting/export-compare-pdf.ts), giving the
 * PDF back instead of downloading it, and using the comparisons already
 * made (the same engine and scale, so the same highlights; OCR doesn't run
 * again)
 */
export async function exportComparison(
  L: Lib,
  mode: ComparePdfExportMode,
  ctx: CompareContext,
  leftBytes: ArrayBuffer | null,
  rightBytes: ArrayBuffer | null,
  pairs: ComparePagePair[],
  onProgress: (page: number, total: number) => void,
  options: ExportOptions
): Promise<Uint8Array> {
  if (!ctx.left && !ctx.right)
    throw new Error('At least one PDF document is required for export.');
  if (!pairs.length) throw new Error('No page pairs to export.');
  const { PDFDocument, rgb } = L;
  const { COMPARE_COLORS, HIGHLIGHT_OPACITY, COMPARE_RENDER } = L.config;
  const SCALE = COMPARE_RENDER.OFFLINE_SCALE;
  const colour = (type: string) => {
    const key = (
      type === 'page-removed' ? 'removed' : type
    ) as keyof typeof COMPARE_COLORS;
    const c = COMPARE_COLORS[key];
    return c ? rgb(c.r / 255, c.g / 255, c.b / 255) : null;
  };
  const out = await PDFDocument.create();
  const [lib1, lib2] = await Promise.all([
    leftBytes
      ? L.loadPdfDocument(leftBytes.slice(0), { ignoreEncryption: true })
      : null,
    rightBytes
      ? L.loadPdfDocument(rightBytes.slice(0), { ignoreEncryption: true })
      : null,
  ]);
  const opacity = options.overlayOpacity ?? 0.5;
  const showOverlay = options.showOverlayDocument ?? true;

  type OutPage = ReturnType<typeof out.addPage>;
  const box = (
    page: OutPage,
    pageHeight: number,
    rect: CompareRectangle,
    type: string,
    dx = 0
  ) => {
    const color = colour(type);
    if (!color) return;
    page.drawRectangle({
      x: dx + rect.x / SCALE,
      y: pageHeight - rect.y / SCALE - rect.height / SCALE,
      width: rect.width / SCALE,
      height: rect.height / SCALE,
      color,
      opacity: HIGHLIGHT_OPACITY,
    });
  };
  const highlights = (
    page: OutPage,
    changes: CompareTextChange[],
    side: 'before' | 'after'
  ) => {
    const { height } = page.getSize();
    for (const c of changes)
      for (const r of side === 'before' ? c.beforeRects : c.afterRects)
        box(page, height, r, c.type);
  };

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    onProgress(i + 1, pairs.length);
    const leftPage =
      pair.leftPageNumber && ctx.left
        ? await ctx.left.getPage(pair.leftPageNumber)
        : null;
    const rightPage =
      pair.rightPageNumber && ctx.right
        ? await ctx.right.getPage(pair.rightPageNumber)
        : null;
    const comparison = await comparePair(L, pair, ctx);
    const changes = comparison.changes.filter(options.includeChange);

    if (mode === 'overlay') {
      const lv = leftPage?.getViewport({ scale: 1 }) ?? null;
      const rv = rightPage?.getViewport({ scale: 1 }) ?? null;
      const w = lv?.width ?? rv?.width;
      const h = lv?.height ?? rv?.height;
      if (!w || !h) continue;
      const page = out.addPage([w, h]);
      if (pair.leftPageNumber && lib1) {
        const [copied] = await out.copyPages(lib1, [pair.leftPageNumber - 1]);
        const embedded = await out.embedPage(copied);
        page.drawPage(embedded, { x: 0, y: 0, width: w, height: h });
      }
      if (
        pair.rightPageNumber &&
        lib2 &&
        (!pair.leftPageNumber || showOverlay)
      ) {
        const [copied] = await out.copyPages(lib2, [pair.rightPageNumber - 1]);
        const embedded = await out.embedPage(copied);
        page.drawPage(embedded, {
          x: 0,
          y: 0,
          width: w,
          height: h,
          opacity:
            pair.leftPageNumber && pair.rightPageNumber && showOverlay
              ? opacity
              : 1,
        });
      }
      for (const c of changes)
        for (const r of [...c.beforeRects, ...c.afterRects])
          box(page, h, r, c.type);
    } else if (mode === 'split') {
      const ref = leftPage || rightPage;
      if (!ref) continue;
      const vp = ref.getViewport({ scale: 1 });
      const gap = COMPARE_RENDER.SPLIT_GAP_PT;
      const page = out.addPage([vp.width * 2 + gap, vp.height]);
      if (pair.leftPageNumber && lib1) {
        const [copied] = await out.copyPages(lib1, [pair.leftPageNumber - 1]);
        const embedded = await out.embedPage(copied);
        page.drawPage(embedded, {
          x: 0,
          y: 0,
          width: vp.width,
          height: vp.height,
        });
      }
      if (pair.rightPageNumber && lib2) {
        const [copied] = await out.copyPages(lib2, [pair.rightPageNumber - 1]);
        const embedded = await out.embedPage(copied);
        page.drawPage(embedded, {
          x: vp.width + gap,
          y: 0,
          width: vp.width,
          height: vp.height,
        });
      }
      for (const c of changes) {
        for (const r of c.beforeRects) box(page, vp.height, r, c.type);
        for (const r of c.afterRects)
          box(page, vp.height, r, c.type, vp.width + gap);
      }
    } else {
      const sides: Array<'left' | 'right'> =
        mode === 'alternating' ? ['left', 'right'] : [mode];
      for (const side of sides) {
        const num =
          side === 'left' ? pair.leftPageNumber : pair.rightPageNumber;
        const src = side === 'left' ? lib1 : lib2;
        if (!num || !src) continue;
        const [copied] = await out.copyPages(src, [num - 1]);
        const page = out.addPage(copied);
        if (changes.length)
          highlights(page, changes, side === 'left' ? 'before' : 'after');
      }
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  return out.save();
}
