// Page changes keep page labels, the form, bookmarks and links right
// (src/acro/page-structure.ts, used by src/acro/pages.ts and Organize)
import { describe, expect, it } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import {
  deletePages,
  extractPages,
  insertBlankPage,
  insertPagesFrom,
  movePage,
  movePages,
} from '../acro/pages';
import {
  interleave,
  readPageLabels,
  reorderPages,
  replacePage,
} from '../acro/tools/custom/organize-pdf-ops';
import { keepLabels } from '../acro/page-labels';
import { readLayers } from '../acro/tools/custom/pdf-layers-ocg';

const N = PDFName.of;
const ab = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** Page i is (300 + i) points wide; `labels` as a /Nums array */
async function make(
  count: number,
  extra?: (doc: PDFDocument) => Promise<void> | void,
  labels: unknown[] | null = [0, { S: 'r' }, 3, { S: 'D' }]
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = doc.addPage([300 + i, 400]);
    p.drawText(`Page ${i + 1}`, { x: 20, y: 350, size: 14, font });
  }
  if (labels)
    doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: labels as [] }));
  await extra?.(doc);
  return ab(await doc.save());
}

const open = (b: ArrayBuffer) => PDFDocument.load(b);
const labels = async (b: ArrayBuffer) => readPageLabels(await open(b));
const widths = async (b: ArrayBuffer) =>
  (await open(b)).getPages().map((p) => p.getSize().width - 300);

/** Field name → the pages (by width id) its widgets are on */
async function fieldPages(b: ArrayBuffer): Promise<Record<string, number[]>> {
  const doc = await open(b);
  const refs = doc.getPages().map((p) => p.ref);
  const out: Record<string, number[]> = {};
  for (const f of doc.getForm().getFields())
    out[f.getName()] = f.acroField.getWidgets().map((w) => {
      const p = w.P();
      const i = p ? refs.indexOf(p) : -1;
      return i < 0 ? -1 : doc.getPage(i).getSize().width - 300;
    });
  return out;
}

/** Every widget on the pages belongs to a field of the form */
async function orphanWidgets(b: ArrayBuffer): Promise<number> {
  const doc = await open(b);
  const inForm = new Set<PDFRef>();
  for (const f of doc.getForm().getFields())
    for (const w of f.acroField.getWidgets()) {
      const ref = doc.context.getObjectRef(w.dict);
      if (ref) inForm.add(ref);
    }
  let orphans = 0;
  for (const p of doc.getPages()) {
    const a = p.node.lookup(N('Annots'));
    if (!(a instanceof PDFArray)) continue;
    for (const r of a.asArray()) {
      const d = doc.context.lookup(r);
      if (
        d instanceof PDFDict &&
        d.get(N('Subtype')) === N('Widget') &&
        !inForm.has(r as PDFRef)
      )
        orphans++;
    }
  }
  return orphans;
}

/** Text fields: "name" on page 1; "both" on pages 2 and 4; "addr.street"
 *  and "addr.city" on page 3; a check box "agree" on page 5 */
const withForm = async (doc: PDFDocument) => {
  const form = doc.getForm();
  const p = doc.getPages();
  const name = form.createTextField('name');
  name.setText('Ada');
  name.addToPage(p[0], { x: 20, y: 300, width: 200, height: 20 });
  const both = form.createTextField('both');
  both.setText('shared');
  both.addToPage(p[1], { x: 20, y: 300, width: 200, height: 20 });
  both.addToPage(p[3], { x: 20, y: 300, width: 200, height: 20 });
  for (const k of ['street', 'city']) {
    const t = form.createTextField(`addr.${k}`);
    t.setText(k);
    t.addToPage(p[2], {
      x: 20,
      y: k === 'street' ? 300 : 260,
      width: 200,
      height: 20,
    });
  }
  const cb = form.createCheckBox('agree');
  cb.check();
  cb.addToPage(p[4], { x: 20, y: 300, width: 20, height: 20 });
  // (the calculation order lists "both"; the form's resources have a font)
  form.acroForm.dict.set(N('CO'), doc.context.obj([both.ref]));
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  form.acroForm.dict.set(
    N('DR'),
    doc.context.obj({ Font: { Helv: helv.ref } })
  );
};

