/**
 * A summary of a document's comments to print, like Acrobat's Summarize
 * Comments: each comment with its type, author, date, text and replies,
 * laid out
 * - 'comments': the comments alone, as a list;
 * - 'separate': each page with numbers by its comments, then a page listing
 *   them by number;
 * - 'sheet': each page and its comments side by side on one sheet, joined
 *   by lines.
 * The comments are read from the document as it is (its annotations); the
 * pages shown are the document as it prints, its markups and note icons
 * drawn in (Viewer.printReady). The result is a PDF the print dialog lays
 * out and prints like any other (print.ts).
 */
import fontkit from '@pdf-lib/fontkit';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
  type PDFEmbeddedPage,
  type RGB,
} from 'pdf-lib';

export type SummaryLayout = 'comments' | 'separate' | 'sheet';
export type SummarySort = 'page' | 'author' | 'date' | 'type';
export type SummaryFontSize = 'small' | 'medium' | 'large';

export interface SummaryOptions {
  layout: SummaryLayout;
  /** The order of the comments ('sheet' always goes down the page, so its
   *  lines don't cross) */
  sort: SummarySort;
  fontSize: SummaryFontSize;
  /** With the pages ('separate', 'sheet'): pages with no comments too */
  emptyPages: boolean;
}

export interface SummaryReply {
  author: string;
  date: Date | null;
  text: string;
}

export interface SummaryComment {
  /** 0-based */
  page: number;
  subtype: string;
  /** What it is, in words ("Highlight", "Note") */
  type: string;
  author: string;
  date: Date | null;
  text: string;
  /** [x1, y1, x2, y2] in the page's own space */
  rect: [number, number, number, number];
  color: RGB | null;
  replies: SummaryReply[];
}

/** What each kind of comment is called */
const TYPES: Record<string, string> = {
  Text: 'Note',
  FreeText: 'Text box',
  Highlight: 'Highlight',
  Underline: 'Underline',
  StrikeOut: 'Strikethrough',
  Squiggly: 'Squiggly underline',
  Square: 'Rectangle',
  Circle: 'Oval',
  Line: 'Line',
  Polygon: 'Polygon',
  PolyLine: 'Connected lines',
  Ink: 'Drawing',
  Stamp: 'Stamp',
  Caret: 'Inserted text',
  FileAttachment: 'Attached file',
  Sound: 'Sound',
  Redact: 'Redaction',
};

const HIDDEN = 2;

const textOf = (v: unknown): string =>
  v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '';

const ENTITIES: Record<string, string> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  amp: '&',
};

/** The words of a comment's rich text (/RC, XHTML): line breaks kept,
 *  markup dropped, entities read in one pass (the summary draws them as
 *  text in a PDF, never as markup) */
export function richTextWords(rc: string): string {
  let text = rc.replace(/<br\s*\/?>|<\/p>/gi, '\n');
  // (until none is left: removing one can join the pieces of another)
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replace(/<[^<>]*>/g, '');
  }
  return text
    .replace(/[<>]/g, '')
    .replace(
      /&(lt|gt|quot|apos|#39|amp);/g,
      (_, name: string) => ENTITIES[name]
    )
    .trim();
}

/** A PDF date ("D:20261208214700+05'30'") as a Date */
export function pdfDate(s: string): Date | null {
  const m =
    /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([Zz+-])(\d{2})?'?(\d{2})?'?)?/.exec(
      s.trim()
    );
  if (!m) return null;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', se = '00'] = m;
  const utc = Date.UTC(+y!, +mo - 1, +d, +h, +mi, +se);
  if (Number.isNaN(utc)) return null;
  if (!m[7]) return new Date(utc); // (no zone given: taken as UTC)
  const off =
    m[7] === '+' || m[7] === '-'
      ? (m[7] === '-' ? -1 : 1) * ((+(m[8] ?? 0) * 60 + +(m[9] ?? 0)) * 60000)
      : 0;
  return new Date(utc - off);
}

