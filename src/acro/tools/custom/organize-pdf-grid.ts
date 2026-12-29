/**
 * Organize's page grid: the open document's pages as thumbnails over the
 * document area while Organize pages (pdf-multi-tool) or Duplicate &
 * organize (organize-pdf) is open. It is Page thumbnails widened into a
 * grid (PLACEMENT.md, Decided 12), with BentoPDF's organize mode's page
 * actions (review/tool-audit/settings/group-3.md, pdf-multi-tool B, D, E,
 * F, G):
 * - select: click (again: deselect), Shift+click range, Ctrl/Cmd+click
 *   adds or removes, empty space clears; linked to Page thumbnails;
 * - drag to reorder (mouse after 8 px, touch long-press, keyboard Space to
 *   pick up, arrows, Space to drop, Esc to cancel); a selected page drags
 *   the whole selection, with a count. Ctrl (⌥ on a Mac) copies instead;
 *   into another document, a new tab or a folder: page-drag.ts;
 * - rotate, delete (at once, with Undo), duplicate, cut / copy / paste
 *   (an internal page clipboard), insert a blank page, pages from a file
 *   or the clipboard, replace a page, extract, move up / down;
 * - ⋯ button and right-click menu; double-click opens the page;
 * - PDFs and images dropped on the grid are added where they're dropped;
 * - zoomed with the viewer's zoom controls (remembered), paged with the
 *   rail's page controls; each page's label and size.
 * Every change goes through host.apply: one Ctrl+Z step, unsaved changes.
 */
import type { CustomToolHost, ViewDrop, ViewPages } from '../custom';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import {
  deletePages,
  extractPages,
  insertBlankPage,
  movePages,
  rotatePages,
} from '../../pages';
import { heldPages, holdPages } from '../../page-clipboard';
import { draggingPages, type PageDrag } from '../../page-drag';
import type { PageSelection } from '../page-select';
import { isPinch, zoomFactor } from '../../wheel-zoom';
import {
  copyPagesTo,
  duplicatePages,
  filesToPdf,
  insertPdfAt,
  isImageFile,
  isPdfFile,
  load,
  readPageLabels,
  replacePage,
  shortSizeLabel,
  sizeLabel,
} from './organize-pdf-ops';

/**
 * The grid's zoom: the pages' size against their actual size, as the
 * viewer's zoom (the rail's Zoom in / Zoom out, Ctrl+Y, Ctrl + wheel and
 * the zoom shortcuts work it while the grid shows). These are its steps;
 * the large ones (three, two, one page a row on a 1080p screen) are for
 * reading the pages while sorting them. The level is remembered.
 */
const ZOOMS = [0.12, 0.16, 0.2, 0.27, 0.34, 0.45, 0.6, 0.8, 1];
const ZOOM_MIN = 0.08;
const ZOOM_MAX = 2;
const ZOOM_KEY = 'paperwing:organize-zoom';
/** (1.x and 2.0's thumbnail sizes, kept as a step: their widths in pixels) */
const OLD_SIZE_KEY = 'paperwing:organize-thumb-size';
const OLD_SIZES = [96, 128, 164, 212, 272];
/** The cell's padding on each side (.og-cell in organize-pdf.css) */
const CELL_PAD = 6;
/** The longest side a thumbnail is drawn at, in pixels */
const MAX_PX = 4096;
/** CSS pixels per point: a page at 100% is its size in points × 4/3 */
const PX_PER_PT = 96 / 72;
/** After the zoom stops: remember it and draw the pages sharp again */
const SETTLE_MS = 180;
const MAC = /Mac/.test(navigator.platform);
/** The Ctrl key itself is down (a pinch sends ctrlKey without it) */
let ctrlHeld = false;
for (const t of ['keydown', 'keyup'] as const)
  window.addEventListener(t, (e) => {
    if (e.key === 'Control') ctrlHeld = t === 'keydown';
  });
window.addEventListener('blur', () => (ctrlHeld = false));

/** The grid's zoom, worked by the viewer's zoom controls (app.ts) */
export interface GridZoom {
  level(): number;
  levels: readonly number[];
  set(level: number): void;
  step(dir: 1 | -1): void;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || !!t.closest('input, textarea, select'));

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

const coarse = () => matchMedia('(pointer: coarse)').matches;

/* Keys: the grid's own shortcuts (R, Delete, Ctrl+D, arrows…) would be the
   shell's (rotate view, delete comment, page navigation) once its window
   listener has them. This listener is registered as this module loads,
   which is before app.ts registers its own, so the grid has them first
   while focus is in it. */
const grids = new Set<PageGrid>();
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

interface MenuItem {
  label?: string;
  icon?: IconName;
  key?: string;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
}

export interface GridOptions {
  /** The pages' selection, shared with Page thumbnails */
  selection: PageSelection;
  /** Show the document at this page (double-click, Enter) */
  openPage(page: number): void;
  /** Extract ▸ As images…: opens the left panel's Extract */
  extractImages?(pages: number[]): void;
  /** Something the left panel shows changed (pages, labels, selection) */
  onState?(): void;
}

/** The zoom remembered (or 2.0's thumbnail size, as the nearest step) */
function savedZoom(): number {
  // (getItem gives null when nothing's saved, and Number(null) is 0)
  const saved = localStorage.getItem(ZOOM_KEY);
  const z = saved === null ? NaN : Number(saved);
  if (Number.isFinite(z) && z >= ZOOM_MIN && z <= ZOOM_MAX) return z;
  const oldSaved = localStorage.getItem(OLD_SIZE_KEY);
  const old = oldSaved === null ? NaN : Number(oldSaved);
  if (Number.isInteger(old) && old >= 0 && old < OLD_SIZES.length)
    return ZOOMS.reduce((a, b) =>
      Math.abs(b * 816 - OLD_SIZES[old]) < Math.abs(a * 816 - OLD_SIZES[old])
        ? b
        : a
    );
  return ZOOMS[2];
}

/** The next step in or out from a level (between steps: the nearer one that way) */
function stepZoom(z: number, dir: 1 | -1): number {
  if (dir > 0)
    return ZOOMS.find((s) => s > z + 1e-6) ?? Math.min(ZOOM_MAX, z * 1.25);
  return (
    [...ZOOMS].reverse().find((s) => s < z - 1e-6) ??
    Math.max(ZOOM_MIN, z / 1.25)
  );
}

/** A typical page's width at 100% (the median), in CSS pixels */
function typicalWidth(sizes: { width: number }[]): number {
  const w = sizes
    .map((s) => s.width)
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  return (w.length ? w[w.length >> 1] : 612) * PX_PER_PT;
}

