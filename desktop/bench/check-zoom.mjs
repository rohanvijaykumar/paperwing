/**
 * Zooming, every way (wheel-zoom.ts and the viewer's zoom):
 *  - Ctrl (⌘) + mouse wheel: each notch one even step, out and back in,
 *    never jumping to the smallest zoom; several notches add up evenly
 *  - a high-resolution wheel (a notch in eighths) zooms the same
 *  - the page eases to each step (several frames, no overshoot)
 *  - the point under the mouse stays under it (up and down; across, a page
 *    narrower than the window stays centred, as in Acrobat)
 *  - it stops at the smallest and largest zoom, also while previewing
 *  - a trackpad pinch (ctrlKey without the Ctrl key held) follows the
 *    fingers, a quick one too (9% an event, as when the browser merges
 *    events while the page is busy drawing)
 *  - the wheel without Ctrl scrolls; Ctrl + wheel over the panels and rail
 *    zooms nothing (nor the app itself)
 *  - Ctrl+= / Ctrl+-, the rail's zoom buttons, and the zoom menu
 *  - a page smaller than the window sits in the middle, up and down too;
 *    zooming out it eases there, and no zoom jumps the page when it's done
 *    (as painted, frame by frame: the viewer's 'centred pages' and 'zoom
 *    preview centre' patches)
 *  - after one notch the page is drawn sharp again soon (the preview only
 *    stretches its picture), and through a long wheel spin or pinch it's
 *    drawn sharp all along, without jumping: 'zoom drawn as it goes'
 *  - sharp in every frame (no picture on the screen shown bigger than its
 *    pixels): a notch in, five notches in (zoom-reserve.ts: drawn ahead
 *    while the view stood still; the 'zoom drawn ahead' patch), and a zoom
 *    out uncovers what was drawn around the screen, not the viewer's
 *    low-resolution picture. Nothing drawn ahead shows at rest.
 * Shortcuts use ⌘ on macOS, Ctrl elsewhere.
 *   node bench/check-zoom.mjs
 */
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const mac = process.platform === 'darwin';
const MOD = mac ? 'Meta' : 'Control';
const STEP = 1.15;
/** One wheel notch as the bench sends it (deltaY 100): a Mac counts 40 px
 *  a notch (wheel-zoom.ts) */
const NOTCH = mac ? STEP ** 2.5 : STEP;
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const near = (a, b, tol = 0.02) => Math.abs(a / b - 1) < tol;

const file = fileURLToPath(
  new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
);
const app = await launch({ args: [file] });
const { page } = app;
const cdp = await page.createCDPSession();
// BENCH_CPU_SLOW=6: a computer six times slower (frames late, as on CI's
// Macs), where the zoom preview once overshot the smallest zoom
// BENCH_DRAW_SLOW=1: drawing itself is slow (CI's Mac virtual machines
// have no real graphics). On a slow computer or with slow drawing, how
// soon the page is sharp is shown but not counted; that it zooms where it
// should, follows the fingers and never jumps still is
const slowDrawing =
  Number(process.env.BENCH_CPU_SLOW) > 1 || process.env.BENCH_DRAW_SLOW === '1';
const checkSharp = (ok, what, detail = '') =>
  ok || !slowDrawing
    ? check(ok, what, detail)
    : console.log(`note ${what} (slow drawing, not counted): ${detail}`);
if (Number(process.env.BENCH_CPU_SLOW) > 1)
  await cdp.send('Emulation.setCPUThrottlingRate', {
    rate: Number(process.env.BENCH_CPU_SLOW),
  });
await page.waitForFunction(
  () =>
    document.querySelector('#view-doc.is-active') &&
    !document.querySelector('#doc-stage.is-loading'),
  { timeout: 30000 }
);
await sleep(2500);

const zoom = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const id = [...v.docIds.keys()][0];
    return v.zoom(id);
  });
