/**
 * Find text & redact: what to look for on a page, worked out from its text
 * alone (no PDF, no DOM), so it can be tested on its own and run in a
 * worker (redact-find.worker.ts) or anywhere else (redact-bytes.ts).
 *
 * A page's text comes from the viewer (viewer.pageText): one character per
 * glyph box, with the line breaks and spaces PDFium adds. Searching works on
 * a tidied copy of it (prepareText): runs of spaces are one space, a line
 * break is "\n", ligatures are their letters (ﬁ is "fi"), a soft hyphen at
 * a line's end is a hyphen, dashes are "-" and curly quotes straight ones; and every character of the copy knows the
 * character of the page it came from, so a find is always a range of the
 * page's own characters (and so of its boxes).
 *
 * What it finds (Acrobat's Find text & redact):
 * - words or phrases, one or a list: across line breaks, and across a word
 *   hyphenated at a line's end ("exam-\nple" is "example");
 * - patterns: phone numbers, credit card numbers (Luhn-checked), US social
 *   security numbers, email addresses and dates;
 * - a regular expression of the user's own (checked first: see
 *   checkRegex).
 */

export type PatternId = 'phone' | 'card' | 'ssn' | 'email' | 'date';

export const PATTERNS: { id: PatternId; label: string; example: string }[] = [
  { id: 'phone', label: 'Phone numbers', example: '(555) 123-4567' },
  { id: 'card', label: 'Credit card numbers', example: '4111 1111 1111 1111' },
  { id: 'ssn', label: 'Social security numbers', example: '123-45-6789' },
  { id: 'email', label: 'Email addresses', example: 'name@example.com' },
  { id: 'date', label: 'Dates', example: 'March 5, 2026' },
];

export interface FindSpec {
  /** Words or phrases (a single one, or a list) */
  terms?: string[];
  patterns?: PatternId[];
  /** A regular expression of the user's own */
  regex?: string;
  /** Only whole words (a term's edges don't run into other letters) */
  wholeWords?: boolean;
  caseSensitive?: boolean;
  /** é finds e and e finds é (terms and the user's expression) */
  ignoreAccents?: boolean;
}

export interface Hit {
  /** The page's characters [start, end) */
  start: number;
  end: number;
  /** What found it: the term as typed, `pattern:<id>`, or `regex` */
  by: string;
}

/* ------------------------------------------------------------------ */
/* Tidying a page's text                                               */
/* ------------------------------------------------------------------ */

export interface Prepared {
  /** The tidied text */
  text: string;
  /** For each of its UTF-16 units, the page character it came from */
  map: number[];
  /** ...and where that character ends (past an accent drawn on its own,
   *  which shares its letter's unit) */
  ends: number[];
}

// (built from a string: a line separator written in a literal ends the line)
const LINE = new RegExp('[\\n\\r\\u000b\\f\\u2028\\u2029\\u0085]');
const SPACE = /[\s\u00a0\u2000-\u200a\u202f\u205f\u3000]/;
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/;
const DASH = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/;
/** Curly and other apostrophes and quotes, read as straight ones (O’Brien
 *  is O'Brien, either way round) */
const APOSTROPHE = /[\u2018\u2019\u201a\u201b\u2032\u02bc\uff07]/;
const QUOTE = /[\u201c\u201d\u201e\u201f\u2033\uff02]/;
/** A soft hyphen, or the mark PDFium leaves for a hyphen it found at a
 *  line's end */
const SOFT = /[\u00ad\u0002]/;
const ONLY_MARKS = /^\p{M}+$/u;

/**
 * The page's text, tidied for searching (see the top of this file).
 * `ignoreAccents` takes accents off (é is e). Spaces and line breaks at the
 * start are dropped.
 */
