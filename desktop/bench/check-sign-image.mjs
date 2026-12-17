/**
 * Fill & Sign: signatures from pictures stay pictures (#100), end to end in
 * the app (pass/fail):
 *  - pictures made here of a handwritten name with a thin underline: a
 *    transparent PNG, a PNG and a JPEG on white, a photo of a pen
 *    signature (grey paper, a shadow, grain, a soft pen) and a picture in
 *    two colours
 *  - each imported (Image), its preview, placed; on the page at 100%, 200%
 *    and 400% compared with what was drawn: the same shape (no traced
 *    outlines), the insides of letters like "a" open, the thin underline
 *    unbroken
 *  - one colour of ink takes the colour chosen (in the dialog, and on the
 *    page afterwards), two colours keep theirs
 *  - resized, Undo, Redo, deleted, Undo; saved signatures kept as the
 *    picture (and its size in storage), used again looking the same; a
 *    typed signature saved and used as before
 *  - Done, then Save As: the saved file read by PyMuPDF (when Python has
 *    it): each picture an image at full size, its transparency soft; the
 *    page drawn at 100%, 200%, 400% and 800% compared again; the file
 *    reopened in the app
 *  - pictures of the dialog, the saved signatures and the page, in the
 *    light and dark themes, in <BENCH_TMP>/sign-image/out/shots
 *  - then, in a fresh window, the pictures a user tried (#100): a
 *    low-resolution JPEG (420 px wide, quality 0.7: no sharper than it
 *    is, but clean), a 600-DPI PNG 4200 px wide on transparency and on
 *    white (read at most 2000 px across, quickly, and saved small enough),
 *    and the name as a vector SVG of paths (sized in mm, and with only a
 *    viewBox: drawn big enough to stay sharp); each imported, placed and
 *    compared at 100%, 200% and 400%, saved, added and saved in the file
 *   node bench/check-sign-image.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFRawStream,
} = require('../../node_modules/pdf-lib');

const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'sign-image');
const src = join(root, 'src');
const out = join(root, 'out');
const shots = join(out, 'shots');
rmSync(root, { recursive: true, force: true });
mkdirSync(src, { recursive: true });
mkdirSync(shots, { recursive: true });
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const STORE = 'paperwing:fill-sign:signatures';

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const until = async (fn, timeout = 20000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(150);
  }
  return v;
};

/* The document ------------------------------------------------------- */

const DOC = join(src, 'Sign.pdf');
{
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  doc.addPage([612, 792]);
  writeFileSync(DOC, await doc.save());
}

/* Pictures, compared in the page --------------------------------------- */

