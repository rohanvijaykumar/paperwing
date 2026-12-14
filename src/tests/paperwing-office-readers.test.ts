import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@matbee/libreoffice-converter/browser', () => ({
  WorkerBrowserConverter: class {},
}));

import { checkLibreOfficeInput } from '../js/utils/libreoffice-loader';
import { hasPagesPreview, pagesPreviewPdf } from '../js/utils/pages-preview';

async function pagesFile(withPreview: boolean): Promise<File> {
  const zip = new JSZip();
  zip.file(
    'index.xml',
    '<sl:document><sl:slprint-info sl:page-width="595" sl:page-height="842" sl:page-scale="1"></sl:slprint-info></sl:document>'
  );
  if (withPreview) {
    const pdf = await PDFDocument.create();
    pdf.addPage([283, 400]);
    pdf.addPage([283, 400]);
    zip.file('QuickLook/Preview.pdf', await pdf.save());
  } else {
    zip.file('Index/Document.iwa', new Uint8Array([1, 2, 3]));
    zip.file('preview.jpg', new Uint8Array([0xff, 0xd8, 0xff]));
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new File([new Uint8Array(bytes)], 'Report.pages');
}

describe('Files the LibreOffice engine has no reader for', () => {
  it('stops them with a clear message instead of sending them to the engine', async () => {
    for (const name of ['a.vsd', 'a.vsdx', 'a.wpd', 'a.wps', 'a.pub']) {
      await expect(
        checkLibreOfficeInput(new File([new Uint8Array([1])], name))
      ).rejects.toThrow(/cannot be converted: this converter has no .+ reader/);
    }
  });

  it('lets the formats it reads through', async () => {
    for (const name of [
      'a.docx',
      'a.xlsx',
      'a.pptx',
      'a.odt',
      'a.rtf',
      'a.odg',
    ]) {
      await expect(
        checkLibreOfficeInput(new File([new Uint8Array([1])], name))
      ).resolves.toBeUndefined();
    }
  });

  it("converts Pages '09 files from the PDF stored inside, at the document's page size", async () => {
    const file = await pagesFile(true);
    expect(await hasPagesPreview(file)).toBe(true);
    await expect(checkLibreOfficeInput(file)).resolves.toBeUndefined();
    const blob = await pagesPreviewPdf(file);
    expect(blob).not.toBeNull();
    const doc = await PDFDocument.load(
      new Uint8Array(await blob!.arrayBuffer())
    );
    expect(doc.getPageCount()).toBe(2);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.abs(height - 842)).toBeLessThan(2);
  });

  it('explains that newer Pages files cannot be read yet', async () => {
    const file = await pagesFile(false);
    expect(await pagesPreviewPdf(file)).toBeNull();
    await expect(checkLibreOfficeInput(file)).rejects.toThrow(
      /Pages 5 or later/
    );
  });
});
