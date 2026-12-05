/**
 * The live previews' placement maths (src/acro/tools/preview-draw.ts)
 * against BentoPDF's own functions: the ported parsers and tile layout
 * against the originals, and text positions against what the engine
 * actually writes into a PDF.
 */
import { describe, it, expect } from 'vitest';
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFRawStream,
  PDFRef,
  StandardFonts,
} from 'pdf-lib';
import { inflateSync } from 'node:zlib';
import {
  addImageWatermark,
  addPageNumbers,
  computeTileCenters as bentoTileCenters,
  parsePageRange as bentoParsePageRange,
} from '../js/utils/pdf-operations';
import {
  hexToRgb as bentoHexToRgb,
  parsePageRanges as bentoParsePageRanges,
} from '../js/utils/helpers';
import {
  BATES_PRESETS,
  batesTextFor,
  computeTileCenters,
  cornerTextPosition,
  drawnWidth,
  headerFooterTexts,
  hexToRgb,
  nearestPreset,
  pageNumberText,
  parsePageRange,
  parsePageRanges,
  posterizeGrid,
  resizedValue,
  snapScale,
  textWidth,
} from '../acro/tools/preview-draw';

function resolve(doc: PDFDocument, ref?: PDFObject): PDFObject | undefined {
  if (ref instanceof PDFRef) return doc.context.lookup(ref);
  return ref;
}

function decodeStream(doc: PDFDocument, ref?: PDFObject): string {
  const stream = resolve(doc, ref);
  if (!(stream instanceof PDFRawStream)) return '';
  const raw = Buffer.from(stream.contents);
  const filter = stream.dict.get(PDFName.of('Filter'));
  return filter?.toString().includes('FlateDecode')
    ? inflateSync(raw).toString('latin1')
    : raw.toString('latin1');
}

/** Every page's content streams, as text */
async function pageContents(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const resolved = doc.context.lookup(contents);
    const parts =
      resolved instanceof PDFArray
        ? resolved.asArray().map((entry) => decodeStream(doc, entry))
        : [decodeStream(doc, contents)];
    return parts.join('\n');
  });
}

/** The last text position pdf-lib's drawText wrote (… x y Tm) */
function lastTm(ops: string): { x: number; y: number } {
  const all = [...ops.matchAll(/(\S+) (\S+) Tm/g)];
  const m = all[all.length - 1];
  return { x: parseFloat(m[1]), y: parseFloat(m[2]) };
}

const RANGES = [
  '',
  '1',
  '3',
  '1,3,5',
  '2-5',
  ' 1 , 3 - 5 ',
  '5,3,1,3-5',
  '0-3',
  '8-15',
  '-4',
  '7-',
  '0,11,5',
  'abc',
  '5-3',
  '1-2-3',
  ',,2,',
];

describe('preview-draw: page ranges', () => {
  it('parsePageRange matches pdf-operations.ts', () => {
    for (const r of RANGES.filter(Boolean))
      for (const total of [1, 5, 10])
        expect(parsePageRange(r, total), `${r} of ${total}`).toEqual(
          bentoParsePageRange(r, total)
        );
  });

  it('parsePageRanges matches helpers.ts', () => {
    for (const r of RANGES)
      for (const total of [1, 5, 10])
        expect(parsePageRanges(r, total), `${r} of ${total}`).toEqual(
          bentoParsePageRanges(r, total)
        );
  });

  it('hexToRgb matches helpers.ts', () => {
    for (const hex of ['#000000', '#FFFFCC', '#0000ff', '888888', 'bad', ''])
      expect(hexToRgb(hex)).toEqual(bentoHexToRgb(hex));
  });
});

