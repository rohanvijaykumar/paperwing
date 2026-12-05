/**
 * Combine files' Page mode: every page of every file as a thumbnail, over
 * the document area, put in order by dragging (BentoPDF's sortable
 * #page-merge-preview, logic/merge-pdf-page.ts). The combined file follows
 * the grid's order. Laid out as Paperwing's page grids (Organize).
 *
 * - Mouse: drag a page (after 8 px); touch: hold, then drag. A line shows
 *   where it goes; the grid scrolls near its edges; Escape cancels.
 * - Keyboard: arrows move between pages, Home / End; Space (or Enter)
 *   picks a page up, the arrows then move it, Space drops it, Escape puts
 *   it back.
 * - Thumbnails are drawn with pdf.js as they come into view. Unlike
 *   BentoPDF, pages never drawn are still combined: the order is data.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { el } from '../dom';
import { icon } from '../../icons';
import { moveItem, type GridPage } from './merge-pdf-jobs';

/** Thumbnail width in CSS px */
const THUMB_W = 132;
/** Pages drawn at once */
const DRAW_AT_ONCE = 2;

export interface GridSource {
  /** The file's pdf.js document (null: can't be read now) */
  doc(file: number): Promise<PDFDocumentProxy | null>;
  /** The file's name, for captions */
  name(file: number): string;
  /** How many files the grid holds pages of */
  fileCount(): number;
}

export interface GridOptions {
  source: GridSource;
  /** The order changed (a page was dropped somewhere else) */
  onOrder(order: GridPage[]): void;
}

const keyOf = (p: GridPage) => `${p.file}:${p.index}`;

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || !!t.closest('input, textarea, select'));

/* The shell's own keys (arrows turn pages, Space scrolls) come after the
   grid's while focus is in it: this listener is registered as the module
   loads, before app.ts registers its own (as Organize's grid does). */
const grids = new Set<MergeGrid>();
window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing) return;
    for (const g of grids)
      if (g.ownsKey(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
  },
  true
);

export class MergeGrid {
  readonly root: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly list: HTMLElement;
  private readonly live: HTMLElement;
  private readonly dropLine: HTMLElement;
  private readonly ghost: HTMLElement;
  private order: GridPage[] = [];
  private cells = new Map<string, HTMLElement>();
  /** Drawn thumbnails, kept while the file stays the same */
  private thumbs = new Map<string, HTMLCanvasElement>();
  private queue: string[] = [];
  private drawing = 0;
  /** Bumped per file when it changes: older drawings are dropped */
  private versions = new Map<number, number>();
  private observer: IntersectionObserver;
  private focusKey: string | null = null;
  /** Keyboard move: the page picked up, and the order before */
  private moving: { key: string; before: GridPage[] } | null = null;
  private endDrag: (() => void) | null = null;
  /** Cells are being put in order (focus may blink) */
  private redrawing = false;
  private disposed = false;

