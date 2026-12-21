// Scans with only a little typed text on them (a stamp, a page number:
// #116), told apart from typed pages and from scans read before, as Redact
// and Read aloud do (src/acro/unread-scans.ts), on real PDFs and PDF.js
import { describe, expect, it, vi } from 'vitest';
import {
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  popGraphicsState,
  pushGraphicsState,
  setTextRenderingMode,
} from 'pdf-lib';

vi.mock('../acro/thumbnails', () => ({
  loadPdfjs: async () => {
    const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    return { lib, worker: undefined as unknown };
  },
}));

import { hasLittleText, unreadScans } from '../acro/unread-scans';

const PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const STAMP = 'CONFIDENTIAL - ACME CAPITAL 0001234';
const LINE = 'This page was typed and already has its own text.';

describe('scans not read yet', () => {
  it('has little text: some, less than a page of it', () => {
    expect(hasLittleText('')).toBe(false);
    expect(hasLittleText('  \n ')).toBe(false);
    expect(hasLittleText('12')).toBe(true);
    expect(hasLittleText(STAMP)).toBe(true);
    expect(hasLittleText(LINE.repeat(6))).toBe(false);
  });

  it('tells stamped scans from typed pages and scans read before', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const png = await doc.embedPng(PIXEL_PNG);
    const scan = () => {
      const p = doc.addPage([612, 792]);
      p.drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
      return p;
    };
    // 0: a scan with a stamp; 1: a typed page; 2: a scan read before by
    // Paperwing (transparent text); 3: one read before by another app
    // (invisible text); 4: a scan with a page number; 5: a page with a small
    // logo and a line of text; 6: a scan turned and cropped, with a stamp
    scan().drawText(STAMP, { x: 50, y: 30, size: 10, font });
    doc.addPage([612, 792]).drawText(LINE, { x: 50, y: 700, size: 12, font });
    scan().drawText(LINE, { x: 50, y: 700, size: 12, font, opacity: 0 });
    const other = scan();
    other.pushOperators(
      pushGraphicsState(),
      setTextRenderingMode(TextRenderingMode.Invisible)
    );
    other.drawText(LINE, { x: 50, y: 700, size: 12, font });
    other.pushOperators(popGraphicsState());
    scan().drawText('12', { x: 300, y: 30, size: 10, font });
    const logo = doc.addPage([612, 792]);
    logo.drawImage(png, { x: 50, y: 700, width: 80, height: 40 });
    logo.drawText(LINE, { x: 50, y: 600, size: 12, font });
    const turned = scan();
    turned.setRotation({ type: 'degrees', angle: 90 } as never);
    turned.setCropBox(20, 20, 560, 740);
    turned.drawText(STAMP, { x: 50, y: 30, size: 10, font });
    const bytes = await doc.save();
    const texts = [STAMP, LINE, LINE, LINE, '12', LINE, STAMP];
    const found = await unreadScans(
      bytes,
      texts.map((text, index) => ({ index, text }))
    );
    expect(found).toEqual([0, 4, 6]);
  });

  it('finds none in a file it can’t open', async () => {
    expect(
      await unreadScans(new Uint8Array([1, 2, 3]), [{ index: 0, text: STAMP }])
    ).toEqual([]);
  });
});
