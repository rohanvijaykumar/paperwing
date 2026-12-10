/** A form's data on its own (src/acro/form-data.ts): FDF, XFDF, Acrobat's
 *  XML and tab-delimited text, written and read back; files as Acrobat
 *  writes them read; several merged into a spreadsheet */
import { describe, it, expect } from 'vitest';
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib';
import {
  DATA_LIMITS,
  decodePdfText,
  decodeText,
  detectFormat,
  mergeToCsv,
  parseData,
  parseFdf,
  parseTxt,
  parseXfdf,
  parseXml,
  readDelimited,
  readPdfData,
  safeCell,
  writeData,
  writeFdf,
  writeTxt,
  writeXfdf,
  writeXml,
  type DataField,
} from '../acro/form-data';

const SAMPLE: DataField[] = [
  { name: 'name', value: 'Ada Lovelace' },
  { name: 'address.street', value: '12 (Old) Road \\ back' },
  { name: 'address.city', value: 'Zürich' },
  { name: 'address.geo.lat', value: '47.37' },
  { name: 'notes', value: 'line one\rline two\nline three\ttabbed "quoted"' },
  { name: 'agree', value: 'Yes', isName: true },
  { name: 'newsletter', value: 'Off', isName: true },
  { name: 'plan', value: 'Gold plan', isName: true },
  { name: 'country', value: 'Österreich' },
  { name: 'languages', value: ['English', 'Français', '日本語'] },
  { name: 'empty', value: '' },
  { name: 'emoji', value: 'Grüße 😀 <&>' },
  { name: 'First 6 Digits', value: '333333' },
  { name: '1st', value: 'x' },
];

const strip = (fields: DataField[]) =>
  fields.map((f) => ({ name: f.name, value: f.value }));

