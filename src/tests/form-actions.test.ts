/** Prepare a form's Apply writes every field again: the actions of a
 *  field the user didn't touch come out as they went in, whatever they
 *  are (form-creator-actions.ts) */
import { describe, it, expect } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRef,
  PDFString,
  type PDFObject,
} from 'pdf-lib';
import { buildForm } from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import {
  otherActions,
  rawOf,
  type FieldAction,
  type RawPdf,
} from '../acro/tools/custom/form-creator-actions';
import { parseCalculate } from '../acro/tools/custom/form-creator-scripts';
import type { PrepField } from '../acro/tools/custom/form-creator-model';

let n = 0;
const id = () => `f${++n}`;

const CALC =
  '/** BVCALC a + b EVCALC **/ event.value = AFMakeNumber(getField("a").value) + AFMakeNumber(getField("b").value);\nif (event.value > 100) event.value = 100;';
// (Paperwing's notation has no %: Acrobat's own scripts may still use it)
const MOD_CALC =
  '/** BVCALC a % b EVCALC **/ event.value = AFMakeNumber(getField("a").value) % AFMakeNumber(getField("b").value)';

/** A form with actions of every kind, as Acrobat and others write them */
async function make(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const form = doc.getForm();
  const ctx = doc.context;
  const js = (s: string) =>
    ctx.obj({ S: 'JavaScript', JS: PDFString.of(s) }) as PDFDict;
  const aa = (dict: PDFDict, entries: Record<string, PDFObject>) =>
    dict.set(PDFName.of('AA'), ctx.obj(entries));
  const widgetOf = (name: string, i = 0) =>
    form.getField(name).acroField.getWidgets()[i].dict;
  const at = (y: number) => ({ x: 50, y, width: 120, height: 20 });

  for (const name of ['a', 'b'])
    form.createTextField(name).addToPage(page, at(700 - name.charCodeAt(0)));

  // A hand-edited calculation, a format that chains a second script, and
  // a mouse enter left on the field by an older writer
  const total = form.createTextField('total');
  total.addToPage(page, at(600));
  const second = ctx.register(js('event.value = event.value + " units";'));
  aa(total.acroField.dict, {
    F: ctx.obj({
      S: 'JavaScript',
      JS: PDFString.of('AFNumber_Format(0, 0, 0, 0, "", true);'),
      Next: second,
    }),
    C: js(CALC),
    E: js('app.alert("enter");'),
  });
  aa(widgetOf('total'), {
    Fo: js('app.alert("focus (here)");'),
    Bl: ctx.obj({ S: 'Named', N: 'Print' }),
  });

  // Field and widget in one dictionary: keystroke and focus together
  const merged = ctx.obj({
    FT: 'Tx',
    T: PDFString.of('merged'),
    Type: 'Annot',
    Subtype: 'Widget',
    Rect: [50, 550, 170, 570],
    F: 4,
    P: page.ref,
    DA: PDFString.of('/Helv 10 Tf 0 g'),
    AA: {
      K: js('AFSpecial_Keystroke(2);'),
      F: js('AFSpecial_Format(2);'),
      Fo: js('event.target.textColor = color.blue;'),
    },
  }) as PDFDict;
  const mergedRef = ctx.register(merged);
  page.node.addAnnot(mergedRef);
  form.acroForm.addField(mergedRef);

  // Buttons that submit, run a menu item, and chain actions
  form.createButton('send').addToPage('Send', page, at(500));
  widgetOf('send').set(
    PDFName.of('A'),
    ctx.obj({
      S: 'SubmitForm',
      F: { FS: 'URL', F: PDFString.of('https://example.com/submit') },
      Flags: 4,
    })
  );
  form.createButton('next').addToPage('Next', page, at(470));
  widgetOf('next').set(
    PDFName.of('A'),
    ctx.obj({ S: 'Named', N: 'NextPage', Next: js('app.beep(0);') })
  );
  aa(widgetOf('next'), { E: js('app.alert("hover");') });

  // A checkbox, radios and a list box with scripts
  const agree = form.createCheckBox('agree');
  agree.addToPage(page, at(440));
  widgetOf('agree').set(
    PDFName.of('A'),
    js('this.getField("total").readonly = !event.target.isBoxChecked(0);')
  );
  aa(widgetOf('agree'), { D: js('app.alert("down");') });
  const pick = form.createRadioGroup('pick');
  pick.addOptionToPage('one', page, at(410));
  pick.addOptionToPage('two', page, at(380));
  aa(widgetOf('pick', 0), { X: js('app.alert("exit");') });
  widgetOf('pick', 1).set(PDFName.of('A'), ctx.obj({ S: 'ResetForm' }));
  const list = form.createOptionList('list');
  list.addToPage(page, at(330));
  list.setOptions(['x', 'y']);
  aa(list.acroField.dict, {
    K: js('if (!event.willCommit) app.alert(event.change);'),
    V: js('event.rc = event.value != "y";'),
  });
  aa(widgetOf('list'), { Fo: js('app.alert("list");') });

  // A combo box worked out with notation Paperwing can't read
  const combo = form.createDropdown('combo');
  combo.addToPage(page, at(300));
  combo.setOptions(['1', '2']);
  aa(combo.acroField.dict, {
    K: js('AFNumber_Keystroke(0, 0, 0, 0, "", true);'),
    C: js(MOD_CALC),
  });

  form.acroForm.dict.set(PDFName.of('CO'), ctx.obj([total.ref, combo.ref]));
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/** Every field's actions, refs followed: the field's /AA, and each
 *  widget's /AA and /A */
async function actionsOf(bytes: ArrayBuffer) {
  const doc = await PDFDocument.load(bytes);
  const out: Record<string, { field: RawPdf; widgets: RawPdf[] }> = {};
  for (const field of doc.getForm().getFields()) {
    const dict = field.acroField.dict;
    const widgets = field.acroField.getWidgets();
    const merged = widgets.length === 1 && widgets[0].dict === dict;
    const aa = doc.context.lookupMaybe(dict.get(PDFName.of('AA')), PDFDict);
    // (one dictionary: its events split as a separate field and widget's)
    const split = (keep: (k: string) => boolean): RawPdf => {
      if (!aa) return null;
      const d: Record<string, RawPdf> = {};
      for (const [k, v] of aa.entries())
        if (keep(k.decodeText())) d[k.decodeText()] = rawOf(doc, v);
      return Object.keys(d).length ? { d } : null;
    };
    const fieldKeys = (k: string) => ['K', 'F', 'V', 'C'].includes(k);
    out[field.getName()] = {
      field: merged ? split(fieldKeys) : rawOf(doc, dict.get(PDFName.of('AA'))),
      widgets: widgets.map((w) => ({
        d: {
          AA: merged
            ? split((k) => !fieldKeys(k))
            : rawOf(doc, w.dict.get(PDFName.of('AA'))),
          A: rawOf(doc, w.dict.get(PDFName.of('A'))),
        },
      })),
    };
  }
  return out;
}

const coOf = async (bytes: ArrayBuffer) => {
  const doc = await PDFDocument.load(bytes);
  const co = doc.catalog
    .getAcroForm()!
    .dict.lookup(PDFName.of('CO'), PDFArray)
    .asArray() as PDFRef[];
  const fields = doc.getForm().getFields();
  return co.map((r) => fields.find((f) => f.ref === r)?.getName());
};

describe('Apply keeps the actions of fields left alone', () => {
  it('reads what it can, and lists the rest as kept', async () => {
    const loaded = await loadForm(await make(), id);
    const by = (name: string) => loaded.fields.find((f) => f.name === name)!;
    // (notation followed by more script, or notation Paperwing can't
    // read, shows as the script it is)
    expect(by('total').calculate).toEqual({ kind: 'custom', script: CALC });
    expect(by('combo').calculate).toEqual({ kind: 'custom', script: MOD_CALC });
    // Each trigger's actions, in order (a chain read as its actions)
    const plain = (list?: FieldAction[]) =>
      list?.map(({ orig: _o, ...a }) => a);
    expect(plain(by('send').actions?.U)).toEqual([
      {
        kind: 'submit',
        url: 'https://example.com/submit',
        format: 'HTML',
        fieldSet: 'all',
        fields: [],
        empty: false,
        flags: 4,
      },
    ]);
    expect(plain(by('next').actions?.U)).toEqual([
      { kind: 'named', name: 'NextPage' },
      { kind: 'js', script: 'app.beep(0);' },
    ]);
    expect(plain(by('next').actions?.E)).toEqual([
      { kind: 'js', script: 'app.alert("hover");' },
    ]);
    expect(Object.keys(by('total').actions ?? {})).toEqual(['E', 'Fo', 'Bl']);
    expect(plain(by('total').actions?.Bl)).toEqual([
      { kind: 'named', name: 'Print' },
    ]);
    expect(plain(by('agree').actions?.U)?.[0].kind).toBe('js');
    expect(plain(by('pick').actions?.X)?.[0].kind).toBe('js');
    // What the Actions tab doesn't list: kept as it is
    expect(otherActions(by('send'))).toEqual([]);
    expect(otherActions(by('next'))).toEqual([]);
    expect(otherActions(by('total'))).toEqual([
      'Format: Run a JavaScript, and more',
    ]);
    expect(otherActions(by('list'))).toEqual([
      'Keystroke: Run a JavaScript',
      'Validate: Run a JavaScript',
    ]);
    expect(loaded.calcOrder).toEqual(['total', 'combo']);
  });

  it('writes every action back unchanged', async () => {
    const before = await make();
    const loaded = await loadForm(before, id);
    const out = await buildForm(before, loaded.fields, loaded.extracted, {
      calcOrder: loaded.calcOrder,
    });
    const was = await actionsOf(before);
    const now = await actionsOf(out);
    // Widget events found on the field go on its widget, as Acrobat
    // keeps them; nothing else moves
    const total = was.total;
    const e = (total.field as { d: Record<string, RawPdf> }).d.E;
    delete (total.field as { d: Record<string, RawPdf> }).d.E;
    const w = total.widgets[0] as { d: { AA: { d: Record<string, RawPdf> } } };
    w.d.AA = { d: { E: e, ...w.d.AA.d } };
    for (const name of Object.keys(was)) {
      expect(now[name], name).toBeDefined();
      expect(now[name].field, `${name}: field`).toEqual(was[name].field);
      expect(now[name].widgets, `${name}: widgets`).toEqual(was[name].widgets);
    }
    expect(await coOf(out)).toEqual(['total', 'combo']);

    // Read again and applied again: the same
    const again = await loadForm(out, id);
    const out2 = await buildForm(out, again.fields, again.extracted, {
      calcOrder: again.calcOrder,
    });
    expect(await actionsOf(out2)).toEqual(now);
  });

  it('writes anew only what was changed', async () => {
    const before = await make();
    const loaded = await loadForm(before, id);
    const by = (name: string) => loaded.fields.find((f) => f.name === name)!;
    by('total').validate = { kind: 'range', min: 0, max: 50 };
    by('send').actions = {
      U: [{ kind: 'reset', fieldSet: 'all', fields: [] }],
    };
    // (filled in with what it already was: still untouched)
    by('combo').calculate = { kind: 'custom', script: MOD_CALC };
    const out = await buildForm(before, loaded.fields, loaded.extracted, {
      calcOrder: loaded.calcOrder,
    });
    const was = await actionsOf(before);
    const now = await actionsOf(out);
    const fieldAA = (x: RawPdf) => (x as { d: Record<string, RawPdf> }).d;
    expect(fieldAA(now.total.field).V).toEqual({
      d: {
        Type: { n: 'Action' },
        S: { n: 'JavaScript' },
        // (as written: brackets escaped, as Acrobat writes them)
        JS: { s: 'AFRange_Validate\\(true, 0, true, 50\\);' },
      },
    });
    expect(fieldAA(now.total.field).C).toEqual(fieldAA(was.total.field).C);
    expect(fieldAA(now.total.field).F).toEqual(fieldAA(was.total.field).F);
    expect(now.combo).toEqual(was.combo);
    const sendA = (now.send.widgets[0] as { d: { A: RawPdf } }).d.A;
    expect(sendA).toEqual({
      d: { Type: { n: 'Action' }, S: { n: 'ResetForm' } },
    });
  });

  it('keeps actions on a copy of a field pasted into another document', async () => {
    const loaded = await loadForm(await make(), id);
    const send = loaded.fields.find((f) => f.name === 'send')!;
    const blank = await PDFDocument.create();
    blank.addPage([612, 792]);
    const bytes = await blank.save();
    const copy: PrepField = JSON.parse(JSON.stringify(send));
    const out = await buildForm(
      bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer,
      [copy]
    );
    const now = await actionsOf(out);
    expect((now.send.widgets[0] as { d: { A: RawPdf } }).d.A).toEqual({
      d: {
        S: { n: 'SubmitForm' },
        F: { d: { FS: { n: 'URL' }, F: { s: 'https://example.com/submit' } } },
        Flags: 4,
      },
    });
  });
});

describe('reading calculations', () => {
  it('reads notation only when its script is what the notation makes', () => {
    expect(parseCalculate(CALC).kind).toBe('custom');
    expect(parseCalculate(MOD_CALC)).toEqual({
      kind: 'custom',
      script: MOD_CALC,
    });
    expect(
      parseCalculate(
        '/** BVCALC a + b EVCALC **/ event.value = AFMakeNumber(getField("a").value) + AFMakeNumber(getField("b").value);'
      )
    ).toEqual({ kind: 'sfn', expr: 'a + b' });
    // (another field than the notation names)
    expect(
      parseCalculate(
        '/** BVCALC a + b EVCALC **/ event.value = AFMakeNumber(getField("a").value) + AFMakeNumber(getField("c").value)'
      ).kind
    ).toBe('custom');
  });
});
