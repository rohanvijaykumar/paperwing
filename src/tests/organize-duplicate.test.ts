// Duplicate in Organize pages and Duplicate & organize: copies made within
// the document (tools/custom/organize-pdf-duplicate.ts) and the typed page
// order (tools/custom/organize-pdf-ops.ts)
import { describe, expect, it } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
  degrees,
} from 'pdf-lib';
import {
  duplicatePages,
  readOrder,
  readPageLabels,
  reorderPages,
} from '../acro/tools/custom/organize-pdf-ops';

const N = PDFName.of;
const ab = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** Each page says "Page n"; page i is (300 + i) points wide */
async function make(
  count: number,
  extra?: (doc: PDFDocument) => Promise<void> | void
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = doc.addPage([300 + i, 400]);
    p.drawText(`Page ${i + 1}`, { x: 20, y: 350, size: 14, font });
  }
  await extra?.(doc);
  return ab(await doc.save());
}

const widths = (doc: PDFDocument) =>
  doc.getPages().map((p) => p.getSize().width - 300);

function annots(doc: PDFDocument, i: number): PDFDict[] {
  const a = doc.getPage(i).node.lookup(N('Annots'));
  return a instanceof PDFArray
    ? a.asArray().map((x) => doc.context.lookup(x) as PDFDict)
    : [];
}
const annotRefs = (doc: PDFDocument, i: number): PDFRef[] => {
  const a = doc.getPage(i).node.lookup(N('Annots'));
  return a instanceof PDFArray ? (a.asArray() as PDFRef[]) : [];
};
const sub = (d: PDFDict) => (d.get(N('Subtype')) as PDFName).decodeText();

describe('readOrder', () => {
  it('takes every current page once', () => {
    expect(readOrder('3, 1,2', 3)).toEqual({
      ok: true,
      order: [2, 0, 1],
      error: '',
    });
    expect(readOrder('1,1,2', 3).error).toMatch(/twice/);
    expect(readOrder('1,2', 3).error).toMatch(/you entered 2/);
    expect(readOrder('4,1,2', 3).error).toMatch(/past the end/);
    expect(readOrder('a,b', 3).ok).toBe(false);
  });
});

