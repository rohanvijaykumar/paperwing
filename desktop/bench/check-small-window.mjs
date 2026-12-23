/**
 * Small windows (snapped to half or a quarter of the screen, Split View):
 *  - the window goes down to 360×280 and no further (a smaller remembered
 *    size comes back at 360×280)
 *  - at each size: the title bar and the bar above the document stay one
 *    line, inside the window, with room to drag the window by; every rail
 *    button can be reached; the quick toolbar stays inside the page area
 *  - under 720 wide, labels fold into icons that keep their names, the
 *    tools panel floats over the page (which keeps its width), a document
 *    opened then starts with the panel closed, and a tool in the panel can
 *    be put away and brought back as it was
 *  - under 480 wide, Create's choices open from the Menu
 *  - read aloud's bar, menus and Preferences fit the window
 *  - many tabs: Menu and Home keep their size (the tabs scroll), their
 *    highlights 4px apart, as the tabs are from Home
 *    (the bar only where a voice can speak; CI servers have no sound)
 * Sizes are real windows (from the remembered window size), not emulated.
 *   node bench/check-small-window.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const mac = process.platform === 'darwin';
let failures = 0;
// Whether a voice speaks here (a server without a sound device may list
// voices that never start; then there is no bar to measure)
let speaks;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const file = fileURLToPath(
  new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
);

/** Starts the app with a remembered window size, the sample open */
async function start(width, height) {
  const profile = mkdtempSync(
    join(process.env.BENCH_TMP || tmpdir(), 'pw-sw-')
  );
  writeFileSync(
    join(profile, 'window-state.json'),
    JSON.stringify({
      bounds: { x: 40, y: 40, width, height },
      maximized: false,
    })
  );
  const app = await launch({ args: [file], profile });
  const { page } = app;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.waitForFunction(
    () =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading'),
    { timeout: 30000 }
  );
  await sleep(2000);
  return {
    app,
    page,
    done: async () => {
      await app.close();
      rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    },
  };
}

/** What the layout looks like now, measured */
const measure = (page) =>
  page.evaluate(() => {
    const W = innerWidth;
    const H = innerHeight;
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const inside = (b) =>
      !!b && b.left >= -1 && b.right <= W + 1 && b.bottom <= H + 1;
    const gb = document.querySelector('#globalbar');
    const tb = document.querySelector('#titlebar');
    const rail = document.querySelector('#right-rail');
    const lp = document.querySelector('#left-panel');
    const stage = r('#doc-stage');
    const qb = r('#quickbar');
    const kids = [...gb.querySelectorAll('button')].filter(
      (b) => b.getClientRects().length
    );
    return {
      size: [W, H],
      // one line: no button's words wrap
      gbOneLine: [...gb.querySelectorAll('button')].every((b) =>
        [...b.childNodes, ...b.querySelectorAll('span')].every((n) => {
          const t = n.nodeType === 3 ? n : n.firstChild;
          if (!t || t.nodeType !== 3 || !t.textContent.trim()) return true;
          const range = document.createRange();
          range.selectNodeContents(t);
          const lines = new Set(
            [...range.getClientRects()].map((q) => Math.round(q.top))
          );
          return lines.size <= 1;
        })
      ),
      gbFits:
        gb.scrollWidth <= gb.clientWidth + 1 &&
        kids.every((b) => b.getBoundingClientRect().right <= W + 1),
      tbFits: tb.scrollWidth <= tb.clientWidth + 1,
      drag: r('.tb-drag').width,
      rail:
        rail.scrollHeight <= rail.clientHeight + 1 ||
        getComputedStyle(rail).overflowY === 'auto',
      quickbar:
        !qb.width ||
        (qb.left >= stage.left &&
          qb.right <= stage.right + 1 &&
          qb.top >= stage.top &&
          qb.bottom <= stage.bottom + 1),
      panelFloats: getComputedStyle(lp).position === 'absolute',
      panelClosed: lp.classList.contains('is-closed'),
      stageWidth: Math.round(stage.width),
      railWidth: Math.round(rail.getBoundingClientRect().width),
      labelsFolded:
        getComputedStyle(document.querySelector('#find-btn .gb-label'))
          .position === 'absolute',
      names: ['#menu-btn', '#create-btn', '#find-btn', '#download-btn'].map(
        (s) => {
          const b = document.querySelector(s);
          return (b.getAttribute('aria-label') || b.textContent).trim();
        }
      ),
      insideAll: ['#titlebar', '#globalbar', '#right-rail'].every((s) =>
        inside(r(s))
      ),
    };
  });

