/**
 * Page display (page-display.ts):
 *   node bench/check-page-display.mjs
 * - the rail's Page display button and the menu offer the four layouts and
 *   "Show cover page in two-page view", the current ones ticked
 * - Two-page scrolling: pages side by side, 1-2, 3-4…; with the cover page,
 *   page 1 alone on the right, then 2-3, 4-5…; Automatic zoom fits the spread
 * - Two-page view and Single page view: only the spread (or page) being read
 *   shows; Next / Previous page, Page Down / Up, the arrows, Home / End, one
 *   wheel gesture and the page number each go a spread (page) at a time; a
 *   page taller than the window scrolls to its edge first
 * - zooming and rotating keep the page being read; Find takes the view to
 *   the page with the match
 * - zooming in Single page view and Two-page view is as smooth as in a
 *   continuous layout, measured frame by frame: Ctrl + wheel, a trackpad
 *   pinch, Ctrl+= / Ctrl+-, the zoom buttons: the page never goes missing
 *   or jumps, the page read stays, in a tall page the point under the mouse
 *   stays under it; Fit page and Fit width; Home / End / Page Down zoomed;
 *   the window resized; with Split view on
 * - at 100% a page taller than the window can be scrolled to its bottom in
 *   every layout (with and without the cover page), and in Split view's pane
 * - each document keeps its own display; Enable scrolling shows every page
 * - Preferences ▸ Page layout: Automatic opens a document as it asks
 *   (/PageLayout), another choice opens every new document that way; a
 *   document reopened from Recent comes back in the display it was left in
 * - Split view: the document again in a pane below, scrolled and zoomed on
 *   its own, edits drawn in it; the divider resizes it; it's per document
 * - no errors on the page; the menu fits a small window, in dark too
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, PDFName, StandardFonts, rgb } = require('pdf-lib');

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const until = async (page, fn, arg, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};

/* Documents ------------------------------------------------------------- */
const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-display-'));
async function make(name, pages, { layout, size = [612, 792], sizes } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const [w, h] = sizes?.[i] ?? size;
    const p = doc.addPage([w, h]);
    p.drawText(`Page ${i + 1}`, { x: 60, y: h - 120, size: 48, font });
    p.drawText(`marker-${i + 1}-here`, {
      x: 60,
      y: h / 2,
      size: 14,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
  }
  if (layout) doc.catalog.set(PDFName.of('PageLayout'), PDFName.of(layout));
  const file = join(dir, name);
  writeFileSync(file, await doc.save({ useObjectStreams: false }));
  return file;
}
const SEVEN = await make('seven.pdf', 7);
const OTHER = await make('other.pdf', 5);
const TWIN = await make('twin.pdf', 7);
const BOOK = await make('book.pdf', 9, { layout: 'TwoPageRight' });
const SINGLE = await make('single.pdf', 4, { layout: 'SinglePage' });
const PLAIN = await make('plain.pdf', 4);
const TALL = await make('tall.pdf', 4, { size: [612, 2400] });

const app = await launch();
const { page } = app;
const logs = [];
// (a refused request is counted by its address below, so the update check
// GitHub refuses on a busy CI runner isn't taken for the page's own error)
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
    logs.push(`${m.type()}: ${m.text().slice(0, 300)}`);
});
page.on('response', (r) => {
  if (r.status() >= 400 && !r.url().startsWith('https://api.github.com/'))
    logs.push(`http ${r.status()}: ${r.url().slice(0, 200)}`);
});
page.on('requestfailed', (r) => {
  // (a request the page itself dropped, ERR_ABORTED, isn't an error)
  const why = r.failure()?.errorText ?? '';
  if (!r.url().startsWith('https://api.github.com/') && !/ABORTED/.test(why))
    logs.push(`failed: ${r.url().slice(0, 200)} ${why}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.setViewport({ width: 1400, height: 900 });

const shownTab = () => page.evaluate(() => window.__acro.viewer.current);
async function open(file) {
  const before = await shownTab();
  await app.openFile(file);
  await until(
    page,
    (b) => {
      const v = window.__acro.viewer;
      return (
        v.current &&
        v.current !== b &&
        document.querySelector('#view-doc.is-active') &&
        !document.querySelector('#doc-stage.is-loading') &&
        v.shadow()?.querySelector('[data-page-index]')
      );
    },
    before
  );
  await sleep(1200);
}

/** The pages drawn now: index, box in the scroll area, shown or hidden */
const pages = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v.scrollArea().getBoundingClientRect();
    const id = v.docIdOf(v.current);
    return [
      ...v
        .shadow()
        .querySelectorAll(`[data-document-id="${id}"][data-page-index]`),
    ]
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          i: Number(e.dataset.pageIndex),
          x: r.left - a.left,
          y: r.top - a.top,
          w: r.width,
          h: r.height,
          shown: getComputedStyle(e).visibility !== 'hidden',
          inView: r.bottom > a.top + 1 && r.top < a.bottom - 1,
        };
      })
      .sort((p, q) => p.i - q.i);
  });
/** The pages one can see: drawn, not hidden, in the window */
const seen = async () =>
  (await pages()).filter((p) => p.shown && p.inView).map((p) => p.i + 1);
const info = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v.scrollArea();
    return {
      page: v.pageInfo(v.current)?.current,
      rail: document.querySelector('#right-rail .rr-page')?.value,
      display: v.pageDisplay(v.current),
      zoom: v.zoom(v.current),
      areaW: a.clientWidth,
      areaH: a.clientHeight,
      top: a.scrollTop,
      max: a.scrollHeight - a.clientHeight,
    };
  });
const settle = () => sleep(700);

async function menu() {
  await page.evaluate(() =>
    document.querySelector('#right-rail [aria-label="Page display"]').click()
  );
  await until(page, () => document.querySelector('.menu .menu-item'));
  return page.evaluate(() =>
    [...document.querySelectorAll('.menu .menu-item')].map((b) => ({
      label: (
        b.querySelector('.mi-name') ?? b.querySelector('.mi-label')
      )?.textContent.trim(),
      checked:
        b.classList.contains('is-checked') ||
        !!b.querySelector('.mi-tick svg, .mi-check svg'),
    }))
  );
}
async function choose(label) {
  await menu();
  await page.evaluate((label) => {
    const b = [...document.querySelectorAll('.menu .menu-item')].find((b) =>
      b.textContent.trim().startsWith(label)
    );
    b.click();
  }, label);
  await sleep(300);
  await until(page, () => !document.querySelector('.menu'), undefined, 3000);
  await settle();
}
const rail = (label) =>
  page.evaluate(
    (label) =>
      document.querySelector(`#right-rail [aria-label="${label}"]`).click(),
    label
  );
async function key(k, mods = []) {
  for (const m of mods) await page.keyboard.down(m);
  await page.keyboard.press(k);
  for (const m of mods.reverse()) await page.keyboard.up(m);
  await settle();
}
/** One wheel gesture (a few events close together, like a trackpad) */
async function wheel(dy, events = 6) {
  const box = await page.evaluate(() => {
    const r = window.__acro.viewer.scrollArea().getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  for (let i = 0; i < events; i++) {
    await page.mouse.wheel({ deltaY: dy });
    await sleep(30);
  }
  await sleep(900);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* The menu ---------------------------------------------------------------- */
await open(SEVEN);
let items = await menu();
check(
  same(
    items.map((i) => i.label),
    [
      'Single page view',
      'Enable scrolling',
      'Two-page view',
      'Two-page scrolling',
      'Show cover page in two-page view',
      'Split view',
      'Rulers',
    ]
  ),
  'Page display: the four layouts, the cover page, Split view and Rulers, by name',
  JSON.stringify(items.map((i) => i.label))
);
check(
  items.find((i) => i.label === 'Enable scrolling')?.checked &&
    items.filter((i) => i.checked).length === 1,
  'a new document: Enable scrolling, ticked',
  JSON.stringify(items)
);
await page.keyboard.press('Escape');
await sleep(300);

/* Two-page scrolling -------------------------------------------------------- */
await choose('Two-page scrolling');
let ps = await pages();
const p = (n) => ps.find((x) => x.i === n - 1);
let s = await info();
check(
  p(1) &&
    p(2) &&
    Math.abs(p(1).y - p(2).y) < 2 &&
    p(2).x > p(1).x + p(1).w - 2 &&
    p(3) &&
    p(3).y > p(1).y + p(1).h,
  'Two-page scrolling: pages 1-2 side by side, page 3 on the next row',
  JSON.stringify(
    ps.slice(0, 4).map((x) => [x.i + 1, Math.round(x.x), Math.round(x.y)])
  )
);
check(
  p(2) && p(2).x + p(2).w <= s.areaW + 1 && p(1).x >= -1,
  'Automatic zoom fits the spread in the window',
  `zoom ${s.zoom?.toFixed(2)}, right edge ${Math.round(p(2)?.x + p(2)?.w)} of ${s.areaW}`
);
check(
  ps.every((x) => x.shown),
  'every page shows while scrolling'
);
items = await menu();
check(
  items.find((i) => i.label === 'Two-page scrolling')?.checked,
  'the menu ticks Two-page scrolling'
);
await page.keyboard.press('Escape');
await sleep(200);

await choose('Show cover page');
ps = await pages();
check(
  p(1) &&
    p(2) &&
    p(3) &&
    Math.abs(p(2).y - p(3).y) < 2 &&
    p(2).y > p(1).y + p(1).h - 2 &&
    Math.abs(p(1).x - p(3).x) < 2,
  'Cover page: page 1 alone on the right, then 2-3 side by side',
  JSON.stringify(
    ps.slice(0, 4).map((x) => [x.i + 1, Math.round(x.x), Math.round(x.y)])
  )
);

/* Two-page view: a spread at a time --------------------------------------- */
await choose('Two-page view');
check(
  same(await seen(), [1]),
  'Two-page view with the cover: only page 1 shows',
  JSON.stringify(await seen())
);
await rail('Next page');
await settle();
s = await info();
check(
  same(await seen(), [2, 3]) && s.page === 2 && s.rail === '2',
  'Next page: the next spread (2-3), the rail says 2',
  `${JSON.stringify(await seen())} page ${s.page} rail ${s.rail}`
);
await page.evaluate(() => window.__acro.viewer.scrollArea().focus());
await key('PageDown');
check(
  same(await seen(), [4, 5]),
  'Page Down: the next spread (4-5)',
  JSON.stringify(await seen())
);
await key('ArrowDown');
check(
  same(await seen(), [6, 7]),
  'Down arrow: the next spread (6-7)',
  JSON.stringify(await seen())
);
await key('PageDown');
check(
  same(await seen(), [6, 7]),
  'Page Down at the end: stays on the last spread',
  JSON.stringify(await seen())
);
await key('Home');
check(
  same(await seen(), [1]),
  'Home: the first page',
  JSON.stringify(await seen())
);
await key('End');
check(
  same(await seen(), [6, 7]),
  'End: the last spread',
  JSON.stringify(await seen())
);
await key('PageUp');
check(
  same(await seen(), [4, 5]),
  'Page Up: the spread before',
  JSON.stringify(await seen())
);
await wheel(60);
check(
  same(await seen(), [6, 7]),
  'one wheel gesture down: one spread on, not more',
  JSON.stringify(await seen())
);
await wheel(-60);
check(
  same(await seen(), [4, 5]),
  'one wheel gesture up: one spread back',
  JSON.stringify(await seen())
);
await rail('Previous page');
await settle();
check(
  same(await seen(), [2, 3]),
  'Previous page: the spread before',
  JSON.stringify(await seen())
);
await page.evaluate(() => {
  const input = document.querySelector('#right-rail .rr-page');
  input.focus();
  input.value = '7';
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
  );
});
await settle();
s = await info();
check(
  same(await seen(), [6, 7]) && s.rail === '7',
  'page number 7: the spread with page 7 (and the rail says 7)',
  `${JSON.stringify(await seen())} rail ${s.rail}`
);

await choose('Show cover page');
check(
  same(await seen(), [7]),
  'cover page off: the spreads are 1-2, 3-4…, and the page being read (7) stays',
  JSON.stringify(await seen())
);
await key('PageUp');
// (the layouts swapped while a page at a time shows: the page read stays)
await choose('Single page view');
check(
  same(await seen(), [5]),
  'Two-page view on 5-6, then Single page view: page 5',
  JSON.stringify(await seen())
);
await key('PageDown');
await choose('Two-page view');
check(
  same(await seen(), [5, 6]),
  'Single page view on page 6, then Two-page view: the spread with page 6',
  JSON.stringify(await seen())
);
await key('Home');
check(
  same(await seen(), [1, 2]),
  'without the cover, the first spread is 1-2',
  JSON.stringify(await seen())
);

/* Single page view -------------------------------------------------------- */
await choose('Single page view');
check(
  same(await seen(), [1]),
  'Single page view: only page 1 shows',
  JSON.stringify(await seen())
);
s = await info();
check(
  s.zoom > 0.6,
  'Automatic zoom fits one page again',
  `zoom ${s.zoom?.toFixed(2)}`
);
await key('ArrowRight');
check(
  same(await seen(), [2]),
  'Right arrow (page fits): the next page',
  JSON.stringify(await seen())
);
await wheel(80);
check(
  same(await seen(), [3]),
  'a wheel gesture: the next page',
  JSON.stringify(await seen())
);
// Zoom: the page being read stays
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.setZoom(v.current, 2);
});
await sleep(1500);
s = await info();
check(
  s.page === 3 && (await seen()).every((n) => n === 3),
  'zoomed in: still page 3, alone',
  `page ${s.page} seen ${JSON.stringify(await seen())}`
);
// A page taller than the window scrolls first
const top0 = (await info()).top;
await wheel(60, 2);
const top1 = (await info()).top;
check(
  top1 > top0 && (await info()).page === 3,
  'a page taller than the window: the wheel scrolls it first',
  `${Math.round(top0)} → ${Math.round(top1)}`
);
for (let i = 0; i < 12 && (await info()).page === 3; i++) await wheel(120, 2);
check(
  (await info()).page === 4,
  'and turns the page once at its bottom',
  `page ${(await info()).page}`
);
await key('PageUp');
s = await info();
check(
  s.page === 3 || s.page === 4,
  'Page Up in a tall page: a window up, or the page before at its edge',
  `page ${s.page}`
);
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.setZoom(v.current, 0.5);
});
await sleep(1500);
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 2)
);
await settle();
// Rotate: still that page
await rail('Rotate view');
await sleep(1500);
s = await info();
check(
  s.page === 2 && same(await seen(), [2]),
  'Rotate view: still page 2, alone',
  `page ${s.page} seen ${JSON.stringify(await seen())}`
);
await rail('Rotate view');
await rail('Rotate view');
await rail('Rotate view');
await sleep(1500);
// Find: the page with the match
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.findText(v.current, 'marker-5-here');
});
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.current === 5,
  undefined,
  8000
);
await settle();
check(
  same(await seen(), [5]),
  'Find: the page with the match shows',
  JSON.stringify(await seen())
);
await page.keyboard.press('Escape');

