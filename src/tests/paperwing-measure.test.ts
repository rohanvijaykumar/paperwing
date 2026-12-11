// The measuring tools' own parts (src/acro/measure): numbers and scales as
// written, the CSV export, Shift's 45° steps, and maps (latitude and
// longitude from a page's geospatial viewport, distances and areas along
// the earth).
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib';
import {
  csvField,
  csvName,
  isFeetAndInches,
  isoDate,
  measurementsCsv,
  plainNumber,
  precisionLabel,
  precisionName,
  ratioText,
  readNumber,
  scaleText,
  type MeasurementRow,
} from '../acro/measure/format';
import { AngleLock, constrainAngle } from '../acro/measure/constrain';
import {
  areaSquareMetres,
  fitTransform,
  applyTransform,
  geoMap,
  geoPreset,
  geodesicArea,
  geodesicDistance,
  latLonAt,
  latLonText,
  metresIn,
  onMap,
  pathMetres,
  type GeoViewport,
} from '../acro/measure/geo';
import { readGeoViewports } from '../acro/measure/geo-read';
import type { ScalePreset } from '../acro/measure/bridge';

const preset = (over: Partial<ScalePreset> = {}): ScalePreset => ({
  id: 'p',
  name: 'Plan',
  page: { value: 1, unit: 'in' },
  world: { value: 10, unit: 'ft' },
  precision: 0.01,
  showSecondary: false,
  ...over,
});

describe('numbers and scales', () => {
  it('reads numbers as typed', () => {
    expect(readNumber('0.25')).toBe(0.25);
    expect(readNumber('1/4')).toBe(0.25);
    expect(readNumber('1 1/2')).toBe(1.5);
    expect(readNumber(' 3,5 ')).toBe(3.5);
    expect(readNumber('.5')).toBe(0.5);
    expect(readNumber('1e3')).toBe(1000);
    expect(readNumber('')).toBeNaN();
    expect(readNumber('abc')).toBeNaN();
    expect(readNumber('1/0')).toBeNaN();
    expect(readNumber('12 ft')).toBeNaN();
  });

  it('names precisions, fractions included', () => {
    expect(precisionLabel(0.01)).toBe('0.01');
    expect(precisionLabel(1)).toBe('1');
    expect(precisionLabel(-16)).toBe('1/16');
    expect(precisionName(-16)).toBe('Fractions to 1/16');
    expect(precisionName(0.1)).toBe('1 decimal place (0.1)');
    expect(precisionName(0.001)).toBe('3 decimal places (0.001)');
    expect(precisionName(1)).toBe('Whole numbers');
    expect(plainNumber(10 / 3)).toBe('3.333333');
    expect(plainNumber(2.5)).toBe('2.5');
  });

  it('writes scales and ratios', () => {
    expect(scaleText(preset())).toBe('1 in = 10 ft');
    expect(ratioText(preset())).toBe('1:120');
    expect(ratioText(preset({ world: { value: 2, unit: 'm' } }))).toBe(
      '1:78.7402'
    );
    expect(ratioText(preset({ world: { value: 1, unit: 'in' } }))).toBe('1:1');
    expect(
      ratioText(
        preset({
          page: { value: 10, unit: 'mm' },
          world: { value: 1, unit: 'mm' },
        })
      )
    ).toBe('10:1');
    expect(
      scaleText(
        preset({
          vertical: {
            page: { value: 1, unit: 'in' },
            world: { value: 5, unit: 'ft' },
          },
        })
      )
    ).toBe('1 in = 10 ft across, 1 in = 5 ft up and down');
  });

  it('knows feet and inches', () => {
    expect(isFeetAndInches(preset())).toBe(false);
    expect(
      isFeetAndInches(
        preset({ showSecondary: true, secondary: { unit: 'in' } as never })
      )
    ).toBe(true);
  });
});

