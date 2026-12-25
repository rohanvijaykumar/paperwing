/**
 * The signing page: the fields to fill in, what's left, and what fills
 * itself in (the date, a name typed once). No page, no PDF.js: page.ts
 * draws them, and says what's in them.
 */
import { formatDateExample } from '../acro/tools/custom/form-creator-model';
import type { Role, SignRequest } from '../acro/sign-request/request';
import { tabSort, type Box } from '../acro/tab-order';

export type FieldKind = 'text' | 'checkbox' | 'radio' | 'choice' | 'signature';

/** One place a field shows, as PDF.js gives it */
export interface Widget {
  id: string;
  name: string;
  kind: FieldKind;
  /** 0-based */
  page: number;
  /** On the page as it's shown, in points from its top left */
  box: Box;
  required: boolean;
  readOnly: boolean;
  hidden: boolean;
  /** Its tooltip */
  label: string;
  /** Signed already (this file was signed on this page before) */
  signed?: boolean;
}

/** A field: all the places with its name (a group of radio buttons too) */
export interface SignField {
  name: string;
  kind: FieldKind;
  role: Role;
  format: string;
  /** Said to screen readers */
  label: string;
  /** It has to be filled in before sending back */
  needed: boolean;
  /** Not the signer's to change */
  locked: boolean;
  widgets: Widget[];
}

const ROLE_LABELS: Partial<Record<Role, string>> = {
  signature: 'Signature',
  initials: 'Initials',
  name: 'Name',
  date: 'Date signed',
  email: 'Email',
  company: 'Company',
  title: 'Title',
};

/**
 * The fields, in reading order. With a request, only the ones it lists can
 * be filled in: anything else changed would show as a change to the
 * document. Without one, every field can be.
 */
export function signFields(
  widgets: Widget[],
  request: SignRequest | null
): SignField[] {
  const pages = new Map<number, Widget[]>();
  for (const w of widgets) {
    if (w.hidden) continue;
    pages.set(w.page, [...(pages.get(w.page) ?? []), w]);
  }
  const byName = new Map<string, SignField>();
  for (const page of [...pages.keys()].sort((a, b) => a - b))
    for (const w of tabSort(pages.get(page)!, (x) => x.box, 'R')) {
      const has = byName.get(w.name);
      if (has) {
        has.widgets.push(w);
        has.needed ||= w.required && !has.locked;
        continue;
      }
      const asked = request?.fields[w.name];
      const role: Role =
        w.kind === 'signature'
          ? asked?.role === 'initials'
            ? 'initials'
            : 'signature'
          : (asked?.role ?? 'other');
      const locked = w.readOnly || (!!request && !asked);
      byName.set(w.name, {
        name: w.name,
        kind: w.kind,
        role,
        format: asked?.format ?? '',
        label:
          w.label ||
          ROLE_LABELS[role] ||
          w.name.split('.').at(-1)!.replace(/_/g, ' '),
        needed: w.required && !locked,
        locked,
        widgets: [w],
      });
    }
  const fields = [...byName.values()];
  // A form where nothing is marked as required still has to be signed
  if (!fields.some((f) => f.needed))
    for (const f of fields)
      if (f.kind === 'signature' && !f.locked) f.needed = true;
  return fields;
}

/** The fields still to fill in, in order */
export const fieldsLeft = (
  fields: SignField[],
  filled: (f: SignField) => boolean
): SignField[] => fields.filter((f) => f.needed && !filled(f));

/** The next one to go to: after `from` (the field the signer is on), or
 *  from the start again */
export function nextLeft(
  fields: SignField[],
  left: SignField[],
  from: SignField | null
): SignField | null {
  const at = from ? fields.indexOf(from) : -1;
  return left.find((f) => fields.indexOf(f) > at) ?? left[0] ?? null;
}

export const today = (f: Pick<SignField, 'format'>, now = new Date()) =>
  formatDateExample(f.format || 'mm/dd/yyyy', now);

/** Answers given once and repeated in every field for the same thing */
const REPEATED: Role[] = ['name', 'email', 'company', 'title'];

/**
 * The other fields a typed answer goes into: those for the same thing that
 * are empty, or still have what was put there before (`before`)
 */
export function repeatsOf(
  fields: SignField[],
  from: SignField,
  before: string,
  valueOf: (f: SignField) => string
): SignField[] {
  if (from.kind !== 'text' || !REPEATED.includes(from.role)) return [];
  return fields.filter(
    (f) =>
      f !== from &&
      f.kind === 'text' &&
      f.role === from.role &&
      !f.locked &&
      (!valueOf(f) || valueOf(f) === before)
  );
}

/** "Sam Lee" → "SL" */
export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/[\s-]+/)
    .map((w) => [...w][0] ?? '')
    .filter((c) => /\p{L}/u.test(c))
    .join('')
    .toUpperCase()
    .slice(0, 4);

/** "Contract.pdf" → "Contract signed.pdf" */
export function signedName(name: string): string {
  const base = name.replace(/\.pdf$/i, '').trim() || 'Document';
  return `${/\bsigned$/i.test(base) ? base : `${base} signed`}.pdf`;
}

/** The email back to whoever asked */
export function replyEmail(
  request: SignRequest | null,
  fileName: string,
  signer: string
): { to: string; subject: string; body: string; url: string } {
  const to = request?.from.email ?? '';
  const subject = fileName.replace(/\.pdf$/i, '');
  const first = request?.from.name.split(' ')[0] ?? '';
  const body = [
    first ? `Hi ${first},` : 'Hi,',
    '',
    `Here is ${fileName}.`,
    ...(signer ? ['', signer] : []),
  ].join('\r\n');
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return {
    to,
    subject,
    body,
    // (an @ stays as it is: some email apps don't read %40)
    url: `mailto:${encodeURIComponent(to).replaceAll('%40', '@')}?${query}`,
  };
}
