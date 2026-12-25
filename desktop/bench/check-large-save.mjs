/**
 * What's done with a PDF of more than 64 MB, which goes to and from the page
 * in pieces (desktop/pieces.cjs), as with a small one:
 *  - Save As cancelled, a read-only file, a file another app has open
 *    (Windows): it says so, the changes stay, nothing is left behind
 *  - Save pressed twice; a change made while it's being saved stays unsaved
 *  - another app changes the file: Reload shows that, and it isn't saved over
 *  - Share: the file itself, or a copy with the changes
 *  - Print ▸ Save as PDF; a document opened while the app runs; one over
 *    2 GB is refused
 *  - closed while it's being saved: the old file or the new one, whole
 *  - the next start opens it, and leaves nothing behind
 *   node bench/check-large-save.mjs [MB]
 */
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep, tidy } from './harness.mjs';
import { makeLargePdf } from './large-pdf.mjs';

const MB = Number(process.argv[2]) || 80;
const root = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'large-save-')
);
const [docs, out, profile] = ['docs', 'out', 'profile'].map((d) => {
  mkdirSync(join(root, d));
  return join(root, d);
});
const doc = join(docs, 'Report.pdf');
const locked = join(docs, 'Read only.pdf');
const other = join(docs, 'Other.pdf');
const win = process.platform === 'win32';

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  return ok;
};
const until = async (fn, timeout = 30000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await Promise.resolve()
      .then(fn)
      .catch(() => null);
    if (v) return v;
    await sleep(100);
  }
  return v;
};
/** Its size, if both its ends are there (0: cut short) */
function whole(path) {
  if (!existsSync(path)) return 0;
  const { size } = statSync(path);
  const fd = openSync(path, 'r');
  const start = Buffer.alloc(8);
  const end = Buffer.alloc(64);
  readSync(fd, start, 0, 8, 0);
  readSync(fd, end, 0, 64, Math.max(0, size - 64));
  closeSync(fd);
  return start.includes('%PDF-') && end.includes('%%EOF') ? size : 0;
}
/** How many highlights the file has (as the app writes them) */
const marksIn = (path) =>
  readFileSync(path).toString('latin1').split('/Subtype /Highlight').length -
  1 +
  (readFileSync(path).toString('latin1').split('/Subtype/Highlight').length -
    1);
const strays = () =>
  [...readdirSync(docs), ...readdirSync(out)].filter((f) =>
    /\.tmp$|\.part$/.test(f)
  );

makeLargePdf(doc, MB, 'First');
makeLargePdf(other, MB, 'Second');
copyFileSync(doc, locked);
chmodSync(locked, 0o444);
const size = statSync(doc).size;

const env = { PAPERWING_TEST_SAVE_DIR: out, PAPERWING_SHARE_DRY_RUN: '1' };
let app = await launch({ profile, args: [doc], env });
let { page } = app;
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const keys = async (key, { shift = false, times = 1 } = {}) => {
  await page.keyboard.down(mod);
  if (shift) await page.keyboard.down('Shift');
  for (let k = 0; k < times; k++) await page.keyboard.press(key);
  if (shift) await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
};
const opened = (pages = MB) =>
  until(
    () =>
      page.evaluate(
        (pages) =>
          window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
            ?.total === pages && !document.querySelector('.is-loading'),
        pages
      ),
    60000
  );
const highlight = (y) =>
  page.evaluate(async (y) => {
    const v = window.__acro.viewer;
    const rect = { origin: { x: 72, y }, size: { width: 200, height: 24 } };
    v.cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .createAnnotation(0, {
        type: 9,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect,
        segmentRects: [rect],
        color: '#FFD84D',
      });
    await new Promise((r) => setTimeout(r, 500));
  }, y);
const dirty = () =>
  page.evaluate(
    () => !!document.querySelector('#tabs .tab.is-active.is-dirty')
  );
const watchToasts = () =>
  page.evaluate(() => {
    window.__said = [];
    new MutationObserver((ms) => {
      for (const m of ms)
        for (const n of m.addedNodes)
          if (n.classList?.contains('toast')) {
            window.__said.push(n.textContent);
            // (it says "Saving…" while it still looks the file through, too)
            window.__writing =
              /^Saving/.test(n.textContent) &&
              !n.classList.contains('is-working');
          }
    }).observe(document.body, { subtree: true, childList: true });
  });
