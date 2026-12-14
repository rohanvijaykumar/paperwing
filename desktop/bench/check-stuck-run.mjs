/**
 * A native tool's run that never finishes (an office file LibreOffice stalls
 * on), in the real desktop app. The wait before the note is shortened for
 * the bench (localStorage paperwing:stall-ms).
 *   node bench/check-stuck-run.mjs [file.pub]
 * - Rotate PDF, its hidden page made to stall on its button: no note before
 *   the wait, "This is taking longer than usual." with Stop after it
 * - Stop: the tool is idle again at once, says "Stopped", no error, nothing
 *   written to the document (Undo stays off), the stuck page is replaced
 * - the next run of the same tool works (Rotated, Undo on)
 * - with a .pub file (PUB to PDF, which LibreOffice stalls on): the note
 *   shows, Stop ends it and the stuck page goes; a second run starts again
 * - Batch actions (with a .pub file): Convert to PDF on the .pub and a text
 *   file: the note shows on the stuck step, "Stop this step" fails that
 *   file only, and the run goes on to convert the text file
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const STALL_MS = 4000;
const FIXTURES = new URL('../../src/tests/fixtures/', import.meta.url);
const file = decodeURIComponent(new URL('rich.pdf', FIXTURES).pathname).replace(
  /^\/([A-Za-z]:)/,
  '$1'
);
const pub = process.argv[2];

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const until = async (page, fn, arg, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return true;
    await sleep(100);
  }
  return false;
};

// (Batch actions' files and folder, picked without the dialogs)
const work = mkdtempSync(join(process.env.TEMP || '.', 'pw-stuck-'));
const PICKED = join(work, 'in');
const OUT = join(work, 'out');
mkdirSync(PICKED);
mkdirSync(OUT);
const picks = [];
if (pub && existsSync(pub)) {
  picks.push(join(PICKED, 'a-stuck.pub'), join(PICKED, 'b-notes.txt'));
  copyFileSync(pub, picks[0]);
  writeFileSync(picks[1], 'Notes for the batch run.\nA second line.\n');
}
const app = await launch({
  env: picks.length
    ? {
        PAPERWING_TEST_BATCH_FILES: picks.join('|'),
        PAPERWING_TEST_FOLDER: OUT,
        PAPERWING_TEST_BATCH_REPLACE: 'no',
      }
    : {},
});
const { page } = app;
await page.evaluate(
  (ms) => localStorage.setItem('paperwing:stall-ms', String(ms)),
  STALL_MS
);
await app.openFile(file);
check(
  await until(page, () =>
    [...document.querySelectorAll('#tabs .tab')].some((t) =>
      /rich\.pdf/.test(t.textContent)
    )
  ),
  'rich.pdf opened'
);
await sleep(2500);

/** Opens a tool by name from the left panel's search */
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
  await sleep(2500);
  return ok;
}

/** The panel's state: busy, its words, the note */
const state = () =>
  page.evaluate(() => {
    const shown = (sel) =>
      [...document.querySelectorAll(`#left-panel ${sel}`)].find(
        (b) => b.getClientRects().length
      );
    const run = shown('.tp-run');
    const slow = shown('.tp-slow');
    return {
      busy: !!run?.classList.contains('is-busy'),
      label: run?.textContent.trim() ?? '',
      note: slow ? slow.textContent.trim() : null,
      undo: !document.getElementById('undo-btn')?.disabled,
    };
  });
const toasts = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())
  );
const clearToasts = () =>
  page.evaluate(() =>
    document.querySelectorAll('.toast').forEach((t) => t.remove())
  );
/** The tool's hidden pages (engine frames) */
const engineFrames = (id) =>
  page
    .frames()
    .filter(
      (f) => f.url().includes(`/${id}.html`) && /embed=engine/.test(f.url())
    );
const pressRun = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#left-panel .tp-run')]
      .find((b) => b.getClientRects().length)
      ?.click()
  );
const pressStop = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#left-panel .tp-slow-stop')]
      .find((b) => b.getClientRects().length)
      ?.click()
  );

