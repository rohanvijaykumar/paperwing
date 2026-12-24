/**
 * Opening PDFs from the OS while Paperwing is already running (a second
 * launch with the file, as Explorer and "Open with" do). Each file must come
 * to the front in its own tab, including files with the same name in
 * different folders and files that are already open. Also files dragged
 * in from Explorer, and a crash just after one was opened.
 *   node bench/check-open-running.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require('../../node_modules/pdf-lib');

const root = join(
  process.env.BENCH_TMP || 'D:/tmp/paperwing-bench',
  'open running'
);
rmSync(root, { recursive: true, force: true });
// Each file has its own page count, so the document on screen tells which file it is
let pagesNext = 1;
const pagesOf = new Map();
async function pdf(dir, name, label) {
  mkdirSync(join(root, dir), { recursive: true });
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const n = pagesNext++;
  for (let i = 0; i < n; i++)
    doc
      .addPage([400, 300])
      .drawText(`${label} ${i + 1}/${n}`, { x: 40, y: 150, size: 24, font });
  const file = join(root, dir, name);
  writeFileSync(file, await doc.save());
  pagesOf.set(file, n);
  return file;
}
const files = [
  await pdf('Acme Corp/Product Manager', 'Resume.pdf', 'Acme'),
  await pdf('Globex/Product Manager', 'Resume.pdf', 'Globex'),
  await pdf('Initech/Associate PM', 'Resume (final).pdf', 'Initech'),
  await pdf('Umbrella', 'Cover letter.pdf', 'Umbrella'),
];

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const app = await launch({ args: [files[0]], waitFor: 'main window shown' });
const { page } = app;

/** What's in front: the active tab's name, how many pages the document on
 *  screen has, and how many document tabs are open */
const state = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const active = document.querySelector('#tabs .tab.is-active');
    return {
      name: active?.querySelector('.tab-label')?.textContent?.trim() || null,
      pages: v.current ? (v.pageInfo(v.current)?.total ?? 0) : 0,
      count: document.querySelectorAll('#tabs [role="tab"]').length,
    };
  });
/** Waits until the document on screen is `file` */
async function front(file, timeout = 20000) {
  const want = { name: file.split(/[\\/]/).pop(), pages: pagesOf.get(file) };
  const end = Date.now() + timeout;
  let s;
  while (Date.now() < end) {
    s = await state();
    if (s.name === want.name && s.pages === want.pages)
      return { ...s, ok: true };
    await sleep(200);
  }
  return { ...s, ok: false, want };
}
const show = (s) =>
  `${s.name}, ${s.pages} page(s), ${s.count} tab(s)${s.ok ? '' : `; expected ${s.want.name} with ${s.want.pages} page(s)`}`;

let s = await front(files[0]);
check(s.ok, 'launched with a file: it opens', show(s));

for (const [i, f] of files.slice(1).entries()) {
  await app.openFile(f);
  s = await front(f);
  check(
    s.ok,
    `opened while running (${i + 2}): it comes to the front`,
    show(s)
  );
}

// Already open: switch to it, don't open it again
await app.openFile(files[0]);
s = await front(files[0]);
check(
  s.ok && s.count === files.length,
  'opening a file that is already open switches to it, not a new tab',
  show(s)
);

// The same file, rewritten on disk since it was opened (a resume saved again
// under the same name): opening it shows the new version
const rewritten = files[1];
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 9; i++)
    doc
      .addPage([400, 300])
      .drawText(`Globex v2 ${i + 1}/9`, { x: 40, y: 150, size: 24, font });
  writeFileSync(rewritten, await doc.save());
  pagesOf.set(rewritten, 9);
}
await app.openFile(rewritten);
s = await front(rewritten);
check(
  s.ok && s.count === files.length,
  'a file changed on disk since it was opened shows its new version',
  show(s)
);

const dirty = () =>
  page.evaluate(
    () => !!document.querySelector('#tabs .tab.is-active.is-dirty')
  );
