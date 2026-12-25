/**
 * The rest of scanning, in the real app with the stand-in scanners and real
 * clicks:
 *  - settings shown per scanner (hidden, not greyed out): a one-sided gray
 *    feeder with a resolution range, a network flatbed; every settings
 *    group; Black and white (threshold), custom size (in and mm)
 *  - presets: choosing one, Save as preset…, remembered next time; the main
 *    menu's Create PDF from scanner ▸ a preset scans at once
 *  - Insert pages from scanner (page thumbnails' menu) at page N and
 *    before the first page
 *  - Append to a PDF that isn't open, with nothing open (the Browse…
 *    button, through PAPERWING_TEST_OPEN; the file dialog cancelled first):
 *    it opens with the pages added, unsaved; the file on disk is untouched
 *  - Save multiple files (PAPERWING_TEST_FOLDER): pages per file, prefix
 *  - Recognize text right after scanning: the text is in the PDF
 *  - All tools: Create a PDF ▸ Scanner, Convert ▸ Create PDF from, tool
 *    search; Scan & OCR's start page; Enhance scanned pages (and Ctrl+Z)
 *  - Import from a scanner app: files appear as they're written
 *  - Add by IP address; a scan recovered after a crash
 *  - Reorder (#58): the pages strip's menu with the mouse and the keys,
 *    Scan reverse sides after it, a rescan after it, the PDF's page order
 *    (SCAN_SHOTS=<folder>: the menu open, light and dark)
 *   node bench/check-scan-more.mjs
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  appendFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import * as L from './scan-bench-lib.mjs';
import * as P from './scan-pdf-check.mjs';
import { launch } from './harness.mjs';

const require = createRequire(import.meta.url);
const { encodePng, render, pageContent } = require('../scan-test.cjs');
const { check, until, sleep, click, press, choose, dialog } = L;
const TMP = process.env.BENCH_TMP || tmpdir();
const work = mkdtempSync(join(TMP, 'pw-scan-more-'));

/** A 4-page A4 document (pages say their number) */
async function fixture(name, { comment = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 4; n++)
    doc
      .addPage([595, 842])
      .drawText(`Fixture page ${n}`, { x: 72, y: 760, size: 28, font });
  if (comment) {
    // A red square comment on page 1 (COMMENT_AT, in page points)
    const ap = doc.context.register(
      doc.context.stream('1 0 0 rg 0 0 100 100 re f', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 100, 100],
      })
    );
    const annot = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Square',
      Rect: [250, 400, 350, 500],
      F: 4,
      AP: { N: ap },
    });
    doc
      .getPage(0)
      .node.set(
        PDFName.of('Annots'),
        doc.context.obj([doc.context.register(annot)])
      );
  }
  const file = join(work, name);
  writeFileSync(file, await doc.save());
  return file;
}
/** A picture of a page with these lines printed on it, for the glass */
async function printedPage(lines) {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  GlobalFonts.registerFromPath(
    fileURLToPath(
      new URL(
        '../../src/acro/fonts/fallback/LiberationSans-Regular.ttf',
        import.meta.url
      )
    ),
    'Printed'
  );
  // (the stand-in's paper is 6 in wide)
  const canvas = createCanvas(1800, 2400);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1800, 2400);
  ctx.fillStyle = '#111';
  ctx.font = '58px Printed';
  lines.forEach((line, k) => ctx.fillText(line, 200, 400 + k * 110));
  const file = join(work, 'printed.png');
  writeFileSync(file, canvas.toBuffer('image/png'));
  return file;
}
const sha = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');

/** The open document's bytes, from the viewer */
async function docBytes(page) {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const bytes = new Uint8Array(await v.exportBytes(v.current));
    let s = '';
    for (let k = 0; k < bytes.length; k += 0x8000)
      s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
}
/** Page 1's own content (no comments drawn) at the comment's middle:
 *  [r, g, b] */
async function contentAtComment(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
  }).promise;
  const p = await doc.getPage(1);
  const viewport = p.getViewport({ scale: 1 });
  const canvas = createCanvas(
    Math.ceil(viewport.width),
    Math.ceil(viewport.height)
  );
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await p.render({
    canvas,
    canvasContext: ctx,
    viewport,
    annotationMode: pdfjs.AnnotationMode.DISABLE,
  }).promise;
  const [x, y] = viewport.convertToViewportPoint(300, 450);
  const px = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
  const annots = (await p.getAnnotations()).filter(
    (a) => a.subtype === 'Square'
  ).length;
  await doc.destroy();
  return { rgb: [px[0], px[1], px[2]], annots };
}
async function pdfText(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
  }).promise;
  let text = '';
  for (let n = 1; n <= doc.numPages; n++)
    text +=
      (await (await doc.getPage(n)).getTextContent()).items
        .map((i) => i.str)
        .join(' ') + '\n';
  await doc.destroy();
  return text;
}

/** What's under a point, through the viewer's shadow roots (a short
 *  description, for when a right-click doesn't open the page's menu) */
const underPoint = (page, at) =>
  page.evaluate(({ x, y }) => {
    let e = document.elementFromPoint(x, y);
    while (e?.shadowRoot) {
      const d = e.shadowRoot.elementFromPoint(x, y);
      if (!d || d === e) break;
      e = d;
    }
    const path = [];
    for (let n = e; n && path.length < 5; n = n.parentElement)
      path.push(
        `${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}${typeof n.className === 'string' && n.className ? '.' + n.className.split(' ')[0] : ''}`
      );
    return `(${Math.round(x)}, ${Math.round(y)}) of ${innerWidth}×${innerHeight}: ${path.join(' < ')}`;
  }, at);

/** The page thumbnail n (the viewer's sidebar), for a right-click: scrolled
 *  into view, and the one really under the pointer there (the thumbnails
 *  are drawn again after a page is inserted, and the list scrolls to it) */
