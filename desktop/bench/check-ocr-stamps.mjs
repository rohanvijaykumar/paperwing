/**
 * Scans with typed text put on them, in the real app (pass/fail; #116):
 *   node bench/check-ocr-stamps.mjs
 * A 2-page scan (pictures of words, drawn by the app), given text by
 * Paperwing's own tools, one copy each: Bates numbering, Header & footer,
 * Page numbers, Add watermark. On each:
 * - Start OCR reads both pages ("Recognised text", nothing skipped)
 * - the scan's words are found once, on their page, and the text the tool
 *   added is in the file once (not read and added again); the scan's last
 *   words aren't run into the tool's text
 * - OCR again: every page already has text, nothing added
 * Compare files on two stamped scans differing in a word of the scan: the
 * difference is found, the stamp isn't one.
 * And on the Bates copy, before OCR:
 * - Redact a PDF: searching for a word of the scan says the pages have only
 *   a little typed text and need Recognize text (OCR) first
 * - Read aloud (when a voice speaks here): it says the page is a scan with
 *   only a little typed text on it
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'ocr-stamps');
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
const toasts = (page) =>
  page.evaluate(() => document.querySelector('#toasts')?.textContent ?? '');

/** The scan: each page a picture of words, drawn by the app */
const PICTURES = [
  ['ORCHARD HARVEST LEDGER', 'Scanned paper record', 'Apples picked 4821'],
  ['QUINCE DELIVERY NOTE', 'Second scanned record', 'Crates received 37'],
];
async function makeScan(page, file, pictures = PICTURES, stamp = '') {
  const bytes = await page.evaluate(async (pictures) => {
    return pictures.map((lines) => {
      const c = document.createElement('canvas');
      c.width = 1700;
      c.height = 2200;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#111';
      g.font = 'bold 72px Arial, sans-serif';
      lines.forEach((l, i) => g.fillText(l, 160, 600 + i * 160));
      return c.toDataURL('image/png');
    });
  }, pictures);
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { PDFDocument, StandardFonts } = require('../../node_modules/pdf-lib');
  const { writeFileSync } = await import('node:fs');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const url of bytes) {
    const img = await doc.embedPng(Buffer.from(url.split(',')[1], 'base64'));
    const p = doc.addPage([612, 792]);
    p.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    if (stamp) p.drawText(stamp, { x: 50, y: 30, size: 10, font });
  }
  writeFileSync(file, await doc.save());
}

/** Opens a tool by its name in All tools; true once its panel shows */
async function openTool(page, name) {
  const ok = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const left = document.querySelector('#left-panel');
    if (left?.classList.contains('is-closed'))
      document.querySelector('#gb-tabs [data-panel="all"]')?.click();
    await s(300);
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
  if (!ok) return false;
  await sleep(800);
  return true;
}

