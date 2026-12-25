/**
 * Fill & Sign's signatures from pictures (#100): the picture is kept, its
 * paper made transparent with soft edges (inkAlpha), saved and read back
 * as the picture, and written into the PDF as an image with its
 * transparency. Outline signatures (typed, drawn, saved by earlier builds)
 * still read back as before.
 */
import { deflateSync } from 'zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from 'pdf-lib';
import {
  hasOwnAlpha,
  inkAlpha,
  MAX_SIDE,
  readSigImage,
  readSize,
  type SigImage,
} from '../acro/tools/custom/sign-pdf-image';
import {
  inkBox,
  inkOfImage,
  type Ink,
} from '../acro/tools/custom/sign-pdf-ink';
import {
  MAX_SAVED,
  savedInk,
  savedSigs,
  saveSig,
} from '../acro/tools/custom/sign-pdf-saved';
import { writeItems } from '../acro/tools/custom/sign-pdf-write';

/* Pictures --------------------------------------------------------------- */

/** An RGBA picture filled with one colour */
function picture(w: number, h: number, rgba = [255, 255, 255, 255]) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < px.length; i += 4) px.set(rgba, i);
  return px;
}

/** A ring (the inside of an "o" or an "a"), its edge antialiased: how much
 *  of each pixel it covers, 0 to 1 */
function ringCover(
  x: number,
  y: number,
  cx: number,
  cy: number,
  r: number,
  thick: number
) {
  // (4 × 4 samples per pixel)
  let n = 0;
  for (let sy = 0; sy < 4; sy++)
    for (let sx = 0; sx < 4; sx++) {
      const d = Math.hypot(x + (sx + 0.5) / 4 - cx, y + (sy + 0.5) / 4 - cy);
      if (Math.abs(d - r) <= thick / 2) n++;
    }
  return n / 16;
}

/** Ink over paper: each pixel `cover` of the ink's colour */
function paint(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  cover: (x: number, y: number) => number,
  ink: number[]
) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = cover(x, y);
      if (!a) continue;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++)
        px[i + c] = Math.round(px[i + c] * (1 - a) + ink[c] * a);
    }
}

/** A repeatable random number, 0 to 1 */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const at = (px: Uint8ClampedArray, w: number, x: number, y: number) =>
  Array.from(px.slice((y * w + x) * 4, (y * w + x) * 4 + 4));

