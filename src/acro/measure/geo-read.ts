/**
 * Reads a PDF's maps: each page's viewports (/VP) whose /Measure is
 * geographic (/Subtype /GEO), with their points and coordinate system
 * (geo.ts uses them). pdf-lib, as the viewer's engine passes on only the
 * subtype.
 */
import type { GeoViewport } from './geo';

type PdfLib = typeof import('pdf-lib');

/** The maps on each page (0-based), only pages that have one */
export async function readGeoViewports(
  bytes: ArrayBuffer | Uint8Array
): Promise<Map<number, GeoViewport[]>> {
  const lib: PdfLib = await import('pdf-lib');
  const { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, PDFString } = lib;
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
    throwOnInvalidObject: false,
  });
  const out = new Map<number, GeoViewport[]>();
  const nums = (a: unknown): number[] => {
    if (!(a instanceof PDFArray)) return [];
    const r: number[] = [];
    for (let i = 0; i < a.size(); i++) {
      const v = a.lookup(i);
      if (v instanceof PDFNumber) r.push(v.asNumber());
    }
    return r;
  };
  const text = (v: unknown): string | undefined => {
    if (v instanceof PDFString) return v.decodeText();
    if (v && typeof (v as { decodeText?: unknown }).decodeText === 'function')
      return (v as { decodeText(): string }).decodeText();
    if (v instanceof PDFName) return v.decodeText();
    return undefined;
  };
  doc.getPages().forEach((page, p) => {
    const vps = page.node.lookup(PDFName.of('VP'));
    if (!(vps instanceof PDFArray)) return;
    const maps: GeoViewport[] = [];
    const [ox, oy] = boxCorner(page);
    for (let i = 0; i < vps.size(); i++) {
      const vp = vps.lookup(i);
      if (!(vp instanceof PDFDict)) continue;
      const m = vp.lookup(PDFName.of('Measure'));
      if (!(m instanceof PDFDict)) continue;
      const sub = m.lookup(PDFName.of('Subtype'));
      if (!(sub instanceof PDFName) || sub.decodeText() !== 'GEO') continue;
      const bbox = nums(vp.lookup(PDFName.of('BBox')));
      const gpts = nums(m.lookup(PDFName.of('GPTS')));
      let lpts = nums(m.lookup(PDFName.of('LPTS')));
      // (no LPTS: the points are the corners of Bounds, or of the box)
      if (lpts.length !== gpts.length) {
        const bounds = nums(m.lookup(PDFName.of('Bounds')));
        lpts =
          bounds.length === gpts.length ? bounds : [0, 0, 0, 1, 1, 1, 1, 0];
      }
      if (bbox.length !== 4 || gpts.length < 6 || lpts.length !== gpts.length)
        continue;
      const pdu = m.lookup(PDFName.of('PDU'));
      const units =
        pdu instanceof PDFArray
          ? [0, 1].map((k) => text(pdu.lookup(k)))
          : [undefined, undefined];
      const gcs = m.lookup(PDFName.of('GCS'));
      let system: string | undefined;
      if (gcs instanceof PDFDict) {
        const epsg = gcs.lookup(PDFName.of('EPSG'));
        const wkt = text(gcs.lookup(PDFName.of('WKT')));
        system =
          epsg instanceof PDFNumber
            ? `EPSG:${epsg.asNumber()}`
            : /^\w+\["([^"]+)"/.exec(wkt ?? '')?.[1];
      }
      maps.push({
        index: i,
        name: text(vp.lookup(PDFName.of('Name'))) ?? '',
        bbox: [bbox[0] - ox, bbox[1] - oy, bbox[2] - ox, bbox[3] - oy],
        gpts,
        lpts,
        distanceUnit: units[0],
        areaUnit: units[1],
        system,
      });
    }
    if (maps.length) out.set(p, maps);
  });
  return out;
}

/** Where the page's box starts: the corner of its MediaBox and CropBox
 *  overlap (the box the page is drawn from) */
function boxCorner(page: {
  getMediaBox(): { x: number; y: number; width: number; height: number };
  getCropBox(): { x: number; y: number; width: number; height: number };
}): [number, number] {
  try {
    const m = page.getMediaBox();
    const c = page.getCropBox();
    const lo = (b: { x: number; width: number }) =>
      Math.min(b.x, b.x + b.width);
    const loY = (b: { y: number; height: number }) =>
      Math.min(b.y, b.y + b.height);
    return [Math.max(lo(m), lo(c)) || 0, Math.max(loY(m), loY(c)) || 0];
  } catch {
    return [0, 0];
  }
}
