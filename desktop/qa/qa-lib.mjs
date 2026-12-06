// Full QA helpers: drive Paperwing as a person would (real mouse and
// keyboard events through DevTools), on Windows (a running dev app, QA_PORT)
// or anywhere else (the bench harness launches the app: QA_DESKTOP).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, appendFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

export const DESKTOP = resolve(process.env.QA_DESKTOP || 'D:/Rohan/Claude/Paperwing/wt-test20/desktop');
export const FIX = resolve(DESKTOP, '../src/tests/fixtures') + '/';
export const INP = resolve(process.env.QA_INPUTS || 'D:/tools/tmp/inputs') + '/';
export const OUT = resolve(process.env.QA_OUT || 'D:/tools/tmp/qa/out');
mkdirSync(OUT, { recursive: true });
const require = createRequire(join(DESKTOP, 'package.json'));
const puppeteer = require('puppeteer-core');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser, app;
export let page;
if (process.env.QA_PORT) {
  browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${process.env.QA_PORT}`, defaultViewport: null, protocolTimeout: 900000 });
  page = (await browser.pages()).find((p) => /app\.html/.test(p.url()));
} else {
  const { launch } = await import(new URL(`file:///${join(DESKTOP, 'bench/harness.mjs').replace(/\\/g, '/')}`).href);
  app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: join(OUT, 'saves') } });
  page = app.page;
  browser = app.browser;
}
export const isLinux = process.platform === 'linux';
export const isMac = process.platform === 'darwin';
export const MOD = isMac ? 'Meta' : 'Control';

/* ---- results ----------------------------------------------------------- */
const section = process.argv[1].split(/[\\/]/).pop().replace(/\.mjs$/, '');
const LOG = join(OUT, `${section}.log`);
writeFileSync(LOG, '');
export const results = [];
let group = '';
export const errors = [];
const BENIGN = /favicon|DevTools|Autofill|Electron Security Warning|ResizeObserver loop|net::ERR_FILE_NOT_FOUND.*\.map|Download the React DevTools/i;
// LibreOffice's and Tesseract's own logging (the converters and OCR print it
// to the console as they work: not errors)
const ENGINE_LOG = /^(warn|info):[a-z0-9.]+:|\[LOK C\+\+\]|Estimating resolution as|Detected \d+ diacritics|Warning: Invalid resolution/i;
page.on('console', (m) => {
  if (m.type() === 'error' && !BENIGN.test(m.text()) && !ENGINE_LOG.test(m.text())) errors.push(`[${group}] console: ${m.text().slice(0, 300)}`);
});
page.on('pageerror', (e) => errors.push(`[${group}] pageerror: ${(e.stack || e.message).slice(0, 500)}`));
page.on('dialog', async (d) => {
  errors.push(`[${group}] browser dialog (Paperwing never shows these): ${d.type()} ${d.message().slice(0, 120)}`);
  try { await d.dismiss(); } catch {}
});

export function log(line) {
  console.log(line);
  appendFileSync(LOG, line + '\n');
}
export function setGroup(g) {
  group = g;
  log(`\n## ${g}`);
}
export function check(ok, label, extra = '') {
  results.push({ group, label, ok: !!ok, extra: String(extra ?? '') });
  log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${String(extra).slice(0, 300)})` : ''}`);
  return !!ok;
}
export function note(label) {
  log(`note ${label}`);
}
let errSeen = 0;
/** Errors since the last call: a check of their own */
export function noNewErrors(label = 'no errors') {
  const fresh = errors.slice(errSeen);
  errSeen = errors.length;
  check(!fresh.length, `${group}: ${label}`, fresh.slice(0, 4).join(' || '));
}
/** Errors a check expects (a tool refusing a wrong file): set aside */
export function dropErrors() { errSeen = errors.length; }
export async function finish() {
  noNewErrors('no errors at the end');
  const failed = results.filter((r) => !r.ok);
  log(`\n# ${section}: ${results.length - failed.length}/${results.length} ok, ${failed.length} failed`);
  for (const f of failed) log(`  FAIL [${f.group}] ${f.label} ${f.extra ? '(' + f.extra.slice(0, 200) + ')' : ''}`);
  writeFileSync(join(OUT, `${section}.json`), JSON.stringify({ results, errors }, null, 1));
  if (app) await app.close();
  else browser.disconnect();
  process.exit(failed.length ? 1 : 0);
}

/* ---- the page ----------------------------------------------------------- */
export const ev = (fn, ...a) => page.evaluate(fn, ...a);
export async function shot(name) {
  try {
    await page.screenshot({ path: join(OUT, `${section}-${name}.png`) });
  } catch (e) {
    note(`screenshot ${name} failed: ${e.message}`);
  }
}
/** Waits until fn (in the page) is truthy */
export async function until(fn, arg, timeout = 15000, step = 150) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(step);
  }
  return false;
}

