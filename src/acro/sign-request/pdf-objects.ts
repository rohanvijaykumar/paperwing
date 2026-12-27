/**
 * A strict reader of a PDF's objects, for the check on a signed PDF that
 * comes back (returned.ts). PDF readers make the best of a file that's put
 * together oddly, each in its own way, so one file can show different things
 * in two of them. This one refuses anything it doesn't expect: what it
 * accepts, every reader reads the same way.
 */

export class PdfName {
  constructor(readonly name: string) {}
}
/** A string's bytes, a character each */
export class PdfText {
  constructor(readonly bytes: string) {}
  /** As text: UTF-16 or UTF-8 by its mark, else a byte a character (the
   *  difference with PDF's own encoding is a few signs) */
  get text(): string {
    const b = this.bytes;
    if (/^(\xfe\xff|\xff\xfe)/.test(b)) {
      const big = b.charCodeAt(0) === 0xfe;
      let out = '';
      for (let i = 2; i + 1 < b.length; i += 2)
        out += String.fromCharCode(
          big
            ? (b.charCodeAt(i) << 8) | b.charCodeAt(i + 1)
            : (b.charCodeAt(i + 1) << 8) | b.charCodeAt(i)
        );
      return out;
    }
    if (b.startsWith('\xef\xbb\xbf'))
      return new TextDecoder().decode(
        Uint8Array.from(b.slice(3), (c) => c.charCodeAt(0))
      );
    return b;
  }
}
export class PdfRef {
  constructor(
    readonly num: number,
    readonly gen: number
  ) {}
}
export type PdfDict = Map<string, PdfValue>;
export class PdfStream {
  constructor(
    readonly dict: PdfDict,
    /** Its bytes, as they are in the file */
    readonly data: Uint8Array
  ) {}
}
export type PdfValue =
  | null
  | boolean
  | number
  | PdfName
  | PdfText
  | PdfRef
  | PdfDict
  | PdfValue[];
export type PdfObject = PdfValue | PdfStream;

/** Put together in a way this reader doesn't take */
export class OddPdf extends Error {}

const odd = (why: string): never => {
  throw new OddPdf(why);
};

const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));
const DEEPEST = 60;

/** Reads values one after the other */
class Lexer {
  constructor(
    readonly bytes: Uint8Array,
    public at: number,
    readonly end = bytes.length
  ) {}

  /** White space and comments */
  skip() {
    for (;;) {
      const c = this.bytes[this.at];
      if (this.at < this.end && SPACE.has(c)) this.at++;
      else if (this.at < this.end && c === 0x25)
        while (this.at < this.end && !/[\r\n]/.test(this.char(this.at)))
          this.at++;
      else return;
    }
  }

  private char(i: number) {
    return String.fromCharCode(this.bytes[i]);
  }

  is(word: string): boolean {
    if (this.at + word.length > this.end) return false;
    for (let i = 0; i < word.length; i++)
      if (this.bytes[this.at + i] !== word.charCodeAt(i)) return false;
    return true;
  }

  take(word: string): boolean {
    if (!this.is(word)) return false;
    this.at += word.length;
    return true;
  }

  /** A run of ordinary characters: a number, a keyword */
  word(): string {
    const from = this.at;
    while (
      this.at < this.end &&
      !SPACE.has(this.bytes[this.at]) &&
      !DELIMITER.has(this.bytes[this.at])
    )
      this.at++;
    // (a name may be 127 long; binary could go on for megabytes)
    if (this.at - from > 1000) odd('a word that’s too long');
    return String.fromCharCode(...this.bytes.subarray(from, this.at));
  }

  whole(): number {
    this.skip();
    const w = this.word();
    return /^\d{1,15}$/.test(w) ? Number(w) : odd(`a number, not "${w}"`);
  }

