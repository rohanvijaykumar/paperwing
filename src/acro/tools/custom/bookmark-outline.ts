/**
 * Edit bookmarks: the outline, read from and written into the open document
 * with pdf-lib. Ported from BentoPDF's logic/bookmark-pdf.ts, whose
 * functions are private to its page (and the module has side effects on
 * import): extractExistingBookmarks, the #download-btn outline writer
 * (createOutlineItems), parseCSV, cleanImportedTree and the CSV / JSON
 * exports. Its formats are kept: CSV "title,page,level", JSON the tree of
 * { id, title, page, children, color, style, destX, destY, zoom }.
 *
 * Fixed on the way (review/tool-audit/PLACEMENT.md, Edit bookmarks):
 * - "Fit page" zoom is written as /Fit (BentoPDF wrote null, = Inherit);
 * - any outline colour is kept (BentoPDF kept only near-pure named ones),
 *   as a name when it is one, else as #rrggbb;
 * - every destination type is read with its own coordinates (FitH's top is
 *   y, not x), and written back as it was while it isn't changed;
 * - URI, named and JavaScript items stay links / actions (BentoPDF made
 *   them page-1 bookmarks);
 * - XYZ zoom 0 means "keep the zoom" (BentoPDF showed it as Fit page);
 * - CSV files with Windows line endings (and a BOM) import;
 * - JSON nodes without id or children, or with a bad colour, are mended;
 * - the open / closed state of each item is kept (/Count's sign);
 * - Producer and ModDate are left alone (updateMetadata: false);
 * - the old outline's items are removed, not left behind in the file.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
  type PDFObject,
} from 'pdf-lib';
import {
  PDF_COLOR_MAP,
  type BookmarkNode,
  type BookmarkStyle,
} from '../../../js/types/bookmark-pdf-type';

/** What an item does besides going to a page */
export type OutlineAction =
  | { type: 'uri'; uri: string }
  | { type: 'named'; name: string }
  | { type: 'js'; js: string };

/** BentoPDF's bookmark, with what Paperwing keeps besides */
export interface Bookmark extends BookmarkNode {
  children: Bookmark[];
  /** Shown open (its children listed); false: collapsed */
  open?: boolean;
  /** A link or action instead of a destination */
  action?: OutlineAction;
  /** A destination other than XYZ, as read, until it's changed */
  fit?: { type: string; args: (number | null)[] };
}

/** A page's crop box, in PDF points */
export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const NAMED_COLORS = ['red', 'blue', 'green', 'yellow', 'purple'];

let lastId = 0;
export function newId(): number {
  return ++lastId;
}

/** BentoPDF's cleanTitle: control characters out, trimmed */
export function cleanTitle(title: unknown): string {
  return typeof title === 'string'
    ? title.replace(/[\x00-\x1F\x7F-\x9F]/g, '').trim()
    : '';
}

export function makeBookmark(title: string, page: number): Bookmark {
  return {
    id: newId(),
    title: cleanTitle(title),
    page,
    children: [],
    color: null,
    style: null,
    destX: null,
    destY: null,
    zoom: null,
    open: true,
  };
}

/** Has a spot to go to (BentoPDF's "custom destination") */
export function hasSpot(b: Bookmark): boolean {
  return b.destX !== null || b.destY !== null || b.zoom !== null;
}

export function walk(
  tree: Bookmark[],
  fn: (b: Bookmark, parent: Bookmark | null, depth: number) => void,
  parent: Bookmark | null = null,
  depth = 0
): void {
  for (const b of tree) {
    fn(b, parent, depth);
    walk(b.children, fn, b, depth + 1);
  }
}

export function countAll(tree: Bookmark[]): number {
  let n = 0;
  walk(tree, () => n++);
  return n;
}

export function cloneTree(tree: Bookmark[]): Bookmark[] {
  return tree.map((b) => ({
    ...b,
    action: b.action && { ...b.action },
    fit: b.fit && { type: b.fit.type, args: [...b.fit.args] },
    children: cloneTree(b.children),
  }));
}

/* Reading ---------------------------------------------------------------- */

