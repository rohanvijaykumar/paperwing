/**
 * Screenshots of Batch actions, to look at its alignment: the left panel
 * (the action list, files), the overview, the editor, Add a step, a step's
 * Prompt user dialog and a run, in both themes and at the panel's two
 * widths (a wide window: 272 px; a narrower one: 232 px) and a small
 * window (the panel over the page).
 *   BENCH_TMP=... SHOTS=<folder> node bench/shots-batch.mjs [tag]
 * Not a check: nothing fails. The pictures are named <tag>-<view>-<theme>-<width>.png.
 */
import { mkdirSync, mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { launch, sleep } from './harness.mjs';

const tag = process.argv[2] || 'shot';
const OUTDIR =
  process.env.SHOTS || join(process.env.BENCH_TMP || tmpdir(), 'batch-shots');
mkdirSync(OUTDIR, { recursive: true });
const work = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-batch-shots-')
);
const IN = join(work, 'in');
mkdirSync(IN, { recursive: true });

async function pdf(name, pages = 2) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++)
    doc
      .addPage([612, 792])
      .drawText(`Page ${i + 1}`, { x: 72, y: 700, size: 18, font });
  const p = join(IN, name);
  writeFileSync(p, await doc.save());
  return p;
}
const open = await pdf(
  'Lyrical_Literacy_Hindi_PoC_Summary_for_the_board_2026.pdf',
  3
);
const files = [
  await pdf('Quarterly report.pdf'),
  await pdf('Ünïcode naïve résumé — 履歴書 with a very long name indeed.pdf'),
  await pdf('a.pdf', 1),
];
const locked = join(IN, 'locked.pdf');
copyFileSync(
  fileURLToPath(
    new URL('../../src/tests/fixtures/protected.pdf', import.meta.url)
  ),
  locked
);
files.push(locked);

const app = await launch({
  profile: join(work, 'profile'),
  env: {
    PAPERWING_TEST_BATCH_FILES: files.join('|'),
    PAPERWING_TEST_FOLDER: join(work, 'out'),
  },
  args: [open],
});
mkdirSync(join(work, 'out'), { recursive: true });
const page = app.page;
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

await until(() => document.querySelectorAll('#tabs .tab').length > 0);
await sleep(1500);
await page.evaluate(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms));
  document
    .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
    ?.click();
  await s(400);
  const inp = [
    ...document.querySelectorAll('#left-panel .lp-search input'),
  ].find((i) => i.getClientRects().length);
  inp.value = 'Batch actions';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await s(300);
  [...document.querySelectorAll('#left-panel .lp-tool')]
    .filter((x) => x.getClientRects().length)
    .find((x) => x.textContent.trim() === 'Batch actions')
    ?.click();
});
await until(() => !!document.querySelector('.ba-left .ba-action'), null, 20000);

// One action of the person's own, with a long name, to see it cut short
await page.evaluate(() => {
  const now = Date.now();
  localStorage.setItem(
    'paperwing:batch-actions',
    JSON.stringify({
      version: 1,
      actions: [
        {
          id: 'mine-1',
          name: 'Client delivery with a watermark, page numbers and a password',
          description: 'Watermark, page numbers, then a password.',
          sources: { open: false, ask: true, files: [], folders: [] },
          steps: [
            {
              type: 'tool',
              tool: 'add-watermark',
              values: { text: 'DRAFT' },
              prompt: true,
            },
            {
              type: 'instruction',
              text: 'Check the watermark text before going on.',
              pause: true,
            },
            {
              type: 'tool',
              tool: 'page-numbers',
              values: { format: 'page_x_of_y' },
              prompt: false,
            },
            { type: 'tool', tool: 'protect-pdf', values: {}, prompt: false },
          ],
          output: {
            saveTo: 'ask',
            folder: '',
            prefix: '',
            suffix: '_client',
            overwrite: false,
            zip: false,
          },
          created: now,
          modified: now,
        },
      ],
    })
  );
});
// (re-open the tool so it reads the stored action)
const reopen = async () => {
  await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(400);
    const t = [...document.querySelectorAll('#tabs .tab')].find((x) =>
      /Batch actions/.test(x.textContent)
    );
    t?.querySelector('[aria-label^="Close"]')?.click();
    await s(600);
  });
};
await reopen();
await page.evaluate(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms));
  const inp = [
    ...document.querySelectorAll('#left-panel .lp-search input'),
  ].find((i) => i.getClientRects().length);
  if (inp) {
    inp.value = 'Batch actions';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
  }
  [...document.querySelectorAll('#left-panel .lp-tool')]
    .filter((x) => x.getClientRects().length)
    .find((x) => x.textContent.trim() === 'Batch actions')
    ?.click();
});
await until(() => !!document.querySelector('.ba-left .ba-action'), null, 20000);
await click('.ba-action[data-action="builtin:prepare-for-distribution"]');
await clickText('.ba-left button', 'Add open files');
await sleep(400);

