/**
 * Fill & Sign's signatures from a picture (sign-pdf-ink.ts): the picture
 * itself, placed as it is, not traced into outlines. Its paper (white, or
 * the grey of a photographed sheet) is made transparent so it sits on the
 * page like ink, with the pen's soft edges kept: each pixel's opacity is
 * how much darker it is than the paper around it. A picture that's
 * transparent already keeps its own transparency.
 *
 * A signature in one dark colour (a pen's) takes the colour chosen for it,
 * as typed and drawn ones do; anything else keeps its own colours.
 */

/** A signature picture, ready to place */
export interface SigImage {
  /** A PNG data URL: the ink, on transparency */
  src: string;
  /** Its pixels */
  width: number;
  height: number;
  /** One colour of ink: placed in the colour chosen (its shape only) */
  tint: boolean;
}

/** Pictures are read at most this big (longer side, pixels) */
export const MAX_SIDE = 2000;
/** A picture's data URL at most this long (they're saved in the app's
 *  storage, 5 signatures and 5 initials): a bigger one is made smaller */
export const MAX_URL = 400_000;

/** What inkAlpha found */
export interface InkFound {
  /** Nothing on it but paper */
  empty: boolean;
  /** One colour of ink (see SigImage.tint) */
  tint: boolean;
  /** The ink's colour, on average */
  ink: [number, number, number];
  /** The part with ink on it, in pixels (empty: the whole picture) */
  box: { x: number; y: number; w: number; h: number };
}

const lum = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/** A picture that's transparent in places already (a PNG made that way) */
export function hasOwnAlpha(px: Uint8ClampedArray): boolean {
  const n = px.length >> 2;
  let clear = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) clear++;
  return clear > n * 0.01;
}

/** The paper's colour around each pixel, from blocks of the picture: in
 *  each, its most common lightness (most of a signature is paper) and the
 *  colour there, then the lightest of its neighbours (a block mostly ink
 *  takes its neighbours' paper), smoothed. Even light, a shadow across a photo and
 *  grey or tinted paper are all followed. */
function paperOf(
  px: Uint8ClampedArray,
  w: number,
  h: number
): (x: number, y: number, out: Float32Array) => void {
  const B = Math.max(16, Math.round(Math.max(w, h) / 24));
  const bw = Math.ceil(w / B);
  const bh = Math.ceil(h / B);
  const grid = new Float32Array(bw * bh * 4);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++) {
      hist.fill(0);
      const x0 = bx * B;
      const y0 = by * B;
      const x1 = Math.min(w, x0 + B);
      const y1 = Math.min(h, y0 + B);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          hist[Math.round(lum(px[i], px[i + 1], px[i + 2]))]++;
        }
      // (the most common lightness, give or take a little: the paper's,
      // its grain evened out)
      let mode = 255;
      let most = -1;
      for (let v = 0; v < 256; v++) {
        let c = 0;
        for (let d = -3; d <= 3; d++) c += hist[v + d] ?? 0;
        if (c > most) {
          most = c;
          mode = v;
        }
      }
      let r = 0;
      let g = 0;
      let b = 0;
      let m = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          if (Math.abs(Math.round(lum(px[i], px[i + 1], px[i + 2])) - mode) > 6)
            continue;
          r += px[i];
          g += px[i + 1];
          b += px[i + 2];
          m++;
        }
      const k = (by * bw + bx) * 4;
      grid[k] = r / m;
      grid[k + 1] = g / m;
      grid[k + 2] = b / m;
      grid[k + 3] = lum(r / m, g / m, b / m);
    }
  // Each block: its lightest neighbour's paper, then the neighbours' mean
  const pass = (fn: (k: number[]) => number[]) => {
    const next = new Float32Array(grid.length);
    for (let by = 0; by < bh; by++)
      for (let bx = 0; bx < bw; bx++) {
        const near: number[] = [];
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const x = bx + dx;
            const y = by + dy;
            if (x >= 0 && y >= 0 && x < bw && y < bh)
              near.push((y * bw + x) * 4);
          }
        next.set(fn(near), (by * bw + bx) * 4);
      }
    grid.set(next);
  };
  pass((near) => {
    let best = near[0];
    for (const k of near) if (grid[k + 3] > grid[best + 3]) best = k;
    return [grid[best], grid[best + 1], grid[best + 2], grid[best + 3]];
  });
  pass((near) => {
    const s = [0, 0, 0, 0];
    for (const k of near) for (let c = 0; c < 4; c++) s[c] += grid[k + c];
    return s.map((v) => v / near.length);
  });
  // Between the blocks' middles, blended
  return (x, y, out) => {
    const gx = Math.min(bw - 1, Math.max(0, (x + 0.5) / B - 0.5));
    const gy = Math.min(bh - 1, Math.max(0, (y + 0.5) / B - 0.5));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(bw - 1, x0 + 1);
    const y1 = Math.min(bh - 1, y0 + 1);
    const fx = gx - x0;
    const fy = gy - y0;
    for (let c = 0; c < 3; c++) {
      const a = grid[(y0 * bw + x0) * 4 + c];
      const b = grid[(y0 * bw + x1) * 4 + c];
      const d = grid[(y1 * bw + x0) * 4 + c];
      const e = grid[(y1 * bw + x1) * 4 + c];
      out[c] =
        (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
    }
  };
}