/** Types into a field of the open tool (its key) */
const fill = (page, tool, key, value) =>
  page.evaluate(
    (tool, key, value) => {
      const i = document.querySelector(
        `#left-panel [id^="tp-${tool}-${key}-"]`
      );
      if (!i) return false;
      i.value = value;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    tool,
    key,
    value
  );

/** Presses the tool's button; the toast once it's done */
async function press(page, label, done) {
  const before = await toasts(page);
  const pressed = await until(
    page,
    (label) => {
      const b = [...document.querySelectorAll('#left-panel button')].find(
        (b) => b.textContent.trim() === label && !b.disabled
      );
      b?.click();
      return !!b;
    },
    label,
    15000
  );
  if (!pressed) return `no ${label} button`;
  const end = Date.now() + 120000;
  while (Date.now() < end) {
    const now = (await toasts(page)).replace(before, '');
    if (now.includes(done)) return done;
    if (/Couldn['’]t/.test(now)) return now;
    await sleep(400);
  }
  return 'no done toast';
}

/** Opens Scan & OCR ▸ Select a file on the open document */
async function openOcr(page) {
  if (!(await openTool(page, 'Scan & OCR'))) return 'no Scan & OCR';
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg-scan-ocr .so-tile')]
      .find((t) => /Select a file/.test(t.textContent))
      ?.click()
  );
  return (await until(page, () =>
    [...document.querySelectorAll('#left-panel button')].some(
      (b) => b.textContent.trim() === 'Start OCR'
    )
  ))
    ? 'ok'
    : 'no Start OCR button';
}

/** Presses Start OCR; the toast once it's done */
async function runOcr(page) {
  const before = await toasts(page);
  await page.evaluate(() =>
    [...document.querySelectorAll('#left-panel button')]
      .find((b) => b.textContent.trim() === 'Start OCR' && !b.disabled)
      ?.click()
  );
  const end = Date.now() + 300000;
  while (Date.now() < end) {
    const m =
      /(Recognised text(?:\. Skipped [^.]*text)?|Every page already has text[^.]*|Couldn['’]t [^.]*)/.exec(
        (await toasts(page)).replace(before, '')
      );
    if (m) return m[1].replace(/Undo$/, '').trim();
    await sleep(500);
  }
  return '';
}

/** Each page's text, as the viewer reads it */
const texts = (page) =>
  page.evaluate(async () => {
    const v = window.__acro.viewer;
    const all = [];
    for (let i = 0; i < v.pageInfo(v.current).total; i++)
      all.push(
        ((await v.pageText(v.current, i))?.text ?? '')
          .replace(/\s+/g, ' ')
          .trim()
      );
    return all;
  });

/** How many times `word` is in `text`, any case */
const count = (text, word) =>
  text.toLowerCase().split(word.toLowerCase()).length - 1;

/** Opens a copy of the scan in a tab of its own */
async function openCopy(app, page, name) {
  const file = join(root, `${name}.pdf`);
  await makeScan(page, file);
  const before = await page.evaluate(() => window.__acro.viewer.docIds.size);
  await app.openFile(file);
  await until(
    page,
    (n) =>
      window.__acro.viewer.docIds.size > n &&
      window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 2,
    before
  );
  await sleep(1500);
}

const TOOLS = [
  {
    name: 'Bates numbering',
    tool: 'bates-numbering',
    action: 'Add Bates numbers',
    done: 'Added Bates numbers',
  },
  {
    name: 'Header & footer',
    tool: 'header-footer',
    fields: {
      headerCenter: 'Smith v Jones Case 2024 Exhibit 12',
      footerLeft: 'CONFIDENTIAL SUBJECT TO PROTECTIVE ORDER',
    },
    action: 'Add header & footer',
    done: 'Added header & footer',
  },
  {
    name: 'Page numbers',
    tool: 'page-numbers',
    action: 'Add page numbers',
    done: 'Added page numbers',
  },
  {
    name: 'Add watermark',
    tool: 'add-watermark',
    action: 'Add watermark',
    done: 'Added watermark',
  },
];

const app = await launch();
const page = app.page;
const logs = [];
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
try {
  await page.setViewport({ width: 1600, height: 1000 });
  await until(page, () => document.documentElement.dataset.ready !== undefined);

  for (const t of TOOLS) {
    console.log(`\n${t.name}`);
    await openCopy(app, page, t.tool);
    check(await openTool(page, t.name), `${t.name} opens`);
    for (const [key, value] of Object.entries(t.fields ?? {}))
      check(await fill(page, t.tool, key, value), `fills ${key}`);
    const added = await press(page, t.action, t.done);
    check(added === t.done, `${t.action}`, added);
    await sleep(1500);
    const before = await texts(page);
    console.log(`     the tool's text: ${JSON.stringify(before)}`);

    if (t.tool === 'bates-numbering') {
      // Redact, before OCR: the scan's words can't be found, and it says why
      check(await openTool(page, 'Redact a PDF'), 'Redact a PDF opens');
      const said = await page.evaluate(async () => {
        const s = (ms) => new Promise((r) => setTimeout(r, ms));
        const p = document.querySelector('#left-panel .tp.rf');
        const i = p?.querySelector('input[type=search]');
        if (!i) return 'no search box';
        i.value = 'orchard';
        i.dispatchEvent(new Event('input', { bubbles: true }));
        p.querySelector('.rf-search').click();
        for (let k = 0; k < 120; k++) {
          await s(250);
          if (
            !p.querySelector('.rf-search.is-busy') &&
            p.querySelector('.rf-summary, p.rf-error')
          )
            break;
        }
        return [...p.querySelectorAll('.rf-note, .rf-summary')]
          .map((n) => n.textContent)
          .join(' | ');
      });
      check(
        /No results/.test(said) &&
          /Only a little typed text to search on 2 pages/.test(said) &&
          /Recognize text \(OCR\)/.test(said),
        'Redact: no results, and it says the scans need OCR first',
        said
      );
      // Read aloud: it says the page is a scan with a little typed text
      const voices = await page.evaluate(
        () =>
          new Promise((r) => {
            const v = speechSynthesis.getVoices();
            if (v.length) return r(v.length);
            speechSynthesis.onvoiceschanged = () =>
              r(speechSynthesis.getVoices().length);
            setTimeout(() => r(speechSynthesis.getVoices().length), 3000);
          })
      );
      if (voices) {
        const before = await toasts(page);
        await page.evaluate(() => window.__acro.readAloud?.stop?.());
        await page.evaluate(() => {
          const v = window.__acro.viewer;
          void window.__acro.readAloud.start(v.current, 'page');
        });
        const toast = await until(
          page,
          (before) => {
            const t = (
              document.querySelector('#toasts')?.textContent ?? ''
            ).replace(before, '');
            return /scan with only a little typed text/.test(t) && t;
          },
          before,
          20000
        );
        check(
          !!toast,
          'Read aloud: it says the page is a scan with only a little typed text',
          String(toast).slice(0, 160)
        );
        await page.evaluate(() => window.__acro.readAloud?.stop?.());
      } else console.log('     (no voice here: Read aloud not checked)');
    }

    check((await openOcr(page)) === 'ok', 'Scan & OCR ▸ Select a file opens');
    const done = await runOcr(page);
    check(done === 'Recognised text', 'Start OCR reads both pages', done);
    await sleep(1500);
    const after = await texts(page);
    check(
      count(after[0], 'orchard') === 1 && count(after[1], 'quince') === 1,
      'the scan’s words are there once, on their pages',
      JSON.stringify(after).slice(0, 300)
    );
    // The scan's last words stay words of their own, not run into the
    // tool's text ("4821000001")
    check(
      /(^|[^\d])4821([^\d]|$)/.test(after[0]) &&
        /(^|[^\d])37([^\d]|$)/.test(after[1]),
      'the scan’s last words aren’t run into the tool’s text',
      JSON.stringify(after).slice(0, 300)
    );
    // The tool's own text: each of its words as often as before
    const doubled = [];
    before.forEach((text, p) => {
      for (const word of new Set(text.split(/\W+/).filter((w) => w.length > 2)))
        if (count(after[p], word) > count(text, word))
          doubled.push(`page ${p + 1}: ${word}`);
    });
    check(
      doubled.length === 0,
      'the text the tool added is there once',
      doubled.join(', ')
    );

    check((await openOcr(page)) === 'ok', 'OCR again');
    const again = await runOcr(page);
    check(
      /^Every page already has text/.test(again),
      'OCR again: every page already has text, nothing added',
      again
    );
  }

  // Compare files, two stamped scans that differ in a word of the scan:
  // the difference is found (the pages are read, their stamps kept)
  console.log('\nCompare files');
  const STAMP = 'CONFIDENTIAL ACME CAPITAL 0001234';
  const changedFile = join(root, 'changed.pdf');
  await makeScan(
    page,
    changedFile,
    [
      ['ORCHARD HARVEST LEDGER', 'Scanned paper record', 'Apples picked 9356'],
      PICTURES[1],
    ],
    STAMP
  );
  const originalFile = join(root, 'original.pdf');
  await makeScan(page, originalFile, PICTURES, STAMP);
  const n = await page.evaluate(() => window.__acro.viewer.docIds.size);
  await app.openFile(originalFile);
  await until(page, (n) => window.__acro.viewer.docIds.size > n, n);
  await sleep(1500);
  check(await openTool(page, 'Compare files'), 'Compare files opens');
  const ocrOn = await page.evaluate(
    () =>
      [...document.querySelectorAll('#left-panel label.tp-check')]
        .find((l) => /Use OCR on scanned pages/.test(l.textContent))
        ?.querySelector('input')?.checked
  );
  check(ocrOn === true, '"Use OCR on scanned pages" is on', String(ocrOn));
  const input = await page.$('#left-panel .cmp-left input[type="file"]');
  await input.uploadFile(changedFile);
  const changes = await until(
    page,
    () => {
      const items = [...document.querySelectorAll('.cmp-item')].map(
        (i) => i.textContent
      );
      const status =
        document.querySelector('.cmp-status-text')?.textContent ?? '';
      return items.length && !/Reading|OCR|Comparing/i.test(status)
        ? items
        : false;
    },
    undefined,
    240000
  );
  const said = JSON.stringify(changes || []);
  check(
    /9356/.test(said) && /4821/.test(said),
    'the changed word of the scan is found (4821 → 9356)',
    said.slice(0, 300)
  );
  check(
    !/0001234/.test(said) && !/CONFIDENTIAL/i.test(said),
    'the stamp, the same on both, isn’t a change',
    said.slice(0, 300)
  );
} catch (e) {
  failures++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  if (failures) console.log(logs.slice(-20).join('\n'));
  await app.close();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