const N = (name: string) => PDFName.of(name);

function text(obj: PDFObject | undefined): string | null {
  if (obj instanceof PDFString || obj instanceof PDFHexString)
    return obj.decodeText();
  if (obj instanceof PDFName) return obj.decodeText();
  return null;
}

function num(obj: PDFObject | undefined): number | null {
  return obj instanceof PDFNumber ? obj.asNumber() : null;
}

function refKey(ref: PDFRef): string {
  return `${ref.objectNumber} ${ref.generationNumber}`;
}

/** The entries of a name tree (/Dests, /EmbeddedFiles), in order */
function nameTree(
  doc: PDFDocument,
  node: PDFDict | undefined,
  out: [string, PDFObject][] = [],
  seen = new Set<PDFDict>()
): [string, PDFObject][] {
  if (!node || seen.has(node)) return out;
  seen.add(node);
  const names = node.lookup(N('Names'));
  if (names instanceof PDFArray)
    for (let i = 0; i + 1 < names.size(); i += 2) {
      const key = text(names.lookup(i));
      if (key !== null) out.push([key, names.get(i + 1)]);
    }
  const kids = node.lookup(N('Kids'));
  if (kids instanceof PDFArray)
    for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i);
      if (kid instanceof PDFDict) nameTree(doc, kid, out, seen);
    }
  return out;
}

/** A named destination's array (or dict holding /D) */
function namedDest(doc: PDFDocument, name: string): PDFObject | undefined {
  const old = doc.catalog.lookup(N('Dests'));
  if (old instanceof PDFDict) {
    const v = old.lookup(N(name));
    if (v) return v;
  }
  const names = doc.catalog.lookup(N('Names'));
  const dests = names instanceof PDFDict ? names.lookup(N('Dests')) : null;
  if (dests instanceof PDFDict) {
    const hit = nameTree(doc, dests).find(([k]) => k === name);
    if (hit) return doc.context.lookup(hit[1]);
  }
  return undefined;
}

function streamText(obj: PDFObject | undefined): string | null {
  if (obj instanceof PDFRawStream) {
    try {
      return new TextDecoder().decode(decodePDFRawStream(obj).decode());
    } catch {
      return null;
    }
  }
  return text(obj);
}

/** One of BentoPDF's named colours when it's exactly that, else #rrggbb
 *  (BentoPDF kept only colours near a named one, and changed them to it) */
