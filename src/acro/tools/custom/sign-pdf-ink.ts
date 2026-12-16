/**
 * Fill & Sign's signatures (sign-pdf.ts): made as BentoPDF's PDF.js viewer
 * makes them, with PDF.js's own SignatureExtractor. Typed text becomes the
 * outline of its letters in the chosen font, and a drawing stays its
 * strokes. A picture stays a picture, its paper made transparent
 * (sign-pdf-image.ts).
 *
 * Also the saved signatures (and initials): up to 5 of each, kept as PDF.js
 * keeps them (its compressed outlines), or as the picture, in Paperwing's
 * own store. The ones saved by earlier builds (PDF.js's localStorage
 * `pdfjs.signature`) are brought over once.
 */
import { toolsOrigin } from '../../../reskin/origins';
import { ToolEngine } from '../engine';
import {
  imageFromFile,
  imageView,
  readSigImage,
  type SigImage,
} from './sign-pdf-image';

/** A signature's strokes or outlines, in the units it was made in (the
 *  drawing area's pixels, or the image's or typed text's) */
export interface Ink {
  /** Filled outlines (typed, image), or strokes (drawn) */
  areContours: boolean;
  /** Each a flat list of points: x0, y0, x1, y1… */
  curves: number[][];
  width: number;
  height: number;
  /** Strokes' width (0 for outlines) */
  thickness: number;
  /** The box it's placed by (else the box around its curves) */
  box?: { x: number; y: number; w: number; h: number };
  /** A picture, placed as it is (no curves) */
  image?: SigImage;
}

export type SigKind = 'signature' | 'initials';

export interface SavedSig {
  id: string;
  description: string;
  /** PDF.js's compressed outlines (SignatureExtractor.compressSignature);
   *  empty for a picture */
  data: string;
  /** A picture, as it's placed */
  image?: SigImage;
  /** The colour it was made in */
  color?: string;
}

export const MAX_SAVED = 5;

/** BentoPDF's typed-signature fonts (its viewer's Font list) */
export const SIGN_FONTS = [
  { value: 'cursive', label: 'Cursive' },
  { value: 'Kalam', label: 'Kalam', file: 'Kalam.ttf' },
  { value: 'Sacramento', label: 'Sacramento', file: 'Sacramento.ttf' },
  { value: 'AlexBrush', label: 'Alex Brush', file: 'AlexBrush.ttf' },
  { value: 'Allura', label: 'Allura', file: 'Allura.ttf' },
  { value: 'Handlee', label: 'Handlee', file: 'Handlee.ttf' },
] as const;

/** PDF.js's own font for typing a signature (its viewer.css) */
const CURSIVE =
  "'Brush script', 'Apple Chancery', 'Segoe script', 'Freestyle Script', 'Palace Script MT', 'Brush Script MT', TK, cursive, serif";

const loaded = new Map<string, Promise<void>>();

/** The CSS font family to type in with this font, loaded */
export async function signFont(value: string): Promise<string> {
  const font = SIGN_FONTS.find((f) => f.value === value);
  if (!font || !('file' in font)) return CURSIVE;
  const family = `Paperwing sign ${font.value}`;
  if (!loaded.has(family)) {
    const face = new FontFace(
      family,
      `url(${import.meta.env.BASE_URL}pdfjs-viewer/standard_fonts/${font.file})`,
      { style: 'normal', weight: '400' }
    );
    const p = face.load().then((f) => {
      document.fonts.add(f);
    });
    // (a font that failed is tried again next time)
    p.catch(() => loaded.delete(family));
    loaded.set(family, p);
  }
  try {
    await loaded.get(family);
  } catch {
    /* typed in the fallback fonts, as PDF.js would */
  }
  return `"${family}", ${CURSIVE}`;
}

/** PDF.js's extractor (no worker needed) */
async function extractor(): Promise<any> {
  const lib: any = await import('pdfjs-dist');
  return lib.SignatureExtractor;
}

/** The image types PDF.js reads signatures from */
export async function imageTypes(): Promise<string[]> {
  const lib: any = await import('pdfjs-dist');
  return [...(lib.SupportedImageMimeTypes ?? [])];
}

