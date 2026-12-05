/**
 * Files attached to a PDF, read and removed with pdf-lib.
 *
 * BentoPDF's Edit attachments (logic/edit-attachments-page.ts) lists them
 * with CoherentPDF in a worker (public/workers/edit-attachments.worker.js:
 * startGetAttachments, getAttachmentName / Page / Data): the document's
 * own (the /EmbeddedFiles name tree, page 0) and those on pages (file
 * attachment annotations, page N). Its removal takes every attachment out
 * and attaches again the ones kept, which loses a page attachment's spot,
 * icon, description and dates, and compresses the whole file. Here only the
 * removed ones go: the name tree loses their entries, the pages lose their
 * annotations (and those annotations' pop-ups), and nothing else changes.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
  type PDFObject,
} from 'pdf-lib';

export interface Attachment {
  /** Where it is: "d:<n>:<key>" (the n-th entry with that key in the name
   *  tree) or "p:<page index>:<annotation index>" */
  id: string;
  name: string;
  /** 0: the document's own; else the page it's on */
  page: number;
}

interface Found {
  a: Attachment;
  spec: PDFObject | undefined;
  /** The name tree entry's value (document level) */
  value?: PDFObject;
  /** The annotation (page level) */
  annot?: PDFDict;
  pageIndex?: number;
}

const N = (name: string) => PDFName.of(name);

function text(obj: PDFObject | undefined): string | null {
  if (obj instanceof PDFString || obj instanceof PDFHexString)
    return obj.decodeText();
  return null;
}

/** The entries of a name tree, in order */
function nameTree(
  doc: PDFDocument,
  node: PDFDict,
  out: [string, PDFObject][] = [],
  seen = new Set<PDFDict>()
): [string, PDFObject][] {
  if (seen.has(node)) return out;
  seen.add(node);
  const names = node.lookup(N('Names'));
  if (names instanceof PDFArray)
    for (let i = 0; i + 1 < names.size(); i += 2) {
      const key = text(names.lookup(i));
      if (key !== null) out.push([key, names.get(i + 1)]);
    }
  const kids = node.lookup(N('Kids'));
  if (kids instanceof PDFArray)
    for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i);
      if (kid instanceof PDFDict) nameTree(doc, kid, out, seen);
    }
  return out;
}

function embeddedFiles(doc: PDFDocument): PDFDict | undefined {
  const names = doc.catalog.lookup(N('Names'));
  const ef = names instanceof PDFDict ? names.lookup(N('EmbeddedFiles')) : null;
  return ef instanceof PDFDict ? ef : undefined;
}

/** A file specification's name (/UF, else /F; or the string it is) */
function specName(spec: PDFObject | undefined): string | null {
  if (spec instanceof PDFDict)
    return text(spec.lookup(N('UF'))) ?? text(spec.lookup(N('F')));
  return text(spec);
}

function find(doc: PDFDocument): Found[] {
  const out: Found[] = [];
  const ef = embeddedFiles(doc);
  if (ef) {
    const counts = new Map<string, number>();
    for (const [key, value] of nameTree(doc, ef)) {
      const n = counts.get(key) ?? 0;
      counts.set(key, n + 1);
      const spec = doc.context.lookup(value);
      out.push({
        a: { id: `d:${n}:${key}`, name: specName(spec) || key, page: 0 },
        spec,
        value,
      });
    }
  }
  doc.getPages().forEach((page, p) => {
    const annots = page.node.lookup(N('Annots'));
    if (!(annots instanceof PDFArray)) return;
    for (let i = 0; i < annots.size(); i++) {
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const sub = annot.lookup(N('Subtype'));
      if (!(sub instanceof PDFName) || sub.decodeText() !== 'FileAttachment')
        continue;
      const spec = annot.lookup(N('FS'));
      out.push({
        a: {
          id: `p:${p}:${i}`,
          name: specName(spec) || 'attachment',
          page: p + 1,
        },
        spec,
        annot,
        pageIndex: p,
      });
    }
  });
  return out;
}

/** Every attachment: the document's own first, then page by page */
export function listAttachments(doc: PDFDocument): Attachment[] {
  return find(doc).map((f) => f.a);
}

/** An attachment's file (null if it has none, or can't be read) */
export function attachmentData(
  doc: PDFDocument,
  id: string
): Uint8Array | null {
  const f = find(doc).find((x) => x.a.id === id);
  if (!(f?.spec instanceof PDFDict)) return null;
  const ef = f.spec.lookup(N('EF'));
  if (!(ef instanceof PDFDict)) return null;
  const stream = ef.lookup(N('UF')) ?? ef.lookup(N('F'));
  if (!(stream instanceof PDFRawStream)) return null;
  try {
    return decodePDFRawStream(stream).decode();
  } catch {
    return null;
  }
}

const sameObject = (doc: PDFDocument, a: PDFObject, b: PDFObject) =>
  a === b ||
  (a instanceof PDFRef &&
    b instanceof PDFRef &&
    a.toString() === b.toString()) ||
  doc.context.lookup(a) === doc.context.lookup(b);

/** Takes these attachments out of the document */
export function removeAttachments(doc: PDFDocument, ids: string[]): void {
  const all = find(doc);
  const gone = all.filter((f) => ids.includes(f.a.id));
  if (gone.length !== new Set(ids).size)
    throw new Error('the attachment is no longer in the document');

  // The document's own: its name tree, flattened, without them
  const docGone = gone.filter((f) => f.a.page === 0);
  const ef = embeddedFiles(doc);
  if (docGone.length && ef) {
    const goneIds = new Set(docGone.map((f) => f.a.id));
    const counts = new Map<string, number>();
    const kept = doc.context.obj([]);
    for (const [key, value] of nameTree(doc, ef)) {
      const n = counts.get(key) ?? 0;
      counts.set(key, n + 1);
      if (goneIds.has(`d:${n}:${key}`)) continue;
      kept.push(PDFHexString.fromText(key));
      kept.push(value);
    }
    ef.delete(N('Kids'));
    ef.delete(N('Limits'));
    if (kept.size()) ef.set(N('Names'), kept);
    else {
      const names = doc.catalog.lookup(N('Names'));
      if (names instanceof PDFDict) {
        names.delete(N('EmbeddedFiles'));
        if (!names.keys().length) doc.catalog.delete(N('Names'));
      }
    }
    // (PDF/A's list of associated files)
    const af = doc.catalog.lookup(N('AF'));
    if (af instanceof PDFArray)
      for (let i = af.size() - 1; i >= 0; i--)
        if (docGone.some((f) => f.value && sameObject(doc, af.get(i), f.value)))
          af.remove(i);
  }

  // On pages: the annotations, and their pop-ups
  const pages = doc.getPages();
  for (const f of gone) {
    if (f.pageIndex === undefined || !f.annot) continue;
    const annots = pages[f.pageIndex].node.lookup(N('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const popup = f.annot.lookup(N('Popup'));
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookup(i);
      if (a === f.annot || (popup && a === popup)) annots.remove(i);
    }
  }
}