async function thumb(page, n) {
  await page.evaluate((n) => {
    const walk = (root) => {
      for (const el of root.querySelectorAll('div'))
        if (
          el.style.position === 'absolute' &&
          el.textContent.trim() === String(n) &&
          el.querySelector('img')
        ) {
          el.querySelector('img').scrollIntoView({ block: 'nearest' });
          return true;
        }
      for (const el of root.querySelectorAll('*'))
        if (el.shadowRoot && walk(el.shadowRoot)) return true;
      return false;
    };
    walk(document);
  }, n);
  await sleep(500);
  return page.evaluate((n) => {
    const deepAt = (x, y) => {
      let e = document.elementFromPoint(x, y);
      while (e?.shadowRoot) {
        const d = e.shadowRoot.elementFromPoint(x, y);
        if (!d || d === e) break;
        e = d;
      }
      return e;
    };
    const out = [];
    const walk = (root) => {
      for (const el of root.querySelectorAll('div'))
        if (
          el.style.position === 'absolute' &&
          el.textContent.trim() === String(n) &&
          el.querySelector('img')
        ) {
          const r = el.querySelector('img').getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          out.push({ ...at, under: el.contains(deepAt(at.x, at.y)) });
        }
      for (const el of root.querySelectorAll('*'))
        if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(document);
    return out.find((t) => t.under) ?? out[0] ?? null;
  }, n);
}

/** Right-click on a thumbnail, then Insert pages from scanner… (asked
 *  again if the menu didn't open: the viewer may still be settling) */
let lastMenu = [];
async function fromPageMenu(at) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await until(
      page,
      () => document.querySelector('.popover .menu-item'),
      undefined,
      5000
    );
    lastMenu = await page.evaluate(() =>
      [...document.querySelectorAll('.popover .menu-item')].map((b) =>
        b.textContent.trim()
      )
    );
    if (await click(page, '.popover .menu-item', 'Insert pages from scanner'))
      return true;
    if (!lastMenu.length)
      lastMenu = [`no menu; under the pointer ${await underPoint(page, at)}`];
    await page.keyboard.press('Escape');
    await sleep(1000);
  }
  return false;
}

const pageSizes = async (page) =>
  PDFDocument.load(await docBytes(page)).then((d) =>
    d.getPages().map((p) => Math.round(p.getWidth()))
  );

const doc1 = await fixture('Four pages.pdf', { comment: true });
const watchDir = join(work, 'scanner app');
const outDir = join(work, 'out');
mkdirSync(watchDir);
mkdirSync(outDir);

/* Settings per scanner, and every group -------------------------------- */
let app = await L.start({ PAPERWING_TEST_FOLDER: outDir });
let { page } = app;
check(await L.openDialog(page), 'the scan dialog opens');
await choose(page, 'Scanner', 'Paperwing Test Feeder');
await L.waitReady(page);
let d = await dialog(page);
check(d.sources === null, 'a feeder-only scanner: no Source');
check(
  JSON.stringify(d.sides) === JSON.stringify(['Front sides', 'Both sides']),
  'Pages: both sides (through Scan reverse sides)',
  JSON.stringify(d.sides)
);
check(
  JSON.stringify(d.colors) === JSON.stringify(['Greyscale', 'Black and white']),
  'only its color modes (no Autodetect without color)',
  JSON.stringify(d.colors)
);
check(
  d.dpi.at(-1) === 'Custom…',
  'a resolution range: Custom…',
  JSON.stringify(d.dpi)
);
check(
  !d.buttons.includes('Preview'),
  'no Preview button (hidden, not greyed out)'
);
check(
  /only a document feeder/.test(
    await page.evaluate(
      () => document.querySelector('.dlg-scan .sp-message')?.textContent ?? ''
    )
  ),
  'and the preview pane says this scanner only has a feeder'
);
await choose(page, 'Resolution', 'Custom…');
check(
  (await L.shows(page, ['Custom resolution (dpi)']))['Custom resolution (dpi)'],
  'Custom… asks for the resolution'
);
await L.setValue(page, 'Custom resolution (dpi)', 350);
check(
  /350 dpi/.test((await dialog(page)).summary),
  'and uses it',
  (await dialog(page)).summary
);

await choose(page, 'Scanner', 'Paperwing Network Scanner');
await L.waitReady(page);
d = await dialog(page);
check(
  d.sides === null && d.sources === null,
  'a network flatbed: no Pages group at all'
);
check(
  d.colors.includes('Black and white'),
  'black and white anyway (made so after the scan)'
);
check(d.previewTab, 'it can preview');

await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await choose(page, 'Colour mode', 'Black and white');
check(
  (await L.shows(page, ['Threshold']))['Threshold'],
  'Black and white shows the threshold'
);
await choose(page, 'Colour mode', 'Greyscale');
check(
  !(await L.shows(page, ['Threshold']))['Threshold'],
  'other modes hide it'
);
await choose(page, 'Paper size', 'Custom size');
let shown = await L.shows(page, ['Width', 'Height', 'Units', 'Orientation']);
check(
  shown.Width && shown.Height && shown.Units && !shown.Orientation,
  'Custom size: width × height and units',
  JSON.stringify(shown)
);
await L.setValue(page, 'Width', 5);
await L.setValue(page, 'Height', 7);
await choose(page, 'Units', 'mm');
const mm = await page.evaluate(() => [
  document.querySelector('.dlg-scan input[aria-label="Width"]').value,
  document.querySelector('.dlg-scan input[aria-label="Height"]').value,
]);
check(mm.join() === '127,178', 'switching to mm converts the size', mm.join());
await choose(page, 'Paper size', 'A5');
check(
  (await L.shows(page, ['Orientation']))['Orientation'],
  'a paper size shows its orientation'
);
for (const title of ['Clean-up', 'File size']) {
  const closed = await page.evaluate(
    (t) =>
      [...document.querySelectorAll('.dlg-scan .sd-toggle')]
        .find((b) => b.textContent.trim() === t)
        ?.getAttribute('aria-expanded'),
    title
  );
  check(closed === 'false', `${title} starts closed`);
  await L.openGroup(page, title);
}
shown = await L.shows(page, [
  'Deskew (straighten crooked pages)',
  'Auto-crop to the page edges',
  'Background removal',
  'Descreen (printed photos, magazines)',
  'Text sharpening',
  'Despeckle (remove stray dots)',
  'Remove blank pages',
  'Remove edge shadows',
  'Auto-rotate pages (finds upside-down text)',
  'Rotate all pages',
  'File size and quality',
  'Colour and greyscale compression',
  'Compress after scanning (Compress a PDF)',
]);
check(
  Object.values(shown).every(Boolean),
  'every clean-up and file size setting',
  JSON.stringify(shown)
);
const deskewOn = await page.evaluate(
  () =>
    document.querySelector(
      '.dlg-scan input[aria-label="Deskew (straighten crooked pages)"]'
    ).checked
);
check(deskewOn, 'Deskew is on to begin with');
await choose(page, 'Rotate all pages', '180°');
await choose(page, 'Background removal', 'Medium');
await L.tick(page, 'Despeckle (remove stray dots)', true);
await L.setValue(page, 'File size and quality', 0.2);
await choose(page, 'Colour and greyscale compression', 'ZIP (lossless)');
await choose(page, 'Paper size', 'Letter');
await press(page, 'Scan');
await L.waitIdle(page);
d = await dialog(page);
check(d.thumbs === 1, 'scans with all of them', d.status);

