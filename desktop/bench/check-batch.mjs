/**
 * Batch actions (guided actions; the Workflow Builder made
 * native), in the real desktop app:
 *   node bench/check-batch.mjs
 * - an action of three steps (Remove metadata, Add watermark, Compress) is
 *   made, saved, and still there after the app restarts
 * - it runs on five files: a heavy one, 64 pages, rotated pages, a damaged
 *   one and a locked one (its password asked once). What it made is read
 *   with pdf-lib and pdf.js: pages, rotation, no title or author, smaller,
 *   the watermark (a picture on every page)
 * - a second run stops midway; what it saved isn't put over the first
 *   run's files (a number is added)
 * - export, delete, import; a file from a newer version is refused
 * - the Workflow Builder's own steps (Crop, Redact) run, results in tabs
 * - a built-in action runs on an open document, saved beside it
 * - Replace the originals: asked by the app itself; a locked original is
 *   never replaced by an open copy (a number, and its line says so); a
 *   made file never takes another input's name (Report.txt -> Report.pdf)
 * - one ZIP of everything, written as the files come
 * - the keyboard adds a step; dark theme; a small window
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  StandardFonts,
  degrees,
} from 'pdf-lib';
import { launch, sleep } from './harness.mjs';

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};

/* The files ---------------------------------------------------------------- */

const work = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-batch-'));
const IN = join(work, 'in');
const OUT = join(work, 'out');
const OPEN = join(work, 'open');
const SAVES = join(work, 'saves');
const profile = join(work, 'profile');
for (const d of [IN, OUT, OPEN, SAVES, profile])
  mkdirSync(d, { recursive: true });

const META = { title: 'Bench secret title', author: 'Bench author' };
async function withMeta(doc) {
  doc.setTitle(META.title);
  doc.setAuthor(META.author);
  doc.setSubject('Bench subject');
  doc.setKeywords(['bench', 'keywords']);
  return doc.save();
}
async function textPdf(pages, line, rotate = () => 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([612, 792]);
    p.drawText(line(i), { x: 72, y: 700, size: 18, font });
    p.drawText('Visible words stay', { x: 72, y: 650, size: 14, font });
    if (rotate(i)) p.setRotation(degrees(rotate(i)));
  }
  return withMeta(doc);
}

const heavy = join(IN, 'heavy.pdf');
execFileSync(process.execPath, [
  fileURLToPath(new URL('./make-fixture.mjs', import.meta.url)),
  heavy,
  '6',
]);
writeFileSync(
  heavy,
  await withMeta(await PDFDocument.load(readFileSync(heavy)))
);
const long = join(IN, 'long.pdf');
writeFileSync(long, await textPdf(64, (i) => `Long page ${i + 1}`));
const turned = join(IN, 'turned.pdf');
writeFileSync(
  turned,
  await textPdf(
    3,
    (i) => `Turned page ${i + 1}`,
    (i) => (i === 1 ? 90 : 0)
  )
);
const broken = join(IN, 'broken.pdf');
writeFileSync(broken, 'This is not a PDF, whatever its name says.\n');
const locked = join(IN, 'locked.pdf');
copyFileSync(
  fileURLToPath(
    new URL('../../src/tests/fixtures/protected.pdf', import.meta.url)
  ),
  locked
);
const redact = join(OPEN, 'redact.pdf');
writeFileSync(
  redact,
  await textPdf(2, (i) => `Account SECRET-123 on page ${i + 1}`)
);
const INPUTS = [heavy, long, turned, broken, locked];

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
async function pdfText(bytes, password) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    password,
    isEvalSupported: false,
    useWasm: false,
    // (no font files here: only the text is read)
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
const lockedPages = (await pdfText(readFileSync(locked), 'secret')).length;

/* Driving the app ------------------------------------------------------------ */

const env = {
  PAPERWING_TEST_BATCH_FILES: INPUTS.join('|'),
  PAPERWING_TEST_FOLDER: OUT,
  PAPERWING_TEST_SAVE_DIR: SAVES,
};
let app = await launch({ profile, env, args: [redact] });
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
/** A visible button with this text (in dialogs and menus too) */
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
const dlgButton = (text) => clickText('.dlg-backdrop button', text);
const dlgText = () =>
  page.evaluate(() => document.querySelector('.dlg-backdrop')?.innerText ?? '');
