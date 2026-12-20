/**
 * Scrolls the view while text is being selected with the pointer near or
 * past its top or bottom (or side) edge, so a selection can go on down a
 * page and onto the next without letting go. The nearer the edge, and the
 * further past it, the faster. As the pages move under a still pointer,
 * the selection's end follows: the viewer only moves it on a pointer move
 * over a page, so one is handed to it at the pointer (held inside the
 * view) after each step.
 */

/** How far in from an edge scrolling starts (px), at most */
const EDGE = 40;
/** Fastest scroll, in px per 16 ms */
const MAX_SPEED = 60;

/** px per 16 ms for a pointer `d` px into the edge band (past the edge too) */
export function edgeSpeed(d: number, band: number): number {
  if (d <= 0) return 0;
  return Math.min(MAX_SPEED, 2 + (d / band) * 6 + Math.max(0, d - band) * 0.4);
}

/** How far into the band along one axis: + toward the end, - toward the start */
export function edgeDepth(
  p: number,
  lo: number,
  hi: number,
  band: number
): number {
  if (p > hi - band) return p - (hi - band);
  if (p < lo + band) return p - (lo + band);
  return 0;
}

/** The element that scrolls the pages: `area` or the nearest one inside it */
function scroller(area: HTMLElement): HTMLElement {
  const fits = (el: HTMLElement) =>
    el.scrollHeight > el.clientHeight + 1 ||
    el.scrollWidth > el.clientWidth + 1;
  if (fits(area)) return area;
  const all = area.querySelectorAll<HTMLElement>('*');
  for (const el of all) {
    const o = getComputedStyle(el);
    if (/(auto|scroll)/.test(o.overflowY + o.overflowX) && fits(el)) return el;
  }
  return area;
}

/**
 * Starts it for the viewer whose scroll area `area()` gives; `selecting()`
 * says whether a text selection is being dragged out. Returns a function
 * that stops it.
 */
export function installDragScroll(
  area: () => HTMLElement | null,
  selecting: () => boolean
): () => void {
  const ours = new WeakSet<Event>();
  let armed = false;
  let frame = 0;
  let last = 0;
  let x = 0;
  let y = 0;
  let pointerId = 1;
  let pointerType = 'mouse';
  /** Where a move was last handed over, and the scroll then */
  let sent = '';

  const stop = () => {
    armed = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    frame = 0;
    const a = area();
    if (!armed || !a || !selecting()) return;
    const el = scroller(a);
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    const dt = last ? Math.min(64, now - last) / 16 : 1;
    last = now;
    const bandY = Math.min(EDGE, r.height / 6);
    const bandX = Math.min(EDGE, r.width / 6);
    const dy = edgeDepth(y, r.top, r.bottom, bandY);
    const dx =
      el.scrollWidth > el.clientWidth + 1
        ? edgeDepth(x, r.left, r.right, bandX)
        : 0;
    const top = el.scrollTop;
    const left = el.scrollLeft;
    if (dy) el.scrollTop += Math.sign(dy) * edgeSpeed(Math.abs(dy), bandY) * dt;
    if (dx)
      el.scrollLeft += Math.sign(dx) * edgeSpeed(Math.abs(dx), bandX) * dt;
    // The selection's end to the pointer, held inside the view, when the
    // pages moved under it or it is outside the view (where the pages
    // don't hear it)
    const cx = Math.max(r.left + 2, Math.min(r.right - 2, x));
    const cy = Math.max(r.top + 2, Math.min(r.bottom - 2, y));
    const key = `${cx},${cy},${el.scrollTop},${el.scrollLeft}`;
    if (
      key !== sent &&
      (el.scrollTop !== top || el.scrollLeft !== left || cx !== x || cy !== y)
    ) {
      sent = key;
      const root = a.getRootNode() as Document | ShadowRoot;
      const target = root.elementFromPoint?.(cx, cy);
      if (target) {
        const ev = new PointerEvent('pointermove', {
          clientX: cx,
          clientY: cy,
          buttons: 1,
          pointerId,
          pointerType,
          isPrimary: true,
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        ours.add(ev);
        target.dispatchEvent(ev);
      }
    }
    if (dy || dx || cx !== x || cy !== y) frame = requestAnimationFrame(tick);
  };

  const run = () => {
    if (frame) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const a = area();
    armed = !!a && e.composedPath().includes(a);
    x = e.clientX;
    y = e.clientY;
    pointerId = e.pointerId;
    pointerType = e.pointerType || 'mouse';
    sent = '';
  };
  const onMove = (e: PointerEvent) => {
    if (ours.has(e) || !armed) return;
    if (!(e.buttons & 1)) return stop();
    x = e.clientX;
    y = e.clientY;
    if (selecting()) run();
  };
  const onUp = () => stop();

  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('blur', onUp);
  return () => {
    stop();
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    window.removeEventListener('blur', onUp);
  };
}
