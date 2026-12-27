/**
 * A PDF with a signature request in it was opened: if it's one that came
 * back, what the banner over it says. The copy kept when it was sent
 * (desktop/requests.cjs) is what it's checked against, never what the file
 * says about itself.
 */
import type { DesktopBridge } from '../desktop';
import { fromDisk } from '../pieces';
import { sender } from './sender';
import { Pdf, PdfText } from './pdf-objects';
import { parseRequest, REQUEST_KEY, type SignRequest } from './request';
import { checkReturned, type Filled } from './returned';
import { compareLooks, type Looks } from './rewritten';

export interface Verdict {
  /** ok: all filled in, nothing else changed. missing: nothing else
   *  changed, but it isn't complete. changed: something else did. unsure:
   *  it can't be said */
  tone: 'ok' | 'missing' | 'changed' | 'unsure';
  text: string;
  /** What was sent, to compare it with */
  sent?: File;
  /** The folder the document that was sent is in, when it's another one */
  beside?: string;
}

/** The request in a PDF, read without the rest of it */
export async function requestIn(file: Uint8Array): Promise<SignRequest | null> {
  try {
    const pdf = await Pdf.open(file);
    const info = await pdf.dict(pdf.trailer.get('Info'));
    const v = await pdf.follow(info?.get(REQUEST_KEY));
    return v instanceof PdfText ? parseRequest(v.text) : null;
  } catch {
    // (not a file this reader takes: it says nothing about it)
    return null;
  }
}

/** "Name, Title and 3 more fields" */
function list(names: string[]): string {
  if (names.length <= 1) return names.join('');
  if (names.length <= 3)
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more fields`;
}

/** "Sam Lee, Priya Shah and 3 others" */
const names = (all: string[]): string =>
  all.length > 3
    ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} others`
    : list(all);

/** Complete, and nobody's answers were changed by somebody else */
const complete = (f: Filled) =>
  !f.missing.length && !f.replaced.length && !f.redone.length;

const pagesText = (pages: number[]) =>
  pages.length === 1
    ? `page ${pages[0]} is`
    : `pages ${
        pages.length > 3
          ? `${pages.slice(0, 3).join(', ')} and others`
          : list(pages.map(String))
      } are`;

/** Who signed: by the name they filled in, else as they were asked */
const whoSigned = (filled: Filled, request: SignRequest, i: number): string =>
  filled.names[i] ||
  request.signers[i]?.name ||
  request.signers[i]?.email ||
  (request.signers.length > 1 ? `Signer ${i + 1}` : 'The signer');

/** What was filled in: "Sam Lee filled in everything." */
function filledText(filled: Filled, request: SignRequest): string {
  const who = (all: Iterable<number>) =>
    names([...all].map((i) => whoSigned(filled, request, i)));
  const also = filled.replaced.length
    ? `, and changed what was in ${list(filled.replaced)}`
    : '';
  const redone = filled.redone.length
    ? ` ${list(filled.redone)} ${filled.redone.length > 1 ? 'were' : 'was'} changed after first being filled in.`
    : '';
  if (!filled.missing.length)
    return `${who(request.signers.keys())} filled in everything${also}.${redone}`;
  const verb = filled.waiting.length > 1 ? 'haven’t' : 'hasn’t';
  return `${who(filled.waiting)} ${verb} filled in ${list(filled.missing)}${also}.${redone}`;
}

/** Only the marked fields were filled in, and it's known for certain */
export function filledVerdict(filled: Filled, request: SignRequest): Verdict {
  if (filled.untouched)
    return {
      tone: 'missing',
      text: 'Nothing is filled in yet. This is the PDF as you sent it.',
    };
  return {
    tone: complete(filled) ? 'ok' : 'missing',
    text: `${filledText(filled, request)} Nothing else changed.`,
  };
}

/** Something was added besides, or another app saved it anew: how the pages
 *  look is what's left to go by */
export function looksVerdict(
  looks: Looks,
  request: SignRequest,
  rewritten: boolean
): Verdict {
  const { pages, count, filled } = looks;
  if (count.sent !== count.back)
    return {
      tone: 'changed',
      text: `This isn’t only signed: it has ${count.back} ${count.back === 1 ? 'page' : 'pages'}, and you sent ${count.sent}.`,
    };
  if (pages.length)
    return {
      tone: 'changed',
      text: `This isn’t only signed: ${pagesText(pages)} different from what you sent.`,
    };
  if (!looks.totals)
    return {
      tone: 'changed',
      text: 'This isn’t only filled in: a total isn’t what its fields add up to.',
    };
  if (!rewritten)
    return {
      tone: 'unsure',
      text: 'This PDF was changed in another way than by filling it in. Outside the marked fields, its pages look the same as the ones you sent.',
    };
  if (filled.untouched)
    return {
      tone: 'missing',
      text: 'Nothing is filled in yet. Another app saved this PDF, and its pages look the same as the ones you sent.',
    };
  return {
    tone: complete(filled) ? 'ok' : 'missing',
    text: `${filledText(filled, request)} Another app saved this PDF, and nothing else looks different.`,
  };
}

/** Whether a signature is in it, by its bytes alone: the copy isn't here */
async function isSigned(file: ArrayBuffer, request: SignRequest) {
  const { loadLib, openPdf } =
    await import('../tools/custom/compare-pdfs-engine');
  const doc = await openPdf(await loadLib(), file);
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const all = await (await doc.getPage(n)).getAnnotations();
      const fields = all.filter(
        (a) =>
          a.subtype === 'Widget' &&
          a.fieldType === 'Sig' &&
          request.fields[a.fieldName]
      );
      if (
        all.some(
          (a) =>
            a.subtype === 'Stamp' &&
            fields.some(
              ({ rect: r }) =>
                a.rect[0] >= r[0] - 1 &&
                a.rect[1] >= r[1] - 1 &&
                a.rect[2] <= r[2] + 1 &&
                a.rect[3] <= r[3] + 1
            )
        )
      )
        return true;
    }
    return false;
  } finally {
    void doc.loadingTask.destroy();
  }
}

