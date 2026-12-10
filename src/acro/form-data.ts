/**
 * A form's data on its own, as Acrobat imports and exports it (Prepare a
 * form ▸ Import data / Export data, and Merge data files into spreadsheet):
 * - FDF (Acrobat's Forms Data Format, a small PDF-like file)
 * - XFDF (the same in XML)
 * - XML (Acrobat's plain XML: one element per field)
 * - Text (tab-delimited: a row of field names, then a row of values)
 * - CSV, for several files merged into a spreadsheet
 *
 * Fields are named in full ("address.city"): FDF, XFDF and XML nest the
 * parts as Acrobat writes them, text files keep the full names. A
 * checkbox's or radio button's value is its export value ("Yes", "Off"),
 * which FDF writes as a name; a list with several choices has several
 * values.
 */

export interface DataField {
  /** Fully qualified name ("address.city") */
  name: string;
  /** Text, an export value, or a list's choices */
  value: string | string[];
  /** Written as a PDF name in FDF (a checkbox's or radio button's state) */
  isName?: boolean;
}

export type DataFormat = 'fdf' | 'xfdf' | 'xml' | 'txt';

export const DATA_FORMATS: {
  value: DataFormat;
  label: string;
  ext: string;
  mime: string;
}[] = [
  {
    value: 'fdf',
    label: 'Acrobat FDF (.fdf)',
    ext: 'fdf',
    mime: 'application/vnd.fdf',
  },
  {
    value: 'xfdf',
    label: 'Acrobat XFDF (.xfdf)',
    ext: 'xfdf',
    mime: 'application/vnd.adobe.xfdf',
  },
  { value: 'xml', label: 'XML (.xml)', ext: 'xml', mime: 'application/xml' },
  {
    value: 'txt',
    label: 'Text, tab-delimited (.txt)',
    ext: 'txt',
    mime: 'text/plain',
  },
];

/* Names as a tree (FDF, XFDF and XML nest them) ------------------------ */

interface Node {
  part: string;
  field?: DataField;
  kids: Node[];
}

function tree(fields: DataField[]): Node[] {
  const roots: Node[] = [];
  for (const f of fields) {
    let level = roots;
    const parts = f.name.split('.');
    let node: Node | undefined;
    for (const part of parts) {
      node = level.find((n) => n.part === part);
      if (!node) {
        node = { part, kids: [] };
        level.push(node);
      }
      level = node.kids;
    }
    if (node) node.field = f;
  }
  return roots;
}

/* FDF -------------------------------------------------------------------- */

/** A PDF text string: literal when it's plain ASCII, else UTF-16 with its
 *  byte order mark (as Acrobat writes non-Latin text) */
function pdfString(s: string): string {
  if (/^[\x20-\x7e\r\n\t]*$/.test(s))
    return `(${s
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')})`;
  let hex = 'FEFF';
  for (let i = 0; i < s.length; i++)
    hex += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return `<${hex}>`;
}

/** A PDF name, its odd characters as #xx (UTF-8) */
function pdfName(s: string): string {
  let out = '/';
  for (const b of new TextEncoder().encode(s))
    out +=
      b > 0x20 && b < 0x7f && !'#()<>[]{}/%'.includes(String.fromCharCode(b))
        ? String.fromCharCode(b)
        : `#${b.toString(16).toUpperCase().padStart(2, '0')}`;
  return out;
}

function fdfValue(f: DataField): string {
  if (Array.isArray(f.value))
    return `[${f.value.map((v) => pdfString(v)).join('')}]`;
  return f.isName ? pdfName(f.value) : pdfString(f.value);
}

function fdfNodes(nodes: Node[]): string {
  return nodes
    .map((n) => {
      let s = `<</T${pdfString(n.part)}`;
      if (n.field) s += `/V${fdfValue(n.field)}`;
      if (n.kids.length) s += `/Kids[${fdfNodes(n.kids)}]`;
      return `${s}>>`;
    })
    .join('');
}

/** An FDF file with these fields, for the PDF called `pdfName` */
export function writeFdf(fields: DataField[], pdfFile = ''): Uint8Array {
  const body =
    `%FDF-1.2\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<</FDF<<` +
    (pdfFile ? `/F${pdfString(pdfFile)}` : '') +
    `/Fields[${fdfNodes(tree(fields))}]>>/Type/Catalog>>\nendobj\n` +
    `trailer\n<</Root 1 0 R>>\n%%EOF\n`;
  // (Latin-1 bytes: everything past ASCII is in hex strings already)
  return Uint8Array.from(body, (c) => c.charCodeAt(0) & 0xff);
}