describe('duplicate pages', () => {
  it('puts copies after the last chosen page, rotation and text kept', async () => {
    const src = await make(5, (doc) => {
      doc.getPage(1).setRotation(degrees(90));
    });
    const out = await PDFDocument.load(await duplicatePages(src, [1, 3]));
    expect(widths(out)).toEqual([0, 1, 2, 3, 1, 3, 4]);
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([
      0, 90, 0, 0, 90, 0, 0,
    ]);
    // Its own content stream, with the same bytes
    const c1 = out.getPage(1).node.get(N('Contents'));
    const c4 = out.getPage(4).node.get(N('Contents'));
    expect(c1).not.toBe(c4);
  });

  it('then reorders, typed order using the current page numbers', async () => {
    const dup = await duplicatePages(await make(3), [0]);
    // 0, 0', 1, 2 -> last first
    const out = await PDFDocument.load(await reorderPages(dup, [3, 2, 1, 0]));
    expect(widths(out)).toEqual([2, 1, 0, 0]);
  });

  it('keeps links pointing at the pages of the document', async () => {
    const src = await make(60, (doc) => {
      const pages = doc.getPages();
      const link = doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [0, 0, 50, 50],
          P: pages[0].ref,
          Dest: [pages[49].ref, 'Fit'],
        })
      );
      pages[0].node.set(N('Annots'), doc.context.obj([link]));
    });
    const before = (
      await PDFDocument.load(src)
    ).context.enumerateIndirectObjects().length;
    const out = await PDFDocument.load(await duplicatePages(src, [0]));
    const tree = new Set(out.getPages().map((p) => p.ref));
    const [orig] = annots(out, 0);
    const [copy] = annots(out, 1);
    expect(copy).not.toBe(orig);
    expect(copy.get(N('P'))).toBe(out.getPage(1).ref);
    const dest = copy.lookup(N('Dest'), PDFArray);
    expect(tree.has(dest.get(0) as PDFRef)).toBe(true);
    expect(dest.get(0)).toBe(out.getPage(50).ref);
    // No copies of other pages came along: a page, its contents, the link
    const after = out.context.enumerateIndirectObjects().length;
    expect(after - before).toBeLessThanOrEqual(4);
  });

  it('makes form widgets on the copy part of the same field', async () => {
    const src = await make(3, (doc) => {
      const form = doc.getForm();
      const tf = form.createTextField('name');
      tf.setText('Ada');
      tf.addToPage(doc.getPage(1), { x: 20, y: 200, width: 120, height: 20 });
    });
    const out = await PDFDocument.load(await duplicatePages(src, [1]));
    const fields = out.getForm().getFields();
    expect(fields.map((f) => f.getName())).toEqual(['name']);
    const widgets = fields[0].acroField.getWidgets();
    expect(widgets.length).toBe(2);
    const [w2] = annots(out, 2);
    expect(sub(w2)).toBe('Widget');
    expect(w2.get(N('P'))).toBe(out.getPage(2).ref);
    expect(out.getForm().getTextField('name').getText()).toBe('Ada');
  });

  it('splits a field that is its own widget, so its copy can join it', async () => {
    const src = await make(2, (doc) => {
      const ctx = doc.context;
      const ref = ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Widget',
          FT: 'Tx',
          T: PDFString.of('city'),
          V: PDFString.of('Pune'),
          Rect: [20, 100, 200, 120],
          P: doc.getPage(0).ref,
          F: 4,
          DA: PDFString.of('/Helv 12 Tf 0 g'),
          AA: {
            K: { S: 'JavaScript', JS: PDFString.of('1;') },
            Fo: { S: 'JavaScript', JS: PDFString.of('2;') },
          },
        })
      );
      doc.getPage(0).node.set(N('Annots'), ctx.obj([ref]));
      doc.catalog.set(
        N('AcroForm'),
        ctx.obj({
          Fields: [ref],
          CO: [ref],
          DA: PDFString.of('/Helv 0 Tf 0 g'),
        })
      );
    });
    const out = await PDFDocument.load(await duplicatePages(src, [0]));
    const form = out.getForm();
    expect(form.getFields().map((f) => f.getName())).toEqual(['city']);
    const field = form.getTextField('city');
    expect(field.getText()).toBe('Pune');
    expect(field.acroField.getWidgets().length).toBe(2);
    const [w0] = annots(out, 0);
    const [w1] = annots(out, 1);
    expect(w0.has(N('T'))).toBe(false);
    expect(w1.has(N('T'))).toBe(false);
    const f = w0.lookup(N('Parent'), PDFDict);
    expect(w1.lookup(N('Parent'), PDFDict)).toBe(f);
    // The field's triggers moved to the field; the widget's stayed
    expect(f.lookup(N('AA'), PDFDict).has(N('K'))).toBe(true);
    expect(w0.lookup(N('AA'), PDFDict).has(N('Fo'))).toBe(true);
    expect(w0.lookup(N('AA'), PDFDict).has(N('K'))).toBe(false);
    // The calculation order lists the field
    const acro = out.catalog.lookup(N('AcroForm'), PDFDict);
    expect(acro.lookup(N('CO'), PDFArray).lookup(0)).toBe(f);
  });

  it('copies a note with its popup, and gives copies new names', async () => {
    const src = await make(2, (doc) => {
      const ctx = doc.context;
      const p = doc.getPage(0);
      const noteRef = ctx.nextRef();
      const popRef = ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Popup',
          Rect: [0, 0, 100, 100],
          Parent: noteRef,
          P: p.ref,
        })
      );
      ctx.assign(
        noteRef,
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [10, 10, 30, 30],
          Contents: PDFHexString.fromText('Check this'),
          NM: PDFString.of('note-1'),
          Popup: popRef,
          P: p.ref,
          StructParent: 3,
        })
      );
      const replyRef = ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [10, 10, 30, 30],
          IRT: noteRef,
          P: p.ref,
          NM: PDFString.of('reply-1'),
        })
      );
      p.node.set(N('Annots'), ctx.obj([noteRef, popRef, replyRef]));
    });
    const out = await PDFDocument.load(await duplicatePages(src, [0]));
    const refs = annotRefs(out, 1);
    const [note, pop, reply] = annots(out, 1);
    expect(note.get(N('Popup'))).toBe(refs[1]);
    expect(pop.get(N('Parent'))).toBe(refs[0]);
    expect(reply.get(N('IRT'))).toBe(refs[0]);
    expect((note.lookup(N('NM')) as PDFString).decodeText()).not.toBe('note-1');
    expect(note.has(N('StructParent'))).toBe(false);
    expect((note.lookup(N('Contents')) as PDFHexString).decodeText()).toBe(
      'Check this'
    );
    // The original is as it was
    const [orig] = annots(out, 0);
    expect((orig.lookup(N('NM')) as PDFString).decodeText()).toBe('note-1');
  });

  it('page labels carry on over the copies; bookmarks keep their pages', async () => {
    const src = await make(5, (doc) => {
      const ctx = doc.context;
      doc.catalog.set(
        N('PageLabels'),
        ctx.obj({ Nums: [0, { S: 'r' }, 2, { S: 'D' }] })
      );
      const outlines = ctx.nextRef();
      const item = ctx.register(
        ctx.obj({
          Title: PDFHexString.fromText('Chapter'),
          Parent: outlines,
          Dest: [doc.getPage(3).ref, 'Fit'],
        })
      );
      ctx.assign(
        outlines,
        ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 })
      );
      doc.catalog.set(N('Outlines'), outlines);
    });
    const out = await PDFDocument.load(await duplicatePages(src, [1]));
    expect(readPageLabels(out)).toEqual(['i', 'ii', 'iii', '1', '2', '3']);
    const outlines = out.catalog.lookup(N('Outlines'), PDFDict);
    const item = outlines.lookup(N('First'), PDFDict);
    expect(item.lookup(N('Dest'), PDFArray).get(0)).toBe(out.getPage(4).ref);
  });

  it('duplicates in a 500-page document without copying the rest', async () => {
    const src = await make(500);
    const t = Date.now();
    const bytes = await duplicatePages(src, [10, 11, 499]);
    const out = await PDFDocument.load(bytes);
    expect(out.getPageCount()).toBe(503);
    expect(widths(out).slice(498)).toEqual([498, 499, 10, 11, 499]);
    expect(bytes.byteLength).toBeLessThan(src.byteLength * 1.05);
    expect(Date.now() - t).toBeLessThan(8000);
    const n = out.getPage(502).node.lookup(N('MediaBox'), PDFArray);
    expect((n.get(2) as PDFNumber).asNumber()).toBe(799);
  });
});