/** The centre of the first visible element matching (in the page, or the
 *  viewer's shadow root with shadow: true), optionally with this text */
export async function where(sel, { text, shadow = false, within } = {}) {
  return ev(
    ({ sel, text, shadow, within }) => {
      const root = shadow ? window.__acro.viewer.shadow() : document;
      const scope = within ? [...root.querySelectorAll(within)].find((w) => w.getClientRects().length && w.getBoundingClientRect().width > 50) : root;
      if (!scope) return null;
      const re = text ? new RegExp(text, 'i') : null;
      const lab = (e) => (e.getAttribute('aria-label') || e.getAttribute('data-tip') || e.getAttribute('title') || '') + ' ' + (e.textContent || '');
      const el = [...scope.querySelectorAll(sel)].find((e) => {
        if (!e.getClientRects().length) return false;
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || cs.display === 'none') return false;
        return !re || re.test(lab(e).replace(/\s+/g, ' ').trim());
      });
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' };
    },
    { sel, text, shadow, within }
  );
}
/** Clicks it with the mouse, as a person would; false if it isn't there */
export async function click(sel, opts = {}) {
  const p = await where(sel, opts);
  if (!p) return false;
  await page.mouse.click(p.x, p.y, { button: opts.button || 'left', clickCount: opts.count || 1 });
  await sleep(opts.wait ?? 350);
  return p;
}
export async function key(combo, wait = 300) {
  const parts = combo.split('+');
  const k = parts.pop();
  for (const m of parts) await page.keyboard.down(m === 'Mod' ? MOD : m);
  await page.keyboard.press(k);
  for (const m of parts.reverse()) await page.keyboard.up(m === 'Mod' ? MOD : m);
  await sleep(wait);
}
export async function type(text) {
  await page.keyboard.type(text, { delay: 15 });
}

/** Visible app dialogs (title + text) */
export const dialogs = () =>
  ev(() =>
    [...document.querySelectorAll('.dlg')]
      .filter((d) => d.getClientRects().length)
      .map((d) => ({ title: (d.querySelector('h2, .dlg-title')?.textContent ?? '').trim(), text: d.innerText.replace(/\s+/g, ' ').slice(0, 300) }))
  );
/** Visible menu items */
export const menuItems = () =>
  ev(() =>
    [...document.querySelectorAll('.menu [role=menuitem], .menu .menu-item, .menu [role=menuitemradio], .menu [role=menuitemcheckbox]')]
      .filter((x) => x.getClientRects().length)
      .map((x) => ({ t: x.textContent.trim().replace(/\s+/g, ' '), disabled: x.getAttribute('aria-disabled') === 'true' || x.disabled || x.classList.contains('is-disabled'), sub: x.getAttribute('aria-haspopup') === 'true' || x.classList.contains('has-sub') }))
  );
export const menuOpen = () => ev(() => [...document.querySelectorAll('.menu')].some((e) => e.getClientRects().length));
export const toasts = () => ev(() => [...document.querySelectorAll('.toast')].filter((t) => t.getClientRects().length).map((t) => t.innerText.replace(/\s+/g, ' ').trim()));
export const tabs = () => ev(() => [...document.querySelectorAll('#tabs .tab')].map((t) => t.innerText.trim()));
export const leftText = () => ev(() => document.querySelector('#left-panel')?.innerText ?? '');

/** Closes menus, popovers and dialogs (Cancel / Close / Not now / Don't save) */
export async function settle() {
  // Read mode, full screen, read aloud: out of them first
  for (let i = 0; i < 3; i++) {
    const mode = await ev(() => (document.body.classList.contains('is-reading') ? 'read' : '') + (document.fullscreenElement ? 'full' : '') + ([...document.querySelectorAll('.ra-bar')].some((b) => b.getClientRects().length) ? 'ra' : ''));
    if (!mode) break;
    if (mode.includes('ra')) await ev(() => document.querySelector('.ra-bar .ra-stop')?.click());
    else await page.keyboard.press('Escape');
    await sleep(600);
  }
  for (let i = 0; i < 4; i++) {
    const open = await ev(() => !!document.querySelector('.menu, .tour, .popover:not([hidden])') || [...document.querySelectorAll('.dlg')].some((d) => d.getClientRects().length));
    if (!open) break;
    const clicked = await ev(() => {
      const d = [...document.querySelectorAll('.dlg')].filter((x) => x.getClientRects().length).at(-1);
      const b = d && [...d.querySelectorAll('button')].find((b) => b.getClientRects().length && /^(cancel|close|not now|don.t save|discard|no thanks|ok|done|got it)$/i.test(b.textContent.trim()));
      if (b) { b.click(); return true; }
      return false;
    });
    if (!clicked) await page.keyboard.press('Escape');
    await sleep(300);
  }
}

