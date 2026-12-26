/**
 * The signing page: what's typed in a field, held to what the sender set for
 * it (a number, a date, a phone number, at least 18…). The page runs no
 * scripts from the PDF: it reads the standard ones as the settings that made
 * them. Something typed another way that can only mean one thing is put
 * right; anything else is said beside the field, and has to be corrected
 * before the PDF goes back.
 */
import {
  formatNumber,
  MONTHS,
  parseFormat,
  parseValidate,
  printDate,
  type FieldFormat,
  type FieldValidate,
} from '../acro/tools/custom/form-creator-scripts';
import { emailAddress, type Role } from '../acro/sign-request/request';
import { numberIn } from '../acro/sign-request/rules';

export interface Rules {
  format: FieldFormat;
  validate: FieldValidate;
}

export interface Answer {
  /** What's kept in the PDF */
  value: string;
  /** What's shown for it */
  shown: string;
  /** What's wrong with it */
  problem?: string;
}

/** A field's rules, from its scripts as PDF.js gives them */
export function rulesOf(
  actions: Record<string, string[]> | null,
  dateFormat?: string
): Rules {
  const script = (key: string) => actions?.[key]?.join('\n') ?? '';
  return {
    format: dateFormat
      ? {
          kind: /[dmy]/.test(dateFormat) ? 'date' : 'time',
          pattern: dateFormat,
        }
      : parseFormat(script('Format'), script('Keystroke')),
    validate: parseValidate(script('Validate')),
  };
}

/** A date in the order `pattern` has, with the month as a number or a word;
 *  or as computers write it (2027-01-15) */
export function dateIn(text: string, pattern: string): Date | null {
  const parts = text.match(/\d+|\p{L}+/gu) ?? [];
  const iso = /^\s*\d{4}-\d{1,2}-\d{1,2}\s*$/.test(text);
  const order = iso
    ? ['y', 'm', 'd']
    : [...pattern.replace(/\\./g, '').matchAll(/m+|d{1,2}(?!d)|y+/g)].map(
        (m) => m[0][0]
      );
  const month = (w: string) =>
    w.length < 3
      ? -1
      : MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.toLowerCase()));
  const word = parts.findIndex((p) => month(p) >= 0);
  const got: Record<string, number> = {};
  if (word >= 0) got.m = month(parts[word]) + 1;
  const rest = parts.filter((p, i) => i !== word && /^\d+$/.test(p));
  const left = order.filter((k) => !(k === 'm' && word >= 0));
  if (
    rest.length !== left.length ||
    parts.length !== rest.length + (word < 0 ? 0 : 1)
  )
    return null;
  left.forEach((k, i) => (got[k] = Number(rest[i])));
  let y = got.y ?? new Date().getFullYear();
  if (y < 100) y += y < 70 ? 2000 : 1900;
  const d = new Date(y, (got.m ?? 1) - 1, got.d ?? 1);
  return d.getFullYear() === y &&
    d.getMonth() === (got.m ?? 1) - 1 &&
    d.getDate() === (got.d ?? 1)
    ? d
    : null;
}

function timeIn(text: string): Date | null {
  const m =
    /^\s*(\d{1,2})(?:[:.](\d{2}))?(?:[:.](\d{2}))?\s*(?:([ap])\.?\s*m?\.?)?\s*$/i.exec(
      text
    );
  if (!m || (!m[2] && !m[4])) return null;
  let h = Number(m[1]);
  if (m[4]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (/p/i.test(m[4]) ? 12 : 0);
  }
  const min = Number(m[2] ?? 0);
  const s = Number(m[3] ?? 0);
  return h < 24 && min < 60 && s < 60 ? new Date(2000, 0, 1, h, min, s) : null;
}

/** "AA-999": A a letter, 9 a digit, O either, X anything */
function maskOk(mask: string, text: string): boolean {
  const kinds: Record<string, RegExp> = {
    A: /\p{L}/u,
    '9': /\d/,
    O: /[\p{L}\d]/u,
    X: /./u,
  };
  const chars = [...text];
  return (
    chars.length === [...mask].length &&
    [...mask].every((m, i) =>
      kinds[m] ? kinds[m].test(chars[i]) : m === chars[i]
    )
  );
}

function rangeProblem(v: FieldValidate, n: number): string | undefined {
  if (v.kind !== 'range') return undefined;
  const { min, max } = v;
  if (Number.isNaN(n)) return 'Enter a number';
  if ((min === null || n >= min) && (max === null || n <= max))
    return undefined;
  return min === null
    ? `Enter ${max} or less`
    : max === null
      ? `Enter ${min} or more`
      : `Enter a number from ${min} to ${max}`;
}

export function answer(
  text: string,
  { format: f, validate }: Rules,
  role: Role,
  now = new Date()
): Answer {
  const t = text.trim();
  const as = (value: string, shown = value, problem?: string): Answer => ({
    value,
    shown,
    ...(problem ? { problem } : {}),
  });
  const wrong = (problem: string) => as(text, text, problem);
  if (!t) return as(text);
  if (role === 'email')
    return emailAddress(t) ? as(t) : wrong('Enter an email address');
  switch (f.kind) {
    case 'number':
    case 'percent': {
      const comma = f.sep === 2 || f.sep === 3;
      // (typed with a point where the sender writes a comma, or the other way)
      const other = comma ? /^\D*\d*\.\d{1,2}\D*$/ : /^\D*\d*,\d{1,2}\D*$/;
      let n = numberIn(t, other.test(t) ? !comma : comma);
      if (Number.isNaN(n)) return wrong('Enter a number');
      if (f.kind === 'percent' && /%\s*$/.test(t)) n /= 100;
      const at =
        10 ** Math.min(10, f.decimals + (f.kind === 'percent' ? 2 : 0));
      n = Math.round(n * at) / at;
      return as(String(n), formatNumber(f, n), rangeProblem(validate, n));
    }
    case 'date': {
      // (a day and a time together: as it's typed)
      if (/[Hhs]|MM/.test(f.pattern)) return as(text);
      const d = dateIn(t, f.pattern);
      if (!d) return wrong(`Enter a date, like ${printDate(f.pattern, now)}`);
      return as(printDate(f.pattern, d));
    }
    case 'time': {
      const d = timeIn(t);
      if (!d) return wrong(`Enter a time, like ${printDate(f.pattern, now)}`);
      return as(printDate(f.pattern, d));
    }
    case 'special': {
      const digits = t.replace(/[\s().+-]/g, '');
      const is = (re: RegExp) => re.test(digits);
      if (f.special === 'zip')
        return is(/^\d{5}$/) ? as(digits) : wrong('Enter a 5-digit ZIP code');
      if (f.special === 'zip4')
        return is(/^\d{9}$/)
          ? as(`${digits.slice(0, 5)}-${digits.slice(5)}`)
          : wrong('Enter a ZIP code like 12345-6789');
      if (f.special === 'phone') {
        const d = digits.replace(/^1(?=\d{10}$)/, '');
        return /^\d{10}$/.test(d)
          ? as(`(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`)
          : wrong('Enter a phone number like (555) 123-4567');
      }
      if (f.special === 'ssn')
        return is(/^\d{9}$/)
          ? as(`${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`)
          : wrong('Enter a number like 123-45-6789');
      return !f.mask || maskOk(f.mask, t)
        ? as(t)
        : wrong(`Enter it like ${f.mask.replace(/[AOX]/g, 'A')}`);
    }
    default:
      return as(text, text, rangeProblem(validate, numberIn(t)));
  }
}
