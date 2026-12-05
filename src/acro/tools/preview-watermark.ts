/**
 * Add watermark's live preview (PLACEMENT "Add watermark": live preview on
 * every page in Pages; drag the box to move it (Single); corner handles
 * resize it, writing Font size or Scale; the tile pattern in Tiled; "Drag
 * to move" as the box's tooltip).
 *
 * Drawn as the engine draws it (js/utils/pdf-operations.ts):
 * - addTextWatermark (:278) doesn't draw text: it paints the text on a
 *   canvas at 2× in bold Noto Sans / Arial, embeds that PNG, and places it at
 *   half the canvas's size. The preview paints the same canvas, the same way.
 * - addImageWatermark (:371) places the picture at its pixel size × Scale.
 * - Both centre it at (x × width, y × height), turned by −Angle (PDF degrees,
 *   so Angle clockwise on screen), at the opacity; Tiled places it at
 *   computeTileCenters' points.
 *
 * Position: BentoPDF's own page lets the box be dragged anywhere, but the
 * engine can only press the page's nine Position buttons (there's no input
 * for a dragged position), so dragging lands on the nearest of the nine and
 * the preview shows exactly what will be applied. See preview-notes.md.
 */
import type { OverlayPage } from './page-overlay';
import type { PreviewContext, Values } from './spec';
import {
  computeTileCenters,
  floatOr,
  hexToRgb,
  intOr,
  nearestPreset,
  parsePageRange,
  parsePosition,
  resizedValue,
  snapScale,
} from './preview-draw';

/** The fonts addTextWatermark paints with (pdf-operations.ts:292) */
const WATERMARK_FONT_STACK =
  '"Noto Sans SC", "Noto Sans JP", "Noto Sans KR", "Noto Sans Arabic", Arial, sans-serif';

/** True while the engine takes only the nine Position buttons (it now
 *  drags the page's own box to any position: spec add-watermark) */
const SNAP_TO_PRESETS = false;

/** Which pages get it. With "Apply to all pages" off, the engine copies the
 *  settings shown to every page (add-watermark-page.ts:248, the change
 *  handler of #apply-all-pages) and Pages isn't sent, so every page gets
 *  these settings. */
export function watermarkOnPage(
  v: Values,
  index: number,
  ctx: PreviewContext
): boolean {
  if (v.allPages === false) return true;
  const range = String(v.pages ?? '').trim() || 'all';
  if (range.toLowerCase() === 'all') return true;
  return parsePageRange(range, ctx.pageCount).includes(index);
}

interface Item {
  /** What's painted (the text's canvas, or the picture) */
  source: CanvasImageSource;
  /** Its size on the page, in PDF points */
  w: number;
  h: number;
  opacity: number;
  /** Degrees clockwise on screen (the page's Angle) */
  angle: number;
  /** Text: Font size; image: Scale */
  size: number;
  type: 'text' | 'image';
  /** A copy for one page's box */
  make(): HTMLElement;
}

/* ---- text: addTextWatermark's canvas ---------------------------------- */

const textCache = new Map<string, HTMLCanvasElement>();