const toasts = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())
  );
const setValue = (sel, value) =>
  page.evaluate(
    ({ sel, value }) => {
      const i = [...document.querySelectorAll(sel)].find(
        (x) => x.getClientRects().length
      );
      if (!i) return false;
      i.value = value;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    { sel, value }
  );
const actionNames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ba-action .ba-action-name')].map(
      (e) => e.textContent
    )
  );
const stored = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('paperwing:batch-actions') || 'null')
  );

async function openBatch() {
  // (its own workspace: back to it if it's open)
  const tab = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#tabs .tab')].find((x) =>
      /Batch actions/.test(x.textContent)
    );
    t?.click();
    return !!t;
  });
  if (!tab) {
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
  }
  return until(
    () => !!document.querySelector('.ba-left .ba-action'),
    null,
    20000
  );
}

/** Waits for a run's summary; answers the password dialog with `password` */
async function waitRun(password, timeout = 420000) {
  const end = Date.now() + timeout;
  let asked = 0;
  while (Date.now() < end) {
    const st = await page.evaluate(() => ({
      pw: !!document.querySelector('.dlg-backdrop input[type=password]'),
      done: !!document.querySelector('.ba-run .ba-run-buttons'),
    }));
    if (st.done) return asked;
    if (st.pw) {
      asked++;
      await setValue('.dlg-backdrop input[type=password]', password);
      await dlgButton('Unlock');
    }
    await sleep(300);
  }
  return -1;
}
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ba-run .ba-row')].map((r) => ({
      name: r.querySelector('.ba-row-name')?.textContent,
      status: [...r.classList].find((c) => c.startsWith('is-'))?.slice(3),
      detail: r.querySelector('.ba-row-detail')?.textContent ?? '',
    }))
  );
const facts = async (file) => {
  const bytes = readFileSync(file);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return {
    bytes,
    size: bytes.length,
    pages: doc.getPageCount(),
    rotations: doc.getPages().map((p) => p.getRotation().angle),
    // Pictures on each page (a text watermark is one: BentoPDF's draws
    // the words into a picture)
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
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
  };
};

/* 1. Make an action ------------------------------------------------------- */

await until(() =>
  [...document.querySelectorAll('#tabs .tab')].some((t) =>
    /redact/.test(t.textContent)
  )
);
await sleep(1500);
check(await openBatch(), 'Batch actions opens, in its own tab');
check(
  (await actionNames()).length >= 6 &&
    (await actionNames()).includes('Prepare for distribution'),
  'the built-in actions are listed',
  (await actionNames()).join(', ')
);

await click('.ba-new');
check(
  await until(() => !!document.querySelector('.ba-editor .ba-name-input')),
  'New action opens the editor'
);
await setValue('.ba-name-input', 'Bench clean-up');
async function addStep(id) {
  await click('.ba-add-step');
  await until(() => !!document.querySelector('.dlg-backdrop .ba-pick'));
  await click(`.dlg-backdrop .ba-pick[data-step="${id}"]`);
  return until(
    () =>
      !document.querySelector('.dlg-backdrop') &&
      document.querySelectorAll('.ba-editor .ba-step').length
  );
}
await addStep('remove-metadata');
await addStep('add-watermark');
check(
  await setValue('.ba-editor [id^="tp-add-watermark-text-"]', 'BENCH DRAFT'),
  "the watermark step's own options are in the editor"
);
// Compress, with the keyboard only: Add a step, type, Tab, Enter
await page.focus('.ba-add-step');
await page.keyboard.press('Enter');
await until(() =>
  document.activeElement?.matches('.dlg-backdrop input[type=search]')
);
await page.keyboard.type('compress');
await sleep(300);
await page.keyboard.press('Tab');
const focused = await page.evaluate(
  () => document.activeElement?.dataset?.step ?? ''
);
await page.keyboard.press('Enter');
await sleep(500);
const stepNames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ba-editor .ba-step .ba-step-name')].map(
      (e) => e.textContent
    )
  );