/* Presets ------------------------------------------------------------------ */
await press(page, 'Cancel');
await press(page, 'Discard 1 page');
await L.openDialog(page);
await choose(page, 'Preset', 'Black and white document');
d = await dialog(page);
check(
  d.colors &&
    (await page.evaluate(() => {
      const s = document.querySelector(
        '.dlg-scan select[aria-label="Colour mode"]'
      );
      return s.options[s.selectedIndex].textContent;
    })) === 'Black and white',
  'Black and white document: black and white',
  d.summary
);
await click(page, '.dlg-scan .sd-link', 'Save as preset');
await until(page, () =>
  document.querySelector('[aria-label="Save as preset"]')
);
await page.type('[aria-label="Preset name"]', 'Receipts');
await click(page, '[aria-label="Save as preset"] .accent-btn', 'Save');
d = await dialog(page);
check(
  d.preset === 'Receipts' && d.presets.includes('Receipts'),
  'Save as preset… adds it, chosen',
  JSON.stringify(d.presets)
);
await press(page, 'Cancel');
await until(page, () => !document.querySelector('.dlg-scan'));
await L.openDialog(page);
check(
  (await dialog(page)).preset === 'Receipts',
  'the preset is remembered next time'
);
await press(page, 'Cancel');
await until(page, () => !document.querySelector('.dlg-scan'));
// Main menu ▸ Create PDF from scanner ▸ a preset: scans at once
await click(page, '#menu-btn');
await until(page, () => document.querySelector('.menu .menu-item'));
await click(page, '.menu .menu-item', 'Create PDF from scanner');
const presetItems = await until(page, () => {
  const items = [...document.querySelectorAll('.menu .menu-item')].map((m) =>
    m.textContent.trim()
  );
  return items.includes('Greyscale document') && items;
});
check(
  presetItems && presetItems[0] === 'Scan…',
  'the main menu lists Scan… and the presets',
  JSON.stringify(presetItems)
);
await click(page, '.menu .menu-item', 'Greyscale document');
await until(
  page,
  () => document.querySelectorAll('.dlg-scan .sr-page').length > 0,
  undefined,
  30000
);
await L.waitIdle(page);
d = await dialog(page);
check(
  d?.thumbs >= 1 && d.preset === 'Greyscale document',
  'a preset from the menu scans straight away',
  `${d?.thumbs} ${d?.preset}`
);
await press(page, 'Cancel');
await press(
  page,
  (await dialog(page)).buttons.find((b) => b.startsWith('Discard'))
);

/* Save multiple files ------------------------------------------------------ */
await L.openDialog(page);
await choose(page, 'Preset', 'My settings');
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Document feeder');
await choose(page, 'Pages', 'Both sides');
await click(page, '.dlg-scan .pd-radio', 'Save multiple files');
shown = await L.shows(page, ['Pages per file', 'File name prefix']);
check(
  shown['Pages per file'] && shown['File name prefix'],
  'Save multiple files: pages per file, prefix, folder'
);
await L.setValue(page, 'Pages per file', 2);
await L.setValue(page, 'File name prefix', 'Batch');
await click(page, '.dlg-scan .sd-sub .pill-btn', 'Choose');
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(page, () => !document.querySelector('.dlg-scan'), undefined, 30000);
// (now: it's gone after four seconds, and reading the files can take longer)
const saidWhere = await until(
  page,
  () =>
    /Saved 3 files/.test(document.querySelector('#toasts')?.textContent ?? ''),
  undefined,
  4000
);
const files = readdirSync(outDir).sort();
check(
  JSON.stringify(files) ===
    JSON.stringify(['Batch 1.pdf', 'Batch 2.pdf', 'Batch 3.pdf']),
  '6 pages, 2 per file: Batch 1-3.pdf in the chosen folder',
  JSON.stringify(files)
);
const counts = await Promise.all(
  files.map(async (f) =>
    (await PDFDocument.load(readFileSync(join(outDir, f)))).getPageCount()
  )
);
check(counts.join() === '2,2,2', 'two pages each', counts.join());
// Which pages went where, by the stand-in's page labels (sheet and side;
// sheet 2's back comes out blank)
const inFiles = [];
for (const f of files) {
  const bytes = readFileSync(join(outDir, f));
  const got = [];
  for (let k = 0; k < 2; k++)
    got.push(
      P.labelText(P.readLabel(await P.renderPage(bytes, k, 50))).replace(
        '↓',
        ''
      )
    );
  inFiles.push(got.join('+'));
}
const s = parseInt(inFiles[0], 10);
check(
  inFiles.join(' | ') === `${s}F+${s}B | ${s + 1}F+blank | ${s + 2}F+${s + 2}B`,
  'each file has its two pages, in order',
  inFiles.join(' | ')
);
check(saidWhere, 'and the notice says where');
await app.close();

/* Insert pages at page N; append to a PDF that isn't open ----------------- */
app = await L.start({ PAPERWING_TEST_OPEN: doc1 });
page = app.page;
const diskBefore = sha(doc1);
await app.openFile(doc1);
await until(
  page,
  () => window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 4
);
await page.evaluate(() =>
  document
    .querySelector('#right-rail [data-panel="sidebar-panel:thumbnails"]')
    .click()
);
await sleep(2500);
// (page 1's thumbnail: in view on any screen)
const t1 = await thumb(page, 1);
check(!!t1, 'page thumbnails shown');
check(
  await fromPageMenu(t1),
  "the page's menu: Insert pages from scanner…",
  lastMenu.join(' | ')
);
await L.waitReady(page);
d = await dialog(page);
check(
  d.title === 'Insert pages from scanner',
  'the dialog says what it will do'
);
const insertAt = await page.evaluate(() => ({
  pos: document.querySelector('.dlg-scan select[aria-label="Location"]').value,
  page: document.querySelector('.dlg-scan select[aria-label="Page"]').value,
  n: document.querySelector('.dlg-scan input[aria-label="Page number"]').value,
}));
check(
  insertAt.pos === 'after' && insertAt.page === 'number' && insertAt.n === '1',
  'Insert Pages: after page 1 (the one clicked)',
  JSON.stringify(insertAt)
);
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await choose(page, 'Paper size', 'Letter');
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 5,
  undefined,
  30000
);
let sizes = await pageSizes(page);
check(
  sizes.join() === '595,612,595,595,595',
  'the scanned (Letter) page is page 2',
  sizes.join()
);
// (the thumbnails are drawn again with the new page: find page 1's again)
await sleep(1500);
const t1again = (await thumb(page, 1)) ?? t1;
check(
  await fromPageMenu(t1again),
  "the page's menu again, after inserting",
  lastMenu.join(' | ')
);
check(!!(await L.waitReady(page)), 'Insert pages from scanner opens again');
await choose(page, 'Location', 'Before');
await choose(page, 'Page', 'First');
check(
  !(await L.shows(page, ['Page number']))['Page number'],
  'First: no page number'
);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 6,
  undefined,
  30000
);
sizes = await pageSizes(page);
check(
  sizes.join() === '612,595,612,595,595,595',
  'before the first page',
  sizes.join()
);
// Close it (discarding) so Browse… opens it fresh
await page.evaluate(() => window.__acro && null);
await app.close();

