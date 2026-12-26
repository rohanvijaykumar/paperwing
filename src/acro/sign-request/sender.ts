/**
 * Who asks for a signature: the signer sees their name, and the signed PDF
 * goes back to their address. Asked for with the first request, then kept in
 * Preferences (on this computer only).
 */
import './sender.css';
import { showModal } from '../modal';
import { getPrefs, setPrefs } from '../prefs';
import { el } from '../tools/dom';
import { icon } from '../icons';
import { desktop, type SentRequest } from '../desktop';
import type { DialogChoice } from '../tools/custom';
import { emailAddress, type Person } from './request';

/** The sender, if they've been asked */
export function sender(): Person | null {
  const p = (getPrefs().requestFrom ?? {}) as Partial<Person>;
  const name = typeof p.name === 'string' ? p.name.trim() : '';
  const email = emailAddress(p.email);
  return name && email ? { name, email } : null;
}

const box = (id: string, value: string, more: Record<string, string>) =>
  el('input', { type: 'text', class: 'dlg-input', id, value, ...more });

/** Their name and address, typed: what's wrong with them, or the two */
function read(name: HTMLInputElement, email: HTMLInputElement) {
  const typed = name.value.trim().slice(0, 200);
  const at = emailAddress(email.value);
  if (!typed) return { wrong: name, why: 'Enter your name.' };
  if (!at)
    return {
      wrong: email,
      why: email.value.trim()
        ? 'Check your email address.'
        : 'Enter your email address.',
    };
  return { person: { name: typed, email: at } };
}

/** Asks for them, once: null if it's closed */
export function askSender(): Promise<Person | null> {
  return new Promise((resolve) => {
    const known = (getPrefs().requestFrom ?? {}) as Partial<Person>;
    const name = box('rq-name', String(known.name ?? ''), {
      autocomplete: 'name',
    });
    const email = box('rq-email', String(known.email ?? ''), {
      autocomplete: 'email',
      inputmode: 'email',
      spellcheck: 'false',
    });
    const status = el('p', { class: 'rq-status', role: 'alert' });
    const finish = (p: Person | null) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(p);
    };
    const go = () => {
      const r = read(name, email);
      if (!r.person) {
        status.textContent = r.why;
        r.wrong.focus();
        return;
      }
      setPrefs({ requestFrom: r.person });
      finish(r.person);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const typing = e.target === name || e.target === email;
      if (e.key !== 'Escape' && !(e.key === 'Enter' && typing)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') finish(null);
      else go();
    };
    const button = (cls: string, label: string, onClick: () => void) =>
      el('button', { type: 'button', class: cls, onClick }, label);
    const backdrop = el(
      'div',
      { class: 'dlg-backdrop' },
      el(
        'div',
        { class: 'dlg', role: 'dialog', 'aria-labelledby': 'rq-title' },
        el(
          'div',
          { class: 'dlg-head' },
          el('h2', { id: 'rq-title' }, 'Your name and email')
        ),
        el(
          'div',
          { class: 'dlg-body' },
          el(
            'p',
            {},
            'The person signing sees your name, and sends the signed PDF back to this address. You can change both in Preferences.'
          ),
          el('label', { class: 'cs-field' }, el('span', {}, 'Name'), name),
          el('label', { class: 'cs-field' }, el('span', {}, 'Email'), email),
          status,
          el(
            'div',
            { class: 'dlg-actions' },
            button('pill-btn', 'Cancel', () => finish(null)),
            button('accent-btn', 'Continue', go)
          )
        )
      )
    );
    document.addEventListener('keydown', onKey, true);
    showModal(backdrop);
    (name.value ? email : name).focus();
  });
}

/** What Preferences lends the section */
interface Ui {
  toast(message: string): void;
  ask<T>(
    title: string,
    message: string,
    choices: Required<DialogChoice<T>>[],
    cancel: T
  ): Promise<T>;
}

