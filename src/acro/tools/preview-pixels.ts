/**
 * Previews of the tools that redraw every page as an image with its pixels
 * changed (Change text colour, Adjust colours, Scanner effect). CSS filters
 * can't do BentoPDF's maths (additive brightness, HSL hue and saturation,
 * thresholds, noise), so these run BentoPDF's own pixel code on the page
 * image the viewer has already drawn: nothing is rendered again. The
 * result is a canvas over the page, drawn at most once a frame, at most
 * MAX_PIXELS big.
 */
import type { OverlayPage } from './page-overlay';

/**
 * Makes the preview from the page's pixels. `source` is a copy (change it
 * freely); `out` is the canvas shown over the page (set its size: a result
 * of another shape, such as a tilted scan, is fitted in, as BentoPDF's own
 * preview shows it). `pxPerPt` is how many of the source's pixels make one
 * PDF point.
 */
export type PixelProcess = (
  source: ImageData,
  out: HTMLCanvasElement,
  pxPerPt: number
) => void;

/** Largest image worked on per page (the viewer's image is scaled down to
 *  it first): about 1000 × 1000, a few tens of ms per change */
const MAX_PIXELS = 1_000_000;

interface PixelState {
  page: OverlayPage;
  box: HTMLElement;
  canvas: HTMLCanvasElement;
  process: PixelProcess | null;
  img: HTMLImageElement | null;
  /** The image the source was read from, and at what size */
  srcKey: string;
  source: ImageData | null;
  frame: number;
  boxObserver: MutationObserver;
  imgObserver: MutationObserver;
}

const states = new WeakMap<HTMLElement, PixelState>();

/** The page's image in the viewer (its first child: see form-layer.ts
 *  pageBoxes) */
function pageImage(box: HTMLElement): HTMLImageElement | null {
  const first = box.firstElementChild;
  return first instanceof HTMLImageElement ? first : null;
}

const srcOf = (img: HTMLImageElement) => img.currentSrc || img.src;

/** Shows the page as `process` makes it, over the page's layer */
export function drawPixels(page: OverlayPage, process: PixelProcess): void {
  const box = page.layer.parentElement;
  if (!box) return;
  let s = states.get(page.layer);
  if (!s) {
    const canvas = document.createElement('canvas');
    canvas.className = 'pv-pixels is-stale';
    const state: PixelState = {
      page,
      box,
      canvas,
      process: null,
      img: null,
      srcKey: '',
      source: null,
      frame: 0,
      // (the viewer swaps the page's image as it zooms and re-renders)
      boxObserver: new MutationObserver(() => {
        if (pageImage(box) !== state.img) schedule(state);
      }),
      imgObserver: new MutationObserver(() => schedule(state)),
    };
    state.boxObserver.observe(box, { childList: true });
    states.set(page.layer, state);
    s = state;
  }
  s.page = page;
  s.process = process;
  // (a document that changed since: don't show the old pages' result)
  const img = pageImage(box);
  if (!img || !s.srcKey.startsWith(srcOf(img) + '|'))
    s.canvas.classList.add('is-stale');
  page.layer.append(s.canvas);
  schedule(s);
}

function schedule(s: PixelState) {
  if (s.frame) return;
  s.frame = requestAnimationFrame(() => {
    s.frame = 0;
    try {
      run(s);
    } catch (err) {
      // (a preview never stops the tool)
      console.error(err);
    }
  });
}

function run(s: PixelState) {
  if (!s.page.layer.isConnected) {
    s.boxObserver.disconnect();
    s.imgObserver.disconnect();
    states.delete(s.page.layer);
    return;
  }
  // (the preview was hidden or changed: nothing to do until it's drawn)
  if (!s.canvas.isConnected || !s.process) return;
  const img = pageImage(s.box);
  if (img !== s.img) {
    s.imgObserver.disconnect();
    s.img = img;
    if (img)
      s.imgObserver.observe(img, {
        attributes: true,
        attributeFilter: ['src', 'srcset'],
      });
  }
  if (!img) return;
  if (!img.complete || !img.naturalWidth) {
    img.addEventListener('load', () => schedule(s), { once: true });
    return;
  }
  const { page } = s;
  // As sharp as the page is shown (and no sharper than the viewer's image)
  const dpr = window.devicePixelRatio || 1;
  let w = Math.min(img.naturalWidth, Math.round(page.width * page.scale * dpr));
  let h = Math.round((w * img.naturalHeight) / img.naturalWidth);
  if (w * h > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (w * h));
    w = Math.round(w * k);
    h = Math.round(h * k);
  }
  if (w < 1 || h < 1) return;
  const key = `${srcOf(img)}|${w}x${h}`;
  if (key !== s.srcKey || !s.source) {
    const read = document.createElement('canvas');
    read.width = w;
    read.height = h;
    const rc = read.getContext('2d', { willReadFrequently: true });
    if (!rc) return;
    rc.fillStyle = '#ffffff';
    rc.fillRect(0, 0, w, h);
    rc.drawImage(img, 0, 0, w, h);
    s.source = rc.getImageData(0, 0, w, h);
    s.srcKey = key;
  }
  const copy = new ImageData(
    new Uint8ClampedArray(s.source.data),
    s.source.width,
    s.source.height
  );
  s.process(copy, s.canvas, w / page.width);
  s.canvas.classList.remove('is-stale');
}

/** Puts finished pixels on the canvas shown */
export function showImageData(out: HTMLCanvasElement, data: ImageData): void {
  out.width = data.width;
  out.height = data.height;
  out.getContext('2d')?.putImageData(data, 0, 0);
}
