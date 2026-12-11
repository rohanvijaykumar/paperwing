/**
 * Maps in PDFs: a page viewport (/VP) whose measure dictionary is
 * geographic (/Subtype /GEO) ties points of its box (/LPTS, in a unit
 * square over the box) to latitudes and longitudes (/GPTS). From those:
 * where the pointer is on the earth, distances and areas along the earth's
 * surface (on the WGS 84 ellipsoid), and a scale for the viewer to measure
 * the map with. No viewer here (unit-tested).
 */
import type { ScalePreset, Unit } from './bridge';

export interface GeoViewport {
  /** Its index in the page's /VP array */
  index: number;
  name: string;
  /** PDF user space [x0, y0, x1, y1] */
  bbox: [number, number, number, number];
  /** Latitude, longitude pairs (degrees) */
  gpts: number[];
  /** The same points in the unit square over the box: x, y pairs */
  lpts: number[];
  /** Units the file prefers for distance and area (/PDU: KM, MI…), if
   *  it says */
  distanceUnit?: string;
  areaUnit?: string;
  /** The coordinate system's name or EPSG code, as the file gives it */
  system?: string;
}

/** A 3×3 projective transform, row-major */
type Mat = number[];

/** Solves A·x = b (Gaussian elimination with pivoting); null if singular */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++)
      if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** The transform taking `from` points to `to` points (x, y pairs): a
 *  projective one from 4 points or more (least squares), affine from 3 */
export function fitTransform(from: number[], to: number[]): Mat | null {
  const n = Math.min(from.length, to.length) >> 1;
  if (n < 3) return null;
  if (n === 3) {
    const A: number[][] = [];
    const b: number[] = [];
    for (let i = 0; i < 3; i++) {
      const [x, y] = [from[2 * i], from[2 * i + 1]];
      A.push([x, y, 1, 0, 0, 0]);
      b.push(to[2 * i]);
      A.push([0, 0, 0, x, y, 1]);
      b.push(to[2 * i + 1]);
    }
    const s = solve(A, b);
    return s ? [s[0], s[1], s[2], s[3], s[4], s[5], 0, 0, 1] : null;
  }
  // h = [a b c d e f g h], i = 1: normal equations of the 2n equations
  const N = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const r = new Array(8).fill(0);
  for (let i = 0; i < n; i++) {
    const [x, y] = [from[2 * i], from[2 * i + 1]];
    const [u, v] = [to[2 * i], to[2 * i + 1]];
    const rows: [number[], number][] = [
      [[x, y, 1, 0, 0, 0, -u * x, -u * y], u],
      [[0, 0, 0, x, y, 1, -v * x, -v * y], v],
    ];
    for (const [a, t] of rows)
      for (let j = 0; j < 8; j++) {
        r[j] += a[j] * t;
        for (let k = 0; k < 8; k++) N[j][k] += a[j] * a[k];
      }
  }
  const s = solve(N, r);
  return s ? [...s, 1] : null;
}

export function applyTransform(m: Mat, x: number, y: number): [number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/* WGS 84 */
const A_AXIS = 6378137;
const FLAT = 1 / 298.257223563;
const B_AXIS = A_AXIS * (1 - FLAT);
const E2 = FLAT * (2 - FLAT);
const RAD = Math.PI / 180;

/** Metres between two points on the WGS 84 ellipsoid (Vincenty's inverse
 *  formula; a sphere if it doesn't settle, as for nearly opposite points) */
export function geodesicDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const L = (lon2 - lon1) * RAD;
  const U1 = Math.atan((1 - FLAT) * Math.tan(lat1 * RAD));
  const U2 = Math.atan((1 - FLAT) * Math.tan(lat2 * RAD));
  const [sinU1, cosU1, sinU2, cosU2] = [
    Math.sin(U1),
    Math.cos(U1),
    Math.sin(U2),
    Math.cos(U2),
  ];
  let lambda = L;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda);
    const cosL = Math.cos(lambda);
    const sinSigma = Math.hypot(
      cosU2 * sinL,
      cosU1 * sinU2 - sinU1 * cosU2 * cosL
    );
    if (sinSigma === 0) return 0;
    const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinL) / sinSigma;
    const cos2Alpha = 1 - sinAlpha * sinAlpha;
    const cos2SigmaM = cos2Alpha
      ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha
      : 0;
    const C = (FLAT / 16) * cos2Alpha * (4 + FLAT * (4 - 3 * cos2Alpha));
    const prev = lambda;
    lambda =
      L +
      (1 - C) *
        FLAT *
        sinAlpha *
        (sigma +
          C *
            sinSigma *
            (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    if (Math.abs(lambda - prev) < 1e-12) {
      const u2 =
        (cos2Alpha * (A_AXIS * A_AXIS - B_AXIS * B_AXIS)) / (B_AXIS * B_AXIS);
      const Ak =
        1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const Bk = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const dSigma =
        Bk *
        sinSigma *
        (cos2SigmaM +
          (Bk / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
              (Bk / 6) *
                cos2SigmaM *
                (-3 + 4 * sinSigma * sinSigma) *
                (-3 + 4 * cos2SigmaM * cos2SigmaM)));
      return B_AXIS * Ak * (sigma - dSigma);
    }
  }
  // (a sphere of the same volume)
  const R = 6371008.8;
  const dLat = (lat2 - lat1) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(L / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The authalic latitude (radians): on the sphere of the same area as the
 *  ellipsoid, areas keep their size */
const E = Math.sqrt(E2);
const q = (phi: number) => {
  const s = Math.sin(phi);
  return (
    (1 - E2) *
    (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)))
  );
};
const QP = q(Math.PI / 2);
const R_AUTHALIC = A_AXIS * Math.sqrt(QP / 2);

