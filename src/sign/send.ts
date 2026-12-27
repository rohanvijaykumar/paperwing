/**
 * The signing page's last step: the signed PDF goes back by email. A page
 * can't send an email itself, and signers elsewhere think they're done when
 * they've only signed, so this says it plainly, with one big button: on
 * a phone the share menu, where it can carry a PDF; else the PDF is saved
 * and an email opens, addressed, for it to be attached to.
 *
 * A phone asks about the download first, and an email app opened meanwhile
 * is lost. So there each press does one thing: save, then open the email.
 * Everywhere, the email is a real link once the PDF is saved.
 */
import { icon } from '../acro/icons';
import { showModal } from '../acro/modal';
import { el } from '../acro/tools/dom';
import type { Person, SignRequest } from '../acro/sign-request/request';
import { nextEmail, replyEmail } from './fields';

export interface Sending {
  file: File;
  request: SignRequest | null;
  signer: string;
  /** Who signs after this one (null: it goes back to whoever asked) */
  next: Person | null;
  /** It was shared, or saved for the email */
  onSent(): void;
}

const size = (n: number) =>
  n < 1_000_000
    ? `${Math.max(1, Math.round(n / 1000))} KB`
    : `${(n / 1_000_000).toFixed(1)} MB`;

function press(href: string, download?: string) {
  const a = el('a', { href, ...(download ? { download } : {}) });
  document.body.append(a);
  a.click();
  a.remove();
}

export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  press(url, file.name);
  // (a browser may still be asking where to save it)
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}

