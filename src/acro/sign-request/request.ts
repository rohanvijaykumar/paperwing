/**
 * A signature request, as it travels in the PDF: who asked, who signs, and
 * what each field is for. The fields themselves are ordinary form fields, so
 * the PDF works as a form in any PDF app; this is a line of JSON beside
 * them, in the document information (its own key, which readers ignore and
 * PDF.js hands over). request-pdf.ts writes it, the signing page (src/sign/)
 * reads it, and the check on what comes back finds the sent copy by its id.
 *
 * What's read may have been changed by anyone: parseRequest takes only what
 * it knows, cut to a sensible length.
 */

/** The document information key */
export const REQUEST_KEY = 'PaperwingRequest';

/** What a field is for: how the signing page fills it in. Any other field
 *  the signer fills in is 'other' */
export const ROLES = [
  'signature',
  'initials',
  'name',
  'date',
  'email',
  'company',
  'title',
  'other',
] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  name: string;
  email: string;
}

export interface RequestField {
  role: Role;
  /** Whose field it is: a place in `signers` */
  signer: number;
  /** A date's format ("mm/dd/yyyy") */
  format?: string;
  /** What the sender says about it, shown while it's filled in */
  hint?: string;
  /** Only asked for when another field is filled in like this */
  when?: When;
  /** Worked out from other fields, not typed */
  calc?: Calc;
}

export interface When {
  field: string;
  is: 'filled' | 'empty' | 'equals';
  /** (equals) */
  value?: string;
}

export const CALCS = ['SUM', 'PRD', 'AVG', 'MIN', 'MAX'] as const;
export interface Calc {
  op: (typeof CALCS)[number];
  fields: string[];
}

/** Checkboxes of which so many have to be ticked */
export interface Group {
  fields: string[];
  min: number;
  max: number;
}

export interface SignRequest {
  /** Finds the copy that was sent */
  id: string;
  /** Who asked: the signed PDF goes back to them */
  from: Person;
  /** Who signs, in order: each emails it to the next, the last one back */
  signers: Person[];
  /** The fields to fill in, by their full name in the form */
  fields: Record<string, RequestField>;
  groups?: Group[];
  /** What the sender writes to them, shown over the document */
  message?: string;
  /** To be signed by this day ("2027-01-15"); nothing stops it later */
  due?: string;
  /** Who else gets the signed PDF */
  cc?: string[];
  /** When it was sent (ISO) */
  sent: string;
}

const VERSION = 1;
const MAX_TEXT = 200;
const MAX_SIGNERS = 50;
const MAX_FIELDS = 5000;
export const MAX_MESSAGE = 2000;
export const MAX_CC = 10;
/** Longer than any request that keeps to the limits above */
const MAX_JSON = 2_000_000;

/** Text cut to `max`, without half characters (no email can carry those)
 *  and signs that turn the text around them, to look like something else */
export const plainText = (s: string, max = Infinity): string =>
  s
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .slice(0, max)
    .replace(/\p{Cs}/gu, '');

const text = (v: unknown, max = MAX_TEXT): string =>
  typeof v === 'string'
    ? plainText(
        v
          // eslint-disable-next-line no-control-regex
          .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
          .trim(),
        max
      )
    : '';

/** Text of more than one line */
const lines = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? plainText(
        v
          .replace(/\r\n?/g, '\n')
          // eslint-disable-next-line no-control-regex
          .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
          .trim(),
        max
      )
    : '';

const day = (v: unknown): string =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v))
    ? v
    : '';

/** One plain address: nothing that could add another recipient, or a header,
 *  to the email the signing page opens, and nothing in it that can't be seen */
export function emailAddress(v: unknown): string {
  if (typeof v !== 'string' || /\p{C}/u.test(v.trim())) return '';
  const t = text(v, 254);
  return /^[^\s@,;:<>()[\]\\"?&%]+@[^\s@,;:<>()[\]\\"?&%]+\.[^\s@,;:<>()[\]\\"?&%.]+$/.test(
    t
  )
    ? t
    : '';
}

