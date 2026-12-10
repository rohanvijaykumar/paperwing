/**
 * Duplicate & organize is Organize pages opened at Page order, and
 * Duplicate makes copies that work:
 *   node bench/check-organize-duplicate.mjs
 * - in an empty workspace Duplicate & organize asks for files, as Organize
 *   pages does
 * - Duplicate & organize (found by search) opens Organize pages' panel at
 *   Page order, with the grid's Duplicate button; the back arrow shows
 *   every task; Organize pages lists Page order too
 * - a 320-page document (page labels, a bookmark, a link, a form field and
 *   a note on page 2), with the CPU slowed 4x (BENCH_CPU_SLOW): scrolled
 *   quickly to the end of the grid, the thumbnails there draw without
 *   waiting for every page passed; the pages still draw after every change
 *   (the engine's closed-document fix, 2.2.0)
 * - the keys go on working the grid after a change made with them
 * - Duplicate one page (the grid's button) and two (Ctrl+D): copies after
 *   the last of them; then Page order, Rotate (R) and Delete; Undo and Redo
 *   step back and forth through each
 * - the saved file (Save As), read with pdf-lib: the order and rotation;
 *   the copy's link goes to the document's page, its form field is another
 *   widget of the same field, its note is its own, the labels carry on over
 *   the copies and the bookmark keeps its page
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
} = require('../../node_modules/pdf-lib');

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'organize-duplicate');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const N = PDFName.of;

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

/* The document: page i is (400 + i) points wide, to tell pages apart ---- */
const COUNT = 320;
const fixture = join(root, 'Organize 320.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < COUNT; i++) {
    const p = doc.addPage([400 + i, 560]);
    p.drawText(`Page ${i + 1}`, { x: 30, y: 480, size: 48, font });
  }
  const ctx = doc.context;
  const pages = doc.getPages();
  // Page 2: a link to page 300, a note, a form field
  const link = ctx.register(
    ctx.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [30, 400, 200, 430],
      Border: [0, 0, 0],
      P: pages[1].ref,
      Dest: [pages[299].ref, 'Fit'],
    })
  );
  const note = ctx.register(
    ctx.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [300, 500, 320, 520],
      Contents: PDFHexString.fromText('Look again'),
      NM: PDFString.of('note-page-2'),
      P: pages[1].ref,
    })
  );
  pages[1].node.set(N('Annots'), ctx.obj([link, note]));
  const tf = doc.getForm().createTextField('reviewer');
  tf.setText('Ada');
  tf.addToPage(pages[1], { x: 30, y: 300, width: 200, height: 24 });
  // Labels i, ii, then 1, 2, 3…; a bookmark to page 10
  doc.catalog.set(
    N('PageLabels'),
    ctx.obj({ Nums: [0, { S: 'r' }, 2, { S: 'D' }] })
  );
  const outlines = ctx.nextRef();
  const item = ctx.register(
    ctx.obj({
      Title: PDFHexString.fromText('Page ten'),
      Parent: outlines,
      Dest: [pages[9].ref, 'Fit'],
    })
  );
  ctx.assign(
    outlines,
    ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 })
  );
  doc.catalog.set(N('Outlines'), outlines);
  writeFileSync(fixture, await doc.save());
}

const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: out } });
const { page } = app;
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warn')
    logs.push(`${m.type()}: ${m.text().slice(0, 300)}`);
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
  await sleep(1500);
  return ok;
}

/* An empty workspace: it asks for files ------------------------------- */
// (Menu ▸ All tools, with no document: a Tools workspace)
await page.evaluate(() => document.querySelector('#menu-btn')?.click());
await sleep(400);
await page.evaluate(() =>
  [...document.querySelectorAll('[role="menuitem"], .menu-item, button')]
    .filter((b) => b.getClientRects().length)
    .find((b) => b.textContent.trim() === 'All tools')
    ?.click()
);
await sleep(800);
if (await openTool('Duplicate & organize')) {
  const asked = await until(page, () => !!document.querySelector('.og-empty'));
  check(
    !!asked,
    'Duplicate & organize in an empty workspace asks for files to organize'
  );
} else check(false, 'Duplicate & organize is found by search (no document)');

/* The document -------------------------------------------------------- */
await app.openFile(fixture);
check(
  !!(await until(page, () =>
    [...document.querySelectorAll('#tabs .tab')].some((t) =>
      /Organize 320/.test(t.textContent)
    )
  )),
  'the 320-page document opened'
);
await until(
  page,
  () => window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
);
await sleep(1500);

// (the CPU slowed down, as on a slow computer, for the rest)
const cdp = await page.createCDPSession();
const RATE = Number(process.env.BENCH_CPU_SLOW) || 4;
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

