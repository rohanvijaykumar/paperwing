/** Small DOM helpers for the report window */
import { icon, type IconName } from '../icons';

type Child = Node | string | null | false | undefined;
type Attrs = Record<
  string,
  string | number | boolean | null | undefined | ((e: never) => void)
>;

/** An element: attributes, `on…` listeners, children */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (typeof v === 'function')
      e.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...(children.filter(Boolean) as (Node | string)[]));
  return e;
}

export const button = (
  label: Child,
  onClick: (e: MouseEvent) => void,
  className = 'pill-btn',
  attrs: Attrs = {}
): HTMLButtonElement =>
  el('button', { type: 'button', class: className, onClick, ...attrs }, label);

/** A button showing only an icon, with its name for screen readers */
export const iconButton = (
  name: IconName,
  label: string,
  onClick: (e: MouseEvent) => void,
  className = 'rp-icon-btn'
): HTMLButtonElement =>
  el(
    'button',
    {
      type: 'button',
      class: className,
      title: label,
      'aria-label': label,
      onClick,
    },
    icon(name, 16)
  );

/** Waits for the page to paint twice (an element hidden is then gone from
 *  what's on screen) */
export const nextPaint = (): Promise<void> =>
  new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(() => r()))
  );

/** m:ss */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The dialog on top answers Escape */
export function isTop(backdrop: HTMLElement): boolean {
  const all = document.querySelectorAll('.dlg-backdrop');
  return all[all.length - 1] === backdrop;
}
