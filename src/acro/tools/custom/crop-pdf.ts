/**
 * Crop PDF (BentoPDF `crop-pdf`: pages/crop-pdf.html,
 * logic/crop-pdf-page.ts), drawn by Paperwing. It takes the place of the
 * spec (specs/crop-pdf.ts), whose two options it keeps.
 *
 * BentoPDF showed one page at a time as an image with a Cropper.js box on
 * it (80% of the page to start with). Here the box is on the document's
 * own pages (page-overlay.ts):
 * - The page shown starts with a box (80%, centred, as BentoPDF's); on any
 *   page, dragging draws a new one. Drag the box to move it, its handles to
 *   resize it; arrow keys move it (Shift: further), Delete clears it.
 * - Each page keeps its own box. "Use this box on all pages" shows one box
 *   on every page (the page shown's), and edits it on any of them.
 * - Crop sets the pages' crop box (pdf-lib, as BentoPDF), relative to the
 *   one they had: one Undo step (host.apply). "Flatten crop" then draws
 *   each cropped page as an image, cutting away what's outside (BentoPDF's
 *   destructive crop, which encoded a JPEG and embedded it as a PNG: here
 *   it's embedded as the JPEG it is).
 *
 * Boxes are kept as fractions of the page as the layer shows it (its top
 * left, unturned), so zoom doesn't change them.
 */
import './crop-pdf.css';
import { PDFDocument } from 'pdf-lib';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { loadPdfjs } from '../../thumbnails';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import BASE from '../specs/crop-pdf';

const ID = 'crop-pdf';

/** Fractions of the page, from its top left */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SPEC = defineTool({
  ...BASE,
  groups: BASE.groups.map((g) => ({
    ...g,
    fields: g.fields.filter((f) => f.key !== 'how'),
  })),
});

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** The smallest box, in PDF points */
const MIN_PT = 12;
const START: Box = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof HANDLES)[number];

