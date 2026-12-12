/**
 * The maps of each open document (geo-read.ts reads them from the file),
 * by the viewer's document id, and the hook that gives the viewer a scale
 * for each ("measuring on maps", reskin/viewer-patches-measure.ts).
 */
import type { Pos, ScalePreset, Unit } from './bridge';
import { measureBridge } from './bridge';
import {
  areaSquareMetres,
  geoMap,
  geoPreset,
  metresIn,
  onMap,
  pathMetres,
  type GeoMap,
  type GeoViewport,
} from './geo';

/** Where a map's scale is from: its page (on a preset, see below) */
export interface GeoPlace {
  doc: string;
  page: number;
}

type GeoScaled = ScalePreset & { geo?: true; pwGeo?: GeoPlace };

const maps = new Map<string, Map<number, GeoMap[]>>();

export function setMaps(docId: string, pages: Map<number, GeoViewport[]>) {
  const byPage = new Map<number, GeoMap[]>();
  for (const [page, vps] of pages) {
    const list = vps.map(geoMap).filter((m): m is GeoMap => !!m);
    if (list.length) byPage.set(page, list);
  }
  if (byPage.size) maps.set(docId, byPage);
  else maps.delete(docId);
}

export function forgetMaps(docId: string) {
  maps.delete(docId);
}

export function hasMaps(docId: string): boolean {
  return maps.has(docId);
}

/** The map under a point (PDF user space) on a page; the last one listed
 *  wins where they overlap, as for scale areas */
export function mapAt(
  docId: string,
  page: number,
  x: number,
  y: number
): GeoMap | null {
  const list = maps.get(docId)?.get(page) ?? [];
  for (let i = list.length - 1; i >= 0; i--)
    if (onMap(list[i], x, y)) return list[i];
  return null;
}

export function pageMaps(docId: string, page: number): GeoMap[] {
  return maps.get(docId)?.get(page) ?? [];
}

/** Metres in the world for an inch on the page, at a scale */
function metresPerInch(p: ScalePreset): number {
  const inches = metresIn(p.page.value, 'in') * metresOf(p.page.unit);
  return (metresOf(p.world.unit) * p.world.value) / inches;
}

function metresOf(unit: Unit): number {
  return 1 / metresIn(1, unit);
}

/**
 * A length (or area) measured on a map along the earth, in the viewer's
 * raw units for this scale (what the scale's number formats turn into
 * its unit), so captions, the text and the info card all read the
 * geodesic value; null where it's off the map (then it's at the scale).
 */
export function geoRaw(
  pts: readonly Pos[],
  ctx: { preset: GeoScaled },
  area: boolean
): number | null {
  const where = ctx.preset?.pwGeo;
  const b = measureBridge();
  if (!where || !b || !pts.length) return null;
  const h = b.pageMeta(where.doc, where.page)?.pageHeightPdf;
  if (h === undefined) return null;
  const up = pts.map((p): [number, number] => [p.x, h - p.y]);
  const map = mapAt(where.doc, where.page, up[0][0], up[0][1]);
  if (!map) return null;
  const chain = area
    ? b.format.area(ctx.preset)
    : b.format.distance(ctx.preset);
  const c = chain[0]?.C;
  const unit = ctx.preset.world.unit;
  if (!c || !Number.isFinite(c)) return null;
  const v = area
    ? metresIn(areaSquareMetres(map, up), unit, true)
    : metresIn(pathMetres(map, up), unit);
  return Number.isFinite(v) ? v / c : null;
}

/** A measurement's own scale, marked as its map's when it's on one and at
 *  that map's scale (read back from the file, where it's written as a
 *  scale like any other) */
export function ownGeo(
  doc: string,
  a: { pageIndex?: number; linePoints?: { start: Pos }; vertices?: Pos[] },
  preset: ScalePreset
): GeoScaled {
  if (!maps.has(doc)) return preset;
  const page = a?.pageIndex ?? 0;
  const first = a?.linePoints?.start ?? a?.vertices?.[0];
  const h = measureBridge()?.pageMeta(doc, page)?.pageHeightPdf;
  if (!first || h === undefined) return preset;
  const map = mapAt(doc, page, first.x, h - first.y);
  const own = map ? geoPreset(map) : null;
  if (!own) return preset;
  const k = metresPerInch(preset) / metresPerInch(own);
  return Math.abs(k - 1) < 1e-3
    ? { ...preset, geo: true, pwGeo: { doc, page } }
    : preset;
}

/** The viewer asks, for each viewport it can't measure with */
export function installGeoHook(): void {
  const g = globalThis as {
    __pwGeoPreset?: (doc: string, page: number, vp: { i?: number }) => unknown;
    __pwGeoRaw?: typeof geoRaw;
    __pwGeoOwn?: typeof ownGeo;
  };
  g.__pwGeoPreset = (doc, page, vp) => {
    const map = maps
      .get(doc)
      ?.get(page)
      ?.find((m) => m.vp.index === vp?.i);
    const preset = map ? geoPreset(map) : null;
    return preset ? { ...preset, pwGeo: { doc, page } } : null;
  };
  g.__pwGeoRaw = geoRaw;
  g.__pwGeoOwn = ownGeo;
}