const colorOf = (dict: PDFDict): RGB | null => {
  const c = dict.lookupMaybe(PDFName.of('C'), PDFArray);
  const n = c
    ?.asArray()
    .map((x) => (x instanceof PDFNumber ? x.asNumber() : 0));
  if (!n?.length) return null;
  if (n.length === 1) return rgb(n[0]!, n[0]!, n[0]!);
  if (n.length === 3) return rgb(n[0]!, n[1]!, n[2]!);
  if (n.length === 4) {
    const [c0, m, y, k] = n as [number, number, number, number];
    return rgb((1 - c0) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
  }
  return null;
};

/** The comments on the document's pages, replies with what they reply to,
 *  in page order (top to bottom) */
export function readComments(doc: PDFDocument): SummaryComment[] {
  const N = (k: string) => PDFName.of(k);
  interface Raw {
    ref: PDFRef | null;
    dict: PDFDict;
    page: number;
  }
  const raws: Raw[] = [];
  doc.getPages().forEach((page, i) => {
    const annots = page.node.lookupMaybe(N('Annots'), PDFArray);
    for (const item of annots?.asArray() ?? []) {
      const dict = doc.context.lookupMaybe(item, PDFDict);
      if (dict)
        raws.push({ ref: item instanceof PDFRef ? item : null, dict, page: i });
    }
  });
  const byRef = new Map<string, Raw>();
  for (const r of raws) if (r.ref) byRef.set(r.ref.toString(), r);

  const subtypeOf = (d: PDFDict) => d.get(N('Subtype'))?.toString().slice(1);
  const parentOf = (d: PDFDict): Raw | undefined => {
    const irt = d.get(N('IRT'));
    return irt instanceof PDFRef ? byRef.get(irt.toString()) : undefined;
  };
  const isGroupMember = (d: PDFDict) =>
    d.get(N('RT'))?.toString() === '/Group' && !!parentOf(d);
  const hidden = (d: PDFDict) => {
    const f = d.lookupMaybe(N('F'), PDFNumber)?.asNumber() ?? 0;
    return (f & HIDDEN) !== 0;
  };
  const text = (d: PDFDict) => {
    const contents = textOf(d.lookup(N('Contents')));
    if (contents) return contents;
    // (rich text only: its words)
    return richTextWords(textOf(d.lookup(N('RC'))));
  };
  const dateOf = (d: PDFDict) =>
    pdfDate(textOf(d.lookup(N('M')))) ??
    pdfDate(textOf(d.lookup(N('CreationDate'))));

  const comments = new Map<Raw, SummaryComment>();
  for (const r of raws) {
    const subtype = subtypeOf(r.dict);
    if (!subtype || !(subtype in TYPES) || hidden(r.dict)) continue;
    if (isGroupMember(r.dict) || parentOf(r.dict)) continue;
    const rect = r.dict
      .lookupMaybe(N('Rect'), PDFArray)
      ?.asArray()
      .map((x) => (x instanceof PDFNumber ? x.asNumber() : 0));
    const [a = 0, b = 0, c = 0, d = 0] = rect ?? [];
    comments.set(r, {
      page: r.page,
      subtype,
      type: TYPES[subtype]!,
      author: textOf(r.dict.lookup(N('T'))).trim(),
      date: dateOf(r.dict),
      text: text(r.dict),
      rect: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)],
      color: colorOf(r.dict),
      replies: [],
    });
  }
  // Replies, to the comment their thread starts from (a reply to a reply
  // included), oldest first
  for (const r of raws) {
    if (hidden(r.dict) || isGroupMember(r.dict)) continue;
    let up = parentOf(r.dict);
    if (!up) continue;
    for (let i = 0; i < 64 && up && !comments.has(up); i++)
      up = parentOf(up.dict);
    const to = up && comments.get(up);
    if (!to) continue;
    to.replies.push({
      author: textOf(r.dict.lookup(N('T'))).trim(),
      date: dateOf(r.dict),
      text: text(r.dict),
    });
  }
  const list = [...comments.values()];
  for (const c of list)
    c.replies.sort(
      (x, y) => (x.date?.getTime() ?? 0) - (y.date?.getTime() ?? 0)
    );
  return sortComments(list, 'page');
}

