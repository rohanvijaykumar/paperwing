/**
 * Test PDFs for the measuring tools (bench/check-measure.mjs and the unit
 * tests), all drawn with known coordinates (PDF points, origin bottom left):
 * - drawing.pdf: page 1 a vector drawing (US Letter), page 2 the same
 *   drawing on a page turned 90°, page 3 the same drawing on a page whose
 *   box starts at (1000, 2000) (as drawings from CAD programs often do),
 *   every point moved by that much, with a scale (/VP "Offset plan",
 *   1 in = 10 ft, in decimal feet) over it:
 *     H: a line from (100, 500) to (500, 500) (midpoint (300, 500))
 *     V: a line from (200, 400) to (200, 700) (midpoint (200, 550));
 *        H and V cross at (200, 500)
 *     R: a rectangle from (100, 100) to (300, 200) (200 × 100 pt)
 * - scaled.pdf: one page with two viewports (/VP), each with its own scale:
 *     "Plan" [50 420 562 760]: 1 in = 10 ft, shown in feet and inches to
 *       1/16 in (a CAD program's style: ft then in)
 *     "Detail" [50 40 562 380]: 1 in = 2 m (1:78.74), metres to 0.01
 *   with a 144 pt (2 in) line drawn in each: 20 ft 0 in and 4.00 m
 * - geo.pdf: a map page whose viewport [72 72 540 720] has a geospatial
 *   measure (/Subtype /GEO, WGS 84): its corners at known latitudes and
 *   longitudes (see GEO below), the bottom edge along latitude 51°
 *   node bench/make-measure-fixtures.mjs <out dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFDocument,
  PDFName,
  PDFString,
  PDFNumber,
  StandardFonts,
  rgb,
  degrees,
} = require('pdf-lib');

/** The geospatial page's viewport and its corners (lat, long) */
export const GEO = {
  bbox: [72, 72, 540, 720],
  // bottom left, top left, top right, bottom right
  corners: [
    [51.0, -1.0],
    [51.1, -1.0],
    [51.1, -0.8],
    [51.0, -0.8],
  ],
};

export const DRAWING = {
  h: [
    [100, 500],
    [500, 500],
  ],
  v: [
    [200, 400],
    [200, 700],
  ],
  rect: [100, 100, 300, 200],
  intersection: [200, 500],
  /** Where page 3's box starts (its MediaBox's lower left corner) */
  offset: [1000, 2000],
};

function drawLines(page, font, [ox, oy] = [0, 0]) {
  const line = (a, b) =>
    page.drawLine({
      start: { x: a[0] + ox, y: a[1] + oy },
      end: { x: b[0] + ox, y: b[1] + oy },
      thickness: 1.5,
      color: rgb(0.1, 0.1, 0.1),
    });
  line(...DRAWING.h);
  line(...DRAWING.v);
  const [x0, y0, x1, y1] = DRAWING.rect;
  page.drawRectangle({
    x: x0 + ox,
    y: y0 + oy,
    width: x1 - x0,
    height: y1 - y0,
    borderColor: rgb(0.1, 0.1, 0.1),
    borderWidth: 1.5,
  });
  page.drawText('Measure test drawing', {
    x: 72 + ox,
    y: 740 + oy,
    size: 14,
    font,
  });
}

const num = (doc, n) => PDFNumber.of(n);
const fmt = (doc, o) =>
  doc.context.obj(
    Object.fromEntries(
      Object.entries(o).map(([k, v]) => [
        k,
        typeof v === 'string' && k !== 'F'
          ? PDFString.of(v)
          : typeof v === 'string'
            ? PDFName.of(v)
            : typeof v === 'boolean'
              ? v
              : num(doc, v),
      ])
    )
  );

/** A rectilinear measure dictionary */
function rlMeasure(doc, { ratio, x, d, a }) {
  const m = doc.context.obj({});
  m.set(PDFName.of('Type'), PDFName.of('Measure'));
  m.set(PDFName.of('Subtype'), PDFName.of('RL'));
  m.set(PDFName.of('R'), PDFString.of(ratio));
  m.set(PDFName.of('X'), doc.context.obj(x.map((f) => fmt(doc, f))));
  m.set(PDFName.of('D'), doc.context.obj(d.map((f) => fmt(doc, f))));
  m.set(PDFName.of('A'), doc.context.obj(a.map((f) => fmt(doc, f))));
  return m;
}

function viewport(doc, name, bbox, measure) {
  const vp = doc.context.obj({});
  vp.set(PDFName.of('Type'), PDFName.of('Viewport'));
  vp.set(PDFName.of('BBox'), doc.context.obj(bbox));
  vp.set(PDFName.of('Name'), PDFString.of(name));
  vp.set(PDFName.of('Measure'), measure);
  return vp;
}

