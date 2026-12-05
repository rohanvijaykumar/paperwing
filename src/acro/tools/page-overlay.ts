/**
 * Drawing on the document's pages, in Paperwing's viewer, for tools used on
 * the page (review/tool-audit/RULES.md "On page"): form fields being
 * prepared, a signature being placed, the crop box, a watermark's live
 * preview. As the form layer does (form-layer.ts), a layer is laid over
 * each page shown, and follows the pages as they scroll, zoom and come and
 * go.
 *
 * Each layer covers its page, unrotated, so what's on it is placed in PDF
 * points from the page's top left, times `scale` (px per point). A tool
 * draws a page's layer in `draw`, called again whenever the page is shown
 * again or resized, and on refresh().
 *
 * The layer lets the page be used as usual (it takes no pointer events)
 * except on what a tool draws with the class `po-hit`, and everywhere while
 * capture is on (a tool placing something by clicking or dragging).
 */
import type { Viewer } from '../viewer';
import { findPages } from '../form-layer';

export interface OverlayPage {
  /** 0-based */
  index: number;
  layer: HTMLElement;
  /** The page's size in PDF points, unrotated */
  width: number;
  height: number;
  /** px per PDF point (the zoom) */
  scale: number;
}

export interface OverlayOptions {
  /** A class for its layers (several tools can draw at once) */
  className: string;
  /** Styles for what it draws: the pages are in the viewer's shadow root,
   *  where the app's styles don't reach (tokens do: var(--accent)…) */
  css?: string;
  /** Above the form layer's fields (default) or under them */
  z?: number;
  draw(page: OverlayPage): void;
}

const BASE_CSS = `
.po-layer { position: absolute; inset: 0; z-index: 3; pointer-events: none;
  overflow: visible; }
.po-layer.is-capture { pointer-events: auto; cursor: crosshair; }
.po-layer .po-hit { pointer-events: auto; }
`;

export class PageOverlay {
  private layers = new Map<
    number,
    { box: HTMLElement; layer: HTMLElement; page: OverlayPage }
  >();
  private observer?: MutationObserver;
  private resize = new ResizeObserver((entries) => {
    for (const e of entries)
      for (const l of this.layers.values())
        if (l.box === e.target) this.drawLayer(l);
  });
  private frame = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private capture = false;
  private unsubMoved: () => void;
  private destroyed = false;

  constructor(
    private viewer: Viewer,
    readonly tabId: string,
    private opts: OverlayOptions
  ) {
    this.unsubMoved = viewer.onPagesMoved((id) => {
      if (id === tabId) this.schedule();
    });
    this.schedule();
  }

  /** Every page's layer drawn again (what the tool shows changed) */
  refresh(): void {
    for (const l of this.layers.values()) this.drawLayer(l);
    this.schedule();
  }

  /** The page shown: draw only it again */
  refreshPage(index: number): void {
    const l = this.layers.get(index);
    if (l) this.drawLayer(l);
  }

  /** The layers of the pages shown now */
  pages(): OverlayPage[] {
    return [...this.layers.values()].map((l) => l.page);
  }

  /** Clicks and drags anywhere on the pages go to the tool (placing) */
  setCapture(on: boolean): void {
    this.capture = on;
    for (const l of this.layers.values())
      l.layer.classList.toggle('is-capture', on);
  }

  /** A point on the screen, as a page and PDF points on it (null: not on
   *  a page shown) */
  pointAt(
    clientX: number,
    clientY: number
  ): { index: number; x: number; y: number } | null {
    for (const l of this.layers.values()) {
      const r = l.layer.getBoundingClientRect();
      if (
        clientX >= r.left &&
        clientX <= r.right &&
        clientY >= r.top &&
        clientY <= r.bottom
      )
        return {
          index: l.page.index,
          x: (clientX - r.left) / l.page.scale,
          y: (clientY - r.top) / l.page.scale,
        };
    }
    return null;
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubMoved();
    this.observer?.disconnect();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    for (const l of this.layers.values()) l.layer.remove();
    this.layers.clear();
  }

  private schedule() {
    if (this.frame || this.destroyed) return;
    const run = () => {
      if (!this.frame) return;
      cancelAnimationFrame(this.frame);
      clearTimeout(this.timer);
      this.frame = 0;
      this.reconcile();
    };
    this.frame = requestAnimationFrame(run);
    this.timer = setTimeout(run, 100);
  }

  private ensureObserver(root: ShadowRoot) {
    if (this.observer) return;
    const cls = this.opts.className;
    this.observer = new MutationObserver((records) => {
      if (
        records.every((r) =>
          [...r.addedNodes, ...r.removedNodes, r.target].every(
            (n) => n instanceof Element && !!n.closest(`.${cls}`)
          )
        )
      )
        return;
      this.schedule();
    });
    this.observer.observe(root, { childList: true, subtree: true });
    if (!root.getElementById('po-style')) {
      const style = document.createElement('style');
      style.id = 'po-style';
      style.textContent = BASE_CSS;
      root.append(style);
    }
    const id = `po-style-${cls}`;
    if (this.opts.css && !root.getElementById(id)) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = this.opts.css;
      root.append(style);
    }
  }

  private reconcile() {
    const root = this.viewer.shadow();
    if (!root || this.destroyed) return;
    if (!this.viewer.isShowing(this.tabId)) {
      for (const l of this.layers.values()) l.layer.remove();
      this.layers.clear();
      return;
    }
    this.ensureObserver(root);
    const layout = this.viewer.pageLayout(this.tabId);
    if (!layout) return;
    const sizes = this.viewer.pageSizes(this.tabId);
    const shown = new Set<number>();
    for (const { page: box, index } of findPages(root, layout)) {
      shown.add(index);
      const had = this.layers.get(index);
      if (had && had.box === box && had.layer.isConnected) continue;
      had?.layer.remove();
      if (had) this.resize.unobserve(had.box);
      const size = sizes[index] ?? { width: 612, height: 792 };
      const layer = document.createElement('div');
      layer.className = `po-layer ${this.opts.className}`;
      layer.classList.toggle('is-capture', this.capture);
      if (this.opts.z !== undefined) layer.style.zIndex = String(this.opts.z);
      layer.dataset.page = String(index);
      // The viewer selects text and annotations on pointer down: not on
      // what a tool draws
      for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick'])
        layer.addEventListener(type, (e) => {
          const t = e.target as Element;
          if (this.capture || t.closest?.('.po-hit')) e.stopPropagation();
        });
      box.append(layer);
      const l = {
        box,
        layer,
        page: {
          index,
          layer,
          width: size.width,
          height: size.height,
          scale: 1,
        },
      };
      this.layers.set(index, l);
      this.resize.observe(box);
      this.drawLayer(l);
    }
    for (const [index, l] of this.layers)
      if (!shown.has(index)) {
        this.resize.unobserve(l.box);
        l.layer.remove();
        this.layers.delete(index);
      }
  }

  private drawLayer(l: { box: HTMLElement; page: OverlayPage }) {
    const w = l.box.clientWidth || parseFloat(l.box.style.width) || 0;
    l.page.scale = w && l.page.width ? w / l.page.width : 1;
    this.opts.draw(l.page);
  }
}