/* Each document its own --------------------------------------------------- */
await open(OTHER);
s = await info();
check(
  s.display.layout === 'scroll',
  'another document opens in Enable scrolling',
  JSON.stringify(s.display)
);
check(
  (await seen()).length >= 1 && (await pages()).every((x) => x.shown),
  'its pages all show'
);
await page.evaluate(() =>
  [...document.querySelectorAll('.tab')]
    .find((e) => e.querySelector('.tab-label')?.textContent === 'seven.pdf')
    ?.click()
);
await until(
  page,
  () =>
    window.__acro.viewer.pageDisplay(window.__acro.viewer.current).layout ===
    'single',
  undefined,
  5000
);
await settle();
s = await info();
check(
  s.display.layout === 'single' && (await seen()).length === 1,
  'back to the first: still Single page view',
  `${JSON.stringify(s.display)} ${JSON.stringify(await seen())}`
);
await choose('Enable scrolling');
ps = await pages();
check(
  ps.every((x) => x.shown) && (await seen()).length >= 1,
  'Enable scrolling: every page shows again',
  JSON.stringify(await seen())
);

/* Preferences ▸ Page layout ----------------------------------------------- */
await open(BOOK);
s = await info();
check(
  s.display.layout === 'two' && s.display.cover && same(await seen(), [1]),
  'Automatic: a document that asks for TwoPageRight opens in two-page view with its cover',
  `${JSON.stringify(s.display)} ${JSON.stringify(await seen())}`
);
await open(SINGLE);
s = await info();
check(
  s.display.layout === 'single',
  'Automatic: SinglePage opens in Single page view',
  JSON.stringify(s.display)
);