export function prepareText(src: string, ignoreAccents = false): Prepared {
  const out: string[] = [];
  const map: number[] = [];
  const ends: number[] = [];
  const last = () => out[out.length - 1];
  const push = (s: string, i: number, end = i + 1) => {
    for (const unit of s.split('')) {
      out.push(unit);
      map.push(i);
      ends.push(end);
    }
  };
  for (let i = 0; i < src.length; i++) {
    let c = src[i];
    // (a character outside the BMP is two units, kept together)
    const code = src.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < src.length) {
      c = src.slice(i, i + 2);
    }
    const at = i;
    if (c.length === 2) i++;
    if (INVISIBLE.test(c)) continue;
    if (LINE.test(c)) {
      if (!out.length) continue;
      if (last() === ' ') out[out.length - 1] = '\n';
      else if (last() !== '\n') push('\n', at);
      continue;
    }
    if (SPACE.test(c)) {
      if (out.length && last() !== ' ' && last() !== '\n') push(' ', at);
      continue;
    }
    if (SOFT.test(c)) {
      // A hyphen only where a line ends after it (else it's never shown)
      let j = i + 1;
      while (j < src.length && SPACE.test(src[j]) && !LINE.test(src[j])) j++;
      if (j < src.length && LINE.test(src[j])) push('-', at);
      continue;
    }
    if (DASH.test(c)) {
      push('-', at);
      continue;
    }
    if (APOSTROPHE.test(c) || QUOTE.test(c)) {
      push(APOSTROPHE.test(c) ? "'" : '"', at);
      continue;
    }
    let n = c.normalize('NFKC');
    if (ignoreAccents) n = n.normalize('NFD').replace(/\p{M}/gu, '');
    else if (out.length && ONLY_MARKS.test(n)) {
      // An accent drawn on its own after its letter: put together, as
      // the term's é is (keeping the letter's place)
      const joined = (last() + n).normalize('NFC');
      if (joined.length === 1) {
        out[out.length - 1] = joined;
        ends[ends.length - 1] = i + 1;
        continue;
      }
    }
    if (!n) {
      // (an accent taken off still belongs to its letter's find)
      if (out.length && ONLY_MARKS.test(c)) ends[ends.length - 1] = i + 1;
      continue;
    }
    push(n, at, i + 1);
  }
  // (a space or line break at the end is no use)
  while (out.length && (last() === ' ' || last() === '\n')) {
    out.pop();
    map.pop();
    ends.pop();
  }
  return { text: out.join(''), map, ends };
}

/** A term or expression tidied the same way as the page's text */
export function prepareTerm(term: string, ignoreAccents = false): string {
  return prepareText(term, ignoreAccents).text.replace(/\n/g, ' ');
}

/* ------------------------------------------------------------------ */
/* Words and phrases                                                   */
/* ------------------------------------------------------------------ */

const WORD = /[\p{L}\p{N}\p{M}]/u;
const isWord = (c: string | undefined) => !!c && WORD.test(c);
const escape = (c: string) => c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/**
 * A term as a regular expression for the tidied text: a space in it is a
 * space or a line break, and a word may be broken at a line's end with a
 * hyphen ("exam-\nple"); a hyphen in it may have the line break after it.
 */
export function termSource(term: string): string {
  const chars = [...term];
  let src = '';
  for (let k = 0; k < chars.length; k++) {
    const c = chars[k];
    if (c === ' ') src += '[ \\n]';
    // (PDFium leaves out a hyphen it found at a line's end: well-known
    // broken there reads "wellknown")
    else if (c === '-') src += '(?:-\\n?)?';
    else {
      src += escape(c);
      if (isWord(c) && isWord(chars[k + 1])) src += '(?:-\\n)?';
    }
  }
  return src;
}

/** At a whole word's edges: no letter or digit runs on past the find (on
 *  the side where the find itself ends in one) */
function wholeAt(text: string, start: number, end: number): boolean {
  if (isWord(text[start]) && isWord(text[start - 1])) return false;
  if (isWord(text[end - 1]) && isWord(text[end])) return false;
  return true;
}

/** Every match of `re` in `text` (a global expression), zero-length ones
 *  skipped; stops after `limit` */
function* matches(re: RegExp, text: string, limit = 100000) {
  re.lastIndex = 0;
  let n = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    yield m;
    if (++n >= limit) return;
  }
}

/* ------------------------------------------------------------------ */
/* Patterns                                                            */
/* ------------------------------------------------------------------ */

/** A pattern's find in the tidied text: [start, end) */
type Span = [number, number];

const digitsOf = (s: string) => s.replace(/\D/g, '');

