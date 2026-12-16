/**
 * Fill & Sign's placed items written into the document (sign-pdf.ts), as
 * BentoPDF's PDF.js viewer saves them: a signature (or a mark) becomes a
 * Stamp annotation drawn with its outlines or strokes, or with its picture
 * (an image with its transparency, as Add stamps' stamps are saved), text
 * a FreeText annotation. Then, if asked, everything is flattened as
 * BentoPDF's "Flatten PDF" does.
 */
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFString,
  StandardFonts,
  type PDFFont,
} from 'pdf-lib';
import { dataUrlBytes, type SigImage } from './sign-pdf-image';
import { inkPdfOps, type Ink } from './sign-pdf-ink';

export interface WriteItem {
  kind: 'text' | 'date' | 'check' | 'cross' | 'dot' | 'signature' | 'initials';
  /** 0-based */
  page: number;
  /** Its centre on the page, PDF points from the page's top left */
  cx: number;
  cy: number;
  /** Its size upright (before `rot`) */
  w: number;
  h: number;
  /** Turned clockwise on the page, in degrees (a multiple of 90) */
  rot: number;
  color: string;
  /** Text: its lines and font size */
  text?: string;
  size?: number;
  ink?: Ink;
  description?: string;
}

/** Text lines are this many font sizes apart, the first baseline this far
 *  down (as the page shows them: CSS line-height 1.2, Helvetica/Arial) */
export const LINE = 1.2;
export const BASELINE = 0.95;

const num = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The fonts for text: Helvetica, or (for letters it hasn't) Liberation
 *  Sans, embedded */
class Fonts {
  private helvetica?: PDFFont;
  private fallback?: Promise<PDFFont>;
  constructor(private doc: PDFDocument) {}
  async for(text: string): Promise<PDFFont> {
    this.helvetica ??= await this.doc.embedFont(StandardFonts.Helvetica);
    try {
      this.helvetica.encodeText(text);
      return this.helvetica;
    } catch {
      this.fallback ??= (async () => {
        const fontkit = (await import('@pdf-lib/fontkit')).default;
        this.doc.registerFontkit(fontkit);
        const bytes = await fetch(
          `${import.meta.env.BASE_URL}pdfjs-viewer/standard_fonts/LiberationSans-Regular.ttf`
        ).then((r) => {
          if (!r.ok) throw new Error('the text font is missing');
          return r.arrayBuffer();
        });
        return this.doc.embedFont(bytes, { subset: true });
      })();
      return this.fallback;
    }
  }
}

/** A picture's margin in its annotation's box (points) */
export const IMAGE_PAD = 1;

/** The signature pictures, each written once however often it's placed
 *  (and once per colour it's placed in) */
class Images {
  private own = new Map<string, Promise<PDFRef>>();
  private tinted = new Map<string, Promise<PDFRef>>();
  constructor(private doc: PDFDocument) {}

  /** The picture as an image: in its own colours, or (one that takes a
   *  colour) in this one */
  for(img: SigImage, color: [number, number, number]): Promise<PDFRef> {
    if (!img.tint) {
      let ref = this.own.get(img.src);
      if (!ref) {
        ref = this.embed(img).then((e) => e.ref);
        this.own.set(img.src, ref);
      }
      return ref;
    }
    const key = `${color.join(',')} ${img.src}`;
    let ref = this.tinted.get(key);
    if (!ref) {
      ref = this.tint(img, color);
      this.tinted.set(key, ref);
    }
    return ref;
  }

  /** As pdf-lib embeds a PNG: its colours, its transparency a soft mask
   *  (/SMask) */
  private async embed(img: SigImage) {
    const png = await this.doc.embedPng(dataUrlBytes(img.src));
    await png.embed();
    return png;
  }

  /** Its shape (the PNG's soft mask, shared) over the colour */
  private shapes = new Map<
    string,
    Promise<{ mask?: PDFRef; w: number; h: number }>
  >();
  private async tint(
    img: SigImage,
    color: [number, number, number]
  ): Promise<PDFRef> {
    let shape = this.shapes.get(img.src);
    if (!shape) {
      shape = this.embed(img).then((png) => {
        const stream = this.doc.context.lookup(png.ref);
        const mask =
          stream instanceof PDFRawStream
            ? stream.dict.get(PDFName.of('SMask'))
            : undefined;
        // (only its mask is used: its own colours go)
        this.doc.context.delete(png.ref);
        return {
          mask: mask instanceof PDFRef ? mask : undefined,
          w: png.width,
          h: png.height,
        };
      });
      this.shapes.set(img.src, shape);
    }
    const { mask, w, h } = await shape;
    const rgb = color.map((c) => Math.round(c * 255));
    const px = new Uint8Array(w * h * 3);
    for (let i = 0; i < px.length; i += 3) px.set(rgb, i);
    return this.doc.context.register(
      this.doc.context.flateStream(px, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: w,
        Height: h,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        ...(mask ? { SMask: mask } : {}),
      })
    );
  }
}

/** Adds the items to the document's pages (sizes: each page's size as the
 *  viewer gave it, in points) */