/* A small reader for FDF's PDF syntax */

type PdfObj =
  | { k: 'str'; v: string }
  | { k: 'name'; v: string }
  | { k: 'num'; v: number }
  | { k: 'bool'; v: boolean }
  | { k: 'null' }
  | { k: 'ref'; n: number }
  | { k: 'arr'; v: PdfObj[] }
  | { k: 'dict'; v: Map<string, PdfObj> }
  | { k: 'stream'; dict: Map<string, PdfObj>; data: Uint8Array };

/** PDFDocEncoding's characters past ASCII that differ from Latin-1 */
const PDF_DOC: Record<number, number> = {
  0x80: 0x2022,
  0x81: 0x2020,
  0x82: 0x2021,
  0x83: 0x2026,
  0x84: 0x2014,
  0x85: 0x2013,
  0x86: 0x0192,
  0x87: 0x2044,
  0x88: 0x2039,
  0x89: 0x203a,
  0x8a: 0x2212,
  0x8b: 0x2030,
  0x8c: 0x201e,
  0x8d: 0x201c,
  0x8e: 0x201d,
  0x8f: 0x2018,
  0x90: 0x2019,
  0x91: 0x201a,
  0x92: 0x2122,
  0x93: 0xfb01,
  0x94: 0xfb02,
  0x95: 0x0141,
  0x96: 0x0152,
  0x97: 0x0160,
  0x98: 0x0178,
  0x99: 0x017d,
  0x9a: 0x0131,
  0x9b: 0x0142,
  0x9c: 0x0153,
  0x9d: 0x0161,
  0x9e: 0x017e,
  0xa0: 0x20ac,
};

/** A PDF string's bytes as text (UTF-16 with a BOM, UTF-8 with one, or
 *  PDFDocEncoding) */
export function decodePdfText(bytes: Uint8Array): string {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let s = '';
    for (let i = 2; i + 1 < bytes.length; i += 2)
      s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return s;
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(PDF_DOC[b] ?? b);
  return s;
}

class PdfReader {
  i = 0;
  constructor(private b: Uint8Array) {}

  private isWs(c: number) {
    return c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
  }
  private isDelim(c: number) {
    return '()<>[]{}/%'.includes(String.fromCharCode(c));
  }
  ws() {
    const b = this.b;
    for (;;) {
      while (this.i < b.length && this.isWs(b[this.i])) this.i++;
      if (b[this.i] === 0x25) {
        while (this.i < b.length && b[this.i] !== 10 && b[this.i] !== 13)
          this.i++;
      } else return;
    }
  }
  word(): string {
    const b = this.b;
    const start = this.i;
    while (
      this.i < b.length &&
      !this.isWs(b[this.i]) &&
      !this.isDelim(b[this.i])
    )
      this.i++;
    return String.fromCharCode(...b.subarray(start, this.i));
  }