function fromResult(r: any): Ink | null {
  if (!r?.newCurves?.length) return null;
  return {
    areContours: !!r.areContours,
    curves: r.newCurves.map((c: ArrayLike<number>) => Array.from(c)),
    width: r.width,
    height: r.height,
    thickness: r.thickness ?? 0,
  };
}

// (PDF.js sizes what it extracts to a page; any page does, the size is
// only used for its preview)
const PAGE_W = 612;
const PAGE_H = 792;

/** Typed text as the outline of its letters (PDF.js typed signature) */
export async function inkFromText(
  text: string,
  font: string
): Promise<Ink | null> {
  const fontFamily = await signFont(font);
  const SE = await extractor();
  return fromResult(
    SE.extractContoursFromText(
      text,
      // (PDF.js types in italic, in every font)
      { fontFamily, fontStyle: 'italic', fontWeight: '400' },
      PAGE_W,
      PAGE_H,
      0,
      0
    )
  );
}

/** A picture as a signature: placed as it is */
export function inkOfImage(image: SigImage): Ink {
  return {
    areContours: true,
    curves: [],
    width: image.width,
    height: image.height,
    thickness: 0,
    box: { x: 0, y: 0, w: image.width, h: image.height },
    image,
  };
}

/** A picture file as a signature, its paper made transparent; null if
 *  there's nothing on it but paper. Throws if it can't be read. */
export async function inkFromImage(file: File): Promise<Ink | null> {
  const image = await imageFromFile(file);
  return image ? inkOfImage(image) : null;
}

/* Saved signatures ----------------------------------------------------- */

const STORE: Record<SigKind, string> = {
  signature: 'paperwing:fill-sign:signatures',
  initials: 'paperwing:fill-sign:initials',
};
const IMPORTED = 'paperwing:fill-sign:imported';

export function savedSigs(kind: SigKind): SavedSig[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE[kind]) ?? '[]');
    return Array.isArray(list)
      ? list
          .filter(
            (s) =>
              s &&
              typeof s.data === 'string' &&
              (s.data || readSigImage(s.image))
          )
          .slice(0, MAX_SAVED)
      : [];
  } catch {
    return [];
  }
}

function store(kind: SigKind, list: SavedSig[]) {
  localStorage.setItem(STORE[kind], JSON.stringify(list.slice(0, MAX_SAVED)));
}

export async function saveSig(
  kind: SigKind,
  ink: Ink,
  description: string,
  color: string
): Promise<SavedSig | null> {
  const list = savedSigs(kind);
  if (list.length >= MAX_SAVED) return null;
  let saved: SavedSig;
  if (ink.image) {
    // (a picture: as it's placed, so it looks the same every time)
    const { src, width, height, tint } = ink.image;
    saved = {
      id: crypto.randomUUID(),
      description,
      data: '',
      image: { src, width, height, tint },
      color,
    };
  } else {
    const SE = await extractor();
    const data: string = await SE.compressSignature({
      outlines: ink.curves.map((c) => c.map(Math.round)),
      areContours: ink.areContours,
      thickness: ink.thickness,
      width: Math.round(ink.width),
      height: Math.round(ink.height),
    });
    saved = { id: crypto.randomUUID(), description, data, color };
  }
  // (throws if the app's storage is full)
  store(kind, [...list, saved]);
  return saved;
}

export function removeSig(kind: SigKind, id: string): void {
  store(
    kind,
    savedSigs(kind).filter((s) => s.id !== id)
  );
}

const unpacked = new Map<string, Promise<Ink | null>>();

/** A saved signature's strokes or outlines (null if it can't be read) */
export function savedInk(s: SavedSig): Promise<Ink | null> {
  if (!s.data) {
    const image = readSigImage(s.image);
    return Promise.resolve(image ? inkOfImage(image) : null);
  }
  let p = unpacked.get(s.data);
  if (!p) {
    p = extractor()
      .then((SE) => SE.decompressSignature(s.data))
      .then((d: any) =>
        d?.outlines?.length
          ? {
              areContours: !!d.areContours,
              curves: d.outlines.map((c: ArrayLike<number>) => Array.from(c)),
              width: d.width,
              height: d.height,
              thickness: d.thickness ?? 0,
            }
          : null
      )
      .catch((): null => null);
    unpacked.set(s.data, p);
  }
  return p;
}