/** Read aloud's bar fits, with all its controls (turned down) */
async function readAloudBar(page, label) {
  await page.evaluate(() => (window.__acro.readAloud.volume = 0));
  const mod = mac ? 'Meta' : 'Control';
  await page.keyboard.down(mod);
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyV');
  await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
  // (once it's showing and its slide-in has finished)
  const bar = await page
    .waitForFunction(
      () => {
        const el = document.querySelector('.ra-bar');
        if (!el || el.getAnimations().some((a) => a.playState === 'running'))
          return false;
        const b = el.getBoundingClientRect();
        const last = [...el.children].pop()?.getBoundingClientRect();
        return (
          !!last &&
          b.left >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight &&
          last.right <= b.right + 1
        );
      },
      { timeout: 10000, polling: 100 }
    )
    .then(() => true)
    .catch(() => false);
  check(bar === true, `${label}: read aloud's bar fits, all its controls`);
  await page.evaluate(() => window.__acro.readAloud.stop());
  await sleep(300);
}

/** Every check for one window size */
async function layoutChecks(page, label) {
  const m = await measure(page);
  const small = m.size[0] <= 720;
  check(
    m.gbOneLine && m.gbFits && m.tbFits && m.insideAll,
    `${label}: title bar and top bar on one line, inside the window`,
    JSON.stringify({
      size: m.size,
      oneLine: m.gbOneLine,
      gb: m.gbFits,
      tb: m.tbFits,
      inside: m.insideAll,
    })
  );
  check(m.drag >= 40, `${label}: room to drag the window`, `${m.drag}px`);
  check(m.rail, `${label}: every rail button can be reached`);
  check(m.quickbar, `${label}: the quick toolbar is inside the page area`);
  check(
    m.panelFloats === small && m.labelsFolded === small,
    `${label}: ${small ? 'labels fold, the panel floats' : 'labels and panel as usual'}`
  );
  check(
    m.names.every(Boolean) && m.names.every((n) => n.length > 2),
    `${label}: buttons keep their names`,
    m.names.join(' | ')
  );
  return m;
}

// The smallest a window goes
{
  const { page, done } = await start(300, 200);
  const [w, h] = await page.evaluate(() => [outerWidth, outerHeight]);
  check(
    w >= 360 && w <= 380 && h >= 280 && h <= 300,
    'a smaller remembered size comes back at 360×280',
    `${w}×${h}`
  );
  await done();
}

for (const [w, h] of [
  [360, 280], // the smallest; half of a portrait screen at 150%
  [548, 284], // a quarter of 1920×1080 at 175%
  [760, 413], // a quarter of 1920×1080 at 125%
  [960, 516], // a quarter at 100%
]) {
  const label = `${w}×${h}`;
  const { page, done } = await start(w, h);
  const m = await layoutChecks(page, label);
  if (w <= 720) {
    check(
      m.panelClosed,
      `${label}: a document opened in a small window shows the page, not the panel`
    );
    // Open the panel: it floats, the page keeps its width
    await page.click('#gb-tabs [data-panel="all"]');
    await sleep(500);
    const open = await measure(page);
    check(
      !open.panelClosed && open.stageWidth === m.stageWidth,
      `${label}: the panel floats over the page, which keeps its width`,
      `${m.stageWidth} -> ${open.stageWidth}`
    );
    // A tool in the panel: put away, and back as it was
    await page.evaluate(() =>
      [...document.querySelectorAll('#left-panel .lp-tool')]
        .find((e) => /Compress/.test(e.textContent))
        ?.click()
    );
    await page.waitForSelector('#left-panel .lp-head-tool', {
      timeout: 15000,
    });
    await sleep(800);
    await page.click('#left-panel .lp-close-small');
    await sleep(400);
    const away = await page.evaluate(() =>
      document.querySelector('#left-panel').classList.contains('is-closed')
    );
    await page.click('#gb-tabs [data-panel="all"]');
    await sleep(600);
    const back = await page.evaluate(
      () =>
        !document
          .querySelector('#left-panel')
          .classList.contains('is-closed') &&
        /Compress/.test(
          document.querySelector('#left-panel .lp-head-tool')?.textContent ?? ''
        )
    );
    check(
      away && back,
      `${label}: a tool in the panel is put away and comes back as it was`
    );
    await page.click('#left-panel [aria-label="Back to tools"]');
    await sleep(300);
    await page.click('#left-panel [aria-label="Close panel"]');
    await sleep(300);
  }
  if (w <= 480) {
    // Create's button gives way: Menu ▸ Create PDF opens its choices
    await page.click('#menu-btn');
    await sleep(300);
    await page.evaluate(() =>
      [...document.querySelectorAll('.menu-item')]
        .find((m) => /^Create PDF/.test(m.textContent.trim()))
        ?.click()
    );
    await sleep(400);
    const create = await page.evaluate(() => {
      const p = document.querySelector('.popover');
      const b = p?.getBoundingClientRect();
      return (
        !!b &&
        /More formats/.test(p.textContent) &&
        b.right <= innerWidth &&
        b.bottom <= innerHeight
      );
    });
    check(create, `${label}: Menu ▸ Create PDF opens Create's choices`);
    await page.keyboard.press('Escape');
    await sleep(200);
  }
  // Read aloud's bar fits (turned down)
  speaks ??= await page.evaluate(
    () =>
      new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance('Testing.');
        u.volume = 0;
        const timer = setTimeout(() => resolve('never started'), 12000);
        u.onstart = () => {
          clearTimeout(timer);
          speechSynthesis.cancel();
          resolve('ok');
        };
        u.onerror = (e) => {
          clearTimeout(timer);
          resolve(`error: ${e.error}`);
        };
        speechSynthesis.speak(u);
      })
  );
  if (speaks === 'ok') await readAloudBar(page, label);
  else
    console.log(
      `skip  ${label}: read aloud's bar (no voice speaks here: ${speaks})`
    );
  // The main menu and Preferences fit
  await page.click('#menu-btn');
  await sleep(400);
  const menu = await page.evaluate(() => {
    const p = document.querySelector('.popover')?.getBoundingClientRect();
    return (
      !!p && p.top >= 0 && p.bottom <= innerHeight && p.right <= innerWidth
    );
  });
  check(menu, `${label}: the main menu fits the window`);
  await page.evaluate(() =>
    [...document.querySelectorAll('.menu-item')]
      .find((m) => /Preferences/.test(m.textContent))
      ?.click()
  );
  await sleep(600);
  const prefs = await page.evaluate(() => {
    const d = document.querySelector('.dlg')?.getBoundingClientRect();
    return (
      !!d && d.top >= 0 && d.bottom <= innerHeight && d.right <= innerWidth
    );
  });
  check(prefs, `${label}: Preferences fits the window`);
  await page.keyboard.press('Escape');
  await done();
}

