/**
 * Redaction on a PDF's bytes, with no document open in a tab: the PDF
 * engine (PDFium, the viewer's) opens a copy of its own. Two uses:
 * - Apply with "Sanitize and remove hidden information" (the Redact tool):
 *   the open document's marks applied, its leftovers cleaned and the
 *   document sanitized, as one step (applyMarks + finishRedacted);
 * - redactPdfBytes: find text & redact a whole file in one go (bytes, what
 *   to find, the properties: redacted bytes back), for working through
 *   many files (Batch actions can call it).
 */
import type { FindSpec } from './redact-find';
import { compileSpec, type Partial } from './redact-find';
import {
  searchDocument,
  type Found,
  type SearchResult,
  type TextEngine,
} from './redact-find-run';
import { markFields, type RedactProps } from './redact-props';
import { drawOverlayOnApply } from './redact-overlay';

/** The PDFium engine calls used here (the viewer's engine, or a worker's) */
export interface RedactEngine extends TextEngine {
  openDocumentBuffer(
    file: { id: string; content: ArrayBuffer },
    options?: { password?: string }
  ): { toPromise(): Promise<any> };
  createPageAnnotation(
    doc: unknown,
    page: unknown,
    annotation: Record<string, unknown>
  ): { toPromise(): Promise<unknown> };
  applyAllRedactions(
    doc: unknown,
    page: unknown
  ): {
    toPromise(): Promise<boolean>;
  };
  getPageAnnotations?(
    doc: unknown,
    page: unknown
  ): {
    toPromise(): Promise<{ type: number }[]>;
  };
  applyRedaction?(
    doc: unknown,
    page: unknown,
    annotation: unknown
  ): {
    toPromise(): Promise<boolean>;
  };
  saveAsCopy(doc: unknown): { toPromise(): Promise<ArrayBuffer> };
  closeDocument(doc: unknown): unknown;
}

/** PdfAnnotationSubtype.REDACT */
export const REDACT = 28;

/** A wrong (or missing) password, as the engine says it (FPDF_ERR_PASSWORD) */
export class PasswordError extends Error {
  constructor() {
    super('The password is missing or wrong');
  }
}

async function open(
  engine: RedactEngine,
  bytes: ArrayBuffer | Uint8Array,
  password?: string
) {
  // (overlay text is drawn as on the open document: redact-overlay.ts)
  drawOverlayOnApply(engine);
  // (the engine may take over the buffer it's given)
  const content = new Uint8Array(bytes).slice().buffer;
  try {
    return await engine
      .openDocumentBuffer(
        { id: `redact-${crypto.randomUUID()}`, content },
        password ? { password } : undefined
      )
      .toPromise();
  } catch (err) {
    const code =
      (err as { code?: number; reason?: { code?: number } })?.reason?.code ??
      (err as { code?: number })?.code;
    if (code === 4) throw new PasswordError();
    throw err;
  }
}

/** A page's redaction marks (null: the engine can't list them) */
async function marksOn(
  engine: RedactEngine,
  doc: unknown,
  page: unknown
): Promise<unknown[] | null> {
  if (!engine.getPageAnnotations) return null;
  return (await engine.getPageAnnotations(doc, page).toPromise()).filter(
    (a) => a?.type === REDACT
  );
}

/** Marks were left in, unapplied: the file isn't given back then (what's
 *  under them would still be there, with nothing saying so) */
export class MarksLeft extends Error {
  constructor(readonly count: number) {
    super(
      count === 1
        ? "a mark couldn't be applied, so nothing was changed"
        : `${count} marks couldn't be applied, so nothing was changed`
    );
  }
}

/**
 * Applies a page's marks one at a time: all at once, PDFium takes the wrong
 * letters out when two marks share a line (see applyRedactionsOneByOne in
 * viewer.ts); any left after that, all at once (as the viewer does).
 * Returns how many marks are still on the page.
 */
async function applyPage(
  engine: RedactEngine,
  doc: unknown,
  page: unknown
): Promise<number> {
  const marks = await marksOn(engine, doc, page);
  if (marks && !marks.length) return 0;
  if (marks && engine.applyRedaction)
    for (const a of marks)
      await engine.applyRedaction(doc, page, a).toPromise();
  const left = await marksOn(engine, doc, page);
  if (!left || left.length) {
    await engine.applyAllRedactions(doc, page).toPromise();
    return (await marksOn(engine, doc, page))?.length ?? 0;
  }
  return 0;
}

/**
 * Applies every redaction mark (Redact annotation) in `bytes`, as Apply
 * all does in the viewer: what's under them is taken out of the pages, and
 * their fill and overlay text drawn in. The engine keeps a password the
 * file had. Rejects (MarksLeft) if a mark is still there afterwards, or
 * there are fewer than the `expect`ed (the list showed more than the file
 * has: they'd vanish unapplied).
 */
export async function applyMarks(
  engine: RedactEngine,
  bytes: ArrayBuffer | Uint8Array,
  password?: string,
  expect = 0
): Promise<Uint8Array> {
  const doc = await open(engine, bytes, password);
  try {
    if (expect && engine.getPageAnnotations) {
      let have = 0;
      for (const page of doc.pages)
        have += (await marksOn(engine, doc, page))?.length ?? 0;
      if (have < expect) throw new MarksLeft(expect - have);
    }
    let left = 0;
    for (const page of doc.pages) left += await applyPage(engine, doc, page);
    if (left) throw new MarksLeft(left);
    return new Uint8Array(await engine.saveAsCopy(doc).toPromise());
  } finally {
    engine.closeDocument(doc);
  }
}

