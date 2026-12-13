/**
 * Prepare a form's Format, Validate, Calculate, tab order and form data,
 * in the real desktop app, as a person would:
 * - a form authored on a three-page PDF (the second page turned): a number
 *   field, a currency field, a date, a percentage, a phone number, a range
 *   check, a sum and a calculation in simplified field notation, the
 *   calculation order, and the tab order set by hand; applied, then Ctrl+Z
 *   and Ctrl+Shift+Z
 * - the saved PDF checked with pdf-lib (/AA scripts, /CO, /Tabs, the
 *   widgets' order), then reopened and filled in: what's typed formatted,
 *   letters refused, a value out of range refused with a message, totals
 *   worked out in order, Tab going in the order set
 * - Prepare a form opened on it again: each field's tabs show what it has
 * - Export data in each format, imported back into a blank copy (Ctrl+Z
 *   takes an import back at once); merging data files into a spreadsheet
 * - a password-protected copy: filled in, its data exported and imported;
 *   Prepare a form says to remove its password first
 * - a form with actions Paperwing has no settings for (Submit form, a
 *   chained format, a hand-edited calculation, focus and checkbox actions)
 *   applied untouched: they come out as they went in; checkbox values
 *   and a field named twice imported, then Ctrl+Z and Ctrl+Shift+Z
 * - 64 pages: Tab from the first page's field to the last page's (not
 *   drawn yet), and Prepare a form lists both
 * - the dialogs in the light theme, and the panel in a small window
 *
 *   node bench/check-form-authoring.mjs
 *
 * Pass/fail; screenshots go to a new $BENCH_TMP/form-authoring-… folder.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
} = require('pdf-lib');

const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'form-authoring-'));
const saves = join(root, 'saves');
const shots = join(root, 'shots');
for (const d of [saves, shots]) mkdirSync(d, { recursive: true });

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
  return ok;
};

/* The PDF to prepare: three pages, the second turned a quarter -------- */
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 3; i++) {
    const p = doc.addPage([612, 792]);
    p.drawText(`Order form, page ${i + 1}`, { x: 60, y: 740, size: 18, font });
    if (i === 1) p.setRotation(degrees(90));
  }
  writeFileSync(join(root, 'Order.pdf'), await doc.save());
}

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: saves } });
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });
// Exported data files (downloads) go into saves/ too, by their own names
{
  const cdp = await app.browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: saves,
  });
}
let nativeDialogs = 0;
page.on('dialog', (d) => {
  nativeDialogs++;
  d.dismiss().catch(() => {});
});

const until = async (fn, arg, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(150);
  }
  return false;
};
const shot = (name) =>
  page.screenshot({ path: join(shots, `${name}.png`) }).catch(() => {});
const press = async (key, mods = []) => {
  for (const m of mods) await page.keyboard.down(m);
  const selectAll = MOD === 'Meta' && key === 'a' && mods.includes(MOD);
  await page.keyboard.press(key, selectAll ? { commands: ['SelectAll'] } : {});
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
};
const untilToast = (re, timeout = 10000) =>
  until(
    (src) =>
      new RegExp(src).test(
        document.querySelector('#toasts')?.textContent ?? ''
      ),
    re.source,
    timeout
  );
const ready = () =>
  until(
    () =>
      !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total &&
      !document.querySelector('#doc-stage.is-loading')
  );

async function openFile(path, name) {
  await app.openFile(path);
  await until(
    (name) =>
      [
        ...document.querySelectorAll(
          '#tabs .tab.is-active, #tabs .tab[aria-selected="true"]'
        ),
      ].some((t) => t.textContent.includes(name)),
    name
  );
  await ready();
  await sleep(1500);
}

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
  await sleep(2000);
  return ok;
}

/** What the open document holds now, read with pdf-lib */
const docBytes = async () => {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const u = new Uint8Array(await v.exportBytes(v.current));
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000)
      s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
};

/* Prepare a form: placing fields --------------------------------------- */

/** Places a field: its type picked in the left panel, then a click on
 *  page `index` at (x, y) points from the page's top left */
async function place(type, index, x, y) {
  await page.evaluate(
    (type) =>
      document
        .querySelector(`#left-panel .tp-tool-btn[data-type="${type}"]`)
        ?.click(),
    type
  );
  await sleep(200);
  const at = await page.evaluate(
    async ({ index, x, y }) => {
      const root = window.__acro.viewer.shadow();
      const layer = root.querySelector(`.ffc-layer[data-page="${index}"]`);
      if (!layer) return null;
      // (the point scrolled to the middle of the viewer: a page can be
      // taller than the window)
      const size = window.__acro.viewer.pageSizes(window.__acro.viewer.current)[
        index
      ];
      let scroller = layer.parentElement;
      while (
        scroller &&
        !(
          scroller.scrollHeight > scroller.clientHeight + 4 &&
          /auto|scroll/.test(getComputedStyle(scroller).overflowY)
        )
      )
        scroller = scroller.parentElement ?? scroller.getRootNode().host;
      const wait = () => new Promise((r) => setTimeout(r, 400));
      layer.scrollIntoView({ block: 'start' });
      await wait();
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        const r0 = layer.getBoundingClientRect();
        const py0 = r0.y + y * (r0.width / size.width);
        scroller.scrollTop += py0 - (sr.y + sr.height / 2);
        await wait();
      }
      const r = layer.getBoundingClientRect();
      const s = r.width / size.width;
      const px = r.x + x * s;
      const py = r.y + y * s;
      const hit = root.elementFromPoint(px, py);
      return { x: px, y: py, onPage: !!hit && layer.contains(hit) };
    },
    { index, x, y }
  );
  if (!at) throw new Error(`page ${index + 1} isn't shown`);
  if (!at.onPage) throw new Error(`page ${index + 1} at ${x},${y} is covered`);
  await page.mouse.click(at.x, at.y);
  await sleep(400);
}

/** The selected field's property with this label: typed into (text),
 *  chosen (select) */
