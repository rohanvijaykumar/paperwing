/**
 * The website's screenshots: the real workspace in Chrome at 1440×900, with
 * the sample documents in docs/screenshots/samples/. (The README's come from
 * the desktop app: gen-desktop-screenshots.mjs.)
 *
 * Against a preview of the built web app (repository root):
 *   cd desktop && npm run build:web
 *   cd .. && npx vite preview --port 4173
 *   cd desktop && PAPERWING_URL=http://localhost:4173 SHOTS_RAW_DIR=<dir> \
 *     node scripts/gen-screenshots.mjs [name…]
 *
 * SHOTS_RAW_DIR=<dir> saves each scene as <dir>/<name>-<theme>.png
 * (2160×1350, no window around it); SHOTS_DOM=<module> hands each finished
 * scene to that module's capture(page, name, theme) instead. One of them is
 * needed. SHOTS_THEME=light|dark renders every scene in that theme, and
 * SHOTS_SCALE sets the device pixel ratio (default 1.5). Set CHROME_PATH if
 * Chrome isn't found.
 *
 * Scenes: hero, hero-dark, home, home-dark, dark, all-tools, tool-panel,
 * edit-text, shortcuts.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import {
  annotate,
  clickTool,
  findChrome,
  goToPage,
  menu,
  sleep,
  waitThumbs,
  zoom,
} from './shots-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SAMPLES = resolve(here, '..', '..', 'docs', 'screenshots', 'samples');
const BASE = (process.env.PAPERWING_URL || 'http://localhost:4173').replace(
  /\/$/,
  ''
);
// The app at 1440×900, drawn at 1.5× into a 2160×1350 window
const W = 1440;
const H = 900;
const SCALE = Number(process.env.SHOTS_SCALE) || 1.5;
const docs = {
  report: 'Halcyon Annual Report 2026.pdf',
  contract: 'Service Agreement - Northbeam.pdf',
  invoice: 'Invoice INV-2048.pdf',
};
const only = new Set(process.argv.slice(2));
const RAW_DIR = process.env.SHOTS_RAW_DIR;
const THEME = process.env.SHOTS_THEME;
if (!RAW_DIR && !process.env.SHOTS_DOM) {
  console.error('Set SHOTS_RAW_DIR or SHOTS_DOM (see the top of this file)');
  process.exit(1);
}
if (RAW_DIR) mkdirSync(RAW_DIR, { recursive: true });
// The version the build shows: noted as seen, so no "Paperwing was updated" notice
const VERSION = JSON.parse(
  readFileSync(resolve(here, '..', 'package.json'), 'utf8')
).version;

const browser = await puppeteer.launch({
  executablePath: findChrome(),
  args: ['--font-render-hinting=none', '--hide-scrollbars'],
});

/** A fresh workspace (its own storage) at 10:42 today, as the desktop app on macOS */
async function newApp(theme = 'light') {
  theme = THEME || theme;
  const context = await browser.createBrowserContext();
  const p = await context.newPage();
  await p.setViewport({ width: W, height: H, deviceScaleFactor: SCALE });
  await p.evaluateOnNewDocument((version) => {
    const at = new Date();
    at.setHours(10, 42, 0, 0);
    const offset = at.getTime() - Date.now();
    const RealDate = Date;
    window.Date = class extends RealDate {
      constructor(...a) {
        super(...(a.length ? a : [RealDate.now() + offset]));
      }
      static now() {
        return RealDate.now() + offset;
      }
    };
    localStorage.setItem(
      'paperwing:prefs',
      JSON.stringify({
        checkUpdates: false,
        restoreSession: false,
        seenVersion: version,
      })
    );
  }, VERSION);
  await p.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: theme },
  ]);
  await p.goto(`${BASE}/app.html`);
  await p.waitForFunction(() => 'ready' in document.documentElement.dataset, {
    timeout: 20000,
  });
  // Leave room for the window buttons the frame draws
  await p.evaluate(() => document.body.classList.add('is-desktop', 'is-mac'));
  await sleep(800);
  p.close = () => context.close();
  return p;
}

async function open(p, key) {
  const b64 = readFileSync(join(SAMPLES, docs[key])).toString('base64');
  await p.evaluate(
    ({ b64, name }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], name, { type: 'application/pdf' }));
      window.dispatchEvent(
        new DragEvent('drop', {
          dataTransfer: dt,
          bubbles: true,
          cancelable: true,
        })
      );
    },
    { b64, name: docs[key] }
  );
  await p.waitForFunction(
    (name) =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading') &&
      document
        .querySelector('#tabs [role="tab"][aria-selected="true"]')
        ?.textContent.includes(name.slice(0, 12)),
    { timeout: 30000 },
    docs[key]
  );
  await sleep(1500);
}