// (put on the window once per launch)
const HELPERS = () => {
  window.fsPanel = () => document.querySelector('#left-panel .tp.fs-left');
  window.fsRoot = () => window.__acro.viewer.shadow();
  window.fsItems = () => {
    // (in the order they were placed: down the left column, then the
    // right; an item put back by Undo is drawn last)
    const p = window.fsPage(0);
    const k = p ? p.width / 612 : 1;
    const at = (n) => {
      const r = n.getBoundingClientRect();
      return [
        (r.left - (p?.left ?? 0)) / k > 250 ? 1 : 0,
        (r.top - (p?.top ?? 0)) / k,
      ];
    };
    return [...(fsRoot()?.querySelectorAll('.fs-item') ?? [])]
      .map((n) => [at(n), n])
      .sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1])
      .map((x) => x[1]);
  };
  window.fsTab = () => window.__acro.viewer.current;
  window.fsPage = (i = 0) =>
    window.__acro.pageBox(fsTab(), i)?.getBoundingClientRect() ?? null;

  /** Pictures of a handwritten name with a thin underline, and what was
   *  drawn (how much of each pixel the ink covers) */
  window.makePictures = async () => {
    const W = 1400;
    const H = 460;
    const face = new FontFace(
      'Bench script',
      `url(${new URL('/pdfjs-viewer/standard_fonts/AlexBrush.ttf', location.href)})`
    );
    document.fonts.add(await face.load());
    const draw = (ctx, ink) => {
      ctx.fillStyle = ink;
      ctx.strokeStyle = ink;
      ctx.font = '210px "Bench script"';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('Clara Nadal', 110, 330);
      // (the thin underline: 2.5 px)
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(120, 400);
      ctx.lineTo(1280, 400);
      ctx.stroke();
    };
    window.__drawSig = draw;
    const canvas = (paper) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (paper) {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
      }
      return [c, ctx];
    };
    // What was drawn
    const [, rctx] = canvas(null);
    draw(rctx, '#000');
    const rpx = rctx.getImageData(0, 0, W, H).data;
    const a = new Float32Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = rpx[i * 4 + 3] / 255;
    // The insides of letters (paper the ink goes all round), each well
    // inside: sampled
    const ink = (x, y) => a[y * W + x] > 0.5;
    const outside = new Uint8Array(W * H);
    const stack = [];
    for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
    while (stack.length) {
      const p = stack.pop();
      if (outside[p] || a[p] > 0.5) continue;
      outside[p] = 1;
      const x = p % W;
      const y = (p - x) / W;
      if (x > 0) stack.push(p - 1);
      if (x < W - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - W);
      if (y < H - 1) stack.push(p + W);
    }
    const seen = new Uint8Array(W * H);
    const holes = [];
    for (let p = 0; p < W * H; p++) {
      if (seen[p] || outside[p] || a[p] > 0.5) continue;
      const group = [];
      const s = [p];
      seen[p] = 1;
      while (s.length) {
        const q = s.pop();
        group.push(q);
        const x = q % W;
        for (const n of [q - 1, q + 1, q - W, q + W]) {
          const nx = n % W;
          if (n < 0 || n >= W * H || Math.abs(nx - x) > 1) continue;
          if (seen[n] || outside[n] || a[n] > 0.5) continue;
          seen[n] = 1;
          s.push(n);
        }
      }
      // (well inside: 3 px from any ink)
      const inner = group.filter((q) => {
        const x = q % W;
        const y = (q - x) / W;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++)
            if (ink(x + dx, y + dy)) return false;
        return true;
      });
      if (inner.length >= 12)
        holes.push(
          inner
            .filter((_, i) => i % 3 === 0)
            .map((q) => [q % W, Math.floor(q / W)])
        );
    }
    let x0 = W;
    let y0 = H;
    let x1 = 0;
    let y1 = 0;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (a[y * W + x] > 0.1) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    window.__sigRef = {
      W,
      H,
      a,
      holes,
      box: { x0, y0, x1, y1 },
      line: { x0: 122, x1: 1278, y: 400 },
    };

    const files = {};
    const save = (name, c, type, q) =>
      (files[name] = c.toDataURL(type, q).split(',')[1]);
    // A transparent PNG, a dark blue pen
    {
      const [c, ctx] = canvas(null);
      draw(ctx, 'rgb(25, 35, 120)');
      save('transparent.png', c, 'image/png');
    }
    // A PNG and a JPEG on white
    {
      const [c, ctx] = canvas('#fff');
      draw(ctx, '#000');
      save('white.png', c, 'image/png');
      save('white.jpg', c, 'image/jpeg', 0.85);
    }
    // A photo: grey paper with a shadow across it and grain, a soft pen
    {
      const [c, ctx] = canvas(null);
      const img = ctx.createImageData(W, H);
      let seed = 11;
      const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
      const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const v = 214 - 40 * ((x / W) * 0.7 + (y / H) * 0.3) + gauss() * 6;
          const i = (y * W + x) * 4;
          img.data[i] = v + 5;
          img.data[i + 1] = v;
          img.data[i + 2] = v - 8;
          img.data[i + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      ctx.filter = 'blur(0.6px)';
      ctx.globalAlpha = 0.92;
      draw(ctx, 'rgb(38, 40, 62)');
      save('photo.jpg', c, 'image/jpeg', 0.9);
    }
    // Two colours: a red name, a blue underline
    {
      const [c, ctx] = canvas('#fff');
      draw(ctx, 'rgb(205, 30, 35)');
      ctx.strokeStyle = 'rgb(30, 60, 205)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(120, 400);
      ctx.lineTo(1280, 400);
      ctx.stroke();
      save('colour.png', c, 'image/png');
    }
    return { files, holes: holes.length, box: window.__sigRef.box };
  };

  /** The pictures a user tried (#100), of the same name (after
   *  makePictures): a low-resolution JPEG, and 600-DPI PNGs (3 times as
   *  big) on transparency and on white */
  window.makeUserPictures = () => {
    const { W, H } = window.__sigRef;
    const make = (k, paper, type, q) => {
      const c = document.createElement('canvas');
      c.width = Math.round(W * k);
      c.height = Math.round(H * k);
      const ctx = c.getContext('2d');
      if (paper) {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, c.width, c.height);
      }
      ctx.scale(k, k);
      window.__drawSig(ctx, '#000');
      return c.toDataURL(type, q).split(',')[1];
    };
    return {
      'low.jpg': make(0.3, '#fff', 'image/jpeg', 0.7),
      'hi-transparent.png': make(3, null, 'image/png'),
      'hi-white.png': make(3, '#fff', 'image/png'),
    };
  };

  /** A picture of the placed signature (a PNG, on white) compared with
   *  what was drawn. `inkDist`: how far the ink's colour is from white
   *  (its most changed channel); `from`: the picture it came from, all of
   *  what was drawn, when that isn't quite what was drawn here (smaller,
   *  or a drawing of its own: a data URL; the best it can look is that
   *  picture at this size) */
  window.compareSig = async (b64, inkDist = 255, from = null) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;
    const D = new Float32Array(w * h);
    for (let i = 0; i < D.length; i++) {
      const d = Math.max(
        255 - px[i * 4],
        255 - px[i * 4 + 1],
        255 - px[i * 4 + 2]
      );
      D[i] = Math.min(1, d / inkDist);
    }
    // Where the ink is, here and in what was drawn
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (D[y * w + x] > 0.1) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (x1 < 0) return { error: 'no ink in the picture' };
    const R = window.__sigRef;
    const rb = R.box;
    // (what was drawn, averaged over each pixel here: a summed table)
    const S = new Float64Array((R.W + 1) * (R.H + 1));
    for (let y = 0; y < R.H; y++) {
      let row = 0;
      for (let x = 0; x < R.W; x++) {
        row += R.a[y * R.W + x];
        S[(y + 1) * (R.W + 1) + x + 1] = S[y * (R.W + 1) + x + 1] + row;
      }
    }
    // Here to there: there = rb.x0 + (here - x0 - dx) / s (and so for y),
    // from where the ink is in both, then the best fit nearby
    // (each way on its own: where ink starts depends on how faint a pixel
    // counts, a pixel or two either way)
    const sx0 = (x1 - x0 + 1) / (rb.x1 - rb.x0 + 1);
    // (down, from across: the picture keeps its shape, and its width is
    // many more pixels than its height, so less thrown by a faint one)
    const sy0 = sx0;
    const refAt = (x, y, f) => {
      const cl = (v, hi) => Math.max(0, Math.min(hi, Math.round(v)));
      const ax = cl(rb.x0 + (x - x0 - f.dx) / f.sx, R.W);
      const bx = Math.max(ax + 1, cl(rb.x0 + (x + 1 - x0 - f.dx) / f.sx, R.W));
      const ay = cl(rb.y0 + (y - y0 - f.dy) / f.sy, R.H);
      const by = Math.max(ay + 1, cl(rb.y0 + (y + 1 - y0 - f.dy) / f.sy, R.H));
      if (ax >= R.W || ay >= R.H || bx > R.W || by > R.H) return 0;
      const v =
        S[by * (R.W + 1) + bx] -
        S[ay * (R.W + 1) + bx] -
        S[by * (R.W + 1) + ax] +
        S[ay * (R.W + 1) + ax];
      return v / ((bx - ax) * (by - ay));
    };
    const m = 4;
    const measure = (f, step = 1) => {
      let inter = 0;
      let union = 0;
      let err = 0;
      let n = 0;
      for (let y = Math.max(0, y0 - m); y <= Math.min(h - 1, y1 + m); y += step)
        for (
          let x = Math.max(0, x0 - m);
          x <= Math.min(w - 1, x1 + m);
          x += step
        ) {
          const d = D[y * w + x];
          const r = refAt(x, y, f);
          // (how much ink both have over how much either has: a thin
          // stroke's part-covered pixels counted for what they hold, not
          // in or out at half, which a quarter pixel's shift tips)
          inter += Math.min(d, r);
          union += Math.max(d, r);
          if (d > 0.05 || r > 0.05) {
            err += Math.abs(d - r);
            n++;
          }
        }
      return { iou: inter / union, mae: err / n };
    };
    let fit = { sx: sx0, sy: sy0, dx: 0, dy: 0 };
    // (the fit where they differ least)
    let step = Math.max(1, Math.round(Math.sqrt((w * h) / 40000)));
    let best = measure(fit, step).mae;
    const tryFit = (f) => {
      const v = measure(f, step).mae;
      if (v < best) {
        best = v;
        fit = f;
      }
    };
    // (across and down on their own, each its offset and scale: roughly,
    // then finely; last with every pixel counted, as it's measured, not
    // only some, which can settle on a fit a little off)
    for (const [span, dStep, kSpan, kStep, every] of [
      [3, 0.5, 0.03, 0.005],
      [0.5, 0.25, 0.005, 0.001],
      [0.25, 0.125, 0.002, 0.0005],
      [0.25, 0.125, 0.002, 0.0005, true],
    ])
      for (const axis of ['y', 'x']) {
        if (every && step > 1) {
          step = 1;
          best = measure(fit).mae;
        }
        const f = { ...fit };
        const d0 = f[`d${axis}`];
        const s0 = f[`s${axis}`];
        for (let d = -span; d <= span + 1e-9; d += dStep)
          for (let k = -kSpan; k <= kSpan + 1e-9; k += kStep)
            tryFit({ ...f, [`d${axis}`]: d0 + d, [`s${axis}`]: s0 * (1 + k) });
      }
    const { iou, mae } = measure(fit);
    const sx = fit.sx;
    const sy = fit.sy;
    // What the best drawing of it at this size scores (thin strokes are
    // part-covered pixels here, whoever draws them): what was drawn,
    // scaled down smoothly, compared the same way
    if (!window.__refCanvas) {
      const rc = document.createElement('canvas');
      rc.width = R.W;
      rc.height = R.H;
      const rctx = rc.getContext('2d');
      const im = rctx.createImageData(R.W, R.H);
      for (let i = 0; i < R.a.length; i++)
        im.data[i * 4 + 3] = Math.round(R.a[i] * 255);
      rctx.putImageData(im, 0, 0);
      window.__refCanvas = rc;
    }
    let bestPic = window.__refCanvas;
    if (from) {
      bestPic = new Image();
      bestPic.src = from;
      await bestPic.decode();
    }
    const ic = document.createElement('canvas');
    ic.width = w;
    ic.height = h;
    const ictx = ic.getContext('2d', { willReadFrequently: true });
    ictx.fillStyle = '#fff';
    ictx.fillRect(0, 0, w, h);
    ictx.imageSmoothingQuality = 'high';
    ictx.drawImage(
      bestPic,
      x0 + fit.dx - rb.x0 * fit.sx,
      y0 + fit.dy - rb.y0 * fit.sy,
      R.W * fit.sx,
      R.H * fit.sy
    );
    const ipx = ictx.getImageData(0, 0, w, h).data;
    const real = D.slice();
    for (let i = 0; i < D.length; i++) D[i] = (255 - ipx[i * 4]) / 255;
    const ideal = measure(fit);
    let diff;
    if (window.__wantDiff) {
      // (where it's darker than the best drawing: red; lighter: blue)
      const dimg = ictx.createImageData(w, h);
      for (let i = 0; i < D.length; i++) {
        const e = real[i] - D[i];
        dimg.data[i * 4] = 255 - Math.max(0, -e) * 255;
        dimg.data[i * 4 + 1] = 255 - Math.abs(e) * 255;
        dimg.data[i * 4 + 2] = 255 - Math.max(0, e) * 255;
        dimg.data[i * 4 + 3] = 255;
      }
      ictx.putImageData(dimg, 0, 0);
      diff = ic.toDataURL('image/png').split(',')[1];
    }
    D.set(real);
    // The insides of letters: open
    const toHere = ([x, y]) => [
      Math.round(x0 + fit.dx + (x - rb.x0 + 0.5) * sx - 0.5),
      Math.round(y0 + fit.dy + (y - rb.y0 + 0.5) * sy - 0.5),
    ];
    const holes = R.holes.map((pts) => {
      let open = 0;
      for (const p of pts) {
        const [x, y] = toHere(p);
        if (D[y * w + x] < 0.3) open++;
      }
      return open / pts.length;
    });
    // The underline: unbroken along its length (2.5 px drawn: its width
    // here)
    const [lx0, ly] = toHere([R.line.x0, R.line.y]);
    const [lx1] = toHere([R.line.x1, R.line.y]);
    const reach = Math.max(2, Math.ceil(3 * sy));
    const sums = [];
    for (let x = lx0; x <= lx1; x++) {
      let sum = 0;
      for (let y = ly - reach; y <= ly + reach; y++)
        if (y >= 0 && y < h) sum += D[y * w + x];
      sums.push(sum);
    }
    // (unbroken: every column near the line's usual ink; and there: that
    // at least a third of what 2.5 px holds at this size, as a light pen
    // drawn small is fainter)
    const usual = [...sums].sort((a, b) => a - b)[sums.length >> 1] ?? 0;
    const there = usual >= Math.min(1, 2.5 * sy) / 3;
    const cols = sums.length;
    const inked = there ? sums.filter((v) => v >= 0.6 * usual).length : 0;
    return {
      size: `${w}×${h}`,
      scale: +sx.toFixed(3),
      iou: +iou.toFixed(3),
      mae: +mae.toFixed(3),
      bestIou: +ideal.iou.toFixed(3),
      bestMae: +ideal.mae.toFixed(3),
      fit: [+fit.sx.toFixed(4), +fit.sy.toFixed(4), fit.dx, fit.dy],
      diff,
      holes: holes.length,
      holesOpen: +Math.min(...holes).toFixed(3),
      line: +(inked / cols).toFixed(3),
    };
  };
};