/** The Luhn check digit test (card numbers) */
export function luhn(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

// Phone numbers. Each form is written so a failed try can't take long
// (separators between groups, no group that can split another's digits).
const SEP = '[ .\\-\\n]';
const EXT = `(?:,? ?(?:ext\\.?|x|extension) ?\\d{1,5})?`;
/** US and Canada (NANP): (555) 123-4567, 555-123-4567, +1 555 123 4567,
 *  555/123-4567 */
const NANP = new RegExp(
  `(?<![\\p{N}+\\-])(?:\\+ ?1${SEP}?|1${SEP})?(?:\\(\\d{3}\\)[ \\n]?|\\d{3}(?:${SEP}|/))\\d{3}${SEP}\\d{4}${EXT}(?![\\p{N}]|-\\d)`,
  'giu'
);
/** Written all together after +1: +15551234567 */
const NANP_PLAIN = /(?<![\p{N}+])\+1\d{10}(?!\p{N})/gu;
/** With a country code: +44 20 7946 0958, +91 98765 43210,
 *  +49 (0)30 1234567, +33 1 23 45 67 89 */
const INTL = new RegExp(
  `(?<![\\p{N}+])\\+ ?\\d{1,3}(?:${SEP}?\\(\\d{1,4}\\) ?\\d{1,14}|${SEP}\\d{1,14}){1,6}${EXT}(?!\\p{N})`,
  'giu'
);
const INTL_PLAIN = /(?<![\p{N}+])\+\d{8,15}(?!\p{N})/gu;
/** National, with a leading 0 (UK, most of Europe, India…):
 *  020 7946 0958, 07700 900123, 01 23 45 67 89, (030) 1234567 */
const NATIONAL = new RegExp(
  `(?<![\\p{N}+\\-./])(?:\\(0\\d{1,4}\\)|0\\d{1,4})(?:${SEP}\\d{2,8}){1,4}(?![\\p{N}]|[-./]\\d)`,
  'gu'
);

function phones(text: string): Span[] {
  const out: Span[] = [];
  for (const m of matches(NANP, text)) {
    const d = digitsOf(m[0].replace(/(?:ext\.?|x|extension) ?\d+$/i, ''));
    const n = d.length === 11 ? d.slice(1) : d;
    // (area code and exchange can't start with 0 or 1)
    if (n.length !== 10 || n[0] < '2' || n[3] < '2') continue;
    out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(NANP_PLAIN, text))
    if (m[0][2] >= '2' && m[0][5] >= '2')
      out.push([m.index, m.index + m[0].length]);
  for (const re of [INTL, INTL_PLAIN])
    for (const m of matches(re, text)) {
      const d = digitsOf(m[0].replace(/(?:ext\.?|x|extension) ?\d+$/i, ''));
      if (d.length < 8 || d.length > 15) continue;
      out.push([m.index, m.index + m[0].length]);
    }
  for (const m of matches(NATIONAL, text)) {
    // (a US Social Security number, 078-05-1120, isn't a phone number,
    // even with a house number after it)
    if (/^\d{3}-\d{2}-\d{4}(?!\d)/.test(m[0])) continue;
    const d = digitsOf(m[0]);
    if (d.length < 9 || d.length > 12) continue;
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/** 13 to 19 digits, in groups or not (one kind of separator; a line may
 *  end between groups, with or without its separator) */
const CARD = /(?<![\p{N}-])\d(?:(?:[ -]|-?\n)?\d){12,18}(?![\p{N}]|-\d)/gu;

function cards(text: string): Span[] {
  const out: Span[] = [];
  for (const m of matches(CARD, text)) {
    // (a line's end is whichever separator the rest use)
    const s = m[0].replace(/-?\n/g, (w) =>
      w.length === 2 ? '-' : (/[ -]/.exec(m[0])?.[0] ?? '')
    );
    const seps = new Set(s.replace(/\d/g, ''));
    if (seps.size > 1) continue;
    const d = digitsOf(s);
    // Card networks' numbers start with 2 to 6 (the industry digit for
    // banking and travel); the check digit must add up
    if (d[0] < '2' || d[0] > '6' || !luhn(d)) continue;
    if (seps.size) {
      // Grouped as cards print them: fours (the last group shorter), or
      // 4-6-5 / 4-6-4 (American Express, Diners Club)
      const g = s.split(/[ -]/).map((x) => x.length);
      const fours =
        g.slice(0, -1).every((x) => x === 4) && g[g.length - 1] <= 4;
      const amex =
        g.length === 3 &&
        g[0] === 4 &&
        g[1] === 6 &&
        (g[2] === 5 || g[2] === 4);
      if (!fours && !amex) continue;
    }
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/** 123-45-6789 or 123 45 6789 (the same separator twice; a line may end at
 *  either, with or without it) */
const SSN =
  /(?<![\p{N}-])(\d{3})([ -]|-?\n)(\d{2})([ -]|-?\n)(\d{4})(?![\p{N}]|-\d)/gu;
/** A separator as written: a line's end alone could be either */
const ssnSep = (s: string) => (s === '\n' ? '*' : s[0]);
/** Nine digits together, only right after saying it's one */
const SSN_NAMED =
  /(?:\bSSN|\bSS#|\bsocial security(?: number| no\.?| #)?)[ \n]?[:#]?[ \n]?(\d{9})(?!\p{N})/giu;
const ssnValid = (area: string, group: string, serial: string) =>
  area !== '000' &&
  area !== '666' &&
  area[0] !== '9' &&
  group !== '00' &&
  serial !== '0000';

function ssns(text: string): Span[] {
  const out: Span[] = [];
  for (const m of matches(SSN, text)) {
    const [a, b] = [ssnSep(m[2]), ssnSep(m[4])];
    if (a !== b && a !== '*' && b !== '*') continue;
    if (ssnValid(m[1], m[3], m[5])) out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(SSN_NAMED, text)) {
    const d = m[1];
    if (!ssnValid(d.slice(0, 3), d.slice(3, 5), d.slice(5))) continue;
    const at = m.index + m[0].length - 9;
    out.push([at, at + 9]);
  }
  return out;
}

/** An email address; one may wrap after its @ or a dot (where the next line
 *  goes on in lower case, as addresses are written, not a new sentence) */
const EMAIL =
  /(?<![\p{L}\p{N}\p{M}._%+@-])[\p{L}\p{N}\p{M}_%+-]+(?:\.(?:\n(?=[\p{Ll}\p{N}]))?[\p{L}\p{N}\p{M}_%+-]+)*@\n?(?:[\p{L}\p{N}\p{M}](?:[\p{L}\p{N}\p{M}-]{0,61}[\p{L}\p{N}\p{M}])?\.(?:\n(?=[\p{Ll}\p{N}]))?)+\p{L}{2,24}(?![\p{L}\p{N}\p{M}@]|\.[\p{L}\p{N}])/gu;

function emails(text: string): Span[] {
  const out: Span[] = [];
  for (const m of matches(EMAIL, text))
    out.push([m.index, m.index + m[0].length]);
  return out;
}

// Dates. Month names, and their usual short forms, in English and the
// languages Acrobat's patterns come in most (written without accents:
// patterns look at the text with its accents taken off)
const MONTHS: string[][] = [
  // (English full name, English short form, then the other languages')
  [
    'january',
    'jan',
    'janvier',
    'januar',
    'enero',
    'gennaio',
    'januari',
    'janeiro',
    'janv',
    'ene',
    'gen',
  ],
  [
    'february',
    'feb',
    'fevrier',
    'februar',
    'febrero',
    'febbraio',
    'februari',
    'fevereiro',
    'fevr',
    'fev',
  ],
  ['march', 'mar', 'mars', 'marz', 'maerz', 'marzo', 'maart', 'marco', 'mrt'],
  ['april', 'apr', 'avril', 'abril', 'aprile', 'avr', 'abr'],
  ['may', 'mai', 'mayo', 'maggio', 'mei', 'maio', 'mag'],
  ['june', 'jun', 'juin', 'juni', 'junio', 'giugno', 'junho', 'giu'],
  ['july', 'jul', 'juillet', 'juli', 'julio', 'luglio', 'julho', 'juil', 'lug'],
  ['august', 'aug', 'aout', 'agosto', 'augustus', 'ago'],
  [
    'september',
    'sep',
    'sept',
    'septembre',
    'septiembre',
    'settembre',
    'setembro',
    'set',
  ],
  [
    'october',
    'oct',
    'octobre',
    'oktober',
    'octubre',
    'ottobre',
    'outubro',
    'okt',
    'out',
    'ott',
  ],
  ['november', 'nov', 'novembre', 'noviembre', 'novembro'],
  [
    'december',
    'dec',
    'decembre',
    'dezember',
    'diciembre',
    'dicembre',
    'dezembro',
    'dez',
    'dic',
  ],
];
const MONTH_OF = new Map<string, number>();
MONTHS.forEach((names, i) => names.forEach((n) => MONTH_OF.set(n, i + 1)));
const alternation = (names: string[]) =>
  `(${[...names].sort((a, b) => b.length - a.length).join('|')})`;
const MONTH = alternation([...MONTH_OF.keys()]);
const ORD = '(?:st|nd|rd|th|er|e|o|º)?';
/** Short forms that are everyday words too ("set", "out", "ago"...): a
 *  date with them needs its day ("5 set 2026"), not just a year */
const WORDLIKE = new Set(['set', 'out', 'ago', 'gen', 'mag']);
/** Names short enough to be something else before a number ("may",
 *  "mar"): with only a year after them, a year of these times */
const SHORT = new Set(
  [...MONTH_OF.keys()].filter((n) => n.length <= 4 && !WORDLIKE.has(n))
);

const DATE_ISO =
  /(?<![\p{N}\-./])(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?![\p{N}]|[-/.]\d)/gu;
const DATE_NUM =
  /(?<![\p{N}\-./])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?![\p{N}]|[-/.]\d)/gu;
/** March 5, 2026 / Mar. 5th 2026 */
const DATE_MDY = new RegExp(
  `(?<![\\p{L}])${MONTH}\\.?[ \\n](\\d{1,2})${ORD},?[ \\n](\\d{4})(?![\\p{N}])`,
  'giu'
);
/** 5 March 2026 / 5th of March, 2026 / 5. März 2026 / 5 de marzo de 2026 */
const DATE_DMY = new RegExp(
  `(?<![\\p{N}\\p{L}])(\\d{1,2})${ORD}\\.?[ \\n](?:(?:of|de|del)[ \\n])?${MONTH}\\.?,?[ \\n](?:(?:de|del)[ \\n])?(\\d{4})(?![\\p{N}])`,
  'giu'
);
/** 05-Jan-2026 / 5-Jan-26 / 05/Jan/2026 (as spreadsheets and banks write
 *  them) */
const DATE_DMY_JOINED = new RegExp(
  `(?<![\\p{N}\\p{L}\\-./])(\\d{1,2})([-/])${MONTH}\\.?\\2(\\d{4}|\\d{2})(?![\\p{N}\\p{L}]|[-/.]\\d)`,
  'giu'
);
/** March 2026 / Jan 2026 / Jan. 2026 / January, 2026 / enero de 2026 /
 *  Jan '26 */
const DATE_MY = new RegExp(
  `(?<![\\p{L}])${MONTH}\\.?,?[ \\n](?:(?:de|del)[ \\n])?(?:(\\d{4})|'(\\d{2}))(?![\\p{N}]|[-/.]\\d)`,
  'giu'
);
/** 03/2026 (a month and year, as on a card or a statement: two-digit
 *  month, a slash) */
const DATE_NUM_MY =
  /(?<![\p{N}\-./])(0[1-9]|1[0-2])\/(\d{4})(?![\p{N}]|[-/.]\d)/gu;

const daysIn = (m: number, y: number) =>
  m === 2
    ? y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
      ? 29
      : 28
    : [4, 6, 9, 11].includes(m)
      ? 30
      : 31;
const validDate = (y: number, m: number, d: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= daysIn(m, y);
const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const plausibleYear = (y: number) => y >= 1000 && y <= 2999;
/** A year of these times (with less around it to say it's a date) */
const recentYear = (y: number) => y >= 1900 && y <= 2099;

function dates(text: string): Span[] {
  const out: Span[] = [];
  for (const m of matches(DATE_ISO, text)) {
    const y = Number(m[1]);
    if (plausibleYear(y) && validDate(y, Number(m[3]), Number(m[4])))
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_NUM, text)) {
    const [a, sep, b, ys] = [m[1], m[2], m[3], m[4]];
    // (1.2.34 is a section number: a dotted date with a short year is
    // written in full, 01.02.34)
    if (sep === '.' && ys.length === 2 && (a.length < 2 || b.length < 2))
      continue;
    const y = fullYear(ys);
    // Month first (US) or day first (most elsewhere): either will do
    if (
      validDate(y, Number(a), Number(b)) ||
      validDate(y, Number(b), Number(a))
    )
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_MDY, text)) {
    const mo = MONTH_OF.get(m[1].toLowerCase());
    const y = Number(m[3]);
    if (mo && plausibleYear(y) && validDate(y, mo, Number(m[2])))
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_DMY, text)) {
    const mo = MONTH_OF.get(m[2].toLowerCase());
    const y = Number(m[3]);
    if (mo && plausibleYear(y) && validDate(y, mo, Number(m[1])))
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_DMY_JOINED, text)) {
    const mo = MONTH_OF.get(m[3].toLowerCase());
    const y = fullYear(m[4]);
    if (mo && plausibleYear(y) && validDate(y, mo, Number(m[1])))
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_MY, text)) {
    const name = m[1].toLowerCase();
    if (WORDLIKE.has(name)) continue;
    // (Jan '26: a short year, of this century or the last)
    const short = m[3] !== undefined;
    const n = Number(short ? m[3] : m[2]);
    const year = short ? (n < 50 ? 2000 + n : 1900 + n) : n;
    if (short || SHORT.has(name) ? recentYear(year) : plausibleYear(year))
      out.push([m.index, m.index + m[0].length]);
  }
  for (const m of matches(DATE_NUM_MY, text))
    if (recentYear(Number(m[2]))) out.push([m.index, m.index + m[0].length]);
  return out;
}

const FINDERS: Record<PatternId, (text: string) => Span[]> = {
  phone: phones,
  card: cards,
  ssn: ssns,
  email: emails,
  date: dates,
};

/** Overlapping finds of one kind: the longest wins */
function longest(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out: Span[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && s[0] < prev[1]) {
      if (s[1] - s[0] > prev[1] - prev[0]) out[out.length - 1] = s;
      continue;
    }
    out.push(s);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The user's own expression                                           */
/* ------------------------------------------------------------------ */

export const REGEX_MAX = 500;

// (each side names the other's keys: the project's checks don't narrow
// on `ok` alone)
export type RegexCheck =
  | { ok: true; re: RegExp; slow: boolean; message?: undefined }
  | { ok: false; message: string; re?: undefined; slow?: undefined };

export type CompileResult =
  | { ok: true; compiled: Compiled; message?: undefined }
  | { ok: false; message: string; compiled?: undefined };

/**
 * Nested repeats ((a+)+, (\w+\s?)*, (.*)*): an expression that can take
 * very long when a page almost matches it. A hint, not a proof: the search
 * also stops an expression that takes too long (redact-find-run.ts).
 */
export function looksSlow(src: string): boolean {
  // Group bodies, innermost first, with what follows each group
  const stack: number[] = [];
  const inner: boolean[] = [];
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') {
      inClass = true;
      continue;
    }
    if (c === '(') {
      stack.push(i);
      inner.push(false);
      continue;
    }
    const unbounded =
      c === '+' || c === '*' || (c === '{' && /^\{\d*,\}/.test(src.slice(i)));
    if (c === ')') {
      stack.pop();
      const had = inner.pop() ?? false;
      const next = src[i + 1];
      const repeated =
        next === '+' ||
        next === '*' ||
        (next === '{' && /^\{\d*,(\d{2,})?\}/.test(src.slice(i + 1)));
      if (had && repeated) return true;
      // (the group's repeat counts for the group around it)
      if (inner.length && (had || repeated)) inner[inner.length - 1] = true;
      continue;
    }
    if (unbounded && inner.length) inner[inner.length - 1] = true;
  }
  return false;
}