const setZoom = async (z) => {
  await page.evaluate((z) => {
    const v = window.__acro.viewer;
    v.setZoom([...v.docIds.keys()][0], z);
  }, z);
  await settled();
};
const area = await page.evaluate(() => {
  const r = window.__acro.viewer.scrollArea().getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
});
const mid = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
await page.mouse.move(mid.x, mid.y);

/** Wheel events with the zoom key held, then the zoom once committed */
async function wheel(deltas, gap = 40) {
  await page.keyboard.down(MOD);
  for (const deltaY of deltas) {
    await page.mouse.wheel({ deltaY });
    await sleep(gap);
  }
  await page.keyboard.up(MOD);
  return settled();
}
/** The zoom once it's committed: no preview showing, and the same for a
 *  moment (eased, then committed 150 ms after the last event; later on a
 *  slow computer) */
async function settled() {
  let last = null;
  let same = 0;
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    const now = await page.evaluate(() => {
      const area = window.__acro.viewer.scrollArea();
      const previewing = [
        ...area.querySelectorAll(':scope > *, :scope > * > *'),
      ].some((e) => /scale\(/.test(e.style.transform));
      const v = window.__acro.viewer;
      return previewing ? null : v.zoom([...v.docIds.keys()][0]);
    });
    same = now !== null && now === last ? same + 1 : 0;
    last = now;
    if (same >= 4) break;
  }
  return last ?? zoom();
}
const notches = (n, dir, gap) => wheel(Array(n).fill(100 * dir), gap);

// One notch out and back
await setZoom(1);
const start = await zoom();
const out1 = await notches(1, 1);
check(
  near(out1, start / NOTCH),
  'one notch out: one even step, not the smallest zoom',
  `${start} -> ${out1} (want ${(start / NOTCH).toFixed(3)})`
);
const in1 = await notches(1, -1);
check(near(in1, start), 'one notch in: back where it was', `${in1}`);

// Five notches each way, quickly (they add up)
const out5 = await notches(5, 1);
check(
  near(out5, Math.max(0.2, start / NOTCH ** 5), 0.03),
  'five notches out add up evenly',
  `${out5} (want ${Math.max(0.2, start / NOTCH ** 5).toFixed(3)})`
);
const in5 = await notches(5, -1);
// (back to where five notches out got to: at the smallest zoom, short of
// where it started)
const back5 = Math.min(60, out5 * NOTCH ** 5);
check(
  near(in5, back5, 0.03),
  'five notches in: back again',
  `${in5} (want ${back5.toFixed(3)})`
);

// A high-resolution wheel: a notch in eighths
await setZoom(1);
const hires = await wheel(Array(8).fill(12.5), 8);
check(
  near(hires, 1 / NOTCH, 0.03),
  'a high-resolution wheel: eight parts make one step',
  `${hires}`
);