// (the file dialog: cancelled the first time, then the PDF)
app = await L.start({ PAPERWING_TEST_OPEN: `:cancel|${doc1}` });
page = app.page;
check(await L.openDialog(page), 'with no document open');
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await click(page, '.dlg-scan .pd-radio', 'Append to file');
const appendRow = () =>
  page.evaluate(() => {
    const s = document.querySelector(
      '.dlg-scan select[aria-label="File to append to"]'
    );
    const row = s.closest('.sd-sub');
    const shown = (e) =>
      !!e && e.getBoundingClientRect().width > 0 && !e.closest('[hidden]');
    return {
      list: shown(s) ? [...s.options].map((o) => o.textContent) : null,
      chosen: shown(s) ? s.options[s.selectedIndex]?.textContent : null,
      none: [...row.querySelectorAll('span')].find(shown)?.textContent ?? null,
      browse: shown(
        [...row.querySelectorAll('button')].find(
          (b) => b.textContent === 'Browse…'
        )
      ),
    };
  });
let row = await appendRow();
// (Browse… was a choice in the list, already chosen when nothing else was
// listed: choosing it again did nothing, and the file dialog never opened)
check(
  row.list === null && row.none === 'No file chosen' && row.browse,
  'Append to file with nothing open: No file chosen, and a Browse… button',
  JSON.stringify(row)
);
await click(page, '.dlg-scan .sd-sub button', 'Browse…');
await sleep(1500);
row = await appendRow();
check(
  row.list === null && row.none === 'No file chosen',
  'the file dialog cancelled: still no file chosen',
  JSON.stringify(row)
);
check(
  !(await dialog(page)).buttons.includes('Browse…') &&
    !!(await L.waitReady(page, 2000)),
  'and the dialog carries on (Scan still there)'
);
await click(page, '.dlg-scan .sd-sub button', 'Browse…');
const browsed = await until(page, () => {
  const s = document.querySelector(
    '.dlg-scan select[aria-label="File to append to"]'
  );
  return (
    s.options[s.selectedIndex]?.textContent.includes('(not open)') &&
    s.options[s.selectedIndex].textContent
  );
});
check(
  browsed === 'Four pages.pdf (not open)',
  'Browse… picks a PDF that isn’t open',
  browsed
);
await click(page, '.dlg-scan .sd-sub button', 'Browse…');
await sleep(1500);
row = await appendRow();
check(
  JSON.stringify(row.list) === JSON.stringify(['Four pages.pdf (not open)']),
  'the same PDF picked again is listed once',
  JSON.stringify(row.list)
);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 5,
  undefined,
  30000
);
let info = await L.docInfo(page);
check(
  info.name === 'Four pages.pdf' && info.pages === 5 && info.dirty,
  'it opens with the page added at the end, unsaved',
  JSON.stringify(info)
);
check(sha(doc1) === diskBefore, 'the file on disk is untouched');
await L.undo(page);
check(
  !!(await until(
    page,
    () =>
      window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 4
  )),
  'Ctrl+Z takes the page out'
);
await app.close();

/* Recognize text right after scanning --------------------------------------- */
// (PAPERWING_TEST_OPEN: if Enhance scanned pages ever asked for a file
// instead of using the open document, it gets this one, and the check below
// fails; never a real file dialog)
const decoy = await fixture('Picked instead.pdf');
// (printed words on the glass: the stand-in's own blocky letters are read
// by luck)
const PRINTED = [
  'The quick brown fox jumps over the lazy dog',
  'while the harbour office counts the parcels',
  'that arrived on Monday from the northern islands.',
];
app = await L.start({
  PAPERWING_TEST_OPEN: decoy,
  PAPERWING_SCAN_TEST_GLASS: await printedPage(PRINTED),
  PAPERWING_SCAN_TEST_MAX_DPI: '200',
});
page = app.page;
await L.openDialog(page);
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await choose(page, 'Paper size', 'Letter');
await choose(page, 'Colour mode', 'Greyscale');
await L.tick(page, 'Recognize text (OCR)', true);
check(
  (await L.shows(page, ['Language']))['Language'],
  'Recognize text: its language'
);
await choose(page, 'Language', 'English');
await press(page, 'Scan');
await L.waitIdle(page);
const recognizing = () =>
  until(
    page,
    () =>
      /Recognizing/.test(
        document.querySelector('.dlg-scan .sd-status')?.textContent ?? ''
      ),
    undefined,
    15000
  );
await press(page, 'Scan is complete');
await recognizing();
// Stop while it's recognized: it stops, the page stays, and it can go on
await press(page, 'Stop');
check(
  await until(
    page,
    () =>
      /^Stopped/.test(
        document.querySelector('.dlg-scan .sd-status')?.textContent ?? ''
      ) && document.querySelectorAll('.dlg-scan .sr-page').length === 1,
    undefined,
    5000
  ),
  'Stop while recognizing text stops it, and the scanned page stays'
);
await press(page, 'Scan is complete');
await recognizing();
await until(
  page,
  () => !document.querySelector('.dlg-scan'),
  undefined,
  180000
);
await until(page, () =>
  /^Scan /.test(
    document.querySelector('#tabs .tab.is-active')?.textContent.trim() ?? ''
  )
);
await sleep(1500);
const text = await pdfText(await docBytes(page));
const unread = PRINTED.join(' ')
  .match(/\w+/g)
  .filter((w) => !new RegExp(`\\b${w}\\b`).test(text));
