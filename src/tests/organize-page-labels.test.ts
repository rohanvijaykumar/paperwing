// Organize pages ▸ Page labels changes only the chosen pages (issue #92),
// and every other page change keeps the labels right. Labels are read back
// with our reader and with pdf.js (an independent one).
import { describe, expect, it } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import {
  deletePages,
  extractPages,
  insertBlankPage,
  insertPagesFrom,
  movePage,
  movePages,
  rotatePages,
} from '../acro/pages';
import {
  duplicatePages,
  formatLabel,
  interleave,
  readPageLabels,
  reorderPages,
  replacePage,
  reversePages,
  setPageLabels,
  setPageSize,
  splitPdf,
  type LabelRule,
  type SplitConfig,
} from '../acro/tools/custom/organize-pdf-ops';
import { relabel, type Slot } from '../acro/page-structure';
import { carryLabels, changeLabels, labelsOf } from '../acro/page-labels';
import {
  deletePdfPages,
  splitPdf as splitPdfPages,
} from '../js/utils/pdf-operations';

const N = PDFName.of;
const ab = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** A document of `count` pages; page i is (300 + i) points wide */
async function make(count: number, nums?: unknown[]): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = doc.addPage([300 + i, 400]);
    p.drawText(`Page ${i + 1}`, { x: 20, y: 350, size: 14, font });
  }
  if (nums)
    doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: nums as [] }));
  return ab(await doc.save());
}

/** The labels with our reader (null: none) */
const ours = async (b: ArrayBuffer) =>
  readPageLabels(await PDFDocument.load(b));

/** The labels as pdf.js reads them (null: none) */
async function pdfjs(b: ArrayBuffer): Promise<string[] | null> {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await lib.getDocument({ data: new Uint8Array(b.slice(0)) })
    .promise;
  try {
    return await doc.getPageLabels();
  } finally {
    await doc.destroy();
  }
}

/** Both readers agree on these labels (null: the file has none) */
async function expectLabels(b: ArrayBuffer, want: string[] | null) {
  expect(await ours(b)).toEqual(want);
  expect(await pdfjs(b)).toEqual(want);
}

/** The /Nums array of the file: [page, {S, P, St}…] in plain values */
async function numsOf(b: ArrayBuffer) {
  const doc = await PDFDocument.load(b);
  const root = doc.catalog.lookup(N('PageLabels'));
  if (!(root instanceof PDFDict)) return null;
  const nums = root.lookup(N('Nums'), PDFArray);
  const out: unknown[] = [];
  for (let i = 0; i < nums.size(); i += 2) {
    const d = nums.lookup(i + 1, PDFDict);
    const o: Record<string, unknown> = {};
    for (const [k, v] of d.entries())
      o[k.decodeText()] =
        v instanceof PDFNumber
          ? v.asNumber()
          : v instanceof PDFName ||
              v instanceof PDFHexString ||
              v instanceof PDFString
            ? v.decodeText()
            : String(v);
    out.push((nums.lookup(i) as PDFNumber).asNumber(), o);
  }
  return out;
}

const rule = (
  from: number,
  to: number,
  style: LabelRule['style'],
  start = 1,
  prefix = ''
): LabelRule => ({
  style,
  prefix,
  start,
  rangeStart: from - 1,
  rangeEnd: to - 1,
});

/** Applies rules in turn (1-based page numbers), as repeated Applies */
async function apply(b: ArrayBuffer, ...rules: LabelRule[]) {
  for (const r of rules) b = await setPageLabels(b, r);
  return b;
}

const BOOK = ['i', 'ii', 'iii', '1', '2', '3', '4', '5', '6'];

