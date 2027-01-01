/**
 * The README's screenshots, from the real desktop app (bench/harness.mjs,
 * off-screen), framed as a macOS window: WebP files in docs/screenshots/,
 * and social-preview.png (with hero-dark), the image GitHub shows when the
 * repository is shared.
 *
 *   cd desktop && npm run build:web && node scripts/gen-desktop-screenshots.mjs [name…]
 *
 * The documents are the made-up ones in docs/screenshots/samples/. The
 * scanner is the development stand-in (scan-test.cjs) with the invoice on
 * its glass and an ordinary name; the Digital IDs are made up too
 * (scripts/standin-certs: OpenSSL, nothing from this computer's certificate
 * store). Temporary files go in a new folder in SHOTS_TMP (BENCH_TMP, else
 * the OS's temp folder). Set CHROME_PATH if Chrome isn't found (it draws
 * the frames).
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { launch } from '../bench/harness.mjs';
import * as scanUi from '../bench/scan-bench-lib.mjs';
import {
  clickTool,
  findChrome,
  goToPage,
  saveWindow,
  sleep,
  socialPreviewBody,
  waitThumbs,
  zoom,
} from './shots-kit.mjs';
import { STANDIN_NAME, standinCerts } from './standin-certs/index.mjs';

const { PDFDocument } = createRequire(
  new URL('../../package.json', import.meta.url)
)('pdf-lib');
const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '..', '..', 'docs', 'screenshots');
const SAMPLES = join(OUT, 'samples');
// A fresh private folder for each run (mkdtemp: random name, owner only)
const TMP_BASE = process.env.SHOTS_TMP || process.env.BENCH_TMP || tmpdir();
mkdirSync(TMP_BASE, { recursive: true });
const TMP = mkdtempSync(join(TMP_BASE, 'paperwing-shots-'));
// Across the README, and side by side (smaller, so its text stays readable)
const WIDE = { width: 1360, height: 850, scale: 1.6 };
const HALF = { width: 1120, height: 700, scale: 1.6 };
const only = new Set(process.argv.slice(2));
const docs = {
  library: 'Harbour Library - Design report.pdf',
  earlier: 'Harbour Library - Revision B.pdf',
  plan: 'Ferry House - Ground floor.pdf',
  report: 'Halcyon Annual Report 2026.pdf',
  contract: 'Service Agreement - Northbeam.pdf',
  invoice: 'Invoice INV-2048.pdf',
  intake: 'Client intake - Northbeam.pdf',
};
const fileOf = (k) => (docs[k] ? join(SAMPLES, docs[k]) : k);
const nameOf = (k) => fileOf(k).split(/[\\/]/).pop();
const browser = await puppeteer.launch({ executablePath: findChrome() });

/**
 * The app at `size`, with room for macOS's window buttons, the documents
 * open (names in `docs`, or paths; the last one shown)
 */
async function start(theme, keys = [], { size = HALF, env = {} } = {}) {
  const app = await launch({ args: keys.slice(0, 1).map(fileOf), env });
  const { page } = app;
  await page.setViewport({
    width: size.width,
    height: size.height,
    deviceScaleFactor: size.scale,
  });
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: theme },
  ]);
  await page.evaluate(() => {
    document.body.classList.remove('is-win');
    document.body.classList.add('is-mac');
  });
  // No scrollbars, as on a Mac (the frame is a Mac window)
  const cdp = await page.target().createCDPSession();
  await cdp.send('Emulation.setScrollbarsHidden', { hidden: true });
  // One after another, so the tabs come in this order
  for (const [i, k] of keys.entries()) {
    if (i) await app.openFile(fileOf(k));
    await shown(page, nameOf(k), i + 1);
  }
  await sleep(1500);
  return Object.assign(app, { theme, size });
}
/** The document is open and shown, `tabs` tabs in all */
async function shown(page, name, tabs = 1) {
  await page.waitForFunction(
    (name, tabs) =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading') &&
      document.querySelectorAll('#tabs [role="tab"]').length >= tabs &&
      document
        .querySelector('#tabs [role="tab"][aria-selected="true"]')
        ?.textContent.includes(name.slice(0, 12)),
    { timeout: 45000 },
    name,
    tabs
  );
  await sleep(1500);
}

/** Notes that come and go (saved, updated…) aren't part of a screenshot */
const noToasts = (page) =>
  page.evaluate(() =>
    document.querySelectorAll('.toast').forEach((t) => t.remove())
  );

