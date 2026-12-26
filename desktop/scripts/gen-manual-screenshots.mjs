/**
 * The manual's screenshots (manual/shots.yml), from the real desktop app
 * (bench/harness.mjs, off-screen), each in light and dark:
 * manual/images/<name>-light.webp, <name>-dark.webp and <name>.json (size,
 * kind, alt text and where each numbered callout points).
 *
 *   cd desktop && npm run build:web && node scripts/gen-manual-screenshots.mjs [name…]
 *
 * With no names it takes every shot a page uses. tool-<id> shots are a
 * tool's panel (or the whole window for a tool that fills it), as it opens
 * on the service agreement. The documents are the README's made-up samples
 * (docs/screenshots/samples); the Digital IDs are made up too
 * (scripts/standin-certs: nothing from this computer's certificate store).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { launch } from '../bench/harness.mjs';
import * as scanUi from '../bench/scan-bench-lib.mjs';
import { clickTool, goToPage, menu, sleep, waitThumbs, zoom } from './shots-kit.mjs';
import { STANDIN_NAME, standinCerts } from './standin-certs/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..', '..');
const MANUAL = resolve(ROOT, 'manual');
const OUT = resolve(MANUAL, 'images');
const SAMPLES = resolve(ROOT, 'docs', 'screenshots', 'samples');
mkdirSync(OUT, { recursive: true });

const W = 1280;
const H = 800;
const SCALE = 1.5;
const docs = {
  report: 'Halcyon Annual Report 2026.pdf',
  contract: 'Service Agreement - Northbeam.pdf',
  invoice: 'Invoice INV-2048.pdf',
  intake: 'Client intake - Northbeam.pdf',
};
const SHOTS = YAML.parse(readFileSync(resolve(MANUAL, 'shots.yml'), 'utf8')) ?? {};

/* The shots the pages use ---------------------------------------------- */
function usedShots() {
  const names = new Set();
  const walk = (dir) => {
    for (const n of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, n.name);
      if (n.isDirectory()) walk(p);
      else if (n.name.endsWith('.md'))
        for (const m of readFileSync(p, 'utf8').matchAll(/\{\{\s*shot\s+([\w-]+)/g)) names.add(m[1]);
    }
  };
  walk(resolve(MANUAL, 'content', 'en'));
  return names;
}

/* The app ---------------------------------------------------------------- */
async function start(keys = [], env = {}) {
  const file = (k) => join(SAMPLES, docs[k]);
  const app = await launch({ args: keys.slice(0, 1).map(file), env });
  const { page } = app;
  await page.setViewport({ width: W, height: H, deviceScaleFactor: SCALE });
  await theme(page, 'light');
  const cdp = await page.target().createCDPSession();
  await cdp.send('Emulation.setScrollbarsHidden', { hidden: true });
  for (const [i, k] of keys.entries()) {
    if (i) await app.openFile(file(k));
    await shown(page, docs[k], i + 1);
  }
  await sleep(2000);
  return app;
}

const theme = (page, value) => page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);

async function shown(page, name, tabs = 1) {
  await page.waitForFunction(
    (name, tabs) =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading') &&
      document.querySelectorAll('#tabs [role="tab"]').length >= tabs &&
      document.querySelector('#tabs [role="tab"][aria-selected="true"]')?.textContent.includes(name.slice(0, 12)),
    { timeout: 45000 },
    name,
    tabs
  );
  await sleep(1200);
}

/** Every element's box on screen, by selector (or a function run in the page
 *  that returns an element), searching shadow roots too */
async function boxOf(page, target) {
  return page.evaluate(
    (sel, fn) => {
      const deep = (root, s) => {
        const hit = root.querySelector(s);
        if (hit) return hit;
        for (const el of root.querySelectorAll('*'))
          if (el.shadowRoot) {
            const x = deep(el.shadowRoot, s);
            if (x) return x;
          }
        return null;
      };
      // eslint-disable-next-line no-new-func
      const el = fn ? new Function(`return (${fn})()`)() : deep(document, sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width && r.height ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
    },
    typeof target === 'string' ? target : null,
    typeof target === 'function' ? target.toString() : null
  );
}

/** The open dialog (the last one) or menu */
const openDialog = () =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], #popover-layer .popover, #popover-layer .menu, #popover-layer [role="menu"]')]
    .filter((e) => e.getClientRects().length)
    .pop();

const noToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));

/**
 * Takes the shot in light and dark. `area`: 'window', a selector, a function
 * returning an element, or a box; `pad` around it (dialogs: some of what's
 * behind). `callouts`: a target per numbered label, in shots.yml's order.
 */
