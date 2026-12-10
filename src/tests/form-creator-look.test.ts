/** Prepare a form: Acrobat's General, Appearance and Options settings
 *  (form-creator-look.ts), written by buildForm where Acrobat keeps them
 *  and read back by loadForm, unchanged */
import { describe, it, expect } from 'vitest';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFTextField,
  degrees,
} from 'pdf-lib';
import { buildForm, blankPdf } from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import {
  newField,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';
import {
  borderStyleOf,
  defaultAppearance,
  displayFlags,
  displayOf,
  fontForBase,
  fontOfDA,
} from '../acro/tools/custom/form-creator-look';

let n = 0;
const id = () => `l${++n}`;

const toBuffer = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

function fieldsOf(extra: [PrepField['type'], Partial<PrepField>][]) {
  return extra.map(([type, more], i) =>
    Object.assign(newField(id(), type, i + 1, 0, 40, 30 + i * 45), more)
  );
}

const widgetOf = (doc: PDFDocument, name: string, i = 0) =>
  doc.getForm().getField(name).acroField.getWidgets()[i];

describe('form-creator look and options', () => {
  it('maps the pure helpers both ways', () => {
    for (const d of ['visible', 'hidden', 'noprint', 'hiddenprint'] as const)
      expect(displayOf(displayFlags(d))).toBe(d);
    expect(displayFlags('visible')).toBe(4);
    expect(displayFlags('hiddenprint')).toBe(36);
    expect(borderStyleOf('U')).toBe('underline');
    expect(borderStyleOf(undefined)).toBe('solid');
    expect(fontForBase('Arial-BoldMT')).toBe('HeBo');
    expect(fontForBase('ABCDEF+TimesNewRomanPS-ItalicMT')).toBe('TiIt');
    expect(fontForBase('CourierNewPS-BoldItalicMT')).toBe('CoBO');
    expect(fontForBase('Wingdings')).toBeUndefined();
    expect(fontOfDA('/TiBo 0 Tf 0 g', () => undefined)).toBe('TiBo');
    expect(fontOfDA('/F1 9 Tf 0 g', () => 'Courier')).toBe('Cour');
    const base = newField('x', 'text', 1, 0, 0, 0);
    expect(defaultAppearance(base)).toBe('/Helv 12 Tf 0 g');
    expect(
      defaultAppearance({
        ...base,
        font: 'Cour',
        autoSize: true,
        textColor: '#ff0000',
      })
    ).toBe('/Cour 0 Tf 1 0 0 rg');
    expect(defaultAppearance({ ...base, type: 'checkbox' })).toBe(
      '/ZaDb 12 Tf 0 g'
    );
  });

  it('writes and reads back every General, Appearance and Options setting', async () => {
    const blank = await blankPdf(612, 792);
    const f = fieldsOf([
      [
        'text',
        {
          name: 'Look',
          display: 'noprint',
          rotation: 90,
          borderWidth: 3,
          borderStyle: 'dashed',
          fillColor: '#ffeecc',
          font: 'TiBo',
          autoSize: true,
          textColor: '#0000ff',
          password: true,
          noScroll: true,
          noSpellCheck: true,
          defaultValue: 'secret',
          tooltip: 'A tip',
        },
      ],
      ['text', { name: 'File', fileSelect: true, borderStyle: 'underline' }],
      [
        'checkbox',
        {
          name: 'Agree',
          checkStyle: 'star',
          exportValue: 'Agreed',
          checked: true,
          textColor: '#ff0000',
          display: 'hidden',
        },
      ],
      ['radio', { name: 'Grp', exportValue: 'A', checkStyle: 'square' }],
      [
        'radio',
        { name: 'Grp', exportValue: 'B', checked: true, borderStyle: 'inset' },
      ],
      [
        'dropdown',
        {
          name: 'Country',
          options: ['India', 'France'],
          optionValues: ['IN', 'FR'],
          defaultValue: 'France',
          editable: true,
          noSpellCheck: true,
          sortItems: true,
          commitOnChange: true,
          font: 'Cour',
          fontSize: 9,
        },
      ],
      [
        'optionlist',
        {
          name: 'Many',
          options: ['a', 'b', 'c'],
          multiSelect: true,
          selected: ['a', 'c'],
          defaultValue: 'a',
          borderStyle: 'beveled',
        },
      ],
      [
        'button',
        {
          name: 'Go',
          highlight: 'push',
          font: 'HeBO',
          display: 'hiddenprint',
          fillColor: '#00ff00',
        },
      ],
      [
        'date',
        { name: 'When', defaultValue: '01/02/2026', alignment: 'right' },
      ],
      ['signature', { name: 'Sign', rotation: 180, required: true }],
    ]);
    const out = await buildForm(blank, f);
    const doc = await PDFDocument.load(out);
    const form = doc.getForm();

    // In the PDF, where Acrobat keeps them
    const look = widgetOf(doc, 'Look');
    expect(look.dict.get(PDFName.of('F'))).toEqual(PDFNumber.of(0));
    expect(look.getAppearanceCharacteristics()?.getRotation()).toBe(90);
    expect(look.getBorderStyle()?.getWidth()).toBe(3);
    const bs = look.dict.lookup(PDFName.of('BS'), PDFDict);
    expect(bs.get(PDFName.of('S'))).toBe(PDFName.of('D'));
    expect(bs.lookup(PDFName.of('D'))).toBeInstanceOf(PDFArray);
    const text = form.getTextField('Look');
    expect(text.acroField.getDefaultAppearance()).toBe('/TiBo 0 Tf 0 0 1 rg');
    expect(text.isPassword()).toBe(true);
    expect(text.isScrollable()).toBe(false);
    expect(text.isSpellChecked()).toBe(false);
    expect(
      text.acroField.dict.lookup(PDFName.of('TU'), PDFString).decodeText()
    ).toBe('A tip');
    expect(form.getTextField('File').isFileSelector()).toBe(true);
    const dr = form.acroForm.dict.lookup(PDFName.of('DR'), PDFDict);
    const fonts = dr.lookup(PDFName.of('Font'), PDFDict);
    expect(
      fonts.lookup(PDFName.of('TiBo'), PDFDict).get(PDFName.of('BaseFont'))
    ).toBe(PDFName.of('Times-Bold'));
    expect(fonts.lookup(PDFName.of('ZaDb'), PDFDict)).toBeDefined();
    const agree = widgetOf(doc, 'Agree');
    expect(agree.getAppearanceCharacteristics()?.getCaptions()?.normal).toBe(
      'H'
    );
    expect(agree.dict.get(PDFName.of('F'))).toEqual(PDFNumber.of(2));
    expect(form.getCheckBox('Agree').acroField.getDefaultAppearance()).toBe(
      '/ZaDb 12 Tf 1 0 0 rg'
    );
    const country = form.getDropdown('Country');
    expect(country.isEditable()).toBe(true);
    expect(country.isSorted()).toBe(true);
    expect(country.isSelectOnClick()).toBe(true);
    expect(country.isSpellChecked()).toBe(false);
    const opt = country.acroField.dict.lookup(PDFName.of('Opt'), PDFArray);
    const first = opt.lookup(0, PDFArray);
    expect(first.lookup(0, PDFHexString).decodeText()).toBe('IN');
    expect(first.lookup(1, PDFHexString).decodeText()).toBe('India');
    // (the value is the export value, as Acrobat keeps it)
    expect(country.getSelected()).toEqual(['FR']);
    const many = form.getOptionList('Many');
    expect(many.isMultiselect()).toBe(true);
    expect(many.getSelected()).toEqual(['a', 'c']);
    const go = widgetOf(doc, 'Go');
    expect(go.dict.get(PDFName.of('H'))).toBe(PDFName.of('P'));
    expect(go.dict.get(PDFName.of('F'))).toEqual(PDFNumber.of(36));
    const sign = form.getSignature('Sign');
    expect(sign.isRequired()).toBe(true);
    expect(
      sign.acroField
        .getWidgets()[0]
        .getAppearanceCharacteristics()
        ?.getRotation()
    ).toBe(180);

    // Read back into the same settings
    const loaded = await loadForm(out, id);
    const by = (name: string) => loaded.fields.filter((x) => x.name === name);
    const l = by('Look')[0];
    expect(l).toMatchObject({
      display: 'noprint',
      rotation: 90,
      borderWidth: 3,
      borderStyle: 'dashed',
      fillColor: '#ffeecc',
      font: 'TiBo',
      autoSize: true,
      textColor: '#0000ff',
      password: true,
      noScroll: true,
      noSpellCheck: true,
      defaultValue: 'secret',
      tooltip: 'A tip',
    });
    // (the same box, though turned and with a thick line)
    expect(l.x).toBeCloseTo(f[0].x, 3);
    expect(l.y).toBeCloseTo(f[0].y, 3);
    expect(l.width).toBeCloseTo(f[0].width, 3);
    expect(l.height).toBeCloseTo(f[0].height, 3);
    expect(by('File')[0]).toMatchObject({
      fileSelect: true,
      borderStyle: 'underline',
    });
    expect(by('Agree')[0]).toMatchObject({
      checkStyle: 'star',
      exportValue: 'Agreed',
      checked: true,
      textColor: '#ff0000',
      display: 'hidden',
    });
    const radios = by('Grp');
    expect(radios.map((r) => r.checkStyle)).toEqual(['square', undefined]);
    expect(radios[1].borderStyle).toBe('inset');
    expect(by('Country')[0]).toMatchObject({
      options: ['India', 'France'],
      optionValues: ['IN', 'FR'],
      defaultValue: 'France',
      editable: true,
      noSpellCheck: true,
      sortItems: true,
      commitOnChange: true,
      font: 'Cour',
      fontSize: 9,
    });
    expect(by('Many')[0]).toMatchObject({
      multiSelect: true,
      selected: ['a', 'c'],
      defaultValue: 'a',
      borderStyle: 'beveled',
    });
    expect(by('Go')[0]).toMatchObject({
      highlight: 'push',
      font: 'HeBO',
      display: 'hiddenprint',
      fillColor: '#00ff00',
    });
    expect(by('When')[0]).toMatchObject({
      type: 'date',
      defaultValue: '01/02/2026',
      alignment: 'right',
    });
    expect(by('Sign')[0]).toMatchObject({ rotation: 180, required: true });

    // Written again from what was read: the same, no growing boxes
    const again = await buildForm(out, loaded.fields, loaded.extracted);
    const re = await loadForm(again, id);
    const l2 = re.fields.find((x) => x.name === 'Look')!;
    expect(l2.width).toBeCloseTo(f[0].width, 3);
    expect(l2.x).toBeCloseTo(f[0].x, 3);
    expect(l2.borderStyle).toBe('dashed');
    expect(re.fields.find((x) => x.name === 'Country')?.optionValues).toEqual([
      'IN',
      'FR',
    ]);
  });

  it('keeps a value a standard font can’t show (drawn by the viewer)', async () => {
    const blank = await blankPdf(612, 792);
    const f = fieldsOf([['text', { name: 'Hindi', defaultValue: 'नमस्ते ₹' }]]);
    const out = await buildForm(blank, f);
    const doc = await PDFDocument.load(out);
    expect(doc.getForm().getTextField('Hindi').getText()).toBe('नमस्ते ₹');
    expect(
      doc.getForm().acroForm.dict.get(PDFName.of('NeedAppearances'))
    ).toBeDefined();
    const loaded = await loadForm(out, id);
    expect(loaded.fields[0].defaultValue).toBe('नमस्ते ₹');
  });

  it('reads another app’s form: its fonts, fill, flags, export values and turned widgets', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    page.setRotation(degrees(90));
    const form = doc.getForm();
    const t = form.createTextField('Name');
    t.addToPage(page, {
      x: 50,
      y: 600,
      width: 120,
      height: 24,
      rotate: degrees(90),
      backgroundColor: undefined,
    });
    t.acroField.setDefaultAppearance('/Arial 0 Tf 0 g');
    const dr = doc.context.obj({
      Font: {
        Arial: doc.context.obj({
          Type: 'Font',
          Subtype: 'TrueType',
          BaseFont: 'Arial-BoldMT',
        }),
      },
    });
    form.acroForm.dict.set(PDFName.of('DR'), dr);
    t.enableMultiline();
    const c = form.createCheckBox('Box');
    c.addToPage(page, { x: 50, y: 500, width: 14, height: 14 });
    c.acroField
      .getWidgets()[0]
      .getOrCreateAppearanceCharacteristics()
      .setCaptions({ normal: '8' });
    const d = form.createDropdown('Pick');
    d.addToPage(page, { x: 50, y: 400, width: 100, height: 20 });
    d.acroField.setOptions([
      { value: PDFString.of('1'), display: PDFString.of('One') },
      { value: PDFString.of('2'), display: PDFString.of('Two') },
    ]);
    d.acroField.dict.set(PDFName.of('V'), PDFString.of('2'));
    const bytes = toBuffer(await doc.save({ updateFieldAppearances: false }));
    const loaded = await loadForm(bytes, id);
    const name = loaded.fields.find((x) => x.name === 'Name')!;
    expect(name).toMatchObject({
      font: 'HeBo',
      autoSize: true,
      rotation: 90,
      multiline: true,
      transparentBackground: true,
    });
    expect(loaded.fields.find((x) => x.name === 'Box')?.checkStyle).toBe(
      'cross'
    );
    expect(loaded.fields.find((x) => x.name === 'Pick')).toMatchObject({
      options: ['One', 'Two'],
      optionValues: ['1', '2'],
      defaultValue: 'Two',
    });
    // Applied untouched: the same again
    const out = await buildForm(bytes, loaded.fields, loaded.extracted);
    const back = await PDFDocument.load(out);
    const f2 = back.getForm();
    expect(f2.getField('Name')).toBeInstanceOf(PDFTextField);
    expect(f2.getTextField('Name').acroField.getDefaultAppearance()).toBe(
      '/HeBo 0 Tf 0 g'
    );
    expect(
      f2
        .getTextField('Name')
        .acroField.getWidgets()[0]
        .getAppearanceCharacteristics()
        ?.getRotation()
    ).toBe(90);
    expect(f2.getField('Box')).toBeInstanceOf(PDFCheckBox);
    expect(f2.getField('Pick')).toBeInstanceOf(PDFDropdown);
    expect(f2.getDropdown('Pick').getSelected()).toEqual(['2']);
    expect(f2.getDropdown('Pick').getOptions()).toEqual(['One', 'Two']);
    void PDFOptionList;
  });
});
