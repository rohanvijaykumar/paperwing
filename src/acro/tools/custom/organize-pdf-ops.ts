/**
 * Organize's page work with pdf-lib, for what src/acro/pages.ts doesn't
 * already do (rotate, delete, move, insert blank, insert a PDF, extract are
 * used from there). Ported from BentoPDF's organize mode (the minified
 * `bentopdf-viewer` package: its actions hook, split planner and PDFium
 * page mutations), with the same results:
 * - duplicate: copies of the pages go after the last of them, made within
 *   the document (organize-pdf-duplicate.ts), page labels carrying on;
 * - reverse: last page first; page labels are cleared;
 * - replace: the first page of another PDF takes a page's place;
 * - interleave: one page of another PDF after (or before) each page, the
 *   rest at the end;
 * - page size: each page's content scaled to fit the new size, centred
 *   (PDFium's resizePageInPlace), its comments moved with it;
 * - page labels: one rule from the first to the last chosen page, decimal
 *   labels around it (setPageLabels);
 * - split: BentoPDF's six modes and its file names.
 * Page numbers are 0-based unless they say otherwise.
 */
import {
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  clip,
  concatTransformationMatrix,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  type PDFObject,
  type PDFPage,
} from 'pdf-lib';
import { extractPages, insertPagesFrom } from '../../pages';
import { copyPageInDoc } from './organize-pdf-duplicate';
import { parsePageRange } from '../page-select';

export async function load(bytes: ArrayBuffer | Uint8Array) {
  return PDFDocument.load(bytes, { updateMetadata: false });
}

export async function save(doc: PDFDocument): Promise<ArrayBuffer> {
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/* Order ---------------------------------------------------------------- */

/** A typed page order (Page order: "3,1,2", current page numbers, each
 *  page once): what's wrong with it, or the 0-based order */
export function readOrder(
  text: string,
  total: number
): { ok: boolean; order: number[]; error: string } {
  const parts = text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const example = total >= 3 ? '3,1,2' : total === 2 ? '2,1' : '1';
  const fail = (error: string) => ({ ok: false, order: [] as number[], error });
  const bad = fail(`Enter every page once, e.g. ${example}`);
  if (!parts.length) return bad;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return bad;
    const n = parseInt(p, 10);
    if (n < 1) return bad;
    if (n > total)
      return fail(
        `Page ${n} is past the end (${total} ${total === 1 ? 'page' : 'pages'})`
      );
    if (nums.includes(n - 1)) return fail(`Page ${n} is in the list twice`);
    nums.push(n - 1);
  }
  if (nums.length !== total)
    return fail(
      `There ${total === 1 ? 'is 1 page' : `are ${total} pages`}; you entered ${nums.length}`
    );
  return { ok: true, order: nums, error: '' };
}

/** The pages in this order: an index used again becomes a copy of that
 *  page. Pages left out are removed. The document keeps its outline,
 *  form and metadata (it's changed in place). */
export async function reorderPages(
  bytes: ArrayBuffer,
  order: number[]
): Promise<ArrayBuffer> {
  const doc = await load(bytes);
  await reorderDoc(doc, order);
  return save(doc);
}

async function reorderDoc(doc: PDFDocument, order: number[]): Promise<void> {
  const count = doc.getPageCount();
  if (!order.length) throw new Error('A document needs at least one page');
  if (order.some((i) => !Number.isInteger(i) || i < 0 || i >= count))
    throw new Error('a page in the order is out of range');
  if (order.length === count && order.every((p, i) => p === i)) return;
  const pages = doc.getPages();
  const used = new Set<number>();
  const next: PDFPage[] = [];
  for (const i of order) {
    if (!used.has(i)) {
      used.add(i);
      next.push(pages[i]);
    } else {
      // (a copy within the document: its links, form fields and
      // annotations stay linked to it, organize-pdf-duplicate.ts)
      next.push(copyPageInDoc(doc, pages[i]));
    }
  }
  for (let i = count - 1; i >= 0; i--) doc.removePage(i);
  next.forEach((p, k) => doc.insertPage(k, p));
}

