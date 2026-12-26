/**
 * Prepare a form: a field's Format, Validate and Calculate settings (its
 * Properties tabs), and the scripts they're kept as in the PDF. Each is a
 * call to one of the standard AF functions, written into the field's
 * additional actions (/AA): /F formats what's shown, /K checks each
 * keystroke, /V validates the value and /C works it out. The calls are
 * written character for character in their standard form, so apps that
 * run form scripts (Chrome and Firefox's pdf.js too) all run them; and a
 * field's scripts are read back into the settings that made them (anything
 * else is kept as a custom script).
 *
 * Simplified field notation ("Price * Qty") is kept in its standard form: a
 * comment holding the notation, then the JavaScript it stands for.
 */

/** Separator styles, by AFNumber_Format's sepStyle */
export const SEPARATORS = [
  { value: 0, label: '1,234.56' },
  { value: 1, label: '1234.56' },
  { value: 2, label: '1.234,56' },
  { value: 3, label: '1234,56' },
  { value: 4, label: "1'234.56" },
] as const;
export type SepStyle = 0 | 1 | 2 | 3 | 4;

/** Currency symbols offered (the standard list, and a few more in wide use) */
export const CURRENCIES: { value: string; label: string }[] = [
  { value: '', label: 'None' },
  { value: '$', label: 'Dollar ($)' },
  { value: '€', label: 'Euro (€)' },
  { value: '£', label: 'Pound (£)' },
  { value: '¥', label: 'Yen (¥)' },
  { value: '₹', label: 'Rupee (₹)' },
  { value: '₩', label: 'Won (₩)' },
  { value: 'CHF', label: 'Swiss franc (CHF)' },
  { value: 'kr', label: 'Krona or krone (kr)' },
  { value: 'R$', label: 'Real (R$)' },
  { value: 'R', label: 'Rand (R)' },
];

export type SymbolPlace = 'before-space' | 'before' | 'after-space' | 'after';
export const SYMBOL_PLACES: { value: SymbolPlace; label: string }[] = [
  { value: 'before', label: 'Before number, no space' },
  { value: 'before-space', label: 'Before number, with space' },
  { value: 'after', label: 'After number, no space' },
  { value: 'after-space', label: 'After number, with space' },
];

/** The standard time formats (and AFTime_Format's numbers for them) */
export const TIME_FORMATS = ['HH:MM', 'h:MM tt', 'HH:MM:ss', 'h:MM:ss tt'];

/** AFDate_Format's numbered formats (old forms use them) */
const OLD_DATE_FORMATS = [
  'm/d',
  'm/d/yy',
  'mm/dd/yy',
  'mm/yy',
  'd-mmm',
  'd-mmm-yy',
  'dd-mmm-yy',
  'yy-mm-dd',
  'mmm-yy',
  'mmmm-yy',
  'mmm d, yyyy',
  'mmmm d, yyyy',
  'm/d/yy h:MM tt',
  'm/d/yy HH:MM',
];

export type Special = 'zip' | 'zip4' | 'phone' | 'ssn' | 'mask';
/** Special formats, by AFSpecial_Format's number */
export const SPECIALS: { value: Special; label: string }[] = [
  { value: 'zip', label: 'Zip code' },
  { value: 'zip4', label: 'Zip code + 4' },
  { value: 'phone', label: 'Phone number' },
  { value: 'ssn', label: 'Social Security number' },
  { value: 'mask', label: 'Arbitrary mask' },
];
const SPECIAL_NUMBERS: Special[] = ['zip', 'zip4', 'phone', 'ssn'];

export type FieldFormat =
  | { kind: 'none' }
  | {
      kind: 'number';
      decimals: number;
      sep: SepStyle;
      /** AFNumber_Format's negStyle: 1 red, 2 parentheses, 3 both */
      neg: 0 | 1 | 2 | 3;
      /** '' for none */
      currency: string;
      place: SymbolPlace;
    }
  | { kind: 'percent'; decimals: number; sep: SepStyle }
  | { kind: 'date'; pattern: string }
  | { kind: 'time'; pattern: string }
  | { kind: 'special'; special: Special; mask: string }
  | { kind: 'custom'; format: string; keystroke: string };