const person = (v: unknown): Person => {
  const p = (v ?? {}) as Partial<Person>;
  return { name: text(p.name), email: emailAddress(p.email) };
};

/** (a field's full name in the form isn't cut: it has to match) */
const names = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').slice(0, 200)
    : [];

function whenOf(v: unknown): When | undefined {
  const w = (v ?? {}) as Partial<When>;
  if (typeof w.field !== 'string') return undefined;
  if (w.is === 'filled' || w.is === 'empty')
    return { field: w.field, is: w.is };
  return w.is === 'equals'
    ? { field: w.field, is: w.is, value: text(w.value) }
    : undefined;
}

function calcOf(v: unknown): Calc | undefined {
  const c = (v ?? {}) as Partial<Calc>;
  const fields = names(c.fields);
  return CALCS.includes(c.op!) && fields.length
    ? { op: c.op!, fields }
    : undefined;
}

function groupOf(v: unknown): Group | null {
  const g = (v ?? {}) as Partial<Group>;
  const fields = names(g.fields);
  const whole = (n: unknown, or: number) =>
    Number.isInteger(n)
      ? Math.min(fields.length, Math.max(0, n as number))
      : or;
  const min = whole(g.min, 0);
  const max = whole(g.max, fields.length);
  return fields.length && min <= max ? { fields, min, max } : null;
}

export function requestText(r: SignRequest): string {
  return JSON.stringify({ v: VERSION, ...r });
}

/** The request in a PDF's document information; null if there's none, or
 *  none this version can read */
export function parseRequest(json: unknown): SignRequest | null {
  if (typeof json !== 'string' || json.length > MAX_JSON) return null;
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(json);
  } catch {
    return null;
  }
  if (!r || typeof r !== 'object' || r.v !== VERSION) return null;
  const id = text(r.id);
  if (!/^[\w-]{8,64}$/.test(id)) return null;
  const signers = (Array.isArray(r.signers) ? r.signers : [])
    .slice(0, MAX_SIGNERS)
    .map(person);
  if (!signers.length) signers.push({ name: '', email: '' });
  // (no prototype: a field may be called "constructor")
  const fields: SignRequest['fields'] = Object.create(null);
  const given = r.fields && typeof r.fields === 'object' ? r.fields : {};
  for (const [name, v] of Object.entries(given).slice(0, MAX_FIELDS)) {
    if (!v || typeof v !== 'object') continue;
    const f = v as Partial<RequestField>;
    const format = text(f.format, 40);
    const hint = text(f.hint, 300);
    const when = whenOf(f.when);
    const calc = calcOf(f.calc);
    fields[name] = {
      role: ROLES.includes(f.role as Role) ? (f.role as Role) : 'other',
      signer:
        Number.isInteger(f.signer) && signers[f.signer as number]
          ? (f.signer as number)
          : 0,
      ...(format ? { format } : {}),
      ...(hint ? { hint } : {}),
      ...(when ? { when } : {}),
      ...(calc ? { calc } : {}),
    };
  }
  const groups = (Array.isArray(r.groups) ? r.groups : [])
    .slice(0, MAX_FIELDS)
    .map(groupOf)
    .filter((g): g is Group => !!g);
  const message = lines(r.message, MAX_MESSAGE);
  const due = day(r.due);
  const cc = (Array.isArray(r.cc) ? r.cc : [])
    .slice(0, MAX_CC)
    .map(emailAddress)
    .filter(Boolean);
  return {
    id,
    from: person(r.from),
    signers,
    fields,
    ...(groups.length ? { groups } : {}),
    ...(message ? { message } : {}),
    ...(due ? { due } : {}),
    ...(cc.length ? { cc } : {}),
    sent: text(r.sent, 40),
  };
}