async function take(page, name, { area = 'window', pad = 0, callouts = [], labels, alt, hover } = {}) {
  const info = SHOTS[name] ?? {};
  // (a scene can make the window taller, for a long dialog)
  const { width: W, height: H } = page.viewport();
  // (the pointer out of the way, or over what a callout needs shown)
  const over = hover && (await boxOf(page, hover));
  if (over) await page.mouse.move(over.x + over.w / 2, over.y + over.h / 2);
  else await page.mouse.move(W - 2, H - 2);
  await sleep(300);
  let clip = { x: 0, y: 0, w: W, h: H };
  if (area !== 'window') {
    const b = typeof area === 'object' && 'x' in area ? area : await boxOf(page, area);
    if (!b) throw new Error(`${name}: nothing to take (${area})`);
    const x = Math.max(0, b.x - pad);
    const y = Math.max(0, b.y - pad);
    clip = { x, y, w: Math.min(W, b.x + b.w + pad) - x, h: Math.min(H, b.y + b.h + pad) - y };
  }
  const marks = [];
  for (const [i, t] of callouts.entries()) {
    if (!t) continue;
    const b = await boxOf(page, t);
    if (!b) {
      console.warn(`  ${name}: callout ${i + 1} (${info.callouts?.[i] ?? '?'}) not found`);
      continue;
    }
    const k = SCALE;
    marks.push({
      n: i + 1,
      label: labels?.[i] ?? info.callouts?.[i],
      x: Math.round((b.x - clip.x) * k),
      y: Math.round((b.y - clip.y) * k),
      w: Math.round(b.w * k),
      h: Math.round(b.h * k),
    });
  }
  for (const t of ['light', 'dark']) {
    await theme(page, t);
    await noToasts(page);
    await sleep(700);
    const img = await page.screenshot({
      type: 'webp',
      quality: 88,
      clip: { x: clip.x, y: clip.y, width: clip.w, height: clip.h },
    });
    writeFileSync(resolve(OUT, `${name}-${t}.webp`), img);
  }
  await theme(page, 'light');
  writeFileSync(
    resolve(OUT, `${name}.json`),
    JSON.stringify(
      {
        width: Math.round(clip.w * SCALE),
        height: Math.round(clip.h * SCALE),
        kind: info.kind ?? (name.startsWith('tool-') ? 'panel' : 'window'),
        alt: alt ?? info.scene ?? '',
        callouts: marks,
      },
      null,
      2
    ) + '\n'
  );
  console.log(`  ${name} ✓`);
}

const fitPage = (page) => zoom(page, 'fit-page');
const fitWidth = (page) => zoom(page, 'fit-width');
/** Shows a panel tab (clicking the one already shown would close the panel) */
const panelTab = async (page, which) => {
  const state = await page.$eval(`#gb-tabs [data-panel="${which}"]`, (b) => ({
    active: b.classList.contains('is-active'),
    open: !document.querySelector('#left-panel').classList.contains('is-closed'),
  }));
  if (state.active && state.open) return;
  await page.click(`#gb-tabs [data-panel="${which}"]`);
  await sleep(900);
};
const escape = async (page) => {
  await page.keyboard.press('Escape');
  await sleep(400);
};

