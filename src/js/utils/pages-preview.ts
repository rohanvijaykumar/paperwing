/**
 * Paperwing: Pages files saved by Pages '09 and earlier are zip packages that
 * carry a full PDF of the document (QuickLook/Preview.pdf), written by Pages
 * itself. The conversion engine has no Pages reader, so that PDF is the
 * faithful way to convert these files. Pages stores it scaled down; the page
 * size recorded in the document (index.xml) restores the real size.
 *
 * Pages 5 and later (2013 onwards) keep only small preview pictures, so they
 * return null here.
 */
import type JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';

const PREVIEW_PDF = /^QuickLook\/Preview\.pdf$/i;

async function pageSize(
  zip: JSZip
): Promise<{ width: number; height: number } | null> {
  const plain = zip.file('index.xml');
  const packed = zip.file('index.xml.gz');
  let xml = '';
  if (plain) {
    xml = await plain.async('string');
  } else if (packed) {
    const gz = await packed.async('uint8array');
    const stream = new Blob([new Uint8Array(gz)])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    xml = await new Response(stream).text();
  }
  const info = /<sl:slprint-info\b[^>]*>/.exec(xml)?.[0] ?? '';
  const width = Number(/sl:page-width="([\d.]+)"/.exec(info)?.[1]);
  const height = Number(/sl:page-height="([\d.]+)"/.exec(info)?.[1]);
  return width > 0 && height > 0 ? { width, height } : null;
}

export async function hasPagesPreview(file: Blob): Promise<boolean> {
  try {
    const { default: Zip } = await import('jszip');
    const zip = await Zip.loadAsync(await file.arrayBuffer());
    return zip.file(PREVIEW_PDF).length > 0;
  } catch {
    return false;
  }
}

export async function pagesPreviewPdf(file: Blob): Promise<Blob | null> {
  const { default: Zip } = await import('jszip');
  let zip: JSZip;
  try {
    zip = await Zip.loadAsync(await file.arrayBuffer());
  } catch {
    return null;
  }
  const entry = zip.file(PREVIEW_PDF)[0];
  if (!entry) return null;

  const doc = await PDFDocument.load(await entry.async('uint8array'), {
    ignoreEncryption: true,
  });
  if (doc.getPageCount() === 0) return null;

  const size = await pageSize(zip).catch((): null => null);
  if (size) {
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      const sx = size.width / width;
      const sy = size.height / height;
      // Only a uniform scale-up of the same page shape (the stored preview is
      // a shrunk copy); anything else is left exactly as Pages wrote it.
      if (sx > 1.01 && Math.abs(sx - sy) / sx < 0.02) page.scale(sx, sx);
    }
  }
  const bytes = await doc.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}