// The preview eases: record the page's scale every frame during a notch
await setZoom(1);
await page.evaluate(() => {
  const area = window.__acro.viewer.scrollArea();
  window.__scales = [];
  const t0 = performance.now();
  const rec = () => {
    const el = [...area.querySelectorAll(':scope > *, :scope > * > *')].find(
      (e) => /scale\(/.test(e.style.transform)
    );
    const m = /scale\(([\d.]+)\)/.exec(el?.style.transform ?? '');
    window.__scales.push(m ? Number(m[1]) : 1);
    if (performance.now() - t0 < 600) requestAnimationFrame(rec);
  };
  requestAnimationFrame(rec);
});
await page.keyboard.down(MOD);
await page.mouse.wheel({ deltaY: -100 });
await page.keyboard.up(MOD);
await sleep(900);
const scales = await page.evaluate(() => window.__scales);
const shown = scales.filter((s) => s !== 1);
const distinct = new Set(shown.map((s) => s.toFixed(3)));
const monotonic = shown.every((s, i) => !i || s >= shown[i - 1] - 1e-4);
check(
  distinct.size >= 4 && monotonic && Math.max(...shown) <= NOTCH + 0.005,
  'a notch eases in over several frames, without overshooting',
  `${distinct.size} steps, up to ${Math.max(...shown, 1).toFixed(3)}`
);
const landed = await settled();
check(near(landed, NOTCH), 'and lands on the step', `${landed}`);

// The point under the mouse stays put: a word's place before and after
await setZoom(1);
const spot = { x: area.x + area.w * 0.3, y: area.y + area.h * 0.35 };
await page.mouse.move(spot.x, spot.y);
const pagePoint = () =>
  page.evaluate(({ x, y }) => {
    const area = window.__acro.viewer.scrollArea();
    const pg = [...area.querySelectorAll('[data-page-index]')].find((p) => {
      const r = p.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    if (!pg) return null;
    const r = pg.getBoundingClientRect();
    return {
      i: pg.dataset.pageIndex,
      fx: (x - r.left) / r.width,
      fy: (y - r.top) / r.height,
    };
  }, spot);
const before = await pagePoint();
await notches(3, -1);
const after = await pagePoint();
check(
  before &&
    after &&
    before.i === after.i &&
    Math.abs(before.fy - after.fy) < 0.03,
  'the point under the mouse stays under it',
  JSON.stringify({ before, after })
);
await page.mouse.move(mid.x, mid.y);

// The limits: far out stops at the smallest zoom, never below while
// previewing either
await setZoom(0.3);
await page.evaluate(() => {
  const area = window.__acro.viewer.scrollArea();
  window.__minScale = 1;
  const t0 = performance.now();
  const rec = () => {
    for (const e of area.querySelectorAll(':scope > *, :scope > * > *')) {
      const m = /scale\(([\d.]+)\)/.exec(e.style.transform);
      if (m) window.__minScale = Math.min(window.__minScale, Number(m[1]));
    }
    if (performance.now() - t0 < 1500) requestAnimationFrame(rec);
  };
  requestAnimationFrame(rec);
});
const floor = await notches(10, 1);
const minScale = await page.evaluate(() => window.__minScale);
check(
  near(floor, 0.2, 0.01) && 0.3 * minScale >= 0.2 - 0.005,
  'far out: stops at 20%, the preview too',
  `${floor}, preview down to ${(0.3 * minScale).toFixed(3)}`
);
await setZoom(50);
const ceiling = await notches(10, -1);
check(near(ceiling, 60, 0.01), 'far in: stops at 6000%', `${ceiling}`);

// A trackpad pinch: ctrlKey set, the Ctrl key not held; small deltas
await setZoom(1);
for (let i = 0; i < 10; i++) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: mid.x,
    y: mid.y,
    deltaX: 0,
    deltaY: -3,
    modifiers: 2, // Ctrl, as the browser marks a pinch
  });
  await sleep(16);
}
const pinched = await settled();
check(
  near(pinched, Math.exp(0.3), 0.03),
  'a pinch follows the fingers',
  `${pinched} (want ${Math.exp(0.3).toFixed(3)})`
);
await setZoom(1);
for (let i = 0; i < 15; i++) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: mid.x,
    y: mid.y,
    deltaX: 0,
    deltaY: -9,
    modifiers: 2,
  });
  await sleep(16);
}
const quick = await settled();
check(
  near(quick, Math.exp(1.35), 0.03),
  'a quick pinch follows the fingers too',
  `${quick} (want ${Math.exp(1.35).toFixed(3)})`
);

// The wheel alone scrolls (zoomed in, from the top)
await setZoom(2);
await page.evaluate(() => (window.__acro.viewer.scrollArea().scrollTop = 0));
await sleep(300);
const top0 = await page.evaluate(
  () => window.__acro.viewer.scrollArea().scrollTop
);
await page.mouse.wheel({ deltaY: 300 });
await sleep(600);
const top1 = await page.evaluate(
  () => window.__acro.viewer.scrollArea().scrollTop
);
check(
  top1 > top0 && near(await zoom(), 2),
  'the wheel alone scrolls, no zoom',
  `${top0} -> ${top1}`
);

