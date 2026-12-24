// OCR (src/js/utils/ocr.ts) on real PDFs made with pdf-lib: the text layer
// goes onto the document's own pages, so everything else in it stays
// (bookmarks, properties, language, page labels, the form, links between
// pages, page turns and boxes), and pages that already have text are left
// as they are unless asked. Tesseract is a stand-in that "reads" a word or
// two on each page; PDF.js is the real one (its drawing aside), so where
// the words land is read back as a reader sees them.
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
  TextRenderingMode,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setTextRenderingMode,
} from 'pdf-lib';

const {
  createConfiguredTesseractWorker,
  getFontForLanguage,
  failRender,
  stuckRender,
  renders,
  draws,
} = vi.hoisted(() => ({
  createConfiguredTesseractWorker: vi.fn(),
  getFontForLanguage: vi.fn(),
  /** Pages (1-based) whose drawing fails */
  failRender: new Set<number>(),
  /** Pages whose drawing never ends, and how many times each does so */
  stuckRender: new Map<number, number>(),
  /** What each page was asked to be drawn with */
  renders: [] as {
    page: number;
    params: Record<string, unknown>;
    task: {
      onContinue?: unknown;
      _internalRenderTask: { _useRequestAnimationFrame: boolean };
    };
  }[],
  /** Pages being drawn now, how often PDF.js cleaned up, and how often it
   *  did with a page being drawn; a drawing takes `ms` */
  draws: { now: 0, ms: 0, cleanups: 0, atOnce: 0 },
}));

vi.mock('../js/utils/tesseract-runtime', () => ({
  createConfiguredTesseractWorker,
}));

vi.mock('../js/utils/font-loader.js', () => ({
  getFontForLanguage,
}));

// (qpdf isn't there in tests: pdf-lib reads the file as loadPdfDocument
// does once qpdf has gone over it)
vi.mock('../js/utils/load-pdf-document.js', async () => {
  const { PDFDocument } = await import('pdf-lib');
  return {
    loadPdfDocument: (bytes: Uint8Array) =>
      PDFDocument.load(bytes, {
        ignoreEncryption: true,
        throwOnInvalidObject: false,
      }),
  };
});

// The real PDF.js, but a page is "drawn" without a canvas
vi.mock('../js/utils/helpers.js', () => ({
  getPDFDocument: (src: { data: Uint8Array }) => ({
    promise: (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjs.getDocument({ data: src.data }).promise;
      const getPage = doc.getPage.bind(doc);
      const cleanup = doc.cleanup.bind(doc);
      doc.cleanup = async (keep?: boolean) => {
        draws.cleanups++;
        if (draws.now) draws.atOnce++;
        await cleanup(keep);
        if (draws.now) draws.atOnce++;
      };
      doc.getPage = async (n: number) => {
        const page = await getPage(n);
        page.render = ((params: Record<string, unknown>) => {
          const stuck = stuckRender.get(n) ?? 0;
          if (stuck) stuckRender.set(n, stuck - 1);
          const task = {
            _internalRenderTask: { _useRequestAnimationFrame: true },
            cancel: () => {},
            promise: failRender.has(n)
              ? Promise.reject(new Error('could not draw the page'))
              : stuck
                ? new Promise<void>(() => {})
                : draws.ms
                  ? (draws.now++,
                    new Promise<void>((r) =>
                      setTimeout(r, draws.ms)
                    ).then<void>(() => void draws.now--))
                  : Promise.resolve(),
          };
          renders.push({ page: n, params, task });
          return task;
        }) as unknown as typeof page.render;
        return page;
      };
      return doc;
    })(),
  }),
}));

import {
  MIN_PAGE_TEXT_CHARS,
  MIN_SCAN_TEXT_CHARS,
  hasOwnText,
  isOwnTextEnough,
  isOwnTextReadAgain,
  pageMarksOf,
  performOcr,
  readsAsPartOf,
  shownToPage,
  textOfItems,
  textQuadsOf,
} from '../js/utils/ocr';

const N = PDFName.of;

/** hOCR for a page drawn w × h pixels: the words, each at its box (from the
 *  top left of the page as shown) */
function hocr(
  w: number,
  h: number,
  words: { text: string; box: [number, number, number, number] }[]
): string {
  const spans = words
    .map(
      (word) =>
        `<span class='ocrx_word' title='bbox ${word.box.join(' ')}; x_wconf 95'>${word.text}</span>`
    )
    .join(' ');
  const x0 = Math.min(...words.map((w) => w.box[0]));
  const y0 = Math.min(...words.map((w) => w.box[1]));
  const x1 = Math.max(...words.map((w) => w.box[2]));
  const y1 = Math.max(...words.map((w) => w.box[3]));
  return `<div class='ocr_page' title='bbox 0 0 ${w} ${h}'>
    <p class='ocr_par' dir='ltr' lang='eng' title='bbox ${x0} ${y0} ${x1} ${y1}'>
      <span class='ocr_line' title='bbox ${x0} ${y0} ${x1} ${y1}; baseline 0 0'>${spans}</span>
    </p></div>`;
}