check(
  focused === 'compress-pdf' && (await stepNames()).length === 3,
  'the keyboard finds and adds Compress',
  `${focused}: ${(await stepNames()).join(', ')}`
);
// Reorder and remove: Rotate added, moved up past Compress, then removed;
// an instruction added, then removed
await addStep('rotate-pdf');
await click('.ba-editor [aria-label="Move up: step 4"]');
await sleep(200);
const moved = await stepNames();
await click('.ba-editor [aria-label="Remove step 3"]');
await sleep(200);
await clickText('.ba-editor button', 'Add an instruction');
await sleep(200);
const withNote = await stepNames();
await click('.ba-editor [aria-label="Remove step 4"]');
await sleep(200);
const trimmed = await stepNames();
check(
  moved.length === 4 &&
    /Rotate/.test(moved[2]) &&
    /Compress/.test(moved[3]) &&
    withNote.length === 4 &&
    trimmed.length === 3 &&
    /Compress/.test(trimmed[2]),
  'steps move up and are removed; an instruction is added and removed',
  `${moved.join(', ')} | ${withNote.join(', ')} | ${trimmed.join(', ')}`
);
// Save to: a folder chosen when it starts, "_bench" after the names
await page.evaluate(() =>
  document.querySelector('.ba-editor input[type=radio][value="ask"]')?.click()
);
await page.evaluate(() => {
  const label = [...document.querySelectorAll('.ba-editor label')].find(
    (l) => l.textContent === 'Add after the name'
  );
  const i = label && document.getElementById(label.htmlFor);
  i.value = '_bench';
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
check(
  /Report_bench\.pdf/.test(
    await page.evaluate(
      () => document.querySelector('.ba-example')?.textContent
    )
  ),
  'the example name follows'
);
await click('.ba-save');
check(
  await until(
    () =>
      !document.querySelector('.ba-editor') &&
      !!document.querySelector('.ba-overview')
  ),
  'Save action saves it'
);
let saved = (await stored())?.actions?.find((a) => a.name === 'Bench clean-up');
check(
  saved?.steps?.length === 3 &&
    saved.steps[1].values.text === 'BENCH DRAFT' &&
    saved.output.saveTo === 'ask' &&
    saved.output.suffix === '_bench',
  'it is stored with its steps and options',
  JSON.stringify(saved?.steps?.map((s) => s.tool))
);

/* 2. Restart: still there ------------------------------------------------ */

await app.close({ keepProfile: true });
app = await launch({ profile, env, args: [redact] });
page = app.page;
await until(() =>
  [...document.querySelectorAll('#tabs .tab')].some((t) =>
    /redact/.test(t.textContent)
  )
);
await sleep(1500);
check(await openBatch(), 'Batch actions opens after a restart');
check(
  (await actionNames()).includes('Bench clean-up'),
  'the action is still there after a restart'
);
// (picked last: picked again)
check(
  await page.evaluate(
    () =>
      document.querySelector('.ba-action[aria-pressed="true"] .ba-action-name')
        ?.textContent === 'Bench clean-up'
  ),
  'and picked, as it was last'
);

/* 3. Run it on five files ------------------------------------------------- */

await clickText('.ba-left button', 'Add files…');
check(
  await until(
    () => document.querySelectorAll('.ba-files .tp-file').length === 5
  ),
  'Add files… lists the five files'
);
const t0 = Date.now();
await click('.ba-start');
const asked = await waitRun('secret');
const secs = Math.round((Date.now() - t0) / 1000);
check(
  asked === 1,
  'the locked file’s password is asked once',
  `asked ${asked}, ${secs} s`
);
const first = await rows();
const status = Object.fromEntries(first.map((r) => [r.name, r.status]));
check(
  status['heavy.pdf'] === 'done' &&
    status['long.pdf'] === 'done' &&
    status['turned.pdf'] === 'done' &&
    status['locked.pdf'] === 'done',
  'the good files and the unlocked one are done',
  JSON.stringify(first)
);
check(
  status['broken.pdf'] === 'failed' &&
    /damaged|isn.t a PDF/.test(
      first.find((r) => r.name === 'broken.pdf')?.detail
    ),
  'the damaged file fails with a reason, and the rest go on',
  first.find((r) => r.name === 'broken.pdf')?.detail
);
check(
  /1 failed|failed/.test(
    await page.evaluate(
      () => document.querySelector('.ba-run')?.innerText ?? ''
    )
  ),
  'the summary says what failed'
);
check(
  /without its password/.test(
    first.find((r) => r.name === 'locked.pdf')?.detail ?? ''
  ),
  'the unlocked file’s line says it was saved without its password',
  first.find((r) => r.name === 'locked.pdf')?.detail
);
const outs = readdirSync(OUT).sort();
check(
  [
    'heavy_bench.pdf',
    'locked_bench.pdf',
    'long_bench.pdf',
    'turned_bench.pdf',
  ].every((n) => outs.includes(n)) && !outs.some((n) => n.startsWith('broken')),
  'the files are saved in the folder chosen, "_bench" after their names',
  outs.join(', ')
);
const inputs = Object.fromEntries(
  await Promise.all([heavy, long, turned].map(async (f) => [f, await facts(f)]))
);
for (const [src, name] of [
  [heavy, 'heavy_bench.pdf'],
  [long, 'long_bench.pdf'],
  [turned, 'turned_bench.pdf'],
  [locked, 'locked_bench.pdf'],
]) {
  const file = join(OUT, name);
  if (!existsSync(file)) {
    check(false, `${name} is there`);
    continue;
  }
  let f;
  try {
    f = await facts(file);
  } catch (e) {
    check(false, `${name} opens without a password`, e.message);
    continue;
  }
  const before = inputs[src];
  check(
    f.pages === (before?.pages ?? lockedPages),
    `${name}: every page is there`,
    `${f.pages}`
  );
  check(
    !f.title.includes('Bench') && !f.author.includes('Bench'),
    `${name}: no title or author`,
    `${f.title} / ${f.author}`
  );
  const was = before?.images ?? f.images.map(() => 0);
  check(
    f.images[0] > was[0] && f.images.at(-1) > was.at(-1),
    `${name}: the watermark is on the pages`,
    `pictures ${JSON.stringify(was.slice(0, 3))} -> ${JSON.stringify(f.images.slice(0, 3))}`
  );
}
const turnedOut = await facts(join(OUT, 'turned_bench.pdf')).catch(() => null);
check(
  JSON.stringify(turnedOut?.rotations) ===
    JSON.stringify(inputs[turned].rotations),
  'a turned page stays turned',
  JSON.stringify(turnedOut?.rotations)
);
const heavyOut = statSync(join(OUT, 'heavy_bench.pdf'), {
  throwIfNoEntry: false,
});
check(
  !!heavyOut && heavyOut.size < inputs[heavy].size * 0.8,
  'the heavy file is compressed',
  `${inputs[heavy].size} -> ${heavyOut?.size}`
);
check(
  /Show in folder|Run again/.test(
    await page.evaluate(
      () => document.querySelector('.ba-run-buttons')?.innerText ?? ''
    )
  ),
  'the summary offers Run again'
);

/* 4. Stop midway --------------------------------------------------------- */

const firstHeavy = statSync(join(OUT, 'heavy_bench.pdf'));
await click('.ba-start');
// (the new run's list, not the last one's)
await until(
  () => !!document.querySelector('.ba-run .ba-row.is-running'),
  null,
  60000
);
await until(
  () => !!document.querySelector('.ba-run .ba-row.is-done'),
  null,
  300000
);
await click('.ba-stop');
const askedAgain = await waitRun('secret', 120000);
const stoppedRows = await rows();
check(
  askedAgain === 0 && stoppedRows.some((r) => r.status === 'stopped'),
  'Stop stops the run: files not reached are "Not processed"',
  JSON.stringify(stoppedRows.map((r) => r.status))
);
check(
  (await toasts()).some((t) => /Stopped/.test(t)) ||
    /Stopped/.test(
      await page.evaluate(
        () => document.querySelector('.ba-run')?.innerText ?? ''
      )
    ),
  'and says it stopped'
);
const after = statSync(join(OUT, 'heavy_bench.pdf'));
check(
  after.mtimeMs === firstHeavy.mtimeMs &&
    existsSync(join(OUT, 'heavy_bench (2).pdf')),
  'the first run’s file isn’t replaced: the new one has a number',
  readdirSync(OUT).join(', ')
);
check(
  await page.evaluate(() => !document.querySelector('.ba-start').disabled),
  'Start can be pressed again'
);

/* 5. Export, delete, import ---------------------------------------------- */

const more = (name) => click(`.ba-action-more[aria-label="More for ${name}"]`);
const DOWNLOADS = join(app.userData, 'downloads');
await clickText('.ba-run-buttons button', 'Done');
await more('Bench clean-up');
await sleep(300);
await clickText('.menu-item', 'Export…');
// (the harness's download handling names downloads by an id, not the
// name given: the file is found by what's in it)
let exported = '';
let exportedJson = null;
for (let i = 0; i < 100 && !exported; i++) {
  await sleep(200);
  for (const dir of [SAVES, DOWNLOADS])
    for (const n of existsSync(dir) ? readdirSync(dir) : []) {
      try {
        const data = JSON.parse(readFileSync(join(dir, n), 'utf8'));
        if (data?.format !== 'paperwing-batch-action') continue;
        exported = join(work, 'exported.pwaction');
        copyFileSync(join(dir, n), exported);
        exportedJson = data;
      } catch {
        /* still being written, or another file */
      }
    }
}
check(
  exportedJson?.format === 'paperwing-batch-action' &&
    exportedJson.action?.steps?.length === 3 &&
    !JSON.stringify(exportedJson).includes(OUT.replaceAll('\\', '\\\\')),
  'Export… saves the action as a file (no folders in it)',
  exported
);
await more('Bench clean-up');
await sleep(300);
await clickText('.menu-item', 'Delete');
await until(() => !!document.querySelector('.dlg-backdrop'));
await dlgButton('Delete');
await sleep(500);
check(
  !(await actionNames()).includes('Bench clean-up') &&
    !(await stored())?.actions?.some((a) => a.name === 'Bench clean-up'),
  'Delete deletes it'
);
const importInput = await page.$(
  '.ba-left input[type=file][accept*=".pwaction"]'
);
if (exported) await importInput.uploadFile(exported);
check(
  await until(() =>
    [...document.querySelectorAll('.ba-action .ba-action-name')].some(
      (e) => e.textContent === 'Bench clean-up'
    )
  ),
  'Import… brings it back'
);
saved = (await stored())?.actions?.find((a) => a.name === 'Bench clean-up');
check(
  saved?.steps?.[1]?.values?.text === 'BENCH DRAFT' &&
    saved.output.suffix === '_bench',
  'with its options'
);
const newer = join(work, 'newer.pwaction');
writeFileSync(
  newer,
  JSON.stringify({
    format: 'paperwing-batch-action',
    version: 99,
    action: { name: 'X' },
  })
);
await importInput.uploadFile(newer);
await until(() => !!document.querySelector('.dlg-backdrop'));
check(
  /newer version/.test(await dlgText()),
  'a file from a newer version is refused, saying why',
  (await dlgText()).replace(/\s+/g, ' ')
);
await dlgButton('OK');
const junk = join(work, 'junk.pwaction');
writeFileSync(junk, 'not an action at all');
await importInput.uploadFile(junk);
await until(() => !!document.querySelector('.dlg-backdrop'));
check(
  /Couldn.t import/.test(await dlgText()),
  'and so is a file that isn’t an action'
);
await dlgButton('OK');

/* 6. The Workflow Builder's own steps, results in tabs -------------------- */

await click('.ba-clear');
const nodes = join(work, 'nodes.pwaction');
writeFileSync(
  nodes,
  JSON.stringify({
    format: 'paperwing-batch-action',
    version: 1,
    action: {
      name: 'Bench crop and redact',
      sources: { open: true, ask: false },
      steps: [
        {
          type: 'tool',
          tool: 'crop-margins',
          values: { top: 36, bottom: 36, left: 36, right: 36 },
        },
        {
          type: 'tool',
          tool: 'redact-text',
          values: { redactMode: 'text', text: 'SECRET-123' },
        },
      ],
      output: { saveTo: 'tabs' },
    },
  })
);
await importInput.uploadFile(nodes);
check(
  await until(() =>
    [...document.querySelectorAll('.ba-files .tp-file-name')].some(
      (e) => e.textContent === 'redact.pdf'
    )
  ),
  'an action of documents open in Paperwing lists the open one'
);
const tabsBefore = await page.evaluate(
  () => document.querySelectorAll('#tabs .tab').length
);
await click('.ba-start');
await waitRun('', 300000);
const nodeRows = await rows();
check(
  nodeRows[0]?.status === 'done',
  'Crop margins and Redact run',
  JSON.stringify(nodeRows)
);
check(
  await until(
    (n) => document.querySelectorAll('#tabs .tab').length > n,
    tabsBefore,
    20000
  ),
  'the result opens in a tab'
);
await sleep(2500);
const resultB64 = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  for (let i = 0; i < 40 && !v.pageInfo(v.current)?.total; i++)
    await new Promise((r) => setTimeout(r, 250));
  const bytes = new Uint8Array(await v.exportBytes(v.current));
  let s = '';
  for (let k = 0; k < bytes.length; k += 0x8000)
    s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(s);
});
const result = Buffer.from(resultB64, 'base64');
const resultText = await pdfText(result).catch(() => []);
check(
  resultText.length === 2 &&
    !resultText.join(' ').includes('SECRET-123') &&
    resultText.join(' ').includes('Visible words'),
  'the redacted words are gone, the rest stay',
  resultText.join(' | ').slice(0, 160)
);
const crop = await PDFDocument.load(result)
  .then((d) => d.getPage(0).getCropBox())
  .catch(() => null);
