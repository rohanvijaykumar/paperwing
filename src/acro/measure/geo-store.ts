/**
 * The maps of each open document (geo-read.ts reads them from the file),
 * by the viewer's document id, and the hook that gives the viewer a scale
 * for each ("measuring on maps", reskin/viewer-patches-measure.ts).
 */
import { geoMap, geoPreset, onMap, type GeoMap, type GeoViewport } from './geo';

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

/** The viewer asks, for each viewport it can't measure with */
export function installGeoHook(): void {
  (
    globalThis as {
      __pwGeoPreset?: (
        doc: string,
        page: number,
        vp: { i?: number }
      ) => unknown;
    }
  ).__pwGeoPreset = (doc, page, vp) => {
    const map = maps
      .get(doc)
      ?.get(page)
      ?.find((m) => m.vp.index === vp?.i);
    return map ? geoPreset(map) : null;
  };
}
