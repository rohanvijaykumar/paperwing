/**
 * Page labels, end to end in the real desktop app (issue #92):
 *   node bench/check-page-labels.mjs
 * - Organize pages ▸ Page labels: pages 1-3 as i, ii, iii, then pages 4-9
 *   as 1, 2, 3 from 1 gives i, ii, iii, 1…6 (each Apply changes only the
 *   chosen pages); the dialog's hint and sample fit the pages chosen; a
 *   single page with a prefix and no number; back to 1, 2, 3 leaves no
 *   labels
 * - the grid's captions follow each Apply, Undo and Redo; the viewer's
 *   page thumbnails show the labels; the page number box is the page's
 *   number (not its label)
 * - Save As, then the file read with pdf.js and PyMuPDF (independent
 *   readers); reopened, the grid and the thumbnails show the labels
 * - Reverse page order keeps the labels by place
 * - Add page labels: rule 1 pages 1-3 as i, ii, iii, Add rule, rule 2
 *   pages 4-9 as 1, 2, 3 from 1 gives i, ii, iii, 1…6; a Prefix only rule
 *   with Remove existing labels off keeps the other labels
 * - the Delete pages and Reverse pages tools keep the labels
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editCommands, launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  StandardFonts,
} = require('../../node_modules/pdf-lib');
const pdfjs = await import(
  pathToFileURL(
    require.resolve('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs')
  ).href
);

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'page-labels');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const until = async (page, fn, arg, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(150);
  }
  return false;
};

/* The documents: 9 plain pages (page i is 400 + i points wide) -------- */
async function makePlain(path, count = 9) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = doc.addPage([400 + i, 560]);
    p.drawText(`Page ${i + 1}`, { x: 30, y: 480, size: 48, font });
  }
  writeFileSync(path, await doc.save());
}
const fixture = join(root, 'Book.pdf');
await makePlain(fixture);
const fixture2 = join(root, 'Book two.pdf');
copyFileSync(fixture, fixture2);

const BOOK = 'i ii iii 1 2 3 4 5 6';
const PLAIN = '1 2 3 4 5 6 7 8 9';

/** The labels as pdf.js reads them ('' for none) */
async function pdfjsLabels(bytes) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  try {
    const l = await doc.getPageLabels();
    return l ? l.join(' ') : '';
  } finally {
    await doc.destroy();
  }
}
/** The labels as PyMuPDF reads them (null: PyMuPDF isn't there) */
function mupdfLabels(path) {
  try {
    const r = execFileSync(
      'python',
      [
        '-I',
        '-c',
        'import sys,pymupdf\nd=pymupdf.open(sys.argv[1])\nprint(" ".join(p.get_label() for p in d) if d.get_page_labels() else "")',
        path,
      ],
      { encoding: 'utf8' }
    );
    return r.trim();
  } catch {
    return null;
  }
}

