// @vitest-environment node
// Copying objects in Edit text & images (#96): shapes, images and anything
// else on a page are made again, on the same page, another page or in
// another document, and look the same there. A shape stays a shape (its
// outline, colours, line width, dashes, transparency and transform); what
// can't be made again exactly (a clip that cuts it, a group) is copied as a
// picture of it. Checked by drawing the page, and read back by another PDF
// reader (pdf.js) after saving.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  degrees,
} from 'pdf-lib';
import { deflateSync } from 'node:zlib';
import { createEngine } from './helpers/editcore-harness';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Eng = any;

interface Shape {
  name: string;
  /** content stream operators drawing it (one object) */
  ops: string;
  /** what its copy is: a shape, an image, or a picture of it */
  kind: 'path' | 'image' | 'picture';
  /** more about the copy */
  check?: (recipe: any) => void;
}

const ELLIPSE =
  '0.9 0.4 0.2 rg 460 650 m 460 677.6 424.2 700 380 700 c 335.8 700 300 677.6 300 650 c 300 622.4 335.8 600 380 600 c 424.2 600 460 622.4 460 650 c f';

const SHAPES: Shape[] = [
  {
    name: 'filled and stroked rectangle',
    ops: '0.2 0.5 0.9 rg 0 0 0 RG 2 w 60 600 160 100 re B',
    kind: 'path',
  },
  { name: 'ellipse (curves)', ops: ELLIPSE, kind: 'path' },
  {
    name: 'thick line, round caps',
    ops: '0.1 0.6 0.2 RG 6 w 1 J 60 560 m 540 560 l S',
    kind: 'path',
  },
  {
    name: 'dashed outline',
    ops: '[6 3] 2 d 1 0 0 RG 3 w 1 j 480 600 100 80 re S',
    kind: 'path',
    check: (r) => {
      expect(r.dash).toEqual({ array: [6, 3], phase: 2 });
      expect(r.join).toBe(1);
    },
  },
  {
    name: 'rotated',
    ops: '0.866 0.5 -0.5 0.866 420 420 cm 0 0.5 0 rg 0 0 100 50 re f',
    kind: 'path',
  },
  {
    name: 'half transparent',
    ops: '/GSa gs 0.8 0 0.8 rg 60 420 120 80 re f',
    kind: 'path',
    check: (r) => expect(r.fill[3]).toBe(128),
  },
  {
    name: 'multiply blend',
    ops: '/GSm gs 1 0.9 0 rg 220 420 100 60 re f',
    kind: 'path',
    check: (r) => expect(r.blend).toBe('Multiply'),
  },
  {
    name: 'open curve',
    ops: '0 0 0 RG 1.5 w 60 300 m 120 380 180 220 240 300 c S',
    kind: 'path',
  },
  {
    name: 'even-odd ring',
    ops: '0.3 0.3 0.3 rg 300 250 120 120 re 330 280 60 60 re f*',
    kind: 'path',
  },
  {
    name: 'clip that leaves it whole',
    ops: '0 0 612 792 re W n 1 0.5 0 rg 450 300 60 60 re f',
    kind: 'path',
  },
  {
    name: 'clip that cuts it',
    ops: '250 120 50 50 re W n 0 0 1 rg 230 100 100 100 re f',
    kind: 'picture',
  },
  { name: 'image', ops: '100 0 0 80 400 100 cm /Im1 Do', kind: 'image' },
  {
    name: 'rotated image',
    ops: '0 80 -100 0 160 60 cm /Im1 Do',
    kind: 'image',
  },
];

