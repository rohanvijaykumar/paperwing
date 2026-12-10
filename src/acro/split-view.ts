/**
 * Split view, as Acrobat's (View ▸ Split): the document in a second pane
 * below the first, scrolled and zoomed on its own, to read one part while
 * working on another (a contract's definitions while reading its clauses).
 * The pane shows the document as it is now, edits and comments included:
 * its pages are drawn by the viewer's own engine and drawn again after a
 * change. It's for reading; work goes on in the pane above.
 */
import type { Viewer } from './viewer';
import { icon } from './icons';

export interface SplitHost {
  viewer: Viewer;
  /** Where the panes are (#doc-stage) */
  stage: HTMLElement;
  /** The document shown now */
  activeTab(): string | null;
  /** Split view was turned on or off (the menus tick it) */
  changed?(tabId: string): void;
}

/** The pane's share of the stage, kept between uses (0.2–0.8) */
const KEY = 'paperwing:split';
/** Zoom levels the pane's buttons step through */
export const SPLIT_ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];
/** Room around the pages */
const PAD = 16;
const GAP = 10;

/** The next zoom level up (1) or down (-1) from a level */
export function stepZoom(level: number, dir: 1 | -1): number {
  if (dir > 0)
    return SPLIT_ZOOMS.find((z) => z > level + 0.001) ?? SPLIT_ZOOMS.at(-1)!;
  return (
    [...SPLIT_ZOOMS].reverse().find((z) => z < level - 0.001) ?? SPLIT_ZOOMS[0]
  );
}

/** The pane's share of the stage, kept in bounds */
export function clampShare(share: number): number {
  if (!Number.isFinite(share)) return 0.5;
  return Math.min(0.8, Math.max(0.2, share));
}