/**
 * The user's expression, checked: it must be valid, not too long, and not
 * find empty text everywhere. Written as JavaScript (and so mostly as
 * Acrobat's) regular expressions; letter case follows Case sensitive.
 */
export function checkRegex(
  src: string,
  opts: { caseSensitive?: boolean; ignoreAccents?: boolean } = {}
): RegexCheck {
  const raw = src.trim();
  if (!raw) return { ok: false, message: 'Type a pattern to look for.' };
  if (raw.length > REGEX_MAX)
    return {
      ok: false,
      message: `The pattern is too long (at most ${REGEX_MAX} characters).`,
    };
  // (the expression is tidied as the text is: ﬁ is fi, é is e without accents)
  const tidy = raw.normalize('NFKC');
  const body = opts.ignoreAccents
    ? tidy.normalize('NFD').replace(/\p{M}/gu, '')
    : tidy;
  const flags = `g${opts.caseSensitive ? '' : 'i'}`;
  let re: RegExp;
  try {
    re = new RegExp(body, `${flags}u`);
  } catch {
    try {
      // (written the older way: \- or \_ outside a set)
      re = new RegExp(body, flags);
    } catch (err) {
      const why = String((err as Error).message ?? err)
        .replace(/^Invalid regular expression: /, '')
        .replace(/^\/.*\/[a-z]*: /, '');
      return { ok: false, message: `That isn't a valid pattern: ${why}` };
    }
  }
  if (re.test('')) {
    re.lastIndex = 0;
    // A pattern that finds nothing (an empty match) everywhere: say so
    // rather than mark nothing on every page
    const probe = new RegExp(re.source, re.flags.replace('g', ''));
    const m = probe.exec('abc 123');
    if (!m || m[0] === '')
      return {
        ok: false,
        message:
          'The pattern finds empty text. Make it match at least one character.',
      };
  }
  re.lastIndex = 0;
  return { ok: true, re, slow: looksSlow(body) };
}

