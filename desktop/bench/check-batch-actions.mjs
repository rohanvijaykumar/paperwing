/**
 * Batch actions end to end: every built-in action, and actions made of
 * many different steps, run in the real desktop app on a varied folder,
 * what they made read back with pdf-lib and pdf.js:
 *   node bench/check-batch-actions.mjs        (BATCH_ONLY=name,name: some)
 * - the folder: subfolders, two files of one name, a long unicode name, a
 *   heavy file, a scanned page, a form with comments, a password-protected
 *   file, one with only limits on printing and copying, a damaged one, a
 *   text file and a picture (converted), a hidden file (left out)
 * - each built-in action, every step of it checked: one PDF of every file,
 *   numbered and smaller; scans combined and their text recognized; a
 *   watermark and a password really needed; a watermark and "Page 1 of 3";
 *   flattened, no metadata, Bates numbers running on from file to file and
 *   PDF/A; no metadata; a description and PDF/A; OCR; fast web view
 * - custom actions, made in the editor (steps added, options set, moved,
 *   removed, Prompt user, an instruction) or imported: scan clean-up,
 *   client delivery, archive, split into a ZIP, rotate, flatten, Bates,
 *   greyscale and N-up, export to Word, open in tabs, convert to PDF,
 *   remove passwords (asked once)
 * - names: text before and after, numbers when two files would take one
 *   name, nothing of the run put over another
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  PDFString,
  StandardFonts,
  degrees,
} from 'pdf-lib';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const ONLY = (process.env.BATCH_ONLY || '').split(',').filter(Boolean);
const wanted = (name) => !ONLY.length || ONLY.includes(name);

/* The files ---------------------------------------------------------------- */

const work = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-batch-actions-')
);
const SRC = join(work, 'folder');
const PICKED = join(work, 'picked');
const OUT = join(work, 'out');
const RESULTS = join(work, 'results');
const profile = join(work, 'profile');
for (const d of [
  SRC,
  join(SRC, 'sub', 'deeper'),
  PICKED,
  OUT,
  RESULTS,
  profile,
])
  mkdirSync(d, { recursive: true });

const META = { title: 'Bench secret title', author: 'Bench author' };
async function textPdf(pages, line, opts = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage(opts.landscape?.(i) ? [792, 612] : [612, 792]);
    p.drawText(line(i), { x: 72, y: 500, size: 18, font });
    p.drawText('Visible words stay', { x: 72, y: 450, size: 14, font });
  }
  doc.setTitle(META.title);
  doc.setAuthor(META.author);
  doc.setSubject('Bench subject');
  return doc.save();
}

/** qpdf (the app's own WASM build), to lock files as other apps do */
const qpdf = await require('@neslinesli93/qpdf-wasm')({
  locateFile: () => require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm'),
});
function encrypt(bytes, user, owner, extra = []) {
  qpdf.FS.writeFile('/in.pdf', bytes);
  const rc = qpdf.callMain([
    '/in.pdf',
    '--encrypt',
    user,
    owner,
    '256',
    ...extra,
    '--',
    '/out.pdf',
  ]);
  if (rc !== 0) throw new Error(`qpdf ${rc}`);
  return qpdf.FS.readFile('/out.pdf');
}
/** A protected PDF opened with its password (pdf-lib can't read one whose
 *  objects are encrypted in object streams) */
function decrypt(bytes, password) {
  qpdf.FS.writeFile('/in.pdf', bytes);
  const rc = qpdf.callMain([
    `--password=${password}`,
    '--decrypt',
    '/in.pdf',
    '/out.pdf',
  ]);
  if (rc !== 0 && rc !== 3) throw new Error(`qpdf ${rc}`);
  return qpdf.FS.readFile('/out.pdf');
}

const F = {
  report: join(SRC, 'Report.pdf'),
  report2: join(SRC, 'sub', 'Report.pdf'),
  unicode: join(
    SRC,
    'sub',
    'deeper',
    'Ünïcode résumé — 履歴書 with a long name for the batch.pdf'
  ),
  heavy: join(SRC, 'heavy.pdf'),
  form: join(SRC, 'form.pdf'),
  scan: join(SRC, 'scan.pdf'),
  locked: join(SRC, 'locked.pdf'),
  restricted: join(SRC, 'restricted.pdf'),
  damaged: join(SRC, 'damaged.pdf'),
  text: join(SRC, 'notes.txt'),
  picture: join(SRC, 'picture.png'),
  hidden: join(SRC, '.hidden.pdf'),
};
// (a turned page among them: page 2 of Report is landscape and turned)
{
  const doc = await PDFDocument.load(
    await textPdf(3, (i) => `Report page ${i + 1}`, {
      landscape: (i) => i === 1,
    })
  );
  doc.getPage(1).setRotation(degrees(90));
  writeFileSync(F.report, await doc.save());
}
writeFileSync(
  F.report2,
  await textPdf(2, (i) => `Second report page ${i + 1}`)
);
writeFileSync(F.unicode, await textPdf(1, () => 'Unicode file'));
execFileSync(process.execPath, [
  fileURLToPath(new URL('./make-fixture.mjs', import.meta.url)),
  F.heavy,
  '4',
]);
{
  // A form with a filled-in field, a checkbox, and two comments
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  page.drawText('Form page', { x: 72, y: 720, size: 18, font });
  const form = doc.getForm();
  const name = form.createTextField('name');
  name.setText('Filled value');
  name.addToPage(page, { x: 72, y: 600, width: 200, height: 24 });
  const box = form.createCheckBox('agree');
  box.addToPage(page, { x: 72, y: 560, width: 16, height: 16 });
  box.check();
  const note = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [300, 600, 320, 620],
    Contents: PDFString.of('A sticky note'),
    Open: false,
  });
  const square = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Square',
    Rect: [300, 500, 400, 550],
    C: [1, 0, 0],
    Contents: PDFString.of('A box'),
  });
  const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
  annots.push(doc.context.register(note));
  annots.push(doc.context.register(square));
  writeFileSync(F.form, await doc.save());
}
const LOCKED_PW = 'secret';
writeFileSync(
  F.locked,
  encrypt(
    await textPdf(2, (i) => `Locked page ${i + 1}`),
    LOCKED_PW,
    'lockowner'
  )
);
writeFileSync(
  F.restricted,
  encrypt(await textPdf(1, () => 'Restricted words'), '', 'restrictowner', [
    '--print=none',
    '--modify=none',
    '--extract=n',
  ])
);
writeFileSync(F.damaged, '%PDF-1.7\nthis is not really a PDF at all\n');
writeFileSync(F.text, 'Notes from a text file\nSecond line of notes\n');
writeFileSync(F.hidden, await textPdf(1, () => 'Hidden'));

