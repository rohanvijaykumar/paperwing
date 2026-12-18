// The viewer patch "page box origin" (reskin/viewer-patches.ts, issue #82):
// the engine turns a PDF's coordinates into the viewer's (from the page's
// top left, as shown) and back from the corner of the box PDFium draws the
// page from, not from 0 0. Run here on the engine code as the build
// patches it: the worker engine's source (a string in its bundle) and the
// direct engine's, each with a stand-in for PDFium that has the page's box.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../../reskin/signer-patches';
import { VIEWER_PATCHES } from '../../reskin/viewer-patches';

const require = createRequire(import.meta.url);
const dist = join(
  dirname(require.resolve('bentopdf-viewer/package.json')),
  'dist'
);
const patched = readdirSync(dist)
  .filter((f) => f.endsWith('.js'))
  .map((f) => applyPatches(readFileSync(join(dist, f), 'utf8'), VIEWER_PATCHES))
  .filter((r) => r.applied.some((n) => n.startsWith('page box origin')));

/** String literals long enough to be code (the worker engine's source) */
function longStrings(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => longStrings(n, found));
  else if (node && typeof node === 'object') {
    const n = node as { type?: string; value?: unknown };
    if (
      n.type === 'Literal' &&
      typeof n.value === 'string' &&
      n.value.length > 20000
    )
      found.push(n.value);
    for (const v of Object.values(node)) longStrings(v, found);
  }
  return found;
}

/** A method of the engine, from its name to its closing brace */
function method(source: string, head: RegExp): string {
  const m = head.exec(source);
  if (!m) throw new Error(`no ${head}`);
  let depth = 0;
  for (let i = source.indexOf('{', m.index); i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0)
      return source.slice(m.index, i + 1);
  }
  throw new Error(`${head} doesn't end`);
}

type Point = { x: number; y: number };
interface Conv {
  convertPagePointToDevicePoint(doc: object, page: object, p: Point): Point;
  convertDevicePointToPagePoint(doc: object, page: object, p: Point): Point;
}

/** The five methods, on a stand-in engine whose pages have `box`
 *  ([left, bottom, right, top], as PDFium's bounding box is) */
function engine(source: string, box: number[]): Conv {
  const names = [
    'pwPageOrigin',
    'pwFindPageOrigin',
    'convertDevicePointToPagePoint',
    'pwDevicePointToBoxPoint',
    'convertPagePointToDevicePoint',
  ];
  const body = names
    .map((n) =>
      method(source, new RegExp(`(?<![\\w.])${n}\\([a-z, ]+\\)\\s*\\{`))
    )
    .join(',\n');
  const methods = new Function(`return {\n${body}\n}`)() as object;
  // FS_RECTF: left, top, right, bottom (floats)
  const rect = [box[0], box[3], box[2], box[1]];
  return Object.assign(Object.create(methods), {
    cache: {
      getContext: () => ({
        borrowPage: (_i: number, fn: (p: object) => unknown) =>
          fn({ pagePtr: 1 }),
      }),
    },
    memoryManager: { malloc: () => 0, free: () => {} },
    pdfiumModule: {
      FPDF_GetPageBoundingBox: () => true,
      pdfium: { getValue: (ptr: number) => rect[ptr / 4] },
    },
  });
}

const sources = patched.flatMap((r) => {
  const inner = longStrings(parseAst(r.code)).filter((s) =>
    s.includes('pwPageOrigin(doc, page)')
  );
  return inner.length
    ? inner.map((s) => ({ name: 'worker engine', source: s }))
    : [{ name: 'direct engine', source: r.code }];
});

describe('page box origin', () => {
  it('is in both engines', () => {
    expect(sources.map((s) => s.name).sort()).toEqual([
      'direct engine',
      'worker engine',
    ]);
  });

  for (const { name, source } of sources) {
    describe(name, () => {
      // A page whose CropBox is [700 650 2028 1574] (inside a MediaBox at
      // 500 500): 1328 × 924
      const box = [700, 650, 2028, 1574];
      const size = { width: 1328, height: 924 };
      const e = engine(source, box);
      const doc = { id: 'd', normalizedRotation: false };

      it('a point on a page not at 0 0 lands where PDFium draws it', () => {
        const page = { index: 0, size, rotation: 0 };
        // 106.24 pt from the box's left, 258.72 pt from its top
        const d = e.convertPagePointToDevicePoint(doc, page, {
          x: 806.24,
          y: 1315.28,
        });
        expect(d.x).toBeCloseTo(106.24, 6);
        expect(d.y).toBeCloseTo(258.72, 6);
        const p = e.convertDevicePointToPagePoint(doc, page, d);
        expect(p.x).toBeCloseTo(806.24, 6);
        expect(p.y).toBeCloseTo(1315.28, 6);
        // the box's corners: its top left is 0 0
        expect(
          e.convertPagePointToDevicePoint(doc, page, { x: 700, y: 1574 })
        ).toEqual({ x: 0, y: 0 });
        expect(
          e.convertPagePointToDevicePoint(doc, page, { x: 2028, y: 650 })
        ).toEqual({ x: 1328, y: 924 });
      });

      it('turned pages: the box corner shown top left is 0 0, and back', () => {
        // (the size as shown: turned a quarter, width and height swap)
        const turned = { width: 924, height: 1328 };
        const corner: Record<number, Point> = {
          0: { x: 700, y: 1574 }, // top left
          1: { x: 700, y: 650 }, // bottom left comes to the top left
          2: { x: 2028, y: 650 },
          3: { x: 2028, y: 1574 },
        };
        for (const rotation of [0, 1, 2, 3]) {
          const page = {
            index: 0,
            size: rotation % 2 ? turned : size,
            rotation,
          };
          const d = e.convertPagePointToDevicePoint(
            doc,
            page,
            corner[rotation]
          );
          expect([rotation, d.x, d.y]).toEqual([rotation, 0, 0]);
          for (const q of [
            { x: 812.5, y: 700.25 },
            { x: 2000, y: 1500 },
            { x: 1234.5, y: 999 },
          ]) {
            const back = e.convertDevicePointToPagePoint(
              doc,
              page,
              e.convertPagePointToDevicePoint(doc, page, q)
            );
            expect(back.x).toBeCloseTo(q.x, 6);
            expect(back.y).toBeCloseTo(q.y, 6);
          }
        }
      });

      it('pages opened turned upright (as the viewer opens them) too', () => {
        // (the viewer turns the page itself: the engine's coordinates are
        // the page's own, unturned)
        const upright = { id: 'd', normalizedRotation: true };
        const page = { index: 0, size, rotation: 3 };
        const d = e.convertPagePointToDevicePoint(upright, page, {
          x: 806.24,
          y: 1315.28,
        });
        expect(d.x).toBeCloseTo(106.24, 6);
        expect(d.y).toBeCloseTo(258.72, 6);
      });

      it('a page at 0 0 is as before', () => {
        const at0 = engine(source, [0, 0, 612, 792]);
        const page = {
          index: 0,
          size: { width: 612, height: 792 },
          rotation: 0,
        };
        expect(
          at0.convertPagePointToDevicePoint(doc, page, { x: 72, y: 720 })
        ).toEqual({ x: 72, y: 72 });
        expect(
          at0.convertDevicePointToPagePoint(doc, page, { x: 72, y: 72 })
        ).toEqual({ x: 72, y: 720 });
      });
    });
  }
});
