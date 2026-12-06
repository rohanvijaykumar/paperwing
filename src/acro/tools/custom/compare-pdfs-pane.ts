/**
 * Compare files: the changed file's pages, beside the open document, for
 * Side by side. It sits in the Compare panel, left of its controls, so the
 * two documents read as two panes: the open document in Paperwing's viewer,
 * the changed file here, at the viewer's zoom and scrolled with it.
 *
 * One slot per page pair, in the pairs' order: the changed file's page, or
 * "No matching page on this side." where a page of the open document has
 * none. Pages are drawn as they come near the view, and dropped far from it.
 */
import type { PageRender } from './compare-pdfs-engine';

export interface PaneSlot {
  pair: number;
  /** The changed file's page (1-based), or null: a placeholder */
  page: number | null;
  /** Its size as shown, in PDF points */
  width: number;
  height: number;
}

export interface PaneMark {
  /** PDF points on the page as shown */
  x: number;
  y: number;
  width: number;
  height: number;
  type: string;
  /** Its fill (the change type's colour, as on the original's pages) */
  background: string;
  active: boolean;
  title: string;
  onClick(): void;
}

export interface PaneOptions {
  title: string;
  draw(page: number, scale: number): PageRender;
  /** The highlights on a slot's page */
  marks(pair: number): PaneMark[];
  /** A slot came into view (its pair may need comparing) */
  onVisible(pair: number): void;
  /** Scrolled by the user (not by alignTo / scrollToRect) */
  onUserScroll(): void;
  /** Ctrl (Cmd) + wheel over the pane: zooms both sides, as over the
   *  original's pages */
  onZoomWheel(e: WheelEvent): void;
}

/** Until the viewer's own spacing is known (setSpacing) */
const GAP = 12;
const PAD = 16;

interface SlotView {
  slot: PaneSlot;
  box: HTMLElement;
  marks: HTMLElement;
  render?: PageRender;
  scale?: number;
}

export class ChangedPane {
  readonly el: HTMLElement;
  private head: HTMLElement;
  private scroller: HTMLElement;
  private inner: HTMLElement;
  private views: SlotView[] = [];
  private byPair = new Map<number, SlotView>();
  private scale = 1;
  /** The viewer's spacing, copied so the two sides' pages line up */
  private gap = GAP;
  private padTop = PAD;
  private padX = PAD;
  private near = new Set<SlotView>();
  private io: IntersectionObserver;
  private quietUntil = 0;