/** Opens a file the way the file manager does (a second launch) */
export async function openFile(path) {
  const name = path.split(/[\\/]/).pop();
  if (app) await app.openFile(path);
  else {
    const exe = process.platform === 'win32' ? join(DESKTOP, 'node_modules/electron/dist/electron.exe') : join(DESKTOP, 'node_modules/.bin/electron');
    const second = spawn(exe, ['.', path], {
      cwd: DESKTOP,
      env: { ...process.env, PAPERWING_USER_DATA: 'D:/tools/tmp/pw-dev-profile', PAPERWING_TEST_SAVE_DIR: 'D:/tools/tmp/pw-saves', TEMP: 'D:/tools/tmp', TMP: 'D:/tools/tmp' },
      stdio: 'ignore',
    });
    await new Promise((r) => second.once('exit', r));
  }
  const ok = await until((n) => [...document.querySelectorAll('#tabs .tab')].some((t) => t.innerText.includes(n)), name, 20000);
  await until(() => { const v = window.__acro?.viewer; return v && v.current && v.pageSizes(v.current)?.length > 0; }, null, 20000);
  await sleep(800);
  return !!ok;
}
export async function focusTab(name) {
  const p = await where('#tabs .tab', { text: name.replace(/[.()]/g, '\\$&') });
  if (!p) return false;
  await page.mouse.click(p.x - p.w / 4, p.y);
  await sleep(700);
  return true;
}
/** Closes every tab with this in its name, without saving */
export async function closeTabs(name) {
  for (let i = 0; i < 10; i++) {
    const has = await ev((n) => { const b = [...document.querySelectorAll('#tabs .tab')].find((t) => t.innerText.includes(n))?.querySelector('[aria-label="Close tab"]'); if (!b) return false; b.click(); return true; }, name);
    if (has === false) break;
    await sleep(600);
    await ev(() => {
      const d = [...document.querySelectorAll('.dlg')].find((x) => x.getClientRects().length);
      [...(d?.querySelectorAll('button') ?? [])].find((b) => /don.t save|discard/i.test(b.textContent))?.click();
    });
    await sleep(500);
  }
}
/** Closes the tab and opens a fresh copy of the fixture */
export async function fresh(name, dir = FIX) {
  await closeTabs(name);
  return openFile(dir + name);
}

/** What's on screen, roughly: to tell whether a click did anything */
export const signature = () =>
  ev(() => JSON.stringify({
    d: [...document.querySelectorAll('.dlg')].filter((x) => x.getClientRects().length).map((x) => x.innerText.slice(0, 40)),
    t: !!document.querySelector('.tour'),
    m: [...document.querySelectorAll('.menu')].filter((x) => x.getClientRects().length).length,
    r: document.body.classList.contains('is-reading'),
    f: !!document.fullscreenElement,
    ra: [...document.querySelectorAll('.ra-bar')].some((b) => b.getClientRects().length),
    o: [...document.body.children].filter((e) => e.getClientRects().length && getComputedStyle(e).position === 'fixed').map((e) => e.className).join(','),
    lp: (document.querySelector('#left-panel')?.innerText ?? '').slice(0, 80),
    tabs: document.querySelectorAll('#tabs .tab').length,
    sp: (document.querySelector('#side-panel')?.innerText ?? '').slice(0, 40),
  }));