export class PageGrid {
  readonly root: HTMLElement;
  private head: HTMLElement;
  private countEl: HTMLElement;
  private scroller: HTMLElement;
  private list: HTMLElement;
  private cells: HTMLElement[] = [];
  private urls = new Map<number, string>();
  /** The thumbnail width (CSS pixels) each page was drawn for */
  private drawnFor = new Map<number, number>();
  /** Pages waiting to be drawn, and how many draw now */
  private queue: number[] = [];
  private drawing = 0;
  /** Bumped when the document changes: older drawings are dropped */
  private generation = 0;
  private observer: IntersectionObserver;
  private zoom: number;
  /** A typical page's width at 100%, in CSS pixels (the grid's zoom scales it) */
  private pageW = 612 * PX_PER_PT;
  readonly gridZoom: GridZoom;
  /** The grid's pages, for the rail's page controls */
  readonly gridPages: ViewPages;
  private topSeen = -1;
  private topFrame = 0;
  private topFns = new Set<() => void>();
  /** A zoom gliding to `glideTo` (a wheel notch, Zoom in / out) */
  private glideFrame = 0;
  private glideTo = 0;
  private settleTimer = 0;
  private railFrame = 0;
  private sel = new Set<number>();
  private anchor = -1;
  private lead = 0;
  private busy = false;
  /** The focus was in the grid when it was last made again */
  private hadFocus = false;
  private disposed = false;
  private offs: (() => void)[] = [];
  /** Keyboard move: the pages picked up and where they'd go */
  private moving: { pages: number[]; before: number } | null = null;
  private dropLine: HTMLElement;
  /** A press on a page under way: Esc ends it (no drop) */
  private dragKey: (() => void) | null = null;
  /** A drag under way: the pages, the rest in order, where the pages go
   *  (among the rest) and each page's place before the drag */
  private sorting: {
    pages: number[];
    rest: number[];
    at: number;
    slots: { x: number; y: number; w: number; h: number }[];
  } | null = null;
  /** Pages dragged into the grid: its own, or another document's */
  readonly gridDrop: ViewDrop;
  /** Page size's preview: these pages drawn at the new size */
  private preview: { pages: Set<number>; w: number; h: number } | null = null;
  private labelsCache: string[] | null = null;
  private labelsToken = 0;
  private btns: Record<string, HTMLButtonElement> = {};

