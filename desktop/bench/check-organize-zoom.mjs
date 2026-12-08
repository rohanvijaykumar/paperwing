/**
 * Organize pages' page grid zooms with the viewer's zoom controls (#74):
 *   node bench/check-organize-zoom.mjs
 * - the rail keeps Zoom in, the zoom level and Zoom out over the grid (its
 *   page controls go: they'd move the hidden document's pages); the grid
 *   has no zoom buttons of its own
 * - Zoom in goes on to large pages (two a row and fewer on a 1080p
 *   window), the level shows on the rail
 * - the thumbnails are drawn as sharp as they're shown, also after zooming in
 * - Ctrl+Y offers the grid's levels; 100% is the page's actual size
 * - the zoom shortcuts and Ctrl + wheel work the grid
 * - Document view: the rail's controls are the viewer's again
 * Uses the sample documents in docs/screenshots/samples/.
 */
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const SAMPLES = new URL('../../docs/screenshots/samples/', import.meta.url);
const CONTRACT = 'Service Agreement - Northbeam.pdf';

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

const app = await launch();
const { page } = app;
await page.setViewport({ width: 1920, height: 1040 });
await app.openFile(fileURLToPath(new URL(CONTRACT, SAMPLES)));
await until(
  page,
  () =>
    document.querySelector('#view-doc.is-active') &&
    !document.querySelector('#doc-stage.is-loading')
);
await sleep(1500);

const state = () =>
  page.evaluate(() => {
    const shown = (sel) => {
      const e = document.querySelector(sel);
      return !!e && !!e.offsetParent;
    };
    const list = document.querySelector('.og-list');
    const cells = [...document.querySelectorAll('.og-cell')];
    const tops = new Set(cells.map((c) => Math.round(c.offsetTop)));
    const firstRow = cells.filter((c) => c.offsetTop === cells[0]?.offsetTop);
    const img = document.querySelector('.og-cell .og-paper img');
    return {
      zoomIn: shown('#right-rail [aria-label="Zoom in"]'),
      zoomOut: shown('#right-rail [aria-label="Zoom out"]'),
      pageInput: shown('#right-rail .rr-page'),
      label: document.querySelector('#right-rail .rr-zoom')?.textContent ?? '',
      gridButtons: [...document.querySelectorAll('.og-head button')].map((b) =>
        b.getAttribute('aria-label')
      ),
      cols: firstRow.length,
      rows: tops.size,
      cellW: cells[0]?.getBoundingClientRect().width ?? 0,
      listW: list?.getBoundingClientRect().width ?? 0,
      img: img
        ? {
            natural: img.naturalWidth,
            shown: img.getBoundingClientRect().width,
            dpr: devicePixelRatio,
          }
        : null,
    };
  });
const sharp = (s) =>
  !!s.img &&
  s.img.natural >= Math.floor(s.img.shown * Math.min(2, s.img.dpr) * 0.97);
const clickRail = (label) =>
  page.evaluate(
    (label) =>
      document.querySelector(`#right-rail [aria-label="${label}"]`).click(),
    label
  );

/* Open Organize pages ------------------------------------------------- */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel .lp-tool')]
    .find((x) => x.textContent.trim() === 'Organize pages')
    .click()
);
await until(page, () => document.querySelector('.og-cell .og-paper img'));
await sleep(800);
let s = await state();
check(s.zoomIn && s.zoomOut, 'rail keeps Zoom in and Zoom out over the grid');
check(!s.pageInput, "rail's page controls hidden over the grid");
check(
  s.label === '20%',
  'rail shows the grid’s zoom level (20% at first)',
  s.label
);
check(
  !s.gridButtons.some((l) => /thumbnails/i.test(l ?? '')),
  'grid has no zoom buttons of its own',
  s.gridButtons.join(', ')
);

/* Zoom in all the way -------------------------------------------------- */
const levels = [s.label];
for (let i = 0; i < 12; i++) {
  await clickRail('Zoom in');
  await sleep(250);
  levels.push((await state()).label);
}
await until(
  page,
  () => {
    const img = document.querySelector('.og-cell .og-paper img');
    return (
      !!img &&
      img.naturalWidth >=
        Math.floor(
          img.getBoundingClientRect().width *
            Math.min(2, devicePixelRatio) *
            0.97
        )
    );
  },
  undefined,
  15000
);
s = await state();
check(
  new Set(levels).size >= 6,
  'Zoom in steps through the levels, shown on the rail',
  levels.join(' → ')
);
check(s.cols <= 2, 'zoomed in: two pages a row or fewer', `${s.cols} a row`);
check(
  sharp(s),
  'zoomed in: thumbnails drawn as sharp as shown',
  JSON.stringify(s.img)
);