check(
  !!crop && Math.round(crop.width) === 540 && Math.round(crop.height) === 720,
  'the margins are cropped',
  JSON.stringify(crop)
);

/* 7. A built-in action, saved beside the open document -------------------- */

await openBatch();
await click('.ba-clear');
await click('.ba-action[data-action="builtin:prepare-for-distribution"]');
await sleep(500);
// (only the document from disk: the result tab isn't saved anywhere yet)
await clickText('.ba-left button', 'Add open files');
await page.evaluate(() => {
  for (const b of document.querySelectorAll('.ba-files .tp-file'))
    if (b.querySelector('.tp-file-name')?.textContent !== 'redact.pdf')
      b.querySelector('.tp-file-btn')?.click();
});
await sleep(300);
check(
  (await page.evaluate(() =>
    [...document.querySelectorAll('.ba-files .tp-file-name')]
      .map((e) => e.textContent)
      .join()
  )) === 'redact.pdf',
  'Add open files adds the open documents'
);
await click('.ba-start');
await waitRun('', 300000);
const dist = join(OPEN, 'redact_distributed.pdf');
check(
  existsSync(dist),
  'Prepare for distribution runs; saved beside the original',
  readdirSync(OPEN).join(', ')
);
if (existsSync(dist)) {
  const f = await facts(dist);
  check(
    f.pages === 2 && !f.title.includes('Bench'),
    'its file has every page and no title'
  );
}
check(
  readFileSync(redact).length > 0 && existsSync(redact),
  'the original is left as it was'
);

