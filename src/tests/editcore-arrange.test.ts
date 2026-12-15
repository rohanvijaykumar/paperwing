// @vitest-environment node
/**
 * Send to back and Bring to front in Edit text & images hold once the page
 * is saved (issue #94), whatever the page's content streams: one, an array
 * in the page, an array object it refers to, many, objects added in the
 * editor (which the engine writes into a stream of their own). Each case
 * does what the editor does (src/js/editcore/app.js arrangeSel), saves as
 * it saves, then reads the result back three ways: the order of the
 * drawing operators in the saved content (pdf-lib, not the engine), the
 * pixels a fresh engine draws, and the page's text as PDF.js reads it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from 'pdf-lib';
import { loadEditCore } from './helpers/editcore-harness';
import {
  consolidateContentArrays,
  joinContentStreams,
  protectFragileText,
  protectType3Text,
} from '../js/editcore/type3surgery.js';
import { protectPatternArtwork } from '../js/editcore/shadingsurgery.js';

/* The engine, as the editor drives it (only what these tests use) */
interface ArrangeEngine {
  pageIndex: number;
  open(bytes: Uint8Array): void;
  loadPage(i: number): void;
  close(): void;
  buildModel(): unknown;
  objectCount(): number;
  objectAt(i: number): { handle: number; index: number; type: number } | null;
  arrangeTarget(h: number, op: string): { idx: number; target: number } | null;
  arrangeObject(h: number, op: string): boolean;
  joinStreamsFor(
    h: number
  ): Promise<{ handle: number; reopened: boolean } | null>;
  insertImage(
    rgba: Uint8Array,
    w: number,
    h: number,
    x: number,
    y: number,
    ww: number,
    hh: number
  ): number;
  historyBeginStep(label: string): void;
  historyEndStep(): void;
  historyNoteZOrder(h: number): void;
  historyNoteInsert(h: number): void;
  historyUndo(): boolean;
  historyRedo(): boolean;
  setType3Seg(seg: unknown): void;
  setFragilePages(pages: number[]): void;
  save(opts?: unknown): Uint8Array | null;
  saveSpliced(opts?: unknown): Promise<Uint8Array | null>;
  renderPage(scale: number): {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  };
}

const OBJ = { TEXT: 1, PATH: 2, IMAGE: 3 } as const;
const W = 300;

async function engine(): Promise<ArrangeEngine> {
  const { PdfEngine } = (await loadEditCore()) as unknown as {
    PdfEngine: { create(): Promise<ArrangeEngine> };
  };
  return PdfEngine.create();
}

/* Pages: a red square (50..150), black HELLO at y 200, a blue image over
   both (40..260). Their operators go into the streams given. */
const RECT = '1 0 0 rg 50 50 100 100 re f\n';
const TEXT = 'BT /F1 40 Tf 0 0 0 rg 50 200 Td (HELLO) Tj ET\n';
const IMG = 'q 220 0 0 220 40 40 cm /Im1 Do Q\n';
const INLINE_IMG =
  'q 220 0 0 220 40 40 cm BI /W 2 /H 2 /CS /RGB /BPC 8 /F /AHx ID 0000FF0000FF0000FF0000FF> EI Q\n';

type Layout = 'single' | 'inline' | 'indirect';

async function makePdf(
  streams: string[],
  layout: Layout = streams.length > 1 ? 'inline' : 'single',
  opts: { hexFilter?: boolean } = {}
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([W, W]);
  const ctx = doc.context;
  const font = ctx.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: 'Helvetica',
  });
  const px = new Uint8Array(4 * 4 * 3);
  for (let i = 0; i < 16; i++) px.set([0, 0, 255], i * 3);
  const img = ctx.flateStream(px, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: 4,
    Height: 4,
    ColorSpace: 'DeviceRGB',
    BitsPerComponent: 8,
  });
  page.node.set(
    PDFName.of('Resources'),
    ctx.obj({
      Font: { F1: ctx.register(font) },
      XObject: { Im1: ctx.register(img) },
    })
  );
  const refs = streams.map((s) => {
    if (!opts.hexFilter) return ctx.register(ctx.stream(s));
    const hex =
      [...s]
        .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join('') + '>';
    return ctx.register(ctx.stream(hex, { Filter: 'ASCIIHexDecode' }));
  });
  page.node.set(
    PDFName.of('Contents'),
    layout === 'single'
      ? refs[0]
      : layout === 'indirect'
        ? ctx.register(ctx.obj(refs))
        : ctx.obj(refs)
  );
  return doc.save({ useObjectStreams: false });
}