/** The value below which `share` of the values are */
function quantile(values: Float32Array, n: number, share: number): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++)
    hist[Math.min(255, Math.max(0, Math.round(values[i])))]++;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= n * share) return v;
  }
  return 255;
}

/**
 * The picture's paper made transparent, in place (RGBA, w × h): each
 * pixel's opacity is how much darker it is than the paper there, from
 * none (paper, and its grain) to full (the pen's line), and its colour the
 * ink's (the paper taken out of it). Specks of dust go. A picture with
 * its own transparency keeps it.
 */
export function inkAlpha(
  px: Uint8ClampedArray,
  w: number,
  h: number
): InkFound {
  const n = w * h;
  if (!hasOwnAlpha(px)) {
    const paper = paperOf(px, w, h);
    const bg = new Float32Array(3);
    // How much darker than the paper each pixel is (in its most changed
    // channel, so a light colour on white counts too)
    const dist = new Float32Array(n);
    const dev = new Float32Array(n);
    const paperAt = new Float32Array(n * 3);
    for (let y = 0, p = 0; y < h; y++)
      for (let x = 0; x < w; x++, p++) {
        paper(x, y, bg);
        const i = p * 4;
        let d = 0;
        for (let c = 0; c < 3; c++) {
          paperAt[p * 3 + c] = bg[c];
          d = Math.max(d, bg[c] - px[i + c]);
        }
        dist[p] = d;
        dev[p] = Math.abs(
          lum(px[i], px[i + 1], px[i + 2]) - lum(bg[0], bg[1], bg[2])
        );
      }
    // The paper's grain: most pixels are paper, so the middle of how far
    // they stray from it is its noise (a normal spread's 0.67 σ); a few
    // times that is still paper
    const sigma = quantile(dev, n, 0.5) * 1.4826;
    const floor = Math.max(4, sigma * 2.5 + 2);
    // The pen's full strength: what most of the ink reaches
    const strong = new Float32Array(n);
    let m = 0;
    for (let p = 0; p < n; p++) if (dist[p] > floor * 2) strong[m++] = dist[p];
    if (m < 4) {
      px.fill(0);
      return { empty: true, tint: false, ink: [0, 0, 0], box: whole(w, h) };
    }
    const full = Math.max(floor + 12, quantile(strong, m, 0.75));
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      const a = Math.min(1, Math.max(0, (dist[p] - floor) / (full - floor)));
      if (a <= 0) {
        px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0;
        continue;
      }
      // (what's left of the pixel once the paper showing through is taken
      // out: C = a·ink + (1 − a)·paper)
      for (let c = 0; c < 3; c++) {
        const b = paperAt[p * 3 + c];
        px[i + c] = Math.min(255, Math.max(0, b - (b - px[i + c]) / a));
      }
      px[i + 3] = Math.round(a * 255);
    }
  }
  despeckle(px, w, h);

  // The ink's colour: one (a pen's), or many
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sw = 0;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a < 128) continue;
    sr += px[i] * a;
    sg += px[i + 1] * a;
    sb += px[i + 2] * a;
    sw += a;
  }
  const box = inkBox(px, w, h);
  if (!sw || !box) {
    return { empty: true, tint: false, ink: [0, 0, 0], box: whole(w, h) };
  }
  const ink: [number, number, number] = [sr / sw, sg / sw, sb / sw].map(
    Math.round
  ) as [number, number, number];
  let off = 0;
  let solid = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    solid++;
    const d = Math.max(
      Math.abs(px[i] - ink[0]),
      Math.abs(px[i + 1] - ink[1]),
      Math.abs(px[i + 2] - ink[2])
    );
    if (d > 64) off++;
  }
  const tint = off <= solid * 0.08 && lum(...ink) < 160;
  if (tint)
    // (one colour: its shape is what matters, and it's kept smaller)
    for (let i = 0; i < px.length; i += 4)
      if (px[i + 3]) {
        px[i] = ink[0];
        px[i + 1] = ink[1];
        px[i + 2] = ink[2];
      }
  return { empty: false, tint, ink, box };
}