describe('CSV export', () => {
  const row = (over: Partial<MeasurementRow> = {}): MeasurementRow => ({
    page: 1,
    kind: 'distance',
    value: '20\' 6 1/2"',
    number: 20.541666666666668,
    unit: 'ft',
    scale: '1 in = 10 ft',
    scaleArea: 'Plan',
    geodesic: '',
    label: 'North wall, east side',
    author: 'Sam',
    date: '2026-12-11T10:00:00.000Z',
    replies: [],
    ...over,
  });

  it('quotes what needs quoting and keeps formulas as text', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('@cmd')).toBe("'@cmd");
    expect(csvField(-3)).toBe('-3');
    expect(csvField(Number.NaN)).toBe('');
  });

  it('has a header, a row each, a byte order mark and CRLF lines', () => {
    const text = measurementsCsv([
      row(),
      row({
        page: 2,
        kind: 'area',
        value: '1,200 sq ft',
        number: 1200,
        unit: 'sq ft',
        label: '',
        replies: ['Checked', 'OK'],
      }),
    ]);
    expect(text.startsWith('﻿')).toBe(true);
    const lines = text.slice(1).split('\r\n');
    expect(lines.at(-1)).toBe('');
    expect(lines[0]).toBe(
      'Page,Type,Value,Number,Unit,Scale,Scale area,Geodesic,Label,Author,Date,Replies'
    );
    expect(lines[1]).toBe(
      '1,Distance,"20\' 6 1/2""",20.5416666667,ft,1 in = 10 ft,Plan,,"North wall, east side",Sam,2026-12-11T10:00:00.000Z,'
    );
    expect(lines[2]).toBe(
      '2,Area,"1,200 sq ft",1200,sq ft,1 in = 10 ft,Plan,,,Sam,2026-12-11T10:00:00.000Z,Checked | OK'
    );
  });

  it('names the file after the document', () => {
    expect(csvName('Plan.pdf')).toBe('Plan measurements.csv');
    expect(csvName('site.PDF')).toBe('site measurements.csv');
    expect(csvName('')).toBe('Document measurements.csv');
  });

  it('reads PDF dates', () => {
    expect(isoDate("D:20261211181224+05'30'")).toBe('2026-12-11T12:42:24.000Z');
    expect(isoDate('D:20261211')).toBe('2026-12-11T00:00:00.000Z');
    expect(isoDate('D:20261211100000Z')).toBe('2026-12-11T10:00:00.000Z');
    expect(isoDate('2026-12-11T10:00:00Z')).toBe('2026-12-11T10:00:00.000Z');
    expect(isoDate('not a date')).toBe('');
    expect(isoDate(undefined)).toBe('');
  });
});