// Ctrl + wheel over the rail and the panel: no zoom, and the app's own
// size stays
await setZoom(1);
const appWidth = () =>
  page.evaluate(() => [innerWidth, devicePixelRatio, visualViewport.scale]);
const size0 = await appWidth();
for (const sel of ['#right-rail', '#globalbar']) {
  const r = await page.evaluate((s) => {
    const b = document.querySelector(s).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, sel);
  await page.mouse.move(r.x, r.y);
  await wheel([100, 100, -100]);
}
await page.mouse.move(mid.x, mid.y);
check(
  near(await zoom(), 1) &&
    JSON.stringify(await appWidth()) === JSON.stringify(size0),
  'Ctrl + wheel outside the page zooms nothing',
  JSON.stringify({ zoom: await zoom(), size: await appWidth() })
);

// Keyboard, rail buttons, zoom menu
await setZoom(1);
await page.keyboard.down(MOD);
await page.keyboard.press('Equal');
await page.keyboard.up(MOD);
await sleep(700);
const kIn = await zoom();
await page.keyboard.down(MOD);
await page.keyboard.press('Minus');
await page.keyboard.up(MOD);
await sleep(700);
const kOut = await zoom();
check(
  kIn > 1 && kIn <= 1.25 && near(kOut, 1),
  'keyboard zoom in and out',
  `${kIn}, ${kOut}`
);
await page.click('#right-rail [aria-label="Zoom in"]');
await sleep(700);
const bIn = await zoom();
await page.click('#right-rail [aria-label="Zoom out"]');
await sleep(700);
const bOut = await zoom();
check(bIn > 1 && near(bOut, 1), 'the rail’s zoom buttons', `${bIn}, ${bOut}`);
await page.click('#right-rail .rr-zoom');
await sleep(400);
await page.keyboard.type('80');
await page.keyboard.press('Enter');
await sleep(800);
check(near(await zoom(), 0.8), 'the zoom menu: 80%', `${await zoom()}`);

// Centred, and no jumps: where the first page is painted, frame by frame
// (measured after layout and the viewer's own frame callbacks)
const record = () =>
  page.evaluate(() => {
    window.__frames = [];
    const dummy = document.body.appendChild(document.createElement('div'));
    dummy.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
    const v = window.__acro.viewer;
    const ro = new ResizeObserver(() => {
      const a = v.scrollArea().getBoundingClientRect();
      const p = v.shadow().querySelector('[data-page-index="0"]');
      if (!p) return;
      const r = p.getBoundingClientRect();
      window.__frames.push({
        cx: r.left + r.width / 2 - (a.left + a.width / 2),
        cy: r.top + r.height / 2 - (a.top + a.height / 2),
        top: r.top,
        left: r.left,
        w: r.width,
        h: r.height,
        ah: a.height,
      });
    });
    ro.observe(dummy);
    let flip = false;
    const loop = () => {
      flip = !flip;
      dummy.style.width = flip ? '2px' : '1px';
      if (window.__frames.length < 600) requestAnimationFrame(loop);
      else (ro.disconnect(), dummy.remove());
    };
    requestAnimationFrame(loop);
  });
const frames = () => page.evaluate(() => window.__frames.splice(0));
/** The biggest move of a frame in which the page didn't change size: the
 *  zoom being done (a frame of the preview changes its size) */
const jump = (fs) => {
  let worst = 0;
  let at = 0;
  for (let i = 1; i < fs.length; i++)
    if (Math.abs(fs[i].w - fs[i - 1].w) < 1.5) {
      const d = Math.max(
        Math.abs(fs[i].top - fs[i - 1].top),
        Math.abs(fs[i].left - fs[i - 1].left)
      );
      if (d > worst) [worst, at] = [d, i];
    }
  // ZOOM_DEBUG=1: the frames around the worst one
  if (process.env.ZOOM_DEBUG && worst > 2)
    console.log(
      fs
        .slice(Math.max(0, at - 4), at + 3)
        .map((f) =>
          ['left', 'top', 'w', 'h']
            .map((k) => `${k}=${Math.round(f[k])}`)
            .join(' ')
        )
        .join(' | ')
    );
  return Math.round(worst);
};
await setZoom(0.4);
await sleep(300);
await record();
await sleep(200);
let fs = await frames();
let f = fs.at(-1);
check(
  f && Math.abs(f.cx) <= 2 && Math.abs(f.cy) <= 2,
  'a page smaller than the window sits in the middle, both ways',
  JSON.stringify(f && { cx: Math.round(f.cx), cy: Math.round(f.cy) })
);
// Out from a page taller than the window, the mouse near the top
await setZoom(1);
await page.mouse.move(mid.x - area.w / 4, area.y + 80);
await record();
await notches(4, 1);
fs = await frames();
f = fs.at(-1);
check(
  f.h < f.ah && Math.abs(f.cx) <= 2 && Math.abs(f.cy) <= 2 && jump(fs) <= 2,
  'zooming out: the page eases to the middle, no jump when done',
  JSON.stringify({ cx: Math.round(f.cx), cy: Math.round(f.cy), jump: jump(fs) })
);
// And back in past the window's height: no jump between notches either
await record();
await notches(5, -1);
fs = await frames();
check(
  fs.at(-1).h > fs.at(-1).ah && jump(fs) <= 2,
  'zooming in: no jump between notches or when done',
  JSON.stringify({ jump: jump(fs) })
);
await page.mouse.move(mid.x, mid.y);

// Sharp in every frame: each painted frame, the points of the scroll area
// on a page, and the picture on top at each (the last img there in the
// page): none shown bigger than its pixels (3% allowed)
const meter = () =>
  page.evaluate(() => {
    window.__bf = [];
    const v = window.__acro.viewer;
    const area = v.scrollArea();
    const dummy = document.body.appendChild(document.createElement('div'));
    dummy.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
    const dpr = devicePixelRatio;
    const ro = new ResizeObserver(() => {
      const a = area.getBoundingClientRect();
      const pages = [...v.shadow().querySelectorAll('[data-page-index]')].map(
        (p) => p.getBoundingClientRect()
      );
      const imgs = [...v.shadow().querySelectorAll('[data-page-index] img')]
        .filter(
          (i) =>
            i.naturalWidth > 0 &&
            i.checkVisibility({ visibilityProperty: true })
        )
        .map((i) => {
          const r = i.getBoundingClientRect();
          return { r, stretch: (r.width * dpr) / i.naturalWidth };
        });
      let points = 0;
      let blurred = 0;
      let worst = 0;
      for (let cx = 0; cx < 24; cx++)
        for (let cy = 0; cy < 16; cy++) {
          const x = a.left + ((cx + 0.5) * a.width) / 24;
          const y = a.top + ((cy + 0.5) * a.height) / 16;
          const inside = (r) =>
            x >= r.left && x < r.right && y >= r.top && y < r.bottom;
          if (!pages.some(inside)) continue;
          points++;
          let top = null;
          for (const i of imgs) if (inside(i.r)) top = i;
          if (!top || top.stretch > 1.03) {
            blurred++;
            worst = Math.max(worst, top ? top.stretch : 99);
          }
        }
      window.__bf.push({ t: performance.now(), points, blurred, worst });
    });
    ro.observe(dummy);
    let flip = false;
    const loop = () => {
      flip = !flip;
      dummy.style.width = flip ? '2px' : '1px';
      if (!window.__bfStop) requestAnimationFrame(loop);
      else (ro.disconnect(), dummy.remove(), (window.__bfStop = false));
    };
    requestAnimationFrame(loop);
  });
const meterDone = () =>
  page.evaluate(() => {
    window.__bfStop = true;
    const f = window.__bf;
    return {
      frames: f.length,
      blurredFrames: f.filter((x) => x.blurred).length,
      // the share of the page's points sharp in the worst frame
      worstShare: Math.min(
        1,
        ...f.filter((x) => x.points).map((x) => 1 - x.blurred / x.points)
      ).toFixed(2),
      worst: +Math.max(0, ...f.map((x) => x.worst)).toFixed(2),
      // the longest run of frames with something blurred (ms)
      longest: Math.round(
        f.reduce(
          (acc, x, i) => {
            const run = x.blurred && i ? acc.run + x.t - f[i - 1].t : 0;
            return { run, max: Math.max(acc.max, run) };
          },
          { run: 0, max: 0 }
        ).max
      ),
    };
  });
// Through a long zoom the page is drawn sharp all along (the zoom is done
// as it goes), and doesn't jump: times at which every tile shown is drawn
// at the zoom being shown, against the gesture's own
const watchSharp = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const tiling = v.registry.getPlugin('tiling').provides();
    window.__sharpAt = [];
    window.__gesture = [];
    let last = null;
    window.__unwatch?.();
    window.__unwatch = tiling.onTileRendering((e) => {
      const all = Object.values(e.tiles).flat();
      if (!all.length) return;
      if (!all.every((x) => !x.isFallback && x.status === 'ready')) return;
      if (all[0].srcScale === last) return;
      last = all[0].srcScale;
      window.__sharpAt.push(performance.now());
    });
    window.addEventListener(
      'wheel',
      (e) => e.isTrusted && window.__gesture.push(performance.now()),
      { capture: true }
    );
  });
