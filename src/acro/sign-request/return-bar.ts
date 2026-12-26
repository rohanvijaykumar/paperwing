/** The banner over a signed PDF that came back: what return-check.ts found */
import './return-bar.css';
import { el } from '../tools/dom';
import { icon, type IconName } from '../icons';
import type { Verdict } from './return-check';

const ID = 'return-bar';

const ICONS: Record<Verdict['tone'], IconName> = {
  ok: 'check',
  missing: 'form',
  changed: 'alert',
  unsure: 'help',
};

export interface ReturnActions {
  compare(): void;
  saveBeside(): void;
  dismiss(): void;
}

/** Shows it in `stage` (the document's area); null takes it away. 'checking':
 *  a long document is still being looked through */
export function showReturnBar(
  stage: HTMLElement,
  shown: Verdict | 'checking' | null,
  actions?: ReturnActions
): void {
  let bar = document.getElementById(ID);
  if (!shown || !actions) {
    bar?.remove();
    return;
  }
  if (!bar) {
    // (polite: read out when it comes, without taking the focus)
    bar = el('div', { id: ID, role: 'status' });
    stage.append(bar);
  }
  const button = (cls: string, label: string, onClick: () => void) =>
    el('button', { type: 'button', class: cls, onClick }, label);
  const close = el(
    'button',
    {
      type: 'button',
      class: 'tb-btn',
      title: 'Dismiss',
      'aria-label': 'Dismiss',
      onClick: actions.dismiss,
    },
    icon('close')
  );
  if (shown === 'checking') {
    bar.dataset.tone = 'checking';
    bar.replaceChildren(
      el('p', {}, 'Checking the signed PDF against the one you sent…'),
      close
    );
    return;
  }
  bar.dataset.tone = shown.tone;
  bar.replaceChildren(
    ...[
      icon(ICONS[shown.tone], 18),
      el('p', {}, shown.text),
      el(
        'div',
        { class: 'rb-actions' },
        shown.sent &&
          (shown.tone === 'changed' || shown.tone === 'unsure') &&
          button('accent-btn', 'Compare', actions.compare),
        shown.beside &&
          button('pill-btn', 'Save next to the original', actions.saveBeside)
      ),
      close,
    ]
  );
}
