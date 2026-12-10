/** Prepare a form's Actions tab (form-creator-actions.ts): each kind of
 *  action written as Acrobat writes it, read back the same, in chains, on
 *  every trigger; edited, moved and deleted; and what's left alone (or
 *  can't be edited) written back as it was */
import { describe, it, expect } from 'vitest';
import {
  PDFArray,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
} from 'pdf-lib';
import { buildForm, blankPdf } from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import {
  chainOf,
  describeAction,
  otherActions,
  parseAction,
  rawOf,
  renameInActions,
  textOfRaw,
  type FieldAction,
  type FieldActions,
  type RawPdf,
} from '../acro/tools/custom/form-creator-actions';
import {
  newField,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';

let n = 0;
const id = () => `a${++n}`;

const buf = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** Actions as the model has them, without what they were read from */
const plain = (actions: FieldActions | undefined) =>
  Object.fromEntries(
    Object.entries(actions ?? {}).map(([t, list]) => [
      t,
      (list ?? []).map(({ orig: _o, ...a }) => a),
    ])
  );

/** A widget's /A and /AA, as plain data (refs followed) */
async function widgetActions(bytes: ArrayBuffer, name: string, i = 0) {
  const doc = await PDFDocument.load(bytes);
  const w = doc.getForm().getField(name).acroField.getWidgets()[i].dict;
  return {
    A: rawOf(doc, w.get(PDFName.of('A'))),
    AA: rawOf(doc, w.get(PDFName.of('AA'))),
  };
}

const d = (x: RawPdf) => (x as { d: Record<string, RawPdf> }).d;

/** Every kind of action Paperwing writes */
const EVERY: FieldAction[] = [
  { kind: 'js', script: 'app.alert("Hi (there)");' },
  { kind: 'goto', page: 2, view: 'Fit' },
  { kind: 'goto', page: 1, view: 'FitH', top: 500 },
  { kind: 'goto', page: 0, view: 'XYZ', left: null, top: null, zoom: 150 },
  { kind: 'uri', url: 'https://example.com/a b' },
  {
    kind: 'submit',
    url: 'https://example.com/send',
    format: 'XFDF',
    fieldSet: 'only',
    fields: ['name', 'email'],
    empty: true,
  },
  { kind: 'reset', fieldSet: 'except', fields: ['name'] },
  { kind: 'hide', fields: ['email', 'name'], hide: false },
  { kind: 'named', name: 'NextPage' },
  { kind: 'import', file: 'answers.fdf' },
];

async function threePages(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 3; i++) doc.addPage([612, 792]);
  return buf(await doc.save());
}

