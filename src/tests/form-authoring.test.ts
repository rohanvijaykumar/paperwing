/** Prepare a form's Format, Validate and Calculate (form-creator-scripts.ts):
 *  the scripts written as Acrobat writes them and read back into the same
 *  settings; and what buildForm writes for them (/AA, /CO, /Tabs) */
import { describe, it, expect } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRef,
  PDFString,
  PDFHexString,
} from 'pdf-lib';
import { tabSort } from '../acro/tab-order';
import {
  calculateScript,
  defaultFormat,
  formatExample,
  formatScripts,
  jsString,
  parseCalculate,
  parseCall,
  parseFormat,
  parseValidate,
  printDate,
  sfnName,
  sfnToJs,
  validateScript,
  type FieldCalculate,
  type FieldFormat,
  type FieldValidate,
} from '../acro/tools/custom/form-creator-scripts';
import {
  blankPdf,
  buildForm,
  scriptString,
} from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import {
  newField,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';

const roundTrip = (f: FieldFormat) => {
  const { F, K } = formatScripts(f);
  return parseFormat(F, K);
};

describe('format scripts', () => {
  it('writes number formats exactly as Acrobat does', () => {
    expect(formatScripts(defaultFormat('number'))).toEqual({
      F: 'AFNumber_Format(2, 0, 0, 0, "", true);',
      K: 'AFNumber_Keystroke(2, 0, 0, 0, "", true);',
    });
    expect(
      formatScripts({
        kind: 'number',
        decimals: 2,
        sep: 0,
        neg: 3,
        currency: '$',
        place: 'before',
      }).F
    ).toBe('AFNumber_Format(2, 0, 3, 0, "$", true);');
    expect(
      formatScripts({
        kind: 'number',
        decimals: 0,
        sep: 2,
        neg: 0,
        currency: '€',
        place: 'after-space',
      }).F
    ).toBe('AFNumber_Format(0, 2, 0, 0, " \\u20AC", false);');
  });

  it('round-trips every number option', () => {
    for (const sep of [0, 1, 2, 3, 4] as const)
      for (const neg of [0, 1, 2, 3] as const)
        for (const currency of ['', '$', '€', 'CHF', 'R$'])
          for (const place of [
            'before',
            'before-space',
            'after',
            'after-space',
          ] as const)
            for (const decimals of [0, 2, 5]) {
              const f: FieldFormat = {
                kind: 'number',
                decimals,
                sep,
                neg,
                currency,
                place: currency ? place : 'before',
              };
              expect(roundTrip(f)).toEqual(f);
            }
  });

  it('round-trips percentage, date, time and special formats', () => {
    const all: FieldFormat[] = [
      { kind: 'percent', decimals: 0, sep: 0 },
      { kind: 'percent', decimals: 3, sep: 2 },
      { kind: 'date', pattern: 'mm/dd/yyyy' },
      { kind: 'date', pattern: 'mmmm d, yyyy' },
      { kind: 'date', pattern: 'dd.mm.yyyy HH:MM' },
      { kind: 'time', pattern: 'h:MM tt' },
      { kind: 'time', pattern: 'HH:MM:ss' },
      { kind: 'special', special: 'zip', mask: '' },
      { kind: 'special', special: 'zip4', mask: '' },
      { kind: 'special', special: 'phone', mask: '' },
      { kind: 'special', special: 'ssn', mask: '' },
      { kind: 'special', special: 'mask', mask: '(999) AAA-OOOX' },
      { kind: 'special', special: 'mask', mask: 'quote " and \\ slash' },
      { kind: 'custom', format: 'event.value = "x";', keystroke: '' },
      { kind: 'custom', format: '', keystroke: 'event.rc = true;' },
      { kind: 'none' },
    ];
    for (const f of all) expect(roundTrip(f)).toEqual(f);
  });

  it('writes the other formats as Acrobat does', () => {
    expect(formatScripts({ kind: 'percent', decimals: 1, sep: 1 })).toEqual({
      F: 'AFPercent_Format(1, 1);',
      K: 'AFPercent_Keystroke(1, 1);',
    });
    expect(formatScripts({ kind: 'date', pattern: 'dd/mm/yyyy' })).toEqual({
      F: 'AFDate_FormatEx("dd/mm/yyyy");',
      K: 'AFDate_KeystrokeEx("dd/mm/yyyy");',
    });
    expect(formatScripts({ kind: 'time', pattern: 'h:MM tt' })).toEqual({
      F: 'AFTime_FormatEx("h:MM tt");',
      K: 'AFTime_KeystrokeEx("h:MM tt");',
    });
    expect(
      formatScripts({ kind: 'special', special: 'phone', mask: '' })
    ).toEqual({ F: 'AFSpecial_Format(2);', K: 'AFSpecial_Keystroke(2);' });
    // (an arbitrary mask has no format script)
    expect(
      formatScripts({ kind: 'special', special: 'mask', mask: '999-AA' })
    ).toEqual({ F: '', K: 'AFSpecial_KeystrokeEx("999-AA");' });
  });

  it('reads older and other writers’ forms of the same calls', () => {
    expect(
      parseFormat(
        'AFNumber_Format(2,0,0,0,"$",true)',
        'AFNumber_Keystroke(2,0,0,0,"$",true)'
      )
    ).toMatchObject({ kind: 'number', currency: '$', place: 'before' });
    expect(
      parseFormat(
        "AFNumber_Format(2, 0, 0, 0, '\\u20ac ', true);",
        'AFNumber_Keystroke(2, 0, 0, 0, "", true);'
      )
    ).toMatchObject({ currency: '€', place: 'before-space' });
    expect(parseFormat('AFDate_Format(1);', 'AFDate_Keystroke(1);')).toEqual({
      kind: 'date',
      pattern: 'm/d/yy',
    });
    expect(parseFormat('AFTime_Format(1);', 'AFTime_Keystroke(1);')).toEqual({
      kind: 'time',
      pattern: 'h:MM tt',
    });
    expect(
      parseFormat('AFTime_FormatEx("HH:MM");', 'AFTime_Keystroke(0);')
    ).toEqual({ kind: 'time', pattern: 'HH:MM' });
  });

  it('keeps anything else as a custom script', () => {
    // a format with a keystroke script of its own
    expect(
      parseFormat('AFNumber_Format(2, 0, 0, 0, "", true);', 'myCheck();')
    ).toEqual({
      kind: 'custom',
      format: 'AFNumber_Format(2, 0, 0, 0, "", true);',
      keystroke: 'myCheck();',
    });
    // two calls in one
    const two = 'AFNumber_Format(2, 0, 0, 0, "", true); event.value += "!";';
    expect(
      parseFormat(two, 'AFNumber_Keystroke(2, 0, 0, 0, "", true);')
    ).toMatchObject({
      kind: 'custom',
      format: two,
    });
    // a date format whose keystroke script checks another pattern
    expect(
      parseFormat(
        'AFDate_FormatEx("dd/mm/yyyy");',
        'AFDate_KeystrokeEx("mm/dd/yyyy");'
      ).kind
    ).toBe('custom');
  });

  it('escapes strings as Acrobat does', () => {
    expect(jsString('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(jsString('€')).toBe('"\\u20AC"');
    expect(jsString('😀')).toBe('"\\uD83D\\uDE00"');
    expect(parseCall(`f(${jsString('😀 € "x"')})`)?.args[0]).toBe('😀 € "x"');
  });

  it('shows examples of each format', () => {
    expect(
      formatExample({
        kind: 'number',
        decimals: 2,
        sep: 0,
        neg: 2,
        currency: '$',
        place: 'before',
      })
    ).toEqual({ text: '($1,234.56)', red: false });
    expect(
      formatExample({
        kind: 'number',
        decimals: 2,
        sep: 2,
        neg: 1,
        currency: '€',
        place: 'after-space',
      })
    ).toEqual({ text: '-1.234,56 €', red: true });
    expect(
      formatExample({
        kind: 'number',
        decimals: 1,
        sep: 4,
        neg: 0,
        currency: '',
        place: 'before',
      })?.text
    ).toBe("-1'234.6");
    expect(formatExample({ kind: 'percent', decimals: 1, sep: 0 })?.text).toBe(
      '12.3%'
    );
    const d = new Date(2026, 0, 5, 14, 7, 9);
    expect(printDate('mmmm d, yyyy', d)).toBe('January 5, 2026');
    expect(printDate('h:MM:ss tt', d)).toBe('2:07:09 pm');
    expect(printDate('dd.mm.yy HH:MM', d)).toBe('05.01.26 14:07');
    // (a mask's example is made up from it)
    expect(
      formatExample({ kind: 'special', special: 'mask', mask: 'AA-999 OX' })
        ?.text
    ).toBe('AB-123 AA');
  });
});

describe('validate and calculate scripts', () => {
  it('round-trips ranges', () => {
    const all: FieldValidate[] = [
      { kind: 'range', min: 0, max: 100 },
      { kind: 'range', min: -5.5, max: null },
      { kind: 'range', min: null, max: 1e6 },
      { kind: 'custom', script: 'if (event.value > 3) event.rc = false;' },
      { kind: 'none' },
    ];
    for (const v of all) expect(parseValidate(validateScript(v))).toEqual(v);
    expect(validateScript({ kind: 'range', min: 0, max: 100 })).toBe(
      'AFRange_Validate(true, 0, true, 100);'
    );
    expect(validateScript({ kind: 'range', min: null, max: 10 })).toBe(
      'AFRange_Validate(false, 0, true, 10);'
    );
    // (no bounds: nothing to check)
    expect(validateScript({ kind: 'range', min: null, max: null })).toBe('');
  });

  it('round-trips calculations', () => {
    const all: FieldCalculate[] = [
      { kind: 'simple', op: 'SUM', fields: ['a', 'b'] },
      { kind: 'simple', op: 'PRD', fields: ['line.1', 'Unit price'] },
      { kind: 'simple', op: 'AVG', fields: ['x'] },
      { kind: 'simple', op: 'MIN', fields: ['x', 'y'] },
      { kind: 'simple', op: 'MAX', fields: ['ü', '"q"'] },
      { kind: 'sfn', expr: '(Price * Qty) - Discount' },
      { kind: 'custom', script: 'event.value = 1;' },
      { kind: 'none' },
    ];
    for (const c of all) expect(parseCalculate(calculateScript(c))).toEqual(c);
    expect(
      calculateScript({ kind: 'simple', op: 'SUM', fields: ['a', 'b'] })
    ).toBe('AFSimple_Calculate("SUM", new Array ("a", "b"));');
  });

  it('reads a field list written as text, as older forms have it', () => {
    expect(parseCalculate('AFSimple_Calculate("SUM", "a, b,c");')).toEqual({
      kind: 'simple',
      op: 'SUM',
      fields: ['a', 'b', 'c'],
    });
    expect(parseCalculate('AFSimple_Calculate("SUM", ["a","b"])')).toEqual({
      kind: 'simple',
      op: 'SUM',
      fields: ['a', 'b'],
    });
  });

  it('turns simplified field notation into JavaScript as Acrobat does', () => {
    expect(sfnToJs('Price * Qty')).toEqual({
      js: 'AFMakeNumber(getField("Price").value) * AFMakeNumber(getField("Qty").value)',
      fields: ['Price', 'Qty'],
    });
    expect(
      calculateScript({ kind: 'sfn', expr: '(field1 + field2) / (field3 * 6)' })
    ).toBe(
      '/** BVCALC (field1 + field2) / (field3 * 6) EVCALC **/ event.value = (AFMakeNumber(getField("field1").value) + AFMakeNumber(getField("field2").value)) / (AFMakeNumber(getField("field3").value) * 6)'
    );
    // escaped spaces and dots, numbers, unary minus
    expect(sfnToJs('Unit\\ price * Item\\.1 + -2.5')).toEqual({
      js: 'AFMakeNumber(getField("Unit price").value) * AFMakeNumber(getField("Item.1").value) + -2.5',
      fields: ['Unit price', 'Item.1'],
    });
    expect(sfnToJs('Total')).toMatchObject({ fields: ['Total'] });
    expect(sfnToJs('Größe * 2')).toMatchObject({ fields: ['Größe'] });
    for (const bad of [
      'a +',
      '(a + b',
      'a b',
      'a + % b',
      'a ** b',
      '',
      '1st + 2',
      'a \\',
    ])
      expect(sfnToJs(bad)).toHaveProperty('error');
    // the notation isn't written when it can't be read
    expect(calculateScript({ kind: 'sfn', expr: 'a +' })).toBe('');
    expect(sfnName('Unit price.1')).toBe('Unit\\ price\\.1');
    expect(sfnToJs(sfnName('Unit price.1'))).toMatchObject({
      fields: ['Unit price.1'],
    });
  });

  it('reads simplified field notation written by Acrobat', () => {
    expect(
      parseCalculate(
        '/** BVCALC Text1 + Text2 EVCALC **/event.value=AFMakeNumber(getField("Text1").value)+AFMakeNumber(getField("Text2").value)'
      )
    ).toEqual({ kind: 'sfn', expr: 'Text1 + Text2' });
  });
});

let n = 0;
const id = () => `fa${++n}`;

/** A field's /AA scripts in a written PDF */
function aaOf(doc: PDFDocument, name: string): Record<string, string> {
  const field = doc.getForm().getField(name);
  const aa = doc.context.lookupMaybe(
    field.acroField.dict.get(PDFName.of('AA')),
    PDFDict
  );
  const out: Record<string, string> = {};
  for (const [k, v] of aa?.entries() ?? []) {
    const action = doc.context.lookup(v, PDFDict);
    const js = action.lookup(PDFName.of('JS'));
    out[k.decodeText()] =
      js instanceof PDFString || js instanceof PDFHexString
        ? js.decodeText()
        : '';
  }
  return out;
}

describe('buildForm writes Format, Validate, Calculate, /CO and /Tabs', () => {
  const make = async () => {
    const blank = await blankPdf(612, 792);
    const two = await PDFDocument.load(blank);
    two.addPage([612, 792]);
    const base = (await two.save()).buffer as ArrayBuffer;
    const f = (
      type: PrepField['type'],
      name: string,
      page: number,
      x: number,
      y: number,
      extra: Partial<PrepField> = {}
    ) => Object.assign(newField(id(), type, 1, page, x, y), { name }, extra);
    const fields: PrepField[] = [
      f('text', 'price', 0, 300, 100, {
        format: {
          kind: 'number',
          decimals: 2,
          sep: 0,
          neg: 3,
          currency: '€',
          place: 'before-space',
        },
        validate: { kind: 'range', min: 0, max: 1000 },
      }),
      f('text', 'qty', 0, 50, 100, {
        format: {
          kind: 'number',
          decimals: 0,
          sep: 1,
          neg: 0,
          currency: '',
          place: 'before',
        },
      }),
      f('text', 'total', 0, 50, 200, {
        readOnly: true,
        calculate: { kind: 'sfn', expr: 'price * qty' },
        otherActions: { Fo: 'app.alert("focus (here)");' },
      }),
      f('text', 'sum', 0, 300, 200, {
        calculate: { kind: 'simple', op: 'SUM', fields: ['price', 'qty'] },
      }),
      f('date', 'when', 1, 50, 50, { dateFormat: 'dd.mm.yyyy' }),
      f('text', 'phone', 1, 50, 120, {
        format: { kind: 'special', special: 'phone', mask: '' },
      }),
      f('dropdown', 'pick', 1, 50, 200, {
        format: { kind: 'percent', decimals: 1, sep: 0 },
        calculate: { kind: 'custom', script: 'event.value = "Größe";' },
      }),
    ];
    return { base, fields };
  };

  it('writes each field’s actions, the calculation order and tab order', async () => {
    const { base, fields } = await make();
    const out = await buildForm(base, fields, [], {
      calcOrder: ['sum', 'total', 'pick'],
      tabOrder: 'W',
    });
    const doc = await PDFDocument.load(out);
    expect(aaOf(doc, 'price')).toEqual({
      F: 'AFNumber_Format(2, 0, 3, 0, "\\u20AC ", true);',
      K: 'AFNumber_Keystroke(2, 0, 3, 0, "\\u20AC ", true);',
      V: 'AFRange_Validate(true, 0, true, 1000);',
    });
    expect(aaOf(doc, 'total')).toEqual({
      Fo: 'app.alert("focus (here)");',
      C: '/** BVCALC price * qty EVCALC **/ event.value = AFMakeNumber(getField("price").value) * AFMakeNumber(getField("qty").value)',
    });
    expect(aaOf(doc, 'when')).toEqual({
      F: 'AFDate_FormatEx("dd.mm.yyyy");',
      K: 'AFDate_KeystrokeEx("dd.mm.yyyy");',
    });
    expect(aaOf(doc, 'pick').C).toBe('event.value = "Größe";');
    const co = doc.catalog
      .getAcroForm()!
      .dict.lookup(PDFName.of('CO'), PDFArray)
      .asArray() as PDFRef[];
    const form = doc.getForm();
    expect(
      co.map((r) =>
        form
          .getFields()
          .find((x) => x.ref === r)
          ?.getName()
      )
    ).toEqual(['sum', 'total', 'pick']);
    for (const page of doc.getPages())
      expect(page.node.get(PDFName.of('Tabs'))).toBe(PDFName.of('W'));
    // the widgets in the list's order on each page
    const names = doc.getPages().map((p) =>
      p.node
        .Annots()!
        .asArray()
        .map((r) =>
          form
            .getFields()
            .find((x) =>
              x.acroField
                .getWidgets()
                .some((w) => doc.context.getObjectRef(w.dict) === r)
            )
            ?.getName()
        )
    );
    expect(names).toEqual([
      ['price', 'qty', 'total', 'sum'],
      ['when', 'phone', 'pick'],
    ]);
  });

  it('reads it all back, and writes it again unchanged', async () => {
    const { base, fields } = await make();
    const out = await buildForm(base, fields, [], {
      calcOrder: ['sum', 'total', 'pick'],
      tabOrder: 'R',
    });
    const loaded = await loadForm(out, id);
    const by = (name: string) => loaded.fields.find((f) => f.name === name)!;
    expect(loaded.fields.map((f) => f.name)).toEqual([
      'price',
      'qty',
      'total',
      'sum',
      'when',
      'phone',
      'pick',
    ]);
    expect(loaded.calcOrder).toEqual(['sum', 'total', 'pick']);
    expect(loaded.tabOrder).toBe('R');
    for (const f of fields) {
      const g = by(f.name);
      expect(g.type).toBe(f.type);
      expect(g.format).toEqual(f.format);
      expect(g.validate).toEqual(f.validate);
      expect(g.calculate).toEqual(f.calculate);
      expect(g.otherActions).toEqual(f.otherActions);
    }
    expect(by('when').dateFormat).toBe('dd.mm.yyyy');

    // Applied again (all read fields replaced), in a new order
    const reordered = [
      by('sum'),
      by('total'),
      by('qty'),
      by('price'),
      ...loaded.fields.slice(4),
    ];
    const again = await buildForm(out, reordered, loaded.extracted, {
      calcOrder: ['total', 'sum'],
      tabOrder: '',
    });
    const back = await loadForm(again, id);
    expect(back.fields.map((f) => f.name).slice(0, 4)).toEqual([
      'sum',
      'total',
      'qty',
      'price',
    ]);
    // (the order is the caller's: all its calculated fields)
    expect(back.calcOrder).toEqual(['total', 'sum']);
    expect(back.tabOrder).toBe('');
    const doc = await PDFDocument.load(again);
    expect(doc.getPage(0).node.has(PDFName.of('Tabs'))).toBe(false);
    expect(aaOf(doc, 'price').K).toContain('AFNumber_Keystroke');
  });

  it('keeps other fields in the calculation order, and drops gone ones', async () => {
    const { base, fields } = await make();
    const out = await buildForm(base, fields, [], {
      calcOrder: ['sum', 'total'],
    });
    // "sum" removed, "total" kept (not rewritten), "pick" written again
    const loaded = await loadForm(out, id);
    const keep = loaded.fields.filter(
      (f) => f.name !== 'sum' && f.name !== 'total'
    );
    const replace = [...loaded.extracted].filter((x) => x !== 'total');
    const again = await buildForm(out, keep, replace, { calcOrder: ['pick'] });
    const back = await loadForm(again, id);
    expect(back.calcOrder).toEqual(['total', 'pick']);
  });

  it('writes scripts with brackets, backslashes and non-Latin text intact', async () => {
    const blank = await blankPdf(612, 792);
    const script = 'if (a) { b("\\\\(x)"); }\r\n// ) unbalanced \\';
    const f = Object.assign(newField(id(), 'text', 1, 0, 50, 50), {
      name: 'tricky',
      validate: { kind: 'custom', script } as FieldValidate,
      calculate: {
        kind: 'custom',
        script: 'event.value = "日本";',
      } as FieldCalculate,
    });
    const doc = await PDFDocument.load(await buildForm(blank, [f]));
    expect(aaOf(doc, 'tricky')).toEqual({
      V: script.replace(/\r\n/g, '\r\n'),
      C: 'event.value = "日本";',
    });
    expect(scriptString('a(b)').toString()).toBe('(a\\(b\\))');
  });
});

describe('tab order', () => {
  // Four fields: two on a line (the second a little lower), two below
  const boxes = {
    a: { x: 300, y: 100, width: 100, height: 20 },
    b: { x: 50, y: 104, width: 100, height: 20 },
    c: { x: 50, y: 200, width: 100, height: 20 },
    d: { x: 300, y: 180, width: 100, height: 20 },
  };
  const names = Object.keys(boxes) as (keyof typeof boxes)[];
  const box = (n: keyof typeof boxes) => boxes[n];
  it('goes by row, by column, or as given', () => {
    expect(tabSort(names, box, 'R')).toEqual(['b', 'a', 'd', 'c']);
    expect(tabSort(names, box, 'C')).toEqual(['b', 'c', 'a', 'd']);
    for (const o of ['W', 'S', '', null])
      expect(tabSort(names, box, o)).toEqual(names);
  });
});
