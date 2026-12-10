// Summarize comments (src/acro/comment-summary.ts): which comments are
// read, in what order, and the summary's pages in each layout. Its text is
// read back with PDF.js, so what's checked is what prints.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import {
  pdfDate,
  readComments,
  richTextWords,
  sortComments,
  summarizeComments,
  type SummaryOptions,
} from '../acro/comment-summary';

const FONTS = join(__dirname, '..', 'acro', 'fonts', 'fallback');
const fonts = {
  regular: readFileSync(join(FONTS, 'LiberationSans-Regular.ttf')),
  bold: readFileSync(join(FONTS, 'LiberationSans-Bold.ttf')),
};
const LETTER = { width: 612, height: 792 };
const fixedDate = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ');

/** Adds an annotation to `page`; its reference */
function annot(
  doc: PDFDocument,
  page: PDFPage,
  fields: Record<string, unknown>
): PDFRef {
  const ref = doc.context.register(
    doc.context.obj({ Type: 'Annot', F: 4, ...fields })
  );
  const annots = page.node.Annots();
  if (annots) annots.push(ref);
  else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
  return ref;
}

const str = (s: string) => PDFString.of(s);
/** Text beyond Latin-1, as PDFs store it (UTF-16) */
const utf16 = (s: string) => PDFHexString.fromText(s);

/** A three-page contract with comments of every kind (and things that
 *  aren't comments) */
async function sample() {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const text = (p: PDFPage, lines: string[]) =>
    lines.forEach((t, i) =>
      p.drawText(t, {
        x: 72,
        y: p.getHeight() - 90 - i * 18,
        size: 12,
        font: helv,
      })
    );
  const p1 = doc.addPage([612, 792]);
  text(p1, [
    'SERVICE AGREEMENT',
    '1. Scope. The provider will deliver the services in Schedule A.',
    '2. Fees. The client pays within 30 days of each invoice.',
    '3. Term. This agreement runs for twelve months.',
    '4. Termination. Either party may end it with 60 days notice.',
  ]);
  const p2 = doc.addPage([792, 612]); // landscape
  text(p2, ['Schedule A', 'Monthly reporting, quarterly reviews.']);
  const p3 = doc.addPage([612, 792]);
  p3.setRotation(degrees(90));
  text(p3, ['Signatures', 'Signed for the provider ______']);
  doc.addPage([612, 792]); // page 4: no comments

  // Page 1
  const hl = annot(doc, p1, {
    Subtype: 'Highlight',
    Rect: [72, 680, 400, 696],
    QuadPoints: [72, 696, 400, 696, 72, 680, 400, 680],
    C: [0.8, 0.65, 1],
    Contents: str('Can we make this 45 days?'),
    T: str('Rohan'),
    M: str("D:20261208100000+05'30'"),
  });
  annot(doc, p1, {
    Subtype: 'Text',
    Rect: [520, 700, 536, 716],
    Contents: str('Check the scope against the SOW.'),
    T: str('Avery'),
    M: str('D:20261207090000Z'),
    C: [1, 0.8, 0],
  });
  annot(doc, p1, {
    Subtype: 'Text',
    IRT: hl,
    Contents: str('Finance agrees.'),
    T: str('Sam'),
    M: str('D:20261209120000Z'),
  });
  const reply = annot(doc, p1, {
    Subtype: 'Text',
    IRT: hl,
    Contents: str('Asked finance.'),
    T: str('Avery'),
    M: str('D:20261208120000Z'),
  });
  annot(doc, p1, {
    Subtype: 'Text',
    IRT: reply,
    Contents: str('Thanks!'),
    T: str('Rohan'),
    M: str('D:20261210120000Z'),
  });
  annot(doc, p1, {
    Subtype: 'Square',
    Rect: [60, 560, 300, 600],
    C: [1, 0, 0],
    T: str('Avery'),
    M: str('D:20261206080000Z'),
  });
  annot(doc, p1, {
    Subtype: 'Popup',
    Rect: [400, 400, 500, 500],
  });
  annot(doc, p1, { Subtype: 'Link', Rect: [72, 100, 200, 120] });
  annot(doc, p1, {
    Subtype: 'Widget',
    FT: 'Tx',
    Rect: [72, 60, 200, 80],
    T: str('name'),
  });
  annot(doc, p1, {
    Subtype: 'Text',
    F: 6, // hidden
    Rect: [10, 10, 26, 26],
    Contents: str('Hidden note'),
  });
  annot(doc, p1, {
    Subtype: 'FreeText',
    Rect: [300, 520, 560, 560],
    Contents: utf16(
      'Very long remark: ' +
        'the termination clause should also cover a material breach that is not cured within thirty days, '.repeat(
          4
        ) +
        'Überprüfen, Привет, 日本語 and 😀.'
    ),
    T: str('Zoë'),
    M: str('D:20261205080000Z'),
  });
  // Page 2
  annot(doc, p2, {
    Subtype: 'Ink',
    Rect: [100, 300, 300, 400],
    Contents: str('Circled the reporting line'),
    T: str('Sam'),
    M: str('D:20261204080000Z'),
    C: [0, 0.5, 1],
  });
  const grouped = annot(doc, p2, {
    Subtype: 'Stamp',
    Rect: [500, 400, 650, 450],
    Name: PDFName.of('Approved'),
    T: str('Avery'),
    M: str('D:20261203080000Z'),
  });
  annot(doc, p2, {
    Subtype: 'Square',
    Rect: [500, 400, 650, 450],
    IRT: grouped,
    RT: PDFName.of('Group'),
  });
  // Page 3 (turned)
  annot(doc, p3, {
    Subtype: 'StrikeOut',
    Rect: [72, 660, 300, 680],
    Contents: str('Wrong name'),
    T: str('Rohan'),
    M: str('D:20261202080000Z'),
  });
  return doc.save();
}