describe('Organize ▸ Page labels changes only the chosen pages (#92)', () => {
  it("the report's steps: 1-3 as i, ii, iii, then 4-9 as 1, 2, 3 from 1", async () => {
    const src = await make(9);
    const step1 = await apply(src, rule(1, 3, 'r'));
    await expectLabels(step1, ['i', 'ii', 'iii', '4', '5', '6', '7', '8', '9']);
    const step2 = await apply(step1, rule(4, 9, 'D', 1));
    await expectLabels(step2, BOOK);
    // Two ranges, nothing more
    expect(await numsOf(step2)).toEqual([0, { S: 'r' }, 3, { S: 'D' }]);
  });

  it('the main text first, then the front matter', async () => {
    const out = await apply(await make(9), rule(4, 9, 'D'), rule(1, 3, 'r'));
    await expectLabels(out, BOOK);
  });

  it('applying the same rule again changes nothing', async () => {
    const once = await apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));
    const twice = await apply(once, rule(4, 9, 'D'));
    await expectLabels(twice, BOOK);
    expect(await numsOf(twice)).toEqual(await numsOf(once));
  });

  it('an overlapping range: the later rule wins on the pages it covers', async () => {
    const src = await apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));
    // pages 3-5 as A, B, C
    await expectLabels(await apply(src, rule(3, 5, 'A')), [
      'i',
      'ii',
      'A',
      'B',
      'C',
      '3',
      '4',
      '5',
      '6',
    ]);
  });

  it('a single page', async () => {
    const src = await apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));
    await expectLabels(await apply(src, rule(5, 5, '', 1, 'Map')), [
      'i',
      'ii',
      'iii',
      '1',
      'Map',
      '3',
      '4',
      '5',
      '6',
    ]);
  });

  it('every page replaces all labels', async () => {
    const src = await apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));
    const out = await apply(src, rule(1, 9, 'R', 1, 'P-'));
    await expectLabels(
      out,
      [...'I II III IV V VI VII VIII IX'.split(' ')].map((s) => `P-${s}`)
    );
    expect(await numsOf(out)).toEqual([0, { S: 'R', P: 'P-' }]);
  });

  it('a range in the middle, labelled pages on both sides', async () => {
    const src = await apply(
      await make(12),
      rule(1, 3, 'r'),
      rule(4, 9, 'D'),
      rule(10, 12, 'A', 1, 'App-')
    );
    await expectLabels(src, [...BOOK, 'App-A', 'App-B', 'App-C']);
    const out = await apply(src, rule(6, 7, 'a', 1, 'Fig '));
    await expectLabels(out, [
      'i',
      'ii',
      'iii',
      '1',
      '2',
      'Fig a',
      'Fig b',
      '5',
      '6',
      'App-A',
      'App-B',
      'App-C',
    ]);
  });

  it('style None: the prefix alone, or a blank label', async () => {
    const src = await apply(await make(5), rule(1, 2, 'r'));
    await expectLabels(await apply(src, rule(3, 4, '', 1, 'Cover')), [
      'i',
      'ii',
      'Cover',
      'Cover',
      '5',
    ]);
    await expectLabels(await apply(src, rule(3, 3, '')), [
      'i',
      'ii',
      '',
      '4',
      '5',
    ]);
  });

  it('a prefix with roman numbers, a start number past 1', async () => {
    const out = await apply(
      await make(6),
      rule(1, 3, 'R', 4, 'Vol. '),
      rule(4, 6, 'D', 101)
    );
    await expectLabels(out, [
      'Vol. IV',
      'Vol. V',
      'Vol. VI',
      '101',
      '102',
      '103',
    ]);
  });

  it('letters past z go on as aa, bb (and capitals AA, BB)', async () => {
    const out = await apply(await make(30), rule(1, 30, 'a'));
    const got = await ours(out);
    expect(got?.slice(24)).toEqual(['y', 'z', 'aa', 'bb', 'cc', 'dd']);
    expect(await pdfjs(out)).toEqual(got);
    const caps = await apply(await make(4), rule(1, 4, 'A', 26));
    await expectLabels(caps, ['Z', 'AA', 'BB', 'CC']);
  });

  it('back to plain 1, 2, 3: the document is left without page labels', async () => {
    const src = await apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));
    // (1, 2, 3 on the roman pages: the main text still starts at 1)
    const half = await apply(src, rule(1, 3, 'D', 1));
    await expectLabels(half, ['1', '2', '3', ...BOOK.slice(3)]);
    const out = await apply(half, rule(4, 9, 'D', 4));
    await expectLabels(out, null);
    expect(await numsOf(out)).toBeNull();
    // (decimal from 4 on pages 4-9 of an unlabelled document: plain too)
    await expectLabels(await apply(await make(9), rule(4, 9, 'D', 4)), null);
  });

  it('a document with labels before its first range, or a page tree of labels', async () => {
    // (the first range starts at page 3, which the PDF rules don't allow:
    // pdf.js reads pages 1, 2 as blank, we read them as 1, 2; after a
    // change the labels start at the first page)
    const late = await make(5, [2, { S: 'r' }]);
    expect(await ours(late)).toEqual(['1', '2', 'i', 'ii', 'iii']);
    await expectLabels(await apply(late, rule(5, 5, 'A')), [
      '1',
      '2',
      'i',
      'ii',
      'A',
    ]);
    // (labels in a number tree with /Kids)
    const doc = await PDFDocument.load(await make(6));
    const ctx = doc.context;
    const kid1 = ctx.register(
      ctx.obj({ Limits: [0, 0], Nums: [0, { S: 'r' }] })
    );
    const kid2 = ctx.register(
      ctx.obj({
        Limits: [3, 3],
        Nums: [3, { S: 'D', P: PDFHexString.fromText('p') }],
      })
    );
    doc.catalog.set(N('PageLabels'), ctx.obj({ Kids: [kid1, kid2] }));
    const tree = ab(await doc.save());
    await expectLabels(tree, ['i', 'ii', 'iii', 'p1', 'p2', 'p3']);
    await expectLabels(await apply(tree, rule(6, 6, 'D', 9)), [
      'i',
      'ii',
      'iii',
      'p1',
      'p2',
      '9',
    ]);
  });

  it('pages out of range are kept in the document', async () => {
    const out = await setPageLabels(await make(3), {
      style: 'r',
      prefix: '',
      start: 0,
      rangeStart: 1,
      rangeEnd: 99,
    });
    await expectLabels(out, ['1', 'i', 'ii']);
  });
});