/* Tool panels ------------------------------------------------------------ */
/** Opens a tool from All tools, by searching for its name */
async function openTool(page, name) {
  await panelTab(page, 'all');
  // (a tool already open in the panel: back to the list first)
  const back = await page.$('.lp-head-tool button[aria-label="Back to tools"]');
  if (back) {
    await back.click();
    await sleep(700);
  }
  const input = await page.waitForSelector('.lp-search input', { visible: true });
  await input.evaluate((i) => {
    i.value = '';
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await input.click();
  await page.keyboard.type(name, { delay: 10 });
  await sleep(500);
  await clickTool(page, name);
}

async function toolShots(names) {
  if (!names.length) return;
  const ref = JSON.parse(
    (await import('node:child_process')).execFileSync(process.execPath, [resolve(MANUAL, 'scripts', 'reference.mjs'), '--json'], {
      cwd: ROOT,
      maxBuffer: 64 << 20,
    })
  );
  let app = await start(['contract']);
  let page = app.page;
  try {
    await fitPage(page);
    for (const name of names) {
      // a tool that opened its own tab: start again with only the agreement
      if ((await page.$$('#tabs [role="tab"]')).length > 1) {
        await app.close();
        app = await start(['contract']);
        page = app.page;
        await fitPage(page);
      }
      const tool = ref.tools.find((t) => t.id === name.slice(5));
      if (!tool) {
        console.warn(`  ${name}: no such tool`);
        continue;
      }
      try {
        await openTool(page, tool.name);
      } catch (e) {
        console.warn(`  ${name}: couldn't open (${e.message})`);
        if (process.env.SHOTS_DEBUG) await page.screenshot({ path: 'D:/tools/tmp/shot-debug.png' });
        continue;
      }
      await sleep(tool.kind === 'panel' ? 3500 : 7000);
      const full = await page.evaluate(() => !!document.querySelector('#tool-full')?.getClientRects().length && document.querySelector('#tool-full').childElementCount > 0);
      if (full || tool.kind !== 'panel') await take(page, name, { alt: `${tool.name}, as it opens.` });
      else await take(page, name, { area: '#left-panel', alt: `${tool.name}'s panel, beside the document.` });
      // back to all tools
      const back = await page.$('#left-panel [aria-label="Back to tools"], #tool-full [aria-label="Back to tools"], [aria-label="Close tool"]');
      if (back) await back.click();
      else await escape(page);
      await sleep(1200);
    }
  } finally {
    await app.close();
  }
}

/* Named shots -------------------------------------------------------------- */
const scenes = {
  async home() {
    const app = await start([]);
    const { page } = app;
    // a few recent files, as after a week of use
    for (const k of ['report', 'invoice', 'contract']) {
      await app.openFile(join(SAMPLES, docs[k]));
      await sleep(2500);
    }
    await page.click('#home-btn');
    await sleep(1500);
    // one file starred, so its star shows
    await page.$eval('#recent-list [data-id] .row-star', (b) => b.click());
    await sleep(800);
    await take(page, 'home', {
      callouts: ['#home-search', '#rec-tools', '#home-drop', '#recent-list', '#recent-list .row-star.is-on'],
    });
    await app.close();
  },

  async 'window-tour'() {
    const app = await start(['contract', 'report']);
    const { page } = app;
    await page.click(rail('Page thumbnails'));
    await sleep(800);
    await fitPage(page);
    await waitThumbs(page);
    await take(page, 'window-tour', {
      callouts: [
        '#menu-btn',
        '#home-btn',
        '#tabs',
        '#create-btn',
        '#help-btn',
        '#gb-tabs',
        '#find-btn',
        '#undo-btn',
        '#save-btn',
        '#share-btn',
        '#left-panel',
        '#viewer-host',
        '#quickbar',
        '#right-rail',
      ],
    });
    await app.close();
  },

  async 'all-tools'() {
    const app = await start(['invoice']);
    const { page } = app;
    const input = await page.waitForSelector('.lp-search input', { visible: true });
    await input.click();
    await page.keyboard.type('pdf to', { delay: 30 });
    await sleep(800);
    await take(page, 'all-tools', { area: '#left-panel' });
    await app.close();
  },

  async 'edit-panel'() {
    await panelShot('edit', 'edit-panel');
  },
  async 'convert-panel'() {
    await panelShot('convert', 'convert-panel');
  },
  async 'esign-panel'() {
    await panelShot('sign', 'esign-panel');
  },

  async 'menu-main'() {
    await menuShot('#menu-btn', 'menu-main');
  },
  async 'menu-help'() {
    await menuShot('#help-btn', 'menu-help');
  },
  async 'menu-create'() {
    await menuShot('#create-btn', 'menu-create');
  },
  async 'share-menu'() {
    await menuShot('#share-btn', 'share-menu');
  },

  async 'tab-menu'() {
    const app = await start(['contract', 'report']);
    const { page } = app;
    const tab = await page.$('#tabs [role="tab"]');
    const b = await tab.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await sleep(600);
    await take(page, 'tab-menu', { area: unionOf('#tabs', openDialog), pad: 16 });
    await app.close();
  },

  async 'shortcuts-dialog'() {
    const app = await start(['contract']);
    const { page } = app;
    await menu(page, '#help-btn', 'Keyboard shortcuts');
    await take(page, 'shortcuts-dialog', { area: openDialog, pad: 24 });
    await app.close();
  },

  async preferences() {
    const app = await start(['contract']);
    const { page } = app;
    await page.setViewport({ width: W, height: 1240, deviceScaleFactor: SCALE });
    await sleep(800);
    await menu(page, '#menu-btn', 'Preferences');
    await take(page, 'preferences', { area: openDialog, pad: 24 });
    await app.close();
  },

  async 'report-problem'() {
    const app = await start(['contract']);
    const { page } = app;
    await menu(page, '#help-btn', 'Report a problem');
    await sleep(800);
    await take(page, 'report-problem', { area: openDialog, pad: 24 });
    await app.close();
  },

  async 'command-search'() {
    const app = await start(['contract']);
    const { page } = app;
    await page.click('#find-btn');
    await sleep(500);
    await page.keyboard.type('rotate', { delay: 40 });
    await sleep(900);
    await take(page, 'command-search', { area: openDialog, pad: 24 });
    await app.close();
  },

  async quickbar() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    // the tool buttons (not the grip, nor the small arrows beside them)
    const labels = await page.$$eval('#quickbar button', (bs) =>
      bs.filter((b) => b.getBoundingClientRect().width > 28 && b.getAttribute('aria-label')).map((b) => b.getAttribute('aria-label'))
    );
    // (no numbers: the page's table names each tool)
    await take(page, 'quickbar', {
      area: '#quickbar',
      pad: 18,
      alt: `The floating toolbar: ${labels.join(', ')}.`,
    });
    await app.close();
  },

  async 'right-rail'() {
    const app = await start(['report']);
    const { page } = app;
    await fitWidth(page);
    await take(page, 'right-rail', { area: '#right-rail', pad: 12 });
    await app.close();
  },

  async 'read-mode'() {
    const app = await start(['report']);
    const { page } = app;
    await page.keyboard.down('Control');
    await page.keyboard.press('h');
    await page.keyboard.up('Control');
    await sleep(2500);
    await take(page, 'read-mode');
    await app.close();
  },
};

/* Second batch: viewing, editing, forms, signing, scanning ---------------- */
const rail = (label) => `#right-rail [aria-label="${label}"]`;
const ctrl = async (page, key, shift = false) => {
  await page.keyboard.down('Control');
  if (shift) await page.keyboard.down('Shift');
  await page.keyboard.press(key);
  if (shift) await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
};
/** Types into a form field on the page (pdf.js's form layer) */
async function typeIn(page, name, text) {
  const at = await page.evaluate(async (name) => {
    const c = [...document.querySelector('embedpdf-container').shadowRoot.querySelectorAll('.pwf-layer [data-element-id]')].find(
      (x) => x.getAttribute('name') === name
    );
    if (!c) return null;
    c.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 400));
    const r = c.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
  if (!at) throw new Error(`no field ${name}`);
  await page.mouse.click(at.x, at.y);
  await sleep(150);
  if (text) await page.keyboard.type(text, { delay: 10 });
}
/** Drags across part of the page in view (fractions of the viewer) */
async function dragOnPage(page, [x0, y0, x1, y1]) {
  const b = await boxOf(page, '#viewer-host');
  const at = (fx, fy) => [b.x + b.w * fx, b.y + b.h * fy];
  await page.mouse.move(...at(x0, y0));
  await page.mouse.down();
  await page.mouse.move(...at((x0 + x1) / 2, (y0 + y1) / 2), { steps: 8 });
  await page.mouse.move(...at(x1, y1), { steps: 8 });
  await page.mouse.up();
  await sleep(600);
}

Object.assign(scenes, {
  async 'thumbnails-menu'() {
    const app = await start(['report']);
    const { page } = app;
    await page.click(rail('Page thumbnails'));
    await waitThumbs(page);
    const thumb = await page.evaluateHandle(() => {
      const found = [];
      const walk = (root) =>
        root.querySelectorAll('*').forEach((el) => {
          if (el.shadowRoot) walk(el.shadowRoot);
          if (el.tagName === 'IMG' || el.tagName === 'CANVAS') found.push(el);
        });
      walk(document);
      return found.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 40 && r.width < 220 && r.left > innerWidth * 0.6 && r.top > 120;
      })[1];
    });
    const b = await thumb.asElement().boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await sleep(700);
    await take(page, 'thumbnails-menu', { area: { x: 987, y: 100, w: W - 987, h: H - 100 } });
    await app.close();
  },

  async 'page-display'() {
    const app = await start(['report']);
    const { page } = app;
    await page.click(rail('Page display'));
    await sleep(700);
    await take(page, 'page-display', { area: unionOf(rail('Page display'), openDialog), pad: 20 });
    await app.close();
  },

  async 'zoom-menu'() {
    const app = await start(['report']);
    const { page } = app;
    await page.click(rail('Zoom level'));
    await sleep(700);
    await take(page, 'zoom-menu', { area: unionOf(rail('Zoom level'), openDialog), pad: 20 });
    await app.close();
  },

  async 'find-bar'() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    await ctrl(page, 'f');
    await sleep(800);
    await page.keyboard.type('Client', { delay: 40 });
    await page.keyboard.press('Enter');
    await sleep(2000);
    await take(page, 'find-bar');
    await app.close();
  },

  async 'advanced-search'() {
    const app = await start(['contract']);
    const { page } = app;
    await ctrl(page, 'f', true);
    await sleep(800);
    await page.keyboard.type('payment', { delay: 40 });
    await page.keyboard.press('Enter');
    await sleep(2000);
    await take(page, 'advanced-search', { area: { x: W - 420, y: 60, w: 420, h: H - 60 } });
    await app.close();
  },

  async 'read-aloud'() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    await menu(page, '#menu-btn', 'Read this page aloud');
    await sleep(3500);
    await take(page, 'read-aloud');
    await page.keyboard.press('Escape');
    await app.close();
  },

  async properties() {
    const app = await start(['report']);
    const { page } = app;
    await ctrl(page, 'd');
    await sleep(1500);
    await take(page, 'properties', { area: openDialog, pad: 24 });
    await app.close();
  },

  async 'print-dialog'() {
    const app = await start(['report']);
    const { page } = app;
    await page.click('#print-btn');
    await sleep(5000);
    await take(page, 'print-dialog');
    await app.close();
  },

  async 'undo-history'() {
    const app = await start(['contract']);
    const { page } = app;
    // three steps to go back to: rotate, add a blank page, rotate again
    for (const t of ['Rotate PDF', 'Add blank page', 'Rotate PDF']) {
      try {
        await openTool(page, t);
        await sleep(2500);
        const run = await page.$('#left-panel .tp-run, #left-panel button.accent-btn');
        if (run) await run.click();
        await sleep(3000);
      } catch (e) {
        console.warn(`  undo-history: ${t}: ${e.message}`);
      }
    }
    const undo = await page.$('#undo-btn');
    const b = await undo.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await sleep(700);
    await take(page, 'undo-history', { area: unionOf('#undo-btn', openDialog), pad: 20 });
    await app.close();
  },

  async 'edit-text'() {
    const app = await start(['invoice']);
    const { page } = app;
    await page.keyboard.press('t');
    await sleep(9000);
    // a text block selected, its settings showing (the editor is a frame)
    const frame = page.frames().find((f) => f.url().includes('edit-pdf-text'));
    let at = null;
    if (frame) {
      const fr = await page.$eval('.ept-frame', (e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y };
      });
      const p = await frame.evaluate(() => {
        // (where the "Discovery workshops" line sits on the page)
        const c = document.querySelector('#pageWrap canvas')?.getBoundingClientRect();
        return c && { x: c.x + c.width * 0.254, y: c.y + c.height * 0.351 };
      });
      if (p) at = { x: fr.x + p.x, y: fr.y + p.y };
    }
    if (at) {
      if (process.env.SHOTS_DEBUG) console.log('  edit-text: click at', at, 'frame', !!frame);
      // (nudged up until the Format panel shows a paragraph's settings)
      const idle = () =>
        page.evaluate(() => /Click a paragraph to format it/.test(document.querySelector('#side-panel')?.textContent ?? ''));
      for (const dy of [-25, -20, -30, -15, -35, -10, 0]) {
        await page.mouse.click(at.x, at.y + dy);
        await sleep(1500);
        if (!(await idle())) break;
      }
      if (await idle()) console.warn('  edit-text: nothing selected');
    } else console.warn('  edit-text: no text block to select', !!frame);
    await take(page, 'edit-text');
    await app.close();
  },

  async 'comments-panel'() {
    const app = await start(['report']);
    const { page } = app;
    // two comments from a reviewer: a highlight and a sticky note
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
      const rect = { origin: { x: 56, y: 251 }, size: { width: 292, height: 15 } };
      const when = new Date(Date.now() - 2 * 3600e3);
      a.createAnnotation(0, {
        type: 9,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect,
        segmentRects: [rect],
        color: '#FFD84D',
        opacity: 0.6,
        author: 'Maya Chen',
        created: when,
        modified: when,
        contents: 'Can we lead with the customer number here?',
      });
      a.createAnnotation(0, {
        type: 1,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect: { origin: { x: 470, y: 120 }, size: { width: 24, height: 24 } },
        color: '#FFD84D',
        author: 'Maya Chen',
        created: when,
        modified: when,
        contents: 'Cover photo to be replaced in the final version.',
      });
      for (const id of v.docIds.values()) v.cap('annotation').forDocument(id).deselectAnnotation?.();
    });
    await sleep(800);
    await page.click(rail('Comments'));
    await sleep(1500);
    await fitPage(page);
    await sleep(1200);
    await take(page, 'comments-panel');
    await app.close();
  },

  async 'markup-menu'() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    // the arrow beside Draw freehand opens the shapes
    const arrow = await page.evaluateHandle(() =>
      [...document.querySelectorAll('#quickbar .qb-arrow')].find((a) => /Draw/.test(a.getAttribute('aria-label')))
    );
    if (arrow.asElement()) await arrow.asElement().click();
    else console.warn('  markup-menu: no Draw arrow');
    await sleep(800);
    await take(page, 'markup-menu', { area: unionOf('#quickbar', openDialog), pad: 20 });
    await app.close();
  },

  async 'form-fill'() {
    const app = await start(['intake']);
    const { page } = app;
    await typeIn(page, 'Full name', 'Jordan Ellis');
    await typeIn(page, 'Company', 'Halcyon Labs');
    await typeIn(page, 'Email', 'jordan@halcyon.example');
    await typeIn(page, 'Phone', '+1 415 555 0142');
    for (const s of ['Strategy', 'Logo & identity', 'Web design']) await typeIn(page, s);
    await page.evaluate(() => document.activeElement?.blur());
    await page.click(rail('Form fields'));
    await sleep(1200);
    await fitPage(page);
    await sleep(2000);
    await take(page, 'form-fill');
    await app.close();
  },

  async 'organize-grid'() {
    const app = await start(['report']);
    const { page } = app;
    await openTool(page, 'Duplicate & organize');
    await sleep(6000);
    await take(page, 'organize-grid');
    await app.close();
  },

  async 'merge-files'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Combine files');
    await sleep(2500);
    const input = await page.$('#left-panel input[type=file]');
    if (input) {
      await input.uploadFile(join(SAMPLES, docs.invoice), join(SAMPLES, docs.report));
      await sleep(3000);
    } else console.warn('  merge-files: no file input');
    await take(page, 'merge-files', { area: '#left-panel' });
    await app.close();
  },

  async 'result-tab'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Split PDF');
    await sleep(2500);
    await take(page, 'result-tab', { area: { x: 0, y: 0, w: W, h: 60 } });
    await app.close();
  },

  async 'batch-actions'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Batch actions');
    await sleep(4000);
    await take(page, 'batch-actions');
    await app.close();
  },

  async compare() {
    // a second version of the agreement, with the fee and the timeline
    // changed (PyMuPDF: the old words removed, the new ones written)
    const changed = join(TMP, 'Service Agreement - Northbeam v2.pdf');
    execFileSync('python', [
      '-I',
      '-c',
      `import sys, pymupdf
doc = pymupdf.open(sys.argv[1])
page = doc[0]
for old, new in (("48,000", "52,500"), ("twelve (12) weeks", "fourteen (14) weeks")):
    for r in page.search_for(old):
        page.add_redact_annot(r, fill=(1, 1, 1))
        page.apply_redactions()
        page.insert_text((r.x0, r.y1 - 2), new, fontsize=r.height * 0.72, fontname="tiro")
doc.save(sys.argv[2])`,
      join(SAMPLES, docs.contract),
      changed,
    ]);
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Compare files');
    await sleep(2500);
    const input = await page.$('#left-panel input[type=file]');
    if (input) {
      await input.uploadFile(changed);
      await sleep(9000);
    } else console.warn('  compare: no file input');
    await take(page, 'compare');
    await app.close();
  },

  async measure() {
    const app = await start(['report']);
    const { page } = app;
    await openTool(page, 'Measure');
    await sleep(2500);
    await dragOnPage(page, [0.3, 0.45, 0.6, 0.45]);
    await sleep(1200);
    await take(page, 'measure');
    await app.close();
  },

  async 'redact-marks'() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    await openTool(page, 'Redact a PDF');
    await sleep(2500);
    await dragOnPage(page, [0.42, 0.33, 0.66, 0.37]);
    await dragOnPage(page, [0.42, 0.52, 0.6, 0.56]);
    await sleep(1000);
    await take(page, 'redact-marks');
    await app.close();
  },

  async 'find-redact'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Redact a PDF');
    await sleep(2500);
    const input = await page.$('#left-panel input[type=text], #left-panel input[type=search], #left-panel textarea');
    if (input) {
      await input.click();
      await page.keyboard.type('Northbeam', { delay: 30 });
      await scanUi.click(page, '#left-panel button', 'Search');
      await sleep(4000);
      // (the results are under the search: scrolled to, with the field still in sight)
      const n = await page.evaluate(() => {
        const r = document.querySelector('#left-panel .rf-results');
        if (!r || !r.childElementCount) return 0;
        const f = document.querySelector('#left-panel input[type=text], #left-panel input[type=search]');
        (f ?? r).scrollIntoView({ block: 'start' });
        return r.childElementCount;
      });
      if (!n) console.warn('  find-redact: no results listed');
      await sleep(500);
    }
    await take(page, 'find-redact', { area: '#left-panel' });
    await app.close();
  },

  async 'fill-sign'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Fill & Sign');
    await sleep(3000);
    await take(page, 'fill-sign');
    await app.close();
  },

  async 'request-signature'() {
    const app = await start(['contract']);
    const { page } = app;
    await openTool(page, 'Request signature');
    await sleep(3000);
    // the client's side of the signature lines, on the last page
    await fitWidth(page);
    await sleep(800);
    await goToPage(page, 2);
    await sleep(1500);
    const place = async (pick, x, y, w, h) => {
      await scanUi.click(page, `#left-panel .tp-tool-btn[data-type="${pick}"]`);
      const p = await page.evaluate(
        ({ x, y }) => {
          const v = window.__acro.viewer;
          const r = v.shadow().querySelector('.ffc-layer[data-page="1"]').getBoundingClientRect();
          const s = r.width / v.pageSizes(v.current)[1].width;
          return { x: r.x + x * s, y: r.y + y * s, s };
        },
        { x, y }
      );
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(p.x + w * p.s, p.y + h * p.s, { steps: 6 });
      await page.mouse.up();
      await sleep(400);
    };
    await place('signed', 346, 444, 130, 18);
    await place('signature', 317, 338, 210, 44);
    await take(page, 'request-signature');
    await app.close();
  },

  async 'form-creator'() {
    const app = await start(['intake']);
    const { page } = app;
    await openTool(page, 'Prepare a form');
    await sleep(6000);
    // a field selected, its properties showing
    const picked = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#side-panel .ffp-row')];
      const b = rows.find((x) => /name/i.test(x.querySelector('.ffp-row-name')?.textContent ?? '')) ?? rows[0];
      b?.click();
      return !!b;
    });
    if (!picked) console.warn('  form-creator: no field to select');
    await sleep(1200);
    await take(page, 'form-creator');
    await app.close();
  },

  async 'comment-box'() {
    const app = await start(['contract']);
    const { page } = app;
    await fitWidth(page);
    // a note from a reviewer, with a reply, and its comment box open
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
      const id = crypto.randomUUID();
      const t1 = new Date(Date.now() - 26 * 3600e3);
      const t2 = new Date(Date.now() - 3 * 3600e3);
      const base = { type: 1, pageIndex: 0, color: '#FFD84D', flags: ['noRotate', 'noZoom', 'print'], icon: 0 };
      a.createAnnotation(0, {
        ...base,
        id,
        rect: { origin: { x: 500, y: 250 }, size: { width: 24, height: 24 } },
        created: t1,
        modified: t1,
        author: 'Maya Chen',
        contents: 'Can we move the launch to March?',
      });
      a.createAnnotation(0, {
        ...base,
        id: crypto.randomUUID(),
        rect: { origin: { x: 500, y: 250 }, size: { width: 24, height: 24 } },
        created: t2,
        modified: t2,
        author: 'Sam Ortiz',
        contents: 'Yes, March works. I have updated the dates in section 3.',
        inReplyToId: id,
      });
      a.deselectAnnotation?.();
      window.__noteId = id;
    });
    await sleep(800);
    await page.evaluate(() => window.__acro.comments.show(window.__acro.viewer.current, window.__noteId));
    await sleep(1200);
    await take(page, 'comment-box', { area: '.cmt-box', pad: 40 });
    await app.close();
  },
});