/** Saves the window as docs/screenshots/<name>.webp and quits the app */
async function finish(app, name) {
  const { page, theme, size } = app;
  await page.mouse.move(size.width - 2, size.height - 2);
  await noToasts(page);
  await sleep(500);
  const png = await page.screenshot();
  await app.close();
  await saveWindow(browser, join(OUT, `${name}.webp`), png, { ...size, theme });
  console.log('saved', `docs/screenshots/${name}.webp`);
}

/** Opens a tool from All tools, by searching for its name */
async function openTool(page, name) {
  const input = await page.waitForSelector('.lp-search input', {
    visible: true,
  });
  await input.click();
  await page.keyboard.type(name, { delay: 10 });
  await sleep(500);
  await clickTool(page, name);
}

/** Points on page `i` (PDF points from its top left) on the screen */
const onScreen = (page, i, points) =>
  page.evaluate(
    (i, points) => {
      const v = window.__acro.viewer;
      const r = window.__acro.pageBox(v.current, i).getBoundingClientRect();
      const k = r.width / v.pageSizes(v.current)[i].width;
      return points.map(([x, y]) => [r.x + x * k, r.y + y * k]);
    },
    i,
    points
  );

const rail = (page, label) => page.click(`#right-rail [aria-label="${label}"]`);

/** Reviewers' comments: highlights with a comment, and replies to them */
async function comment(page, pageIndex, threads) {
  await page.evaluate(
    (pageIndex, threads) => {
      const v = window.__acro.viewer;
      const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
      const ago = (h) => new Date(Date.now() - h * 3600e3);
      for (const t of threads) {
        const id = crypto.randomUUID();
        const rect = {
          origin: { x: t.at[0], y: t.at[1] },
          size: { width: t.at[2], height: t.at[3] },
        };
        const base = { pageIndex, rect, color: t.color ?? '#FFD84D' };
        a.createAnnotation(pageIndex, {
          ...base,
          type: 9,
          id,
          segmentRects: [rect],
          opacity: 0.6,
          author: t.by,
          created: ago(t.ago),
          modified: ago(t.ago),
          contents: t.text,
        });
        for (const r of t.replies ?? [])
          a.createAnnotation(pageIndex, {
            ...base,
            type: 1,
            id: crypto.randomUUID(),
            icon: 0,
            flags: ['noRotate', 'noZoom', 'print'],
            author: r.by,
            created: ago(r.ago),
            modified: ago(r.ago),
            contents: r.text,
            inReplyToId: id,
          });
      }
      a.deselectAnnotation?.();
    },
    pageIndex,
    threads
  );
  await sleep(800);
}

const fitPage = (page) => zoom(page, 'fit-page');

/** A real click on the first visible element matching `selector` whose
 *  text starts with `text` */
const clickText = scanUi.click;

/** The middle of a form field on screen (scrolled into view) */
const field = (page, name, nth = 0) =>
  page.evaluate(
    async (name, nth) => {
      const c = [
        ...document
          .querySelector('embedpdf-container')
          .shadowRoot.querySelectorAll('.pwf-layer [data-element-id]'),
      ].filter((x) => x.getAttribute('name') === name)[nth];
      if (!c) return null;
      c.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 400));
      const r = c.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    name,
    nth
  );

async function clickField(page, name, nth = 0) {
  const at = await field(page, name, nth);
  if (!at) throw new Error(`no field ${name}`);
  await page.mouse.click(at.x, at.y);
  await sleep(150);
}

async function typeIn(page, name, text) {
  await clickField(page, name);
  await page.keyboard.type(text, { delay: 15 });
}

/** The invoice's first page as a PNG, for the stand-in scanner's glass */
async function invoicePicture() {
  const file = join(TMP, 'invoice-on-glass.png');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(readFileSync(join(SAMPLES, docs.invoice))),
    isEvalSupported: false,
  }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 200 / 72 });
  const { canvas, context } = doc.canvasFactory.create(
    Math.round(vp.width),
    Math.round(vp.height)
  );
  context.fillStyle = '#fdfcf9';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport: vp, canvas }).promise;
  writeFileSync(file, canvas.toBuffer('image/png'));
  await doc.destroy();
  return file;
}

/**
 * Use a certificate ▸ Digitally sign on the contract, a box drawn on a page
 * (`box`: fractions of the page in view, left, top, right, bottom): Sign
 * with a Digital ID lists the made-up IDs
 */
