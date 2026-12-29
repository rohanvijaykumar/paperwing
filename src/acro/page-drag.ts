/**
 * Dragging pages, from Page thumbnails or Organize pages' grid (both start
 * one here and pass it the pointer):
 *
 * - among a document's own pages they move; with Ctrl (⌥ on a Mac) they're
 *   copied there;
 * - held over another document's tab, that document comes to the front, and
 *   the pages go among its pages: copied, or moved with Shift. Let go on
 *   the tab itself, they go at the document's end;
 * - on the empty part of the tab bar they become a new document;
 * - out of the window (or when another app comes to the front) the system's
 *   own drag takes over with a PDF of them (desktop/drag-out.cjs), for the
 *   desktop, a folder, an email… Brought back into the window, the pages go
 *   where they're let go as before, not in as a file.
 *
 * Inside the window it's the pointer that's followed, not the browser's
 * drag and drop: that can't start from a finished file halfway, and on a
 * touch screen it doesn't start at all. What the app does (where pages would
 * go, opening a tab, changing documents) comes in through PageDragHooks, so
 * this file only decides what a drag means.
 */

/** The keys held with the pointer */
export interface DragKeys {
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Where dragged pages would go */
export type DropPlace =
  /** Before a page of a document (0-based; its page count: the end) */
  | { kind: 'pages'; tabId: string; before: number }
  /** On a document's tab: its end */
  | { kind: 'tab'; tabId: string }
  /** The tab bar's empty part: a new document */
  | { kind: 'new' };

export interface DragSource {
  tabId: string;
  /** 0-based and sorted */
  pages: number[];
  /** What the label by the pointer says ("Page 3", "4 pages") */
  label: string;
  /** The first page's thumbnail, for the picture dragged out */
  picture?: () => HTMLImageElement | HTMLCanvasElement | null;
}

/** The pages' PDF, ready for the system's drag */
export interface ReadyCopy {
  id: string;
  /** Its path, to know it by when it comes back into the window */
  file: string;
}

export interface PageDragHooks {
  mac: boolean;
  /** Where the pages would go from this point, shown there (a line, the
   *  tab lit up); null: nowhere. `copy`: as this drag's keys say for that
   *  document */
  place(
    x: number,
    y: number,
    source: DragSource,
    copies: (tabId: string) => boolean
  ): DropPlace | null;
  /** Nothing is shown any more (`drop` clears what's shown itself) */
  unplace(): void;
  /** Near the top or bottom of a list of pages, it scrolls; true if it did */
  scroll(x: number, y: number, source: DragSource): boolean;
  /** Brings a document to the front, its pages ready to drop among; false
   *  once it's there already */
  open(tabId: string): boolean;
  drop(source: DragSource, place: DropPlace, copy: boolean): void;
  /** It ended without a drop: the document it started in comes back */
  back(source: DragSource): void;
  /** The system's drag (null: a browser, which has none) */
  out: {
    /** The pages can't leave yet (redaction marks not applied): what asks
     *  about it, once the drag is over */
    blocked(source: DragSource): (() => void) | null;
    /** Making the copy changes the document (work not in it yet goes in):
     *  only once the pages really leave */
    later(source: DragSource): boolean;
    prepare(source: DragSource): Promise<ReadyCopy>;
    start(copy: ReadyCopy): Promise<{ ended: boolean }>;
    /** They stayed in the window */
    discard(source: DragSource): void;
    /** Let go outside before the copy was ready */
    tooSoon(source: DragSource): void;
    failed(source: DragSource, err: unknown): void;
    pathOf(file: File): string;
  } | null;
}

/** Held over a tab this long, its document comes to the front */
export const TAB_HOVER_MS = 500;
/** A drop back into the window can reach the page after the drag's end does */
const AFTER_END_MS = 1000;

/** Are the pages copied (not moved) into this document? Within their own
 *  they move, unless Ctrl (⌥) is held; into another they're copied, unless
 *  Shift is */
export function copiesInto(same: boolean, keys: DragKeys, mac: boolean) {
  return same ? (mac ? keys.altKey : keys.ctrlKey) : !keys.shiftKey;
}

/** Is the point outside the window? */
export function outside(x: number, y: number, w: number, h: number): boolean {
  return x < 0 || y < 0 || x >= w || y >= h;
}

/** What the label by the pointer says */
export function dragLabel(
  source: DragSource,
  place: DropPlace | null,
  copy: boolean
): string {
  const what = source.label.charAt(0).toLowerCase() + source.label.slice(1);
  if (!place) return source.label;
  if (place.kind === 'new')
    return copy
      ? `New document from ${what}`
      : `Move ${what} to a new document`;
  if (place.tabId === source.tabId) return copy ? `Copy ${what}` : source.label;
  return copy ? `Copy ${what}` : `Move ${what}`;
}

let hooks: PageDragHooks | null = null;
/** The drag under way in the window */
let current: PageDrag | null = null;
/** The system's drag under way */
let away: { source: DragSource; copy: ReadyCopy } | null = null;
let hover: { tabId: string; timer: number } | null = null;

/** app.ts, once: what a drag works with */
export function installPageDrag(h: PageDragHooks): void {
  hooks = h;
}

/** Pages are being dragged, in the window or out of it */
export const draggingPages = (): boolean => !!current || !!away;

/** A document's pages aren't what they were: a drag of them ends */
export function endDragFrom(tabId: string): void {
  if (current?.isFrom(tabId)) current.cancel();
  if (away?.source.tabId === tabId) comeHome();
}

function overTab(place: DropPlace | null) {
  const tabId = place?.kind === 'tab' ? place.tabId : null;
  if (hover?.tabId === tabId) return;
  if (hover) clearTimeout(hover.timer);
  hover = tabId
    ? {
        tabId,
        timer: window.setTimeout(() => {
          if (hooks?.open(tabId)) current?.again();
        }, TAB_HOVER_MS),
      }
    : null;
}

const keysOf = (e: DragKeys): DragKeys => ({
  ctrlKey: e.ctrlKey,
  shiftKey: e.shiftKey,
  altKey: e.altKey,
});

const copier = (source: DragSource, keys: DragKeys) => (tabId: string) =>
  copiesInto(tabId === source.tabId, keys, hooks!.mac);

/** Does this drop copy the pages (or move them)? */
const isCopy = (source: DragSource, place: DropPlace, keys: DragKeys) =>
  copier(source, keys)(place.kind === 'new' ? '' : place.tabId);

/** Pages being dragged: made once the pointer has moved, then given it */
export class PageDrag {
  private x: number;
  private y: number;
  private keys: DragKeys;
  private place: DropPlace | null = null;
  private frame = 0;
  private over = false;
  /** Another app came to the front: the system's drag, wherever it is */
  private leaving = false;
  private ready: Promise<ReadyCopy | null> | null = null;
  private failure: unknown = null;
  private ghost: HTMLElement;