/* Signing and scanning (made-up Digital IDs, the stand-in scanner) ------- */
const TMP = mkdtempSync(join(process.env.SHOTS_TMP || process.env.BENCH_TMP || tmpdir(), 'paperwing-manual-shots-'));

/** Use a certificate ▸ Digitally sign, a box drawn above the signature line:
 *  Sign with a Digital ID lists the made-up IDs */
async function digitalIdDialog() {
  const { env } = standinCerts(join(TMP, 'digital-ids'));
  const saved = join(TMP, 'signed');
  mkdirSync(saved, { recursive: true });
  const app = await start(['contract'], { ...env, PAPERWING_TEST_SAVE_DIR: saved });
  const { page } = app;
  await panelTab(page, 'sign');
  if (!(await scanUi.click(page, '.lp:not([hidden]) .lp-tool', 'Use a certificate'))) throw new Error('no Use a certificate tool');
  await page.waitForSelector('#cert-bar', { visible: true });
  await fitPage(page);
  await sleep(800);
  await goToPage(page, 2);
  await sleep(1500);
  await page.click('#cb-sign');
  await page.waitForFunction(() => /Drag a box/.test(document.querySelector('#cert-bar')?.textContent));
  const r = await page.waitForFunction(() => {
    const host = [...document.querySelectorAll('#viewer-host *')].find((e) => e.shadowRoot);
    const layer = host?.shadowRoot?.querySelector('.pwsig-layer[data-page="1"]');
    if (!layer) return null;
    const b = layer.getBoundingClientRect();
    return b.width > 0 ? { x: b.left, y: b.top, w: b.width, h: b.height } : null;
  });
  const p = await r.jsonValue();
  const box = [0.115, 0.41, 0.46, 0.462];
  const [x0, y0, x1, y1] = [p.x + p.w * box[0], p.y + p.h * box[1], p.x + p.w * box[2], p.y + p.h * box[3]];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 8 });
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  await page.waitForSelector('#cid-dialog', { visible: true });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#cid-dialog .cid-row').length >= 3 &&
      !/Looking for/.test(document.querySelector('#cid-dialog .cid-list')?.textContent),
    { timeout: 30000 }
  );
  // Only the made-up IDs: never a certificate from this computer
  const names = await page.$$eval('#cid-dialog .cid-row .cid-name b', (b) => b.map((x) => x.textContent));
  if (names.some((n) => n !== STANDIN_NAME)) throw new Error(`unexpected IDs listed: ${names.join(', ')}`);
  await sleep(800);
  return app;
}

