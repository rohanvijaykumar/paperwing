/**
 * Remove blank pages: BentoPDF's detection (logic/remove-blank-pages-page.ts,
 * isPageBlank and detectBlankPages), lifted out of its page, which runs
 * its DOM as it loads. Same numbers: each page drawn by pdf.js at half
 * size; a pixel is "not white" when the mean of its red, green and blue is
 * under 240; a page is blank when at most `5 - sensitivity / 100 × 4.9` per
 * cent of its pixels are not white (5% at 0, 0.1% at 100).
 */
import { loadPdfjs } from '../../thumbnails';

/** BentoPDF's slider default */
export const DEFAULT_SENSITIVITY = 80;
/** The scale pages are drawn at to be checked */
export const CHECK_SCALE = 0.5;
/** Brighter than this (mean of R, G, B) counts as white */
export const WHITE_FROM = 240;

/** Most of a page, in per cent, that may be not white for it to be blank */
export function maxNonWhitePercent(sensitivity: number): number {
  const s = Number.isFinite(sensitivity) ? sensitivity : DEFAULT_SENSITIVITY;
  return 5 - (s / 100) * 4.9;
}

/** How much of an RGBA image, in per cent, isn't white */
export function nonWhitePercent(data: ArrayLike<number>): number {
  const total = data.length / 4;
  if (!total) return 0;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4)
    if ((data[i] + data[i + 1] + data[i + 2]) / 3 < WHITE_FROM) dark++;
  return (dark / total) * 100;
}

/** Whether an RGBA image counts as a blank page at this sensitivity */
export function isBlankImage(
  data: ArrayLike<number>,
  sensitivity: number
): boolean {
  return nonWhitePercent(data) <= maxNonWhitePercent(sensitivity);
}

export interface FindOptions {
  /** Each page checked (1-based count so far, of total) */
  onProgress?(done: number, total: number): void;
  /** Stop early (the tool closed) */
  cancelled?(): boolean;
}

/** The blank pages of a PDF, 0-based, in order */
export async function findBlankPages(
  bytes: ArrayBuffer,
  sensitivity: number,
  opts: FindOptions = {}
): Promise<number[]> {
  const { lib, worker } = await loadPdfjs();
  const doc = await lib.getDocument({
    data: new Uint8Array(bytes.slice(0)),
    worker,
    wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
    isEvalSupported: false,
  }).promise;
  const found: number[] = [];
  try {
    const total = doc.numPages;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas to draw the pages on');
    for (let i = 1; i <= total; i++) {
      if (opts.cancelled?.()) break;
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: CHECK_SCALE });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (isBlankImage(data, sensitivity)) found.push(i - 1);
      page.cleanup();
      opts.onProgress?.(i, total);
    }
  } finally {
    void doc.destroy();
  }
  return found;
}