/** Whether a comparison is close enough (`photo`: a photo's soft pen, a
 *  little looser) */
function judge(r, loose = false) {
  if (!r || r.error) return [false, r?.error ?? 'nothing'];
  // (the letters' insides counted where they're a few pixels across)
  const holes = r.scale < 0.3 || (r.holes >= 3 && r.holesOpen >= 0.9);
  // The shape, against the best drawing of it at this size (a photo's
  // soft pen, or a JPEG's ringing, a little looser)
  const ok =
    r.iou >= r.bestIou - (loose ? 0.08 : 0.05) &&
    r.mae <= r.bestMae + (loose ? 0.06 : 0.04) &&
    holes &&
    r.line >= 0.98;
  return [ok, JSON.stringify(r)];
}

/* Driving the app ------------------------------------------------------ */

let app;
let page;
/** The app on this document, in a new profile (a window with room for a
 *  signature at 400%); resolves with the profile */
async function start(name, doc) {
  const profile = join(root, name);
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    join(profile, 'window-state.json'),
    JSON.stringify({
      bounds: { x: 40, y: 40, width: 1600, height: 1000 },
      maximized: false,
    })
  );
  app = await launch({
    args: [doc],
    profile,
    env: { PAPERWING_TEST_SAVE_DIR: out },
  });
  page = app.page;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));

  await page.evaluate(HELPERS);
  for (let i = 0; i < 30; i++) {
    const gone = await page
      .evaluate(() => {
        const t = [...document.querySelectorAll('.toast')].find((x) =>
          /Welcome to Paperwing/.test(x.textContent)
        );
        t?.remove();
        return !!t;
      })
      .catch(() => false);
    if (gone) break;
    await sleep(200);
  }
  return profile;
}

/** The app closed, its profile gone */
async function stop(profile) {
  await app.close();
  try {
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
  } catch {
    /* a helper process still holds a file */
  }
}

const ready = () =>
  until(
    () =>
      page.evaluate(
        () =>
          !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
            ?.total && !document.querySelector('#doc-stage.is-loading')
      ),
    60000
  );
const toasts = () =>
  page.evaluate(() => document.querySelector('#toasts')?.textContent ?? '');

async function openTool(name) {
  const ok = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const left = document.querySelector('#left-panel');
    if (left?.classList.contains('is-closed'))
      document.querySelector('#gb-tabs [data-panel="all"]')?.click();
    await s(300);
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(400);
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return false;
    inp.value = name;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === name);
    if (!t) return false;
    t.click();
    return true;
  }, name);
  return ok && !!(await until(() => page.evaluate(() => !!fsPanel()), 15000));
}

async function setTheme(theme) {
  await page.evaluate(async (t) => {
    localStorage.setItem('paperwing:theme', t);
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    await window.paperwing?.setTheme?.(t);
  }, theme);
  await sleep(500);
}

async function setZoom(level) {
  await page.evaluate((z) => window.__acro.viewer.setZoom(fsTab(), z), level);
  await until(() =>
    page.evaluate(
      (z) => Math.abs((window.__acro.viewer.zoom(fsTab()) ?? 0) - z) < 0.01,
      level
    )
  );
  await sleep(1200);
}

/** A picture of part of the window (CSS pixels), as base64 PNG */
async function grab(rect, file) {
  const b64 = await page.screenshot({
    clip: {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    encoding: 'base64',
  });
  if (file) writeFileSync(join(shots, file), Buffer.from(b64, 'base64'));
  return b64;
}

/** A placed item's box on the screen, scrolled into view (a few pixels of
 *  page round it) */
async function itemRect(i) {
  return page.evaluate(async (i) => {
    const node = fsItems()[i];
    if (!node) return null;
    node.scrollIntoView({ block: 'center', inline: 'center' });
    await new Promise((r) => setTimeout(r, 300));
    const r = node.getBoundingClientRect();
    // (anything over it: a panel, the toolbar, the window's edge)
    const over = [
      [r.left + 1, r.top + 1],
      [r.right - 1, r.top + 1],
      [r.left + 1, r.bottom - 1],
      [r.right - 1, r.bottom - 1],
    ]
      .map(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        if (!hit) return 'outside the window';
        const by = hit.closest('#side-panel, #left-panel, #quickbar, .toast');
        return by ? by.id || by.className : '';
      })
      .find(Boolean);
    return {
      x: r.left - 6,
      y: r.top - 6,
      width: r.width + 12,
      height: r.height + 12,
      over,
    };
  }, i);
}

/** Opens the signature dialog (New signature in the left panel) */
async function openDialog() {
  await page.evaluate(() =>
    fsPanel().querySelectorAll('.fs-saved-panel .tp-add')[0].click()
  );
  return until(() =>
    page.evaluate(() => !!document.querySelector('.fs-dialog'))
  );
}