/** pdf-operations.ts:284-301 (addTextWatermark), line for line */
export function watermarkTextCanvas(
  text: string,
  fontSize: number,
  colorHex: string
): HTMLCanvasElement | null {
  const key = `${fontSize}|${colorHex}|${text}`;
  const had = textCache.get(key);
  if (had) return had;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dpr = 2;
  const color = hexToRgb(colorHex);
  const fontStr = `bold ${fontSize * dpr}px ${WATERMARK_FONT_STACK}`;
  ctx.font = fontStr;
  const metrics = ctx.measureText(text);
  canvas.width = Math.ceil(metrics.width) + 4;
  canvas.height = Math.ceil(fontSize * dpr * 1.4);
  ctx.font = fontStr;
  ctx.fillStyle = `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2, canvas.height / 2);
  if (textCache.size > 12) textCache.clear();
  textCache.set(key, canvas);
  return canvas;
}

/* ---- image: the chosen picture ---------------------------------------- */

let picture: {
  file: File;
  url: string;
  img: HTMLImageElement;
  waiting: Set<() => void>;
} | null = null;

function pictureFor(file: File, onReady: () => void): HTMLImageElement | null {
  if (picture?.file !== file) {
    if (picture) URL.revokeObjectURL(picture.url);
    const url = URL.createObjectURL(file);
    const img = new Image();
    const p = { file, url, img, waiting: new Set<() => void>() };
    img.onload = () => {
      const fns = [...p.waiting];
      p.waiting.clear();
      for (const fn of fns) fn();
    };
    img.src = url;
    picture = p;
  }
  if (picture.img.complete && picture.img.naturalWidth) return picture.img;
  picture.waiting.add(onReady);
  return null;
}

/* ---- the watermark, from the panel's values --------------------------- */

function itemFor(v: Values, onReady: () => void): Item | null {
  if (v.type === 'image') {
    const file = (Array.isArray(v.image) ? v.image[0] : null) as File | null;
    // (the engine takes only PNG and JPEG: anything else isn't applied)
    if (!file || !/^image\/(png|jpeg)$/.test(file.type)) return null;
    const img = pictureFor(file, onReady);
    if (!img) return null;
    // (add-watermark-page.ts getCurrentConfig: parseInt(...) || default)
    const scale = intOr(v.scale, 100);
    const url = img.src;
    return {
      source: img,
      w: (img.naturalWidth * scale) / 100,
      h: (img.naturalHeight * scale) / 100,
      opacity: floatOr(v.opacityImage, 30) / 100 || 0.3,
      angle: intOr(v.angleImage, 0),
      size: scale,
      type: 'image',
      make: () => {
        const el = new Image();
        el.src = url;
        el.alt = '';
        el.draggable = false;
        return el;
      },
    };
  }
  // (BentoPDF's preview shows CONFIDENTIAL until there's text; the button
  // waits for text)
  const text = String(v.text ?? '') || 'CONFIDENTIAL';
  const fontSize = intOr(v.fontSize, 72);
  const canvas = watermarkTextCanvas(
    text,
    fontSize,
    String(v.color || '#888888')
  );
  if (!canvas) return null;
  return {
    source: canvas,
    // (pdf-operations.ts:318: imgWidth = image.width / dpr)
    w: canvas.width / 2,
    h: canvas.height / 2,
    opacity: floatOr(v.opacityText, 30) / 100 || 0.3,
    angle: intOr(v.angleText, 0),
    size: fontSize,
    type: 'text',
    make: () => {
      const el = document.createElement('canvas');
      el.width = canvas.width;
      el.height = canvas.height;
      el.getContext('2d')?.drawImage(canvas, 0, 0);
      return el;
    },
  };
}

/** The values each layer was last drawn with (a picture that loads
 *  later is drawn with the latest) */
const drawnWith = new WeakMap<
  HTMLElement,
  { page: OverlayPage; v: Values; ctx: PreviewContext }
>();

/** Draws the watermark on a page's layer */
export function drawWatermark(
  page: OverlayPage,
  v: Values,
  ctx: PreviewContext
): void {
  drawnWith.set(page.layer, { page, v, ctx });
  const item = itemFor(v, () => {
    // (the picture has loaded: draw this page again, if it's still
    // waiting for it)
    const last = drawnWith.get(page.layer);
    if (
      last &&
      page.layer.isConnected &&
      page.layer.querySelector('.pv-wm-wait')
    ) {
      page.layer.replaceChildren();
      drawWatermark(last.page, last.v, last.ctx);
    }
  });
  if (!item) {
    if (v.type === 'image') {
      const wait = document.createElement('i');
      wait.className = 'pv-wm-wait';
      wait.hidden = true;
      page.layer.append(wait);
    }
    return;
  }
  if (v.layout === 'tile') drawTiles(page, v, item);
  else drawSingle(page, v, ctx, item);
}

/* ---- Tiled -------------------------------------------------------------- */

/** Largest canvas for one page's tiles */
const MAX_TILE_PIXELS = 4_000_000;

function drawTiles(page: OverlayPage, v: Values, item: Item) {
  const W = page.width;
  const H = page.height;
  // (applyWatermark: readNumberInput('tile-gap-x', 25) / 100)
  const centers = computeTileCenters({
    pageWidth: W,
    pageHeight: H,
    itemWidth: item.w,
    itemHeight: item.h,
    angle: -item.angle,
    gapX: floatOr(v.gapX, 25) / 100,
    gapY: floatOr(v.gapY, 75) / 100,
  });
  if (!centers.length) return;
  const dpr = window.devicePixelRatio || 1;
  let px = page.scale * dpr;
  const area = W * H * px * px;
  if (area > MAX_TILE_PIXELS) px *= Math.sqrt(MAX_TILE_PIXELS / area);
  const canvas = document.createElement('canvas');
  canvas.className = 'pv-wm-tiles';
  canvas.width = Math.max(1, Math.round(W * px));
  canvas.height = Math.max(1, Math.round(H * px));
  const c = canvas.getContext('2d');
  if (!c) return;
  c.scale(canvas.width / W, canvas.height / H);
  c.globalAlpha = item.opacity;
  const rad = (item.angle * Math.PI) / 180;
  for (const p of centers) {
    c.save();
    c.translate(p.x, H - p.y);
    c.rotate(rad);
    c.drawImage(item.source, -item.w / 2, -item.h / 2, item.w, item.h);
    c.restore();
  }
  page.layer.append(canvas);
}

/* ---- Single, with dragging -------------------------------------------- */

function drawSingle(
  page: OverlayPage,
  v: Values,
  ctx: PreviewContext,
  item: Item
) {
  const s = page.scale;
  const [fx, fy] = parsePosition(v.position);
  const box = document.createElement('div');
  box.className = 'pv-wm-box po-hit';
  box.title = 'Drag to move';
  const place = (cx: number, cy: number, w: number, h: number) => {
    box.style.left = `${(cx - w / 2) * s}px`;
    box.style.top = `${(cy - h / 2) * s}px`;
    box.style.width = `${w * s}px`;
    box.style.height = `${h * s}px`;
  };
  place(fx * page.width, fy * page.height, item.w, item.h);
  box.style.transform = `rotate(${item.angle}deg)`;
  const el = item.make();
  el.style.opacity = String(item.opacity);
  box.append(el);
  for (const corner of ['nw', 'ne', 'sw', 'se']) {
    const h = document.createElement('span');
    h.className = 'pv-wm-handle';
    h.dataset.corner = corner;
    h.title = item.type === 'text' ? 'Drag to resize' : 'Drag to scale';
    box.append(h);
  }
  page.layer.append(box);

  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const resizing = !!(e.target as Element).closest('.pv-wm-handle');
    const start = {
      left: box.style.left,
      top: box.style.top,
      width: box.style.width,
      height: box.style.height,
    };
    const pointer = (ev: PointerEvent) => {
      const r = page.layer.getBoundingClientRect();
      return { x: (ev.clientX - r.left) / s, y: (ev.clientY - r.top) / s };
    };
    const cx = fx * page.width;
    const cy = fy * page.height;
    const p0 = pointer(e);
    // (as BentoPDF: the box keeps its offset from the pointer)
    const offset = { x: p0.x - cx, y: p0.y - cy };
    // (resizing: how far the pointer started from the centre, in px)
    const startDist = Math.max(Math.hypot(p0.x - cx, p0.y - cy) * s, 10);
    let pos: [number, number] = [fx, fy];
    let size = item.size;
    let done = false;

    const move = (ev: PointerEvent) => {
      if (done) return;
      const p = pointer(ev);
      if (resizing) {
        const ratio = (Math.hypot(p.x - cx, p.y - cy) * s) / startDist;
        let n = resizedValue(item.size, ratio);
        if (item.type === 'image') n = snapScale(n);
        size = n;
        const k = n / item.size;
        place(cx, cy, item.w * k, item.h * k);
        return;
      }
      // (add-watermark-page.ts onPointerMove: kept on the page)
      const x = Math.max(0, Math.min(page.width, p.x - offset.x));
      const y = Math.max(0, Math.min(page.height, p.y - offset.y));
      pos = SNAP_TO_PRESETS
        ? nearestPreset(x / page.width, y / page.height)
        : [x / page.width, y / page.height];
      place(pos[0] * page.width, pos[1] * page.height, item.w, item.h);
    };
    const finish = (commit: boolean) => {
      if (done) return;
      done = true;
      box.classList.remove('is-dragging');
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', cancel);
      box.removeEventListener('lostpointercapture', cancel);
      window.removeEventListener('keydown', key, true);
      if (box.hasPointerCapture(e.pointerId))
        box.releasePointerCapture(e.pointerId);
      if (!commit) {
        Object.assign(box.style, start);
        return;
      }
      // (only now: setValues redraws the panel and this preview)
      if (resizing) {
        if (size !== item.size)
          ctx.setValues(
            item.type === 'text' ? { fontSize: size } : { scale: size }
          );
      } else if (pos[0] !== fx || pos[1] !== fy) {
        ctx.setValues({ position: `${pos[0]},${pos[1]}` });
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    box.classList.add('is-dragging');
    box.setPointerCapture(e.pointerId);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', cancel);
    box.addEventListener('lostpointercapture', cancel);
    window.addEventListener('keydown', key, true);
  });
}