/** Copies of the pages, in order, right after the last of them */
export async function duplicatePages(
  bytes: ArrayBuffer,
  pages: number[]
): Promise<ArrayBuffer> {
  const doc = await load(bytes);
  const count = doc.getPageCount();
  const chosen = [...new Set(pages)]
    .filter((i) => i >= 0 && i < count)
    .sort((a, b) => a - b);
  if (!chosen.length) return bytes;
  const at = chosen[chosen.length - 1] + 1;
  const order = [...Array(count).keys()];
  order.splice(at, 0, ...chosen);
  await reorderDoc(doc, order);
  shiftPageLabels(doc, at, chosen.length);
  return save(doc);
}

/**
 * Pages were inserted before page `at`: the page labels that started there
 * or later start that much later, so the inserted pages carry on the
 * labels before them (as Acrobat numbers inserted pages) and the pages
 * after keep theirs.
 */
export function shiftPageLabels(doc: PDFDocument, at: number, by: number) {
  const root = doc.catalog.lookup(PDFName.of('PageLabels'));
  if (!(root instanceof PDFDict) || by <= 0) return;
  const rules: { at: number; d: PDFObject }[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict) => {
    if (seen.has(node)) return;
    seen.add(node);
    const pairs = node.lookup(PDFName.of('Nums'));
    if (pairs instanceof PDFArray)
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const k = pairs.lookup(i);
        if (k instanceof PDFNumber)
          rules.push({ at: k.asNumber(), d: pairs.get(i + 1) });
      }
    const kids = node.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) walk(kid);
      }
  };
  walk(root);
  if (!rules.some((r) => r.at >= at)) return;
  rules.sort((a, b) => a.at - b.at);
  const ctx = doc.context;
  const nums: PDFObject[] = [];
  for (const r of rules) nums.push(ctx.obj(r.at >= at ? r.at + by : r.at), r.d);
  doc.catalog.set(PDFName.of('PageLabels'), ctx.obj({ Nums: nums }));
}

/** Last page first. Page labels no longer fit and are cleared, as in
 *  BentoPDF */
export async function reversePages(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const doc = await load(bytes);
  const count = doc.getPageCount();
  await reorderDoc(
    doc,
    [...Array(count).keys()].map((i) => count - 1 - i)
  );
  doc.catalog.delete(PDFName.of('PageLabels'));
  return save(doc);
}

/** Pages of another PDF inserted before page `at` (the page count: at the
 *  end); the bytes and how many pages went in */
export async function insertPdfAt(
  bytes: ArrayBuffer,
  at: number,
  other: ArrayBuffer
): Promise<{ bytes: ArrayBuffer; count: number }> {
  const src = await load(other);
  return {
    bytes: await insertPagesFrom(bytes, at - 1, other),
    count: src.getPageCount(),
  };
}

/** The first page of another PDF takes page `index`'s place */
export async function replacePage(
  bytes: ArrayBuffer,
  index: number,
  other: ArrayBuffer
): Promise<ArrayBuffer> {
  const doc = await load(bytes);
  const src = await load(other);
  if (!src.getPageCount()) throw new Error('that PDF has no pages');
  const [page] = await doc.copyPages(src, [0]);
  doc.insertPage(index + 1, page);
  doc.removePage(index);
  return save(doc);
}

/** BentoPDF's interleave: source page i after (or before) page i; pages
 *  beyond the shorter of the two follow at the end */
export async function interleave(
  bytes: ArrayBuffer,
  other: ArrayBuffer,
  side: 'after' | 'before'
): Promise<{ bytes: ArrayBuffer; count: number }> {
  const doc = await load(bytes);
  const src = await load(other);
  const r = doc.getPageCount();
  const s = src.getPageCount();
  if (!s) throw new Error('that PDF has no pages');
  const copied = await doc.copyPages(src, src.getPageIndices());
  copied.forEach((p) => doc.addPage(p));
  const n = Math.min(r, s);
  const order: number[] = [];
  for (let i = 0; i < n; i++)
    if (side === 'after') order.push(i, r + i);
    else order.push(r + i, i);
  for (let d = n; d < r; d++) order.push(d);
  for (let u = n; u < s; u++) order.push(r + u);
  await reorderDoc(doc, order);
  return { bytes: await save(doc), count: s };
}

/* Files to add --------------------------------------------------------- */

export const IMAGE_EXT =
  /\.(png|jpe?g|gif|bmp|tiff?|webp|heic|heif|jp2|j2k|jpx|pnm|pbm|pgm|ppm|tga|ico|svg|psd)$/i;

export const isPdfFile = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isImageFile = (f: File) =>
  f.type.startsWith('image/') || IMAGE_EXT.test(f.name);