await page.evaluate(() => document.querySelector('#menu-btn').click());
await until(page, () => document.querySelector('.menu .menu-item'));
await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')]
    .find((b) => b.textContent.includes('Preferences'))
    .click()
);
await until(page, () =>
  document.querySelector('.dlg select[aria-label="Page layout"]')
);
const prefOptions = await page.evaluate(() =>
  [
    ...document.querySelector('.dlg select[aria-label="Page layout"]').options,
  ].map((o) => o.textContent)
);
check(
  same(prefOptions, [
    'Automatic',
    'Single page view',
    'Enable scrolling',
    'Two-page view',
    'Two-page scrolling',
  ]),
  'Preferences: Page layout offers Automatic and the four layouts',
  JSON.stringify(prefOptions)
);
await page.evaluate(() => {
  const sel = document.querySelector('.dlg select[aria-label="Page layout"]');
  sel.value = 'twoScroll';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.keyboard.press('Escape');
await until(page, () => !document.querySelector('.dlg-backdrop'));
await open(PLAIN);
s = await info();
check(
  s.display.layout === 'twoScroll',
  'Page layout set: a new document opens in Two-page scrolling',
  JSON.stringify(s.display)
);

/* Reopened from Recent: as it was left ------------------------------------ */
// (SEVEN was left in Enable scrolling; set it to two-page view, close it,
// open it again)
await page.evaluate(() =>
  [...document.querySelectorAll('.tab')]
    .find((e) => e.querySelector('.tab-label')?.textContent === 'seven.pdf')
    ?.click()
);
await settle();
await choose('Two-page view');
await sleep(1500); // (the view is saved after a moment)
const closeTab = await page.evaluate(() => {
  const v = window.__acro.viewer;
  const t = v.current;
  const tabEl = [...document.querySelectorAll('.tab')].find((e) =>
    e.classList.contains('is-active')
  );
  tabEl?.querySelector('[aria-label^="Close"]')?.click();
  return t;
});
await until(page, (t) => window.__acro.viewer.current !== t, closeTab, 5000);
await open(SEVEN);
s = await info();
check(
  s.display.layout === 'two',
  'reopened: back in Two-page view, as it was left',
  JSON.stringify(s.display)
);

/* A tall page in Single page view: Page Down goes a window at a time ----- */
await open(TALL);
await choose('Single page view');
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.setZoom(v.current, 1);
});
await sleep(1500);
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
);
await settle();
await page.evaluate(() => window.__acro.viewer.scrollArea().focus());
const t0 = (await info()).top;
await key('PageDown');
s = await info();
check(
  s.page === 1 && s.top > t0 + 100,
  'tall page: Page Down scrolls a window within it',
  `${Math.round(t0)} → ${Math.round(s.top)} page ${s.page}`
);
const trail = [];
for (let i = 0; i < 8 && (await info()).page === 1; i++) {
  await key('PageDown');
  const n = await info();
  trail.push(`${n.page}@${Math.round(n.top)}`);
}
check(
  (await info()).page === 2,
  'then, at its bottom, the next page',
  trail.join(' ')
);