/** PDF.js's saved signatures as 1.x kept them: in the tool pages' storage,
 *  which in the desktop app is another origin than this one (read there
 *  by a hidden tool page) */
async function oldSignatureStore(): Promise<string | null> {
  const here = localStorage.getItem('pdfjs.signature');
  if (here || toolsOrigin() === location.origin) return here;
  const engine = await ToolEngine.open('remove-metadata.html', []);
  try {
    return await engine.oldSignatures();
  } finally {
    engine.dispose();
  }
}

let importing: Promise<void> | null = null;

/** Signatures saved by earlier builds (in BentoPDF's PDF.js viewer) come
 *  over once, so nobody loses theirs */
export function importOldSignatures(): Promise<void> {
  importing ??= (async () => {
    try {
      if (localStorage.getItem(IMPORTED)) return;
      const raw = await oldSignatureStore();
      localStorage.setItem(IMPORTED, '1');
      const old = JSON.parse(raw ?? 'null');
      if (!old || typeof old !== 'object') return;
      const list = savedSigs('signature');
      for (const [id, v] of Object.entries(old) as [string, any][]) {
        if (list.length >= MAX_SAVED) break;
        if (typeof v?.signatureData !== 'string') continue;
        if (list.some((s) => s.data === v.signatureData)) continue;
        list.push({
          id,
          description: typeof v.description === 'string' ? v.description : '',
          data: v.signatureData,
        });
      }
      store('signature', list);
    } catch (err) {
      // (tried again next time: the tool page didn't answer)
      console.warn('Fill & Sign: bringing over saved signatures', err);
    } finally {
      importing = null;
    }
  })();
  return importing;
}

/* Marks (Paperwing's Check, Cross and Dot) ---------------------------- */

const circle = (n = 24) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [50 + 32 * Math.cos(a), 50 + 32 * Math.sin(a)];
  }).flat();

export const MARKS: Record<'check' | 'cross' | 'dot', Ink> = {
  check: {
    areContours: false,
    curves: [[14, 54, 38, 78, 86, 24]],
    width: 100,
    height: 100,
    thickness: 12,
    box: { x: 0, y: 0, w: 100, h: 100 },
  },
  cross: {
    areContours: false,
    curves: [
      [20, 20, 80, 80],
      [80, 20, 20, 80],
    ],
    width: 100,
    height: 100,
    thickness: 12,
    box: { x: 0, y: 0, w: 100, h: 100 },
  },
  dot: {
    areContours: true,
    curves: [circle()],
    width: 100,
    height: 100,
    thickness: 0,
    box: { x: 0, y: 0, w: 100, h: 100 },
  },
};

/* Drawing it ----------------------------------------------------------- */

/** The box it's placed by: its curves' (and strokes') extent */
export function inkBox(ink: Ink): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (ink.box) return ink.box;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const c of ink.curves)
    for (let i = 0; i + 1 < c.length; i += 2) {
      x0 = Math.min(x0, c[i]);
      x1 = Math.max(x1, c[i]);
      y0 = Math.min(y0, c[i + 1]);
      y1 = Math.max(y1, c[i + 1]);
    }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 1, h: 1 };
  const pad = ink.areContours ? 0 : ink.thickness / 2;
  return {
    x: x0 - pad,
    y: y0 - pad,
    w: Math.max(1, x1 - x0 + 2 * pad),
    h: Math.max(1, y1 - y0 + 2 * pad),
  };
}

type Seg =
  | ['M', number, number]
  | ['L', number, number]
  | ['Q', number, number, number, number]
  | ['Z'];