export type FormatKind = FieldFormat['kind'];

export const FORMAT_KINDS: { value: FormatKind; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'number', label: 'Number' },
  { value: 'percent', label: 'Percentage' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
  { value: 'special', label: 'Special' },
  { value: 'custom', label: 'Custom' },
];

export type FieldValidate =
  | { kind: 'none' }
  /** A bound left empty (null) isn't checked */
  | { kind: 'range'; min: number | null; max: number | null }
  | { kind: 'custom'; script: string };

export type SimpleOp = 'SUM' | 'PRD' | 'AVG' | 'MIN' | 'MAX';
export const SIMPLE_OPS: { value: SimpleOp; label: string }[] = [
  { value: 'SUM', label: 'sum (+)' },
  { value: 'PRD', label: 'product (x)' },
  { value: 'AVG', label: 'average' },
  { value: 'MIN', label: 'minimum' },
  { value: 'MAX', label: 'maximum' },
];

export type FieldCalculate =
  | { kind: 'none' }
  | { kind: 'simple'; op: SimpleOp; fields: string[] }
  | { kind: 'sfn'; expr: string }
  | { kind: 'custom'; script: string };

/** A new setting of each kind, with its defaults */
export function defaultFormat(kind: FormatKind): FieldFormat {
  switch (kind) {
    case 'number':
      return {
        kind,
        decimals: 2,
        sep: 0,
        neg: 0,
        currency: '',
        place: 'before',
      };
    case 'percent':
      return { kind, decimals: 2, sep: 0 };
    case 'date':
      return { kind, pattern: 'mm/dd/yyyy' };
    case 'time':
      return { kind, pattern: 'HH:MM' };
    case 'special':
      return { kind, special: 'zip', mask: '' };
    case 'custom':
      return { kind, format: '', keystroke: '' };
    default:
      return { kind: 'none' };
  }
}

/* Writing ---------------------------------------------------------------- */

/** A JavaScript string literal: quotes, backslashes, control characters
 *  and anything past ASCII escaped (so the script is plain
 *  ASCII) */
export function jsString(s: string): string {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === '"' || ch === '\\') out += `\\${ch}`;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 0x20 || c > 0x7e) {
      // (astral characters as their two halves, as JavaScript reads them)
      for (let i = 0; i < ch.length; i++)
        out += `\\u${ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`;
    } else out += ch;
  }
  return out + '"';
}

const num = (n: number) => String(Number.isFinite(n) ? n : 0);

/** The currency string and whether it goes first, as AFNumber_Format
 *  takes them (a space is part of the string) */
function currencyArgs(f: Extract<FieldFormat, { kind: 'number' }>) {
  const symbol = f.currency;
  if (!symbol) return { str: '', prepend: true };
  switch (f.place) {
    case 'before-space':
      return { str: `${symbol} `, prepend: true };
    case 'after':
      return { str: symbol, prepend: false };
    case 'after-space':
      return { str: ` ${symbol}`, prepend: false };
    default:
      return { str: symbol, prepend: true };
  }
}

/** The format (/F) and keystroke (/K) scripts for a format; empty when
 *  there's none */