/** What it said since last asked, once something matches */
const said = async (what, timeout = 120000) => {
  await until(
    () =>
      page.evaluate(
        (s) => window.__said.some((t) => new RegExp(s).test(t)),
        what.source
      ),
    timeout
  );
  return page.evaluate(() => window.__said.splice(0).join(' | '));
};
const clickOn = (selector, text) =>
  until(() =>
    page.evaluate(
      (selector, text) => {
        const b = [...document.querySelectorAll(selector)].find(
          (b) =>
            b.getClientRects().length &&
            !b.disabled &&
            (!text || b.textContent.trim().startsWith(text))
        );
        b?.click();
        return !!b;
      },
      selector,
      text
    )
  );

try {
  check(await opened(), `a ${(size / 2 ** 20).toFixed(0)} MB PDF opens`);
  await sleep(1500);
  await watchToasts();

  /* Save As cancelled */
  await highlight(72);
  writeFileSync(join(out, '.cancel-next-save'), '');
  await keys('s', { shift: true });
  await until(() => !existsSync(join(out, '.cancel-next-save')));
  await sleep(1000);
  check(await dirty(), 'Save As cancelled: the change is still unsaved');
  check(!existsSync(join(out, 'Report.pdf')), 'and nothing was saved');

  /* Save, twice in a row */
  await keys('s', { times: 2 });
  let text = await said(/Saved Report/, 120000);
  await sleep(2500);
  text += await page.evaluate(() => window.__said.splice(0).join(' | '));
  check(
    text.split('Saved Report').length === 2 && !/Couldn/.test(text),
    'Save pressed twice saves it once',
    text
  );
  check(whole(doc) > size && marksIn(doc) === 1, 'whole, with its highlight');
  check(!strays().length, 'nothing is left beside it', strays().join());
  check(
    await page.evaluate(() => !document.querySelector('#disk-bar')),
    "its own save isn't taken for another app's"
  );

  /* A change made while it's being saved: once the file is being written, a
     new one isn't in it (before that, it's saved with the rest) */
  await highlight(112);
  await page.evaluate(() => (window.__writing = false));
  await keys('s');
  await until(() => page.evaluate(() => window.__writing));
  await highlight(152);
  await said(/Saved Report/);
  await sleep(500);
  check(
    (await dirty()) && marksIn(doc) === 2,
    "a change made while it's saved stays unsaved",
    `${marksIn(doc)} highlights in the file`
  );
  await keys('s');
  await said(/Saved Report/);
  check(
    !(await dirty()) && marksIn(doc) === 3,
    'and is saved next',
    `${marksIn(doc)} highlights`
  );

  /* Another app has it open (Windows doesn't let it be replaced then) */
  if (win) {
    const ps = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$f = [System.IO.File]::Open('${doc}', 'Open', 'Read', 'ReadWrite'); [Console]::Out.WriteLine('held'); Start-Sleep 60`,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    );
    await new Promise((r) => ps.stdout.once('data', r));
    await highlight(192);
    await keys('s');
    text = await said(/Couldn/);
    check(
      /Couldn.t save.*using/i.test(text),
      'a file in use: it says so',
      text
    );
    check(await dirty(), 'the change stays');
    // (it goes just after it says so)
    await until(() => !strays().length, 5000);
    check(!strays().length, 'nothing is left beside it', strays().join());
    const gone = new Promise((r) => ps.once('exit', r));
    ps.kill();
    await gone;
    await keys('s');
    text = await said(/Saved Report|Couldn/);
    check(
      /Saved Report/.test(text) && marksIn(doc) === 4,
      'once it is let go, Save works',
      text
    );
  }

  /* Share: itself, then a copy with a change in it */
  const log = join(profile, 'share-log.jsonl');
  const shared = async () => {
    const before = existsSync(log) ? readFileSync(log, 'utf8').length : 0;
    await clickOn('#share-btn');
    await sleep(300);
    await clickOn('.menu .menu-item', 'Copy');
    await until(
      () => existsSync(log) && readFileSync(log, 'utf8').length > before
    );
    return existsSync(log) ? readFileSync(log, 'utf8').slice(before) : '';
  };
  let line = await shared();
  check(
    line.includes('docs') && line.includes('Report.pdf'),
    'Share, unchanged: the file itself',
    line.trim().slice(0, 160)
  );
  await highlight(232);
  line = await shared();
  const copy = (/"([^"]*Report\.pdf)"/.exec(line)?.[1] ?? '').replace(
    /\\\\/g,
    '\\'
  );
  check(
    !!copy && !copy.includes('docs') && whole(copy) > size,
    'Share, changed: a whole copy',
    line.trim().slice(0, 160)
  );
  check(
    !!copy && existsSync(copy) && marksIn(copy) === marksIn(doc) + 1,
    'with the change in it'
  );
  await keys('s');
  await said(/Saved Report/);

  /* Another app changes the file */
  await sleep(1500);
  copyFileSync(other, doc);
  check(
    await until(
      () => page.evaluate(() => !!document.querySelector('#disk-bar')),
      20000
    ),
    'another app changes the file: it says so'
  );
  await clickOn('#disk-bar .db-reload');
  await said(/Loaded the latest/);
  check(!(await dirty()), 'Reload shows the new one, nothing unsaved');
  await highlight(72);
  await keys('s');
  text = await said(/Saved Report|Couldn/);
  check(
    readFileSync(doc).includes('(Second)') && marksIn(doc) === 1,
    "what's saved then is the new one with the change",
    text
  );

  /* Print, Save as PDF */
  await keys('p');
  await until(
    () =>
      page.evaluate(
        () =>
          !!document.querySelector(
            '.dlg-print, .pd-dialog, [class*="print"][role="dialog"]'
          )
      ),
    20000
  );
  check(await clickOn('button', 'Save as PDF'), 'Print offers Save as PDF');
  const printed = await until(
    () =>
      readdirSync(out).find((f) => f.endsWith('.pdf') && whole(join(out, f))),
    120000
  );
  check(!!printed, 'Print ▸ Save as PDF writes the whole file', printed ?? '');
  await sleep(1000);
  await page.keyboard.press('Escape');
  for (const f of readdirSync(out)) rmSync(join(out, f), { force: true });

  /* More than 2 GB: it says so at once, with nothing read */
  const huge = join(docs, 'Huge.pdf');
  writeFileSync(huge, '%PDF-1.7\n');
  truncateSync(huge, 2300 * 2 ** 20);
  await page.evaluate(() => void window.__said.splice(0));
  await app.openFile(huge);
  text = await said(/Huge/, 10000);
  check(/larger than 2 GB/.test(text), 'a PDF over 2 GB: it says so', text);
  check(
    await page.evaluate(
      () =>
        ![...document.querySelectorAll('#tabs .tab')].some((t) =>
          t.textContent.includes('Huge')
        )
    ),
    'and what was open stays as it was'
  );
  rmSync(huge, { force: true });

  /* A read-only file, opened while the app runs */
  await app.openFile(locked);
  check(
    await until(() =>
      page.evaluate(() =>
        document
          .querySelector('#tabs .tab.is-active')
          ?.textContent.includes('Read only')
      )
    ),
    'a second large PDF opens while the app runs'
  );
  await opened();
  await sleep(1000);
  await page.evaluate(() => void window.__said.splice(0));
  await highlight(72);
  await keys('s');
  text = await said(/Couldn/);
  check(/read-only/i.test(text), 'a read-only file: it says so', text);
  check(whole(locked) === size, 'and leaves the file as it was');
  check(await clickOn('.toast button', 'Save a copy'), 'it offers a copy');
  text = await said(/Saved Read only/);
  check(
    whole(join(out, 'Read only.pdf')) > size,
    'the copy is whole, with the change',
    text
  );

  /* The app goes away in the middle of a save */
  await highlight(112);
  await sleep(300);
  const target = join(out, 'Read only.pdf');
  const before = whole(target);
  await keys('s');
  await until(() =>
    page.evaluate(() => window.__said.some((t) => /^Saving/.test(t)))
  );
  app.child.kill('SIGKILL');
  await sleep(1500);
  check(
    whole(target) >= before,
    'the app is killed while saving: the file is still whole'
  );

  /* The next start */
  app = await launch({ profile, env });
  page = app.page;
  check(await opened(), 'the next start shows the document it had open');
  // (which tabs were open is written every so often: one opened just before
  // a crash may not be among them)
  await app.openFile(target);
  check(
    await until(() =>
      page.evaluate(() =>
        document
          .querySelector('#tabs .tab.is-active')
          ?.textContent.includes('Read only')
      )
    ),
    'and opens the one that was being saved'
  );
  check(await opened(), 'which is whole');
  check(
    !existsSync(join(profile, 'In transit')) ||
      !readdirSync(join(profile, 'In transit')).length,
    'nothing is left on its way'
  );
  check(
    !strays().length,
    'nor beside the document that was being saved',
    strays().join()
  );
} catch (err) {
  check(false, 'the bench ran', String(err?.stack ?? err).slice(0, 500));
} finally {
  await app.close();
  chmodSync(locked, 0o666);
  await tidy(root);
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