check(
  unread.length === 0,
  'the new document has the scanned text in it',
  text.slice(0, 120).replace(/\s+/g, ' ')
);

/* PDF/A, and Compress a PDF after scanning ------------------------------------ */
await L.openDialog(page);
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await L.tick(page, 'Recognize text (OCR)', false);
await L.tick(page, 'Make PDF/A compliant', true);
await L.openGroup(page, 'File size');
await L.tick(page, 'Compress after scanning (Compress a PDF)', true);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(page, () => !document.querySelector('.dlg-scan'), undefined, 30000);
const pdfaTab = await until(
  page,
  () =>
    /^Scan /.test(
      document.querySelector('#tabs .tab.is-active')?.textContent.trim() ?? ''
    ) &&
    !/PDF.A compliant/.test(
      document.querySelector('#toasts')?.textContent ?? ''
    )
      ? document.querySelector('#tabs .tab.is-active').textContent
      : null,
  undefined,
  120000
);
await sleep(2000);
const pdfaBytes = (await docBytes(page)).toString('latin1');
check(
  !!pdfaTab && /pdfaid:part/.test(pdfaBytes),
  'Make PDF/A compliant: the new document says it is PDF/A',
  String(/pdfaid:part.{0,20}/.exec(pdfaBytes)?.[0] ?? (await L.toasts(page)))
);
const compressOpen = await until(
  page,
  () =>
    [...document.querySelectorAll('.lp-title, .fh-title')].some((t) =>
      /Compress/.test(t.textContent)
    ),
  undefined,
  20000
);
check(!!compressOpen, 'Compress after scanning: Compress a PDF opens on it');
// PDF/A's other parts: the output intent with its color profile, and the
// XMP metadata (a full validation needs veraPDF, not here)
check(
  /\/OutputIntents/.test(pdfaBytes) &&
    /GTS_PDFA/.test(pdfaBytes) &&
    /\/DestOutputProfile/.test(pdfaBytes) &&
    /\/Type\s*\/Metadata/.test(pdfaBytes),
  'PDF/A: an output intent with its color profile, and XMP metadata'
);
await click(page, '[aria-label="Back to tools"]');
await sleep(500);
// Add metadata: Edit metadata opens on the new scan
await L.openDialog(page);
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Flatbed');
await L.tick(page, 'Make PDF/A compliant', false);
await L.openGroup(page, 'File size');
await L.tick(page, 'Compress after scanning (Compress a PDF)', false);
await L.tick(page, 'Add metadata (document properties)', true);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(page, () => !document.querySelector('.dlg-scan'), undefined, 30000);
const metaOpen = await until(
  page,
  () =>
    [...document.querySelectorAll('.lp-title, .fh-title')].some((t) =>
      /metadata/i.test(t.textContent)
    ),
  undefined,
  20000
);
check(!!metaOpen, 'Add metadata: Edit metadata opens on the new scan');
await click(page, '[aria-label="Back to tools"]');
await sleep(500);