  value(): PdfObj | null {
    this.ws();
    const b = this.b;
    if (this.i >= b.length) return null;
    const c = String.fromCharCode(b[this.i]);
    if (c === '(') return { k: 'str', v: decodePdfText(this.literal()) };
    if (c === '<' && b[this.i + 1] === 0x3c) {
      this.i += 2;
      const dict = new Map<string, PdfObj>();
      for (;;) {
        this.ws();
        if (b[this.i] === 0x3e && b[this.i + 1] === 0x3e) {
          this.i += 2;
          break;
        }
        if (this.i >= b.length) return null;
        const key = this.value();
        if (!key || key.k !== 'name') return null;
        const v = this.value();
        if (!v) return null;
        dict.set(key.v, v);
      }
      // A stream after its dictionary (rich text values)
      const save = this.i;
      this.ws();
      if (this.word() === 'stream') {
        if (b[this.i] === 13) this.i++;
        if (b[this.i] === 10) this.i++;
        const len = dict.get('Length');
        let end =
          len?.k === 'num' ? this.i + len.v : this.indexOf('endstream', this.i);
        if (end < 0 || end > b.length) end = this.indexOf('endstream', this.i);
        const data = b.slice(this.i, Math.max(this.i, end));
        this.i = this.indexOf('endstream', end) + 9;
        return { k: 'stream', dict, data };
      }
      this.i = save;
      return { k: 'dict', v: dict };
    }
    if (c === '<') {
      this.i++;
      let hex = '';
      while (this.i < b.length && b[this.i] !== 0x3e)
        hex += String.fromCharCode(b[this.i++]);
      this.i++;
      hex = hex.replace(/[^0-9a-fA-F]/g, '');
      if (hex.length % 2) hex += '0';
      const bytes = new Uint8Array(hex.length / 2);
      for (let j = 0; j < bytes.length; j++)
        bytes[j] = parseInt(hex.slice(j * 2, j * 2 + 2), 16);
      return { k: 'str', v: decodePdfText(bytes) };
    }
    if (c === '[') {
      this.i++;
      const arr: PdfObj[] = [];
      for (;;) {
        this.ws();
        if (b[this.i] === 0x5d) {
          this.i++;
          break;
        }
        if (this.i >= b.length) return null;
        const v = this.value();
        if (!v) return null;
        arr.push(v);
      }
      return { k: 'arr', v: arr };
    }
    if (c === '/') {
      this.i++;
      const raw = this.word();
      const bytes: number[] = [];
      for (let j = 0; j < raw.length; j++) {
        if (
          raw[j] === '#' &&
          /^[0-9a-fA-F]{2}$/.test(raw.slice(j + 1, j + 3))
        ) {
          bytes.push(parseInt(raw.slice(j + 1, j + 3), 16));
          j += 2;
        } else bytes.push(raw.charCodeAt(j));
      }
      const u8 = Uint8Array.from(bytes);
      let v: string;
      try {
        v = new TextDecoder('utf-8', { fatal: true }).decode(u8);
      } catch {
        v = String.fromCharCode(...u8);
      }
      return { k: 'name', v };
    }
    const w = this.word();
    if (!w) {
      this.i++;
      return this.value();
    }
    if (w === 'true' || w === 'false') return { k: 'bool', v: w === 'true' };
    if (w === 'null') return { k: 'null' };
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      // "1 0 R": a reference
      const save = this.i;
      this.ws();
      const g = this.word();
      this.ws();
      if (/^\d+$/.test(w) && /^\d+$/.test(g) && this.b[this.i] === 0x52) {
        this.i++;
        return { k: 'ref', n: Number(w) };
      }
      this.i = save;
      return { k: 'num', v: Number(w) };
    }
    return { k: 'null' };
  }

  private literal(): Uint8Array {
    const b = this.b;
    const out: number[] = [];
    let depth = 0;
    this.i++;
    while (this.i < b.length) {
      const c = b[this.i++];
      if (c === 0x5c) {
        const e = b[this.i++];
        const map: Record<number, number> = {
          0x6e: 10,
          0x72: 13,
          0x74: 9,
          0x62: 8,
          0x66: 12,
        };
        if (map[e] !== undefined) out.push(map[e]);
        else if (e >= 0x30 && e <= 0x37) {
          let oct = e - 0x30;
          for (let k = 0; k < 2 && b[this.i] >= 0x30 && b[this.i] <= 0x37; k++)
            oct = oct * 8 + (b[this.i++] - 0x30);
          out.push(oct & 0xff);
        } else if (e === 13) {
          if (b[this.i] === 10) this.i++;
        } else if (e !== 10) out.push(e);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        if (depth === 0) break;
        depth--;
        out.push(c);
      } else out.push(c);
    }
    return Uint8Array.from(out);
  }

  indexOf(word: string, from: number): number {
    const w = Array.from(word, (c) => c.charCodeAt(0));
    outer: for (let j = from; j <= this.b.length - w.length; j++) {
      for (let k = 0; k < w.length; k++)
        if (this.b[j + k] !== w[k]) continue outer;
      return j;
    }
    return -1;
  }

  /** Every "n g obj … endobj" in the file */
  objects(): Map<number, PdfObj> {
    const out = new Map<number, PdfObj>();
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    const latin = Array.from(this.b, (c) => String.fromCharCode(c)).join('');
    for (let m = re.exec(latin); m; m = re.exec(latin)) {
      this.i = m.index + m[0].length;
      const v = this.value();
      if (v) out.set(Number(m[1]), v);
      re.lastIndex = Math.max(re.lastIndex, this.i);
    }
    return out;
  }
}