const dialogTitle = () =>
  page.evaluate(() => document.querySelector('.dlg h2')?.textContent ?? null);
const clickDialog = (label) =>
  page.evaluate(
    (label) =>
      [...document.querySelectorAll('.dlg button')]
        .find((b) => b.textContent === label)
        ?.click(),
    label
  );
check(
  !(await dirty()),
  'after loading the new version nothing is marked unsaved'
);

// Unsaved edits in the tab: ask before replacing them
await page.evaluate(() => {
  const v = window.__acro.viewer;
  const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
  const rect = { origin: { x: 40, y: 140 }, size: { width: 120, height: 30 } };
  a.createAnnotation(0, {
    type: 9,
    id: crypto.randomUUID(),
    pageIndex: 0,
    rect,
    segmentRects: [rect],
    color: '#FFD84D',
    opacity: 0.6,
  });
});
await sleep(800);
check(await dirty(), 'an edit marks the document unsaved');
async function rewrite(file, n, label) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < n; i++)
    doc
      .addPage([400, 300])
      .drawText(`${label} ${i + 1}/${n}`, { x: 40, y: 150, size: 24, font });
  writeFileSync(file, await doc.save());
  pagesOf.set(file, n);
}
await rewrite(rewritten, 11, 'Globex v3');
await app.openFile(rewritten);
let title = null;
for (let i = 0; i < 50 && !title; i++) {
  await sleep(200);
  title = await dialogTitle();
}
check(
  /has changed/.test(title ?? ''),
  'with unsaved edits it asks first',
  title ?? 'no dialog'
);
await clickDialog('Keep my version');
await sleep(800);
s = await state();
check(
  s.pages === 9 && (await dirty()),
  '"Keep my version" keeps the edited document',
  `${s.pages} page(s)`
);

await app.openFile(rewritten);
title = null;
for (let i = 0; i < 50 && !title; i++) {
  await sleep(200);
  title = await dialogTitle();
}
check(
  /has changed/.test(title ?? ''),
  'opening it again asks again',
  title ?? 'no dialog'
);
await clickDialog('Load new version');
s = await front(rewritten);
check(
  s.ok && !(await dirty()),
  '"Load new version" shows it, with nothing unsaved',
  show(s)
);

// Opened again, unchanged: no reload, no question
await app.openFile(rewritten);
await sleep(1500);
check(
  !(await dialogTitle()) && (await state()).pages === 11,
  'an unchanged file just comes to the front'
);

// Saved from Paperwing: its own save isn't a change made elsewhere
await page.evaluate(() => {
  const v = window.__acro.viewer;
  const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
  const rect = { origin: { x: 40, y: 100 }, size: { width: 120, height: 30 } };
  a.createAnnotation(0, {
    type: 9,
    id: crypto.randomUUID(),
    pageIndex: 0,
    rect,
    segmentRects: [rect],
    color: '#FFD84D',
    opacity: 0.6,
  });
});
for (let i = 0; i < 25 && !(await dirty()); i++) await sleep(200);
await page.evaluate(() => document.getElementById('save-btn').click());
for (let i = 0; i < 50 && (await dirty()); i++) await sleep(200);
check(!(await dirty()), 'saving clears the unsaved mark');
await app.openFile(rewritten);
await sleep(2000);
check(
  !(await dialogTitle()) && !(await dirty()) && (await state()).pages === 11,
  'after saving in Paperwing, opening the file again neither asks nor reloads'
);

// Opening several files quickly, one after another
const more = [
  await pdf('Rapid', 'one.pdf', 'One'),
  await pdf('Rapid', 'two.pdf', 'Two'),
  await pdf('Rapid', 'three.pdf', 'Three'),
];
await Promise.all(more.map((f) => app.openFile(f)));
await sleep(3000);
s = await state();
check(
  s.count === files.length + more.length,
  'three files opened at once all open',
  `${s.count} tab(s)`
);