describe('preview-draw: watermark', () => {
  it('computeTileCenters matches pdf-operations.ts', () => {
    const cases = [
      [612, 792, 300, 100, 45, 0.25, 0.75],
      [612, 792, 300, 100, -45, 0.25, 0.75],
      [842, 595, 50, 20, 0, 0, 0],
      [612, 792, 5, 5, 30, 0, 0], // capped density
      [200, 100, 400, 80, 90, 2, 2],
      [612, 792, 0, 100, 0, 0.25, 0.75],
    ];
    for (const [pw, ph, iw, ih, angle, gx, gy] of cases) {
      const o = {
        pageWidth: pw,
        pageHeight: ph,
        itemWidth: iw,
        itemHeight: ih,
        angle,
        gapX: gx,
        gapY: gy,
      };
      expect(computeTileCenters(o)).toEqual(bentoTileCenters(o));
    }
  });

  it('an image watermark is centred where the preview draws it', async () => {
    // 1×1 PNG at scale 40 = 40 pt square
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const doc = await PDFDocument.create();
    doc.addPage([600, 800]);
    const bytes = new Uint8Array(await doc.save());
    for (const [fx, fy, uiAngle] of [
      [0.5, 0.5, 0],
      [0.15, 0.15, -45],
      [0.85, 0.5, 30],
    ]) {
      // The page's glue: y from the top becomes 1 − y, Angle is negated
      const out = await addImageWatermark(bytes, {
        imageBytes: new Uint8Array(png),
        imageType: 'png',
        opacity: 0.3,
        angle: -uiAngle,
        scale: 40,
        x: fx,
        y: 1 - fy,
      });
      const [ops] = await pageContents(out);
      const m = /1 0 0 1 (\S+) (\S+) cm/.exec(ops)!;
      const x = parseFloat(m[1]);
      const y = parseFloat(m[2]);
      const rad = (-uiAngle * Math.PI) / 180;
      const cx = x + Math.cos(rad) * 20 - Math.sin(rad) * 20;
      const cy = y + Math.sin(rad) * 20 + Math.cos(rad) * 20;
      // The preview: centre at (fx × W, fy × H) from the top left
      expect(cx).toBeCloseTo(fx * 600, 3);
      expect(800 - cy).toBeCloseTo(fy * 800, 3);
    }
  });

  it('dragging lands on the nearest Position button', () => {
    expect(nearestPreset(0.1, 0.9)).toEqual([0.15, 0.85]);
    expect(nearestPreset(0.55, 0.45)).toEqual([0.5, 0.5]);
    expect(nearestPreset(1, 0)).toEqual([0.85, 0.15]);
  });

  it('resizing follows the page: whole numbers 10-200, Scale in steps of 5', () => {
    expect(resizedValue(72, 1.5)).toBe(108);
    expect(resizedValue(72, 10)).toBe(200);
    expect(resizedValue(72, 0.01)).toBe(10);
    expect(snapScale(37)).toBe(35);
    expect(snapScale(38)).toBe(40);
    expect(snapScale(203)).toBe(200);
  });
});

describe('preview-draw: page numbers', () => {
  const sizes: {
    w: number;
    h: number;
    crop?: [number, number, number, number];
  }[] = [
    { w: 612, h: 792 },
    { w: 842, h: 595 },
    { w: 150, h: 90 },
    { w: 612, h: 792, crop: [36, 50, 500, 650] },
  ];
  const positions = [
    'bottom-center',
    'bottom-left',
    'bottom-right',
    'top-center',
    'top-left',
    'top-right',
  ] as const;

  it('lands where addPageNumbers draws, inside the CropBox', async () => {
    const doc = await PDFDocument.create();
    for (const s of sizes) {
      const p = doc.addPage([s.w, s.h]);
      if (s.crop) p.setCropBox(...s.crop);
    }
    const bytes = new Uint8Array(await doc.save());
    for (const position of positions)
      for (const format of ['simple', 'page_x_of_y'] as const)
        for (const fontSize of [12, 40]) {
          const out = await addPageNumbers(bytes, {
            position,
            fontSize,
            format,
            color: { r: 0, g: 0, b: 0 },
          });
          const ops = await pageContents(out);
          sizes.forEach((s, i) => {
            const [cx, cy, cw, ch] = s.crop ?? [0, 0, s.w, s.h];
            const text = pageNumberText(
              i,
              sizes.length,
              format === 'page_x_of_y' ? 'page_x_of_y' : 'page_only'
            );
            const mine = cornerTextPosition(
              cw,
              ch,
              textWidth(text, fontSize)!,
              fontSize,
              position
            );
            const theirs = lastTm(ops[i]);
            const label = `${position} ${format} ${fontSize} page ${i + 1}`;
            expect(mine.x + cx, label).toBeCloseTo(theirs.x, 3);
            expect(mine.y + cy, label).toBeCloseTo(theirs.y, 3);
          });
        }
  });
});

