/**
 * Sharp from the first moment of a zoom.
 *
 * The viewer draws a page in tiles at the zoom it shows. Until a zoom is
 * done and its tiles are drawn (a tenth of a second or two), all it has is
 * the old tiles, stretched, which blurs a zoom in; zooming out, the parts of
 * the page that come into view have only the viewer's low-resolution
 * picture (a quarter of the screen's pixels or less). Acrobat draws ahead of
 * time; so does this, while the view stands still:
 *  - in: what's on the screen, drawn at IN times the zoom, kept hidden on
 *    top of the tiles; a zoom in shows it at once, so the page is drawn
 *    sharper than it's shown until the viewer's own tiles catch up (the
 *    'zoom drawn ahead' patch draws those ahead too as a zoom in goes on)
 *  - out: what's around the screen, under the tiles (above the viewer's
 *    low-resolution picture), so what a zoom out uncovers is already
 *    there: in two rings (OUT), the nearer one finer (a notch out shows it
 *    at about its own pixels), the farther one, which only a bigger zoom out
 *    uncovers (and shows smaller), coarser
 * Both are drawn in small pieces when the view has stood still for IDLE_MS,
 * and the pieces still to come are dropped as soon as anything moves, so
 * they never hold up the viewer's own drawing. Pages turned by a rotation
 * are left to the viewer.
 */

/** The zoom-in picture is drawn at this times the zoom */
export const IN = 1.6;
/** The zoom-out pictures: each reaches as far as a zoom out to 1/reach
 *  shows, drawn at `scale` times the zoom (the farther one first: it goes
 *  under the nearer one) */
export const OUT = [
  { reach: 2.5, scale: 0.4 },
  { reach: 1.5, scale: 0.87 },
];
/** How long the view must stand still first */
export const IDLE_MS = 300;
/** A piece is at most this many screen pixels a side */
export const PIECE = 1024;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderTask {
  wait(ok: (b: Blob) => void, failed: (e: unknown) => void): void;
  abort(reason?: unknown): void;
}

export interface ReserveHost {
  /** The viewer's shadow root (its pages live in it) */
  root(): ShadowRoot | null;
  /** The viewer's scroll area */
  area(): HTMLElement | null;
  /** The document shown: its id, the zoom (1 = 100%) and how far a zoom
   *  under way has stretched it, each page's size (PDF points) and whether
   *  any page is turned */
  state(): {
    docId: string;
    zoom: number;
    preview: number;
    pages: { width: number; height: number; turned: boolean }[];
  } | null;
  /** Draws part of a page (PDF points) at a zoom, at the screen's pixels */
  render(docId: string, page: number, rect: Rect, scale: number): RenderTask;
  /** The tiles of the pages on the screen: all drawn, and the lowest zoom
   *  they're drawn at (null: none) */
  tiles(): { ready: boolean; scale: number } | null;
}

/** Splits a rectangle (PDF points) into pieces of at most `piece` screen
 *  pixels a side at `px` pixels a point, overlapping by a pixel so no seam
 *  shows between them */