/* All tools, search, Scan & OCR, Enhance -------------------------------------- */
await click(page, '#gb-tabs [data-panel="convert"]');
await sleep(500);
const convert = await page.evaluate(() =>
  [...document.querySelectorAll('.lp-tool')]
    .filter((t) => t.offsetParent)
    .map((t) => t.textContent.trim())
);
check(
  convert.includes('Scanner'),
  'Convert ▸ Create PDF from: Scanner',
  JSON.stringify(convert.slice(0, 12))
);
await click(page, '#gb-tabs [data-panel="all"]');
await sleep(400);
await click(page, '.lp-section', 'Create a PDF');
await sleep(300);
const all = await page.evaluate(() =>
  [...document.querySelectorAll('.lp-tool')]
    .filter((t) => t.offsetParent)
    .map((t) => t.textContent.trim())
);
check(all.includes('Scanner'), 'All tools ▸ Create a PDF ▸ Scanner');
check(all.includes('Scan & OCR'), 'All tools ▸ Scan & OCR');
/** Types into the tool search that's shown (each tab has its own panel) */
const search = async (q) => {
  const box = await page.evaluate(() => {
    const i = [...document.querySelectorAll('.lp-search input')].find(
      (x) => x.offsetParent
    );
    i.value = '';
    i.dispatchEvent(new Event('input', { bubbles: true }));
    // (focused for sure: on the Mac runner the click sometimes left focus on
    // the page, and the letters typed became shortcuts: C opened Crop PDF)
    i.focus();
    const r = i.getBoundingClientRect();
    return { x: r.x + 20, y: r.y + r.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await page.keyboard.type(q);
  await sleep(300);
  return page.evaluate(() =>
    [...document.querySelectorAll('.lp-tool')]
      .filter((t) => t.offsetParent)
      .map((t) => t.textContent.trim())
  );
};
let found = await search('scanner');
check(
  found.includes('Scanner'),
  'tool search "scanner": Scanner',
  JSON.stringify(found)
);
found = await search('scan');
check(
  ['Scanner', 'Scan & OCR', 'Enhance scanned pages'].every((t) =>
    found.includes(t)
  ),
  'tool search "scan": Scanner, Scan & OCR, Enhance scanned pages',
  JSON.stringify(found)
);
await click(page, '.lp-tool', 'Scan & OCR');
const tiles = await until(page, () => {
  const d = document.querySelector('.dlg-scan-ocr');
  return d && [...d.querySelectorAll('.so-title')].map((t) => t.textContent);
});
check(
  JSON.stringify(tiles) ===
    JSON.stringify([
      'Select a file',
      'Scan a document',
      'Enhance scanned pages',
    ]),
  'Scan & OCR: the start page',
  JSON.stringify(tiles)
);
check(
  /Select a file or scan a document to recognize text/.test(
    await page.evaluate(
      () => document.querySelector('.dlg-scan-ocr').textContent
    )
  ),
  'with its words'
);
await click(page, '.so-tile', 'Scan a document');
await L.waitReady(page);
check(
  await page.evaluate(
    () =>
      document.querySelector(
        '.dlg-scan input[aria-label="Recognize text (OCR)"]'
      ).checked
  ),
  'Scan a document: the scan dialog with Recognize text on'
);
await press(page, 'Cancel');
await until(page, () => !document.querySelector('.dlg-scan'));
// Enhance a document with several pages: the 4-page one, open and shown
await app.openFile(doc1);
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 4,
  undefined,
  20000
);
await sleep(1000);
const before = await L.pageCount(page);
const bytesBefore = (await docBytes(page)).length;
// With a full-page tool open on it (Crop PDF), Enhance still works on the
// document: the tool closes. (Enhance used to ask for a file then: the
// macOS runner hit it when a stray C opened Crop PDF.)
const tabsBefore = await page.evaluate(
  () => document.querySelectorAll('#tabs .tab').length
);
await search('crop');
await click(page, '.lp-tool', 'Crop PDF');
// (2.0: Crop PDF is a native tool in the left panel; Back to tools
// closes it and shows the list again)
const cropOpen = await until(
  page,
  () =>
    [...document.querySelectorAll('.lp-head-tool .lp-title')].some(
      (t) => t.offsetParent && /Crop/.test(t.textContent)
    ),
  undefined,
  20000
);
check(!!cropOpen, 'Crop PDF open on it');
await page.evaluate(() =>
  [...document.querySelectorAll('.lp-head-tool button')]
    .find(
      (b) => b.offsetParent && b.getAttribute('aria-label') === 'Back to tools'
    )
    ?.click()
);
await sleep(500);
const enhanceFound = await search('enhance');
await click(page, '.lp-tool', 'Enhance scanned pages');
await until(
  page,
  () => document.querySelector('.dlg-enhance'),
  undefined,
  10000
);
const enhanceFor = await page.evaluate(
  () => document.querySelector('.dlg-enhance')?.textContent ?? ''
);
check(
  /Four pages/.test(enhanceFor) && !/Picked instead/.test(enhanceFor),
  'Enhance scanned pages: its choices, for the open document',
  `${JSON.stringify(enhanceFound)}; ${enhanceFor.slice(0, 80) || 'no dialog'}`
);
check(
  await page.evaluate(
    (n) =>
      !document.querySelector('#tool-full .fh-title') &&
      document.querySelectorAll('#tabs .tab').length === n,
    tabsBefore
  ),
  'and Crop PDF closed, no file opened instead'
);
await click(page, '.dlg-enhance .accent-btn', 'Enhance');
const enhanced = await until(
  page,
  () =>
    /Enhanced the scanned pages/.test(
      document.querySelector('#toasts')?.textContent ?? ''
    ),
  undefined,
  60000
);
info = await L.docInfo(page);
check(
  !!enhanced && info.dirty && info.pages === before,
  'it changes the pages, unsaved',
  JSON.stringify(info)
);
const enhancedBytes = await docBytes(page);
const changed = enhancedBytes.length;
// Its pages had text: it's part of the picture now, and it says so, with
// Recognize text to make it searchable again
const textNote = await page.evaluate(() =>
  [...document.querySelectorAll('#toasts .toast')]
    .filter((t) => /now part of the picture/.test(t.textContent))
    .map((t) => t.querySelector('button')?.textContent ?? '')
);
check(
  textNote.length === 1 && textNote[0] === 'Recognize text',
  'it says the text is part of the picture now, with Recognize text',
  JSON.stringify(textNote)
);
// The comment stays a comment, and isn't drawn into the picture as well
// (it showed twice, and moving it left a copy behind)
const atComment = await contentAtComment(enhancedBytes);
check(
  atComment.annots === 1 &&
    !(atComment.rgb[0] > 200 && atComment.rgb[1] < 80 && atComment.rgb[2] < 80),
  'the comment stays a comment, not also drawn into the picture',
  JSON.stringify(atComment)
);
await L.undo(page);
await sleep(1500);
const back = (await docBytes(page)).length;
// (the pages drawn as pictures are bigger than the text ones they replaced)
check(
  changed > bytesBefore * 1.5 && back < changed * 0.6,
  'Ctrl+Z undoes it',
  `${bytesBefore} -> ${changed} -> ${back}`
);
await app.close();

/* Import from a scanner app; add by IP address; recovered after a crash --- */
const profile = mkdtempSync(join(TMP, 'pw-scan-profile-'));
app = await launch({
  profile,
  env: { PAPERWING_SCAN_TEST: '1', PAPERWING_TEST_FOLDER: watchDir },
});
page = app.page;
await sleep(2500);
await L.openDialog(page);
await choose(page, 'Scanner', 'Import from a scanner app…');
d = await dialog(page);
check(
  d.sides === null && d.colors === null,
  'Import from a scanner app: no scanner settings'
);
await click(page, '.dlg-scan .sd-folder .pill-btn', 'Choose');
await until(page, () =>
  /Waiting for new scans/.test(
    document.querySelector('.dlg-scan .sd-status').textContent
  )
);
// A scanner app saving a picture, then a PDF in pieces
const img = render(
  pageContent(1, { sheet: 1, side: 'front', blank: false, width: 8.5 }),
  { x: 0, y: 0, width: 8.5, height: 11 },
  60,
  { color: 'gray' }
);
writeFileSync(join(watchDir, 'scan 001.png'), img.png);
const pdf = readFileSync(doc1);
const half = Math.floor(pdf.length / 2);
writeFileSync(join(watchDir, 'scan 002.pdf'), pdf.subarray(0, half));
await until(
  page,
  () => document.querySelectorAll('.dlg-scan .sr-page').length >= 1,
  undefined,
  15000
);
await sleep(2500);
check(
  (await dialog(page)).thumbs === 1,
  'a new picture shows; a half-written PDF waits',
  `${(await dialog(page)).thumbs}`
);
appendFileSync(join(watchDir, 'scan 002.pdf'), pdf.subarray(half));
await until(
  page,
  () => document.querySelectorAll('.dlg-scan .sr-page').length === 5,
  undefined,
  15000
);
check(
  (await dialog(page)).thumbs === 5,
  'then its 4 pages',
  `${(await dialog(page)).thumbs}`
);
await press(page, 'Scan is complete');
await until(
  page,
  () =>
    window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total === 5,
  undefined,
  30000
);
check((await L.docInfo(page)).pages === 5, 'they make one new document');
void encodePng;

check(
  await L.openDialog(page),
  'the scan dialog opens again',
  JSON.stringify(await dialog(page))
);
await click(page, '.dlg-scan .sd-link', 'Add by IP address');
await until(page, () =>
  document.querySelector('[aria-label="Add a network scanner"]')
);
await page.type('[aria-label="IP address or host name"]', '10.0.0.250');
await click(page, '[aria-label="Add a network scanner"] .accent-btn', 'Add');
const refused = await until(
  page,
  () =>
    document.querySelector('[aria-label="Add a network scanner"] .sd-status')
      ?.textContent
);
check(
  /No scanner answered at 10\.0\.0\.250/.test(refused ?? ''),
  'an address where nothing answers says so',
  refused
);
await page.$eval(
  '[aria-label="IP address or host name"]',
  (i) => (i.value = '')
);
await page.type('[aria-label="IP address or host name"]', '192.0.2.44');
await click(page, '[aria-label="Add a network scanner"] .accent-btn', 'Add');
await until(
  page,
  () => !document.querySelector('[aria-label="Add a network scanner"]')
);
await L.waitReady(page);
check(
  (await dialog(page)).scanner === 'Network scanner at 192.0.2.44',
  'Add by IP address adds it and chooses it',
  (await dialog(page)).scanner
);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan is complete');
await until(
  page,
  () =>
    /^Scan /.test(
      document.querySelector('#tabs .tab.is-active')?.textContent.trim() ?? ''
    ),
  undefined,
  30000
);
await sleep(6000); // (the recovery copy is written a few seconds in)
const kept = () => {
  try {
    return readdirSync(join(profile, 'Unsaved'));
  } catch (e) {
    return e.code;
  }
};
const keptBefore = kept();
app.child.kill('SIGKILL');
await new Promise((r) => app.child.once('exit', r));
app = await launch({ profile, env: { PAPERWING_SCAN_TEST: '1' } });
page = app.page;
const recovered = await until(
  page,
  () =>
    /Recovered \d documents?/.test(
      document.querySelector('#toasts')?.textContent ?? ''
    ),
  undefined,
  20000
);
const names = await page.evaluate(() =>
  [...document.querySelectorAll('#tabs .tab')].map((t) => t.textContent.trim())
);
const came = !!recovered && names.some((n) => /^Scan \d{4}/.test(n));
check(
  came,
  'after a crash, the unsaved scans come back',
  JSON.stringify(
    came
      ? names
      : {
          names,
          keptBefore,
          keptAfter: kept(),
          said: await page.$eval('#toasts', (t) => t.textContent),
        }
  )
);
await app.close();

/* Reorder (#58): the pages strip's menu, with the mouse and the keys; the
   order checked in the PDF made, by what each page says ------------------- */
// (the second one-sided pass gets the stack turned over: its backs, last
// sheet first, as when fronts and backs are scanned as two batches)
app = await L.start({
  PAPERWING_SCAN_TEST_STACK: 'turn',
  PAPERWING_SCAN_TEST_BLANK: 'none',
  PAPERWING_SCAN_TEST_SKEW: 'none',
});
page = app.page;
const order = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.dlg-scan .sr-page')].map((p) =>
      Number(p.dataset.id)
    )
  );