/** The page's content streams as pdf-lib reads them */
async function contentStreams(bytes: Uint8Array, pageIndex = 0) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const node = doc.getPage(pageIndex).node;
  let c = node.get(PDFName.of('Contents'));
  if (c instanceof PDFRef) c = doc.context.lookup(c);
  const list = c instanceof PDFArray ? c.asArray() : [c];
  return list.map((r) => {
    const s = (r instanceof PDFRef ? doc.context.lookup(r) : r) as PDFRawStream;
    return new TextDecoder('latin1').decode(decodePDFRawStream(s).decode());
  });
}

/** What's drawn, in order, read from the saved content (not by the
 *  engine): I image, P filled path, T text; repeats collapsed */
async function drawOrder(bytes: Uint8Array): Promise<string> {
  const all = (await contentStreams(bytes)).join('\n');
  let out = '';
  const push = (k: string) => {
    if (!out.endsWith(k)) out += k;
  };
  const tokens = all
    .replace(/\((?:\\.|[^\\)])*\)/g, ' () ')
    .replace(/ID\s[\s\S]*?\sEI\b/g, ' EI ')
    .split(/[\s[\]<>]+/);
  for (const t of tokens) {
    if (t === 'Do' || t === 'EI') push('I');
    else if (/^(f\*?|F|B\*?|b\*?)$/.test(t)) push('P');
    else if (t === 'BT') push('T');
  }
  return out;
}

/** The engine's order of the page's objects */
function objectOrder(eng: ArrangeEngine): string {
  let out = '';
  for (let i = 0; i < eng.objectCount(); i++) {
    const t = eng.objectAt(i)?.type;
    out +=
      t === OBJ.TEXT ? 'T' : t === OBJ.PATH ? 'P' : t === OBJ.IMAGE ? 'I' : '?';
  }
  return out;
}

/** What a fresh engine draws: the colour in the square (clear of the
 *  image's edge) and how much of HELLO shows */
async function drawn(bytes: Uint8Array) {
  const eng = await engine();
  eng.open(bytes);
  eng.loadPage(0);
  const r = eng.renderPage(1);
  const at = (x: number, y: number) => {
    const i = ((r.height - y) * r.width + x) * 4;
    return [r.data[i], r.data[i + 1], r.data[i + 2]];
  };
  const name = ([R, G, B]: number[]) =>
    R > 200 && G < 60 && B < 60
      ? 'red'
      : B > 200 && R < 60 && G < 60
        ? 'blue'
        : R < 60 && G < 60 && B < 60
          ? 'black'
          : R > 200 && G > 200 && B > 200
            ? 'white'
            : `${R},${G},${B}`;
  let ink = 0;
  for (let y = 205; y < 230; y++)
    for (let x = 52; x < 160; x++) if (name(at(x, y)) === 'black') ink++;
  const out = {
    square: name(at(100, 100)),
    textInk: ink,
    order: objectOrder(eng),
  };
  eng.close();
  return out;
}