export function canShareFile(file: File): boolean {
  try {
    return !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

export function sendBack(sending: Sending): void {
  const { file, request, signer, next: after, onSent } = sending;
  const mail =
    after && request
      ? nextEmail(request, after, file.name, signer)
      : replyEmail(request, file.name, signer);
  const who = after
    ? after.name || after.email || 'the next person to sign'
    : request?.from.name || mail.to || 'the person who sent it';
  /** Who that is, beside their address */
  const why = after ? 'signs next' : 'asked you to sign';
  const share = canShareFile(file);

  const heading = el(
    'h2',
    { id: 'sp-send-title' },
    after ? `Last step: email it to ${who}` : 'Last step: email it back'
  );
  const closeX = el(
    'button',
    { type: 'button', class: 'tb-btn', title: 'Close', 'aria-label': 'Close' },
    icon('close')
  );
  const next = el('div', { class: 'sp-next', role: 'status' });
  // On a phone, sharing attaches the PDF for them. A computer's share menu
  // often doesn't have their email in it: the email first there
  const phone = matchMedia('(pointer: coarse)').matches;
  const ways = {
    share: {
      label: 'Share the signed PDF',
      run: (): void => void viaShare(),
    },
    email: {
      label: phone ? 'Save the signed PDF' : 'Save it and open an email',
      run: (): void => email(),
    },
  };
  const first = share && phone ? 'share' : 'email';
  const second = first === 'share' ? 'email' : share && 'share';
  const main = el(
    'button',
    { type: 'button', class: 'accent-btn sp-big', id: 'sp-send' },
    icon(first === 'share' ? 'share' : phone ? 'save' : 'mail', 20),
    ways[first].label
  );
  const instead =
    second &&
    el(
      'button',
      { type: 'button', class: 'pill-btn', id: 'sp-instead' },
      second === 'email' ? 'Save it and write an email' : ways[second].label
    );
  /** Takes the big button's place once the PDF is saved */
  const mailLink = el(
    'a',
    { class: 'accent-btn sp-big', id: 'sp-mail', href: mail.url },
    icon('mail', 20),
    'Open the email'
  );
  /** Only saves it. A phone's other button does that too: there, it's for
   *  after it was shared or saved */
  const copy = el(
    'button',
    { type: 'button', class: 'quiet-btn', id: 'sp-copy' },
    'Save a copy to keep'
  );
  copy.hidden = phone;
  const copyTo = el(
    'button',
    { type: 'button', class: 'quiet-btn sp-copy-to' },
    'Copy'
  );
  const dialog = el(
    'div',
    { class: 'dlg sp-send', role: 'dialog', 'aria-labelledby': heading.id },
    el('div', { class: 'dlg-head' }, heading, closeX),
    el(
      'div',
      { class: 'dlg-body' },
      el(
        'p',
        { class: 'sp-warn' },
        icon('alert', 20),
        el(
          'span',
          {},
          el('b', {}, "It isn't sent yet."),
          ` Your PDF is signed, but only you have it. ${who} ${after ? 'signs next, and' : ''} gets it when you email it.`.replace(
            /  +/g,
            ' '
          )
        )
      ),
      el(
        'dl',
        { class: 'sp-facts' },
        el('dt', {}, 'File'),
        el(
          'dd',
          {},
          el('span', { class: 'sp-cut' }, file.name),
          el('small', {}, size(file.size))
        ),
        mail.to && el('dt', {}, 'To'),
        mail.to &&
          el(
            'dd',
            {},
            el(
              'span',
              { class: 'sp-to' },
              el('span', { class: 'sp-cut' }, mail.to),
              request && el('small', {}, `${who} ${why}`)
            ),
            copyTo
          ),
        mail.cc.length > 0 && el('dt', {}, 'Copy'),
        mail.cc.length > 0 &&
          el('dd', {}, el('span', { class: 'sp-cut' }, mail.cc.join(', ')))
      ),
      main,
      next,
      el('div', { class: 'dlg-actions' }, copy, instead)
    )
  );
  const backdrop = el('div', { class: 'dlg-backdrop' }, dialog);

  const steps = (...lines: (string | Node)[]) =>
    next.replaceChildren(el('ol', {}, ...lines.map((l) => el('li', {}, l))));

  const email = () => {
    saveFile(file);
    main.replaceWith(mailLink);
    if (second === 'email') instead?.remove();
    copy.textContent = 'Save it again';
    copy.hidden = false;
    mailLink.focus();
    // (after the download has started: one click can't always do both)
    if (!phone) setTimeout(() => press(mail.url), 400);
    const button = el('b', {}, 'Open the email');
    steps(
      phone
        ? el(
            'span',
            {},
            'When the PDF is saved, press ',
            button,
            mail.to
              ? `. It's addressed to ${mail.to}.`
              : ', and address it to the person who sent you the PDF.'
          )
        : el(
            'span',
            {},
            mail.to
              ? `An email to ${mail.to} is opening. If it isn't, press `
              : "An email is opening: address it to the person who sent you the PDF. If it isn't, press ",
            button,
            ' or write one yourself.'
          ),
      el(
        'span',
        {},
        'Attach ',
        el('b', {}, file.name),
        phone
          ? ' (usually in Downloads, in your files).'
          : ' (it was just saved, usually in Downloads).'
      ),
      'Press Send in your email.'
    );
    onSent();
  };
  const viaShare = async () => {
    try {
      await navigator.share({
        files: [file],
        title: mail.subject,
        text: mail.body.replace(/\r\n/g, '\n'),
      });
    } catch (err) {
      // (closed without choosing: nothing was sent)
      if ((err as Error)?.name === 'AbortError') return;
      console.warn('share', err);
      email();
      return;
    }
    if (phone) {
      instead?.remove();
      copy.hidden = false;
    }
    steps(
      mail.to
        ? `In your email app, check that it goes to ${[mail.to, ...mail.cc].join(', ')}.`
        : 'In your email app, address it to the person who sent you the PDF.',
      'Press Send there.'
    );
    onSent();
  };

  const finish = () => {
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    finish();
  };
  document.addEventListener('keydown', onKey, true);
  closeX.addEventListener('click', finish);
  main.addEventListener('click', ways[first].run);
  if (instead && second) instead.addEventListener('click', ways[second].run);
  copy.addEventListener('click', () => saveFile(file));
  copyTo.addEventListener('click', () => {
    void navigator.clipboard
      ?.writeText(mail.to)
      .then(() => (copyTo.textContent = 'Copied'))
      .catch(() => {});
  });
  showModal(backdrop);
  main.focus();
}