/** The longest the page went unsharpened during the gesture (ms) */
const longestBlur = () =>
  page.evaluate(() => {
    const g = window.__gesture;
    const from = g[0];
    const to = g.at(-1);
    const marks = [
      from,
      ...window.__sharpAt.filter((t) => t > from && t < to),
      to,
    ];
    let worst = 0;
    for (let i = 1; i < marks.length; i++)
      worst = Math.max(worst, marks[i] - marks[i - 1]);
    return { worst: Math.round(worst), length: Math.round(to - from) };
  });
// (far past what was drawn ahead while the view stood still: then the
// zooms done as it goes are drawn ahead of it)
await setZoom(1);
await page.mouse.move(mid.x - area.w / 5, area.y + area.h / 3);
await watchSharp();
await record();
await meter();
await wheel(Array(10).fill(-100), 70);
fs = await frames();
let blur = await longestBlur();
let seen = await meterDone();
// A fast spin can outrun drawing (each step is drawn ahead, but drawing a
// larger zoom takes longer than the spin takes to get past it): the page
// may be a little soft for a moment, never blurry (a picture at most 1.5×
// its pixels, at most half a second), and never jumps (a few pixels for a
// frame at most: on a slow runner, ten notches in 0.7 s can land a size and
// its scroll a frame apart; a real jump is the page leaping tens of pixels)
check(
  blur.length > 500 && jump(fs) <= 6,
  'a long fast wheel spin: no jump',
  JSON.stringify({ length: blur.length, jump: jump(fs) })
);
checkSharp(
  seen.worst <= 1.5 && seen.longest <= 500,
  'a long fast wheel spin: at most a little soft, briefly',
  JSON.stringify({ ...blur, seen })
);
await setZoom(1);
await page.mouse.move(mid.x, mid.y);
await watchSharp();
await record();
await meter();
for (let i = 0; i < 40; i++) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: mid.x - area.w / 6,
    y: mid.y,
    deltaX: 0,
    deltaY: -3,
    modifiers: 2,
  });
  await sleep(16);
}
const longPinch = await settled();
fs = await frames();
blur = await longestBlur();
seen = await meterDone();
check(
  near(longPinch, Math.exp(1.2), 0.03) && jump(fs) <= 2,
  'a long pinch: follows the fingers; no jump',
  JSON.stringify({ zoom: longPinch, jump: jump(fs) })
);
checkSharp(
  seen.worst <= 1.5 && seen.longest <= 500,
  'a long pinch: at most a little soft, briefly',
  JSON.stringify({ ...blur, seen })
);
await page.mouse.move(mid.x, mid.y);