/** PDFs and images as one PDF to insert (images become pages, as
 *  BentoPDF's convertImagesToPdfFile makes them), in the order given */
export async function filesToPdf(files: File[]): Promise<{
  bytes: ArrayBuffer | null;
  count: number;
  skipped: string[];
  failed: string[];
}> {
  const skipped: string[] = [];
  const failed: string[] = [];
  const out = await PDFDocument.create();
  for (const f of files) {
    try {
      let src: PDFDocument;
      if (isPdfFile(f)) src = await load(await f.arrayBuffer());
      else if (isImageFile(f)) {
        const { convertImagesToPdfFile } =
          await import('../../../js/utils/images-to-pdf-lib.js');
        src = await load(
          await (await convertImagesToPdfFile([f])).arrayBuffer()
        );
      } else {
        skipped.push(f.name);
        continue;
      }
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((p) => out.addPage(p));
    } catch (err) {
      console.error(err);
      failed.push(
        /encrypt/i.test(String(err)) ? `${f.name} (password-protected)` : f.name
      );
    }
  }
  const count = out.getPageCount();
  return {
    bytes: count ? await save(out) : null,
    count,
    skipped,
    failed,
  };
}

/* Page size ------------------------------------------------------------ */

export interface PaperSize {
  id: string;
  label: string;
  /** Portrait, in points */
  w: number;
  h: number;
}

/** BentoPDF's paper sizes (page-size-modal) */
export const PAPER_SIZES: PaperSize[] = [
  { id: 'letter', label: 'Letter', w: 612, h: 792 },
  { id: 'legal', label: 'Legal', w: 612, h: 1008 },
  { id: 'tabloid', label: 'Tabloid', w: 792, h: 1224 },
  { id: 'executive', label: 'Executive', w: 522, h: 756 },
  { id: 'a0', label: 'A0', w: 2384, h: 3370 },
  { id: 'a1', label: 'A1', w: 1684, h: 2384 },
  { id: 'a2', label: 'A2', w: 1191, h: 1684 },
  { id: 'a3', label: 'A3', w: 842, h: 1191 },
  { id: 'a4', label: 'A4', w: 595, h: 842 },
  { id: 'a5', label: 'A5', w: 420, h: 595 },
  { id: 'a6', label: 'A6', w: 298, h: 420 },
  { id: 'b4', label: 'B4', w: 709, h: 1001 },
  { id: 'b5', label: 'B5', w: 499, h: 709 },
];

/** The named size a page is (either way round, within 2 pt), if any */
export function paperOf(w: number, h: number): PaperSize | null {
  const [a, b] = w < h ? [w, h] : [h, w];
  return (
    PAPER_SIZES.find((p) => Math.abs(p.w - a) <= 2 && Math.abs(p.h - b) <= 2) ??
    null
  );
}

const mm = (pt: number) => Math.round((pt / 72) * 25.4);

/** "A4 (210 × 297 mm)" or "200 × 300 mm", as shown (rotation applied) */
export function sizeLabel(w: number, h: number): string {
  const dims = `${mm(w)} × ${mm(h)} mm`;
  const p = paperOf(w, h);
  return p ? `${p.label} (${dims})` : dims;
}

/** Under a thumbnail, where it's narrow: "A4", or "200 × 300 mm" */
export function shortSizeLabel(w: number, h: number): string {
  return paperOf(w, h)?.label ?? `${mm(w)} × ${mm(h)} mm`;
}

/** Numbers in a PDF array, or null */
function nums(o: PDFObject | undefined): number[] | null {
  if (!(o instanceof PDFArray)) return null;
  const out: number[] = [];
  for (let i = 0; i < o.size(); i++) {
    const v = o.get(i);
    if (!(v instanceof PDFNumber)) return null;
    out.push(v.asNumber());
  }
  return out;
}

/**
 * Each page's content scaled to fit `w` × `h` points (as shown: a page
 * turned 90° gets its box the other way round) and centred, its comments
 * moved with it; the media and crop boxes become the new size. The same
 * maths as BentoPDF's PDFium resize.
 */