/** A page with each shape in its own q … Q, plus an empty second page */
async function shapesPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  doc.addPage([612, 792]);
  // a third page turned a quarter, its crop box moved
  const turned = doc.addPage([700, 900]);
  turned.setRotation(degrees(90));
  turned.setCropBox(50, 60, 612, 792);
  const ctx = doc.context;
  const content = SHAPES.map((s) => `q ${s.ops} Q\n`).join('');
  page.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(content)));
  // an 8 x 8 picture: a gradient with a red corner
  const px = new Uint8Array(8 * 8 * 3);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const i = (y * 8 + x) * 3;
      px[i] = x < 2 && y < 2 ? 255 : x * 32;
      px[i + 1] = y * 32;
      px[i + 2] = 128;
    }
  const img = PDFRawStream.of(
    ctx.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: 8,
      Height: 8,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
    }),
    deflateSync(px)
  );
  page.node.set(
    PDFName.of('Resources'),
    ctx.obj({
      XObject: { Im1: ctx.register(img) },
      ExtGState: {
        GSa: ctx.obj({ ca: PDFNumber.of(0.5), CA: PDFNumber.of(0.5) }),
        GSm: ctx.obj({ BM: 'Multiply' }),
      },
    })
  );
  return doc.save();
}

/** Each shape's object on the page, in drawing order */
function objects(engine: Eng): number[] {
  const out: number[] = [];
  for (let i = 0; i < engine.objectCount(); i++)
    out.push(engine.objectAt(i).handle);
  return out;
}

/** The page drawn over the backdrop with only `handles` showing, in `box` */
function look(engine: Eng, handles: number[], box: any) {
  return engine._renderAlone(handles, box, 2, 0xffffffff);
}

/** How many pixels differ much between two renderings */
function differing(a: any, b: any): number {
  let n = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    const d = Math.max(
      Math.abs(a.rgba[i] - b.rgba[i]),
      Math.abs(a.rgba[i + 1] - b.rgba[i + 1]),
      Math.abs(a.rgba[i + 2] - b.rgba[i + 2])
    );
    if (d > 48) n++;
  }
  return n;
}
const inked = (a: any) => {
  let n = 0;
  for (let i = 0; i < a.rgba.length; i += 4)
    if (a.rgba[i] < 240 || a.rgba[i + 1] < 240 || a.rgba[i + 2] < 240) n++;
  return n;
};

