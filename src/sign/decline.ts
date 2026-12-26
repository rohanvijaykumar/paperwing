/** The signing page: someone who won't sign tells whoever asked, by email */
import { icon } from '../acro/icons';
import { showModal } from '../acro/modal';
import { el } from '../acro/tools/dom';
import type { SignRequest } from '../acro/sign-request/request';
import { declineEmail } from './fields';

export function declineDialog(
  request: SignRequest | null,
  fileName: string,
  signer: string,
  onSent: () => void
): void {
  const who = request?.from.name || request?.from.email || 'the sender';
  const why = el('textarea', {
    class: 'dlg-input sp-why',
    id: 'sp-why',
    rows: '4',
    maxlength: '1000',
  });
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    document.getElementById('sp-decline')?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    e.preventDefault();
    close();
  };
  const go = () => {
    const mail = declineEmail(request, fileName, signer, why.value.trim());
    const a = el('a', { href: mail.url });
    document.body.append(a);
    a.click();
    a.remove();
    onSent();
    close();
  };
  const backdrop = el(
    'div',
    { class: 'dlg-backdrop' },
    el(
      'div',
      { class: 'dlg', role: 'dialog', 'aria-labelledby': 'sp-decline-title' },
      el(
        'div',
        { class: 'dlg-head' },
        el('h2', { id: 'sp-decline-title' }, 'Tell them you won’t sign')
      ),
      el(
        'div',
        { class: 'dlg-body' },
        el(
          'p',
          {},
          `This opens an email to ${who}. The PDF isn’t signed or attached, and nothing is sent until you press Send in your email.`
        ),
        el(
          'label',
          { class: 'cs-field' },
          el('span', {}, 'Why (optional)'),
          why
        ),
        el(
          'div',
          { class: 'dlg-actions' },
          el(
            'button',
            { type: 'button', class: 'pill-btn', onClick: close },
            'Cancel'
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'accent-btn',
              id: 'sp-say-no',
              onClick: go,
            },
            icon('mail', 16),
            'Open the email'
          )
        )
      )
    )
  );
  document.addEventListener('keydown', onKey, true);
  showModal(backdrop);
  why.focus();
}
