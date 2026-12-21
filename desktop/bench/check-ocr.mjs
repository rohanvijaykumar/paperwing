/**
 * OCR keeps the document and reads only the pages that need it, in the real
 * app (pass/fail; issues #101, #102 and #116):
 *   node bench/check-ocr.mjs
 * A 4-page document: page 1 a scan (a picture of words, drawn by the app),
 * pages 2 and 3 typed text, page 4 a scan with a typed stamp put on it;
 * bookmarks, title, author, language, page labels (i, 1, 2, 3), a form
 * field and a link from page 2 to page 3.
 * - before: Find "marmalade" (typed once, on page 2) finds 1, "orchard"
 *   (only in the scan's picture) finds none
 * - Scan & OCR ▸ Select a file: "Redo OCR on pages that already have text"
 *   is off; Start OCR says it skipped the 2 typed pages (not the stamped
 *   scan); the recognised text shown has the typed pages' text too
 * - Save As, reopened: the bookmark goes to page 3, title and author, the
 *   form field is there and fills in (the Form fields button too), the
 *   link goes to page 3, "marmalade" finds 1, "orchard" finds 1 (page 1),
 *   "quince" finds 1 (page 4, the stamped scan), the stamp's number finds
 *   1 (it isn't added again), the typed pages' text is as it was; read with pdf-lib: page labels,
 *   language, the field and the link and bookmark pointing into the page
 *   tree
 * - OCR again on the OCR'd file: every page already has text, so no text
 *   is added, and "orchard" still finds 1
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
} = require('../../node_modules/pdf-lib');

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'ocr');
const src = join(root, 'src');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(src, { recursive: true });
mkdirSync(out, { recursive: true });
const N = PDFName.of;
const FIXTURE = join(src, 'Ledger.pdf');
const SAVED = join(out, 'Ledger.pdf');
const TYPED = [
  'The marmalade budget was approved by the committee on Tuesday.',
  'Chapter one begins here with the minutes of the spring meeting.',
];
/** Typed on the scan of page 4, after it was scanned */
const STAMP = 'CONFIDENTIAL - ACME CAPITAL 0001234';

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
const ready = (page) =>
  until(
    page,
    () => window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
  );
const toasts = (page) =>
  page.evaluate(() => document.querySelector('#toasts')?.textContent ?? '');

/** The document: its scanned page's picture is drawn by the app */
async function makeFixture(page) {
  const scans = await page.evaluate(() =>
    [
      ['ORCHARD HARVEST LEDGER', 'Scanned paper record', 'Apples picked 4821'],
      ['QUINCE DELIVERY NOTE', 'Second scanned record', 'Crates received 37'],
    ].map((lines) => {
      const c = document.createElement('canvas');
      c.width = 1700;
      c.height = 2200;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#111';
      g.font = 'bold 72px Arial, sans-serif';
      lines.forEach((l, i) => g.fillText(l, 160, 400 + i * 160));
      return c.toDataURL('image/png');
    })
  );
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [img, img2] = await Promise.all(
    scans.map((u) => doc.embedPng(Buffer.from(u.split(',')[1], 'base64')))
  );
  const p1 = doc.addPage([612, 792]);
  p1.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  const p2 = doc.addPage([612, 792]);
  p2.drawText(TYPED[0], { x: 50, y: 700, size: 14, font });
  p2.drawText('Go to the minutes', { x: 50, y: 600, size: 14, font });
  const p3 = doc.addPage([612, 792]);
  p3.drawText(TYPED[1], { x: 50, y: 700, size: 14, font });
  const p4 = doc.addPage([612, 792]);
  p4.drawImage(img2, { x: 0, y: 0, width: 612, height: 792 });
  p4.drawText(STAMP, { x: 50, y: 30, size: 11, font });
  doc.setTitle('Harvest ledger');
  doc.setAuthor('Ada Lovelace');
  doc.setLanguage('en-GB');
  const ctx = doc.context;
  doc.catalog.set(
    N('PageLabels'),
    ctx.obj({ Nums: [0, { S: N('r') }, 1, { S: N('D') }] })
  );
  const outlines = ctx.nextRef();
  const item = ctx.register(
    ctx.obj({
      Title: PDFString.of('The minutes'),
      Parent: outlines,
      Dest: [p3.ref, N('Fit')],
    })
  );
  ctx.assign(
    outlines,
    ctx.obj({ Type: N('Outlines'), First: item, Last: item, Count: 1 })
  );
  doc.catalog.set(N('Outlines'), outlines);
  const field = doc.getForm().createTextField('reviewer');
  field.setText('Ada');
  field.addToPage(p2, { x: 50, y: 500, width: 200, height: 24, font });
  p2.node.addAnnot(
    ctx.register(
      ctx.obj({
        Type: N('Annot'),
        Subtype: N('Link'),
        Rect: [50, 595, 200, 615],
        Border: [0, 0, 0],
        Dest: [p3.ref, N('XYZ'), null, null, null],
      })
    )
  );
  writeFileSync(FIXTURE, await doc.save());
}