  value(depth = 0): PdfValue {
    if (depth > DEEPEST) odd('nested too deep');
    this.skip();
    if (this.at >= this.end) odd('cut short');
    if (this.take('<<')) return this.dict(depth);
    const c = this.char(this.at);
    if (c === '/') {
      this.at++;
      return new PdfName(
        this.word().replace(/#([0-9a-f]{2})/gi, (_, h) =>
          String.fromCharCode(parseInt(h, 16))
        )
      );
    }
    if (c === '(') return this.literal();
    if (c === '<') return this.hex();
    if (c === '[') {
      this.at++;
      const out: PdfValue[] = [];
      for (;;) {
        this.skip();
        if (this.take(']')) return out;
        out.push(this.value(depth + 1));
      }
    }
    const w = this.word();
    if (w === 'null') return null;
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) odd(`"${w.slice(0, 20)}"`);
    // "12 0 R"?
    if (/^\d+$/.test(w)) {
      const back = this.at;
      this.skip();
      const gen = this.word();
      this.skip();
      if (/^\d{1,5}$/.test(gen) && this.word() === 'R')
        return new PdfRef(Number(w), Number(gen));
      this.at = back;
    }
    return Number(w);
  }

  private dict(depth: number): PdfDict {
    const out: PdfDict = new Map();
    for (;;) {
      this.skip();
      if (this.take('>>')) return out;
      const key = this.value(depth + 1);
      if (!(key instanceof PdfName)) return odd('a key that isn’t a name');
      // (which of the two counts is up to the reader)
      if (out.has(key.name)) odd(`/${key.name} twice`);
      out.set(key.name, this.value(depth + 1));
    }
  }

  private literal(): PdfText {
    this.at++;
    let out = '';
    let open = 1;
    while (this.at < this.end) {
      const c = this.char(this.at++);
      if (c === '(') open++;
      else if (c === ')' && !--open) return new PdfText(out);
      if (c === '\r') {
        // (a line's end counts as \n)
        if (this.char(this.at) === '\n') this.at++;
        out += '\n';
      } else if (c !== '\\') out += c;
      else {
        const e = this.char(this.at++);
        const known = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e];
        if (known) out += known;
        else if (e === '\r') {
          if (this.char(this.at) === '\n') this.at++;
        } else if (/[0-7]/.test(e)) {
          let o = e;
          while (o.length < 3 && /[0-7]/.test(this.char(this.at)))
            o += this.char(this.at++);
          out += String.fromCharCode(parseInt(o, 8) & 255);
        } else if (e !== '\n') out += e;
      }
    }
    return odd('a string that doesn’t end');
  }

  private hex(): PdfText {
    this.at++;
    let digits = '';
    while (this.at < this.end) {
      const c = this.char(this.at++);
      if (c === '>') {
        if (digits.length % 2) digits += '0';
        return new PdfText(
          digits.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))
        );
      }
      if (/[0-9a-f]/i.test(c)) digits += c;
      else if (!/\s|\0/.test(c)) odd('a hex string');
    }
    return odd('a string that doesn’t end');
  }
}

/** What's at an object's place in the file */
export interface Placed {
  num: number;
  gen: number;
  value: PdfObject;
  /** After its "endobj" */
  end: number;
}