describe('copying objects in the editor (#96)', () => {
  let engine: Eng;
  let other: Eng;
  let bytes: Uint8Array;

  beforeAll(async () => {
    engine = await createEngine();
    other = await createEngine();
    bytes = await shapesPdf();
  });
  afterAll(() => {
    engine.close();
    other.close();
  });

  it('finds one object per shape', () => {
    engine.open(bytes);
    engine.loadPage(0);
    expect(engine.objectCount()).toBe(SHAPES.length);
  });

  for (const [i, shape] of SHAPES.entries()) {
    it(`copies the ${shape.name} so it looks the same, moved`, () => {
      engine.open(bytes);
      engine.loadPage(0);
      const h = objects(engine)[i];
      const recipe = engine.copyObject(h);
      expect(recipe?.kind).toBe(shape.kind);
      shape.check?.(recipe);
      const box = recipe.box;
      const copy = engine.placeObject(recipe, 15, -20);
      expect(copy).toBeTruthy();
      expect(engine.objectCount()).toBe(SHAPES.length + 1);
      // where it was, it's the original; moved by (15, -20), the same
      const moved = { ...box, x: box.x + 15, y: box.y - 20 };
      const a = look(engine, [h], box);
      const b = look(engine, [copy], moved);
      expect(inked(a)).toBeGreaterThan(20);
      expect(differing(a, b)).toBeLessThanOrEqual(Math.max(4, inked(a) * 0.02));
      if (shape.kind === 'path') {
        // still a shape, its style kept
        const st = engine.pathStyle(copy);
        expect(st).toEqual(engine.pathStyle(h));
      }
    });
  }

  it('copies into another document and onto another page; saved, read back', async () => {
    engine.open(bytes);
    engine.loadPage(0);
    const recipes = objects(engine).map((h: number) => engine.copyObject(h));
    // (as the clipboard carries it: JSON)
    const carried = JSON.parse(
      JSON.stringify(
        recipes.map((r: any) => ({ ...r, rgba: r.rgba && [...r.rgba] }))
      )
    ).map((r: any) => ({ ...r, rgba: r.rgba && new Uint8Array(r.rgba) }));
    // a second document, second page
    other.open(bytes);
    other.loadPage(1);
    expect(other.objectCount()).toBe(0);
    for (const r of carried) expect(other.placeObject(r, 0, 0)).toBeTruthy();
    expect(other.objectCount()).toBe(SHAPES.length);
    // same look as the original page, object by object
    const placed = objects(other);
    for (const [i, r] of recipes.entries()) {
      const a = look(engine, [objects(engine)[i]], r.box);
      const b = look(other, [placed[i]], r.box);
      expect(differing(a, b), SHAPES[i].name).toBeLessThanOrEqual(
        Math.max(4, inked(a) * 0.02)
      );
    }
    other.generateContent();
    const saved = other.save();
    expect(saved).toBeTruthy();

    // Another reader: pdf.js sees the shapes drawn on page 2
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: saved!.slice() }).promise;
    const ops = await (await doc.getPage(2)).getOperatorList();
    const names = Object.fromEntries(
      Object.entries(pdfjs.OPS).map(([k, v]) => [v, k])
    );
    const used = ops.fnArray.map((f: number) => names[f]);
    expect(used.filter((n: string) => n === 'constructPath').length).toBe(
      SHAPES.filter((s) => s.kind === 'path').length
    );
    expect(used.filter((n: string) => n === 'paintImageXObject').length).toBe(
      SHAPES.filter((s) => s.kind !== 'path').length
    );
    expect(used).toContain('setDash');
    expect(used).toContain('setGState');
    // reopened by the engine: the page looks like the original
    other.open(saved);
    other.loadPage(1);
    expect(other.objectCount()).toBe(SHAPES.length);
    engine.open(bytes);
    engine.loadPage(0);
    const full = { x: 0, y: 0, w: 612, h: 792 };
    const a = look(engine, objects(engine), full);
    const b = look(other, objects(other), full);
    expect(differing(a, b)).toBeLessThanOrEqual(inked(a) * 0.02);
    await doc.destroy();
  });

  it('puts copies where they were as shown, on a page turned and cropped otherwise', () => {
    engine.open(bytes);
    engine.loadPage(0);
    other.open(bytes);
    other.loadPage(2);
    expect(other.pageWidth).toBeCloseTo(792);
    for (const name of [
      'open curve',
      'rotated',
      'rotated image',
      'ellipse (curves)',
    ]) {
      const i = SHAPES.findIndex((s) => s.name === name);
      const h = objects(engine)[i];
      const r = engine.copyObject(h);
      // (down a little, the page being shorter as shown)
      const dy = r.box.y > 400 ? -200 : 0;
      const box = { ...r.box, y: r.box.y + dy };
      const copy = other.placeObject(r, 0, dy);
      expect(copy, name).toBeTruthy();
      const a = look(engine, [h], r.box);
      const b = look(other, [copy], box);
      expect(differing(a, b), name).toBeLessThanOrEqual(
        Math.max(4, inked(a) * 0.02)
      );
      const at = other.objectBounds(copy);
      expect(at.x, name).toBeCloseTo(engine.objectBounds(h).x, 0);
    }
  });

  it('leaves the page as it was while copying', () => {
    engine.open(bytes);
    engine.loadPage(0);
    const before = objects(engine);
    const full = { x: 0, y: 0, w: 612, h: 792 };
    const a = look(engine, before, full);
    for (const h of before) engine.copyObject(h);
    expect(objects(engine)).toEqual(before);
    expect(engine._pageDirty).toBeFalsy();
    expect(differing(a, look(engine, before, full))).toBe(0);
  });
});