export function formatScripts(f: FieldFormat): { F: string; K: string } {
  switch (f.kind) {
    case 'number': {
      const { str, prepend } = currencyArgs(f);
      const args = `${num(f.decimals)}, ${f.sep}, ${f.neg}, 0, ${jsString(str)}, ${prepend}`;
      return {
        F: `AFNumber_Format(${args});`,
        K: `AFNumber_Keystroke(${args});`,
      };
    }
    case 'percent':
      return {
        F: `AFPercent_Format(${num(f.decimals)}, ${f.sep});`,
        K: `AFPercent_Keystroke(${num(f.decimals)}, ${f.sep});`,
      };
    case 'date':
      return {
        F: `AFDate_FormatEx(${jsString(f.pattern)});`,
        K: `AFDate_KeystrokeEx(${jsString(f.pattern)});`,
      };
    case 'time':
      return {
        F: `AFTime_FormatEx(${jsString(f.pattern)});`,
        K: `AFTime_KeystrokeEx(${jsString(f.pattern)});`,
      };
    case 'special':
      // An arbitrary mask is only checked as it's typed: it has no
      // format script
      if (f.special === 'mask')
        return f.mask
          ? { F: '', K: `AFSpecial_KeystrokeEx(${jsString(f.mask)});` }
          : { F: '', K: '' };
      return {
        F: `AFSpecial_Format(${SPECIAL_NUMBERS.indexOf(f.special)});`,
        K: `AFSpecial_Keystroke(${SPECIAL_NUMBERS.indexOf(f.special)});`,
      };
    case 'custom':
      return { F: f.format, K: f.keystroke };
    default:
      return { F: '', K: '' };
  }
}

/** The validation (/V) script; empty when there's none */
export function validateScript(v: FieldValidate): string {
  if (v.kind === 'range') {
    if (v.min === null && v.max === null) return '';
    return `AFRange_Validate(${v.min !== null}, ${num(v.min ?? 0)}, ${v.max !== null}, ${num(v.max ?? 0)});`;
  }
  if (v.kind === 'custom') return v.script;
  return '';
}

/** The calculation (/C) script; empty when there's none (or the notation
 *  can't be read: sfnToJs says why) */
export function calculateScript(c: FieldCalculate): string {
  if (c.kind === 'simple') {
    if (!c.fields.length) return '';
    return `AFSimple_Calculate(${jsString(c.op)}, new Array (${c.fields.map(jsString).join(', ')}));`;
  }
  if (c.kind === 'sfn') {
    const expr = c.expr.trim();
    if (!expr) return '';
    const res = sfnToJs(expr);
    if ('error' in res) return '';
    // (the comment can't hold "*/", which would end it early)
    return `/** BVCALC ${expr.replace(/\*\//g, '* /')} EVCALC **/ event.value = ${res.js}`;
  }
  if (c.kind === 'custom') return c.script;
  return '';
}

/* Simplified field notation ---------------------------------------------- */

type Tok =
  | { t: 'num'; v: string; at: number }
  | { t: 'name'; v: string; at: number }
  | { t: 'op'; v: string; at: number };

function tokenize(src: string): Tok[] | { error: string } {
  const out: Tok[] = [];
  let i = 0;
  const isNameStart = (c: string) => /[\p{L}_]/u.test(c);
  const isNamePart = (c: string) => /[\p{L}\p{N}_]/u.test(c);
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if ('+-*/()'.includes(c)) {
      out.push({ t: 'op', v: c, at: i });
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!m) return { error: `“${c}” at position ${i + 1} isn't a number` };
      out.push({ t: 'num', v: m[1], at: i });
      i += m[1].length;
      if (i < src.length && (isNameStart(src[i]) || src[i] === '\\'))
        return {
          error: `A field name can't start with a digit (position ${i - m[1].length + 1}). Put a backslash before it, as in \\1st`,
        };
      continue;
    }
    if (isNameStart(c) || c === '\\') {
      const at = i;
      let name = '';
      while (i < src.length) {
        const d = src[i];
        if (d === '\\') {
          if (i + 1 >= src.length)
            return { error: 'A backslash at the end has nothing to escape' };
          name += src[i + 1];
          i += 2;
        } else if (isNamePart(d)) {
          name += d;
          i++;
        } else break;
      }
      out.push({ t: 'name', v: name, at });
      continue;
    }
    return {
      error: `“${c}” at position ${i + 1} can't be used. Put a backslash before spaces and punctuation in field names, as in Unit\\ price`,
    };
  }
  return out;
}