  constructor(
    private host: CustomToolHost,
    private opts: GridOptions
  ) {
    this.zoom = savedZoom();
    this.gridZoom = {
      level: () => this.zoom,
      levels: ZOOMS,
      set: (z) => {
        this.stopGlide();
        this.applyZoom(z);
      },
      step: (dir) =>
        this.glide(stepZoom(this.glideFrame ? this.glideTo : this.zoom, dir)),
    };
    this.gridPages = {
      current: () => this.topPage() + 1,
      goTo: (page) => this.showAtTop(page - 1),
      reveal: (page) => {
        if (this.cells[page - 1] && !this.shows(page - 1))
          this.showAtTop(page - 1);
      },
      shows: (page) => this.shows(page - 1),
      step: (dir) => this.stepRow(dir),
      onChange: (fn) => {
        this.topFns.add(fn);
        return () => this.topFns.delete(fn);
      },
    };
    this.gridDrop = {
      at: (x, y, own) => {
        if (own) {
          this.dropLine.classList.remove('is-on');
          if (!this.sorting) this.liftPages(own);
          return this.sortAt(x, y);
        }
        this.settlePages();
        const box = this.root.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
          this.dropLine.classList.remove('is-on');
          return null;
        }
        return this.lineAt(x, y);
      },
      clear: () => {
        this.settlePages();
        this.dropLine.classList.remove('is-on');
      },
      scroll: (x, y) => this.scrollAt(x, y),
      put: (pages, before, copy) => {
        this.dropLine.classList.remove('is-on');
        if (copy) this.copyTo(pages, before);
        else this.putDown(pages, before);
      },
    };
    this.countEl = el('span', {
      class: 'og-count',
      role: 'status',
      'aria-live': 'polite',
    });
    const b = (
      id: string,
      name: IconName,
      label: string,
      fn: (e: MouseEvent) => void
    ) => {
      const btn = el(
        'button',
        { type: 'button', class: 'tb-btn', title: label, 'aria-label': label },
        icon(name, 18)
      );
      btn.addEventListener('click', fn);
      this.btns[id] = btn;
      return btn;
    };
    this.head = el(
      'div',
      { class: 'og-head', role: 'toolbar', 'aria-label': 'Page actions' },
      this.countEl,
      el('span', { class: 'og-gap' }),
      b('ccw', 'rotateCcw', 'Rotate counterclockwise', () =>
        this.rotate(this.targets(), -90)
      ),
      b('cw', 'rotate', 'Rotate clockwise', () =>
        this.rotate(this.targets(), 90)
      ),
      b('dup', 'duplicate', 'Duplicate', () => this.duplicate(this.targets())),
      b('del', 'trash', 'Delete', () => this.remove(this.targets())),
      el('span', { class: 'og-sep', 'aria-hidden': 'true' }),
      b('insert', 'filePlus', 'Insert', (e) =>
        this.insertMenu(e.currentTarget as HTMLElement)
      )
    );
    this.btns.insert.setAttribute('aria-haspopup', 'menu');
    this.list = el('div', {
      class: 'og-list',
      role: 'listbox',
      'aria-multiselectable': 'true',
      'aria-label': 'Pages',
    });
    this.scroller = el('div', { class: 'og-scroll' }, this.list);
    this.scroller.addEventListener('scroll', () => this.noteTop(), {
      passive: true,
    });
    this.dropLine = el('div', { class: 'og-line', 'aria-hidden': 'true' });
    this.root = el(
      'div',
      { class: 'og' },
      this.head,
      this.scroller,
      this.dropLine
    );
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          const i = Number((en.target as HTMLElement).dataset.index);
          const k = this.queue.indexOf(i);
          // (scrolled past before its turn: dropped, so a long document
          // scrolled quickly draws the pages it stops at, not every page
          // on the way)
          if (!en.isIntersecting) {
            if (k >= 0) this.queue.splice(k, 1);
            continue;
          }
          if (this.needsDrawing(i) && k < 0) this.queue.push(i);
        }
        this.pump();
      },
      { root: this.scroller, rootMargin: '600px 0px' }
    );
    this.wire();
    grids.add(this);
    this.offs.push(
      host.onDocChanged(() => this.rebuild()),
      // (a document opened into the tab after it: its pages arrive later)
      host.onPage(() => {
        if (this.cells.length !== this.pageCount()) this.rebuild();
      }),
      opts.selection.on((pages) => this.adopt(pages))
    );
    this.sel = new Set(opts.selection.get());
    this.rebuild();
  }

  /* State ----------------------------------------------------------- */

  pageCount(): number {
    return this.host.pageCount();
  }

  /** The selected pages, sorted */
  selection(): number[] {
    return [...this.sel].sort((a, b) => a - b);
  }

  setSelection(pages: number[], lead?: number) {
    const total = this.pageCount();
    this.sel = new Set(pages.filter((p) => p >= 0 && p < total));
    if (lead !== undefined) this.lead = Math.max(0, Math.min(lead, total - 1));
    this.paintSelection();
    this.opts.selection.set(this.selection());
    this.opts.onState?.();
  }

  /** Every page's label (the PDF's page labels), or null for none */
  labels(): string[] | null {
    return this.labelsCache;
  }

  /** Each page's size as shown (rotation applied), in points */
  shownSizes(): { width: number; height: number }[] {
    const rot = this.host.viewer.pageRotations(this.host.tabId);
    return this.host
      .pageSizes()
      .map((s, i) =>
        (rot[i] ?? 0) % 2 ? { width: s.height, height: s.width } : s
      );
  }

  /** Page size's preview: these pages at the new size (null: none) */
  setPreview(pages: number[] | null, w = 0, h = 0) {
    this.preview =
      pages && w > 0 && h > 0 ? { pages: new Set(pages), w, h } : null;
    const sizes = this.shownSizes();
    this.cells.forEach((c, i) => this.shape(c, i, sizes[i]));
  }

  /** The selection changed in Page thumbnails (or a linked field) */
  private adopt(pages: number[]) {
    const next = new Set(pages);
    if (next.size === this.sel.size && pages.every((p) => this.sel.has(p)))
      return;
    this.sel = next;
    if (pages.length) this.lead = pages[pages.length - 1];
    this.paintSelection();
    this.opts.onState?.();
  }

  /** The pages an action applies to: the selection, or the focused page */
  private targets(): number[] {
    if (this.sel.size) return this.selection();
    return this.pageCount() ? [this.lead] : [];
  }

  /* Drawing --------------------------------------------------------- */

  /** The document changed (opened, applied, Undo): every page again */
  private rebuild() {
    if (this.disposed) return;
    this.generation++;
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    this.drawnFor.clear();
    this.queue = [];
    this.observer.disconnect();
    const total = this.pageCount();
    const sizes = this.shownSizes();
    // (the focused page is made again: the focus goes to the lead page)
    this.hadFocus = this.list.contains(document.activeElement);
    this.sel = new Set([...this.sel].filter((p) => p < total));
    this.lead = Math.max(0, Math.min(this.lead, total - 1));
    this.cells = [];
    this.sorting = null;
    this.root.classList.remove('is-sorting');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const c = this.cell(i, sizes[i]);
      this.cells.push(c);
      frag.append(c);
    }
    this.list.replaceChildren(frag);
    this.pageW = typicalWidth(sizes);
    this.list.style.setProperty('--og-w', `${this.cellW()}px`);
    for (const c of this.cells) this.observer.observe(c);
    this.paintSelection();
    this.updateHead();
    if (this.hadFocus) this.focusLead();
    this.opts.onState?.();
    void this.readLabels();
  }

  private cell(i: number, size?: { width: number; height: number }) {
    const more = el(
      'button',
      {
        type: 'button',
        class: 'og-more',
        tabindex: '-1',
        title: 'Page actions',
        'aria-label': `Page ${i + 1} actions`,
        'aria-haspopup': 'menu',
      },
      icon('more', 16)
    );
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.sel.has(i)) this.setSelection([i], i);
      this.pageMenu(i, more);
    });
    const c = el(
      'div',
      {
        class: 'og-cell',
        role: 'option',
        tabindex: i === this.lead ? '0' : '-1',
        'aria-selected': 'false',
        'aria-label': `Page ${i + 1}`,
      },
      el('div', { class: 'og-thumb' }, el('div', { class: 'og-paper' })),
      more,
      el(
        'div',
        { class: 'og-cap' },
        el('span', { class: 'og-label' }, String(i + 1)),
        el('span', { class: 'og-size' })
      )
    );
    c.dataset.index = String(i);
    this.shape(c, i, size);
    return c;
  }

  /** A thumbnail's box takes its page's shape (or the previewed size) */
  private shape(
    c: HTMLElement,
    i: number,
    size?: { width: number; height: number }
  ) {
    const thumb = c.querySelector<HTMLElement>('.og-paper');
    if (!thumb || !size) return;
    const p = this.preview?.pages.has(i) ? this.preview : null;
    const w = p ? p.w : size.width;
    const h = p ? p.h : size.height;
    thumb.style.aspectRatio = `${w} / ${h}`;
    c.classList.toggle('is-preview', !!p);
    const sz = c.querySelector<HTMLElement>('.og-size');
    if (sz) {
      sz.textContent = shortSizeLabel(w, h);
      sz.title = sizeLabel(w, h);
    }
  }

  /** Draws the waiting pages, two at a time */
  private pump() {
    while (this.drawing < 2 && this.queue.length) {
      const i = this.queue.shift()!;
      if (!this.needsDrawing(i) || i >= this.cells.length) continue;
      this.drawing++;
      const gen = this.generation;
      const forW = this.cellW();
      const scale = this.drawScale(this.host.pageSizes()[i], forW);
      void this.host.viewer
        .pageImage(this.host.tabId, i, scale)
        .then((blob) => {
          if (!blob || gen !== this.generation || this.disposed) return;
          // (a sharper drawing replaces the one shown, with no blank between)
          const old = this.urls.get(i);
          if (old) URL.revokeObjectURL(old);
          const url = URL.createObjectURL(blob);
          this.urls.set(i, url);
          this.drawnFor.set(i, Math.max(forW, this.drawnFor.get(i) ?? 0));
          const cell = this.cells[i];
          const paper = cell?.querySelector('.og-paper');
          if (!paper) return;
          const img = el('img', { src: url, alt: '', draggable: 'false' });
          // The box takes the page's shape as drawn: just after a rotation
          // the viewer's page state can still have the old turn, and a
          // turned page's image in its old box looked squashed
          img.addEventListener('load', () => {
            const s = this.shownSizes()[i];
            if (!s || this.disposed || this.cells[i] !== cell) return;
            const wide = img.naturalWidth > img.naturalHeight;
            const turned = wide !== s.width > s.height;
            this.shape(
              cell,
              i,
              turned ? { width: s.height, height: s.width } : s
            );
          });
          paper.replaceChildren(img);
        })
        .finally(() => {
          this.drawing--;
          if (!this.disposed) this.pump();
        });
    }
  }

  /** Not drawn yet, or drawn for a smaller thumbnail than shown now */
  private needsDrawing(i: number) {
    return !this.urls.has(i) || (this.drawnFor.get(i) ?? 0) < this.cellW();
  }

  /**
   * The scale that draws a page as sharp as its thumbnail is shown: the
   * paper is the cell's width, or 1.6 times that tall at most (.og-paper),
   * on this screen's pixels (up to 2 per CSS pixel). Either way round, as
   * the page may be shown turned.
   */
  private drawScale(
    size: { width: number; height: number } | undefined,
    forW: number
  ) {
    if (!size || !size.width || !size.height) return 0.3;
    const px = (forW - 2 * CELL_PAD) * Math.min(2, devicePixelRatio || 1);
    const fit = (w: number, h: number) => Math.min(px / w, (px * 1.6) / h);
    const scale = Math.max(
      fit(size.width, size.height),
      fit(size.height, size.width)
    );
    return Math.min(scale, MAX_PX / Math.max(size.width, size.height));
  }

  private async readLabels() {
    const token = ++this.labelsToken;
    let labels: string[] | null = null;
    try {
      const bytes = await this.host.exportDoc();
      if (!bytes || token !== this.labelsToken || this.disposed) return;
      labels = readPageLabels(await load(bytes));
    } catch {
      labels = null;
    }
    if (token !== this.labelsToken || this.disposed) return;
    this.labelsCache = labels;
    this.cells.forEach((c, i) => {
      const label = labels?.[i];
      const text = label && label !== String(i + 1) ? label : String(i + 1);
      c.querySelector('.og-label')!.textContent = text;
      c.setAttribute(
        'aria-label',
        text === String(i + 1)
          ? `Page ${i + 1}`
          : `Page ${i + 1}, labelled ${text}`
      );
    });
    this.opts.onState?.();
  }

  private paintSelection() {
    this.cells.forEach((c, i) => {
      const on = this.sel.has(i);
      c.classList.toggle('is-selected', on);
      c.setAttribute('aria-selected', String(on));
      c.classList.toggle('is-lead', i === this.lead);
      c.tabIndex = i === this.lead ? 0 : -1;
    });
    this.updateHead();
  }

  private updateHead() {
    const total = this.pageCount();
    const n = this.sel.size;
    this.countEl.textContent = n
      ? `${n} of ${total} selected`
      : plural(total, 'page');
    const t = this.targets();
    const all = t.length >= total;
    this.btns.ccw.disabled = this.btns.cw.disabled = !t.length;
    this.btns.dup.disabled = !t.length;
    this.btns.del.disabled = !t.length || all;
    this.btns.del.title = all ? 'A PDF needs at least one page' : 'Delete';
  }

  /** A cell's width at the grid's zoom: the page's, with the cell's padding */
  private cellW() {
    return Math.max(56, Math.round(this.zoom * this.pageW)) + 2 * CELL_PAD;
  }

  /**
   * Sets the zoom. The pages take their new size at once (no scaled
   * picture, nothing gliding afterwards) and the page at the top of the
   * view stays where it is: from the top of the document the first row
   * stays fully in view, and further down the page being read doesn't
   * move away. The pages are drawn sharp again (and the level remembered)
   * once the zoom stops.
   */
  private applyZoom(level: number) {
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level));
    if (!Number.isFinite(z) || Math.abs(z - this.zoom) < 1e-4) return;
    const keep = this.topAnchor();
    this.zoom = z;
    this.list.style.setProperty('--og-w', `${this.cellW()}px`);
    if (keep) {
      const r = keep.cell.getBoundingClientRect();
      this.scroller.scrollTop += r.top + keep.fy * r.height - keep.y;
      if (this.scroller.scrollWidth > this.scroller.clientWidth)
        this.scroller.scrollLeft += r.left + keep.fx * r.width - keep.x;
    }
    // (the rail's level, once a frame)
    if (!this.railFrame)
      this.railFrame = requestAnimationFrame(() => {
        this.railFrame = 0;
        if (!this.disposed) this.host.refreshRail();
      });
    this.settleSoon();
  }

  /** Once the zoom has stopped a moment: remembered, and drawn sharp */
  private settleSoon() {
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      if (this.disposed) return;
      // (a glide still going: later)
      if (this.glideFrame) return this.settleSoon();
      localStorage.setItem(ZOOM_KEY, String(this.zoom));
      // (observing again reports the cells in view, which queue themselves
      // when they were drawn for a smaller size)
      this.observer.disconnect();
      for (const c of this.cells) this.observer.observe(c);
    }, SETTLE_MS);
  }

  /**
   * The page at the top of the view, and the point on it that's at the
   * view's top (its own top when it starts below that), to keep in place
   */
  private topAnchor() {
    const view = this.scroller.getBoundingClientRect();
    if (!view.height || !this.cells.length) return null;
    // (the cells go row by row: the first whose bottom is in view)
    let lo = 0;
    let hi = this.cells.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cells[mid].getBoundingClientRect().bottom <= view.top)
        lo = mid + 1;
      else hi = mid;
    }
    const cell = this.cells[lo];
    const r = cell.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const fy = Math.min(1, Math.max(0, (view.top - r.top) / r.height));
    const mid = view.left + view.width / 2;
    const fx = Math.min(1, Math.max(0, (mid - r.left) / r.width));
    return {
      cell,
      fx,
      fy,
      x: r.left + fx * r.width,
      y: r.top + fy * r.height,
    };
  }

  /** Glides to a level over a few frames (as the viewer's wheel zoom eases) */
  private glide(level: number) {
    this.glideTo = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level));
    if (this.glideFrame) return;
    const frame = () => {
      if (this.disposed) return;
      const ratio = this.glideTo / this.zoom;
      const done = Math.abs(Math.log(ratio)) < 0.004;
      this.applyZoom(done ? this.glideTo : this.zoom * ratio ** 0.35);
      this.glideFrame = done ? 0 : requestAnimationFrame(frame);
      // (its last step may change nothing: settled from here too)
      if (done) this.settleSoon();
    };
    this.glideFrame = requestAnimationFrame(frame);
  }

  private stopGlide() {
    cancelAnimationFrame(this.glideFrame);
    this.glideFrame = 0;
  }

  /* The rail's page controls ---------------------------------------- */

  /** The first page shown: the first more than half in view (0-based) */
  private topPage(): number {
    const top = this.scroller.getBoundingClientRect().top;
    // (the cells go row by row: their middles only go down)
    let lo = 0;
    let hi = this.cells.length - 1;
    if (hi < 0) return 0;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = this.cells[mid].getBoundingClientRect();
      if (r.top + r.height / 2 >= top) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  /** A page is in view: all of it, or (taller than the view) half the view */
  private shows(i: number): boolean {
    const c = this.cells[i];
    if (!c) return false;
    const r = c.getBoundingClientRect();
    const box = this.scroller.getBoundingClientRect();
    const seen = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
    const whole = r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
    return whole || seen >= box.height / 2;
  }

  /** Scrolls a page's row to the top; it's the page actions apply to */
  private showAtTop(i: number) {
    const c = this.cells[Math.max(0, Math.min(i, this.cells.length - 1))];
    if (!c) return;
    this.lead = Number(c.dataset.index);
    const box = this.scroller.getBoundingClientRect();
    this.scroller.scrollTop += c.getBoundingClientRect().top - box.top - 8;
  }

  /** The next row of pages, or the previous (this row's start first, when
   *  it's partly scrolled away) */
  private stepRow(dir: 1 | -1) {
    const cur = this.topPage();
    const c = this.cells[cur];
    if (!c) return;
    const rowTop = c.offsetTop;
    let start = cur;
    while (start > 0 && this.cells[start - 1].offsetTop === rowTop) start--;
    if (dir > 0) {
      let next = cur;
      while (next < this.cells.length && this.cells[next].offsetTop === rowTop)
        next++;
      this.showAtTop(Math.min(next, this.cells.length - 1));
      return;
    }
    const box = this.scroller.getBoundingClientRect();
    if (c.getBoundingClientRect().top < box.top + 4)
      return this.showAtTop(start);
    if (start === 0) return this.showAtTop(0);
    const prevTop = this.cells[start - 1].offsetTop;
    let prev = start - 1;
    while (prev > 0 && this.cells[prev - 1].offsetTop === prevTop) prev--;
    this.showAtTop(prev);
  }

  /** Tells the rail when the first page shown changes (once a frame) */
  private noteTop() {
    if (this.topFrame || !this.topFns.size) return;
    this.topFrame = requestAnimationFrame(() => {
      this.topFrame = 0;
      if (this.disposed) return;
      const top = this.topPage();
      if (top === this.topSeen) return;
      this.topSeen = top;
      for (const fn of [...this.topFns]) fn();
    });
  }

  private focusLead() {
    const c = this.cells[this.lead];
    if (!c) return;
    c.focus({ preventScroll: true });
    c.scrollIntoView({ block: 'nearest' });
  }

  /* Changes --------------------------------------------------------- */

  /**
   * One change to the document, as one Undo step. `select` gives the pages
   * to select afterwards; `page` the page the viewer stays on (1-based).
   */
  async change(
    fn: (bytes: ArrayBuffer) => Promise<ArrayBuffer>,
    done: string,
    select?: number[],
    page?: number,
    failed = "Couldn't change the pages"
  ): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.root.classList.add('is-busy');
    // (a change from the keyboard, Ctrl+D or R: the keys go on working the
    // grid afterwards, though its pages were made again)
    const hadFocus = this.list.contains(document.activeElement);
    try {
      const ok = await this.host.apply(fn, done, failed, page);
      if (ok && !this.disposed && select)
        this.setSelection(select, select[select.length - 1] ?? this.lead);
      if (ok && !this.disposed && (hadFocus || this.hadFocus))
        this.focusLeadIfLost();
      return ok;
    } finally {
      this.busy = false;
      this.root.classList.remove('is-busy');
    }
  }

  private focusLeadIfInside() {
    if (this.root.contains(document.activeElement)) this.focusLead();
  }

  /** The focus was in the grid and went with its pages: the lead page */
  private focusLeadIfLost() {
    const a = document.activeElement;
    if (!a || a === document.body || this.root.contains(a)) this.focusLead();
  }

  rotate(pages: number[], by: 90 | -90) {
    if (!pages.length) return;
    void this.change((b) => rotatePages(b, pages, by), '', pages, pages[0] + 1);
  }

  remove(pages: number[]) {
    const total = this.pageCount();
    if (!pages.length) return;
    if (pages.length >= total) {
      this.host.toast('A PDF needs at least one page');
      return;
    }
    const first = pages[0];
    void this.change(
      (b) => deletePages(b, pages),
      pages.length === 1
        ? `Deleted page ${first + 1}`
        : `Deleted ${pages.length} pages`,
      [],
      Math.min(first + 1, total - pages.length)
    ).then((ok) => {
      if (ok) {
        this.lead = Math.min(first, this.pageCount() - 1);
        this.paintSelection();
        this.focusLeadIfInside();
      }
    });
  }

  duplicate(pages: number[]) {
    if (!pages.length) return;
    const at = pages[pages.length - 1] + 1;
    void this.change(
      (b) => duplicatePages(b, pages),
      pages.length === 1
        ? `Duplicated page ${pages[0] + 1}`
        : `Duplicated ${pages.length} pages`,
      pages.map((_, k) => at + k),
      at + 1
    );
  }

  /** Moves pages to just before page `before` (the count: the end) */
  move(pages: number[], before: number): Promise<boolean> {
    const at = before - pages.filter((p) => p < before).length;
    if (pages.every((p, k) => p === at + k)) return Promise.resolve(false);
    return this.change(
      (b) => movePages(b, pages, before),
      '',
      pages.map((_, k) => at + k),
      at + 1
    );
  }

  /** Copies of the pages, in order, put before page `before` */
  private copyTo(pages: number[], before: number) {
    void this.change(
      (b) => copyPagesTo(b, pages, before),
      pages.length === 1
        ? `Duplicated page ${pages[0] + 1}`
        : `Duplicated ${pages.length} pages`,
      pages.map((_, k) => before + k),
      before + 1
    );
  }

  insertBlank(after: number) {
    void this.change(
      (b) => insertBlankPage(b, after),
      '',
      [after + 1],
      after + 2
    );
  }

  /** PDFs and images inserted before page `at` (the count: the end) */
  async insertFiles(files: File[], at: number): Promise<void> {
    const ok = files.filter((f) => isPdfFile(f) || isImageFile(f));
    const others = files.filter((f) => !ok.includes(f));
    if (others.length)
      this.host.toast(
        `Only PDFs and images can be added. Skipped: ${others.map((f) => f.name).join(', ')}.`
      );
    if (!ok.length) return;
    const made = await filesToPdf(ok);
    if (made.failed.length)
      this.host.toast(`Couldn't add ${made.failed.join(', ')}.`);
    if (!made.bytes || this.disposed) return;
    const pdf = made.bytes;
    const names = ok.length === 1 ? ok[0].name : plural(ok.length, 'file');
    await this.change(
      async (b) => (await insertPdfAt(b, at, pdf)).bytes,
      `Added ${names}`,
      Array.from({ length: made.count }, (_, k) => at + k),
      at + 1,
      `Couldn't add ${names}`
    );
  }

  private pickFiles(accept: string, multiple: boolean): Promise<File[]> {
    return new Promise((resolve) => {
      const input = el('input', { type: 'file', accept, multiple });
      input.addEventListener('change', () => resolve([...(input.files ?? [])]));
      input.addEventListener('cancel', () => resolve([]));
      input.click();
    });
  }

  async insertFromFile(at: number) {
    const files = await this.pickFiles('application/pdf,.pdf,image/*', true);
    if (files.length) await this.insertFiles(files, at);
  }

  async replaceFromFile(page: number) {
    const [file] = await this.pickFiles('application/pdf,.pdf', false);
    if (!file) return;
    let other: ArrayBuffer;
    try {
      other = await file.arrayBuffer();
    } catch {
      this.host.toast(`Couldn't add ${file.name}.`);
      return;
    }
    await this.change(
      (b) => replacePage(b, page, other),
      `Replaced page ${page + 1}`,
      [page],
      page + 1,
      "Couldn't replace the page"
    );
  }

  /** From clipboard: a PDF or image the system clipboard holds */
  async insertFromClipboard(at: number) {
    let file: File | null = null;
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type =
          it.types.find((t) => t === 'application/pdf') ??
          it.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await it.getType(type);
        const ext = type === 'application/pdf' ? 'pdf' : type.split('/')[1];
        file = new File([blob], `Clipboard.${ext}`, { type });
        break;
      }
    } catch (err) {
      console.warn(err);
    }
    if (!file) {
      this.host.toast('The clipboard has no PDF or image.');
      return;
    }
    await this.insertFiles([file], at);
  }

  async copy(pages: number[], cut = false) {
    if (!pages.length) return;
    if (cut && pages.length >= this.pageCount()) {
      this.host.toast('A PDF needs at least one page');
      return;
    }
    try {
      const bytes = await this.host.exportDoc();
      if (!bytes) return;
      holdPages(await extractPages(bytes, pages), pages.length);
    } catch (err) {
      console.error(err);
      this.host.toast("Couldn't copy the pages.");
      return;
    }
    if (!cut) {
      this.host.toast(
        pages.length === 1 ? 'Copied 1 page' : `Copied ${pages.length} pages`
      );
      return;
    }
    const first = pages[0];
    await this.change(
      (b) => deletePages(b, pages),
      pages.length === 1 ? 'Cut 1 page' : `Cut ${pages.length} pages`,
      [],
      Math.min(first + 1, this.pageCount() - pages.length)
    );
  }

  /** Paste after `after` (-1: at the start) */
  async paste(after: number) {
    const held = heldPages();
    if (!held) return;
    const { bytes, count } = held;
    const at = after + 1;
    await this.change(
      async (b) => (await insertPdfAt(b, at, bytes)).bytes,
      count === 1 ? 'Pasted 1 page' : `Pasted ${count} pages`,
      Array.from({ length: count }, (_, k) => at + k),
      at + 1,
      "Couldn't paste the pages"
    );
  }

  /** Extract ▸ As a PDF: straight to a new tab */
  async extractToTab(pages: number[]) {
    if (!pages.length) return;
    try {
      const bytes = await this.host.exportDoc();
      if (!bytes) return;
      const out = await extractPages(bytes, pages);
      const base = this.host.docName().replace(/\.pdf$/i, '') || 'Document';
      const what =
        pages.length === 1 ? `page ${pages[0] + 1}` : `${pages.length} pages`;
      await this.host.openNew(
        new File([out], `${base} (${what}).pdf`, { type: 'application/pdf' }),
        `Extracted ${what} to a new tab. It isn't saved yet`
      );
    } catch (err) {
      console.error(err);
      this.host.toast("Couldn't extract the pages.");
    }
  }

  /** Where Blank page, Paste and From clipboard insert: after the last
   *  clicked page, or at the end */
  private anchorAfter(): number {
    return this.sel.size ? this.lead : this.pageCount() - 1;
  }

  /* Menus ------------------------------------------------------------ */

  private showMenu(anchor: HTMLElement, items: MenuItem[]) {
    const list = el('div', { class: 'menu og-menu', role: 'menu' });
    for (const it of items) {
      if (it.divider) {
        if (
          list.lastElementChild &&
          !list.lastElementChild.matches('.menu-div')
        )
          list.append(el('div', { class: 'menu-div' }));
        continue;
      }
      const b = el(
        'button',
        {
          type: 'button',
          class: 'menu-item',
          role: 'menuitem',
          disabled: it.disabled,
        },
        el('span', { class: 'mi-icon' }, it.icon ? icon(it.icon, 16) : null),
        el('span', { class: 'mi-label' }, it.label ?? ''),
        it.key
          ? el(
              'span',
              { class: 'mi-key' },
              // (⌘ and ⇧ on the Mac, as its menus show them)
              MAC
                ? it.key.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧')
                : it.key
            )
          : null
      );
      b.addEventListener('click', () => {
        this.host.closePopover();
        it.onClick?.();
      });
      list.append(b);
    }
    if (list.lastElementChild?.matches('.menu-div'))
      list.lastElementChild.remove();
    const entries = () =>
      [...list.querySelectorAll<HTMLButtonElement>('.menu-item')].filter(
        (x) => !x.disabled
      );
    list.addEventListener('keydown', (e) => {
      const all = entries();
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        e.key === 'ArrowDown'
          ? all[(i + 1) % all.length]
          : e.key === 'ArrowUp'
            ? all[(i - 1 + all.length) % all.length]
            : e.key === 'Home'
              ? all[0]
              : e.key === 'End'
                ? all[all.length - 1]
                : null;
      if (next) {
        e.preventDefault();
        e.stopPropagation();
        next.focus();
      }
    });
    this.host.popover(anchor, list);
    entries()[0]?.focus();
  }

  /** A menu at the pointer (right-click) */
  private menuAt(x: number, y: number, items: MenuItem[]) {
    const spot = el('div', { class: 'og-spot', 'aria-hidden': 'true' });
    spot.style.left = `${x}px`;
    spot.style.top = `${y}px`;
    document.body.append(spot);
    this.showMenu(spot, items);
    setTimeout(() => spot.remove());
  }

  private insertMenu(anchor: HTMLElement) {
    const after = this.anchorAfter();
    this.showMenu(anchor, [
      {
        label: 'Blank page',
        icon: 'filePlus',
        onClick: () => this.insertBlank(after),
      },
      {
        label: 'From a file…',
        icon: 'folder',
        onClick: () => void this.insertFromFile(this.pageCount()),
      },
      {
        label: 'From clipboard',
        icon: 'paperclip',
        onClick: () => void this.insertFromClipboard(after + 1),
      },
    ]);
  }

  private pageItems(page: number): MenuItem[] {
    const pages = this.sel.has(page) ? this.selection() : [page];
    const total = this.pageCount();
    const one = pages.length === 1;
    const all = pages.length >= total;
    const n = pages.length;
    const held = heldPages();
    const items: MenuItem[] = [];
    if (!coarse())
      items.push(
        {
          label: 'Rotate counterclockwise',
          icon: 'rotateCcw',
          key: 'Shift+R',
          onClick: () => this.rotate(pages, -90),
        },
        {
          label: 'Rotate clockwise',
          icon: 'rotate',
          key: 'R',
          onClick: () => this.rotate(pages, 90),
        },
        { divider: true },
        {
          label: 'Insert blank page after',
          icon: 'filePlus',
          disabled: !one,
          onClick: () => this.insertBlank(page),
        },
        {
          label: 'Insert pages from a file after…',
          icon: 'folder',
          disabled: !one,
          onClick: () => void this.insertFromFile(page + 1),
        },
        {
          label: 'Replace with a page from a file…',
          icon: 'refresh',
          disabled: !one,
          onClick: () => void this.replaceFromFile(page),
        },
        { divider: true },
        {
          label: one ? 'Extract page' : `Extract ${n} pages`,
          icon: 'fileOut',
          onClick: () => void this.extractToTab(pages),
        },
        ...(this.opts.extractImages
          ? [
              {
                label: 'Extract as images…',
                icon: 'image' as IconName,
                onClick: () => this.opts.extractImages!(pages),
              },
            ]
          : []),
        { divider: true }
      );
    items.push(
      {
        label: 'Cut',
        icon: 'cut',
        key: 'Ctrl+X',
        disabled: all,
        onClick: () => void this.copy(pages, true),
      },
      {
        label: 'Copy',
        icon: 'copy',
        key: 'Ctrl+C',
        onClick: () => void this.copy(pages),
      },
      {
        label: held
          ? `Paste ${plural(held.count, 'page')} after`
          : 'Paste after',
        icon: 'paste',
        key: 'Ctrl+V',
        disabled: !held,
        onClick: () => void this.paste(pages[pages.length - 1]),
      },
      {
        label: 'Duplicate',
        icon: 'duplicate',
        key: 'Ctrl+D',
        onClick: () => this.duplicate(pages),
      },
      { divider: true },
      {
        label: 'Move up',
        icon: 'chevronUp',
        disabled: !one || page === 0,
        onClick: () => this.move([page], page - 1),
      },
      {
        label: 'Move down',
        icon: 'chevronDown',
        disabled: !one || page >= total - 1,
        onClick: () => this.move([page], page + 2),
      },
      { divider: true },
      {
        label: one ? 'Delete page' : `Delete ${n} pages`,
        icon: 'trash',
        key: 'Delete',
        disabled: all,
        onClick: () => this.remove(pages),
      }
    );
    return items;
  }

  private pageMenu(page: number, anchor: HTMLElement) {
    this.showMenu(anchor, this.pageItems(page));
  }

  /* Pointer: select, drag, menus, drop files --------------------------- */

  private indexOf(t: EventTarget | null): number {
    const c = (t as Element | null)?.closest?.<HTMLElement>('.og-cell');
    return c && this.list.contains(c) ? Number(c.dataset.index) : -1;
  }

  private click(i: number, e: MouseEvent) {
    if (e.shiftKey) {
      const from = this.anchor >= 0 ? this.anchor : this.lead;
      const [a, b] = from < i ? [from, i] : [i, from];
      const next =
        e.ctrlKey || e.metaKey ? new Set(this.sel) : new Set<number>();
      for (let k = a; k <= b; k++) next.add(k);
      this.lead = i;
      this.setSelection([...next]);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(this.sel);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      this.anchor = i;
      this.lead = i;
      this.setSelection([...next]);
      return;
    }
    this.anchor = i;
    this.lead = i;
    // (clicking the only selected page again deselects it; not the second
    // click of a double-click, which opens it)
    const now = performance.now();
    const again = this.lastClick?.page === i && now - this.lastClick.at < 450;
    this.lastClick = { page: i, at: now };
    this.setSelection(
      this.sel.size === 1 && this.sel.has(i) && !again ? [] : [i]
    );
  }

  private lastClick: { page: number; at: number } | null = null;

  private wire() {
    const list = this.list;
    // Ctrl (⌘) + wheel, or a pinch, zooms the grid as the viewer zooms
    // the document (wheel-zoom.ts): a pinch follows the fingers, a wheel's
    // notch glides one even step (the page at the top stays, applyZoom)
    this.scroller.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        const pinch = isPinch(e, ctrlHeld, MAC);
        const factor = zoomFactor(e, pinch, MAC);
        if (pinch) {
          this.stopGlide();
          this.applyZoom(this.zoom * factor);
        } else
          this.glide((this.glideFrame ? this.glideTo : this.zoom) * factor);
      },
      { passive: false }
    );
    this.scroller.addEventListener('click', (e) => {
      if (e.target === this.scroller || e.target === list)
        this.setSelection([]);
    });
    list.addEventListener('dblclick', (e) => {
      const i = this.indexOf(e.target);
      if (i >= 0) this.opts.openPage(i + 1);
    });
    list.addEventListener('contextmenu', (e) => {
      const i = this.indexOf(e.target);
      if (i < 0) return;
      e.preventDefault();
      if (!this.sel.has(i)) {
        this.anchor = i;
        this.lead = i;
        this.setSelection([i]);
      }
      this.menuAt(e.clientX, e.clientY, this.pageItems(i));
    });
    list.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('.og-more')) return;
      const i = this.indexOf(e.target);
      if (i < 0) return;
      this.press(e, i);
    });
    list.addEventListener('focusin', (e) => {
      const i = this.indexOf(e.target);
      if (i >= 0 && i !== this.lead) {
        this.lead = i;
        this.paintSelection();
      }
    });
    // Files dropped on the grid are added there: a line shows where
    const hasFiles = (e: DragEvent) =>
      !!e.dataTransfer?.types.includes('Files');
    this.root.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      this.lineAt(e.clientX, e.clientY);
      // (the shell's own "Drop to open" goes while the grid takes it)
      document.body.classList.add('is-dropping-pages');
    });
    this.root.addEventListener('dragleave', (e) => {
      if (e.relatedTarget && this.root.contains(e.relatedTarget as Node))
        return;
      this.dropLine.classList.remove('is-on');
      document.body.classList.remove('is-dropping-pages');
    });
    this.root.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      // The shell would open them as documents: the grid has them instead
      e.stopPropagation();
      const at = this.lineAt(e.clientX, e.clientY);
      this.dropLine.classList.remove('is-on');
      endShellDrag();
      const files = [...(e.dataTransfer?.files ?? [])];
      void this.insertFiles(files, at);
    });
  }

  /** A press on a page: a click once it's let go, or a drag once it moves
   *  8 px (a touch press drags after 250 ms held still). From there the
   *  drag is page-drag.ts's: over the grid it asks gridDrop */
  private press(start: PointerEvent, i: number) {
    const touch = start.pointerType === 'touch';
    let drag: PageDrag | null = null;
    let armed = !touch;
    // (once a touch drag starts, the list doesn't scroll under it)
    const noScroll = (e: TouchEvent) => {
      if (drag && e.cancelable) e.preventDefault();
    };
    if (touch)
      document.addEventListener('touchmove', noScroll, { passive: false });
    const hold = touch
      ? setTimeout(() => {
          armed = true;
          begin(start);
        }, 250)
      : 0;
    const begin = (e: PointerEvent) => {
      if (drag) return;
      if (!this.sel.has(i)) {
        this.anchor = i;
        this.lead = i;
        this.setSelection([i]);
      }
      const pages = this.selection();
      drag = this.host.dragPages(
        {
          pages,
          label: pages.length > 1 ? `${pages.length} pages` : `Page ${i + 1}`,
          picture: () => this.cells[pages[0]]?.querySelector('img') ?? null,
        },
        e,
        stop
      );
    };
    const move = (e: PointerEvent) => {
      const far =
        Math.abs(e.clientX - start.clientX) +
          Math.abs(e.clientY - start.clientY) >=
        8;
      if (!drag) {
        if (!far) return;
        // (a touch that moves before the hold is a scroll)
        if (!armed) return stop();
        begin(e);
      }
      e.preventDefault();
      drag?.move(e);
    };
    const stop = () => {
      clearTimeout(hold);
      document.removeEventListener('touchmove', noScroll);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      this.dragKey = null;
    };
    const up = (e: PointerEvent) => {
      stop();
      if (drag) drag.drop(e);
      else this.click(i, start);
    };
    const cancel = () => {
      stop();
      drag?.cancel();
    };
    // (Esc cancels: the grid's key listener, first in line, calls this)
    this.dragKey = cancel;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
  }

  /** Near the grid's top or bottom edge, it scrolls; true if it did */
  private scrollAt(x: number, y: number): boolean {
    const r = this.scroller.getBoundingClientRect();
    if (x < r.left - 1 || x > r.right + 1) return false;
    const edge = 48;
    const v =
      y < r.top + edge
        ? -Math.ceil((r.top + edge - y) / 4)
        : y > r.bottom - edge
          ? Math.ceil((y - (r.bottom - edge)) / 4)
          : 0;
    const was = this.scroller.scrollTop;
    if (v) this.scroller.scrollTop += v;
    return this.scroller.scrollTop !== was;
  }

  /** Its own pages let go before page `before` */
  private putDown(pages: number[], before: number) {
    // (they stay where they were shown until they're drawn there)
    const cells = this.cells;
    void this.move(pages, before).then((moved) => {
      if (!moved) return this.settlePages();
      window.setTimeout(() => {
        if (this.cells === cells) this.settlePages();
      }, 4000);
    });
  }

  /** A drag starts: where each page is now (the places pages move into) */
  private liftPages(pages: number[]) {
    // (still going back from before: from their places at once)
    if (this.root.classList.contains('is-sorting'))
      for (const a of this.list.getAnimations({ subtree: true })) a.cancel();
    const lr = this.list.getBoundingClientRect();
    const slots = this.cells.map((c) => {
      const r = c.getBoundingClientRect();
      return {
        x: r.left - lr.left,
        y: r.top - lr.top,
        w: r.width,
        h: r.height,
      };
    });
    const set = new Set(pages);
    const rest = this.cells.map((_, k) => k).filter((k) => !set.has(k));
    const at = rest.filter((k) => k < pages[0]).length;
    this.sorting = { pages, rest, at, slots };
    for (const p of pages) this.cells[p]?.classList.add('is-lifted');
    this.root.classList.add('is-sorting');
    this.showSort();
  }

  /**
   * Where the dragged pages would go for the pointer at (x, y), the other
   * pages moved aside to show it; returns the page they'd go before (the
   * count: the end), as move() takes it
   */
  private sortAt(x: number, y: number): number {
    const s = this.sorting;
    if (!s) return -1;
    const lr = this.list.getBoundingClientRect();
    const lx = x - lr.left;
    const ly = y - lr.top;
    let best = -1;
    let dist = Infinity;
    s.slots.forEach((r, k) => {
      const dx = lx < r.x ? r.x - lx : lx > r.x + r.w ? lx - r.x - r.w : 0;
      const dy = ly < r.y ? r.y - ly : ly > r.y + r.h ? ly - r.y - r.h : 0;
      const d = dy * 4 + dx;
      if (d < dist) {
        dist = d;
        best = k;
      }
    });
    if (best < 0) return -1;
    const r = s.slots[best];
    // (a place between two shown pages: before the one shown at `best`, or
    // after it; inside the dragged pages' own places, they stay)
    const edge = best + (lx > r.x + r.w / 2 ? 1 : 0);
    const m = s.pages.length;
    let at = s.at;
    if (edge <= at) at = edge;
    else if (edge >= at + m) at = edge - m;
    at = Math.max(0, Math.min(s.rest.length, at));
    if (at !== s.at) {
      s.at = at;
      this.showSort();
    }
    return at < s.rest.length ? s.rest[at] : this.cells.length;
  }

  /** Each page drawn where it would be with the dragged pages let go */
  private showSort() {
    const s = this.sorting;
    if (!s) return;
    const order = [...s.rest.slice(0, s.at), ...s.pages, ...s.rest.slice(s.at)];
    order.forEach((page, k) => {
      const c = this.cells[page];
      const from = s.slots[page];
      const to = s.slots[k];
      if (!c || !from || !to) return;
      // (rows line up at the bottom, pages in the middle of their place)
      const dx = to.x + to.w / 2 - (from.x + from.w / 2);
      const dy = to.y + to.h - (from.y + from.h);
      c.style.transform =
        Math.abs(dx) + Math.abs(dy) > 0.5 ? `translate(${dx}px, ${dy}px)` : '';
    });
  }

  /** The drag's over without a move: the pages go back */
  private settlePages() {
    if (!this.sorting) return;
    this.sorting = null;
    for (const c of this.cells) {
      c.style.transform = '';
      c.classList.remove('is-lifted');
    }
    window.setTimeout(() => {
      if (!this.sorting) this.root.classList.remove('is-sorting');
    }, 260);
  }

  /** Where files, copies or another document's pages would go for the
   *  pointer at (x, y), shown with the line: the page they'd go before */
  private lineAt(x: number, y: number): number {
    let best = -1;
    let dist = Infinity;
    let right = false;
    this.cells.forEach((c, k) => {
      const r = c.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dy * 4 + dx;
      if (d < dist) {
        dist = d;
        best = k;
        right = x > r.left + r.width / 2;
      }
    });
    const before = best + (right ? 1 : 0);
    this.showLine(before, right);
    return Math.max(0, before);
  }

  /** The line that shows where pages would go (before page `before`).
   *  `after`: drawn after the page before it, at the end of a row */
  private showLine(before: number, after = false) {
    const n = this.cells.length;
    if (before < 0 || !n) {
      this.dropLine.classList.remove('is-on');
      return;
    }
    after ||= before >= n;
    const c = this.cells[after ? before - 1 : before];
    const r = c.getBoundingClientRect();
    const box = this.root.getBoundingClientRect();
    const gap = 6;
    this.dropLine.style.left = `${(after ? r.right + gap : r.left - gap) - box.left - 1}px`;
    this.dropLine.style.top = `${r.top - box.top}px`;
    this.dropLine.style.height = `${r.height}px`;
    this.dropLine.classList.add('is-on');
  }

  /* Keyboard ---------------------------------------------------------- */

  /** How many pages a row holds now */
  private columns(): number {
    const first = this.cells[0];
    if (!first) return 1;
    const top = first.offsetTop;
    let n = 0;
    for (const c of this.cells) {
      if (c.offsetTop !== top) break;
      n++;
    }
    return Math.max(1, n);
  }

  /** The window's key listener asks: is this key the grid's (done) */
  ownsKey(e: KeyboardEvent): boolean {
    // (Esc while dragging pages: the drag's, wherever the focus is)
    if (this.dragKey && e.key === 'Escape') {
      this.dragKey();
      return true;
    }
    if (this.disposed || !this.list.contains(document.activeElement))
      return false;
    // (keys wait while pages are dragged: page-drag.ts)
    if (draggingPages()) return false;
    if (isTyping(e.target) || document.querySelector('.dlg-backdrop'))
      return false;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const total = this.cells.length;
    if (!total) return false;
    if (this.moving) return this.moveKey(e);
    const go = (to: number) => {
      to = Math.max(0, Math.min(total - 1, to));
      if (e.shiftKey) {
        const from = this.anchor >= 0 ? this.anchor : this.lead;
        const [a, b] = from < to ? [from, to] : [to, from];
        this.lead = to;
        this.setSelection(Array.from({ length: b - a + 1 }, (_, x) => a + x));
      } else if (mod) {
        // (Ctrl+arrows move the focus only)
        this.lead = to;
        this.paintSelection();
      } else {
        this.anchor = to;
        this.lead = to;
        this.setSelection([to]);
      }
      this.focusLead();
      return true;
    };
    const cols = this.columns();
    const rowStart = this.lead - (this.lead % cols);
    if (mod && /^a$/i.test(k) && !e.shiftKey) {
      this.setSelection([...Array(total).keys()]);
      return true;
    }
    if (mod && !e.altKey) {
      if (/^[xcvd]$/i.test(k)) {
        const key = k.toLowerCase();
        if (key === 'x') void this.copy(this.targets(), true);
        else if (key === 'c') void this.copy(this.targets());
        else if (key === 'v') void this.paste(this.anchorAfter());
        else this.duplicate(this.targets());
        return true;
      }
      if (k === 'Home') return go(0);
      if (k === 'End') return go(total - 1);
    }
    if (k === 'ContextMenu' || (e.shiftKey && k === 'F10')) {
      const c = this.cells[this.lead];
      if (!this.sel.has(this.lead)) this.setSelection([this.lead]);
      if (c)
        this.pageMenu(this.lead, c.querySelector<HTMLElement>('.og-more') ?? c);
      return true;
    }
    if (e.altKey) return false;
    switch (k) {
      case 'ArrowLeft':
        return go(this.lead - 1);
      case 'ArrowRight':
        return go(this.lead + 1);
      case 'ArrowUp':
        return go(this.lead - cols);
      case 'ArrowDown':
        return go(this.lead + cols);
      case 'Home':
        return mod ? false : go(rowStart);
      case 'End':
        return mod ? false : go(Math.min(total - 1, rowStart + cols - 1));
      case 'Delete':
      case 'Backspace':
        if (mod) return false;
        this.remove(this.targets());
        return true;
      case 'Escape':
        if (!this.sel.size) return false;
        this.setSelection([]);
        return true;
      case 'Enter':
        if (mod) return false;
        this.opts.openPage(this.lead + 1);
        return true;
      case ' ':
        if (mod) {
          // Ctrl+Space adds or removes the focused page
          const next = new Set(this.sel);
          if (next.has(this.lead)) next.delete(this.lead);
          else next.add(this.lead);
          this.anchor = this.lead;
          this.setSelection([...next]);
          return true;
        }
        this.pickUp();
        return true;
    }
    if (!mod && /^r$/i.test(k)) {
      this.rotate(this.targets(), e.shiftKey ? -90 : 90);
      return true;
    }
    return false;
  }

  /** Space: the focused page (or the selection it's in) is picked up */
  private pickUp() {
    if (!this.sel.has(this.lead)) {
      this.anchor = this.lead;
      this.setSelection([this.lead]);
    }
    const pages = this.selection();
    const last = pages[pages.length - 1];
    this.moving = { pages, before: last + 1 };
    this.root.classList.add('is-moving');
    this.showLine(this.moving.before);
    this.countEl.textContent = `Moving ${plural(pages.length, 'page')}. Arrow keys to choose where, Space to drop, Esc to cancel`;
  }

  private moveKey(e: KeyboardEvent): boolean {
    const m = this.moving!;
    const total = this.cells.length;
    const cols = this.columns();
    const to = (b: number) => {
      m.before = Math.max(0, Math.min(total, b));
      this.showLine(m.before);
      const c = this.cells[Math.min(m.before, total - 1)];
      c?.scrollIntoView({ block: 'nearest' });
      this.countEl.textContent =
        m.before >= total
          ? 'Drop at the end'
          : `Drop before page ${m.before + 1}`;
      return true;
    };
    switch (e.key) {
      case 'ArrowLeft':
        return to(m.before - 1);
      case 'ArrowRight':
        return to(m.before + 1);
      case 'ArrowUp':
        return to(m.before - cols);
      case 'ArrowDown':
        return to(m.before + cols);
      case 'Home':
        return to(0);
      case 'End':
        return to(total);
      case ' ':
      case 'Enter':
        this.endMove();
        this.move(m.pages, m.before);
        return true;
      case 'Escape':
        this.endMove();
        return true;
      case 'Tab':
        return false;
    }
    // Anything else is swallowed while moving
    return true;
  }

  private endMove() {
    this.moving = null;
    this.root.classList.remove('is-moving');
    this.dropLine.classList.remove('is-on');
    this.updateHead();
  }

  dispose() {
    this.disposed = true;
    grids.delete(this);
    for (const off of this.offs) off();
    this.observer.disconnect();
    this.stopGlide();
    cancelAnimationFrame(this.railFrame);
    cancelAnimationFrame(this.topFrame);
    this.topFns.clear();
    clearTimeout(this.settleTimer);
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    this.root.remove();
  }
}

/** The shell's file drag ended in the grid: its "Drop to open" overlay
 *  counts drags in and out, so it's told the drag left. (Its drop handler
 *  isn't reached: the grid stops the drop, or the files would open as
 *  documents. See custom-notes-organize.md, host request 3.) */
function endShellDrag() {
  document.body.classList.remove('is-dropping-pages');
  try {
    const dt = new DataTransfer();
    dt.items.add(new File([], 'x'));
    for (let k = 0; k < 16; k++)
      window.dispatchEvent(new DragEvent('dragleave', { dataTransfer: dt }));
  } catch {
    document.body.classList.remove('is-dragging');
  }
}
