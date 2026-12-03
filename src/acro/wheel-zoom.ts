/**
 * Ctrl (⌘) + mouse wheel zoom: even steps, eased; trackpad pinches follow
 * the fingers.
 *
 * The viewer (EmbedPDF) scales the page by 1 − deltaY/100 per wheel event.
 * That suits a trackpad pinch (many small deltas), but one notch of a mouse
 * wheel is deltaY 100 on Windows: zooming out jumped straight to the
 * smallest zoom and zooming in doubled it. Paperwing used to patch the
 * viewer's minified code for this, until a viewer update renamed that code
 * and the patch quietly stopped applying. Now the wheel events are put right
 * before the viewer sees them, using nothing but its wheel handler's
 * documented formula: each notch is one even step (×1.15 in, ÷1.15 out),
 * eased over a few frames through the viewer's own live preview, and no
 * event can scale the page by zero or less.
 *
 * Telling a pinch from a wheel is done as PDF.js does: a pinch arrives as a
 * wheel event with ctrlKey set while the Ctrl key isn't actually down.
 */

/** On Windows and Linux, a ctrlKey wheel event this big or bigger is a
 *  mouse wheel's notch (100 px, or 33 px or more at other settings) whose
 *  Ctrl key went unseen, not a pinch */
const PINCH_MAX = 30;

/** One notch of a mouse wheel (Windows: 100 px) zooms by this much */
export const ZOOM_STEP = 1.15;

/** How long after its last wheel event the viewer commits a zoom and draws
 *  the page sharp (its preview only stretches the picture); a zoom under
 *  way is committed every 100 ms as it goes: the 'zoom drawn as it goes'
 *  patch in reskin/viewer-patches.ts */
export const COMMIT_MS = 80;

export interface WheelLike {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** How far a wheel event moves, in pixels (lines and pages counted as
 *  Chromium counts them) */
export function wheelPixels(e: Pick<WheelLike, 'deltaY' | 'deltaMode'>) {
  return e.deltaMode === 1
    ? e.deltaY * 40
    : e.deltaMode === 2
      ? e.deltaY * 800
      : e.deltaY;
}

/**
 * A trackpad pinch (or a touchpad's on Windows): the browser sends it as a
 * wheel event with ctrlKey set, though nobody is holding Ctrl; macOS sends
 * nothing else that way. On Windows a pinch's delta is under PINCH_MAX.
 * (PDF.js takes only those under 5% a pinch: a quick pinch, or events the
 * browser merged while the page was busy drawing, went over that and were
 * taken for a sliver of a wheel's notch, so the zoom lagged the fingers.)
 */
export function isPinch(e: WheelLike, ctrlHeld: boolean, mac: boolean) {
  if (!e.ctrlKey || e.metaKey || ctrlHeld) return false;
  if (e.deltaMode !== 0 || e.deltaX !== 0) return false;
  return mac || Math.abs(e.deltaY) < PINCH_MAX;
}

/**
 * How much a zoom wheel event scales the page (above 1 zooms in).
 *  - a pinch: as the fingers moved (the viewer's own rule, made safe for
 *    big deltas: it never reaches zero or runs away)
 *  - a wheel: one ZOOM_STEP per notch. A notch is 100 px on Windows and
 *    Linux; a Mac sends a line (40 px) per notch, a fraction of one for a
 *    slow turn. High-resolution wheels send a notch in parts, which add up
 *    to the same step. A wild spin is held to four notches per event.
 */
export function zoomFactor(e: WheelLike, pinch: boolean, mac: boolean) {
  const px = wheelPixels(e);
  // (a pinch moves a few pixels an event; held to ±200, ×7.4 at most)
  if (pinch) return Math.exp(-Math.max(-200, Math.min(200, px)) / 100);
  const notches = Math.max(-4, Math.min(4, px / (mac ? 40 : 100)));
  return ZOOM_STEP ** -notches;
}

/** The deltaY the viewer turns into this scale (it scales by 1 − dy/100) */
export const deltaForFactor = (factor: number) => 100 * (1 - factor);

/** Zoom levels the viewer allows (its zoom plugin's minZoom, maxZoom) */
export interface ZoomLimits {
  min: number;
  max: number;
}

/**
 * Puts Ctrl/⌘ + wheel right on the viewer inside `host`.
 *  - `area()`: the viewer's scroll area, where its wheel handler listens
 *  - `zoom()`: the zoom now (1 = 100%), how far the viewer's live preview
 *    has scaled it since (null if that can't be seen), and the limits
 * Returns a function that stops it.
 */
export function installWheelZoom(
  host: HTMLElement,
  area: () => HTMLElement | null,
  zoom: () => {
    level: number;
    preview: number | null;
    limits: ZoomLimits;
  } | null,
  mac: boolean
): () => void {
  const ours = new WeakSet<Event>();
  let ctrlHeld = false;
  // Only when the preview can't be seen: a gesture is taken to last until
  // the viewer commits it, COMMIT_MS after its last event
  let gestureUntil = 0;
  let start = 1;
  /** How far this gesture has scaled the page so far */
  let scaled = 1;
  /** Notches still to show (as a log of their scale), eased frame by frame */
  let pending = 0;
  let frame = 0;
  /** Set for a frame after the viewer commits a zoom: it scrolls the page
   *  to match in its next frame, and a zoom started before that would
   *  measure the page where it was. Meanwhile a pinch is held here (as a
   *  log of its scale), and a notch waits in `pending`. */
  let settling = 0;
  let held = 0;
  let at = { x: 0, y: 0, target: null as EventTarget | null };
  let limits: ZoomLimits = { min: 0.2, max: 60 };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Control') ctrlHeld = e.type === 'keydown';
  };
  const onBlur = () => (ctrlHeld = false);