/** Every file in a folder (relative paths), subfolders too */
function listAll(dir, base = dir) {
  const out = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) out.push(...listAll(p, base));
    else out.push(relative(base, p).replaceAll('\\', '/'));
  }
  return out.sort();
}

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
async function pdfText(bytes, password) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    password,
    isEvalSupported: false,
    useWasm: false,
    verbosity: 0,
  }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++)
    out.push(
      (await (await doc.getPage(n)).getTextContent()).items
        .map((i) => i.str)
        .join(' ')
    );
  await doc.destroy();
  return out;
}
/** Whether it opens without a password: 'open', 'password' or the error */
async function opens(bytes) {
  try {
    await pdfText(bytes);
    return 'open';
  } catch (e) {
    return e?.name === 'PasswordException'
      ? 'password'
      : String(e?.message || e);
  }
}
const isEncrypted = (bytes) =>
  Buffer.from(bytes).toString('latin1').includes('/Encrypt');
async function facts(bytes) {
  const doc = await PDFDocument.load(bytes, {
    updateMetadata: false,
    ignoreEncryption: true,
  });
  const annots = doc.getPages().map((p) => {
    const a = p.node.lookup(PDFName.of('Annots'));
    // (null entries left where a flattened field's widget was don't count:
    // BentoPDF's flatten leaves them and viewers skip them)
    return a instanceof PDFArray
      ? a.asArray().filter((r) => doc.context.lookup(r) instanceof PDFDict)
          .length
      : 0;
  });
  let fields = 0;
  try {
    fields = doc.getForm().getFields().length;
  } catch {
    /* no form */
  }
  return {
    pages: doc.getPageCount(),
    rotations: doc.getPages().map((p) => p.getRotation().angle),
    sizes: doc
      .getPages()
      .map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]),
    annots,
    fields,
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    images: doc.getPages().map((p) => {
      const xo = p.node.Resources()?.lookup(PDFName.of('XObject'));
      if (!(xo instanceof PDFDict)) return 0;
      return [...xo.entries()].filter(([, ref]) => {
        const x = doc.context.lookup(ref);
        return (
          x instanceof PDFStream &&
          x.dict.get(PDFName.of('Subtype'))?.toString() === '/Image'
        );
      }).length;
    }),
    xmp: (() => {
      const m = doc.catalog.lookup(PDFName.of('Metadata'));
      if (!(m instanceof PDFStream)) return '';
      try {
        const raw = Buffer.from(m.getContents ? m.getContents() : m.contents);
        const flate = /FlateDecode/.test(
          String(m.dict.get(PDFName.of('Filter')) ?? '')
        );
        return (flate ? inflateSync(raw) : raw).toString('latin1');
      } catch {
        return '';
      }
    })(),
  };
}
/** The names in a ZIP (stored or deflated), from its central directory */
function zipNames(buf) {
  const names = [];
  let i = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (i < 0) return names;
  let p = buf.readUInt32LE(i + 16);
  const n = buf.readUInt16LE(i + 10);
  for (let k = 0; k < n; k++) {
    const len = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    names.push(buf.subarray(p + 46, p + 46 + len).toString('utf8'));
    p += 46 + len + extra + comment;
  }
  return names;
}

/* Driving the app ------------------------------------------------------------ */

const PICKS = [F.scan, F.report, F.locked].map((f) => {
  const to = join(PICKED, f.split(/[\\/]/).pop());
  return to;
});
const env = {
  PAPERWING_TEST_BATCH_FILES: PICKS.join('|'),
  PAPERWING_TEST_SOURCE_FOLDER: SRC,
  PAPERWING_TEST_FOLDER: OUT,
  // (the app's own Replace? question, answered Replace)
  PAPERWING_TEST_BATCH_REPLACE: 'yes',
};
const openDoc = join(work, 'Open document.pdf');
writeFileSync(openDoc, await textPdf(2, (i) => `Open document page ${i + 1}`));
const openDoc2 = join(work, 'Second open document.pdf');
writeFileSync(openDoc2, await textPdf(1, () => 'Second open document'));
let app = await launch({ profile, env, args: [openDoc, openDoc2] });
let page = app.page;

const until = async (fn, arg, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(200);
  }
  return false;
};
const click = (sel) =>
  page.evaluate((sel) => {
    const b = [...document.querySelectorAll(sel)].find(
      (x) => x.getClientRects().length
    );
    b?.click();
    return !!b;
  }, sel);
const clickText = (sel, text) =>
  page.evaluate(
    ({ sel, text }) => {
      const b = [...document.querySelectorAll(sel)].find(
        (x) => x.getClientRects().length && x.textContent.trim() === text
      );
      b?.click();
      return !!b;
    },
    { sel, text }
  );
const dlgText = () =>
  page.evaluate(() => document.querySelector('.dlg-backdrop')?.innerText ?? '');

/** Sets a tool option in a panel (the editor's, or a dialog's) */
const setField = (scope, spec, key, value) =>
  page.evaluate(
    ({ scope, spec, key, value }) => {
      const root =
        [...document.querySelectorAll(scope)].find(
          (x) => x.getClientRects().length
        ) ?? document;
      const c = root.querySelector(`[id^="tp-${spec}-${key}-"]`);
      if (!c) return false;
      if (c.getAttribute('role') === 'radiogroup') {
        const b = c.querySelector(`[data-value="${value}"]`);
        b?.click();
        return !!b;
      }
      if (c.type === 'checkbox') {
        if (c.checked !== value) c.click();
        return true;
      }
      c.value = String(value);
      c.dispatchEvent(new Event('input', { bubbles: true }));
      c.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    { scope, spec, key, value }
  );

async function openBatch() {
  const tab = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#tabs .tab')].find((x) =>
      /Batch actions/.test(x.textContent)
    );
    t?.click();
    return !!t;
  });
  if (!tab)
    await page.evaluate(async () => {
      const s = (ms) => new Promise((r) => setTimeout(r, ms));
      document
        .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
        ?.click();
      await s(400);
      const inp = [
        ...document.querySelectorAll('#left-panel .lp-search input'),
      ].find((i) => i.getClientRects().length);
      if (!inp) return;
      inp.value = 'Batch actions';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await s(300);
      [...document.querySelectorAll('#left-panel .lp-tool')]
        .filter((x) => x.getClientRects().length)
        .find((x) => x.textContent.trim() === 'Batch actions')
        ?.click();
    });
  return until(
    () => !!document.querySelector('.ba-left .ba-action'),
    null,
    20000
  );
}

