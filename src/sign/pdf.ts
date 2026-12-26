/** The signing page: PDF.js, a PDF opened with it, and why one can't be */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  parseRequest,
  REQUEST_KEY,
  type SignRequest,
} from '../acro/sign-request/request';
import type { FieldKind, Widget } from './fields';

export { pdfjs };
export type Pdf = pdfjs.PDFDocumentProxy;
export type PdfPage = pdfjs.PDFPageProxy;
export type Viewport = pdfjs.PageViewport;

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** What's said instead of a document */
export class CannotSign extends Error {
  constructor(
    public title: string,
    message: string
  ) {
    super(message);
  }
}

export interface OpenedPdf {
  pdf: Pdf;
  pages: PdfPage[];
  /** The file exactly as it came */
  original: Uint8Array;
  request: SignRequest | null;
  widgets: Widget[];
  /** Each page's annotations, as PDF.js gives them */
  annotations: Map<number, any[]>;
}

export async function openPdf(file: Blob): Promise<OpenedPdf> {
  const original = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder('latin1').decode(original.subarray(0, 1024));
  if (!head.includes('%PDF-'))
    throw new CannotSign(
      "This file isn't a PDF",
      'Choose the PDF that was attached to the email.'
    );
  const base = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href;
  let pdf: Pdf;
  try {
    pdf = await pdfjs.getDocument({
      // (PDF.js takes the bytes it's given: the file's own stay here)
      data: original.slice(),
      cMapUrl: `${base}cmaps/`,
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
      isEvalSupported: false,
      enableXfa: false,
    }).promise;
  } catch (err) {
    const name = (err as Error)?.name;
    if (name === 'PasswordException')
      throw new CannotSign(
        'This PDF needs a password',
        "It can't be signed here while it's locked. Ask the person who sent it for a copy without a password."
      );
    console.error(err);
    if (name === 'InvalidPDFException')
      throw new CannotSign(
        'This PDF is damaged',
        "It can't be opened. Save the attachment from the email again, or ask for a new copy."
      );
    throw new CannotSign(
      "This PDF couldn't be opened",
      'Try again, or try another browser.'
    );
  }
  try {
    // (all at once: Safari takes half a minute for 2000 pages in turn)
    const pages = await Promise.all(
      Array.from({ length: pdf.numPages }, (_, i) => pdf.getPage(i + 1))
    );
    const annotations = new Map<number, any[]>();
    const widgets: Widget[] = [];
    // (only the pages with fields are looked through)
    const withFields = await pagesWithFields(pdf);
    const lists = await Promise.all(
      withFields.map((n) => pages[n].getAnnotations())
    );
    for (const [i, n] of withFields.entries()) {
      annotations.set(n, lists[i]);
      widgets.push(
        ...widgetsOf(lists[i], n, pages[n].getViewport({ scale: 1 }))
      );
    }
    const meta = await pdf
      .getMetadata()
      .catch((): { info: Record<string, any> } => ({ info: {} }));
    const info = meta.info as Record<string, any>;
    return {
      pdf,
      pages,
      original,
      request: parseRequest(info?.Custom?.[REQUEST_KEY]),
      widgets,
      annotations,
    };
  } catch (err) {
    console.error(err);
    void pdf.loadingTask.destroy();
    throw new CannotSign(
      'This PDF is damaged',
      "Its pages can't be read. Save the attachment from the email again, or ask for a new copy."
    );
  }
}

async function pagesWithFields(pdf: Pdf): Promise<number[]> {
  const fields = (await pdf.getFieldObjects()) as Record<
    string,
    { page?: number }[]
  > | null;
  const pages = new Set<number>();
  for (const list of Object.values(fields ?? {})) {
    const on = list
      .map((f) => f.page!)
      .filter((n) => Number.isInteger(n) && n >= 0);
    // (a field that doesn't say which page it's on, in any of its places:
    // every page is looked at)
    if (!on.length) return Array.from({ length: pdf.numPages }, (_, i) => i);
    for (const n of on) pages.add(n);
  }
  return [...pages].sort((a, b) => a - b);
}

/** A PDF box as it's shown on the page (top left, points) */
export function shownBox(viewport: Viewport, rect: number[]) {
  const [x0, y0, x1, y1] = viewport.convertToViewportRectangle(rect);
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
  };
}

/** What's in it already ('' for nothing) */
function valueOf(a: any): string {
  const v = a.fieldValue;
  if (a.checkBox) return v && v !== 'Off' && v === a.exportValue ? 'on' : '';
  if (a.radioButton) return v && v !== 'Off' && v === a.buttonValue ? v : '';
  return (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim();
}

export function widgetsOf(
  annotations: any[],
  page: number,
  viewport: Viewport
): Widget[] {
  const stamps = annotations.filter((a) => a.subtype === 'Stamp');
  const inside = (a: number[], b: number[]) =>
    a[0] >= b[0] - 1 &&
    a[1] >= b[1] - 1 &&
    a[2] <= b[2] + 1 &&
    a[3] <= b[3] + 1;
  return annotations
    .filter((a) => a.subtype === 'Widget' && !a.pushButton)
    .map((a) => {
      const kind: FieldKind =
        a.fieldType === 'Sig'
          ? 'signature'
          : a.fieldType === 'Ch'
            ? 'choice'
            : a.checkBox
              ? 'checkbox'
              : a.radioButton
                ? 'radio'
                : 'text';
      return {
        id: a.id,
        name: a.fieldName ?? '',
        kind,
        page,
        box: shownBox(viewport, a.rect),
        required: !!a.required,
        readOnly: !!a.readOnly,
        hidden:
          !!a.hidden || a.rect[0] === a.rect[2] || a.rect[1] === a.rect[3],
        label: a.alternativeText ?? '',
        value: valueOf(a),
        ...(a.radioButton ? { choice: String(a.buttonValue ?? '') } : {}),
        ...(a.actions ? { actions: a.actions } : {}),
        ...(a.datetimeFormat ? { dateFormat: a.datetimeFormat } : {}),
        ...(kind === 'signature'
          ? { signed: stamps.some((s) => inside(s.rect, a.rect)) }
          : {}),
      };
    });
}