export function pieces(r: Rect, px: number, piece = PIECE): Rect[] {
  const out: Rect[] = [];
  const step = piece / px;
  const pad = 1 / px;
  for (let y = r.y; y < r.y + r.h - 1e-6; y += step)
    for (let x = r.x; x < r.x + r.w - 1e-6; x += step) {
      const x0 = Math.max(r.x, x - pad);
      const y0 = Math.max(r.y, y - pad);
      const x1 = Math.min(r.x + r.w, x + step + pad);
      const y1 = Math.min(r.y + r.h, y + step + pad);
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  return out;
}

/** Where a rectangle on the screen falls on a page (PDF points, clipped to
 *  the page), from the page's box on the screen; null if it misses */
export function onPage(
  screen: { left: number; top: number; right: number; bottom: number },
  page: { left: number; top: number; width: number; height: number },
  size: { width: number; height: number }
): Rect | null {
  const l = Math.max(screen.left, page.left);
  const t = Math.max(screen.top, page.top);
  const r = Math.min(screen.right, page.left + page.width);
  const b = Math.min(screen.bottom, page.top + page.height);
  if (r - l < 1 || b - t < 1) return null;
  const kx = size.width / page.width;
  const ky = size.height / page.height;
  return {
    x: (l - page.left) * kx,
    y: (t - page.top) * ky,
    w: (r - l) * kx,
    h: (b - t) * ky,
  };
}

interface Layer {
  el: HTMLElement;
  urls: string[];
}

interface Built {
  docId: string;
  /** The zoom it was drawn for */
  zoom: number;
  ins: Layer[];
  outs: Layer[];
  shown: boolean;
  /** Where the view was (scroll and size) */
  at: string;
}

export class ZoomReserve {
  private built: Built | null = null;
  private timer = 0;
  private tasks: RenderTask[] = [];
  /** Bumped by everything that moves the view: late pieces are dropped */
  private gen = 0;
  private offs: (() => void)[] = [];

  constructor(private host: ReserveHost) {}

  /** Starts watching `host` (the viewer's element) for zooms */
  install(el: HTMLElement): () => void {
    // A zoom in by wheel or pinch: the zoom-in picture, at once (before the
    // viewer's own handler, which starts the stretched preview)
    const wheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.deltaY < 0) this.zoomingIn();
      else if (e.ctrlKey || e.metaKey) this.moved();
    };
    el.addEventListener('wheel', wheel, { capture: true, passive: true });
    this.offs.push(() =>
      el.removeEventListener('wheel', wheel, { capture: true })
    );
    return () => this.destroy();
  }

  /** The view moved or changed (scroll, zoom, pages, tiles drawn) */
  moved() {
    this.check();
    this.later();
  }

  /** A zoom in starts (wheel, pinch, keys, buttons): shows the zoom-in
   *  picture if it's still sharper than the page will be shown */
  zoomingIn() {
    this.cancel();
    const b = this.built;
    const s = this.host.state();
    if (!b || !s || b.docId !== s.docId || b.shown) {
      this.later();
      return;
    }
    if (b.zoom * IN < s.zoom * s.preview * 1.05) {
      this.dropIns();
      this.later();
      return;
    }
    b.shown = true;
    for (const l of b.ins) if (l.el.isConnected) l.el.style.visibility = '';
    this.later();
  }

  /** The document's pages changed (an edit): what was drawn is dropped
   *  (under the tiles it would show the page as it was), and drawn again */
  reset() {
    this.cancel();
    this.drop();
    this.later();
  }

  destroy() {
    this.cancel();
    clearTimeout(this.timer);
    this.offs.forEach((off) => off());
    this.offs = [];
    this.drop();
  }

  /** The zoom-in picture goes once the tiles are as sharp as the page is
   *  shown (the zoom's own, or the ones drawn ahead of it) */
  private check() {
    const b = this.built;
    if (!b) return;
    const s = this.host.state();
    if (!s || s.docId !== b.docId) {
      this.drop();
      return;
    }
    if (!b.shown) {
      // (no longer sharper than the page, zoomed in some other way)
      if (b.zoom * IN < s.zoom * 1.05) this.dropIns();
      return;
    }
    const t = this.host.tiles();
    if (t?.ready && t.scale >= s.zoom * s.preview * 0.98) this.dropIns();
  }

  /** Draws the pictures once the view stands still */
  private later() {
    this.cancel();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.build(), IDLE_MS);
  }

  private cancel() {
    this.gen++;
    for (const t of this.tasks) t.abort('moved');
    this.tasks = [];
  }

  private build() {
    const s = this.host.state();
    const root = this.host.root();
    const area = this.host.area();
    if (!s || !root || !area) return;
    // Still zooming, or its tiles still coming: once they're drawn (moved()
    // is called again then)
    const t = this.host.tiles();
    if (s.preview !== 1 || !t?.ready) return;
    const b = this.built;
    // Already drawn for this view (nothing has moved since)
    if (
      b &&
      b.docId === s.docId &&
      b.zoom === s.zoom &&
      !b.shown &&
      b.ins.length &&
      b.at === this.where(area) &&
      [...b.ins, ...b.outs].every((l) => l.el.isConnected)
    )
      return;
    const gen = ++this.gen;
    const a = area.getBoundingClientRect();
    const view = {
      left: a.left + area.clientLeft,
      top: a.top + area.clientTop,
      right: a.left + area.clientLeft + area.clientWidth,
      bottom: a.top + area.clientTop + area.clientHeight,
    };
    const cx = (view.left + view.right) / 2;
    const cy = (view.top + view.bottom) / 2;
    const around = (reach: number) => ({
      left: cx - ((view.right - view.left) * reach) / 2,
      right: cx + ((view.right - view.left) * reach) / 2,
      top: cy - ((view.bottom - view.top) * reach) / 2,
      bottom: cy + ((view.bottom - view.top) * reach) / 2,
    });
    const jobs: {
      kind: 'in' | 'out';
      page: number;
      el: HTMLElement;
      rect: Rect;
      scale: number;
    }[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(
      `[data-page-index][data-document-id="${CSS.escape(s.docId)}"]`
    )) {
      const page = Number(el.dataset.pageIndex);
      const size = s.pages[page];
      if (!size || size.turned) continue;
      const r = el.getBoundingClientRect();
      const box = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
      const inRect = onPage(view, box, size);
      if (inRect)
        jobs.push({ kind: 'in', page, el, rect: inRect, scale: s.zoom * IN });
      for (const ring of OUT) {
        const outRect = onPage(around(ring.reach), box, size);
        if (outRect)
          jobs.push({
            kind: 'out',
            page,
            el,
            rect: outRect,
            scale: s.zoom * ring.scale,
          });
      }
    }
    if (!jobs.length) return;
    const next: Built = {
      docId: s.docId,
      zoom: s.zoom,
      ins: [],
      outs: [],
      shown: false,
      at: this.where(area),
    };
    const px = devicePixelRatio || 1;
    // The zoom-in pictures first (pieces are drawn in turn, one at a time)
    const order = [
      ...jobs.filter((j) => j.kind === 'in'),
      ...jobs.filter((j) => j.kind === 'out'),
    ];
    const run = async () => {
      for (const job of order) {
        const layer: Layer = {
          el: document.createElement('div'),
          urls: [],
        };
        layer.el.className = `pw-zr-${job.kind}`;
        layer.el.setAttribute('aria-hidden', 'true');
        Object.assign(layer.el.style, {
          position: 'absolute',
          inset: '0',
          pointerEvents: 'none',
          overflow: 'hidden',
          visibility: job.kind === 'in' ? 'hidden' : '',
        });
        const size = s.pages[job.page];
        for (const piece of pieces(job.rect, job.scale * px)) {
          const blob = await this.draw(s.docId, job.page, piece, job.scale);
          if (gen !== this.gen || !blob) {
            layer.urls.forEach((u) => URL.revokeObjectURL(u));
            next.ins.concat(next.outs).forEach(free);
            return;
          }
          const url = URL.createObjectURL(blob);
          layer.urls.push(url);
          const img = document.createElement('img');
          img.src = url;
          img.alt = '';
          img.draggable = false;
          Object.assign(img.style, {
            position: 'absolute',
            left: `${(piece.x / size.width) * 100}%`,
            top: `${(piece.y / size.height) * 100}%`,
            width: `${(piece.w / size.width) * 100}%`,
            height: `${(piece.h / size.height) * 100}%`,
            maxWidth: 'none',
          });
          await img.decode().catch(() => {});
          // (decoded: the picture is kept without its file)
          URL.revokeObjectURL(url);
          layer.urls = layer.urls.filter((u) => u !== url);
          if (gen !== this.gen) {
            layer.urls.forEach((u) => URL.revokeObjectURL(u));
            next.ins.concat(next.outs).forEach(free);
            return;
          }
          layer.el.append(img);
        }
        (job.kind === 'in' ? next.ins : next.outs).push(layer);
        layer.el.dataset.page = String(job.page);
        (layer.el as HTMLElement & { pwPage?: HTMLElement }).pwPage = job.el;
      }
      // All drawn, nothing moved: in place of the last ones
      this.drop();
      for (const l of [...next.ins, ...next.outs]) {
        const page = (l.el as HTMLElement & { pwPage?: HTMLElement }).pwPage;
        if (!page?.isConnected) continue;
        place(page, l.el, l.el.className === 'pw-zr-in' ? 'above' : 'below');
      }
      this.built = next;
    };
    void run();
  }

  private where(area: HTMLElement) {
    return `${area.scrollLeft},${area.scrollTop},${area.clientWidth},${area.clientHeight}`;
  }

  private draw(
    docId: string,
    page: number,
    rect: Rect,
    scale: number
  ): Promise<Blob | null> {
    return new Promise((resolve) => {
      let task: RenderTask;
      try {
        task = this.host.render(docId, page, rect, scale);
      } catch {
        resolve(null);
        return;
      }
      this.tasks.push(task);
      task.wait(
        (b) => {
          this.tasks = this.tasks.filter((t) => t !== task);
          resolve(b instanceof Blob ? b : null);
        },
        () => {
          this.tasks = this.tasks.filter((t) => t !== task);
          resolve(null);
        }
      );
    });
  }

  private dropIns() {
    const b = this.built;
    if (!b) return;
    b.ins.forEach(free);
    b.ins = [];
    b.shown = false;
  }

  private drop() {
    const b = this.built;
    this.built = null;
    if (!b) return;
    b.ins.forEach(free);
    b.outs.forEach(free);
  }
}

function free(l: Layer) {
  l.el.remove();
  l.urls.forEach((u) => URL.revokeObjectURL(u));
  l.urls = [];
}

/** Puts a picture in a page: 'below' the tiles (above the low-resolution
 *  picture under them) or 'above' them (under the comments and fields) */
function place(page: HTMLElement, el: HTMLElement, where: 'above' | 'below') {
  // The page holds the low-resolution picture (an img), then the tiles' box
  // (the viewer's first div; Paperwing's own layers have a pw- class)
  const tiles = [...page.children].find(
    (c) => c.tagName === 'DIV' && !/(^|\s)pw-/.test(c.className)
  );
  if (!tiles) return;
  page.insertBefore(el, where === 'below' ? tiles : tiles.nextSibling);
}
