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
}

export interface SignRequest {
  /** Finds the copy that was sent */
  id: string;
  /** Who asked: the signed PDF goes back to them */
  from: Person;
  /** Who signs, in order (one, for now) */
  signers: Person[];
  /** The fields to fill in, by their full name in the form */
  fields: Record<string, RequestField>;
  /** When it was sent (ISO) */
  sent: string;
}

const VERSION = 1;
const MAX_TEXT = 200;
const MAX_SIGNERS = 50;
const MAX_FIELDS = 5000;
/** Longer than any request that keeps to the limits above */
const MAX_JSON = 2_000_000;

const text = (v: unknown, max = MAX_TEXT): string =>
  typeof v === 'string'
    ? v
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** One plain address: nothing that could add another recipient, or a header,
 *  to the email the signing page opens */
export function emailAddress(v: unknown): string {
  const t = text(v, 254);
  return /^[^\s@,;:<>()[\]\\"?&%]+@[^\s@,;:<>()[\]\\"?&%]+$/.test(t) ? t : '';
}

const person = (v: unknown): Person => {
  const p = (v ?? {}) as Partial<Person>;
  return { name: text(p.name), email: emailAddress(p.email) };
};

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
    fields[name] = {
      role: ROLES.includes(f.role as Role) ? (f.role as Role) : 'other',
      signer:
        Number.isInteger(f.signer) && signers[f.signer as number]
          ? (f.signer as number)
          : 0,
      ...(format ? { format } : {}),
    };
  }
  return { id, from: person(r.from), signers, fields, sent: text(r.sent, 40) };
}