export interface FinishOptions {
  /** The text that was redacted: taken out of the document's properties,
   *  bookmarks and attachments too (as Save does after applying) */
  texts?: string[];
  /** Sanitize and remove hidden information (Sanitize PDF, all its
   *  options as it starts) */
  sanitize?: boolean;
}

/** Is it encrypted (has a password or permissions)? */
export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  const { PDFDocument } = await import('pdf-lib');
  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    return doc.isEncrypted;
  } catch {
    return false;
  }
}

/** Longest first, each once, ignoring case (as Save cleans them) */
export function scrubTerms(texts: Iterable<string | undefined>): string[] {
  const terms = new Map<string, string>();
  for (const text of texts)
    for (const line of text?.split(/[\r\n]+/) ?? []) {
      const term = line.replace(/\s+/g, ' ').trim();
      const key = term.toLowerCase();
      if (term && !terms.has(key)) terms.set(key, term);
    }
  return [...terms.values()].sort((a, b) => b.length - a.length);
}

/**
 * After the marks are applied: the redacted text out of the document's
 * data, then (if asked) Sanitize PDF. An encrypted file can't be changed
 * this way (pdf-lib can't write it): it's returned as it is, with
 * `skipped` saying so.
 */
export async function finishRedacted(
  bytes: Uint8Array,
  opts: FinishOptions = {}
): Promise<{ bytes: Uint8Array; skipped: boolean }> {
  const terms = scrubTerms(opts.texts ?? []);
  if (!terms.length && !opts.sanitize) return { bytes, skipped: false };
  if (await isEncrypted(bytes)) return { bytes, skipped: true };
  let out = bytes;
  if (terms.length) {
    const { redactDocumentData } =
      await import('../js/utils/redact-document-data.js');
    out = await redactDocumentData(out, terms);
  }
  if (opts.sanitize) {
    const { sanitizePdf, defaultSanitizeOptions } =
      await import('../js/utils/sanitize.js');
    out = (await sanitizePdf(out, defaultSanitizeOptions)).bytes;
  }
  return { bytes: out, skipped: false };
}

export interface RedactBytesOptions {
  /** The file's password, if it has one */
  password?: string;
  /** Mark only part of each find (Acrobat's partial words) */
  partial?: Partial | null;
  /** Sanitize and remove hidden information afterwards */
  sanitize?: boolean;
  /** Told as each page is searched */
  onPage?: (done: number, total: number) => void;
  /** Return true to stop (between pages): nothing is changed then */
  stop?: () => boolean;
}

export interface RedactBytesResult {
  /** The redacted file (the input as it was, if nothing was found or it
   *  was stopped) */
  bytes: Uint8Array;
  /** What was found and redacted */
  found: Found[];
  /** Pages with no text to search (scans not recognised yet) */
  textless: number[];
  stopped: boolean;
  /** The file was encrypted: its properties weren't cleaned nor sanitized */
  skipped: boolean;
}

/**
 * Find text & redact on a file: everything `spec` finds is marked with
 * `props` and applied, then the document's data cleaned of it (and
 * sanitized if asked). Rejects with PasswordError (a password is needed),
 * TooSlow (the expression took too long), MarksLeft (a mark wouldn't
 * apply) or the spec's own problem.
 */
export async function redactPdfBytes(
  engine: RedactEngine,
  bytes: ArrayBuffer | Uint8Array,
  spec: FindSpec,
  props: RedactProps,
  opts: RedactBytesOptions = {}
): Promise<RedactBytesResult> {
  const input = new Uint8Array(bytes);
  const c = compileSpec(spec);
  if (!c.ok) throw new Error(c.message);
  const doc = await open(engine, input, opts.password);
  let res: SearchResult;
  let out: Uint8Array;
  try {
    res = await searchDocument({
      engine,
      doc,
      compiled: c.compiled,
      partial: opts.partial,
      onPage: opts.onPage,
      stop: opts.stop,
    });
    if (res.stopped || !res.found.length)
      return {
        bytes: input,
        found: res.stopped ? [] : res.found,
        textless: res.textless,
        stopped: res.stopped,
        skipped: false,
      };
    const pages = new Set<number>();
    for (const f of res.found) {
      await engine
        .createPageAnnotation(doc, doc.pages[f.page], {
          ...markFields(props, f.rect, f.rects),
          id: crypto.randomUUID(),
          type: REDACT,
          pageIndex: f.page,
          rect: f.rect,
          segmentRects: f.rects,
          custom: { text: f.text },
          created: new Date(),
        })
        .toPromise();
      pages.add(f.page);
    }
    // (every find has its mark, and none is left after: else no file back,
    // rather than one that keeps text it says it took out)
    if (engine.getPageAnnotations) {
      let have = 0;
      for (const p of pages)
        have += (await marksOn(engine, doc, doc.pages[p]))?.length ?? 0;
      if (have < res.found.length) throw new MarksLeft(res.found.length - have);
    }
    let left = 0;
    for (const p of pages) left += await applyPage(engine, doc, doc.pages[p]);
    if (left) throw new MarksLeft(left);
    out = new Uint8Array(await engine.saveAsCopy(doc).toPromise());
  } finally {
    engine.closeDocument(doc);
  }
  const done = await finishRedacted(out, {
    texts: res.found.map((f) => f.text),
    sanitize: opts.sanitize,
  });
  return {
    bytes: done.bytes,
    found: res.found,
    textless: res.textless,
    stopped: false,
    skipped: done.skipped,
  };
}
