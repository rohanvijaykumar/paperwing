/**
 * The page scale in the file. Typed in the Measure panel (or calibrated),
 * it's written to every page as a viewport (/VP) the size of the page,
 * first in the page's list, with its /Measure: the file keeps it and
 * other apps measure with it. Scale areas and maps come after it in the
 * list, so they still win where they are. A file whose pages all have
 * such a viewport at one scale opens with it as its page scale.
 *
 * The viewer doesn't take these viewports for scale areas ("the page
 * scale in the file", reskin/viewer-patches-measure.ts): it measures with
 * the page scale as before, and Calibrate and Set scale change that.
 */
import type { Viewer } from '../viewer';
import { measureBridge, type ScalePreset } from './bridge';

export const PAGE_SCALE_NAME = 'Page scale';

/** A page's viewports as the engine lists them (box from the page's
 *  corner) */
interface Vp {
  i: number;
  BBox?: number[];
  Name?: string;
  Measure?: { Subtype?: string } & Record<string, unknown>;
  PtData?: unknown;
}

interface DocState {
  tabId: string;
  /** The page scale as the file has it (a key, see keyOf); null until
   *  the file's been read */
  inFile: string | null;
  /** Page-sized viewports first in their pages' lists are the page scale
   *  (a file opened with one on every page, or written by Paperwing) */
  owned: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  busy: boolean;
  offs: (() => void)[];
}

const docs = new Map<string, DocState>();

function keyOf(p: ScalePreset): string {
  return JSON.stringify([
    p.page,
    p.world,
    p.precision,
    !!p.showSecondary,
    p.showSecondary ? (p.secondary ?? null) : null,
    p.vertical ?? null,
  ]);
}

/** 1 in = 1 in, as a new document starts */
function isPlain(p: ScalePreset): boolean {
  return (
    p.page.unit === p.world.unit &&
    p.page.value === p.world.value &&
    !p.vertical &&
    !p.showSecondary
  );
}

/** A viewport the size of the page, first in its list, with a scale (not
 *  a map's): what a page scale is written as */
function pageSized(
  viewer: Viewer,
  tabId: string,
  page: number,
  vp: Vp | undefined
): boolean {
  const size = viewer.pageSizes(tabId)[page];
  const b = vp?.BBox;
  if (!vp || vp.i !== 0 || !size || !Array.isArray(b) || b.length !== 4)
    return false;
  if (!vp.Measure || vp.PtData || vp.Measure.Subtype === 'GEO') return false;
  const [l, r] = [Math.min(b[0], b[2]), Math.max(b[0], b[2])];
  const [lo, hi] = [Math.min(b[1], b[3]), Math.max(b[1], b[3])];
  return l <= 1 && lo <= 1 && r >= size.width - 1 && hi >= size.height - 1;
}

/** Each page's viewports, read from the engine now */
async function readVps(
  viewer: Viewer,
  tabId: string
): Promise<{ pages: Map<number, Vp[]>; uu: Map<number, number> } | null> {
  const ed = viewer.engineDoc(tabId);
  if (!ed?.engine?.getScaleAreas) return null;
  try {
    const json: string | null = await ed.engine
      .getScaleAreas(ed.doc)
      .toPromise();
    const list = JSON.parse(json ?? '[]') as {
      p?: number;
      uu?: number;
      vp?: Vp[];
    }[];
    const pages = new Map<number, Vp[]>();
    const uu = new Map<number, number>();
    for (const e of Array.isArray(list) ? list : []) {
      if (typeof e?.p !== 'number') continue;
      pages.set(e.p, Array.isArray(e.vp) ? e.vp : []);
      if (typeof e.uu === 'number' && e.uu > 0) uu.set(e.p, e.uu);
    }
    return { pages, uu };
  } catch {
    return null;
  }
}

/** Whether the viewer should leave a page's viewport out of its scale
 *  areas: it's the page scale */
function isPageScaleVp(docId: string, page: number, vp: Vp): boolean {
  const st = docs.get(docId);
  if (!st) return false;
  const viewer = viewerRef;
  if (!viewer || !pageSized(viewer, st.tabId, page, vp)) return false;
  return st.owned || vp.Name === PAGE_SCALE_NAME;
}

let viewerRef: Viewer | null = null;