/** Top of the page first, then left to right */
const byPosition = (a: SummaryComment, b: SummaryComment) =>
  a.page - b.page || b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0];

export function sortComments(
  list: SummaryComment[],
  sort: SummarySort
): SummaryComment[] {
  const out = [...list];
  const time = (c: SummaryComment) => c.date?.getTime() ?? Infinity;
  if (sort === 'page') out.sort(byPosition);
  else if (sort === 'author')
    out.sort(
      (a, b) =>
        a.author.localeCompare(b.author, undefined, { sensitivity: 'base' }) ||
        byPosition(a, b)
    );
  else if (sort === 'date')
    out.sort((a, b) => time(a) - time(b) || byPosition(a, b));
  else out.sort((a, b) => a.type.localeCompare(b.type) || byPosition(a, b));
  return out;
}

/* Drawing ---------------------------------------------------------------- */

const SIZES: Record<SummaryFontSize, number> = {
  small: 8,
  medium: 10,
  large: 12,
};
const MARGIN = 40;
const INK = rgb(0.12, 0.12, 0.14);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.82, 0.82, 0.85);
const ACCENT = rgb(0.231, 0.388, 0.984);
const WHITE = rgb(1, 1, 1);

export interface SummaryFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

export interface SummaryInput {
  /** The document as it is, its comments read from it */
  original: Uint8Array | ArrayBuffer;
  /** The document as it prints, with its markups and note icons; the
   *  pages shown ('separate', 'sheet'). Defaults to `original` */
  printed?: Uint8Array | ArrayBuffer;
  /** Its name, in the title and footers */
  name: string;
  /** The pages summarized, 1-based, in order (all when left out) */
  pages?: number[];
  /** Paper, portrait, in points */
  paper: { width: number; height: number };
  fonts: SummaryFonts;
  /** Dates as words (the reader's own way by default) */
  formatDate?: (d: Date) => string;
}

export interface Summary {
  pdf: Uint8Array;
  /** Comments summarized */
  count: number;
}

const defaultFormat = (d: Date) =>
  d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The summary; `count` 0 (and no pages) when there's nothing to summarize */
export async function summarizeComments(
  input: SummaryInput,
  options: SummaryOptions
): Promise<Summary> {
  const load = (b: Uint8Array | ArrayBuffer) =>
    PDFDocument.load(b, { updateMetadata: false, ignoreEncryption: true });
  const original = await load(input.original);
  const total = original.getPageCount();
  const pages = [
    ...new Set(
      (input.pages ?? Array.from({ length: total }, (_, i) => i + 1)).filter(
        (n) => n >= 1 && n <= total
      )
    ),
  ];
  const chosen = new Set(pages.map((n) => n - 1));
  const all = readComments(original).filter((c) => chosen.has(c.page));
  if (!all.length) return { pdf: new Uint8Array(), count: 0 };

  const out = await PDFDocument.create({ updateMetadata: false });
  out.registerFontkit(fontkit);
  const regular = await out.embedFont(new Uint8Array(input.fonts.regular), {
    subset: true,
  });
  const bold = await out.embedFont(new Uint8Array(input.fonts.bold), {
    subset: true,
  });
  out.setTitle(`Summary of comments on ${input.name}`);
  const size = SIZES[options.fontSize];
  const fmt = input.formatDate ?? defaultFormat;
  const w = new Writer(out, regular, bold, size, input.paper, fmt);

  if (options.layout === 'comments') {
    w.listAll(sortComments(all, options.sort), options.sort, input.name);
  } else {
    const printed = input.printed ? await load(input.printed) : original;
    const shown = pages.filter(
      (n) => options.emptyPages || all.some((c) => c.page === n - 1)
    );
    const embedded = await embed(out, printed, shown);
    let number = 0;
    for (const n of shown) {
      const on = all.filter((c) => c.page === n - 1);
      const src = printed.getPage(n - 1);
      if (options.layout === 'separate') {
        const sorted = sortComments(on, options.sort);
        const numbered = sorted.map((c) => ({ c, n: ++number }));
        w.pageWithNumbers(src, embedded.get(n)!, numbered);
        if (numbered.length) w.listPage(n, numbered);
      } else {
        w.sheets(src, embedded.get(n)!, sortComments(on, 'page'));
      }
    }
  }
  w.footers(input.name);
  return { pdf: await out.save(), count: all.length };
}