/** Imports a picture in the open dialog; resolves with what it shows (and
 *  how long it took, `ms`) */
async function importPicture(file, { save = false } = {}) {
  await page.evaluate(() =>
    document.querySelector('.fs-dialog [role="tab"][id$="-tab-image"]').click()
  );
  const input = await page.$('.fs-dialog .fs-pad-image input[type="file"]');
  const t0 = Date.now();
  await input.uploadFile(file);
  const shown = await until(
    () =>
      page.evaluate(() => {
        const d = document.querySelector('.fs-dialog');
        const view = d.querySelector(
          '.fs-image-preview:not([hidden]) .fs-ink-img'
        );
        const err = d.querySelector('.fs-error:not([hidden])');
        if (err) return { error: err.textContent };
        if (!view) return null;
        return {
          tinted: view.classList.contains('is-tinted'),
          colourRow: !d
            .querySelector('[id$="-image-colour"]')
            .closest('.fs-row').hidden,
          note: !d.querySelector('.fs-image-note').hidden,
          svg: !!d.querySelector('.fs-image-preview svg'),
        };
      }),
    30000
  );
  if (shown) shown.ms = Date.now() - t0;
  await page.evaluate((save) => {
    const box = document.querySelector('.fs-dialog input[type="checkbox"]');
    if (!box.disabled && box.checked !== save) box.click();
  }, save);
  return shown;
}

/** Add, then drag a box on page 1 (points from its top left) to place it */
async function addAndPlace(box) {
  await page.evaluate(() =>
    document.querySelector('.fs-dialog .dlg-actions .accent-btn').click()
  );
  await until(() => page.evaluate(() => !document.querySelector('.fs-dialog')));
  return placeBox(box);
}

async function placeBox({ x, y, w, h }) {
  const before = await page.evaluate(() => fsItems().length);
  const r = await page.evaluate(async () => {
    // (the page's top in view)
    window.__acro.pageBox(fsTab(), 0).scrollIntoView({ block: 'start' });
    await new Promise((r) => setTimeout(r, 400));
    const p = fsPage(0);
    return { left: p.left, top: p.top, k: p.width / 612 };
  });
  const sx = r.left + x * r.k;
  const sy = r.top + y * r.k;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + (w * r.k) / 2, sy + (h * r.k) / 2, { steps: 4 });
  await page.mouse.move(sx + w * r.k, sy + h * r.k, { steps: 4 });
  await page.mouse.up();
  return until(() => page.evaluate((n) => fsItems().length === n + 1, before));
}

/** Each placed item: its size (points) and what shows it */
const itemInfo = () =>
  page.evaluate(() => {
    const k = fsPage(0).width / 612;
    return fsItems().map((n) => {
      const v = n.querySelector('.fs-ink-img');
      const r = n.getBoundingClientRect();
      return {
        w: +(parseFloat(n.style.width) / k).toFixed(2),
        h: +(parseFloat(n.style.height) / k).toFixed(2),
        left: parseFloat(n.style.left) / k,
        top: parseFloat(n.style.top) / k,
        image: !!v,
        svg: !!n.querySelector(':scope > svg'),
        tinted: !!v?.classList.contains('is-tinted'),
        colour: v ? getComputedStyle(v).backgroundColor : '',
        url: v ? v.style.maskImage || v.style.backgroundImage : '',
        label: n.getAttribute('aria-label'),
        shown: r.width > 0,
      };
    });
  });

/** Each placed item (these pictures, in order) compared with what was
 *  drawn, at 100%, 200% and 400% */
async function comparePlaced(list) {
  await deselect();
  for (const zoom of [1, 2, 4]) {
    await setZoom(zoom);
    for (const [i, p] of list.entries()) {
      const r = await itemRect(i);
      await sleep(zoom === 4 ? 1500 : 600);
      const b64 = await grab(r, `page-${zoom * 100}-${p.name}.png`);
      const result = await page.evaluate(
        (b, d, f) => compareSig(b, d, f),
        b64,
        p.ink,
        p.from ?? null
      );
      // (at 100% the letters' insides are a pixel or two: not counted)
      let [ok, detail] =
        zoom === 1
          ? [
              result.mae <= result.bestMae + 0.05 && result.line >= 0.95,
              JSON.stringify(result),
            ]
          : judge(result, p.photo || p.jpeg);
      if (r.over) {
        ok = false;
        detail = `covered (${r.over}): ${detail}`;
      }
      check(
        ok,
        `${p.name}: on the page at ${zoom * 100}% looks as drawn`,
        detail
      );
    }
  }
}

/** A placed item, once added to the document (drawn by the app's own
 *  renderer from what's in the file), compared at 400% (the zoom set) */
async function compareAdded(p, it) {
  const r = await page.evaluate(async (it) => {
    // (scrolled so it's in the middle of the view)
    const box = () => {
      const p = fsPage(0);
      const k = p.width / 612;
      return {
        x: p.left + it.left * k,
        y: p.top + it.top * k,
        width: it.w * k,
        height: it.h * k,
      };
    };
    const pageEl = window.__acro.pageBox(fsTab(), 0);
    const sc = [...fsRoot().querySelectorAll('*')].find(
      (e) =>
        e.contains(pageEl) &&
        e.scrollHeight > e.clientHeight + 4 &&
        /auto|scroll|overlay/.test(getComputedStyle(e).overflowY)
    );
    const b = box();
    if (sc) {
      const v = sc.getBoundingClientRect();
      sc.scrollTop += b.y + b.height / 2 - (v.top + v.height / 2);
      sc.scrollLeft += b.x + b.width / 2 - (v.left + v.width / 2);
    }
    await new Promise((r) => setTimeout(r, 400));
    const a = box();
    return {
      x: a.x - 6,
      y: a.y - 6,
      width: a.width + 12,
      height: a.height + 12,
    };
  }, it);
  await sleep(2500);
  const b64 = await grab(r, `added-400-${p.name}.png`);
  let [ok, detail] = judge(
    await page.evaluate(
      (b, d, f) => compareSig(b, d, f),
      b64,
      p.ink,
      p.from ?? null
    ),
    p.photo || p.jpeg
  );
  for (let tries = 0; !ok && tries < 3; tries++) {
    // (a slow machine: the page drawn sharp a moment later)
    await sleep(5000);
    const again = await grab(r, `added-400-${p.name}.png`);
    [ok, detail] = judge(
      await page.evaluate(
        (b, d, f) => compareSig(b, d, f),
        again,
        p.ink,
        p.from ?? null
      ),
      p.photo || p.jpeg
    );
  }
  check(ok, `${p.name}: added to the document, at 400% looks as drawn`, detail);
}

async function deselect() {
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await sleep(200);
}

/* The run ---------------------------------------------------------------- */

const PICTURES = [
  // (the file; `ink`: how far the colour it's placed in is from white, in
  // its most changed channel: black, the colour chosen, or its own)
  { name: 'transparent.png', ink: 255, save: false },
  { name: 'white.png', ink: 255, save: true },
  { name: 'white.jpg', ink: 255, jpeg: true, save: false },
  {
    name: 'photo.jpg',
    ink: 255 - 31,
    photo: true,
    save: true,
    colour: '#1f3a93',
  },
  { name: 'colour.png', ink: 225, own: true, save: false },
];
/** Placed this wide (points) */
const WIDE = 140;