describe('inkAlpha: the paper made transparent', () => {
  it('a black pen line on white: the paper clear, the line solid, its edge soft', () => {
    const w = 120;
    const h = 120;
    const px = picture(w, h);
    const cover = (x: number, y: number) => ringCover(x, y, 60, 60, 30, 6);
    paint(px, w, h, cover, [0, 0, 0]);
    const found = inkAlpha(px, w, h);
    expect(found.empty).toBe(false);
    expect(found.tint).toBe(true);
    expect(found.ink.every((c) => c < 10)).toBe(true);
    // The paper, outside and inside the ring (an "o" isn't filled in)
    expect(at(px, w, 2, 2)[3]).toBe(0);
    expect(at(px, w, 60, 60)[3]).toBe(0);
    // The line: solid
    expect(at(px, w, 90, 60)[3]).toBe(255);
    // Its edge: in between, as much as the pixel is covered
    let soft = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = cover(x, y);
        const a = at(px, w, x, y)[3] / 255;
        expect(Math.abs(a - c)).toBeLessThan(0.08);
        if (a > 0.1 && a < 0.9) soft++;
      }
    expect(soft).toBeGreaterThan(50);
    // Only the part with ink on it, a pixel round it
    expect(found.box).toEqual({ x: 26, y: 26, w: 68, h: 68 });
  });

  it('a photo: grey paper, a shadow across it, grain, a thin pen line', () => {
    const w = 300;
    const h = 160;
    const px = new Uint8ClampedArray(w * h * 4);
    const rnd = random(7);
    const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // (paper from 215 down to 170, a little warm, with grain)
        const base = 215 - (45 * x) / w + gauss() * 5;
        const i = (y * w + x) * 4;
        px[i] = base + 4;
        px[i + 1] = base;
        px[i + 2] = base - 6;
        px[i + 3] = 255;
      }
    const ring = (x: number, y: number) => ringCover(x, y, 150, 80, 40, 3);
    // (a 1.5-pixel underline)
    const line = (x: number, y: number) =>
      x >= 40 && x < 260 ? (y === 140 ? 1 : y === 141 ? 0.5 : 0) : 0;
    paint(px, w, h, (x, y) => Math.max(ring(x, y), line(x, y)), [40, 42, 60]);
    const found = inkAlpha(px, w, h);
    expect(found.empty).toBe(false);
    expect(found.tint).toBe(true);
    // All the paper, light and shaded, is clear
    let paper = 0;
    let stray = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (ring(x, y) || line(x, y) || ring(x + 1, y) || ring(x - 1, y))
          continue;
        if (Math.abs(y - 140.5) < 2.5 && x > 37 && x < 263) continue;
        paper++;
        if (at(px, w, x, y)[3] > 0) stray++;
      }
    expect(stray / paper).toBeLessThan(0.002);
    // Inside the ring: clear
    expect(at(px, w, 150, 80)[3]).toBe(0);
    // The thin underline: unbroken, solid enough to see all along
    for (let x = 40; x < 260; x++)
      expect(at(px, w, x, 140)[3]).toBeGreaterThan(170);
    // The ring's line, on light and shaded paper alike
    expect(at(px, w, 110, 80)[3]).toBeGreaterThan(200);
    expect(at(px, w, 190, 80)[3]).toBeGreaterThan(200);
    // The ink's colour (one colour, kept for the whole shape)
    expect(found.ink[2]).toBeGreaterThan(found.ink[0]);
    expect(at(px, w, 110, 80).slice(0, 3)).toEqual(found.ink);
  });

  it('a transparent PNG keeps its own transparency', () => {
    const w = 60;
    const h = 40;
    const px = picture(w, h, [0, 0, 0, 0]);
    for (let x = 5; x < 55; x++) {
      px.set([20, 30, 150, 255], (20 * w + x) * 4);
      px.set([20, 30, 150, 120], (21 * w + x) * 4);
      px.set([20, 30, 150, 40], (22 * w + x) * 4);
    }
    const before = Uint8ClampedArray.from(px);
    expect(hasOwnAlpha(px)).toBe(true);
    const found = inkAlpha(px, w, h);
    expect(found.empty).toBe(false);
    expect(found.tint).toBe(true);
    for (let i = 3; i < px.length; i += 4) expect(px[i]).toBe(before[i]);
    expect(found.box).toEqual({ x: 4, y: 19, w: 52, h: 5 });
  });

  it('white ink on transparency is kept (not taken for paper)', () => {
    const w = 40;
    const h = 20;
    const px = picture(w, h, [0, 0, 0, 0]);
    for (let x = 5; x < 35; x++) px.set([255, 255, 255, 255], (10 * w + x) * 4);
    inkAlpha(px, w, h);
    expect(at(px, w, 20, 10)).toEqual([255, 255, 255, 255]);
  });

  it('a picture in more than one colour keeps its colours', () => {
    const w = 100;
    const h = 60;
    const px = picture(w, h);
    paint(
      px,
      w,
      h,
      (x, y) => (x > 10 && x < 45 && y > 20 && y < 40 ? 1 : 0),
      [220, 30, 30]
    );
    paint(
      px,
      w,
      h,
      (x, y) => (x > 55 && x < 90 && y > 20 && y < 40 ? 1 : 0),
      [30, 60, 220]
    );
    // (and a light yellow: lighter than the paper in no channel but one)
    paint(
      px,
      w,
      h,
      (x, y) => (x > 10 && x < 90 && y > 45 && y < 55 ? 1 : 0),
      [255, 240, 90]
    );
    const found = inkAlpha(px, w, h);
    expect(found.tint).toBe(false);
    expect(at(px, w, 20, 30)).toEqual([220, 30, 30, 255]);
    expect(at(px, w, 70, 30)).toEqual([30, 60, 220, 255]);
    // (the yellow: partly see-through, but over white just as it was)
    const [r, g, b, a] = at(px, w, 50, 50);
    const over = [r, g, b].map((c) => (c * a + 255 * (255 - a)) / 255);
    expect(a).toBeGreaterThan(150);
    over.forEach((c, i) =>
      expect(Math.abs(c - [255, 240, 90][i])).toBeLessThan(3)
    );
  });

  it('a light single colour is not taken for a dark pen', () => {
    const w = 60;
    const h = 30;
    const px = picture(w, h);
    paint(
      px,
      w,
      h,
      (x, y) => (x > 5 && x < 55 && y > 10 && y < 20 ? 1 : 0),
      [250, 200, 60]
    );
    expect(inkAlpha(px, w, h).tint).toBe(false);
  });

  it('nothing but paper (and its grain) is empty', () => {
    const w = 80;
    const h = 50;
    const px = picture(w, h);
    const rnd = random(3);
    for (let i = 0; i < px.length; i += 4) {
      const v = 230 + Math.round((rnd() - 0.5) * 12);
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    expect(inkAlpha(px, w, h).empty).toBe(true);
    expect(inkAlpha(picture(10, 10), 10, 10).empty).toBe(true);
  });

  it('a faint speck goes, a solid dot (an "i"\'s) stays', () => {
    const w = 200;
    const h = 100;
    const px = picture(w, h);
    paint(
      px,
      w,
      h,
      (x, y) => (y === 50 && x > 20 && x < 180 ? 1 : 0),
      [0, 0, 0]
    );
    // (a faint speck, far off)
    paint(px, w, h, (x, y) => (x === 190 && y === 5 ? 0.35 : 0), [0, 0, 0]);
    // (a solid dot)
    paint(
      px,
      w,
      h,
      (x, y) => (x >= 100 && x < 102 && y >= 40 && y < 42 ? 1 : 0),
      [0, 0, 0]
    );
    const found = inkAlpha(px, w, h);
    expect(at(px, w, 190, 5)[3]).toBe(0);
    expect(at(px, w, 100, 40)[3]).toBe(255);
    expect(found.box.y).toBe(39);
    expect(found.box.x + found.box.w).toBeLessThan(185);
  });
});