/** What the stand-in Tesseract reads on a page: "Scanned words" near the
 *  top left of the page as shown (10%-40% across, 10%-15% down) */
const READ = {
  text: 'Scanned words',
  left: 0.1,
  right: 0.4,
  top: 0.1,
  bottom: 0.15,
};

type HocrWord = { text: string; box: [number, number, number, number] };

/** Words the stand-in Tesseract also reads, for a page drawn w × h pixels
 *  (a stamp on the scan, read again) */
const alsoRead: { words: (w: number, h: number) => HocrWord[] } = {
  words: () => [],
};

const mockWorker = {
  setParameters: vi.fn(),
  recognize: vi.fn(async (canvas: { width: number; height: number }) => {
    const { width: w, height: h } = canvas;
    const top = Math.round(h * READ.top);
    const bottom = Math.round(h * READ.bottom);
    const left = Math.round(w * READ.left);
    const right = Math.round(w * READ.right);
    const mid = Math.round((left + right) / 2);
    const extra = alsoRead.words(w, h);
    return {
      data: {
        text: [READ.text, ...extra.map((x) => x.text)].join(' '),
        hocr: hocr(w, h, [
          { text: 'Scanned', box: [left, top, mid - 4, bottom] },
          { text: 'words', box: [mid + 4, top, right, bottom] },
          ...extra,
        ]),
      },
    };
  }),
  terminate: vi.fn(),
};

const TYPED = 'This page was typed and already has its own text.';

/** A PNG one pixel big, for a picture that fills a page (a scan) */
const PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/**
 * A 4-page document with everything that belongs to the document:
 * 1. a scan (no text), turned 90°, labelled i
 * 2. a scan whose crop box doesn't start at 0 0, with a form field and a
 *    link to page 3, labelled 1
 * 3. a typed page (its own text), the bookmark's destination, labelled 2
 * 4. a scan with only a page number on it ("12"), labelled 3
 * Title, author and language are set.
 */
async function makeDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const scan = (p: ReturnType<typeof doc.addPage>) =>
    p.drawRectangle({
      x: 40,
      y: 40,
      width: 200,
      height: 120,
      color: rgb(0.8, 0.8, 0.8),
    });
  const p1 = doc.addPage([400, 500]);
  scan(p1);
  p1.setRotation(degrees(90));
  const p2 = doc.addPage([612, 792]);
  scan(p2);
  p2.setCropBox(50, 60, 500, 700);
  const p3 = doc.addPage([612, 792]);
  p3.drawText(TYPED, { x: 50, y: 700, size: 14, font });
  const p4 = doc.addPage([612, 792]);
  scan(p4);
  p4.drawText('12', { x: 300, y: 30, size: 10, font });

  doc.setTitle('Annual report');
  doc.setAuthor('Ada Lovelace');
  doc.setLanguage('en-GB');

  const ctx = doc.context;
  // Page labels: i, then 1 2 3
  doc.catalog.set(
    N('PageLabels'),
    ctx.obj({
      Nums: [0, { S: N('r') }, 1, { S: N('D') }],
    })
  );
  // A bookmark to page 3
  const outlines = ctx.nextRef();
  const item = ctx.register(
    ctx.obj({
      Title: PDFString.of('Chapter one'),
      Parent: outlines,
      Dest: [p3.ref, N('Fit')],
    })
  );
  ctx.assign(
    outlines,
    ctx.obj({ Type: N('Outlines'), First: item, Last: item, Count: 1 })
  );
  doc.catalog.set(N('Outlines'), outlines);
  // A form field on page 2
  const field = doc.getForm().createTextField('name');
  field.setText('Ada');
  field.addToPage(p2, { x: 100, y: 500, width: 200, height: 24, font });
  // A link on page 2 to page 3, and a web link
  const link = ctx.register(
    ctx.obj({
      Type: N('Annot'),
      Subtype: N('Link'),
      Rect: [100, 400, 300, 420],
      Border: [0, 0, 0],
      Dest: [p3.ref, N('XYZ'), null, null, null],
    })
  );
  const web = ctx.register(
    ctx.obj({
      Type: N('Annot'),
      Subtype: N('Link'),
      Rect: [100, 360, 300, 380],
      A: { S: N('URI'), URI: PDFString.of('https://example.com/') },
    })
  );
  p2.node.addAnnot(link);
  p2.node.addAnnot(web);
  return doc.save();
}

/** Each page's text items as PDF.js reads them, with where each starts on
 *  the page as shown (from its top left, in points) and which way it runs */