export async function setPageSize(
  bytes: ArrayBuffer,
  pages: number[],
  w: number,
  h: number,
  onProgress?: (done: number, total: number) => void
): Promise<ArrayBuffer> {
  if (!(w > 0 && h > 0)) throw new Error('the size must be more than 0');
  const doc = await load(bytes);
  const count = doc.getPageCount();
  const chosen = [...new Set(pages)]
    .filter((i) => i >= 0 && i < count)
    .sort((a, b) => a - b);
  const ctx = doc.context;
  let done = 0;
  for (const i of chosen) {
    const page = doc.getPage(i);
    const box = page.getMediaBox();
    if (box.width > 0 && box.height > 0) {
      const quarter = ((((page.getRotation().angle / 90) | 0) % 4) + 4) % 4;
      const sideways = quarter === 1 || quarter === 3;
      const m = sideways ? h : w;
      const l = sideways ? w : h;
      const f = Math.min(m / box.width, l / box.height);
      const dx = 0.5 * (m - box.width * f) - box.x * f;
      const dy = 0.5 * (l - box.height * f) - box.y * f;
      const start = ctx.register(
        PDFContentStream.of(ctx.obj({}), [
          pushGraphicsState(),
          rectangle(0, 0, m, l),
          clip(),
          endPath(),
          concatTransformationMatrix(f, 0, 0, f, dx, dy),
        ])
      );
      const end = ctx.register(
        PDFContentStream.of(ctx.obj({}), [popGraphicsState()])
      );
      page.node.wrapContentStreams(start, end);
      moveAnnotations(page, f, dx, dy);
      page.setMediaBox(0, 0, m, l);
      page.setCropBox(0, 0, m, l);
      for (const k of ['TrimBox', 'BleedBox', 'ArtBox'])
        page.node.delete(PDFName.of(k));
    }
    done++;
    if (onProgress && (done % 20 === 0 || done === chosen.length)) {
      onProgress(done, chosen.length);
      await new Promise((r) => setTimeout(r));
    }
  }
  return save(doc);
}

/** Comments follow their page's content: x' = f·x + dx, y' = f·y + dy */
function moveAnnotations(page: PDFPage, f: number, dx: number, dy: number) {
  const annots = page.node.Annots();
  if (!annots) return;
  const pt = (v: number, k: number) => (k % 2 ? f * v + dy : f * v + dx);
  const put = (d: PDFDict, key: string, values: number[]) =>
    d.set(PDFName.of(key), page.doc.context.obj(values));
  for (let i = 0; i < annots.size(); i++) {
    const a = annots.lookup(i);
    if (!(a instanceof PDFDict)) continue;
    for (const key of ['Rect', 'QuadPoints', 'Vertices', 'L', 'CL']) {
      const v = nums(a.lookup(PDFName.of(key)));
      if (v) put(a, key, v.map(pt));
    }
    const ink = a.lookup(PDFName.of('InkList'));
    if (ink instanceof PDFArray) {
      const paths: number[][] = [];
      for (let k = 0; k < ink.size(); k++) {
        const v = nums(ink.lookup(k));
        if (v) paths.push(v.map(pt));
      }
      a.set(PDFName.of('InkList'), page.doc.context.obj(paths));
    }
  }
}

/* Page labels ---------------------------------------------------------- */

/** '' is None (prefix only); D decimal, r/R roman, a/A letters */
export type LabelStyle = '' | 'D' | 'r' | 'R' | 'a' | 'A';

export const LABEL_STYLES: { value: LabelStyle; label: string }[] = [
  { value: '', label: 'None' },
  { value: 'D', label: '1, 2, 3' },
  { value: 'r', label: 'i, ii, iii' },
  { value: 'R', label: 'I, II, III' },
  { value: 'a', label: 'a, b, c' },
  { value: 'A', label: 'A, B, C' },
];

function roman(n: number): string {
  const table: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let out = '';
  for (const [v, s] of table)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
}

/** One page's label: the style's number for `n`, after the prefix */
export function formatLabel(style: LabelStyle, prefix: string, n: number) {
  let num = '';
  if (style === 'D') num = String(n);
  else if (style === 'r') num = roman(n);
  else if (style === 'R') num = roman(n).toUpperCase();
  else if (style === 'a' || style === 'A') {
    // a…z, then aa…zz, aaa… (the PDF rule)
    const letter = String.fromCharCode(97 + ((n - 1) % 26));
    num = letter.repeat(Math.floor((n - 1) / 26) + 1);
    if (style === 'A') num = num.toUpperCase();
  }
  return prefix + num;
}