/** The pages, embedded as they print (their crop box) */
async function embed(out: PDFDocument, src: PDFDocument, pages: number[]) {
  for (const n of pages) {
    const node = src.getPage(n - 1).node;
    // (a page with no content at all can't be embedded)
    if (!node.Contents())
      node.set(
        PDFName.of('Contents'),
        src.context.register(src.context.stream(''))
      );
  }
  const list = await out.embedPages(
    pages.map((n) => src.getPage(n - 1)),
    pages.map((n) => {
      const b = src.getPage(n - 1).getCropBox();
      return {
        left: b.x,
        bottom: b.y,
        right: b.x + b.width,
        top: b.y + b.height,
      };
    })
  );
  return new Map(list.map((e, i) => [pages[i]!, e]));
}

interface Placed {
  /** Where the page's (0,0) shown corner is and its scale; `to` maps a
   *  point in the page's own space onto the sheet */
  to(x: number, y: number): [number, number];
  box: { x: number; y: number; width: number; height: number };
}

/** Draws `page` fitted into `room`, top-aligned and centred across, as it
 *  shows (its rotation applied) */
function placePage(
  sheet: PDFPage,
  page: PDFPage,
  xo: PDFEmbeddedPage,
  room: { x: number; y: number; width: number; height: number }
): Placed {
  const crop = page.getCropBox();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const turned = r === 90 || r === 270;
  const w = turned ? crop.height : crop.width;
  const h = turned ? crop.width : crop.height;
  const scale = Math.min(room.width / w, room.height / h);
  const sw = w * scale;
  const sh = h * scale;
  const x = room.x + (room.width - sw) / 2;
  const y = room.y + room.height - sh;
  const at =
    r === 90
      ? { x, y: y + sh }
      : r === 180
        ? { x: x + sw, y: y + sh }
        : r === 270
          ? { x: x + sw, y }
          : { x, y };
  sheet.drawPage(xo, {
    ...at,
    xScale: scale,
    yScale: scale,
    rotate: degrees(-r),
  });
  sheet.drawRectangle({
    x,
    y,
    width: sw,
    height: sh,
    borderColor: RULE,
    borderWidth: 0.75,
  });
  const W = crop.width;
  const H = crop.height;
  return {
    box: { x, y, width: sw, height: sh },
    to(px, py) {
      const u = px - crop.x;
      const v = py - crop.y;
      // The page turned clockwise by its rotation
      const [sx, sy] =
        r === 90
          ? [v, W - u]
          : r === 180
            ? [W - u, H - v]
            : r === 270
              ? [H - v, u]
              : [u, v];
      return [x + sx * scale, y + sy * scale];
    },
  };
}

/** Where a comment points: the middle of its right side, as the page shows */
function anchor(p: Placed, c: SummaryComment): [number, number] {
  const [x1, y1, x2, y2] = c.rect;
  const pts = [p.to(x1, y1), p.to(x1, y2), p.to(x2, y1), p.to(x2, y2)];
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const b = p.box;
  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(Math.max(v, lo), hi);
  return [
    clamp(Math.max(...xs), b.x, b.x + b.width),
    clamp((Math.min(...ys) + Math.max(...ys)) / 2, b.y, b.y + b.height),
  ];
}

interface Line {
  text: string;
  font: PDFFont;
  size: number;
  color: RGB;
  indent: number;
  /** Space above it */
  gap: number;
}

class Writer {
  page!: PDFPage;
  y = 0;
  private readonly chars: Set<number>;

  constructor(
    readonly doc: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    readonly size: number,
    readonly paper: { width: number; height: number },
    readonly fmt: (d: Date) => string
  ) {
    this.chars = new Set(regular.getCharacterSet());
  }