/* 7b. Replacing the originals; one ZIP ----------------------------------- */

// The app asks Replace? itself (its own dialog, answered "Replace" here);
// a locked original is never replaced by an open copy; a made file never
// takes the name of another file of the run (Report.txt -> Report.pdf)
const REPL = join(work, 'replace');
mkdirSync(REPL, { recursive: true });
const plain = join(REPL, 'plain.pdf');
writeFileSync(plain, await textPdf(2, () => 'Plain words'));
const lk = join(REPL, 'lk.pdf');
copyFileSync(locked, lk);
const report = join(REPL, 'Report.pdf');
writeFileSync(report, await textPdf(1, () => 'Report as PDF'));
const reportTxt = join(REPL, 'Report.txt');
writeFileSync(reportTxt, 'Report as text\n');
const lkBytes = readFileSync(lk);
const plainBefore = readFileSync(plain);
await app.close({ keepProfile: true });
app = await launch({
  profile,
  env: {
    ...env,
    PAPERWING_TEST_BATCH_FILES: [plain, lk, report, reportTxt].join('|'),
    PAPERWING_TEST_BATCH_REPLACE: 'yes',
  },
  args: [redact],
});
page = app.page;
await until(() =>
  [...document.querySelectorAll('#tabs .tab')].some((t) =>
    /redact/.test(t.textContent)
  )
);
await sleep(1500);
// A copy made of a one-step built-in action of 2.2.0's test builds (gone
// now), and that built-in picked last: the copy stays, the list opens on
// another (stored before Batch actions opens in this run of the app)
await page.evaluate(() => {
  const store = JSON.parse(
    localStorage.getItem('paperwing:batch-actions') ||
      '{"version":1,"actions":[]}'
  );
  store.actions.push({
    id: 'oldcopy1',
    name: 'Copy of Reduce file size',
    description:
      'Make the files smaller (medium compression: they look as they did).',
    sources: { open: false, ask: true, files: [], folders: [] },
    steps: [
      {
        id: 'oldstep1',
        type: 'tool',
        tool: 'compress-pdf',
        values: {},
        prompt: false,
      },
    ],
    output: {
      saveTo: 'same',
      folder: '',
      prefix: '',
      suffix: '_compressed',
      overwrite: false,
      zip: false,
    },
    created: 1,
    modified: 1,
  });
  localStorage.setItem('paperwing:batch-actions', JSON.stringify(store));
  localStorage.setItem(
    'paperwing:batch-actions:last',
    'builtin:reduce-file-size'
  );
});
check(await openBatch(), 'Batch actions opens again');
const gone = await page.evaluate(() => {
  const mine = document.querySelector('.ba-group[aria-label="My actions"]');
  const built = document.querySelector(
    '.ba-group[aria-label="Built-in actions"]'
  );
  const names = (g) =>
    [...(g?.querySelectorAll('.ba-action-name') ?? [])].map(
      (e) => e.textContent
    );
  const picked = document.querySelector('.ba-action[aria-pressed="true"]');
  const ok =
    names(mine).includes('Copy of Reduce file size') &&
    !names(built).includes('Reduce file size') &&
    !!picked;
  return (
    ok ||
    JSON.stringify({
      mine: names(mine),
      built: names(built),
      picked: picked?.textContent,
    })
  );
});
check(
  gone === true,
  'a copy of a built-in that’s gone stays in My actions; the list opens on another',
  String(gone)
);
const replaceAction = join(work, 'replace.pwaction');
writeFileSync(
  replaceAction,
  JSON.stringify({
    format: 'paperwing-batch-action',
    version: 1,
    action: {
      name: 'Bench replace',
      sources: { open: false, ask: true },
      steps: [{ type: 'tool', tool: 'remove-metadata', values: {} }],
      output: {
        saveTo: 'same',
        folder: '',
        prefix: '',
        suffix: '',
        overwrite: true,
        zip: false,
      },
    },
  })
);
await (
  await page.$('.ba-left input[type=file][accept*=".pwaction"]')
).uploadFile(replaceAction);
await until(() =>
  [...document.querySelectorAll('.ba-action .ba-action-name')].some(
    (e) => e.textContent === 'Bench replace'
  )
);
await click('.ba-clear');
await clickText('.ba-left button', 'Add files…');
await until(() => document.querySelectorAll('.ba-files .tp-file').length === 4);
await click('.ba-start');
const replaceAsked = await waitRun('secret', 300000);
const replRows = await rows();
check(
  replaceAsked === 1 &&
    replRows.filter((r) => r.status === 'done').length === 4,
  'the replace run runs every file (no question in the page)',
  JSON.stringify(replRows)
);
const replFiles = readdirSync(REPL).sort();
const plainAfter = await facts(plain).catch(() => null);
check(
  !!plainAfter &&
    !plainAfter.title.includes('Bench') &&
    !readFileSync(plain).equals(plainBefore) &&
    !replFiles.includes('plain (2).pdf'),
  'an original is replaced when the app’s own Replace? says so',
  replFiles.join(', ')
);
check(
  readFileSync(lk).equals(lkBytes) && replFiles.includes('lk (2).pdf'),
  'a locked original isn’t replaced by a copy without its password: it gets a number',
  replFiles.join(', ')
);
check(
  /without its password/.test(
    replRows.find((r) => r.name === 'lk.pdf')?.detail ?? ''
  ),
  'and its line says it was saved without its password',
  replRows.find((r) => r.name === 'lk.pdf')?.detail
);
const reportAfter = await pdfText(readFileSync(report)).catch(() => []);
const report2 = existsSync(join(REPL, 'Report (2).pdf'))
  ? await pdfText(readFileSync(join(REPL, 'Report (2).pdf'))).catch(() => [])
  : [];