const textOf = (o: PDFObject | undefined) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';

/** Every page's label (null when the document has none) */
export function readPageLabels(doc: PDFDocument): string[] | null {
  const root = doc.catalog.lookup(PDFName.of('PageLabels'));
  if (!(root instanceof PDFDict)) return null;
  const rules: { at: number; d: PDFDict }[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict) => {
    if (seen.has(node)) return;
    seen.add(node);
    const pairs = node.lookup(PDFName.of('Nums'));
    if (pairs instanceof PDFArray)
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const k = pairs.lookup(i);
        const d = pairs.lookup(i + 1);
        if (k instanceof PDFNumber && d instanceof PDFDict)
          rules.push({ at: k.asNumber(), d });
      }
    const kids = node.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) walk(kid);
      }
  };
  walk(root);
  if (!rules.length) return null;
  rules.sort((a, b) => a.at - b.at);
  const out: string[] = [];
  let r = -1;
  for (let i = 0; i < doc.getPageCount(); i++) {
    while (r + 1 < rules.length && rules[r + 1].at <= i) r++;
    if (r < 0) {
      out.push(String(i + 1));
      continue;
    }
    const { at, d } = rules[r];
    const s = d.lookup(PDFName.of('S'));
    const style = (s instanceof PDFName ? s.decodeText() : '') as LabelStyle;
    const st = d.lookup(PDFName.of('St'));
    const start = st instanceof PDFNumber ? st.asNumber() : 1;
    out.push(
      formatLabel(style, textOf(d.lookup(PDFName.of('P'))), start + i - at)
    );
  }
  return out;
}

export interface LabelRule {
  style: LabelStyle;
  prefix: string;
  start: number;
  /** The span it covers, 0-based, inclusive */
  rangeStart: number;
  rangeEnd: number;
}

/** BentoPDF's setPageLabels: the rule over its span, plain 1, 2, 3 before
 *  it, and 1, 2, 3 carrying on after it (other labels are replaced) */
export async function setPageLabels(
  bytes: ArrayBuffer,
  rule: LabelRule
): Promise<ArrayBuffer> {
  const doc = await load(bytes);
  const n = doc.getPageCount();
  const a = Math.max(0, Math.min(rule.rangeStart, n - 1));
  const b = Math.max(a, Math.min(rule.rangeEnd, n - 1));
  const ctx = doc.context;
  const nums: PDFObject[] = [];
  if (a > 0) nums.push(ctx.obj(0), ctx.obj({ S: PDFName.of('D'), St: 1 }));
  const main = ctx.obj({}) as PDFDict;
  if (rule.style) main.set(PDFName.of('S'), PDFName.of(rule.style));
  if (rule.prefix)
    main.set(PDFName.of('P'), PDFHexString.fromText(rule.prefix));
  if (rule.style)
    main.set(
      PDFName.of('St'),
      ctx.obj(Math.max(1, Math.floor(rule.start || 1)))
    );
  nums.push(ctx.obj(a), main);
  if (b < n - 1)
    nums.push(ctx.obj(b + 1), ctx.obj({ S: PDFName.of('D'), St: b + 2 }));
  doc.catalog.set(PDFName.of('PageLabels'), ctx.obj({ Nums: nums }));
  return save(doc);
}

/* Split ---------------------------------------------------------------- */

export type SplitMode =
  | 'page-range'
  | 'even-odd'
  | 'each-page'
  | 'bookmarks'
  | 'by-n'
  | 'by-size';

export interface SplitConfig {
  mode: SplitMode;
  rangeText: string;
  rangeOutput: 'separate' | 'combined';
  nChunk: number;
  includeUnbookmarked: boolean;
  /** 0 top level, 1, 2, or -1 all levels */
  bookmarkDepth: number;
  sizeValue: number;
  sizeUnit: 'KB' | 'MB';
}

export interface BookmarkEntry {
  text: string;
  /** 1-based */
  page: number;
  /** 0 for top level */
  level: number;
}

/** A file name without what file systems refuse (BentoPDF's uL) */
export function safeName(s: string): string {
  let t = s
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|^+=]/g, '')
    .replace(/\s+/g, '_')
    .trim();
  if (t.startsWith('.')) t = t.slice(1);
  return t || 'output';
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** What's wrong with these settings, for the inline error (null: fine) */
export function splitError(c: SplitConfig, total: number): string | null {
  if (c.mode === 'page-range') {
    const r = parsePageRange(c.rangeText, total);
    return r.ok ? null : r.error;
  }
  if (c.mode === 'by-n' && !(Math.floor(c.nChunk) >= 1))
    return 'Must be 1 or more';
  if (c.mode === 'by-size' && !(c.sizeValue > 0)) return 'Must be more than 0';
  return null;
}