const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: out } });
const { page } = app;
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(`error: ${m.text().slice(0, 300)}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.setViewport({ width: 1600, height: 1000 });

const leftText = () =>
  page.evaluate(() => document.querySelector('#left-panel')?.innerText ?? '');

async function openTool(name) {
  const ok = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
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
  await sleep(2000);
  return ok;
}
async function closeTool() {
  await page.evaluate(() =>
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click()
  );
  await sleep(800);
}

async function openDoc(path, name) {
  await app.openFile(path);
  const ok = await until(
    page,
    (name) =>
      [...document.querySelectorAll('#tabs .tab.is-active, #tabs .tab')].some(
        (t) => t.textContent.includes(name)
      ) && window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total,
    name,
    60000
  );
  await sleep(1500);
  return !!ok;
}

/** The open document as the app would save it, and its labels (pdf.js) */
const exportBytes = async () => {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const bytes = await v.exportBytes(v.current);
    if (!bytes) return '';
    const u = new Uint8Array(bytes);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000)
      s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
};
const docLabels = async () => pdfjsLabels(await exportBytes());
const undoCount = () =>
  page.evaluate(
    () =>
      window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
  );
const settled = () =>
  until(
    page,
    () =>
      !document.querySelector('.og.is-busy') &&
      !document.querySelector('#left-panel .tp-run.is-busy') &&
      !document.querySelector('#doc-stage.is-loading'),
    undefined,
    60000
  );
/** Waits for the tab's Undo steps to reach n */
const steps = async (n) => {
  const ok = await until(
    page,
    (n) =>
      (window.__acro.undoState(window.__acro.viewer.current)?.undo.length ??
        0) === n,
    n,
    90000
  );
  await settled();
  await sleep(800);
  return !!ok;
};
/** The grid's captions, once they show `want` (or after a wait) */
const gridCaptions = async (want) => {
  await until(
    page,
    (want) =>
      [...document.querySelectorAll('.og-cell .og-label')]
        .map((c) => c.textContent.trim())
        .join(' ') === want,
    want,
    15000
  );
  return page.evaluate(() =>
    [...document.querySelectorAll('.og-cell .og-label')]
      .map((c) => c.textContent.trim())
      .join(' ')
  );
};

/** The viewer's page thumbnails: each page's caption (by its place) */
async function thumbCaptions() {
  await page.evaluate(() => {
    const b = document.querySelector(
      '#right-rail [data-panel="sidebar-panel:thumbnails"]'
    );
    if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
  });
  await sleep(2500);
  const read = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const got = {};
      const walk = (root) => {
        for (const el of root.querySelectorAll('div')) {
          if (
            el.style.position !== 'absolute' ||
            !el.querySelector(':scope > div > img, :scope > div > canvas') ||
            !el.querySelector(':scope > div > span')
          )
            continue;
          const p = v.thumbPage(v.current, parseFloat(el.style.top));
          if (p == null) continue;
          got[p] = el.querySelector(':scope > div > span').textContent.trim();
        }
        for (const el of root.querySelectorAll('*'))
          if (el.shadowRoot) walk(el.shadowRoot);
      };
      walk(document);
      return got;
    });
  // (the list draws the thumbnails in view: scrolled down through it)
  const got = {};
  for (let k = 0; k < 20 && Object.keys(got).length < 9; k++) {
    Object.assign(got, await read());
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const walk = (root) => {
        for (const el of root.querySelectorAll('div')) {
          if (
            el.style.position === 'absolute' &&
            el.querySelector(':scope > div > span') &&
            v.thumbPage(v.current, parseFloat(el.style.top)) != null
          ) {
            const sc = el.parentElement?.parentElement;
            if (sc) sc.scrollTop += 250;
            return true;
          }
        }
        for (const el of root.querySelectorAll('*'))
          if (el.shadowRoot && walk(el.shadowRoot)) return true;
        return false;
      };
      walk(document);
    });
    await sleep(500);
  }
  return [...Array(9).keys()].map((i) => got[i] ?? '?').join(' ');
}

/** Organize's Page labels: fills the task's fields and presses Apply */
async function labelsApply({ style, prefix = '', start = 1, pages }) {
  const before = await undoCount();
  const ok = await page.evaluate(
    ({ style, prefix, start, pages }) => {
      const fieldOf = (name) =>
        [...document.querySelectorAll('#left-panel .tp-field')]
          .filter((f) => f.getClientRects().length)
          .find(
            (f) => f.querySelector('.tp-label')?.textContent.trim() === name
          )
          ?.querySelector('select, input');
      const put = (c, v) => {
        if (!c) return false;
        c.value = String(v);
        c.dispatchEvent(new Event('input', { bubbles: true }));
        c.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      return (
        put(fieldOf('Style'), style) &&
        put(fieldOf('Prefix'), prefix) &&
        (style === '' || put(fieldOf('Start at'), start)) &&
        put(fieldOf('Pages'), pages)
      );
    },
    { style, prefix, start, pages }
  );
  if (!ok) return false;
  await sleep(300);
  const pressed = await page.evaluate(() => {
    const b = [...document.querySelectorAll('#left-panel .tp-run')].find(
      (x) => x.getClientRects().length
    );
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });
  return pressed && steps(before + 1);
}
const dialogTexts = () =>
  page.evaluate(() => ({
    sample: document.querySelector('#left-panel .og-readout')?.textContent,
    hint: [...document.querySelectorAll('#left-panel .tp-hint')]
      .filter((h) => h.getClientRects().length)
      .map((h) => h.textContent.trim())
      .join(' | '),
  }));

/* Organize pages ▸ Page labels: the report's steps --------------------- */
check(await openDoc(fixture, 'Book.pdf'), 'Book.pdf (9 pages) opened');
check((await docLabels()) === '', 'it starts without page labels');
check(await openTool('Organize pages'), 'Organize pages opens');
await until(page, () => document.querySelectorAll('.og-cell').length === 9);
await page.evaluate(() =>
  document.querySelector('.og-task[data-task="labels"]')?.click()
);
await sleep(600);
check(
  /Page labels/.test(await leftText()),
  'Page labels opens',
  (await leftText()).replace(/\s+/g, ' ').slice(0, 120)
);
const baseSteps = await undoCount();

check(
  await labelsApply({ style: 'r', pages: '1-3' }),
  'Apply: pages 1-3 as i, ii, iii'
);
let d = await dialogTexts();
check(
  d.sample === 'i, ii, iii' &&
    /Page 1 will be labelled “i”, page 2 “ii”/.test(d.hint) &&
    /Other pages keep their labels/.test(d.hint),
  'the sample shows the three labels; the hints fit',
  `${d.sample} / ${d.hint}`
);
let got = await docLabels();
check(got === 'i ii iii 4 5 6 7 8 9', 'the document: i ii iii 4…9', got);
got = await gridCaptions('i ii iii 4 5 6 7 8 9');
check(got === 'i ii iii 4 5 6 7 8 9', 'the grid captions follow', got);

check(
  await labelsApply({ style: 'D', start: 1, pages: '4-9' }),
  'Apply: pages 4-9 as 1, 2, 3 from 1'
);
got = await docLabels();
check(got === BOOK, 'the document: i ii iii 1…6 (the roman pages stay)', got);
got = await gridCaptions(BOOK);
check(got === BOOK, 'the grid captions: i ii iii 1…6', got);
d = await dialogTexts();
check(
  d.sample === '1, 2, 3, 4, …' && /Page 4 will be labelled “1”/.test(d.hint),
  'the sample for pages 4-9',
  `${d.sample} / ${d.hint}`
);

// A single page: a prefix, no number
check(
  await labelsApply({ style: '', prefix: 'Map', pages: '5' }),
  'Apply: page 5 as "Map" (style None)'
);
got = await docLabels();
check(got === 'i ii iii 1 Map 3 4 5 6', 'only page 5 changed', got);
d = await dialogTexts();
check(d.sample === 'Map', 'the sample for one page shows one label', d.sample);

/* Undo and Redo -------------------------------------------------------- */
await page.evaluate(() => document.activeElement?.blur());
await page.evaluate(() => document.getElementById('undo-btn')?.click());
check(await steps(baseSteps + 2), 'Undo');
got = await docLabels();
check(got === BOOK, 'Undo: i ii iii 1…6 again', got);
got = await gridCaptions(BOOK);
check(got === BOOK, 'Undo: the grid captions too', got);
await page.evaluate(() => document.getElementById('undo-btn')?.click());
await steps(baseSteps + 1);
got = await docLabels();
check(got === 'i ii iii 4 5 6 7 8 9', 'Undo again: i ii iii 4…9', got);
got = await gridCaptions('i ii iii 4 5 6 7 8 9');
check(got === 'i ii iii 4 5 6 7 8 9', 'Undo again: the grid captions', got);
await page.evaluate(() => document.getElementById('redo-btn')?.click());
await steps(baseSteps + 2);
got = await docLabels();
check(got === BOOK, 'Redo: i ii iii 1…6', got);
got = await gridCaptions(BOOK);
check(got === BOOK, 'Redo: the grid captions', got);

// Back to plain: 1-3 as 1, 2, 3, then 4-9 from 4: no labels left
check(
  await labelsApply({ style: 'D', start: 1, pages: '1-3' }),
  'Apply: pages 1-3 as 1, 2, 3'
);
got = await docLabels();
check(got === '1 2 3 1 2 3 4 5 6', 'the main text still starts at 1', got);
check(
  await labelsApply({ style: 'D', start: 4, pages: '4-9' }),
  'Apply: pages 4-9 as 1, 2, 3 from 4'
);
let bytes = await exportBytes();
{
  const doc = await PDFDocument.load(bytes);
  check(
    !doc.catalog.get(PDFName.of('PageLabels')),
    'all plain: the document has no page labels'
  );
}
got = await gridCaptions(PLAIN);
check(got === PLAIN, 'the grid shows plain numbers', got);
// …and the book again, for the rest
await labelsApply({ style: 'r', pages: '1-3' });
await labelsApply({ style: 'D', start: 1, pages: '4-9' });
check((await docLabels()) === BOOK, 'i ii iii 1…6 again');

/* Reverse keeps the labels by place ------------------------------------ */
{
  const before = await undoCount();
  await page.evaluate(() => document.querySelector('.og-back')?.click());
  await sleep(300);
  await page.evaluate(() =>
    document.querySelector('.og-task[data-task="reverse"]')?.click()
  );
  check(await steps(before + 1), 'Reverse page order');
  bytes = await exportBytes();
  const doc = await PDFDocument.load(bytes);
  const order = doc.getPages().map((p) => Math.round(p.getSize().width) - 400);
  got = await pdfjsLabels(bytes);
  check(
    order.join() === '8,7,6,5,4,3,2,1,0' && got === BOOK,
    'reversed, the labels stay by place (i ii iii 1…6)',
    `${order.join()} / ${got}`
  );
  await page.evaluate(() => document.getElementById('undo-btn')?.click());
  await steps(before);
}

/* The viewer: thumbnails and the page number box ----------------------- */
await closeTool();
got = await thumbCaptions();
check(got === BOOK, "the viewer's page thumbnails show the labels", got);
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 4)
);
await sleep(1200);
const box = await page.evaluate(
  () => document.querySelector('.rr-page')?.value ?? ''
);
check(
  box === '4',
  'the page number box shows the page number (4, not "1")',
  box
);

/* Save As, read with other readers, reopen ---------------------------- */
await page.keyboard.down(MOD);
await page.keyboard.down('Shift');
await page.keyboard.press('s');
await page.keyboard.up('Shift');
await page.keyboard.up(MOD);
await until(
  page,
  () => /Saved /.test(document.querySelector('#toasts')?.textContent ?? ''),
  undefined,
  30000
);
const files = readdirSync(out).filter((f) => f.endsWith('.pdf'));
check(files.length === 1, 'Save As saved the document', files.join());
if (files.length) {
  const saved = join(out, files[0]);
  got = await pdfjsLabels(readFileSync(saved));
  check(got === BOOK, 'the saved file, read with pdf.js: i ii iii 1…6', got);
  const mu = mupdfLabels(saved);
  if (mu === null) console.log('     (PyMuPDF not found: skipped)');
  else check(mu === BOOK, 'the saved file, read with PyMuPDF', mu);
  // Reopened (a copy, as its own tab)
  const again = join(root, 'Reopened.pdf');
  copyFileSync(saved, again);
  check(await openDoc(again, 'Reopened.pdf'), 'the saved file reopens');
  got = await thumbCaptions();
  check(got === BOOK, 'reopened: the page thumbnails show the labels', got);
  await openTool('Organize pages');
  await until(page, () => document.querySelectorAll('.og-cell').length === 9);
  got = await gridCaptions(BOOK);
  check(got === BOOK, "reopened: Organize's grid shows the labels", got);
  await closeTool();
}

/* Add page labels: the two-rule way ------------------------------------ */
check(await openDoc(fixture2, 'Book two.pdf'), 'Book two.pdf (plain) opened');
check(await openTool('Add page labels'), 'Add page labels opens');
/** Fills rule n (1-based) of Add page labels */
const fillRule = (n, v) =>
  page.evaluate(
    ({ n, v }) => {
      const card = [
        ...document.querySelectorAll('#left-panel .tp-repeat-item'),
      ][n - 1];
      if (!card) return false;
      const fieldOf = (name) =>
        [...card.querySelectorAll('.tp-field')].find(
          (f) => f.querySelector('.tp-label')?.textContent.trim() === name
        );
      const put = (name, val) => {
        const f = fieldOf(name);
        const c = f?.querySelector('select, input');
        if (!c) return false;
        if (c.type === 'checkbox') c.checked = !!val;
        else c.value = String(val);
        c.dispatchEvent(new Event('input', { bubbles: true }));
        c.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      return (
        put('Pages', v.pages) &&
        put('Style', v.style) &&
        put('Prefix', v.prefix ?? '') &&
        put('Start at', v.start ?? 1) &&
        put('Continue numbering across separate ranges', !!v.cont)
      );
    },
    { n, v }
  );
const setRemove = (on) =>
  page.evaluate((on) => {
    const f = [...document.querySelectorAll('#left-panel .tp-check')].find(
      (x) => /Remove existing labels first/.test(x.textContent)
    );
    const c = f?.querySelector('input');
    if (!c) return false;
    if (c.checked !== on) c.click();
    return c.checked === on;
  }, on);
const addRule = () =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('#left-panel .tp-add')].find(
      (x) => x.getClientRects().length && /Add rule/.test(x.textContent)
    );
    b?.click();
    return !!b;
  });
async function runTool() {
  const before = await undoCount();
  const r = await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const shown = () =>
      [...document.querySelectorAll('#left-panel .tp-run')].find(
        (b) => b.getClientRects().length
      );
    const b = shown();
    if (!b || b.disabled) return false;
    b.click();
    await s(200);
    return true;
  });
  return r && steps(before + 1);
}
check(
  await fillRule(1, { pages: '1-3', style: 'LowercaseRoman' }),
  'rule 1: pages 1-3, i, ii, iii'
);
check(await addRule(), 'Add rule');
await sleep(300);
check(
  await fillRule(2, { pages: '4-9', style: 'DecimalArabic', start: 1 }),
  'rule 2: pages 4-9, 1, 2, 3 from 1'
);
check(await runTool(), 'Add page labels ran');
got = await docLabels();
check(got === BOOK, 'Add page labels: i ii iii 1…6', got);
await closeTool();
got = await thumbCaptions();
check(got === BOOK, 'the page thumbnails show them', got);

// Prefix only, with Remove existing labels off: the rest stay
check(await openTool('Add page labels'), 'Add page labels again');
// (one rule: the second, kept from before, would win on page 5)
await page.evaluate(() => {
  const items = document.querySelectorAll('#left-panel .tp-repeat-item');
  if (items.length > 1) items[1].querySelector('.tp-repeat-remove')?.click();
});
await sleep(300);
check(
  (await page.$$eval('#left-panel .tp-repeat-item', (x) => x.length)) === 1,
  'one rule left'
);
check(
  await fillRule(1, { pages: '5', style: 'NoLabelPrefixOnly', prefix: 'Map' }),
  'rule 1: page 5, Prefix only, "Map"'
);
check(await setRemove(false), 'Remove existing labels first: off');
check(await runTool(), 'Prefix only on page 5 ran');
got = await docLabels();
check(
  got === 'i ii iii 1 Map 3 4 5 6',
  'Prefix only: page 5 is "Map", the other labels stay',
  got
);
const err = logs.filter((l) => /Unknown page label style/.test(l));
check(!err.length, 'no "Unknown page label style" error', err[0] ?? '');

/* Delete pages and Reverse pages keep the labels ----------------------- */
check(await openTool('Delete pages'), 'Delete pages opens');
// (typed, as a user would, once the field is there)
await until(page, () =>
  [...document.querySelectorAll('#left-panel .tp-field .tp-label')].some(
    (l) =>
      l.getClientRects().length && l.textContent.trim() === 'Pages to delete'
  )
);
// (again if the panel was drawn anew meanwhile, as when the document
// before it was still loading)
const runLabelNow = () =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('#left-panel .tp-run')]
        .find((b) => b.getClientRects().length)
        ?.textContent.trim() ?? ''
  );
let runLabel = '';
for (let k = 0; k < 5 && !/Delete 1 page/.test(runLabel); k++) {
  const pagesBox = await page.evaluateHandle(() =>
    [...document.querySelectorAll('#left-panel .tp-field')]
      .filter((x) => x.getClientRects().length)
      .find(
        (x) =>
          x.querySelector('.tp-label')?.textContent.trim() === 'Pages to delete'
      )
      ?.querySelector('input')
  );
  if (pagesBox.asElement()) {
    // (the field starts with the pages selected in the last tool: replaced)
    await pagesBox.asElement().click();
    await page.keyboard.down(MOD);
    await page.keyboard.press('a', editCommands('a'));
    await page.keyboard.up(MOD);
    await page.keyboard.type('2');
  }
  await sleep(1000);
  runLabel = await runLabelNow();
}
check(
  /Delete 1 page/.test(runLabel),
  'the button says Delete 1 page',
  runLabel
);
check(await runTool(), 'Delete pages: page 2');
got = await docLabels();
check(got === 'i ii 1 Map 3 4 5 6', 'Delete pages: i ii 1 Map 3…6', got);

const beforeReverse = await docLabels();
check(await openTool('Reverse pages'), 'Reverse pages opens');
check(await runTool(), 'Reverse pages ran');
bytes = await exportBytes();
{
  const doc = await PDFDocument.load(bytes);
  const order = doc.getPages().map((p) => Math.round(p.getSize().width) - 400);
  got = await pdfjsLabels(bytes);
  check(
    order.join() === '8,7,6,5,4,3,2,0' && got === beforeReverse,
    'Reverse pages: reversed, the labels stay by place',
    `${order.join()} / ${got}`
  );
}

const crashed = logs.filter((l) =>
  /memory access out of bounds|RuntimeError|pageerror/i.test(l)
);
check(!crashed.length, 'no crash in the log', crashed.slice(0, 3).join(' | '));
if (failures) console.log(logs.slice(-20).join('\n'));
await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