async function readBack(pdf: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: pdf.slice() }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const items = (await page.getTextContent()).items
      .filter((it) => 'str' in it && it.str.trim())
      .map((it) => {
        const t = (it as { transform: number[] }).transform;
        const [x, y] = viewport.convertToViewportPoint(t[4], t[5]);
        // (the text's direction, as shown)
        const [ax, ay] = viewport.convertToViewportPoint(
          t[4] + t[0],
          t[5] + t[1]
        );
        return {
          str: (it as { str: string }).str,
          x,
          y,
          dx: Math.sign(Math.round(ax - x)),
          dy: Math.sign(Math.round(ay - y)),
        };
      });
    pages.push({ width: viewport.width, height: viewport.height, items });
  }
  await doc.destroy();
  return pages;
}

const options = {
  language: 'eng',
  resolution: 2,
  binarize: false,
  whitelist: '',
};

describe('performOcr', () => {
  const originalCreateElement = document.createElement.bind(document);

  beforeEach(() => {
    createConfiguredTesseractWorker.mockReset();
    createConfiguredTesseractWorker.mockResolvedValue(mockWorker);
    getFontForLanguage.mockReset();
    // (Helvetica, as when the language's font can't be loaded)
    getFontForLanguage.mockRejectedValue(new Error('no font in tests'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockWorker.setParameters.mockClear();
    mockWorker.recognize.mockClear();
    mockWorker.terminate.mockClear();
    failRender.clear();
    stuckRender.clear();
    renders.length = 0;
    alsoRead.words = () => [];

    document.createElement = ((tagName: string) => {
      if (tagName !== 'canvas') return originalCreateElement(tagName);
      return {
        width: 0,
        height: 0,
        getContext: vi.fn(() => ({
          canvas: { width: 200, height: 100 },
          getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
          putImageData: vi.fn(),
        })),
      } as unknown as HTMLCanvasElement;
    }) as typeof document.createElement;
  });

  afterEach(() => {
    document.createElement = originalCreateElement;
    vi.restoreAllMocks();
  });

  it('uses the configured Tesseract worker and terminates it after OCR completes', async () => {
    const result = await performOcr(await makeDocument(), {
      ...options,
      workers: 1,
    });

    expect(createConfiguredTesseractWorker).toHaveBeenCalledWith(
      'eng',
      1,
      expect.any(Function)
    );
    expect(mockWorker.setParameters).toHaveBeenCalledWith({
      tessedit_pageseg_mode: '3',
    });
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    expect(result.fullText).toContain(READ.text);
    expect(result.pdfBytes).toBeInstanceOf(Uint8Array);
    expect(result.warnings).toEqual([]);
  });

  it('keeps everything that belongs to the document', async () => {
    const result = await performOcr(await makeDocument(), options);
    const out = await PDFDocument.load(result.pdfBytes);
    const pageRefs = out.getPages().map((p) => p.ref.toString());

    // Pages, their turns and boxes
    expect(result.pageCount).toBe(4);
    expect(out.getPageCount()).toBe(4);
    expect(out.getPage(0).getRotation().angle).toBe(90);
    expect(out.getPage(1).getCropBox()).toEqual({
      x: 50,
      y: 60,
      width: 500,
      height: 700,
    });
    // Properties and language
    expect(out.getTitle()).toBe('Annual report');
    expect(out.getAuthor()).toBe('Ada Lovelace');
    expect(out.catalog.lookup(N('Lang'))?.toString()).toBe('(en-GB)');
    // Page labels
    const nums = out.catalog
      .lookup(N('PageLabels'), PDFDict)
      .lookup(N('Nums'), PDFArray);
    expect(nums.size()).toBe(4);
    expect((nums.lookup(0) as PDFNumber).asNumber()).toBe(0);
    expect(nums.lookup(1, PDFDict).get(N('S'))?.toString()).toBe('/r');
    expect((nums.lookup(2) as PDFNumber).asNumber()).toBe(1);
    expect(nums.lookup(3, PDFDict).get(N('S'))?.toString()).toBe('/D');
    // The bookmark goes to page 3, a page of the document
    const outlines = out.catalog.lookup(N('Outlines'), PDFDict);
    const item = outlines.lookup(N('First'), PDFDict);
    expect(item.lookup(N('Title'), PDFString).decodeText()).toBe('Chapter one');
    const dest = item.lookup(N('Dest'), PDFArray).get(0) as PDFRef;
    expect(dest.toString()).toBe(pageRefs[2]);
    // The form: the field is still a field, on page 2, and still fills in
    const form = out.getForm();
    const field = form.getTextField('name');
    expect(field.getText()).toBe('Ada');
    field.setText('Grace');
    expect(field.getText()).toBe('Grace');
    const widget = field.acroField.getWidgets()[0];
    expect(widget.P()?.toString()).toBe(pageRefs[1]);
    const annots = out.getPage(1).node.Annots()!;
    const onPage = annots
      .asArray()
      .map((r) => out.context.lookup(r, PDFDict))
      .find((a) => a.get(N('Subtype'))?.toString() === '/Widget');
    expect(onPage?.get(N('Parent'))?.toString()).toBe(field.ref.toString());
    expect(
      form
        .getFields()
        .map((f) => f.getName())
        .includes('name')
    ).toBe(true);
    // The link to page 3 goes to page 3 of the document; the web link stays
    const links = annots
      .asArray()
      .map((r) => out.context.lookup(r, PDFDict))
      .filter((a) => a.get(N('Subtype'))?.toString() === '/Link');
    expect(links).toHaveLength(2);
    const linkDest = links[0].lookup(N('Dest'), PDFArray).get(0) as PDFRef;
    expect(linkDest.toString()).toBe(pageRefs[2]);
    expect(
      links[1].lookup(N('A'), PDFDict).lookup(N('URI'), PDFString).decodeText()
    ).toBe('https://example.com/');
  });

  it('writes the words where they are seen, on turned and cropped pages', async () => {
    const doc = await PDFDocument.create();
    for (const turn of [0, 90, 180, 270]) {
      const p = doc.addPage([400, 600]);
      p.setRotation(degrees(turn));
      // (a crop box that doesn't start at 0 0)
      p.setCropBox(30, 50, 300, 500);
    }
    const result = await performOcr(await doc.save(), options);
    const pages = await readBack(result.pdfBytes);
    expect(pages).toHaveLength(4);
    for (const page of pages) {
      const word = page.items.find((it) => it.str === 'Scanned');
      expect(word, JSON.stringify(page)).toBeTruthy();
      // Its start: 10% across, at the bottom of its box (15% down), and it
      // reads left to right on the page as shown
      expect(word!.x).toBeCloseTo(page.width * READ.left, 0);
      expect(word!.y).toBeCloseTo(page.height * READ.bottom, 0);
      expect([word!.dx, word!.dy]).toEqual([1, 0]);
    }
  });

  it('leaves pages that already have text as they are', async () => {
    const source = await makeDocument();
    const result = await performOcr(source, options);

    // Page 3 is typed; page 4's lone page number doesn't count as text
    expect(result.skippedPages).toEqual([3]);
    expect(mockWorker.recognize).toHaveBeenCalledTimes(3);
    const pages = await readBack(result.pdfBytes);
    const typed = pages[2].items.map((it) => it.str).join(' ');
    expect(typed.split(TYPED)).toHaveLength(2);
    expect(typed).not.toContain('Scanned');
    expect(pages[3].items.map((it) => it.str)).toContain('Scanned');
    // The text of every page: page 3's own, in its place
    const parts = result.fullText.split('\n\n');
    expect(parts[2].trim()).toBe(TYPED);
    expect(parts[0]).toBe(READ.text);
    // (page 4: what was read, then its own page number)
    expect(parts[3]).toBe(`${READ.text}\n12`);
  });

  it('reads a scan with a stamp on it, and keeps the stamp once', async () => {
    // A page that is one picture, with a typed stamp (#116), one with a page
    // number, and scans read before (text all over one, a line on the
    // other): Tesseract reads the stamp and the page number again with the
    // scan's words
    const STAMP = 'CONFIDENTIAL - ACME CAPITAL 0001234';
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const png = await doc.embedPng(PIXEL_PNG);
    const stamped = doc.addPage([612, 792]);
    stamped.drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
    stamped.drawText(STAMP, { x: 50, y: 30, size: 10, font });
    const numbered = doc.addPage([612, 792]);
    numbered.drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
    numbered.drawText('ACME-0001235', { x: 50, y: 30, size: 10, font });
    const readBefore = doc.addPage([612, 792]);
    readBefore.drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
    for (let line = 0; line < 8; line++)
      readBefore.drawText(TYPED, { x: 50, y: 700 - 20 * line, size: 12, font });
    // (a scan with little on it, read before: its text isn't seen)
    const sparse = doc.addPage([612, 792]);
    sparse.drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
    sparse.drawText('Receipt 42, paid in full', {
      x: 50,
      y: 700,
      size: 12,
      font,
      opacity: 0,
    });

    // (the stamp's words, where they're drawn: resolution 2, from the top)
    const wordsOf = (text: string): HocrWord[] => {
      const out: HocrWord[] = [];
      let x = 50;
      for (const word of text.split(' ')) {
        const width = font.widthOfTextAtSize(word, 10);
        out.push({
          text: word,
          box: [
            Math.round(x * 2),
            Math.round((792 - 30 - 7.2) * 2),
            Math.round((x + width) * 2),
            Math.round((792 - 30) * 2),
          ],
        });
        x += width + font.widthOfTextAtSize(' ', 10);
      }
      return out;
    };
    let page = 0;
    alsoRead.words = () => {
      page++;
      // (the stamp read with a misread letter; the page number as typed)
      if (page === 1) return wordsOf('CONFIDENTIAL - ACME CAPlTAL 0001234');
      return wordsOf('ACME-0001235');
    };

    const result = await performOcr(await doc.save(), options);
    expect(result.skippedPages).toEqual([3, 4]);
    expect(mockWorker.recognize).toHaveBeenCalledTimes(2);
    const pages = await readBack(result.pdfBytes);
    const first = pages[0].items.map((it) => it.str).join(' ');
    expect(first).toContain('Scanned');
    expect(first.split(STAMP)).toHaveLength(2);
    expect(first).not.toContain('CAPlTAL');
    expect(first.split('0001234')).toHaveLength(2);
    // The text read goes first on the page, before its own: the viewer's
    // engine reads it as lines of their own, not run into the stamp
    expect(pages[0].items[0].str).toBe('Scanned');
    expect(pages[1].items[0].str).toBe('Scanned');
    const second = pages[1].items.map((it) => it.str).join(' ');
    expect(second).toContain('Scanned');
    expect(second.split('ACME-0001235')).toHaveLength(2);
    // The text of each page: what was read, then its own text, once
    const parts = result.fullText.split('\n\n');
    expect(parts[0]).toBe(`${READ.text}\n${STAMP}`);
    expect(parts[1]).toBe(`${READ.text}\nACME-0001235`);
  });

  it('recognises pages that already have text when asked', async () => {
    const result = await performOcr(await makeDocument(), {
      ...options,
      redoTextPages: true,
    });
    expect(result.skippedPages).toEqual([]);
    expect(mockWorker.recognize).toHaveBeenCalledTimes(4);
    const pages = await readBack(result.pdfBytes);
    expect(pages[2].items.map((it) => it.str)).toContain('Scanned');
  });

  it('changes nothing when every page already has text', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 2; i++)
      doc.addPage([612, 792]).drawText(`${TYPED} (${i + 1})`, {
        x: 50,
        y: 700,
        size: 12,
        font,
      });
    const source = await doc.save();
    const result = await performOcr(source, options);
    expect(result.skippedPages).toEqual([1, 2]);
    expect(result.pageCount).toBe(2);
    // (Tesseract isn't even started)
    expect(createConfiguredTesseractWorker).not.toHaveBeenCalled();
    expect(Buffer.from(result.pdfBytes).equals(Buffer.from(source))).toBe(true);
    expect(result.fullText).toContain(`${TYPED} (1)`);
    expect(result.fullText).toContain(`${TYPED} (2)`);
  });

  it('keeps a page that could not be drawn, with a warning', async () => {
    failRender.add(2);
    const result = await performOcr(await makeDocument(), options);
    expect(result.warnings).toEqual([
      expect.objectContaining({ page: 2, kind: 'page-error' }),
    ]);
    const out = await PDFDocument.load(result.pdfBytes);
    expect(out.getPageCount()).toBe(4);
    expect(out.getForm().getTextField('name').getText()).toBe('Ada');
    const pages = await readBack(result.pdfBytes);
    expect(pages[0].items.map((it) => it.str)).toContain('Scanned');
    expect(pages[1].items.map((it) => it.str)).not.toContain('Scanned');
  });

  it('records a warning and still terminates the worker when OCR fails on a page', async () => {
    mockWorker.recognize.mockRejectedValueOnce(new Error('ocr failed'));

    const result = await performOcr(await makeDocument(), {
      ...options,
      workers: 1,
    });

    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      page: 1,
      kind: 'recognize-error',
    });
    expect(result.warnings[0].message).toContain('ocr failed');
    expect(await PDFDocument.load(result.pdfBytes)).toBeTruthy();
    expect((await PDFDocument.load(result.pdfBytes)).getPageCount()).toBe(4);
  });

  /** A document of `n` scans */
  async function scans(n: number): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    for (let i = 0; i < n; i++)
      doc
        .addPage([600, 800])
        .drawRectangle({ x: 40, y: 40, width: 200, height: 120 });
    return doc.save();
  }
  /** An engine of its own each time: `read(k)` for the k-th page read */
  function engines(read: (k: number) => Promise<string>) {
    let k = 0;
    const made: { terminate: ReturnType<typeof vi.fn> }[] = [];
    createConfiguredTesseractWorker.mockImplementation(async () => {
      const engine = {
        setParameters: vi.fn(),
        terminate: vi.fn(),
        recognize: async (canvas: { width: number; height: number }) => {
          const text = await read(++k);
          const { width: w, height: h } = canvas;
          return {
            data: {
              text,
              hocr: hocr(w, h, [{ text, box: [40, 40, 160, 80] }]),
            },
          };
        },
      };
      made.push(engine);
      return engine;
    });
    return made;
  }
  const never = () => new Promise<never>(() => {});
  const after = <T>(ms: number, value: T) =>
    new Promise<T>((r) => setTimeout(() => r(value), ms));
  const wordsOf = async (bytes: Uint8Array) =>
    (await readBack(bytes)).map((p) => p.items.map((it) => it.str).join(''));

  it('reads several pages at once, and writes them in their order', async () => {
    let now = 0;
    let most = 0;
    // (the first ones take longest)
    const made = engines(async (k) => {
      most = Math.max(most, ++now);
      await after(60 - k * 8, null);
      now--;
      return `page${k}`;
    });
    const steps: number[] = [];
    const result = await performOcr(await scans(6), {
      ...options,
      workers: 3,
      onProgress: (_s, value) => steps.push(value),
    });
    expect(most).toBe(3);
    expect(made).toHaveLength(3);
    for (const e of made) expect(e.terminate).toHaveBeenCalledTimes(1);
    const all = [1, 2, 3, 4, 5, 6].map((k) => `page${k}`);
    expect(await wordsOf(result.pdfBytes)).toEqual(all);
    expect(result.fullText.trim().split(/\s+/)).toEqual(all);
    expect(Math.max(...steps)).toBeLessThanOrEqual(1);
  });

  it('starts another engine when one stops answering, and reads the page again', async () => {
    const made = engines((k) =>
      k === 2 ? never() : Promise.resolve(`read${k}`)
    );
    const result = await performOcr(await scans(3), {
      ...options,
      workers: 1,
      stallTimeoutMs: 40,
    });
    expect(result.warnings).toEqual([]);
    expect(await wordsOf(result.pdfBytes)).toEqual(['read1', 'read3', 'read4']);
    expect(made).toHaveLength(2);
    expect(made[0].terminate).toHaveBeenCalled();
  });

  it('draws without waiting for the screen, and again if that stops', async () => {
    engines(async (k) => `read${k}`);
    stuckRender.set(2, 1);
    const result = await performOcr(await scans(2), {
      ...options,
      workers: 1,
      drawTimeoutMs: 40,
    });
    expect(result.warnings).toEqual([]);
    expect(await wordsOf(result.pdfBytes)).toEqual(['read1', 'read2']);
    expect(renders.map((r) => r.page)).toEqual([1, 2, 2]);
    for (const { task } of renders) {
      expect(task._internalRenderTask._useRequestAnimationFrame).toBe(false);
      expect(task.onContinue).toBeTypeOf('function');
    }
  });

  it('cleans up after many pages, but never while one is being drawn', async () => {
    engines(async (k) => after(k % 3, `read${k}`));
    Object.assign(draws, { ms: 3, now: 0, cleanups: 0, atOnce: 0 });
    try {
      const result = await performOcr(await scans(60), {
        ...options,
        workers: 4,
      });
      expect(result.warnings).toEqual([]);
      expect((await wordsOf(result.pdfBytes)).every(Boolean)).toBe(true);
    } finally {
      draws.ms = 0;
    }
    // (twice looking for text, twice reading)
    expect(draws.cleanups).toBe(4);
    expect(draws.atOnce).toBe(0);
  });

  it('cleans up even if some page is always being drawn', async () => {
    // (reading takes no time: each reader draws one page after another)
    engines((k) => Promise.resolve(`read${k}`));
    Object.assign(draws, { ms: 8, now: 0, cleanups: 0, atOnce: 0 });
    try {
      await performOcr(await scans(110), { ...options, workers: 4 });
    } finally {
      draws.ms = 0;
    }
    // (every 25 pages, looking for text and reading)
    expect(draws.cleanups).toBe(8);
    expect(draws.atOnce).toBe(0);
  });

  it('gives a very large page longer before giving up on it', async () => {
    const large = async (k: number) => after(150, `read${k}`);
    const doc = await PDFDocument.create();
    doc.addPage([4000, 6000]);
    engines(large);
    const poster = await performOcr(await doc.save(), {
      ...options,
      workers: 1,
      stallTimeoutMs: 100,
    });
    expect(poster.warnings).toEqual([]);
    engines(large);
    const letter = await performOcr(await scans(1), {
      ...options,
      workers: 1,
      stallTimeoutMs: 100,
    });
    expect(letter.warnings.map((w) => w.kind)).toEqual(['recognize-timeout']);
  });

  it('draws a page as it shows on the screen, not as it prints', async () => {
    engines(async (k) => `read${k}`);
    await performOcr(await scans(1), { ...options, workers: 1 });
    // (a layer or a stamp can be on one and not on the other)
    expect(renders[0].params).not.toHaveProperty('intent');
    expect(renders[0].params).not.toHaveProperty('annotationMode');
  });

  it('PDF.js still has the switch for waiting for the screen', async () => {
    const pdfjs = await readFile('node_modules/pdfjs-dist/build/pdf.mjs', {
      encoding: 'utf8',
    });
    expect(pdfjs).toContain('_internalRenderTask = null;');
    expect(pdfjs).toMatch(/if \(this\._useRequestAnimationFrame\) \{/);
    expect(pdfjs).toContain('this.task.onContinue(this._scheduleNextBound)');
  });

  it('gives up on an engine that never comes back, keeping what was read', async () => {
    engines((k) => (k > 2 ? never() : Promise.resolve(`read${k}`)));
    const result = await performOcr(await scans(9), {
      ...options,
      workers: 1,
      stallTimeoutMs: 20,
    });
    expect((await wordsOf(result.pdfBytes)).slice(0, 3)).toEqual([
      'read1',
      'read2',
      '',
    ]);
    expect(result.warnings.map((w) => w.page)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(result.warnings.every((w) => w.kind === 'recognize-timeout')).toBe(
      true
    );
  });

  it('reads on with the engines there are when another cannot start', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    engines(async (k) => `read${k}`);
    const make = createConfiguredTesseractWorker.getMockImplementation()!;
    let n = 0;
    createConfiguredTesseractWorker.mockImplementation(async (...a) => {
      if (++n > 1) throw new Error('out of memory');
      return make(...a);
    });
    const result = await performOcr(await scans(4), { ...options, workers: 3 });
    expect(result.warnings).toEqual([]);
    expect((await wordsOf(result.pdfBytes)).every(Boolean)).toBe(true);
  });

  it('stops when told to, at once, with its engines', async () => {
    const made = engines(never);
    const stop = new AbortController();
    const run = performOcr(await scans(4), {
      ...options,
      workers: 2,
      signal: stop.signal,
    });
    setTimeout(() => stop.abort(), 60);
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(made).toHaveLength(2);
    for (const e of made) expect(e.terminate).toHaveBeenCalled();
    // (already stopped: nothing is started)
    createConfiguredTesseractWorker.mockClear();
    await expect(
      performOcr(await scans(1), { ...options, signal: stop.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(createConfiguredTesseractWorker).not.toHaveBeenCalled();
  });

  it('adds one font and one graphics state to a page, not one a word', async () => {
    const result = await performOcr(await makeDocument(), options);
    const doc = await PDFDocument.load(result.pdfBytes);
    const { Font, ExtGState } = doc.getPage(0).node.normalizedEntries();
    expect(Font.keys()).toHaveLength(1);
    expect(ExtGState.keys()).toHaveLength(1);
  });
});

describe('text a page already has', () => {
  it('joins PDF.js text items, lines kept', () => {
    expect(
      textOfItems([
        { str: 'Hello', hasEOL: true },
        { str: 'world' },
        {} /* marked content */,
      ])
    ).toBe('Hello\nworld');
  });

  it('counts as text from a short line up, not a page number or stamp', () => {
    expect(MIN_PAGE_TEXT_CHARS).toBe(20);
    expect(hasOwnText('12')).toBe(false);
    expect(hasOwnText('Page 3 of 10')).toBe(false);
    expect(hasOwnText('   \n\t  ')).toBe(false);
    expect(hasOwnText('a'.repeat(19))).toBe(false);
    expect(hasOwnText('a b c d e f g h i j k l m n o p q r s t')).toBe(true);
    expect(hasOwnText(TYPED)).toBe(true);
  });

  it('on a scan, counts as text only past a stamp or header', async () => {
    const scan = async () => ({ imageCover: 0.97, hiddenChars: 0 });
    const typed = async () => ({ imageCover: 0.1, hiddenChars: 0 });
    const readBefore = async () => ({ imageCover: 0.97, hiddenChars: 40 });
    const stamp = 'CONFIDENTIAL - ACME CAPITAL 0001234';
    expect(await isOwnTextEnough('12', scan)).toBe(false);
    expect(await isOwnTextEnough(stamp, scan)).toBe(false);
    expect(await isOwnTextEnough(stamp, typed)).toBe(true);
    // (an earlier OCR's text, never seen, on a scan with little on it)
    expect(await isOwnTextEnough(`${stamp} ${TYPED}`, readBefore)).toBe(true);
    const page = 'w'.repeat(MIN_SCAN_TEXT_CHARS);
    expect(await isOwnTextEnough(page, scan)).toBe(true);
    // (what the page draws is only looked at when it decides)
    const never = vi.fn(async () => ({ imageCover: 1, hiddenChars: 0 }));
    await isOwnTextEnough('12', never);
    await isOwnTextEnough(page, never);
    expect(never).not.toHaveBeenCalled();
  });

  it('measures what a page draws: pictures, and text not seen', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await PDFDocument.create();
    const png = await doc.embedPng(PIXEL_PNG);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc
      .addPage([600, 800])
      .drawImage(png, { x: 0, y: 0, width: 600, height: 800 });
    doc
      .addPage([600, 800])
      .drawImage(png, { x: 100, y: 100, width: 300, height: 200 });
    // (turned, and partly off the page)
    doc.addPage([600, 800]).drawImage(png, {
      x: 300,
      y: 0,
      width: 800,
      height: 400,
      rotate: degrees(90),
    });
    // Text: seen, fully transparent (as OCR writes it), invisible (mode 3)
    const texts = doc.addPage([600, 800]);
    texts.drawText('Seen text', { x: 50, y: 50, size: 12, font });
    texts.drawText('Transparent', {
      x: 50,
      y: 100,
      size: 12,
      font,
      opacity: 0,
    });
    texts.pushOperators(
      pushGraphicsState(),
      setTextRenderingMode(TextRenderingMode.Invisible)
    );
    texts.drawText('Mode three', { x: 50, y: 150, size: 12, font });
    texts.pushOperators(popGraphicsState());
    texts.drawText('Seen again', { x: 50, y: 200, size: 12, font });
    const pdf = await pdfjs.getDocument({ data: await doc.save() }).promise;
    const marks = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const p = await pdf.getPage(i);
      marks.push(pageMarksOf(await p.getOperatorList(), p.view, pdfjs.OPS));
    }
    await pdf.destroy();
    expect(marks[0].imageCover).toBeCloseTo(1, 3);
    expect(marks[1].imageCover).toBeCloseTo((300 * 200) / (600 * 800), 3);
    // (400 wide turned to the left of x 300, 800 tall clipped to the page)
    expect(marks[2].imageCover).toBeCloseTo((300 * 800) / (600 * 800), 3);
    expect(marks[3]).toEqual({
      imageCover: 0,
      hiddenChars: 'Transparent'.length + 'Modethree'.length,
    });
  });
});