  /** Hands the viewer one wheel event that scales the page by `factor` */
  const send = (factor: number) => {
    const now = performance.now();
    const z = zoom();
    if (z) limits = z.limits;
    if (z && z.preview !== null) {
      // What the page shows right now: the committed zoom times the
      // viewer's live preview (no guessing when it commits: a slow
      // computer can be late by more than a frame)
      start = z.level;
      scaled = z.preview;
    } else if (now > gestureUntil) {
      start = z?.level ?? 1;
      scaled = 1;
    }
    // Within the viewer's limits, so the preview doesn't overshoot and
    // spring back when the zoom is committed
    const lo = limits.min / start;
    const hi = limits.max / start;
    const next = Math.max(lo, Math.min(hi, scaled * factor));
    const f = next / scaled;
    if (Math.abs(f - 1) < 1e-6) return false;
    scaled = next;
    gestureUntil = now + COMMIT_MS;
    const target =
      at.target instanceof Node && at.target.isConnected ? at.target : area();
    if (!target) return false;
    const ev = new WheelEvent('wheel', {
      deltaY: deltaForFactor(f),
      deltaMode: 0,
      ctrlKey: true,
      clientX: at.x,
      clientY: at.y,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    ours.add(ev);
    const before = z?.level;
    target.dispatchEvent(ev);
    // Committed (it is every 100 ms as a zoom goes on): wait until the
    // viewer has laid the pages out again and scrolled to match ('zoom lands
    // in one frame' marks its scroll area meanwhile)
    if (before !== undefined && zoom()?.level !== before && !settling) settle();
    return true;
  };

  const settle = () => {
    settling = requestAnimationFrame(() => {
      settling = 0;
      if ((area() as { __pwHold?: boolean } | null)?.__pwHold) {
        settle();
        return;
      }
      if (held) {
        const h = held;
        held = 0;
        send(Math.exp(h));
      }
      if (pending && !frame) ease();
    });
  };

  const ease = () => {
    frame = 0;
    // (the viewer still settling a zoom it has done: see settle)
    if (settling) return;
    // Half of what's left each frame: quick, then settling, done in five
    // frames or so
    const part = Math.abs(pending) < 0.01 ? pending : pending * 0.5;
    pending -= part;
    const moved = send(Math.exp(part));
    if (!moved) pending = 0; // at the smallest or largest zoom
    if (pending) frame = requestAnimationFrame(ease);
  };

  const onWheel = (e: WheelEvent) => {
    if (ours.has(e)) return; // ours, on its way to the viewer
    if (!e.ctrlKey && !e.metaKey) return;
    const a = area();
    if (!a || !e.composedPath().includes(a)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const pinch = isPinch(e, ctrlHeld, mac);
    const factor = zoomFactor(e, pinch, mac);
    at = { x: e.clientX, y: e.clientY, target: e.composedPath()[0] ?? null };
    if (pinch) {
      // Follows the fingers: no easing, nothing waiting
      pending = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      if (settling) held += Math.log(factor);
      else send(factor);
      return;
    }
    // Turning back mid-ease drops what was still to come the other way
    if (pending && Math.sign(pending) !== Math.sign(Math.log(factor)))
      pending = 0;
    pending += Math.log(factor);
    if (!frame && !settling) ease();
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('blur', onBlur);
  // (capture, on the viewer's host: before the viewer's own handler)
  host.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(settling);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    window.removeEventListener('blur', onBlur);
    host.removeEventListener('wheel', onWheel, { capture: true });
  };
}