// Sharp again soon after one notch: every tile of the first page drawn at
// the new zoom (no stretched old ones left)
await setZoom(1);
await sleep(500);
await page.evaluate(() => {
  const v = window.__acro.viewer;
  const tiling = v.registry.getPlugin('tiling').provides();
  window.__sharp = null;
  window.__wheelAt = null;
  const start = v.zoom([...v.docIds.keys()][0]);
  tiling.onTileRendering((e) => {
    const t = e.tiles[0] ?? [];
    if (
      window.__wheelAt !== null &&
      window.__sharp === null &&
      t.length &&
      t.every((x) => !x.isFallback && x.status === 'ready') &&
      Math.abs(t[0].srcScale / devicePixelRatio - start) > 0.05
    )
      window.__sharp = performance.now() - window.__wheelAt;
  });
  window.addEventListener(
    'wheel',
    () => (window.__wheelAt ??= performance.now()),
    { capture: true, once: true }
  );
});
await notches(1, -1);
const sharp = await page.evaluate(() => window.__sharp);
check(sharp !== null, 'one notch: the page is drawn sharp', String(sharp));
checkSharp(
  sharp !== null && sharp < 220,
  'one notch: the page is sharp again soon',
  `${sharp === null ? 'never' : Math.round(sharp)} ms`
);