/* Zooming a page at a time: as smooth as in a continuous layout --------- */
// Where page `index` is painted, every frame (after layout and the viewer's
// own frame callbacks), with the page being read and whether it shows
const recordFrames = (index, mx, my) =>
  page.evaluate(
    ({ index, mx, my }) => {
      const v = window.__acro.viewer;
      window.__zf = [];
      window.__zfStop = false;
      const dummy = document.body.appendChild(document.createElement('div'));
      dummy.style.cssText =
        'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
      const ro = new ResizeObserver(() => {
        const a = v.scrollArea().getBoundingClientRect();
        const el = v.shadow().querySelector(`[data-page-index="${index}"]`);
        const pg = v.pageInfo(v.current)?.current;
        if (!el) return window.__zf.push({ missing: true, pg });
        const r = el.getBoundingClientRect();
        window.__zf.push({
          l: r.left,
          t: r.top,
          w: r.width,
          h: r.height,
          shown:
            getComputedStyle(el).visibility !== 'hidden' &&
            r.bottom > a.top &&
            r.top < a.bottom,
          pg,
          fx: (mx - r.left) / r.width,
          fy: (my - r.top) / r.height,
        });
      });
      ro.observe(dummy);
      let flip = false;
      const loop = () => {
        flip = !flip;
        dummy.style.width = flip ? '2px' : '1px';
        if (!window.__zfStop && window.__zf.length < 900)
          requestAnimationFrame(loop);
        else {
          ro.disconnect();
          dummy.remove();
        }
      };
      requestAnimationFrame(loop);
    },
    { index, mx, my }
  );
/** The frames recorded: how many had the page missing or hidden, the
 *  biggest move in a frame where it didn't change size (a jump: the zoom's
 *  preview changes its size every frame it moves it), how far the point
 *  first under the mouse got from it up and down, and the pages read */
async function smoothness(mx, my) {
  await sleep(1200);
  const fs = await page.evaluate(() => {
    window.__zfStop = true;
    return window.__zf.splice(0);
  });
  const f0 = fs.find((f) => !f.missing) ?? {};
  let missing = 0;
  let jump = 0;
  let jumpX = 0;
  let dy = 0;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (f.missing || !f.shown) {
      missing++;
      continue;
    }
    dy = Math.max(dy, Math.abs(f.t + f0.fy * f.h - my));
    const p = fs[i - 1];
    if (p && !p.missing && p.shown && Math.abs(f.w - p.w) < 1.5) {
      jump = Math.max(jump, Math.abs(f.t - p.t));
      jumpX = Math.max(jumpX, Math.abs(f.l - p.l));
    }
  }
  return {
    frames: fs.length,
    missing,
    jump: Math.round(jump),
    jumpX: Math.round(jumpX),
    dy: Math.round(dy),
    pages: [...new Set(fs.map((f) => f.pg))],
  };
}
/** Smooth: never missing, no jump up or down (a few pixels allowed: a
 *  scroll bar coming or going moves the middle of the window), the page
 *  read stays. (Page display used to put the page back after every step of
 *  a zoom: leaps of 50-300 px.) Across, the viewer's own easing of a page
 *  growing past the window's width can land a frame late on a busy
 *  computer, in Enable scrolling too: up to 20 px there */
const smoothOk = (m, pg) =>
  m.frames > 20 &&
  m.missing === 0 &&
  m.jump <= 6 &&
  m.jumpX <= 20 &&
  m.pages.length === 1 &&
  m.pages[0] === pg;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