describe('form data files', () => {
  it('round-trips FDF, with names nested and values as names', () => {
    const bytes = writeFdf(SAMPLE, 'Form.pdf');
    const text = String.fromCharCode(...bytes);
    expect(text.startsWith('%FDF-1.2')).toBe(true);
    // (nested as Acrobat writes them)
    expect(text).toContain('/T(address)/Kids[<</T(street)');
    expect(text).toContain('/V/Yes');
    expect(text).toContain('/V/Gold#20plan');
    expect(text).toContain('/F(Form.pdf)');
    const back = parseFdf(bytes);
    expect(strip(back)).toEqual(strip(SAMPLE));
    expect(back.find((f) => f.name === 'agree')?.isName).toBe(true);
    expect(back.find((f) => f.name === 'name')?.isName).toBeUndefined();
  });

  it('round-trips XFDF', () => {
    const xml = writeXfdf(SAMPLE, 'Form.pdf');
    expect(xml).toContain('<xfdf xmlns="http://ns.adobe.com/xfdf/"');
    expect(xml).toContain('<field name="address">');
    expect(xml).toContain('<f href="Form.pdf"/>');
    expect(strip(parseXfdf(xml))).toEqual(strip(SAMPLE));
  });

  it("round-trips Acrobat's XML, its odd names kept", () => {
    const xml = writeXml(SAMPLE);
    expect(xml).toContain(
      '<fields xmlns:xfdf="http://ns.adobe.com/xfdf-transition/">'
    );
    expect(xml).toContain(
      '<First6Digits xfdf:original="First 6 Digits">333333</First6Digits>'
    );
    expect(xml).toContain('<address>');
    expect(strip(parseXml(xml))).toEqual(strip(SAMPLE));
  });

  it('round-trips tab-delimited text', () => {
    const txt = writeTxt(SAMPLE);
    const [names] = txt.split('\r\n');
    expect(names.split('\t')[1]).toBe('address.street');
    const [record] = parseTxt(txt);
    // (a list's choices become one cell, on lines of their own)
    expect(strip(record)).toEqual(
      strip(SAMPLE).map((f) =>
        Array.isArray(f.value) ? { ...f, value: f.value.join('\n') } : f
      )
    );
  });

  it('reads FDF as Acrobat writes it', () => {
    const acrobat =
      '%FDF-1.2\r%\xe2\xe3\xcf\xd3\r\n1 0 obj\r<</FDF<</F(form.pdf)/Fields[<</T(Check Box1)/V/Yes>><</T(Group)/Kids[<</T(Text1)/V(caf\\351 \\(1\\))>><</T(Text2)/V<FEFF65E5672C>>>]>><</T(List)/V[(a)(b)]>><</T(Multi)/V(one\\\r\ntwo\\rthree)>>]/ID[<7C2F><9D11>]/UF(form.pdf)>>/Type/Catalog>>\rendobj\rtrailer\r\n<</Root 1 0 R>>\r\n%%EOF\r\n';
    const bytes = Uint8Array.from(acrobat, (c) => c.charCodeAt(0));
    expect(strip(parseFdf(bytes))).toEqual([
      { name: 'Check Box1', value: 'Yes' },
      { name: 'Group.Text1', value: 'café (1)' },
      { name: 'Group.Text2', value: '日本' },
      { name: 'List', value: ['a', 'b'] },
      { name: 'Multi', value: 'onetwo\rthree' },
    ]);
  });

  it('reads FDF whose fields are separate objects, and flat dotted names', () => {
    const fdf =
      '%FDF-1.2\n1 0 obj\n<< /FDF << /Fields 2 0 R >> >>\nendobj\n2 0 obj\n[ 3 0 R << /T (a.b) /V (flat) >> ]\nendobj\n3 0 obj\n<< /T (p) /Kids [ 4 0 R ] >>\nendobj\n4 0 obj\n<< /T (q) /V /On >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF';
    expect(
      strip(parseFdf(Uint8Array.from(fdf, (c) => c.charCodeAt(0))))
    ).toEqual([
      { name: 'p.q', value: 'On' },
      { name: 'a.b', value: 'flat' },
    ]);
  });

  it('reads XFDF with flat dotted names, rich text and several values', () => {
    const xfdf = `<?xml version="1.0" encoding="UTF-8"?>
<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve"><fields>
<field name="a.b"><value>one</value></field>
<field name="rich"><value-richtext><body xmlns="http://www.w3.org/1999/xhtml"><p>Bold</p></body></value-richtext></field>
<field name="multi"><value>x</value><value>y</value></field>
</fields><ids original="1" modified="2"/></xfdf>`;
    expect(strip(parseXfdf(xfdf))).toEqual([
      { name: 'a.b', value: 'one' },
      { name: 'rich', value: 'Bold' },
      { name: 'multi', value: ['x', 'y'] },
    ]);
  });

  it('reads text files with several rows, quotes and other encodings', () => {
    const txt =
      'name\tcity\tnote\r\nAda\tLondon\t"tab\there"\r\nGrace\t"New ""York"""\t"two\nlines"\r\n';
    const rows = parseTxt(txt);
    expect(rows.length).toBe(2);
    expect(rows[1]).toEqual([
      { name: 'name', value: 'Grace' },
      { name: 'city', value: 'New "York"' },
      { name: 'note', value: 'two\nlines' },
    ]);
    expect(rows[0][2].value).toBe('tab\there');
    // UTF-16 (as some spreadsheets save text), and Windows-1252
    const u16 = new Uint8Array([
      0xff,
      0xfe,
      ...[...'a\tb\r\nü\tß'].flatMap((c) => [c.charCodeAt(0), 0]),
    ]);
    expect(decodeText(u16)).toBe('a\tb\r\nü\tß');
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café');
    expect(() => parseTxt('only one row')).toThrow();
  });

  it('tells the formats apart by their content', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(detectFormat(writeFdf(SAMPLE))).toBe('fdf');
    expect(detectFormat(enc(writeXfdf(SAMPLE)))).toBe('xfdf');
    expect(detectFormat(enc(writeXml(SAMPLE)))).toBe('xml');
    expect(detectFormat(enc(writeTxt(SAMPLE)))).toBe('txt');
    expect(detectFormat(enc('\ufeff<?xml version="1.0"?><fields/>'))).toBe(
      'xml'
    );
    expect(() => parseData(enc('<not xml'), 'x.xml')).toThrow();
    expect(() => parseFdf(enc('%PDF-1.7 nope'))).toThrow();
  });

  it('writes each format as a file, and reads it back', async () => {
    for (const format of ['fdf', 'xfdf', 'xml', 'txt'] as const) {
      const blob = writeData(format, SAMPLE, 'Form.pdf');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const { format: seen, records } = parseData(bytes, `x.${format}`);
      expect(seen).toBe(format);
      expect(records[0].map((f) => f.name)).toEqual(SAMPLE.map((f) => f.name));
      expect(records[0].find((f) => f.name === 'emoji')?.value).toBe(
        'Grüße 😀 <&>'
      );
    }
  });

  it('merges several files into one spreadsheet', () => {
    const csv = mergeToCsv([
      [
        { name: 'a', value: '1' },
        { name: 'b', value: 'x, y' },
      ],
      [
        { name: 'b', value: 'say "hi"' },
        { name: 'c', value: 'line\nbreak' },
      ],
    ]);
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(readDelimited(csv, ',')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', ''],
      ['', 'say "hi"', 'line\nbreak'],
    ]);
  });

  it("reads a filled-in PDF's values", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const form = doc.getForm();
    form.createTextField('who').setText('Ada');
    form.getTextField('who').addToPage(page, { x: 10, y: 10 });
    const box = form.createCheckBox('ok');
    box.addToPage(page, { x: 10, y: 60 });
    box.check();
    const radio = form.createRadioGroup('size');
    radio.addOptionToPage('S', page, { x: 10, y: 100 });
    radio.addOptionToPage('L', page, { x: 40, y: 100 });
    radio.select('L');
    const list = form.createOptionList('many');
    list.setOptions(['a', 'b', 'c']);
    list.enableMultiselect();
    list.select(['a', 'c']);
    list.addToPage(page, { x: 10, y: 140 });
    const data = await readPdfData(await doc.save());
    expect(strip(data)).toEqual([
      { name: 'who', value: 'Ada' },
      { name: 'ok', value: 'Yes' },
      { name: 'size', value: 'L' },
      { name: 'many', value: ['a', 'c'] },
    ]);
  });
});