let saved = null;
let profile = await start('profile', DOC);
try {
  check(!!(await ready()), 'the document opened');
  await sleep(1500);
  check(await openTool('Fill & Sign'), 'Fill & Sign opens');
  await setTheme('light');

  const made = await page.evaluate(() => makePictures());
  check(
    made.holes >= 3,
    'the pictures have letters with insides',
    `${made.holes} found`
  );
  for (const [name, b64] of Object.entries(made.files))
    writeFileSync(join(src, name), Buffer.from(b64, 'base64'));
  const refW = made.box.x1 - made.box.x0 + 1;

  await setZoom(0.5);
  // Each picture: imported, placed (a 120-point-wide box, one under another)
  for (const [i, p] of PICTURES.entries()) {
    check(!!(await openDialog()), `${p.name}: the dialog opens`);
    const shown = await importPicture(join(src, p.name), { save: p.save });
    check(
      !!shown && !shown.error && !shown.svg,
      `${p.name}: shown as the picture, not outlines`,
      JSON.stringify(shown)
    );
    if (shown && !shown.error) {
      check(
        shown.tinted === !p.own &&
          shown.colourRow === !p.own &&
          shown.note === !!p.own,
        p.own
          ? `${p.name}: keeps its own colours (and says so)`
          : `${p.name}: one colour of ink: takes the colour chosen (Colour shown)`,
        JSON.stringify(shown)
      );
    }
    if (p.colour) {
      // The colour, chosen in the dialog
      await page.evaluate(() =>
        document.querySelector('.fs-dialog [id$="-image-colour"]').click()
      );
      await until(() =>
        page.evaluate(() => !!document.querySelector('#popover-layer .cp-hex'))
      );
      await page.evaluate((hex) => {
        const inp = document.querySelector('#popover-layer .cp-hex');
        inp.value = hex;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }, p.colour);
      await sleep(200);
      await page.keyboard.press('Escape');
      await sleep(200);
      const c = await page.evaluate(
        () =>
          getComputedStyle(
            document.querySelector('.fs-dialog .fs-image-preview .fs-ink-img')
          ).backgroundColor
      );
      check(
        c === 'rgb(31, 58, 147)',
        `${p.name}: the preview takes the colour chosen`,
        c
      );
    }
    if (i === 0 || p.own) {
      const r = await page.evaluate(() => {
        const b = document.querySelector('.fs-dialog').getBoundingClientRect();
        return { x: b.left, y: b.top, width: b.width, height: b.height };
      });
      await grab(r, `dialog-light-${p.name}.png`);
    }
    const placed = await addAndPlace({
      x: 60,
      y: 20 + i * 150,
      w: WIDE,
      h: 120,
    });
    check(!!placed, `${p.name}: placed on the page`);
  }

  // Dark theme: the dialog with a picture in it
  await setTheme('dark');
  await openDialog();
  await importPicture(join(src, 'white.png'));
  {
    const r = await page.evaluate(() => {
      const b = document.querySelector('.fs-dialog').getBoundingClientRect();
      return { x: b.left, y: b.top, width: b.width, height: b.height };
    });
    await grab(r, 'dialog-dark-white.png');
    await importPicture(join(src, 'colour.png'));
    await grab(r, 'dialog-dark-colour.png');
    const look = await page.evaluate(() => {
      const v = document.querySelector(
        '.fs-dialog .fs-image-preview .fs-ink-img'
      );
      return getComputedStyle(v).backgroundColor;
    });
    check(
      look === 'rgb(255, 255, 255)',
      'dark theme: a picture in its own colours is shown on white paper',
      look
    );
  }
  await page.evaluate(() =>
    [...document.querySelectorAll('.fs-dialog .dlg-actions button')]
      .find((b) => b.textContent.trim() === 'Cancel')
      .click()
  );
  await setTheme('light');

  // On the page: pictures, the right size and shape
  let items = await itemInfo();
  check(
    items.length === PICTURES.length,
    'every picture is on the page',
    `${items.length}`
  );
  const aspect =
    (made.box.x1 - made.box.x0 + 1) / (made.box.y1 - made.box.y0 + 1);
  for (const [i, p] of PICTURES.entries()) {
    const it = items[i];
    if (!it) continue;
    check(
      it.image && !it.svg && Math.abs(it.w - WIDE) < 0.5,
      `${p.name}: placed as the picture, ${WIDE} points wide`,
      JSON.stringify({ ...it, url: undefined })
    );
    // (cut to its ink: about the shape of what was drawn)
    check(
      Math.abs(it.w / it.h / aspect - 1) < 0.06,
      `${p.name}: cut to its ink`,
      `${(it.w / it.h).toFixed(3)} (drawn ${aspect.toFixed(3)})`
    );
    check(
      it.tinted === !p.own &&
        (!p.own
          ? it.colour === (p.colour ? 'rgb(31, 58, 147)' : 'rgb(0, 0, 0)')
          : true),
      p.own
        ? `${p.name}: in its own colours`
        : `${p.name}: in the colour chosen`,
      it.colour
    );
  }

  // Compared with what was drawn, at 100%, 200% and 400%
  await comparePlaced(PICTURES);

  // Resized, Undo, Redo
  await setZoom(1);
  const resize = await page.evaluate(async () => {
    const node = fsItems()[1];
    node.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 300));
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(resize.x, resize.y);
  await sleep(300);
  const handle = await page.evaluate(() => {
    const h = fsItems()[1].querySelector('.fs-handle[title^="Bottom right"]');
    const r = h?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  check(!!handle, 'a selected picture has handles to resize it');
  const w0 = (await itemInfo())[1];
  if (handle) {
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + 40, handle.y + 10, { steps: 6 });
    await page.mouse.move(handle.x + 80, handle.y + 20, { steps: 6 });
    await page.mouse.up();
    await sleep(300);
  }
  const w1 = (await itemInfo())[1];
  check(
    w1.w > w0.w * 1.3 && Math.abs(w1.w / w1.h - w0.w / w0.h) < 0.02,
    'resized from a corner: bigger, its shape kept',
    `${w0.w}×${w0.h} → ${w1.w}×${w1.h}`
  );
  await page.keyboard.down(mod);
  await page.keyboard.press('z');
  await page.keyboard.up(mod);
  await sleep(300);
  const w2 = (await itemInfo())[1];
  check(Math.abs(w2.w - w0.w) < 0.01, 'Undo: back to its size', `${w2.w}`);
  await page.keyboard.down(mod);
  await page.keyboard.down('Shift');
  await page.keyboard.press('z');
  await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
  await sleep(300);
  const w3 = (await itemInfo())[1];
  check(Math.abs(w3.w - w1.w) < 0.01, 'Redo: resized again', `${w3.w}`);
  // (at a bigger size, still sharp: compared at 200%, 1.7 times as big)
  await deselect();
  await setZoom(2);
  {
    const r = await itemRect(1);
    await sleep(1500);
    const b64 = await grab(r, 'page-200-resized.png');
    const [ok, detail] = judge(
      await page.evaluate((b) => compareSig(b, 255), b64)
    );
    check(ok, 'resized: at 200% looks as drawn', detail);
  }
  await setZoom(1);

  // Deleted, Undo
  {
    const r = await itemRect(2);
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await sleep(200);
    await page.evaluate(() => fsItems()[2].focus());
    await page.keyboard.press('Delete');
    await sleep(300);
    const n1 = (await itemInfo()).length;
    await page.keyboard.down(mod);
    await page.keyboard.press('z');
    await page.keyboard.up(mod);
    await sleep(300);
    const after = await itemInfo();
    check(
      n1 === PICTURES.length - 1 &&
        after.length === PICTURES.length &&
        after[2].image,
      'Delete removes a picture, Undo brings it back',
      `${n1}, then ${after.length}`
    );
  }

  // Its colour, changed on the page; a two-colour picture keeps its own
  {
    const r = await itemRect(0);
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await sleep(400);
    const btn = await until(() =>
      page.evaluate(() => {
        const b = document.querySelector('#side-panel .fs-style .tp-color');
        b?.click();
        return !!b;
      })
    );
    check(!!btn, 'a one-colour picture: Colour in the style panel');
    if (btn) {
      await until(() =>
        page.evaluate(() => !!document.querySelector('#popover-layer .cp-hex'))
      );
      await page.evaluate(() => {
        const inp = document.querySelector('#popover-layer .cp-hex');
        inp.value = '#b0123c';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await sleep(300);
      await page.keyboard.press('Escape');
      const c = (await itemInfo())[0].colour;
      check(c === 'rgb(176, 18, 60)', 'recoloured on the page', c);
      await page.keyboard.down(mod);
      await page.keyboard.press('z');
      await page.keyboard.up(mod);
      await sleep(300);
      const back = (await itemInfo())[0].colour;
      check(back === 'rgb(0, 0, 0)', 'Undo: its colour back', back);
    }
    const r4 = await itemRect(4);
    await page.mouse.click(r4.x + r4.width / 2, r4.y + r4.height / 2);
    await sleep(400);
    const style = await until(() =>
      page.evaluate(() => {
        const s = document.querySelector('#side-panel .fs-style');
        return s && /Signature/i.test(s.textContent)
          ? { colour: !!s.querySelector('.tp-color'), text: s.textContent }
          : null;
      })
    );
    check(
      !!style && !style.colour && /keeps its own colours/.test(style.text),
      'a two-colour picture: no Colour, says it keeps its own',
      style?.text?.slice(0, 120)
    );
    await deselect();
  }

  // Saved: as the picture
  {
    const raw = await page.evaluate((k) => localStorage.getItem(k), STORE);
    const list = JSON.parse(raw ?? '[]');
    check(
      list.length === 2 &&
        list.every(
          (s) =>
            s.data === '' &&
            s.image?.src?.startsWith('data:image/png;base64,') &&
            s.image.width > 0
        ),
      'saved signatures: kept as the picture (PNG)',
      list
        .map((s) => `${s.description} ${s.image?.width}×${s.image?.height}`)
        .join(', ')
    );
    check(
      list.every((s) => s.image.src.length <= 400000),
      'saved pictures fit the app’s storage (400,000 characters at most each)',
      list.map((s) => s.image.src.length).join(', ')
    );
    check(
      list.every((s) => Math.abs(s.image.width / refW - 1) < 0.03),
      'saved at full size (as wide as the ink drawn)',
      `${list.map((s) => s.image.width).join(', ')} (drawn ${refW})`
    );
    check(
      list[1]?.color === '#1f3a93' && list[1]?.image?.tint === true,
      'the photo: saved with its colour, taking a colour',
      `${list[1]?.color} ${list[1]?.image?.tint}`
    );
    const cards = await page.evaluate(() =>
      [
        ...fsPanel()
          .querySelectorAll('.fs-saved-panel')[0]
          .querySelectorAll('.fs-card'),
      ].map((c) => ({
        image: !!c.querySelector('.fs-card-preview .fs-ink-img'),
        name: c.querySelector('.fs-card-name')?.textContent,
      }))
    );
    check(
      cards.length === 2 && cards.every((c) => c.image),
      'the left panel shows the saved pictures',
      JSON.stringify(cards)
    );
  }

  // A typed signature, saved and placed as before (outlines)
  await deselect();
  await setZoom(0.5);
  {
    await openDialog();
    await page.evaluate(() => {
      const d = document.querySelector('.fs-dialog');
      d.querySelector('[role="tab"][id$="-tab-type"]').click();
      const inp = d.querySelector('.fs-type-input');
      inp.value = 'Pat Lee';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const box = d.querySelector('input[type="checkbox"]');
      if (!box.checked) box.click();
    });
    const placed = await addAndPlace({ x: 380, y: 40, w: WIDE, h: 120 });
    const last = (await itemInfo()).at(-1);
    check(
      !!placed && last?.svg && !last.image,
      'a typed signature: placed as outlines, as before'
    );
  }

  // Used again: the saved photo signature, looking the same
  {
    const before = (await itemInfo())[3];
    // (clicked with the mouse: picked, then placed where the page is)
    const card = await page.evaluate(() => {
      const b = fsPanel()
        .querySelectorAll('.fs-saved-panel')[0]
        .querySelectorAll('.fs-card-use')[1];
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.click(card.x, card.y);
    await sleep(300);
    const placed = await placeBox({ x: 380, y: 200, w: WIDE, h: 120 });
    const again = (await itemInfo()).at(-1);
    check(
      !!placed &&
        again?.image &&
        again.url === before.url &&
        again.colour === before.colour,
      'a saved picture used again: the same picture, the same colour',
      `${again?.colour}`
    );
    check(
      Math.abs(again.w / again.h - before.w / before.h) < 0.01,
      'used again: the same shape',
      `${again.w}×${again.h}`
    );
    const cards = await page.evaluate(() =>
      [
        ...fsPanel()
          .querySelectorAll('.fs-saved-panel')[0]
          .querySelectorAll('.fs-card'),
      ].map((c) =>
        c.querySelector('.fs-card-preview .fs-ink-img')
          ? 'picture'
          : c.querySelector('svg')
            ? 'outlines'
            : '?'
      )
    );
    check(
      cards.join() === 'picture,picture,outlines',
      'saved: two pictures and a typed signature, each shown',
      cards.join()
    );
  }

  // Pictures of the saved signatures (the left panel, the toolbar's list)
  for (const theme of ['light', 'dark']) {
    await setTheme(theme);
    const r = await page.evaluate(() => {
      const b = fsPanel()
        .querySelectorAll('.fs-saved-panel')[0]
        .getBoundingClientRect();
      return {
        x: b.left - 4,
        y: b.top - 4,
        width: b.width + 8,
        height: b.height + 8,
      };
    });
    await grab(r, `saved-panel-${theme}.png`);
    const opened = await page.evaluate(() => {
      const b = document.querySelector(
        '#quickbar .qb-btn[aria-label="Signature"]'
      );
      b?.click();
      return !!b;
    });
    if (opened) {
      const list = await until(() =>
        page.evaluate(() => {
          const l = document.querySelector('#popover-layer .fs-saved');
          if (!l) return null;
          const b = l.getBoundingClientRect();
          return {
            rect: {
              x: b.left - 6,
              y: b.top - 6,
              width: b.width + 12,
              height: b.height + 12,
            },
            pictures: l.querySelectorAll('.fs-saved-preview .fs-ink-img')
              .length,
          };
        })
      );
      if (list) {
        await grab(list.rect, `saved-list-${theme}.png`);
        check(
          list.pictures === 2,
          `${theme} theme: the toolbar's list shows the saved pictures`,
          `${list.pictures}`
        );
      } else check(false, `${theme} theme: the toolbar's saved list opens`);
      await page.keyboard.press('Escape');
      await sleep(300);
      await page.keyboard.press('Escape');
    }
  }
  await setTheme('light');
  await deselect();
  {
    await setZoom(0.5);
    const r = await page.evaluate(() => {
      const p = fsPage(0);
      return {
        x: p.left,
        y: p.top,
        width: p.width,
        height: Math.min(p.height, innerHeight - p.top),
      };
    });
    await grab(r, 'page-50-all.png');
  }

  // Done: into the document, as images
  const before = await itemInfo();
  await page.evaluate(() => fsPanel().querySelector('.tp-run').click());
  check(
    !!(await until(async () => /Added 7 items/.test(await toasts()), 30000)),
    'Done adds them to the document',
    await toasts()
  );
  // (drawn by the app's own renderer now, from what's in the file)
  await ready();
  await sleep(1500);
  await setZoom(4);
  console.log(
    `  (zoom ${await page.evaluate(() => window.__acro.viewer.zoom(fsTab()))})`
  );
  for (const i of [0, 3, 4]) await compareAdded(PICTURES[i], before[i]);

  // Save As
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down(mod);
  await page.keyboard.down('Shift');
  await page.keyboard.press('s');
  await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
  check(
    !!(await until(async () => /Saved Sign/.test(await toasts()), 30000)),
    'Save As saves it'
  );
  saved = join(out, 'Sign.pdf');
  await sleep(500);

  // The saved file, as pdf-lib reads it: Stamps drawing images
  {
    const doc = await PDFDocument.load(readFileSync(saved));
    const annots = doc.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    const found = [];
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i, PDFDict);
      const ap = a.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'));
      const xo = ap.dict
        .lookupMaybe(PDFName.of('Resources'), PDFDict)
        ?.lookupMaybe(PDFName.of('XObject'), PDFDict);
      const im = xo?.lookup(PDFName.of('Im0'));
      found.push({
        subtype: a.get(PDFName.of('Subtype'))?.toString(),
        image: im instanceof PDFRawStream,
        w: im?.dict.get(PDFName.of('Width'))?.asNumber?.(),
        smask: !!im?.dict.get(PDFName.of('SMask')),
      });
    }
    const pics = found.filter((f) => f.image);
    check(
      found.length === 7 &&
        found.every((f) => f.subtype === '/Stamp') &&
        pics.length === 6,
      'saved: 7 Stamp annotations, 6 drawing a picture (and the typed one its outlines)',
      JSON.stringify(
        found.map((f) => `${f.subtype}${f.image ? ` ${f.w}px` : ''}`)
      )
    );
    check(
      pics.every((f) => f.smask),
      'saved: each picture keeps its transparency (a soft mask)'
    );
  }
} catch (e) {
  check(false, `the run: ${e?.stack ?? e}`);
}

/* Another reader: PyMuPDF ---------------------------------------------- */

const py = spawnSync('python', ['-I', '-c', 'import pymupdf'], {
  encoding: 'utf8',
});
if (!saved) {
  check(false, 'nothing saved to read');
} else if (py.status !== 0) {
  console.log(
    'skip PyMuPDF is not installed: the saved file was not read by it'
  );
} else {
  const script = join(root, 'read.py');
  writeFileSync(
    script,
    `import json, sys, pymupdf
doc = pymupdf.open(sys.argv[1])
out = sys.argv[2]
res = {"images": [], "annots": []}
def key(x, k):
    try:
        return doc.xref_get_key(x, k)
    except Exception:
        # (a free object)
        return ("null", "null")
masks = {key(y, "SMask")[1] for y in range(1, doc.xref_length())}
for x in range(1, doc.xref_length()):
    if key(x, "Subtype")[1] != "/Image" or key(x, "Width")[0] == "null":
        continue
    sm = key(x, "SMask")
    # (a soft mask itself)
    if f"{x} 0 R" in masks:
        continue
    info = {"xref": x, "w": int(key(x, "Width")[1]), "h": int(key(x, "Height")[1]),
            "cs": key(x, "ColorSpace")[1], "smask": sm[1] if sm[0] != "null" else None}
    if info["smask"]:
        m = int(info["smask"].split()[0])
        pix = pymupdf.Pixmap(doc, m)
        s = pix.samples
        info["soft"] = sum(1 for v in s if 20 < v < 235)
        info["mask_w"] = pix.width
    res["images"].append(info)
page = doc[0]
for i, a in enumerate(page.annots()):
    r = a.rect
    entry = {"type": a.type[1], "content": a.info.get("content", ""), "rect": [r.x0, r.y0, r.x1, r.y1], "png": {}}
    for z in (1, 2, 4, 8):
        clip = pymupdf.Rect(r)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(z, z), clip=clip, annots=True, alpha=False)
        p = f"{out}/mupdf-{i}-{z}.png"
        pix.save(p)
        entry["png"][str(z)] = p
    res["annots"].append(entry)
print(json.dumps(res))
`
  );
  const r = spawnSync('python', ['-I', script, saved, shots], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  let res = null;
  try {
    res = JSON.parse(r.stdout);
  } catch {
    check(false, 'PyMuPDF read the saved file', r.stderr.slice(-400));
  }
  if (res) {
    const refW = await page.evaluate(
      () => __sigRef.box.x1 - __sigRef.box.x0 + 1
    );
    const pics = res.images.filter((i) => i.smask);
    check(
      pics.length >= 5,
      'PyMuPDF: the pictures are images in the file, each with a soft mask',
      res.images
        .map((i) => `${i.w}×${i.h}${i.smask ? ' +mask' : ''}`)
        .join(', ')
    );
    check(
      pics.every((i) => Math.abs(i.w / refW - 1) < 0.03 && i.mask_w === i.w),
      'PyMuPDF: each at full size (as wide as the ink drawn)',
      `${pics.map((i) => i.w).join(', ')} (drawn ${refW})`
    );
    check(
      pics.every((i) => i.soft > 2000),
      'PyMuPDF: soft edges (many pixels partly see-through)',
      pics.map((i) => i.soft).join(', ')
    );
    const order = [...PICTURES, null, PICTURES[3]];
    check(
      res.annots.length === 7 && res.annots.every((a) => a.type === 'Stamp'),
      'PyMuPDF: 7 stamps on the page',
      res.annots.map((a) => `${a.type} ${a.content}`).join(', ')
    );
    for (const [i, a] of res.annots.entries()) {
      const p = order[i];
      if (!p) continue;
      for (const z of ['1', '2', '4', '8']) {
        const b64 = readFileSync(a.png[z]).toString('base64');
        const result = await page.evaluate(
          (b, d) => compareSig(b, d),
          b64,
          p.ink
        );
        const [ok, detail] =
          z === '1'
            ? [
                result.mae <= result.bestMae + 0.05 && result.line >= 0.95,
                JSON.stringify(result),
              ]
            : judge(result, p.photo || p.jpeg);
        check(
          ok,
          `PyMuPDF: ${a.content} at ${Number(z) * 100}% looks as drawn`,
          detail
        );
      }
    }
  }
}

// Reopened in the app
if (saved) {
  try {
    await app.openFile(saved);
    await sleep(2500);
    check(!!(await ready()), 'the saved file reopens');
  } catch (e) {
    check(false, `reopening: ${e?.message ?? e}`);
  }
}

await stop(profile);

/* The pictures a user tried (#100) -------------------------------------- */

/** The name as a vector drawing: its letters' outlines as paths (from the
 *  font makePictures writes it in, where it writes it) and the underline;
 *  `size`: its width and height attributes ('' for only a viewBox) */
function signatureSvg(size) {
  const fontkit = require('../../node_modules/fontkit');
  const font = fontkit.openSync(
    fileURLToPath(
      new URL(
        '../../public/pdfjs-viewer/standard_fonts/AlexBrush.ttf',
        import.meta.url
      )
    )
  );
  const k = 210 / font.unitsPerEm;
  const run = font.layout('Clara Nadal');
  const d = [];
  let pen = 110;
  run.glyphs.forEach((g, i) => {
    const at = run.positions[i];
    const pt = (x, y) =>
      `${+(pen + (at.xOffset + x) * k).toFixed(2)} ${+(330 - (at.yOffset + y) * k).toFixed(2)}`;
    for (const { command, args } of g.path.commands) {
      const pts = [];
      for (let j = 0; j < args.length; j += 2)
        pts.push(pt(args[j], args[j + 1]));
      const op = {
        moveTo: 'M',
        lineTo: 'L',
        quadraticCurveTo: 'Q',
        bezierCurveTo: 'C',
        closePath: 'Z',
      }[command];
      d.push(`${op}${pts.join(' ')}`);
    }
    pen += at.xAdvance * k;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 1400 460">
  <path fill="#000" d="${d.join('')}"/>
  <path fill="none" stroke="#000" stroke-width="2.5" d="M120 400H1280"/>
</svg>
`;
}

/** A PNG marked as scanned at this many dots per inch (a pHYs chunk, after
 *  its header) */
function pngAtDpi(png, dpi) {
  const ppm = Math.round(dpi / 0.0254);
  const body = Buffer.alloc(13);
  body.write('pHYs', 0, 'latin1');
  body.writeUInt32BE(ppm, 4);
  body.writeUInt32BE(ppm, 8);
  body[12] = 1;
  const chunk = Buffer.alloc(21);
  chunk.writeUInt32BE(9, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), 17);
  // (the signature, 8 bytes, then the header chunk, 25)
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
}

const USER_DOC = join(src, 'User.pdf');
writeFileSync(USER_DOC, readFileSync(DOC));
const USER = [
  // (`from`, set below: the picture itself, for the low-resolution one
  // and the drawings: the best it can look is that at the size shown;
  // `wide`: how wide it's kept, against the ink drawn, at least and at
  // most)
  { name: 'low.jpg', ink: 255, jpeg: true, low: true, wide: [0.29, 0.31] },
  { name: 'hi-transparent.png', ink: 255, wide: [1.3, 2000] },
  { name: 'hi-white.png', ink: 255, wide: [1.3, 2000] },
  { name: 'paths.svg', ink: 255, wide: [1.3, 2000] },
  { name: 'viewbox.svg', ink: 255, wide: [1.3, 2000] },
];
/** An import at most this long (ms) */
const QUICK = 8000;
/** The longest side a picture is kept at (sign-pdf-image.ts MAX_SIDE) */
const MAX_SIDE = 2000;

profile = await start('profile-user', USER_DOC);
try {
  check(!!(await ready()), 'user pictures: the document opened');
  await sleep(1500);
  check(await openTool('Fill & Sign'), 'user pictures: Fill & Sign opens');
  await setTheme('light');
  const made = await page.evaluate(async () => {
    const { box } = await makePictures();
    return { box, files: makeUserPictures() };
  });
  const refW = made.box.x1 - made.box.x0 + 1;
  for (const [name, b64] of Object.entries(made.files)) {
    let bytes = Buffer.from(b64, 'base64');
    if (name.startsWith('hi-')) bytes = pngAtDpi(bytes, 600);
    writeFileSync(join(src, name), bytes);
  }
  USER[0].from = `data:image/jpeg;base64,${made.files['low.jpg']}`;
  // (in mm, as drawing programs size them; and with only a viewBox)
  for (const [i, name, size] of [
    [3, 'paths.svg', 'width="148mm" height="48.629mm"'],
    [4, 'viewbox.svg', ''],
  ]) {
    const svg = signatureSvg(size);
    writeFileSync(join(src, name), svg);
    USER[i].from =
      `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  }

  await setZoom(0.5);
  for (const [i, p] of USER.entries()) {
    check(!!(await openDialog()), `${p.name}: the dialog opens`);
    if (i === 0) {
      // (set once the types the app reads are known)
      const accept = await until(
        () =>
          page.evaluate(
            () =>
              document.querySelector(
                '.fs-dialog .fs-pad-image input[type="file"]'
              ).accept
          ),
        5000
      );
      check(
        /image\/svg\+xml|\.svg/.test(accept) &&
          /image\/png/.test(accept) &&
          /image\/jpeg/.test(accept),
        'choosing a picture offers SVG, PNG and JPEG files',
        accept
      );
    }
    const shown = await importPicture(join(src, p.name), { save: true });
    check(
      !!shown && !shown.error && !shown.svg && shown.tinted,
      `${p.name}: shown as the picture (one colour of ink), not outlines`,
      JSON.stringify(shown)
    );
    check(
      !!shown && shown.ms <= QUICK,
      `${p.name}: imported quickly`,
      `${shown?.ms} ms`
    );
    check(
      !!(await addAndPlace({ x: 60, y: 20 + i * 150, w: WIDE, h: 120 })),
      `${p.name}: placed on the page`
    );
  }

  // Saved: each the picture, as big as it should be, small enough to keep
  {
    const list = JSON.parse(
      (await page.evaluate((k) => localStorage.getItem(k), STORE)) ?? '[]'
    );
    console.log(
      `  (saved: ${list
        .map(
          (s) =>
            `${s.description} ${s.image?.width}×${s.image?.height}, ${s.image?.src.length} characters`
        )
        .join('; ')}; the ink drawn ${refW} px wide)`
    );
    check(
      list.length === USER.length &&
        list.every((s) => s.image?.src?.startsWith('data:image/png;base64,')),
      'user pictures: each saved as the picture (PNG)',
      `${list.length}`
    );
    check(
      list.every((s) => s.image && s.image.src.length <= 400000),
      'user pictures: each fits the app’s storage (400,000 characters at most)',
      list.map((s) => s.image?.src.length).join(', ')
    );
    for (const p of USER) {
      const s = list.find((x) => x.description === p.name)?.image;
      const [lo, hi] = p.wide;
      check(
        !!s &&
          s.width >= refW * lo &&
          s.width <= Math.min(refW * hi, MAX_SIDE) &&
          s.height <= MAX_SIDE,
        p.low
          ? `${p.name}: saved at its own size (not made bigger or smaller)`
          : `${p.name}: saved big enough to stay sharp, at most ${MAX_SIDE} px across`,
        s ? `${s.width}×${s.height} (the ink drawn ${refW} px wide)` : 'none'
      );
    }
  }

  // On the page, compared with what was drawn
  {
    const items = await itemInfo();
    check(
      items.length === USER.length &&
        items.every((it) => it.image && !it.svg && it.tinted),
      'user pictures: each placed as the picture',
      `${items.length}`
    );
  }
  await comparePlaced(USER);

  // Added to the document and saved: each an image no bigger than kept
  await setZoom(1);
  const before = await itemInfo();
  await page.evaluate(() => fsPanel().querySelector('.tp-run').click());
  check(
    !!(await until(async () => /Added 5 items/.test(await toasts()), 30000)),
    'user pictures: Done adds them to the document',
    await toasts()
  );
  await ready();
  await sleep(1500);
  await setZoom(4);
  for (const i of [0, 2, 4]) await compareAdded(USER[i], before[i]);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down(mod);
  await page.keyboard.down('Shift');
  await page.keyboard.press('s');
  await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
  check(
    !!(await until(async () => /Saved User/.test(await toasts()), 30000)),
    'user pictures: Save As saves it'
  );
  await sleep(500);
  const file = readFileSync(join(out, 'User.pdf'));
  const doc = await PDFDocument.load(file);
  const annots = doc.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
  const found = [];
  for (let i = 0; i < annots.size(); i++) {
    const ap = annots
      .lookup(i, PDFDict)
      .lookup(PDFName.of('AP'), PDFDict)
      .lookup(PDFName.of('N'));
    const im = ap.dict
      .lookupMaybe(PDFName.of('Resources'), PDFDict)
      ?.lookupMaybe(PDFName.of('XObject'), PDFDict)
      ?.lookup(PDFName.of('Im0'));
    found.push({
      w: im?.dict.get(PDFName.of('Width'))?.asNumber?.(),
      h: im?.dict.get(PDFName.of('Height'))?.asNumber?.(),
      smask: !!im?.dict.get(PDFName.of('SMask')),
    });
  }
  check(
    found.length === USER.length &&
      found.every((f) => f.w <= MAX_SIDE && f.h <= MAX_SIDE && f.smask) &&
      file.length < 3_000_000,
    `user pictures: saved as ${USER.length} images with soft masks, each at most ${MAX_SIDE} px, the file under 3 MB`,
    `${found.map((f) => `${f.w}×${f.h}`).join(', ')}; ${file.length} bytes`
  );
} catch (e) {
  check(false, `user pictures: ${e?.stack ?? e}`);
}
await stop(profile);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