// Many tabs: the title bar's buttons aren't squeezed
{
  const { page, done } = await start(1200, 700);
  const before = await page.evaluate(
    () => document.querySelector('#menu-btn').getBoundingClientRect().width
  );
  const m = await page.evaluate(() => {
    const strip = document.querySelector('#tabs');
    const tab = strip.querySelector('.tab');
    // (copies of the open tab, as if a dozen documents were open)
    for (let i = 0; i < 12; i++) strip.append(tab.cloneNode(true));
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const menu = r('#menu-btn');
    const home = r('#home-btn');
    const label = r('#menu-btn > span');
    const icon = r('#menu-btn > svg');
    return {
      menu: menu.width,
      home: home.width,
      left: +(icon.left - menu.left).toFixed(1),
      right: +(menu.right - label.right).toFixed(1),
      apart: +(home.left - menu.right).toFixed(1),
      tabs: +(r('#tabs').left - home.right).toFixed(1),
      scrolls: strip.scrollWidth > strip.clientWidth,
    };
  });
  check(
    m.scrolls &&
      Math.abs(m.menu - before) < 0.5 &&
      m.home === 32 &&
      m.left >= 6 &&
      m.right >= 6,
    'many tabs: Menu and Home keep their size (the tabs scroll instead)',
    JSON.stringify({ before, ...m })
  );
  check(
    m.apart === 4 && m.tabs === 4,
    'Menu, Home and the tabs: 4px apart',
    JSON.stringify(m)
  );
  await done();
}

// Snapping the window closes an open menu; a shorter window (a docked
// touch keyboard) leaves Find open while it still fits
{
  const { page, done } = await start(1200, 800);
  await page.click('#menu-btn');
  await sleep(300);
  await page.setViewport({ width: 700, height: 780 });
  await sleep(400);
  const menuGone = await page.evaluate(
    () => !document.querySelector('.popover')
  );
  check(menuGone, 'snapping the window closes an open menu');
  await page.setViewport({ width: 1180, height: 780 });
  await sleep(300);
  await page.click('#find-btn');
  await sleep(400);
  await page.setViewport({ width: 1180, height: 640 });
  await sleep(400);
  const findStays = await page.evaluate(
    () => !!document.querySelector('.popover .find-input')
  );
  check(findStays, 'a shorter window leaves Find open (it still fits)');
  await done();
}

console.log(
  failures ? `${failures} check(s) failed` : 'all small-window checks passed'
);
process.exit(failures ? 1 : 0);