describe('preview-draw: fonts', () => {
  it("measures as pdf-lib's embedded standard fonts do", async () => {
    const doc = await PDFDocument.create();
    for (const [name, pdf] of [
      ['Helvetica', StandardFonts.Helvetica],
      ['TimesRoman', StandardFonts.TimesRoman],
      ['Courier', StandardFonts.Courier],
    ] as const) {
      const font = await doc.embedFont(pdf);
      for (const t of [
        'Page 1 of 12',
        'AVATAR Wy',
        'Exhibit 3 Case XYZ 000041',
      ])
        expect(textWidth(t, 11, name)).toBeCloseTo(
          font.widthOfTextAtSize(t, 11),
          6
        );
    }
  });

  it('draws without kerning, as drawText does', () => {
    // (AV kerns in Helvetica: the measured width is shorter than the run)
    expect(drawnWidth('AV', 10)!).toBeGreaterThan(textWidth('AV', 10)!);
    expect(drawnWidth('12', 10)).toBeCloseTo(textWidth('12', 10)!, 6);
  });

  it("returns null for text the standard fonts can't draw", () => {
    expect(textWidth('日本', 10)).toBeNull();
    expect(drawnWidth('日本', 10)).toBeNull();
  });
});

describe('preview-draw: header & footer', () => {
  it('places the six texts 40 pt from the edges', () => {
    const v = {
      size: 10,
      color: '#ff0000',
      headerLeft: 'L',
      headerCenter: 'Page {page} of {total}',
      headerRight: 'R',
      footerLeft: '',
      footerCenter: 'C',
      footerRight: 'Right side',
    };
    const t = headerFooterTexts(v, 2, 9, 612, 792);
    expect(t.map((x) => x.text)).toEqual([
      'L',
      'Page 3 of 9',
      'R',
      'C',
      'Right side',
    ]);
    const w = (s: string) => textWidth(s, 10)!;
    expect(t[0]).toMatchObject({ x: 40, y: 752, size: 10 });
    expect(t[1].x).toBeCloseTo(306 - w('Page 3 of 9') / 2, 9);
    expect(t[2].x).toBeCloseTo(612 - 40 - w('R'), 9);
    expect(t[3]).toMatchObject({ y: 40 });
    expect(t[4].x).toBeCloseTo(612 - 40 - w('Right side'), 9);
    expect(t[0].color).toBe('rgb(255, 0, 0)');
  });

  it('reads the size as the page does (parseInt, 10 when blank)', () => {
    const t = headerFooterTexts({ size: '', headerLeft: 'x' }, 0, 1, 612, 792);
    expect(t[0].size).toBe(10);
  });
});

describe('preview-draw: Bates numbers', () => {
  it('fills the presets and Custom as the page does', () => {
    expect(batesTextFor({ style: 'bates-6', start: 1 }, 0, 'doc')).toBe(
      '000001'
    );
    expect(
      batesTextFor({ style: 'full-4', start: 7, fileStart: 2 }, 3, 'doc')
    ).toBe('Exhibit 2 Case XYZ 0010 Page 4');
    expect(
      batesTextFor(
        { style: 'custom', template: '[FILENAME]-[BATES]', padding: '3' },
        0,
        'report'
      )
    ).toBe('report-001');
    // (Start at 0 counts as 1: parseInt(...) || 1)
    expect(batesTextFor({ style: 'bates-0', start: 0 }, 0, 'doc')).toBe('1');
    expect(Object.keys(BATES_PRESETS)).toHaveLength(20);
  });
});

describe('preview-draw: posterize', () => {
  it('cuts the page into rows × columns', () => {
    const g = posterizeGrid(600, 800, { rows: 2, cols: 3, overlap: 0 });
    expect(g.xs).toEqual([200, 400]);
    expect(g.ys).toEqual([400]);
    expect(g.bandsX).toEqual([]);
  });

  it('overlap is in pixels of the 2× render: half as many points', () => {
    const pt = posterizeGrid(600, 800, {
      rows: 1,
      cols: 2,
      overlap: 20,
      overlapUnits: 'pt',
    });
    expect(pt.bandsX).toEqual([[290, 310]]);
    const inch = posterizeGrid(600, 800, {
      rows: 2,
      cols: 1,
      overlap: 1,
      overlapUnits: 'in',
    });
    expect(inch.bandsY).toEqual([[364, 436]]);
    const mm = posterizeGrid(600, 800, {
      rows: 1,
      cols: 2,
      overlap: 25.4,
      overlapUnits: 'mm',
    });
    expect(mm.bandsX[0][0]).toBeCloseTo(264, 9);
  });

  it('reads blank rows and columns as 1', () => {
    const g = posterizeGrid(600, 800, { rows: '', cols: '' });
    expect(g.xs).toEqual([]);
    expect(g.ys).toEqual([]);
  });
});