/** Imports an action (its JSON), and picks it */
async function importAction(action) {
  const file = join(work, `${action.name}.pwaction`);
  writeFileSync(
    file,
    JSON.stringify({ format: 'paperwing-batch-action', version: 1, action })
  );
  await (
    await page.$('.ba-left input[type=file][accept*=".pwaction"]')
  ).uploadFile(file);
  return until(
    (name) =>
      document.querySelector('.ba-action-row.is-selected .ba-action-name')
        ?.textContent === name,
    action.name,
    10000
  );
}

/** The run: dialogs answered (options by `onOptions`, instructions with
 *  Continue, locked files with the password), then its rows */
async function run({
  onOptions,
  password = LOCKED_PW,
  timeout = 600000,
  stopAfter,
} = {}) {
  await click('.ba-start');
  const end = Date.now() + timeout;
  const seen = { options: [], instructions: 0, locked: 0, wrong: 0 };
  while (Date.now() < end) {
    const st = await page.evaluate(() => {
      const d = [...document.querySelectorAll('.dlg-backdrop')].pop();
      return {
        title: d?.querySelector('h2')?.textContent ?? '',
        panel: !!d?.querySelector('.ba-dlg-panel'),
        locked:
          !!d &&
          /is protected|isn.t right/.test(d.innerText) &&
          !!d.querySelector('input[type=password]'),
        done: !!document.querySelector('.ba-run .ba-run-buttons'),
        doneRows: document.querySelectorAll('.ba-run .ba-row.is-done').length,
      };
    });
    if (st.done) break;
    if (stopAfter && st.doneRows >= stopAfter && (await click('.ba-stop')))
      stopAfter = 0;
    if (st.panel) {
      seen.options.push(st.title);
      await onOptions?.(st.title);
      await clickText('.dlg-backdrop button', 'Continue');
      await sleep(300);
    } else if (st.locked) {
      seen.locked++;
      if (/isn.t right/.test(await dlgText())) seen.wrong++;
      await page.evaluate((pw) => {
        const i = document.querySelector('.dlg-backdrop input[type=password]');
        i.value = pw;
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }, password);
      await clickText('.dlg-backdrop button', 'Unlock');
      await sleep(300);
    } else if (/Instructions/.test(st.title)) {
      seen.instructions++;
      await clickText('.dlg-backdrop button', 'Continue');
      await sleep(300);
    } else if (st.title) {
      console.log(
        `  (dialog: ${(await dlgText()).replace(/\s+/g, ' ').slice(0, 160)})`
      );
      return { rows: [], seen, stuck: true };
    }
    await sleep(250);
  }
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.ba-run .ba-row')].map((r) => ({
      name: r.querySelector('.ba-row-name')?.textContent,
      status: [...r.classList].find((c) => c.startsWith('is-'))?.slice(3),
      detail: r.querySelector('.ba-row-detail')?.textContent ?? '',
      outs: [...r.querySelectorAll('.ba-out')].map((o) => o.textContent.trim()),
    }))
  );
  const summary = await page.evaluate(
    () => document.querySelector('.ba-run-status')?.textContent ?? ''
  );
  await clickText('.ba-run-buttons button', 'Done');
  return { rows, seen, summary };
}

/** Lists the folder (with subfolders) as the files to process */
async function addFolder() {
  await click('.ba-clear');
  await clickText('.ba-left button', 'Add folder…');
  await until(() =>
    /Include subfolders/.test(
      document.querySelector('.dlg-backdrop h2')?.textContent ?? ''
    )
  );
  await clickText('.dlg-backdrop button', 'Include subfolders');
  return until(
    () => document.querySelectorAll('.ba-files .tp-file').length >= 10,
    null,
    10000
  ).then(() =>
    page.evaluate(() =>
      [...document.querySelectorAll('.ba-files .tp-file-name')].map(
        (e) => e.textContent
      )
    )
  );
}
async function addPicked() {
  await click('.ba-clear');
  await clickText('.ba-left button', 'Add files…');
  await until(
    (n) => document.querySelectorAll('.ba-files .tp-file').length === n,
    PICKS.length,
    10000
  );
}

/** What a run saved in the folder: moved out (so the next run's folder is
 *  as it was), by its path in the folder */
const original = new Set(listAll(SRC));
const originalPicked = new Set();
function collect(name) {
  const dest = join(RESULTS, name);
  const made = {};
  // (files picked one by one are in their own folder: what's saved beside
  // them is named as if beside the folder's)
  for (const [dir, had] of [
    [SRC, original],
    [PICKED, originalPicked],
  ])
    for (const rel of listAll(dir)) {
      if (had.has(rel)) continue;
      const to = join(dest, rel);
      mkdirSync(dirname(to), { recursive: true });
      renameSync(join(dir, rel), to);
      made[rel] = readFileSync(to);
    }
  for (const rel of listAll(OUT)) {
    const to = join(dest, 'out', rel);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(join(OUT, rel), to);
    made[`out/${rel}`] = readFileSync(to);
  }
  return made;
}
const status = (rows) =>
  Object.fromEntries(rows.map((r) => [r.name, r.status]));
const detail = (rows, name) => rows.find((r) => r.name === name)?.detail ?? '';
const short = (o) => JSON.stringify(o).slice(0, 400);
const GOOD = [
  'Report.pdf',
  'heavy.pdf',
  'form.pdf',
  'scan.pdf',
  'restricted.pdf',
];
const inputs = Object.fromEntries(
  await Promise.all(
    [F.report, F.report2, F.heavy, F.form, F.unicode].map(async (f) => [
      f,
      await facts(readFileSync(f)),
    ])
  )
);

