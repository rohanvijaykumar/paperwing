/**
 * Runs Find text & redact's search over a document: each page's text read
 * from the PDF engine (readPageText), searched in a worker
 * (redact-find.worker.ts), and each find given its place on the page.
 * Used by the Redact tool on the open document and by redactPdfBytes
 * (redact-bytes.ts) on a file of its own.
 */
import {
  compiledSource,
  findPage,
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
import { hasLittleText } from './unread-scans';

export type FindRequest =
  | { type: 'spec'; spec: CompiledSource }
  | { type: 'page'; id: number; text: string };

export type FindReply =
  | { id: number; hits: Hit[]; capped?: boolean }
  | { id: number; error: string };

/** A page's text and a box for each of its UTF-16 units: one character per
 *  glyph the engine counts (the line breaks it adds have no box; a
 *  character outside the BMP, an emoji or 𝑥, is two units with one box) */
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
  // One string per glyph. The whole text lines up with the glyphs only if
  // it's as long and has no character outside the BMP (two units for one
  // glyph; with a left-out hyphen it could still come out as long)
  let chars: string[];
  if (whole.length === n && !/[\ud800-\udfff]/.test(whole))
    chars = whole.split('');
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
    chars = parts.map((c, i) => {
      if (!c) return glyphs[i] ? '\u0002' : ' ';
      // (a pair of surrogates is one character: kept whole; anything else
      // longer is one unit, so the boxes stay in line)
      const cp = c.codePointAt(0)!;
      return cp > 0xffff ? String.fromCodePoint(cp) : c[0];
    });
  }
  const text: string[] = [];
  const boxes: Box[] = [];
  for (let i = 0; i < n; i++) {
    const g = glyphs[i];
    let box: Box = { x: 0, y: 0, w: 0, h: 0 };
    if (g && g.size?.width && g.size?.height) {
      const t = g.tightSize?.width ? g.tightOrigin! : g.origin;
      const ts = g.tightSize?.width ? g.tightSize : g.size;
      box = { x: t.x, y: g.origin.y, w: ts.width, h: g.size.height };
    }
    // (both units of a pair get the glyph's box)
    for (const unit of chars[i].split('')) {
      text.push(unit);
      boxes.push(box);
    }
  }
  return { text: text.join(''), boxes };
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

/** The worker couldn't start, and the search has a custom pattern (which
 *  isn't run on the main thread: nothing could stop it there) */
export class NoWorker extends Error {
  constructor() {
    super(
      "Custom patterns are searched in the background, which couldn't start here"
    );
  }
}

/** What a page gave: its finds, and whether it had more than were given */
export interface PageHits {
  hits: Hit[];
  capped: boolean;
}

/**
 * Searches page texts in a worker, one page at a time. A page that takes
 * longer than `timeoutMs` (a user's expression gone wild) stops the worker:
 * find() rejects with TooSlow. If the worker can't be had (none, or it
 * fails before answering), built-in patterns and words are searched here
 * (they can't run away); a custom pattern rejects with NoWorker instead.
 */
export class PageFinder {
  private worker: WorkerLike | null;
  private next = 0;
  /** The worker has answered once (it's running) */
  private answered = false;
  private waiting = new Map<
    number,
    {
      text: string;
      resolve: (h: PageHits) => void;
      reject: (e: Error) => void;
    }
  >();
  /** Where the last page was searched (benches check it's the worker) */
  mode: 'worker' | 'here' | 'none' = 'none';

  constructor(
    private compiled: Compiled,
    private timeoutMs = 4000,
    createWorker: () => WorkerLike | null = defaultWorker
  ) {
    this.worker = createWorker();
    if (!this.worker) return;
    this.worker.onmessage = ({ data }) => {
      this.answered = true;
      const w = this.waiting.get(data.id);
      if (!w) return;
      this.waiting.delete(data.id);
      if ('error' in data) w.reject(new Error(data.error));
      else {
        this.mode = 'worker';
        w.resolve({ hits: data.hits, capped: !!data.capped });
      }
    };
    this.worker.onerror = (e) => {
      const waiting = [...this.waiting.values()];
      this.waiting.clear();
      // Never started (a script it couldn't load): searched without it,
      // if that's safe
      const started = this.answered;
      this.worker?.terminate();
      this.worker = null;
      for (const w of waiting) {
        if (!started) this.here(w.text).then(w.resolve, w.reject);
        else w.reject(new Error(e?.message || 'The search stopped'));
      }
    };
    this.worker.postMessage({ type: 'spec', spec: compiledSource(compiled) });
  }

  /** On this thread: words and built-in patterns only */
  private here(text: string): Promise<PageHits> {
    if (this.compiled.regex) return Promise.reject(new NoWorker());
    this.mode = 'here';
    return Promise.resolve(findPage(text, this.compiled));
  }

  find(text: string, page: number): Promise<PageHits> {
    if (!this.worker) return this.here(text);
    const id = ++this.next;
    return new Promise<PageHits>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        this.dispose();
        reject(new TooSlow(page));
      }, this.timeoutMs);
      this.waiting.set(id, {
        text,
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
  /** Pages with only a little text (a stamp or a page number on a scan,
   *  maybe: unread-scans.ts tells), and that text */
  littleText: { index: number; text: string }[];
  /** Stopped by the user before the last page */
  stopped: boolean;
  /** More than SEARCH_LIMIT finds: this many weren't listed */
  over: number;
  /** Pages with more than PAGE_LIMIT finds (the rest of theirs weren't
   *  listed) */
  capped: number[];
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
    littleText: [],
    stopped: false,
    over: 0,
    capped: [],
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
        if (hasLittleText(pt.text))
          out.littleText.push({ index: p, text: pt.text });
        const { hits, capped } = await finder.find(pt.text, p);
        if (capped) out.capped.push(p);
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