function colorOf(c: PDFObject | undefined): string | null {
  if (!(c instanceof PDFArray) || c.size() < 3) return null;
  const [r, g, b] = [0, 1, 2].map((i) => num(c.lookup(i)) ?? 0);
  const named = NAMED_COLORS.find((name) =>
    PDF_COLOR_MAP[name].every((v, i) => Math.abs(v - [r, g, b][i]) < 0.004)
  );
  if (named) return named;
  // (black is no colour: the default)
  if (r === 0 && g === 0 && b === 0) return null;
  const hex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function readTree(doc: PDFDocument): Bookmark[] {
  const outlines = doc.catalog.lookup(N('Outlines'));
  if (!(outlines instanceof PDFDict)) return [];
  const pageIndex = new Map(
    doc.getPages().map((p, i) => [refKey(p.ref), i] as const)
  );
  const seen = new Set<PDFDict>();

  const item = (dict: PDFDict): Bookmark => {
    const b = makeBookmark(text(dict.lookup(N('Title'))) ?? '', 1);
    b.color = colorOf(dict.lookup(N('C')));
    const flags = num(dict.lookup(N('F'))) ?? 0;
    const italic = (flags & 1) !== 0;
    const bold = (flags & 2) !== 0;
    b.style = (
      bold && italic ? 'bold-italic' : bold ? 'bold' : italic ? 'italic' : null
    ) as BookmarkStyle;

    let dest: PDFObject | undefined = dict.lookup(N('Dest'));
    const action = dict.lookup(N('A'));
    if (!dest && action instanceof PDFDict) {
      const s = text(action.lookup(N('S')));
      if (s === 'GoTo') dest = action.lookup(N('D'));
      else if (s === 'URI') {
        const uri = text(action.lookup(N('URI')));
        if (uri !== null) b.action = { type: 'uri', uri };
      } else if (s === 'Named') {
        const name = text(action.lookup(N('N')));
        if (name !== null) b.action = { type: 'named', name };
      } else if (s === 'JavaScript') {
        const js = streamText(action.lookup(N('JS')));
        if (js !== null) b.action = { type: 'js', js };
      }
    }
    if (dest instanceof PDFName || dest instanceof PDFString)
      dest = namedDest(doc, text(dest) ?? '');
    else if (dest instanceof PDFHexString)
      dest = namedDest(doc, dest.decodeText());
    if (dest instanceof PDFDict) dest = dest.lookup(N('D'));
    if (dest instanceof PDFArray && dest.size() >= 2) {
      const arr = dest;
      const target = arr.get(0);
      const index =
        target instanceof PDFRef
          ? pageIndex.get(refKey(target))
          : (num(target) ?? undefined);
      if (index !== undefined) b.page = index + 1;
      const type = text(arr.lookup(1)) ?? 'XYZ';
      const arg = (i: number) => (i < arr.size() ? num(arr.lookup(i)) : null);
      if (type === 'XYZ') {
        b.destX = arg(2);
        b.destY = arg(3);
        const z = arg(4);
        // (0 or none: keep the zoom, = Inherit)
        b.zoom = z ? String(Math.round(z * 100)) : null;
      } else if (type === 'Fit' || type === 'FitB') {
        b.zoom = '0';
        if (type === 'FitB') b.fit = { type, args: [] };
      } else if (type === 'FitH' || type === 'FitBH') {
        b.destY = arg(2);
        b.fit = { type, args: [arg(2)] };
      } else if (type === 'FitV' || type === 'FitBV') {
        b.destX = arg(2);
        b.fit = { type, args: [arg(2)] };
      } else if (type === 'FitR') {
        b.destX = arg(2);
        b.destY = arg(5);
        b.fit = { type, args: [arg(2), arg(3), arg(4), arg(5)] };
      }
    }
    const count = num(dict.lookup(N('Count')));
    b.children = list(dict.get(N('First')));
    b.open = b.children.length ? (count ?? 0) > 0 : true;
    return b;
  };

  const list = (first: PDFObject | undefined): Bookmark[] => {
    const out: Bookmark[] = [];
    let next = first;
    while (next) {
      const dict = doc.context.lookup(next);
      if (!(dict instanceof PDFDict) || seen.has(dict)) break;
      seen.add(dict);
      out.push(item(dict));
      next = dict.get(N('Next'));
    }
    return out;
  };

  return list(outlines.get(N('First')));
}

function boxesOf(doc: PDFDocument): PageBox[] {
  return doc.getPages().map((p) => {
    const b = p.getCropBox();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
}

/** The document's bookmarks, and its pages' crop boxes (for spots) */
export async function readOutline(
  bytes: ArrayBuffer
): Promise<{ tree: Bookmark[]; boxes: PageBox[] }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return { tree: readTree(doc), boxes: boxesOf(doc) };
}

/* Writing ---------------------------------------------------------------- */

/** helpers.ts's hexToRgb, also for #rgb (BentoPDF's made those black) */
function hexToRgb(hex: string): [number, number, number] | null {
  let h = hex.replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join('');
  if (/^[0-9a-f]{8}$/i.test(h)) h = h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
}

/** A byte string (URIs are ASCII) */
function byteString(s: string): PDFHexString {
  return PDFHexString.of(
    [...s]
      .map((c) => (c.charCodeAt(0) & 0xff).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Removes the old outline's items from the file (they'd stay behind) */
function dropOutline(doc: PDFDocument) {
  const root = doc.catalog.get(N('Outlines'));
  const seen = new Set<string>();
  const drop = (ref: PDFObject | undefined) => {
    let next = ref;
    while (next instanceof PDFRef && !seen.has(refKey(next))) {
      seen.add(refKey(next));
      const dict = doc.context.lookup(next);
      if (!(dict instanceof PDFDict)) break;
      drop(dict.get(N('First')));
      doc.context.delete(next);
      next = dict.get(N('Next'));
    }
  };
  if (root instanceof PDFRef) {
    const dict = doc.context.lookup(root);
    if (dict instanceof PDFDict) drop(dict.get(N('First')));
    doc.context.delete(root);
  } else if (root instanceof PDFDict) drop(root.get(N('First')));
  doc.catalog.delete(N('Outlines'));
}

/** Visible items under these (an item's /Count, when it's open) */
function visible(nodes: Bookmark[]): number {
  return nodes.reduce(
    (n, b) =>
      n + 1 + (b.children.length && b.open !== false ? visible(b.children) : 0),
    0
  );
}

/** Writes the tree as the document's outline (BentoPDF's writer) */
export function setOutline(doc: PDFDocument, tree: Bookmark[]): void {
  dropOutline(doc);
  if (!tree.length) return;
  const pages = doc.getPages();
  const ctx = doc.context;
  const outlinesDict = ctx.obj({});
  const outlinesRef = ctx.register(outlinesDict);

  const items = (
    nodes: Bookmark[],
    parentRef: PDFRef
  ): { ref: PDFRef; dict: PDFDict }[] => {
    const out: { ref: PDFRef; dict: PDFDict }[] = [];
    nodes.forEach((node, i) => {
      const dict = ctx.obj({});
      const ref = ctx.register(dict);
      dict.set(N('Title'), PDFHexString.fromText(node.title));
      dict.set(N('Parent'), parentRef);

      const pageIndex = Math.max(0, Math.min(node.page - 1, pages.length - 1));
      const pageRef = pages[pageIndex].ref;
      const n = (v: number | null) => (v === null ? PDFNull : PDFNumber.of(v));
      if (node.action) {
        const a = node.action;
        dict.set(
          N('A'),
          a.type === 'uri'
            ? ctx.obj({ S: 'URI', URI: byteString(a.uri) })
            : a.type === 'named'
              ? ctx.obj({ S: 'Named', N: N(a.name) })
              : ctx.obj({ S: 'JavaScript', JS: PDFHexString.fromText(a.js) })
        );
      } else {
        let dest: PDFObject[];
        if (node.fit)
          dest = [pageRef, N(node.fit.type), ...node.fit.args.map(n)];
        else if (node.zoom === '0') dest = [pageRef, N('Fit')];
        else {
          const zoom =
            node.zoom !== null && node.zoom !== ''
              ? PDFNumber.of(parseFloat(node.zoom) / 100)
              : PDFNull;
          dest = [pageRef, N('XYZ'), n(node.destX), n(node.destY), zoom];
        }
        dict.set(N('Dest'), ctx.obj(dest));
      }

      if (node.color) {
        const c = String(node.color);
        const rgb = c.startsWith('#') ? hexToRgb(c) : PDF_COLOR_MAP[c];
        if (rgb) dict.set(N('C'), ctx.obj(rgb));
      }
      const flags =
        node.style === 'italic'
          ? 1
          : node.style === 'bold'
            ? 2
            : node.style === 'bold-italic'
              ? 3
              : 0;
      if (flags) dict.set(N('F'), PDFNumber.of(flags));

      if (node.children.length) {
        const kids = items(node.children, ref);
        dict.set(N('First'), kids[0].ref);
        dict.set(N('Last'), kids[kids.length - 1].ref);
        const count = visible(node.children);
        dict.set(
          N('Count'),
          PDFNumber.of(node.open === false ? -count : count)
        );
      }
      if (i > 0) {
        dict.set(N('Prev'), out[i - 1].ref);
        out[i - 1].dict.set(N('Next'), ref);
      }
      out.push({ ref, dict });
    });
    return out;
  };

  const top = items(tree, outlinesRef);
  outlinesDict.set(N('Type'), N('Outlines'));
  outlinesDict.set(N('First'), top[0].ref);
  outlinesDict.set(N('Last'), top[top.length - 1].ref);
  outlinesDict.set(N('Count'), PDFNumber.of(visible(tree)));
  doc.catalog.set(N('Outlines'), outlinesRef);
}

/** The document with these bookmarks */
export async function writeOutline(
  bytes: ArrayBuffer,
  tree: Bookmark[]
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  setOutline(doc, tree);
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/* Import and export ------------------------------------------------------ */

function flatten(
  nodes: Bookmark[],
  level = 0,
  out: { b: Bookmark; level: number }[] = []
) {
  for (const b of nodes) {
    out.push({ b, level });
    flatten(b.children, level + 1, out);
  }
  return out;
}

/** BentoPDF's CSV: title,page,level (title quoted, formulas defused) */
export function toCSV(tree: Bookmark[]): string {
  return (
    'title,page,level\n' +
    flatten(tree)
      .map(({ b, level }) => {
        const first = b.title.charAt(0);
        const t =
          /[=+\-@]/.test(first) || first === '\t' || first === '\r'
            ? `'${b.title}`
            : b.title;
        return `"${t.replace(/"/g, '""')}",${b.page},${level}`;
      })
      .join('\n')
  );
}

/** BentoPDF's parseCSV, reading Windows line endings too (it read none) */
export function parseCSV(text: string): Bookmark[] {
  const lines = text
    .replace(/^﻿/, '')
    .trim()
    .split(/\r?\n|\r/)
    .slice(1);
  const bookmarks: Bookmark[] = [];
  const stack: { children: Bookmark[]; level: number }[] = [
    { children: bookmarks, level: -1 },
  ];
  for (const raw of lines) {
    const line = raw.trim();
    const match =
      line.match(/^"(.+)",(\d+),(\d+)$/) || line.match(/^([^,]+),(\d+),(\d+)$/);
    if (!match) continue;
    const [, title, page, level] = match;
    const b = makeBookmark(title.replace(/""/g, '"'), parseInt(page, 10));
    const lvl = parseInt(level, 10);
    while (stack[stack.length - 1].level >= lvl) stack.pop();
    stack[stack.length - 1].children.push(b);
    stack.push({ children: b.children, level: lvl });
  }
  return bookmarks;
}

/** BentoPDF's JSON export: the tree, in its own keys */
export function toJSON(tree: Bookmark[]): string {
  const plain = (nodes: Bookmark[]): BookmarkNode[] =>
    nodes.map((b) => ({
      id: b.id,
      title: b.title,
      page: b.page,
      children: plain(b.children),
      color: b.color,
      style: b.style,
      destX: b.destX,
      destY: b.destY,
      zoom: b.zoom,
    }));
  return JSON.stringify(plain(tree), null, 2);
}

/**
 * BentoPDF's JSON import, cleaned as its cleanImportedTree does, and
 * mended where it broke: nodes without id or children, or not objects.
 * Null when it isn't a bookmarks file.
 */
export function parseJSON(text: string): Bookmark[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const styles = ['bold', 'italic', 'bold-italic'];
  const finite = (v: unknown) =>
    v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))
      ? Number(v)
      : null;
  const clean = (nodes: unknown[]): Bookmark[] =>
    nodes
      .filter((n): n is Record<string, unknown> => !!n && typeof n === 'object')
      .map((n) => {
        const page = Number(n.page);
        const b = makeBookmark(
          cleanTitle(n.title),
          Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
        );
        const color = typeof n.color === 'string' ? n.color : null;
        b.color =
          color && color.startsWith('#')
            ? /^#[0-9a-fA-F]{3,8}$/.test(color)
              ? color
              : null
            : color && NAMED_COLORS.includes(color)
              ? color
              : null;
        b.style = (
          styles.includes(n.style as string) ? n.style : null
        ) as BookmarkStyle;
        b.destX = finite(n.destX);
        b.destY = finite(n.destY);
        b.zoom =
          n.zoom != null && /^-?\d*\.?\d+$/.test(String(n.zoom))
            ? String(n.zoom)
            : null;
        b.children = Array.isArray(n.children) ? clean(n.children) : [];
        return b;
      });
  return clean(data);
}