// Dragged in from Explorer: a real drop through Chromium, whose files are
// gone once the drop event is over (#30: they were read too late)
const cdp = await page.target().createCDPSession();
async function drop(paths) {
  const at = await page.evaluate(() => ({
    x: Math.round(innerWidth / 2),
    y: Math.round(innerHeight / 2),
  }));
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'])
    await cdp.send('Input.dispatchDragEvent', { type, ...at, data });
}
const dropped = [
  await pdf('Dropped', 'dropped.pdf', 'Dropped'),
  await pdf('Dropped', 'second.pdf', 'Second'),
  await pdf('Dropped', 'third.pdf', 'Third'),
];
await page.evaluate(() => document.getElementById('home-btn').click());
await sleep(500);
let count = (await state()).count;
await drop([dropped[0]]);
s = await front(dropped[0]);
check(
  s.ok && s.count === count + 1 && !(await dirty()),
  'a PDF dropped on Home opens, as the file on disk (nothing unsaved)',
  show(s)
);
count = s.count;
// (a moment for the document to settle, as between two real drags)
await sleep(1000);
await drop(dropped.slice(1));
s = await front(dropped[2]);
check(
  s.ok && s.count === count + 2,
  'two PDFs dropped onto an open document open in their own tabs',
  show(s)
);

// A page gone to the moment a document shows its pages (End, the page
// number typed in) is gone to, not lost while its pages are laid out
{
  pagesNext = 80;
  const long = await pdf('Long', 'Handbook.pdf', 'Handbook');
  await app.openFile(long);
  const want = pagesOf.get(long);
  for (let i = 0; i < 400; i++) {
    const total = await page.evaluate(
      (n) =>
        document
          .querySelector('#tabs .tab.is-active .tab-label')
          ?.textContent?.trim() === n &&
        (window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total ??
          0),
      'Handbook.pdf'
    );
    if (total) break;
    await sleep(20);
  }
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    want
  );
  await sleep(2500);
  const at = await page.evaluate(
    () => window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.current
  );
  check(
    at === want,
    'a page gone to as the document first shows is gone to',
    `on page ${at} of ${want}`
  );
}

await app.close();

// Opened, then the app is gone at once (a crash): the next start has it
// again, in front, and Preferences as they were just set
{
  const profile = join(root, 'profile');
  mkdirSync(profile, { recursive: true });
  let run = await launch({ profile, args: [files[0]] });
  // (what was stored first goes to disk at once by itself, later changes
  // much later)
  await sleep(9000);
  await run.openFile(files[3]);
  const names = () =>
    run.page.evaluate(() =>
      [...document.querySelectorAll('#tabs .tab')].map(
        (t) =>
          t.querySelector('.tab-label')?.textContent.trim() +
          (t.classList.contains('is-active') ? '*' : '')
      )
    );
  const want = ['Resume.pdf', 'Cover letter.pdf*'].join();
  for (let i = 0; i < 100 && (await names()).join() !== want; i++)
    await sleep(100);
  const panel = () =>
    run.page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('paperwing:prefs') || '{}').toolsPanel
    );
  const before = await panel();
  await run.page.evaluate(() =>
    document.querySelector('.lp-head [aria-label="Close panel"]')?.click()
  );
  await sleep(300);
  const set = await panel();
  await sleep(1500);
  run.child.kill('SIGKILL');
  await sleep(1500);
  run = await launch({ profile });
  let back;
  for (let i = 0; i < 50; i++) {
    back = (await names()).join();
    if (back === want) break;
    await sleep(200);
  }
  check(back === want, 'after a crash, what was just opened is back', back);
  check(
    set !== before && (await panel()) === set,
    'and a preference is as it was just set',
    `Tools panel ${before} → ${set}, now ${await panel()}`
  );
  await run.close();
}
rmSync(root, { recursive: true, force: true });
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