/* ---- the document -------------------------------------------------------- */
export const docState = () =>
  ev(() => {
    const v = window.__acro.viewer;
    const s = v.current ? v.pageSizes(v.current) : [];
    const u = document.getElementById('undo-btn');
    const r = document.getElementById('redo-btn');
    const tip = (b) => (b?.getAttribute('data-tip') || b?.title || '').replace(/\s*\(.*$/, '');
    return { pages: s.length, w: Math.round(s[0]?.width ?? 0), h: Math.round(s[0]?.height ?? 0), undo: u?.disabled ? '' : tip(u), redo: r?.disabled ? '' : tip(r), zoom: document.querySelector('.rr-zoom')?.textContent.trim() ?? '' };
  });
/** The page box of page n (0-based) on screen */
export async function pageBox(n = 0) {
  return ev(async (n) => {
    const v = window.__acro.viewer;
    const p = window.__acro.pageBox(v.current, n);
    if (!p) return null;
    p.scrollIntoView({ block: 'start' });
    await new Promise((r) => setTimeout(r, 500));
    const r = p.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, n);
}
/** The viewer's visible centre */
export const viewerCentre = () => ev(() => { const r = document.getElementById('viewer-host').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
export async function drag(x0, y0, x1, y1, steps = 10) {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) await page.mouse.move(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
  await page.mouse.up();
  await sleep(600);
}
/** Ctrl + mouse wheel at a point */
export async function ctrlWheel(x, y, dy) {
  await page.mouse.move(x, y);
  await page.keyboard.down(MOD);
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel({ deltaY: dy });
    await sleep(120);
  }
  await page.keyboard.up(MOD);
  await sleep(900);
}
/** A hash of a screenshot, to tell whether anything changed */
export async function look(clip) {
  const buf = await page.screenshot(clip ? { clip } : {});
  let h = 0;
  for (let i = 0; i < buf.length; i += 97) h = (h * 31 + buf[i]) | 0;
  return h;
}

/* ---- tools ---------------------------------------------------------------- */
export async function backToTools() {
  await ev(() => document.querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')?.click());
  await sleep(500);
  await ev(() => {
    const d = [...document.querySelectorAll('.dlg')].find((x) => x.getClientRects().length);
    [...(d?.querySelectorAll('button') ?? [])].find((b) => /discard|don.t save|leave/i.test(b.textContent))?.click();
  });
  await sleep(300);
}
/** Opens a tool by typing its name in All tools' search and clicking it */
export async function openTool(name) {
  await backToTools();
  // All tools first
  // (a click on the All tools tab while it's open closes the panel)
  if (!(await where('#left-panel .lp-search input'))) await click('#gb-tabs button[data-panel=all]', { wait: 600 });
  if (!(await where('#left-panel .lp-search input'))) await click('#gb-tabs button[data-panel=all]', { wait: 600 });
  const s = await click('#left-panel .lp-search input');
  if (!s) return false;
  await key('Mod+a', 50);
  await type(name);
  await sleep(400);
  const ok = await ev((name) => {
    const t = [...document.querySelectorAll('#left-panel .lp-tool')].filter((x) => x.getClientRects().length).find((x) => x.textContent.trim() === name);
    if (!t) return false;
    t.scrollIntoView({ block: 'nearest' });
    return true;
  }, name);
  if (!ok) return false;
  const p = await ev((name) => {
    const t = [...document.querySelectorAll('#left-panel .lp-tool')].filter((x) => x.getClientRects().length).find((x) => x.textContent.trim() === name);
    const r = t.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
  await page.mouse.click(p.x, p.y);
  await sleep(1200);
  for (let i = 0; i < 40; i++) {
    const busy = await ev(() => /Opening|Loading|Starting|Getting .* ready/.test(document.querySelector('#left-panel')?.innerText ?? '') || !!document.querySelector('#left-panel .tp-loading, .tool-loading'));
    if (!busy) break;
    await sleep(500);
  }
  await sleep(500);
  return true;
}
/** Presses the tool's main button; answers its dialogs; waits for it */
export async function runTool(timeout = 240000) {
  const b = await where('#left-panel .tp-run');
  if (!b) return { state: 'no run' };
  if (b.disabled) return { state: 'disabled' };
  await page.mouse.click(b.x, b.y);
  const t0 = Date.now();
  let started = false;
  const seen = [];
  while (Date.now() - t0 < timeout) {
    await sleep(200);
    const dlg = await ev(() => {
      const d = [...document.querySelectorAll('.dlg, [role=alertdialog]')].find((x) => x.getClientRects().length && !x.closest('#left-panel'));
      if (!d) return null;
      return d.innerText.replace(/\s+/g, ' ').slice(0, 200);
    });
    if (dlg) {
      seen.push(dlg);
      if (seen.length > 5) return { state: 'dialogs', dialogs: seen };
      await ev(() => {
        const d = [...document.querySelectorAll('.dlg, [role=alertdialog]')].find((x) => x.getClientRects().length && !x.closest('#left-panel'));
        const bs = [...d.querySelectorAll('button')].filter((x) => x.getClientRects().length && !/cancel|close/i.test(x.textContent));
        (bs.find((x) => /accent|primary|dlg-ok/.test(x.className)) ?? bs.at(-1) ?? d.querySelector('button'))?.click();
      });
      await sleep(700);
      continue;
    }
    const busy = await ev(() => { const b = [...document.querySelectorAll('#left-panel .tp-run')].find((x) => x.getClientRects().length); return !!b && (b.classList.contains('is-busy') || b.disabled && /…|\.\.\./.test(b.textContent)); });
    if (busy) started = true;
    if (started && !busy) return { state: 'done', ms: Date.now() - t0, dialogs: seen };
    if (!started && Date.now() - t0 > 5000) return { state: 'quick', ms: Date.now() - t0, dialogs: seen };
  }
  return { state: 'timeout', dialogs: seen };
}
export async function upload(files, n = 0) {
  const inputs = (await page.$$('#left-panel input[type=file]'));
  if (!inputs[n]) return false;
  await inputs[n].uploadFile(...files);
  await sleep(2500);
  return true;
}
export function downloads() {
  if (!app) return [];
  const d = join(app.userData, 'downloads');
  return existsSync(d) ? readdirSync(d) : [];
}