const whole = (w: number, h: number) => ({ x: 0, y: 0, w, h });

/** Faint specks on their own (dust, the paper's grain) go: groups of
 *  touching pixels that are small and nowhere near solid. The dot of an
 *  "i" is solid, and stays. */
function despeckle(px: Uint8ClampedArray, w: number, h: number) {
  const n = w * h;
  const most = Math.max(4, Math.round(n * 2e-5));
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const group: number[] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || !px[s * 4 + 3]) continue;
    group.length = 0;
    stack.push(s);
    seen[s] = 1;
    let peak = 0;
    while (stack.length) {
      const p = stack.pop()!;
      group.push(p);
      peak = Math.max(peak, px[p * 4 + 3]);
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (seen[q] || !px[q * 4 + 3]) continue;
          seen[q] = 1;
          stack.push(q);
        }
    }
    if (group.length <= most && peak < 160)
      for (const p of group) px.fill(0, p * 4, p * 4 + 4);
  }
}

/** The part of the picture with ink on it, a pixel round it kept (null:
 *  none) */
function inkBox(px: Uint8ClampedArray, w: number, h: number) {
  // (a pixel all but see-through, as a JPEG's faint noise is, doesn't count)
  const seen = 8;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] >= seen) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w - 1, x1 + 1);
  y1 = Math.min(h - 1, y1 + 1);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The size a picture is read at: its own, the longer side at most
 *  MAX_SIDE (a drawing with no size of its own: MAX_SIDE wide) */
export function readSize(w: number, h: number, vector = false) {
  const k = vector || Math.max(w, h) > MAX_SIDE ? MAX_SIDE / Math.max(w, h) : 1;
  return {
    width: Math.max(1, Math.round(w * k)),
    height: Math.max(1, Math.round(h * k)),
  };
}

/** A picture file as a signature (null: nothing on it but paper). Throws
 *  if it can't be read. */