/** Preferences ▸ Signatures: who asks, and the copies of what was
 *  sent */
export function requestSettings(ui: Ui): Node[] {
  const known = (getPrefs().requestFrom ?? {}) as Partial<Person>;
  const name = box('rq-pref-name', String(known.name ?? ''), {
    autocomplete: 'name',
  });
  const email = box('rq-pref-email', String(known.email ?? ''), {
    autocomplete: 'email',
    inputmode: 'email',
    spellcheck: 'false',
  });
  const wrong = el('small', { class: 'rq-status', role: 'alert' });
  const save = () => {
    const bad = !!email.value.trim() && !emailAddress(email.value);
    wrong.textContent = bad ? 'Check your email address.' : '';
    // (one that isn't an address isn't kept: the next request asks)
    setPrefs({
      requestFrom: {
        name: name.value.trim().slice(0, 200),
        email: emailAddress(email.value),
      },
    });
  };
  name.addEventListener('change', save);
  email.addEventListener('change', save);

  const list = el('ul', { class: 'rq-sent' });
  const none = el('p', { class: 'muted' }, 'You haven’t sent any requests.');
  const all = el(
    'button',
    { type: 'button', class: 'pill-btn', id: 'rq-delete-all' },
    'Delete all…'
  );
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const row = (r: SentRequest) =>
    el(
      'li',
      { 'data-id': r.id },
      el(
        'span',
        {},
        el('b', { title: r.name }, r.name),
        el(
          'small',
          {},
          `${r.to ? `To ${r.to}, ` : ''}${day.format(new Date(r.sent))}`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'tb-btn',
          title: 'Delete',
          'aria-label': `Delete the copy of ${r.name}`,
          onClick: () => void remove(r),
        },
        icon('trash', 16)
      )
    );
  const draw = async () => {
    const sent =
      (await desktop?.requests?.list().catch((): SentRequest[] => [])) ?? [];
    list.replaceChildren(...sent.map(row));
    list.hidden = all.hidden = !sent.length;
    none.hidden = !!sent.length;
  };
  const remove = async (r: SentRequest) => {
    const at = [...list.children].findIndex(
      (li) => (li as HTMLElement).dataset.id === r.id
    );
    const ok = await desktop?.requests?.delete(r.id).catch(() => false);
    if (!ok) ui.toast(`Couldn't delete the copy of ${r.name}`);
    await draw();
    // (the keyboard stays in the list)
    const next = list.children[Math.min(at, list.children.length - 1)];
    (next?.querySelector('button') ?? email).focus();
  };
  all.addEventListener('click', async () => {
    const go = await ui.ask(
      'Delete all copies?',
      'Paperwing won’t be able to check the signed PDFs that come back for them.',
      [
        { label: 'Cancel', value: false, kind: 'secondary' },
        { label: 'Delete all', value: true, kind: 'primary' },
      ],
      false
    );
    if (!go) return;
    if (!(await desktop?.requests?.clear().catch(() => false)))
      ui.toast("Couldn't delete the copies");
    await draw();
    email.focus();
  });
  list.hidden = all.hidden = none.hidden = true;
  void draw();

  return [
    el('div', { class: 'pref-group' }, 'Signature requests'),
    el(
      'p',
      { class: 'rq-hint' },
      'The person signing sees your name, and sends the signed PDF back to this address.'
    ),
    el(
      'div',
      { class: 'rq-who' },
      el('label', { class: 'cs-field' }, el('span', {}, 'Name'), name),
      el('label', { class: 'cs-field' }, el('span', {}, 'Email'), email)
    ),
    wrong,
    el('div', { class: 'pref-group' }, 'Copies of sent requests'),
    el(
      'p',
      { class: 'rq-hint' },
      'Kept on this computer for a year, to check that nothing else changed in the signed PDF that comes back. Without its copy, it can’t be checked.'
    ),
    none,
    list,
    all,
  ];
}