/** How many results Find gives for a word, and on which pages */
const find = (page, word) =>
  page.evaluate(async (word) => {
    const v = window.__acro.viewer;
    const found = await v.registry
      .getPlugin('search')
      .provides()
      .forDocument(v.docIds.get(v.current))
      .searchAllPages(word)
      .toPromise();
    const list = found?.results ?? found ?? [];
    return list.map((r) => r.pageIndex);
  }, word);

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

/** Opens Scan & OCR ▸ Select a file on the open document */
async function openOcr(page) {
  const opened = await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(400);
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return 'no tool search';
    inp.value = 'OCR';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === 'Scan & OCR');
    if (!t) return 'no Scan & OCR';
    t.click();
    return 'ok';
  });
  if (opened !== 'ok') return opened;
  // (with scanning, its start page first)
  await sleep(600);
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
    const now = await toasts(page);
    const m =
      /(Recognised text[^.]*(?:\. Skipped [^.]*text)?|Every page already has text[^.]*|Couldn['’]t [^.]*)/.exec(
        now.replace(before, '')
      );
    if (m) return m[1].replace(/Undo$/, '').trim();
    await sleep(500);
  }
  return '';
}

/* Before OCR ------------------------------------------------------------ */
let app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: out } });
let page = app.page;
const logs = [];
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
let typedBefore = [];
try {
  await page.setViewport({ width: 1600, height: 1000 });
  await until(page, () => document.documentElement.dataset.ready !== undefined);
  await makeFixture(page);
  await app.openFile(FIXTURE);
  check(!!(await ready(page)), 'the document opened');
  await sleep(1500);
  const before = await texts(page);
  typedBefore = before.slice(1, 3);
  check(
    typedBefore[0].includes(TYPED[0]) && typedBefore[1].includes(TYPED[1]),
    'its typed pages have their text',
    JSON.stringify(before).slice(0, 200)
  );
  let hits = await find(page, 'marmalade');
  check(
    hits.length === 1,
    'before OCR: Find "marmalade" finds 1',
    JSON.stringify(hits)
  );
  hits = await find(page, 'orchard');
  check(
    hits.length === 0,
    'before OCR: Find "orchard" finds none',
    JSON.stringify(hits)
  );

  /* OCR ----------------------------------------------------------------- */
  const opened = await openOcr(page);
  check(
    opened === 'ok',
    'Scan & OCR ▸ Select a file opens OCR on the document',
    opened
  );
  const option = await page.evaluate(() => {
    document
      .querySelector('#left-panel .tp-more[aria-expanded="false"]')
      ?.click();
    const l = [...document.querySelectorAll('#left-panel label.tp-check')].find(
      (x) => /Redo OCR on pages that already have text/.test(x.textContent)
    );
    return l ? { checked: l.querySelector('input').checked } : null;
  });
  check(
    option && option.checked === false,
    'More options: "Redo OCR on pages that already have text" is off',
    JSON.stringify(option)
  );
  const done = await runOcr(page);
  check(
    done === 'Recognised text. Skipped 2 pages that already have text',
    'Start OCR: it says it skipped the 2 typed pages, not the stamped scan',
    done
  );
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll('#left-panel .tp-info-text')]
      .map((t) => t.value ?? t.textContent)
      .join(' ')
  );
  check(
    /ORCHARD/i.test(shown) &&
      shown.includes(TYPED[0]) &&
      shown.includes(TYPED[1]),
    'the recognised text shown has the scan’s words and the typed pages’ text',
    shown.replace(/\s+/g, ' ').slice(0, 160)
  );
  await sleep(1000);
  hits = await find(page, 'marmalade');
  check(
    hits.length === 1,
    'after OCR: Find "marmalade" still finds 1',
    JSON.stringify(hits)
  );

  // Save As (to the test folder)
  await page.keyboard.down(MOD);
  await page.keyboard.down('Shift');
  await page.keyboard.press('s');
  await page.keyboard.up('Shift');
  await page.keyboard.up(MOD);
  check(
    !!(await until(
      page,
      () =>
        /Saved Ledger/.test(
          document.querySelector('#toasts')?.textContent ?? ''
        ),
      undefined,
      30000
    )),
    'Save As saved it'
  );
} catch (e) {
  failures++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  if (failures) console.log(logs.slice(-20).join('\n'));
  await app.close();
}