// (a wheel's notch: 100 px on Windows and Linux, a line of 40 on a Mac,
// which the app takes for the same step; 100 there was 2.5 notches, so the
// pinch below started too far in to reach a page that fits)
const NOTCH = process.platform === 'darwin' ? 40 : 100;
async function zoomWheel(n, dir, gap = 50) {
  await page.keyboard.down(MOD);
  for (let i = 0; i < n; i++) {
    await page.mouse.wheel({ deltaY: NOTCH * dir });
    await sleep(gap);
  }
  await page.keyboard.up(MOD);
}
/** A trackpad pinch: ctrlKey set, the Ctrl key not held */
async function pinch(n, dy, at) {
  for (let i = 0; i < n; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: at.x,
      y: at.y,
      deltaX: 0,
      deltaY: dy,
      modifiers: 2,
    });
    await sleep(16);
  }
}
const setZoomTo = async (z) => {
  await page.evaluate((z) => {
    const v = window.__acro.viewer;
    v.setZoom(v.current, z);
  }, z);
  await sleep(1000);
};
const goTo = async (n) => {
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    n
  );
  await settle();
};
/** The scroll area, and page `index`'s box, in the window's pixels */
const boxes = (index) =>
  page.evaluate((index) => {
    const v = window.__acro.viewer;
    const a = v.scrollArea();
    const ar = a.getBoundingClientRect();
    const el = v.shadow().querySelector(`[data-page-index="${index}"]`);
    const r = el?.getBoundingClientRect();
    return {
      area: {
        x: ar.left,
        y: ar.top,
        w: a.clientWidth,
        h: a.clientHeight,
        bottom: ar.top + a.clientHeight,
      },
      page: r && {
        l: r.left,
        t: r.top,
        w: r.width,
        h: r.height,
        b: r.bottom,
        shown: getComputedStyle(el).visibility !== 'hidden',
      },
    };
  }, index);
/** A point over page `index`, `fx` across and `fy` down it, kept well
 *  inside the scroll area (off its floating bars) */
async function over(index, fx, fy) {
  const { area, page: p } = await boxes(index);
  const x = Math.round(
    Math.max(area.x + 120, Math.min(area.x + area.w - 120, p.l + p.w * fx))
  );
  const y = Math.round(
    Math.max(area.y + 120, Math.min(area.y + area.h - 120, p.t + p.h * fy))
  );
  await page.mouse.move(x, y);
  await sleep(150);
  return { x, y };
}
const cdp = await page.createCDPSession();
const ZOOMDOC = await make('zoom.pdf', 7);
await open(ZOOMDOC);
for (const layout of ['single', 'two']) {
  const name = layout === 'single' ? 'Single page view' : 'Two-page view';
  const alone = layout === 'single' ? [3] : [3, 4];
  await choose(name);
  // Ctrl + wheel in, from a page that fits to one taller than the window
  await setZoomTo(0.8);
  await goTo(3);
  let at = await over(2, 0.3, 0.3);
  await recordFrames(2, at.x, at.y);
  await zoomWheel(5, -1);
  let m = await smoothness(at.x, at.y);
  check(
    smoothOk(m, 3) && same(await seen(), alone),
    `${name}: Ctrl + wheel zooms in smoothly (no jump, never missing, the page stays)`,
    JSON.stringify({ ...m, seen: await seen() })
  );
  // In the middle of a page taller than the window: the point under the
  // mouse stays under it, in and out, as in Enable scrolling
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v.scrollArea();
    const r = v.rowsOf(v.current).find((r) => r.pages.includes(2));
    a.scrollTop = r.top + r.height / 2 - a.clientHeight / 2;
  });
  await settle();
  const { area } = await boxes(2);
  at = {
    x: Math.round(area.x + area.w / 2),
    y: Math.round(area.y + area.h / 2),
  };
  await page.mouse.move(at.x, at.y);
  await recordFrames(2, at.x, at.y);
  await zoomWheel(3, -1);
  m = await smoothness(at.x, at.y);
  check(
    smoothOk(m, 3) && m.dy <= 3,
    `${name}: zooming in within a tall page, the point under the mouse stays under it`,
    JSON.stringify(m)
  );
  await recordFrames(2, at.x, at.y);
  await zoomWheel(2, 1);
  m = await smoothness(at.x, at.y);
  check(
    smoothOk(m, 3) && m.dy <= 3,
    `${name}: and zooming out`,
    JSON.stringify(m)
  );
  // A pinch out, to a page that fits: it eases to the middle
  at = await over(2, 0.3, 0.3);
  await recordFrames(2, at.x, at.y);
  await pinch(40, 3, at);
  m = await smoothness(at.x, at.y);
  let b = await boxes(2);
  const cy = b.page.t + b.page.h / 2 - (b.area.y + b.area.h / 2);
  check(
    smoothOk(m, 3) &&
      b.page.h < b.area.h &&
      Math.abs(cy) <= 2 &&
      same(await seen(), alone),
    `${name}: a pinch out follows the fingers smoothly, and the page ends in the middle`,
    JSON.stringify({ ...m, zoom: (await info()).zoom, cy: Math.round(cy) })
  );
  // A pinch in
  at = await over(2, 0.3, 0.3);
  await recordFrames(2, at.x, at.y);
  await pinch(30, -3, at);
  m = await smoothness(at.x, at.y);
  check(
    smoothOk(m, 3) && same(await seen(), alone),
    `${name}: a pinch in, smoothly`,
    JSON.stringify(m)
  );
  // The keyboard and the rail's buttons
  await setZoomTo(0.8);
  at = await over(2, 0.5, 0.5);
  await recordFrames(2, at.x, at.y);
  await page.evaluate(() => window.__acro.viewer.scrollArea().focus());
  await key('Equal', [MOD]);
  await key('Equal', [MOD]);
  await key('Minus', [MOD]);
  await rail('Zoom in');
  await sleep(400);
  await rail('Zoom in');
  await sleep(400);
  m = await smoothness(at.x, at.y);
  check(
    smoothOk(m, 3) && same(await seen(), alone),
    `${name}: Ctrl+= / Ctrl+- and the zoom buttons, smoothly`,
    JSON.stringify({ ...m, zoom: (await info()).zoom })
  );
  // Fit page: all of it, in the middle; Fit width: the page (or spread)
  // across the window
  // (the zoom buttons' easing ends first: on a slow Mac runner, Fit page
  // pressed while it still ran could end a little off the middle)
  for (let i = 0, last = null; i < 20; i++) {
    const z = (await info()).zoom;
    if (z === last) break;
    last = z;
    await sleep(300);
  }
  await key('0', [MOD]);
  // (the zoom eases in: on a slow machine it takes a moment to settle)
  const fits = (b) =>
    b.page.t >= b.area.y - 1 &&
    b.page.b <= b.area.bottom + 1 &&
    Math.abs(b.page.t + b.page.h / 2 - (b.area.y + b.area.h / 2)) <= 2;
  await sleep(600);
  b = await boxes(2);
  for (let i = 0; i < 12 && !fits(b); i++) {
    await sleep(300);
    b = await boxes(2);
  }
  check(
    fits(b) && same(await seen(), alone),
    `${name}: Fit page (Ctrl+0) shows the whole page, in the middle`,
    JSON.stringify(b)
  );
  await key('2', [MOD]);
  await sleep(600);
  const across = await page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v.scrollArea();
    const ar = a.getBoundingClientRect();
    const r = [...v.shadow().querySelectorAll('[data-page-index]')]
      .filter((e) => getComputedStyle(e).visibility !== 'hidden')
      .map((e) => e.getBoundingClientRect());
    return {
      l: Math.min(...r.map((x) => x.left)) - ar.left,
      r: Math.max(...r.map((x) => x.right)) - ar.left,
      w: a.clientWidth,
    };
  });
  check(
    across.l >= 0 &&
      across.r <= across.w + 1 &&
      across.r - across.l > across.w - 80,
    `${name}: Fit width (Ctrl+2) fits the ${layout === 'single' ? 'page' : 'spread'} across the window`,
    JSON.stringify(across)
  );
  // Turning the page keeps the zoom; Home / End / Page Down after zooming
  await setZoomTo(1.3);
  await goTo(3);
  const z0 = (await info()).zoom;
  await page.evaluate(() => window.__acro.viewer.scrollArea().focus());
  await key('End');
  s = await info();
  check(
    Math.abs(s.zoom - z0) < 0.001 && same(await seen(), [7]),
    `${name}: zoomed, End goes to the last page, at the same zoom`,
    `zoom ${z0} → ${s.zoom} seen ${JSON.stringify(await seen())}`
  );
  await key('Home');
  s = await info();
  const first = await boxes(0);
  check(
    Math.abs(s.zoom - z0) < 0.001 &&
      (await seen())[0] === 1 &&
      first.page.t >= first.area.y - 1 &&
      first.page.t <= first.area.y + 30,
    `${name}: Home, the first page at its top`,
    `zoom ${s.zoom} seen ${JSON.stringify(await seen())} top ${Math.round(first.page.t - first.area.y)}`
  );
  const pd = [];
  for (let i = 0; i < 6 && (await info()).page === 1; i++) {
    await key('PageDown');
    pd.push(`${(await info()).page}@${Math.round((await info()).top)}`);
  }
  check(
    (await info()).page === (layout === 'single' ? 2 : 3) &&
      Math.abs((await info()).zoom - z0) < 0.001,
    `${name}: Page Down through the zoomed page, then the next, the zoom kept`,
    pd.join(' ')
  );
  // A window resized: a page that fits goes back to the middle
  await setZoomTo(0.6);
  await goTo(3);
  await page.setViewport({ width: 1300, height: 760 });
  await sleep(900);
  b = await boxes(2);
  check(
    Math.abs(b.page.t + b.page.h / 2 - (b.area.y + b.area.h / 2)) <= 2 &&
      same(await seen(), alone),
    `${name}: the window resized, the page stays, in the middle`,
    JSON.stringify(b)
  );
  await page.setViewport({ width: 1400, height: 900 });
  await sleep(900);
}

