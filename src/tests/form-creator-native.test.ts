/** Prepare a form (src/acro/tools/custom/form-creator*.ts): fields written
 *  by buildForm read back by loadForm, unchanged */
import { describe, it, expect } from 'vitest';
import { PDFDocument, rgb } from 'pdf-lib';
import { buildForm, blankPdf } from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import {
  newField,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';

let n = 0;
const id = () => `t${++n}`;

describe('form-creator native round trip', () => {
  it('writes and reads every type', async () => {
    const blank = await blankPdf(612, 792);
    const f: PrepField[] = [];
    const add = (type: PrepField['type'], extra: Partial<PrepField> = {}) => {
      const x = newField(id(), type, f.length + 1, 0, 50, 40 + f.length * 50);
      Object.assign(x, extra);
      f.push(x);
      return x;
    };
    add('text', {
      defaultValue: 'Hello',
      fontSize: 18,
      textColor: '#ff0000',
      borderColor: '#00ff00',
      alignment: 'center',
    });
    add('checkbox', { checked: true });
    add('radio', { name: 'Grp', exportValue: 'A' });
    add('radio', { name: 'Grp', exportValue: 'B', checked: true, x: 120 });
    add('dropdown', { defaultValue: '' });
    add('optionlist', { options: ['a, b', 'c'], defaultValue: 'c' });
    add('button', { action: 'url', actionUrl: 'example.com' });
    add('button', { action: 'print', name: 'PrintBtn' });
    add('signature');
    add('date', { dateFormat: 'dd/mm/yyyy' });
    add('image', { label: 'Pick one', transparentBackground: true });
    add('text', { name: 'NoBorder', hideBorder: true });
    const out = await buildForm(blank, f);
    const doc = await PDFDocument.load(out);
    expect(doc.getTitle()).toBeUndefined();
    const loaded = await loadForm(out, id);
    const by = (name: string) => loaded.fields.filter((x) => x.name === name);
    const t = by('Text_1')[0];
    expect(t.type).toBe('text');
    expect(t.defaultValue).toBe('Hello');
    expect(t.fontSize).toBe(18);
    expect(t.textColor).toBe('#ff0000');
    expect(t.borderColor).toBe('#00ff00');
    expect(t.alignment).toBe('center');
    expect(t.width).toBeCloseTo(f[0].width, 3);
    expect(t.x).toBeCloseTo(50, 3);
    expect(t.y).toBeCloseTo(40, 3);
    expect(by('Checkbox_2')[0].checked).toBe(true);
    const radios = by('Grp');
    expect(radios.map((r) => r.exportValue)).toEqual(['A', 'B']);
    expect(radios.map((r) => r.checked)).toEqual([false, true]);
    expect(by('Dropdown_5')[0].defaultValue).toBe('');
    expect(by('Optionlist_6')[0].options).toEqual(['a, b', 'c']);
    expect(by('Optionlist_6')[0].defaultValue).toBe('c');
    // (BentoPDF's button actions, read as the Mouse Up actions they are)
    const btn = by('Button_7')[0];
    expect(btn.actions?.U?.map((a) => [a.kind, 'url' in a && a.url])).toEqual([
      ['uri', 'https://example.com'],
    ]);
    expect(
      by('PrintBtn')[0].actions?.U?.map((a) => [a.kind, 'name' in a && a.name])
    ).toEqual([['named', 'Print']]);
    expect(by('Signature_9')[0].type).toBe('signature');
    const date = by('Date_10')[0];
    expect(date.type).toBe('date');
    expect(date.dateFormat).toBe('dd/mm/yyyy');
    const img = by('Image_11')[0];
    expect(img.type).toBe('image');
    expect(img.label).toBe('Pick one');
    expect(img.transparentBackground).toBe(true);
    expect(by('NoBorder')[0].hideBorder).toBe(true);
    expect(t.hideBorder).toBe(false);
    expect(loaded.fields.length).toBe(f.length);

    // Written again from what was read: the same
    const again = await buildForm(out, loaded.fields, loaded.extracted);
    const re = await loadForm(again, id);
    expect(re.fields.length).toBe(f.length);
    expect(re.fields.find((x) => x.name === 'Date_10')?.dateFormat).toBe(
      'dd/mm/yyyy'
    );
    // (the same size each time it's written: no growing borders)
    const t2 = re.fields.find((x) => x.name === 'Text_1')!;
    expect(t2.width).toBeCloseTo(f[0].width, 3);
    expect(t2.x).toBeCloseTo(50, 3);
    // (BentoPDF's signature field, which pdf-lib can't remove, replaced)
    expect(re.fields.filter((x) => x.name === 'Signature_9').length).toBe(1);
  });

  it('keeps every widget of a field, and its export value', async () => {
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([600, 800]);
    const p2 = doc.addPage([600, 800]);
    const form = doc.getForm();
    const tf = form.createTextField('Shared');
    tf.addToPage(p1, { x: 10, y: 700, width: 100, height: 20 });
    tf.addToPage(p2, {
      x: 20,
      y: 600,
      width: 120,
      height: 30,
      borderColor: rgb(1, 0, 0),
    });
    tf.setText('Same');
    const bytes = (await doc.save()).buffer as ArrayBuffer;
    const loaded = await loadForm(bytes, id);
    const shared = loaded.fields.filter((x) => x.name === 'Shared');
    expect(shared.length).toBe(2);
    expect(shared[0].linkId).toBeTruthy();
    expect(shared[0].linkId).toBe(shared[1].linkId);
    expect(shared[1].pageIndex).toBe(1);
    const out = await buildForm(bytes, loaded.fields, loaded.extracted);
    const back = await PDFDocument.load(out);
    const w = back.getForm().getTextField('Shared').acroField.getWidgets();
    expect(w.length).toBe(2);
    expect(back.getForm().getTextField('Shared').getText()).toBe('Same');
  });
});
