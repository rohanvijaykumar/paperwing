/**
 * Measuring (distance, perimeter, area) in Paperwing's viewer: the viewer
 * draws and stores measurements (standard PDF measurement annotations:
 * Line /IT /LineDimension, PolyLine /PolyLineDimension, Polygon
 * /PolygonDimension, each with its /Measure scale); Paperwing adds
 * - the Measure panel (tools/custom/measure.ts) and the floating
 *   toolbar's Measure button (app.ts),
 * - the measurement info card (info.ts),
 * - Shift for 0°/45°/90° (constrain.ts),
 * - maps: latitude and longitude, distances along the earth, a scale for
 *   the map's area (geo*.ts),
 * - the snapping and magnifier settings for every document (aids.ts),
 * - the CSV export (collect.ts, format.ts),
 * - preferences (prefs.ts): measurements kept on the page or only read
 *   out (transient.ts), leader lines and captions for new distances
 *   (caption.ts), snap distance and colour, the pointer's position,
 * - rulers along the page view, with guides (rulers.ts), and on maps,
 *   Copy coordinates and Find a location (coords.ts, view.ts).
 */
import type { Viewer } from '../viewer';
import { applyAids } from './aids';
import { measureBridge } from './bridge';
import { kindOf } from './collect';
import { angleLock, installAngleLock } from './constrain';
import { readGeoViewports } from './geo-read';
import { forgetMaps, installGeoHook, setMaps } from './geo-store';
import { installCaptions } from './caption';
import { installMeasureInfo } from './info';
import { installMeasurePrefs } from './prefs';
import { installRulers } from './rulers';
import { installTransient } from './transient';
import { pageFrame } from './view';

/** Reads a document's maps, if it has any (the engine says which pages'
 *  viewports are geographic; their points come from the file) */
async function readMaps(viewer: Viewer, tabId: string, docId: string) {
  const ed = viewer.engineDoc(tabId);
  if (!ed?.engine?.getScaleAreas) return;
  let json: string | null;
  try {
    json = await ed.engine.getScaleAreas(ed.doc).toPromise();
  } catch {
    return;
  }
  if (!json || !/"Subtype"\s*:\s*"GEO"/.test(json)) return;
  // (the tab may have moved on to another version meanwhile)
  if (viewer.docIdOf(tabId) !== docId) return;
  const bytes = await viewer.exportBytes(tabId).catch((): null => null);
  if (!bytes || viewer.docIdOf(tabId) !== docId) return;
  try {
    setMaps(docId, await readGeoViewports(bytes));
  } catch (err) {
    console.warn('Reading the maps in the document failed', err);
    return;
  }
  await measureBridge()?.areas.reload(docId);
}

export function installMeasuring(
  viewer: Viewer,
  stage: HTMLElement,
  shownTab: () => string | null
): void {
  installAngleLock();
  installGeoHook();
  installMeasurePrefs();
  installCaptions();
  installTransient();
  // A measurement made, or another tool: the next one starts afresh
  try {
    viewer.cap('annotation').onAnnotationEvent?.((e: { type?: string }) => {
      if (e?.type === 'create') angleLock.reset();
    });
  } catch {
    /* (no annotations: nothing to measure either) */
  }
  viewer.onActiveTool(() => angleLock.reset());
  installDeleteKey(viewer, shownTab);
  const dm = viewer.cap('document-manager');
  dm.onDocumentOpened?.((doc: { id: string; name?: string }) => {
    applyAids(doc.id);
    const tabId = doc.name ?? '';
    setTimeout(() => void readMaps(viewer, tabId, doc.id), 400);
  });
  dm.onDocumentClosed?.((id: string | { id?: string }) => {
    const docId = typeof id === 'string' ? id : id?.id;
    if (docId) forgetMaps(docId);
  });
  installMeasureInfo(viewer, stage, shownTab);
  installRulers({
    stage,
    shownTab,
    docIdOf: (tabId) => viewer.docIdOf(tabId),
    currentPage: (tabId) =>
      Math.max(0, (viewer.pageInfo(tabId)?.current ?? 1) - 1),
    frame: (tabId, page) => pageFrame(viewer, tabId, page),
    scroller: () => viewer.scrollArea(),
    onViewChange: (fn) => {
      const offs = [
        viewer.onPagesMoved(() => fn()),
        viewer.onPageDisplay(() => fn()),
        viewer.onZoom(() => fn()),
        viewer.onPage(() => fn()),
      ];
      return () => offs.forEach((off) => off());
    },
  });
}

/** Delete or Backspace takes away the measurement selected (as its
 *  menu's Delete does): it did nothing */
function installDeleteKey(viewer: Viewer, shownTab: () => string | null) {
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.composedPath()[0];
    if (
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    )
      return;
    if (document.querySelector('.popover, .dlg-backdrop, dialog[open]')) return;
    const tabId = shownTab();
    if (!tabId || !viewer.isShowing(tabId)) return;
    if (!kindOf(viewer.selectedAnnot(tabId)) || !viewer.canAnnotate(tabId))
      return;
    e.preventDefault();
    viewer.command(tabId, 'annotation:delete-selected');
  });
}