/** Square metres inside a polygon of (lat, lon) points on the WGS 84
 *  ellipsoid */
export function geodesicArea(points: readonly [number, number][]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [la1, lo1] = points[i];
    const [la2, lo2] = points[(i + 1) % points.length];
    const b1 = Math.asin(Math.max(-1, Math.min(1, q(la1 * RAD) / QP)));
    const b2 = Math.asin(Math.max(-1, Math.min(1, q(la2 * RAD) / QP)));
    let dl = (lo2 - lo1) * RAD;
    if (dl > Math.PI) dl -= 2 * Math.PI;
    if (dl < -Math.PI) dl += 2 * Math.PI;
    sum += dl * (2 + Math.sin(b1) + Math.sin(b2));
  }
  return Math.abs((sum * R_AUTHALIC * R_AUTHALIC) / 2);
}

/** A map, ready to turn page points into latitudes and longitudes */
export interface GeoMap {
  vp: GeoViewport;
  /** Unit square (LPTS) -> (lat, lon) */
  toGeo: Mat;
}

export function geoMap(vp: GeoViewport): GeoMap | null {
  // (fitted on (lon, lat) as x, y: a map's sides run with them)
  const lonlat: number[] = [];
  for (let i = 0; i + 1 < vp.gpts.length; i += 2)
    lonlat.push(vp.gpts[i + 1], vp.gpts[i]);
  const m = fitTransform(vp.lpts, lonlat);
  return m ? { vp, toGeo: m } : null;
}

/** Whether a point (PDF user space) is on the map */
export function onMap(map: GeoMap, x: number, y: number): boolean {
  const [x0, y0, x1, y1] = map.vp.bbox;
  return (
    x >= Math.min(x0, x1) &&
    x <= Math.max(x0, x1) &&
    y >= Math.min(y0, y1) &&
    y <= Math.max(y0, y1)
  );
}

/** A point in PDF user space as [latitude, longitude] */
export function latLonAt(map: GeoMap, x: number, y: number): [number, number] {
  const [x0, y0, x1, y1] = map.vp.bbox;
  const u = (x - x0) / (x1 - x0 || 1);
  const v = (y - y0) / (y1 - y0 || 1);
  const [lon, lat] = applyTransform(map.toGeo, u, v);
  return [lat, lon];
}

/** The inverse of a 3×3 transform; null if it has none */
export function invertTransform(m: Mat): Mat | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-18) return null;
  const k = 1 / det;
  return [
    A * k,
    -(b * i - c * h) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    -(a * f - c * d) * k,
    C * k,
    -(a * h - b * g) * k,
    (a * e - b * d) * k,
  ];
}

/** Where a latitude and longitude are on the map (PDF user space), or null
 *  if it's off the map */
export function pointOnMap(
  map: GeoMap,
  lat: number,
  lon: number
): [number, number] | null {
  const inv = invertTransform(map.toGeo);
  if (!inv) return null;
  const [u, v] = applyTransform(inv, lon, lat);
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const [x0, y0, x1, y1] = map.vp.bbox;
  const x = x0 + u * (x1 - x0);
  const y = y0 + v * (y1 - y0);
  return onMap(map, x, y) ? [x, y] : null;
}

/**
 * A latitude and longitude as typed: "39.90183, -104.67091",
 * "39.9 N 104.67 W", "39° 54′ 6.6″ N, 104° 40′ 15.3″ W" (latitude first;
 * N/S/E/W or a sign); null if it isn't one
 */
