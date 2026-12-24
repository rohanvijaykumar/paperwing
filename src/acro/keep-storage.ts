import { desktop } from './desktop';

let keeping: ReturnType<typeof setTimeout> | undefined;
/** After a change in localStorage that should survive a crash: it's on disk
 *  a moment later (several changes at once are one write) */
export function keepSoon() {
  if (!desktop?.keepStorage) return;
  clearTimeout(keeping);
  keeping = setTimeout(() => desktop.keepStorage?.(), 300);
}