/**
 * What to say about a PDF with `request` in it; null for nothing: it's the
 * sender's own document, or one that somebody else sent.
 */
export async function checkOpened(
  desktop: DesktopBridge,
  file: File,
  request: SignRequest,
  path: string | undefined,
  stopped: () => boolean
): Promise<Verdict | null> {
  const kept = await desktop.requests!.open(request.id, path);
  if (stopped()) return null;
  const back = await file.arrayBuffer();
  if (!kept) {
    const me = sender()?.email.toLowerCase();
    const mine = !!me && me === request.from.email.toLowerCase();
    // (whoever is asked to sign has no copy either, and needs no notice)
    const signed = await isSigned(back, request).catch(() => false);
    return mine || signed
      ? {
          tone: 'unsure',
          text: 'This signed PDF can’t be checked: the copy of what was sent isn’t on this computer.',
        }
      : null;
  }
  const sent = await fromDisk(desktop, kept.data, sentName(kept.name));
  const original = await sent.arrayBuffer();
  const more = { sent, beside: kept.beside ?? undefined };
  try {
    // (what was asked, from the copy: the file may say something else)
    const asked = await requestIn(new Uint8Array(original));
    if (!asked) throw new Error('no request in the copy');
    const r = await checkReturned(
      new Uint8Array(original),
      new Uint8Array(back),
      asked
    );
    if (r.kind === 'filled')
      return { ...filledVerdict(r.filled, asked), ...more };
    // The sender's own document, saved since: theirs to change
    if (r.kind === 'rewritten' && kept.own) return null;
    if (r.kind === 'changed') console.info(`signed PDF: ${r.why}`);
    const looks = await compareLooks(original, back, asked, stopped);
    return (
      looks && {
        ...looksVerdict(looks, asked, r.kind === 'rewritten'),
        ...more,
      }
    );
  } catch (err) {
    console.error(err);
    return {
      tone: 'unsure',
      text: 'Paperwing couldn’t check this PDF against the one you sent.',
      ...more,
    };
  }
}

/** "Agreement.pdf" → "Agreement (as sent).pdf" */
const sentName = (name: string) =>
  `${name.replace(/\.pdf$/i, '')} (as sent).pdf`;
