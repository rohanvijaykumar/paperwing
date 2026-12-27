/**
 * The signing page: what was filled in, put into the PDF. PDF.js adds it to
 * the end of the file and leaves everything before it as it was, which is
 * how Paperwing can tell that nothing else changed when it comes back. Each
 * file made here is checked for that before anyone gets it.
 *
 * What someone filled in for a request is read only after that (lock.ts).
 *
 * A signature is a Stamp annotation over its field, no bigger than the
 * field: outlines (typed, drawn) as they are, a picture as an image.
 */
import { lockFields } from '../acro/sign-request/lock';
import type { SigImage } from '../acro/tools/custom/sign-pdf-image';
import {
  inkSteps,
  type Ink,
  type InkStep,
} from '../acro/tools/custom/sign-pdf-ink';
import type { Widget } from './fields';
import { pdfjs, type OpenedPdf, type Viewport } from './pdf';

export interface Placed {
  /** What was typed, if the signature was */
  typed?: string;
  widget: Widget;
  ink: Ink;
  color: string;
}

/** What PDF.js calls its editors' entries in the storage it saves (it takes
 *  no others, and doesn't export the name) */
const EDITOR = 'pdfjs_internal_editor_';

/** Around a signature in its field, points */
export const SIGNATURE_PAD = 2;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The signature's room in its field */
function room(w: Widget) {
  const pad = Math.min(SIGNATURE_PAD, w.box.width / 8, w.box.height / 8);
  return {
    x: w.box.x + pad,
    y: w.box.y + pad,
    width: w.box.width - 2 * pad,
    height: w.box.height - 2 * pad,
  };
}

/** A box on the page as shown → a PDF rectangle */
function pdfRect(
  viewport: Viewport,
  b: { x: number; y: number; width: number; height: number }
): number[] {
  const [ax, ay] = viewport.convertToPdfPoint(b.x, b.y);
  const [bx, by] = viewport.convertToPdfPoint(b.x + b.width, b.y + b.height);
  return [
    Math.min(ax, bx),
    Math.min(ay, by),
    Math.max(ax, bx),
    Math.max(ay, by),
  ];
}

/**
 * Outlines or strokes as PDF.js writes them: each a flat list, its start at
 * 4 and 5, then six numbers a step (four of them NaN for a straight line)
 */
export function penLines(
  steps: InkStep[],
  at: (x: number, y: number) => number[]
): number[][] {
  const lines: number[][] = [];
  for (const s of steps) {
    const line = lines.at(-1);
    if (s[0] === 'M') lines.push([NaN, NaN, NaN, NaN, ...at(s[1], s[2])]);
    else if (s[0] === 'L') line?.push(NaN, NaN, NaN, NaN, ...at(s[1], s[2]));
    else if (s[0] === 'C')
      line?.push(...at(s[1], s[2]), ...at(s[3], s[4]), ...at(s[5], s[6]));
  }
  return lines;
}

async function picture(image: SigImage, color: string): Promise<ImageBitmap> {
  const img = new Image();
  img.src = image.src;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(img, 0, 0, image.width, image.height);
  if (image.tint) {
    // (its shape, in the colour chosen)
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, image.width, image.height);
  }
  return createImageBitmap(canvas);
}

async function annotation(
  p: Placed,
  viewport: Viewport,
  user: string,
  id: number
): Promise<Record<string, unknown>> {
  const r = room(p.widget);
  const common = {
    pageIndex: p.widget.page,
    rotation: viewport.rotation,
    ...(user ? { user } : {}),
  };
  const image = p.ink.image;
  if (image) {
    const k = Math.min(r.width / image.width, r.height / image.height);
    const width = image.width * k;
    const height = image.height * k;
    return {
      ...common,
      annotationType: pdfjs.AnnotationEditorType.STAMP,
      bitmapId: `signature-${id}`,
      bitmap: await picture(image, p.color),
      rect: pdfRect(viewport, {
        x: r.x + (r.width - width) / 2,
        y: r.y + (r.height - height) / 2,
        width,
        height,
      }),
    };
  }
  const { steps, thickness } = inkSteps(p.ink, r.width, r.height);
  return {
    ...common,
    annotationType: pdfjs.AnnotationEditorType.SIGNATURE,
    isSignature: true,
    areContours: p.ink.areContours,
    color: rgb(p.color),
    opacity: 1,
    thickness: p.ink.areContours ? 0 : thickness,
    lines: penLines(steps, (x, y) =>
      viewport.convertToPdfPoint(r.x + x, r.y + r.height - y)
    ),
    // (the field's own box: a stroke's round ends aren't cut off)
    rect: pdfRect(viewport, p.widget.box),
  };
}

export const startsWith = (file: Uint8Array, start: Uint8Array): boolean => {
  if (file.length <= start.length) return false;
  for (let i = 0; i < start.length; i++) if (file[i] !== start[i]) return false;
  return true;
};

/** The signed PDF. Throws rather than give one that isn't the original with
 *  the answers added to it. `lock`: the fields that are read only from now
 *  on, by name */
export async function signedPdf(
  doc: OpenedPdf,
  placed: Placed[],
  user: string,
  lock: string[] = []
): Promise<Uint8Array<ArrayBuffer>> {
  const storage = doc.pdf.annotationStorage;
  const keys: string[] = [];
  let bytes: Uint8Array;
  try {
    for (const [i, p] of placed.entries()) {
      const viewport = doc.pages[p.widget.page].getViewport({ scale: 1 });
      const key = `${EDITOR}${i}`;
      storage.setValue(key, await annotation(p, viewport, user, i));
      keys.push(key);
    }
    bytes = await doc.pdf.saveDocument();
  } finally {
    // (made anew each time: a picture can only be handed over once)
    for (const key of keys) storage.remove(key);
  }
  // (signed all the same, if the file is put together too oddly to lock)
  if (lock.length)
    bytes = await lockFields(bytes, lock).catch((err) => {
      console.warn('lock', err);
      return bytes;
    });
  if (!startsWith(bytes, doc.original))
    throw new Error("the saved PDF doesn't begin with the original");
  await check(bytes, doc, placed);
  return bytes as Uint8Array<ArrayBuffer>;
}

/** Opens what was made, and looks for the signatures in it */
async function check(bytes: Uint8Array, doc: OpenedPdf, placed: Placed[]) {
  const made = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  try {
    if (made.numPages !== doc.pdf.numPages)
      throw new Error('pages are missing');
    for (const n of new Set(placed.map((p) => p.widget.page))) {
      const before = (doc.annotations.get(n) ?? []).length;
      const page = await made.getPage(n + 1);
      const now = (await page.getAnnotations()).length;
      const added = placed.filter((p) => p.widget.page === n).length;
      if (now !== before + added)
        throw new Error(`a signature is missing on page ${n + 1}`);
    }
  } finally {
    void made.loadingTask.destroy();
  }
}
