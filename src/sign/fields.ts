/**
 * The signing page: the fields to fill in, what's left, and what fills
 * itself in (the date, a name typed once). No page, no PDF.js: page.ts
 * draws them, and says what's in them.
 */
import { formatDateExample } from '../acro/tools/custom/form-creator-model';
import { SIGN_PAGE } from '../acro/sign-request/email';
import {
  plainText,
  type Person,
  type Role,
  type SignRequest,
} from '../acro/sign-request/request';
import { isAsked, type Answers } from '../acro/sign-request/rules';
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
  /** What was in it when it was opened */
  value?: string;
  /** A radio button: what choosing it means */
  choice?: string;
  /** Its scripts, as PDF.js gives them */
  actions?: Record<string, string[]>;
  /** A date's or a time's format (PDF.js takes it out of the scripts) */
  dateFormat?: string;
  /** Signed already (this file was signed on this page before) */
  signed?: boolean;
}

/** A field: all the places with its name (a group of radio buttons too) */
export interface SignField {
  name: string;
  kind: FieldKind;
  role: Role;
  format: string;
  /** What it's for: in the empty field, and said to screen readers */
  label: string;
  /** What the sender says about it */
  hint: string;
  /** Whose it is, with more than one signer: a place in the request's */
  signer: number;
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
 * document. Without one, every field can be. With more than one signer,
 * the others' (all but `me`'s) stay as they are.
 */
export function signFields(
  widgets: Widget[],
  request: SignRequest | null,
  me = 0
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
      const locked =
        w.readOnly ||
        (!!request && (!asked || !!asked.calc || asked.signer !== me));
      byName.set(w.name, {
        name: w.name,
        kind: w.kind,
        role,
        format: asked?.format ?? '',
        label:
          w.label ||
          ROLE_LABELS[role] ||
          w.name.split('.').at(-1)!.replace(/_/g, ' '),
        hint: asked?.hint ?? '',
        signer: asked?.signer ?? 0,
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

/** What was in the fields when the PDF was opened */
export function answersIn(widgets: Widget[]): Answers {
  const all = new Map<string, string>();
  for (const w of widgets)
    all.set(w.name, all.get(w.name) || (w.signed ? 'signed' : (w.value ?? '')));
  return (name) => all.get(name) ?? '';
}

/** Whose turn it is: the first who still has something to fill in (null:
 *  everyone is done) */
export function turnOf(
  widgets: Widget[],
  request: SignRequest,
  answers = answersIn(widgets)
): number | null {
  for (const i of request.signers.keys()) {
    const left = signFields(widgets, request, i).filter(
      (f) =>
        f.needed &&
        isAsked(request.fields, f.name, answers) &&
        (f.kind === 'signature'
          ? !f.widgets.every((w) => w.signed || answers(w.name) === 'signed')
          : !answers(f.name))
    );
    if (left.length) return i;
  }
  return null;
}

/** "Sam Lee", or as well as they're known */
export const called = (p: Person | undefined, n: number): string =>
  p?.name || p?.email || `Signer ${n + 1}`;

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
  const base =
    plainText(name)
      .replace(/\.pdf$/i, '')
      // ("Contract signed (3)": saved more than once)
      .replace(/(\bsigned) ?\(\d+\)$/i, '$1')
      .trim() || 'Document';
  return `${/\bsigned$/i.test(base) ? base : `${base} signed`}.pdf`;
}

export interface Email {
  to: string;
  cc: string[];
  subject: string;
  body: string;
  url: string;
}

/** (half a character, where a text was cut, can't be encoded) */
const encode = (s: string) => encodeURIComponent(plainText(s));

function email(
  person: Person | undefined,
  subject: string,
  text: string[],
  signer: string,
  cc: string[] = []
): Email {
  const to = person?.email ?? '';
  const first = person?.name.split(' ')[0] ?? '';
  const body = [
    first ? `Hi ${first},` : 'Hi,',
    '',
    ...text,
    ...(signer ? ['', signer] : []),
  ].join('\r\n');
  // (an @ stays as it is: some email apps don't read %40)
  const address = (a: string) => encode(a).replaceAll('%40', '@');
  const query = [
    ...(cc.length ? [`cc=${cc.map(address).join(',')}`] : []),
    `subject=${encode(subject)}`,
    `body=${encode(body)}`,
  ].join('&');
  return { to, cc, subject, body, url: `mailto:${address(to)}?${query}` };
}

/** The email back to whoever asked */
export const replyEmail = (
  request: SignRequest | null,
  fileName: string,
  signer: string
): Email =>
  email(
    request?.from,
    fileName.replace(/\.pdf$/i, ''),
    [`Here is ${fileName}.`],
    signer,
    request?.cc
  );

/** The email on to the next who signs */
export const nextEmail = (
  request: SignRequest,
  next: Person,
  fileName: string,
  signer: string
): Email =>
  email(
    next,
    `Please sign: ${fileName}`,
    [
      `${request.from.name || 'The sender'} asks you to sign the attached PDF${signer ? ` after me` : ''}:`,
      '',
      '1. Save it to your device.',
      `2. Go to ${SIGN_PAGE} and open it there.`,
      '3. Fill it in, sign, and email it on from that page.',
      '',
      "There's nothing to install and no account to make. The PDF isn't uploaded.",
    ],
    signer
  );

/** The email that says no */
export const declineEmail = (
  request: SignRequest | null,
  fileName: string,
  signer: string,
  reason: string
): Email =>
  email(
    request?.from,
    `Not signed: ${fileName}`,
    [
      `I'm not signing ${fileName}.`,
      ...(reason ? ['', ...reason.split(/\r?\n/)] : []),
    ],
    signer
  );
