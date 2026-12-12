/**
 * The measurements in a document (distance, perimeter and area
 * annotations, Paperwing's or another app's), each with its value worked
 * out at its scale: for the CSV export and the info card.
 */
import type { Annot, Viewer } from '../viewer';
import {
  KIND_OF_INTENT,
  measureBridge,
  type MeasureKind,
  type Pos,
  type ScaleContext,
} from './bridge';
import { labelOf } from './caption';
import { isoDate, scaleText, type MeasurementRow } from './format';
import { areaSquareMetres, metresIn, pathMetres, type GeoMap } from './geo';
import { mapAt } from './geo-store';

/** A measurement annotation as the viewer holds it */
export interface MeasureAnnot extends Annot {
  intent?: string;
  linePoints?: { start: Pos; end: Pos };
  vertices?: Pos[];
  measure?: unknown;
  measureJson?: string;
  embeddedPreset?: unknown;
}

/**
 * Whether a measurement carries its own scale (a /Measure: Paperwing's
 * all do). Another app's dimension line without one isn't measured: it's
 * valued as its text shows, never at the page's scale.
 */
export function hasOwnScale(a: Annot | null | undefined): boolean {
  const m = a as MeasureAnnot | null | undefined;
  return !!(m && (m.embeddedPreset || m.measureJson || m.measure));
}

/** The unit written after a value shown ("4.00 in" → "in", "12 ft 6 in"
 *  → "ft"), else "" */
export function shownUnit(text: string): string {
  return (
    /^\s*[-+]?[\d.,]+\s*([^\d]*?)\s*(?:\d|$)/.exec(text)?.[1] ?? ''
  ).trim();
}

export function kindOf(a: Annot | null | undefined): MeasureKind | null {
  const intent = (a as MeasureAnnot | null)?.intent;
  return (intent && KIND_OF_INTENT[intent]) || null;
}

export function pointsOf(a: MeasureAnnot): Pos[] {
  if (a.linePoints) return [a.linePoints.start, a.linePoints.end];
  return a.vertices ? [...a.vertices] : [];
}

/** A measurement's value at its scale: as shown, as a number, its unit */
export function valueOf(
  docId: string,
  a: MeasureAnnot,
  kind: MeasureKind
): {
  value: string;
  number: number;
  unit: string;
  ctx: ScaleContext;
} | null {
  const b = measureBridge();
  if (!b || !hasOwnScale(a)) return null;
  const pts = pointsOf(a);
  const ctx = b.annotationScale(docId, a);
  const raw = kind === 'area' ? b.areaOf(pts, ctx) : b.length(pts, ctx);
  const chain =
    kind === 'area' ? b.format.area(ctx.preset) : b.format.distance(ctx.preset);
  if (!chain.length) return null;
  return {
    value: b.format.value(raw, chain),
    number: raw * chain[0].C,
    unit: chain[0].U,
    ctx,
  };
}

/** Page points (top-down, as annotations hold them) in PDF user space */
function userSpace(
  docId: string,
  page: number,
  pts: Pos[]
): [number, number][] {
  const h = measureBridge()?.pageMeta(docId, page)?.pageHeightPdf;
  return pts.map((p) => [p.x, h === undefined ? p.y : h - p.y]);
}

/** Along the earth, for a measurement on a map: "1.24 km", or null */
export function geodesicOf(
  docId: string,
  a: MeasureAnnot,
  kind: MeasureKind,
  unitHint?: string
): { text: string; metres: number; map: GeoMap } | null {
  const pts = userSpace(docId, a.pageIndex, pointsOf(a));
  if (!pts.length) return null;
  const map = mapAt(docId, a.pageIndex, pts[0][0], pts[0][1]);
  if (!map) return null;
  const unit = (
    ['km', 'm', 'mi', 'ft'].includes(unitHint?.replace('²', '') ?? '')
      ? unitHint!.replace('²', '')
      : 'km'
  ) as 'km' | 'm' | 'mi' | 'ft';
  if (kind === 'area') {
    const m2 = areaSquareMetres(map, pts);
    return {
      text: `${metresIn(m2, unit, true).toFixed(3)} ${unit}²`,
      metres: m2,
      map,
    };
  }
  const m = pathMetres(
    map,
    kind === 'perimeter' && a.vertices ? pts : pts.slice(0, 2)
  );
  return { text: `${metresIn(m, unit).toFixed(3)} ${unit}`, metres: m, map };
}

/** Every measurement in the open document, page by page, top to bottom */
export function measurementRows(
  viewer: Viewer,
  tabId: string
): MeasurementRow[] {
  const docId = viewer.docIdOf(tabId);
  if (!docId) return [];
  const rows: (MeasurementRow & { top: number })[] = [];
  const pages = viewer.pageSizes(tabId).length;
  for (let p = 0; p < pages; p++) {
    for (const annot of viewer.pageAnnotations(tabId, p)) {
      const a = annot as MeasureAnnot;
      const kind = kindOf(a);
      if (!kind) continue;
      const v = valueOf(docId, a, kind);
      const geo = geodesicOf(docId, a, kind, v?.unit);
      rows.push({
        page: p + 1,
        kind,
        value: v?.value ?? a.contents ?? '',
        number: v?.number ?? Number.parseFloat(a.contents ?? ''),
        unit: v?.unit ?? shownUnit(a.contents ?? ''),
        scale: v ? scaleText(v.ctx.preset) : '',
        scaleArea: v?.ctx.area?.name ?? '',
        geodesic: geo?.text ?? '',
        // (its label; else its text, when it's more than the value
        // written on it: another app's)
        label:
          labelOf(a) ||
          (!v || (a.contents ?? '').trim() === v.value
            ? ''
            : (a.contents ?? '')),
        author: a.author ?? '',
        date: isoDate(a.modified ?? a.created),
        replies: viewer
          .replies(tabId, a.id)
          .map((r) => r.contents ?? '')
          .filter(Boolean),
        top: a.rect?.origin?.y ?? 0,
      });
    }
  }
  return rows
    .sort((x, y) => x.page - y.page || x.top - y.top)
    .map(({ top: _top, ...r }) => r);
}

/** How many measurements the open document has */
export function measurementCount(viewer: Viewer, tabId: string): number {
  let n = 0;
  const pages = viewer.pageSizes(tabId).length;
  for (let p = 0; p < pages; p++)
    for (const a of viewer.pageAnnotations(tabId, p)) if (kindOf(a)) n++;
  return n;
}
