/**
 * Bates numbering with many files, some large: every file is numbered.
 *   node bench/check-bates-files.mjs
 * The tool's page reads the extra files one by one (its loader off between
 * them) and lists them only once it has read them all; pressed before
 * that, it numbered only the files it had read (the batch run's "only the
 * first 4 of 10 files", 2.2.0). The panel now waits for the page's row for
 * every file, as a batch does.
 * - a 2-page document and 11 extra PDFs added in the panel: one of 1,200
 *   pages, two with a 24 MB picture, the rest of 1 to 5 pages
 * - Add Bates numbers: the document is numbered 000001-000002, and each
 *   file opens in a tab, numbered on from the one before it (its first
 *   and last pages checked, by the text the engine reads)
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  StandardFonts,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} = require('../../node_modules/pdf-lib');

const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'bates-files');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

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
    await sleep(250);
  }
  return false;
};

/** A PDF whose pages say "<name> p<n>"; `picture`: a 24 MB grey picture
 *  (random, so it can't be squeezed) on its first page */
async function make(file, name, pages, picture = false, big = picture) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([400, 500]);
    p.drawText(`${name} p${i + 1}`, { x: 30, y: 440, size: 20, font });
  }
  if (picture) {
    const w = 4000;
    const h = 6000;
    const ctx = doc.context;
    const img = ctx.register(
      ctx.stream(randomBytes(w * h), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: w,
        Height: h,
        ColorSpace: 'DeviceGray',
        BitsPerComponent: 8,
      })
    );
    const p = doc.getPage(0);
    p.node.setXObject(PDFName.of('Pic'), img);
    p.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(200, 0, 0, 300, 100, 50),
      drawObject('Pic'),
      popGraphicsState()
    );
  }
  const bytes = Buffer.from(await doc.save({ useObjectStreams: false }));
  if (big) {
    // (its cross-reference table's place is wrong, as in many PDFs that
    // were edited or scanned: a reader rebuilds it, which takes a while on
    // a large file. The tool page read such files with its loader off)
    const at = bytes.lastIndexOf('startxref') + 'startxref'.length;
    const tail = bytes.subarray(at).toString('latin1');
    const digits = /\d+/.exec(tail);
    bytes.write('9'.padEnd(digits[0].length, ' '), at + digits.index, 'latin1');
  }
  writeFileSync(file, bytes);
}

const base = join(root, 'Bates base.pdf');
await make(base, 'Base', 2);
const extras = [];
const sizes = [3, 1, 1200, 2, 5, 1, 4, 2, 1, 3, 2];
for (let k = 0; k < sizes.length; k++) {
  const name = `File ${String(k + 1).padStart(2, '0')}`;
  const file = join(root, `${name}.pdf`);
  await make(
    file,
    name,
    sizes[k],
    k === 5 || k === 8,
    k === 2 || k === 5 || k === 8
  );
  extras.push({ name, file, pages: sizes[k] });
}
console.log(
  `     (a 2-page document and ${extras.length} files: ${sizes.reduce((a, b) => a + b, 0)} pages)`
);

const app = await launch();
const { page } = app;
const logs = [];
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.setViewport({ width: 1600, height: 1000 });
await app.openFile(base);
check(
  !!(await until(
    page,
    () =>
      window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total === 2
  )),
  'the document opened'
);
await sleep(1500);

const opened = await page.evaluate(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms));
  document
    .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
    ?.click();
  await s(400);
  const inp = [
    ...document.querySelectorAll('#left-panel .lp-search input'),
  ].find((i) => i.getClientRects().length);
  if (!inp) return false;
  inp.value = 'Bates numbering';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await s(300);
  const t = [...document.querySelectorAll('#left-panel .lp-tool')]
    .filter((x) => x.getClientRects().length)
    .find((x) => x.textContent.trim() === 'Bates numbering');
  t?.click();
  return !!t;
});
check(opened, 'Bates numbering opens');
await until(page, () =>
  document.querySelector('#left-panel .tp-files-box input[type="file"]')
);
const input = await page.$('#left-panel .tp-files-box input[type="file"]');
await input.uploadFile(...extras.map((e) => e.file));
const rows = await until(
  page,
  (n) =>
    document.querySelectorAll('#left-panel .tp-files .tp-file:not(.is-doc)')
      .length === n,
  extras.length,
  30000
);
check(!!rows, `the panel lists the ${extras.length} files`);

// (BENCH_CPU_SLOW: the CPU slowed down, as on a slow computer)
const RATE = Number(process.env.BENCH_CPU_SLOW) || 1;
const cdp = await page.createCDPSession();
if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

const tabIds = () =>
  page.evaluate(() => [...window.__acro.viewer.docIds.keys()]);
const before = await tabIds();
const t0 = Date.now();
check(
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#left-panel button')].find(
      (b) => b.textContent.trim() === 'Add Bates numbers' && !b.disabled
    );
    b?.click();
    return !!b;
  }),
  'Add Bates numbers pressed'
);
const done = await until(
  page,
  (n) => window.__acro.viewer.docIds.size >= n,
  before.length + extras.length,
  300000
);
await sleep(3000);
const after = await tabIds();
check(
  !!done,
  `every file opened numbered in a tab (${after.length - before.length} of ${extras.length})`,
  `${Math.round((Date.now() - t0) / 1000)} s`
);

if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

/** The text of a tab's page (the engine reads it) */
const text = (tab, i) =>
  page.evaluate(
    async (tab, i) => {
      const v = window.__acro.viewer;
      for (let k = 0; k < 40 && !v.pageInfo(tab)?.total; k++)
        await new Promise((r) => setTimeout(r, 250));
      return (await v.pageText(tab, i))?.text?.replace(/\s+/g, ' ') ?? '';
    },
    tab,
    i
  );
const pagesOf = (tab) =>
  page.evaluate((tab) => window.__acro.viewer.pageInfo(tab)?.total ?? 0, tab);
const num = (n) => String(n).padStart(6, '0');

// The document itself: 000001, 000002
{
  await until(
    page,
    (id) => window.__acro.viewer.pageInfo(id)?.total === 2,
    before[0]
  );
  const a = await text(before[0], 0);
  const b = await text(before[0], 1);
  check(
    a.includes(num(1)) && b.includes(num(2)),
    'the document is numbered 000001-000002',
    `${a.slice(0, 40)} | ${b.slice(0, 40)}`
  );
}
// Each file: by the name on its pages
const found = new Map();
for (const tab of after.filter((t) => !before.includes(t))) {
  const first = await text(tab, 0);
  const m = /File (\d\d)/.exec(first);
  if (m) found.set(Number(m[1]) - 1, { tab, first });
}
let next = 3;
const wrong = [];
for (let k = 0; k < extras.length; k++) {
  const e = extras[k];
  const got = found.get(k);
  const firstNum = next;
  const lastNum = next + e.pages - 1;
  next = lastNum + 1;
  if (!got) {
    wrong.push(`${e.name}: no tab`);
    continue;
  }
  const n = await pagesOf(got.tab);
  const last = n ? await text(got.tab, n - 1) : '';
  if (
    n !== e.pages ||
    !got.first.includes(num(firstNum)) ||
    !last.includes(num(lastNum))
  )
    wrong.push(
      `${e.name}: ${n} pages, "${got.first.slice(0, 30)}" … "${last.slice(0, 30)}", wanted ${num(firstNum)}-${num(lastNum)}`
    );
}
check(
  !wrong.length,
  `each of the ${extras.length} files is numbered on from the one before (to ${num(next - 1)})`,
  wrong.join('; ')
);

if (failures) console.log(logs.slice(-20).join('\n'));
await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
