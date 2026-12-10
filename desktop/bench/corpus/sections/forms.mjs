/**
 * forms/: AcroForms of every kind, Acrobat JavaScript formats and
 * calculations, filled/flattened variants, form data files to import, and
 * a form-shaped PDF with no fields.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFLib, SIZES, fontkit, newDoc } from '../lib/common.mjs';
import { htmlToPdf } from '../lib/electron.mjs';
import { doc as htmlDoc } from '../lib/html.mjs';
import { N, S, T, js, xobject } from '../lib/pdfutil.mjs';

const { StandardFonts, rgb, TextAlignment, PDFNumber } = PDFLib;

const box = {
  borderColor: rgb(0.45, 0.5, 0.6),
  borderWidth: 1,
  backgroundColor: rgb(0.95, 0.97, 1),
};

/** A labelled row helper */
function labeller(page, font) {
  return (text, x, y, size = 10) =>
    page.drawText(text, { x, y, size, font, color: rgb(0.15, 0.15, 0.2) });
}

/** Field-level additional actions (format, keystroke, validate, calculate) */
function aa(d, field, actions) {
  const dict = {};
  for (const [k, code] of Object.entries(actions)) dict[k] = js(d, code);
  field.acroField.dict.set(N('AA'), d.context.obj(dict));
}

function tooltip(field, text) {
  field.acroField.dict.set(N('TU'), T(text));
}

/** An unsigned signature field (pdf-lib has no API for one) */
export function addSignatureField(d, page, name, rect, label = 'Sign here') {
  const w = rect[2] - rect[0];
  const h = rect[3] - rect[1];
  const helv = d.context.register(
    d.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' })
  );
  const ap = xobject(
    d,
    [0, 0, w, h],
    `0.95 0.95 1 rg 0 0 ${w} ${h} re f 0.3 0.3 0.6 RG 1 w 0.5 0.5 ${w - 1} ${h - 1} re S BT /H 9 Tf 0.4 0.4 0.6 rg 6 6 Td (${label}) Tj ET`,
    { Font: { H: helv } }
  );
  const ref = d.context.register(
    d.context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: T(name),
      TU: T(label),
      Rect: rect,
      F: 4,
      P: page.ref,
      MK: { BC: [0.3, 0.3, 0.6], BG: [0.95, 0.95, 1] },
      AP: { N: ap },
    })
  );
  page.node.addAnnot(ref);
  const form = d.getForm();
  form.acroForm.addField(ref);
  return ref;
}

/** A checkbox group: one field, several widgets with different export values */
function checkboxGroup(
  d,
  page,
  name,
  options,
  x,
  y,
  font,
  label,
  checked = []
) {
  const zapf = d.context.register(
    d.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'ZapfDingbats' })
  );
  const kids = [];
  const field = d.context.obj({
    FT: 'Btn',
    T: T(name),
    Kids: kids,
    DA: S('/ZaDb 0 Tf 0 g'),
  });
  const fieldRef = d.context.register(field);
  const kidRefs = [];
  options.forEach((opt, i) => {
    const wx = x + i * 110;
    const on = xobject(
      d,
      [0, 0, 14, 14],
      `0.95 0.97 1 rg 0 0 14 14 re f 0.45 0.5 0.6 RG 1 w 0.5 0.5 13 13 re S BT /ZaDb 11 Tf 0 0 0.5 rg 2.3 3 Td (4) Tj ET`,
      { Font: { ZaDb: zapf } }
    );
    const off = xobject(
      d,
      [0, 0, 14, 14],
      '0.95 0.97 1 rg 0 0 14 14 re f 0.45 0.5 0.6 RG 1 w 0.5 0.5 13 13 re S'
    );
    const w = d.context.register(
      d.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        Parent: fieldRef,
        Rect: [wx, y, wx + 14, y + 14],
        F: 4,
        P: page.ref,
        MK: { CA: S('4'), BC: [0.45, 0.5, 0.6], BG: [0.95, 0.97, 1] },
        AS: checked.includes(opt) ? opt : 'Off',
        AP: { N: { [opt]: on, Off: off } },
      })
    );
    kidRefs.push(w);
    page.node.addAnnot(w);
    page.drawText(opt, { x: wx + 19, y: y + 3, size: 10, font });
  });
  kidRefs.forEach((r) => kids.push(r));
  field.set(N('Kids'), d.context.obj(kidRefs));
  if (checked.length === 1) field.set(N('V'), N(checked[0]));
  d.getForm().acroForm.addField(fieldRef);
  if (label) page.drawText(label, { x: x - 150, y: y + 3, size: 10, font });
  return fieldRef;
}