/** The invoice's first page as a PNG, for the stand-in scanner's glass */
async function invoicePicture() {
  const file = join(TMP, 'invoice-on-glass.png');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(join(SAMPLES, docs.invoice))), isEvalSupported: false }).promise;
  const pg = await doc.getPage(1);
  const vp = pg.getViewport({ scale: 200 / 72 });
  const { canvas, context } = doc.canvasFactory.create(Math.round(vp.width), Math.round(vp.height));
  context.fillStyle = '#fdfcf9';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await pg.render({ canvasContext: context, viewport: vp, canvas }).promise;
  writeFileSync(file, canvas.toBuffer('image/png'));
  await doc.destroy();
  return file;
}

async function scanApp() {
  const app = await start([], {
    PAPERWING_SCAN_TEST: '1',
    PAPERWING_SCAN_TEST_GLASS: await invoicePicture(),
    PAPERWING_SCAN_TEST_NAME: 'Office Scanner',
  });
  const { page } = app;
  if (!(await scanUi.openDialog(page))) throw new Error('Create ▸ From scanner did not open');
  await scanUi.choose(page, 'Scanner', 'Office Scanner');
  await scanUi.waitReady(page);
  await scanUi.choose(page, 'Preset', 'Color document');
  await sleep(500);
  await scanUi.choose(page, 'Source', 'Flatbed');
  await scanUi.waitReady(page);
  return app;
}