describe('writing each kind of action', () => {
  it('writes every kind as Acrobat does, in one chain, and reads it back', async () => {
    const bytes = await threePages();
    const name = newField(id(), 'text', 1, 0, 50, 50);
    name.name = 'name';
    const email = newField(id(), 'text', 2, 0, 50, 100);
    email.name = 'email';
    const go = newField(id(), 'button', 3, 0, 50, 150);
    go.name = 'go';
    go.actions = { U: structuredClone(EVERY) };
    const out = await buildForm(bytes, [name, email, go]);

    const { A, AA } = await widgetActions(out, 'go');
    expect(AA).toBeNull();
    const chain = chainOf(A);
    const s = chain.map((x) => (d(x).S as { n: string }).n);
    expect(s).toEqual([
      'JavaScript',
      'GoTo',
      'GoTo',
      'GoTo',
      'URI',
      'SubmitForm',
      'ResetForm',
      'Hide',
      'Named',
      'ImportData',
    ]);
    const [js, fit, fitH, xyz, uri, submit, reset, hide, named, imp] =
      chain.map(d);
    // (escaped, as Acrobat writes scripts)
    expect(js.JS).toEqual({ s: 'app.alert\\("Hi \\(there\\)"\\);' });
    expect(fit.D).toEqual([{ p: 2 }, { n: 'Fit' }]);
    expect(fitH.D).toEqual([{ p: 1 }, { n: 'FitH' }, 500]);
    expect(xyz.D).toEqual([{ p: 0 }, { n: 'XYZ' }, null, null, 1.5]);
    // (7-bit, as /URI must be)
    expect(uri.URI).toEqual({ s: 'https://example.com/a%20b' });
    expect(submit.F).toEqual({
      d: { FS: { n: 'URL' }, F: { s: 'https://example.com/send' } },
    });
    expect(submit.Fields).toEqual([{ s: 'name' }, { s: 'email' }]);
    // IncludeNoValueFields (2) and XFDF (32)
    expect(submit.Flags).toBe(34);
    expect(reset.Fields).toEqual([{ s: 'name' }]);
    expect(reset.Flags).toBe(1);
    expect(hide.T).toEqual([{ s: 'email' }, { s: 'name' }]);
    expect(hide.H).toBe(false);
    expect(named.N).toEqual({ n: 'NextPage' });
    expect(imp.F).toEqual({ s: 'answers.fdf' });

    const loaded = await loadForm(out, id);
    const back = loaded.fields.find((f) => f.name === 'go')!;
    expect(plain(back.actions)).toEqual({
      // (with the flags they were written with)
      U: EVERY.map((a) =>
        a.kind === 'uri'
          ? { ...a, url: 'https://example.com/a%20b' }
          : a.kind === 'submit'
            ? { ...a, flags: 34 }
            : a.kind === 'reset'
              ? { ...a, flags: 1 }
              : a
      ),
    });
    expect(back.actions?.U?.map((a) => describeAction(a).detail)).toEqual([
      'app.alert("Hi (there)");',
      'Page 3, Fit page',
      'Page 2, Fit width',
      'Page 1, 150%',
      'https://example.com/a%20b',
      'https://example.com/send (XFDF)',
      'All but name',
      'Show email, name',
      'Next page',
      'answers.fdf',
    ]);
  });

  it('writes each trigger where Acrobat keeps it', async () => {
    const bytes = await blankPdf(612, 792);
    const box = newField(id(), 'checkbox', 1, 0, 50, 50);
    box.name = 'box';
    box.actions = {
      U: [{ kind: 'js', script: 'up();' }],
      D: [{ kind: 'js', script: 'down();' }],
      E: [{ kind: 'hide', fields: ['box'], hide: false }],
      X: [{ kind: 'named', name: 'PrevPage' }],
      Fo: [{ kind: 'uri', url: 'example.com' }],
      Bl: [
        { kind: 'reset', fieldSet: 'all', fields: [] },
        { kind: 'js', script: 'blur();' },
      ],
    };
    const out = await buildForm(bytes, [box]);
    const { A, AA } = await widgetActions(out, 'box');
    // Mouse Up is the widget's own action; the others its /AA
    expect(d(A).S).toEqual({ n: 'JavaScript' });
    expect(Object.keys(d(AA))).toEqual(['D', 'E', 'X', 'Fo', 'Bl']);
    expect(d(d(AA).Fo).URI).toEqual({ s: 'https://example.com' });
    // A reset of every field: no /Fields, no /Flags
    const bl = chainOf(d(AA).Bl).map(d);
    expect(bl[0]).toEqual({ Type: { n: 'Action' }, S: { n: 'ResetForm' } });
    expect(bl[1].S).toEqual({ n: 'JavaScript' });
    // (and not on the field)
    const doc = await PDFDocument.load(out);
    expect(
      doc.getForm().getField('box').acroField.dict.get(PDFName.of('AA'))
    ).toBeUndefined();
    const back = (await loadForm(out, id)).fields[0];
    expect(Object.keys(back.actions ?? {})).toEqual([
      'U',
      'D',
      'E',
      'X',
      'Fo',
      'Bl',
    ]);
    expect(plain(back.actions).Bl).toEqual(box.actions.Bl);
  });

  it("keeps an image field's picture prompt first", async () => {
    const bytes = await blankPdf(612, 792);
    const img = newField(id(), 'image', 1, 0, 50, 50);
    img.actions = { U: [{ kind: 'js', script: 'after();' }] };
    const out = await buildForm(bytes, [img]);
    const { A } = await widgetActions(out, img.name);
    expect(chainOf(A).map((x) => textOfRaw(d(x).JS))).toEqual([
      'event.target.buttonImportIcon();',
      'after();',
    ]);
    const back = (await loadForm(out, id)).fields[0];
    expect(back.type).toBe('image');
    expect(plain(back.actions)).toEqual({
      U: [{ kind: 'js', script: 'after();' }],
    });
    // (with none of its own, the prompt alone)
    back.actions = undefined;
    const again = await buildForm(out, [back], ['Image_1']);
    expect(
      chainOf((await widgetActions(again, img.name)).A).map((x) =>
        textOfRaw(d(x).JS)
      )
    ).toEqual(['event.target.buttonImportIcon();']);
  });
});