/** The fields of an FDF file */
export function parseFdf(bytes: Uint8Array): DataField[] {
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  if (!head.includes('%FDF')) throw new Error("This isn't an FDF file");
  const reader = new PdfReader(bytes);
  const objects = reader.objects();
  const resolve = (o: PdfObj | undefined): PdfObj | undefined =>
    o?.k === 'ref' ? objects.get(o.n) : o;
  // The catalog: the trailer's /Root, else the object holding /FDF
  let catalog: PdfObj | undefined;
  const t = reader.indexOf('trailer', 0);
  if (t >= 0) {
    reader.i = t + 7;
    const trailer = reader.value();
    if (trailer?.k === 'dict') catalog = resolve(trailer.v.get('Root'));
  }
  if (catalog?.k !== 'dict')
    catalog = [...objects.values()].find(
      (o) => o.k === 'dict' && o.v.has('FDF')
    );
  if (catalog?.k !== 'dict') throw new Error('This FDF file has no form data');
  const fdf = resolve(catalog.v.get('FDF'));
  if (fdf?.k !== 'dict') throw new Error('This FDF file has no form data');
  const list = resolve(fdf.v.get('Fields'));
  const out: DataField[] = [];
  const valueOf = (v: PdfObj | undefined): DataField['value'] | null => {
    v = resolve(v);
    if (!v) return null;
    if (v.k === 'str') return v.v;
    if (v.k === 'name') return v.v;
    if (v.k === 'num') return String(v.v);
    if (v.k === 'arr')
      return v.v
        .map((x) => valueOf(x))
        .filter((x): x is string => typeof x === 'string');
    if (v.k === 'stream') return new TextDecoder().decode(v.data);
    return null;
  };
  const walk = (kids: PdfObj | undefined, prefix: string, depth: number) => {
    const arr = resolve(kids);
    if (arr?.k !== 'arr' || depth > 32) return;
    for (const item of arr.v) {
      const d = resolve(item);
      if (d?.k !== 'dict') continue;
      const t = resolve(d.v.get('T'));
      const part = t?.k === 'str' ? t.v : '';
      const name = prefix && part ? `${prefix}.${part}` : prefix || part;
      const raw = d.v.get('V');
      const value = valueOf(raw);
      if (value !== null && name)
        out.push({
          name,
          value,
          isName: resolve(raw)?.k === 'name' || undefined,
        });
      walk(d.v.get('Kids'), name, depth + 1);
    }
  };
  walk(list, '', 0);
  return out;
}

/* XFDF ------------------------------------------------------------------- */

const xmlEscape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // (line breaks as references, so XML's own line handling keeps them)
    .replace(/\r/g, '&#xD;')
    .replace(/\n/g, '&#xA;');

function xfdfNodes(nodes: Node[], indent: string): string {
  return nodes
    .map((n) => {
      const inner: string[] = [];
      if (n.field) {
        const values = Array.isArray(n.field.value)
          ? n.field.value
          : [n.field.value];
        for (const v of values)
          inner.push(`${indent}  <value>${xmlEscape(v)}</value>`);
      }
      if (n.kids.length) inner.push(xfdfNodes(n.kids, `${indent}  `));
      return `${indent}<field name="${xmlEscape(n.part)}">\n${inner.join('\n')}\n${indent}</field>`;
    })
    .join('\n');
}