/* ------------------------------------------------------------------ */
/* Finding                                                             */
/* ------------------------------------------------------------------ */

export interface Compiled {
  terms: { by: string; re: RegExp }[];
  patterns: PatternId[];
  regex: RegExp | null;
  wholeWords: boolean;
  ignoreAccents: boolean;
}

/** Terms as typed: trimmed, blank ones and repeats dropped */
export function cleanTerms(terms: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of terms) {
    const term = t.replace(/\s+/g, ' ').trim();
    if (!term || seen.has(term)) continue;
    seen.add(term);
    out.push(term);
  }
  return out;
}

/** A word list from a text file: one per line (or separated by commas,
 *  tabs or semicolons, as a spreadsheet saves it), quotes taken off */
export function parseWordList(text: string): string[] {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const items: string[] = [];
  for (const line of lines) {
    if (!/[,;\t]/.test(line)) {
      items.push(line);
      continue;
    }
    // Fields as a spreadsheet writes them: "a, b" is one, "" is a quote
    let field = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"' && !field.trim()) {
        quoted = true;
        field = '';
      } else if (c === ',' || c === ';' || c === '\t') {
        items.push(field);
        field = '';
      } else field += c;
    }
    items.push(field);
  }
  return cleanTerms(
    items.map((t) => t.replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
  );
}