/** A form as Acrobat and others write it: chains, both /A and /AA /U,
 *  actions Paperwing can't edit, field references, scripts in streams */
async function acrobatForm(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  doc.addPage([612, 792]);
  const form = doc.getForm();
  const ctx = doc.context;
  const at = (y: number) => ({ x: 50, y, width: 120, height: 20 });
  const widget = (name: string) =>
    form.getField(name).acroField.getWidgets()[0].dict;
  const target = form.createTextField('target');
  target.addToPage(page, at(700));
  form.createTextField('group.child').addToPage(page, at(660));

  // Mouse Up in /A (a chain, as an array, with a sound in the middle and
  // a key Paperwing doesn't know), and more in /AA /U
  form.createButton('b').addToPage('B', page, at(600));
  const sound = ctx.register(
    ctx.obj({
      S: 'Sound',
      Sound: ctx.register(
        PDFRawStream.of(
          ctx.obj({ R: 8000 }) as PDFDict,
          new Uint8Array([1, 2, 3])
        )
      ),
    })
  );
  widget('b').set(
    PDFName.of('A'),
    ctx.obj({
      Type: 'Action',
      S: 'Hide',
      T: [target.ref, PDFString.of('group.child')],
      Next: [sound, ctx.obj({ S: 'Named', N: 'LastPage', Extra: 7 })],
    })
  );
  const flate = ctx.register(ctx.flateStream('app.alert("from a stream");'));
  widget('b').set(
    PDFName.of('AA'),
    ctx.obj({
      U: ctx.obj({ S: 'JavaScript', JS: flate }),
      E: ctx.obj({ S: 'GoTo', D: PDFString.of('chapter2') }),
      PO: ctx.obj({ S: 'JavaScript', JS: PDFString.of('opened();') }),
    })
  );
  return buf(await doc.save());
}