/** An XFDF file with these fields */
export function writeXfdf(fields: DataField[], pdfFile = ''): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n` +
    `<fields>\n${xfdfNodes(tree(fields), '')}\n</fields>\n` +
    (pdfFile ? `<f href="${xmlEscape(pdfFile)}"/>\n` : '') +
    `</xfdf>\n`
  );
}

function parseXmlText(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length)
    throw new Error("This XML file can't be read");
  return doc;
}

/** Text of an element, its &#xD; line breaks as typed (\r, as Acrobat
 *  keeps them in field values) */
const textOf = (el: Element) => el.textContent ?? '';

/** The fields of an XFDF file */
export function parseXfdf(text: string): DataField[] {
  const doc = parseXmlText(text);
  const root = doc.documentElement;
  if (root.localName !== 'xfdf') throw new Error("This isn't an XFDF file");
  const out: DataField[] = [];
  const kids = (el: Element, name: string) =>
    [...el.children].filter((c) => c.localName === name);
  const walk = (el: Element, prefix: string) => {
    for (const f of kids(el, 'field')) {
      const part = f.getAttribute('name') ?? '';
      const name = prefix && part ? `${prefix}.${part}` : prefix || part;
      const values = [...kids(f, 'value'), ...kids(f, 'value-richtext')].map(
        textOf
      );
      if (values.length && name)
        out.push({ name, value: values.length > 1 ? values : values[0] });
      walk(f, name);
    }
  };
  for (const fields of kids(root, 'fields')) walk(fields, '');
  return out;
}

/* Acrobat's XML ---------------------------------------------------------- */

const XFDF_NS = 'http://ns.adobe.com/xfdf-transition/';

/** A field name as an XML element's name: characters an element can't
 *  have taken out (Acrobat's "First 6 Digits" → "First6Digits") */
function elementName(part: string): string {
  let out = '';
  for (const ch of part) if (/[\p{L}\p{N}_.\-·]/u.test(ch)) out += ch;
  if (!out || !/^[\p{L}_]/u.test(out) || /^xml/i.test(out)) out = `_${out}`;
  return out;
}

function xmlNodes(nodes: Node[], indent: string): string {
  return nodes
    .map((n) => {
      const tag = elementName(n.part);
      const original =
        tag !== n.part ? ` xfdf:original="${xmlEscape(n.part)}"` : '';
      let inner = '';
      if (n.kids.length) {
        const own = n.field
          ? `${indent}  <value>${xmlEscape(String(n.field.value))}</value>\n`
          : '';
        inner = `\n${own}${xmlNodes(n.kids, `${indent}  `)}\n${indent}`;
      } else if (n.field && Array.isArray(n.field.value))
        inner = `\n${n.field.value.map((v) => `${indent}  <value>${xmlEscape(v)}</value>`).join('\n')}\n${indent}`;
      else if (n.field) inner = xmlEscape(n.field.value as string);
      return `${indent}<${tag}${original}>${inner}</${tag}>`;
    })
    .join('\n');
}

/** Acrobat's plain XML with these fields */
export function writeXml(fields: DataField[]): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<fields xmlns:xfdf="${XFDF_NS}">\n${xmlNodes(tree(fields), '')}\n</fields>\n`
  );
}

/** The fields of Acrobat's plain XML */
export function parseXml(text: string): DataField[] {
  const doc = parseXmlText(text);
  const out: DataField[] = [];
  const walk = (el: Element, prefix: string) => {
    for (const c of el.children) {
      if (c.localName === 'value') continue;
      const part =
        c.getAttributeNS(XFDF_NS, 'original') ??
        c.getAttribute('xfdf:original') ??
        c.localName;
      const name = prefix ? `${prefix}.${part}` : part;
      const values = [...c.children].filter((x) => x.localName === 'value');
      const others = [...c.children].filter((x) => x.localName !== 'value');
      if (!others.length && !values.length)
        out.push({ name, value: textOf(c) });
      else if (values.length)
        out.push({
          name,
          value: values.length > 1 ? values.map(textOf) : textOf(values[0]),
        });
      if (others.length) walk(c, name);
    }
  };
  walk(doc.documentElement, '');
  return out;
}

/* Tab-delimited text and CSV --------------------------------------------- */

function delimitedCell(v: string, delim: string): string {
  return v.includes(delim) || /["\r\n]/.test(v)
    ? `"${v.replace(/"/g, '""')}"`
    : v;
}

function delimited(rows: string[][], delim: string): string {
  return (
    rows
      .map((r) => r.map((v) => delimitedCell(v, delim)).join(delim))
      .join('\r\n') + '\r\n'
  );
}

const cellOf = (v: DataField['value']) => (Array.isArray(v) ? v.join('\n') : v);

/** A tab-delimited text file: field names, then their values */
export function writeTxt(fields: DataField[]): string {
  return delimited(
    [fields.map((f) => f.name), fields.map((f) => cellOf(f.value))],
    '\t'
  );
}

/** Rows of a delimited file (quotes as spreadsheets write them) */
export function readDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v !== ''));
}

