/**
 * Page changes keep page labels, form fields, links and bookmarks right:
 *   node bench/check-page-ops.mjs
 * An 8-page document with page labels (i ii iii, 1 2 3, A-1 A-2), form
 * fields on several pages (one field with widgets on two pages, a group of
 * two on one page, a check box), links on page 1 and two bookmarks:
 * - Page thumbnails: Delete page 3 (its fields, the bookmark's destination
 *   and the link to it go), Insert blank page after page 2 (it carries on
 *   i ii iii), Move up the page labelled 1 (it joins the roman pages), a
 *   form PDF dropped on the thumbnails (its fields join the form: one with
 *   the name of a field of another kind gets a name of its own)
 * - Organize pages: Cut (Ctrl+X) the page with the check box, Paste
 *   (Ctrl+V) it after the last page: its field comes back, once
 * - each change on screen: the page count; then Save As, read with pdf-lib:
 *   the page order, the labels, every field with its widgets on the right
 *   pages, none orphaned, the text fields still fill in, the check box still
 *   checked, the link and bookmark to the deleted page dropped (the
 *   bookmark kept), the others going to their pages
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
} = require('../../node_modules/pdf-lib');

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'page-ops');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const N = PDFName.of;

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
    await sleep(150);
  }
  return false;
};

/* The document: page i is (400 + i) points wide, to tell pages apart ---- */
const COUNT = 8;
const fixture = join(root, 'Labelled form.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < COUNT; i++) {
    const p = doc.addPage([400 + i, 560]);
    p.drawText(`Page ${i + 1}`, { x: 30, y: 480, size: 40, font });
  }
  const ctx = doc.context;
  const pages = doc.getPages();
  const form = doc.getForm();
  const text = (name, value, ...on) => {
    const f = form.createTextField(name);
    f.setText(value);
    on.forEach((i, k) =>
      f.addToPage(pages[i], { x: 30, y: 300 - 40 * k, width: 200, height: 24 })
    );
  };
  text('name', 'Ada', 0);
  text('both', 'shared', 1, 4);
  text('addr.street', 'Main St', 2);
  text('addr.city', 'Springfield', 2);
  const agree = form.createCheckBox('agree');
  agree.check();
  agree.addToPage(pages[5], { x: 30, y: 300, width: 20, height: 20 });
  text('last', 'end', 7);
  // Labels i ii iii, 1 2 3, A-1 A-2
  doc.catalog.set(
    N('PageLabels'),
    ctx.obj({
      Nums: [
        0,
        { S: 'r' },
        3,
        { S: 'D' },
        6,
        { S: 'D', P: PDFString.of('A-') },
      ],
    })
  );
  // Page 1: links to page 3 and page 7
  const link = (to, y) =>
    ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [30, y, 200, y + 24],
        Border: [0, 0, 0],
        P: pages[0].ref,
        Dest: [pages[to].ref, 'Fit'],
      })
    );
  const annots = pages[0].node.lookup(N('Annots'));
  annots.push(link(2, 100));
  annots.push(link(6, 140));
  // Bookmarks to page 3 and page 7
  const outlines = ctx.nextRef();
  const one = ctx.register(
    ctx.obj({
      Title: PDFHexString.fromText('Address page'),
      Parent: outlines,
      Dest: [pages[2].ref, 'Fit'],
    })
  );
  const two = ctx.register(
    ctx.obj({
      Title: PDFHexString.fromText('Appendix'),
      Parent: outlines,
      Prev: one,
      Dest: [pages[6].ref, 'Fit'],
    })
  );
  ctx.lookup(one).set(N('Next'), two);
  ctx.assign(
    outlines,
    ctx.obj({ Type: 'Outlines', First: one, Last: two, Count: 2 })
  );
  doc.catalog.set(N('Outlines'), outlines);
  writeFileSync(fixture, await doc.save());
}
/** A 1-page form PDF (900 pt wide) to drop: a field of its own, and a text
 *  field named as the document's check box */