describe('reading what other apps write', () => {
  it('reads chains, both Mouse Ups, references and streams', async () => {
    const loaded = await loadForm(await acrobatForm(), id);
    const b = loaded.fields.find((f) => f.name === 'b')!;
    const up = b.actions?.U ?? [];
    expect(up.map((a) => a.kind)).toEqual(['hide', 'raw', 'named', 'js']);
    expect(up[0]).toMatchObject({
      kind: 'hide',
      fields: ['target', 'group.child'],
      hide: true,
    });
    expect(describeAction(up[1]).title).toBe('Play a sound');
    expect(up[3]).toMatchObject({ script: 'app.alert("from a stream");' });
    // A named destination: kept as it is
    expect(b.actions?.E?.map((a) => a.kind)).toEqual(['raw']);
    expect(describeAction(b.actions!.E![0]).title).toBe('Go to a page view');
    expect(otherActions(b)).toEqual(['Page Open: Run a JavaScript']);
  });

  it('writes it back unchanged when left alone, and each trigger changed anew', async () => {
    const before = await acrobatForm();
    const loaded = await loadForm(before, id);
    const was = await widgetActions(before, 'b');
    const same = await buildForm(before, loaded.fields, loaded.extracted);
    expect(await widgetActions(same, 'b')).toEqual(was);

    // Mouse Up reordered: written into /A, the sound and the menu item's
    // own keys kept; Mouse Enter and the page event as they were
    const b = loaded.fields.find((f) => f.name === 'b')!;
    const up = [...b.actions!.U!];
    b.actions = { ...b.actions, U: [up[2], up[0], up[1], up[3]] };
    const out = await buildForm(before, loaded.fields, loaded.extracted);
    const now = await widgetActions(out, 'b');
    const chain = chainOf(now.A).map(d);
    expect(chain.map((x) => (x.S as { n: string }).n)).toEqual([
      'Named',
      'Hide',
      'Sound',
      'JavaScript',
    ]);
    expect(chain[0].Extra).toBe(7);
    expect(chain[2].Sound).toMatchObject({ b: '\x01\x02\x03' });
    expect(Object.keys(d(now.AA))).toEqual(['E', 'PO']);
    expect(d(now.AA).E).toEqual(d(was.AA).E);
    expect(d(now.AA).PO).toEqual(d(was.AA).PO);
    const back = (await loadForm(out, id)).fields.find((f) => f.name === 'b')!;
    expect(back.actions?.U?.map((a) => a.kind)).toEqual([
      'named',
      'hide',
      'raw',
      'js',
    ]);
  });

  it('edits and deletes, and writes only what changed anew', async () => {
    const before = await acrobatForm();
    const loaded = await loadForm(before, id);
    const b = loaded.fields.find((f) => f.name === 'b')!;
    const up = b.actions!.U!;
    // The menu item changed, the script deleted
    b.actions = {
      ...b.actions,
      U: [up[0], up[1], { ...up[2], name: 'FirstPage' } as FieldAction],
    };
    const out = await buildForm(before, loaded.fields, loaded.extracted);
    const chain = chainOf((await widgetActions(out, 'b')).A).map(d);
    expect(chain.map((x) => (x.S as { n: string }).n)).toEqual([
      'Hide',
      'Sound',
      'Named',
    ]);
    // (changed: written as Paperwing writes it, its unknown key gone)
    expect(chain[2]).toEqual({
      Type: { n: 'Action' },
      S: { n: 'Named' },
      N: { n: 'FirstPage' },
    });
    // (left alone: as it was, its target still a reference)
    const targets = chain[0].T as RawPdf[];
    expect(targets[0]).toHaveProperty('d.FT', { n: 'Tx' });
    expect(targets[1]).toEqual({ s: 'group.child' });

    // Every Mouse Up action deleted: no /A, nor /AA /U
    b.actions = { E: b.actions.E };
    const none = await buildForm(before, loaded.fields, loaded.extracted);
    const w = await widgetActions(none, 'b');
    expect(w.A).toBeNull();
    expect(Object.keys(d(w.AA))).toEqual(['E', 'PO']);
  });
});