/** Its curves, smoothed (through the midpoints, as a pen would) */
function segments(ink: Ink): Seg[] {
  const out: Seg[] = [];
  for (const c of ink.curves) {
    const n = c.length >> 1;
    if (!n) continue;
    const x = (i: number) => c[2 * i];
    const y = (i: number) => c[2 * i + 1];
    const mx = (i: number, j: number) => (x(i) + x(j)) / 2;
    const my = (i: number, j: number) => (y(i) + y(j)) / 2;
    if (ink.areContours) {
      if (n < 3) continue;
      out.push(['M', mx(n - 1, 0), my(n - 1, 0)]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        out.push(['Q', x(i), y(i), mx(i, j), my(i, j)]);
      }
      out.push(['Z']);
    } else {
      out.push(['M', x(0), y(0)]);
      if (n === 1) {
        // (a dot: a stroke with round ends)
        out.push(['L', x(0), y(0)]);
        continue;
      }
      for (let i = 1; i < n - 1; i++)
        out.push(['Q', x(i), y(i), mx(i, i + 1), my(i, i + 1)]);
      out.push(['L', x(n - 1), y(n - 1)]);
    }
  }
  return out;
}

const num = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

/** As an SVG path, in its own units (see inkBox for its viewBox) */
export function inkSvgPath(ink: Ink): string {
  return segments(ink)
    .map((s) =>
      s[0] === 'Z'
        ? 'Z'
        : `${s[0]}${s
            .slice(1)
            .map((v) => num(v as number))
            .join(' ')}`
    )
    .join('');
}

/** It shown, filling its box, in this colour (a picture in its own
 *  colours, unless it takes one) */
export function inkView(ink: Ink, color: string): Element {
  return ink.image ? imageView(ink.image, color) : inkSvg(ink, color);
}

/** An SVG of it, filling its box, in this colour */
export function inkSvg(ink: Ink, color: string): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const b = inkBox(ink);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute(
    'viewBox',
    `${num(b.x)} ${num(b.y)} ${num(b.w)} ${num(b.h)}`
  );
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', inkSvgPath(ink));
  if (ink.areContours) {
    path.setAttribute('fill', color);
    path.setAttribute('fill-rule', 'evenodd');
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', num(Math.max(ink.thickness, 0.5)));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
}

/**
 * PDF drawing operators for it, filling a w × h box (PDF points, origin at
 * the box's bottom left), in this colour (r, g, b from 0 to 1)
 */
export function inkPdfOps(
  ink: Ink,
  w: number,
  h: number,
  [r, g, b]: [number, number, number]
): string {
  const box = inkBox(ink);
  const k = Math.min(w / box.w, h / box.h);
  const ox = (w - box.w * k) / 2;
  const oy = (h - box.h * k) / 2;
  const X = (x: number) => num(ox + (x - box.x) * k);
  // (the ink's y runs down, the PDF's up)
  const Y = (y: number) => num(h - oy - (y - box.y) * k);
  const ops: string[] = ['q'];
  const rgb = `${num(r)} ${num(g)} ${num(b)}`;
  if (ink.areContours) ops.push(`${rgb} rg`);
  else
    ops.push(`${rgb} RG`, `${num(Math.max(ink.thickness, 0.5) * k)} w 1 J 1 j`);
  let cx = 0;
  let cy = 0;
  for (const s of segments(ink)) {
    switch (s[0]) {
      case 'M':
        ops.push(`${X(s[1])} ${Y(s[2])} m`);
        [cx, cy] = [s[1], s[2]];
        break;
      case 'L':
        ops.push(`${X(s[1])} ${Y(s[2])} l`);
        [cx, cy] = [s[1], s[2]];
        break;
      case 'Q': {
        // (a quadratic curve as the cubic PDF draws)
        const [, qx, qy, x, y] = s;
        const c1x = cx + (2 / 3) * (qx - cx);
        const c1y = cy + (2 / 3) * (qy - cy);
        const c2x = x + (2 / 3) * (qx - x);
        const c2y = y + (2 / 3) * (qy - y);
        ops.push(`${X(c1x)} ${Y(c1y)} ${X(c2x)} ${Y(c2y)} ${X(x)} ${Y(y)} c`);
        [cx, cy] = [x, y];
        break;
      }
      case 'Z':
        ops.push('h');
        break;
    }
  }
  ops.push(ink.areContours ? 'f*' : 'S', 'Q');
  return ops.join('\n');
}