async function setProp(label, value, { type = false } = {}) {
  const found = await page.evaluate(
    ({ label, value, type }) => {
      const rows = [
        ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
      ].filter((r) => r.offsetParent);
      const row = rows.find(
        (r) =>
          r.querySelector(':scope > .tp-label')?.textContent.trim() === label
      );
      const c = row?.querySelector('input, select, textarea');
      if (!c) return false;
      if (type) {
        c.focus();
        c.select?.();
        return 'type';
      }
      c.value = value;
      c.dispatchEvent(
        new Event(c.tagName === 'SELECT' ? 'change' : 'input', {
          bubbles: true,
        })
      );
      c.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    { label, value, type }
  );
  if (found === 'type') {
    await press('a', [MOD]);
    await page.keyboard.type(value);
    await sleep(100);
  }
  if (!found) throw new Error(`no property "${label}"`);
}

const propTab = (name) =>
  page.evaluate((name) => {
    const b = [
      ...document.querySelectorAll('#side-panel .ffp-tabs .tp-seg-btn'),
    ].find((x) => x.textContent.trim() === name);
    b?.click();
    return !!b;
  }, name);

/** Picks a radio button of the shown properties by its label */
const propRadio = (label) =>
  page.evaluate((label) => {
    const l = [
      ...document.querySelectorAll('#side-panel .ffp-props .ffp-radio > label'),
    ].find((x) => x.offsetParent && x.textContent.trim() === label);
    l?.click();
    return !!l;
  }, label);

/** Types into the control under a radio button (its range, script…) */
async function radioInput(label, nth, value) {
  const ok = await page.evaluate(
    ({ label, nth }) => {
      const r = [
        ...document.querySelectorAll('#side-panel .ffp-props .ffp-radio'),
      ].find(
        (x) =>
          x.offsetParent &&
          x.querySelector(':scope > label')?.textContent.trim() === label
      );
      const c = r?.querySelectorAll(
        'input:not([type="radio"]), textarea, select'
      )[nth];
      if (!c) return false;
      c.focus();
      c.select?.();
      return true;
    },
    { label, nth }
  );
  if (!ok) throw new Error(`nothing to type in under "${label}"`);
  await press('a', [MOD]);
  await page.keyboard.type(value);
  await sleep(100);
}

const selectField = (name) =>
  page.evaluate((name) => {
    const b = [...document.querySelectorAll('#side-panel .ffp-row')].find(
      (x) => x.querySelector('.ffp-row-name')?.textContent === name
    );
    b?.click();
    return !!b;
  }, name);

const listNames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#side-panel .ffp-row .ffp-row-name')].map(
      (x) => x.textContent
    )
  );

async function nameIt(name) {
  await propTab('General');
  await setProp('Name', name, { type: true });
}

/** Ticks or clears a checkbox of the shown properties, by its label */
const propCheck = (label, on) =>
  page.evaluate(
    ({ label, on }) => {
      const l = [
        ...document.querySelectorAll('#side-panel .ffp-props label.tp-check'),
      ].find((x) => x.offsetParent && x.textContent.trim() === label);
      const box = l?.querySelector('input');
      if (box && box.checked !== on) box.click();
      return !!box;
    },
    { label, on }
  );

/** A shown property's value, by its label */
const propValue = (label) =>
  page.evaluate((label) => {
    const row = [
      ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
    ]
      .filter((r) => r.offsetParent)
      .find(
        (r) =>
          r.querySelector(':scope > .tp-label')?.textContent.trim() === label
      );
    return row?.querySelector('input, select, textarea')?.value ?? null;
  }, label);

/** The ticked radio button of the shown properties, and what's typed
 *  under it */
const propRadioValue = () =>
  page.evaluate(() => {
    const r = [
      ...document.querySelectorAll('#side-panel .ffp-props .ffp-radio'),
    ].find(
      (x) => x.offsetParent && x.querySelector(':scope > label input')?.checked
    );
    if (!r) return null;
    return {
      label: r.querySelector(':scope > label').textContent.trim(),
      values: [
        ...r.querySelectorAll('input:not([type="radio"]), textarea, select'),
      ].map((c) => c.value),
    };
  });

/** Takes the focus off whatever has it (in the viewer's shadow root too) */
const blur = () =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    // (a field: as clicking the page beside it, which takes the focus)
    const page = a?.closest?.('.pwf-layer')?.parentElement;
    if (page) page.focus();
    else a?.blur?.();
  });

/** The open fd dialog: its text; its OK; its Cancel */
const dialogText = () =>
  page.evaluate(() => document.querySelector('.fd-dialog')?.textContent ?? '');
const dialogShown = () =>
  until(() => !!document.querySelector('.fd-dialog'), undefined, 8000);
const dialogOk = () =>
  page.evaluate(() =>
    document.querySelector('.fd-dialog .accent-btn')?.click()
  );

/** Clicks a button by its text, inside `scope` */
const clickText = (scope, text) =>
  page.evaluate(
    ({ scope, text }) => {
      const b = [...document.querySelectorAll(`${scope} button`)].find(
        (x) => x.getClientRects().length && x.textContent.trim() === text
      );
      b?.click();
      return !!b;
    },
    { scope, text }
  );

/** Back to the tools, saying Discard if asked */
async function closeTool() {
  await page.evaluate(() =>
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click()
  );
  await sleep(600);
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg-backdrop button')]
      .find((b) => /^Discard/.test(b.textContent.trim()))
      ?.click()
  );
  await sleep(600);
}

/** The /AA scripts of each field, read with pdf-lib */
function scriptsOf(doc) {
  const text = (o) =>
    o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';
  const out = {};
  for (const f of doc.getForm().getFields()) {
    const aa = f.acroField.dict.lookup(PDFName.of('AA'));
    const s = {};
    if (aa instanceof PDFDict)
      for (const k of ['K', 'F', 'V', 'C']) {
        const a = aa.lookup(PDFName.of(k));
        if (a instanceof PDFDict) s[k] = text(a.lookup(PDFName.of('JS')));
      }
    out[f.getName()] = s;
  }
  return out;
}
const calcOrderOf = (doc) => {
  const co = doc.catalog
    .lookup(PDFName.of('AcroForm'), PDFDict)
    .lookup(PDFName.of('CO'));
  if (!(co instanceof PDFArray)) return [];
  return co.asArray().map((r) => {
    const d = doc.context.lookup(r, PDFDict);
    const t = d.lookup(PDFName.of('T'));
    return t?.decodeText?.() ?? '';
  });
};
const tabsOf = (doc) =>
  doc.getPages().map((p) => p.node.get(PDFName.of('Tabs'))?.toString() ?? '');
