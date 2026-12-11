/**
 * Prepare a form's fields and their settings, in the real desktop app, as
 * a person would (Format, Validate, Calculate, tab order and form data are
 * check-form-authoring.mjs's):
 * - every field type placed on a three-page PDF (the second page turned),
 *   with the General, Appearance and Options settings a field's Properties
 *   has: tooltip, visibility, orientation, read only, required, border
 *   colour, thickness and style, fill, font, auto size, text colour,
 *   alignment, max length, boxes (comb), password, multi-line, scrolling,
 *   spelling, check box and radio styles, export values, sorted options,
 *   custom text, multiple selection, commit at once, button behaviour
 * - on the turned page: placed where clicked, its text the right way up,
 *   the arrow keys moving it as the page shows
 * - several fields selected (Shift+click): lined up, the same size,
 *   spread out, deleted; copy and paste, duplicate, cut; every step taken
 *   back with Ctrl+Z and done again with Ctrl+Shift+Z
 * - applied: the PDF checked with pdf-lib (flags, /DA, /DR, /MK, /BS, /F,
 *   /Opt, export values); reopened, its settings read back in Prepare a
 *   form; and filled in (password, boxes, export values, a multiple
 *   selection list, hidden fields)
 *
 *   node bench/check-form-prepare.mjs
 *
 * Pass/fail; screenshots go to $BENCH_TMP/form-prepare/.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
  PDFNumber,
  PDFString,
  StandardFonts,
  degrees,
} = require('pdf-lib');

const TMP = process.env.BENCH_TMP || tmpdir();
const root = join(TMP, 'form-prepare');
const saves = join(root, 'saves');
const shots = join(root, 'shots');
rmSync(root, { recursive: true, force: true });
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
    p.drawText(`Sign-up, page ${i + 1}`, { x: 60, y: 750, size: 18, font });
    if (i === 1) p.setRotation(degrees(90));
  }
  writeFileSync(join(root, 'Signup.pdf'), await doc.save());
}

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: saves } });
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });
page.on('dialog', (d) => d.dismiss().catch(() => {}));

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
  // (Cmd+A in a text box on macOS: puppeteer sends it as a command)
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

/** What the open document holds now */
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

/** Prepare a form's own state (its test hook) */
const prep = () =>
  page.evaluate(() => window.__formPrep(window.__acro.viewer.current));
const fieldsNamed = async (name) =>
  (await prep()).fields.filter((f) => f.name === name);
const fieldOf = async (name) => (await fieldsNamed(name))[0];
const selectedField = async () => {
  const s = await prep();
  return s.fields.find((f) => f.id === s.selected);
};

/** Places a field: its type picked, then a click on page `index` at
 *  (x, y) points from the page's top left, as shown */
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
      const wait = () => new Promise((r) => setTimeout(r, 400));
      const size = window.__acro.viewer.pageSizes(window.__acro.viewer.current)[
        index
      ];
      // (as shown: a turned page is wider than it's tall)
      const scale = (r) =>
        Math.max(r.width, r.height) / Math.max(size.width, size.height);
      // (the point scrolled to the middle of the viewer)
      let scroller = layer.parentElement;
      while (
        scroller &&
        !(
          scroller.scrollHeight > scroller.clientHeight + 4 &&
          /auto|scroll/.test(getComputedStyle(scroller).overflowY)
        )
      )
        scroller = scroller.parentElement ?? scroller.getRootNode().host;
      layer.scrollIntoView({ block: 'start' });
      await wait();
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        const r0 = layer.getBoundingClientRect();
        scroller.scrollTop += r0.y + y * scale(r0) - (sr.y + sr.height / 2);
        await wait();
      }
      const r = layer.getBoundingClientRect();
      const s = scale(r);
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
  return at;
}

/** Where a field is on the screen */
const fieldBox = (id, scroll = false) =>
  page.evaluate(
    async ({ id, scroll }) => {
      const el = window.__acro.viewer
        .shadow()
        .querySelector(`.ffc-field[data-id="${id}"]`);
      if (!el) return null;
      if (scroll) {
        el.scrollIntoView({ block: 'center' });
        await new Promise((r) => setTimeout(r, 300));
      }
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    },
    { id, scroll }
  );