Object.assign(scenes, {
  async 'sign-dialog'() {
    const app = await digitalIdDialog();
    await take(app.page, 'sign-dialog', { area: '#cid-dialog', pad: 24 });
    await app.close();
  },
  async 'sign-appearance'() {
    const app = await digitalIdDialog();
    const { page } = app;
    await page.click('#cid-continue');
    await page.waitForSelector('#sas-dialog', { visible: true });
    await page.click('#sas-reason');
    await page.keyboard.type('I approve this agreement');
    await page.click('#sas-location');
    await page.keyboard.type('Lisbon');
    await sleep(800);
    await take(page, 'sign-appearance', { area: '#sas-dialog', pad: 24 });
    await app.close();
  },
  async validate() {
    const app = await digitalIdDialog();
    const { page } = app;
    await page.click('#cid-continue');
    await page.waitForSelector('#sas-dialog', { visible: true });
    await page.click('#sas-reason');
    await page.keyboard.type('I approve this agreement');
    await page.click('#sas-location');
    await page.keyboard.type('Lisbon');
    await page.click('#sas-sign');
    await page.waitForFunction(() => /Signed and saved/.test(document.querySelector('#toasts')?.textContent), { timeout: 60000 });
    await sleep(1500);
    await noToasts(page);
    await scanUi.click(page, '#cert-bar button', 'Validate signatures');
    const settled = (re) =>
      page.waitForFunction(
        (src) => {
          const t = document.querySelector('#left-panel')?.innerText ?? '';
          return !/Checking signatures…/.test(t) && new RegExp(src).test(t);
        },
        { timeout: 60000, polling: 250 },
        re
      );
    await settled(STANDIN_NAME);
    await page.evaluate(() => document.querySelector('#left-panel .tp .tp-more[aria-expanded="false"]')?.click());
    await sleep(400);
    await page.evaluate(() => {
      const label = [...document.querySelectorAll('#left-panel .tp .tp-check')].find((l) => /root certificates/i.test(l.textContent));
      const box = label?.querySelector('input[type=checkbox]');
      if (box && !box.checked) box.click();
    });
    await sleep(800);
    await settled('1 valid|Valid');
    await goToPage(page, 2);
    await sleep(800);
    await fitPage(page);
    await sleep(2500);
    await take(page, 'validate');
    await app.close();
  },
  async 'scan-dialog'() {
    const app = await scanApp();
    const { page } = app;
    await scanUi.press(page, 'Preview');
    await scanUi.waitIdle(page);
    await page.waitForSelector('.dlg-scan .sp-nw', { visible: true });
    await sleep(1500);
    await take(page, 'scan-dialog');
    await app.close();
  },
  async 'scan-review'() {
    const app = await scanApp();
    const { page } = app;
    await scanUi.press(page, 'Scan');
    await scanUi.waitIdle(page);
    await sleep(3000);
    await take(page, 'scan-review');
    await app.close();
  },
});