async function digitalIdDialog(
  theme,
  { page: pageIndex = 0, box = [0.55, 0.42, 0.87, 0.51], fit = false } = {}
) {
  const { env } = standinCerts(join(TMP, 'digital-ids'));
  const saved = join(TMP, 'signed');
  mkdirSync(saved, { recursive: true });
  const app = await start(theme, ['contract'], {
    env: { ...env, PAPERWING_TEST_SAVE_DIR: saved },
  });
  const { page } = app;
  if (
    !(await clickText(page, '.lp:not([hidden]) .lp-tool', 'Use a certificate'))
  )
    throw new Error('no Use a certificate tool');
  await page.waitForSelector('#cert-bar', { visible: true });
  if (fit) {
    await fitPage(page);
    await sleep(800);
    await goToPage(page, pageIndex + 1);
    await sleep(1500);
  }
  await page.click('#cb-sign');
  await page.waitForFunction(() =>
    /Drag a box/.test(document.querySelector('#cert-bar')?.textContent)
  );
  const rect = await page.waitForFunction(
    (pageIndex, fit) => {
      const host = [...document.querySelectorAll('#viewer-host *')].find(
        (e) => e.shadowRoot
      );
      const layer = host?.shadowRoot?.querySelector(
        `.pwsig-layer[data-page="${pageIndex}"]`
      );
      if (!layer) return null;
      const r = layer.getBoundingClientRect();
      const top = Math.max(r.top, host.getBoundingClientRect().top);
      const bottom = Math.min(r.bottom, innerHeight - 10);
      if (!(r.width > 0 && bottom > top)) return null;
      // (the whole page when it fits, else the part in view)
      return fit
        ? { x: r.left, y: r.top, w: r.width, h: r.height }
        : { x: r.left, y: top, w: r.width, h: bottom - top };
    },
    {},
    pageIndex,
    fit
  );
  const r = await rect.jsonValue();
  const [x0, y0, x1, y1] = [
    r.x + r.w * box[0],
    r.y + r.h * box[1],
    r.x + r.w * box[2],
    r.y + r.h * box[3],
  ];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 8 });
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  await page.waitForSelector('#cid-dialog', { visible: true });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#cid-dialog .cid-row').length >= 3 &&
      !/Looking for/.test(
        document.querySelector('#cid-dialog .cid-list')?.textContent
      ),
    { timeout: 30000 }
  );
  // Only the made-up IDs: never a certificate from this computer
  const names = await page.$$eval('#cid-dialog .cid-row .cid-name b', (b) =>
    b.map((x) => x.textContent)
  );
  if (names.some((n) => n !== STANDIN_NAME))
    throw new Error(`unexpected IDs listed: ${names.join(', ')}`);
  await sleep(800);
  return app;
}

