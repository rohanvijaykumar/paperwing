/**
 * One look for every scrollbar, in the workspace, the viewer and every tool
 * page, the same on Windows, macOS and Linux: thin and rounded, with no
 * track or arrows, shown only while that area scrolls, or while the pointer
 * is at its edge (so it can be grabbed).
 *
 * Chromium draws ::-webkit-scrollbar the same on every system. An element
 * that sets scrollbar-width or scrollbar-color gets the system's scrollbar
 * instead, so those are only used to hide one (scrollbar-width: none).
 */

const SHOWN = 'pw-sb-shown';
/** How long a scrollbar stays after the last scroll */
const HIDE_AFTER = 900;
/** How near the edge the pointer brings it back */
const EDGE = 14;

/** `scope`: '' for a page, ':host ' inside a shadow root */
export function scrollbarCss(scope = ''): string {
  // (:not() outranks the viewer's own `:host *` scrollbar rules)
  const any = `${scope}*:not(.pw-sb-x)`;
  const shown = `${scope}.${SHOWN}:not(.pw-sb-x)`;
  return `
${scope}* { scrollbar-color: auto !important; }
${scope}#stage, ${scope}#inspector, ${scope}.CustomToolbar {
  scrollbar-width: auto !important;
}
${any}::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
${any}::-webkit-scrollbar-track,
${any}::-webkit-scrollbar-corner { background: transparent; }
${any}::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
${any}::-webkit-scrollbar-thumb {
  min-width: 32px;
  min-height: 32px;
  border: 2px solid transparent;
  border-radius: 6px;
  background: transparent;
  background-clip: padding-box;
}
${shown}::-webkit-scrollbar-thumb {
  background-color: light-dark(rgb(0 0 0 / 0.32), rgb(255 255 255 / 0.3));
}
${shown}::-webkit-scrollbar-thumb:hover,
${shown}::-webkit-scrollbar-thumb:active {
  background-color: light-dark(rgb(0 0 0 / 0.5), rgb(255 255 255 / 0.5));
}
`;
}

function scrolls(el: Element, axis: 'y' | 'x'): boolean {
  const over =
    axis === 'y'
      ? el.scrollHeight > el.clientHeight + 1
      : el.scrollWidth > el.clientWidth + 1;
  if (!over) return false;
  if (el === el.ownerDocument.scrollingElement) return true;
  const o = getComputedStyle(el)[axis === 'y' ? 'overflowY' : 'overflowX'];
  return o === 'auto' || o === 'scroll';
}

/** Styles every scrollbar in `root` and shows each one as it's used */
export function initScrollbars(root: Document | ShadowRoot = document): void {
  const doc = root instanceof Document ? root : root.ownerDocument;
  const win = doc.defaultView ?? window;
  const style = doc.createElement('style');
  style.dataset.pw = 'scrollbars';
  style.textContent = scrollbarCss(root instanceof Document ? '' : ':host ');
  (root instanceof Document ? root.head : root).append(style);

  const timers = new WeakMap<Element, number>();
  const show = (el: Element) => {
    el.classList.add(SHOWN);
    win.clearTimeout(timers.get(el));
    timers.set(
      el,
      win.setTimeout(() => el.classList.remove(SHOWN), HIDE_AFTER)
    );
  };

  root.addEventListener(
    'scroll',
    (e) => {
      const t = e.target;
      const el =
        t instanceof win.Document
          ? t.scrollingElement
          : t instanceof win.Element
            ? t
            : null;
      if (el) show(el);
    },
    { capture: true, passive: true }
  );

  // At a scrollbar's edge: shown, so it can be grabbed (and stays while
  // it's dragged, as dragging scrolls)
  let frame = 0;
  let last: PointerEvent | null = null;
  const near = (e: PointerEvent) => {
    let el = e.target instanceof win.Element ? e.target : null;
    for (; el; el = el.parentElement) {
      const r = el.getBoundingClientRect();
      const right =
        e.clientX >= r.right - EDGE && e.clientX <= r.right && scrolls(el, 'y');
      const bottom =
        e.clientY >= r.bottom - EDGE &&
        e.clientY <= r.bottom &&
        scrolls(el, 'x');
      if (right || bottom) show(el);
    }
  };
  root.addEventListener(
    'pointermove',
    (e) => {
      const p = e as PointerEvent;
      if (p.pointerType !== 'mouse') return;
      last = p;
      if (frame) return;
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        if (last) near(last);
      });
    },
    { capture: true, passive: true }
  );
}