// Rotate PDF, its page made to stall on the button
check(await openTool('Rotate PDF'), 'Rotate PDF opens');
check(
  engineFrames('rotate-pdf').length === 1,
  'its hidden page is loaded',
  `${engineFrames('rotate-pdf').length} frame(s)`
);
const stuckFrame = engineFrames('rotate-pdf')[0];
await stuckFrame.evaluate(() => {
  // The button shows the loader and never finishes (no CPU), as a
  // converter that stalls
  document.addEventListener(
    'click',
    (e) => {
      if (!e.target.closest?.('#process-btn')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      document.getElementById('loader-text').textContent = 'Rotating...';
      document.getElementById('loader-modal').classList.remove('hidden');
    },
    true
  );
});
const before = await state();
check(!before.undo, 'Undo is off before the run');
await clearToasts();
await pressRun();
const t0 = Date.now();
check(
  await until(page, () =>
    [...document.querySelectorAll('#left-panel .tp-run')].some((b) =>
      b.classList.contains('is-busy')
    )
  ),
  'the run starts'
);
await sleep(STALL_MS / 2);
const early = await state();
check(
  early.busy && early.note === null,
  'no note before the wait',
  JSON.stringify(early)
);
const noted = await until(
  page,
  () =>
    [...document.querySelectorAll('#left-panel .tp-slow')].some(
      (n) => n.getClientRects().length
    ),
  null,
  STALL_MS * 3
);
const after = Date.now() - t0;
const stalled = await state();
check(
  noted && stalled.busy,
  'the note shows after the wait, the run still going',
  `${after} ms; ${JSON.stringify(stalled)}`
);
check(
  stalled.note === 'This is taking longer than usual.Stop',
  'its words and its Stop button',
  stalled.note
);
await sleep(STALL_MS * 1.5);
check((await state()).busy, 'it never stops on its own');
await page.screenshot({
  path: `${process.env.TEMP || '.'}/stuck-run-note.png`,
});

await pressStop();
const t1 = Date.now();
const idle = await until(
  page,
  () =>
    ![...document.querySelectorAll('#left-panel .tp-run')].some((b) =>
      b.classList.contains('is-busy')
    ),
  null,
  5000
);
check(idle, 'Stop: the tool is idle again', `${Date.now() - t1} ms`);
const stoppedState = await state();
check(stoppedState.note === null, 'the note is gone');
check(
  /Rotate/.test(stoppedState.label),
  'the button says what it does again',
  stoppedState.label
);
await sleep(800);
const said = await toasts();
check(
  said.length === 1 && /^Stopped “Rotate PDF”/.test(said[0]),
  'only "Stopped" is said',
  said.join(' / ')
);
check(
  !stoppedState.undo && !(await state()).undo,
  'nothing written to the document (Undo off)'
);
check(
  stuckFrame.isDetached(),
  'the stuck page is gone',
  `${engineFrames('rotate-pdf').length} engine frame(s) now`
);

// The next run of the same tool works
await sleep(1500);
await clearToasts();
await pressRun();
const normal = await until(
  page,
  () =>
    [...document.querySelectorAll('.toast')].some((t) =>
      /Rotated/.test(t.textContent)
    ),
  null,
  60000
);
const done = await state();
check(
  normal && !done.busy && done.undo,
  'the next run rotates the pages (Undo on)',
  (await toasts()).join(' / ')
);
check(done.note === null, 'no note after a normal run');

// A real stall: a Publisher file
if (pub && existsSync(pub)) {
  check(await openTool('PUB to PDF'), 'PUB to PDF opens');
  const give = async () => {
    const input = await page.$('#left-panel .tp-files-box input[type=file]');
    await input.uploadFile(pub);
    await sleep(800);
  };
  for (const round of [1, 2]) {
    // (the list keeps its file after a run; given again if it didn't)
    const listed = await page.evaluate(
      () =>
        [...document.querySelectorAll('#left-panel .tp-files li')].filter(
          (l) => l.getClientRects().length
        ).length
    );
    if (!listed) await give();
    await clearToasts();
    await pressRun();
    // (LibreOffice loading may take longer than the bench's short wait: the
    // note may show then, and goes once the conversion's words show)
    const converting = await until(
      page,
      () =>
        [...document.querySelectorAll('#left-panel .tp-run')].some((b) =>
          /\.pub/i.test(b.textContent)
        ),
      null,
      120000
    );
    const at = await state();
    check(
      converting && at.note === null,
      `.pub run ${round}: converting, the note gone with the new words`,
      JSON.stringify(at)
    );
    const start = Date.now();
    const shown = await until(
      page,
      () =>
        [...document.querySelectorAll('#left-panel .tp-slow')].some(
          (n) => n.getClientRects().length
        ),
      null,
      180000
    );
    const st = await state();
    check(
      shown && st.busy,
      `.pub run ${round}: the note shows`,
      `${Math.round((Date.now() - start) / 1000)} s; ${st.label}`
    );
    if (!shown) {
      console.log('   toasts:', (await toasts()).join(' / '));
      break;
    }
    const frames = engineFrames('pub-to-pdf');
    await pressStop();
    check(
      await until(
        page,
        () =>
          ![...document.querySelectorAll('#left-panel .tp-run')].some((b) =>
            b.classList.contains('is-busy')
          ),
        null,
        5000
      ),
      `.pub run ${round}: Stop, idle again`
    );
    await sleep(800);
    const t = await toasts();
    check(
      t.length === 1 && /^Stopped/.test(t[0]),
      `.pub run ${round}: only "Stopped" is said`,
      t.join(' / ')
    );
    check(
      frames.every((f) => f.isDetached()),
      `.pub run ${round}: the stuck page (and its LibreOffice) is gone`
    );
    await sleep(1500);
  }
}

// Batch actions: a stuck step stopped on its own
if (picks.length) {
  const click = (sel, text) =>
    page.evaluate(
      ({ sel, text }) => {
        const b = [...document.querySelectorAll(sel)].find(
          (x) =>
            x.getClientRects().length &&
            (text === undefined || x.textContent.trim() === text)
        );
        b?.click();
        return !!b;
      },
      { sel, text }
    );
  check(await openTool('Batch actions'), 'Batch actions opens');
  await until(page, () => !!document.querySelector('.ba-left .ba-action'));
  const file = join(work, 'Stuck convert.pwaction');
  writeFileSync(
    file,
    JSON.stringify({
      format: 'paperwing-batch-action',
      version: 1,
      action: {
        name: 'Stuck convert',
        steps: [{ type: 'tool', tool: 'convert-to-pdf', values: {} }],
        output: {
          saveTo: 'folder',
          folder: OUT,
          prefix: '',
          suffix: '',
          overwrite: false,
          zip: false,
        },
      },
    })
  );
  await (
    await page.$('.ba-left input[type=file][accept*=".pwaction"]')
  ).uploadFile(file);
  check(
    await until(
      page,
      () =>
        document.querySelector('.ba-action-row.is-selected .ba-action-name')
          ?.textContent === 'Stuck convert',
      null,
      10000
    ),
    'the action is imported'
  );
  await click('.ba-clear');
  await click('.ba-left button', 'Add files…');
  check(
    await until(
      page,
      () => document.querySelectorAll('.ba-files .tp-file').length === 2,
      null,
      10000
    ),
    'two files listed'
  );
  await clearToasts();
  await click('.ba-start');
  const status = () =>
    page.evaluate(() => ({
      status: document.querySelector('.ba-run-status')?.textContent ?? '',
      note: [...document.querySelectorAll('.ba-slow')].some(
        (n) => n.getClientRects().length
      )
        ? document.querySelector('.ba-slow').textContent.trim()
        : null,
    }));
  const converting = await until(
    page,
    () =>
      /Converting a-stuck\.pub/.test(
        document.querySelector('.ba-run-status')?.textContent ?? ''
      ),
    null,
    120000
  );
  const at = await status();
  check(
    converting && at.note === null,
    'batch: converting the .pub, no note yet',
    JSON.stringify(at)
  );
  const t = Date.now();
  const noted = await until(
    page,
    () =>
      [...document.querySelectorAll('.ba-slow')].some(
        (n) => n.getClientRects().length
      ),
    null,
    STALL_MS * 4
  );
  const st = await status();
  check(
    noted &&
      st.note === 'This is taking longer than usual.Stop this step' &&
      /a-stuck\.pub/.test(st.status),
    'batch: the note shows on the stuck step',
    `${Date.now() - t} ms; ${JSON.stringify(st)}`
  );
  await page.screenshot({
    path: `${process.env.TEMP || '.'}/stuck-run-batch.png`,
  });
  await click('.ba-slow button');
  const finished = await until(
    page,
    () => !!document.querySelector('.ba-run .ba-run-buttons'),
    null,
    120000
  );
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.ba-run .ba-row')].map((r) => ({
      name: r.querySelector('.ba-row-name')?.textContent,
      status: [...r.classList].find((c) => c.startsWith('is-'))?.slice(3),
      detail: r.querySelector('.ba-row-detail')?.textContent ?? '',
    }))
  );
  const summary = (await status()).status;
  check(
    finished &&
      rows[0]?.status === 'failed' &&
      rows[0]?.detail === 'Stopped: it was taking longer than usual.' &&
      rows[1]?.status === 'done',
    'batch: the stuck file failed as stopped, the next was converted',
    `${summary} ${JSON.stringify(rows)}`
  );
  check(
    readdirSync(OUT).join(',') === 'b-notes.pdf',
    'batch: only the text file was saved',
    readdirSync(OUT).join(',')
  );
  check((await status()).note === null, 'batch: no note once the run is over');
}

await app.close();
try {
  rmSync(work, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
} catch {
  /* left for the OS temp cleaner */
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
