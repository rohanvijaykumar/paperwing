/**
 * A PDF sent to be signed has come back: what did the signer do to it? The
 * signing page adds what's filled in to the end of the file, so the file
 * begins with the very bytes that were sent, and only what was added has to
 * be looked at: it may fill in the fields that were marked, and nothing else.
 * Anything this doesn't know is a change: it never says that a file is as it
 * should be without having seen all that was added.
 *
 * (A file another app wrote anew is compared by its pages: rewritten.ts.)
 */
import {
  afterSpace,
  contentsOf,
  isName,
  objectAt,
  OddPdf,
  Pdf,
  PdfName,
  PdfRef,
  PdfStream,
  PdfText,
  same,
  sectionAt,
  startAt,
  wordsIn,
  type PdfDict,
  type PdfObject,
  type PdfValue,
} from './pdf-objects';
import { READ_ONLY } from './lock';
import type { RequestField, SignRequest } from './request';
import { calculated, groupOff, isAsked, numberIn } from './rules';

/** What's in the marked fields */
export interface Filled {
  /** Nothing at all is filled in */
  untouched: boolean;
  /** The fields that had to be filled in and aren't, as they're called */
  missing: string[];
  /** …and whose they are (places in the request's signers) */
  waiting: number[];
  /** What a signer filled in that a later one changed */
  redone: string[];
  /** Fields that had something in them already, which is something else now */
  replaced: string[];
  /** Who signed, by the names they filled in ('' if they didn't) */
  names: string[];
}

export type Returned =
  /** Only the marked fields were filled in */
  | { kind: 'filled'; filled: Filled }
  /** It doesn't begin with what was sent */
  | { kind: 'rewritten' }
  /** Something else was added (`why`, for the log) */
  | { kind: 'changed'; why: string };

export const beginsWith = (file: Uint8Array, start: Uint8Array): boolean => {
  if (file.length < start.length) return false;
  for (let i = 0; i < start.length; i++) if (file[i] !== start[i]) return false;
  return true;
};

class Changed extends Error {}
const changed = (why: string): never => {
  throw new Changed(why);
};

type Rect = [number, number, number, number];
const rectOf = (v: PdfObject | undefined): Rect | null =>
  Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number')
    ? ([
        Math.min(v[0] as number, v[2] as number),
        Math.min(v[1] as number, v[3] as number),
        Math.max(v[0] as number, v[2] as number),
        Math.max(v[1] as number, v[3] as number),
      ] as Rect)
    : null;
/** (the page writes a signature's box to a hundredth of a point) */
const NEAR = 0.6;
const within = (a: Rect, b: Rect) =>
  a[0] >= b[0] - NEAR &&
  a[1] >= b[1] - NEAR &&
  a[2] <= b[2] + NEAR &&
  a[3] <= b[3] + NEAR;

interface Field {
  name: string;
  /** Its object, and the ones it shows as (a field with one place is both) */
  num: number;
  widgets: { num: number; page: number; rect: Rect }[];
  type: string;
  flags: number;
  label: string;
  /** What was asked of it (null: it isn't one of the marked) */
  asked: RequestField | null;
}

const REQUIRED = 2;