check(
  await openTool('Duplicate & organize'),
  'Duplicate & organize is found by search'
);
await until(page, () => document.querySelectorAll('.og-cell').length > 0);
let text = await leftText();
check(
  /Duplicate & organize/.test(text) &&
    /Page order/.test(text) &&
    /Apply order/.test(text),
  'it opens at Page order (Apply order at the bottom)'
);
check(
  /Duplicate \(/.test(text),
  'Page order says how to duplicate pages',
  text.replace(/\s+/g, ' ').slice(0, 200)
);
check(
  await page.evaluate(
    () => !!document.querySelector('.og-head [aria-label="Duplicate"]')
  ),
  'the grid has its Duplicate button'
);
const cellCount = () =>
  page.evaluate(() => document.querySelectorAll('.og-cell').length);
check(
  (await cellCount()) === COUNT,
  'the grid shows every page',
  String(await cellCount())
);

// The back arrow: every task of Organize pages
await page.evaluate(() => document.querySelector('.og-back')?.click());
await sleep(300);
const tasks = await page.evaluate(() =>
  [...document.querySelectorAll('.og-task')].map((b) => b.dataset.task)
);
check(
  ['extract', 'split', 'size', 'labels', 'merge', 'order', 'reverse'].every(
    (t) => tasks.includes(t)
  ),
  'Back to tasks lists every task of Organize pages',
  tasks.join(', ')
);
await page.evaluate(() =>
  document.querySelector('.og-task[data-task="order"]')?.click()
);
await sleep(300);

/* Thumbnails at the end of a large grid draw (slowed CPU) -------------- */
// (in the page: every page in view has its thumbnail)
const visibleDrawn = () => {
  const sc = document.querySelector('.og-scroll');
  if (!sc) return false;
  const box = sc.getBoundingClientRect();
  const shown = [...document.querySelectorAll('.og-cell')].filter((c) => {
    const r = c.getBoundingClientRect();
    return r.bottom > box.top + 4 && r.top < box.bottom - 4;
  });
  return (
    shown.length > 0 &&
    shown.every((c) => c.querySelector('.og-paper img')?.naturalWidth > 0)
  );
};
check(
  !!(await until(page, visibleDrawn, undefined, 30000)),
  'the first thumbnails draw'
);
// (scrolled quickly to the end, as with the scrollbar: the pages passed on
// the way aren't drawn first)
await page.evaluate(async () => {
  const sc = document.querySelector('.og-scroll');
  for (let y = 0; y <= sc.scrollHeight; y += 300) {
    sc.scrollTop = y;
    await new Promise((r) => setTimeout(r, 40));
  }
  sc.scrollTop = sc.scrollHeight;
});
let t0 = Date.now();
check(
  !!(await until(page, visibleDrawn, undefined, 30000)),
  'scrolled quickly to the end, the thumbnails there draw',
  `${Date.now() - t0} ms, CPU ${RATE}x slower`
);
await page.evaluate(() => {
  document.querySelector('.og-scroll').scrollTop = 0;
});
await sleep(500);

/* The document's state, as the app would save it ---------------------- */
const exportDoc = async () => {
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
  return PDFDocument.load(Buffer.from(b64, 'base64'));
};
const ids = (doc) =>
  doc.getPages().map((p) => Math.round(p.getSize().width) - 400);
const rotations = (doc) => doc.getPages().map((p) => p.getRotation().angle);
const settled = (n) =>
  until(
    page,
    (n) =>
      document.querySelectorAll('.og-cell').length === n &&
      !document.querySelector('.og.is-busy'),
    n,
    90000
  );
/** A change is done: the tab has this many Undo steps, the grid isn't busy
 *  (a change on 320 pages with the CPU slowed takes several seconds) */
const stepped = async (steps) => {
  const t = Date.now();
  const ok = await until(
    page,
    (steps) =>
      (window.__acro.undoState(window.__acro.viewer.current)?.undo.length ??
        0) >= steps && !document.querySelector('.og.is-busy'),
    steps,
    90000
  );
  timings.push(Date.now() - t);
  return ok;
};
const timings = [];
/** Where the keys go (printed when a key check fails) */
const focusInfo = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    return `focus: ${a?.tagName}.${a?.className} ${a?.dataset?.index ?? ''}`;
  });
/** The engine still draws pages (a crash stops every page drawing) */
const draws = () =>
  page.evaluate(async () => {
    const v = window.__acro.viewer;
    const total = v.pageInfo(v.current)?.total ?? 1;
    const blob = await v.pageImage(v.current, total - 1, 0.3);
    return blob?.size ?? 0;
  });