/**
 * Simplified field notation as JavaScript, turned into a calculation: each
 * field name becomes its value as a number. Field names with spaces or
 * punctuation have them escaped with a backslash ("Unit\ price", "Item\.1").
 */
export function sfnToJs(
  src: string
): { js: string; fields: string[] } | { error: string } {
  const toks = tokenize(src);
  if (!Array.isArray(toks)) return toks;
  if (!toks.length)
    return { error: 'Type a calculation, such as Price * Quantity' };
  let p = 0;
  const fields: string[] = [];
  const peek = () => toks[p];
  const fail = (msg: string): never => {
    throw new SyntaxError(msg);
  };
  const where = (t?: Tok) => (t ? ` at position ${t.at + 1}` : ' at the end');
  // expr := term (('+'|'-') term)* ; term := factor (('*'|'/') factor)*
  const expr = (): string => {
    let s = term();
    while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = toks[p++].v;
      s += ` ${op} ${term()}`;
    }
    return s;
  };
  const term = (): string => {
    let s = factor();
    while (peek()?.t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = toks[p++].v;
      s += ` ${op} ${factor()}`;
    }
    return s;
  };
  const factor = (): string => {
    const t = toks[p];
    if (!t) return fail('The calculation ends too soon');
    if (t.t === 'num') {
      p++;
      return t.v;
    }
    if (t.t === 'name') {
      p++;
      if (!fields.includes(t.v)) fields.push(t.v);
      return `AFMakeNumber(getField(${jsString(t.v)}).value)`;
    }
    if (t.v === '(') {
      p++;
      const inner = expr();
      if (peek()?.v !== ')') fail(`A “)” is missing${where(peek())}`);
      p++;
      return `(${inner})`;
    }
    if (t.v === '-' || t.v === '+') {
      p++;
      return `${t.v}${factor()}`;
    }
    return fail(`“${t.v}”${where(t)} is out of place`);
  };
  try {
    const js = expr();
    if (p < toks.length)
      fail(`“${toks[p].v}”${where(toks[p])} is out of place`);
    return { js, fields };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** A field name as simplified field notation writes it (spaces and
 *  punctuation escaped) */
export function sfnName(name: string): string {
  let out = '';
  for (const [i, ch] of [...name].entries())
    out +=
      /[\p{L}_]/u.test(ch) || (i > 0 && /\p{N}/u.test(ch)) ? ch : `\\${ch}`;
  return out;
}

/* Reading ---------------------------------------------------------------- */

type Arg = number | boolean | string | Arg[];

/** One call of a function with literal arguments, the whole script
 *  ("AFNumber_Format(2, 0, 0, 0, "$", true);"); null for anything else */
export function parseCall(script: string): { fn: string; args: Arg[] } | null {
  const s = script.trim();
  const m = /^([A-Za-z_][\w]*)\s*\(/.exec(s);
  if (!m) return null;
  let i = m[0].length;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const value = (): Arg | undefined => {
    ws();
    const c = s[i];
    if (c === '"' || c === "'") {
      let out = '';
      i++;
      while (i < s.length && s[i] !== c) {
        if (s[i] === '\\') {
          const e = s[++i];
          if (e === 'n') out += '\n';
          else if (e === 'r') out += '\r';
          else if (e === 't') out += '\t';
          else if (e === 'u') {
            out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16));
            i += 4;
          } else if (e === 'x') {
            out += String.fromCharCode(parseInt(s.slice(i + 1, i + 3), 16));
            i += 2;
          } else out += e;
          i++;
        } else out += s[i++];
      }
      if (s[i] !== c) return undefined;
      i++;
      return out;
    }
    const lit = /^(true|false|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(
      s.slice(i)
    );
    if (lit) {
      i += lit[1].length;
      return lit[1] === 'true'
        ? true
        : lit[1] === 'false'
          ? false
          : Number(lit[1]);
    }
    const arr = /^(?:new\s+Array\s*\(|\[)/.exec(s.slice(i));
    if (arr) {
      const close = arr[0].endsWith('(') ? ')' : ']';
      i += arr[0].length;
      const items = list(close);
      return items ?? undefined;
    }
    return undefined;
  };
  const list = (close: string): Arg[] | null => {
    const out: Arg[] = [];
    ws();
    if (s[i] === close) {
      i++;
      return out;
    }
    for (;;) {
      const v = value();
      if (v === undefined) return null;
      out.push(v);
      ws();
      if (s[i] === ',') {
        i++;
        continue;
      }
      if (s[i] === close) {
        i++;
        return out;
      }
      return null;
    }
  };
  const args = list(')');
  if (!args) return null;
  ws();
  if (s[i] === ';') i++;
  ws();
  return i === s.length ? { fn: m[1], args } : null;
}

const isNum = (a: Arg | undefined): a is number => typeof a === 'number';
const sepOf = (a: Arg | undefined): SepStyle | null =>
  isNum(a) && Number.isInteger(a) && a >= 0 && a <= 4 ? (a as SepStyle) : null;
const truthy = (a: Arg | undefined) =>
  a === true || (typeof a === 'number' && a !== 0) || a === 'true';

/** The format a field's /F and /K scripts make; Custom (with the scripts)
 *  when they aren't one of the standard ones */
export function parseFormat(F = '', K = ''): FieldFormat {
  const f = F.trim();
  const k = K.trim();
  if (!f && !k) return { kind: 'none' };
  const custom: FieldFormat = { kind: 'custom', format: F, keystroke: K };
  const fc = f ? parseCall(f) : null;
  const kc = k ? parseCall(k) : null;
  // An arbitrary mask: a keystroke script alone (or with a format script
  // that does the same, as some tools write it)
  if (
    kc?.fn === 'AFSpecial_KeystrokeEx' &&
    typeof kc.args[0] === 'string' &&
    (!f || (fc?.fn === 'AFSpecial_KeystrokeEx' && fc.args[0] === kc.args[0]))
  )
    return { kind: 'special', special: 'mask', mask: kc.args[0] };
  if (!fc || !kc) return custom;
  const pair = (a: string, b: string) => fc.fn === a && kc.fn === b;
  if (pair('AFNumber_Format', 'AFNumber_Keystroke')) {
    const [dec, sep, neg, , cur, pre] = fc.args;
    const sepS = sepOf(sep);
    if (!isNum(dec) || sepS === null) return custom;
    const negS =
      isNum(neg) && neg >= 0 && neg <= 3 ? (neg as 0 | 1 | 2 | 3) : 0;
    const str = typeof cur === 'string' ? cur : '';
    const prepend = pre === undefined ? true : truthy(pre);
    const symbol = str.trim();
    const spaced = prepend ? /\s$/.test(str) : /^\s/.test(str);
    return {
      kind: 'number',
      decimals: Math.max(0, Math.floor(dec)),
      sep: sepS,
      neg: negS,
      currency: symbol,
      place: prepend
        ? spaced
          ? 'before-space'
          : 'before'
        : spaced
          ? 'after-space'
          : 'after',
    };
  }
  if (pair('AFPercent_Format', 'AFPercent_Keystroke')) {
    const [dec, sep] = fc.args;
    const sepS = sepOf(sep);
    // (a percent sign before the number: kept as written)
    if (!isNum(dec) || sepS === null || truthy(fc.args[2])) return custom;
    return {
      kind: 'percent',
      decimals: Math.max(0, Math.floor(dec)),
      sep: sepS,
    };
  }
  const dateLike = (fn: 'AFDate' | 'AFTime'): string | null => {
    const fArg = fc.args[0];
    const kArg = kc.args[0];
    const old = fn === 'AFDate' ? OLD_DATE_FORMATS : TIME_FORMATS;
    const fmt =
      fc.fn === `${fn}_FormatEx` && typeof fArg === 'string'
        ? fArg
        : fc.fn === `${fn}_Format` && isNum(fArg)
          ? old[fArg]
          : undefined;
    const kmt =
      kc.fn === `${fn}_KeystrokeEx` && typeof kArg === 'string'
        ? kArg
        : kc.fn === `${fn}_Keystroke` && isNum(kArg)
          ? old[kArg]
          : undefined;
    return fmt && fmt === kmt ? fmt : null;
  };
  const date = dateLike('AFDate');
  if (date) return { kind: 'date', pattern: date };
  const time = dateLike('AFTime');
  if (time) return { kind: 'time', pattern: time };
  if (pair('AFSpecial_Format', 'AFSpecial_Keystroke')) {
    const n = Number(fc.args[0]);
    if (Number(kc.args[0]) === n && SPECIAL_NUMBERS[n])
      return { kind: 'special', special: SPECIAL_NUMBERS[n], mask: '' };
  }
  return custom;
}

/** The validation a field's /V script makes */
export function parseValidate(V = ''): FieldValidate {
  if (!V.trim()) return { kind: 'none' };
  const c = parseCall(V);
  if (c?.fn === 'AFRange_Validate' && c.args.length >= 4) {
    const [gt, min, lt, max] = c.args;
    const minN = Number(min);
    const maxN = Number(max);
    if (
      (!truthy(gt) || Number.isFinite(minN)) &&
      (!truthy(lt) || Number.isFinite(maxN)) &&
      (truthy(gt) || truthy(lt))
    )
      return {
        kind: 'range',
        min: truthy(gt) ? minN : null,
        max: truthy(lt) ? maxN : null,
      };
  }
  return { kind: 'custom', script: V };
}

const SFN = /^\s*\/\*\*\s*BVCALC\s([\s\S]*?)\sEVCALC\s*\*\*\/\s*([\s\S]*)$/;

/** The calculation a field's /C script makes */
export function parseCalculate(C = ''): FieldCalculate {
  if (!C.trim()) return { kind: 'none' };
  const sfn = SFN.exec(C);
  if (sfn) {
    // Only when its script is what the notation makes (spacing aside):
    // anything else, or notation that can't be read, is a custom script
    const expr = sfn[1].trim();
    const made = sfnToJs(expr);
    const bare = (s: string) => s.replace(/\s+/g, '').replace(/;+$/, '');
    if (!('error' in made) && bare(`event.value = ${made.js}`) === bare(sfn[2]))
      return { kind: 'sfn', expr };
    return { kind: 'custom', script: C };
  }
  const c = parseCall(C);
  if (c?.fn === 'AFSimple_Calculate' && c.args.length === 2) {
    const op = String(c.args[0]).toUpperCase() as SimpleOp;
    const list = c.args[1];
    const fields =
      typeof list === 'string'
        ? list.split(/, ?/g).filter(Boolean)
        : Array.isArray(list) && list.every((x) => typeof x === 'string')
          ? (list as string[])
          : null;
    if (SIMPLE_OPS.some((o) => o.value === op) && fields)
      return { kind: 'simple', op, fields };
  }
  return { kind: 'custom', script: C };
}

/* Examples (what the Format tab shows) ----------------------------------- */

/** A number as AFNumber_Format and AFPercent_Format show it */
function groupDigits(value: number, decimals: number, sep: SepStyle): string {
  const fixed = Math.abs(value).toFixed(Math.min(20, Math.max(0, decimals)));
  const [int, frac] = fixed.split('.');
  const thousands = sep === 0 ? ',' : sep === 2 ? '.' : sep === 4 ? "'" : '';
  const point = sep === 2 || sep === 3 ? ',' : '.';
  const grouped = thousands
    ? int.replace(/\B(?=(\d{3})+(?!\d))/g, thousands)
    : int;
  return frac ? `${grouped}${point}${frac}` : grouped;
}

/** A number as a field with this format shows it */
export function formatNumber(
  f: Extract<FieldFormat, { kind: 'number' | 'percent' }>,
  n: number
): string {
  if (f.kind === 'percent')
    return `${n < 0 ? '-' : ''}${groupDigits(n * 100, f.decimals, f.sep)}%`;
  const { str, prepend } = currencyArgs(f);
  const digits = groupDigits(n, f.decimals, f.sep);
  const body = prepend ? `${str}${digits}` : `${digits}${str}`;
  if (n >= 0) return body;
  return f.neg === 2 || f.neg === 3 ? `(${body})` : `-${body}`;
}

/** How a format shows an example value ("Example of current
 *  format"); red: shown in red */
export function formatExample(
  f: FieldFormat,
  now = new Date()
): { text: string; red?: boolean } | null {
  switch (f.kind) {
    case 'number': {
      const { str, prepend } = currencyArgs(f);
      const digits = groupDigits(-1234.56, f.decimals, f.sep);
      const body = prepend ? `${str}${digits}` : `${digits}${str}`;
      const parens = f.neg === 2 || f.neg === 3;
      return {
        text: parens ? `(${body})` : `-${body}`,
        red: f.neg === 1 || f.neg === 3,
      };
    }
    case 'percent':
      return { text: `${groupDigits(12.3456, f.decimals, f.sep)}%` };
    case 'date':
    case 'time':
      return { text: printDate(f.pattern, now) };
    case 'special':
      return {
        text:
          f.special === 'zip'
            ? '12345'
            : f.special === 'zip4'
              ? '12345-6789'
              : f.special === 'phone'
                ? '(555) 123-4567'
                : f.special === 'ssn'
                  ? '123-45-6789'
                  : maskExample(f.mask),
      };
    default:
      return null;
  }
}

/** What a mask takes, made up ("AA-999" → "AB-123") */
function maskExample(mask: string): string {
  const pools: Record<string, string> = {
    A: 'ABCDEFGHIJ',
    '9': '1234567890',
    O: 'A1B2C3D4E5',
    X: 'A1B2C3D4E5',
  };
  const used: Record<string, number> = {};
  return [...mask]
    .map((c) => {
      const pool = pools[c];
      if (!pool) return c;
      const n = (used[c] = (used[c] ?? -1) + 1);
      return pool[n % pool.length];
    })
    .join('');
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** A date in one of the standard date and time patterns (util.printd: d dd
 *  ddd dddd m mm mmm mmmm yy yyyy H HH h hh M MM s ss t tt; "\" quotes the
 *  next character) */
export function printDate(pattern: string, d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const h12 = d.getHours() % 12 || 12;
  const tokens: Record<string, string> = {
    mmmm: MONTHS[d.getMonth()],
    mmm: MONTHS[d.getMonth()].slice(0, 3),
    mm: pad(d.getMonth() + 1),
    m: String(d.getMonth() + 1),
    dddd: DAYS[d.getDay()],
    ddd: DAYS[d.getDay()].slice(0, 3),
    dd: pad(d.getDate()),
    d: String(d.getDate()),
    yyyy: String(d.getFullYear()),
    yy: pad(d.getFullYear() % 100),
    HH: pad(d.getHours()),
    H: String(d.getHours()),
    hh: pad(h12),
    h: String(h12),
    MM: pad(d.getMinutes()),
    M: String(d.getMinutes()),
    ss: pad(d.getSeconds()),
    s: String(d.getSeconds()),
    tt: d.getHours() < 12 ? 'am' : 'pm',
    t: d.getHours() < 12 ? 'a' : 'p',
  };
  return pattern.replace(
    /\\.|mmmm|mmm|mm|m|dddd|ddd|dd|d|yyyy|yy|HH|H|hh|h|MM|M|ss|s|tt|t/g,
    (tok) => (tok.startsWith('\\') ? tok.slice(1) : (tokens[tok] ?? tok))
  );
}