/** Reads the page scale from a file that has one on every page */
async function adopt(viewer: Viewer, docId: string, st: DocState, tries = 0) {
  const b = measureBridge();
  const read = await readVps(viewer, st.tabId);
  if (!b || docs.get(docId) !== st) return;
  // (the document not ready yet)
  if (!read || viewer.docIdOf(st.tabId) !== docId) {
    if (tries < 20)
      setTimeout(() => void adopt(viewer, docId, st, tries + 1), 300);
    return;
  }
  const pages = viewer.pageSizes(st.tabId).length;
  const presets: ScalePreset[] = [];
  for (let p = 0; p < pages; p++) {
    const vp = read.pages.get(p)?.[0];
    if (!pageSized(viewer, st.tabId, p, vp)) break;
    const preset = b.parsePreset(JSON.stringify(vp!.Measure), read.uu.get(p));
    if (!preset) break;
    presets.push(preset);
  }
  const first = presets[0];
  if (
    first &&
    presets.length === pages &&
    presets.every(
      (p) =>
        p.world.unit === first.world.unit && (b.vp?.same(p, first) ?? false)
    )
  ) {
    st.owned = true;
    const active = b.scale.active(docId);
    b.scale.update(docId, active.id, {
      page: { ...first.page },
      world: { ...first.world },
      precision: first.precision,
      showSecondary: first.showSecondary,
      secondary: first.secondary,
      vertical: first.vertical,
    });
  }
  st.inFile = keyOf(b.scale.active(docId));
  // (the viewer reads its scale areas again, without these)
  await b.areas.reload(docId);
}

/** Writes the page scale to every page (or takes it away: 1 in = 1 in) */
async function write(viewer: Viewer, docId: string, st: DocState) {
  const b = measureBridge();
  if (!b?.vp || st.busy || st.inFile === null) return;
  const preset = b.scale.active(docId);
  const key = keyOf(preset);
  if (key === st.inFile) return;
  st.busy = true;
  try {
    const read = await readVps(viewer, st.tabId);
    if (!read || viewer.docIdOf(st.tabId) !== docId) return;
    const plain = isPlain(preset);
    const sizes = viewer.pageSizes(st.tabId);
    let changed = false;
    for (let p = 0; p < sizes.length; p++) {
      const first = read.pages.get(p)?.[0];
      const ours =
        pageSized(viewer, st.tabId, p, first) &&
        (st.owned || first?.Name === PAGE_SCALE_NAME);
      const box = {
        left: 0,
        bottom: 0,
        right: sizes[p].width,
        top: sizes[p].height,
      };
      if (plain) {
        if (ours) changed = (await b.vp.remove(docId, p, 0)) || changed;
        continue;
      }
      if (ours) {
        const at = await b.vp.set(docId, p, 0, box, PAGE_SCALE_NAME, preset);
        changed = at !== null || changed;
        continue;
      }
      const at = await b.vp.set(docId, p, -1, box, PAGE_SCALE_NAME, preset);
      if (at === null) continue;
      changed = true;
      // (first in the list: scale areas and maps after it win)
      if (at > 0) await b.vp.move(docId, p, at, 0);
    }
    st.inFile = key;
    st.owned = !plain;
    if (changed) {
      await b.areas.reload(docId);
      viewer.markChanged(st.tabId);
    }
  } finally {
    st.busy = false;
  }
  // (changed again meanwhile)
  if (keyOf(b.scale.active(docId)) !== st.inFile) schedule(viewer, docId, st);
}

function schedule(viewer: Viewer, docId: string, st: DocState) {
  if (st.timer) clearTimeout(st.timer);
  st.timer = setTimeout(() => {
    st.timer = null;
    void write(viewer, docId, st);
  }, 300);
}

/** Keeps a document's page scale in its file, from when it's opened */
export function watchPageScale(
  viewer: Viewer,
  tabId: string,
  docId: string
): void {
  const b = measureBridge();
  if (!b?.vp || docs.has(docId)) return;
  viewerRef = viewer;
  (
    globalThis as {
      __pwPageScaleVp?: (doc: string, page: number, vp: Vp) => boolean;
    }
  ).__pwPageScaleVp = isPageScaleVp;
  const st: DocState = {
    tabId,
    inFile: null,
    owned: false,
    timer: null,
    busy: false,
    offs: [],
  };
  docs.set(docId, st);
  st.offs.push(
    b.scale.sub(docId, () => {
      if (st.inFile !== null) schedule(viewer, docId, st);
    })
  );
  void adopt(viewer, docId, st);
}

export function forgetPageScale(docId: string): void {
  const st = docs.get(docId);
  if (!st) return;
  if (st.timer) clearTimeout(st.timer);
  st.offs.forEach((off) => off());
  docs.delete(docId);
}