  constructor(
    private source: DragSource,
    start: PointerEvent,
    /** The drag is over, however it ended (before anything is dropped) */
    private onEnd: () => void
  ) {
    current?.cancel();
    current = this;
    this.x = start.clientX;
    this.y = start.clientY;
    this.keys = keysOf(start);
    // (a touch or a pen has no button for the system's drag to follow)
    if (start.pointerType !== 'mouse') this.canLeave = false;
    this.ghost = document.createElement('div');
    this.ghost.className = 'page-drag-ghost';
    this.ghost.setAttribute('aria-hidden', 'true');
    (document.getElementById('popover-layer') ?? document.body).append(
      this.ghost
    );
    document.body.classList.add('is-dragging-page');
    window.addEventListener('blur', this.blur);
    const tick = () => {
      if (
        !this.outside() &&
        hooks?.scroll(this.x, this.y, this.source) &&
        !this.over
      )
        this.update();
      if (!this.over) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
    this.update();
  }

  private canLeave = true;

  isFrom(tabId: string): boolean {
    return this.source.tabId === tabId;
  }

  private outside() {
    return outside(this.x, this.y, innerWidth, innerHeight);
  }

  move(e: PointerEvent): void {
    this.x = e.clientX;
    this.y = e.clientY;
    this.keys = keysOf(e);
    this.update();
  }

  /** A key went down or up while the pointer rests */
  press(e: DragKeys): void {
    this.keys = keysOf(e);
    this.update();
  }

  /** What's under the pointer changed */
  again(): void {
    this.update();
  }

  private update() {
    if (this.over || !hooks) return;
    this.ghost.style.left = `${this.x + 12}px`;
    this.ghost.style.top = `${this.y + 12}px`;
    this.place = null;
    try {
      if (this.outside()) hooks.unplace();
      else
        this.place = hooks.place(
          this.x,
          this.y,
          this.source,
          copier(this.source, this.keys)
        );
    } catch (err) {
      // (the drag goes on, and ends as it should)
      console.error(err);
    }
    overTab(this.place);
    const copy = !!this.place && isCopy(this.source, this.place, this.keys);
    this.ghost.textContent = dragLabel(this.source, this.place, copy);
    document.body.classList.toggle('is-copying-page', copy);
    if (this.outside()) this.leave();
    // (away from its own pages, it may be on its way out: the copy takes a
    // moment to make)
    else if (
      !this.place ||
      this.place.kind !== 'pages' ||
      this.place.tabId !== this.source.tabId
    ) {
      if (!hooks.out?.later(this.source)) this.prepare();
    }
  }

  private prepare() {
    const out = hooks?.out;
    if (!out || !this.canLeave || this.ready || out.blocked(this.source))
      return;
    this.ready = out.prepare(this.source).catch((err): null => {
      this.failure = err ?? new Error('failed');
      return null;
    });
  }

  /** Out of the window: the system's drag, once the copy is there */
  private leave() {
    const out = hooks?.out;
    if (!out || !this.canLeave) return;
    const ask = out.blocked(this.source);
    if (ask) {
      this.end();
      hooks!.back(this.source);
      ask();
      return;
    }
    this.prepare();
    void this.ready?.then((copy) => {
      if (this.over || !(this.outside() || this.leaving)) return;
      if (copy) this.handOver(copy);
      else {
        this.end();
        hooks!.back(this.source);
        out.failed(this.source, this.failure);
      }
    });
  }

  private handOver(copy: ReadyCopy) {
    const out = hooks!.out!;
    const { source } = this;
    this.end();
    hooks!.back(source);
    const mine = (away = { source, copy });
    const done = () => {
      if (away === mine) comeHome();
    };
    out
      .start(copy)
      .then(({ ended }) => {
        if (ended) setTimeout(done, AFTER_END_MS);
      })
      .catch(done);
  }

  private blur = () => {
    // (the focus went into a frame of ours: still this window)
    setTimeout(() => {
      if (this.over || document.hasFocus()) return;
      if (!hooks?.out || !this.canLeave) return this.cancel();
      this.leaving = true;
      this.leave();
    });
  };

  /** The button is let go */
  drop(e: PointerEvent): void {
    if (this.over || !hooks) return;
    this.move(e);
    // (moving outside may have ended it: the system's, or a question)
    if (this.over) return;
    const { source, place, keys, ready } = this;
    const out = hooks.out;
    const gone = this.outside() && this.canLeave && !!out;
    this.end(!!place);
    if (place) {
      if (ready) out?.discard(source);
      hooks.drop(source, place, isCopy(source, place, keys));
      return;
    }
    hooks.back(source);
    if (gone) out!.tooSoon(source);
    else if (ready) out?.discard(source);
  }

  /** Esc, or interrupted: nothing changes */
  cancel(): void {
    if (this.over) return;
    this.end();
    if (this.ready) hooks?.out?.discard(this.source);
    hooks?.back(this.source);
  }

  private end(dropped = false) {
    this.over = true;
    if (current === this) current = null;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('blur', this.blur);
    overTab(null);
    if (!dropped) hooks?.unplace();
    this.ghost.remove();
    document.body.classList.remove('is-dragging-page', 'is-copying-page');
    this.onEnd();
  }
}

/* Keys: Esc cancels before anything else has it (the page selection, a
   tool); Ctrl, Shift and ⌥ change what the drop does. Others wait until the
   pages are let go (Undo or Delete would leave other pages under their
   numbers), but for the ones that show another document. Listened for from
   the start, which is before app.ts listens. */
for (const type of ['keydown', 'keyup'] as const)
  window.addEventListener(
    type,
    (e) => {
      if (!current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'keydown') current.cancel();
      } else if (/^(Control|Shift|Alt)$/.test(e.key)) current.press(e);
      else if (type === 'keydown' && !(e.ctrlKey && /^(Tab|F6)$/.test(e.key))) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

/* The system's drag, back over the window --------------------------------
   It arrives as a file dragged in, which would open it, or insert it as a
   file: instead the pages go where they're let go, as if they'd never left.
   Heard first of all (capture, on the window). */

function comeHome(dropped = false) {
  away = null;
  overTab(null);
  if (!dropped) hooks?.unplace();
}

const ours = (e: DragEvent) =>
  !!away && !!hooks && !!e.dataTransfer?.types.includes('Files');

for (const type of ['dragenter', 'dragover'] as const)
  window.addEventListener(
    type,
    (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const { source } = away!;
      const keys = keysOf(e);
      hooks!.scroll(e.clientX, e.clientY, source);
      const place = hooks!.place(
        e.clientX,
        e.clientY,
        source,
        copier(source, keys)
      );
      overTab(place);
      // (only copying is offered: the system's drag has no move, whatever
      // the drop then does)
      e.dataTransfer!.dropEffect = place ? 'copy' : 'none';
    },
    true
  );

window.addEventListener(
  'dragleave',
  (e) => {
    if (!ours(e)) return;
    e.stopImmediatePropagation();
    if (e.relatedTarget) return;
    overTab(null);
    hooks!.unplace();
  },
  true
);

window.addEventListener(
  'drop',
  (e) => {
    if (!ours(e)) return;
    const { source, copy } = away!;
    const file = e.dataTransfer!.files[0];
    // (another drag, begun since: not these pages)
    if (!file || hooks!.out?.pathOf(file) !== copy.file) return comeHome();
    e.preventDefault();
    e.stopImmediatePropagation();
    const keys = keysOf(e);
    const place = hooks!.place(
      e.clientX,
      e.clientY,
      source,
      copier(source, keys)
    );
    comeHome(!!place);
    if (place) hooks!.drop(source, place, isCopy(source, place, keys));
  },
  true
);

// A Mac doesn't say when its drag ends. While one is on, the page gets no
// pointer events: the next one with no button down means it's over
for (const type of ['pointermove', 'pointerdown'] as const)
  window.addEventListener(
    type,
    (e) => {
      if (away && (type === 'pointerdown' || !e.buttons)) comeHome();
    },
    true
  );
