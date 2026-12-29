/**
 * What the benches of dragging pages share (check-page-drag.mjs,
 * check-page-drag-mix.mjs): the documents' tabs, thumbnails and grid by real
 * pointer, and what the app shows. Each test page has a width of its own, so
 * pages are told apart by it (pages(), are(), widths()).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { sleep } from './harness.mjs';

export const MAC = process.platform === 'darwin';
export const MOD = MAC ? 'Meta' : 'Control';
/** Held to copy pages within a document */
export const COPY = MAC ? 'Alt' : 'Control';
export const W = 1500;
export const H = 950;

/** The page of the app begun last, its DevTools session and drag log */
export let page;
export let cdp;
let logFile;
/** Errors the app logged, but for its update check: a busy CI machine's is
 *  refused (403), or finds the machine offline for a moment */
export const errors = [];
const updateCheck =
  /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/latest$/;

/** Checks that failed */
export let failures = 0;
export const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${what}${detail !== '' ? `: ${detail}` : ''}`
  );
  return ok;
};

export const until = async (fn, arg, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const v = await page.evaluate(fn, arg);
    if (v) return v;
    await sleep(80);
  }
  return false;
};
/** An app that has just started: listened to, and ready for these helpers.
 *  `profile`: its profile folder (drag-log.jsonl is there) */
export const begin = async (app, profile) => {
  page = app.page;
  logFile = join(profile, 'drag-log.jsonl');
  page.on('console', (m) => {
    if (m.type() === 'error' && !updateCheck.test(m.location().url ?? ''))
      errors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  cdp = await page.createCDPSession();
  await page.setViewport({ width: W, height: H });
  await page.evaluate(() => {
    window.__drag = {
      /** Each page's width, in order: the pages of the document in front */
      pages: () => {
        // (the app may still be starting)
        const v = window.__acro?.viewer;
        return v?.pageSizes(v.current).map((s) => Math.round(s.width)) ?? [];
      },
      thumbs: () => {
        const v = window.__acro.viewer;
        const out = [];
        const root = document.querySelector(
          '#viewer-host embedpdf-container'
        )?.shadowRoot;
        for (const el of root?.querySelectorAll('div') ?? [])
          if (
            el.style.position === 'absolute' &&
            el.querySelector(':scope > div > img') &&
            el.querySelector(':scope > div > span') &&
            el.getClientRects().length
          ) {
            const n = v.thumbPage(v.current, parseFloat(el.style.top));
            if (n != null) out.push({ n: n + 1, el });
          }
        return out;
      },
    };
  });
};
export const pages = () => page.evaluate(() => window.__drag.pages());
export const front = () =>
  page.evaluate(
    () => document.querySelector('.tab.is-active .tab-label')?.textContent
  );
export const tabs = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.tab .tab-label')].map((t) => t.textContent)
  );
export const toasts = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent)
  );
export const said = (text) =>
  until(
    (text) =>
      [...document.querySelectorAll('#toasts .toast')].some((t) =>
        t.textContent.includes(text)
      ),
    text
  );
export const clearToasts = () =>
  page.evaluate(() =>
    document.querySelectorAll('#toasts .toast').forEach((t) => t.remove())
  );
/** The pages are these widths (and the document is drawn again) */
export const are = async (want, what) => {
  const ok = await until(
    (want) => window.__drag.pages().join() === want,
    want.join()
  );
  check(
    !!ok,
    what,
    ok ? want.join(' ') : `${(await pages()).join(' ')}, not ${want.join(' ')}`
  );
  await sleep(350);
  return ok;
};
export const label = () =>
  page.evaluate(() => document.querySelector('.page-drag-ghost')?.textContent);

export const tabAt = (name) =>
  page.evaluate((name) => {
    const t = [...document.querySelectorAll('.tab')].find(
      (t) => t.querySelector('.tab-label').textContent === name
    );
    const r = t?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
export const show = async (name) => {
  const t = await tabAt(name);
  await page.mouse.click(t.x, t.y);
  await until(
    (name) =>
      document.querySelector('.tab.is-active .tab-label')?.textContent === name,
    name
  );
  await sleep(300);
};
export const thumbnails = async (open) => {
  const is = await page.evaluate(() => {
    const v = window.__acro.viewer;
    return v.activePanel(v.current)?.tab === 'thumbnails';
  });
  // (clicked in the page: the rail may be drawn again at any moment)
  if (is !== open)
    await page.evaluate(() =>
      document.querySelector('[data-panel="sidebar-panel:thumbnails"]')?.click()
    );
  if (open) await until(() => window.__drag.thumbs().length > 0);
  await sleep(400);
};
/** Thumbnail n of the document in front: its picture's box, in view */
export const thumb = async (n) => {
  for (let i = 0; i < 40; i++) {
    const r = await page.evaluate((n) => {
      const all = window.__drag.thumbs();
      if (!all.length) return null;
      const hit = all.find((t) => t.n === n)?.el;
      const scroller = all[0].el.parentElement.parentElement;
      const box = scroller.getBoundingClientRect();
      const r = hit?.querySelector('img').getBoundingClientRect();
      // (clear of the edges, where a drag scrolls the list)
      if (
        r &&
        (r.top >= box.top + 50 || scroller.scrollTop < 1) &&
        (r.bottom <= box.bottom - 50 ||
          scroller.scrollTop + scroller.clientHeight >=
            scroller.scrollHeight - 1)
      )
        return {
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          top: r.y,
          bottom: r.bottom,
        };
      const top = Math.min(...all.map((t) => t.n));
      scroller.scrollTop += r
        ? r.top < box.top + 50
          ? r.top - box.top - 60
          : r.bottom - box.bottom + 60
        : n < top
          ? -300
          : 300;
      return null;
    }, n);
    if (r) return r;
    await sleep(120);
  }
  throw new Error(`thumbnail ${n} not found`);
};
export const cell = (n) =>
  page.evaluate((n) => {
    const all = [...document.querySelectorAll('.og-cell')].filter(
      (c) => c.getClientRects().length
    );
    const r = all[n - 1]?.querySelector('.og-paper').getBoundingClientRect();
    return (
      r && {
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
        left: r.x,
        right: r.right,
      }
    );
  }, n);
export const go = (x, y, steps = 6) => page.mouse.move(x, y, { steps });
/** Presses on a point and starts dragging */
export const lift = async (from) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await go(from.x - 4, from.y + 10, 3);
};
export const pickTool = async (name) => {
  await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    [
      ...document.querySelectorAll(
        '#left-panel .lp-head-tool [aria-label="Back to tools"]'
      ),
    ]
      .find((b) => b.getClientRects().length)
      ?.click();
    await s(300);
    const box = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    box.value = name;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await s(200);
    [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === name)
      ?.click();
  }, name);
};
export const closeTool = () =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '#left-panel .lp-head-tool [aria-label="Back to tools"]'
      ),
    ]
      .find((b) => b.getClientRects().length)
      ?.click()
  );
export const undo = async () => {
  await page.click('#undo-btn');
  await sleep(300);
};
export const log = () =>
  existsSync(logFile)
    ? readFileSync(logFile, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l).file)
    : [];
/** The next file dragged out, once there are more than `n` */
export const dragged = async (n) => {
  for (let i = 0; i < 100 && log().length <= n; i++) await sleep(80);
  return log()[n];
};
export const widths = async (file) =>
  (await PDFDocument.load(readFileSync(file)))
    .getPages()
    .map((p) => Math.round(p.getWidth()));
/** A drag from outside: these files, over the window and dropped */
export const dragIn = async (type, files, x, y, modifiers = 0) =>
  cdp.send('Input.dispatchDragEvent', {
    type,
    x,
    y,
    modifiers,
    data: { items: [], files, dragOperationsMask: 1 | 2 },
  });