async function clickOnPage(id, mods = []) {
  const b = await fieldBox(id, true);
  if (!b) throw new Error(`no field ${id} on the page`);
  for (const m of mods) await page.keyboard.down(m);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
  await sleep(250);
}

const propTab = (name) =>
  page.evaluate((name) => {
    const b = [
      ...document.querySelectorAll('#side-panel .ffp-tabs .tp-seg-btn'),
    ].find((x) => x.textContent.trim() === name);
    b?.click();
    return !!b;
  }, name);

/** The selected field's property with this label: typed into (text,
 *  textarea), chosen (select) */
async function setProp(label, value, { type = false } = {}) {
  const found = await page.evaluate(
    ({ label, value, type }) => {
      const row = [
        ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
      ]
        .filter((r) => r.offsetParent)
        .find(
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
    await press('Tab');
    await sleep(100);
  }
  if (!found) throw new Error(`no property "${label}"`);
  await sleep(80);
}

/** A multiple-choice select: these chosen */
const setChosen = (label, values) =>
  page.evaluate(
    ({ label, values }) => {
      const row = [
        ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
      ]
        .filter((r) => r.offsetParent)
        .find(
          (r) =>
            r.querySelector(':scope > .tp-label')?.textContent.trim() === label
        );
      const s = row?.querySelector('select');
      if (!s) return false;
      for (const o of s.options) o.selected = values.includes(o.value);
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    { label, values }
  );

/** A colour, typed into the picker's hex box */
async function setColour(label, hex) {
  const ok = await page.evaluate((label) => {
    const row = [
      ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
    ]
      .filter((r) => r.offsetParent)
      .find(
        (r) =>
          r.querySelector(':scope > .tp-label')?.textContent.trim() === label
      );
    const b = row?.querySelector('button.tp-color');
    b?.click();
    return !!b;
  }, label);
  if (!ok) throw new Error(`no colour "${label}"`);
  await sleep(250);
  const typed = await page.evaluate((hex) => {
    const i = [...document.querySelectorAll('.cp-hex')].find(
      (x) => x.getClientRects().length
    );
    if (!i) return false;
    i.value = hex;
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }, hex);
  if (!typed) throw new Error(`no colour picker for "${label}"`);
  await press('Escape');
  await sleep(200);
}

/** A segmented control's button, by the row's label and its text */
const propSeg = (label, choice) =>
  page.evaluate(
    ({ label, choice }) => {
      const row = [
        ...document.querySelectorAll('#side-panel .ffp-props .tp-field'),
      ]
        .filter((r) => r.offsetParent)
        .find(
          (r) =>
            r.querySelector(':scope > .tp-label')?.textContent.trim() === label
        );
      const b = [...(row?.querySelectorAll('button') ?? [])].find(
        (x) => x.textContent.trim() === choice
      );
      b?.click();
      return !!b;
    },
    { label, choice }
  );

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
const propChecked = (label) =>
  page.evaluate((label) => {
    const l = [
      ...document.querySelectorAll('#side-panel .ffp-props label.tp-check'),
    ].find((x) => x.offsetParent && x.textContent.trim() === label);
    return l?.querySelector('input')?.checked ?? null;
  }, label);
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
    const c = row?.querySelector('input, select, textarea, button.tp-color');
    if (!c) return null;
    return c.tagName === 'BUTTON'
      ? c.textContent.trim().toLowerCase()
      : c.value;
  }, label);

const selectField = (name) =>
  page.evaluate((name) => {
    const b = [...document.querySelectorAll('#side-panel .ffp-row')].find(
      (x) => x.querySelector('.ffp-row-name')?.textContent === name
    );
    b?.click();
    return !!b;
  }, name);

async function nameIt(name) {
  await propTab('General');
  await setProp(
    (await page.evaluate(() =>
      [...document.querySelectorAll('#side-panel .ffp-props .tp-label')].some(
        (l) => l.offsetParent && l.textContent.trim() === 'Group name'
      )
    ))
      ? 'Group name'
      : 'Name',
    name,
    { type: true }
  );
}

/** Takes the focus off whatever has it, onto the list of fields (where
 *  the tool's keys work) */
const toList = () =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    a?.blur?.();
    document.querySelector('#side-panel .ffp-row.is-selected')?.focus();
  });

