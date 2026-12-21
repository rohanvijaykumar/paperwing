/**
 * Pages of a document that are scans whose words are only in their picture
 * though they have a little typed text on them (a stamp, a page number, a
 * header: #116), for Redact's and Read aloud's notices. The engine's text
 * can't tell them apart from typed pages; what each page draws is read
 * with PDF.js (page-text-check.ts isUnreadScan).
 */
import {
  MIN_SCAN_TEXT_CHARS,
  isUnreadScan,
  pageMarksOf,
  textChars,
} from '../js/utils/page-text-check';
import { loadPdfjs } from './thumbnails';

/** The page has some text, but little enough that it may be a scan with a
 *  stamp or a page number on it (unreadScans says) */
export function hasLittleText(text: string): boolean {
  const n = textChars(text);
  return n > 0 && n < MIN_SCAN_TEXT_CHARS;
}

/**
 * Which of `pages` (0-based, with the text each has) of the PDF `bytes`
 * are scans whose words are only in their picture. A page that can't be
 * read isn't one; a document that can't be opened has none.
 */
export async function unreadScans(
  bytes: ArrayBuffer | Uint8Array,
  pages: readonly { index: number; text: string }[],
  password?: string
): Promise<number[]> {
  if (!pages.length) return [];
  const { lib, worker } = await loadPdfjs();
  let doc;
  try {
    doc = await lib.getDocument({
      data: new Uint8Array(bytes).slice(),
      worker,
      wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
      isEvalSupported: false,
      password,
    }).promise;
  } catch {
    return [];
  }
  try {
    const out: number[] = [];
    for (const p of pages) {
      if (p.index < 0 || p.index >= doc.numPages) continue;
      const page = await doc.getPage(p.index + 1);
      try {
        const scan = await isUnreadScan(p.text, async () =>
          pageMarksOf(await page.getOperatorList(), page.view, lib.OPS)
        );
        if (scan) out.push(p.index);
      } catch {
        // (what it draws can't be read: not counted)
      } finally {
        page.cleanup();
      }
    }
    return out;
  } finally {
    await doc.destroy();
  }
}

/** unreadScans on a document open in the engine (a copy of it, as it is
 *  now: with its edits) */
export async function unreadScansIn(
  ed: {
    engine: {
      saveAsCopy(doc: unknown): { toPromise(): Promise<ArrayBuffer> };
    };
    doc: unknown;
  },
  pages: readonly { index: number; text: string }[],
  password?: string
): Promise<number[]> {
  if (!pages.length) return [];
  try {
    const bytes = await ed.engine.saveAsCopy(ed.doc).toPromise();
    return await unreadScans(bytes, pages, password);
  } catch {
    return [];
  }
}