const reorderBtn = () =>
  page.evaluate(() => {
    const b = document.querySelector('.dlg-scan .sd-reorder');
    return (
      b && {
        shown: b.getBoundingClientRect().width > 0,
        disabled: b.disabled,
        expanded: b.getAttribute('aria-expanded'),
        popup: b.getAttribute('aria-haspopup'),
        focused: document.activeElement === b,
      }
    );
  });
const menuItems = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.popover .menu-item')].map((m) => ({
      name: m.getAttribute('aria-label'),
      hint:
        document.getElementById(m.getAttribute('aria-describedby'))
          ?.textContent ?? '',
      role: m.getAttribute('role'),
    }))
  );
const menuOpen = () =>
  page.evaluate(() => !!document.querySelector('.popover .menu-item'));
const focusedName = () =>
  page.evaluate(
    () =>
      document.activeElement?.getAttribute('aria-label') ??
      document.activeElement?.textContent.trim()
  );
/** Reorder ▸ an item, with the mouse */
async function reorderBy(label) {
  await click(page, '.dlg-scan .sd-reorder');
  await until(
    page,
    () => document.querySelector('.popover .menu-item'),
    undefined,
    5000
  );
  const ok = await click(page, '.popover .menu-item', label);
  await sleep(200);
  return ok;
}
const pick = (ids, at) => at.map((k) => ids[k]);
check(await L.openDialog(page), '(reorder) the dialog opens');
await choose(page, 'Scanner', 'Paperwing Test Scanner');
await L.waitReady(page);
await choose(page, 'Source', 'Document feeder');
await choose(page, 'Pages', 'Front sides');
await choose(page, 'Paper size', 'Letter');
await choose(page, 'Colour mode', 'Greyscale');
let rb = await reorderBtn();
check(
  !!rb && !rb.shown,
  'Reorder: not shown before there are pages',
  JSON.stringify(rb)
);
await press(page, 'Scan');
await L.waitIdle(page);
await press(page, 'Scan more pages');
await L.waitIdle(page);
// 1F 2F 3F, then 3B 2B 1B
const scanned = await order();
d = await dialog(page);
check(
  scanned.length === 6,
  'fronts, then the backs as a batch of their own: 6 pages',
  `${scanned.length}`
);
check(
  d.buttons.includes('Scan reverse sides'),
  '(the backs’ one-sided pass: Scan reverse sides offered for it)',
  JSON.stringify(d.buttons)
);
rb = await reorderBtn();
check(
  rb.shown && !rb.disabled && rb.popup === 'menu' && rb.expanded === 'false',
  'Reorder shown with the pages: a menu button, available',
  JSON.stringify(rb)
);
// The menu, with the mouse
await click(page, '.dlg-scan .sd-reorder');
await until(
  page,
  () => document.querySelector('.popover .menu-item'),
  undefined,
  5000
);
const items = await menuItems();
check(
  items.map((i) => i.name).join() ===
    'Interleave,Deinterleave,Alternate interleave,Alternate deinterleave,Reverse order' &&
    items.every((i) => i.role === 'menuitem' && i.hint.length > 8),
  'its items, each saying what it does',
  JSON.stringify(items)
);
check(
  /backs in reverse order/.test(items[2]?.hint ?? ''),
  'Alternate interleave: for fronts and backs scanned as two batches, backs in reverse order',
  items[2]?.hint
);
check(
  (await reorderBtn()).expanded === 'true',
  'the button says its menu is open'
);
if (process.env.SCAN_SHOTS)
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      localStorage.setItem('paperwing:theme', theme);
      window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    }, theme);
    await sleep(500);
    await page.screenshot({
      path: join(process.env.SCAN_SHOTS, `reorder-menu-${theme}.png`),
    });
  }