/* PDF reading --------------------------------------------------------- */
const text = (o) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';
const num = (o) => (o instanceof PDFNumber ? o.asNumber() : undefined);
const arr = (o) =>
  o instanceof PDFArray ? o.asArray().map((x) => num(x) ?? String(x)) : [];
function inspectDoc(doc) {
  const out = {};
  for (const f of doc.getForm().getFields()) {
    const d = f.acroField.dict;
    const widgets = f.acroField.getWidgets().map((w) => {
      const mk = w.dict.lookup(PDFName.of('MK'));
      const bs = w.dict.lookup(PDFName.of('BS'));
      const ap = w.dict.lookup(PDFName.of('AP'));
      const n = ap instanceof PDFDict ? ap.lookup(PDFName.of('N')) : null;
      const r = w.getRectangle();
      return {
        F: num(w.dict.lookup(PDFName.of('F'))) ?? 0,
        R: mk instanceof PDFDict ? num(mk.lookup(PDFName.of('R'))) : undefined,
        BC: mk instanceof PDFDict ? arr(mk.lookup(PDFName.of('BC'))) : [],
        BG: mk instanceof PDFDict ? arr(mk.lookup(PDFName.of('BG'))) : [],
        CA: mk instanceof PDFDict ? text(mk.lookup(PDFName.of('CA'))) : '',
        W: bs instanceof PDFDict ? num(bs.lookup(PDFName.of('W'))) : undefined,
        S: bs instanceof PDFDict ? String(bs.lookup(PDFName.of('S'))) : '',
        H: String(w.dict.lookup(PDFName.of('H')) ?? ''),
        on:
          n instanceof PDFDict
            ? n
                .keys()
                .map((k) => k.decodeText())
                .filter((k) => k !== 'Off')
            : [],
        rect: { w: r.width, h: r.height },
      };
    });
    const opt = d.lookup(PDFName.of('Opt'));
    const v = d.lookup(PDFName.of('V'));
    out[f.getName()] = {
      type: f.constructor.name,
      Ff: num(d.lookup(PDFName.of('Ff'))) ?? 0,
      TU: text(d.lookup(PDFName.of('TU'))),
      DA: text(d.lookup(PDFName.of('DA'))),
      Q: num(d.lookup(PDFName.of('Q'))) ?? 0,
      MaxLen: num(d.lookup(PDFName.of('MaxLen'))),
      V:
        v instanceof PDFArray
          ? v.asArray().map((x) => text(x) || String(x))
          : text(v) || (v ? String(v) : ''),
      Opt:
        opt instanceof PDFArray
          ? opt
              .asArray()
              .map((o) =>
                o instanceof PDFArray
                  ? o.asArray().map(text).join('=')
                  : text(o)
              )
          : [],
      widgets,
    };
  }
  return out;
}
const fontsOf = (doc) => {
  const dr = doc.catalog
    .lookup(PDFName.of('AcroForm'), PDFDict)
    .lookup(PDFName.of('DR'));
  const font = dr instanceof PDFDict ? dr.lookup(PDFName.of('Font')) : null;
  return font instanceof PDFDict ? font.keys().map((k) => k.decodeText()) : [];
};

/* Fill mode ----------------------------------------------------------- */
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