/** Builds the "every field type" form; fill = values to put in */
async function everyField({ fill = false } = {}) {
  const d = await newDoc({
    title: fill ? 'Every field type (filled)' : 'Every field type',
  });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  const form = d.getForm();
  const p1 = d.addPage(SIZES.Letter);
  const L = labeller(p1, font);
  p1.drawText('Every AcroForm field type — page 1: text fields', {
    x: 50,
    y: 750,
    size: 15,
    font: bold,
  });
  let y = 710;
  const text = (name, label, opts = {}, value = '') => {
    L(label, 50, y + 6);
    const f = form.createTextField(name);
    if (opts.multiline) f.enableMultiline();
    if (opts.max) f.setMaxLength(opts.max);
    if (opts.comb) f.enableCombing();
    if (opts.password) f.enablePassword();
    if (opts.readOnly) f.enableReadOnly();
    if (opts.required) f.enableRequired();
    if (opts.noSpell) f.disableSpellChecking();
    if (opts.noScroll) f.disableScrolling();
    if (opts.align) f.setAlignment(opts.align);
    if (opts.initial) f.setText(opts.initial);
    if (fill && value) f.setText(value);
    f.addToPage(p1, {
      x: 220,
      y,
      width: opts.width || 300,
      height: opts.height || 20,
      font,
      ...box,
    });
    if (opts.size != null) f.setFontSize(opts.size);
    if (opts.tip) tooltip(f, opts.tip);
    if (opts.hidden)
      f.acroField.getWidgets()[0].dict.set(N('F'), PDFNumber.of(2));
    y -= (opts.height || 20) + 14;
    return f;
  };
  text(
    'applicant.name.first',
    'First name (hierarchical name)',
    { tip: 'Given name' },
    'Priya'
  );
  text(
    'applicant.name.last',
    'Last name (hierarchical name)',
    { tip: 'Family name', required: true },
    'Raman'
  );
  text(
    'address',
    'Address (multiline)',
    { multiline: true, height: 54, tip: 'Street, city, ZIP' },
    '2071 Juniper Court\nLakewood, CO 80226'
  );
  text(
    'zip',
    'ZIP (comb, 5 cells)',
    { max: 5, comb: true, width: 110 },
    '80226'
  );
  text(
    'member_id',
    'Member ID (max 10 chars)',
    { max: 10, width: 160 },
    'M-00412377'
  );
  text('pin', 'Password field', { password: true, width: 160 }, 'secret12');
  text('reference', 'Read-only (pre-filled)', {
    readOnly: true,
    initial: 'REF-2026-0042',
  });
  text(
    'amount_right',
    'Right-aligned',
    { align: TextAlignment.Right, width: 160 },
    '1,250.00'
  );
  text(
    'centred',
    'Centred, auto font size',
    { align: TextAlignment.Center, size: 0, width: 200 },
    'Auto-sized text'
  );
  text(
    'no_scroll',
    'No scrolling, no spell-check',
    { noScroll: true, noSpell: true, width: 160 },
    'Fixed'
  );
  text('hidden_field', 'Hidden field (widget /F 2) ->', {
    hidden: true,
    initial: 'hidden value',
  });
  text(
    'comments',
    'Long multiline comments',
    { multiline: true, height: 110 },
    'Line one of the comments.\nLine two goes here.\nLine three.'
  );

  const p2 = d.addPage(SIZES.Letter);
  const L2 = labeller(p2, font);
  p2.drawText('Page 2: buttons, choices and signatures', {
    x: 50,
    y: 750,
    size: 15,
    font: bold,
  });
  y = 710;
  L2('Single checkbox (export "Yes")', 50, y + 3);
  const agree = form.createCheckBox('agree_terms');
  agree.addToPage(p2, { x: 220, y, width: 14, height: 14, ...box });
  if (fill) agree.check();
  p2.drawText('I agree to the terms', { x: 240, y: y + 3, size: 10, font });
  y -= 34;
  checkboxGroup(
    d,
    p2,
    'interests',
    ['Sports', 'Music', 'Travel'],
    220,
    y,
    font,
    'Checkbox group, same name,',
    fill ? ['Music'] : []
  );
  L2('different export values', 50, y - 9);
  y -= 40;
  L2('Radio group (payment)', 50, y + 3);
  const pay = form.createRadioGroup('payment');
  ['Card', 'Bank', 'Cash'].forEach((o, i) => {
    pay.addOptionToPage(o, p2, {
      x: 220 + i * 110,
      y,
      width: 14,
      height: 14,
      ...box,
    });
    p2.drawText(o, { x: 239 + i * 110, y: y + 3, size: 10, font });
  });
  if (fill) pay.select('Bank');
  y -= 34;
  L2('Radios in unison (two "M")', 50, y + 3);
  const size = form.createRadioGroup('size');
  ['S', 'M', 'L', 'M'].forEach((o, i) => {
    size.addOptionToPage(o, p2, {
      x: 220 + i * 70,
      y,
      width: 14,
      height: 14,
      ...box,
    });
    p2.drawText(o, { x: 239 + i * 70, y: y + 3, size: 10, font });
  });
  size.acroField.setFlagTo(1 << 25, true); // RadiosInUnison
  if (fill) size.select('M');
  y -= 40;
  L2('Dropdown with export values', 50, y + 6);
  const country = form.createDropdown('country');
  const countries = [
    ['US', 'United States'],
    ['IN', 'India'],
    ['GB', 'United Kingdom'],
    ['DE', 'Germany'],
    ['FR', 'France'],
    ['JP', 'Japan'],
    ['BR', 'Brazil'],
    ['AU', 'Australia'],
    ['CA', 'Canada'],
    ['ZA', 'South Africa'],
  ];
  country.addOptions(countries.map((c) => c[1]));
  country.addToPage(p2, { x: 220, y, width: 200, height: 20, font, ...box });
  country.acroField.dict.set(
    N('Opt'),
    d.context.obj(countries.map(([e, v]) => d.context.obj([S(e), T(v)])))
  );
  if (fill) country.acroField.dict.set(N('V'), S('IN'));
  tooltip(country, 'Exports the two-letter code');
  y -= 36;
  L2('Editable combo box', 50, y + 6);
  const city = form.createDropdown('city');
  city.addOptions(['Springfield', 'Riverton', 'Fairview', 'Lakewood', 'Salem']);
  city.enableEditing();
  city.addToPage(p2, { x: 220, y, width: 200, height: 20, font, ...box });
  if (fill) city.select('Type-your-own Town', true);
  y -= 36;
  L2('Sorted dropdown, commit on select', 50, y + 6);
  const dept = form.createDropdown('department');
  dept.addOptions(['Sales', 'Engineering', 'Finance', 'Support', 'Legal']);
  dept.enableSorting();
  dept.addToPage(p2, { x: 220, y, width: 200, height: 20, font, ...box });
  dept.acroField.setFlagTo(1 << 26, true); // CommitOnSelChange
  if (fill) dept.select('Finance');
  y -= 100;
  L2('List box (multi-select)', 50, y + 70);
  const skills = form.createOptionList('skills');
  skills.addOptions([
    'Excel',
    'SQL',
    'Python',
    'Negotiation',
    'Spanish',
    'Forklift licence',
    'First aid',
  ]);
  skills.enableMultiselect();
  skills.addToPage(p2, { x: 220, y, width: 200, height: 84, font, ...box });
  if (fill) skills.select(['SQL', 'Python', 'Spanish']);
  y -= 40;
  const btn = (name, label, x, action) => {
    const b = form.createButton(name);
    b.addToPage(label, p2, {
      x,
      y,
      width: 100,
      height: 24,
      font,
      borderColor: rgb(0.3, 0.3, 0.5),
      borderWidth: 1,
      backgroundColor: rgb(0.85, 0.88, 0.95),
    });
    b.acroField.getWidgets()[0].dict.set(N('A'), action);
  };
  L2('Push buttons', 50, y + 8);
  btn('btn_reset', 'Reset form', 150, d.context.obj({ S: 'ResetForm' }));
  btn(
    'btn_submit',
    'Submit',
    255,
    d.context.obj({
      S: 'SubmitForm',
      F: d.context.obj({ FS: 'URL', F: S('https://example.com/submit') }),
      Flags: 4,
    })
  );
  btn('btn_print', 'Print', 360, js(d, 'this.print();'));
  btn(
    'btn_hello',
    'Say hello',
    465,
    js(d, 'app.alert("Hello from a push button");')
  );
  y -= 34;
  btn(
    'btn_url',
    'Open website',
    150,
    d.context.obj({ S: 'URI', URI: S('https://example.com/forms-help') })
  );
  btn(
    'btn_show',
    'Show/hide',
    255,
    js(
      d,
      'var f = this.getField("hidden_field"); f.display = f.display == display.hidden ? display.visible : display.hidden;'
    )
  );
  y -= 60;
  L2('Signature field (unsigned)', 50, y + 20);
  addSignatureField(
    d,
    p2,
    'signature_applicant',
    [220, y, 440, y + 46],
    'Applicant signature'
  );
  L2('Date', 460, y + 20);
  const sigDate = form.createTextField('signature_date');
  sigDate.addToPage(p2, {
    x: 490,
    y: y + 12,
    width: 80,
    height: 20,
    font,
    ...box,
  });
  aa(d, sigDate, {
    F: 'AFDate_FormatEx("mm/dd/yyyy");',
    K: 'AFDate_KeystrokeEx("mm/dd/yyyy");',
  });
  if (fill) sigDate.setText('01/05/2026');
  form.updateFieldAppearances(font);
  return d;
}