describe('readSize', () => {
  it('keeps a picture at its own size, a very big one at most MAX_SIDE', () => {
    expect(readSize(1400, 500)).toEqual({ width: 1400, height: 500 });
    expect(readSize(6000, 3000)).toEqual({ width: MAX_SIDE, height: 1000 });
    expect(readSize(1000, 4000)).toEqual({ width: 500, height: MAX_SIDE });
    // (a drawing has no size of its own: drawn big)
    expect(readSize(300, 100, true)).toEqual({ width: MAX_SIDE, height: 667 });
  });
});

/* A PNG, for saving and writing ------------------------------------------ */

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(Buffer.from(type, 'latin1'), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** RGBA pixels as a PNG data URL */
function pngUrl(px: Uint8ClampedArray, w: number, h: number): string {
  const head = new Uint8Array(13);
  const v = new DataView(head.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = new Uint8Array(h * (w * 4 + 1));
  for (let y = 0; y < h; y++)
    rows.set(px.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array()),
  ];
  return `data:image/png;base64,${Buffer.concat(parts).toString('base64')}`;
}

/** A signature picture: a soft-edged ring, 1-colour */
function ringImage(w = 90, h = 50): SigImage {
  const px = picture(w, h, [0, 0, 0, 0]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = ringCover(x, y, w / 2, h / 2, 18, 4);
      if (a) px.set([20, 20, 30, Math.round(a * 255)], (y * w + x) * 4);
    }
  return { src: pngUrl(px, w, h), width: w, height: h, tint: true };
}

/* Saved signatures -------------------------------------------------------- */

// (PDF.js packs outlines with Uint8Array's base64 methods, which Chromium
// has and this Node may not)
const U8 = Uint8Array as unknown as {
  prototype: { toBase64?: (this: Uint8Array) => string };
  fromBase64?: (s: string) => Uint8Array;
};
U8.prototype.toBase64 ??= function (this: Uint8Array) {
  return Buffer.from(this).toString('base64');
};
U8.fromBase64 ??= (s: string) => new Uint8Array(Buffer.from(s, 'base64'));

const STORE = 'paperwing:fill-sign:signatures';

describe('saved signatures', () => {
  beforeEach(() => localStorage.clear());

  it('a picture is saved as the picture, and reads back the same', async () => {
    const image = ringImage();
    const saved = await saveSig(
      'signature',
      inkOfImage(image),
      'My signature',
      '#1a2b3c'
    );
    expect(saved).not.toBeNull();
    const raw = JSON.parse(localStorage.getItem(STORE)!);
    expect(raw).toHaveLength(1);
    expect(raw[0].image).toEqual(image);
    expect(raw[0].data).toBe('');
    expect(raw[0].color).toBe('#1a2b3c');

    const list = savedSigs('signature');
    expect(list).toHaveLength(1);
    const ink = (await savedInk(list[0])) as Ink;
    expect(ink.image).toEqual(image);
    expect(ink.curves).toEqual([]);
    expect(inkBox(ink)).toEqual({ x: 0, y: 0, w: 90, h: 50 });
  });

  it('at most MAX_SAVED, pictures or not', async () => {
    for (let i = 0; i < MAX_SAVED; i++)
      expect(
        await saveSig('initials', inkOfImage(ringImage()), `i${i}`, '#000000')
      ).not.toBeNull();
    expect(
      await saveSig('initials', inkOfImage(ringImage()), 'more', '#000000')
    ).toBeNull();
    expect(savedSigs('initials')).toHaveLength(MAX_SAVED);
  });

  it('a broken saved picture is left out', () => {
    localStorage.setItem(
      STORE,
      JSON.stringify([
        { id: 'a', description: '', data: '', image: { src: 'nope' } },
        { id: 'b', description: '', data: '' },
        {
          id: 'c',
          description: '',
          data: '',
          image: { src: 'data:image/png;base64,AA', width: 0, height: 5 },
        },
      ])
    );
    expect(savedSigs('signature')).toEqual([]);
    expect(
      readSigImage({ src: 'data:image/png;base64,AA', width: 3, height: 4 })
    ).toEqual({
      src: 'data:image/png;base64,AA',
      width: 3,
      height: 4,
      tint: false,
    });
  });

  it('outline signatures (typed, drawn, from earlier builds) still read back', async () => {
    const typed: Ink = {
      areContours: true,
      curves: [[10, 10, 90, 10, 90, 40, 10, 40]],
      width: 100,
      height: 50,
      thickness: 0,
    };
    const drawn: Ink = {
      areContours: false,
      curves: [
        [5, 5, 20, 30, 40, 10],
        [50, 25, 70, 25],
      ],
      width: 80,
      height: 40,
      thickness: 2,
    };
    await saveSig('signature', typed, 'Typed', '#000000');
    await saveSig('signature', drawn, 'Drawn', '#ff0000');
    await saveSig('signature', inkOfImage(ringImage()), 'Picture', '#000000');
    const list = savedSigs('signature');
    expect(list.map((s) => s.description)).toEqual([
      'Typed',
      'Drawn',
      'Picture',
    ]);
    expect(list[0].data).not.toBe('');
    const a = (await savedInk(list[0]))!;
    expect(a.image).toBeUndefined();
    expect(a.areContours).toBe(true);
    expect(a.curves).toEqual(typed.curves);
    const b = (await savedInk(list[1]))!;
    expect(b.areContours).toBe(false);
    expect(b.thickness).toBe(2);
    expect(b.curves).toEqual(drawn.curves);
    // (an earlier build's entry: its outlines, no picture)
    localStorage.setItem(
      STORE,
      JSON.stringify([{ id: 'old', description: 'Old', data: list[0].data }])
    );
    const old = savedSigs('signature');
    expect(old).toHaveLength(1);
    expect((await savedInk(old[0]))!.curves).toEqual(typed.curves);
  });
});

/* Into the PDF ------------------------------------------------------------- */

/** The images a saved page's annotations draw (their appearances') */
function annotImages(doc: PDFDocument) {
  const out: { annot: PDFDict; image: PDFRawStream; ref: PDFRef }[] = [];
  const page = doc.getPage(0);
  const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
  for (let i = 0; i < annots.size(); i++) {
    const annot = annots.lookup(i, PDFDict);
    const ap = annot
      .lookup(PDFName.of('AP'), PDFDict)
      .get(PDFName.of('N')) as PDFRef;
    const apStream = doc.context.lookup(ap) as PDFRawStream;
    const xobjects = apStream.dict
      .lookup(PDFName.of('Resources'), PDFDict)
      .lookup(PDFName.of('XObject'), PDFDict);
    const ref = xobjects.get(PDFName.of('Im0')) as PDFRef;
    out.push({
      annot,
      image: doc.context.lookup(ref) as PDFRawStream,
      ref,
    });
  }
  return out;
}
const numOf = (d: PDFDict, k: string) =>
  (d.lookup(PDFName.of(k)) as PDFNumber).asNumber();

describe('written into the PDF', () => {
  it('a picture becomes a Stamp drawing the image, full size, its transparency kept', async () => {
    const image = ringImage(240, 120);
    const own: SigImage = { ...image, tint: false };
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const base = { page: 0, rot: 0, w: 120, h: 60, description: 'Sig' };
    await writeItems(
      doc,
      [
        // (in its colour, twice: one image; and in its own colours)
        {
          ...base,
          kind: 'signature',
          cx: 200,
          cy: 200,
          color: '#ff0000',
          ink: inkOfImage(image),
        },
        {
          ...base,
          kind: 'signature',
          cx: 200,
          cy: 400,
          color: '#ff0000',
          ink: inkOfImage(image),
        },
        {
          ...base,
          kind: 'initials',
          cx: 400,
          cy: 400,
          color: '#00ff00',
          ink: inkOfImage(own),
        },
      ],
      [{ width: 612, height: 792 }]
    );
    const saved = await PDFDocument.load(await doc.save());
    const found = annotImages(saved);
    expect(found).toHaveLength(3);
    for (const f of found) {
      expect(f.annot.get(PDFName.of('Subtype'))).toBe(PDFName.of('Stamp'));
      expect(numOf(f.image.dict, 'Width')).toBe(240);
      expect(numOf(f.image.dict, 'Height')).toBe(120);
      const mask = f.image.dict.lookup(PDFName.of('SMask')) as PDFRawStream;
      const alpha = decodePDFRawStream(mask).decode();
      expect(alpha.length).toBe(240 * 120);
      // (soft: values in between, not cut to on and off)
      const between = alpha.filter((a) => a > 20 && a < 235).length;
      expect(between).toBeGreaterThan(100);
    }
    // The same picture in the same colour: written once
    expect(found[0].ref).toEqual(found[1].ref);
    // In its colour: every pixel the colour (its shape is the mask)
    const red = decodePDFRawStream(found[0].image).decode();
    expect(red.length).toBe(240 * 120 * 3);
    expect(Array.from(red.slice(0, 6))).toEqual([255, 0, 0, 255, 0, 0]);
    // In its own colours: its own (not the green it was given)
    const kept = decodePDFRawStream(found[2].image).decode();
    const ink = (240 * 60 + 120 - 18) * 3;
    expect(Array.from(kept.slice(ink, ink + 3))).toEqual([20, 20, 30]);
    // The image fills the box, in its middle
    const rect = found[0].annot
      .lookup(PDFName.of('Rect'), PDFArray)
      .asArray()
      .map((n) => (n as PDFNumber).asNumber());
    // (its box a point bigger all round: nothing at its edge is cut off)
    expect(rect).toEqual([139, 561, 261, 623]);
  });
});
