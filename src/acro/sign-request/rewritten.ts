/**
 * A signed PDF that another app wrote anew: it no longer begins with what was
 * sent (returned.ts), so its pages are compared with the pages that were
 * sent, as Compare files draws them. Outside the marked fields they have to
 * look the same; what's inside them is what was filled in.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { Lib } from '../tools/custom/compare-pdfs-engine';
import type { SignRequest } from './request';
import { offTotals, summary, type Filled, type State } from './returned';

export interface Looks {
  /** The pages (from 1) that look different outside the marked fields */
  pages: number[];
  /** How many pages were sent, and came back */
  count: { sent: number; back: number };
  filled: Filled;
  /** Totals are what they add up to */
  totals: boolean;
}

/** Points to pixels: enough to tell a 3 from an 8 in small print */
const SCALE = 2;
const MOST_PIXELS = 2600;
/** How far apart two shades are before they count as different (of 255) */
const APART = 56;
/** Fewer different pixels than this on a page are how a letter's edge was
 *  drawn, not another letter */
const ENOUGH = 6;
/** Small print in a light grey is no letter's edge: shades this far apart
 *  count too, where there are more of them */
const FAINT = 18;
const ENOUGH_FAINT = 60;
/** Room around a field: a signature's strokes end at its edge */
const AROUND = 3;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** As pdf.js gives a form field's place on a page */
interface Widget {
  subtype: string;
  fieldName?: string;
  fieldType?: string;
  fieldValue?: unknown;
  fieldFlags?: number;
  readOnly?: boolean;
  alternativeText?: string;
  rect: number[];
}

const valueOf = (w: Widget | undefined): string => {
  const v = w?.fieldValue;
  if (Array.isArray(v)) return v.join(', ').trim();
  return typeof v === 'string' && v !== 'Off' ? v.trim() : '';
};

async function widgetsOf(page: PDFPageProxy | null): Promise<Widget[]> {
  if (!page) return [];
  const all = (await page.getAnnotations()) as Widget[];
  return all.filter((a) => a.subtype === 'Widget' && a.fieldName);
}

async function draw(page: PDFPageProxy): Promise<ImageData> {
  const full = page.getViewport({ scale: 1 });
  const scale = Math.min(
    SCALE,
    MOST_PIXELS / Math.max(full.width, full.height, 1)
  );
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  return image;
}

/**
 * The pixels that differ, those in `skip` aside. One that's found right
 * beside its place in the other picture doesn't count: apps place letters a
 * fraction of a pixel apart.
 */
export function differing(
  a: Pick<ImageData, 'data' | 'width' | 'height'>,
  b: Pick<ImageData, 'data' | 'width' | 'height'>,
  skip: Box[],
  inside?: Box,
  apart = APART
): number {
  const { width: w, height: h } = a;
  if (b.width !== w || b.height !== h) return Infinity;
  const near = (
    p: Uint8ClampedArray,
    i: number,
    q: Uint8ClampedArray,
    j: number
  ) =>
    Math.abs(p[i] - q[j]) <= apart &&
    Math.abs(p[i + 1] - q[j + 1]) <= apart &&
    Math.abs(p[i + 2] - q[j + 2]) <= apart;
  const around = (
    p: Uint8ClampedArray,
    q: Uint8ClampedArray,
    x: number,
    y: number
  ) => {
    const i = (y * w + x) * 4;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++)
        if (near(p, i, q, (v * w + u) * 4)) return true;
    return false;
  };
  const x0 = Math.max(0, Math.floor(inside?.x0 ?? 0));
  const y0 = Math.max(0, Math.floor(inside?.y0 ?? 0));
  const x1 = Math.min(w, Math.ceil(inside?.x1 ?? w));
  const y1 = Math.min(h, Math.ceil(inside?.y1 ?? h));
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      if (near(a.data, i, b.data, i)) continue;
      if (around(a.data, b.data, x, y) && around(b.data, a.data, x, y))
        continue;
      if (skip.some((s) => x >= s.x0 && x < s.x1 && y >= s.y0 && y < s.y1))
        continue;
      n++;
    }
  return n;
}