  get lineHeight() {
    return this.size * 1.35;
  }

  /** `text` as the fonts can draw it (what they lack becomes "?") */
  clean(text: string) {
    let out = '';
    for (const ch of text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ')) {
      const cp = ch.codePointAt(0)!;
      out += ch === '\n' || this.chars.has(cp) ? ch : '?';
    }
    return out;
  }

  /** `text` in lines no wider than `width` */
  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = [];
    for (const para of this.clean(text).split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        if (!word) continue;
        const next = line + word;
        if (font.widthOfTextAtSize(next, size) <= width) {
          line = next;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = /^\s+$/.test(word) ? '' : word;
        // A word longer than the line: broken where it must be
        while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
          let cut = line.length - 1;
          while (
            cut > 1 &&
            font.widthOfTextAtSize(line.slice(0, cut), size) > width
          )
            cut--;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  /** The lines of one comment: what it is, who and when, its text and
   *  replies */
  entry(c: SummaryComment, width: number, withPage: boolean): Line[] {
    const s = this.size;
    const out: Line[] = [];
    const add = (
      text: string,
      font: PDFFont,
      size: number,
      color: RGB,
      indent = 0,
      gap = 0
    ) => {
      this.wrap(text, font, size, width - indent).forEach((t, i) =>
        out.push({ text: t, font, size, color, indent, gap: i ? 0 : gap })
      );
    };
    add(c.type, this.bold, s, INK);
    const meta = [
      c.author || 'Unknown author',
      c.date ? this.fmt(c.date) : '',
      withPage ? `Page ${c.page + 1}` : '',
    ].filter(Boolean);
    add(meta.join('  ·  '), this.regular, s - 1, MUTED);
    if (c.text.trim()) add(c.text.trim(), this.regular, s, INK, 0, s * 0.3);
    for (const r of c.replies) {
      const who = [r.author || 'Unknown author', r.date ? this.fmt(r.date) : '']
        .filter(Boolean)
        .join('  ·  ');
      add(`Reply from ${who}`, this.regular, s - 1, MUTED, s * 1.4, s * 0.5);
      if (r.text.trim()) add(r.text.trim(), this.regular, s, INK, s * 1.4);
    }
    return out;
  }

  /** Height of `lines` drawn */
  heightOf(lines: Line[]) {
    return lines.reduce((h, l) => h + l.gap + l.size * 1.35, 0);
  }

  newPage(landscape = false) {
    const { width, height } = this.paper;
    this.page = this.doc.addPage(landscape ? [height, width] : [width, height]);
    this.y = this.page.getHeight() - MARGIN;
    return this.page;
  }

  /** Room left above the footer */
  get bottom() {
    return MARGIN + this.size * 1.6;
  }

  drawLine(l: Line, x: number) {
    this.y -= l.gap + l.size * 1.35;
    this.page.drawText(l.text, {
      x: x + l.indent,
      y: this.y + l.size * 0.3,
      font: l.font,
      size: l.size,
      color: l.color,
    });
  }

  /** A numbered disc, centred on (x, y) */
  marker(page: PDFPage, n: number, x: number, y: number) {
    const s = Math.max(this.size - 1, 7);
    const label = String(n);
    const tw = this.bold.widthOfTextAtSize(label, s);
    const r = Math.max(s * 0.85, tw / 2 + s * 0.35);
    page.drawCircle({
      x,
      y,
      size: r,
      color: ACCENT,
      borderColor: WHITE,
      borderWidth: 1,
    });
    page.drawText(label, {
      x: x - tw / 2,
      y: y - s * 0.35,
      font: this.bold,
      size: s,
      color: WHITE,
    });
    return r;
  }

  /** Comments, one after another, onto as many pages as they take */
  private flow(
    items: { c: SummaryComment; n: number }[],
    withPage: boolean,
    heading?: (c: SummaryComment) => string | null
  ) {
    const x = MARGIN + this.size * 2.4;
    const width = this.page.getWidth() - MARGIN - x;
    let last: string | null = null;
    for (const { c, n } of items) {
      const h = heading?.(c) ?? null;
      if (h && h !== last) {
        if (this.y - this.size * 4.5 < this.bottom) this.newPage();
        this.y -= this.size * 1.2;
        this.page.drawText(this.clean(h), {
          x: MARGIN,
          y: this.y - this.size * 1.1,
          font: this.bold,
          size: this.size * 1.15,
          color: INK,
        });
        this.y -= this.size * 1.6;
        last = h;
      }
      const lines = this.entry(c, width, withPage);
      // A comment starts where at least its first lines fit
      const first = this.heightOf(lines.slice(0, 3)) + this.size;
      if (this.y - first < this.bottom) this.newPage();
      this.y -= this.size * 0.6;
      const top = this.y;
      const page = this.page;
      lines.forEach((l) => {
        if (this.y - (l.gap + l.size * 1.35) < this.bottom) this.newPage();
        this.drawLine(l, x);
      });
      this.marker(page, n, MARGIN + this.size * 0.9, top - this.size * 0.75);
      this.y -= this.size * 0.6;
      this.page.drawLine({
        start: { x, y: this.y },
        end: { x: this.page.getWidth() - MARGIN, y: this.y },
        thickness: 0.5,
        color: RULE,
      });
    }
  }

  /** 'comments': a title, then every comment */
  listAll(list: SummaryComment[], sort: SummarySort, name: string) {
    this.newPage();
    const s = this.size;
    this.page.drawText('Summary of comments', {
      x: MARGIN,
      y: this.y - s * 1.9,
      font: this.bold,
      size: s * 1.9,
      color: INK,
    });
    this.y -= s * 2.6;
    const sub = `${this.clean(name)}  ·  ${list.length} comment${list.length === 1 ? '' : 's'}`;
    for (const t of this.wrap(
      sub,
      this.regular,
      s,
      this.page.getWidth() - MARGIN * 2
    )) {
      this.y -= s * 1.35;
      this.page.drawText(t, {
        x: MARGIN,
        y: this.y,
        font: this.regular,
        size: s,
        color: MUTED,
      });
    }
    this.y -= s * 0.8;
    this.flow(
      list.map((c, i) => ({ c, n: i + 1 })),
      sort !== 'page',
      sort === 'page' ? (c) => `Page ${c.page + 1}` : undefined
    );
  }

  /** 'separate': the page, a number by each comment */
  pageWithNumbers(
    src: PDFPage,
    xo: PDFEmbeddedPage,
    numbered: { c: SummaryComment; n: number }[]
  ) {
    const crop = src.getCropBox();
    const r = ((src.getRotation().angle % 360) + 360) % 180;
    const wide =
      (r === 90 ? crop.height / crop.width : crop.width / crop.height) > 1;
    const sheet = this.newPage(wide);
    const room = {
      x: MARGIN,
      y: this.bottom,
      width: sheet.getWidth() - MARGIN * 2,
      height: sheet.getHeight() - MARGIN - this.bottom,
    };
    const placed = placePage(sheet, src, xo, room);
    for (const { c, n } of numbered) {
      const [x1, y1, x2, y2] = c.rect;
      const pts = [
        placed.to(x1, y1),
        placed.to(x1, y2),
        placed.to(x2, y1),
        placed.to(x2, y2),
      ];
      const left = Math.min(...pts.map((p) => p[0]));
      const top = Math.max(...pts.map((p) => p[1]));
      const rad = this.size;
      // Just above and left of it, on the sheet
      const x = Math.min(
        Math.max(left - rad * 0.6, rad + 2),
        sheet.getWidth() - rad - 2
      );
      const y = Math.min(
        Math.max(top + rad * 0.6, rad + 2),
        sheet.getHeight() - rad - 2
      );
      this.marker(sheet, n, x, y);
    }
  }

  /** 'separate': the page's comments by number */
  listPage(n: number, numbered: { c: SummaryComment; n: number }[]) {
    this.newPage();
    this.page.drawText(`Comments on page ${n}`, {
      x: MARGIN,
      y: this.y - this.size * 1.5,
      font: this.bold,
      size: this.size * 1.5,
      color: INK,
    });
    this.y -= this.size * 2.4;
    this.flow(numbered, false);
  }

  /** 'sheet': the page on the left, its comments beside it, a line from
   *  each to where it is; more sheets with the page again when they don't
   *  all fit */
  sheets(src: PDFPage, xo: PDFEmbeddedPage, list: SummaryComment[]) {
    const pad = this.size * 0.7;
    const gap = this.size * 0.8;
    let rest = list;
    do {
      const sheet = this.newPage(true);
      const W = sheet.getWidth();
      const H = sheet.getHeight();
      const leftW = (W - MARGIN * 3) * 0.58;
      const colX = MARGIN * 2 + leftW;
      const colW = W - MARGIN - colX;
      const top = H - MARGIN;
      const bottom = this.bottom;
      const placed = placePage(sheet, src, xo, {
        x: MARGIN,
        y: bottom,
        width: leftW,
        height: top - bottom,
      });
      // Boxes down the column, each as near its comment as there's room
      const boxes: {
        c: SummaryComment;
        lines: Line[];
        y: number;
        h: number;
        at: [number, number];
      }[] = [];
      let floor = top;
      let i = 0;
      for (; i < rest.length; i++) {
        const c = rest[i]!;
        let lines = this.entry(c, colW - pad * 2 - 3, false);
        let h = this.heightOf(lines) + pad * 2;
        const most = top - bottom;
        if (h > most) {
          // Too long for a whole column: as much as fits
          while (lines.length > 3 && this.heightOf(lines) + pad * 2 > most)
            lines = lines.slice(0, -1);
          const l = lines[lines.length - 1]!;
          lines[lines.length - 1] = {
            ...l,
            text: `${l.text.replace(/\s*\S{0,3}$/, '')}…`,
          };
          h = this.heightOf(lines) + pad * 2;
        }
        const at = anchor(placed, c);
        let y = Math.min(at[1] + Math.min(h / 2, this.size * 1.6), floor);
        if (y - h < bottom) {
          // (moved up as far as the box above allows; else the next sheet)
          if (bottom + h > floor) break;
          y = bottom + h;
        }
        boxes.push({ c, lines, y, h, at });
        floor = y - h - gap;
      }
      for (const b of boxes) {
        const color = b.c.color ?? ACCENT;
        const join = b.y - Math.min(b.h / 2, this.size * 1.6);
        sheet.drawLine({
          start: { x: b.at[0], y: b.at[1] },
          end: { x: colX, y: join },
          thickness: 0.6,
          color: MUTED,
        });
        sheet.drawCircle({ x: b.at[0], y: b.at[1], size: 1.8, color: MUTED });
        sheet.drawRectangle({
          x: colX,
          y: b.y - b.h,
          width: colW,
          height: b.h,
          color: WHITE,
          borderColor: RULE,
          borderWidth: 0.75,
        });
        sheet.drawRectangle({
          x: colX,
          y: b.y - b.h,
          width: 3,
          height: b.h,
          color,
        });
        this.page = sheet;
        this.y = b.y - pad;
        for (const l of b.lines) this.drawLine(l, colX + 3 + pad);
      }
      rest = rest.slice(i);
    } while (rest.length);
  }

  /** "Summary of comments on X · 2 of 5" under every page */
  footers(name: string) {
    const pages = this.doc.getPages();
    const s = Math.max(this.size - 2, 7);
    pages.forEach((p, i) => {
      const text = this.clean(
        `Summary of comments on ${name}  ·  ${i + 1} of ${pages.length}`
      );
      const t =
        this.wrap(text, this.regular, s, p.getWidth() - MARGIN * 2)[0] ?? '';
      const tw = this.regular.widthOfTextAtSize(t, s);
      p.drawText(t, {
        x: (p.getWidth() - tw) / 2,
        y: MARGIN * 0.6,
        font: this.regular,
        size: s,
        color: MUTED,
      });
    });
  }
}