// 100% (actual size): a Letter page is taller than the window (a laptop's
// window, here), so its bottom is out of sight at first, but it can be
// scrolled to in every layout (in Single page view and Two-page view it
// scrolls before the page turns), and the page isn't cut off
const LAYOUT = {
  single: 'Single page view',
  scroll: 'Enable scrolling',
  two: 'Two-page view',
  twoScroll: 'Two-page scrolling',
};
await page.setViewport({ width: 1400, height: 720 });
await sleep(900);
for (const [layout, cover] of [
  ['single', false],
  ['scroll', false],
  ['two', false],
  ['two', true],
  ['twoScroll', false],
  ['twoScroll', true],
]) {
  await page.evaluate(
    (d) => window.__acro.viewer.setPageDisplay(window.__acro.viewer.current, d),
    { layout, cover }
  );
  await settle();
  await page.evaluate(() => window.__acro.viewer.scrollArea().focus());
  await key('1', [MOD]);
  await sleep(600);
  await goTo(3);
  const start = await boxes(2);
  await page.mouse.move(
    start.area.x + start.area.w / 2,
    start.area.y + start.area.h / 2
  );
  let reached = null;
  for (let i = 0; i < 30 && !reached; i++) {
    const now = await boxes(2);
    if (now.page && now.page.shown && now.page.b <= now.area.bottom + 1)
      reached = now;
    else {
      await page.mouse.wheel({ deltaY: 80 });
      await sleep(120);
    }
  }
  const zNow = (await info()).zoom;
  check(
    Math.abs(zNow - 1) < 0.001 &&
      start.page.h > start.area.h &&
      Math.abs(start.page.h - 792) <= 1 &&
      reached !== null &&
      reached.page.t < reached.area.bottom,
    `100% in ${LAYOUT[layout]}${cover ? ' with the cover page' : ''}: the page is taller than the window, and its bottom can be scrolled to`,
    JSON.stringify({
      zoom: zNow,
      h: Math.round(start.page.h),
      areaH: start.area.h,
      reached: !!reached,
    })
  );
}