/* The scanned page: words drawn by the app, a little skewed ------------------ */

await until(() => [...document.querySelectorAll('#tabs .tab')].length > 0);
await sleep(1500);
{
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1700;
    c.height = 2200;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.translate(850, 1100);
    g.rotate((2 * Math.PI) / 180);
    g.translate(-850, -1100);
    g.fillStyle = '#111';
    g.font = 'bold 64px Arial, sans-serif';
    const lines = [
      'QUARTERLY INVOICE SUMMARY',
      'Scanned paper document',
      'Total amount due 4821',
      'Paperwing batch bench',
    ];
    lines.forEach((l, i) => g.fillText(l, 180, 400 + i * 140));
    return c.toDataURL('image/png');
  });
  const doc = await PDFDocument.create();
  const img = await doc.embedPng(Buffer.from(dataUrl.split(',')[1], 'base64'));
  doc
    .addPage([612, 792])
    .drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  writeFileSync(F.scan, await doc.save());
  writeFileSync(F.picture, Buffer.from(dataUrl.split(',')[1], 'base64'));
}
for (const [i, f] of [F.scan, F.report, F.locked].entries())
  copyFileSync(f, PICKS[i]);
original.clear();
for (const rel of listAll(SRC)) original.add(rel);
for (const rel of listAll(PICKED)) originalPicked.add(rel);

check(await openBatch(), 'Batch actions opens');

/* 1. The built-in actions --------------------------------------------------- */

const builtins = await page.evaluate(() =>
  [...document.querySelectorAll('.ba-action')].map((b) => ({
    id: b.dataset.action,
    name: b.querySelector('.ba-action-name').textContent,
  }))
);
console.log(`built-in actions: ${builtins.map((b) => b.name).join(', ')}`);
check(
  builtins.length === 10,
  'ten built-in actions, each of several steps',
  String(builtins.length)
);
// (2.2.0's test builds had one-step ones: a tool on many files is an action
// of one step, made in the editor)
check(
  ![
    'Reduce file size',
    'Make scanned files searchable',
    'Convert files to PDF',
    'Combine files into one PDF',
    'Split into single pages',
    'Add page numbers',
    'Add a watermark',
    'Add Bates numbers',
    'Protect with a password',
    'Remove passwords',
    'Flatten forms and comments',
    'Remove hidden information',
  ].some((n) => builtins.some((b) => b.name === n)),
  'no one-step built-in actions'
);
check(
  await page.evaluate(() => {
    const row = document.querySelector('.ba-action-row.is-selected');
    const more = row?.querySelector('.ba-action-more');
    if (!row || !more) return false;
    const a = row.getBoundingClientRect();
    const b = more.getBoundingClientRect();
    return (
      b.left >= a.left &&
      b.right <= a.right &&
      b.top >= a.top &&
      b.bottom <= a.bottom
    );
  }),
  'the ⋯ is inside the picked row'
);

async function pick(id) {
  await click(`.ba-action[data-action="${id}"]`);
  return until(
    (id) =>
      !!document.querySelector(
        `.ba-action-row.is-selected .ba-action[data-action="${id}"]`
      ),
    id,
    5000
  );
}

const CASES = [];
const builtin = (id, opts) =>
  CASES.push({ name: id, builtin: `builtin:${id}`, ...opts });

