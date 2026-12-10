/**
 * Runs Find text & redact's search over a document: each page's text read
 * from the PDF engine (readPageText), searched in a worker
 * (redact-find.worker.ts), and each find given its place on the page.
 * Used by the Redact tool on the open document and by redactPdfBytes
 * (redact-bytes.ts) on a file of its own.
 */
import {
  compiledSource,
  findInText,
  partOf,
  rectsFor,
  snippet,
  type Box,
  type Compiled,
  type CompiledSource,
  type Hit,
  type Partial,
  type Rect,
} from './redact-find';

export type FindRequest =
  | { type: 'spec'; spec: CompiledSource }
  | { type: 'page'; id: number; text: string };

export type FindReply =
  | { id: number; hits: Hit[] }
  | { id: number; error: string };

/** A page's text, one character per glyph the engine counts (the line
 *  breaks it adds have no box) */
export interface PageText {
  text: string;
  boxes: Box[];
}

/** The engine calls this needs (the viewer's PDFium engine) */
export interface TextEngine {
  getPageGlyphs(doc: unknown, page: unknown): { toPromise(): Promise<any[]> };
  getTextSlices(
    doc: unknown,
    slices: { pageIndex: number; charIndex: number; charCount: number }[]
  ): { toPromise(): Promise<string[]> };
}

interface Glyph {
  origin: { x: number; y: number };
  size: { width: number; height: number };
  tightOrigin?: { x: number; y: number };
  tightSize?: { width: number; height: number };
}

/**
 * A page's text and each character's box. The engine's glyph list has a
 * gap for each character it adds (the "\r\n" between lines), and its text
 * leaves out a hyphen it found at a line's end; so the text is read a
 * character at a time, the gaps kept as what they are and a left-out
 * hyphen kept as \u0002 (redact-find.ts reads it as a hyphen). The boxes
 * are the letters' own width (the tight box) over the line's height (the
 * loose box), so a mark covers its words, top to bottom, and nothing of the
 * words beside them.
 */
export async function readPageText(
  engine: TextEngine,
  doc: { pages: { index: number }[] },
  pageIndex: number
): Promise<PageText> {
  const page = doc.pages[pageIndex];
  const glyphs: (Glyph | undefined)[] = await engine
    .getPageGlyphs(doc, page)
    .toPromise();
  const n = glyphs.length;
  if (!n) return { text: '', boxes: [] };
  const [whole = ''] = await engine
    .getTextSlices(doc, [{ pageIndex, charIndex: 0, charCount: n }])
    .toPromise();
  let chars: string[];
  if (whole.length === n) chars = whole.split('');
  else {
    const parts = await engine
      .getTextSlices(
        doc,
        Array.from({ length: n }, (_, i) => ({
          pageIndex,
          charIndex: i,
          charCount: 1,
        }))
      )
      .toPromise();
    chars = parts.map((c, i) => (c ? c[0] : glyphs[i] ? '\u0002' : ' '));
  }
  const boxes: Box[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const g = glyphs[i];
    if (!g || !g.size?.width || !g.size?.height) {
      boxes[i] = { x: 0, y: 0, w: 0, h: 0 };
      continue;
    }
    const t = g.tightSize?.width ? g.tightOrigin! : g.origin;
    const ts = g.tightSize?.width ? g.tightSize : g.size;
    boxes[i] = { x: t.x, y: g.origin.y, w: ts.width, h: g.size.height };
  }
  return { text: chars.join(''), boxes };
}

/** What the search found: where, its text, and what's around it */
export interface Found {
  /** 0-based */
  page: number;
  start: number;
  end: number;
  /** The text the mark covers */
  text: string;
  /** For the list: some text before and after it */
  before: string;
  after: string;
  /** What found it: the term, `pattern:<id>` or `regex` */
  by: string;
  rect: Rect;
  rects: Rect[];
}

export class TooSlow extends Error {
  constructor(readonly page: number) {
    super(`The pattern took too long on page ${page + 1}`);
  }
}