export async function imageFromFile(file: File): Promise<SigImage | null> {
  const url = URL.createObjectURL(file);
  let source: HTMLImageElement | ImageBitmap;
  let w: number;
  let h: number;
  let bitmap: ImageBitmap | null = null;
  try {
    if (file.type === 'image/svg+xml') {
      // (a drawing: read at full size, as it has none of its own)
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
      w = img.naturalWidth || 300;
      h = img.naturalHeight || 150;
    } else {
      // (a photo is turned as its camera says)
      bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      source = bitmap;
      w = bitmap.width;
      h = bitmap.height;
    }
    if (!w || !h) throw new Error('an empty image');
    const size = readSize(w, h, file.type === 'image/svg+xml');
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, size.width, size.height);
    const data = ctx.getImageData(0, 0, size.width, size.height);
    const found = inkAlpha(data.data, size.width, size.height);
    if (found.empty) return null;
    // Only the part with ink on it
    const { box } = found;
    const cut = document.createElement('canvas');
    cut.width = box.w;
    cut.height = box.h;
    const cutCtx = cut.getContext('2d');
    if (!cutCtx) throw new Error('no canvas');
    cutCtx.putImageData(data, -box.x, -box.y, box.x, box.y, box.w, box.h);
    return fitted(cut, found.tint);
  } finally {
    bitmap?.close();
    URL.revokeObjectURL(url);
  }
}

/** As a PNG no longer than MAX_URL, made smaller until it is */
function fitted(canvas: HTMLCanvasElement, tint: boolean): SigImage {
  let src = canvas.toDataURL('image/png');
  let { width, height } = canvas;
  for (let k = 0.85; src.length > MAX_URL && k > 0.2; k *= 0.85) {
    width = Math.max(1, Math.round(canvas.width * k));
    height = Math.max(1, Math.round(canvas.height * k));
    const small = document.createElement('canvas');
    small.width = width;
    small.height = height;
    const ctx = small.getContext('2d');
    if (!ctx) break;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, width, height);
    src = small.toDataURL('image/png');
  }
  return { src, width, height, tint };
}

/** A saved picture as it was saved (null: it isn't one) */
export function readSigImage(v: unknown): SigImage | null {
  const o = v as Partial<SigImage> | null;
  if (
    !o ||
    typeof o.src !== 'string' ||
    !o.src.startsWith('data:image/png;base64,') ||
    !(Number(o.width) > 0) ||
    !(Number(o.height) > 0)
  )
    return null;
  return {
    src: o.src,
    width: Number(o.width),
    height: Number(o.height),
    tint: !!o.tint,
  };
}

/** A data URL's bytes */
export function dataUrlBytes(src: string): Uint8Array {
  const b64 = src.slice(src.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Short addresses for the pictures shown (a long data URL in every style
 *  that shows one would be slow) */
const urls = new Map<string, string>();

function shortUrl(src: string): string {
  let url = urls.get(src);
  if (!url) {
    try {
      url = URL.createObjectURL(
        new Blob([dataUrlBytes(src).buffer as ArrayBuffer], {
          type: 'image/png',
        })
      );
    } catch {
      url = src;
    }
    urls.set(src, url);
  }
  return url;
}

/**
 * The picture shown, filling its box (as an SVG of outlines does): in this
 * colour (any CSS colour) if it takes one, else in its own colours
 */
export function imageView(img: SigImage, color: string): HTMLElement {
  const view = document.createElement('span');
  view.className = `fs-ink-img ${img.tint ? 'is-tinted' : 'is-own'}`;
  view.setAttribute('aria-hidden', 'true');
  const url = `url("${shortUrl(img.src)}")`;
  const s = view.style;
  s.display = 'block';
  s.width = '100%';
  s.height = '100%';
  s.pointerEvents = 'none';
  if (img.tint) {
    // (its shape, in the colour)
    s.backgroundColor = color;
    s.setProperty('mask-image', url);
    s.setProperty('mask-size', 'contain');
    s.setProperty('mask-position', 'center');
    s.setProperty('mask-repeat', 'no-repeat');
  } else {
    s.backgroundImage = url;
    s.backgroundSize = 'contain';
    s.backgroundPosition = 'center';
    s.backgroundRepeat = 'no-repeat';
  }
  return view;
}