describe('45° steps', () => {
  it('moves a point onto the nearest step', () => {
    expect(constrainAngle({ x: 0, y: 0 }, { x: 10, y: 1 })).toEqual({
      x: 10,
      y: 0,
    });
    expect(constrainAngle({ x: 0, y: 0 }, { x: 1, y: -10 })).toEqual({
      x: 0,
      y: -10,
    });
    const d = constrainAngle({ x: 0, y: 0 }, { x: 10, y: 9 });
    expect(d.x).toBeCloseTo(9.5, 9);
    expect(d.y).toBeCloseTo(9.5, 9);
    expect(constrainAngle({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({
      x: 5,
      y: 5,
    });
  });

  it('keeps a distance straight from where it started, with Shift', () => {
    const lock = new AngleLock();
    const down = { x: 0, y: 0 };
    lock.handle('down', down, true, 'line');
    const move = { x: 50, y: 3 };
    expect(lock.handle('move', move, true, 'line')).toBe(true);
    expect(move).toEqual({ x: 50, y: 0 });
    const free = { x: 50, y: 3 };
    expect(lock.handle('move', free, false, 'line')).toBe(false);
    expect(free).toEqual({ x: 50, y: 3 });
    const up = { x: 3, y: 40 };
    lock.handle('up', up, true, 'line');
    expect(up).toEqual({ x: 0, y: 40 });
    // (the next gesture starts afresh)
    const stray = { x: 7, y: 9 };
    expect(lock.handle('move', stray, true, 'line')).toBe(false);
  });

  it('keeps each side of an area straight from the last corner', () => {
    const lock = new AngleLock();
    lock.handle('click', { x: 0, y: 0 }, false, 'polygon');
    const second = { x: 100, y: 4 };
    lock.handle('click', second, true, 'polygon');
    expect(second).toEqual({ x: 100, y: 0 });
    const third = { x: 97, y: 60 };
    lock.handle('click', third, true, 'polygon');
    expect(third).toEqual({ x: 100, y: 60 });
  });

  it('locks every line when angles are locked', () => {
    const lock = new AngleLock();
    lock.always = true;
    lock.handle('down', { x: 0, y: 0 }, false, 'line');
    const p = { x: 30, y: 2 };
    lock.handle('move', p, false, 'line');
    expect(p).toEqual({ x: 30, y: 0 });
  });
});

/** The map in desktop/bench/make-measure-fixtures.mjs (geo.pdf) */
const CORNERS = [
  [51.0, -1.0],
  [51.1, -1.0],
  [51.1, -0.8],
  [51.0, -0.8],
];
const MAP: GeoViewport = {
  index: 0,
  name: 'Map',
  bbox: [72, 72, 540, 720],
  gpts: CORNERS.flat(),
  lpts: [0, 0, 0, 1, 1, 1, 1, 0],
  distanceUnit: 'KM',
  areaUnit: 'SQKM',
  system: 'EPSG:4326',
};

describe('maps', () => {
  it('fits a transform through 3 or 4 points', () => {
    const affine = fitTransform([0, 0, 1, 0, 0, 1], [10, 20, 12, 20, 10, 23])!;
    expect(applyTransform(affine, 0.5, 0.5)).toEqual([11, 21.5]);
    const square = fitTransform(
      [0, 0, 0, 1, 1, 1, 1, 0],
      [5, 5, 5, 7, 9, 7, 9, 5]
    )!;
    const [x, y] = applyTransform(square, 0.25, 0.5);
    expect(x).toBeCloseTo(6, 9);
    expect(y).toBeCloseTo(6, 9);
    expect(fitTransform([0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1])).toBeNull();
  });

  it('measures along the earth (WGS 84)', () => {
    // A published test line: 54,972.271 m
    expect(
      geodesicDistance(-37.95103342, 144.42486789, -37.65282114, 143.92649554)
    ).toBeCloseTo(54972.271, 1);
    expect(geodesicDistance(51, -1, 51, -1)).toBe(0);
    // A degree of latitude at the equator: 110,574 m
    expect(geodesicDistance(0, 0, 1, 0)).toBeCloseTo(110574.4, 0);
    // Nearly opposite points still give an answer
    expect(geodesicDistance(0, 0, 0.5, 179.7)).toBeGreaterThan(19e6);
  });

  it('measures areas along the earth', () => {
    // 1° × 1° at the equator: about 12,308 km²
    const a = geodesicArea([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(a / 1e6).toBeGreaterThan(12280);
    expect(a / 1e6).toBeLessThan(12340);
  });

  it("turns the page's points into latitude and longitude", () => {
    const map = geoMap(MAP)!;
    const close = (got: number[], want: number[]) => {
      expect(got[0]).toBeCloseTo(want[0], 9);
      expect(got[1]).toBeCloseTo(want[1], 9);
    };
    close(latLonAt(map, 72, 72), [51, -1]);
    close(latLonAt(map, 72, 720), [51.1, -1]);
    close(latLonAt(map, 540, 720), [51.1, -0.8]);
    close(latLonAt(map, 306, 396), [51.05, -0.9]);
    expect(onMap(map, 300, 300)).toBe(true);
    expect(onMap(map, 20, 300)).toBe(false);
  });

  it("measures the map's sides and area", () => {
    const map = geoMap(MAP)!;
    // Along latitude 51°: 0.2° of longitude, about 14.04 km
    const bottom = pathMetres(map, [
      [72, 72],
      [540, 72],
    ]);
    expect(bottom).toBeGreaterThan(14000);
    expect(bottom).toBeLessThan(14080);
    // Up a meridian: 0.1° of latitude, about 11.13 km
    const side = pathMetres(map, [
      [72, 72],
      [72, 720],
    ]);
    expect(side).toBeGreaterThan(11100);
    expect(side).toBeLessThan(11150);
    const area = areaSquareMetres(map, [
      [72, 72],
      [72, 720],
      [540, 720],
      [540, 72],
    ]);
    expect(area / (bottom * side)).toBeGreaterThan(0.99);
    expect(area / (bottom * side)).toBeLessThan(1.01);
    expect(metresIn(bottom, 'km')).toBeCloseTo(bottom / 1000, 9);
    expect(metresIn(1e6, 'km', true)).toBe(1);
  });

  it("gives the map a scale in the file's unit, both ways", () => {
    const p = geoPreset(geoMap(MAP)!)!;
    expect(p.id).toBe('geo-0');
    expect(p.name).toBe('Map');
    expect(p.world.unit).toBe('km');
    // 6.5 in across for about 14.0 km; 9 in up for about 11.1 km
    expect(p.world.value).toBeGreaterThan(2.14);
    expect(p.world.value).toBeLessThan(2.18);
    expect(p.vertical?.world.value).toBeGreaterThan(1.22);
    expect(p.vertical?.world.value).toBeLessThan(1.25);
  });

  it('writes latitude and longitude', () => {
    expect(latLonText(51.5074, -0.1278)).toBe('51.50740° N, 0.12780° W');
    expect(latLonText(51.5074, -0.1278, true)).toBe(
      '51° 30′ 26.6″ N, 0° 7′ 40.1″ W'
    );
    expect(latLonText(-33.5, 151.25, true)).toBe(
      '33° 30′ 0.0″ S, 151° 15′ 0.0″ E'
    );
  });

  it("reads a file's maps", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const page = doc.addPage([612, 792]);
    const ctx = doc.context;
    const geo = ctx.obj({
      Type: 'Measure',
      Subtype: 'GEO',
      Bounds: [0, 0, 0, 1, 1, 1, 1, 0],
      GPTS: CORNERS.flat(),
      LPTS: [0, 0, 0, 1, 1, 1, 1, 0],
      PDU: ['KM', 'SQKM', 'DEG'],
    });
    geo.set(
      PDFName.of('GCS'),
      ctx.obj({ Type: 'GEOGCS', EPSG: PDFNumber.of(4326) })
    );
    const ruler = ctx.obj({ Type: 'Measure', Subtype: 'RL' });
    const vp = (name: string, measure: unknown) =>
      ctx.obj({
        Type: 'Viewport',
        BBox: [72, 72, 540, 720],
        Name: PDFString.of(name),
        Measure: measure as never,
      });
    page.node.set(
      PDFName.of('VP'),
      ctx.obj([vp('Plan', ruler), vp('Map', geo)])
    );
    const maps = await readGeoViewports(await doc.save());
    expect([...maps.keys()]).toEqual([1]);
    const [m] = maps.get(1)!;
    expect(m).toEqual({ ...MAP, index: 1 });
  });

  it("counts a map's box from the corner of a page box that isn't at 0 0", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    page.setMediaBox(1000, 2000, 612, 792);
    const ctx = doc.context;
    const geo = ctx.obj({
      Type: 'Measure',
      Subtype: 'GEO',
      GPTS: CORNERS.flat(),
      LPTS: [0, 0, 0, 1, 1, 1, 1, 0],
    });
    page.node.set(
      PDFName.of('VP'),
      ctx.obj([
        ctx.obj({
          Type: 'Viewport',
          BBox: [1072, 2072, 1540, 2720],
          Measure: geo,
        }),
      ])
    );
    const maps = await readGeoViewports(await doc.save());
    expect(maps.get(0)?.[0].bbox).toEqual([72, 72, 540, 720]);
  });
});