  constructor(private opts: PaneOptions) {
    this.head = document.createElement('div');
    this.head.className = 'cmp-pane-head';
    this.scroller = document.createElement('div');
    this.scroller.className = 'cmp-pane-scroll';
    this.scroller.tabIndex = 0;
    this.scroller.setAttribute('role', 'region');
    this.inner = document.createElement('div');
    this.inner.className = 'cmp-pane-pages';
    this.scroller.append(this.inner);
    this.el = document.createElement('section');
    this.el.className = 'cmp-pane';
    this.el.append(this.head, this.scroller);
    this.setTitle(opts.title);
    this.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = this.views.find((x) => x.box === e.target);
          if (!v) continue;
          if (e.isIntersecting) {
            this.near.add(v);
            this.drawSlot(v);
            this.opts.onVisible(v.slot.pair);
          } else {
            this.near.delete(v);
            this.release(v);
          }
        }
      },
      { root: this.scroller, rootMargin: '600px 0px' }
    );
    this.scroller.addEventListener(
      'scroll',
      () => {
        if (performance.now() > this.quietUntil) this.opts.onUserScroll();
      },
      { passive: true }
    );
    this.scroller.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        // (not the window's own zoom)
        e.preventDefault();
        this.opts.onZoomWheel(e);
      },
      { passive: false }
    );
  }

  setTitle(name: string) {
    this.head.replaceChildren(
      Object.assign(document.createElement('span'), {
        className: 'cmp-pane-label',
        textContent: 'Changed',
      }),
      Object.assign(document.createElement('span'), {
        className: 'cmp-pane-name',
        textContent: name,
        title: name,
      })
    );
    this.scroller.setAttribute('aria-label', `Changed file: ${name}`);
  }

  setSlots(slots: PaneSlot[]) {
    for (const v of this.views) {
      this.io.unobserve(v.box);
      this.release(v);
    }
    this.near.clear();
    this.views = slots.map((slot) => {
      const box = document.createElement('div');
      box.className = slot.page ? 'cmp-slot' : 'cmp-slot is-empty';
      box.dataset.pair = String(slot.pair);
      const marks = document.createElement('div');
      marks.className = 'cmp-marks';
      if (!slot.page) {
        const note = document.createElement('p');
        note.className = 'cmp-slot-note';
        note.textContent = 'No matching page on this side.';
        box.append(note);
      }
      box.append(marks);
      return { slot, box, marks };
    });
    this.byPair = new Map(this.views.map((v) => [v.slot.pair, v]));
    this.inner.replaceChildren(...this.views.map((v) => v.box));
    this.layout();
    for (const v of this.views) this.io.observe(v.box);
  }

  /** px per PDF point (the viewer's zoom) */
  /** True if it changed (the caller lines the pane up with the viewer
   *  again) */
  setScale(scale: number): boolean {
    if (!(scale > 0) || Math.abs(scale - this.scale) < 0.001) return false;
    const anchor = this.anchor(0);
    this.scale = scale;
    this.layout();
    for (const v of this.near) this.drawSlot(v);
    if (anchor) this.alignTo(anchor.pair, anchor.fraction, 0);
    return true;
  }

  /** A pair's page height here (px; 0 if it has none) */
  slotHeight(pair: number): number {
    const v = this.byPair.get(pair);
    return v ? Math.round(v.slot.height * this.scale) : 0;
  }

  /** The viewer's gap between pages and its margins (px), so a page here
   *  sits level with its partner there */
  setSpacing(gap: number, padTop: number, padX: number) {
    const r = (n: number) => Math.max(0, Math.round(n * 100) / 100);
    if (
      Math.abs(r(gap) - this.gap) < 0.05 &&
      Math.abs(r(padTop) - this.padTop) < 0.5 &&
      Math.abs(r(padX) - this.padX) < 0.5
    )
      return;
    this.gap = r(gap);
    this.padTop = r(padTop);
    this.padX = r(padX);
    this.layout();
  }

  private layout() {
    this.inner.style.padding = `${this.padTop}px ${this.padX}px`;
    this.inner.style.gap = `${this.gap}px`;
    for (const v of this.views) {
      // (whole pixels, as the viewer sizes its pages)
      v.box.style.width = `${Math.round(v.slot.width * this.scale)}px`;
      v.box.style.height = `${Math.round(v.slot.height * this.scale)}px`;
      this.drawMarks(v);
    }
  }

  private drawSlot(v: SlotView) {
    if (!v.slot.page) return this.drawMarks(v);
    if (v.render && v.scale === this.scale) return;
    const old = v.render;
    const r = this.opts.draw(v.slot.page, this.scale);
    v.render = r;
    v.scale = this.scale;
    r.canvas.className = 'cmp-slot-canvas';
    // (fills its slot, so a page drawn at the old zoom fits until the new
    // one is ready)
    r.canvas.style.width = r.canvas.style.height = '100%';
    void r.done.then((ok) => {
      if (v.render !== r || !ok) return;
      old?.canvas.remove();
      old?.cancel();
      v.box.prepend(r.canvas);
    });
    if (!old) v.box.prepend(r.canvas);
    this.drawMarks(v);
  }

  private release(v: SlotView) {
    v.render?.cancel();
    v.render?.canvas.remove();
    v.render = undefined;
    v.scale = undefined;
  }

  private drawMarks(v: SlotView) {
    const s = this.scale;
    v.marks.replaceChildren(
      ...this.opts.marks(v.slot.pair).map((m) => {
        const d = document.createElement('div');
        d.className = `cmp-hl t-${m.type}${m.active ? ' is-active' : ''}`;
        d.style.left = `${m.x * s}px`;
        d.style.top = `${m.y * s}px`;
        d.style.width = `${m.width * s}px`;
        d.style.height = `${m.height * s}px`;
        d.style.background = m.background;
        d.title = m.title;
        d.addEventListener('click', m.onClick);
        return d;
      })
    );
  }

  /** The highlights drawn again (all, or one pair's) */
  refreshMarks(pair?: number) {
    if (pair === undefined) for (const v of this.views) this.drawMarks(v);
    else {
      const v = this.byPair.get(pair);
      if (v) this.drawMarks(v);
    }
  }

  /** Pairs whose slot is on screen now */
  visiblePairs(): number[] {
    const r = this.scroller.getBoundingClientRect();
    return this.views
      .filter((v) => {
        const b = v.box.getBoundingClientRect();
        return b.bottom > r.top && b.top < r.bottom;
      })
      .map((v) => v.slot.pair);
  }

  /** The slot at `offset` px below the top, and how far down it that is */
  anchor(offset = 40): { pair: number; fraction: number } | null {
    if (!this.views.length) return null;
    const y = this.scroller.scrollTop + offset;
    let best = this.views[0];
    for (const v of this.views) {
      if (v.box.offsetTop <= y) best = v;
      else break;
    }
    const h = best.box.offsetHeight || 1;
    return {
      pair: best.slot.pair,
      fraction: Math.min(1, Math.max(0, (y - best.box.offsetTop) / h)),
    };
  }

  /** Scrolls so that `fraction` down the pair's slot is `offset` px below
   *  the top (the viewer's scroll, mirrored) */
  alignTo(pair: number, fraction: number, offset: number) {
    const v = this.byPair.get(pair);
    if (!v) return;
    this.quiet();
    this.scroller.scrollTop =
      v.box.offsetTop + fraction * v.box.offsetHeight - offset;
  }

  /** Brings a rect (PDF points on the pair's page as shown) into view, 40
   *  px below the top, as BentoPDF scrolls to a change */
  scrollToRect(
    pair: number,
    rect: { x: number; y: number } | null,
    smooth = true
  ) {
    const v = this.byPair.get(pair);
    if (!v) return;
    this.quiet(600);
    const top = v.box.offsetTop + (rect ? rect.y * this.scale : 0) - 40;
    const left = rect
      ? v.box.offsetLeft + rect.x * this.scale - this.scroller.clientWidth / 3
      : this.scroller.scrollLeft;
    this.scroller.scrollTo({
      top: Math.max(0, top),
      left: Math.max(0, left),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  scrollState(): { top: number; left: number } {
    return { top: this.scroller.scrollTop, left: this.scroller.scrollLeft };
  }

  restoreScroll(s: { top: number; left: number }) {
    this.quiet();
    this.scroller.scrollTop = s.top;
    this.scroller.scrollLeft = s.left;
  }

  private quiet(ms = 150) {
    this.quietUntil = performance.now() + ms;
  }

  destroy() {
    this.io.disconnect();
    for (const v of this.views) this.release(v);
    this.views = [];
    this.byPair.clear();
    this.near.clear();
    this.el.remove();
  }
}