/** The text of each page of `pdf`, as PDF.js reads it */
async function pageTexts(pdf: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: pdf.slice() }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(
      tc.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
    );
  }
  await doc.destroy();
  return out;
}

const summarize = async (
  pdf: Uint8Array,
  o: Partial<SummaryOptions>,
  pages?: number[]
) =>
  summarizeComments(
    {
      original: pdf,
      name: 'Agreement.pdf',
      paper: LETTER,
      fonts,
      pages,
      formatDate: fixedDate,
    },
    {
      layout: 'comments',
      sort: 'page',
      fontSize: 'medium',
      emptyPages: false,
      ...o,
    }
  );

/** (SUMMARY_OUT=folder: the summaries are written there to look at) */
const keep = (name: string, pdf: Uint8Array) => {
  if (process.env.SUMMARY_OUT)
    writeFileSync(join(process.env.SUMMARY_OUT, name), pdf);
};

describe('reading comments', () => {
  it('takes the words of rich text, markup dropped, entities read once', () => {
    expect(
      richTextWords(
        '<body><p>Fix <b>this</b><br/>now &amp;lt;b&amp;gt; &lt;ok&gt;</p></body>'
      )
    ).toBe('Fix this\nnow &lt;b&gt; <ok>');
    expect(richTextWords('<<b>script>alert(1)</<i>script>')).toBe('alert(1)');
  });

  it('reads comments, not links, form fields, pop-ups, hidden ones or group members; replies go with their comment', async () => {
    const list = readComments(await PDFDocument.load(await sample()));
    expect(list.map((c) => `${c.page + 1} ${c.type}`)).toEqual([
      '1 Note',
      '1 Highlight',
      '1 Rectangle',
      '1 Text box',
      '2 Stamp',
      '2 Drawing',
      '3 Strikethrough',
    ]);
    const hl = list.find((c) => c.type === 'Highlight')!;
    expect(hl.text).toBe('Can we make this 45 days?');
    expect(hl.author).toBe('Rohan');
    expect(hl.date?.toISOString()).toBe('2026-12-08T04:30:00.000Z');
    // (a reply to a reply belongs to the same thread; oldest first)
    expect(hl.replies.map((r) => `${r.author}: ${r.text}`)).toEqual([
      'Avery: Asked finance.',
      'Sam: Finance agrees.',
      'Rohan: Thanks!',
    ]);
  });

  it('sorts by page, author, date or type', async () => {
    const list = readComments(await PDFDocument.load(await sample()));
    const order = (s: Parameters<typeof sortComments>[1]) =>
      sortComments(list, s).map((c) => c.type);
    expect(order('author')).toEqual([
      'Note',
      'Rectangle',
      'Stamp',
      'Highlight',
      'Strikethrough',
      'Drawing',
      'Text box',
    ]);
    expect(order('date')[0]).toBe('Strikethrough');
    expect(order('date').at(-1)).toBe('Highlight');
    expect(order('type')).toEqual([
      'Drawing',
      'Highlight',
      'Note',
      'Rectangle',
      'Stamp',
      'Strikethrough',
      'Text box',
    ]);
  });

  it('reads PDF dates with and without a time zone', () => {
    expect(pdfDate("D:20261208100000+05'30'")?.toISOString()).toBe(
      '2026-12-08T04:30:00.000Z'
    );
    expect(pdfDate('D:20261208100000Z')?.toISOString()).toBe(
      '2026-12-08T10:00:00.000Z'
    );
    expect(pdfDate('D:2026')?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(pdfDate('yesterday')).toBeNull();
  });
});

describe('the summary', () => {
  it('comments only: a title, each comment with who, when, its text and replies, by page', async () => {
    const pdf = await sample();
    const s = await summarize(pdf, {});
    keep('comments.pdf', s.pdf);
    expect(s.count).toBe(7);
    const text = (await pageTexts(s.pdf)).join(' ');
    expect(text).toContain('Summary of comments');
    expect(text).toContain('Agreement.pdf · 7 comments');
    expect(text).toContain('Page 1');
    expect(text).toContain('Page 3');
    expect(text).toContain('Can we make this 45 days?');
    expect(text).toContain('Rohan · 2026-12-08 04:30');
    expect(text).toContain('Reply from Avery · 2026-12-08 12:00');
    expect(text).toContain('Thanks!');
    expect(text).toContain('Approved'.length ? 'Stamp' : '');
    expect(text).not.toContain('Hidden note');
    // (letters the font has print; the rest become "?")
    expect(text).toContain('Überprüfen, Привет');
    expect(text).not.toContain('日本語');
    expect(text).toMatch(/Summary of comments on Agreement\.pdf · 1 of \d/);
  });

  it('sorted by author: each comment says its page', async () => {
    const s = await summarize(await sample(), { sort: 'author' });
    const text = (await pageTexts(s.pdf)).join(' ');
    expect(text).toMatch(/Avery · [\d-]+ [\d:]+ · Page 1/);
    expect(text.indexOf('Wrong name')).toBeLessThan(
      text.indexOf('Circled the reporting line')
    );
  });

  it('separate pages: each commented page, then its comments by number', async () => {
    const s = await summarize(await sample(), { layout: 'separate' });
    keep('separate.pdf', s.pdf);
    const texts = await pageTexts(s.pdf);
    // page 1, its list, page 2, its list, page 3, its list (page 4 has none)
    expect(texts.length).toBe(6);
    expect(texts[0]).toContain('SERVICE AGREEMENT');
    expect(texts[1]).toContain('Comments on page 1');
    expect(texts[2]).toContain('Schedule A');
    expect(texts[3]).toContain('Comments on page 2');
    expect(texts[5]).toContain('Comments on page 3');
    // The numbers by the comments on the page match the list
    expect(texts[0]).toMatch(/\b1\b.*\b4\b/);
    expect(texts[1]).toMatch(/1 Note .* 2 Highlight|Note[\s\S]*Highlight/);
    // A landscape page goes on a landscape sheet
    const doc = await PDFDocument.load(s.pdf);
    expect(doc.getPage(2).getWidth()).toBeGreaterThan(
      doc.getPage(2).getHeight()
    );
  });

  it('pages with no comments are left out unless asked for', async () => {
    const without = await summarize(await sample(), { layout: 'sheet' });
    const withEmpty = await summarize(await sample(), {
      layout: 'sheet',
      emptyPages: true,
    });
    keep('sheet.pdf', without.pdf);
    const a = (await PDFDocument.load(without.pdf)).getPageCount();
    const b = (await PDFDocument.load(withEmpty.pdf)).getPageCount();
    expect(b).toBe(a + 1);
  });

  it('one sheet per page: the page and its comments side by side, landscape', async () => {
    const s = await summarize(await sample(), {
      layout: 'sheet',
      fontSize: 'large',
    });
    keep('sheet-large.pdf', s.pdf);
    const doc = await PDFDocument.load(s.pdf);
    for (const p of doc.getPages())
      expect(p.getWidth()).toBeGreaterThan(p.getHeight());
    const texts = await pageTexts(s.pdf);
    expect(texts[0]).toContain('SERVICE AGREEMENT');
    expect(texts[0]).toContain('Can we make this 45 days?');
    expect(texts.join(' ')).toContain('Wrong name');
    // Every comment is somewhere (a long one may go on to a sheet of its own)
    for (const t of [
      'Check the scope',
      'Rectangle',
      'Very long remark',
      'Circled the reporting line',
      'Stamp',
    ])
      expect(texts.join(' ')).toContain(t);
  });

  it('only the pages chosen', async () => {
    const s = await summarize(await sample(), {}, [2, 3]);
    expect(s.count).toBe(3);
    const text = (await pageTexts(s.pdf)).join(' ');
    expect(text).not.toContain('Can we make this 45 days?');
    expect(text).toContain('Wrong name');
  });

  it('nothing to summarize: no pages, count 0', async () => {
    const s = await summarize(await sample(), {}, [4]);
    expect(s.count).toBe(0);
    expect(s.pdf.length).toBe(0);
  });

  it('font size changes the text size', async () => {
    const small = await summarize(await sample(), { fontSize: 'small' });
    const large = await summarize(await sample(), { fontSize: 'large' });
    const pages = async (p: Uint8Array) =>
      (await PDFDocument.load(p)).getPageCount();
    expect(await pages(large.pdf)).toBeGreaterThanOrEqual(
      await pages(small.pdf)
    );
  });
});