describe('crafted files', () => {
  const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const timed = <T>(fn: () => T): T => {
    const t = performance.now();
    const v = fn();
    expect(performance.now() - t).toBeLessThan(2000);
    return v;
  };

  it('a stream with no endstream ends the file, without reading it again', () => {
    // (this read the same bytes for ever)
    const fdf =
      '%FDF-1.\n/K<</Length 1>>stream\nx 1 0 obj<</K<</Length 1>>stream\nx';
    expect(() => timed(() => parseFdf(bytes(fdf)))).toThrow(/no form data/);
    const ok = timed(() =>
      parseFdf(
        bytes(
          '%FDF-1.2\n1 0 obj<</FDF<</Fields[<</T(a)/V(1)>>]>>>>endobj\n' +
            '2 0 obj<</Length 5>>stream\nabc'
        )
      )
    );
    expect(ok).toEqual([{ name: 'a', value: '1' }]);
  }, 10000);

  it('/Kids that hold themselves, or the same array twice at each level, end', () => {
    // 1: the fields; 2: a field whose /Kids is 3; 3 holds 2 twice (and
    // 2's /Kids is 3 again)
    const fdf =
      '%FDF-1.2\n1 0 obj<</FDF<</Fields 3 0 R>>>>endobj\n' +
      '2 0 obj<</T(a)/V(x)/Kids 3 0 R>>endobj\n' +
      '3 0 obj[2 0 R 2 0 R]endobj\ntrailer<</Root 1 0 R>>';
    const out = timed(() => parseFdf(bytes(fdf)));
    expect(out.length).toBeLessThan(10);
    expect(out[0]).toEqual({ name: 'a', value: 'x' });
    // A value that is an array holding itself
    const self = timed(() =>
      parseFdf(
        bytes(
          '%FDF-1.2\n1 0 obj<</FDF<</Fields[<</T(a)/V 2 0 R>>]>>>>endobj\n' +
            '2 0 obj[2 0 R(v)]endobj\ntrailer<</Root 1 0 R>>'
        )
      )
    );
    expect(self).toEqual([{ name: 'a', value: ['v'] }]);
  }, 10000);

  it('deep nesting, stray delimiters and too much are refused or skipped, not crashing', () => {
    const deep = '%FDF-1.2\n' + '['.repeat(200000) + ']'.repeat(200000);
    expect(() => timed(() => parseFdf(bytes(deep)))).toThrow();
    const stray = '%FDF-1.2\n' + ']'.repeat(200000) + ')'.repeat(200000);
    expect(() => timed(() => parseFdf(bytes(stray)))).toThrow(/no form data/);
    const big = new Uint8Array(DATA_LIMITS.bytes + 1);
    big.set(bytes('%FDF-1.2'));
    expect(() => parseData(big, 'big.fdf')).toThrow(/more form data/);
    const many = 'a\n' + '1\n'.repeat(DATA_LIMITS.fields + 1);
    expect(() => parseData(bytes(many), 'many.txt')).toThrow(/more form data/);
  }, 20000);

  it('a PDF whose field is its own kid is refused when merging', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const t = doc.getForm().createTextField('loop');
    t.addToPage(page);
    const ref = t.acroField.ref;
    t.acroField.dict.set(PDFName.of('Kids'), doc.context.obj([ref]));
    const saved = await doc.save({ updateFieldAppearances: false });
    await expect(readPdfData(saved)).rejects.toThrow(/broken/);
    expect(DATA_LIMITS.pdfBytes).toBeGreaterThan(DATA_LIMITS.bytes);
    void PDFArray;
  });
});

describe('spreadsheet cells and odd characters', () => {
  it('a merged cell never starts a formula', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")');
    for (const v of ['+1+1', '-A1', '@SUM(A1)', '\tx', '\rx'])
      expect(safeCell(v)).toBe(`'${v}`);
    for (const v of ['-12.5', '+3', '42', 'Ada', ''])
      expect(safeCell(v)).toBe(v);
    const csv = mergeToCsv([[{ name: '=x', value: '=1+2' }]]);
    expect(csv).toBe("\ufeff'=x\r\n'=1+2\r\n");
  });

  it('control characters are left out of XFDF and XML, which then read back', () => {
    const fields: DataField[] = [
      { name: 'a', value: 'one\u0001two\u001fthree\ttab' },
      { name: 'b', value: 'lone \ud800 surrogate' },
    ];
    expect(parseXfdf(writeXfdf(fields))).toEqual([
      { name: 'a', value: 'onetwothree\ttab' },
      { name: 'b', value: 'lone  surrogate' },
    ]);
    expect(parseXml(writeXml(fields))).toEqual([
      { name: 'a', value: 'onetwothree\ttab' },
      { name: 'b', value: 'lone  surrogate' },
    ]);
  });

  it('PDFDocEncoding reads its accents (0x18 to 0x1F)', () => {
    expect(
      decodePdfText(
        Uint8Array.from([0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f])
      )
    ).toBe('\u02d8\u02c7\u02c6\u02d9\u02dd\u02db\u02da\u02dc');
  });
});