const base = [...Array(COUNT).keys()];

/* Duplicate one page: the grid's button -------------------------------- */
await page.click('.og-cell[data-index="1"]');
await sleep(200);
await page.click('.og-head [aria-label="Duplicate"]');
await stepped(1);
check(!!(await settled(COUNT + 1)), 'Duplicate (button): one page more');
let doc = await exportDoc();
const afterOne = [0, 1, 1, ...base.slice(2)];
check(
  JSON.stringify(ids(doc)) === JSON.stringify(afterOne),
  'the copy of page 2 is right after it',
  ids(doc).slice(0, 5).join(',')
);
check(
  (
    await page.evaluate(() =>
      [...document.querySelectorAll('.og-cell.is-selected')].map(
        (c) => c.dataset.index
      )
    )
  ).join() === '2',
  'the copy is selected'
);
check((await draws()) > 0, 'the pages still draw after Duplicate');

/* Duplicate two pages: Ctrl+D --------------------------------------- */
await page.click('.og-cell[data-index="5"]');
await page.keyboard.down(MOD);
await page.click('.og-cell[data-index="7"]');
await page.keyboard.press('d');
await page.keyboard.up(MOD);
await stepped(2);
check(!!(await settled(COUNT + 3)), 'Ctrl+D: two pages more');
doc = await exportDoc();
const afterTwo = [...afterOne];
afterTwo.splice(8, 0, afterOne[5], afterOne[7]);
check(
  JSON.stringify(ids(doc)) === JSON.stringify(afterTwo),
  'copies of pages 6 and 8 follow page 8, in order',
  ids(doc).slice(4, 11).join(',')
);

/* Rotate the copies (R), then delete them (Delete) -------------------- */
let where = await focusInfo();
await page.keyboard.press('r');
await stepped(3);
doc = await exportDoc();
check(
  rotations(doc)[8] === 90 &&
    rotations(doc)[9] === 90 &&
    rotations(doc)[5] === 0,
  'R (the keys still work the grid after Ctrl+D) turns the selected copies, only them',
  `${rotations(doc).slice(4, 11).join(',')}; ${where}`
);
where = await focusInfo();
await page.keyboard.press('Delete');
await stepped(4);
check(
  !!(await settled(COUNT + 1)),
  "Delete (still the grid's key after R) removes the two copies",
  where
);
doc = await exportDoc();
check(
  JSON.stringify(ids(doc)) === JSON.stringify(afterOne),
  'and the rest are as they were'
);

/* Page order: the last page first ------------------------------------ */
const n1 = COUNT + 1;
const typed = [n1, ...[...Array(n1 - 1).keys()].map((i) => i + 1)].join(',');
await page.evaluate((typed) => {
  const input = [
    ...document.querySelectorAll('#left-panel input.tp-text'),
  ].find((i) => i.getClientRects().length);
  input.focus();
  input.value = typed;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}, typed);
await page.keyboard.press('Enter');
await stepped(5);
await settled(n1);
await until(
  page,
  () =>
    ![...document.querySelectorAll('#left-panel input.tp-text')].find(
      (i) => i.getClientRects().length && i.value
    ),
  undefined,
  20000
);
doc = await exportDoc();
const ordered = [afterOne[n1 - 1], ...afterOne.slice(0, n1 - 1)];
check(
  JSON.stringify(ids(doc)) === JSON.stringify(ordered),
  'Apply order puts the last page first',
  ids(doc).slice(0, 4).join(',')
);
check((await draws()) > 0, 'the pages still draw after Apply order');

/* Undo and Redo ------------------------------------------------------- */
const undoState = () =>
  page.evaluate(() => window.__acro.undoState(window.__acro.viewer.current));
const clickId = (id) =>
  page.evaluate((id) => document.getElementById(id)?.click(), id);
const undoSteps = (await undoState())?.undo ?? [];
check(
  undoSteps.length >= 5,
  'each change is an Undo step',
  undoSteps.join(' | ')
);
const expectAfterUndo = [
  ['Undo: Apply order', afterOne],
  ['Undo: Delete', afterTwo],
  ['Undo: Rotate', afterTwo, true],
  ['Undo: Ctrl+D', afterOne],
  ['Undo: Duplicate', base],
];
for (const [k, [label, want, unrotated]] of expectAfterUndo.entries()) {
  await clickId('undo-btn');
  await until(
    page,
    (n) =>
      window.__acro.undoState(window.__acro.viewer.current)?.undo.length === n,
    4 - k,
    90000
  );
  await settled(want.length);
  await sleep(400);
  doc = await exportDoc();
  check(
    JSON.stringify(ids(doc)) === JSON.stringify(want) &&
      (!unrotated || rotations(doc).every((r) => r === 0)),
    label,
    `${doc.getPageCount()} pages`
  );
}
await clickId('redo-btn');
await stepped(1);
await settled(COUNT + 1);
await sleep(400);
doc = await exportDoc();
check(
  JSON.stringify(ids(doc)) === JSON.stringify(afterOne),
  'Redo duplicates page 2 again'
);
check((await draws()) > 0, 'the pages still draw after Undo and Redo');