export interface WorkerLike {
  postMessage(message: FindRequest): void;
  terminate(): void;
  onmessage: ((event: { data: FindReply }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}

function defaultWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./redact-find.worker.ts', import.meta.url), {
      type: 'module',
    }) as unknown as WorkerLike;
  } catch {
    return null;
  }
}

/**
 * Searches page texts in a worker, one page at a time. A page that takes
 * longer than `timeoutMs` (a user's expression gone wild) stops the worker:
 * find() rejects with TooSlow. Without workers (tests) it searches here.
 */
export class PageFinder {
  private worker: WorkerLike | null;
  private next = 0;
  private waiting = new Map<
    number,
    { resolve: (h: Hit[]) => void; reject: (e: Error) => void }
  >();

  constructor(
    private compiled: Compiled,
    private timeoutMs = 4000,
    createWorker: () => WorkerLike | null = defaultWorker
  ) {
    this.worker = createWorker();
    if (!this.worker) return;
    this.worker.onmessage = ({ data }) => {
      const w = this.waiting.get(data.id);
      if (!w) return;
      this.waiting.delete(data.id);
      if ('error' in data) w.reject(new Error(data.error));
      else w.resolve(data.hits);
    };
    this.worker.onerror = (e) => {
      for (const w of this.waiting.values())
        w.reject(new Error(e.message || 'The search stopped'));
      this.waiting.clear();
    };
    this.worker.postMessage({ type: 'spec', spec: compiledSource(compiled) });
  }

  find(text: string, page: number): Promise<Hit[]> {
    if (!this.worker) return Promise.resolve(findInText(text, this.compiled));
    const id = ++this.next;
    return new Promise<Hit[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        this.dispose();
        reject(new TooSlow(page));
      }, this.timeoutMs);
      this.waiting.set(id, {
        resolve: (h) => {
          clearTimeout(timer);
          resolve(h);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.worker!.postMessage({ type: 'page', id, text });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const w of this.waiting.values()) w.reject(new Error('stopped'));
    this.waiting.clear();
  }
}

/** Most finds a search lists (the rest are counted, not listed) */
export const SEARCH_LIMIT = 20000;

export interface SearchResult {
  found: Found[];
  /** Pages with no text to search (scans not recognised yet) */
  textless: number[];
  /** Stopped by the user before the last page */
  stopped: boolean;
  /** More than SEARCH_LIMIT finds: this many weren't listed */
  over: number;
}

/**
 * Searches the pages of an open engine document. `onPage` is told as each
 * page is done (for a progress bar); `stop()` returning true stops after
 * the page being searched. Rejects with TooSlow (the expression).
 */
export async function searchDocument(opts: {
  engine: TextEngine;
  doc: { pages: { index: number }[] };
  compiled: Compiled;
  partial?: Partial | null;
  pages?: number[];
  onPage?: (done: number, total: number) => void;
  stop?: () => boolean;
  finder?: PageFinder;
}): Promise<SearchResult> {
  const pages = opts.pages ?? opts.doc.pages.map((_, i) => i);
  const finder = opts.finder ?? new PageFinder(opts.compiled);
  const out: SearchResult = {
    found: [],
    textless: [],
    stopped: false,
    over: 0,
  };
  try {
    for (let k = 0; k < pages.length; k++) {
      if (opts.stop?.()) {
        out.stopped = true;
        break;
      }
      const p = pages[k];
      const pt = await readPageText(opts.engine, opts.doc, p);
      if (!pt.text.trim()) out.textless.push(p);
      else {
        const hits = await finder.find(pt.text, p);
        for (const h of hits) {
          const span = opts.partial ? partOf(pt.text, h, opts.partial) : h;
          const where = rectsFor(pt.boxes, span.start, span.end);
          if (!where) continue;
          if (out.found.length >= SEARCH_LIMIT) {
            out.over++;
            continue;
          }
          const [before, text, after] = snippet(pt.text, span.start, span.end);
          out.found.push({
            page: p,
            start: span.start,
            end: span.end,
            text,
            before,
            after,
            by: h.by,
            ...where,
          });
        }
      }
      opts.onPage?.(k + 1, pages.length);
      // (let the window draw between pages)
      if (k % 8 === 7) await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    if (!opts.finder) finder.dispose();
  }
  return out;
}