/** How many files the settings make, for the summary (null: unknown
 *  until it runs, as for bookmarks and size) */
export function splitCount(c: SplitConfig, total: number): number | null {
  switch (c.mode) {
    case 'page-range': {
      const r = parsePageRange(c.rangeText, total);
      if (!r.ok) return null;
      return c.rangeOutput === 'combined' ? 1 : r.parts.length;
    }
    case 'even-odd':
      return total > 1 ? 2 : 1;
    case 'each-page':
      return total;
    case 'by-n':
      return Math.ceil(total / Math.max(1, Math.floor(c.nChunk)));
    default:
      return null;
  }
}

/** The pages of each comma part of a range ("odd", "even", "all" too) */
function pagesFor(range: string, total: number): number[] {
  if (range === 'odd' || range === 'even' || range === 'all') {
    const out: number[] = [];
    for (let i = 0; i < total; i++)
      if (range === 'all' || (i % 2 === 0) === (range === 'odd')) out.push(i);
    return out;
  }
  const r = parsePageRange(range, total);
  return r.ok ? r.pages : [];
}

/**
 * The files a split makes: BentoPDF's planner (`wL`) and runner (`IL`),
 * with its names: `<doc>_page_3.pdf`, `<doc>_pages_1-4.pdf`,
 * `<doc>_extracted.pdf`, `<doc>_odd.pdf` / `_even.pdf`, `<doc>_page_07.pdf`,
 * `<doc>_part_2.pdf`, `<doc>_front_matter.pdf`, `<bookmark>.pdf`.
 */
export async function splitPdf(
  bytes: ArrayBuffer,
  c: SplitConfig,
  baseName: string,
  bookmarks: () => Promise<BookmarkEntry[]>,
  onProgress?: (done: number, total: number) => void
): Promise<{ name: string; data: ArrayBuffer }[]> {
  const total = (await load(bytes)).getPageCount();
  const base = safeName(baseName.replace(/\.pdf$/i, ''));
  const extract = (pages: number[]) => extractPages(bytes, pages);
  const plan: { range: string; name: string; data?: ArrayBuffer }[] = [];
  if (c.mode === 'page-range') {
    const r = parsePageRange(c.rangeText, total);
    if (!r.ok) throw new Error(r.error);
    const specs = c.rangeText
      .split(',')
      .map((s) => s.replace(/\s+/g, ''))
      .filter(Boolean);
    if (c.rangeOutput === 'combined')
      plan.push({ range: specs.join(','), name: `${base}_extracted.pdf` });
    else
      r.parts.forEach((p, i) =>
        plan.push({
          range: specs[i],
          name:
            p.start === p.end
              ? `${base}_page_${p.start}.pdf`
              : `${base}_pages_${p.start}-${p.end}.pdf`,
        })
      );
  } else if (c.mode === 'even-odd') {
    plan.push({ range: 'odd', name: `${base}_odd.pdf` });
    plan.push({ range: 'even', name: `${base}_even.pdf` });
  } else if (c.mode === 'each-page') {
    const w = String(total).length;
    for (let m = 1; m <= total; m++)
      plan.push({ range: `${m}`, name: `${base}_page_${pad(m, w)}.pdf` });
  } else if (c.mode === 'by-n') {
    const g = Math.max(1, Math.floor(c.nChunk));
    const parts = Math.ceil(total / g);
    const w = String(parts).length;
    for (let y = 0; y < parts; y++) {
      const b = y * g + 1;
      const e = Math.min(total, b + g - 1);
      plan.push({
        range: b === e ? `${b}` : `${b}-${e}`,
        name: `${base}_part_${pad(y + 1, w)}.pdf`,
      });
    }
  } else if (c.mode === 'bookmarks') {
    const list = (await bookmarks())
      .filter((b) => c.bookmarkDepth === -1 || b.level <= c.bookmarkDepth)
      .sort((a, b) => a.page - b.page);
    if (!list.length)
      throw new Error(
        c.bookmarkDepth === 0
          ? 'This PDF has no top-level bookmarks'
          : 'This PDF has no bookmarks at the chosen depth'
      );
    if (c.includeUnbookmarked && list[0].page > 1)
      plan.push({
        range: `1-${list[0].page - 1}`,
        name: `${base}_front_matter.pdf`,
      });
    list.forEach((b, i) => {
      const a = b.page;
      const next = list[i + 1]?.page;
      let range: string;
      if (next != null) {
        const e = Math.max(a, next - 1);
        range = e > a ? `${a}-${e}` : `${a}`;
      } else range = total > a ? `${a}-${total}` : `${a}`;
      plan.push({
        range,
        name: `${safeName(b.text) || `bookmark_${i + 1}`}.pdf`,
      });
    });
  } else if (c.mode === 'by-size') {
    const limit = Math.floor(
      c.sizeValue * (c.sizeUnit === 'KB' ? 1024 : 1048576)
    );
    if (!(limit > 0)) throw new Error('Must be more than 0');
    const parts = await sizePlan(total, limit, (a, b) =>
      extract(Array.from({ length: b - a + 1 }, (_, k) => a + k))
    );
    const w = String(parts.length).length;
    parts.forEach((p, i) =>
      plan.push({
        range:
          p.start === p.end ? `${p.start + 1}` : `${p.start + 1}-${p.end + 1}`,
        name: `${base}_part_${pad(i + 1, w)}.pdf`,
        data: p.bytes,
      })
    );
  }
  const out: { name: string; data: ArrayBuffer }[] = [];
  const used = new Set<string>();
  let done = 0;
  for (const p of plan) {
    let data = p.data;
    if (!data) {
      const pages = pagesFor(p.range, total);
      if (!pages.length) continue;
      data = await extract(pages);
    }
    out.push({ name: uniqueName(p.name, used), data });
    onProgress?.(++done, plan.length);
  }
  if (!out.length) throw new Error('Nothing to split with these settings.');
  return out;
}