/* Save, then read the file ------------------------------------------- */
await page.keyboard.down(MOD);
await page.keyboard.down('Shift');
await page.keyboard.press('s');
await page.keyboard.up('Shift');
await page.keyboard.up(MOD);
const savedName = await until(
  page,
  () => /Saved /.test(document.querySelector('#toasts')?.textContent ?? ''),
  undefined,
  30000
);
const files = readdirSync(out).filter((f) => f.endsWith('.pdf'));
check(
  !!savedName && files.length === 1,
  'Save As saved the document',
  files.join()
);
if (files.length) {
  const saved = await PDFDocument.load(readFileSync(join(out, files[0])));
  check(
    JSON.stringify(ids(saved)) === JSON.stringify(afterOne),
    'the saved file has the pages in order'
  );
  const tree = saved.getPages().map((p) => p.ref);
  const annots = (i) => {
    const a = saved.getPage(i).node.lookup(N('Annots'));
    return a instanceof PDFArray
      ? a.asArray().map((r) => saved.context.lookup(r))
      : [];
  };
  const kind = (d) => d.get(N('Subtype'))?.decodeText();
  const orig = annots(1);
  const copy = annots(2);
  const link = copy.find((a) => kind(a) === 'Link');
  const dest = link?.lookup(N('Dest'));
  const target = dest instanceof PDFArray ? tree.indexOf(dest.get(0)) : -1;
  check(
    target === 300,
    "the copy's link goes to the document's page 300 (now 301)",
    String(target)
  );
  const fields = saved.getForm().getFields();
  check(
    fields.length === 1 &&
      fields[0].getName() === 'reviewer' &&
      fields[0].acroField.getWidgets().length === 2,
    "the copy's form field is another widget of the same field",
    fields
      .map((f) => `${f.getName()}:${f.acroField.getWidgets().length}`)
      .join()
  );
  const w = copy.find((a) => kind(a) === 'Widget');
  check(
    !!w && w.get(N('P')) === saved.getPage(2).ref,
    "the copy's widget belongs to the copy"
  );
  const noteOrig = orig.find((a) => kind(a) === 'Text');
  const noteCopy = copy.find((a) => kind(a) === 'Text');
  const nm = (d) => d?.lookup(N('NM'))?.decodeText?.() ?? '';
  check(
    !!noteCopy &&
      noteCopy !== noteOrig &&
      nm(noteCopy) !== nm(noteOrig) &&
      noteCopy.lookup(N('Contents'))?.decodeText() === 'Look again',
    'the note is copied, with a name of its own'
  );
  const labels = [];
  {
    const nums = saved.catalog
      .lookup(N('PageLabels'), PDFDict)
      .lookup(N('Nums'), PDFArray);
    for (let i = 0; i < nums.size(); i += 2)
      labels.push(nums.lookup(i).asNumber());
  }
  check(
    labels.join() === '0,3',
    'the page labels carry on over the copy (i, ii, iii, then 1)',
    labels.join()
  );
  const item = saved.catalog
    .lookup(N('Outlines'), PDFDict)
    .lookup(N('First'), PDFDict);
  check(
    tree.indexOf(item.lookup(N('Dest'), PDFArray).get(0)) === 10,
    'the bookmark keeps its page (now page 11)'
  );
}

/* Organize pages: Page order is one of its tasks too ------------------- */
check(await openTool('Organize pages'), 'Organize pages opens');
await until(page, () => document.querySelectorAll('.og-task').length > 0);
text = await leftText();
check(
  /Organize pages/.test(text) &&
    (await page.evaluate(
      () => !!document.querySelector('.og-task[data-task="order"]')
    )),
  'Organize pages lists Page order'
);

console.log(
  `     (each change on ${COUNT}+ pages, CPU ${RATE}x slower: ${timings.join(', ')} ms)`
);
const crashed = logs.filter((l) =>
  /memory access out of bounds|null function|RuntimeError/i.test(l)
);
check(
  !crashed.length,
  'no engine crash in the log',
  crashed.slice(0, 3).join(' | ')
);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
if (failures) console.log(logs.slice(-30).join('\n'));
await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