/** Where each page goes in a column at a zoom (in CSS pixels) */
export function columnLayout(
  sizes: { width: number; height: number }[],
  zoom: number
): { top: number; width: number; height: number }[] {
  let y = PAD;
  return sizes.map((s) => {
    const box = { top: y, width: s.width * zoom, height: s.height * zoom };
    y += box.height + GAP;
    return box;
  });
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  attrs: Record<string, string> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

export class SplitView {
  /** Documents with the split on */
  private on = new Set<string>();
  private tab: string | null = null;
  private pane: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private column: HTMLElement | null = null;
  private pageLabel: HTMLElement | null = null;
  private zoomLabel: HTMLElement | null = null;
  /** Each document's zoom and place in the pane */
  private views = new Map<string, { zoom: number | 'fit'; top: number }>();
  private boxes: { top: number; width: number; height: number }[] = [];
  private zoomNow = 1;
  /** Where the pane is in the document (unscaled), kept while it's hidden
   *  (a full tool over the document: a hidden pane scrolls to 0) */
  private docY = 0;
  private drawn = new Map<
    number,
    { url: string; scale: number; version: number }
  >();
  private version = 0;
  private drawing = new Set<number>();
  private observer: IntersectionObserver | null = null;
  private changeTimer = 0;
  private resizeObs: ResizeObserver | null = null;
  /** How a document's pane opens: as the document above was */
  private start: { zoom: number | 'fit'; page: number } | null = null;

  constructor(private host: SplitHost) {
    host.viewer.onChange((tabId) => {
      if (tabId !== this.tab) return;
      // (after an edit: drawn again once it settles)
      clearTimeout(this.changeTimer);
      this.changeTimer = window.setTimeout(() => this.redraw(), 500);
    });
  }

  isOn(tabId: string) {
    return this.on.has(tabId);
  }

  toggle(tabId: string, show = !this.on.has(tabId)) {
    if (show) this.on.add(tabId);
    else this.on.delete(tabId);
    this.sync();
    this.host.changed?.(tabId);
  }

  /** A tab closed */
  forget(tabId: string) {
    this.on.delete(tabId);
    this.views.delete(tabId);
    if (this.tab === tabId) this.sync();
  }

  /** The document shown changed (another tab, or a new version of its
   *  pages): the pane follows */
  sync() {
    const tab = this.host.activeTab();
    const want = tab && this.on.has(tab) ? tab : null;
    const switched = want !== this.tab;
    if (switched) {
      this.saveView();
      this.tab = want;
      this.clear();
    }
    if (!want) {
      this.remove();
      return;
    }
    const mounted = !!this.pane?.isConnected;
    // (where the document above is, before the pane takes room from it)
    if (!this.views.has(want))
      this.start = {
        zoom: this.host.viewer.zoom(want) ?? 'fit',
        page: this.host.viewer.pageInfo(want)?.current ?? 1,
      };
    this.mount();
    // (shown already, its pages as they were: nothing to do)
    if (!switched && mounted && this.sizes(want).length === this.boxes.length)
      return;
    this.layout();
  }

  /** The document's pages changed (pages added, moved, a new version) */
  pagesChanged(tabId: string) {
    if (tabId !== this.tab) return;
    this.clear();
    this.layout();
  }

  private saveView() {
    if (!this.tab || !this.body) return;
    const v = this.views.get(this.tab);
    this.views.set(this.tab, {
      zoom: v?.zoom ?? 'fit',
      top: this.shown() ? this.body.scrollTop / (this.zoomNow || 1) : this.docY,
    });
  }

  private mount() {
    if (this.pane?.isConnected) return;
    const stage = this.host.stage;
    const divider = el('div', 'split-divider', {
      role: 'separator',
      'aria-orientation': 'horizontal',
      'aria-label': 'Resize split view',
      tabindex: '0',
    });
    const btn = (
      name: Parameters<typeof icon>[0],
      label: string,
      run: () => void
    ) => {
      const b = el(
        'button',
        'split-btn',
        { type: 'button', title: label, 'aria-label': label },
        icon(name, 16)
      );
      b.addEventListener('click', run);
      return b;
    };
    this.pageLabel = el('span', 'split-page', { 'aria-live': 'polite' });
    this.zoomLabel = el('button', 'split-zoom', {
      type: 'button',
      title: 'Fit width',
      'aria-label': 'Zoom level: press to fit the width',
    });
    this.zoomLabel.addEventListener('click', () => this.setZoom('fit'));
    const bar = el(
      'div',
      'split-bar',
      { role: 'toolbar', 'aria-label': 'Split view' },
      el('span', 'split-title', {}, 'Split view'),
      this.pageLabel,
      el('span', 'split-fill'),
      btn('zoomOut', 'Zoom out', () =>
        this.setZoom(stepZoom(this.zoomNow, -1))
      ),
      this.zoomLabel,
      btn('zoomIn', 'Zoom in', () => this.setZoom(stepZoom(this.zoomNow, 1))),
      btn(
        'close',
        'Close split view',
        () => this.tab && this.toggle(this.tab, false)
      )
    );
    this.column = el('div', 'split-column');
    this.body = el(
      'div',
      'split-body',
      { tabindex: '0', 'aria-label': 'The document, in the split view' },
      this.column
    );
    this.pane = el('div', 'split-pane', {}, divider, bar, this.body);
    stage.append(this.pane);
    stage.classList.add('is-split');
    this.setShare(clampShare(Number(localStorage.getItem(KEY) ?? 0.5)));

    this.body.addEventListener(
      'scroll',
      () => {
        if (this.shown())
          this.docY = this.body!.scrollTop / (this.zoomNow || 1);
        this.showPage();
      },
      {
        passive: true,
      }
    );
    this.body.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.setZoom(stepZoom(this.zoomNow, e.deltaY < 0 ? 1 : -1), e);
      },
      { passive: false }
    );
    // The divider: dragged, or the arrow keys
    divider.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      divider.setPointerCapture(e.pointerId);
      const box = stage.getBoundingClientRect();
      const move = (ev: PointerEvent) =>
        this.setShare(clampShare((box.bottom - ev.clientY) / box.height));
      const up = () => {
        divider.removeEventListener('pointermove', move);
        divider.removeEventListener('pointerup', up);
        localStorage.setItem(KEY, String(this.share()));
        this.relayoutKeepingPlace();
      };
      divider.addEventListener('pointermove', move);
      divider.addEventListener('pointerup', up);
    });
    divider.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowDown' ? -0.05 : 0;
      if (!d) return;
      e.preventDefault();
      this.setShare(clampShare(this.share() + d));
      localStorage.setItem(KEY, String(this.share()));
      this.relayoutKeepingPlace();
    });
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const en of entries)
          if (en.isIntersecting)
            void this.draw(Number((en.target as HTMLElement).dataset.index));
      },
      { root: this.body, rootMargin: '400px 0px' }
    );
    // (the window or a panel beside it resized: Fit width fits again)
    this.resizeObs = new ResizeObserver(() => {
      if (this.views.get(this.tab ?? '')?.zoom === 'fit')
        this.relayoutKeepingPlace();
    });
    this.resizeObs.observe(this.body);
  }

  private remove() {
    this.saveView();
    this.observer?.disconnect();
    this.resizeObs?.disconnect();
    this.pane?.remove();
    this.pane = this.body = this.column = null;
    this.host.stage.classList.remove('is-split');
    this.host.stage.style.removeProperty('--split-share');
  }

  private share() {
    return clampShare(
      Number(this.host.stage.style.getPropertyValue('--split-share') || 0.5)
    );
  }

  private setShare(share: number) {
    this.host.stage.style.setProperty('--split-share', String(share));
    this.pane
      ?.querySelector('.split-divider')
      ?.setAttribute('aria-valuenow', String(Math.round(share * 100)));
  }

  /** The pages, as big as the zoom says (Fit width: the widest fits) */
  private layout(top?: number) {
    const tab = this.tab;
    if (!tab || !this.body || !this.column) return;
    const sizes = this.sizes(tab);
    // (opened: as the document above is, its zoom and its page)
    let view = this.views.get(tab);
    if (!view) {
      const zoom = this.start?.zoom ?? 'fit';
      const page = this.start?.page ?? 1;
      this.start = null;
      const at = columnLayout(sizes, zoom === 'fit' ? 1 : zoom)[page - 1];
      const z = zoom === 'fit' ? 1 : zoom;
      view = { zoom, top: at ? Math.max(0, at.top - PAD / 2) / z : 0 };
      this.views.set(tab, view);
    }
    const widest = Math.max(1, ...sizes.map((s) => s.width));
    const room = Math.max(80, this.body.clientWidth - 2 * PAD);
    const zoom =
      view.zoom === 'fit'
        ? Math.min(4, Math.max(0.1, room / widest))
        : view.zoom;
    if (Math.abs(zoom - this.zoomNow) > 0.001) {
      // (drawn again at the new size, as they come into view)
      for (const d of this.drawn.values()) URL.revokeObjectURL(d.url);
      this.drawn.clear();
    }
    this.zoomNow = zoom;
    this.boxes = columnLayout(sizes, zoom);
    const last = this.boxes.at(-1);
    this.column.style.height = `${(last ? last.top + last.height : 0) + PAD}px`;
    this.column.style.width = `${widest * zoom + 2 * PAD}px`;
    this.observer?.disconnect();
    const pages = this.boxes.map((b, i) => {
      const p = el('div', 'split-page-box', {
        'data-index': String(i),
        'aria-label': `Page ${i + 1}`,
      });
      p.style.cssText = `top:${b.top}px;width:${b.width}px;height:${b.height}px`;
      const d = this.drawn.get(i);
      if (d) p.append(this.img(d.url));
      return p;
    });
    this.column.replaceChildren(...pages);
    for (const p of pages) this.observer?.observe(p);
    this.body.scrollTop = (top ?? view.top) * zoom;
    this.docY = top ?? view.top;
    if (this.zoomLabel)
      this.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    this.showPage();
  }

  /** On screen (not hidden under a full tool) */
  private shown(): boolean {
    return !!this.body && this.body.getClientRects().length > 0;
  }

  private relayoutKeepingPlace() {
    // (hidden: laid out again, where it was, once it shows)
    if (!this.body || !this.shown()) return;
    this.layout(this.docY);
  }

  setZoom(zoom: number | 'fit', at?: { clientY: number }) {
    const tab = this.tab;
    if (!tab || !this.body) return;
    // (the point under the mouse, or the top of the pane, stays put)
    const rect = this.body.getBoundingClientRect();
    const dy = at ? at.clientY - rect.top : 0;
    const docY = (this.body.scrollTop + dy) / (this.zoomNow || 1);
    this.views.set(tab, { zoom, top: 0 });
    this.layout(docY);
    this.body.scrollTop = docY * this.zoomNow - dy;
  }

  /** The page in the middle of the pane, on its bar */
  private showPage() {
    if (!this.body || !this.pageLabel) return;
    const mid = this.body.scrollTop + this.body.clientHeight / 2;
    let page = 1;
    for (let i = 0; i < this.boxes.length; i++)
      if (this.boxes[i].top <= mid) page = i + 1;
    this.pageLabel.textContent = this.boxes.length
      ? `Page ${page} of ${this.boxes.length}`
      : '';
  }

  /** Each page's size as shown (its rotation applied), in points */
  private sizes(tab: string) {
    const v = this.host.viewer;
    const turns = v.pageRotations(tab);
    return v
      .pageSizes(tab)
      .map((s, i) =>
        (turns[i] ?? 0) % 2 ? { width: s.height, height: s.width } : s
      );
  }

  private img(url: string) {
    const i = el('img', 'split-img', { alt: '', draggable: 'false' });
    i.src = url;
    return i;
  }

  private async draw(index: number) {
    const tab = this.tab;
    if (!tab || this.drawing.has(index)) return;
    const have = this.drawn.get(index);
    const scale = this.zoomNow * Math.min(2, window.devicePixelRatio || 1);
    // (drawn for this version at this zoom or sharper: nothing to do)
    if (have && have.version === this.version && have.scale >= scale * 0.99)
      return;
    this.drawing.add(index);
    const version = this.version;
    try {
      const blob = await this.host.viewer.pageImage(tab, index, scale);
      if (!blob || tab !== this.tab) return;
      const url = URL.createObjectURL(blob);
      const old = this.drawn.get(index);
      if (old) URL.revokeObjectURL(old.url);
      this.drawn.set(index, { url, scale, version });
      const box = this.column?.querySelector<HTMLElement>(
        `[data-index="${index}"]`
      );
      box?.replaceChildren(this.img(url));
    } finally {
      this.drawing.delete(index);
      // (changed, or zoomed in, while it was drawn)
      const now = this.zoomNow * Math.min(2, window.devicePixelRatio || 1);
      if ((version !== this.version || now > scale * 1.01) && tab === this.tab)
        void this.draw(index);
    }
  }

  /** After an edit: the pages in view drawn again; the others when seen */
  private redraw() {
    if (!this.tab || !this.body) return;
    this.version++;
    const sizes = this.sizes(this.tab);
    if (sizes.length !== this.boxes.length) return this.pagesChanged(this.tab);
    const top = this.body.scrollTop - 400;
    const bottom = this.body.scrollTop + this.body.clientHeight + 400;
    this.boxes.forEach((b, i) => {
      if (b.top + b.height > top && b.top < bottom) void this.draw(i);
    });
  }

  private clear() {
    for (const d of this.drawn.values()) URL.revokeObjectURL(d.url);
    this.drawn.clear();
    this.version++;
  }
}