/** The page's text as PDF.js reads it */
async function pageText(bytes: Uint8Array, pageIndex = 0): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const tc = await (await doc.getPage(pageIndex + 1)).getTextContent();
  await doc.destroy();
  return tc.items
    .map((it) => ('str' in it ? it.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Opens `bytes` as the editor does (openFile): content arrays joined
 *  (unless `raw`), pattern artwork and Type3 and fragile text protected */
async function openAsEditor(bytes: Uint8Array, raw = false, pageIndex = 0) {
  const eng = await engine();
  if (!raw) bytes = (await consolidateContentArrays(bytes)) ?? bytes;
  bytes = (await protectPatternArtwork(bytes)) ?? bytes;
  const t3 = await protectType3Text(bytes);
  if (t3) bytes = t3.bytes;
  const fragile = await protectFragileText(bytes);
  if (fragile) bytes = fragile.bytes;
  eng.open(bytes);
  if (t3) eng.setType3Seg(t3.seg);
  if (fragile) eng.setFragilePages(fragile.pages);
  eng.loadPage(pageIndex);
  eng.buildModel();
  return eng;
}

const handleOf = (eng: ArrangeEngine, type: number, nth = 0) => {
  let seen = 0;
  for (let i = 0; i < eng.objectCount(); i++) {
    const o = eng.objectAt(i);
    if (o?.type === type && seen++ === nth) return o.handle;
  }
  throw new Error(`no object of type ${type}`);
};

/** Send to back / Bring to front as the editor does it (arrangeSel) */
async function arrange(eng: ArrangeEngine, handle: number, op: string) {
  const at = eng.arrangeTarget(handle, op);
  if (!at || at.idx === at.target)
    return { handle, reopened: false, moved: false };
  const joined = await eng.joinStreamsFor(handle);
  if (!joined?.handle) throw new Error('arrange: the page could not be joined');
  if (!joined.reopened) {
    eng.historyBeginStep('arrange');
    eng.historyNoteZOrder(joined.handle);
  }
  const moved = eng.arrangeObject(joined.handle, op);
  if (!joined.reopened) eng.historyEndStep();
  return { ...joined, moved };
}

function blueImage(eng: ArrangeEngine) {
  const rgba = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) rgba.set([0, 0, 255, 255], i * 4);
  // model coordinates: y from the top
  const h = eng.insertImage(rgba, 4, 4, 40, 40, 220, 220);
  expect(h).toBeTruthy();
  return h;
}

const saveAsEditor = async (eng: ArrangeEngine) => {
  const out = await eng.saveSpliced();
  expect(out).toBeTruthy();
  return out!;
};

const noMarkLeft = (bytes: Uint8Array) =>
  expect(new TextDecoder('latin1').decode(bytes)).not.toContain('PWArrange');

describe('joining content streams', () => {
  it('joins an array in the page and an array object, in order', async () => {
    for (const layout of ['inline', 'indirect'] as const) {
      const pdf = await makePdf([RECT, TEXT, IMG], layout);
      const r = await joinContentStreams(pdf);
      expect(r?.joined).toEqual([0]);
      const streams = await contentStreams(r!.bytes);
      expect(streams).toHaveLength(1);
      expect(await drawOrder(r!.bytes)).toBe('PTI');
      expect(await drawn(r!.bytes)).toEqual(await drawn(pdf));
    }
  });

  it('leaves one-stream pages, and only joins the pages asked for', async () => {
    expect(
      await joinContentStreams(await makePdf([RECT + TEXT + IMG]))
    ).toBeNull();
    const pdf = await makePdf([RECT, TEXT, IMG], 'indirect');
    const none = await joinContentStreams(pdf, [3]);
    expect(none).toBeNull();
  });

  it('says which pages it could not read, and leaves encrypted files', async () => {
    const hex = await makePdf([RECT, TEXT, IMG], 'indirect', {
      hexFilter: true,
    });
    const r = await joinContentStreams(hex);
    expect(r?.joined).toEqual([]);
    expect(r?.failed).toEqual([0]);
    const enc = new TextEncoder().encode(
      new TextDecoder('latin1')
        .decode(await makePdf([RECT, TEXT]))
        .replace('trailer\n<<', 'trailer\n<< /Encrypt 99 0 R')
    );
    expect(await joinContentStreams(enc)).toBeNull();
  });

  it('opens a page with an array object as one stream', async () => {
    const pdf = await makePdf([RECT, TEXT, IMG], 'indirect');
    const joined = await consolidateContentArrays(pdf);
    expect(joined).toBeTruthy();
    expect(await contentStreams(joined!)).toHaveLength(1);
  });
});

describe('Send to back and Bring to front hold once saved (#94)', () => {
  const cases: [string, string[], Layout, boolean][] = [
    ['one stream', [RECT + TEXT + IMG], 'single', false],
    ['an array in the page', [RECT + TEXT, IMG], 'inline', false],
    ['an array object', [RECT + TEXT, IMG], 'indirect', false],
    ['many streams', [RECT, TEXT, 'q\n', IMG, 'Q\n', ' '], 'inline', false],
    // as if not joined when opened (a big file), so joined on the move
    [
      'an array in the page, not joined at open',
      [RECT + TEXT, IMG],
      'inline',
      true,
    ],
    [
      'an array object, not joined at open',
      [RECT, TEXT, IMG],
      'indirect',
      true,
    ],
  ];
  for (const [what, streams, layout, raw] of cases) {
    it(`an original image to the back: ${what}`, async () => {
      const pdf = await makePdf(streams, layout);
      const before = await drawn(pdf);
      expect(before.square).toBe('blue');
      expect(before.textInk).toBe(0);
      const eng = await openAsEditor(pdf, raw);
      const r = await arrange(eng, handleOf(eng, OBJ.IMAGE), 'back');
      expect(r.moved).toBe(true);
      expect(objectOrder(eng)).toBe('IPT');
      const out = await saveAsEditor(eng);
      eng.close();
      expect(await drawOrder(out)).toBe('IPT');
      const after = await drawn(out);
      expect(after.square).toBe('red');
      expect(after.textInk).toBeGreaterThan(300);
      expect(await pageText(out)).toBe('HELLO');
      noMarkLeft(out);
    });
  }

  it('an inline image to the back, two streams not joined at open', async () => {
    const pdf = await makePdf([RECT + TEXT, INLINE_IMG], 'inline');
    const eng = await openAsEditor(pdf, true);
    await arrange(eng, handleOf(eng, OBJ.IMAGE), 'back');
    const out = await saveAsEditor(eng);
    eng.close();
    expect(await drawOrder(out)).toBe('IPT');
    expect((await drawn(out)).square).toBe('red');
  });

  it('Bring to front: an image drawn first, in a stream of its own', async () => {
    for (const raw of [false, true]) {
      const pdf = await makePdf([IMG, RECT + TEXT], 'indirect');
      expect((await drawn(pdf)).square).toBe('red');
      const eng = await openAsEditor(pdf, raw);
      const r = await arrange(eng, handleOf(eng, OBJ.IMAGE), 'front');
      expect(r.reopened).toBe(raw);
      const out = await saveAsEditor(eng);
      eng.close();
      expect(await drawOrder(out)).toBe('PTI');
      const after = await drawn(out);
      expect(after.square).toBe('blue');
      expect(after.textInk).toBe(0);
    }
  });

  it('a shape to the back, across streams', async () => {
    const pdf = await makePdf([IMG, RECT], 'indirect');
    const eng = await openAsEditor(pdf, true);
    await arrange(eng, handleOf(eng, OBJ.PATH), 'back');
    const out = await saveAsEditor(eng);
    eng.close();
    expect(await drawOrder(out)).toBe('PI');
    expect((await drawn(out)).square).toBe('blue');
  });

  it('an image added in the editor, to the back (saved before, or not)', async () => {
    for (const savedBetween of [false, true]) {
      const pdf = await makePdf([RECT + TEXT]);
      const eng = await openAsEditor(pdf);
      const img = blueImage(eng);
      let h = img;
      if (savedBetween) {
        // (an edit goes into the document before the next one: a save)
        const mid = await saveAsEditor(eng);
        expect(await drawOrder(mid)).toBe('PTI');
        expect((await contentStreams(mid)).length).toBe(2);
      }
      expect((await drawn((await eng.saveSpliced())!)).square).toBe('blue');
      const r = await arrange(eng, h, 'back');
      expect(r.reopened).toBe(true);
      h = r.handle;
      expect(objectOrder(eng)).toBe('IPT');
      const out = await saveAsEditor(eng);
      expect(await drawOrder(out)).toBe('IPT');
      expect((await drawn(out)).square).toBe('red');
      expect(await contentStreams(out)).toHaveLength(1);
      noMarkLeft(out);
      // and back to the front again
      const r2 = await arrange(eng, h, 'front');
      expect(r2.moved).toBe(true);
      const out2 = await saveAsEditor(eng);
      eng.close();
      expect(await drawOrder(out2)).toBe('PTI');
      expect((await drawn(out2)).square).toBe('blue');
    }
  });

  it('repeated moves, a save after each, two images and a square', async () => {
    const pdf = await makePdf([RECT, TEXT], 'indirect');
    const eng = await openAsEditor(pdf, true);
    let img = blueImage(eng);
    await saveAsEditor(eng);
    const steps: [string, string, string][] = [
      // op, saved order, colour in the square
      ['back', 'IPT', 'red'],
      ['front', 'PTI', 'blue'],
      ['back', 'IPT', 'red'],
      ['back', 'IPT', 'red'],
      ['front', 'PTI', 'blue'],
      ['front', 'PTI', 'blue'],
    ];
    for (const [op, order, colour] of steps) {
      const r = await arrange(eng, img, op);
      img = r.handle;
      const out = await saveAsEditor(eng);
      expect(await drawOrder(out)).toBe(order);
      expect((await drawn(out)).square).toBe(colour);
    }
    eng.close();
  });

  it("the engine's undo and redo of a move (one stream)", async () => {
    const pdf = await makePdf([RECT + TEXT + IMG]);
    const eng = await openAsEditor(pdf);
    const r = await arrange(eng, handleOf(eng, OBJ.IMAGE), 'back');
    expect(r.reopened).toBe(false);
    expect(await drawOrder((await eng.saveSpliced())!)).toBe('IPT');
    expect(eng.historyUndo()).toBe(true);
    expect(objectOrder(eng)).toBe('PTI');
    expect(await drawOrder((await eng.saveSpliced())!)).toBe('PTI');
    expect(eng.historyRedo()).toBe(true);
    expect(await drawOrder((await eng.saveSpliced())!)).toBe('IPT');
    eng.close();
  });

  it('nothing to do: already at the back, or at the front', async () => {
    const pdf = await makePdf([IMG, RECT + TEXT], 'indirect');
    const eng = await openAsEditor(pdf, true);
    const h = handleOf(eng, OBJ.IMAGE);
    const at = eng.arrangeTarget(h, 'back');
    expect(at?.idx).toBe(at?.target);
    eng.close();
  });

  it('streams that cannot be read are written out again, then joined', async () => {
    const pdf = await makePdf([RECT + TEXT, IMG], 'indirect', {
      hexFilter: true,
    });
    const eng = await openAsEditor(pdf, false);
    const r = await arrange(eng, handleOf(eng, OBJ.IMAGE), 'back');
    expect(r.reopened).toBe(true);
    const out = await saveAsEditor(eng);
    eng.close();
    expect(await drawOrder(out)).toBe('IPT');
    expect((await drawn(out)).square).toBe('red');
  });

  it('marked content (a tagged page) keeps its marks', async () => {
    const tagged =
      '/P <</MCID 0>> BDC ' +
      TEXT +
      'EMC\n/Figure <</MCID 1>> BDC ' +
      IMG +
      'EMC\n';
    const pdf = await makePdf([RECT, tagged], 'indirect');
    const eng = await openAsEditor(pdf, true);
    await arrange(eng, handleOf(eng, OBJ.IMAGE), 'back');
    const out = await saveAsEditor(eng);
    eng.close();
    const content = (await contentStreams(out)).join('\n');
    expect(content).toMatch(/\/Figure\s*<<\s*\/MCID 1\s*>>\s*BDC/);
    expect(content).toMatch(/\/P\s*<<\s*\/MCID 0\s*>>\s*BDC/);
    expect(await drawOrder(out)).toBe('IPT');
    noMarkLeft(out);
  });
});

/** How the page looks, drawn by a fresh engine */
async function picture(bytes: Uint8Array, pageIndex: number) {
  const eng = await engine();
  eng.open(bytes);
  eng.loadPage(pageIndex);
  const r = eng.renderPage(1);
  const out = { width: r.width, height: r.height, data: r.data.slice() };
  eng.close();
  return out;
}

/** Share of pixels that differ visibly */
function differs(
  a: { width: number; height: number; data: Uint8ClampedArray },
  b: { width: number; height: number; data: Uint8ClampedArray }
) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 48) n++;
  }
  return n / (a.width * a.height);
}