describe('the model', () => {
  it('reads a chain in the order it runs, without its /Next', () => {
    const js = (s: string): RawPdf => ({
      d: { S: { n: 'JavaScript' }, JS: { s } },
    });
    const chain: RawPdf = {
      d: {
        S: { n: 'JavaScript' },
        JS: { s: '1' },
        Next: [{ d: { ...d(js('2')), Next: js('3') } }, js('4')],
      },
    };
    expect(chainOf(chain).map((x) => textOfRaw(d(x).JS))).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(chainOf(chain).every((x) => d(x).Next === undefined)).toBe(true);
  });

  it('keeps what it can’t read as it is', () => {
    for (const raw of [
      { d: { S: { n: 'Launch' }, F: { s: 'calc.exe' } } },
      { d: { S: { n: 'GoTo' }, D: { n: 'dest' } } },
      { d: { S: { n: 'GoTo' }, D: [{ p: 0 }, { n: 'FitR' }, 0, 0, 1, 1] } },
      { d: { S: { n: 'Hide' } } },
      { d: { S: { n: 'URI' } } },
    ] as RawPdf[])
      expect(parseAction(raw)).toEqual({ kind: 'raw', raw });
  });

  it('reads JavaScript in a compressed stream', () => {
    const bytes = PDFContext.create()
      .flateStream('app.alert(1);')
      .getContents();
    const b = String.fromCharCode(...bytes);
    expect(textOfRaw({ st: { Filter: { n: 'FlateDecode' } }, b })).toBe(
      'app.alert(1);'
    );
  });

  it('follows a field renamed', () => {
    const f = {
      actions: {
        U: [
          { kind: 'hide', fields: ['a', 'b'], hide: true },
          { kind: 'js', script: 'a' },
        ],
        Bl: [{ kind: 'reset', fieldSet: 'only', fields: ['a'] }],
      },
    } as Pick<PrepField, 'actions'>;
    renameInActions([f], 'a', 'c');
    expect(f.actions?.U?.[0]).toMatchObject({ fields: ['c', 'b'] });
    expect(f.actions?.U?.[1]).toMatchObject({ script: 'a' });
    expect(f.actions?.Bl?.[0]).toMatchObject({ fields: ['c'] });
  });

  it('reads Submit form flags', () => {
    const submit = (Flags: number, Fields?: RawPdf) =>
      parseAction({
        d: {
          S: { n: 'SubmitForm' },
          F: { s: 'https://x' },
          Flags,
          ...(Fields ? { Fields } : {}),
        },
      });
    expect(submit(0)).toMatchObject({ format: 'FDF', fieldSet: 'all' });
    expect(submit(4)).toMatchObject({ format: 'HTML' });
    expect(submit(256)).toMatchObject({ format: 'PDF' });
    expect(submit(1 | 2 | 32, [{ s: 'a' }])).toMatchObject({
      format: 'XFDF',
      fieldSet: 'except',
      fields: ['a'],
      empty: true,
    });
  });

  it('writes a Submit form keeping the flags it doesn’t set', async () => {
    const bytes = await blankPdf(612, 792);
    const b = newField(id(), 'button', 1, 0, 50, 50);
    // GetMethod (8) and SubmitCoordinates (16) kept; HTML set
    b.actions = {
      U: [
        {
          kind: 'submit',
          url: 'x.com',
          format: 'HTML',
          fieldSet: 'all',
          fields: [],
          empty: false,
          flags: 8 | 16 | 32,
        },
      ],
    };
    const out = await buildForm(bytes, [b]);
    const a = d((await widgetActions(out, b.name)).A);
    expect(a.Flags).toBe(8 | 16 | 4);
    expect(d(a.F as RawPdf).F).toEqual({ s: 'https://x.com' });
    expect(a.Fields).toBeUndefined();
  });

  it('reads BentoPDF’s button actions as actions', async () => {
    const bytes = await blankPdf(612, 792);
    const make = (extra: Partial<PrepField>) =>
      Object.assign(newField(id(), 'button', ++n, 0, 50, 50), extra);
    const fields = [
      make({ name: 'r', action: 'reset' }),
      make({
        name: 's',
        action: 'showHide',
        targetFieldName: 'r',
        visibilityAction: 'hide',
      }),
      make({
        name: 't',
        action: 'showHide',
        targetFieldName: 'r',
        visibilityAction: 'toggle',
      }),
    ];
    const out = await buildForm(bytes, fields);
    const loaded = await loadForm(out, id);
    const by = (name: string) =>
      plain(loaded.fields.find((f) => f.name === name)?.actions);
    expect(by('r')).toEqual({
      U: [{ kind: 'reset', fieldSet: 'all', fields: [] }],
    });
    expect(by('s')).toEqual({
      U: [{ kind: 'hide', fields: ['r'], hide: true }],
    });
    expect(by('t').U?.[0]).toMatchObject({ kind: 'js' });
    // (and the hide written as a /Hide action, its target by name)
    const doc = await PDFDocument.load(out);
    const a = doc
      .getForm()
      .getField('s')
      .acroField.getWidgets()[0]
      .dict.lookup(PDFName.of('A'), PDFDict);
    expect(a.get(PDFName.of('S'))).toBe(PDFName.of('Hide'));
    expect(a.get(PDFName.of('T'))).toBeInstanceOf(PDFString);
    expect(a.get(PDFName.of('Fields'))).not.toBeInstanceOf(PDFArray);
  });
});