export async function build(c) {
  const fieldCount = 26;
  {
    const d = await everyField();
    c.write(
      'forms/all-field-types.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Two pages, every AcroForm field type and flag: text (hierarchical names, multiline, comb, max length, password, read-only, required, alignment, auto size, no-scroll, hidden), checkbox, checkbox group with different export values, radio group, radios in unison, dropdown with export values, editable combo, sorted dropdown, multi-select list box, six push buttons (reset, submit, print, JS alert, URL, show/hide), an unsigned signature field, a date field with a format script, tooltips.',
        tools: [
          'fill form',
          'form field detection/listing',
          'edit form fields',
          'flatten',
          'reset form',
          'export/import form data',
          'tab through fields',
          'sign the signature field',
          'form JavaScript',
        ],
        expect: { pages: 2, fields: fieldCount, js: true },
      }
    );
  }
  {
    const d = await everyField({ fill: true });
    c.write(
      'forms/all-field-types-filled.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'The same form with every field filled in (text, checks, radio choices, dropdown export value IN, edited combo text, three list selections, date).',
        tools: [
          'flatten',
          'export form data (FDF/XFDF/XML/TXT)',
          'reset form',
          'print',
          'compare with the empty form',
        ],
        expect: { pages: 2, fields: fieldCount },
      }
    );
    const flat = await everyField({ fill: true });
    flat.getForm().flatten();
    c.write(
      'forms/all-field-types-flattened.pdf',
      await flat.save({ useObjectStreams: false }),
      {
        desc: 'The filled form flattened by pdf-lib: the values are page content now and there are no fields (except the signature field pdf-lib cannot flatten).',
        tools: [
          'form detection (should find nothing to fill)',
          'edit text',
          'compare with the filled form',
          'OCR/copy',
        ],
        expect: { pages: 2, textIncludes: ['Priya'] },
      }
    );
  }

  // Data files for import
  {
    const values = {
      'applicant.name.first': 'Jordan',
      'applicant.name.last': 'Okafor',
      address: '88 Old Mill Road, Suite 300\nRiverton, WY 82501',
      zip: '82501',
      member_id: 'M-99887766',
      agree_terms: 'Yes',
      interests: 'Travel',
      payment: 'Card',
      country: 'GB',
      city: 'Riverton',
      skills: ['Excel', 'First aid'],
      signature_date: '02/14/2026',
      comments: 'Imported from a data file.',
    };
    const names = new Set(['agree_terms', 'interests', 'payment']);
    const esc = (s) => s.replace(/[()\\]/g, '\\$&').replace(/\n/g, '\\r');
    const fdfFields = Object.entries(values)
      .map(
        ([k, v]) =>
          `<< /T (${k}) /V ${Array.isArray(v) ? `[${v.map((x) => `(${esc(x)})`).join(' ')}]` : names.has(k) ? `/${v}` : `(${esc(v)})`} >>`
      )
      .join('\n');
    const fdf = `%FDF-1.2\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<< /FDF << /Fields [\n${fdfFields}\n] /F (all-field-types.pdf) >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`;
    writeFileSync(
      c.path('forms/all-field-types-data.fdf'),
      Buffer.from(fdf, 'latin1')
    );
    const xe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const nest = {};
    for (const [k, v] of Object.entries(values)) {
      const parts = k.split('.');
      let o = nest;
      parts.slice(0, -1).forEach((p) => (o = o[p] ||= {}));
      o[parts.at(-1)] = v;
    }
    const xfdfField = (name, v) =>
      typeof v === 'object' && !Array.isArray(v)
        ? `<field name="${name}">${Object.entries(v)
            .map(([k, x]) => xfdfField(k, x))
            .join('')}</field>`
        : `<field name="${name}">${(Array.isArray(v) ? v : [v]).map((x) => `<value>${xe(x)}</value>`).join('')}</field>`;
    const xfdf = `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n<f href="all-field-types.pdf"/>\n<fields>\n${Object.entries(
      nest
    )
      .map(([k, v]) => xfdfField(k, v))
      .join('\n')}\n</fields>\n</xfdf>\n`;
    writeFileSync(c.path('forms/all-field-types-data.xfdf'), xfdf);
    const xmlField = (name, v) =>
      typeof v === 'object' && !Array.isArray(v)
        ? `<${name}>${Object.entries(v)
            .map(([k, x]) => xmlField(k, x))
            .join('')}</${name}>`
        : (Array.isArray(v) ? v : [v])
            .map((x) => `<${name}>${xe(x)}</${name}>`)
            .join('');
    writeFileSync(
      c.path('forms/all-field-types-data.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>\n<fields xmlns:xfdf="http://ns.adobe.com/xfdf-transition/">\n${Object.entries(
        nest
      )
        .map(([k, v]) => xmlField(k, v))
        .join('\n')}\n</fields>\n`
    );
    const flatVals = Object.fromEntries(
      Object.entries(values).filter(([, v]) => !Array.isArray(v))
    );
    writeFileSync(
      c.path('forms/all-field-types-data.txt'),
      `${Object.keys(flatVals).join('\t')}\n${Object.values(flatVals)
        .map((v) => v.replace(/\n/g, ' '))
        .join('\t')}\n`
    );
    const meta = (fmt) => ({
      desc: `Form data (${fmt}) for all-field-types.pdf: Jordan Okafor, Travel, Card, GB, two list choices, a date.`,
      tools: ['import form data', 'merge data files'],
    });
    c.add('forms/all-field-types-data.fdf', meta('FDF'));
    c.add('forms/all-field-types-data.xfdf', meta('XFDF'));
    c.add('forms/all-field-types-data.xml', meta('Acrobat XML'));
    c.add('forms/all-field-types-data.txt', meta('tab-delimited text'));
  }

  // Calculations and formats
  {
    const d = await newDoc({ title: 'Order form with calculations' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const form = d.getForm();
    const page = d.addPage(SIZES.Letter);
    const L = labeller(page, font);
    page.drawText('Order form — Acrobat formats, validation and calculations', {
      x: 50,
      y: 750,
      size: 15,
      font: bold,
    });
    const tf = (name, x, y, w, opts = {}) => {
      const f = form.createTextField(name);
      f.addToPage(page, { x, y, width: w, height: 20, font, ...box });
      if (opts.align) f.setAlignment(opts.align);
      if (opts.readOnly) f.enableReadOnly();
      if (opts.aa) aa(d, f, opts.aa);
      if (opts.tip) tooltip(f, opts.tip);
      return f;
    };
    const num2 = {
      F: 'AFNumber_Format(2, 0, 0, 0, "$", true);',
      K: 'AFNumber_Keystroke(2, 0, 0, 0, "$", true);',
    };
    let y = 700;
    L('Order date (mm/dd/yyyy)', 50, y + 6);
    tf('order_date', 220, y, 120, {
      aa: {
        F: 'AFDate_FormatEx("mm/dd/yyyy");',
        K: 'AFDate_KeystrokeEx("mm/dd/yyyy");',
      },
      tip: 'Type a date like 1/5/2026',
    });
    L('Delivery (d mmm yyyy)', 360, y + 6);
    tf('delivery_date', 470, y, 100, {
      aa: {
        F: 'AFDate_FormatEx("d mmm yyyy");',
        K: 'AFDate_KeystrokeEx("d mmm yyyy");',
      },
    });
    y -= 32;
    L('Phone (AFSpecial 2)', 50, y + 6);
    tf('phone', 220, y, 120, {
      aa: { F: 'AFSpecial_Format(2);', K: 'AFSpecial_Keystroke(2);' },
    });
    L('ZIP+4 (AFSpecial 1)', 360, y + 6);
    tf('zip4', 470, y, 100, {
      aa: { F: 'AFSpecial_Format(1);', K: 'AFSpecial_Keystroke(1);' },
    });
    y -= 32;
    L('SSN (AFSpecial 3)', 50, y + 6);
    tf('ssn', 220, y, 120, {
      aa: { F: 'AFSpecial_Format(3);', K: 'AFSpecial_Keystroke(3);' },
    });
    L('Age 18-120 (range)', 360, y + 6);
    tf('age', 470, y, 100, {
      aa: {
        F: 'AFNumber_Format(0, 0, 0, 0, "", true);',
        K: 'AFNumber_Keystroke(0, 0, 0, 0, "", true);',
        V: 'AFRange_Validate(true, 18, true, 120);',
      },
    });
    y -= 32;
    L('Email (custom validate)', 50, y + 6);
    tf('email', 220, y, 200, {
      aa: {
        V: 'if (event.value && !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(event.value)) { app.alert("Please enter a valid email address."); event.rc = false; }',
      },
    });
    L('Discount %', 440, y + 6);
    tf('discount', 500, y, 70, {
      aa: { F: 'AFPercent_Format(1, 0);', K: 'AFPercent_Keystroke(1, 0);' },
    });
    y -= 50;
    ['Item', 'Qty', 'Unit price', 'Line total'].forEach((h, i) =>
      page.drawText(h, { x: [50, 270, 350, 460][i], y, size: 10, font: bold })
    );
    y -= 26;
    const order = [];
    for (let i = 1; i <= 4; i++) {
      tf(`item${i}`, 50, y, 210);
      tf(`qty${i}`, 270, y, 70, {
        align: TextAlignment.Right,
        aa: {
          F: 'AFNumber_Format(0, 0, 0, 0, "", true);',
          K: 'AFNumber_Keystroke(0, 0, 0, 0, "", true);',
        },
      });
      tf(`price${i}`, 350, y, 100, { align: TextAlignment.Right, aa: num2 });
      const line = tf(`line${i}`, 460, y, 110, {
        align: TextAlignment.Right,
        readOnly: true,
        aa: {
          ...num2,
          C: `event.value = this.getField("qty${i}").value * this.getField("price${i}").value;`,
        },
      });
      order.push(line);
      y -= 28;
    }
    y -= 6;
    const right = (name, label, calc, fmt = num2) => {
      L(label, 340, y + 6);
      const f = tf(name, 460, y, 110, {
        align: TextAlignment.Right,
        readOnly: true,
        aa: { ...fmt, C: calc },
      });
      order.push(f);
      y -= 28;
    };
    right(
      'subtotal',
      'Subtotal (AFSimple_Calculate SUM)',
      'AFSimple_Calculate("SUM", new Array("line1", "line2", "line3", "line4"));'
    );
    right(
      'discount_amt',
      'Discount',
      'event.value = this.getField("subtotal").value * (this.getField("discount").value || 0);'
    );
    right(
      'tax',
      'Tax 8.25%',
      'event.value = (this.getField("subtotal").value - this.getField("discount_amt").value) * 0.0825;'
    );
    right(
      'grand_total',
      'Grand total',
      'AFSimple_Calculate("SUM", new Array("subtotal", "tax")) ; event.value = event.value - this.getField("discount_amt").value;'
    );
    right(
      'item_count',
      'Items (AFSimple_Calculate SUM of qty)',
      'AFSimple_Calculate("SUM", new Array("qty1", "qty2", "qty3", "qty4"));',
      { F: 'AFNumber_Format(0, 0, 0, 0, "", true);' }
    );
    form.acroForm.dict.set(N('CO'), d.context.obj(order.map((f) => f.ref)));
    form.acroForm.dict.set(N('NeedAppearances'), PDFLib.PDFBool.True);
    d.catalog.set(
      N('Names'),
      d.context.obj({
        JavaScript: d.context.obj({
          Names: [
            S('init'),
            d.context.register(
              js(
                d,
                'function corpusTotal() { return this.getField("grand_total").value; }'
              )
            ),
          ],
        }),
      })
    );
    form.updateFieldAppearances(font);
    c.write(
      'forms/calculations-formats-validation.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Order form with Acrobat JavaScript: AFDate_FormatEx (two patterns), AFSpecial_Format (phone, ZIP+4, SSN), AFNumber_Format currency, AFPercent_Format, AFRange_Validate, a custom regex validate script, per-line calculated totals, AFSimple_Calculate SUM subtotal and count, custom tax/discount/grand-total scripts, a set calculation order (/CO) and a document-level script.',
        tools: [
          'fill form (formatting as you type)',
          'calculated fields',
          'field calculation order',
          'form JavaScript support',
          'flatten (calculated values)',
          'export form data',
        ],
        expect: { pages: 1, fields: 29, js: true },
      }
    );
  }

  // Multi-page application with a field repeated on two pages
  {
    const d = await newDoc({ title: 'Rental application (3 pages)' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const form = d.getForm();
    const shared = form.createTextField('applicant_full_name');
    const sections = [
      [
        'Section A — Applicant',
        [
          'Date of birth',
          'Phone',
          'Email',
          'Current address',
          'City',
          'State',
          'ZIP',
          'Years at address',
        ],
      ],
      [
        'Section B — Employment',
        [
          'Employer',
          'Job title',
          'Employer phone',
          'Monthly income',
          'Start date',
          'Supervisor',
          'Previous employer',
          'Years employed',
        ],
      ],
      [
        'Section C — References and consent',
        [
          'Reference 1 name',
          'Reference 1 phone',
          'Reference 2 name',
          'Reference 2 phone',
          'Emergency contact',
          'Emergency phone',
        ],
      ],
    ];
    sections.forEach(([title, fields], pi) => {
      const page = d.addPage(SIZES.Letter);
      page.drawText(`Rental application — page ${pi + 1} of 3`, {
        x: 50,
        y: 750,
        size: 15,
        font: bold,
      });
      page.drawText(title, { x: 50, y: 720, size: 12, font: bold });
      let y = 680;
      page.drawText('Applicant full name (same field on pages 1 and 3)', {
        x: 50,
        y: y + 6,
        size: 10,
        font,
      });
      if (pi !== 1)
        shared.addToPage(page, {
          x: 300,
          y,
          width: 260,
          height: 20,
          font,
          ...box,
        });
      y -= 34;
      fields.forEach((f, i) => {
        const name = `${['a', 'b', 'c'][pi]}_${f.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
        page.drawText(f, { x: 50, y: y + 6, size: 10, font });
        const t = form.createTextField(name);
        t.addToPage(page, { x: 300, y, width: 260, height: 20, font, ...box });
        if (/date/i.test(f))
          aa(d, t, {
            F: 'AFDate_FormatEx("mm/dd/yyyy");',
            K: 'AFDate_KeystrokeEx("mm/dd/yyyy");',
          });
        if (/income/i.test(f))
          aa(d, t, {
            F: 'AFNumber_Format(2, 0, 0, 0, "$", true);',
            K: 'AFNumber_Keystroke(2, 0, 0, 0, "$", true);',
          });
        y -= 34 + (i === 3 ? 6 : 0);
      });
      if (pi === 2) {
        const cb = form.createCheckBox('consent_credit_check');
        cb.addToPage(page, { x: 50, y: y - 4, width: 14, height: 14, ...box });
        page.drawText('I consent to a credit check.', {
          x: 70,
          y: y - 1,
          size: 10,
          font,
        });
        addSignatureField(d, page, 'applicant_signature', [
          50,
          y - 90,
          300,
          y - 40,
        ]);
        addSignatureField(
          d,
          page,
          'landlord_signature',
          [320, y - 90, 560, y - 40],
          'Landlord signature'
        );
      }
    });
    form.updateFieldAppearances(font);
    c.write(
      'forms/multi-page-application.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Three-page rental application: 22 text fields across pages, one field ("applicant_full_name") with widgets on pages 1 and 3 so typing in one fills both, a consent checkbox, two unsigned signature fields, date and currency formats.',
        tools: [
          'fill form across pages',
          'tab order across pages',
          'split (fields on split pages)',
          'merge two forms (field name clashes)',
          'flatten',
          'sign',
        ],
        expect: { pages: 3, fields: 26 },
      }
    );
  }

  // Tab order
  {
    const d = await newDoc({ title: 'Tab order' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const form = d.getForm();
    const orders = [
      ['C', 'column order (down each column, then across)'],
      ['R', 'row order (across each row, then down)'],
      ['S', 'structure order (falls back to /Annots order here)'],
    ];
    orders.forEach(([tabs, label], pi) => {
      const page = d.addPage(SIZES.Letter);
      page.node.set(N('Tabs'), N(tabs));
      page.drawText(`Page ${pi + 1}: /Tabs /${tabs} — ${label}`, {
        x: 50,
        y: 750,
        size: 13,
        font: bold,
      });
      page.drawText(
        'Each field is labelled with the position it should get in that order. /Annots lists them in a scrambled order.',
        { x: 50, y: 730, size: 9, font }
      );
      const cells = [];
      for (let col = 0; col < 2; col++)
        for (let row = 0; row < 4; row++) cells.push({ col, row });
      const scrambled = [5, 2, 7, 0, 3, 6, 1, 4].map((i) => cells[i]);
      scrambled.forEach(({ col, row }) => {
        const nth =
          tabs === 'C'
            ? col * 4 + row + 1
            : tabs === 'R'
              ? row * 2 + col + 1
              : scrambled.findIndex((c2) => c2.col === col && c2.row === row) +
                1;
        const f = form.createTextField(`p${pi + 1}_r${row + 1}c${col + 1}`);
        const x = 80 + col * 260;
        const yy = 660 - row * 60;
        page.drawText(`#${nth}`, {
          x: x - 28,
          y: yy + 6,
          size: 11,
          font: bold,
          color: rgb(0.8, 0.2, 0.2),
        });
        f.addToPage(page, { x, y: yy, width: 200, height: 22, font, ...box });
        f.setText(`row ${row + 1}, column ${col + 1}`);
      });
    });
    form.updateFieldAppearances(font);
    c.write('forms/tab-order.pdf', await d.save({ useObjectStreams: false }), {
      desc: 'Three pages of eight fields in a 2x4 grid with /Tabs set to /C (column), /R (row) and /S (structure); /Annots is deliberately scrambled and each field shows the position it should take.',
      tools: [
        'Tab key navigation',
        'set tab order in form editor',
        'accessibility',
      ],
      expect: { pages: 3, fields: 24 },
    });
  }

  // Unicode field values
  {
    const d = await newDoc({ title: 'Unicode field values' });
    d.registerFontkit(fontkit);
    const arial = await d.embedFont(
      readFileSync('C:/Windows/Fonts/arial.ttf'),
      { subset: true }
    );
    const malgun = await d.embedFont(
      readFileSync('C:/Windows/Fonts/malgun.ttf'),
      { subset: true }
    );
    const helv = await d.embedFont(StandardFonts.Helvetica);
    const form = d.getForm();
    const page = d.addPage(SIZES.Letter);
    page.drawText(
      'Form fields holding non-ASCII values (embedded fonts in the appearances)',
      { x: 50, y: 750, size: 12, font: helv }
    );
    const vals = [
      ['name_fr', 'French', 'Chloé Fontaine-Lefèvre', arial],
      ['name_de', 'German', 'Jürgen Groß, Straße 5', arial],
      ['name_pl', 'Polish', 'Łukasz Żółkiewski', arial],
      ['name_tr', 'Turkish', 'Şule Yıldırım, İzmir', arial],
      ['name_el', 'Greek', 'Αθηνά Παπαδοπούλου', arial],
      ['name_ru', 'Russian', 'Пётр Иванов', arial],
      ['name_ko', 'Korean', '김민준 · 서울특별시', malgun],
      ['symbols', 'Symbols', '€1.250,00 · ½ · ± · ™ · “quotes”', arial],
    ];
    vals.forEach(([name, label, value, font], i) => {
      const y = 700 - i * 40;
      page.drawText(label, { x: 50, y: y + 6, size: 11, font: helv });
      const f = form.createTextField(name);
      f.setText(value);
      f.addToPage(page, { x: 160, y, width: 380, height: 24, font, ...box });
      f.updateAppearances(font);
    });
    const empty = form.createTextField('type_hindi_here');
    page.drawText('Empty (type Hindi/Arabic/Japanese)', {
      x: 50,
      y: 700 - 8 * 40 + 6,
      size: 9,
      font: helv,
    });
    empty.addToPage(page, {
      x: 220,
      y: 700 - 8 * 40,
      width: 320,
      height: 24,
      font: arial,
      ...box,
    });
    c.write(
      'forms/unicode-field-values.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Text fields pre-filled with French, German, Polish, Turkish, Greek, Russian, Korean and symbols (appearances drawn with subset-embedded Arial / Malgun Gothic, so new characters typed in may need another font), plus an empty field for typing complex scripts.',
        tools: [
          'fill form (Unicode)',
          'flatten (glyphs survive?)',
          'export/import form data (encoding)',
          'edit field values',
        ],
        expect: { pages: 1, fields: 9 },
      }
    );
  }

  // A form-shaped PDF with no fields
  {
    const line = (label, w = '100%') =>
      `<div style="display:flex;align-items:flex-end;margin:10pt 0;width:${w}"><span style="white-space:nowrap;margin-right:6pt">${label}</span><span style="flex:1;border-bottom:0.8pt solid #000;height:14pt"></span></div>`;
    const cb = (label) =>
      `<span style="display:inline-block;margin-right:18pt"><span style="display:inline-block;width:10pt;height:10pt;border:0.8pt solid #000;vertical-align:-1pt;margin-right:4pt"></span>${label}</span>`;
    const body = `<h1 style="text-align:center">New Patient Registration</h1><p style="text-align:center" class="muted">Copperleaf Health Partners · Please print clearly</p>
      <h3>1. Patient information</h3><div style="display:flex;gap:16pt">${line('Last name')}${line('First name')}${line('M.I.', '20%')}</div>
      ${line('Date of birth: ____ / ____ / ________', '60%')}<div>Sex: ${cb('Female')}${cb('Male')}${cb('Other')}${cb('Prefer not to say')}</div>
      ${line('Street address')}<div style="display:flex;gap:16pt">${line('City')}${line('State', '30%')}${line('ZIP', '30%')}</div>
      <div style="display:flex;gap:16pt">${line('Phone (')}${line('Email')}</div>
      <h3>2. Insurance</h3><div>${cb('I have insurance')}${cb('Self-pay')}</div><div style="display:flex;gap:16pt">${line('Provider')}${line('Member ID')}</div>${line('Group number', '50%')}
      <h3>3. Medical history (check all that apply)</h3><div style="columns:3">${['Asthma', 'Diabetes', 'Heart disease', 'High blood pressure', 'Allergies', 'Arthritis', 'Migraine', 'Thyroid', 'None of these'].map((x) => `<div style="margin:4pt 0">${cb(x)}</div>`).join('')}</div>
      <h3>4. Current medications</h3><table><thead><tr><th>Medication</th><th>Dose</th><th>How often</th></tr></thead><tbody>${'<tr><td style="height:18pt"></td><td></td><td></td></tr>'.repeat(4)}</tbody></table>
      <h3>5. Emergency contact</h3><div style="display:flex;gap:16pt">${line('Name')}${line('Relationship', '40%')}${line('Phone')}</div>
      <h3>6. Consent</h3><p class="small">I confirm the information above is correct. Initials: ________</p>
      <div style="display:flex;gap:30pt;margin-top:16pt">${line('Signature')}${line('Date', '40%')}</div>
      <p class="small muted">Comb boxes for an ID number: ${'<span style="display:inline-block;width:14pt;height:16pt;border:0.8pt solid #000;margin-right:-0.8pt"></span>'.repeat(9)}</p>`;
    const bytes = await htmlToPdf(
      htmlDoc(body, { title: 'New Patient Registration (no fields)' }),
      { meta: { title: 'New Patient Registration (flat, no fields)' } }
    );
    c.write('forms/no-fields-blank-form.pdf', bytes, {
      desc: 'Looks like a form but has no fields: labelled underlines, "____ / ____ / ________" dates, empty checkboxes, an empty table, signature/date lines and comb boxes. For automatic field detection and manual form building.',
      tools: [
        'detect form fields / make fillable',
        'add text field / checkbox',
        'fill & sign (typewriter)',
        'add signature field',
      ],
      expect: { pages: null, fields: 0 },
    });
  }
}