/** BentoPDF's size planner: the longest runs of pages under the limit
 *  (doubling, then halving); one page over it on its own stops it all */
async function sizePlan(
  total: number,
  limit: number,
  extract: (a: number, b: number) => Promise<ArrayBuffer>
): Promise<{ start: number; end: number; bytes: ArrayBuffer }[]> {
  const fits = async (a: number, b: number) => {
    const bytes = await extract(a, b);
    return bytes.byteLength <= limit ? bytes : null;
  };
  const out: { start: number; end: number; bytes: ArrayBuffer }[] = [];
  let s = 0;
  while (s < total) {
    let best = await fits(s, s);
    if (!best)
      throw new Error(
        `Page ${s + 1} is larger than the maximum file size on its own`
      );
    let lo = s;
    let hi = total;
    let step = 1;
    while (lo + 1 < hi) {
      const mid =
        hi === total ? Math.min(total - 1, lo + step) : (lo + hi) >> 1;
      const got = await fits(s, mid);
      if (got) {
        lo = mid;
        best = got;
        step *= 2;
      } else hi = mid;
    }
    out.push({ start: s, end: lo, bytes: best });
    s = lo + 1;
  }
  return out;
}

function uniqueName(name: string, used: Set<string>): string {
  let n = name;
  for (let k = 2; used.has(n.toLowerCase()); k++)
    n = name.replace(/(\.pdf)?$/i, `_${k}$1`);
  used.add(n.toLowerCase());
  return n;
}

/** The outline as BentoPDF's split reads it: each item's title, page and
 *  depth (links and actions without a page are left out) */
export async function bookmarkEntries(
  bytes: ArrayBuffer
): Promise<BookmarkEntry[]> {
  const { readOutline } = await import('./bookmark-outline');
  const { tree } = await readOutline(bytes);
  const out: BookmarkEntry[] = [];
  type Node = (typeof tree)[number];
  const walk = (list: Node[], level: number) => {
    for (const b of list) {
      if (!b.action && b.page >= 1)
        out.push({ text: b.title, page: b.page, level });
      walk(b.children, level + 1);
    }
  };
  walk(tree, 0);
  return out;
}

/** Several files in one ZIP (for Save as…) */
export async function zipFiles(
  files: { name: string; data: ArrayBuffer | Uint8Array }[]
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.data);
  return zip.generateAsync({ type: 'blob' });
}