async function panelShot(which, name) {
  const app = await start(['contract']);
  const { page } = app;
  await panelTab(page, which);
  await take(page, name, { area: '#left-panel' });
  await app.close();
}

async function menuShot(button, name) {
  const app = await start(['contract']);
  const { page } = app;
  await page.click(button);
  await sleep(700);
  await take(page, name, { area: unionOf(button, openDialog), pad: 16 });
  await app.close();
}

/** A function (run in the page) for the box around two targets */
function unionOf(a, b) {
  const pick = (t) => (typeof t === 'string' ? `document.querySelector(${JSON.stringify(t)})` : `(${t.toString()})()`);
  return new Function(`return () => {
    const els = [${pick(a)}, ${pick(b)}].filter(Boolean);
    const rs = els.map((e) => e.getBoundingClientRect());
    const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
    const r = Math.max(...rs.map((r) => r.right)), btm = Math.max(...rs.map((r) => r.bottom));
    return { getBoundingClientRect: () => ({ x, y, width: r - x, height: btm - y }) };
  }`)();
}

/* Run ------------------------------------------------------------------- */
const asked = process.argv.slice(2);
const want = asked.length ? asked : [...usedShots()];
const tools = want.filter((n) => n.startsWith('tool-'));
const named = want.filter((n) => !n.startsWith('tool-'));
const failed = [];
for (const n of named) {
  if (!scenes[n]) {
    console.warn(`  ${n}: no scene yet`);
    failed.push(n);
    continue;
  }
  console.log(n);
  try {
    await scenes[n]();
  } catch (e) {
    console.error(`  ${n} failed: ${e.message}`);
    failed.push(n);
  }
}
try {
  await toolShots(tools);
} catch (e) {
  console.error(`  tool panels failed: ${e.message}`);
  failed.push('tool-*');
}
if (failed.length) {
  console.log(`\nNot taken: ${failed.join(' ')}`);
  process.exitCode = 1;
}