/** Fills a run's password boxes (Protect asks them every run) */
const typePasswords = (pw) =>
  page.evaluate((pw) => {
    for (const i of document.querySelectorAll(
      '.dlg-backdrop input[type=password]'
    )) {
      i.value = pw;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, pw);
/** Every input that a run takes from the folder, but the damaged and the
 *  hidden file: what a combined file is compared with */
const folderBytes = () =>
  listAll(SRC)
    .filter((rel) => !/damaged|\.hidden/.test(rel))
    .reduce((n, rel) => n + statSync(join(SRC, rel)).size, 0);
/** The numbers of a Bates style ("Case XYZ 000001") on every page made */
async function batesNumbers(made, re) {
  const all = [];
  for (const [k, v] of Object.entries(made).sort()) {
    if (!k.endsWith('.pdf')) continue;
    for (const t of await pdfText(v).catch(() => [])) {
      const m = t.match(re);
      if (m) all.push(Number(m[1]));
    }
  }
  return all.sort((a, b) => a - b);
}

builtin('combine-numbered', {
  input: 'folder',
  async verify(r, made) {
    check(
      r.seen.options.length === 0,
      'combine numbered: nothing asked when it starts',
      short(r.seen.options)
    );
    check(
      r.seen.locked === 1,
      'combine numbered: the locked file’s password is asked once',
      String(r.seen.locked)
    );
    check(
      status(r.rows)['damaged.pdf'] === 'failed' &&
        /damaged|isn.t a PDF/.test(detail(r.rows, 'damaged.pdf')),
      'combine numbered: the damaged file is left out, the reason on its line',
      detail(r.rows, 'damaged.pdf')
    );
    check(
      !r.rows.some((x) => /hidden/.test(x.name)),
      'combine numbered: a hidden file is left out'
    );
    const combined = Object.entries(made).find(([k]) =>
      k.endsWith('Combined.pdf')
    )?.[1];
    const f = combined && (await facts(combined));
    // Report 3 + sub/Report 2 + unicode 1 + heavy 4 + form 1 + scan 1 +
    // locked 2 + restricted 1 + notes 1 + picture 1 = 17
    check(
      f?.pages === 17,
      'combine numbered: one PDF of every page (the text file and the picture converted)',
      `${f?.pages} pages; ${Object.keys(made).join(', ')}`
    );
    const text = combined ? await pdfText(combined) : [];
    check(
      /1\s*\/\s*17/.test(text[0] ?? '') && /17\s*\/\s*17/.test(text[16] ?? ''),
      'combine numbered: numbered "1 / 17" … "17 / 17"',
      `${(text[0] ?? '').slice(-40)} | ${(text[16] ?? '').slice(-20)}`
    );
    check(
      text.some((t) => /Notes from a text file/.test(t)),
      'combine numbered: the text file’s words are in it'
    );
    const all = folderBytes();
    check(
      !!combined && combined.length < all * 0.8,
      'combine numbered: smaller than the files that went in',
      `${all} -> ${combined?.length}`
    );
    check(
      Object.keys(made).length === 1,
      'combine numbered: one file made, nothing else',
      Object.keys(made).join(', ')
    );
  },
});
builtin('combine-scans-searchable', {
  input: 'picked',
  async verify(r, made) {
    check(
      r.seen.options.length === 0 && r.seen.locked === 1,
      'combine scans: nothing asked but the locked file’s password, once',
      short(r.seen)
    );
    const combined = made['Combined.pdf'] ?? made['out/Combined.pdf'];
    const f = combined && (await facts(combined));
    // scan 1 + Report 3 + locked 2
    check(
      f?.pages === 6,
      'combine scans: one PDF of every page',
      `${f?.pages}; ${Object.keys(made).join(', ')}`
    );
    const text = combined ? await pdfText(combined) : [];
    check(
      /INVOICE|Scanned|amount/i.test(text[0] ?? ''),
      'combine scans: the scanned page’s text is recognized (OCR)',
      (text[0] ?? '').slice(0, 80)
    );
    check(
      /Report/i.test(text[1] ?? ''),
      'combine scans: in list order (the scan, then Report)',
      (text[1] ?? '').slice(0, 60)
    );
  },
});
builtin('send-confidential-copy', {
  input: 'picked',
  async onOptions() {
    await setField('.dlg-backdrop', 'add-watermark', 'text', 'BENCH SECRET');
    await typePasswords('confpw');
  },
  async verify(r, made) {
    check(
      r.seen.options.length === 2 &&
        /watermark/i.test(r.seen.options[0]) &&
        /Protect/i.test(r.seen.options[1]),
      'confidential: asks the words, then the password, when it starts',
      short(r.seen.options)
    );
    const f =
      made['Report_confidential.pdf'] ?? made['out/Report_confidential.pdf'];
    check(
      !!f && (await opens(f)) === 'password',
      'confidential: a password is needed to open it',
      Object.keys(made).join(', ')
    );
    const t = f ? await pdfText(f, 'confpw').catch(() => []) : [];
    check(
      t.length === 3 && t[0].includes('Report page 1'),
      'confidential: the password opens it, every page there'
    );
    const x = f && (await facts(decrypt(f, 'confpw')));
    const before = inputs[F.report].images;
    check(
      !!x && x.images.every((n, i) => n > before[i]),
      'confidential: the watermark on every page (drawn as a picture)',
      short(x?.images)
    );
    const lk =
      made['locked_confidential.pdf'] ?? made['out/locked_confidential.pdf'];
    check(
      !!lk &&
        (await opens(lk)) === 'password' &&
        !/without its password/.test(detail(r.rows, 'locked.pdf')),
      'confidential: the locked file is saved with the new password, nothing said about losing one'
    );
  },
});
builtin('draft-for-review', {
  input: 'folder',
  async onOptions() {
    await setField('.dlg-backdrop', 'add-watermark', 'text', 'BENCH DRAFT');
  },
  async verify(r, made) {
    const s = status(r.rows);
    check(
      GOOD.every((n) => s[n] === 'done'),
      'draft: the good files are done',
      short(s)
    );
    check(
      r.seen.options.length === 1 && /watermark/i.test(r.seen.options[0]),
      'draft: asks the words once, when it starts',
      short(r.seen.options)
    );
    check(
      s['damaged.pdf'] === 'failed' &&
        /damaged|isn.t a PDF/.test(detail(r.rows, 'damaged.pdf')),
      'draft: the damaged file fails with a reason',
      detail(r.rows, 'damaged.pdf')
    );
    check(
      !r.rows.some((x) => /hidden/.test(x.name)),
      'draft: a hidden file is left out'
    );
    check(
      r.seen.locked === 1,
      'draft: the locked file’s password is asked once',
      String(r.seen.locked)
    );
    check(
      !!made['sub/Report_draft.pdf'] && !!made['Report_draft.pdf'],
      'draft: each file is saved beside its original, in its subfolder',
      Object.keys(made).join(', ')
    );
    check(
      Object.keys(made).some((k) => k.startsWith('sub/deeper/Ünïcode')),
      'draft: the long unicode name is kept'
    );
    const pdfOfText = made['notes_draft.pdf'];
    check(
      !!pdfOfText &&
        (await pdfText(pdfOfText)).join(' ').includes('Notes from a text file'),
      'draft: the text file is made a PDF first'
    );
    check(
      /without its password/.test(detail(r.rows, 'locked.pdf')),
      'draft: the unlocked file says it was saved without its password',
      detail(r.rows, 'locked.pdf')
    );
    const rp = made['Report_draft.pdf'];
    const rf = rp && (await facts(rp));
    check(
      rf &&
        JSON.stringify(rf.rotations) ===
          JSON.stringify(inputs[F.report].rotations),
      'draft: a turned page stays turned',
      short(rf?.rotations)
    );
    const before = inputs[F.report].images;
    check(
      !!rf && rf.images.every((n, i) => n > before[i]),
      'draft: the watermark on every page (drawn as a picture)',
      short(rf?.images)
    );
    const text = rp ? await pdfText(rp) : [];
    check(
      /Page 1 of 3/.test(text[0] ?? '') && /Page 3 of 3/.test(text[2] ?? ''),
      'draft: "Page 1 of 3" … "Page 3 of 3" at the foot',
      text.map((t) => t.slice(-24)).join(' | ')
    );
  },
});
builtin('prepare-for-court', {
  input: 'folder',
  timeout: 900000,
  async onOptions() {
    await setField('.dlg-backdrop', 'bates-numbering', 'style', 'case-6');
  },
  async verify(r, made) {
    check(
      r.seen.options.length === 1 && /Bates/i.test(r.seen.options[0]),
      'court: asks the Bates style once, when it starts',
      short(r.seen.options)
    );
    const nums = await batesNumbers(made, /Case XYZ\s*(\d{6})/);
    check(
      nums.length >= 15 && nums[0] === 1 && nums.every((n, i) => n === i + 1),
      'court: "Case XYZ 000001" on, running on across the files',
      `${nums.length}: ${nums.slice(0, 20).join(',')}`
    );
    check(
      ['Report_bates.pdf', 'sub/Report_bates.pdf', 'picture_bates.pdf'].every(
        (n) => !!made[n]
      ),
      'court: each file keeps its own name and folder (two Report.pdf too)',
      Object.keys(made).join(', ')
    );
    const form =
      made['form_bates.pdf'] && (await facts(made['form_bates.pdf']));
    check(
      !!form && form.fields === 0 && form.annots.every((n) => n === 0),
      'court: no form fields or comments left',
      short(form && { fields: form.fields, annots: form.annots })
    );
    const ft = made['form_bates.pdf']
      ? (await pdfText(made['form_bates.pdf'])).join(' ')
      : '';
    check(
      /Filled value/.test(ft),
      'court: the field’s value is part of the page',
      ft.slice(0, 80)
    );
    const rp =
      made['Report_bates.pdf'] && (await facts(made['Report_bates.pdf']));
    check(
      !!rp &&
        !rp.title.includes('Bench') &&
        !rp.author.includes('Bench') &&
        !/Bench (secret title|author)/.test(rp.xmp),
      'court: no title or author',
      short(rp && { t: rp.title, a: rp.author })
    );
    check(
      !!rp &&
        /pdfaid:part[^0-9]*2/.test(rp.xmp) &&
        /pdfaid:conformance[^A-Z]*B/i.test(rp.xmp),
      'court: PDF/A-2b in its metadata',
      rp?.xmp.match(/pdfaid[^>]{0,60}/g)?.join(' ') ?? 'no XMP'
    );
  },
});
builtin('prepare-for-distribution', {
  input: 'picked',
  async verify(r, made) {
    check(
      r.seen.options.length === 0,
      'distribution: nothing asked when it starts',
      short(r.seen.options)
    );
    const f =
      made['Report_distributed.pdf'] ?? made['out/Report_distributed.pdf'];
    const x = f && (await facts(f));
    check(
      !!x &&
        x.pages === 3 &&
        !x.title.includes('Bench') &&
        !x.author.includes('Bench'),
      'distribution: every page, no title or author',
      short(x && { p: x.pages, t: x.title, a: x.author })
    );
  },
});
builtin('archive-documents', {
  input: 'picked',
  async onOptions() {
    await setField(
      '.dlg-backdrop',
      'edit-metadata',
      'author',
      'Records office'
    );
    await setField(
      '.dlg-backdrop',
      'edit-metadata',
      'subject',
      'Bench archive'
    );
  },
  async verify(r, made) {
    check(
      r.seen.options.length === 1 && /metadata/i.test(r.seen.options[0]),
      'archive: asks the description once, when it starts',
      short(r.seen.options)
    );
    const f = made['Report_archived.pdf'] ?? made['out/Report_archived.pdf'];
    const x = f && (await facts(f));
    check(
      !!x &&
        /pdfaid:part[^0-9]*2/.test(x.xmp) &&
        /pdfaid:conformance[^A-Z]*B/i.test(x.xmp),
      'archive: PDF/A-2b in its metadata',
      x?.xmp.match(/pdfaid[^>]{0,60}/g)?.join(' ') ?? 'no XMP'
    );
    check(
      !!x && (x.author === 'Records office' || /Records office/.test(x.xmp)),
      'archive: the author given',
      x?.author
    );
    check(
      !!x && (x.title === META.title || x.xmp.includes(META.title)),
      'archive: a title left blank keeps the file’s own',
      x?.title
    );
  },
});
builtin('optimize-scanned-documents', {
  input: 'picked',
  async verify(r, made) {
    const f = made['scan_optimized.pdf'] ?? made['out/scan_optimized.pdf'];
    const text = f ? (await pdfText(f)).join(' ') : '';
    check(
      /INVOICE|Scanned|amount/i.test(text),
      'optimize scanned: straightened, its text recognized',
      text.slice(0, 80)
    );
  },
});
builtin('optimize-for-web', {
  input: 'picked',
  async verify(r, made) {
    const f = made['Report_web.pdf'] ?? made['out/Report_web.pdf'];
    check(
      !!f && f.subarray(0, 1024).toString('latin1').includes('/Linearized'),
      'web: saved for fast web view (linearized)'
    );
  },
});
builtin('publish-sensitive-information', {
  input: 'picked',
  async onOptions() {
    await typePasswords('pubpw');
  },
  async verify(r, made) {
    const f = made['Report_protected.pdf'] ?? made['out/Report_protected.pdf'];
    check(
      !!f && (await opens(f)) === 'password',
      'publish sensitive: a password is needed'
    );
    const t = f ? await pdfText(f, 'pubpw').catch(() => []) : [];
    check(
      t.length === 3 && t[0].includes('Report page 1'),
      'publish sensitive: the password opens it, every page there'
    );
  },
});

/* 2. Custom actions ------------------------------------------------------- */

const custom = (name, action, opts) =>
  CASES.push({ name, action: { name, ...action }, ...opts });
const out = (o = {}) => ({
  saveTo: 'folder',
  folder: OUT,
  prefix: '',
  suffix: '',
  overwrite: false,
  zip: false,
  ...o,
});

custom(
  'Scan cleanup',
  {
    steps: [
      {
        type: 'tool',
        tool: 'deskew-pdf',
        values: { threshold: '0.1', dpi: '200' },
      },
      { type: 'tool', tool: 'ocr-pdf', values: { resolution: '2.0' } },
      { type: 'tool', tool: 'compress-pdf', values: { level: 'high' } },
    ],
    output: out({ saveTo: 'ask', prefix: 'clean-' }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const f = made['out/clean-scan.pdf'];
      const t = f ? (await pdfText(f)).join(' ') : '';
      check(
        /INVOICE|Scanned|amount/i.test(t),
        'scan cleanup: text recognized, "clean-" before the name',
        `${Object.keys(made).join(', ')} | ${t.slice(0, 60)}`
      );
    },
  }
);
custom(
  'Client delivery',
  {
    steps: [
      {
        type: 'tool',
        tool: 'add-watermark',
        values: {
          text: 'CLIENT COPY',
          layout: 'tile',
          fontSize: 40,
          opacityText: 20,
        },
      },
      {
        type: 'tool',
        tool: 'page-numbers',
        values: { position: 'bottom-right', format: 'page_x_of_y', size: 9 },
      },
      {
        type: 'instruction',
        text: 'Check the client’s name before going on.',
        pause: true,
      },
      { type: 'tool', tool: 'protect-pdf', values: {} },
    ],
    output: out({ saveTo: 'ask', suffix: ' (client)' }),
  },
  {
    input: 'picked',
    async onOptions() {
      await page.evaluate(() => {
        for (const i of document.querySelectorAll(
          '.dlg-backdrop input[type=password]'
        )) {
          i.value = 'clientpw';
          i.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    },
    async verify(r, made) {
      check(
        r.seen.instructions === 1,
        'client delivery: the instruction is shown once, and waits',
        String(r.seen.instructions)
      );
      const f = made['out/Report (client).pdf'];
      check(
        !!f && (await opens(f)) === 'password',
        'client delivery: needs its password',
        Object.keys(made).join(', ')
      );
      const t = f ? await pdfText(f, 'clientpw').catch(() => []) : [];
      check(
        /1\s*\/\s*3/.test(t[0] ?? ''),
        'client delivery: numbered "1 / 3"',
        (t[0] ?? '').slice(-40)
      );
    },
  }
);
custom(
  'Archive with details',
  {
    steps: [
      {
        type: 'tool',
        tool: 'edit-metadata',
        values: { title: 'Archived copy', author: 'Records office' },
      },
      { type: 'tool', tool: 'pdf-to-pdfa', values: { level: 'PDF/A-1b' } },
    ],
    output: out({ saveTo: 'ask', suffix: '-A1' }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const f = made['out/Report-A1.pdf'];
      const x = f && (await facts(f));
      check(
        !!x && /pdfaid:part[^0-9]*1/.test(x.xmp),
        'archive: PDF/A-1b',
        x?.xmp.match(/pdfaid[^>]{0,40}/g)?.join(' ') ??
          Object.keys(made).join(', ')
      );
      check(
        !!x && (x.title === 'Archived copy' || /Archived copy/.test(x.xmp)),
        'archive: the title set',
        x?.title
      );
    },
  }
);
custom(
  'Split each into single pages',
  {
    steps: [{ type: 'tool', tool: 'split-pdf', values: { mode: 'all' } }],
    output: out({ saveTo: 'ask', zip: true }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const zip = made['out/Split each into single pages.zip'];
      const names = zip ? zipNames(zip) : [];
      check(
        names.length === 1 + 3 + 2,
        'split into a ZIP: one file for each page',
        `${names.length}: ${names.join(', ')}`
      );
      check(
        new Set(names).size === names.length,
        'split into a ZIP: no two of one name'
      );
    },
  }
);
custom(
  'Rotate first pages',
  {
    steps: [
      {
        type: 'tool',
        tool: 'rotate-pdf',
        values: { pages: '1', direction: 'half' },
      },
    ],
    output: out({ saveTo: 'ask', suffix: '_rot' }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const f =
        made['out/Report_rot.pdf'] && (await facts(made['out/Report_rot.pdf']));
      check(
        !!f &&
          f.rotations[0] === 180 &&
          f.rotations[1] === 90 &&
          f.rotations[2] === 0,
        'rotate: page 1 half a turn, the others as they were',
        short(f?.rotations)
      );
    },
  }
);
custom(
  'Flatten and strip comments',
  {
    steps: [
      { type: 'tool', tool: 'remove-annotations', values: {} },
      { type: 'tool', tool: 'flatten-pdf', values: {} },
    ],
    output: out({ saveTo: 'ask', suffix: '_flat' }),
  },
  {
    input: 'folder',
    async verify(r, made) {
      const f =
        made['out/form_flat.pdf'] && (await facts(made['out/form_flat.pdf']));
      check(
        !!f && f.fields === 0 && f.annots.every((n) => n === 0),
        'flatten and strip: no fields or comments',
        short(f && { fields: f.fields, annots: f.annots })
      );
      check(
        !!made['out/Report_flat.pdf'] && !!made['out/Report_flat (2).pdf'],
        'two Report.pdf in one folder: the second gets a number, nothing put over',
        Object.keys(made)
          .filter((k) => /Report/.test(k))
          .join(', ')
      );
    },
  }
);
custom(
  'Bates for court',
  {
    steps: [
      {
        type: 'tool',
        tool: 'bates-numbering',
        values: {
          style: 'custom',
          template: 'ACME-[BATES]',
          start: 100,
          position: 'bottom-right',
        },
      },
    ],
    output: out({ saveTo: 'ask', suffix: '_bates' }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const nums = [];
      for (const [, v] of Object.entries(made).sort())
        for (const t of await pdfText(v).catch(() => [])) {
          const m = t.match(/ACME-(\d+)/);
          if (m) nums.push(Number(m[1]));
        }
      nums.sort((a, b) => a - b);
      check(
        nums.length === 6 && nums[0] === 100 && nums.at(-1) === 105,
        'Bates: ACME-000100 to ACME-000105 across the files',
        nums.join(',')
      );
    },
  }
);
custom(
  'Greyscale handouts',
  {
    steps: [
      { type: 'tool', tool: 'pdf-to-greyscale', values: {} },
      { type: 'tool', tool: 'n-up-pdf', values: {} },
    ],
    output: out({ saveTo: 'ask', suffix: '_handout' }),
  },
  {
    input: 'picked',
    async verify(r, made) {
      const f =
        made['out/Report_handout.pdf'] &&
        (await facts(made['out/Report_handout.pdf']));
      check(
        !!f && f.pages < 3,
        'greyscale + N-up: pages put together',
        short(f?.pages)
      );
    },
  }
);
custom(
  'Export to Word',
  {
    steps: [{ type: 'tool', tool: 'pdf-to-word', values: {} }],
    output: out({ saveTo: 'ask' }),
  },
  {
    input: 'picked',
    timeout: 900000,
    async verify(r, made) {
      const docx = made['out/Report.docx'];
      check(
        !!docx && docx.subarray(0, 2).toString() === 'PK',
        'export: Report.docx made (a Word file)',
        Object.keys(made).join(', ')
      );
      check(
        ['scan', 'locked'].every((n) => !!made[`out/${n}.docx`]),
        'export: the scan and the locked file are Word files too',
        Object.keys(made).join(', ')
      );
    },
  }
);
custom(
  'Combine open documents in a tab',
  {
    sources: { open: true, ask: false },
    steps: [
      { type: 'tool', tool: 'merge-pdf', values: {} },
      { type: 'tool', tool: 'page-numbers', values: {} },
    ],
    output: out({ saveTo: 'tabs' }),
  },
  {
    input: 'none',
    async verify(r) {
      check(
        r.rows.some(
          (x) =>
            x.status === 'done' && x.outs.some((o) => /opens in a tab/.test(o))
        ),
        'open documents, combined and numbered, open in a tab',
        short(r.rows)
      );
    },
  }
);

// (what were one-step built-ins in 2.2.0's test builds, made as people
// make them now: an action of one step)
const beside = (suffix) => ({
  saveTo: 'same',
  folder: '',
  prefix: '',
  suffix,
  overwrite: false,
  zip: false,
});
custom(
  'Convert files to PDF',
  {
    steps: [{ type: 'tool', tool: 'convert-to-pdf', values: {} }],
    output: beside(''),
  },
  {
    input: 'folder',
    async verify(r, made) {
      const s = status(r.rows);
      const txt = made['notes.pdf'];
      check(
        !!txt &&
          (await pdfText(txt)).join(' ').includes('Second line of notes'),
        'convert: the text file is a PDF',
        Object.keys(made).join(', ')
      );
      check(
        !!made['picture.pdf'] && (await facts(made['picture.pdf'])).pages === 1,
        'convert: the picture is a PDF'
      );
      check(
        s['Report.pdf'] === 'done' &&
          /Already a PDF/.test(detail(r.rows, 'Report.pdf')) &&
          !Object.keys(made).some((k) => /^Report/.test(k)),
        'convert: a PDF is left as it is (no copy)',
        detail(r.rows, 'Report.pdf')
      );
      check(
        r.seen.locked === 0,
        'convert: a locked PDF isn’t asked for (nothing to do to it)',
        String(r.seen.locked)
      );
    },
  }
);
custom(
  'Remove passwords',
  {
    steps: [{ type: 'tool', tool: 'unlock-pdf', values: {} }],
    output: beside('_unlocked'),
  },
  {
    input: 'folder',
    async onOptions() {
      await typePasswords(LOCKED_PW);
    },
    async verify(r, made) {
      check(
        r.seen.options.length === 1 && r.seen.locked === 0,
        'remove passwords: the password is asked once, when it starts (not again per file)',
        short(r.seen)
      );
      const lk = made['locked_unlocked.pdf'];
      check(
        !!lk && (await opens(lk)) === 'open' && !isEncrypted(lk),
        'remove passwords: the locked file opens without one',
        lk ? await opens(lk) : 'missing'
      );
      const rs = made['restricted_unlocked.pdf'];
      check(
        !!rs && !isEncrypted(rs),
        'remove passwords: a file with limits (printing, copying) has them taken off'
      );
      check(
        !/without its password/.test(detail(r.rows, 'locked.pdf')),
        'remove passwords: no warning about saving without a password',
        detail(r.rows, 'locked.pdf')
      );
      const rp = made['Report_unlocked.pdf'];
      check(
        !!rp && (await facts(rp)).pages === 3,
        'remove passwords: a file without one passes as it is'
      );
    },
  }
);

// Last (it changes the picked files): the originals replaced, a locked one
// too, as the action ends with Protect (a copy with a password)
custom(
  'Replace originals with protected copies',
  {
    steps: [{ type: 'tool', tool: 'protect-pdf', values: {} }],
    output: {
      saveTo: 'same',
      folder: '',
      prefix: '',
      suffix: '',
      overwrite: true,
      zip: false,
    },
  },
  {
    input: 'picked',
    async onOptions() {
      await page.evaluate(() => {
        for (const i of document.querySelectorAll(
          '.dlg-backdrop input[type=password]'
        )) {
          i.value = 'replacepw';
          i.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    },
    async verify(r, made) {
      const report = readFileSync(join(PICKED, 'Report.pdf'));
      const locked = readFileSync(join(PICKED, 'locked.pdf'));
      check(
        (await opens(report)) === 'password' &&
          (await pdfText(report, 'replacepw')).length === 3,
        'replace: the original is replaced by the protected copy',
        Object.keys(made).join(', ')
      );
      check(
        (await pdfText(locked, 'replacepw').catch(() => [])).length === 2 &&
          !Object.keys(made).some((k) => /locked \(2\)/.test(k)),
        'replace: a locked original too (the copy has a password)',
        Object.keys(made).join(', ')
      );
    },
  }
);

/* Running them ------------------------------------------------------------- */

for (const c of CASES) {
  if (!wanted(c.name)) continue;
  console.log(`\n== ${c.name}`);
  await openBatch();
  if (c.builtin) {
    if (!(await pick(c.builtin))) {
      check(false, `${c.name}: the built-in action is there`);
      continue;
    }
  } else if (!(await importAction(c.action))) {
    check(false, `${c.name}: imported`);
    continue;
  }
  if (c.input === 'folder') await addFolder();
  else if (c.input === 'picked') await addPicked();
  else await click('.ba-clear');
  const t0 = Date.now();
  const r = await run({ onOptions: c.onOptions, timeout: c.timeout });
  const made = collect(c.name.replace(/[^\w -]/g, '_'));
  console.log(
    `  ${Math.round((Date.now() - t0) / 1000)} s · ${r.summary} · rows ${short(r.rows.map((x) => [x.name, x.status, x.detail.slice(0, 60)]))}`
  );
  console.log(`  made: ${Object.keys(made).join(', ')}`);
  if (r.stuck) {
    check(false, `${c.name}: ran to the end`);
    await page.keyboard.press('Escape');
    continue;
  }
  try {
    await c.verify(r, made);
  } catch (e) {
    check(false, `${c.name}: checked`, e.stack);
  }
}

await app.close();
if (failures) console.log(`\nThe files are in ${work}`);
else
  try {
    rmSync(work, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
  } catch {
    /* a helper process still holds a file */
  }
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