/** The spec made ready to run (null and a reason: nothing to look for, or
 *  the expression isn't right) */
export function compileSpec(spec: FindSpec): CompileResult {
  const ignoreAccents = !!spec.ignoreAccents;
  const flags = `gu${spec.caseSensitive ? '' : 'i'}`;
  const terms = cleanTerms(spec.terms).flatMap((by) => {
    const t = prepareTerm(by, ignoreAccents);
    return t ? [{ by, re: new RegExp(termSource(t), flags) }] : [];
  });
  let regex: RegExp | null = null;
  if (spec.regex?.trim()) {
    const c = checkRegex(spec.regex, spec);
    if (!c.ok) return { ok: false, message: c.message };
    regex = c.re;
  }
  const patterns = [...new Set(spec.patterns ?? [])].filter(
    (p) => p in FINDERS
  );
  if (!terms.length && !patterns.length && !regex)
    return { ok: false, message: 'Nothing to look for.' };
  return {
    ok: true,
    compiled: {
      terms,
      patterns,
      regex,
      wholeWords: !!spec.wholeWords,
      ignoreAccents,
    },
  };
}

/** Rebuilds a compiled spec sent to a worker (RegExps don't survive
 *  postMessage as they are) */
export function compiledSource(c: Compiled) {
  return {
    terms: c.terms.map((t) => ({
      by: t.by,
      source: t.re.source,
      flags: t.re.flags,
    })),
    patterns: c.patterns,
    regex: c.regex ? { source: c.regex.source, flags: c.regex.flags } : null,
    wholeWords: c.wholeWords,
    ignoreAccents: c.ignoreAccents,
  };
}
export type CompiledSource = ReturnType<typeof compiledSource>;

