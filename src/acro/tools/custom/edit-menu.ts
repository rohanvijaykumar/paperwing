/**
 * A small menu of choices in the app's popover (host.popover), drawn with
 * the app's menu classes (app.css .menu, .menu-item): the floating
 * toolbar's tool groups in Annotate & draw, and the Edit scope in Edit text
 * & images. Up/Down/Home/End move between items; Escape and a press
 * outside close it (the app's popover does that).
 */
import { icon, type IconName } from '../../icons';
import { el } from '../dom';

export interface MenuChoice {
  label: string;
  icon?: IconName;
  /** A tick shows: the current tool, or a scope that's on */
  checked?: boolean;
  /** Keep the menu open after the choice (multi-select) */
  keepOpen?: boolean;
  onPick(): void;
}

/** Closes the app's popover holding this (it has no close of its own: a
 *  press outside it closes it) */
export function closeMenu(content: HTMLElement): void {
  if (!content.isConnected) return;
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, composed: true })
  );
}

export function menuList(label: string, choices: MenuChoice[]): HTMLElement {
  const list = el('div', { class: 'menu', role: 'menu', 'aria-label': label });
  const anyChecks = choices.some((c) => c.checked !== undefined);
  const draw = () => {
    list.replaceChildren(
      ...choices.map((c) => {
        const b = el(
          'button',
          {
            type: 'button',
            class: `menu-item${c.checked ? ' is-checked' : ''}`,
            role: anyChecks ? 'menuitemcheckbox' : 'menuitem',
            'aria-checked': anyChecks ? String(!!c.checked) : undefined,
          },
          el('span', { class: 'mi-icon' }, c.icon ? icon(c.icon, 16) : ''),
          el('span', { class: 'mi-label' }, c.label),
          anyChecks &&
            el(
              'span',
              { class: 'mi-check' },
              c.checked ? icon('check', 14) : ''
            )
        );
        b.addEventListener('click', () => {
          c.onPick();
          if (c.keepOpen) {
            const at = choices.indexOf(c);
            draw();
            list.querySelectorAll<HTMLButtonElement>('.menu-item')[at]?.focus();
          } else closeMenu(list);
        });
        return b;
      })
    );
  };
  draw();
  list.addEventListener('keydown', (e) => {
    const items = [...list.querySelectorAll<HTMLButtonElement>('.menu-item')];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (at + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (at - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    items[next]?.focus();
  });
  return list;
}

/** The floating toolbar's button for a quick-mode tool (to anchor a menu
 *  to it): the toolbar is app.ts's, found by the button's name */
export function quickButton(label: string): HTMLElement | null {
  for (const b of document.querySelectorAll<HTMLElement>(
    '#quickbar .qb-btn[aria-label]'
  ))
    if (b.getAttribute('aria-label') === label) return b;
  return null;
}