check(
  reportAfter.join(' ').includes('Report as PDF') &&
    report2.join(' ').includes('Report as text'),
  'Report.txt made a PDF doesn’t replace the run’s Report.pdf',
  `${replFiles.join(', ')} | ${reportAfter.join(' ').slice(0, 40)} | ${report2.join(' ').slice(0, 40)}`
);
check(
  /without its password/.test(
    await page.evaluate(
      () => document.querySelector('.ba-run')?.innerText ?? ''
    )
  ),
  'the run says a file was saved without its password'
);

// One ZIP, written as the files come, in the folder chosen
await clickText('.ba-run-buttons button', 'Done');
const zipAction = join(work, 'zip.pwaction');
writeFileSync(
  zipAction,
  JSON.stringify({
    format: 'paperwing-batch-action',
    version: 1,
    action: {
      name: 'Bench zip',
      sources: { open: false, ask: true },
      steps: [{ type: 'tool', tool: 'remove-metadata', values: {} }],
      output: {
        saveTo: 'ask',
        folder: '',
        prefix: '',
        suffix: '_z',
        overwrite: false,
        zip: true,
      },
    },
  })
);
await (
  await page.$('.ba-left input[type=file][accept*=".pwaction"]')
).uploadFile(zipAction);
await until(() =>
  [...document.querySelectorAll('.ba-action .ba-action-name')].some(
    (e) => e.textContent === 'Bench zip'
  )
);
await click('.ba-clear');
await clickText('.ba-left button', 'Add files…');
await until(() => document.querySelectorAll('.ba-files .tp-file').length === 4);
await click('.ba-start');
await waitRun('secret', 300000);
const zipFile = join(OUT, 'Bench zip.zip');
const zipBytes = existsSync(zipFile) ? readFileSync(zipFile) : Buffer.alloc(0);
const zipNames = [
  'plain_z.pdf',
  'lk_z.pdf',
  'Report_z.pdf',
  'Report_z (2).pdf',
];
check(
  zipBytes.subarray(0, 2).toString() === 'PK' &&
    zipNames.every((n) => zipBytes.includes(Buffer.from(n))),
  'Save as one ZIP: one file with every file in it',
  `${readdirSync(OUT).join(', ')} (${zipBytes.length} bytes)`
);
check(
  !readdirSync(OUT).some((n) => n.endsWith('.part')),
  'and nothing half-written is left'
);
await clickText('.ba-run-buttons button', 'Done');

