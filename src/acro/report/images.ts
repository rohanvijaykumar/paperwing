/**
 * Pictures for a report: every image is drawn onto a canvas and encoded
 * again before it's sent, which drops metadata (a photo's location, EXIF),
 * keeps it to 2560 px across, and keeps the original from ever leaving.
 * PNG, or JPEG at 90% when the PNG would be over 3 MB.
 */
import { LIMITS } from '../../../relay/src/report';

export const MAX_SIDE = 2560;
const PNG_LIMIT = 3 * 1024 * 1024;
const ACCEPTED = /^image\/(png|jpeg|webp|gif|bmp)$/;

export const isAcceptedImage = (file: Blob): boolean =>
  ACCEPTED.test(file.type);

export async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error('Could not encode the picture')),
      type,
      quality
    )
  );
}

/** A canvas no larger than `max` across or down */
export function fitCanvas(
  source: CanvasImageSource & { width: number; height: number },
  max = MAX_SIDE
): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * scale));
  c.height = Math.max(1, Math.round(source.height * scale));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/** The picture as it will be sent */
export async function encodeForReport(
  canvas: HTMLCanvasElement
): Promise<Blob> {
  const fitted =
    Math.max(canvas.width, canvas.height) > MAX_SIDE
      ? fitCanvas(canvas)
      : canvas;
  const png = await canvasToBlob(fitted, 'image/png');
  if (png.size <= PNG_LIMIT) return png;
  const jpeg = await canvasToBlob(fitted, 'image/jpeg', 0.9);
  if (jpeg.size <= LIMITS.imageBytes) return jpeg;
  // Still too big (a huge, noisy picture): smaller
  return canvasToBlob(fitCanvas(fitted, 1600), 'image/jpeg', 0.85);
}

/** A file, a pasted picture or a capture, made into a report picture */
export async function normaliseImage(blob: Blob): Promise<Blob> {
  const bitmap = await loadBitmap(blob);
  try {
    return await encodeForReport(fitCanvas(bitmap));
  } finally {
    bitmap.close();
  }
}