/** The names of a page's widgets, in /Annots order */
const widgetNames = (doc, i) => {
  const names = new Map();
  for (const f of doc.getForm().getFields())
    for (const w of f.acroField.getWidgets()) names.set(w.dict, f.getName());
  const annots = doc.getPage(i).node.Annots();
  return (annots?.asArray() ?? [])
    .map((r) => names.get(doc.context.lookup(r, PDFDict)))
    .filter(Boolean);
};

/* Fill mode: the viewer's form controls ------------------------------- */
const installField = () => {
  window.__field = (name) =>
    [
      ...(window.__acro?.viewer
        ?.shadow()
        ?.querySelectorAll('.pwf-layer [data-element-id]') ?? []),
    ].find((x) => x.getAttribute('name') === name && x.getClientRects().length);
};
await page.evaluateOnNewDocument(installField);
await page.evaluate(installField);
const onPage = (name) =>
  page.evaluate((name) => window.__field(name)?.value ?? null, name);
async function clickField(name) {
  const at = await page.evaluate(async (name) => {
    const c = window.__field(name);
    if (!c) return null;
    c.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 300));
    const r = c.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
  if (!at) throw new Error(`no field ${name} on the page`);
  await page.mouse.click(at.x, at.y);
  await sleep(200);
}
async function typeIn(name, text) {
  await clickField(name);
  await press('a', [MOD]);
  await page.keyboard.type(text);
  await press('Tab');
  await sleep(400);
  // (the field Tab goes to shows its value unformatted)
  await blur();
  await sleep(200);
}
const focusedName = () =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a?.getAttribute?.('name') ?? null;
  });
/** The message dialog's text, once one shows (and closes it) */
async function message(timeout = 8000) {
  const text = await until(
    () =>
      document.querySelector('.dlg[role="alertdialog"] .dlg-body p')
        ?.textContent,
    undefined,
    timeout
  );
  await page.evaluate(() =>
    document.querySelector('.dlg[role="alertdialog"] .accent-btn')?.click()
  );
  await sleep(300);
  return text || null;
}

/** The Form fields panel's More menu: one of its items */
async function formMenu(item) {
  await page.evaluate(() => {
    if (!document.querySelector('#form-panel'))
      document.querySelector('.rr-btn[aria-label="Form fields"]')?.click();
  });
  await until(
    () => !!document.querySelector('#form-panel .fp-more'),
    undefined,
    8000
  );
  await page.evaluate(() =>
    document.querySelector('#form-panel .fp-more')?.click()
  );
  await sleep(300);
  const ok = await page.evaluate((item) => {
    const m = [...document.querySelectorAll('.menu [role^="menuitem"]')].find(
      (x) => x.textContent.trim() === item
    );
    m?.click();
    return !!m;
  }, item);
  if (!ok) throw new Error(`no "${item}" in the Form fields panel's More`);
}
/** Picks `files` in the file chooser that `open` brings up */
async function chooseFiles(open, files) {
  const [chooser] = await Promise.all([
    page.waitForFileChooser({ timeout: 10000 }),
    open(),
  ]);
  if (files) await chooser.accept(files);
  else await chooser.cancel();
}
const waitFile = async (path, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const b = readFileSync(path);
      if (b.length) return b;
    } catch {
      // (not there yet)
    }
    await sleep(200);
  }
  return null;
};