describe('the other Organize changes keep the labels', () => {
  /** i, ii, iii, 1…6 */
  const labelled = async () =>
    apply(await make(9), rule(1, 3, 'r'), rule(4, 9, 'D'));

  it('duplicate: the copies carry on the range they follow', async () => {
    await expectLabels(await duplicatePages(await labelled(), [1]), [
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
  });

  it('reverse and Page order keep the labels by place', async () => {
    const out = await reversePages(await labelled());
    await expectLabels(out, BOOK);
    const doc = await PDFDocument.load(out);
    expect(doc.getPages().map((p) => p.getSize().width - 300)).toEqual([
      8, 7, 6, 5, 4, 3, 2, 1, 0,
    ]);
    await expectLabels(
      await reorderPages(await labelled(), [3, 4, 5, 6, 7, 8, 0, 1, 2]),
      BOOK
    );
  });

  it('replace keeps the page label; interleave carries labels on', async () => {
    const other = await make(2);
    await expectLabels(await replacePage(await labelled(), 1, other), BOOK);
    const mixed = await interleave(
      await make(3, [0, { S: 'r' }]),
      other,
      'after'
    );
    await expectLabels(mixed.bytes, ['i', 'ii', 'iii', 'iv', 'v']);
  });

  it('insert blank and insert a PDF: new pages carry on the range before them', async () => {
    await expectLabels(await insertBlankPage(await labelled(), 2), [
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    await expectLabels(
      await insertPagesFrom(await labelled(), 5, await make(2)),
      ['i', 'ii', 'iii', '1', '2', '3', '4', '5', '6', '7', '8']
    );
  });

  it('delete and move', async () => {
    await expectLabels(await deletePages(await labelled(), [1]), [
      'i',
      'ii',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    await expectLabels(await deletePages(await labelled(), [0, 1, 2]), null);
    // (plain pages, then a range from 1 again: labels still needed)
    const late = await make(5, [2, { S: 'D' }]);
    expect(await ours(await deletePages(late, [4]))).toEqual([
      '1',
      '2',
      '1',
      '2',
    ]);
    // The page labelled 1 moved up joins the roman pages
    await expectLabels(await movePage(await labelled(), 3, 1), [
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    await expectLabels(await movePages(await labelled(), [7, 8], 0), [
      'i',
      'ii',
      'iii',
      'iv',
      'v',
      '1',
      '2',
      '3',
      '4',
    ]);
  });

  it('rotate and page size change no label', async () => {
    await expectLabels(await rotatePages(await labelled(), [0, 4], 90), BOOK);
    await expectLabels(
      await setPageSize(await labelled(), [0, 5], 595, 842),
      BOOK
    );
  });

  it('extract and split: each page keeps its label', async () => {
    await expectLabels(await extractPages(await labelled(), [2, 3, 4]), [
      'iii',
      '1',
      '2',
    ]);
    const config: SplitConfig = {
      mode: 'page-range',
      rangeText: '1-3, 4-9',
      rangeOutput: 'separate',
      nChunk: 2,
      includeUnbookmarked: false,
      bookmarkDepth: 0,
      sizeValue: 1,
      sizeUnit: 'MB',
    };
    const files = await splitPdf(await labelled(), config, 'Book.pdf', () =>
      Promise.resolve([])
    );
    expect(files.map((f) => f.name)).toEqual([
      'Book_pages_1-3.pdf',
      'Book_pages_4-9.pdf',
    ]);
    await expectLabels(files[0].data, ['i', 'ii', 'iii']);
    // (1…6 from page 1: plain, no labels needed)
    await expectLabels(files[1].data, null);
  });
});

describe('tools that make a new document from the pages keep the labels', () => {
  const labelled = async () =>
    apply(
      await make(9),
      rule(1, 3, 'r'),
      rule(4, 7, 'D'),
      rule(8, 9, 'A', 3, 'X-')
    );

  it('carryLabels gives what relabel gives in the document itself', async () => {
    const src = await labelled();
    const cases: Slot[][] = [
      [0, 2, 3, 5, 8].map((keep) => ({ keep })),
      [{ keep: 0 }, 'new', { keep: 1 }, { keep: 2 }, 'new', { keep: 3 }],
      ['new', 'new', ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((keep) => ({ keep }))],
      [3, 4, 0, 1, 8, 7].map((keep) => ({ keep })),
      [{ keep: 0 }, { like: 4 }, { keep: 2 }, { keep: 8 }, 'new'],
      [5, 6].map((keep) => ({ keep })),
    ];
    // (and a document whose first range starts late)
    const late = await make(6, [2, { S: 'r' }, 4, { S: 'D', St: 5 }]);
    const lateCases: Slot[][] = [
      [0, 1, 2, 4, 5].map((keep) => ({ keep })),
      [2, 0, 1, 4].map((keep) => ({ keep })),
      ['new', { keep: 0 }, { keep: 3 }, { keep: 4 }],
    ];
    for (const [bytes, list] of [
      [src, cases],
      [late, lateCases],
    ] as const)
      for (const slots of list) {
        // relabel: the document's own pages, changed in place
        const own = await PDFDocument.load(bytes);
        relabel(own, slots);
        const want = labelsOf(
          own,
          slots.map((_, i) => i)
        );
        // carryLabels: a new document of those pages
        const from = await PDFDocument.load(bytes);
        const doc = await PDFDocument.create();
        slots.forEach(() => doc.addPage([200, 200]));
        carryLabels(doc, from, slots);
        const got = labelsOf(
          doc,
          slots.map((_, i) => i)
        );
        const text = (l: typeof got) =>
          l?.map((x) => formatLabel(x.style as never, x.prefix, x.num)) ??
          slots.map((_, i) => String(i + 1));
        expect(text(got)).toEqual(text(want));
      }
  });

  it('Delete pages (and the workflow node) renumber as Organize does', async () => {
    const out = await deletePdfPages(
      new Uint8Array(await labelled()),
      new Set([2, 5])
    );
    await expectLabels(ab(out), ['i', 'ii', '1', '2', '3', 'X-C', 'X-D']);
  });

  it('the workflow split keeps each page its label', async () => {
    const out = await splitPdfPages(new Uint8Array(await labelled()), [2, 8]);
    await expectLabels(ab(out), ['iii', 'X-D']);
  });

  it('changeLabels changes only the pages given', async () => {
    const doc = await PDFDocument.load(await labelled());
    changeLabels(
      doc,
      new Map([
        [3, { style: '', prefix: 'Map', num: 1 }],
        [99, { style: 'D', prefix: '', num: 1 }],
      ])
    );
    await expectLabels(ab(await doc.save()), [
      'i',
      'ii',
      'iii',
      'Map',
      '2',
      '3',
      '4',
      'X-C',
      'X-D',
    ]);
  });
});