/** Waits until the view has been drawn ahead (it stood still) */
const drawnAhead = () =>
  page
    .waitForFunction(
      () =>
        window.__acro.viewer.shadow().querySelector('.pw-zr-in') &&
        window.__acro.viewer.shadow().querySelector('.pw-zr-out'),
      { timeout: 10000 }
    )
    .then(
      () => true,
      () => false
    );
await setZoom(1);
await page.mouse.move(mid.x - area.w / 6, mid.y - area.h / 6);
const ahead = await drawnAhead();
const atRest = await page.evaluate(() => {
  const root = window.__acro.viewer.shadow();
  return [...root.querySelectorAll('.pw-zr-in')].every(
    (e) => getComputedStyle(e).visibility === 'hidden'
  );
});
check(
  ahead && atRest,
  'standing still, the view is drawn ahead (hidden until a zoom)',
  JSON.stringify({ ahead, atRest })
);
await meter();
await notches(1, -1);
await sleep(300);
let m = await meterDone();
checkSharp(
  m.frames > 10 && m.blurredFrames === 0,
  'a notch in: sharp in every frame',
  JSON.stringify(m)
);
await setZoom(1);
await drawnAhead();
await meter();
await notches(5, -1, 60);
await sleep(300);
m = await meterDone();
checkSharp(
  m.frames > 20 && m.blurredFrames === 0,
  'five notches in: sharp in every frame',
  JSON.stringify(m)
);
await setZoom(3);
await drawnAhead();
await meter();
await notches(4, 1, 60);
await sleep(300);
m = await meterDone();
// (what comes into view: drawn ahead, a little coarser at the far edge)
checkSharp(
  m.frames > 20 && Number(m.worstShare) >= 0.9 && m.worst <= 2,
  'a zoom out: what comes into view was drawn ahead',
  JSON.stringify(m)
);
await sleep(1000);
const gone = await page.evaluate(() =>
  [...window.__acro.viewer.shadow().querySelectorAll('.pw-zr-in')].every(
    (e) => getComputedStyle(e).visibility === 'hidden'
  )
);
check(gone, 'once the zoom is drawn, what was drawn ahead is hidden again');

await app.close();
console.log(
  failures ? `${failures} check(s) failed` : 'all zoom checks passed'
);
process.exit(failures ? 1 : 0);