describe('own text read again', () => {
  // A stamp along the bottom of a page shown 600 × 800, 10 points tall,
  // from x 50 to 250, its baseline 30 points from the bottom
  const quads = textQuadsOf(
    [
      {
        str: 'CONFIDENTIAL 0001234',
        transform: [10, 0, 0, 10, 50, 30],
        width: 200,
        height: 10,
      },
    ],
    (x, y) => [x, 800 - y]
  );
  const at = (text: string, x0: number, x1: number) => ({
    text,
    bbox: { x0, y0: 762, x1, y1: 771 },
  });

  it('places the text where it is seen', () => {
    expect(quads).toEqual([
      {
        str: 'CONFIDENTIAL 0001234',
        origin: [50, 770],
        along: [200, 0],
        up: [0, -10],
      },
    ]);
  });

  it('is a word on the text that reads as part of it', () => {
    expect(isOwnTextReadAgain(at('CONFIDENTIAL', 50, 160), quads)).toBe(true);
    expect(isOwnTextReadAgain(at('0O01234', 170, 250), quads)).toBe(true);
    // (stray marks on it)
    expect(isOwnTextReadAgain(at('—', 160, 168), quads)).toBe(true);
  });

  it('is not a word of the scan under the text, or away from it', () => {
    expect(isOwnTextReadAgain(at('agreement', 60, 150), quads)).toBe(false);
    expect(isOwnTextReadAgain(at('of', 100, 115), quads)).toBe(false);
    expect(
      isOwnTextReadAgain(
        { text: 'CONFIDENTIAL', bbox: { x0: 50, y0: 100, x1: 160, y1: 110 } },
        quads
      )
    ).toBe(false);
  });

  it('allows a misread letter in three', () => {
    expect(readsAsPartOf('CAPlTAL', 'ACME CAPITAL 0001234')).toBe(true);
    expect(readsAsPartOf('Acme-0001234', 'ACME-0001234')).toBe(true);
    expect(readsAsPartOf('of', 'CONFIDENTIAL')).toBe(false);
    expect(readsAsPartOf('invoice', 'CONFIDENTIAL')).toBe(false);
  });
});

describe('shownToPage', () => {
  const view = [30, 50, 330, 450]; // 300 × 400, from 30 50
  it.each([
    // turn, the page as shown (w × h): its bottom left and top right corners
    [0, { x: 30, y: 50 }, { x: 330, y: 450 }, 300, 400],
    [90, { x: 330, y: 50 }, { x: 30, y: 450 }, 400, 300],
    [180, { x: 330, y: 450 }, { x: 30, y: 50 }, 300, 400],
    [270, { x: 30, y: 450 }, { x: 330, y: 50 }, 400, 300],
  ])('turned %i°', (turn, bottomLeft, topRight, w, h) => {
    expect(shownToPage(0, 0, view, turn)).toEqual(bottomLeft);
    expect(shownToPage(w, h, view, turn)).toEqual(topRight);
  });
  it('takes turns past a full turn and below 0', () => {
    expect(shownToPage(10, 20, view, 450)).toEqual(
      shownToPage(10, 20, view, 90)
    );
    expect(shownToPage(10, 20, view, -90)).toEqual(
      shownToPage(10, 20, view, 270)
    );
  });
});