await click(page, '.popover .menu-item', 'Alternate interleave');
await sleep(200);
const woven = pick(scanned, [0, 5, 1, 4, 2, 3]);
check(
  JSON.stringify(await order()) === JSON.stringify(woven),
  'Alternate interleave: each back after its front',
  `${await order()}`
);
d = await dialog(page);
check(
  /^Pages interleaved, the second half last to first\./.test(d.status),
  'the status says what happened',
  d.status
);
check(
  !d.buttons.includes('Scan reverse sides'),
  'the backs’ pass split up: Scan reverse sides no longer offered (it would weave in the wrong place)',
  JSON.stringify(d.buttons)
);
rb = await reorderBtn();
check(
  rb.focused && rb.expanded === 'false',
  'the menu closes; focus is back on Reorder',
  JSON.stringify(rb)
);
// Undone from the keyboard (a page missing from the batch)
await page.keyboard.press('Enter');
await until(
  page,
  () => document.querySelector('.popover .menu-item'),
  undefined,
  5000
);
check(
  (await focusedName()) === 'Interleave',
  'Reorder opened with Enter: the first item has focus',
  await focusedName()
);
await page.keyboard.press('ArrowDown', { delay: 30 });
await page.keyboard.press('ArrowDown', { delay: 30 });
await page.keyboard.press('ArrowDown', { delay: 30 });
check(
  (await focusedName()) === 'Alternate deinterleave',
  'the arrow keys move through the items',
  await focusedName()
);
await page.keyboard.press('Enter');
await sleep(300);
check(
  JSON.stringify(await order()) === JSON.stringify(scanned),
  'Alternate deinterleave undoes it exactly',
  `${await order()}`
);
d = await dialog(page);
check(
  /^Pages deinterleaved, the even pages last to first\./.test(d.status),
  'and says so',
  d.status
);
check(
  d.buttons.includes('Scan reverse sides'),
  'the backs’ pass together again: Scan reverse sides back',
  JSON.stringify(d.buttons)
);
check((await reorderBtn()).focused, 'focus back on Reorder');
await page.keyboard.press('Enter');
await until(
  page,
  () => document.querySelector('.popover .menu-item'),
  undefined,
  5000
);
await page.keyboard.press('Escape');
await sleep(300);
rb = await reorderBtn();
check(
  !(await menuOpen()) && !!(await dialog(page)) && rb.focused,
  'Escape closes just the menu (not the dialog); focus back on Reorder',
  JSON.stringify(rb)
);
// The others, with the mouse
await reorderBy('Interleave');
check(
  JSON.stringify(await order()) ===
    JSON.stringify(pick(scanned, [0, 3, 1, 4, 2, 5])),
  'Interleave: A1 B1 A2 B2…',
  `${await order()}`
);
await reorderBy('Deinterleave');
check(
  JSON.stringify(await order()) === JSON.stringify(scanned),
  'Deinterleave undoes it',
  `${await order()}`
);
await reorderBy('Reverse order');
d = await dialog(page);
check(
  JSON.stringify(await order()) === JSON.stringify([...scanned].reverse()) &&
    /^Page order reversed\./.test(d.status),
  'Reverse order: last page first',
  `${await order()} ${d.status}`
);
await reorderBy('Reverse order');
// Rescan after a reorder: the new page takes that page's place
await reorderBy('Alternate interleave');
await page.hover('.dlg-scan .sr-page:nth-child(2)');
check(
  await click(page, '.dlg-scan .sr-tool', 'Rescan page 2'),
  'Rescan page 2 (after reordering)'
);
await L.waitIdle(page);
const afterRescan = await order();
check(
  afterRescan.length === 6 &&
    !scanned.includes(afterRescan[1]) &&
    JSON.stringify(pick(afterRescan, [0, 2, 3, 4, 5])) ===
      JSON.stringify(pick(woven, [0, 2, 3, 4, 5])),
  'the rescanned page stays page 2',
  `${afterRescan}`
);
// Scan is complete: the PDF's pages in this order, by what each says
const reordered = await L.complete(page, 6);
const said = [];
for (let k = 0; k < 6; k++)
  said.push(P.labelText(P.readLabel(await P.renderPage(reordered, k, 50))));
check(
  said.join() === '1F,4F,2F,2B,3F,3B',
  'the PDF: each back after its front, the rescanned sheet as page 2',
  said.join()
);
await app.close();

/* A scanner slow to get ready (a stuck driver) doesn't hold the dialog -- */
app = await L.start({ PAPERWING_SCAN_TEST_SLOW: 'Paperwing Test Scanner' });
page = app.page;
const openSlow = async () => {
  await click(page, '#create-btn');
  await until(page, () => document.querySelector('.menu .menu-item'));
  await click(page, '.menu .menu-item', 'From scanner');
  // (whichever scanner it starts on, the slow one is chosen)
  await until(page, () =>
    document.querySelector('.dlg-scan select[aria-label="Scanner"] option')
  );
  await until(
    page,
    () =>
      !document.querySelector('.dlg-scan select[aria-label="Scanner"]').disabled
  );
  if ((await dialog(page)).scanner !== 'Paperwing Test Scanner')
    await choose(page, 'Scanner', 'Paperwing Test Scanner');
  return until(page, () =>
    /Getting the scanner ready/.test(
      document.querySelector('.dlg-scan .sd-status')?.textContent ?? ''
    )
  );
};
check(!!(await openSlow()), 'a slow scanner: "Getting the scanner ready…"');
await press(page, 'Cancel');
check(
  !!(await until(
    page,
    () => !document.querySelector('.dlg-scan'),
    undefined,
    3000
  )),
  'Cancel closes the dialog while it waits'
);
check(!!(await openSlow()), 'opened again, still waiting for the slow scanner');
const free = await page.evaluate(() => {
  const d = document.querySelector('.dlg-scan');
  const link = [...d.querySelectorAll('.sd-link')].find((b) =>
    b.textContent.startsWith('Add by IP')
  );
  return (
    !d.querySelector('select[aria-label="Scanner"]').disabled &&
    !!link &&
    !link.disabled
  );
});
check(
  free,
  'meanwhile another scanner can be chosen, or one added by IP address'
);
await choose(page, 'Scanner', 'Paperwing Test Feeder');
check(
  !!(await L.waitReady(page, 8000)),
  'another scanner is ready without waiting for the slow one'
);
await sleep(31000); // (the slow scanner's late answer arrives)
const after = await dialog(page);
check(
  after?.scanner === 'Paperwing Test Feeder' &&
    !!after.colors &&
    !after.colors.includes('Colour'),
  "the slow scanner's late answer doesn't replace the chosen one's (the feeder's gray and B&W only)",
  JSON.stringify({ scanner: after?.scanner, colors: after?.colors })
);
await app.close();

L.finish();