const cdp = await page.target().createCDPSession();
const size = async (width, height) => {
  if (!width) await cdp.send('Emulation.clearDeviceMetricsOverride');
  else
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  await sleep(500);
};
const theme = async (t) => {
  await page.evaluate(async (t) => {
    localStorage.setItem('paperwing:theme', t);
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    await window.paperwing?.setTheme(t);
  }, t);
  await sleep(500);
};
const shot = async (name, sel) => {
  const file = join(OUTDIR, `${tag}-${name}.png`);
  const elh = sel ? await page.$(sel) : null;
  if (elh) await elh.screenshot({ path: file });
  else await page.screenshot({ path: file });
  console.log(file);
};

const WIDTHS = [
  ['wide', 1400, 900],
  ['narrow', 800, 760],
];
for (const t of ['light', 'dark']) {
  await theme(t);
  for (const [w, W, H] of WIDTHS) {
    await size(W, H);
    await clickText('.ba-left button', 'Add files…');
    await sleep(500);
    await shot(`panel-${t}-${w}`, '#left-panel');
    await click('.ba-action[data-action="mine-1"]');
    await sleep(400);
    await shot(`overview-${t}-${w}`);
    await click('.ba-edit');
    await until(() => !!document.querySelector('.ba-editor'));
    // (the first step's options open)
    await click('.ba-editor .ba-step-toggle');
    await sleep(500);
    await shot(`editor-${t}-${w}`);
    await page.evaluate(() =>
      document.querySelector('.ba-view').scrollTo(0, 99999)
    );
    await sleep(200);
    await shot(`editor-end-${t}-${w}`);
    await click('.ba-add-step');
    await until(() => !!document.querySelector('.dlg-backdrop .ba-pick'));
    await shot(`picker-${t}-${w}`);
    await page.keyboard.press('Escape');
    await sleep(300);
    await clickText('.ba-editor-buttons button', 'Cancel');
    await sleep(300);
    // (only opening a step's options changes nothing: no question)
    if (await clickText('.dlg-backdrop button', 'Discard changes'))
      console.log('NOTE: Cancel asked to discard changes');
    await sleep(200);
    await click('.ba-action[data-action="builtin:prepare-for-distribution"]');
    await sleep(300);
  }
}
// A small window: the panel over the page
await theme('light');
await size(420, 600);
await shot('panel-light-small');
await size(0);

// A run: Prompt user, the instruction, a password, then the summary
await click('.ba-action[data-action="mine-1"]');
await sleep(300);
await click('.ba-start');
await until(
  () => !!document.querySelector('.dlg-backdrop .native-tool'),
  null,
  20000
);
await sleep(400);
await shot('prompt-light');
await page.evaluate(() =>
  [...document.querySelectorAll('.dlg-backdrop button')]
    .find((b) => b.textContent.trim() === 'Continue')
    ?.click()
);
await sleep(600);
// Protect's password, asked each run
await until(
  () => !!document.querySelector('.dlg-backdrop input[type=password]'),
  null,
  20000
);
await shot('ask-password-light');
await page.evaluate(() => {
  for (const i of document.querySelectorAll(
    '.dlg-backdrop input[type=password]'
  )) {
    i.value = 'pw';
    i.dispatchEvent(new Event('input', { bubbles: true }));
    i.dispatchEvent(new Event('change', { bubbles: true }));
  }
  [...document.querySelectorAll('.dlg-backdrop button')]
    .find((b) => b.textContent.trim() === 'Continue')
    ?.click();
});
await sleep(1500);
for (let i = 0; i < 600; i++) {
  const st = await page.evaluate(() => ({
    ins: /Instructions/.test(
      document.querySelector('.dlg-backdrop h2')?.textContent ?? ''
    ),
    pw: !!document.querySelector('.dlg-backdrop input[type=password]'),
    done: !!document.querySelector('.ba-run .ba-run-buttons'),
    running: !!document.querySelector('.ba-run .ba-row.is-running'),
  }));
  if (st.ins) {
    await shot('instruction-light');
    await clickText('.dlg-backdrop button', 'Continue');
  } else if (st.pw) {
    await shot('locked-light');
    await page.evaluate(() => {
      const i = document.querySelector('.dlg-backdrop input[type=password]');
      i.value = 'secret';
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clickText('.dlg-backdrop button', 'Unlock');
  } else if (st.running && i % 20 === 5) await shot(`running-light`);
  if (st.done) break;
  await sleep(300);
}
await shot('run-done-light');
await theme('dark');
await shot('run-done-dark');
await theme('light');
await app.close();
console.log(`work: ${work}`);