/** The form's fields in the PDF that was sent */
async function fieldsOf(
  pdf: Pdf,
  pages: PdfRef[],
  request: SignRequest
): Promise<Field[]> {
  const pageOf = new Map<number, number>();
  for (const [i, p] of pages.entries()) {
    const page = await pdf.dict(p);
    for (const a of (await pdf.array(page?.get('Annots'))) ?? [])
      if (a instanceof PdfRef) pageOf.set(a.num, i);
  }
  const root = await pdf.dict(pdf.trailer.get('Root'));
  const form = await pdf.dict(root?.get('AcroForm'));
  const out: Field[] = [];
  const seen = new Set<number>();
  const walk = async (
    v: PdfValue,
    path: string[],
    above: { type: string; flags: number }
  ) => {
    if (!(v instanceof PdfRef) || seen.has(v.num)) return;
    seen.add(v.num);
    const d = await pdf.dict(v);
    if (!d) return;
    const t = await pdf.follow(d.get('T'));
    const name = t instanceof PdfText ? [...path, t.text] : path;
    const ft = await pdf.follow(d.get('FT'));
    const ff = await pdf.follow(d.get('Ff'));
    const mine = {
      type: ft instanceof PdfName ? ft.name : above.type,
      flags: typeof ff === 'number' ? ff : above.flags,
    };
    const kids = (await pdf.array(d.get('Kids'))) ?? [];
    const named: PdfValue[] = [];
    const places: { num: number; d: PdfDict }[] = [];
    for (const k of kids) {
      const kid = await pdf.dict(k);
      if (kid?.has('T')) named.push(k);
      else if (kid && k instanceof PdfRef) places.push({ num: k.num, d: kid });
    }
    for (const k of named) await walk(k, name, mine);
    if (named.length) return;
    if (!kids.length) places.push({ num: v.num, d });
    const widgets: Field['widgets'] = [];
    for (const p of places) {
      const rect = rectOf(await pdf.follow(p.d.get('Rect')));
      if (rect)
        widgets.push({ num: p.num, page: pageOf.get(p.num) ?? -1, rect });
    }
    const tip = await pdf.follow(d.get('TU'));
    const full = name.join('.');
    out.push({
      name: full,
      num: v.num,
      widgets,
      ...mine,
      label:
        (tip instanceof PdfText && tip.text.trim()) ||
        full.split('.').at(-1)!.replace(/_/g, ' '),
      asked: request.fields[full] ?? null,
    });
  };
  for (const f of (await pdf.array(form?.get('Fields'))) ?? [])
    await walk(f, [], { type: '', flags: 0 });
  return out;
}

/** What's in a field, as text ('' for nothing) */
async function valueOf(pdf: Pdf, f: Field): Promise<string> {
  const v = await pdf.follow((await pdf.dict(new PdfRef(f.num, 0)))?.get('V'));
  if (v instanceof PdfText) return v.text.trim();
  if (v instanceof PdfName) return v.name === 'Off' ? '' : v.name;
  if (Array.isArray(v))
    return v.map((x) => (x instanceof PdfText ? x.text : '')).join(', ');
  return v === null ? '' : 'signed';
}

/** The parts that were added, each read to its last byte: the objects in
 *  each are the ones its table lists, where it says they are */
async function readAdded(sent: Pdf, file: Uint8Array): Promise<number[]> {
  let at = sent.bytes.length;
  let before = sent.start;
  let least = Number(sent.trailer.get('Size')) || 0;
  /** Where each part ends */
  const parts: number[] = [];
  for (at = afterSpace(file, at); at < file.length; at = afterSpace(file, at)) {
    const objects = new Map<number, { at: number; gen: number }>();
    let section = null;
    while (!section) {
      const from = at;
      if (file[at] === 0x78 /* x */) {
        section = await sectionAt(file, at);
        break;
      }
      const o = objectAt(file, at);
      if (objects.has(o.num)) changed('an object twice');
      objects.set(o.num, { at: from, gen: o.gen });
      at = afterSpace(file, o.end);
      if (o.value instanceof PdfStream) {
        const type = o.value.dict.get('Type');
        if (isName(type, 'ObjStm')) changed('objects inside a stream');
        if (isName(type, 'XRef')) section = await sectionAt(file, from);
      }
    }
    for (const [num, e] of section.entries) {
      const had = sent.entries.get(num);
      if (e.kind === 'free') {
        // (one object taken out can be a page's whole text)
        if (had && had.kind !== 'free') changed('an object taken out');
        continue;
      }
      const o = objects.get(num);
      if (e.kind !== 'at' || o?.at !== e.at || o.gen !== e.gen)
        changed('a table that says otherwise');
      // (what refers to it says which edition it means)
      if (o!.gen !== (had?.kind === 'at' ? had.gen : 0))
        changed('another edition of an object');
      least = Math.max(least, num + 1);
    }
    for (const num of objects.keys())
      // (the stream may leave itself out)
      if (!section.entries.has(num) && num !== section.self?.num)
        changed('objects that aren’t listed');
    const { trailer } = section;
    // (readers may drop the objects past it)
    const size = trailer.get('Size');
    if (typeof size !== 'number' || size < least) return changed('its size');
    least = size;
    if (trailer.get('Prev') !== before) changed('another beginning');
    for (const key of ['Root', 'Info'])
      if (!same(trailer.get(key) ?? null, sent.trailer.get(key) ?? null))
        changed(`another ${key}`);
    if (trailer.has('Encrypt') || trailer.has('XRefStm'))
      changed('its trailer');
    const { start, end } = startAt(file, section.end);
    const here = section.self ? objects.get(section.self.num)!.at : at;
    if (start !== here) changed('another start');
    before = start;
    at = end;
    parts.push(end);
  }
  return parts;
}

