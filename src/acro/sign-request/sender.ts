/**
 * Who asks for a signature: the signer sees their name, and the signed PDF
 * goes back to their address. Typed in the panel with the first request, then
 * kept in Preferences (on this computer only).
 */
import './sender.css';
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

/** Kept for the next request */
export const keepSender = (p: Person) => setPrefs({ requestFrom: p });

const box = (id: string, value: string, more: Record<string, string>) =>
  el('input', { type: 'text', class: 'dlg-input', id, value, ...more });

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
