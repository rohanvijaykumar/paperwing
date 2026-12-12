// The measuring tools' own parts (src/acro/measure): numbers and scales as
// written, the CSV export, Shift's 45° steps, maps (latitude and
// longitude from a page's geospatial viewport, distances and areas along
// the earth, a place found by its latitude and longitude), preferences,
// captions, measuring without a markup, rulers and points on the screen.
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib';
import {
  convertLength,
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
  scaleNumber,
  scaleText,
  type MeasurementRow,
} from '../acro/measure/format';
import { enclosedArea, simpleLoops } from '../acro/measure/polygon-area';
import { hasOwnScale, shownUnit } from '../acro/measure/collect';
import { AngleLock, constrainAngle } from '../acro/measure/constrain';
import {
  areaSquareMetres,
  fitTransform,
  applyTransform,
  geoMap,
  geoPreset,
  invertTransform,
  latLonPlain,
  parseLatLon,
  pointOnMap,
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
import {
  cleanPrefs,
  leaderFields,
  leaderOf,
  leaderPatch,
  measurePrefs,
  setMeasurePrefs,
} from '../acro/measure/prefs';
import {
  captionAbove,
  captionPlace,
  captionText,
  labelOf,
} from '../acro/measure/caption';
import {
  clearReadout,
  lastReadout,
  takeMeasurement,
} from '../acro/measure/transient';
import { rulerStep, tickLabel, worldPerPoint } from '../acro/measure/rulers';
import { fromScreen, toScreen, type PageFrame } from '../acro/measure/coords';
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
    // a file's single-precision factors don't show as 4.000003
    expect(scaleText(preset({ world: { value: 4.0000031, unit: 'ft' } }))).toBe(
      '1 in = 4 ft'
    );
    expect(
      scaleText(
        preset({
          page: { value: 1, unit: 'cm' },
          world: { value: 1.0000012, unit: 'm' },
        })
      )
    ).toBe('1 cm = 1 m');
    expect(scaleText(preset({ world: { value: 0.0254, unit: 'm' } }))).toBe(
      '1 in = 0.0254 m'
    );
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

  it('takes a double-click to finish as the last corner, not a new side', () => {
    const lock = new AngleLock();
    lock.always = true;
    lock.handle('click', { x: 100, y: 300 }, false, 'polyline');
    const second = { x: 170, y: 303 };
    lock.handle('click', second, false, 'polyline');
    expect(second).toEqual({ x: 170, y: 300 });
    // the double-click: its first click is the last corner, locked...
    const last = { x: 180, y: 230 };
    lock.handle('click', last, false, 'polyline');
    expect(last).toEqual({ x: 170, y: 230 });
    // ...and its second, at the same place, is that corner again (the
    // viewer drops a point on the last one) rather than a side from it
    const again = { x: 180, y: 230 };
    expect(lock.handle('click', again, false, 'polyline')).toBe(true);
    expect(again).toEqual({ x: 170, y: 230 });
    // a click somewhere else is a new side as before
    const next = { x: 240, y: 236 };
    lock.handle('click', next, false, 'polyline');
    expect(next).toEqual({ x: 240, y: 230 });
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

describe('level and upright lines, signed latitudes', () => {
  it('keeps to 0° and 90° only when asked', () => {
    const from = { x: 0, y: 0 };
    const p = { x: 80, y: 60 };
    expect(constrainAngle(from, p, 90)).toEqual({ x: 80, y: 0 });
    const q = constrainAngle(from, p, 45);
    expect(q.x).toBeCloseTo(q.y, 9);
    const lock = new AngleLock();
    lock.always = true;
    lock.step = 90;
    lock.handle('down', { x: 0, y: 0 }, false, 'line');
    const r = { x: 30, y: 70 };
    lock.handle('move', r, false, 'line');
    expect(r).toEqual({ x: 0, y: 70 });
  });

  it('writes latitude and longitude signed', () => {
    expect(latLonText(51.05, -0.9, false, true)).toBe('51.05000°, -0.90000°');
    expect(latLonText(-33.5, 151.25, true, true)).toBe(
      '-33° 30′ 0.0″, 151° 15′ 0.0″'
    );
    expect(latLonText(51.05, -0.9)).toBe('51.05000° N, 0.90000° W');
  });
});

describe('finding a place on a map', () => {
  it('inverts a transform', () => {
    const m = fitTransform([0, 0, 0, 1, 1, 1, 1, 0], [5, 5, 5, 7, 9, 7, 9, 5])!;
    const inv = invertTransform(m)!;
    const [x, y] = applyTransform(m, 0.3, 0.6);
    const [u, v] = applyTransform(inv, x, y);
    expect(u).toBeCloseTo(0.3, 9);
    expect(v).toBeCloseTo(0.6, 9);
    expect(invertTransform([0, 0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });

  it('finds a latitude and longitude on the map, and none off it', () => {
    const map = geoMap(MAP)!;
    const pt = pointOnMap(map, 51.02, -0.95)!;
    expect(pt[0]).toBeCloseTo(72 + 0.25 * 468, 6);
    expect(pt[1]).toBeCloseTo(72 + 0.2 * 648, 6);
    const [lat, lon] = latLonAt(map, pt[0], pt[1]);
    expect(lat).toBeCloseTo(51.02, 9);
    expect(lon).toBeCloseTo(-0.95, 9);
    expect(pointOnMap(map, 40, -100)).toBeNull();
  });

  it('reads latitudes and longitudes as typed', () => {
    expect(parseLatLon('39.90183, -104.67091')).toEqual([39.90183, -104.67091]);
    expect(parseLatLon('51.02 -0.95')).toEqual([51.02, -0.95]);
    expect(parseLatLon('39.9 N 104.67 W')).toEqual([39.9, -104.67]);
    const dms = parseLatLon(`39° 54' 6" N, 104° 40' 12" W`)!;
    expect(dms[0]).toBeCloseTo(39 + 54 / 60 + 6 / 3600, 9);
    expect(dms[1]).toBeCloseTo(-(104 + 40 / 60 + 12 / 3600), 9);
    // (curly marks, longitude first by its letter)
    const curly = parseLatLon('104°40′12″W 39°54′6″N')!;
    expect(curly[0]).toBeCloseTo(39.90167, 4);
    expect(curly[1]).toBeCloseTo(-104.67, 4);
    expect(parseLatLon('91, 0')).toBeNull();
    expect(parseLatLon('0, 181')).toBeNull();
    expect(parseLatLon('somewhere')).toBeNull();
    expect(parseLatLon('')).toBeNull();
  });

  it('writes a point to paste elsewhere', () => {
    expect(latLonPlain(51.05, -0.9)).toBe('51.05000, -0.90000');
  });
});

describe('measuring preferences', () => {
  it('checks what was stored', () => {
    const p = cleanPrefs({
      keep: false,
      leader: { ll: 9999, lle: -4, llo: 'x', caption: 'top', co: { dx: 3 } },
      snapPx: 40.4,
      snapColor: 'red',
      pointerXY: 1,
      rulers: true,
    });
    expect(p).toEqual({
      keep: false,
      leader: { ll: 500, lle: 0, llo: 0, caption: 'top', co: { dx: 3, dy: 0 } },
      snapPx: 24,
      snapColor: '',
      pointerXY: false,
      rulers: true,
    });
    expect(cleanPrefs(null).keep).toBe(true);
    expect(cleanPrefs({ snapColor: '#30A46C' }).snapColor).toBe('#30A46C');
  });

  it('keeps them, and hands the viewer what it draws with', () => {
    localStorage.removeItem('paperwing:measure-prefs');
    setMeasurePrefs({
      snapPx: 14,
      snapColor: '#e5484d',
      leader: {
        ll: 12,
        lle: 4,
        llo: 2,
        caption: 'top',
        co: { dx: 0, dy: 5 },
      },
    });
    expect(measurePrefs().snapPx).toBe(14);
    expect(
      JSON.parse(localStorage.getItem('paperwing:measure-prefs')!).snapPx
    ).toBe(14);
    const g = globalThis as Record<string, unknown>;
    expect(g.__pwSnapPx).toBe(14);
    expect(g.__pwSnapColor).toBe('#e5484d');
    expect((g.__pwLeaderDefaults as () => unknown)()).toEqual({
      leaderLength: 12,
      leaderExtension: 4,
      leaderOffset: 2,
      captionOffset: { dx: 0, dy: 5 },
      custom: { captionPosition: 'top' },
    });
    setMeasurePrefs({ snapColor: '' });
    expect(g.__pwSnapColor).toBeUndefined();
    localStorage.removeItem('paperwing:measure-prefs');
  });

  it("reads and changes a distance's leader lines, keeping its own data", () => {
    const a = {
      leaderLength: -8,
      leaderExtension: 3,
      captionOffset: { dx: 2, dy: 1 },
      custom: { label: 'Wall A' },
    };
    const l = leaderOf(a);
    expect(l).toEqual({
      ll: -8,
      lle: 3,
      llo: 0,
      caption: 'inline',
      co: { dx: 2, dy: 1 },
    });
    expect(leaderPatch(a, { ...l, caption: 'top' })).toEqual({
      leaderLength: -8,
      leaderExtension: 3,
      leaderOffset: 0,
      captionOffset: { dx: 2, dy: 1 },
      custom: { label: 'Wall A', captionPosition: 'top' },
    });
    expect(leaderFields({ ...l, co: { dx: 0, dy: 0 } })).toEqual({
      leaderLength: -8,
      leaderExtension: 3,
      leaderOffset: 0,
    });
  });
});

describe('captions', () => {
  it('puts the label before the value, which is never typed', () => {
    expect(captionText({}, '12 ft')).toBe('12 ft');
    expect(captionText({ custom: { label: ' Kitchen ' } }, '12 ft')).toBe(
      'Kitchen: 12 ft'
    );
    expect(captionText({ custom: { label: 'Kitchen' } }, '')).toBe('Kitchen');
    expect(labelOf({ custom: { label: 42 } })).toBe('');
  });

  it("places a distance's value on the line, above it, or moved", () => {
    const mid = { x: 100, y: 100 };
    expect(captionPlace({}, mid, 0)).toBeNull();
    // Above a level line: 8 pt up (the screen's y runs down)
    expect(
      captionPlace({ custom: { captionPosition: 'top' } }, mid, 0)
    ).toEqual({ anchor: { x: 100, y: 92 }, off: true });
    // Moved along a line at 90° (pointing down the screen), and up from it
    const p = captionPlace({ captionOffset: { dx: 10, dy: 4 } }, mid, 90)!;
    expect(p.anchor.x).toBeCloseTo(104, 9);
    expect(p.anchor.y).toBeCloseTo(110, 9);
  });
});

describe('measuring without a markup', () => {
  const fake = (kind: string | null) => ({
    scale: { get: () => ({}) },
    mode: { get: () => kind },
    scaleAt: () => ({
      preset: null as unknown,
      area: null as unknown,
      userUnit: 1,
    }),
    snapshot: (k: string, pts: unknown[]) => ({ toolId: k, n: pts.length }),
  });
  const line = {
    type: 4,
    linePoints: { start: { x: 0, y: 0 }, end: { x: 72, y: 0 } },
  };

  it('adds the measurement when it is kept (the default)', () => {
    localStorage.removeItem('paperwing:measure-prefs');
    setMeasurePrefs({ keep: true });
    (globalThis as Record<string, unknown>).__pwMeasure = fake('distance');
    expect(takeMeasurement('d', 0, line)).toBe(false);
    expect(lastReadout('d')).toBeNull();
  });

  it('reads it out instead when not', () => {
    setMeasurePrefs({ keep: false });
    expect(takeMeasurement('d', 2, line)).toBe(true);
    expect(lastReadout('d')).toMatchObject({
      docId: 'd',
      pageIndex: 2,
      snapshot: { toolId: 'distance', n: 2 },
    });
    expect(lastReadout('other')).toBeNull();
    clearReadout();
    expect(lastReadout()).toBeNull();
    // Another tool's annotation, or no measuring tool: added as usual
    expect(takeMeasurement('d', 0, { ...line, type: 7 })).toBe(false);
    (globalThis as Record<string, unknown>).__pwMeasure = fake(null);
    expect(takeMeasurement('d', 0, line)).toBe(false);
    delete (globalThis as Record<string, unknown>).__pwMeasure;
    localStorage.removeItem('paperwing:measure-prefs');
  });
});

describe('rulers and the screen', () => {
  it('counts a scale in its own units', () => {
    const p = preset();
    const toIn = { in: 1, ft: 12, m: 39.37007874, cm: 0.3937007874 };
    // 1 in = 10 ft: a point is 10/72 ft
    expect(worldPerPoint(p, toIn)).toBeCloseTo(10 / 72, 12);
  });

  it('marks 1, 2 or 5 × 10ⁿ, far enough apart', () => {
    // An inch a page inch at 100% (72 px): every inch, fifths between
    expect(rulerStep(1 / 72)).toEqual({ major: 1, minor: 5 });
    expect(rulerStep(1 / 144).major).toBe(0.5);
    expect(rulerStep(1 / 288).major).toBe(0.2);
    expect(rulerStep(10 / 72).major).toBe(10);
    expect(rulerStep(1000).major).toBe(100000);
    expect(tickLabel(0.30000000000000004, 0.1)).toBe('0.3');
    expect(tickLabel(-0, 1)).toBe('0');
    expect(tickLabel(250, 50)).toBe('250');
  });

  it("finds a page's points on the screen, turned any way, and back", () => {
    for (const rot of [0, 1, 2, 3]) {
      const f: PageFrame = {
        left: 50,
        top: 20,
        width: rot % 2 ? 792 : 612,
        height: rot % 2 ? 612 : 792,
        W: 612,
        H: 792,
        rot,
      };
      const s = toScreen(f, 100, 700);
      const back = fromScreen(f, s.x, s.y);
      expect(back.x).toBeCloseTo(100, 9);
      expect(back.y).toBeCloseTo(700, 9);
    }
    // Upright: the top left corner (0, H) is the box's corner
    const f: PageFrame = {
      left: 50,
      top: 20,
      width: 306,
      height: 396,
      W: 612,
      H: 792,
      rot: 0,
    };
    expect(toScreen(f, 0, 792)).toEqual({ x: 50, y: 20 });
    expect(toScreen(f, 612, 0)).toEqual({ x: 356, y: 416 });
    // A quarter turn clockwise: the bottom left (0, 0) goes to the top left
    expect(toScreen({ ...f, rot: 1, width: 396, height: 306 }, 0, 0)).toEqual({
      x: 50,
      y: 20,
    });
  });
});

describe('fix round: scales, units, areas, captions', () => {
  it('writes a calibrated scale per inch, to 4 figures', () => {
    const p = (page: object, world: object) =>
      ({
        id: 'x',
        name: '',
        page,
        world,
        precision: 0.01,
        showSecondary: false,
      }) as never;
    // 283.464569 pt on the page is 4 in in the world: 1 in = 1.016 in
    expect(
      scaleText(p({ value: 283.464569, unit: 'pt' }, { value: 4, unit: 'in' }))
    ).toBe('1 in = 1.016 in');
    expect(
      scaleText(p({ value: 1, unit: 'in' }, { value: 2.83465, unit: 'in' }))
    ).toBe('1 in = 2.835 in');
    expect(scaleNumber(12345.678)).toBe('12346');
    expect(scaleNumber(0.000123456)).toBe('0.0001235');
    expect(scaleNumber(7)).toBe('7');
  });

  it('converts a scale side to another unit, to the precision', () => {
    expect(convertLength(0.5, 'm', 'ft', 0.01)).toBe(1.64);
    expect(convertLength(0.5, 'mm', 'in', 0.01)).toBe(0.01969);
    expect(convertLength(10, 'ft', 'm', 0.1)).toBe(3.048);
    expect(convertLength(3, 'ft', 'in', 1)).toBe(36);
    expect(convertLength(2, 'ft', 'ft', 0.01)).toBe(2);
  });

  it('adds the loops of an outline whose sides cross', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(enclosedArea(square)).toBeCloseTo(10000, 6);
    // A bow tie: two triangles of 2500 each (the shoelace says 0)
    const bowTie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(simpleLoops(bowTie)).toHaveLength(2);
    expect(enclosedArea(bowTie)).toBeCloseTo(5000, 6);
    // A figure eight with a lopsided waist
    const eight = [
      { x: 0, y: 0 },
      { x: 300, y: 100 },
      { x: 300, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(enclosedArea(eight)).toBeCloseTo(15000, 6);
  });

  it("keeps another app's caption above the line unless Paperwing chose", () => {
    expect(captionAbove({})).toBe(false);
    expect(captionAbove({ captionTop: true })).toBe(true);
    expect(
      captionAbove({ captionTop: true, custom: { captionPosition: 'inline' } })
    ).toBe(false);
    expect(captionAbove({ custom: { captionPosition: 'top' } })).toBe(true);
    expect(captionPlace({ captionTop: true }, { x: 0, y: 0 }, 0)).toEqual({
      anchor: { x: 0, y: -8 },
      off: true,
    });
  });

  it("values another app's line without a scale as it shows", () => {
    expect(hasOwnScale({ id: 'a' } as never)).toBe(false);
    expect(hasOwnScale({ id: 'a', measureJson: '{}' } as never)).toBe(true);
    expect(hasOwnScale({ id: 'a', embeddedPreset: {} } as never)).toBe(true);
    expect(shownUnit('4.00 in')).toBe('in');
    expect(shownUnit('12 ft 6 in')).toBe('ft');
    expect(shownUnit('1,234.5 sq ft')).toBe('sq ft');
    expect(shownUnit('Check this')).toBe('');
  });
});