export function parseLatLon(text: string): [number, number] | null {
  const t = text
    .trim()
    .replace(/[′’']/g, "'")
    .replace(/[″”"]/g, '"')
    .toUpperCase();
  const part = String.raw`([+-]?\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*'\s*)?(?:(\d+(?:\.\d+)?)\s*"\s*)?([NSEW])?`;
  const m = new RegExp(`^${part}\\s*[,;\\s]\\s*${part}$`).exec(t);
  if (!m) return null;
  const one = (d: string, mi?: string, s?: string, h?: string) => {
    const deg = Number(d);
    const v = Math.abs(deg) + (Number(mi) || 0) / 60 + (Number(s) || 0) / 3600;
    const neg = deg < 0 || /^-/.test(d) || h === 'S' || h === 'W';
    return { v: neg ? -v : v, h };
  };
  let a = one(m[1], m[2], m[3], m[4]);
  let b = one(m[5], m[6], m[7], m[8]);
  // (longitude given first, by its letter)
  if ((a.h === 'E' || a.h === 'W') && (b.h === 'N' || b.h === 'S'))
    [a, b] = [b, a];
  if (Math.abs(a.v) > 90 || Math.abs(b.v) > 180) return null;
  return [a.v, b.v];
}

/** "39.90183, -104.67091": a point to paste elsewhere (latitude first) */
export function latLonPlain(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

/** Metres along the earth between page points (PDF user space), through
 *  each point in turn */
export function pathMetres(map: GeoMap, pts: readonly [number, number][]) {
  let m = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [latLonAt(map, ...pts[i - 1]), latLonAt(map, ...pts[i])];
    m += geodesicDistance(a[0], a[1], b[0], b[1]);
  }
  return m;
}

export function areaSquareMetres(
  map: GeoMap,
  pts: readonly [number, number][]
): number {
  return geodesicArea(pts.map((p) => latLonAt(map, ...p)));
}

/** The file's distance unit as one the scales know (/PDU names) */
function unitOf(pdu: string | undefined, metresAcross: number): Unit {
  switch ((pdu ?? '').toUpperCase()) {
    case 'M':
      return 'm';
    case 'KM':
      return 'km';
    case 'FT':
    case 'USFT':
      return 'ft';
    case 'MI':
      return 'mi';
    default:
      return metresAcross >= 2000 ? 'km' : 'm';
  }
}

const METRES: Record<Unit, number> = {
  in: 0.0254,
  pt: 0.0254 / 72,
  mm: 0.001,
  cm: 0.01,
  ft: 0.3048,
  yd: 0.9144,
  m: 1,
  km: 1000,
  mi: 1609.344,
};

/** A preset the viewer measures the map with: an inch on the page is so
 *  many kilometres (or the file's unit) across, and up and down when that
 *  differs, at the middle of the map. `geo` marks it as the map's own. */
export function geoPreset(map: GeoMap): (ScalePreset & { geo: true }) | null {
  const [x0, y0, x1, y1] = map.vp.bbox;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const step = Math.max(1, Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 20);
  const across = pathMetres(map, [
    [cx - step / 2, cy],
    [cx + step / 2, cy],
  ]);
  const upDown = pathMetres(map, [
    [cx, cy - step / 2],
    [cx, cy + step / 2],
  ]);
  if (!(across > 0) || !(upDown > 0)) return null;
  const width = pathMetres(map, [
    [x0, cy],
    [x1, cy],
  ]);
  const unit = unitOf(map.vp.distanceUnit, width);
  // Metres for a page inch (72 points)
  const perInch = (m: number) => ((m / step) * 72) / METRES[unit];
  const preset: ScalePreset & { geo: true } = {
    id: `geo-${map.vp.index}`,
    name: map.vp.name || 'Map',
    page: { value: 1, unit: 'in' },
    world: { value: Number(perInch(across).toPrecision(8)), unit },
    precision: 0.01,
    showSecondary: false,
    geo: true,
  };
  if (Math.abs(upDown / across - 1) > 0.002)
    preset.vertical = {
      page: { value: 1, unit: 'in' },
      world: { value: Number(perInch(upDown).toPrecision(8)), unit },
    };
  return preset;
}

/** 51.5074° N, 0.1278° W; or 51° 30′ 26.6″ N, 0° 7′ 40.1″ W; signed:
 *  51.5074°, -0.1278° */
export function latLonText(
  lat: number,
  lon: number,
  dms = false,
  signed = false
): string {
  const one = (v: number, pos: string, neg: string) => {
    const hemi = signed ? '' : ` ${v < 0 ? neg : pos}`;
    const sign = signed && v < 0 ? '-' : '';
    const a = Math.abs(v);
    if (!dms) return `${sign}${a.toFixed(5)}°${hemi}`;
    let d = Math.floor(a);
    let m = Math.floor((a - d) * 60);
    let s = Number(((a - d - m / 60) * 3600).toFixed(1));
    if (s >= 60) {
      s = 0;
      m++;
    }
    if (m >= 60) {
      m = 0;
      d++;
    }
    return `${sign}${d}° ${m}′ ${s.toFixed(1)}″${hemi}`;
  };
  return `${one(lat, 'N', 'S')}, ${one(lon, 'E', 'W')}`;
}

/** Metres (or square metres) in the unit a map's values are shown in */
export function metresIn(metres: number, unit: Unit, square = false): number {
  const k = METRES[unit];
  return metres / (square ? k * k : k);
}