/** A drawing's operators, each with what's written before it */
export function* wordsIn(
  data: Uint8Array
): Generator<{ word: string; before: PdfValue[] }> {
  const lex = new Lexer(data, 0);
  let before: PdfValue[] = [];
  for (;;) {
    lex.skip();
    if (lex.at >= data.length) break;
    const c = String.fromCharCode(data[lex.at]);
    if (/[A-Za-z'"*]/.test(c)) {
      const word = lex.word();
      if (word === 'true' || word === 'false' || word === 'null') continue;
      yield { word, before };
      before = [];
    } else before.push(lex.value());
  }
}

/** The object ("12 0 obj … endobj") at `at`. `lengthOf` finds a stream's
 *  length that's an object of its own (not given: that's refused) */
export function objectAt(
  bytes: Uint8Array,
  at: number,
  lengthOf?: (ref: PdfRef) => number
): Placed {
  const lex = new Lexer(bytes, at);
  const num = lex.whole();
  const gen = lex.whole();
  lex.skip();
  if (!lex.take('obj')) odd('not an object');
  let value: PdfObject = lex.value();
  lex.skip();
  if (lex.is('stream')) {
    if (!(value instanceof Map)) return odd('a stream of nothing');
    lex.at += 'stream'.length;
    if (bytes[lex.at] === 13) lex.at++;
    if (bytes[lex.at++] !== 10) odd('a stream’s start');
    let length = value.get('Length');
    if (length instanceof PdfRef) length = lengthOf?.(length);
    if (!Number.isInteger(length) || (length as number) < 0)
      odd('a stream’s length');
    const from = lex.at;
    lex.at += length as number;
    if (lex.at > bytes.length) odd('a stream that doesn’t end');
    value = new PdfStream(value, bytes.subarray(from, lex.at));
    lex.skip();
    if (!lex.take('endstream')) odd('a stream’s end');
    lex.skip();
  }
  if (!lex.take('endobj')) odd('an object’s end');
  return { num, gen, value, end: lex.at };
}

/* Streams ------------------------------------------------------------- */

const MOST = 512 * 1024 * 1024;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const unzip = new DecompressionStream('deflate');
  const writer = unzip.writable.getWriter();
  // (what goes wrong shows in what's read)
  void writer.write(data as Uint8Array<ArrayBuffer>).catch(() => {});
  void writer.close().catch(() => {});
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = unzip.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    if ((size += value.length) > MOST) odd('a stream that’s too large');
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** PNG's row filters, which cross-reference streams are often stored with */
function unfilter(data: Uint8Array, columns: number): Uint8Array {
  const rows = Math.floor(data.length / (columns + 1));
  const out = new Uint8Array(rows * columns);
  for (let r = 0; r < rows; r++) {
    const kind = data[r * (columns + 1)];
    for (let i = 0; i < columns; i++) {
      const x = data[r * (columns + 1) + 1 + i];
      const at = r * columns + i;
      const left = i ? out[at - 1] : 0;
      const up = r ? out[at - columns] : 0;
      const corner = i && r ? out[at - columns - 1] : 0;
      let add = 0;
      if (kind === 1) add = left;
      else if (kind === 2) add = up;
      else if (kind === 3) add = (left + up) >> 1;
      else if (kind === 4) {
        const p = left + up - corner;
        const [a, b, c] = [left, up, corner].map((v) => Math.abs(p - v));
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (kind) odd('a row filter');
      out[at] = (x + add) & 255;
    }
  }
  return out;
}

/** What a stream holds, for the kinds of stream a file is built with */
export async function contentsOf(s: PdfStream): Promise<Uint8Array> {
  const first = (v: PdfValue | undefined) =>
    Array.isArray(v) ? (v.length === 1 ? v[0] : odd('filters')) : v;
  const filter = first(s.dict.get('Filter'));
  if (filter === undefined || filter === null) return s.data;
  if (!(filter instanceof PdfName) || filter.name !== 'FlateDecode')
    return odd('a filter');
  const plain = await inflate(s.data).catch(() => odd('a damaged stream'));
  const parms = first(s.dict.get('DecodeParms'));
  if (!(parms instanceof Map)) return plain;
  const predictor = parms.get('Predictor') ?? 1;
  if (predictor === 1) return plain;
  const columns = parms.get('Columns') ?? 1;
  if (typeof predictor !== 'number' || predictor < 10) odd('a predictor');
  if ((parms.get('Colors') ?? 1) !== 1) odd('colours');
  if ((parms.get('BitsPerComponent') ?? 8) !== 8) odd('bits');
  return Number.isInteger(columns) && (columns as number) > 0
    ? unfilter(plain, columns as number)
    : odd('columns');
}

/* The file ------------------------------------------------------------ */

type Entry =
  | { kind: 'free' }
  | { kind: 'at'; at: number; gen: number }
  | { kind: 'in'; stream: number; index: number };

/** One cross-reference section: a table and trailer, or a stream */
export interface Section {
  entries: Map<number, Entry>;
  trailer: PdfDict;
  /** (a stream's own object) */
  self?: Placed;
  /** After it */
  end: number;
}

function tableAt(bytes: Uint8Array, at: number): Section {
  const lex = new Lexer(bytes, at);
  if (!lex.take('xref')) odd('no table');
  const entries: Section['entries'] = new Map();
  for (;;) {
    lex.skip();
    if (lex.take('trailer')) break;
    const first = lex.whole();
    const count = lex.whole();
    if (count > bytes.length / 18) odd('a table that’s too long');
    for (let num = first; num < first + count; num++) {
      const offset = lex.whole();
      const gen = lex.whole();
      lex.skip();
      const kind = lex.word();
      if (kind !== 'n' && kind !== 'f') odd('a table’s row');
      if (entries.has(num)) odd('a row twice');
      entries.set(
        num,
        kind === 'n' ? { kind: 'at', at: offset, gen } : { kind: 'free' }
      );
    }
  }
  const trailer = lex.value();
  if (!(trailer instanceof Map)) return odd('no trailer');
  return { entries, trailer, end: lex.at };
}

async function streamAt(bytes: Uint8Array, at: number): Promise<Section> {
  const self = objectAt(bytes, at);
  const s = self.value;
  if (!(s instanceof PdfStream) || !isName(s.dict.get('Type'), 'XRef'))
    return odd('no cross-reference stream');
  const numbers = (v: PdfValue | undefined): number[] =>
    Array.isArray(v) && v.every((n) => Number.isInteger(n))
      ? (v as number[])
      : odd('numbers');
  const widths = numbers(s.dict.get('W'));
  const index = numbers(s.dict.get('Index') ?? [0, s.dict.get('Size') ?? -1]);
  if (widths.length !== 3 || index.length % 2) odd('its shape');
  const data = await contentsOf(s);
  const entries: Section['entries'] = new Map();
  let p = 0;
  const field = (width: number, none: number) => {
    if (!width) return none;
    let v = 0;
    for (let i = 0; i < width; i++) v = v * 256 + data[p++];
    return v;
  };
  for (let i = 0; i < index.length; i += 2)
    for (let num = index[i]; num < index[i] + index[i + 1]; num++) {
      if (p >= data.length) odd('rows missing');
      const kind = field(widths[0], 1);
      const a = field(widths[1], 0);
      const b = field(widths[2], 0);
      if (entries.has(num)) odd('a row twice');
      entries.set(
        num,
        kind === 0
          ? { kind: 'free' }
          : kind === 1
            ? { kind: 'at', at: a, gen: b }
            : kind === 2
              ? { kind: 'in', stream: a, index: b }
              : odd('a row')
      );
    }
  return { entries, trailer: s.dict, self, end: self.end };
}

export const isName = (v: unknown, name: string): boolean =>
  v instanceof PdfName && v.name === name;

/** The section at `at`, whichever kind it is */
export function sectionAt(bytes: Uint8Array, at: number): Promise<Section> {
  const lex = new Lexer(bytes, at);
  lex.skip();
  return lex.is('xref')
    ? Promise.resolve().then(() => tableAt(bytes, lex.at))
    : streamAt(bytes, lex.at);
}

/** "startxref 123 %%EOF" at `at`: the number, and where it ends */
export function startAt(
  bytes: Uint8Array,
  at: number
): { start: number; end: number } {
  const lex = new Lexer(bytes, at);
  lex.skip();
  if (!lex.take('startxref')) odd('no startxref');
  const start = lex.whole();
  while (SPACE.has(bytes[lex.at])) lex.at++;
  if (!lex.take('%%EOF')) odd('no end');
  return { start, end: lex.at };
}

/** White space from `at`: where it ends */
export function afterSpace(bytes: Uint8Array, at: number): number {
  while (at < bytes.length && SPACE.has(bytes[at])) at++;
  return at;
}

const latin = (b: Uint8Array) => {
  let s = '';
  for (const c of b) s += String.fromCharCode(c);
  return s;
};

export class Pdf {
  private objects = new Map<number, Promise<PdfObject>>();
  private streams = new Map<number, Promise<PdfValue[]>>();

  private constructor(
    readonly bytes: Uint8Array,
    /** Where its last cross-reference section is */
    readonly start: number,
    readonly trailer: PdfDict,
    readonly entries: Map<number, Entry>
  ) {}

  static async open(bytes: Uint8Array): Promise<Pdf> {
    const from = Math.max(0, bytes.length - 2048);
    const last = latin(bytes.subarray(from)).lastIndexOf('startxref');
    if (last < 0) odd('no startxref');
    const { start } = startAt(bytes, from + last);
    const entries: Pdf['entries'] = new Map();
    const seen = new Set<number>();
    let trailer: PdfDict | null = null;
    const add = async (at: number): Promise<PdfDict> => {
      if (seen.has(at) || at >= bytes.length) odd('sections in a circle');
      seen.add(at);
      const s = await sectionAt(bytes, at);
      // (the newest counts)
      for (const [num, e] of s.entries)
        if (!entries.has(num)) entries.set(num, e);
      return s.trailer;
    };
    for (let at: PdfValue | undefined = start; at !== undefined; ) {
      if (!Number.isInteger(at)) odd('a section’s place');
      const t: PdfDict = await add(at as number);
      trailer ??= t;
      // (a table for old readers, and a stream beside it)
      const beside = t.get('XRefStm');
      if (typeof beside === 'number') await add(beside);
      at = t.get('Prev');
    }
    return new Pdf(bytes, start, trailer!, entries);
  }

  /** The object with this number (null: there's none) */
  object(num: number): Promise<PdfObject> {
    let o = this.objects.get(num);
    if (!o) this.objects.set(num, (o = this.read(num)));
    return o;
  }

  private async read(num: number): Promise<PdfObject> {
    const e = this.entries.get(num);
    if (!e || e.kind === 'free') return null;
    if (e.kind === 'at') {
      const o = objectAt(this.bytes, e.at, (ref) => {
        const l = this.entries.get(ref.num);
        const n = l?.kind === 'at' && objectAt(this.bytes, l.at).value;
        return typeof n === 'number' ? n : odd('a stream’s length');
      });
      return o.num === num && o.gen === e.gen ? o.value : odd('another object');
    }
    let all = this.streams.get(e.stream);
    if (!all) this.streams.set(e.stream, (all = this.group(e.stream)));
    return (await all)[e.index] ?? null;
  }

  /** The objects kept together in a stream */
  private async group(num: number): Promise<PdfValue[]> {
    const s = await this.object(num);
    if (!(s instanceof PdfStream) || !isName(s.dict.get('Type'), 'ObjStm'))
      return odd('no object stream');
    const data = await contentsOf(s);
    const first = s.dict.get('First');
    const count = s.dict.get('N');
    if (typeof first !== 'number' || typeof count !== 'number')
      return odd('an object stream');
    const head = new Lexer(data, 0, first);
    const places = Array.from({ length: count }, () => {
      head.whole();
      return first + head.whole();
    });
    return places.map((at) => new Lexer(data, at).value());
  }

  /** The value itself, when it's a reference to it */
  async follow(v: PdfObject | undefined): Promise<PdfObject> {
    for (let i = 0; v instanceof PdfRef; i++) {
      if (i > 10) odd('references in a circle');
      v = await this.object(v.num);
    }
    return v ?? null;
  }

  async dict(v: PdfObject | undefined): Promise<PdfDict | null> {
    const d = await this.follow(v);
    return d instanceof Map ? d : null;
  }

  async array(v: PdfObject | undefined): Promise<PdfValue[] | null> {
    const a = await this.follow(v);
    return Array.isArray(a) ? a : null;
  }

  /** The pages' own objects, in order */
  async pages(): Promise<PdfRef[]> {
    const out: PdfRef[] = [];
    const seen = new Set<number>();
    const walk = async (v: PdfValue | undefined, depth: number) => {
      if (!(v instanceof PdfRef) || seen.has(v.num) || depth > DEEPEST)
        return odd('a page tree');
      seen.add(v.num);
      const node = await this.dict(v);
      const kids = node && (await this.array(node.get('Kids')));
      if (!node) odd('a page that isn’t there');
      if (kids) for (const k of kids) await walk(k, depth + 1);
      else out.push(v);
    };
    const root = await this.dict(this.trailer.get('Root'));
    await walk(root?.get('Pages'), 0);
    return out;
  }
}

/** A value as it's written in a file */
export function written(v: PdfValue): string {
  if (v === null) return 'null';
  if (typeof v === 'number') {
    // (no 1e-7: PDF has no such numbers)
    if (!Number.isFinite(v)) odd('a number');
    return Number.isInteger(v)
      ? v.toFixed(0)
      : v.toFixed(8).replace(/\.?0+$/, '');
  }
  if (typeof v === 'boolean') return String(v);
  const hex = (c: string) => c.charCodeAt(0).toString(16).padStart(2, '0');
  if (v instanceof PdfName)
    return `/${v.name.replace(/[^\w.+*-]/g, (c) => `#${hex(c)}`)}`;
  if (v instanceof PdfText) return `<${[...v.bytes].map(hex).join('')}>`;
  if (v instanceof PdfRef) return `${v.num} ${v.gen} R`;
  if (Array.isArray(v)) return `[${v.map(written).join(' ')}]`;
  return `<< ${[...v].map(([k, x]) => `${written(new PdfName(k))} ${written(x)}`).join(' ')} >>`;
}

/** The same value, however it's written */
export function same(a: PdfObject, b: PdfObject): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number')
    return Math.abs(a - b) < 1e-4;
  if (a instanceof PdfName) return b instanceof PdfName && a.name === b.name;
  if (a instanceof PdfText) return b instanceof PdfText && a.bytes === b.bytes;
  if (a instanceof PdfRef)
    return b instanceof PdfRef && a.num === b.num && a.gen === b.gen;
  if (a instanceof PdfStream)
    return (
      b instanceof PdfStream &&
      same(a.dict, b.dict) &&
      a.data.length === b.data.length &&
      a.data.every((x, i) => x === b.data[i])
    );
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => same(x, b[i]))
    );
  if (a instanceof Map)
    return (
      b instanceof Map &&
      a.size === b.size &&
      [...a].every(([k, v]) => b.has(k) && same(v, b.get(k)!))
    );
  return false;
}