/** Keys a filled in field may have changed */
const FIELD_KEYS = new Set(['V', 'I', 'AS', 'AP', 'M', 'MK']);
const STAMP_KEYS = new Set([
  'Type',
  'Subtype',
  'Rect',
  'F',
  'Border',
  'Rotate',
  'T',
  'AP',
  'CreationDate',
  'M',
]);
const FORM_KEYS = new Set([
  'Type',
  'Subtype',
  'FormType',
  'BBox',
  'Matrix',
  'Resources',
  'Length',
  'Filter',
  'DecodeParms',
]);

/** What PDF.js draws a typed answer with: its box and border, then text */
const BOX_WORDS = new Set(['BMC', 'q', 'g', 'rg', 'k', 'G', 'RG', 'K', 'w']);
const BOX_SHAPES = new Set(['re', 'f', 'S', 'W', 'n']);
const TEXT_WORDS = new Set(['Tf', 'Tm', 'Td', 'TD', 'TL', 'Tc', 'Tw', 'Tz']);
const COLOR_WORDS = new Set(['g', 'rg', 'k', 'G', 'RG', 'K']);
/** What puts ink on the page */
const PAINTS = new Set(['f', 'F', 'f*', 'S', 's', 'B', 'B*', 'b', 'b*', 'Do']);

const COMBO = 1 << 17;
const packed = (s: string) => s.replace(/\s+/g, '');

/** Whether `shown` is how `value` is written: the same, or the same number
 *  with its commas, currency or percent sign */