/* Ctrl+Y: the grid's levels; 100% = actual size -------------------------- */
await page.keyboard.down(MOD);
await page.keyboard.press('y');
await page.keyboard.up(MOD);
await sleep(400);
const menu = await page.evaluate(() =>
  [...document.querySelectorAll('.menu [role="menuitem"], .menu button')].map(
    (b) => b.textContent.trim()
  )
);
check(
  menu.includes('100% (actual size)') && !menu.includes('Fit width'),
  'Ctrl+Y offers the grid’s levels',
  menu.join(', ')
);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu [role="menuitem"], .menu button')]
    .find((b) => b.textContent.trim() === '100% (actual size)')
    ?.click()
);
await sleep(500);
s = await state();
check(s.label === '100%', '100% chosen: rail shows 100%', s.label);
// (Service Agreement is A4: 595 pt = 793 px at 100%, plus the cell's padding)
check(
  Math.abs(s.cellW - (793 + 12)) <= 3,
  '100%: a page at its actual size',
  `${s.cellW}px`
);

/* Shortcuts and Ctrl + wheel -------------------------------------------- */
await page.evaluate(() => document.querySelector('.og-list')?.focus());
await page.keyboard.down(MOD);
await page.keyboard.press('Minus');
await page.keyboard.up(MOD);
await sleep(300);
const afterKey = (await state()).label;
check(afterKey !== '100%', 'Zoom out shortcut zooms the grid out', afterKey);
// (a point on a page: the second page's paper, a third of the way down)
const box = await page.evaluate(() => {
  const cells = document.querySelectorAll('.og-cell .og-paper');
  const r = cells[Math.min(1, cells.length - 1)].getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 3 };
});
await page.mouse.move(box.x, box.y);
// The page under the pointer, and the zoom as it goes, frame by frame
const watch = () =>
  page.evaluate(({ x, y }) => {
    window.__ogSeen = [];
    const tick = () => {
      window.__ogSeen.push(
        parseFloat(
          getComputedStyle(document.querySelector('.og-list')).getPropertyValue(
            '--og-w'
          )
        )
      );
      if (window.__ogSeen.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return document.elementFromPoint(x, y)?.closest('.og-cell')?.dataset.index;
  }, box);
const under = () =>
  page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('.og-cell')?.dataset.index,
    box
  );
const before = await watch();
await page.keyboard.down(MOD);
await page.mouse.wheel({ deltaY: 100 });
await page.keyboard.up(MOD);
await sleep(800);
const afterWheel = (await state()).label;
const seen = await page.evaluate(() => [...new Set(window.__ogSeen)]);
check(
  parseInt(afterWheel) < parseInt(afterKey),
  'Ctrl + wheel zooms the grid',
  `${afterKey} → ${afterWheel}`
);
check(
  seen.length >= 4,
  'a wheel notch glides (sizes in between), not one jump',
  `${seen.length} sizes: ${seen.slice(0, 8).join(', ')}…`
);
check(
  (await under()) === before,
  'the page under the pointer stays under it',
  `${before} → ${await under()}`
);

/* A trackpad pinch: Ctrl-less wheel events with ctrlKey, small deltas ----- */
const pinchFrom = (await state()).cellW;
const pinchBefore = await under();
const pinchSteps = [];
for (let i = 0; i < 12; i++) {
  await page.evaluate(
    ({ x, y }) =>
      document.querySelector('.og-scroll').dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4,
          deltaMode: 0,
          ctrlKey: true,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        })
      ),
    box
  );
  await sleep(16);
  pinchSteps.push(Math.round((await state()).cellW));
}
await sleep(300);
check(
  new Set(pinchSteps).size >= 8 &&
    pinchSteps.every((w, i) => !i || w >= pinchSteps[i - 1]),
  'a pinch follows the fingers (a little bigger each event)',
  `${Math.round(pinchFrom)} → ${pinchSteps.join(', ')}`
);
check(
  (await under()) === pinchBefore,
  'pinching: the page under the fingers stays under them',
  `${pinchBefore} → ${await under()}`
);
const kept = (await state()).label;
// (a picture of the grid for review: SHOT_DIR=… node bench/check-organize-zoom.mjs)
if (process.env.SHOT_DIR) {
  await sleep(1500);
  await page.screenshot({
    path: `${process.env.SHOT_DIR}/organize-${kept}.png`,
  });
}
const viewerZoom = await page.evaluate(() => {
  const v = window.__acro.viewer;
  return Math.round((v.zoom(v.current) ?? 0) * 100);
});

/* Document view: the viewer's controls again -------------------------- */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel button')]
    .find((b) => b.textContent.trim() === 'Document')
    .click()
);
await sleep(600);
s = await state();
check(
  s.pageInput && s.zoomIn,
  "Document view: the rail's page and zoom controls"
);
check(
  s.label === `${viewerZoom}%`,
  'Document view: the rail shows the viewer’s zoom',
  `${s.label} vs ${viewerZoom}%`
);

/* Back to the grid: its zoom is kept ------------------------------------ */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel button')]
    .find((b) => b.textContent.trim() === 'Page grid')
    .click()
);
await sleep(500);
s = await state();
check(
  s.label === kept && !s.pageInput,
  'Page grid again: its zoom is kept',
  s.label
);

await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
