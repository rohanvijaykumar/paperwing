/**
 * Pages on the screen for measuring's own drawing over them (the rulers,
 * a found place's mark): where a page is shown and how it's turned; and
 * Find a location (a latitude and longitude on the document's maps).
 */
import { findPages } from '../form-layer';
import type { Viewer } from '../viewer';
import {
  clearMarker,
  findOnMaps,
  showMarker,
  toScreen,
  type PageFrame,
} from './coords';
import { latLonPlain, parseLatLon } from './geo';

/** A page's quarter turns clockwise as shown (its own and the view's) */
export function pageTurns(viewer: Viewer, tabId: string, page: number): number {
  let turn = 0;
  try {
    const docId = viewer.docIdOf(tabId);
    turn = Number(
      viewer.cap('document-manager').getDocumentState?.(docId)?.rotation ?? 0
    );
  } catch {
    /* (no view rotation) */
  }
  const rot = ((viewer.pageRotations(tabId)[page] ?? 0) + turn) % 4;
  return Number.isFinite(rot) ? (rot + 4) % 4 : 0;
}

/** A page's box on the screen now, its unrotated size and its quarter
 *  turns (the page's own and the view's); null if it isn't shown */
export function pageFrame(
  viewer: Viewer,
  tabId: string,
  page: number
): PageFrame | null {
  const root = viewer.shadow();
  const layout = viewer.pageLayout(tabId);
  const size = viewer.pageSizes(tabId)[page];
  if (!root || !layout || !size) return null;
  const el = findPages(root, layout).find((p) => p.index === page)?.page;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const rot = pageTurns(viewer, tabId, page);
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    W: size.width,
    H: size.height,
    rot,
  };
}

export type FoundPlace =
  | { ok: true; page: number; x: number; y: number; text: string }
  | { ok: false; why: string };

/**
 * Goes to a latitude and longitude typed in ("39.9, -104.7", "39°54′N
 * 104°40′W") on the document's maps, and marks it for a moment. Says why
 * not if it can't (not a place, no map shows it).
 */
export function findLocation(
  viewer: Viewer,
  tabId: string,
  typed: string
): FoundPlace {
  const ll = parseLatLon(typed);
  if (!ll)
    return {
      ok: false,
      why: 'Type a latitude and longitude, as 39.9, -104.7.',
    };
  const docId = viewer.docIdOf(tabId);
  const pages = viewer.pageSizes(tabId).length;
  const found = docId ? findOnMaps(docId, pages, ll[0], ll[1]) : null;
  const text = latLonPlain(ll[0], ll[1]);
  if (!found)
    return { ok: false, why: `No map in this document shows ${text}.` };
  clearMarker();
  viewer.goToPage(tabId, found.page + 1);
  const frame = () => pageFrame(viewer, tabId, found.page);
  // (once the page is there: the place brought to the middle, marked)
  const mark = () => {
    const f = frame();
    const area = viewer.scrollArea();
    if (f && area) {
      const p = toScreen(f, found.x, found.y);
      const r = area.getBoundingClientRect();
      area.scrollBy({
        left: p.x - (r.left + r.width / 2),
        top: p.y - (r.top + r.height / 2),
        behavior: 'instant',
      });
    }
    showMarker(frame, found.x, found.y, `Found ${text}`, area);
  };
  requestAnimationFrame(() => requestAnimationFrame(mark));
  return { ok: true, ...found, text };
}
