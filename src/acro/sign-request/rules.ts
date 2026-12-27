/**
 * What a signature request says about its fields beyond "fill this in":
 * fields only asked for when another is filled in a certain way, so many
 * checkboxes of a group, and totals. The signing page goes by it, and so does
 * the check on what comes back.
 */
import type { Calc, Group, SignRequest } from './request';

/** What's in a field, by its name: '' for nothing (a checkbox or a radio
 *  group: what's ticked) */
export type Answers = (name: string) => string;

const plain = (s: string) => s.trim().toLowerCase();

/** Rules hang on one another no further than this: a file made to hang the
 *  page could have thousands in a chain */
const DEEPEST = 20;

/** Whether a field is asked for, as the others are filled in now. One that
 *  hangs on a field that isn't asked for isn't either */
export function isAsked(
  fields: SignRequest['fields'],
  name: string,
  answers: Answers,
  seen: string[] = []
): boolean {
  const when = fields[name]?.when;
  if (!when || seen.length >= DEEPEST || seen.includes(name)) return true;
  if (!isAsked(fields, when.field, answers, [...seen, name])) return false;
  const is = answers(when.field);
  if (when.is === 'filled') return !!is;
  if (when.is === 'empty') return !is;
  return plain(is) === plain(when.value ?? '');
}

/** Whether too few or too many of a group's checkboxes are ticked */
export function groupOff(group: Group, answers: Answers): boolean {
  const n = group.fields.filter((f) => answers(f)).length;
  return n < group.min || n > group.max;
}

/** "Choose 2 or 3" */
export function groupText({ min, max, fields }: Group): string {
  if (min === max) return `Choose ${min}`;
  if (!min) return `Choose up to ${max}`;
  if (max >= fields.length) return `Choose at least ${min}`;
  return max === min + 1
    ? `Choose ${min} or ${max}`
    : `Choose ${min} to ${max}`;
}

/** A number, however it's written ("$1,234.50", "1.234,50", "(12)"); NaN if
 *  it isn't one. `comma`: a comma is the decimal point */
export function numberIn(text: string, comma?: boolean): number {
  let t = text.replace(/[\s\u00a0'’]/g, '');
  const minus = /^\(.*\)$/.test(t) || /^[^\d]*[-−]/.test(t);
  t = t.replace(/[^\d.,]/g, '').replace(/^[.,](?=\d*[.,])|[.,]$/g, '');
  const point =
    comma ??
    (/,\d*$/.test(t) &&
      (t.includes('.')
        ? t.lastIndexOf(',') > t.lastIndexOf('.')
        : !/^\d{1,3}(,\d{3})+$/.test(t)));
  t = point ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', '');
  if (!/^\d*\.?\d+$/.test(t)) return NaN;
  return (minus ? -1 : 1) * Number(t);
}

/** A total, as the standard form functions work it out ('': there's nothing
 *  to add up yet) */
export function calculated({ op, fields }: Calc, answers: Answers): string {
  const given = fields.map(answers);
  if (!given.some(Boolean)) return '';
  const n = given.map((v) => numberIn(v) || 0);
  const sum = n.reduce((a, b) => a + b, 0);
  const is = {
    SUM: () => sum,
    AVG: () => sum / n.length,
    PRD: () => n.reduce((a, b) => a * b, 1),
    MIN: () => Math.min(...n),
    MAX: () => Math.max(...n),
  }[op]();
  return String(Math.round(is * 1e6) / 1e6);
}