const OVERLAY_CSS = `
.crop-layer.is-capture { cursor: crosshair; }
.crop-layer .crop-clip { position: absolute; inset: 0; overflow: hidden;
  pointer-events: none; }
.crop-layer .crop-box { position: absolute; box-sizing: border-box;
  border: 2px solid var(--accent); cursor: move; outline: none;
  box-shadow: 0 0 0 100000px color-mix(in srgb, #000 42%, transparent);
  pointer-events: auto; touch-action: none; }
.crop-layer .crop-box:focus-visible { outline: 3px solid var(--accent);
  outline-offset: 3px; }
.crop-layer .crop-box.is-shared { border-style: dashed; }
.crop-layer .crop-grid { position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(to right, transparent calc(33.33% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(33.33% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(66.66% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)),
    linear-gradient(to bottom, transparent calc(33.33% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(33.33% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(66.66% - 0.5px), color-mix(in srgb, #fff 55%, transparent) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)); }
.crop-layer .crop-h { position: absolute; width: 12px; height: 12px;
  margin: -7px 0 0 -7px; box-sizing: border-box; border-radius: 2px;
  background: #fff; border: 2px solid var(--accent);
  pointer-events: auto; touch-action: none; }
.crop-layer .crop-h::after { content: ''; position: absolute; inset: -8px; }
.crop-layer .crop-h[data-h="nw"] { left: 0; top: 0; cursor: nwse-resize; }
.crop-layer .crop-h[data-h="n"] { left: 50%; top: 0; cursor: ns-resize; }
.crop-layer .crop-h[data-h="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
.crop-layer .crop-h[data-h="e"] { left: 100%; top: 50%; cursor: ew-resize; }
.crop-layer .crop-h[data-h="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
.crop-layer .crop-h[data-h="s"] { left: 50%; top: 100%; cursor: ns-resize; }
.crop-layer .crop-h[data-h="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
.crop-layer .crop-h[data-h="w"] { left: 0; top: 50%; cursor: ew-resize; }
.crop-layer .crop-size { position: absolute; left: 50%; top: 50%;
  transform: translate(-50%, -50%) rotate(var(--crop-turn, 0deg));
  box-sizing: border-box;
  padding: 2px 8px; border-radius: 10px; pointer-events: none;
  background: var(--accent); color: var(--on-accent);
  font: 600 11px/1.4 var(--font, system-ui, sans-serif);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;

/** How the page is turned on screen (the viewer's rotation), in degrees */
function screenTurn(layer: HTMLElement): number {
  let m = new DOMMatrix();
  let n: Node | null = layer;
  while (n instanceof Element) {
    const t = getComputedStyle(n).transform;
    if (t && t !== 'none') m = new DOMMatrix(t).multiply(m);
    n = n.parentNode;
  }
  const deg = (Math.atan2(m.b, m.a) * 180) / Math.PI;
  return (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
}

/** A point on the screen as fractions of the layer (unturned) */
function toFrac(page: OverlayPage, clientX: number, clientY: number) {
  const r = page.layer.getBoundingClientRect();
  const dx = clientX - (r.left + r.width / 2);
  const dy = clientY - (r.top + r.height / 2);
  const a = (screenTurn(page.layer) * Math.PI) / 180;
  const w = page.width * page.scale;
  const h = page.height * page.scale;
  return {
    x: (dx * Math.cos(a) + dy * Math.sin(a)) / w + 0.5,
    y: (-dx * Math.sin(a) + dy * Math.cos(a)) / h + 0.5,
  };
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** A box in the layer's frame as one in the page's unrotated frame (top
 *  left fractions), for a page turned `turn` degrees clockwise */
function unturn(b: Box, turn: number): Box {
  switch (turn) {
    case 90:
      return { x: b.y, y: 1 - b.x - b.w, w: b.h, h: b.w };
    case 180:
      return { x: 1 - b.x - b.w, y: 1 - b.y - b.h, w: b.w, h: b.h };
    case 270:
      return { x: 1 - b.y - b.h, y: b.x, w: b.h, h: b.w };
    default:
      return b;
  }
}

/** Sets the crop boxes (relative to the ones the pages have). `shown`: each
 *  page's size as the viewer shows it, to tell whether its frame includes
 *  the page's own rotation */
export async function cropPages(
  bytes: ArrayBuffer,
  boxes: Map<number, Box>,
  shown: { width: number; height: number }[]
): Promise<PDFDocument> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  for (const [i, box] of boxes) {
    const page = pages[i];
    if (!page) continue;
    const cb = page.getCropBox();
    const rot = (((page.getRotation().angle % 360) + 360) % 360) as number;
    const s = shown[i];
    // The viewer draws pages unturned and turns them on screen, so the
    // box is in the page's own frame. (Were its size the page's swapped,
    // its frame would be the turned page.)
    const turned =
      (rot === 90 || rot === 270) &&
      !!s &&
      Math.abs(s.width - cb.height) < 1 &&
      Math.abs(s.height - cb.width) < 1 &&
      Math.abs(cb.width - cb.height) >= 1;
    const b = turned ? unturn(box, rot) : box;
    page.setCropBox(
      cb.x + b.x * cb.width,
      cb.y + (1 - b.y - b.h) * cb.height,
      b.w * cb.width,
      b.h * cb.height
    );
  }
  return doc;
}

/** Draws these pages as images of what's inside their crop box (Flatten
 *  crop), replacing them */
async function flattenPages(
  doc: PDFDocument,
  indexes: number[],
  progress: (done: number) => void
): Promise<void> {
  const cropped = await doc.save();
  const { lib, worker } = await loadPdfjs();
  const src = await lib.getDocument({
    data: cropped,
    worker,
    wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
    isEvalSupported: false,
  }).promise;
  try {
    const SCALE = 2.5;
    let done = 0;
    for (const i of indexes) {
      const p = await src.getPage(i + 1);
      const viewport = p.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No canvas');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await p.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob | null>((r) =>
        canvas.toBlob(r, 'image/jpeg', 0.92)
      );
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("Couldn't draw the page");
      const img = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const w = viewport.width / SCALE;
      const h = viewport.height / SCALE;
      const page = doc.insertPage(i, [w, h]);
      page.drawImage(img, { x: 0, y: 0, width: w, height: h });
      doc.removePage(i + 1);
      progress(++done);
    }
  } finally {
    void src.destroy();
  }
}

class CropSession {
  readonly leftEl = el('div', { class: 'crop-left' });
  private readonly panel: ToolPanel;
  private readonly section: HTMLElement;
  private readonly status: HTMLElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly overlay: PageOverlay;
  /** Each page's box (0-based) */
  private boxes = new Map<number, Box>();
  /** The one box on every page ("Use this box on all pages") */
  private shared: Box | null = null;
  private allPages = false;
  private flatten = false;
  private last: Box | null = null;
  private drag: {
    page: OverlayPage;
    mode: 'new' | 'move' | Handle;
    from: { x: number; y: number };
    start: Box;
    pointer: number;
  } | null = null;
  private busy = false;
  private disposed = false;
  private offs: (() => void)[] = [];

  constructor(private readonly host: CustomToolHost) {
    this.status = el('p', {
      class: 'tp-note crop-status',
      role: 'status',
      'aria-live': 'polite',
    });
    this.clearBtn = el(
      'button',
      { type: 'button', class: 'pill-btn crop-clear' },
      icon('close', 14),
      'Clear box'
    );
    this.clearBtn.addEventListener('click', () => this.clearCurrent());
    this.section = el(
      'section',
      { class: 'tp-group crop' },
      el(
        'p',
        { class: 'tp-hint crop-how' },
        'Drag on a page to draw the crop box. Drag the box to move it and its handles to resize it.'
      ),
      this.status,
      el('div', { class: 'tp-field' }, this.clearBtn)
    );

    this.panel = toolPanel(
      SPEC,
      {
        popover: (anchor, content) => void host.popover(anchor, content),
        docName: () => host.docName(),
        onChange: (v) => this.optionsChanged(v),
      },
      () => void this.crop()
    );
    this.optionsChanged(this.panel.values());
    this.leftEl.append(this.panel.el);
    this.inject();
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset')) return;
      queueMicrotask(() => {
        this.inject();
        this.sync();
      });
    });

    // The page shown starts with a box (BentoPDF's 80%)
    const cur = host.currentPage() - 1;
    if (cur >= 0 && cur < host.pageCount()) this.boxes.set(cur, { ...START });

    this.overlay = new PageOverlay(host.viewer, host.tabId, {
      className: 'crop-layer',
      css: OVERLAY_CSS,
      draw: (page) => this.drawPage(page),
    });
    this.overlay.setCapture(true);

    this.offs.push(
      host.onDocChanged(() => {
        if (this.busy) return;
        this.boxes.clear();
        this.shared = null;
        this.overlay.refresh();
        this.sync();
      }),
      host.onPage(() => this.sync())
    );
    this.sync();
  }

  /** The box section sits above the options (drawn again by Reset) */
  private inject() {
    const body = this.panel.el.querySelector('.tp-body');
    const first = body?.querySelector(':scope > .tp-group');
    if (first && first.previousElementSibling !== this.section)
      first.before(this.section);
  }

  private optionsChanged(v: Values) {
    const all = !!v.allPages;
    this.flatten = !!v.flatten;
    if (all !== this.allPages) {
      this.allPages = all;
      if (all)
        this.shared = this.boxOf(this.host.currentPage() - 1) ??
          this.last ?? { ...START };
      else if (this.shared) {
        // (the box shown everywhere stays on the page shown)
        this.boxes.set(this.host.currentPage() - 1, this.shared);
        this.shared = null;
      }
      this.overlay?.refresh();
    }
    queueMicrotask(() => this.sync());
  }

  private boxOf(i: number): Box | null {
    return this.allPages ? this.shared : (this.boxes.get(i) ?? null);
  }

  private setBox(i: number, b: Box | null) {
    if (this.allPages) this.shared = b;
    else if (b) this.boxes.set(i, b);
    else this.boxes.delete(i);
    if (b) this.last = b;
  }

  private clearCurrent() {
    const i = this.host.currentPage() - 1;
    this.setBox(i, null);
    if (this.allPages) {
      // (unticking keeps nothing: drawing again starts a new box)
      this.overlay.refresh();
    } else this.overlay.refreshPage(i);
    this.sync();
  }

  /* Drawing ----------------------------------------------------------- */

  private drawPage(page: OverlayPage) {
    const { layer } = page;
    if (!layer.dataset.cropWired) {
      layer.dataset.cropWired = '1';
      layer.addEventListener('pointerdown', (e) => this.down(e, page));
      layer.addEventListener('pointermove', (e) => this.move(e));
      layer.addEventListener('pointerup', (e) => this.up(e));
      layer.addEventListener('pointercancel', (e) => this.up(e));
      layer.addEventListener('lostpointercapture', (e) => this.up(e));
    }
    layer.replaceChildren();
    const b = this.boxOf(page.index);
    if (!b) return;
    const box = el('div', {
      class: `po-hit crop-box${this.allPages ? ' is-shared' : ''}`,
      tabindex: '0',
      role: 'group',
      'aria-label': `Crop box on page ${page.index + 1}. Arrow keys move it; Shift moves it further; Delete clears it`,
    });
    box.append(el('div', { class: 'crop-grid' }));
    for (const h of HANDLES)
      box.append(el('span', { class: 'po-hit crop-h', 'data-h': h }));
    box.append(el('span', { class: 'crop-size' }));
    box.addEventListener('keydown', (e) => this.key(e, page));
    layer.append(el('div', { class: 'crop-clip' }, box));
    this.place(page);
  }

  /** Puts the page's box where it is now (while dragging, without drawing
   *  the layer again) */
  private place(page: OverlayPage) {
    const box = page.layer.querySelector<HTMLElement>('.crop-box');
    const b = this.boxOf(page.index);
    if (!box || !b) return;
    box.style.left = `${b.x * 100}%`;
    box.style.top = `${b.y * 100}%`;
    box.style.width = `${b.w * 100}%`;
    box.style.height = `${b.h * 100}%`;
    const size = box.querySelector('.crop-size');
    if (size instanceof HTMLElement) {
      // (as it reads on screen: a turned page's width is its height)
      const turn = screenTurn(page.layer);
      const mm = (pt: number) => Math.round((pt * 25.4) / 72);
      const w = mm(b.w * page.width);
      const h = mm(b.h * page.height);
      const side = turn === 90 || turn === 270;
      size.textContent = `${side ? h : w} × ${side ? w : h} mm`;
      size.style.setProperty('--crop-turn', `${-turn}deg`);
      size.hidden =
        b.w * page.width * page.scale < 90 ||
        b.h * page.height * page.scale < 28;
    }
  }

  private down(e: PointerEvent, page: OverlayPage) {
    if (e.button !== 0 || this.busy) return;
    const t = e.target as Element;
    const handle = t.closest?.('.crop-h') as HTMLElement | null;
    const onBox = t.closest?.('.crop-box');
    const at = toFrac(page, e.clientX, e.clientY);
    if (at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1) return;
    const b = this.boxOf(page.index);
    const mode: 'new' | 'move' | Handle = handle
      ? (handle.dataset.h as Handle)
      : onBox && b
        ? 'move'
        : 'new';
    e.preventDefault();
    e.stopPropagation();
    page.layer.setPointerCapture(e.pointerId);
    const start =
      mode === 'new' ? { x: at.x, y: at.y, w: 0, h: 0 } : { ...(b as Box) };
    this.drag = { page, mode, from: at, start, pointer: e.pointerId };
    if (this.host.currentPage() !== page.index + 1)
      this.host.goToPage(page.index + 1);
    if (mode === 'new') {
      // (a click alone doesn't clear the box: only a drag draws a new one)
      this.drag.start = { ...start };
    } else
      (page.layer.querySelector('.crop-box') as HTMLElement)?.focus({
        preventScroll: true,
      });
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const { page } = d;
    const at = toFrac(page, e.clientX, e.clientY);
    const minX = MIN_PT / page.width;
    const minY = MIN_PT / page.height;
    const s = d.start;
    let b: Box;
    if (d.mode === 'new') {
      const x0 = clamp(d.from.x, 0, 1);
      const y0 = clamp(d.from.y, 0, 1);
      const x1 = clamp(at.x, 0, 1);
      const y1 = clamp(at.y, 0, 1);
      // (a small slip isn't a drag)
      if (
        Math.abs(x1 - x0) * page.width * page.scale < 4 &&
        Math.abs(y1 - y0) * page.height * page.scale < 4
      )
        return;
      b = {
        x: Math.min(x0, x1),
        y: Math.min(y0, y1),
        w: Math.max(Math.abs(x1 - x0), minX),
        h: Math.max(Math.abs(y1 - y0), minY),
      };
      b.x = Math.min(b.x, 1 - b.w);
      b.y = Math.min(b.y, 1 - b.h);
    } else if (d.mode === 'move') {
      b = {
        ...s,
        x: clamp(s.x + at.x - d.from.x, 0, 1 - s.w),
        y: clamp(s.y + at.y - d.from.y, 0, 1 - s.h),
      };
    } else {
      let l = s.x,
        t = s.y,
        r = s.x + s.w,
        btm = s.y + s.h;
      const h = d.mode;
      if (h.includes('w')) l = clamp(at.x, 0, r - minX);
      if (h.includes('e')) r = clamp(at.x, l + minX, 1);
      if (h.includes('n')) t = clamp(at.y, 0, btm - minY);
      if (h.includes('s')) btm = clamp(at.y, t + minY, 1);
      b = { x: l, y: t, w: r - l, h: btm - t };
    }
    const had = !!this.boxOf(page.index);
    this.setBox(page.index, b);
    if (!had) {
      if (this.allPages) this.overlay.refresh();
      else this.overlay.refreshPage(page.index);
    } else if (this.allPages)
      for (const p of this.overlay.pages()) this.place(p);
    else this.place(page);
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = null;
    if (d.page.layer.hasPointerCapture(e.pointerId))
      d.page.layer.releasePointerCapture(e.pointerId);
    this.sync();
  }

  private key(e: KeyboardEvent, page: OverlayPage) {
    const b = this.boxOf(page.index);
    if (!b) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      this.setBox(page.index, null);
      if (this.allPages) this.overlay.refresh();
      else this.overlay.refreshPage(page.index);
      this.sync();
      return;
    }
    const step = e.shiftKey ? 10 : 1;
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0;
    const dy = { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0;
    if (!dx && !dy) return;
    e.preventDefault();
    e.stopPropagation();
    const n = {
      ...b,
      x: clamp(b.x + (dx * step) / page.width, 0, 1 - b.w),
      y: clamp(b.y + (dy * step) / page.height, 0, 1 - b.h),
    };
    this.setBox(page.index, n);
    if (this.allPages) for (const p of this.overlay.pages()) this.place(p);
    else this.place(page);
  }

  /* Cropping ---------------------------------------------------------- */

  /** The boxes cropped, by page */
  private plan(): Map<number, Box> {
    const out = new Map<number, Box>();
    if (this.allPages) {
      if (this.shared)
        for (let i = 0; i < this.host.pageCount(); i++) out.set(i, this.shared);
    } else
      for (const [i, b] of this.boxes)
        if (i < this.host.pageCount()) out.set(i, b);
    return out;
  }

  private sync() {
    if (this.disposed) return;
    const n = this.plan().size;
    const cur = this.host.currentPage() - 1;
    const has = !!this.boxOf(cur);
    this.clearBtn.disabled = !has || this.busy;
    if (this.allPages)
      this.status.textContent = this.shared
        ? 'The same box crops every page.'
        : 'No box yet: drag on a page to draw one.';
    else if (!n)
      this.status.textContent = 'No box yet: drag on a page to draw one.';
    else {
      const pages = [...this.plan().keys()].sort((a, b) => a - b);
      const list =
        pages
          .slice(0, 8)
          .map((p) => p + 1)
          .join(', ') + (pages.length > 8 ? '…' : '');
      this.status.textContent = `${plural(n, 'page')} with a box: ${list}. Pages without one aren't cropped.`;
    }
    const run = this.panel.el.querySelector<HTMLButtonElement>('.tp-run');
    if (!run || run.classList.contains('is-busy')) return;
    run.disabled = !n;
    run.title = n ? '' : 'Draw a box on a page first';
    const label = run.querySelector('.tp-run-label');
    if (label)
      label.textContent = !n
        ? 'Crop'
        : this.allPages
          ? 'Crop all pages'
          : `Crop ${plural(n, 'page')}`;
  }

  private async crop() {
    if (this.busy || this.disposed) return;
    const plan = this.plan();
    if (!plan.size) return;
    const flatten = this.flatten;
    const n = plan.size;
    const shown = this.host.pageSizes();
    this.busy = true;
    this.clearBtn.disabled = true;
    this.overlay.setCapture(false);
    this.panel.busy(
      flatten ? 'Flattening…' : 'Cropping…',
      flatten ? 0 : undefined
    );
    try {
      const ok = await this.host.apply(
        async (bytes) => {
          const doc = await cropPages(bytes, plan, shown);
          if (flatten)
            await flattenPages(
              doc,
              [...plan.keys()].sort((a, b) => a - b),
              (done) => {
                if (!this.disposed)
                  this.panel.busy('Flattening…', (done / n) * 100);
              }
            );
          const out = await doc.save();
          return out.buffer.slice(
            out.byteOffset,
            out.byteOffset + out.byteLength
          ) as ArrayBuffer;
        },
        `Cropped ${plural(n, 'page')}`,
        "Couldn't crop the pages",
        this.host.currentPage()
      );
      if (ok && !this.disposed) {
        this.boxes.clear();
        this.shared = null;
        this.overlay.refresh();
      }
    } finally {
      this.busy = false;
      if (!this.disposed) {
        this.overlay.setCapture(true);
        this.panel.idle();
        this.sync();
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    this.overlay.destroy();
  }
}

const tool: CustomTool = {
  id: ID,
  mount(host): MountedTool {
    const s = new CropSession(host);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