/** The workspace as it is now (PNG), with the pointer out of the way */
async function capture(p) {
  await p.mouse.move(W - 2, H - 2);
  await sleep(300);
  return Buffer.from(await p.screenshot());
}

/** Saves the workspace, or hands it to SHOTS_DOM's module */
async function shot(p, name, theme = 'light') {
  theme = THEME || theme;
  if (process.env.SHOTS_DOM) {
    // The website rebuilds the scene from its markup (see that repo's scripts/screens)
    const { capture: dom } = await import(
      pathToFileURL(process.env.SHOTS_DOM).href
    );
    await p.mouse.move(W - 2, H - 2);
    await sleep(300);
    await dom(p, name, theme);
    return;
  }
  const file = join(RAW_DIR, `${name}-${theme}.png`);
  writeFileSync(file, await capture(p));
  console.log('saved', file);
}

/** The hero scene in a theme */
async function heroScene(theme) {
  const p = await newApp(theme);
  for (const k of ['invoice', 'contract', 'report']) await open(p, k);
  await zoom(p, 'fit-width');
  await sleep(1000);
  await goToPage(p, 2);
  await sleep(1500);
  await annotate(p, {
    page: 1,
    highlight: { x: 57, y: 168, w: 466, h: 19 },
    circle: { cx: 120, cy: 275, rx: 80, ry: 31 },
  });
  await p.keyboard.press('F4');
  await waitThumbs(p);
  await shot(p, theme === 'dark' ? 'hero-dark' : 'hero', theme);
  await p.close();
}

/** Home with three recent files as thumbnails */
async function homeScene(theme) {
  const p = await newApp(theme);
  for (const k of ['invoice', 'contract', 'report']) await open(p, k);
  await p.click('#home-btn');
  await p.click('[data-layout="grid"]');
  await p.waitForFunction(
    () => {
      const imgs = [...document.querySelectorAll('#recent-list img')];
      return (
        imgs.length >= 3 && imgs.every((i) => i.complete && i.naturalWidth)
      );
    },
    { timeout: 30000 }
  );
  await sleep(800);
  await shot(p, theme === 'dark' ? 'home-dark' : 'home', theme);
  await p.close();
}

const scenes = {
  // The annual report: tabs, All tools, quick toolbar, annotations,
  // thumbnails.
  async hero() {
    await heroScene('light');
  },
  // The same in dark mode
  async 'hero-dark'() {
    await heroScene('dark');
  },
  // Home: Recent | Starred with first-page previews, as thumbnails
  async home() {
    await homeScene('light');
  },
  async 'home-dark'() {
    await homeScene('dark');
  },
  // Dark mode, the Edit panel, a highlight
  async dark() {
    const p = await newApp('dark');
    // At the default zoom (fit width, up to 150%), so the dark UI shows
    for (const k of ['report', 'contract']) await open(p, k);
    await annotate(p, {
      page: 0,
      highlight: { x: 67, y: 359, w: 420, h: 14 },
    });
    await p.click('#gb-tabs [data-panel="edit"]');
    await sleep(1200);
    await shot(p, 'dark', 'dark');
    await p.close();
  },
  // The All tools sidebar, searching
  async 'all-tools'() {
    const p = await newApp('light');
    await open(p, 'invoice');
    await zoom(p, 'fit-width');
    await sleep(1000);
    const input = await p.waitForSelector('.lp-search input', {
      visible: true,
    });
    await input.click();
    await p.keyboard.type('pdf to', { delay: 40 });
    await sleep(800);
    await shot(p, 'all-tools');
    await p.close();
  },
  // Compress beside the document
  async 'tool-panel'() {
    const p = await newApp('light');
    await open(p, 'contract');
    await zoom(p, 'fit-page');
    await sleep(800);
    await clickTool(p, 'Compress a PDF');
    await sleep(9000);
    await shot(p, 'tool-panel');
    await p.close();
  },
  // Edit text & images, in dark mode
  async 'edit-text'() {
    const p = await newApp('dark');
    await open(p, 'invoice');
    await p.keyboard.press('t');
    await sleep(10000);
    await shot(p, 'edit-text', 'dark');
    await p.close();
  },
  // The keyboard shortcuts sheet
  async shortcuts() {
    const p = await newApp('light');
    await open(p, 'contract');
    await zoom(p, 'fit-page');
    await sleep(800);
    await menu(p, '#help-btn', 'Keyboard shortcuts');
    await shot(p, 'shortcuts');
    await p.close();
  },
};

let failed = 0;
for (const [name, run] of Object.entries(scenes)) {
  if (only.size && !only.has(name)) continue;
  // (the website draws each theme with SHOTS_THEME, not the -dark copies)
  if (
    !only.size &&
    (RAW_DIR || process.env.SHOTS_DOM) &&
    name.endsWith('-dark')
  )
    continue;
  try {
    await run();
  } catch (err) {
    failed++;
    console.error('FAILED', name, err.message);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