/* ===================================================================== */
try {
  await openFile(join(root, 'Signup.pdf'), 'Signup.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens');
  await until(() => !!document.querySelector('#side-panel .ffp'));

  /* Every type, page 1 ---------------------------------------------------- */
  await place('text', 0, 130, 110);
  await nameIt('name');
  await setProp('Tooltip', 'Your full name', { type: true });
  await setProp('Visibility', 'noprint');
  check(await propTab('Appearance'), 'an Appearance tab');
  await setColour('Border colour', '#ff0000');
  await setProp('Line thickness', '3');
  await setProp('Line style', 'dashed');
  await setColour('Fill colour', '#ffff00');
  await setProp('Font', 'TiBo');
  await propCheck('Auto', true);
  await setColour('Text colour', '#0000ff');
  check(await propTab('Options'), 'an Options tab');
  check(await propSeg('Alignment', 'Centre'), 'Alignment: Centre');
  await setProp('Default value', 'Ada', { type: true });
  {
    const f = await fieldOf('name');
    check(
      f?.tooltip === 'Your full name' &&
        f.display === 'noprint' &&
        f.borderColor === '#ff0000' &&
        f.borderWidth === 3 &&
        f.borderStyle === 'dashed' &&
        f.fillColor === '#ffff00' &&
        f.font === 'TiBo' &&
        f.autoSize === true &&
        f.textColor === '#0000ff' &&
        f.alignment === 'center',
      'General, Appearance and Options settings are kept on the field',
      JSON.stringify(f)
    );
    const look = await page.evaluate((id) => {
      const el = window.__acro.viewer
        .shadow()
        .querySelector(`.ffc-field[data-id="${id}"] .ffc-box`);
      const st = getComputedStyle(el);
      return { border: st.borderTopStyle, bg: st.backgroundColor };
    }, f.id);
    check(
      look.border === 'dashed' && look.bg === 'rgb(255, 255, 0)',
      'the page shows its dashed border and fill',
      JSON.stringify(look)
    );
  }

  await place('text', 0, 360, 110);
  await nameIt('code');
  await propTab('Options');
  await setProp('Max length', '6', { type: true });
  await setProp('Boxes', '6', { type: true });

  await place('text', 0, 130, 170);
  await nameIt('pin');
  await propTab('Options');
  await propCheck('Password', true);
  await setProp('Default value', '1234', { type: true });
  check(
    (
      await page.evaluate(
        (id) => {
          const el = window.__acro.viewer
            .shadow()
            .querySelector(`.ffc-field[data-id="${id}"]`);
          return el?.textContent ?? '';
        },
        (await fieldOf('pin')).id
      )
    ).includes('••••'),
    'a password shows dots on the page'
  );

  await place('text', 0, 360, 170);
  await nameIt('notes');
  await setProp('Orientation', '180');
  await propTab('Options');
  await propCheck('Multi-line', true);
  await propCheck('Scroll long text', false);
  await propCheck('Check spelling', false);

  await place('text', 0, 360, 230);
  await nameIt('secret');
  await setProp('Visibility', 'hidden');

  await place('checkbox', 0, 100, 230);
  await nameIt('agree');
  await propTab('Options');
  await setProp('Check box style', 'cross');
  await setProp('Export value', 'Agreed', { type: true });
  await propCheck('Checked', true);

  await place('radio', 0, 160, 230);
  await nameIt('size');
  await propTab('Options');
  await setProp('Button style', 'square');
  await setProp('Value', 'S', { type: true });
  await place('radio', 0, 210, 230);
  await nameIt('size');
  await propTab('Options');
  await setProp('Button style', 'square');
  await setProp('Value', 'M', { type: true });
  await propCheck('Checked', true);
  check(
    (await fieldsNamed('size')).length === 2,
    'two radio buttons share a group'
  );

  await place('dropdown', 0, 130, 300);
  await nameIt('colour');
  await propTab('Options');
  await setProp('Options', 'Red\nGreen\nBlue');
  await setProp('Export values', 'r\ng\nb');
  await propCheck('Sort items', true);
  await setProp('Selected option', 'Green');
  await propCheck('Allow custom text', true);
  await propCheck('Commit selected value immediately', true);
  {
    const f = await fieldOf('colour');
    check(
      JSON.stringify(f.options) === '["Blue","Green","Red"]' &&
        JSON.stringify(f.optionValues) === '["b","g","r"]' &&
        f.defaultValue === 'Green',
      'Sort items sorts the options, their export values with them',
      JSON.stringify([f.options, f.optionValues, f.defaultValue])
    );
  }

  await place('optionlist', 0, 360, 320);
  await nameIt('tags');
  await propTab('Options');
  await setProp('Options', 'alpha\nbeta\ngamma');
  await propCheck('Multiple selection', true);
  await sleep(200);
  check(
    await setChosen('Selected options', ['alpha', 'gamma']),
    'a list with multiple selection takes several options'
  );

  await place('button', 0, 130, 380);
  await nameIt('go');
  await propTab('Options');
  await setProp('Label', 'Send', { type: true });
  await setProp('Behaviour', 'push');

  await place('signature', 0, 360, 420);
  await nameIt('sig');
  await propCheck('Required', true);

  await place('date', 0, 130, 450);
  await nameIt('when');
  await propCheck('Read only', true);
  await shot('01-page1');

  /* The turned page ------------------------------------------------------- */
  const at = await place('text', 1, 200, 80);
  await nameIt('turned');
  {
    const f = await fieldOf('turned');
    const b = await fieldBox(f.id);
    check(f.rotation === 90, 'on a turned page its text is turned to match');
    check(
      b &&
        b.width > b.height &&
        Math.abs(b.x + b.width / 2 - at.x) < 3 &&
        Math.abs(b.y + b.height / 2 - at.y) < 3,
      'it lies across the page as shown, where it was clicked',
      JSON.stringify({ b, at })
    );
    await selectField('turned');
    await toList();
    await sleep(300);
    const b1 = await fieldBox(f.id);
    await press('ArrowRight', ['Shift']);
    await sleep(200);
    const b2 = await fieldBox(f.id);
    check(
      b2 && b2.x - b1.x > 5 && Math.abs(b2.y - b1.y) < 1,
      'Shift+Right moves it right on the screen',
      JSON.stringify({ before: b1, after: b2 })
    );
  }
  await shot('02-turned');

  /* Several fields: arrange, delete, clipboard, undo ---------------------- */
  await place('text', 2, 150, 100);
  await nameIt('a1');
  await place('text', 2, 330, 200);
  await nameIt('a2');
  await place('text', 2, 420, 330);
  await nameIt('a3');
  const ids = await Promise.all(
    ['a1', 'a2', 'a3'].map(async (n) => (await fieldOf(n)).id)
  );
  await clickOnPage(ids[0]);
  await clickOnPage(ids[1], ['Shift']);
  await clickOnPage(ids[2], ['Shift']);
  check(
    (await prep()).selection.length === 3,
    'Shift+click adds fields to the selection'
  );
  check(
    await page.evaluate(
      () =>
        document.querySelectorAll('#side-panel .ffp-arrange').length >= 9 &&
        /3 fields/.test(
          document.querySelector('#side-panel .ffp-props').textContent
        )
    ),
    'the panel offers Align, Centre, Distribute, Match size'
  );
  await shot('03-many');
  const arrange = (how) =>
    page.evaluate(
      (how) =>
        document
          .querySelector(`#side-panel .ffp-arrange[data-how="${how}"]`)
          ?.click(),
      how
    );
  const three = async () =>
    (await prep()).fields.filter((f) => ['a1', 'a2', 'a3'].includes(f.name));
  await arrange('left');
  await sleep(200);
  let fs = await three();
  check(
    new Set(fs.map((f) => f.x.toFixed(2))).size === 1,
    'Align Left lines up their left edges',
    fs.map((f) => f.x).join(' ')
  );
  // (one made wider first, to match)
  await toList();
  await arrange('width');
  await sleep(200);
  fs = await three();
  check(
    new Set(fs.map((f) => f.width.toFixed(2))).size === 1,
    'Match size: Width'
  );
  const ys = async () =>
    JSON.stringify(
      (await three())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((f) => f.y.toFixed(2))
    );
  const beforeSpread = await ys();
  await arrange('vspread');
  await sleep(200);
  fs = (await three()).sort((a, b) => a.y - b.y);
  const gaps = [
    fs[1].y - fs[0].y - fs[0].height,
    fs[2].y - fs[1].y - fs[1].height,
  ];
  check(
    Math.abs(gaps[0] - gaps[1]) < 0.5,
    'Distribute vertically makes the gaps even',
    gaps.join(' ')
  );
  const undoLabels = (await prep()).undo;
  check(
    undoLabels.length >= 3 && new Set(undoLabels.slice(-3)).size === 3,
    'each step is one Undo step',
    undoLabels.slice(-4).join(' | ')
  );
  await toList();
  await press('z', [MOD]);
  await sleep(300);
  check((await ys()) === beforeSpread, 'Ctrl+Z takes the spreading back');
  await press('z', [MOD, 'Shift']);
  await sleep(300);
  fs = (await three()).sort((a, b) => a.y - b.y);
  check(
    Math.abs(
      fs[1].y - fs[0].y - fs[0].height - (fs[2].y - fs[1].y - fs[1].height)
    ) < 0.5,
    'Ctrl+Shift+Z does it again'
  );
  // Delete all three, then back
  await page.evaluate(() =>
    [...document.querySelectorAll('#side-panel .ffp-props button')]
      .find((b) => /^Delete 3 fields/.test(b.textContent.trim()))
      ?.click()
  );
  await sleep(300);
  check((await three()).length === 0, 'Delete 3 fields deletes them');
  await toList();
  await press('z', [MOD]);
  await sleep(300);
  check((await three()).length === 3, 'Ctrl+Z brings them back');

  // Copy and paste, duplicate, cut
  await selectField('name');
  await toList();
  const before = (await prep()).fields.length;
  await press('c', [MOD]);
  await press('v', [MOD]);
  await sleep(300);
  const pasted = await selectedField();
  const orig = await fieldOf('name');
  check(
    pasted &&
      pasted.name !== 'name' &&
      /^name_\d+$/.test(pasted.name) &&
      Math.abs(pasted.x - orig.x - 12) < 0.01 &&
      pasted.font === 'TiBo' &&
      pasted.borderStyle === 'dashed',
    'Ctrl+C, Ctrl+V pastes a copy, its settings with it, under a new name',
    JSON.stringify(pasted && [pasted.name, pasted.x, orig.x])
  );
  await press('d', [MOD]);
  await sleep(300);
  check(
    (await prep()).fields.length === before + 2,
    'Ctrl+D duplicates the selected field'
  );
  await press('x', [MOD]);
  await sleep(300);
  check((await prep()).fields.length === before + 1, 'Ctrl+X cuts it');
  await selectField(pasted.name);
  await toList();
  await press('Delete');
  await sleep(300);
  check((await prep()).fields.length === before, 'Delete removes the copy');
  await toList();
  await press('z', [MOD]);
  await sleep(300);
  check(
    (await prep()).fields.length === before + 1,
    'Ctrl+Z puts the deleted copy back'
  );
  await press('z', [MOD, 'Shift']);
  await sleep(300);
  check(
    (await prep()).fields.length === before,
    'and Ctrl+Shift+Z deletes it again'
  );

  /* Apply, and the PDF -------------------------------------------------- */
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  check(
    !!(await untilToast(/Added \d+ fields/, 20000)),
    'Apply fields puts them in the document'
  );
  await sleep(1000);
  const bytes = await docBytes();
  writeFileSync(join(root, 'Prepared.pdf'), bytes);
  {
    const doc = await PDFDocument.load(bytes);
    const d = inspectDoc(doc);
    const w = (n, i = 0) => d[n]?.widgets[i] ?? {};
    check(
      d.name?.TU === 'Your full name' &&
        (w('name').F & 6) === 0 &&
        w('name').BC.join(' ') === '1 0 0' &&
        w('name').BG.join(' ') === '1 1 0' &&
        w('name').W === 3 &&
        w('name').S === '/D' &&
        /^\/TiBo 0 Tf 0 0 1 rg$/.test(d.name?.DA) &&
        d.name?.Q === 1 &&
        d.name?.V === 'Ada',
      'name: tooltip, prints not, red dashed thick border, yellow fill, Times Bold auto size in blue, centred',
      JSON.stringify({ ...d.name, widgets: undefined, w: w('name') })
    );
    check(fontsOf(doc).includes('TiBo'), "the font is in the form's resources");
    check(
      d.code?.MaxLen === 6 && (d.code.Ff & (1 << 24)) !== 0,
      'code: 6 characters in boxes (comb)',
      JSON.stringify([d.code?.MaxLen, d.code?.Ff])
    );
    check((d.pin?.Ff & (1 << 13)) !== 0, 'pin: a password field');
    check(
      (d.notes?.Ff & (1 << 12)) !== 0 &&
        (d.notes.Ff & (1 << 23)) !== 0 &&
        (d.notes.Ff & (1 << 22)) !== 0 &&
        w('notes').R === 180,
      'notes: multi-line, no scrolling, no spelling, turned 180',
      JSON.stringify([d.notes?.Ff, w('notes').R])
    );
    check((w('secret').F & 2) !== 0, 'secret: hidden');
    check(
      w('agree').CA === '8' &&
        w('agree').on.join() === 'Agreed' &&
        d.agree?.V === '/Agreed',
      'agree: a cross, its export value, checked',
      JSON.stringify({ CA: w('agree').CA, on: w('agree').on, V: d.agree?.V })
    );
    // (pdf-lib names the states 0, 1… and lists the values in /Opt, as
    // the PDF standard allows)
    const sizeV = d.size?.V.replace(/^\//, '');
    check(
      d.size?.widgets.length === 2 &&
        d.size.widgets.every((x) => x.CA === 'n') &&
        (sizeV === 'M' || d.size.Opt[Number(sizeV)] === 'M'),
      'size: two square radio buttons, M chosen',
      JSON.stringify({
        V: d.size?.V,
        Opt: d.size?.Opt,
        CA: d.size?.widgets.map((x) => x.CA),
      })
    );
    check(
      d.colour?.Opt.join(',') === 'b=Blue,g=Green,r=Red' &&
        d.colour.V === 'g' &&
        (d.colour.Ff & (1 << 18)) !== 0 &&
        (d.colour.Ff & (1 << 19)) !== 0 &&
        (d.colour.Ff & (1 << 26)) !== 0,
      'colour: sorted options with export values, Green chosen (its export value), custom text, commit at once',
      JSON.stringify({ Opt: d.colour?.Opt, V: d.colour?.V, Ff: d.colour?.Ff })
    );
    check(
      (d.tags?.Ff & (1 << 21)) !== 0 &&
        JSON.stringify(d.tags.V) === '["alpha","gamma"]',
      'tags: multiple selection, two chosen',
      JSON.stringify({ Ff: d.tags?.Ff, V: d.tags?.V })
    );
    check(
      w('go').CA === 'Send' && w('go').H === '/P',
      'go: its label, Push behaviour',
      JSON.stringify(w('go'))
    );
    check(
      d.sig?.type === 'PDFSignature' && (d.sig.Ff & 2) !== 0,
      'sig: a required signature field'
    );
    check((d.when?.Ff & 1) !== 0, 'when: read only');
    check(
      w('turned').R === 90 && w('turned').rect.h > w('turned').rect.w,
      'turned: /MK /R 90, across the turned page',
      JSON.stringify(w('turned'))
    );
    check(
      ['a1', 'a2', 'a3'].every((n) => d[n]) && !d.name_1 && !d.name_2,
      'the arranged fields are in, the deleted copies are not',
      Object.keys(d).join(' ')
    );
  }
  await closeTool();

  /* Reopened: the settings read back ------------------------------------- */
  await openFile(join(root, 'Prepared.pdf'), 'Prepared.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens on it again');
  await until(() => !!document.querySelector('#side-panel .ffp-row'));
  await selectField('name');
  await propTab('General');
  check(
    (await propValue('Visibility')) === 'noprint' &&
      (await propValue('Tooltip')) === 'Your full name',
    'name: its visibility and tooltip read back'
  );
  await propTab('Appearance');
  check(
    (await propValue('Font')) === 'TiBo' &&
      (await propChecked('Auto')) === true &&
      (await propValue('Line style')) === 'dashed' &&
      (await propValue('Line thickness')) === '3' &&
      (await propValue('Fill colour')) === '#ffff00' &&
      (await propValue('Border colour')) === '#ff0000' &&
      (await propValue('Text colour')) === '#0000ff',
    'name: its appearance reads back',
    JSON.stringify([
      await propValue('Font'),
      await propChecked('Auto'),
      await propValue('Line style'),
      await propValue('Line thickness'),
      await propValue('Fill colour'),
      await propValue('Border colour'),
      await propValue('Text colour'),
    ])
  );
  await shot('04-reopened-appearance');
  await selectField('agree');
  await propTab('Options');
  check(
    (await propValue('Check box style')) === 'cross' &&
      (await propValue('Export value')) === 'Agreed' &&
      (await propChecked('Checked')) === true,
    'agree: its style, export value and Checked read back'
  );
  await selectField('colour');
  await propTab('Options');
  check(
    (await propValue('Export values')) === 'b\ng\nr' &&
      (await propValue('Selected option')) === 'Green' &&
      (await propChecked('Allow custom text')) === true &&
      (await propChecked('Sort items')) === true,
    'colour: its export values, choice and options read back',
    JSON.stringify(await propValue('Export values'))
  );
  await selectField('tags');
  await propTab('Options');
  check(
    JSON.stringify(
      await page.evaluate(() => {
        const s = [
          ...document.querySelectorAll('#side-panel .ffp-props select'),
        ].find((x) => x.multiple && x.offsetParent);
        return s ? [...s.selectedOptions].map((o) => o.value) : null;
      })
    ) === '["alpha","gamma"]',
    'tags: both chosen options read back'
  );
  await selectField('turned');
  await propTab('General');
  check(
    (await propValue('Orientation')) === '90',
    'turned: its orientation reads back'
  );
  // Applied again untouched: nothing lost
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  await untilToast(/fields|Applied|Nothing/i, 20000);
  await sleep(1000);
  {
    const a = inspectDoc(await PDFDocument.load(await docBytes()));
    const b = inspectDoc(await PDFDocument.load(bytes));
    const keep = (d) =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries(d)
            .sort(([x], [y]) => x.localeCompare(y))
            .map(([k, v]) => [
              k,
              {
                ...v,
                widgets: v.widgets.map((x) => ({
                  ...x,
                  rect: {
                    w: Math.round(x.rect.w),
                    h: Math.round(x.rect.h),
                  },
                })),
              },
            ])
        )
      );
    check(
      keep(a) === keep(b),
      'applied again untouched, every setting comes out as it went in'
    );
  }
  await closeTool();

  /* Filled in --------------------------------------------------------- */
  await page.evaluate(installField);
  await until(() => !!window.__field('name'), undefined, 15000);
  const fill = await page.evaluate(() => {
    const f = window.__field;
    const sel = (n) => f(n);
    return {
      pin: f('pin')?.type,
      codeMax: f('code')?.maxLength,
      codeComb: !!f('code')?.classList.contains('comb'),
      notes: f('notes')?.tagName,
      secret:
        !!f('secret') &&
        getComputedStyle(f('secret').closest('section')).visibility !==
          'hidden',
      colour: sel('colour')
        ? [...sel('colour').options].map((o) => `${o.value}=${o.textContent}`)
        : null,
      colourValue: sel('colour')?.value,
      tags: sel('tags')
        ? [
            sel('tags').multiple,
            [...sel('tags').selectedOptions].map((o) => o.value),
          ]
        : null,
      agree: f('agree')?.checked,
      // (pdf.js draws a read-only text field, no control to type in)
      when: !f('when') || f('when').disabled || f('when').readOnly,
      name: f('name')?.value,
    };
  });
  check(
    fill.pin === 'password',
    'filling in: the password field hides what is typed'
  );
  check(
    fill.codeMax === 6 && fill.codeComb,
    'filling in: the boxed field takes 6 characters, in boxes',
    JSON.stringify([fill.codeMax, fill.codeComb])
  );
  check(fill.notes === 'TEXTAREA', 'filling in: the multi-line field');
  check(!fill.secret, 'filling in: the hidden field is not shown');
  check(
    JSON.stringify(fill.colour) === '["b=Blue","g=Green","r=Red"]' &&
      fill.colourValue === 'g',
    'filling in: the dropdown shows the options, Green chosen',
    JSON.stringify(fill)
  );
  check(
    JSON.stringify(fill.tags) === '[true,["alpha","gamma"]]',
    'filling in: the list takes several choices, two chosen'
  );
  check(fill.agree === true, 'filling in: the checkbox is ticked');
  check(fill.when === true, 'filling in: the read-only date is locked');
  check(fill.name === 'Ada', 'filling in: the default value shows');
  await page.evaluate(() =>
    window.__field('colour')?.scrollIntoView({ block: 'center' })
  );
  await sleep(500);
  await shot('05-fill');
  {
    // Typing more than 6 characters into the boxes
    const at = await page.evaluate(async () => {
      const c = window.__field('code');
      c.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 300));
      const r = c.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(at.x, at.y);
    await page.keyboard.type('ABCDEFGH');
    await press('Tab');
    await sleep(300);
    check(
      (await page.evaluate(() => window.__field('code')?.value)) === 'ABCDEF',
      'filling in: the boxes stop at 6 characters'
    );
  }
  {
    // The dropdown's other choice: saved as its export value
    await page.evaluate(() => {
      const s = window.__field('colour');
      s.value = 'r';
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await sleep(1500);
    const doc = await PDFDocument.load(await docBytes());
    const d = inspectDoc(doc);
    check(
      d.colour?.V === 'r' && d.code?.V === 'ABCDEF',
      'filling in: the saved values are the export values',
      JSON.stringify([d.colour?.V, d.code?.V])
    );
  }
} catch (err) {
  console.error(err);
  failures++;
  await shot('error');
} finally {
  await app.close();
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