export async function drawingPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  drawLines(doc.addPage([612, 792]), font);
  const turned = doc.addPage([612, 792]);
  drawLines(turned, font);
  turned.setRotation(degrees(90));
  const [ox, oy] = DRAWING.offset;
  const moved = doc.addPage([612, 792]);
  moved.setMediaBox(ox, oy, 612, 792);
  drawLines(moved, font, DRAWING.offset);
  moved.node.set(
    PDFName.of('VP'),
    doc.context.obj([
      viewport(
        doc,
        'Offset plan',
        [ox + 50, oy + 50, ox + 562, oy + 742],
        rlMeasure(doc, {
          ratio: '1 in = 10 ft',
          x: [{ U: 'ft', C: 10 / 72, F: 'D', D: 100 }],
          d: [{ U: 'ft', C: 1, F: 'D', D: 100 }],
          a: [{ U: 'sq ft', C: 1, F: 'D', D: 100 }],
        })
      ),
    ])
  );
  return doc.save();
}

export async function scaledPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  page.drawText('Plan 1 in = 10 ft', { x: 60, y: 740, size: 12, font });
  page.drawText('Detail 1 in = 2 m', { x: 60, y: 360, size: 12, font });
  page.drawRectangle({
    x: 50,
    y: 420,
    width: 512,
    height: 340,
    borderColor: rgb(0.6, 0.6, 0.6),
    borderWidth: 0.5,
  });
  page.drawRectangle({
    x: 50,
    y: 40,
    width: 512,
    height: 340,
    borderColor: rgb(0.6, 0.6, 0.6),
    borderWidth: 0.5,
  });
  page.drawLine({
    start: { x: 100, y: 600 },
    end: { x: 244, y: 600 },
    thickness: 1.5,
  });
  page.drawLine({
    start: { x: 100, y: 200 },
    end: { x: 244, y: 200 },
    thickness: 1.5,
  });
  // 1 in = 10 ft: a point is 10/72 ft
  const plan = rlMeasure(doc, {
    ratio: '1 in = 10 ft',
    x: [
      { U: 'ft', C: 10 / 72, F: 'D', D: 1 },
      { U: 'in', C: 12, F: 'F', D: 16 },
    ],
    d: [
      { U: 'ft', C: 1, F: 'D', D: 1 },
      { U: 'in', C: 12, F: 'F', D: 16 },
    ],
    a: [{ U: 'sq ft', C: 1, F: 'D', D: 100 }],
  });
  // 1 in = 2 m: a point is 2/72 m
  const detail = rlMeasure(doc, {
    ratio: '1 in = 2 m',
    x: [{ U: 'm', C: 2 / 72, F: 'D', D: 100 }],
    d: [{ U: 'm', C: 1, F: 'D', D: 100 }],
    a: [{ U: 'sq m', C: 1, F: 'D', D: 100 }],
  });
  page.node.set(
    PDFName.of('VP'),
    doc.context.obj([
      viewport(doc, 'Plan', [50, 420, 562, 760], plan),
      viewport(doc, 'Detail', [50, 40, 562, 380], detail),
    ])
  );
  return doc.save();
}

export async function geoPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  const [x0, y0, x1, y1] = GEO.bbox;
  page.drawRectangle({
    x: x0,
    y: y0,
    width: x1 - x0,
    height: y1 - y0,
    color: rgb(0.86, 0.92, 0.84),
    borderColor: rgb(0.3, 0.4, 0.3),
    borderWidth: 1,
  });
  page.drawText('Map test (WGS 84)', { x: 72, y: 740, size: 14, font });
  const geo = doc.context.obj({});
  geo.set(PDFName.of('Type'), PDFName.of('Measure'));
  geo.set(PDFName.of('Subtype'), PDFName.of('GEO'));
  geo.set(PDFName.of('Bounds'), doc.context.obj([0, 0, 0, 1, 1, 1, 1, 0]));
  const gcs = doc.context.obj({});
  gcs.set(PDFName.of('Type'), PDFName.of('GEOGCS'));
  gcs.set(PDFName.of('EPSG'), PDFNumber.of(4326));
  gcs.set(
    PDFName.of('WKT'),
    PDFString.of(
      'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]'
    )
  );
  geo.set(PDFName.of('GCS'), gcs);
  geo.set(PDFName.of('GPTS'), doc.context.obj(GEO.corners.flat()));
  geo.set(PDFName.of('LPTS'), doc.context.obj([0, 0, 0, 1, 1, 1, 1, 0]));
  geo.set(
    PDFName.of('PDU'),
    doc.context.obj([PDFName.of('KM'), PDFName.of('SQKM'), PDFName.of('DEG')])
  );
  page.node.set(
    PDFName.of('VP'),
    doc.context.obj([viewport(doc, 'Map', GEO.bbox, geo)])
  );
  return doc.save();
}

if (process.argv[1]?.endsWith('make-measure-fixtures.mjs')) {
  const out = process.argv[2];
  if (!out) throw new Error('usage: make-measure-fixtures.mjs <out dir>');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'drawing.pdf'), await drawingPdf());
  writeFileSync(join(out, 'scaled.pdf'), await scaledPdf());
  writeFileSync(join(out, 'geo.pdf'), await geoPdf());
  console.log(`measure fixtures in ${out}`);
}