describe('page labels follow the pages', () => {
  // i ii iii 1 2 3 (6 pages)
  it('delete: a range keeps its pages, its start moves when its first page goes', async () => {
    const src = await make(6);
    expect(await labels(src)).toEqual(['i', 'ii', 'iii', '1', '2', '3']);
    expect(await labels(await deletePages(src, [3]))).toEqual([
      'i',
      'ii',
      'iii',
      '1',
      '2',
    ]);
    expect(await labels(await deletePages(src, [1]))).toEqual([
      'i',
      'ii',
      '1',
      '2',
      '3',
    ]);
    // A whole range: gone (what's left is 1, 2, 3: no labels needed)
    expect(await labels(await deletePages(src, [0, 1, 2]))).toBeNull();
    expect(await labels(await deletePages(src, [3, 4, 5]))).toEqual([
      'i',
      'ii',
      'iii',
    ]);
    // Prefix and start number kept when the range's start moves
    const pre = await make(5, undefined, [
      0,
      { S: 'D' },
      2,
      { S: 'D', P: PDFString.of('A-'), St: 7 },
    ]);
    expect(await labels(await deletePages(pre, [2]))).toEqual([
      '1',
      '2',
      'A-7',
      'A-8',
    ]);
  });

  it('insert: new pages carry on the range before them', async () => {
    const src = await make(6);
    // After iii (the end of the roman range): iv, then 1 2 3 as before
    expect(await labels(await insertBlankPage(src, 2))).toEqual([
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
    ]);
    expect(await labels(await insertBlankPage(src, 4))).toEqual([
      'i',
      'ii',
      'iii',
      '1',
      '2',
      '3',
      '4',
    ]);
    // At the start: the first range
    expect(await labels(await insertBlankPage(src, -1))).toEqual([
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
    ]);
    const two = await make(2, undefined, null);
    expect(await labels(await insertPagesFrom(src, 3, two))).toEqual([
      'i',
      'ii',
      'iii',
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  it('move: a moved page joins the range where it goes', async () => {
    const src = await make(6);
    // iii moved down past 1: the arabic range starts one page earlier
    let out = await movePage(src, 2, 3);
    expect(await widths(out)).toEqual([0, 1, 3, 2, 4, 5]);
    expect(await labels(out)).toEqual(['i', 'ii', '1', '2', '3', '4']);
    // "1" moved to the start: it joins the roman range
    out = await movePage(src, 3, 0);
    expect(await labels(out)).toEqual(['i', 'ii', 'iii', 'iv', '1', '2']);
    // Moving within a range changes no label
    out = await movePages(src, [4], 6);
    expect(await labels(out)).toEqual(['i', 'ii', 'iii', '1', '2', '3']);
    out = await movePages(src, [0, 1], 6);
    expect(await widths(out)).toEqual([2, 3, 4, 5, 0, 1]);
    expect(await labels(out)).toEqual(['i', '1', '2', '3', '4', '5']);
  });

  it('extracted pages keep their labels', async () => {
    const src = await make(6); // i ii iii 1 2 3
    expect(await labels(await extractPages(src, [1, 2]))).toEqual([
      'ii',
      'iii',
    ]);
    // across ranges, and out of order
    expect(await labels(await extractPages(src, [2, 3, 4]))).toEqual([
      'iii',
      '1',
      '2',
    ]);
    expect(await labels(await extractPages(src, [5, 0]))).toEqual(['3', 'i']);
    // a page twice, and pages skipped in a range
    expect(await labels(await extractPages(src, [3, 3, 5]))).toEqual([
      '1',
      '1',
      '3',
    ]);
    // pages that are just 1, 2, 3 leave no labels behind
    const doc = await open(await extractPages(src, [3, 4]));
    expect(doc.catalog.get(N('PageLabels'))).toBeUndefined();
    expect(readPageLabels(doc)).toBeNull();
  });

  it('extracted pages keep prefixes, a start number, labels before the first range', async () => {
    // pages 0-1 plain (1, 2), then A-1.., then prefix-only "Cover"
    const src = await make(7, undefined, [
      2,
      { S: 'D', P: PDFString.of('A-'), St: 5 },
      5,
      { P: PDFString.of('Cover') },
    ]);
    expect(await labels(src)).toEqual([
      '1',
      '2',
      'A-5',
      'A-6',
      'A-7',
      'Cover',
      'Cover',
    ]);
    expect(await labels(await extractPages(src, [1, 3, 4, 6]))).toEqual([
      '2',
      'A-6',
      'A-7',
      'Cover',
    ]);
    // (just 1, 2: no labels needed)
    expect(await labels(await extractPages(src, [0, 1]))).toBeNull();
    // a prefix with letters outside Latin-1 survives
    const uni = await make(2, undefined, [
      0,
      { S: 'D', P: PDFHexString.fromText('Глава ') },
    ]);
    expect(await labels(await extractPages(uni, [1]))).toEqual(['Глава 2']);
  });

  it("BentoPDF's Extract pages (a page copied on its own) keeps its label", async () => {
    // (as src/js/logic/extract-pages-page.ts does it, page by page)
    const src = await open(await make(6));
    for (const [i, want] of [
      [1, 'ii'],
      [4, '2'],
    ] as const) {
      const one = await PDFDocument.create();
      const [p] = await one.copyPages(src, [i]);
      one.addPage(p);
      keepLabels(one, src, [i]);
      expect(await labels(ab(await one.save()))).toEqual([want]);
    }
  });

  it('a document without labels extracts without labels', async () => {
    const src = await make(4, undefined, null);
    const doc = await open(await extractPages(src, [2, 3]));
    expect(readPageLabels(doc)).toBeNull();
  });

  it('replace keeps the page label; interleave carries labels on', async () => {
    const src = await make(6);
    const other = await make(3, undefined, null);
    expect(await labels(await replacePage(src, 3, other))).toEqual([
      'i',
      'ii',
      'iii',
      '1',
      '2',
      '3',
    ]);
    const mixed = await interleave(src, other, 'after');
    expect(await labels(mixed.bytes)).toEqual([
      'i',
      'ii',
      'iii',
      'iv',
      'v',
      'vi',
      '1',
      '2',
      '3',
    ]);
  });

  it('a document without labels gets none', async () => {
    const src = await make(3, undefined, null);
    expect(await labels(await deletePages(src, [0]))).toBeNull();
    expect(await labels(await insertBlankPage(src, 0))).toBeNull();
  });
});

describe('deleted pages leave the form', () => {
  it('removes their widgets, and fields with none left; others keep theirs', async () => {
    const src = await make(6, withForm, null);
    expect(await fieldPages(src)).toEqual({
      name: [0],
      both: [1, 3],
      'addr.street': [2],
      'addr.city': [2],
      agree: [4],
    });
    const out = await deletePages(src, [0, 2, 3]);
    expect(await fieldPages(out)).toEqual({ both: [1], agree: [4] });
    expect(await orphanWidgets(out)).toBe(0);
    const doc = await open(out);
    // The group "addr" went with its last field; "both" still fills
    const fields = doc.getForm().acroForm.getAllFields();
    expect(fields.some(([f]) => f.getPartialName() === 'addr')).toBe(false);
    expect(doc.getForm().getTextField('both').getText()).toBe('shared');
    doc.getForm().getTextField('both').setText('changed');
    expect(doc.getForm().getCheckBox('agree').isChecked()).toBe(true);
    // The calculation order still lists "both"
    const co = doc.getForm().acroForm.dict.lookup(N('CO'), PDFArray);
    expect(co.size()).toBe(1);
  });

  it('drops the calculation order entry of a removed field', async () => {
    const src = await make(6, withForm, null);
    const out = await open(await deletePages(src, [1, 3]));
    expect(
      out
        .getForm()
        .getFields()
        .map((f) => f.getName())
    ).not.toContain('both');
    const co = out.getForm().acroForm.dict.lookup(N('CO'), PDFArray);
    expect(co.size()).toBe(0);
  });

  it('a page from Page order left out leaves the form too', async () => {
    const src = await make(6, withForm, null);
    const out = await reorderPages(src, [5, 4, 3, 1]);
    expect(await fieldPages(out)).toEqual({ both: [1, 3], agree: [4] });
    expect(await orphanWidgets(out)).toBe(0);
  });
});

describe('bookmarks, links and named destinations to deleted pages', () => {
  const nav = (doc: PDFDocument) => {
    const ctx = doc.context;
    const p = doc.getPages();
    const outlines = ctx.nextRef();
    const one = ctx.register(
      ctx.obj({
        Title: PDFHexString.fromText('To page 2'),
        Parent: outlines,
        Dest: [p[1].ref, 'Fit'],
      })
    );
    const two = ctx.register(
      ctx.obj({
        Title: PDFHexString.fromText('To page 4'),
        Parent: outlines,
        Prev: one,
        A: { S: 'GoTo', D: [p[3].ref, 'Fit'] },
      })
    );
    (ctx.lookup(one) as PDFDict).set(N('Next'), two);
    ctx.assign(
      outlines,
      ctx.obj({ Type: 'Outlines', First: one, Last: two, Count: 2 })
    );
    doc.catalog.set(N('Outlines'), outlines);
    // Page 1: links to page 2 and to page 4
    const link = (to: number, y: number) =>
      ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [20, y, 100, y + 20],
          P: p[0].ref,
          Dest: [p[to].ref, 'Fit'],
        })
      );
    p[0].node.set(N('Annots'), ctx.obj([link(1, 100), link(3, 200)]));
    // Named destinations, and the document opens at page 2
    doc.catalog.set(
      N('Names'),
      ctx.obj({
        Dests: ctx.obj({
          Names: [
            PDFString.of('p2'),
            ctx.obj([p[1].ref, 'Fit']),
            PDFString.of('p4'),
            ctx.obj([p[3].ref, 'Fit']),
          ],
        }),
      })
    );
    doc.catalog.set(N('OpenAction'), ctx.obj([p[1].ref, 'Fit']));
  };

  it('keeps the bookmark without a destination, removes the link and the name', async () => {
    const src = await make(5, nav, null);
    const doc = await open(await deletePages(src, [1]));
    const refs = doc.getPages().map((p) => p.ref);
    const outlines = doc.catalog.lookup(N('Outlines'), PDFDict);
    const one = outlines.lookup(N('First'), PDFDict);
    const two = one.lookup(N('Next'), PDFDict);
    expect(one.lookup(N('Title'), PDFHexString).decodeText()).toBe('To page 2');
    expect(one.has(N('Dest'))).toBe(false);
    // The other bookmark still goes to the old page 4 (now 3)
    const a = two.lookup(N('A'), PDFDict);
    expect(refs.indexOf(a.lookup(N('D'), PDFArray).get(0) as PDFRef)).toBe(2);
    const links = doc.getPage(0).node.lookup(N('Annots'), PDFArray);
    expect(links.size()).toBe(1);
    const dest = (links.lookup(0) as PDFDict).lookup(N('Dest'), PDFArray);
    expect(refs.indexOf(dest.get(0) as PDFRef)).toBe(2);
    const names = doc.catalog
      .lookup(N('Names'), PDFDict)
      .lookup(N('Dests'), PDFDict)
      .lookup(N('Names'), PDFArray);
    expect(names.size()).toBe(2);
    expect((names.lookup(0) as PDFString).decodeText()).toBe('p4');
    expect(doc.catalog.has(N('OpenAction'))).toBe(false);
  });

  it('Replace: bookmarks and links to the page go to its replacement', async () => {
    const src = await make(5, nav, null);
    const other = await make(1, undefined, null);
    const doc = await open(await replacePage(src, 1, other));
    const refs = doc.getPages().map((p) => p.ref);
    const one = doc.catalog
      .lookup(N('Outlines'), PDFDict)
      .lookup(N('First'), PDFDict);
    expect(refs.indexOf(one.lookup(N('Dest'), PDFArray).get(0) as PDFRef)).toBe(
      1
    );
    expect(doc.getPage(1).getSize().width).toBe(300);
    expect(doc.getPage(0).node.lookup(N('Annots'), PDFArray).size()).toBe(2);
  });
});

describe('pages copied from another document bring their fields', () => {
  it('Extract: the fields of the pages taken, fillable, nothing else', async () => {
    const src = await make(6, withForm, null);
    const out = await extractPages(src, [1, 2]);
    expect(await fieldPages(out)).toEqual({
      both: [1],
      'addr.street': [2],
      'addr.city': [2],
    });
    expect(await orphanWidgets(out)).toBe(0);
    const doc = await open(out);
    expect(doc.getForm().getTextField('both').getText()).toBe('shared');
    // The other pages didn't come along (as copies outside the page tree)
    let pageObjects = 0;
    for (const [, obj] of doc.context.enumerateIndirectObjects())
      if (obj instanceof PDFDict && obj.get(N('Type')) === N('Page'))
        pageObjects++;
    expect(pageObjects).toBe(2);
    // The form's fonts came along
    const dr = doc.getForm().acroForm.dict.lookup(N('DR'), PDFDict);
    expect(dr.lookup(N('Font'), PDFDict).has(N('Helv'))).toBe(true);
  });

  it('Cut and paste: the fields come back, once, with their values', async () => {
    const src = await make(6, withForm);
    const clip = await extractPages(src, [2, 4]);
    const cut = await deletePages(src, [2, 4]);
    expect(await fieldPages(cut)).toEqual({ name: [0], both: [1, 3] });
    const pasted = await insertPagesFrom(cut, 3, clip);
    expect(await widths(pasted)).toEqual([0, 1, 3, 5, 2, 4]);
    expect(await fieldPages(pasted)).toEqual({
      name: [0],
      both: [1, 3],
      'addr.street': [2],
      'addr.city': [2],
      agree: [4],
    });
    expect(await orphanWidgets(pasted)).toBe(0);
    const doc = await open(pasted);
    expect(doc.getForm().getTextField('addr.city').getText()).toBe('city');
    expect(doc.getForm().getCheckBox('agree').isChecked()).toBe(true);
    // i ii iii 1 2 3 → (cut iii and 2) i ii 1 3 → pasted after 3: 4 5
    expect(await labels(cut)).toEqual(['i', 'ii', '1', '2']);
    expect(await labels(pasted)).toEqual(['i', 'ii', '1', '2', '3', '4']);
  });

  it('Copy and paste: a field with the same name gets another widget', async () => {
    const src = await make(6, withForm, null);
    const clip = await extractPages(src, [0]);
    const pasted = await insertPagesFrom(src, 5, clip);
    expect((await fieldPages(pasted)).name).toEqual([0, 0]);
    expect(await orphanWidgets(pasted)).toBe(0);
    const doc = await open(pasted);
    expect(doc.getForm().getFields()).toHaveLength(5);
    expect(doc.getForm().getTextField('name').getText()).toBe('Ada');
  });

  it('layers come along, shown or hidden as they were', async () => {
    /** Pages with a layer each: its name, and whether it shows */
    const layered = (layers: [string, boolean][], baseOff = false) =>
      make(
        layers.length,
        (doc) => {
          const ctx = doc.context;
          const refs = layers.map(([name], i) => {
            const ref = ctx.register(
              ctx.obj({ Type: 'OCG', Name: PDFHexString.fromText(name) })
            );
            const page = doc.getPage(i).node;
            page.set(N('Resources'), ctx.obj({ Properties: { L: ref } }));
            return ref;
          });
          const those = (on: boolean) =>
            refs.filter((_, i) => layers[i][1] === on);
          doc.catalog.set(
            N('OCProperties'),
            ctx.obj({
              OCGs: refs,
              D: {
                ...(baseOff
                  ? { BaseState: 'OFF', ON: those(true) }
                  : { OFF: those(false) }),
                Order: refs,
                Locked: [refs[0]],
                AS: [{ Event: 'Print', Category: ['Print'], OCGs: refs }],
              },
            })
          );
        },
        null
      );
    const said = async (bytes: ArrayBuffer) =>
      readLayers(await open(bytes)).map(
        (l) => `${l.name} ${l.on ? 'on' : 'off'}${l.locked ? ' locked' : ''}`
      );
    for (const base of [false, true]) {
      const src = await layered(
        [
          ['Plan', true],
          ['Draft', false],
        ],
        base
      );
      const part = await extractPages(src, [1]);
      expect(await said(part)).toEqual(['Draft off']);
      expect(await said(await extractPages(src, [0, 1]))).toEqual([
        'Plan on locked',
        'Draft off',
      ]);
      // Into a document with none, one with others, and the one it's from
      expect(
        await said(
          await insertPagesFrom(await make(1, undefined, null), 0, part)
        )
      ).toEqual(['Draft off']);
      const other = await layered([
        ['Draft', true],
        ['Notes', false],
      ]);
      expect(await said(await insertPagesFrom(other, 0, part))).toEqual([
        'Draft on locked',
        'Notes off',
        'Draft off',
      ]);
      const back = await insertPagesFrom(src, 1, part);
      expect(await said(back)).toEqual(['Plan on locked', 'Draft off']);
      // (the page uses the document's own layer)
      const doc = await open(back);
      const used = (i: number) =>
        doc
          .getPage(i)
          .node.lookup(N('Resources'), PDFDict)
          .lookup(N('Properties'), PDFDict)
          .get(N('L'));
      expect(used(2)).toBe(used(1));
      const as = (await open(part)).catalog
        .lookup(N('OCProperties'), PDFDict)
        .lookup(N('D'), PDFDict)
        .lookup(N('AS'), PDFArray);
      expect(as.lookup(0, PDFDict).lookup(N('OCGs'), PDFArray).size()).toBe(1);
    }
  });

  it('filled in differently, it keeps its own value under a name of its own', async () => {
    const filled = (name: string, ticked: boolean) =>
      make(
        1,
        (doc) => {
          const form = doc.getForm();
          const at = { x: 20, y: 20, width: 100, height: 20 };
          const t = form.createTextField('who.name');
          t.setText(name);
          t.addToPage(doc.getPage(0), at);
          const c = form.createCheckBox('ok');
          c.addToPage(doc.getPage(0), at);
          if (ticked) c.check();
          form.createTextField('note').addToPage(doc.getPage(0), at);
        },
        null
      );
    const out = await insertPagesFrom(
      await filled('Bob', false),
      0,
      await filled('Grace', true)
    );
    const form = (await open(out)).getForm();
    expect(form.getTextField('who.name').getText()).toBe('Bob');
    expect(form.getTextField('who.name_2').getText()).toBe('Grace');
    expect(form.getCheckBox('ok').isChecked()).toBe(false);
    expect(form.getCheckBox('ok_2').isChecked()).toBe(true);
    // (blank in both: one field, on both pages; both are "page 0" by size)
    expect((await fieldPages(out)).note).toEqual([0, 0]);
    expect(await orphanWidgets(out)).toBe(0);
  });

  it('a field of another kind with the same name gets a name of its own', async () => {
    const here = await make(
      1,
      (doc) => {
        const t = doc.getForm().createTextField('agree');
        t.setText('yes');
        t.addToPage(doc.getPage(0), { x: 20, y: 20, width: 100, height: 20 });
      },
      null
    );
    const there = await make(5, withForm, null);
    const out = await insertPagesFrom(here, 0, there);
    const names = (await open(out))
      .getForm()
      .getFields()
      .map((f) => f.getName())
      .sort();
    expect(names).toEqual(
      ['addr.city', 'addr.street', 'agree', 'agree_2', 'both', 'name'].sort()
    );
    expect(await orphanWidgets(out)).toBe(0);
  });

  it('links to pages not copied go; links between copied pages stay', async () => {
    const src = await make(
      4,
      (doc) => {
        const ctx = doc.context;
        const p = doc.getPages();
        const link = (to: number) =>
          ctx.register(
            ctx.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [20, 20, 60, 40],
              P: p[0].ref,
              Dest: [p[to].ref, 'Fit'],
            })
          );
        p[0].node.set(N('Annots'), ctx.obj([link(1), link(3)]));
      },
      null
    );
    const doc = await open(await extractPages(src, [0, 1]));
    const links = doc.getPage(0).node.lookup(N('Annots'), PDFArray);
    expect(links.size()).toBe(1);
    const dest = (links.lookup(0) as PDFDict).lookup(N('Dest'), PDFArray);
    expect(dest.get(0)).toBe(doc.getPage(1).ref);
  });
});