await page.setViewport({ width: 1400, height: 900 });
await sleep(900);

// Zooming with Split view on (the pane below takes half the room)
await choose('Single page view');
await choose('Split view');
await until(
  page,
  () => document.querySelector('.split-pane .split-img'),
  undefined,
  10000
);
await setZoomTo(0.5);
await goTo(3);
let at = await over(2, 0.3, 0.3);
await recordFrames(2, at.x, at.y);
await zoomWheel(5, -1);
let m = await smoothness(at.x, at.y);
check(
  smoothOk(m, 3) && same(await seen(), [3]),
  'Split view on: Ctrl + wheel in Single page view, smoothly',
  JSON.stringify(m)
);
// The pane at 100%: its last page's bottom can be scrolled to
for (let i = 0; i < 12; i++) {
  const label = await page.evaluate(
    () => document.querySelector('.split-pane .split-zoom').textContent
  );
  if (label === '100%') break;
  const dir = parseInt(label) > 100 ? 'Zoom out' : 'Zoom in';
  await page.evaluate(
    (d) => document.querySelector(`.split-pane [aria-label="${d}"]`).click(),
    dir
  );
  await sleep(300);
}
await page.evaluate(() => {
  const b = document.querySelector('.split-body');
  b.scrollTop = b.scrollHeight;
});
await sleep(600);
const paneEnd = await page.evaluate(() => {
  const b = document.querySelector('.split-body');
  const br = b.getBoundingClientRect();
  const boxes = [...b.querySelectorAll('.split-page-box')];
  const last = boxes.at(-1).getBoundingClientRect();
  return {
    zoom: document.querySelector('.split-pane .split-zoom').textContent,
    h: Math.round(last.height),
    bottom: Math.round(last.bottom - br.top),
    room: b.clientHeight,
  };
});
check(
  paneEnd.zoom === '100%' &&
    Math.abs(paneEnd.h - 792) <= 1 &&
    paneEnd.bottom <= paneEnd.room,
  'Split view pane at 100%: scrolled to the end, the last page shows to its bottom',
  JSON.stringify(paneEnd)
);
await page.evaluate(() =>
  document.querySelector('.split-pane [aria-label="Close split view"]').click()
);
await sleep(400);

/* Split view ------------------------------------------------------------ */
await open(SEVEN);
await choose('Enable scrolling');
const above = await info();
await choose('Split view');
await until(
  page,
  () => document.querySelector('.split-pane .split-img'),
  undefined,
  10000
);
await sleep(800);
const split = () =>
  page.evaluate(() => {
    const stage = document.querySelector('#doc-stage').getBoundingClientRect();
    const host = document.querySelector('#viewer-host').getBoundingClientRect();
    const pane = document.querySelector('.split-pane');
    const body = pane?.querySelector('.split-body');
    const imgs = [...(pane?.querySelectorAll('.split-img') ?? [])];
    return {
      on: !!pane && !!pane.offsetParent,
      hostShare: host.height / stage.height,
      paneShare: pane ? pane.getBoundingClientRect().height / stage.height : 0,
      label: pane?.querySelector('.split-page')?.textContent,
      zoom: pane?.querySelector('.split-zoom')?.textContent,
      drawn: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
      top: body?.scrollTop ?? 0,
      src1: pane?.querySelector('[data-index="0"] img')?.src ?? '',
    };
  });
