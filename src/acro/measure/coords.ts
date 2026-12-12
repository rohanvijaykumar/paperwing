/**
 * Where things are on the page, in the scale's units: the pointer's
 * position (from the page's bottom left, or the scale area's corner)
 * for the info card; on maps, the latitude and longitude to copy, and a
 * place found by its latitude and longitude, marked for a moment.
 */
import { measureBridge, type Pos } from './bridge';
import { latLonAt, latLonPlain, pointOnMap, type GeoMap } from './geo';
import { mapAt, pageMaps } from './geo-store';

/** A page on the screen: its box (as shown) and its quarter turns */
export interface PageFrame {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Unrotated size, PDF points */
  W: number;
  H: number;
  rot: number;
}

/** A point in PDF user space (y up, from the box's corner) on the screen */
export function toScreen(f: PageFrame, x: number, y: number): Pos {
  const v = f.H - y;
  const k = f.width / (f.rot % 2 ? f.H : f.W);
  switch (((f.rot % 4) + 4) % 4) {
    case 1:
      return { x: f.left + (f.H - v) * k, y: f.top + x * k };
    case 2:
      return { x: f.left + (f.W - x) * k, y: f.top + (f.H - v) * k };
    case 3:
      return { x: f.left + v * k, y: f.top + (f.W - x) * k };
    default:
      return { x: f.left + x * k, y: f.top + v * k };
  }
}

/** A point on the screen in PDF user space (y up), the inverse */
export function fromScreen(f: PageFrame, sx: number, sy: number): Pos {
  const k = f.width / (f.rot % 2 ? f.H : f.W) || 1;
  const a = (sx - f.left) / k;
  const b = (sy - f.top) / k;
  switch (((f.rot % 4) + 4) % 4) {
    case 1:
      return { x: b, y: a };
    case 2:
      return { x: f.W - a, y: b };
    case 3:
      return { x: f.W - b, y: f.H - a };
    default:
      return { x: a, y: f.H - b };
  }
}

/**
 * The pointer's position as the info card shows it: "x 12.5 ft, y 3 ft",
 * from the page's bottom left, or from the corner of the scale area it's
 * in, in that scale's units. `p` is top-down (as the viewer gives it).
 */
export function pointerXYText(docId: string, page: number, p: Pos): string {
  const b = measureBridge();
  const h = b?.pageMeta(docId, page)?.pageHeightPdf;
  if (!b || h === undefined) return '';
  const ctx = b.scaleAt(docId, page, p);
  const ox = ctx.area?.box.left ?? 0;
  const oy = ctx.area?.box.bottom ?? 0;
  const chain = b.format.distance(ctx.preset);
  const k = ctx.userUnit || 1;
  const x = b.format.value((p.x - ox) * k, chain);
  const y = b.format.value((h - p.y - oy) * k, chain);
  return `x ${x}, y ${y}`;
}

/** The map under a top-down page point, and where on the earth it is */
export function latLonUnder(
  docId: string,
  page: number,
  p: Pos
): { map: GeoMap; lat: number; lon: number } | null {
  const h = measureBridge()?.pageMeta(docId, page)?.pageHeightPdf;
  if (h === undefined) return null;
  const map = mapAt(docId, page, p.x, h - p.y);
  if (!map) return null;
  const [lat, lon] = latLonAt(map, p.x, h - p.y);
  return { map, lat, lon };
}

/** What Copy coordinates puts on the clipboard: "39.90183, -104.67091" */
export function coordinatesText(
  docId: string,
  page: number,
  p: Pos
): string | null {
  const g = latLonUnder(docId, page, p);
  return g ? latLonPlain(g.lat, g.lon) : null;
}

/** The first map (in page order) showing a latitude and longitude: its
 *  page and the point (PDF user space) */
export function findOnMaps(
  docId: string,
  pages: number,
  lat: number,
  lon: number
): { page: number; x: number; y: number } | null {
  for (let page = 0; page < pages; page++)
    for (const map of [...pageMaps(docId, page)].reverse()) {
      const pt = pointOnMap(map, lat, lon);
      if (pt) return { page, x: pt[0], y: pt[1] };
    }
  return null;
}

let marker: HTMLElement | null = null;
let markerOff: (() => void) | null = null;

/** Takes the found place's mark away */
export function clearMarker(): void {
  markerOff?.();
  markerOff = null;
  marker?.remove();
  marker = null;
}

/**
 * Marks a found place for a while (until the next one, Esc, or 12 s):
 * a ring with a dot, kept over the point as the page scrolls and zooms.
 * `frame` gives the page's place on the screen now.
 */
export function showMarker(
  frame: () => PageFrame | null,
  x: number,
  y: number,
  label: string,
  scroller: HTMLElement | null
): HTMLElement {
  clearMarker();
  const m = document.createElement('div');
  m.className = 'ms-find-mark';
  m.setAttribute('role', 'img');
  m.setAttribute('aria-label', label);
  m.title = label;
  document.body.append(m);
  marker = m;
  const place = () => {
    const f = frame();
    if (!f) {
      m.hidden = true;
      return;
    }
    const p = toScreen(f, x, y);
    m.hidden = false;
    m.style.left = `${p.x}px`;
    m.style.top = `${p.y}px`;
  };
  place();
  let raf = 0;
  const later = () => {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        place();
      });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') clearMarker();
  };
  scroller?.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  window.addEventListener('keydown', key);
  const timer = window.setTimeout(clearMarker, 12000);
  // (the page settles after going to it: placed again then)
  const settle = window.setTimeout(place, 600);
  markerOff = () => {
    scroller?.removeEventListener('scroll', later);
    window.removeEventListener('resize', later);
    window.removeEventListener('keydown', key);
    clearTimeout(timer);
    clearTimeout(settle);
    cancelAnimationFrame(raf);
  };
  return m;
}