const pageOf = (doc: PDFDocumentProxy, n: number) =>
  n <= doc.numPages ? doc.getPage(n) : Promise.resolve(null);

/** `stopped`: the document was closed meanwhile (gives null) */
export async function compareLooks(
  sent: ArrayBuffer,
  file: ArrayBuffer,
  request: SignRequest,
  stopped: () => boolean
): Promise<Looks | null> {
  const engine = await import('../tools/custom/compare-pdfs-engine');
  const L: Lib = await engine.loadLib();
  const open: PDFDocumentProxy[] = [];
  try {
    const before = await engine.openPdf(L, sent);
    open.push(before);
    const now = await engine.openPdf(L, file);
    open.push(now);
    const pages: number[] = [];
    /** Each marked field, over all its places */
    const states = new Map<
      string,
      {
        f: State['f'];
        /** Something shows in each of its places that wasn't there */
        drawn: boolean;
        was: string;
        /** (null: it isn't a field any more, only what it showed) */
        is: string | null;
      }
    >();
    for (let n = 1; n <= Math.max(before.numPages, now.numPages); n++) {
      if (stopped()) return null;
      const a = await pageOf(before, n);
      const b = await pageOf(now, n);
      if (!a || !b) {
        pages.push(n);
        continue;
      }
      const mine = await widgetsOf(a);
      const theirs = await widgetsOf(b);
      const marked = mine.filter((w) => {
        const asked = request.fields[w.fieldName!];
        return asked && (!w.readOnly || asked.calc);
      });
      const [x, y] = [await draw(a), await draw(b)];
      const viewport = a.getViewport({
        scale: x.width / a.getViewport({ scale: 1 }).width,
      });
      const boxes = marked.map((w): Box => {
        const r = viewport.convertToViewportRectangle(w.rect);
        return {
          x0: Math.min(r[0], r[2]) - AROUND,
          y0: Math.min(r[1], r[3]) - AROUND,
          x1: Math.max(r[0], r[2]) + AROUND,
          y1: Math.max(r[1], r[3]) + AROUND,
        };
      });
      if (
        differing(x, y, boxes) >= ENOUGH ||
        differing(x, y, boxes, undefined, FAINT) >= ENOUGH_FAINT
      )
        pages.push(n);
      for (const [i, w] of marked.entries()) {
        const drawn = differing(x, y, [], boxes[i]) >= ENOUGH;
        const name = w.fieldName!;
        const back = theirs.filter((t) => t.fieldName === name);
        // (a radio's places all give the group's value)
        const is = back.length ? valueOf(back[0]) : null;
        const had = states.get(name);
        if (had) {
          had.drawn =
            had.f.type === 'Sig' ? had.drawn && drawn : had.drawn || drawn;
          had.is ??= is;
          continue;
        }
        states.set(name, {
          f: {
            label:
              w.alternativeText?.trim() ||
              name.split('.').at(-1)!.replace(/_/g, ' '),
            type: w.fieldType ?? '',
            flags: w.fieldFlags ?? 0,
            name,
            asked: request.fields[name],
          },
          drawn,
          was: valueOf(w),
          is,
        });
      }
      a.cleanup();
      b.cleanup();
    }
    const all = [...states.values()].map(({ f, drawn, was, is }): State => {
      // (only a picture of what was typed is left: something is there, but
      // not what)
      const now = is ?? (drawn ? '' : was);
      return {
        f,
        was: is === null && drawn ? '' : was,
        is: now,
        full: f.type === 'Sig' ? drawn : !!now || drawn,
      };
    });
    return {
      pages,
      count: { sent: before.numPages, back: now.numPages },
      filled: summary(all, request),
      totals: !offTotals(all),
    };
  } finally {
    for (const d of open) void d.loadingTask.destroy();
  }
}
