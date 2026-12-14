/**
 * Page labels for pages copied into a new document (Extract, Split and
 * the like): each page keeps the label it had, so pages "iii" and "A-2"
 * of a book are still "iii" and "A-2" on their own. A document without
 * page labels gives none (its copies are numbered 1, 2, 3 as usual).
 *
 * Kept apart from page-structure.ts (which keeps labels right when a
 * document's own pages change) so that BentoPDF's Extract pages can use it
 * without loading the rest.
 */
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';
import type { Slot } from './page-structure';

const N = PDFName.of;

/** A page's label: its numbering style (D, R, r, A, a; '' for none), its
 *  prefix and its number */
export interface PageLabel {
  style: string;
  prefix: string;
  num: number;
}

const textOf = (o: PDFObject | undefined) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';

interface Range {
  at: number;
  style: string;
  prefix: string;
  start: number;
}

/** The document's label ranges in page order (null: it has none) */
function labelRanges(doc: PDFDocument): Range[] | null {
  const root = doc.catalog.lookup(N('PageLabels'));
  if (!(root instanceof PDFDict)) return null;
  const out: Range[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict) => {
    if (seen.has(node)) return;
    seen.add(node);
    const pairs = node.lookup(N('Nums'));
    if (pairs instanceof PDFArray)
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const k = pairs.lookup(i);
        const d = pairs.lookup(i + 1);
        if (!(k instanceof PDFNumber) || !(d instanceof PDFDict)) continue;
        const s = d.lookup(N('S'));
        const st = d.lookup(N('St'));
        out.push({
          at: k.asNumber(),
          style: s instanceof PDFName ? s.decodeText() : '',
          prefix: textOf(d.lookup(N('P'))),
          start: st instanceof PDFNumber ? Math.max(1, st.asNumber()) : 1,
        });
      }
    const kids = node.lookup(N('Kids'));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) walk(kid);
      }
  };
  walk(root);
  return out.length ? out.sort((a, b) => a.at - b.at) : null;
}

/** The labels of these pages (0-based) of a document, null when it has no
 *  page labels. Pages before its first range are numbered 1, 2, 3. */
export function labelsOf(
  doc: PDFDocument,
  pages: number[]
): PageLabel[] | null {
  const ranges = labelRanges(doc);
  if (!ranges) return null;
  return pages.map((i) => {
    let r = -1;
    while (r + 1 < ranges.length && ranges[r + 1].at <= i) r++;
    if (r < 0) return { style: 'D', prefix: '', num: i + 1 };
    const g = ranges[r];
    return { style: g.style, prefix: g.prefix, num: g.start + i - g.at };
  });
}

/**
 * Gives a document's pages these labels, one for each page in order: a
 * page carries on the range before it when it's the next number in the
 * same style and prefix, and starts a range of its own otherwise. Labels
 * that are just 1, 2, 3… leave the document without page labels.
 */
export function setLabels(doc: PDFDocument, labels: PageLabel[]): void {
  const plain = labels.every(
    (l, i) => l.style === 'D' && !l.prefix && l.num === i + 1
  );
  if (plain || !labels.length) {
    doc.catalog.delete(N('PageLabels'));
    return;
  }
  const ctx = doc.context;
  const nums: PDFObject[] = [];
  labels.forEach((l, i) => {
    const prev = labels[i - 1];
    const carriesOn =
      prev &&
      prev.style === l.style &&
      prev.prefix === l.prefix &&
      (!l.style || l.num === prev.num + 1);
    if (carriesOn) return;
    const d = ctx.obj({}) as PDFDict;
    if (l.style) d.set(N('S'), N(l.style));
    if (l.prefix) d.set(N('P'), PDFHexString.fromText(l.prefix));
    if (l.style && l.num !== 1) d.set(N('St'), ctx.obj(l.num));
    nums.push(ctx.obj(i), d);
  });
  doc.catalog.set(N('PageLabels'), ctx.obj({ Nums: nums }));
}

/** Gives these pages (0-based) these labels; every other page keeps the
 *  label it has (Organize's Page labels, Add page labels' Prefix only) */
export function changeLabels(
  doc: PDFDocument,
  changes: Map<number, PageLabel>
): void {
  const all = doc.getPageIndices();
  const labels =
    labelsOf(doc, all) ??
    all.map((i): PageLabel => ({ style: 'D', prefix: '', num: i + 1 }));
  for (const [i, l] of changes) if (i >= 0 && i < labels.length) labels[i] = l;
  setLabels(doc, labels);
}

/**
 * A document made of `src`'s pages (BentoPDF's Delete pages, Add blank
 * page, Remove blank pages…) gets the labels the change would give them
 * in `src` itself (page-structure.ts's relabel): each range stays with its
 * pages and is numbered on from its start; new pages carry on the range
 * before them (at the very start, the first range). `slots`: where each
 * page of `doc` comes from.
 */
export function carryLabels(
  doc: PDFDocument,
  src: PDFDocument,
  slots: Slot[]
): void {
  const ranges = labelRanges(src);
  if (!ranges) return;
  const rangeOf = (i: number) => {
    let r = -1;
    while (r + 1 < ranges.length && ranges[r + 1].at <= i) r++;
    return r;
  };
  const range = slots.map((s) =>
    s === 'new' ? NaN : rangeOf('keep' in s ? s.keep : s.like)
  );
  for (let i = 1; i < range.length; i++)
    if (Number.isNaN(range[i])) range[i] = range[i - 1];
  const first = ranges[0].at === 0 ? 0 : -1;
  for (let i = range.length - 1; i >= 0; i--)
    if (Number.isNaN(range[i]))
      range[i] = i + 1 < range.length ? range[i + 1] : first;
  let num = 0;
  const labels = range.map((r, i): PageLabel => {
    const fresh = i === 0 || r !== range[i - 1];
    const g = r < 0 ? null : ranges[r];
    // (pages before the first range: 1, 2, 3)
    num = !fresh ? num + 1 : g ? g.start : 1;
    return { style: g?.style ?? 'D', prefix: g?.prefix ?? '', num };
  });
  setLabels(doc, labels);
}

/** Pages copied from `src` (0-based, in the order they're in `doc`) keep
 *  their labels in `doc`; nothing changes if `src` has no page labels */
export function keepLabels(
  doc: PDFDocument,
  src: PDFDocument,
  pages: number[]
): void {
  const labels = labelsOf(src, pages);
  if (labels) setLabels(doc, labels);
}