/* The saved file, read with pdf-lib -------------------------------------- */
try {
  const saved = await PDFDocument.load(readFileSync(SAVED));
  const refs = saved.getPages().map((p) => p.ref.toString());
  check(
    saved.getPageCount() === 4,
    'saved: 4 pages',
    String(saved.getPageCount())
  );
  check(
    saved.getTitle() === 'Harvest ledger' &&
      saved.getAuthor() === 'Ada Lovelace',
    'saved: title and author',
    `${saved.getTitle()} / ${saved.getAuthor()}`
  );
  check(
    saved.catalog.lookup(N('Lang'))?.toString() === '(en-GB)',
    'saved: language',
    String(saved.catalog.lookup(N('Lang')))
  );
  const nums = saved.catalog
    .lookup(N('PageLabels'), PDFDict)
    ?.lookup(N('Nums'), PDFArray);
  const labels = nums
    ? [0, 2].map(
        (k) =>
          `${nums.lookup(k, PDFNumber).asNumber()}${nums.lookup(k + 1, PDFDict).get(N('S'))}`
      )
    : [];
  check(
    JSON.stringify(labels) === JSON.stringify(['0/r', '1/D']),
    'saved: page labels i, 1, 2, 3',
    JSON.stringify(labels)
  );
  const item = saved.catalog
    .lookup(N('Outlines'), PDFDict)
    ?.lookup(N('First'), PDFDict);
  const dest = item?.lookup(N('Dest'), PDFArray)?.get(0)?.toString();
  check(
    dest === refs[2],
    'saved: the bookmark goes to page 3 of the page tree',
    `${dest} in ${refs}`
  );
  const form = saved.getForm();
  const field = form.getFields().find((f) => f.getName() === 'reviewer');
  check(
    !!field && form.getTextField('reviewer').getText() === 'Ada',
    'saved: the form field is a form field, with its value'
  );
  const link = (saved.getPage(1).node.Annots()?.asArray() ?? [])
    .map((r) => saved.context.lookup(r, PDFDict))
    .find((a) => a.get(N('Subtype'))?.toString() === '/Link');
  const linkDest = link?.lookup(N('Dest'), PDFArray)?.get(0)?.toString();
  check(
    linkDest === refs[2],
    'saved: the link goes to page 3 of the page tree',
    `${linkDest} in ${refs}`
  );
} catch (e) {
  failures++;
  console.log(`FAIL reading the saved file: ${e?.stack ?? e}`);
}