/* ===================================================================== */
try {
  await openFile(join(root, 'Order.pdf'), 'Order.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens');
  check(
    !!(await until(() => !!document.querySelector('#side-panel .ffp'))),
    'its Form fields panel shows beside the document'
  );

  // Page 1: quantity, unit price, subtotal, tax rate, tax, total, a date
  // and a phone number; page 3 (the second is turned): a reference
  const PAGE1 = [
    'qty',
    'price',
    'subtotal',
    'rate',
    'tax',
    'total',
    'when',
    'phone',
  ];
  const spots = [
    [120, 120],
    [330, 120],
    [120, 200],
    [330, 200],
    [120, 280],
    [330, 280],
    [120, 360],
    [330, 360],
  ];
  for (const [i, name] of PAGE1.entries()) {
    await place(name === 'when' ? 'date' : 'text', 0, ...spots[i]);
    await nameIt(name);
  }
  await place('text', 2, 120, 120);
  await nameIt('ref');
  await shot('01-placed');
  check(
    JSON.stringify(await listNames()) === JSON.stringify([...PAGE1, 'ref']),
    'the list shows the fields, named',
    (await listNames()).join(' ')
  );

  /* Format, Validate, Calculate ------------------------------------------ */
  const money = async () => {
    await propTab('Format');
    await setProp('Format category', 'number');
    await setProp('Currency symbol', '$');
  };
  await selectField('qty');
  await propTab('Format');
  await setProp('Format category', 'number');
  await setProp('Decimal places', '0');
  check(
    (await page.evaluate(
      () =>
        document.querySelector('#side-panel .ffp-example-value')?.textContent
    )) === '-1,235',
    'Format shows an example (a negative number) with no decimals',
    await page.evaluate(
      () =>
        document.querySelector('#side-panel .ffp-example-value')?.textContent
    )
  );
  await propTab('Validate');
  check(await propRadio('Field value is in range'), 'Validate offers a range');
  await radioInput('Field value is in range', 0, '1');
  await radioInput('Field value is in range', 1, 'abc');
  check(
    /Type a number/.test(
      await page.evaluate(
        () =>
          document.querySelector('#side-panel .ffp-error:not([hidden])')
            ?.textContent ?? ''
      )
    ),
    'a range bound that is not a number says so'
  );
  await radioInput('Field value is in range', 1, '100');

  await selectField('price');
  await money();
  await setProp('Symbol location', 'before');
  await propCheck('Show parentheses', true);
  check(
    (await page.evaluate(
      () =>
        document.querySelector('#side-panel .ffp-example-value')?.textContent
    )) === '($1,234.56)',
    'a currency and parentheses show in the example',
    await page.evaluate(
      () =>
        document.querySelector('#side-panel .ffp-example-value')?.textContent
    )
  );
  await propCheck('Show parentheses', false);

  await selectField('subtotal');
  await money();
  await propTab('Calculate');
  await propRadio('Simplified field notation');
  await radioInput('Simplified field notation', 0, 'qty * (price');
  check(
    !!(await page.evaluate(
      () =>
        document.querySelector('#side-panel .ffp-error:not([hidden])')
          ?.textContent
    )),
    'a mistake in simplified field notation is pointed out as it is typed'
  );
  await radioInput('Simplified field notation', 0, 'qty * price');

  await selectField('rate');
  await propTab('Format');
  await setProp('Format category', 'percent');
  await setProp('Decimal places', '1');

  await selectField('tax');
  await money();
  await propTab('Calculate');
  await propRadio('Simplified field notation');
  await radioInput('Simplified field notation', 0, 'subtotal * rate');

  await selectField('total');
  await money();
  await propTab('Calculate');
  await propRadio('Value is the');
  await clickText('#side-panel .ffp-props', 'Pick…');
  check(!!(await dialogShown()), 'Pick… lists the fields to choose from');
  await shot('02-pick');
  await page.evaluate(() => {
    for (const l of document.querySelectorAll('.fd-dialog .fd-check'))
      if (['subtotal', 'tax'].includes(l.textContent.trim()))
        l.querySelector('input').click();
  });
  await dialogOk();
  await sleep(300);
  check(
    JSON.stringify(await propRadioValue()) ===
      JSON.stringify({
        label: 'Value is the',
        values: ['SUM', 'subtotal, tax'],
      }),
    'the picked fields are summed',
    JSON.stringify(await propRadioValue())
  );

  await selectField('when');
  await propTab('Format');
  await setProp('Date format', 'custom');
  await setProp('Custom format', 'd mmmm yyyy', { type: true });

  await selectField('phone');
  await propTab('Format');
  await setProp('Format category', 'special');
  await setProp('Special option', 'phone');

  await selectField('ref');
  await propTab('Format');
  await setProp('Format category', 'special');
  await setProp('Special option', 'mask');
  await setProp('Mask', 'AA-999', { type: true });
  await shot('03-format');

  // The calculation order: worked out as the fields were set up; Escape
  // leaves it as it was
  await clickText('#left-panel .ffc-form-actions', 'Calculation order…');
  await dialogShown();
  const listed = await page.evaluate(() =>
    [...document.querySelectorAll('.fd-dialog .fd-order li')].map(
      (li) => li.lastChild.textContent
    )
  );
  check(
    JSON.stringify(listed) === JSON.stringify(['subtotal', 'tax', 'total']),
    'Calculation order lists the calculated fields in order',
    listed.join(' ')
  );
  await press('ArrowDown');
  await press('ArrowUp', ['Alt']);
  await shot('04-calc-order');
  await press('Escape');
  await sleep(300);
  check(!(await page.$('.fd-dialog')), 'Escape closes it, changing nothing');

  // The tab order: by hand; the phone number first on its page
  await page.evaluate(() => {
    const s = document.querySelector('#ffp-tab-order');
    s.value = 'W';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await selectField('phone');
  for (let i = 0; i < 8; i++)
    await page.evaluate(() =>
      document
        .querySelector(
          '#side-panel .ffp-move[aria-label="Move up in the tab order"]'
        )
        ?.click()
    );
  await sleep(200);
  check(
    JSON.stringify(await listNames()) ===
      JSON.stringify([
        'phone',
        'qty',
        'price',
        'subtotal',
        'rate',
        'tax',
        'total',
        'when',
        'ref',
      ]),
    'moving a field up puts it first in the tab order (not past its page)',
    (await listNames()).join(' ')
  );
  await propCheck('Show tab numbers', false);
  await page.evaluate(() =>
    document.querySelector('#ffp-tab-numbers')?.click()
  );
  await sleep(300);
  const badges = await page.evaluate(() =>
    [
      ...window.__acro.viewer
        .shadow()
        .querySelectorAll('.ffc-layer[data-page="0"] .ffc-tab'),
    ].map((b) => b.textContent)
  );
  check(
    badges.length === 8 && badges.includes('1') && badges.includes('8'),
    'Show tab numbers numbers the fields on the page',
    badges.join(' ')
  );
  await shot('05-tab-numbers');

  /* Apply, undo, redo ---------------------------------------------------- */
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  check(
    !!(await untilToast(/Added 9 fields/, 20000)),
    'Apply fields puts them in the document'
  );
  await sleep(800);

  async function checkBytes(label) {
    const doc = await PDFDocument.load(await docBytes());
    const s = scriptsOf(doc);
    check(
      s.qty?.F === 'AFNumber_Format(0, 0, 0, 0, "", true);' &&
        s.qty?.K === 'AFNumber_Keystroke(0, 0, 0, 0, "", true);' &&
        s.qty?.V === 'AFRange_Validate(true, 1, true, 100);',
      `${label}: a number with a range (the standard AF scripts)`,
      JSON.stringify(s.qty)
    );
    check(
      s.price?.F === 'AFNumber_Format(2, 0, 0, 0, "$", true);',
      `${label}: a currency`,
      s.price?.F
    );
    check(
      /^\/\*\* BVCALC qty \* price EVCALC \*\*\/ event\.value = AFMakeNumber\(getField\("qty"\)\.value\) \* AFMakeNumber\(getField\("price"\)\.value\)/.test(
        s.subtotal?.C ?? ''
      ),
      `${label}: simplified field notation, stored the standard way`,
      s.subtotal?.C
    );
    check(
      s.total?.C ===
        'AFSimple_Calculate("SUM", new Array ("subtotal", "tax"));',
      `${label}: a sum`,
      s.total?.C
    );
    check(
      s.rate?.F === 'AFPercent_Format(1, 0);',
      `${label}: a percentage`,
      s.rate?.F
    );
    check(
      s.when?.F === 'AFDate_FormatEx("d mmmm yyyy");' &&
        s.when?.K === 'AFDate_KeystrokeEx("d mmmm yyyy");',
      `${label}: a date of its own format`,
      JSON.stringify(s.when)
    );
    check(
      s.phone?.F === 'AFSpecial_Format(2);' &&
        s.phone?.K === 'AFSpecial_Keystroke(2);',
      `${label}: a phone number`
    );
    check(
      s.ref?.K === 'AFSpecial_KeystrokeEx("AA-999");' && !s.ref?.F,
      `${label}: an arbitrary mask (a keystroke script only, the standard way)`,
      JSON.stringify(s.ref)
    );
    check(
      JSON.stringify(calcOrderOf(doc)) ===
        JSON.stringify(['subtotal', 'tax', 'total']),
      `${label}: the calculation order (/CO)`,
      calcOrderOf(doc).join(' ')
    );
    check(
      JSON.stringify(tabsOf(doc)) === JSON.stringify(['/W', '/W', '/W']),
      `${label}: the tab order is manual on each page (/Tabs /W)`,
      tabsOf(doc).join(' ')
    );
    check(
      JSON.stringify(widgetNames(doc, 0)) ===
        JSON.stringify([
          'phone',
          'qty',
          'price',
          'subtotal',
          'rate',
          'tax',
          'total',
          'when',
        ]),
      `${label}: the widgets are in tab order on the page (/Annots)`,
      widgetNames(doc, 0).join(' ')
    );
    check(
      widgetNames(doc, 2).join() === 'ref' &&
        doc.getPage(1).getRotation().angle === 90,
      `${label}: the third page has its field; the second stays turned`
    );
  }
  await checkBytes('applied');

  await blur();
  await press('z', [MOD]);
  await sleep(1500);
  {
    const doc = await PDFDocument.load(await docBytes());
    check(
      doc.getForm().getFields().length === 0,
      'Ctrl+Z takes the fields out of the document'
    );
  }
  await press('z', [MOD, 'Shift']);
  await sleep(1500);
  await checkBytes('Ctrl+Shift+Z');
  await sleep(800);
  check(
    JSON.stringify(await listNames()) ===
      JSON.stringify([
        'phone',
        'qty',
        'price',
        'subtotal',
        'rate',
        'tax',
        'total',
        'when',
        'ref',
      ]),
    'the list reads the fields back in tab order',
    (await listNames()).join(' ')
  );

  // Saved
  await press('s', [MOD, 'Shift']);
  const saved = await waitFile(join(saves, 'Order.pdf'));
  check(!!saved, 'Save As writes the form');
  await closeTool();
  writeFileSync(join(root, 'Filled.pdf'), saved);
  writeFileSync(join(root, 'Blank.pdf'), saved);

  /* Reopened: Prepare a form reads it all back --------------------------- */
  await openFile(join(root, 'Filled.pdf'), 'Filled.pdf');
  check(
    await openTool('Prepare a form'),
    'Prepare a form opens on the saved form'
  );
  await until(
    () => document.querySelectorAll('#side-panel .ffp-row').length === 9,
    undefined,
    15000
  );
  check(
    (await page.evaluate(
      () => document.querySelector('#ffp-tab-order')?.value
    )) === 'W',
    'the tab order reads back as manual'
  );
  await selectField('price');
  await propTab('Format');
  check(
    (await propValue('Format category')) === 'number' &&
      (await propValue('Currency symbol')) === '$' &&
      (await propValue('Decimal places')) === '2',
    'a currency reads back into Format'
  );
  await selectField('qty');
  await propTab('Validate');
  check(
    JSON.stringify(await propRadioValue()) ===
      JSON.stringify({
        label: 'Field value is in range',
        values: ['1', '100'],
      }),
    'the range reads back into Validate',
    JSON.stringify(await propRadioValue())
  );
  await selectField('subtotal');
  await propTab('Calculate');
  check(
    JSON.stringify(await propRadioValue()) ===
      JSON.stringify({
        label: 'Simplified field notation',
        values: ['qty * price'],
      }),
    'simplified field notation reads back into Calculate',
    JSON.stringify(await propRadioValue())
  );
  await selectField('total');
  await propTab('Calculate');
  check(
    JSON.stringify(await propRadioValue()) ===
      JSON.stringify({
        label: 'Value is the',
        values: ['SUM', 'subtotal, tax'],
      }),
    'a sum reads back into Calculate'
  );
  await selectField('when');
  await propTab('Format');
  check(
    (await propValue('Date format')) === 'custom' &&
      (await propValue('Custom format')) === 'd mmmm yyyy',
    'a date format of its own reads back'
  );
  await selectField('ref');
  await propTab('Format');
  check(
    (await propValue('Special option')) === 'mask' &&
      (await propValue('Mask')) === 'AA-999',
    'an arbitrary mask reads back'
  );
  await shot('06-read-back');

  // The calculation order changed, applied, then taken back with Ctrl+Z
  await clickText('#left-panel .ffc-form-actions', 'Calculation order…');
  await dialogShown();
  await page.evaluate(() =>
    document.querySelectorAll('.fd-dialog .fd-order li')[2]?.click()
  );
  await clickText('.fd-dialog', 'Up');
  await clickText('.fd-dialog', 'Up');
  await dialogOk();
  await sleep(300);
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  await sleep(2500);
  {
    const doc = await PDFDocument.load(await docBytes());
    check(
      calcOrderOf(doc).join(' ') === 'total subtotal tax',
      'a new calculation order is written (/CO)',
      calcOrderOf(doc).join(' ')
    );
  }
  await blur();
  await press('z', [MOD]);
  await sleep(1500);
  {
    const doc = await PDFDocument.load(await docBytes());
    check(
      calcOrderOf(doc).join(' ') === 'subtotal tax total',
      'Ctrl+Z puts the calculation order back',
      calcOrderOf(doc).join(' ')
    );
  }
  await closeTool();

  /* Filled in ------------------------------------------------------------- */
  await sleep(1000);
  await page.evaluate(installField);
  await until(() => !!window.__field('qty'), undefined, 15000);
  await clickField('qty');
  await page.keyboard.type('5x');
  await sleep(200);
  check(
    (await onPage('qty')) === '5',
    'a number field refuses letters',
    await onPage('qty')
  );
  await press('a', [MOD]);
  await page.keyboard.type('500');
  await press('Tab');
  const refused = await message();
  check(
    /greater than or equal to 1 and less than or equal to 100/.test(
      refused ?? ''
    ),
    'a value out of range is refused, saying why',
    refused ?? 'no message'
  );
  await sleep(300);
  check(
    (await onPage('qty')) !== '500',
    'the refused value is not kept',
    await onPage('qty')
  );
  await typeIn('qty', '2');
  await typeIn('price', '1234.5');
  await typeIn('rate', '0.5');
  check(
    (await onPage('price')) === '$1,234.50',
    'a currency is formatted',
    await onPage('price')
  );
  check(
    (await onPage('rate')) === '50.0%',
    'a percentage is formatted',
    await onPage('rate')
  );
  check(
    (await onPage('subtotal')) === '$2,469.00' &&
      (await onPage('tax')) === '$1,234.50' &&
      (await onPage('total')) === '$3,703.50',
    'the totals are worked out, each after the ones it uses',
    `${await onPage('subtotal')} ${await onPage('tax')} ${await onPage('total')}`
  );
  await typeIn('phone', '5551234567');
  check(
    (await onPage('phone')) === '(555) 123-4567',
    'a phone number is formatted',
    await onPage('phone')
  );
  // (pdf.js makes a date field the system's date picker while it's typed
  // in, so its value is set as the picker would)
  await clickField('when');
  await page.evaluate(() => {
    const c = window.__field('when');
    c.value = '2026-12-09';
    c.dispatchEvent(new Event('input', { bubbles: true }));
    c.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await press('Tab');
  await sleep(400);
  await blur();
  check(
    (await onPage('when')) === '9 December 2026',
    'a date in its own format is kept',
    await onPage('when')
  );
  await clickField('ref');
  await page.keyboard.type('1');
  const masked = await message();
  check(
    /does not match the format of the field = "AA-999"/.test(masked ?? '') &&
      !(await onPage('ref')),
    'a mask refuses a digit where a letter goes, saying what it takes',
    masked ?? 'no message'
  );
  await clickField('ref');
  await page.keyboard.type('AB-123');
  await press('Tab');
  await sleep(300);
  check(
    (await onPage('ref')) === 'AB-123',
    'a mask takes what fits',
    await onPage('ref')
  );

  // Tab goes in the order set: the phone number, then the quantity; from
  // the last field on the first page to the third page's
  await clickField('phone');
  await press('Tab');
  await sleep(300);
  check(
    (await focusedName()) === 'qty',
    'Tab goes from the phone number to the quantity',
    await focusedName()
  );
  await clickField('when');
  await press('Tab');
  await sleep(1200);
  check(
    (await focusedName()) === 'ref',
    'from the last field of page 1, Tab goes to page 3',
    await focusedName()
  );
  await blur();
  await shot('07-filled');

  /* Form data: exported in each format, imported into a blank copy ----- */
  const FORMATS = { fdf: 'FDF', xfdf: 'XFDF', xml: 'XML', txt: 'Text' };
  for (const ext of Object.keys(FORMATS)) {
    await formMenu('Export data…');
    await dialogShown();
    await page.evaluate((ext) => {
      const s = document.querySelector('.fd-dialog .fd-select');
      s.value = ext;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }, ext);
    if (ext === 'fdf') await shot('08-export');
    await dialogOk();
    const b = await waitFile(join(saves, `Filled_data.${ext}`));
    check(
      !!b &&
        b.toString('utf8').includes('AB-123') &&
        b.toString('utf8').includes('1234.5'),
      `Export data writes ${ext.toUpperCase()}`
    );
  }
  // Cancelling: no file
  await formMenu('Export data…');
  await dialogShown();
  await press('Escape');
  await sleep(300);
  check(!(await page.$('.fd-dialog')), 'Escape cancels Export data');

  await openFile(join(root, 'Blank.pdf'), 'Blank.pdf');
  await page.evaluate(installField);
  await until(() => !!window.__field('qty'), undefined, 15000);
  for (const ext of Object.keys(FORMATS)) {
    await chooseFiles(
      () => formMenu('Import data…'),
      [join(saves, `Filled_data.${ext}`)]
    );
    await sleep(1200);
    const got = {
      qty: await onPage('qty'),
      price: await onPage('price'),
      total: await onPage('total'),
      phone: await onPage('phone'),
      ref: await onPage('ref'),
      when: await onPage('when'),
    };
    check(
      got.qty === '2' &&
        got.price === '$1,234.50' &&
        got.total === '$3,703.50' &&
        got.phone === '(555) 123-4567' &&
        got.ref === 'AB-123' &&
        got.when === '9 December 2026',
      `Import data reads ${ext.toUpperCase()} back (formatted, totals worked out)`,
      JSON.stringify(got)
    );
    await blur();
    await press('z', [MOD]);
    await sleep(1200);
    check(
      !(await onPage('qty')) &&
        !(await onPage('price')) &&
        !(await onPage('ref')),
      `one Ctrl+Z takes the ${ext.toUpperCase()} import back`,
      `${await onPage('qty')} ${await onPage('price')} ${await onPage('ref')}`
    );
  }
  // Cancelling the file chooser changes nothing
  await chooseFiles(() => formMenu('Import data…'), null);
  await sleep(500);
  check(!(await onPage('qty')), 'cancelling Import data changes nothing');

  // A text file with several rows: which one is asked
  writeFileSync(join(root, 'Rows.txt'), 'qty\tprice\r\n3\t10\r\n4\t20\r\n');
  await chooseFiles(() => formMenu('Import data…'), [join(root, 'Rows.txt')]);
  check(
    /Select a row/.test((await dialogShown()) && (await dialogText())),
    'a text file with two rows asks which'
  );
  await page.evaluate(() => {
    const s = document.querySelector('.fd-dialog .fd-select');
    s.value = '1';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await dialogOk();
  await sleep(1200);
  check(
    (await onPage('qty')) === '4' && (await onPage('subtotal')) === '$80.00',
    'the row chosen fills in the form',
    `${await onPage('qty')} ${await onPage('subtotal')}`
  );

  // Merging data files into a spreadsheet
  await chooseFiles(
    () => formMenu('Merge data files into spreadsheet…'),
    [join(saves, 'Filled_data.fdf'), join(saves, 'Filled_data.xfdf')]
  );
  const csv = await waitFile(join(saves, 'Merged form data.csv'));
  const lines = csv?.toString('utf8').trim().split(/\r?\n/) ?? [];
  check(
    lines.length === 3 &&
      /qty/.test(lines[0]) &&
      lines.slice(1).every((l) => l.includes('AB-123')),
    'Merge data files into spreadsheet: a row per file',
    lines.join(' | ').slice(0, 160)
  );

  /* A password-protected copy -------------------------------------------- */
  {
    const cpdf = require('coherentpdf');
    const pdf = cpdf.fromMemory(new Uint8Array(saved), '');
    cpdf.toFileEncrypted(
      pdf,
      cpdf.aes256bitisotrue,
      [],
      'owner',
      'secret',
      false,
      false,
      join(root, 'Protected.pdf')
    );
    cpdf.deletePdf(pdf);
  }
  await app.openFile(join(root, 'Protected.pdf'));
  await until(
    () => !!document.querySelector('.dlg input[type="password"]'),
    undefined,
    15000
  );
  await page.type('.dlg input[type="password"]', 'secret');
  await press('Enter');
  await ready();
  await sleep(2000);
  check(
    await openTool('Prepare a form'),
    'Prepare a form opens on a password-protected form'
  );
  check(
    !!(await until(
      () =>
        /password-protected/.test(
          document.querySelector('#toasts')?.textContent ?? ''
        ),
      undefined,
      8000
    )),
    'it says to remove the password first'
  );
  await closeTool();
  await page.evaluate(installField);
  await until(() => !!window.__field('qty'), undefined, 15000);
  await typeIn('qty', '7');
  await typeIn('price', '2');
  check(
    (await onPage('subtotal')) === '$14.00',
    'a password-protected form is filled in, its scripts run',
    await onPage('subtotal')
  );
  await formMenu('Export data…');
  await dialogShown();
  await page.evaluate(() => {
    const s = document.querySelector('.fd-dialog .fd-select');
    s.value = 'xfdf';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await dialogOk();
  const px = await waitFile(join(saves, 'Protected_data.xfdf'));
  check(
    !!px && /<value>7<\/value>/.test(px.toString('utf8')),
    'its data is exported'
  );
  await chooseFiles(
    () => formMenu('Import data…'),
    [join(saves, 'Filled_data.xfdf')]
  );
  await sleep(1200);
  check(
    (await onPage('qty')) === '2' && (await onPage('total')) === '$3,703.50',
    'data is imported into it'
  );

  /* 64 pages: Tab from the first page's field to the last page's -------- */
  {
    const doc = await PDFDocument.create();
    const form = doc.getForm();
    for (let i = 0; i < 64; i++) {
      const p = doc.addPage([612, 792]);
      if (i === 0 || i === 63) {
        const f = form.createTextField(i ? 'last' : 'first');
        f.addToPage(p, { x: 72, y: 600, width: 200, height: 24 });
      }
    }
    writeFileSync(join(root, 'Long.pdf'), await doc.save());
  }
  await openFile(join(root, 'Long.pdf'), 'Long.pdf');
  await page.evaluate(installField);
  await until(() => !!window.__field('first'), undefined, 15000);
  await clickField('first');
  await page.keyboard.type('a');
  await press('Tab');
  check(
    !!(await until(
      () => {
        let a = document.activeElement;
        while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
        return a?.getAttribute?.('name') === 'last';
      },
      undefined,
      15000
    )),
    'in a 64-page form, Tab goes from page 1 to the field on page 64'
  );
  await blur();
  check(await openTool('Prepare a form'), 'Prepare a form opens on it');
  check(
    !!(await until(
      () =>
        [...document.querySelectorAll('#side-panel .ffp-row')]
          .map(
            (r) =>
              `${r.querySelector('.ffp-row-name')?.textContent} ${r.querySelector('.ffp-row-page')?.textContent}`
          )
          .join('|') === 'first p. 1|last p. 64',
      undefined,
      15000
    )),
    'its list has both fields, by page'
  );
  await closeTool();

  /* Actions it can't edit, checkboxes, a field named twice --------------- */
  const CALC =
    '/** BVCALC a + b EVCALC **/ event.value = AFMakeNumber(getField("a").value) + AFMakeNumber(getField("b").value);\nif (event.value > 100) event.value = 100;';
  {
    const doc = await PDFDocument.create();
    const p = doc.addPage([612, 792]);
    const form = doc.getForm();
    const ctx = doc.context;
    const js = (s) => ctx.obj({ S: 'JavaScript', JS: PDFString.of(s) });
    const at = (y, width = 160) => ({ x: 72, y, width, height: 22 });
    for (const [i, n] of ['a', 'b', 'dup'].entries())
      form.createTextField(n).addToPage(p, at(700 - i * 40));
    // A hand-edited calculation, a format chaining a second script, a
    // focus action on the widget
    const total = form.createTextField('total');
    total.addToPage(p, at(580));
    total.acroField.dict.set(
      PDFName.of('AA'),
      ctx.obj({
        F: ctx.obj({
          S: 'JavaScript',
          JS: PDFString.of('AFNumber_Format(0, 0, 0, 0, "", true);'),
          Next: ctx.register(js('event.value += " units";')),
        }),
        C: js(CALC),
      })
    );
    total.acroField
      .getWidgets()[0]
      .dict.set(
        PDFName.of('AA'),
        ctx.obj({ Fo: js('event.target.textColor = color.blue;') })
      );
    form.acroForm.dict.set(PDFName.of('CO'), ctx.obj([total.ref]));
    const send = form.createButton('send');
    send.addToPage('Send', p, at(540));
    send.acroField.getWidgets()[0].dict.set(
      PDFName.of('A'),
      ctx.obj({
        S: 'SubmitForm',
        F: { FS: 'URL', F: PDFString.of('https://example.com/submit') },
        Flags: 4,
      })
    );
    const agree = form.createCheckBox('agree');
    agree.addToPage(p, at(500, 22));
    agree.acroField
      .getWidgets()[0]
      .dict.set(PDFName.of('A'), js('var agreed = event.target.value;'));
    // Two boxes of one name, exported as M and F
    const sex = form.createCheckBox('sex');
    sex.addToPage(p, { x: 72, y: 460, width: 22, height: 22 });
    sex.addToPage(p, { x: 120, y: 460, width: 22, height: 22 });
    sex.acroField.getWidgets().forEach((w, i) => {
      const ap = w.dict.lookup(PDFName.of('AP'), PDFDict);
      for (const k of ['N', 'D']) {
        const states = ap.lookup(PDFName.of(k));
        if (!(states instanceof PDFDict)) continue;
        const on = states.get(PDFName.of('Yes'));
        states.delete(PDFName.of('Yes'));
        states.set(PDFName.of(['M', 'F'][i]), on);
      }
    });
    writeFileSync(join(root, 'Kept.pdf'), await doc.save());
  }
  await openFile(join(root, 'Kept.pdf'), 'Kept.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens on it');
  await until(
    () => document.querySelectorAll('#side-panel .ffp-row').length === 8,
    undefined,
    15000
  );
  // What the Actions tab lists: the editable actions by trigger, then
  // the ones kept as they are
  const actionsShown = async (name) => {
    await selectField(name);
    await sleep(300);
    await propTab('Actions');
    await sleep(200);
    return page.evaluate(() => ({
      list:
        [...document.querySelectorAll('#side-panel .ffa-group')]
          .flatMap((g) =>
            [...g.querySelectorAll('.ffa-title')].map(
              (t) =>
                `${g.querySelector('.ffa-group-title').textContent}: ${t.textContent}`
            )
          )
          .join(' | ') || null,
      kept:
        [...document.querySelectorAll('#side-panel .ffp-kept li')]
          .map((li) => li.textContent)
          .join(' | ') || null,
    }));
  };
  const sendShown = await actionsShown('send');
  check(
    sendShown.list === 'Mouse Up: Submit a form' && !sendShown.kept,
    'a button that submits the form lists it on the Actions tab',
    JSON.stringify(sendShown)
  );
  const agreeShown = await actionsShown('agree');
  check(
    agreeShown.list === 'Mouse Up: Run a JavaScript',
    "a checkbox's script is listed on the Actions tab",
    JSON.stringify(agreeShown)
  );
  const totalShown = await actionsShown('total');
  check(
    totalShown.list === 'On Focus: Run a JavaScript' &&
      totalShown.kept === 'Format: Run a JavaScript, and more',
    'a focus action is listed; a chained format is kept as it is',
    JSON.stringify(totalShown)
  );
  await propTab('Calculate');
  const calcShown = await propRadioValue();
  check(
    calcShown?.label === 'Custom calculation script' &&
      calcShown.values.includes(CALC),
    'notation followed by more script shows as a custom calculation',
    JSON.stringify(calcShown)
  );
  await place('text', 0, 400, 100);
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  check(
    !!(await untilToast(/Added 9 fields/, 20000)),
    'Apply writes the fields again'
  );
  await sleep(800);
  {
    const doc = await PDFDocument.load(await docBytes());
    const form = doc.getForm();
    const text = (o) =>
      o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';
    const widget = (name, i = 0) =>
      form.getField(name).acroField.getWidgets()[i].dict;
    const a = widget('send').lookup(PDFName.of('A'), PDFDict);
    check(
      a.get(PDFName.of('S'))?.decodeText() === 'SubmitForm' &&
        text(a.lookup(PDFName.of('F'), PDFDict).lookup(PDFName.of('F'))) ===
          'https://example.com/submit',
      'the Submit form action comes out as it went in'
    );
    const aa = form.getField('total').acroField.dict.lookup(PDFName.of('AA'));
    const f = aa?.lookup(PDFName.of('F'), PDFDict);
    const next = f?.lookup(PDFName.of('Next'));
    check(
      text(aa?.lookup(PDFName.of('C'), PDFDict).lookup(PDFName.of('JS'))) ===
        CALC &&
        next instanceof PDFDict &&
        text(next.lookup(PDFName.of('JS'))) === 'event.value += " units";',
      'the hand-edited calculation and the chained format are unchanged'
    );
    const wAA = widget('total').lookup(PDFName.of('AA'));
    check(
      wAA instanceof PDFDict &&
        !!wAA.get(PDFName.of('Fo')) &&
        !aa.get(PDFName.of('Fo')),
      'the focus action stays on the widget'
    );
    check(
      calcOrderOf(doc).join() === 'total',
      'the field stays in the calculation order',
      calcOrderOf(doc).join()
    );
    const agreeA = widget('agree').lookup(PDFName.of('A'));
    check(
      agreeA instanceof PDFDict &&
        text(agreeA.lookup(PDFName.of('JS'))) ===
          'var agreed = event.target.value;',
      'the checkbox keeps its action'
    );
    const ons = form
      .getField('sex')
      .acroField.getWidgets()
      .map((w) => w.getOnValue()?.decodeText());
    check(
      ons.join() === 'M,F',
      'boxes of one name keep their own export values',
      ons.join()
    );
  }
  await closeTool();

  // Imported: "No" leaves a box clear, F ticks the F box, and a field
  // named twice ends on its last value (after Undo and Redo too)
  await page.evaluate(installField);
  await until(() => !!window.__field('dup'), undefined, 15000);
  const boxes = (name) =>
    page.evaluate(
      (name) =>
        [
          ...window.__acro.viewer
            .shadow()
            .querySelectorAll('.pwf-layer input[type="checkbox"]'),
        ]
          .filter((x) => x.getAttribute('name') === name)
          .map((x) => (x.checked ? 'on' : 'off'))
          .join(),
      name
    );
  writeFileSync(
    join(root, 'Twice.txt'),
    'dup\tagree\tsex\tdup\r\nfirst\tNo\tF\tsecond\r\n'
  );
  await chooseFiles(() => formMenu('Import data…'), [join(root, 'Twice.txt')]);
  await sleep(1200);
  const imported = `${await onPage('dup')} ${await boxes('agree')} ${await boxes('sex')}`;
  check(
    imported === 'second off off,on',
    'Import data: a field named twice ends on its last value, "No" leaves the box clear, F ticks the F box',
    imported
  );
  await blur();
  await press('z', [MOD]);
  await sleep(1000);
  const undone = `${await onPage('dup')} ${await boxes('sex')}`;
  check(undone === ' off,off', 'Ctrl+Z takes the import back', undone);
  await press('z', [MOD, 'Shift']);
  await sleep(1000);
  const redone = `${await onPage('dup')} ${await boxes('sex')}`;
  check(
    redone === 'second off,on',
    'Ctrl+Shift+Z puts it back, the last value last',
    redone
  );

  /* The dialogs in the light theme, the panel in a small window ---------- */
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'light');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  });
  await sleep(500);
  await formMenu('Export data…');
  await dialogShown();
  await shot('09-export-light');
  await press('Escape');
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'dark');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  });
  await openTool('Prepare a form');
  await closeTool();
  await openFile(join(root, 'Filled.pdf'), 'Filled.pdf');
  await openTool('Prepare a form');
  await until(
    () => document.querySelectorAll('#side-panel .ffp-row').length === 9,
    undefined,
    15000
  );
  await selectField('price');
  await propTab('Format');
  await page.setViewport({ width: 360, height: 280 });
  await sleep(800);
  await shot('10-small');
  const over = await page.evaluate(() => {
    const p = document.querySelector('#side-panel .ffp');
    return p ? p.scrollWidth - p.clientWidth : -1;
  });
  check(
    over <= 1,
    'the field properties fit a 360×280 window across',
    String(over)
  );
  await page.setViewport({ width: 1440, height: 900 });
  await sleep(500);
  check(nativeDialogs === 0, 'no native dialogs', String(nativeDialogs));
} catch (err) {
  failures++;
  console.log(`FAIL ${err.stack ?? err}`);
  await shot('zz-failure');
} finally {
  await app.close();
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