/** The records of a tab-delimited file (one per row after the names) */
export function parseTxt(text: string): DataField[][] {
  const rows = readDelimited(text, '\t');
  if (rows.length < 2) throw new Error('This text file has no rows of values');
  const names = rows[0].map((n) => n.trim());
  return rows
    .slice(1)
    .map((r) =>
      names.flatMap((name, i) => (name ? [{ name, value: r[i] ?? '' }] : []))
    );
}

/** Several forms' data as one spreadsheet: a column per field (in the
 *  order they're first met), a row per file */
export function mergeToCsv(records: DataField[][]): string {
  const names: string[] = [];
  for (const r of records)
    for (const f of r) if (!names.includes(f.name)) names.push(f.name);
  const rows = records.map((r) =>
    names.map((n) => {
      const f = r.find((x) => x.name === n);
      return f ? cellOf(f.value) : '';
    })
  );
  return '\ufeff' + delimited([names, ...rows], ',');
}

/* Files ------------------------------------------------------------------ */

/** Text from a file's bytes: UTF-16 or UTF-8 by its byte order mark,
 *  else UTF-8, else Windows-1252 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** What kind of data file this is, by its content (then its name) */
export function detectFormat(bytes: Uint8Array, name = ''): DataFormat {
  const head = decodeText(bytes.subarray(0, 2048)).replace(/^\ufeff/, '');
  if (/^\s*%FDF/.test(head)) return 'fdf';
  if (/<xfdf[\s>]/.test(head)) return 'xfdf';
  if (/^\s*</.test(head)) return 'xml';
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'fdf' || ext === 'xfdf' || ext === 'xml') return ext;
  return 'txt';
}

/** The records in a data file (several only in a text file) */
export function parseData(
  bytes: Uint8Array,
  name = ''
): { format: DataFormat; records: DataField[][] } {
  const format = detectFormat(bytes, name);
  switch (format) {
    case 'fdf':
      return { format, records: [parseFdf(bytes)] };
    case 'xfdf':
      return { format, records: [parseXfdf(decodeText(bytes))] };
    case 'xml':
      return { format, records: [parseXml(decodeText(bytes))] };
    default:
      return { format, records: parseTxt(decodeText(bytes)) };
  }
}

/** The fields written in a format, as a file's contents */
export function writeData(
  format: DataFormat,
  fields: DataField[],
  pdfFile = ''
): Blob {
  const mime = DATA_FORMATS.find((f) => f.value === format)!.mime;
  if (format === 'fdf')
    return new Blob([writeFdf(fields, pdfFile) as BlobPart], { type: mime });
  const text =
    format === 'xfdf'
      ? writeXfdf(fields, pdfFile)
      : format === 'xml'
        ? writeXml(fields)
        : writeTxt(fields);
  // (a text file with characters past ASCII says it's UTF-8, for the
  // spreadsheets that would read it otherwise)
  const bom = format === 'txt' && /[^\x00-\x7f]/.test(text) ? '\ufeff' : '';
  return new Blob([bom + text], { type: `${mime};charset=utf-8` });
}

/** The values of a filled-in PDF's form (for merging into a spreadsheet) */
export async function readPdfData(bytes: Uint8Array): Promise<DataField[]> {
  const {
    PDFDocument,
    PDFTextField,
    PDFCheckBox,
    PDFRadioGroup,
    PDFDropdown,
    PDFOptionList,
  } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const out: DataField[] = [];
  for (const f of doc.getForm().getFields()) {
    const name = f.getName();
    if (f instanceof PDFTextField) out.push({ name, value: f.getText() ?? '' });
    else if (f instanceof PDFCheckBox) {
      const on = f.acroField
        .getWidgets()
        .find(
          (w) => w.getOnValue() && w.getAppearanceState() === w.getOnValue()
        );
      out.push({
        name,
        value: on?.getOnValue()?.decodeText() ?? 'Off',
        isName: true,
      });
    } else if (f instanceof PDFRadioGroup)
      out.push({ name, value: f.getSelected() ?? 'Off', isName: true });
    else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
      const sel = f.getSelected();
      out.push({ name, value: sel.length > 1 ? sel : (sel[0] ?? '') });
    }
  }
  return out;
}
