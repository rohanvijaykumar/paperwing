/** The signing page's popovers (the color picker, a signature's menu), as
 *  the app's: under what opened them, closed by a press elsewhere or Escape */
import { el } from '../acro/tools/dom';

let closeOpen: (() => void) | null = null;

export function popover(anchor: HTMLElement, content: HTMLElement): () => void {
  closeOpen?.();
  const box = el('div', { class: 'popover' }, content);
  document.getElementById('popover-layer')!.append(box);
  const a = anchor.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const gap = 8;
  const below = a.bottom + 4;
  const top =
    below + b.height + gap <= innerHeight ? below : a.top - 4 - b.height;
  box.style.top = `${Math.max(gap, Math.min(innerHeight - b.height - gap, top))}px`;
  box.style.left = `${Math.max(gap, Math.min(innerWidth - b.width - gap, a.left))}px`;

  const close = () => {
    if (closeOpen !== close) return;
    closeOpen = null;
    box.remove();
    window.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
  };
  const outside = (e: Event) => {
    if (!box.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
    anchor.focus();
  };
  closeOpen = close;
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', close);
  box
    .querySelector<HTMLElement>('button, [role="slider"], input')
    ?.focus({ preventScroll: true });
  return close;
}