let sp = await split();
check(
  sp.on &&
    Math.abs(sp.hostShare - 0.5) < 0.05 &&
    Math.abs(sp.paneShare - 0.5) < 0.05 &&
    sp.drawn > 0,
  'Split view: the document again in a pane below, half and half, its pages drawn',
  JSON.stringify(sp)
);
check(
  sp.label === `Page ${above.page} of 7` &&
    sp.zoom === `${Math.round(above.zoom * 100)}%`,
  'it opens as the document above was: its page and zoom, and says which page it shows',
  `${sp.label} ${sp.zoom}; above: page ${above.page} ${above.zoom}`
);
items = await menu();
check(
  items.find((i) => i.label === 'Split view')?.checked,
  'the menu ticks Split view'
);
await page.keyboard.press('Escape');
// Scrolled on its own
const mainPage = (await info()).page;
await page.evaluate(() => {
  const b = document.querySelector('.split-body');
  b.scrollTop = b.scrollHeight;
});
await sleep(800);
sp = await split();
check(
  /^Page 7 of 7$/.test(sp.label ?? '') && (await info()).page === mainPage,
  'the pane scrolls on its own: its last page, the document above stays where it was',
  `${sp.label}, above at ${(await info()).page}`
);
// Zoomed on its own
const zoomBefore = sp.zoom;
const viewerZoom = (await info()).zoom;
await page.evaluate(() =>
  document.querySelector('.split-pane [aria-label="Zoom in"]').click()
);
await sleep(800);
sp = await split();
check(
  sp.zoom !== zoomBefore && (await info()).zoom === viewerZoom,
  'Zoom in zooms the pane only',
  `${zoomBefore} → ${sp.zoom}, viewer ${viewerZoom}`
);
await page.evaluate(() =>
  document.querySelector('.split-pane .split-zoom').click()
);
await sleep(600);
const fitted = await page.evaluate(() => {
  const b = document.querySelector('.split-body');
  const w = Math.max(
    ...[...b.querySelectorAll('.split-page-box')].map(
      (p) => p.getBoundingClientRect().width
    )
  );
  return {
    w: Math.round(w),
    room: b.clientWidth,
    label: document.querySelector('.split-zoom').textContent,
  };
});
check(
  fitted.w <= fitted.room && fitted.w > fitted.room - 60,
  'its zoom level button: Fit width',
  JSON.stringify(fitted)
);
// An edit above shows below
await page.evaluate(() => {
  document.querySelector('.split-body').scrollTop = 0;
});
await sleep(800);
const srcBefore = (await split()).src1;
await page.evaluate(() => {
  const v = window.__acro.viewer;
  const a = v.cap('annotation').forDocument(v.docIdOf(v.current));
  const rect = { origin: { x: 200, y: 300 }, size: { width: 200, height: 60 } };
  a.createAnnotation(0, {
    type: 9,
    id: crypto.randomUUID(),
    pageIndex: 0,
    rect,
    segmentRects: [rect],
    color: '#FFD84D',
    opacity: 1,
  });
});
await until(
  page,
  (s) => {
    const i = document.querySelector('.split-pane [data-index="0"] img');
    return i && i.src !== s && i.complete && i.naturalWidth > 0;
  },
  srcBefore,
  8000
);
const yellow = await page.evaluate(() => {
  const i = document.querySelector('.split-pane [data-index="0"] img');
  const c = document.createElement('canvas');
  c.width = i.naturalWidth;
  c.height = i.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(i, 0, 0);
  const [r, gg, b] = g.getImageData(
    Math.round((300 / 612) * c.width),
    Math.round((330 / 792) * c.height),
    1,
    1
  ).data;
  return { r, g: gg, b };
});
check(
  yellow.r > 200 && yellow.g > 170 && yellow.b < 140,
  'an edit above is drawn in the pane too',
  JSON.stringify(yellow)
);
// The divider
const div = await page.evaluate(() => {
  const r = document.querySelector('.split-divider').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.move(div.x, div.y);
await page.mouse.down();
await page.mouse.move(div.x, div.y - 150, { steps: 6 });
await page.mouse.up();
await sleep(500);
sp = await split();
check(
  sp.paneShare > 0.6,
  'dragging the divider up: the pane gets taller',
  sp.paneShare.toFixed(2)
);
await page.evaluate(() => document.querySelector('.split-divider').focus());
await key('ArrowDown');
check(
  (await split()).paneShare < sp.paneShare - 0.03,
  'the divider by keyboard: Down arrow makes it shorter',
  (await split()).paneShare.toFixed(2)
);
// Per document
await open(OTHER);
check(!(await split()).on, 'another document: no split');
await page.evaluate(() =>
  [...document.querySelectorAll('.tab')]
    .find((e) => e.querySelector('.tab-label')?.textContent === 'seven.pdf')
    ?.click()
);
await until(
  page,
  () => !!document.querySelector('.split-pane'),
  undefined,
  5000
);
check((await split()).on, 'back to the first: its split is there');
// Two documents with as many pages, both split: each pane its own pages
await until(
  page,
  () => document.querySelector('.split-pane [data-index="0"] img'),
  undefined,
  8000
);
const srcSeven = (await split()).src1;
await open(TWIN);
await choose('Split view');
await until(
  page,
  () => document.querySelector('.split-pane [data-index="0"] img'),
  undefined,
  10000
);
await sleep(600);
const srcTwin = (await split()).src1;
await page.evaluate(() =>
  [...document.querySelectorAll('.tab')]
    .find((e) => e.querySelector('.tab-label')?.textContent === 'seven.pdf')
    ?.click()
);
await until(
  page,
  (t) => {
    const s = document.querySelector('.split-pane [data-index="0"] img')?.src;
    return !!s && s !== t;
  },
  srcTwin,
  8000
);
const back = await split();
check(
  back.on && back.src1 && back.src1 !== srcTwin && srcTwin !== srcSeven,
  'two documents as long, both split: switching shows its own pages in the pane',
  JSON.stringify({
    seven: srcSeven.slice(-8),
    twin: srcTwin.slice(-8),
    now: back.src1.slice(-8),
  })
);
// A full tool over the document hides the pane: it comes back where it was
await page.evaluate(() => {
  const b = document.querySelector('.split-body');
  b.scrollTop = b.querySelectorAll('.split-page-box')[3].offsetTop;
});
await sleep(400);
const placeBefore = (await split()).label;
await page.evaluate(() =>
  document.querySelector('#doc-stage').classList.add('has-full-tool')
);
await sleep(500);
await page.evaluate(() =>
  document.querySelector('#doc-stage').classList.remove('has-full-tool')
);
await sleep(800);
const placeAfter = (await split()).label;
check(
  placeAfter === placeBefore && /Page [3-5] of 7/.test(placeAfter ?? ''),
  'hidden under a full tool and shown again: the pane is where it was',
  `${placeBefore} → ${placeAfter}`
);
await page.evaluate(() =>
  document.querySelector('.split-pane [aria-label="Close split view"]').click()
);
await sleep(400);
sp = await split();
const hostFull = await page.evaluate(() => {
  const stage = document.querySelector('#doc-stage').getBoundingClientRect();
  return (
    document.querySelector('#viewer-host').getBoundingClientRect().height /
    stage.height
  );
});
check(
  !sp.on && hostFull > 0.97,
  'Close split view: the document has the room again',
  hostFull.toFixed(2)
);

/* Small window, dark ------------------------------------------------------ */
await page.evaluate(() =>
  document.documentElement.setAttribute('data-theme', 'dark')
);
await page.setViewport({ width: 520, height: 420 });
await sleep(800);
items = await menu();
const fits = await page.evaluate(() => {
  const m = document.querySelector('.menu')?.getBoundingClientRect();
  return (
    m &&
    m.left >= 0 &&
    m.top >= 0 &&
    m.right <= innerWidth &&
    m.bottom <= innerHeight
  );
});
check(
  items.length === 7 && fits,
  'a small window: the menu fits',
  JSON.stringify(fits)
);
await page.keyboard.press('Escape');

check(logs.length === 0, 'no errors on the page', logs.slice(0, 5).join(' | '));
await app.close();
console.log(
  failures
    ? `\n${failures} check(s) failed`
    : '\nall page display checks passed'
);
process.exit(failures ? 1 : 0);