const dropB64 = await (async () => {
  const doc = await PDFDocument.create();
  const p = doc.addPage([900, 560]);
  const form = doc.getForm();
  const a = form.createTextField('dropped');
  a.setText('from the drop');
  a.addToPage(p, { x: 30, y: 300, width: 200, height: 24 });
  const b = form.createTextField('agree');
  b.setText('not a check box');
  b.addToPage(p, { x: 30, y: 250, width: 200, height: 24 });
  return Buffer.from(await doc.save()).toString('base64');
})();

const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: out } });
const { page } = app;
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(`${m.type()}: ${m.text().slice(0, 300)}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.setViewport({ width: 1600, height: 1000 });

await app.openFile(fixture);
check(
  !!(await until(
    page,
    () => window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
  )),
  'the document opened'
);
await sleep(1500);

const total = () =>
  page.evaluate(
    () => window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total
  );
const steps = () =>
  page.evaluate(
    () =>
      window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
  );
/** A change is done: one more Undo step and this many pages */
const changed = async (before, pages) =>
  !!(await until(
    page,
    ({ before, pages }) =>
      (window.__acro.undoState(window.__acro.viewer.current)?.undo.length ??
        0) > before &&
      window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total ===
        pages &&
      !document.querySelector('#doc-stage.is-loading'),
    { before, pages },
    60000
  ));

/* Page thumbnails ------------------------------------------------------ */
await page.evaluate(() =>
  document
    .querySelector('#right-rail [data-panel="sidebar-panel:thumbnails"]')
    .click()
);
await sleep(2500);
/** In the page: the thumbnail of page n (1-based), found by its place in
 *  the list (its caption is the page's label: i, ii, 1, A-1…) */
await page.evaluate(() => {
  window.__findThumb = (n) => {
    const v = window.__acro.viewer;
    let found = null;
    let scroller = null;
    const nums = [];
    const walk = (root) => {
      for (const el of root.querySelectorAll('div')) {
        if (
          el.style.position !== 'absolute' ||
          !el.querySelector(':scope > div > img') ||
          !el.querySelector(':scope > div > span')
        )
          continue;
        const p = v.thumbPage(v.current, parseFloat(el.style.top));
        if (p == null) continue;
        nums.push(p + 1);
        scroller ??= el.parentElement?.parentElement;
        if (p + 1 === n) found = el;
      }
      for (const el of root.querySelectorAll('*'))
        if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(document);
    window.__thumbNums = nums;
    return { found, scroller, nums };
  };
});
/** Thumbnail n's image: its middle and top, scrolled into view */
const thumb = async (n) => {
  for (let tries = 0; tries < 30; tries++) {
    const r = await page.evaluate((n) => {
      const { found: item, scroller, nums } = window.__findThumb(n);
      const found = item?.querySelector('img');
      if (!scroller) return null;
      const box = scroller.getBoundingClientRect();
      if (found) {
        const r = found.getBoundingClientRect();
        if (r.top >= box.top && r.bottom <= box.bottom)
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y };
        scroller.scrollTop +=
          r.top < box.top ? r.top - box.top - 20 : r.bottom - box.bottom + 20;
        return 'scrolled';
      }
      scroller.scrollTop += nums.length && Math.max(...nums) < n ? 300 : -300;
      return 'scrolled';
    }, n);
    if (r && r !== 'scrolled') return r;
    await sleep(300);
  }
  console.log(
    `     (thumbnail ${n} not found; shown: ${await page.evaluate(() => window.__thumbNums?.join())})`
  );
  return null;
};
/** Right-click thumbnail n and pick a menu item */
async function pageMenu(n, item) {
  const t = await thumb(n);
  if (!t) return false;
  await page.mouse.click(t.x, t.y, { button: 'right' });
  await sleep(400);
  const { ok, items } = await page.evaluate((item) => {
    const all = [...document.querySelectorAll('.popover .menu-item')];
    const b = all.find((b) => b.textContent.trim() === item && !b.disabled);
    b?.click();
    return { ok: !!b, items: all.map((b) => b.textContent.trim()).join(' | ') };
  }, item);
  if (!ok) {
    console.log(`     (no "${item}" in the menu of page ${n}: ${items})`);
    await page.keyboard.press('Escape');
  }
  return ok;
}

let before = await steps();
check(
  await pageMenu(3, 'Delete page'),
  'Delete page (page 3, with the address fields)'
);
check(await changed(before, 7), 'Delete: 7 pages', String(await total()));
await sleep(1500);

before = await steps();
check(
  await pageMenu(2, 'Insert blank page after'),
  'Insert blank page after page 2'
);
check(await changed(before, 8), 'Insert: 8 pages', String(await total()));
await sleep(1500);

before = await steps();
check(await pageMenu(4, 'Move up'), 'Move up page 4 (the page labelled 1)');
check(await changed(before, 8), 'Move: still 8 pages');
await sleep(1500);

// A form PDF dropped before page 7 (the page labelled A-1)
before = await steps();
{
  const t = await thumb(7);
  await page.evaluate(
    (b64, n) => {
      const target = window.__findThumb(n).found.querySelector('img');
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(
        new File([bytes], 'Dropped form.pdf', { type: 'application/pdf' })
      );
      const r = target.getBoundingClientRect();
      const at = { clientX: r.x + r.width / 2, clientY: r.y + 4 };
      for (const type of ['dragenter', 'dragover', 'drop'])
        target.dispatchEvent(
          new DragEvent(type, {
            dataTransfer: dt,
            bubbles: true,
            cancelable: true,
            composed: true,
            ...at,
          })
        );
    },
    dropB64,
    7
  );
  check(!!t, 'thumbnail 7 found for the drop');
}
check(
  await changed(before, 9),
  'Drop a form PDF before page 7: 9 pages',
  String(await total())
);
await sleep(1500);

/* Organize pages: Cut and Paste ---------------------------------------- */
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
  inp.value = 'Organize pages';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await s(300);
  const t = [...document.querySelectorAll('#left-panel .lp-tool')]
    .filter((x) => x.getClientRects().length)
    .find((x) => x.textContent.trim() === 'Organize pages');
  t?.click();
  return !!t;
});
check(opened, 'Organize pages opens');
check(
  !!(await until(
    page,
    () => document.querySelectorAll('.og-cell').length === 9
  )),
  'its grid shows the 9 pages'
);
await sleep(1000);
// (the page with the check box is the 6th now: 0 1 3 blank 4 5 …)
before = await steps();
await page.click('.og-cell[data-index="5"]');
await sleep(200);
await page.keyboard.down(MOD);
await page.keyboard.press('x');
await page.keyboard.up(MOD);
check(
  await changed(before, 8),
  'Ctrl+X cuts the page with the check box',
  String(await total())
);
await until(
  page,
  () =>
    document.querySelectorAll('.og-cell').length === 8 &&
    !document.querySelector('.og.is-busy')
);
await sleep(800);
before = await steps();
await page.click('.og-cell[data-index="7"]');
await sleep(200);
await page.keyboard.down(MOD);
await page.keyboard.press('v');
await page.keyboard.up(MOD);
check(
  await changed(before, 9),
  'Ctrl+V pastes it after the last page',
  String(await total())
);
await until(
  page,
  () =>
    document.querySelectorAll('.og-cell').length === 9 &&
    !document.querySelector('.og.is-busy')
);
await sleep(1000);

/* Save, then read the file ------------------------------------------- */
await page.keyboard.down(MOD);
await page.keyboard.down('Shift');
await page.keyboard.press('s');
await page.keyboard.up('Shift');
await page.keyboard.up(MOD);
await until(
  page,
  () => /Saved /.test(document.querySelector('#toasts')?.textContent ?? ''),
  undefined,
  30000
);
const files = readdirSync(out).filter((f) => f.endsWith('.pdf'));
check(files.length === 1, 'Save As saved the document', files.join());

/** Every page's label (a small reader of /PageLabels: S, P, St) */
function labelsOf(doc) {
  const root = doc.catalog.lookup(N('PageLabels'));
  if (!(root instanceof PDFDict)) return null;
  const nums = root.lookup(N('Nums'));
  const rules = [];
  for (let i = 0; i + 1 < nums.size(); i += 2)
    rules.push({ at: nums.lookup(i).asNumber(), d: nums.lookup(i + 1) });
  rules.sort((a, b) => a.at - b.at);
  const roman = (n) => {
    const t = [
      [10, 'x'],
      [9, 'ix'],
      [5, 'v'],
      [4, 'iv'],
      [1, 'i'],
    ];
    let s = '';
    for (const [v, r] of t)
      while (n >= v) {
        s += r;
        n -= v;
      }
    return s;
  };
  return doc.getPages().map((_, i) => {
    const r = [...rules].reverse().find((r) => r.at <= i);
    if (!r) return String(i + 1);
    const style = r.d.lookup(N('S'))?.decodeText?.() ?? '';
    const prefix = r.d.lookup(N('P'))?.decodeText?.() ?? '';
    const st = r.d.lookup(N('St'));
    const n = (st instanceof PDFNumber ? st.asNumber() : 1) + i - r.at;
    return prefix + (style === 'r' ? roman(n) : style === 'D' ? String(n) : '');
  });
}

if (files.length) {
  const saved = await PDFDocument.load(readFileSync(join(out, files[0])));
  const ids = saved.getPages().map((p) => Math.round(p.getSize().width) - 400);
  // 0 1 3 (blank, 401 wide) 4 900 6 7 5
  const want = [0, 1, 3, 1, 4, 500, 6, 7, 5];
  check(
    JSON.stringify(ids) === JSON.stringify(want),
    'the pages are in order: 1 2 4 (blank) 5 (dropped) 7 8 6',
    ids.join()
  );
  const labels = labelsOf(saved);
  check(
    JSON.stringify(labels) ===
      JSON.stringify(['i', 'ii', 'iii', 'iv', '1', '2', 'A-1', 'A-2', 'A-3']),
    'the labels: i ii iii iv (the moved page joined them), 1 2, A-1 A-2 A-3 (the pasted page carries on)',
    labels?.join(' ')
  );
  const refs = saved.getPages().map((p) => p.ref);
  const form = saved.getForm();
  const where = {};
  for (const f of form.getFields())
    where[f.getName()] = f.acroField
      .getWidgets()
      .map((w) => ids[refs.indexOf(w.P())] ?? -1);
  const wantFields = {
    name: [0],
    both: [1, 4],
    last: [7],
    dropped: [500],
    agree_2: [500],
    agree: [5],
  };
  check(
    JSON.stringify(Object.keys(where).sort()) ===
      JSON.stringify(Object.keys(wantFields).sort()) &&
      Object.entries(wantFields).every(
        ([k, v]) => JSON.stringify(where[k]) === JSON.stringify(v)
      ),
    'every field\'s widgets are on the right pages (the address fields went with page 3; the dropped "agree" text field is agree_2; the cut check box came back once)',
    JSON.stringify(where)
  );
  // No widget outside the form, none of the form's off the pages
  const inForm = new Set();
  for (const f of form.getFields())
    for (const w of f.acroField.getWidgets())
      inForm.add(saved.context.getObjectRef(w.dict));
  let orphans = 0;
  for (const p of saved.getPages()) {
    const a = p.node.lookup(N('Annots'));
    if (a instanceof PDFArray)
      for (const r of a.asArray()) {
        const d = saved.context.lookup(r);
        if (
          d instanceof PDFDict &&
          d.get(N('Subtype')) === N('Widget') &&
          !inForm.has(r)
        )
          orphans++;
      }
  }
  const offPage = Object.values(where)
    .flat()
    .filter((i) => i === -1).length;
  check(
    orphans === 0 && offPage === 0,
    'no widget is orphaned',
    `${orphans} outside the form, ${offPage} off the pages`
  );
  let filled = false;
  try {
    check(
      form.getTextField('both').getText() === 'shared' &&
        form.getTextField('dropped').getText() === 'from the drop' &&
        form.getCheckBox('agree').isChecked(),
      'the values are kept (the pasted check box still checked)'
    );
    for (const k of ['name', 'both', 'last', 'dropped', 'agree_2'])
      form.getTextField(k).setText(`filled ${k}`);
    const again = await PDFDocument.load(await saved.save());
    filled = ['name', 'both', 'last', 'dropped', 'agree_2'].every(
      (k) => again.getForm().getTextField(k).getText() === `filled ${k}`
    );
  } catch (e) {
    console.log(e);
  }
  check(filled, 'the text fields fill in');
  const links = saved
    .getPage(0)
    .node.lookup(N('Annots'))
    .asArray()
    .map((r) => saved.context.lookup(r))
    .filter((d) => d.get(N('Subtype')) === N('Link'));
  check(
    links.length === 1 &&
      ids[refs.indexOf(links[0].lookup(N('Dest')).get(0))] === 6,
    'the link to the deleted page went; the link to page 7 goes to it (now page 7 of 9)',
    String(links.length)
  );
  const outline = saved.catalog.lookup(N('Outlines'));
  const one = outline.lookup(N('First'));
  const two = one.lookup(N('Next'));
  check(
    one.lookup(N('Title')).decodeText() === 'Address page' &&
      !one.has(N('Dest')) &&
      !one.has(N('A')),
    'the bookmark to the deleted page is kept, without a destination'
  );
  check(
    ids[refs.indexOf(two.lookup(N('Dest')).get(0))] === 6,
    'the other bookmark goes to its page'
  );
}

/* Extract page: the new document keeps the page's label ------------- */
if (files.length) {
  const saved = await PDFDocument.load(readFileSync(join(out, files[0])));
  const all = labelsOf(saved) ?? [];
  // (a page labelled A-…, else any whose label isn't its number)
  let i = all.findIndex((l) => l.startsWith('A-'));
  if (i < 0) i = all.findIndex((l, k) => l !== String(k + 1));
  const n = i + 1;
  const tabsBefore = await page.evaluate(
    () => document.querySelectorAll('.tab').length
  );
  check(
    i >= 0 && (await pageMenu(n, 'Extract page')),
    `Extract page ${n} (labelled ${all[i]})`
  );
  const opened = await until(
    page,
    (count) => document.querySelectorAll('.tab').length > count,
    tabsBefore,
    20000
  );
  check(!!opened, 'Extract page: a new tab opens');
  await sleep(1500);
  await page.keyboard.down(MOD);
  await page.keyboard.down('Shift');
  await page.keyboard.press('s');
  await page.keyboard.up('Shift');
  await page.keyboard.up(MOD);
  const name = await until(
    page,
    () => {
      const t = document.querySelector('#toasts')?.textContent ?? '';
      return /Saved .*\(page \d+\)/.test(t) ? t : null;
    },
    undefined,
    30000
  );
  const more = readdirSync(out).filter(
    (f) => f.endsWith('.pdf') && f !== files[0]
  );
  check(more.length === 1, 'Extract page: Save As saves it', String(name));
  if (more.length) {
    const one = await PDFDocument.load(readFileSync(join(out, more[0])));
    const got = labelsOf(one);
    check(
      one.getPageCount() === 1 && got?.[0] === all[i],
      'Extract page: the page keeps its label',
      JSON.stringify({ want: all[i], got })
    );
  }
}

const crashed = logs.filter((l) =>
  /memory access out of bounds|null function|RuntimeError/i.test(l)
);
check(
  !crashed.length,
  'no engine crash in the log',
  crashed.slice(0, 3).join(' | ')
);
if (failures) console.log(logs.slice(-30).join('\n'));
await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