export function fromSource(s: CompiledSource): Compiled {
  return {
    terms: s.terms.map((t) => ({
      by: t.by,
      re: new RegExp(t.source, t.flags),
    })),
    patterns: s.patterns,
    regex: s.regex ? new RegExp(s.regex.source, s.regex.flags) : null,
    wholeWords: s.wholeWords,
    ignoreAccents: s.ignoreAccents,
  };
}

/** Most finds a page gives (a pattern that finds every letter would
 *  otherwise make a list nobody can use) */
export const PAGE_LIMIT = 5000;

/**
 * Everything the spec finds on a page's text, as ranges of the page's own
 * characters, in reading order. A range found by two terms is listed once
 * (for the first).
 */
export function findInText(src: string, c: Compiled): Hit[] {
  return findPage(src, c).hits;
}

/** findInText, saying too whether the page had more than PAGE_LIMIT finds
 *  (only the first PAGE_LIMIT are given) */
export function findPage(
  src: string,
  c: Compiled
): { hits: Hit[]; capped: boolean } {
  const hits: Hit[] = [];
  let capped = false;
  const count = <T>(it: Iterable<T>): T[] => {
    const all = [...it];
    if (all.length > PAGE_LIMIT) capped = true;
    return all;
  };
  const seen = new Set<string>();
  const add = (p: Prepared, s: number, e: number, by: string) => {
    if (e <= s) return;
    const start = p.map[s];
    const end = p.ends[e - 1];
    const key = `${start}:${end}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push({ start, end, by });
  };
  if (c.terms.length || c.regex) {
    const p = prepareText(src, c.ignoreAccents);
    for (const t of c.terms)
      for (const m of count(matches(t.re, p.text, PAGE_LIMIT + 1))) {
        const s = m.index;
        const e = s + m[0].length;
        if (c.wholeWords && !wholeAt(p.text, s, e)) continue;
        add(p, s, e, t.by);
      }
    if (c.regex)
      for (const m of count(matches(c.regex, p.text, PAGE_LIMIT + 1))) {
        const s = m.index;
        const e = s + m[0].length;
        if (c.wholeWords && !wholeAt(p.text, s, e)) continue;
        add(p, s, e, 'regex');
      }
  }
  if (c.patterns.length) {
    // (patterns read the text without accents: month names, any language)
    const p = prepareText(src, true);
    for (const id of c.patterns)
      for (const [s, e] of longest(FINDERS[id](p.text)))
        add(p, s, e, `pattern:${id}`);
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  if (hits.length > PAGE_LIMIT) capped = true;
  return { hits: hits.slice(0, PAGE_LIMIT), capped };
}

/** For tests and callers with a spec at hand */
export function findAll(src: string, spec: FindSpec): Hit[] {
  const c = compileSpec(spec);
  if (!c.ok) throw new Error(c.message);
  return findInText(src, c.compiled);
}

/* ------------------------------------------------------------------ */
/* Part of a find (Acrobat's "Mark partial words")                     */
/* ------------------------------------------------------------------ */

export interface Partial {
  /** How many letters and digits to mark */
  count: number;
  /** Counted from the find's start or its end */
  from: 'start' | 'end';
}

/**
 * The part of a find to mark: `count` letters and digits from its start or
 * end (separators between them come along; 4111 1111 1111 1234 with 12
 * from the start leaves 1234). The whole find if it has no more than that.
 */
export function partOf(
  src: string,
  hit: { start: number; end: number },
  part: Partial
): { start: number; end: number } {
  const n = Math.max(0, Math.floor(part.count));
  const idx: number[] = [];
  for (let i = hit.start; i < hit.end; i++) if (isWord(src[i])) idx.push(i);
  if (n === 0 || n >= idx.length) return { start: hit.start, end: hit.end };
  return part.from === 'start'
    ? { start: idx[0], end: idx[n - 1] + 1 }
    : { start: idx[idx.length - n], end: idx[idx.length - 1] + 1 };
}

/* ------------------------------------------------------------------ */
/* Where a find is on the page                                         */
/* ------------------------------------------------------------------ */

/** A character's box: PDF points from the page's top left (unrotated) */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Rect {
  origin: { x: number; y: number };
  size: { width: number; height: number };
}

/**
 * The boxes a find covers, one per line it's on (the viewer's segment
 * rects, as a text selection makes them), and the box around them all.
 * Spaces and line breaks PDFium added have no box and are left out; a big
 * gap on one line (another column) starts a new box. Null: nothing drawn.
 */
export function rectsFor(
  boxes: Box[],
  start: number,
  end: number,
  pad = 0
): { rect: Rect; rects: Rect[] } | null {
  type Seg = { x1: number; y1: number; x2: number; y2: number };
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  for (let i = start; i < end && i < boxes.length; i++) {
    const b = boxes[i];
    if (!b || !(b.w > 0) || !(b.h > 0)) continue;
    const x2 = b.x + b.w;
    const y2 = b.y + b.h;
    if (cur) {
      const mid = b.y + b.h / 2;
      const sameLine = mid >= cur.y1 && mid <= cur.y2;
      const h = Math.max(b.h, cur.y2 - cur.y1);
      const near = b.x >= cur.x1 - h * 0.5 && b.x - cur.x2 <= h * 3;
      if (sameLine && near) {
        cur.x1 = Math.min(cur.x1, b.x);
        cur.y1 = Math.min(cur.y1, b.y);
        cur.x2 = Math.max(cur.x2, x2);
        cur.y2 = Math.max(cur.y2, y2);
        continue;
      }
    }
    cur = { x1: b.x, y1: b.y, x2, y2 };
    segs.push(cur);
  }
  if (!segs.length) return null;
  const toRect = (s: Seg): Rect => ({
    origin: { x: s.x1 - pad, y: s.y1 - pad },
    size: { width: s.x2 - s.x1 + 2 * pad, height: s.y2 - s.y1 + 2 * pad },
  });
  const all: Seg = {
    x1: Math.min(...segs.map((s) => s.x1)),
    y1: Math.min(...segs.map((s) => s.y1)),
    x2: Math.max(...segs.map((s) => s.x2)),
    y2: Math.max(...segs.map((s) => s.y2)),
  };
  return { rect: toRect(all), rects: segs.map(toRect) };
}

/**
 * Is a find under marks already, all of it? Each of its line boxes must be
 * covered across its whole width by marks that reach over the middle of
 * its height (a mark may be in pieces: their widths add up). A find only
 * partly under a mark ("John" marked, "John Smith" found), or a find on
 * two lines with a mark on one, isn't: it's marked again, or the rest of
 * it would stay. `tolerance` (points) forgives rounding at the ends.
 */
export function coveredBy(
  find: Rect[],
  marks: Rect[],
  tolerance = 0.75
): boolean {
  const lines = find.filter((r) => r.size.width > 0 && r.size.height > 0);
  if (!lines.length) return false;
  return lines.every((r) => {
    const top = r.origin.y + r.size.height * 0.25;
    const bottom = r.origin.y + r.size.height * 0.75;
    const spans = marks
      .filter(
        (m) =>
          m.size.width > 0 &&
          m.origin.y <= top &&
          m.origin.y + m.size.height >= bottom
      )
      .map((m) => [m.origin.x, m.origin.x + m.size.width] as const)
      .sort((a, b) => a[0] - b[0]);
    let x = r.origin.x + tolerance;
    const end = r.origin.x + r.size.width - tolerance;
    for (const [a, b] of spans) {
      if (a > x) break;
      x = Math.max(x, b);
      if (x >= end) return true;
    }
    return x >= end;
  });
}

/** A find's text with some of what's around it, for the results list:
 *  [before, the find, after], spaces and line breaks as single spaces */
export function snippet(
  src: string,
  start: number,
  end: number,
  around = 28
): [string, string, string] {
  // (a hyphen PDFium hid at a line end joins the word again: confidential)
  const flat = (s: string) =>
    s.replace(/[\u00ad\u0002]\s*/g, '').replace(/\s+/g, ' ');
  let before = flat(src.slice(Math.max(0, start - around), start));
  let after = flat(src.slice(end, end + around));
  if (start - around > 0) before = `…${before.replace(/^\S*\s/, '')}`;
  if (end + around < src.length) after = `${after.replace(/\s\S*$/, '')}…`;
  return [
    before.trimStart(),
    flat(src.slice(start, end)).trim(),
    after.trimEnd(),
  ];
}