  constructor(private readonly opts: GridOptions) {
    this.countEl = el('span', { class: 'mg-count' });
    this.live = el('div', {
      class: 'mg-sr',
      'aria-live': 'polite',
      role: 'status',
    });
    const hintId = `mg-hint-${Math.random().toString(36).slice(2)}`;
    this.list = el('div', {
      class: 'mg-list',
      role: 'listbox',
      'aria-label': 'Pages, in the order they are combined',
      'aria-describedby': hintId,
    });
    this.scroller = el('div', { class: 'mg-scroll' }, this.list);
    this.dropLine = el('div', { class: 'mg-line', 'aria-hidden': 'true' });
    this.ghost = el('div', { class: 'mg-ghost', 'aria-hidden': 'true' });
    this.root = el(
      'section',
      { class: 'mg', 'aria-label': 'Pages' },
      el(
        'header',
        { class: 'mg-head' },
        el('h2', { class: 'mg-title' }, 'Pages'),
        this.countEl
      ),
      el(
        'p',
        { class: 'mg-hint', id: hintId },
        icon('reorder', 14),
        el(
          'span',
          {},
          'Drag the pages into the order you want. Keyboard: Space picks a page up, the arrow keys move it, Space drops it.'
        )
      ),
      this.scroller,
      this.dropLine,
      this.live
    );
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const key = (e.target as HTMLElement).dataset.key;
          if (key && !this.thumbs.has(key) && !this.queue.includes(key))
            this.queue.push(key);
        }
        this.pump();
      },
      { root: this.scroller, rootMargin: '300px' }
    );
    this.wire();
    grids.add(this);
  }

  /** The pages to show, in order */
  setOrder(order: GridPage[]): void {
    this.order = [...order];
    this.draw();
  }

  /** A file's pages changed (the open document was edited): its
   *  thumbnails are drawn again */
  invalidate(file: number): void {
    this.versions.set(file, (this.versions.get(file) ?? 0) + 1);
    for (const key of [...this.thumbs.keys()])
      if (key.startsWith(`${file}:`)) this.thumbs.delete(key);
    this.queue = this.queue.filter((k) => !k.startsWith(`${file}:`));
    for (const [key, cell] of this.cells)
      if (key.startsWith(`${file}:`)) {
        cell.querySelector('canvas')?.remove();
        cell.classList.remove('is-drawn');
        this.observer.unobserve(cell);
        this.observer.observe(cell);
      }
  }

  private draw() {
    const keys = new Set(this.order.map(keyOf));
    for (const [key, cell] of this.cells)
      if (!keys.has(key)) {
        this.observer.unobserve(cell);
        cell.remove();
        this.cells.delete(key);
      }
    const total = this.order.length;
    const cells = this.order.map((p, i) => {
      const key = keyOf(p);
      let cell = this.cells.get(key);
      if (!cell) {
        cell = this.makeCell(p);
        this.cells.set(key, cell);
        this.observer.observe(cell);
      }
      cell.setAttribute(
        'aria-label',
        `Page ${p.index + 1} of ${this.opts.source.name(p.file)}, ${i + 1} of ${total}`
      );
      cell.setAttribute('aria-posinset', String(i + 1));
      cell.setAttribute('aria-setsize', String(total));
      (cell.querySelector('.mg-name') as HTMLElement).textContent =
        this.opts.source.name(p.file);
      (cell.querySelector('.mg-name') as HTMLElement).title =
        this.opts.source.name(p.file);
      return cell;
    });
    // (in place, so drawn thumbnails stay; a page moved keeps its focus)
    const focused = this.list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
    this.redrawing = true;
    cells.forEach((c, i) => {
      if (this.list.children[i] !== c)
        this.list.insertBefore(c, this.list.children[i] ?? null);
    });
    this.redrawing = false;
    if (focused?.isConnected && document.activeElement !== focused)
      focused.focus({ preventScroll: true });
    if (!this.focusKey || !keys.has(this.focusKey))
      this.focusKey = total ? keyOf(this.order[0]) : null;
    for (const [key, cell] of this.cells) {
      cell.tabIndex = key === this.focusKey ? 0 : -1;
      cell.classList.toggle('is-moving', this.moving?.key === key);
      cell.setAttribute('aria-selected', String(this.moving?.key === key));
    }
    const files = this.opts.source.fileCount();
    this.countEl.textContent = `${total} ${total === 1 ? 'page' : 'pages'} from ${files} ${files === 1 ? 'file' : 'files'}`;
  }

  private makeCell(p: GridPage): HTMLElement {
    const paper = el('div', { class: 'mg-paper' });
    const cell = el(
      'div',
      {
        class: 'mg-cell',
        role: 'option',
        tabindex: '-1',
        'aria-selected': 'false',
      },
      el('div', { class: 'mg-thumb' }, paper),
      el(
        'div',
        { class: 'mg-cap' },
        el('span', { class: 'mg-label' }, `Page ${p.index + 1}`),
        el('span', { class: 'mg-name' })
      )
    );
    cell.dataset.key = keyOf(p);
    const drawn = this.thumbs.get(keyOf(p));
    if (drawn) this.showThumb(cell, drawn);
    return cell;
  }

  private showThumb(cell: HTMLElement, canvas: HTMLCanvasElement) {
    const paper = cell.querySelector('.mg-paper') as HTMLElement;
    paper.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    paper.replaceChildren(canvas);
    cell.classList.add('is-drawn');
  }

  /** Draws waiting thumbnails, a few at a time */
  private pump() {
    while (this.drawing < DRAW_AT_ONCE && this.queue.length && !this.disposed) {
      const key = this.queue.shift()!;
      if (this.thumbs.has(key) || !this.cells.has(key)) continue;
      this.drawing++;
      void this.render(key).finally(() => {
        this.drawing--;
        this.pump();
      });
    }
  }

  private async render(key: string) {
    const [file, index] = key.split(':').map(Number);
    const version = this.versions.get(file) ?? 0;
    try {
      const doc = await this.opts.source.doc(file);
      if (!doc || this.disposed || index >= doc.numPages) return;
      const page = await doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({
        scale: (THUMB_W * ratio) / base.width,
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      if (this.disposed || (this.versions.get(file) ?? 0) !== version) return;
      canvas.setAttribute('aria-hidden', 'true');
      this.thumbs.set(key, canvas);
      const cell = this.cells.get(key);
      if (cell) this.showThumb(cell, canvas);
    } catch (err) {
      if (!this.disposed) console.warn('Combine files: thumbnail failed', err);
    }
  }

  /* Moving pages ------------------------------------------------------- */

  private indexOfKey(key: string): number {
    return this.order.findIndex((p) => keyOf(p) === key);
  }

  /** Moves a page to just before position `before` (order.length: end) */
  private moveTo(key: string, before: number) {
    const from = this.indexOfKey(key);
    if (from < 0) return;
    const to = before > from ? before - 1 : before;
    if (to === from) return;
    this.order = moveItem(this.order, from, to);
    this.focusKey = key;
    this.draw();
    this.opts.onOrder([...this.order]);
  }

  private say(text: string) {
    this.live.textContent = '';
    // (a fresh node, so the same words are read again)
    requestAnimationFrame(() => (this.live.textContent = text));
  }

  private describe(key: string): string {
    const i = this.indexOfKey(key);
    const p = this.order[i];
    return `Page ${p.index + 1} of ${this.opts.source.name(p.file)}, ${i + 1} of ${this.order.length}`;
  }

  private focusCell(key: string | null) {
    if (!key) return;
    this.focusKey = key;
    for (const [k, c] of this.cells) c.tabIndex = k === key ? 0 : -1;
    const cell = this.cells.get(key);
    cell?.focus();
    cell?.scrollIntoView({ block: 'nearest' });
  }

  /** How many pages a row holds now */
  private columns(): number {
    const first = this.list.children[0] as HTMLElement | undefined;
    if (!first) return 1;
    const top = first.offsetTop;
    let n = 0;
    for (const c of this.list.children) {
      if ((c as HTMLElement).offsetTop !== top) break;
      n++;
    }
    return Math.max(1, n);
  }

  /** The window's key listener asks: is this key the grid's (done) */
  ownsKey(e: KeyboardEvent): boolean {
    if (this.disposed || !this.list.contains(document.activeElement))
      return false;
    if (isTyping(e.target) || document.querySelector('.dlg-backdrop'))
      return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const key = this.focusKey;
    if (!key) return false;
    const i = this.indexOfKey(key);
    const n = this.order.length;
    const cols = this.columns();
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -cols,
      ArrowDown: cols,
      Home: -n,
      End: n,
    };
    if (e.key === ' ' || e.key === 'Enter') {
      if (this.moving) {
        this.moving = null;
        this.draw();
        this.say(`Dropped. ${this.describe(key)}`);
      } else {
        this.moving = { key, before: [...this.order] };
        this.draw();
        this.say(
          `Picked up ${this.describe(key)}. Use the arrow keys to move it, Space to drop it, Escape to cancel.`
        );
      }
      return true;
    }
    if (e.key === 'Escape') {
      if (!this.moving) return false;
      const { before } = this.moving;
      this.moving = null;
      this.order = before;
      this.draw();
      this.opts.onOrder([...this.order]);
      this.focusCell(key);
      this.say(`Cancelled. ${this.describe(key)}`);
      return true;
    }
    if (!(e.key in step)) return false;
    const target = Math.max(0, Math.min(n - 1, i + step[e.key]));
    if (this.moving) {
      if (target !== i) {
        this.moveTo(key, target > i ? target + 1 : target);
        this.focusCell(key);
        this.say(this.describe(key));
      }
      return true;
    }
    this.focusCell(keyOf(this.order[target]));
    return true;
  }

  private wire() {
    this.list.addEventListener('focusin', (e) => {
      const cell = (e.target as Element).closest?.<HTMLElement>('.mg-cell');
      if (cell?.dataset.key && cell.dataset.key !== this.focusKey) {
        // (leaving a page picked up drops it where it is)
        if (this.moving && this.moving.key !== cell.dataset.key) {
          this.moving = null;
          this.draw();
        }
        this.focusKey = cell.dataset.key;
        for (const [k, c] of this.cells)
          c.tabIndex = k === this.focusKey ? 0 : -1;
      }
    });
    this.list.addEventListener('focusout', (e) => {
      if (this.redrawing) return;
      if (this.moving && !this.list.contains(e.relatedTarget as Node)) {
        this.moving = null;
        this.draw();
      }
    });
    this.list.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const cell = (e.target as Element).closest?.<HTMLElement>('.mg-cell');
      if (!cell?.dataset.key) return;
      this.press(e, cell.dataset.key);
    });
  }

  /** A press on a page: a drag once it moves (touch: after a hold) */
  private press(start: PointerEvent, key: string) {
    this.endDrag?.();
    const touch = start.pointerType === 'touch';
    let dragging = false;
    let armed = !touch;
    let before = -1;
    let raf = 0;
    let lastX = start.clientX;
    let lastY = start.clientY;
    const noScroll = (e: TouchEvent) => {
      if (dragging && e.cancelable) e.preventDefault();
    };
    if (touch)
      document.addEventListener('touchmove', noScroll, { passive: false });
    const begin = () => {
      if (dragging) return;
      dragging = true;
      const p = this.order[this.indexOfKey(key)];
      if (!p) return finish(false);
      this.ghost.textContent = `Page ${p.index + 1}`;
      document.body.append(this.ghost);
      this.root.classList.add('is-dragging');
      this.cells.get(key)?.classList.add('is-dragged');
      raf = requestAnimationFrame(scroll);
      place(lastX, lastY);
    };
    const hold = touch
      ? window.setTimeout(() => {
          armed = true;
          begin();
        }, 250)
      : 0;
    const place = (x: number, y: number) => {
      this.ghost.style.left = `${x + 12}px`;
      this.ghost.style.top = `${y + 12}px`;
      before = this.spotAt(x, y);
      this.showLine(before);
    };
    const scroll = () => {
      const r = this.scroller.getBoundingClientRect();
      const edge = 48;
      const v =
        lastY < r.top + edge
          ? -Math.ceil((r.top + edge - lastY) / 4)
          : lastY > r.bottom - edge
            ? Math.ceil((lastY - (r.bottom - edge)) / 4)
            : 0;
      if (v) {
        this.scroller.scrollTop += v;
        place(lastX, lastY);
      }
      raf = requestAnimationFrame(scroll);
    };
    const move = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      const far =
        Math.abs(e.clientX - start.clientX) +
          Math.abs(e.clientY - start.clientY) >=
        8;
      if (!dragging) {
        if (!far) return;
        // (a touch that moves before the hold is a scroll)
        if (!armed) return finish(false);
        begin();
      }
      e.preventDefault();
      place(e.clientX, e.clientY);
    };
    const finish = (drop: boolean) => {
      clearTimeout(hold);
      document.removeEventListener('touchmove', noScroll);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('keydown', esc, true);
      cancelAnimationFrame(raf);
      this.ghost.remove();
      this.dropLine.classList.remove('is-on');
      this.root.classList.remove('is-dragging');
      this.cells.get(key)?.classList.remove('is-dragged');
      this.endDrag = null;
      if (!dragging) {
        if (drop) this.focusCell(key);
        return;
      }
      if (drop && before >= 0) {
        this.moveTo(key, before);
        this.focusCell(key);
        this.say(`Moved. ${this.describe(key)}`);
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      finish(false);
    };
    this.endDrag = () => finish(false);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('keydown', esc, true);
  }

  /** Before which position something let go at (x, y) would go */
  private spotAt(x: number, y: number): number {
    const cells = [...this.list.children] as HTMLElement[];
    let best = -1;
    let dist = Infinity;
    cells.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dy * 4 + dx;
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    if (best < 0) return -1;
    const r = cells[best].getBoundingClientRect();
    return x > r.left + r.width / 2 ? best + 1 : best;
  }

  /** The line where the page would go (before position `before`) */
  private showLine(before: number) {
    const cells = [...this.list.children] as HTMLElement[];
    const n = cells.length;
    if (before < 0 || !n) {
      this.dropLine.classList.remove('is-on');
      return;
    }
    const after = before >= n;
    const r = cells[after ? n - 1 : before].getBoundingClientRect();
    const box = this.root.getBoundingClientRect();
    const gap = 7;
    this.dropLine.style.left = `${(after ? r.right + gap : r.left - gap) - box.left - 1}px`;
    this.dropLine.style.top = `${r.top - box.top}px`;
    this.dropLine.style.height = `${r.height}px`;
    this.dropLine.classList.add('is-on');
  }

  dispose(): void {
    this.disposed = true;
    this.endDrag?.();
    grids.delete(this);
    this.observer.disconnect();
    this.queue = [];
    this.thumbs.clear();
    this.cells.clear();
    this.ghost.remove();
    this.root.remove();
  }
}