export function sameAnswer(shown: string, value: string): boolean {
  if (packed(shown) === packed(value)) return true;
  if (!/^-?\d*\.?\d+$/.test(value)) return false;
  // (nothing else beside it but a sign or a currency's few letters)
  if (shown.replace(/[\d\s.,'’()\u00a0-]/g, '').length > 4) return false;
  const n = Number(value);
  const is = (m: number) => Math.abs(m - n) < 1e-6 * Math.max(1, Math.abs(n));
  return [true, false].some((comma) => {
    const m = numberIn(shown, comma);
    return is(m) || (shown.includes('%') && is(m / 100));
  });
}

class Check {
  /** New objects that something allowed uses */
  readonly used = new Set<number>();
  /** Signature fields' places with a signature put over them */
  readonly stamped = new Set<number>();

  constructor(
    private sent: Pdf,
    private now: Pdf,
    private fields: Field[],
    private pages: PdfRef[],
    private request: SignRequest
  ) {}

  private isNew = (num: number) => !this.sent.entries.has(num);

  /** What's drawn in a field or a signature: only ever inside its box, as
   *  PDF fits it there. It may use new objects, which count as seen */
  private async drawing(v: PdfValue | undefined): Promise<PdfStream> {
    if (!(v instanceof PdfRef)) return changed('how a field looks');
    const s = await this.now.object(v.num);
    if (!(s instanceof PdfStream) || !isName(s.dict.get('Subtype'), 'Form'))
      return changed('how a field looks');
    for (const k of s.dict.keys())
      if (!FORM_KEYS.has(k)) changed(`/${k} in a drawing`);
    await this.use(v);
    return s;
  }

  /** A typed answer has to show what it says: another app may print how it
   *  looks, and Paperwing shows its value. (An answer in letters its font
   *  doesn't have comes without a drawing, for readers to make.) */
  private async typed(s: PdfStream, f: Field) {
    const lines: string[] = [];
    let part: 'box' | 'text' | 'end' = 'box';
    for (const { word, before } of wordsIn(await contentsOf(s))) {
      if (part === 'box' && word === 'BT') part = 'text';
      else if (part === 'text' && word === 'ET') part = 'end';
      else if (part === 'end' && (word === 'Q' || word === 'EMC')) continue;
      else if (part === 'box' && (BOX_WORDS.has(word) || BOX_SHAPES.has(word)))
        continue;
      else if (
        part === 'text' &&
        (TEXT_WORDS.has(word) || COLOR_WORDS.has(word))
      )
        continue;
      else if (part === 'text' && word === 'Tj') {
        const t = before.at(-1);
        if (!(t instanceof PdfText)) return changed('how an answer looks');
        lines.push(t.bytes);
      } else changed(`${word} in an answer`);
    }
    if (!(await this.readable(s, f))) return;
    const read = lines.map((l) =>
      new TextDecoder('windows-1252').decode(
        Uint8Array.from(l, (c) => c.charCodeAt(0))
      )
    );
    const field = await this.now.dict(new PdfRef(f.num, 0));
    const v = await this.now.follow(field?.get('V'));
    const values = (Array.isArray(v) ? v : [v]).map((x) =>
      x instanceof PdfText ? x.text : ''
    );
    if (f.type !== 'Ch') {
      if (!sameAnswer(read.join(''), values.join('')))
        changed('an answer that shows something else');
      return;
    }
    // (a choice is kept by its code, and shown by its name)
    const options = (await this.sent.array(field?.get('Opt'))) ?? [];
    const shown = new Map<string, string>();
    for (const o of options) {
      const [code, name] = Array.isArray(o) ? o : [o, o];
      if (code instanceof PdfText && name instanceof PdfText)
        shown.set(packed(code.text), packed(name.text));
    }
    const all = packed(read.join(''));
    const ok =
      f.flags & COMBO
        ? values.some((x) => all === packed(x) || all === shown.get(packed(x)))
        : read.every((l) => [...shown.values()].includes(packed(l)));
    if (!ok) changed('an answer that shows something else');
  }

  /** Whether the answer's font writes letters as Windows does: the one a
   *  form Paperwing made has. With another, only what it's drawn with is
   *  looked at */
  private async readable(s: PdfStream, f: Field): Promise<boolean> {
    const at = async (from: PdfObject | undefined, name: string) =>
      (await this.now.dict(from))?.get(name);
    const fonts = await this.now.dict(
      await at(s.dict.get('Resources'), 'Font')
    );
    let plain = true;
    for (const v of fonts?.values() ?? []) {
      // (a font of the signer's could show any letter for any other)
      if (!(v instanceof PdfRef) || this.isNew(v.num))
        return changed(`another font in ${f.name}`);
      const encoding = await this.now.follow(await at(v, 'Encoding'));
      const type = await this.now.follow(await at(v, 'Subtype'));
      plain &&= isName(encoding, 'WinAnsiEncoding') && !isName(type, 'Type0');
    }
    return plain;
  }

  /** Whether a signature's drawing has anything in it */
  private async inked(s: PdfStream): Promise<boolean> {
    for (const { word } of wordsIn(await contentsOf(s)))
      if (PAINTS.has(word)) return true;
    return false;
  }

  private async use(v: PdfObject | undefined, depth = 0): Promise<void> {
    if (depth > 40) changed('drawings in drawings');
    if (v instanceof PdfRef) {
      if (!this.isNew(v.num) || this.used.has(v.num)) return;
      if (v.gen) changed('another edition of an object');
      this.used.add(v.num);
      return this.use(await this.now.object(v.num), depth + 1);
    }
    if (v instanceof PdfStream) return this.use(v.dict, depth + 1);
    for (const x of Array.isArray(v) ? v : v instanceof Map ? v.values() : [])
      await this.use(x, depth + 1);
  }

  /** A field's object, or one of its places */
  private async field(was: PdfDict, is: PdfDict, f: Field) {
    const keys = new Set([...was.keys(), ...is.keys()]);
    for (const k of keys) {
      const a = was.get(k) ?? null;
      const b = is.get(k) ?? null;
      if (same(a, b)) continue;
      // (the page locks what was filled in: that, and no other flag)
      if (k === 'Ff' && is.has('T') && b === (f.flags | READ_ONLY)) continue;
      if (!FIELD_KEYS.has(k)) changed(`/${k} of a field`);
      const button = f.type === 'Btn';
      if (k === 'V') {
        // (a certificate's signature isn't what the page adds)
        if (f.type === 'Sig') changed('a signature of another kind');
        const list =
          f.type === 'Ch' &&
          Array.isArray(b) &&
          b.every((x) => x instanceof PdfText);
        if (!(button ? b instanceof PdfName : b instanceof PdfText || list))
          changed('a value of another kind');
      } else if (k === 'I') {
        // (which options of a list are picked)
        const picked: PdfValue[] = Array.isArray(b) ? b : b === null ? [] : [b];
        if (f.type !== 'Ch' || !picked.every((n) => Number.isInteger(n)))
          changed('what’s picked');
      } else if (k === 'AS') {
        if (!button || !(b instanceof PdfName)) changed('its state');
      } else if (k === 'M') {
        if (!(b instanceof PdfText)) changed('its date');
      } else if (k === 'MK') {
        const old = await this.sent.dict(a);
        if (b !== null && !(b instanceof Map)) changed('its colours');
        for (const [key, v] of b instanceof Map ? b : new Map())
          if (!same(v, (await this.sent.follow(old?.get(key))) as PdfValue))
            changed('its colours');
      } else if (k === 'AP') {
        // (without one, a reader draws the value itself)
        if (b === null) continue;
        if (!(b instanceof Map) || b.size !== 1) return changed('its looks');
        // (a button's looks are what it can be: only which one changes)
        if (button) changed('its looks');
        const s = await this.drawing(b.get('N'));
        if (f.type === 'Tx' || f.type === 'Ch') await this.typed(s, f);
      }
    }
  }

  /** A checkbox or a radio button has to look as it's kept */
  private async buttons() {
    for (const f of this.fields) {
      if (!f.asked || f.type !== 'Btn') continue;
      const looks = async (pdf: Pdf): Promise<string[]> =>
        Promise.all(
          f.widgets.map(async (w) => {
            const s = (await pdf.dict(new PdfRef(w.num, 0)))?.get('AS');
            return s instanceof PdfName && s.name !== 'Off' ? s.name : '';
          })
        );
      const [was, is] = [await looks(this.sent), await looks(this.now)];
      const value = await valueOf(this.now, f);
      if (
        value === (await valueOf(this.sent, f)) &&
        was.join('/') === is.join('/')
      )
        continue;
      const on = is.filter(Boolean);
      if (value ? !on.length || on.some((s) => s !== value) : on.length)
        changed('a box that isn’t as it looks');
    }
  }

  /** What was added to a page: signatures, each inside a marked field */
  private async page(was: PdfDict, is: PdfDict, index: number) {
    for (const k of new Set([...was.keys(), ...is.keys()]))
      if (k !== 'Annots' && !same(was.get(k) ?? null, is.get(k) ?? null))
        changed(`/${k} of page ${index + 1}`);
    const old = (await this.sent.array(was.get('Annots'))) ?? [];
    const all = (await this.now.array(is.get('Annots'))) ?? [];
    if (!old.every((a, i) => same(a, all[i] ?? null)))
      changed(`what’s on page ${index + 1}`);
    for (const a of all.slice(old.length)) await this.stamp(a, index);
  }

  private async stamp(ref: PdfValue, index: number) {
    if (!(ref instanceof PdfRef) || !this.isNew(ref.num) || ref.gen)
      return changed('something put on a page');
    const d = await this.now.object(ref.num);
    if (!(d instanceof Map) || !isName(d.get('Subtype'), 'Stamp'))
      return changed('something put on a page');
    for (const k of d.keys())
      if (!STAMP_KEYS.has(k)) changed(`/${k} on a signature`);
    const rect = rectOf(d.get('Rect'));
    const over = this.fields.flatMap((f) =>
      f.asked && f.type === 'Sig'
        ? f.widgets.filter(
            (w) => w.page === index && rect && within(rect, w.rect)
          )
        : []
    );
    if (!over.length) changed('a signature outside its field');
    // (shown and printed, as the page makes them: 4)
    if (d.get('F') !== 4 || rect![0] >= rect![2] || rect![1] >= rect![3])
      changed('a signature that isn’t seen');
    const ap = d.get('AP');
    if (!(ap instanceof Map) || ap.size !== 1) return changed('a signature');
    this.used.add(ref.num);
    if (!(await this.inked(await this.drawing(ap.get('N')))))
      changed('a signature with nothing in it');
    for (const w of over) this.stamped.add(w.num);
  }

  /** The form, or the document that has it: its readers may be asked to
   *  draw the values themselves */
  private form(was: PdfDict, is: PdfDict) {
    for (const k of new Set([...was.keys(), ...is.keys()])) {
      if (same(was.get(k) ?? null, is.get(k) ?? null)) continue;
      if (k !== 'NeedAppearances' || is.get(k) !== true)
        changed(`/${k} of the form`);
    }
  }

  /** `once`: new objects that were used when they were added */
  async objects(once = new Set<number>()) {
    const root = await this.sent.dict(this.sent.trailer.get('Root'));
    const form = root?.get('AcroForm');
    const from = this.sent.bytes.length;
    const added = [...this.now.entries].filter(
      ([, e]) => e.kind === 'at' && e.at >= from
    );
    const sections = new Set<number>();
    for (const [num] of added) {
      const is = await this.now.object(num);
      if (is instanceof PdfStream && isName(is.dict.get('Type'), 'XRef')) {
        sections.add(num);
        continue;
      }
      if (this.isNew(num)) continue;
      const was = await this.sent.object(num);
      if (same(was, is)) continue;
      if (!(was instanceof Map) || !(is instanceof Map))
        return changed('something in the document');
      const page = this.pages.findIndex((p) => p.num === num);
      const f = this.fields.find(
        (x) =>
          x.asked && (x.num === num || x.widgets.some((w) => w.num === num))
      );
      if (page >= 0) await this.page(was, is, page);
      else if (f && (!(f.flags & READ_ONLY) || f.asked!.calc))
        await this.field(was, is, f);
      else if (form instanceof PdfRef && form.num === num) this.form(was, is);
      else changed(f ? 'a field that’s locked' : 'something else');
    }
    for (const [num] of added)
      if (
        this.isNew(num) &&
        !this.used.has(num) &&
        !once.has(num) &&
        !sections.has(num)
      )
        changed('something that isn’t used');
    await this.buttons();
  }

  async filled(): Promise<Filled> {
    const marked = this.fields.filter(
      (f) => f.asked && (!(f.flags & READ_ONLY) || f.asked.calc)
    );
    const states: State[] = [];
    for (const f of marked) {
      const was = await valueOf(this.sent, f);
      const is = await valueOf(this.now, f);
      states.push({
        f,
        was,
        is,
        full:
          f.type === 'Sig'
            ? !!is ||
              (f.widgets.length > 0 &&
                f.widgets.every((w) => this.stamped.has(w.num)))
            : !!is,
      });
    }
    if (offTotals(states)) changed('a total that isn’t the sum');
    return summary(states, this.request);
  }
}

/** A marked field, before and after */
export interface State {
  f: {
    name: string;
    label: string;
    type: string;
    flags: number;
    asked: RequestField | null;
  };
  full: boolean;
  was: string;
  is: string;
}

/** Whether a total says something else than its fields come to */
export function offTotals(states: State[]): boolean {
  const answers = (name: string) =>
    states.find((s) => s.f.name === name)?.is ?? '';
  return states.some(({ f, is, was }) => {
    if (!f.asked?.calc || !is || is === was) return false;
    const total = calculated(f.asked.calc, answers);
    return !total || Math.abs(numberIn(is) - Number(total)) > 0.005;
  });
}

/** The marked fields' states, summed up (the same for a rewritten file) */
export function summary(states: State[], request: SignRequest): Filled {
  const typed = states.filter((s) => !s.f.asked?.calc);
  // (as the page has it: a signature that's in it, or what's ticked or typed)
  const answers = (name: string) => {
    const s = states.find((x) => x.f.name === name);
    return s && s.f.type === 'Sig' ? (s.full ? 'signed' : '') : (s?.is ?? '');
  };
  const asked = typed.filter((s) => isAsked(request.fields, s.f.name, answers));
  const whose = (s: State) => s.f.asked?.signer ?? 0;
  // (nothing of theirs marked as required: the signatures, as on the page)
  const needed = request.signers.flatMap((_, i) => {
    const own = asked.filter((s) => whose(s) === i);
    const required = own.filter((s) => s.f.flags & REQUIRED);
    return required.length ? required : own.filter((s) => s.f.type === 'Sig');
  });
  const names = (list: State[]) => [...new Set(list.map((s) => s.f.label))];
  const missing = needed.filter((s) => !s.full);
  // (of a group of checkboxes, all are named)
  for (const g of request.groups ?? []) {
    const own = asked.filter((s) => g.fields.includes(s.f.name));
    const least = Math.min(g.min, own.length);
    if (own.length && groupOff({ ...g, min: least }, answers))
      missing.push(...own.filter((s) => !s.is));
  }
  return {
    untouched: !states.some((s) =>
      s.f.type === 'Sig' ? s.full : s.is !== s.was
    ),
    missing: names(missing),
    waiting: [...new Set(missing.map(whose))].sort((a, b) => a - b),
    redone: [],
    replaced: names(
      typed.filter((s) => s.f.type !== 'Sig' && s.was && s.is !== s.was)
    ),
    names: request.signers.map(
      (_, i) =>
        typed.find(
          (s) =>
            whose(s) === i &&
            s.f.asked?.role === 'name' &&
            s.is &&
            s.f.type === 'Tx'
        )?.is ?? ''
    ),
  };
}

/** What was done to `sent` to make `file` */
export async function checkReturned(
  sent: Uint8Array,
  file: Uint8Array,
  request: SignRequest
): Promise<Returned> {
  if (!beginsWith(file, sent)) return { kind: 'rewritten' };
  // (ours: read as strictly, but it's no fault of the signer's)
  const before = await Pdf.open(sent);
  const pages = await before.pages();
  const fields = await fieldsOf(before, pages, request);
  try {
    const parts = await readAdded(before, file);
    // Added to more than once (by the next signer, or to put something
    // right): each time by the same rules. How a field looked before it was
    // changed again stays in the file, used by nothing now
    const once = new Set<number>();
    const redone: string[] = [];
    if (parts.length > 1) {
      let was = before;
      const signed = new Set<number>();
      for (const end of parts) {
        const is = await Pdf.open(file.subarray(0, end));
        const step = new Check(was, is, fields, pages, request);
        await step.objects();
        for (const num of step.used) once.add(num);
        // (someone who signs later can't sign over it unseen)
        for (const num of step.stamped)
          if (signed.has(num))
            redone.push(
              fields.find((f) => f.widgets.some((w) => w.num === num))!.label
            );
        for (const num of step.stamped) signed.add(num);
        if (was !== before && request.signers.length > 1)
          redone.push(...(await step.filled()).replaced);
        was = is;
      }
    }
    const now = await Pdf.open(file);
    const check = new Check(before, now, fields, pages, request);
    await check.objects(once);
    const filled = await check.filled();
    filled.redone = [...new Set(redone)];
    return { kind: 'filled', filled };
  } catch (err) {
    if (err instanceof Changed || err instanceof OddPdf)
      return { kind: 'changed', why: err.message };
    throw err;
  }
}