/* Reopened in the app ---------------------------------------------------- */
app = await launch({ args: [SAVED], env: { PAPERWING_TEST_SAVE_DIR: out } });
page = app.page;
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
try {
  await page.setViewport({ width: 1600, height: 1000 });
  check(!!(await ready(page)), 'the saved file reopens');
  await sleep(2000);
  const doc = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const d = v.cap('document-manager').getDocument(v.docIds.get(v.current));
    const engine = v.registry.getEngine();
    const marks = await engine.getBookmarks(d).toPromise();
    const meta = await engine.getMetadata(d).toPromise();
    const annots = await engine.getPageAnnotations(d, d.pages[1]).toPromise();
    return {
      bookmarks: (marks?.bookmarks ?? []).map((b) => ({
        title: b.title,
        target: JSON.stringify(b.target ?? null),
      })),
      title: meta?.title,
      author: meta?.author,
      links: annots
        .filter((a) => a.type === 2)
        .map((a) => JSON.stringify(a.target ?? null)),
    };
  });
  check(
    doc.bookmarks.length === 1 &&
      doc.bookmarks[0].title === 'The minutes' &&
      /"pageIndex":2\b/.test(doc.bookmarks[0].target),
    'reopened: the bookmark, to page 3',
    JSON.stringify(doc.bookmarks)
  );
  check(
    doc.title === 'Harvest ledger' && doc.author === 'Ada Lovelace',
    'reopened: Properties has the title and author',
    `${doc.title} / ${doc.author}`
  );
  check(
    doc.links.length === 1 && /"pageIndex":2\b/.test(doc.links[0]),
    'reopened: the link goes to page 3',
    JSON.stringify(doc.links)
  );
  const form = await until(
    page,
    () =>
      !!document.querySelector('.rr-btn[aria-label="Form fields"]') &&
      window.__acro.fieldIds('reviewer').length > 0
  );
  check(!!form, 'reopened: the Form fields button, and the field to fill in');
  let hits = await find(page, 'marmalade');
  check(
    hits.length === 1,
    'reopened: Find "marmalade" finds 1',
    JSON.stringify(hits)
  );
  hits = await find(page, 'orchard');
  check(
    hits.length === 1 && hits[0] === 0,
    'reopened: Find "orchard" finds 1, on the scanned page',
    JSON.stringify(hits)
  );
  hits = await find(page, 'quince');
  check(
    hits.length === 1 && hits[0] === 3,
    'reopened: Find "quince" finds 1, on the stamped scan',
    JSON.stringify(hits)
  );
  for (const word of ['0001234', 'confidential']) {
    hits = await find(page, word);
    check(
      hits.length === 1 && hits[0] === 3,
      `reopened: Find "${word}" finds 1 (the stamp isn't added again)`,
      JSON.stringify(hits)
    );
  }
  const after = await texts(page);
  check(
    JSON.stringify(after.slice(1, 3)) === JSON.stringify(typedBefore),
    'reopened: the typed pages’ text is as it was (no OCR text added)',
    JSON.stringify(after).slice(0, 240)
  );

  /* OCR again: every page has text now ---------------------------------- */
  const opened = await openOcr(page);
  check(opened === 'ok', 'OCR again on the OCR’d file', opened);
  const done = await runOcr(page);
  check(
    /^Every page already has text/.test(done),
    'it says every page already has text, so no text was added',
    done
  );
  await sleep(1000);
  for (const word of ['orchard', 'quince', '0001234']) {
    hits = await find(page, word);
    check(
      hits.length === 1,
      `Find "${word}" still finds 1`,
      JSON.stringify(hits)
    );
  }
} catch (e) {
  failures++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  if (failures) console.log(logs.slice(-20).join('\n'));
  await app.close();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
