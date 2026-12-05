/**
 * Fill & Sign's placed items written into the document (sign-pdf.ts), as
 * BentoPDF's PDF.js viewer saves them: a signature (or a mark) becomes a
 * Stamp annotation drawn with its outlines or strokes, text a FreeText
 * annotation. Then, if asked, everything is flattened as BentoPDF's
 * "Flatten PDF" does.
 */
import {
  PDFDocument,
  PDFHexString,
  PDFString,
  StandardFonts,
  type PDFFont,
  type PDFRef,
} from 'pdf-lib';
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

/** Adds the items to the document's pages (sizes: each page's size as the
 *  viewer gave it, in points) */
export async function writeItems(
  doc: PDFDocument,
  items: WriteItem[],
  sizes: { width: number; height: number }[]
): Promise<void> {
  const pages = doc.getPages();
  const fonts = new Fonts(doc);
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
    const w = it.w * kx;
    const h = it.h * ky;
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