export async function writeItems(
  doc: PDFDocument,
  items: WriteItem[],
  sizes: { width: number; height: number }[]
): Promise<void> {
  const pages = doc.getPages();
  const fonts = new Fonts(doc);
  const images = new Images(doc);
  const now = PDFString.fromDate(new Date());
  for (const it of items) {
    const page = pages[it.page];
    if (!page) continue;
    const crop = page.getCropBox();
    const size = sizes[it.page] ?? { width: crop.width, height: crop.height };
    // The viewer's points to the page's (they match unless the viewer
    // measured another box)
    const kx = crop.width / (size.width || crop.width);
    const ky = crop.height / (size.height || crop.height);
    // A picture: its box a point bigger all round than the picture (some
    // readers cut off what's at a box's very edge, such as an underline)
    const pad = it.ink?.image ? IMAGE_PAD : 0;
    const w = it.w * kx + 2 * pad;
    const h = it.h * ky + 2 * pad;
    const cx = crop.x + it.cx * kx;
    const cy = crop.y + crop.height - it.cy * ky;
    // Turned clockwise on the page is counter-clockwise in PDF terms
    const turn = (((it.rot % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const a = (-turn * Math.PI) / 180;
    const cos = num(Math.cos(a));
    const sin = num(Math.sin(a));
    const sideways = turn === 90 || turn === 270;
    const rw = sideways ? h : w;
    const rh = sideways ? w : h;
    const rect = [cx - rw / 2, cy - rh / 2, cx + rw / 2, cy + rh / 2].map(num);
    const color = rgb(it.color);

    let content: string;
    let resources: Record<string, unknown> | undefined;
    let font: PDFFont | undefined;
    if (it.kind === 'text' || it.kind === 'date') {
      const text = it.text ?? '';
      const fontSize = it.size ?? 10;
      font = await fonts.for(text.replace(/\n/g, ''));
      const lines = text.split('\n');
      const ops = [
        'q',
        `${color.map(num).join(' ')} rg`,
        'BT',
        `/F1 ${num(fontSize)} Tf`,
      ];
      lines.forEach((line, i) => {
        const y = h - (i * LINE + BASELINE) * fontSize;
        ops.push(
          `1 0 0 1 0 ${num(y)} Tm`,
          `${font!.encodeText(line).toString()} Tj`
        );
      });
      ops.push('ET', 'Q');
      content = ops.join('\n');
      resources = { Font: { F1: font.ref } };
    } else if (it.ink?.image) {
      // The picture, as big as fits in the box (inside its margin), in its
      // middle
      const img = it.ink.image;
      const k = Math.min((w - 2 * pad) / img.width, (h - 2 * pad) / img.height);
      const iw = img.width * k;
      const ih = img.height * k;
      const ref = await images.for(img, color);
      content = [
        'q',
        `${num(iw)} 0 0 ${num(ih)} ${num((w - iw) / 2)} ${num((h - ih) / 2)} cm`,
        '/Im0 Do',
        'Q',
      ].join('\n');
      resources = { XObject: { Im0: ref } };
    } else if (it.ink) {
      content = inkPdfOps(it.ink, w, h, color);
    } else continue;

    const ap = doc.context.register(
      doc.context.flateStream(content, {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, num(w), num(h)],
        Matrix: [cos, sin, -sin, cos, 0, 0],
        ...(resources ? { Resources: resources } : {}),
      } as any)
    );
    const dict: Record<string, unknown> = {
      Type: 'Annot',
      Rect: rect,
      F: 4,
      Border: [0, 0, 0],
      P: page.ref,
      NM: PDFString.of(`paperwing-${crypto.randomUUID()}`),
      CreationDate: now,
      M: now,
      AP: { N: ap },
    };
    if (font) {
      const [r, g, b] = color.map(num);
      Object.assign(dict, {
        Subtype: 'FreeText',
        Contents: PDFHexString.fromText(it.text ?? ''),
        DA: PDFString.of(`/Helv ${num(it.size ?? 10)} Tf ${r} ${g} ${b} rg`),
      });
    } else {
      Object.assign(dict, { Subtype: 'Stamp' });
      // A signature's description, as its alternate text
      if (it.description) dict.Contents = PDFHexString.fromText(it.description);
    }
    const ref: PDFRef = doc.context.register(doc.context.obj(dict as any));
    page.node.addAnnot(ref);
  }
}

/** As BentoPDF's Flatten PDF (sign-pdf-page.ts): fields, then annotations,
 *  then what's left over */
export async function flattenDoc(doc: PDFDocument): Promise<Uint8Array> {
  const { flattenFormsInDoc, flattenAnnotations } =
    await import('../../../js/utils/flatten-annotations');
  const { removeUnreferencedObjects } =
    await import('../../../js/utils/load-pdf-document');
  try {
    flattenFormsInDoc(doc);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes('getForm')) throw e;
  }
  try {
    flattenAnnotations(doc);
  } catch (e) {
    console.warn('Could not flatten annotations:', e);
  }
  return removeUnreferencedObjects(await doc.save());
}

/** The document, read as BentoPDF reads it before flattening (repaired and
 *  decrypted by qpdf), or plainly */
export async function readDoc(
  bytes: ArrayBuffer,
  repair: boolean
): Promise<PDFDocument> {
  if (repair) {
    const { loadPdfDocument } =
      await import('../../../js/utils/load-pdf-document');
    return loadPdfDocument(new Uint8Array(bytes));
  }
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
  });
  // (pdf-lib can't write into an encrypted file: qpdf decrypts it first)
  return doc.isEncrypted ? readDoc(bytes, true) : doc;
}

export const toArrayBuffer = (u: Uint8Array): ArrayBuffer =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