const scenes = {
  // The design report's cover: tabs, All tools, the floating toolbar, thumbnails
  hero: () => heroScene('light', 'hero'),
  'hero-dark': () => heroScene('dark', 'hero-dark'),

  // Two pages side by side in read mode
  async read() {
    const app = await start('dark', ['library'], { size: WIDE });
    const { page } = app;
    await page.keyboard.down('Control');
    await page.keyboard.press('h');
    await page.keyboard.up('Control');
    await sleep(1500);
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setPageDisplay(v.current, { layout: 'two', cover: true });
    });
    await sleep(1000);
    await goToPage(page, 4);
    await sleep(800);
    await fitPage(page);
    await sleep(2500);
    await finish(app, 'read');
  },

  // A review: highlights with comments and replies, and the Comments panel
  async comments() {
    const app = await start('light', ['library']);
    const { page } = app;
    await goToPage(page, 3);
    await comment(page, 2, [
      {
        at: [81, 431, 158, 13],
        by: 'Lena Fischer',
        ago: 26,
        text: 'Very dark is right. Can we add a photo of the old reading room?',
        replies: [
          { by: 'Tomás Vidal', ago: 20, text: 'Yes, I took some on Monday.' },
        ],
      },
      {
        at: [381, 448, 139, 13],
        color: '#7FD6A4',
        by: 'Jonas Lind',
        ago: 5,
        text: 'Checked for every month of the year. June is the closest.',
      },
      {
        at: [79, 630, 296, 14],
        color: '#FF9FB0',
        by: 'Priya Raman',
        ago: 2,
        text: 'Say how many seats: 96 now, 240 in the new plan.',
      },
    ]);
    await rail(page, 'Comments');
    await sleep(1200);
    await closeTools(page);
    await zoom(page, 'fit-width');
    await sleep(1000);
    await scrollTo(page, 2, 145);
    await finish(app, 'comments');
  },

  // Edit text & images: a paragraph of the invoice picked
  async 'edit-text'() {
    const app = await start('light', ['invoice'], { size: WIDE });
    const { page } = app;
    await page.keyboard.press('t');
    const frame = await page.waitForSelector('.ept-frame', { timeout: 30000 });
    await sleep(8000);
    // (the whole width of the page in view)
    for (let i = 0; i < 2; i++) {
      await rail(page, 'Zoom out');
      await sleep(1000);
    }
    const inside = page.frames().find((f) => f.url().includes('edit-pdf-text'));
    const at = await frame.boundingBox();
    const text = await inside.evaluate(() => {
      const c = document
        .querySelector('#pageWrap canvas')
        .getBoundingClientRect();
      return { x: c.x + c.width * 0.254, y: c.y + c.height * 0.351 };
    });
    for (const dy of [-25, -20, -30, -15, -35, -10, 0]) {
      await page.mouse.click(at.x + text.x, at.y + text.y + dy);
      await sleep(1200);
      const idle = await page.evaluate(() =>
        /Click a paragraph to format it/.test(
          document.querySelector('#side-panel')?.textContent ?? ''
        )
      );
      if (!idle) break;
    }
    await finish(app, 'edit-text');
  },

  // Every page of the report, three of them picked
  organize: () => organizeScene('light', 'organize'),
  'organize-dark': () => organizeScene('dark', 'organize-dark'),

  // The report beside its earlier revision, at the reworded page
  async compare() {
    const app = await start('light', ['earlier'], { size: WIDE });
    const { page } = app;
    await openTool(page, 'Compare files');
    const input = await page.waitForSelector('#left-panel input[type=file]');
    await input.uploadFile(fileOf('library'));
    const next = await page.waitForSelector(
      '[aria-label="Next pair"]:enabled',
      {
        timeout: 60000,
      }
    );
    await sleep(3000);
    for (let i = 0; i < 2; i++) {
      await next.click();
      await sleep(1200);
    }
    await page.waitForSelector('.cmp-hl', { timeout: 60000 });
    await sleep(3000);
    await finish(app, 'compare');
  },

  // The kitchen's area and the café's width, at the drawing's scale
  async measure() {
    const app = await start('light', ['plan'], { size: WIDE });
    const { page } = app;
    await openTool(page, 'Measure');
    await sleep(2000);
    await setScale(page, [20, 'mm'], [1, 'm']);
    await fitPage(page);
    await sleep(1500);
    // (the plan starts at 150, 170 px and is 20 mm to a metre)
    const m = (x, y) => [(150 + x * 75.59) * 0.75, (170 + y * 75.59) * 0.75];
    // (Measure starts with Distance picked)
    const [a, b] = await onScreen(page, 0, [m(0.15, 5.85), m(8.325, 5.85)]);
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 12 });
    await page.mouse.up();
    await sleep(800);
    await kind(page, 'Area');
    const corners = await onScreen(page, 0, [
      m(8.475, 0.15),
      m(14.25, 0.15),
      m(14.25, 5.325),
      m(8.475, 5.325),
    ]);
    for (const c of corners) {
      await page.mouse.move(...c, { steps: 6 });
      await page.mouse.click(...c);
      await sleep(350);
    }
    await page.keyboard.press('Enter');
    await sleep(1500);
    await finish(app, 'measure');
  },

  // Find text & redact: every email address and phone number on the list
  async redact() {
    const app = await start('light', ['library'], { size: WIDE });
    const { page } = app;
    await goToPage(page, 10);
    await openTool(page, 'Redact a PDF');
    await sleep(2000);
    await clickText(page, '#left-panel button', 'Patterns');
    await sleep(500);
    for (const p of ['Phone', 'Email'])
      await page.evaluate((p) => {
        [...document.querySelectorAll('#left-panel .rf-patterns label')]
          .find((l) => l.textContent.includes(p))
          .querySelector('input')
          .click();
      }, p);
    await page.evaluate(() =>
      document.querySelector('#left-panel .rf-search').click()
    );
    await page.waitForSelector('#left-panel .rf-mark', { timeout: 30000 });
    await sleep(800);
    await page.evaluate(() =>
      document.querySelector('#left-panel .rf-mark').click()
    );
    await sleep(1500);
    await goToPage(page, 10);
    await zoom(page, 'fit-width');
    await sleep(1500);
    await scrollTo(page, 9, 55);
    await finish(app, 'redact');
  },

  // A letter from 1962, read with OCR and searched
  async ocr() {
    const src = await PDFDocument.load(readFileSync(fileOf('library')));
    const one = await PDFDocument.create();
    one.addPage((await one.copyPages(src, [10]))[0]);
    const letter = join(TMP, 'Letter, November 1962.pdf');
    writeFileSync(letter, await one.save());
    const app = await start('light', [letter], { size: WIDE });
    const { page } = app;
    await openTool(page, 'OCR PDF');
    await sleep(3000);
    await page.click('#left-panel .tp-run');
    // (the text goes into the document that's open)
    await page.waitForFunction(
      () =>
        /Recognised text/.test(document.querySelector('#toasts')?.textContent),
      { timeout: 90000 }
    );
    await sleep(2000);
    await page.keyboard.down('Control');
    await page.keyboard.press('f');
    await page.keyboard.up('Control');
    await sleep(800);
    await page.keyboard.type('lamp', { delay: 40 });
    await page.keyboard.press('Enter');
    await sleep(2000);
    await zoom(page, 'fit-width');
    await sleep(1000);
    await scrollTo(page, 0, 50);
    await finish(app, 'ocr');
  },

  // The sign-off form filled in, its total worked out by the form
  async forms() {
    const app = await start('light', ['library']);
    const { page } = app;
    await goToPage(page, 9);
    await sleep(1500);
    await typeIn(page, 'Name', 'Priya Raman');
    await typeIn(page, 'Role', 'City architect');
    await page.evaluate(() => {
      const e = document
        .querySelector('embedpdf-container')
        .shadowRoot.querySelector('.pwf-layer select[name="Department"]');
      e.value = 'Planning';
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await typeIn(page, 'Date', '18 November 2026');
    for (const s of ['Plans', 'Materials', 'Cost']) await clickField(page, s);
    await typeIn(page, 'Building work', '7960000');
    await typeIn(page, 'Fees', '910000');
    await typeIn(page, 'Reserve', '640000');
    await clickField(page, 'Decision', 1);
    await typeIn(
      page,
      'Notes',
      'Please move the café door closer to the ferry steps.'
    );
    await page.evaluate(() => document.activeElement?.blur());
    await rail(page, 'Form fields');
    await closeTools(page);
    await sleep(1000);
    await zoom(page, 'fit-width');
    await sleep(1000);
    await scrollTo(page, 8, 60);
    await finish(app, 'forms');
  },

  // Prepare a form: the intake form's fields, one of them picked
  async 'prepare-form'() {
    const app = await start('light', ['intake']);
    const { page } = app;
    await openTool(page, 'Prepare a form');
    await page.waitForSelector('#side-panel .ffp-row', { timeout: 30000 });
    await sleep(3000);
    await page.evaluate(() =>
      [...document.querySelectorAll('#side-panel .ffp-row')]
        .find((r) => /Full name/.test(r.textContent))
        .click()
    );
    await sleep(1500);
    await finish(app, 'prepare-form');
  },

  // The print dialog, with its preview
  async print() {
    const app = await start('light', ['library']);
    const { page } = app;
    await page.click('#print-btn');
    await page.waitForSelector('.dlg', { timeout: 20000 });
    await sleep(5000);
    await finish(app, 'print');
  },

  // The command search over the report
  async search() {
    const app = await start('light', ['library']);
    const { page } = app;
    await page.click('#find-btn');
    await sleep(500);
    await page.keyboard.type('page', { delay: 40 });
    await sleep(1200);
    await finish(app, 'search');
  },

  // Batch actions: the ones that come with Paperwing
  async batch() {
    const app = await start('light', ['library']);
    const { page } = app;
    await openTool(page, 'Batch actions');
    await sleep(4000);
    await finish(app, 'batch');
  },

  // Home, with recent files as thumbnails
  home: () => homeScene('light', 'home'),
  'home-dark': () => homeScene('dark', 'home-dark'),

  // Create ▸ From scanner: the invoice previewed on the flatbed's glass
  scan: () => scanScene('light', 'scan'),
  'scan-dark': () => scanScene('dark', 'scan-dark'),

  // Request signature: the contract's last page, with the fields the client
  // fills in and one's settings
  async request() {
    const app = await start('light', ['contract'], { size: WIDE });
    const { page } = app;
    await openTool(page, 'Request signature');
    await page.waitForSelector('#rq-name-0', { visible: true });
    await sleep(3000);
    for (const [id, text] of [
      ['rq-name-0', 'Maya Okafor'],
      ['rq-email-0', 'maya@example.com'],
      ['rq-my-name', 'Daniel Reyes'],
      ['rq-my-email', 'daniel@example.com'],
    ]) {
      await page.evaluate(
        (id) =>
          document.getElementById(id).scrollIntoView({ block: 'nearest' }),
        id
      );
      await page.click(`#${id}`);
      await page.keyboard.type(text);
    }
    await zoom(page, 'fit-width');
    await sleep(800);
    await goToPage(page, 2);
    await sleep(1500);
    for (const [type, x, y, w, h] of [
      ['signed', 346, 444, 130, 18],
      ['signature', 317, 356, 210, 26],
    ]) {
      await clickText(page, `#left-panel .tp-tool-btn[data-type="${type}"]`);
      const [[x0, y0], [x1, y1]] = await onScreen(page, 1, [
        [x, y],
        [x + w, y + h],
      ]);
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      await page.mouse.move(x1, y1, { steps: 6 });
      await page.mouse.up();
      await sleep(400);
    }
    await page.evaluate(() =>
      document.querySelector('#rq-name-0').scrollIntoView({ block: 'center' })
    );
    await sleep(800);
    await finish(app, 'request');
  },

  // Sign with a Digital ID: Windows, smart card and USB token IDs
  async sign() {
    await finish(await digitalIdDialog('light'), 'sign');
  },
  // Validate signatures on the contract, just signed with the Windows ID
  // above Northbeam's signature line, the made-up root trusted
  async validate() {
    const app = await digitalIdDialog('light', {
      page: 1,
      box: [0.115, 0.41, 0.46, 0.462],
      fit: true,
    });
    const { page } = app;
    await page.click('#cid-continue');
    await page.waitForSelector('#sas-dialog', { visible: true });
    await page.click('#sas-reason');
    await page.keyboard.type('I approve this agreement');
    await page.click('#sas-location');
    await page.keyboard.type('Lisbon');
    await page.click('#sas-sign');
    await page.waitForFunction(
      () =>
        /Signed and saved/.test(document.querySelector('#toasts')?.textContent),
      { timeout: 60000 }
    );
    await sleep(1500);
    await noToasts(page);
    await clickText(page, '#cert-bar button', 'Validate signatures');
    // Validate signatures opens in Paperwing's panel (native tools): it
    // checks on opening, and its results show in the panel
    const panelText = () =>
      page.evaluate(
        () => document.querySelector('#left-panel')?.innerText ?? ''
      );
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
    // Trust the root certificates in the system's store (the stand-in
    // helper's: the made-up root): the box in the panel's More options,
    // after which the panel checks again
    await page.evaluate(() =>
      document
        .querySelector('#left-panel .tp .tp-more[aria-expanded="false"]')
        ?.click()
    );
    await sleep(400);
    const ticked = await page.evaluate(() => {
      const label = [
        ...document.querySelectorAll('#left-panel .tp .tp-check'),
      ].find((l) => /root certificates/i.test(l.textContent));
      const box = label?.querySelector('input[type=checkbox]');
      if (box && !box.checked) box.click();
      return !!box?.checked;
    });
    if (!ticked) throw new Error('No "Trust the root certificates" box');
    await sleep(800);
    await settled('1 valid|Valid').catch(async (e) => {
      console.error((await panelText()).slice(0, 1500));
      throw e;
    });
    await goToPage(page, 2);
    await sleep(800);
    await fitPage(page);
    await sleep(2500);
    await finish(app, 'validate');
  },
};

/** Closes the panel on the left, for more of the page */
async function closeTools(page) {
  await page.evaluate(() => {
    if (!document.querySelector('#left-panel').classList.contains('is-closed'))
      document.querySelector('#gb-tabs .is-active').click();
  });
  await sleep(700);
}

/** Scrolls so that `y` (PDF points) on page `i` is at the viewer's top */
async function scrollTo(page, i, y) {
  const [[, at]] = await onScreen(page, i, [[0, y]]);
  const top = await page.$eval(
    '#viewer-host',
    (e) => e.getBoundingClientRect().top
  );
  const { width, height } = page.viewport();
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel({ deltaY: at - top });
  await sleep(1500);
}

/** The Measure panel's scale: so much on the page is so much really */
async function setScale(page, [onPage, unit], [real, realUnit]) {
  const set = (label, value) =>
    page.evaluate(
      (label, value) => {
        const e = document.querySelector(`#left-panel [aria-label="${label}"]`);
        e.value = value;
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
      },
      label,
      String(value)
    );
  for (const [label, value] of [
    ['Unit on the page', unit],
    ['Length on the page', onPage],
    ['Real unit', realUnit],
    ['Real length', real],
  ]) {
    await set(label, value);
    await sleep(400);
  }
}

/** Picks a kind of measurement in the Measure panel */
async function kind(page, label) {
  if (!(await clickText(page, '#left-panel button', label)))
    throw new Error(`no ${label} button`);
  await sleep(600);
}

async function heroScene(theme, name) {
  const app = await start(theme, ['plan', 'contract', 'library'], {
    size: WIDE,
  });
  const { page } = app;
  await page.keyboard.press('F4');
  await waitThumbs(page);
  await fitPage(page);
  await sleep(1500);
  await finish(app, name);
}

async function organizeScene(theme, name) {
  const app = await start(theme, ['library'], { size: WIDE });
  const { page } = app;
  await openTool(page, 'Duplicate & organize');
  await page.waitForFunction(
    () => {
      const imgs = [...document.querySelectorAll('.og-cell .og-paper img')];
      return (
        imgs.length >= 12 && imgs.every((i) => i.complete && i.naturalWidth)
      );
    },
    { timeout: 60000 }
  );
  await sleep(1500);
  const cells = await page.$$('.og-cell .og-paper');
  await cells[3].click();
  await page.keyboard.down('Control');
  for (const i of [4, 6]) await cells[i].click();
  await page.keyboard.up('Control');
  await sleep(800);
  await finish(app, name);
}

/** Home, with the samples as recent files */
async function home(theme, { size = HALF, env = {} } = {}) {
  const app = await start(theme, ['intake', 'plan', 'contract', 'library'], {
    size,
    env,
  });
  const { page } = app;
  await page.click('#home-btn');
  await page.click('[data-layout="grid"]');
  await page.waitForFunction(
    () => {
      const imgs = [...document.querySelectorAll('#recent-list img')];
      return (
        imgs.length >= 4 && imgs.every((i) => i.complete && i.naturalWidth)
      );
    },
    { timeout: 30000 }
  );
  await sleep(800);
  return app;
}

async function homeScene(theme, name) {
  await finish(await home(theme, { size: WIDE }), name);
}

async function scanScene(theme, name) {
  const app = await home(theme, {
    size: WIDE,
    env: {
      PAPERWING_SCAN_TEST: '1',
      PAPERWING_SCAN_TEST_GLASS: await invoicePicture(),
      PAPERWING_SCAN_TEST_NAME: 'Office Scanner',
    },
  });
  const { page } = app;
  if (!(await scanUi.openDialog(page)))
    throw new Error('Create ▸ From scanner did not open');
  await scanUi.choose(page, 'Scanner', 'Office Scanner');
  await scanUi.waitReady(page);
  await scanUi.choose(page, 'Preset', 'Color document');
  await sleep(500);
  await scanUi.choose(page, 'Source', 'Flatbed');
  await scanUi.waitReady(page);
  await scanUi.press(page, 'Preview');
  await scanUi.waitIdle(page);
  await page.waitForSelector('.dlg-scan .sp-nw', { visible: true });
  await sleep(1500);
  await finish(app, name);
}

let failed = 0;
for (const [name, run] of Object.entries(scenes)) {
  if (only.size && !only.has(name)) continue;
  try {
    await run();
  } catch (err) {
    failed++;
    console.error('FAILED', name, err.message);
  }
}

if (!only.size || only.has('hero-dark')) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 640 });
  await page.setContent(`<!doctype html>
    <style>html, body { margin: 0; } body { width: 1280px; height: 640px;
      overflow: hidden; position: relative; }</style>${socialPreviewBody()}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  await page.screenshot({ path: join(OUT, 'social-preview.png') });
  console.log('saved', 'docs/screenshots/social-preview.png');
}
await browser.close();
process.exit(failed ? 1 : 0);