describe('pages from real files, joined and saved', () => {
  // (the test corpus, desktop/bench/corpus: where PW_CORPUS says, else
  // beside the checkout; skipped where it isn't)
  const corpus = process.env.PW_CORPUS || `${process.cwd()}/../test-pdfs`;
  const files: [string, number][] = [
    // (Type3 text, three scripts)
    ['text-and-search/multilingual-scripts.pdf', 0],
    ['text-and-search/multilingual-scripts.pdf', 2],
    ['large/heavy-vector-40-pages.pdf', 3],
    ['structure/incremental-updates-3-revisions.pdf', 0],
  ];
  const read = (f: string) => {
    try {
      return new Uint8Array(readFileSync(`${corpus}/${f}`));
    } catch {
      return null;
    }
  };

  /** The page's content split over an array object of streams (as a
   *  stamping tool leaves it) */
  async function splitContent(bytes: Uint8Array, pageIndex: number) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const node = doc.getPage(pageIndex).node;
    const whole = (await contentStreams(bytes, pageIndex)).join('\n');
    const ctx = doc.context;
    const parts = ['q\n', whole, '\nQ\n', ' '];
    const refs = parts.map((p) => ctx.register(ctx.flateStream(p)));
    node.set(PDFName.of('Contents'), ctx.register(ctx.obj(refs)));
    return doc.save({ useObjectStreams: false });
  }

  for (const [f, pageIndex] of files) {
    it(`${f} page ${pageIndex + 1}: a new image sent to the back, text and drawing unchanged`, async () => {
      const original = read(f);
      if (!original) return; // (the corpus isn't on this machine)
      const pdf = await splitContent(original, pageIndex);
      const textBefore = await pageText(pdf, pageIndex);
      const eng = await openAsEditor(pdf, true, pageIndex);
      const n = eng.objectCount();
      const rgba = new Uint8Array(4 * 4 * 4).fill(255);
      const img = eng.insertImage(rgba, 4, 4, 0, 0, 1, 1);
      eng.historyNoteInsert(img);
      const r = await arrange(eng, img, 'back');
      expect(r.reopened).toBe(true);
      expect(eng.objectCount()).toBe(n + 1);
      expect(eng.objectAt(0)?.handle).toBe(r.handle);
      const out = await saveAsEditor(eng);
      eng.close();
      expect(await contentStreams(out, pageIndex)).toHaveLength(1);
      expect(await pageText(out, pageIndex)).toBe(textBefore);
      expect(
        differs(await picture(pdf, pageIndex), await picture(out, pageIndex))
      ).toBeLessThan(0.002);
      // (a file with Type3 text is saved as an update of the one read in,
      // so earlier revisions stay in it, unused: the page's own content)
      const content = (await contentStreams(out, pageIndex)).join('\n');
      expect(content).not.toContain('PWArrange');
    });
  }
});
