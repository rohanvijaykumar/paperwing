// Applying marks on a file's bytes (redact-bytes.ts) never hands back a
// file that keeps a mark unapplied, or lost one on the way
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

// (cleaning the document's data is redact-document-data's own tests')
vi.mock('../js/utils/redact-document-data.js', () => ({
  redactDocumentData: async (b: Uint8Array) => b,
}));
import {
  MarksLeft,
  REDACT,
  applyMarks,
  redactPdfBytes,
  type RedactEngine,
} from '../acro/redact-bytes';
import { loadProps } from '../acro/redact-props';

/** What the fake engine saves: a real (empty) PDF, as Save cleans it after */
let pdf: Uint8Array;
beforeAll(async () => {
  const d = await PDFDocument.create();
  d.addPage();
  pdf = await d.save();
});

type Mark = { type: number; id: string; stuck?: 'one' | 'all' };

/** A fake engine: pages of marks; a 'one' mark won't apply one at a time
 *  (all at once it does), an 'all' mark won't apply at all. Its text is
 *  one line per page. */
function engineWith(
  pages: Mark[][],
  opts: { text?: string; dropNew?: boolean } = {}
) {
  const saved: number[] = [];
  const text = opts.text ?? '';
  const glyphs = [...text].map((_, k) => ({
    origin: { x: 10 + k * 6, y: 100 },
    size: { width: 6, height: 16 },
  }));
  const task = <T>(v: T) => ({ toPromise: async () => v });
  const engine: RedactEngine = {
    openDocumentBuffer: () =>
      task({ pages: pages.map((_, index) => ({ index })) }),
    getPageAnnotations: (_d: unknown, page: any) => task(pages[page.index]),
    applyRedaction: (_d: unknown, page: any, a: any) => {
      const list = pages[page.index];
      if (!a.stuck) list.splice(list.indexOf(a), 1);
      return task(true);
    },
    applyAllRedactions: (_d: unknown, page: any) => {
      const list = pages[page.index];
      pages[page.index] = list.filter((m) => m.stuck === 'all');
      return task(true);
    },
    createPageAnnotation: (_d: unknown, page: any, a: any) => {
      if (!opts.dropNew) pages[page.index].push({ type: a.type, id: a.id });
      return task(true);
    },
    saveAsCopy: () => {
      saved.push(1);
      return task(pdf.slice().buffer);
    },
    closeDocument: () => {},
    getPageGlyphs: () => task(glyphs),
    getTextSlices: (_d: unknown, slices: any[]) =>
      task(
        slices.map((s) =>
          [...text].slice(s.charIndex, s.charIndex + s.charCount).join('')
        )
      ),
  } as unknown as RedactEngine;
  return { engine, pages: () => pages, saved };
}

const m = (id: string, stuck?: Mark['stuck']): Mark => ({
  type: REDACT,
  id,
  stuck,
});
const bytes = new Uint8Array([1, 2, 3]);

describe('applyMarks', () => {
  it('applies every mark', async () => {
    const e = engineWith([[m('a'), m('b')], [m('c')]]);
    await applyMarks(e.engine, bytes, undefined, 3);
    expect(e.pages().flat()).toEqual([]);
    expect(e.saved).toHaveLength(1);
  });

  it('applies all at once what wouldn’t go one at a time (as the viewer does)', async () => {
    const e = engineWith([[m('a'), m('b', 'one')]]);
    await applyMarks(e.engine, bytes);
    expect(e.pages().flat()).toEqual([]);
  });

  it('fails, with no file back, if a mark is still there after', async () => {
    const e = engineWith([[m('a')], [m('b', 'all')]]);
    await expect(applyMarks(e.engine, bytes)).rejects.toBeInstanceOf(MarksLeft);
    expect(e.saved).toHaveLength(0);
  });

  it('fails if the file has fewer marks than the list showed', async () => {
    const e = engineWith([[m('a')], [m('b')]]);
    await expect(
      applyMarks(e.engine, bytes, undefined, 3)
    ).rejects.toBeInstanceOf(MarksLeft);
    // (nothing applied either)
    expect(e.pages().flat()).toHaveLength(2);
    expect(e.saved).toHaveLength(0);
  });
});

describe('redactPdfBytes', () => {
  it('redacts what it finds', async () => {
    const e = engineWith([[]], { text: 'Call John Smith now' });
    const res = await redactPdfBytes(
      e.engine,
      bytes,
      { terms: ['John'] },
      loadProps()
    );
    expect(res.found).toHaveLength(1);
    expect(e.pages().flat()).toEqual([]);
    expect(e.saved).toHaveLength(1);
  });

  it('fails if a mark wasn’t made', async () => {
    const e = engineWith([[]], { text: 'Call John Smith now', dropNew: true });
    await expect(
      redactPdfBytes(e.engine, bytes, { terms: ['John'] }, loadProps())
    ).rejects.toBeInstanceOf(MarksLeft);
    expect(e.saved).toHaveLength(0);
  });

  it('fails if a mark wouldn’t apply', async () => {
    const e = engineWith([[m('old', 'all')]], { text: 'Call John Smith now' });
    await expect(
      redactPdfBytes(e.engine, bytes, { terms: ['John'] }, loadProps())
    ).rejects.toBeInstanceOf(MarksLeft);
    expect(e.saved).toHaveLength(0);
  });
});