/* 8. Dark theme, a small window, no other app's name ---------------------- */

await clickText('.ba-run-buttons button', 'Done');
await page.evaluate(async () => {
  localStorage.setItem('paperwing:theme', 'dark');
  window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  await window.paperwing?.setTheme('dark');
});
await sleep(600);
const dark = await page.evaluate(() => {
  const lum = (c) => {
    const [r, g, b] = c
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number);
    const f = (v) =>
      (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (e) => {
    for (; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
    }
    return 'rgb(255, 255, 255)';
  };
  const ratio = (e) => {
    const [a, b] = [lum(getComputedStyle(e).color), lum(bgOf(e))].sort(
      (x, y) => y - x
    );
    return (a + 0.05) / (b + 0.05);
  };
  const pick = (sel) =>
    [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
  return ['.ba-action-name', '.ba-overview h2', '.ba-step-name', '.ba-step-sum']
    .map((s) => [s, pick(s)])
    .map(([s, e]) => [s, e ? Math.round(ratio(e) * 10) / 10 : 0]);
});
check(
  dark.every(([s, r]) => r >= (s === '.ba-step-sum' ? 3 : 4.5)),
  'dark theme: the words are readable',
  JSON.stringify(dark)
);
const cdp = await page.target().createCDPSession();
await cdp.send('Emulation.setDeviceMetricsOverride', {
  width: 360,
  height: 280,
  deviceScaleFactor: 1,
  mobile: false,
});
await sleep(800);
const small = await page.evaluate(() => {
  const v = document.querySelector('.ba-view');
  return v ? { sw: v.scrollWidth, cw: v.clientWidth } : null;
});
check(
  !!small && small.sw <= small.cw + 1,
  'a 360×280 window: the action fits its width',
  JSON.stringify(small)
);
await cdp.send('Emulation.clearDeviceMetricsOverride');
await page.evaluate(async () => {
  localStorage.setItem('paperwing:theme', 'light');
  window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  await window.paperwing?.setTheme('light');
});
const words = await page.evaluate(
  () =>
    `${document.querySelector('#left-panel')?.innerText} ${document.querySelector('.ba-area')?.innerText}`
);
check(!/bento/i.test(words), 'no other app’s name in the tool');

await app.close();
// (kept when a check failed, to look at what it made)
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
