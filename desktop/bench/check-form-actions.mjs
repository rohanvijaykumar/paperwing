/**
 * Prepare a form's Actions tab, in the real desktop app, as a person would:
 * - on a three-page PDF, fields given actions through the tab (Acrobat's
 *   Field Properties ▸ Actions): every kind (Run a JavaScript, Go to a
 *   page view, Open a web link, Submit a form, Reset a form, Show/hide a
 *   field, Execute a menu item, Import form data), on Mouse Up, Mouse
 *   Down, Mouse Enter, On Focus and On Blur, several in a row; a dialog
 *   that's missing something says so; each change undone and done again
 * - applied: the PDF checked with pdf-lib (/A and /AA, chained by /Next,
 *   as Acrobat writes them); reopened, the actions read back in the tab;
 *   edited, moved and deleted, and what's left alone written back as it
 *   was
 * - filled in: Paperwing runs them (a script's message, a field hidden and
 *   shown, a page shown, a web link shown before it opens, the form reset,
 *   the next page, scripts on focus and on pointing); Submit and Import
 *   are kept for other apps and do nothing here
 * - the tab in the light theme and in a small window
 *
 *   node bench/check-form-actions.mjs
 *
 * Pass/fail; screenshots go to $BENCH_TMP/form-actions/.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
} = require('pdf-lib');

const TMP = process.env.BENCH_TMP || tmpdir();
const root = join(TMP, 'form-actions');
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

/* The PDF: three pages ------------------------------------------------- */
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 3; i++) {
    const p = doc.addPage([612, 792]);
    p.drawText(`Actions, page ${i + 1}`, { x: 60, y: 740, size: 18, font });
  }
  writeFileSync(join(root, 'Actions.pdf'), await doc.save());
}

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const app = await launch({ env: { PAPERWING_TEST_SAVE_DIR: saves } });
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });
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

const prep = () =>
  page.evaluate(() => window.__formPrep(window.__acro.viewer.current));
const fieldOf = async (name) =>
  (await prep()).fields.find((f) => f.name === name);
/** A field's actions, as kinds by trigger ("U:hide,js") */
const kindsOf = async (name) => {
  const f = await fieldOf(name);
  return Object.entries(f?.actions ?? {})
    .map(([t, list]) => `${t}:${list.map((a) => a.kind).join(',')}`)
    .join(' ');
};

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
      const scale = (r) =>
        Math.max(r.width, r.height) / Math.max(size.width, size.height);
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
}

const propTab = (name) =>
  page.evaluate((name) => {
    const b = [
      ...document.querySelectorAll('#side-panel .ffp-tabs .tp-seg-btn'),
    ].find((x) => x.textContent.trim() === name);
    b?.click();
    return !!b;
  }, name);

const tabNames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#side-panel .ffp-tabs .tp-seg-btn')]
      .map((b) => b.textContent.trim())
      .join(',')
  );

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
  await setProp('Name', name, { type: true });
}

/** Takes the focus off whatever has it (so Ctrl+Z is the tool's) */
const blur = () =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    a?.blur?.();
  });

/* The Actions tab and its dialogs ------------------------------------- */

/** The list as shown: "Mouse Up: 1. Show/hide a field (Hide email) | …" */
const listShown = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#side-panel .ffa-group')]
      .map(
        (g) =>
          `${g.querySelector('.ffa-group-title').textContent}: ${[
            ...g.querySelectorAll('.ffa-item'),
          ]
            .map(
              (i) =>
                `${i.querySelector('.ffa-title').textContent} (${i.querySelector('.ffa-detail').textContent})`
            )
            .join(', ')}`
      )
      .join(' | ')
  );

const dialogOpen = () =>
  until(() => !!document.querySelector('.dlg-backdrop .ffa-dialog'), 0, 5000);
const dlg = {
  set: (label, value) =>
    page.evaluate(
      ({ label, value }) => {
        const box = [...document.querySelectorAll('.dlg-backdrop')].at(-1);
        const row = [...(box?.querySelectorAll('.tp-field') ?? [])].find(
          (r) => r.querySelector('.tp-label')?.textContent.trim() === label
        );
        const c = row?.querySelector('input, select, textarea');
        if (!c) return false;
        c.value = value;
        c.dispatchEvent(
          new Event(c.tagName === 'SELECT' ? 'change' : 'input', {
            bubbles: true,
          })
        );
        c.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      { label, value }
    ),
  radio: (text) =>
    page.evaluate((text) => {
      const box = [...document.querySelectorAll('.dlg-backdrop')].at(-1);
      const l = [...(box?.querySelectorAll('.ffp-radio label') ?? [])].find(
        (x) => x.textContent.trim() === text
      );
      l?.querySelector('input')?.click();
      return !!l;
    }, text),
  /** Ticks (or clears) a field in the dialog's list, or a checkbox row */
  tick: (text, on = true) =>
    page.evaluate(
      ({ text, on }) => {
        const box = [...document.querySelectorAll('.dlg-backdrop')].at(-1);
        const l = [
          ...(box?.querySelectorAll('.fd-check, label.tp-check') ?? []),
        ].find((x) => x.textContent.trim() === text);
        const i = l?.querySelector('input');
        if (i && i.checked !== on) i.click();
        return !!i;
      },
      { text, on }
    ),
  ok: async () => {
    await page.evaluate(() =>
      [...document.querySelectorAll('.dlg-backdrop')]
        .at(-1)
        ?.querySelector('.dlg-actions .accent-btn')
        ?.click()
    );
    await sleep(300);
    return page.evaluate(() => !document.querySelector('.dlg-backdrop'));
  },
  error: () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('.dlg-backdrop .ffa-error')].find(
          (e) => !e.hidden
        )?.textContent ?? ''
    ),
};

/** Adds an action: the trigger and action chosen, Add…, its settings
 *  set by `fill` (in its dialog), OK */
async function addAction(trigger, kind, fill) {
  await setProp('Select trigger', trigger);
  await setProp('Select action', kind);
  await page.evaluate(() =>
    document.querySelector('#side-panel .ffa-add')?.click()
  );
  if (!(await dialogOpen())) throw new Error(`no dialog for ${kind}`);
  await sleep(200);
  await fill();
  if (!(await dlg.ok()))
    throw new Error(`the ${kind} dialog didn't close: ${await dlg.error()}`);
  await sleep(250);
}

/** Picks an action in the list (by its trigger and place) */
const pickAction = (trigger, i) =>
  page.evaluate(
    ({ trigger, i }) => {
      const it = document.querySelector(
        `#side-panel .ffa-item[data-trigger="${trigger}"][data-index="${i}"]`
      );
      it?.click();
      return !!it;
    },
    { trigger, i }
  );
const listButton = (label) =>
  page.evaluate((label) => {
    const b = document.querySelector(
      `#side-panel .ffa-buttons button[aria-label="${label}"]`
    );
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, label);

/* PDF reading ---------------------------------------------------------- */
const text = (o) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';
/** An action and those chained after it, as plain words */
function chain(doc, obj) {
  const out = [];
  let a = obj;
  for (let i = 0; a && i < 50; i++) {
    const d = a instanceof PDFDict ? a : doc.context.lookup(a);
    if (!(d instanceof PDFDict)) break;
    const s = d.get(PDFName.of('S'))?.decodeText?.() ?? '';
    const v = (k) => d.lookup(PDFName.of(k));
    const step = { S: s };
    if (s === 'JavaScript') step.JS = text(v('JS'));
    if (s === 'URI') step.URI = text(v('URI'));
    if (s === 'Named') step.N = v('N')?.decodeText();
    if (s === 'ImportData') step.F = text(v('F'));
    if (s === 'Hide') {
      const t = v('T');
      step.T =
        t instanceof PDFArray ? t.asArray().map(text).join(',') : text(t);
      step.H = v('H') === PDFBool.False ? false : true;
    }
    if (s === 'ResetForm' || s === 'SubmitForm') {
      const f = v('Fields');
      step.Fields = f instanceof PDFArray ? f.asArray().map(text) : [];
      step.Flags = v('Flags') instanceof PDFNumber ? v('Flags').asNumber() : 0;
    }
    if (s === 'SubmitForm') step.F = text(v('F')?.lookup?.(PDFName.of('F')));
    if (s === 'GoTo') {
      const dest = v('D');
      const arr = dest instanceof PDFArray ? dest.asArray() : [];
      step.page = doc.getPages().findIndex((p) => p.ref === arr[0]);
      step.fit = arr[1]?.decodeText?.();
    }
    out.push(step);
    a = d.get(PDFName.of('Next'));
    if (a instanceof PDFArray) a = a.get(0);
  }
  return out;
}
function actionsIn(doc, name) {
  const field = doc.getForm().getField(name);
  const w = field.acroField.getWidgets()[0].dict;
  const aa = w.lookup(PDFName.of('AA'));
  const out = { A: chain(doc, w.get(PDFName.of('A'))) };
  if (aa instanceof PDFDict)
    for (const [k, v] of aa.entries()) out[k.decodeText()] = chain(doc, v);
  const fieldAA = field.acroField.dict.lookup(PDFName.of('AA'));
  out.fieldAA =
    fieldAA instanceof PDFDict ? fieldAA.keys().map((k) => k.decodeText()) : [];
  return out;
}
const words = (steps) =>
  steps
    .map((s) =>
      [s.S, s.JS ?? s.URI ?? s.N ?? s.F ?? s.T ?? '', s.page ?? '']
        .filter((x) => x !== '')
        .join(':')
    )
    .join(' > ');

/* Fill mode ------------------------------------------------------------ */
const installField = () => {
  window.__field = (name) =>
    [
      ...(window.__acro?.viewer
        ?.shadow()
        ?.querySelectorAll('.pwf-layer [data-element-id]') ?? []),
    ].find((x) => x.getAttribute('name') === name && x.getClientRects().length);
  /** A field's widget on the page (its section), by name */
  window.__section = (name) => {
    const root = window.__acro?.viewer?.shadow();
    for (const id of window.__acro.fieldIds(name)) {
      const s = root?.querySelector(
        `.pwf-layer section[data-annotation-id="${id}"]`
      );
      if (s) return s;
    }
    return null;
  };
};
await page.evaluateOnNewDocument(installField);
await page.evaluate(installField);
const currentPage = () =>
  page.evaluate(
    () => window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.current
  );
async function goToPage(n) {
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    n
  );
  await sleep(700);
}
/** Where a field's widget is on the screen (scrolled into view) */
async function sectionAt(name) {
  return page.evaluate(async (name) => {
    const s = window.__section(name);
    if (!s) return null;
    s.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 400));
    const r = s.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, name);
}
async function clickSection(name) {
  const at = await sectionAt(name);
  if (!at) throw new Error(`no field ${name} on the page`);
  await page.mouse.click(at.x, at.y);
  await sleep(500);
}
const shownOnPage = (name) =>
  page.evaluate((name) => {
    const s = window.__section(name);
    return s ? getComputedStyle(s).visibility !== 'hidden' : null;
  }, name);
const fieldValue = (name) =>
  page.evaluate((name) => window.__field(name)?.value ?? null, name);
/** The message dialog's text, once one shows (and closes it) */
async function message(timeout = 8000) {
  const t = await until(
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
  return t || null;
}

/* ===================================================================== */
try {
  await openFile(join(root, 'Actions.pdf'), 'Actions.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens');
  await until(() => !!document.querySelector('#side-panel .ffp'));

  /* The fields --------------------------------------------------------- */
  const FIELDS = [
    ['text', 'name', 120, 120],
    ['text', 'email', 120, 170],
    ['button', 'actions', 120, 230],
    ['button', 'link', 120, 280],
    ['button', 'clear', 120, 330],
    ['button', 'next', 120, 380],
    ['button', 'send', 120, 430],
    ['checkbox', 'agree', 320, 230],
  ];
  for (const [type, name, x, y] of FIELDS) {
    await place(type, 0, x, y);
    await nameIt(name);
  }
  check(
    (await prep()).fields.map((f) => f.name).join() ===
      FIELDS.map((f) => f[1]).join(),
    'eight fields placed and named'
  );

  /* A button: Show/hide, a script, a page view ------------------------- */
  await selectField('actions');
  await sleep(300);
  check(
    (await tabNames()) === 'General,Appearance,Options,Actions',
    'a button has an Actions tab',
    await tabNames()
  );
  check(await propTab('Actions'), 'the Actions tab opens');
  check(
    (await listShown()) === '' &&
      (await page.evaluate(
        () => !!document.querySelector('#side-panel .ffa-empty')
      )),
    'no actions yet: the list says how to add one'
  );
  await shot('01-actions-empty');

  // Show/hide with no field ticked: OK says what's missing
  await setProp('Select trigger', 'U');
  await setProp('Select action', 'hide');
  await page.evaluate(() =>
    document.querySelector('#side-panel .ffa-add')?.click()
  );
  await dialogOpen();
  await shot('02-dialog-hide');
  check(
    !(await dlg.ok()) && /Select at least one field/.test(await dlg.error()),
    'Show/hide a field with no field: OK says to select one'
  );
  await dlg.tick('email');
  await dlg.radio('Hide');
  check(await dlg.ok(), 'with a field ticked, OK adds it');
  await sleep(300);

  await addAction('U', 'js', async () => {
    await shot('03-dialog-js');
    await dlg.set('JavaScript', 'app.alert("Hello from the button");');
  });
  await addAction('U', 'goto', async () => {
    await dlg.set('Page', '3');
    await dlg.set('View', 'FitH');
    await shot('04-dialog-goto');
  });
  check(
    (await kindsOf('actions')) === 'U:hide,js,goto',
    'three Mouse Up actions, in the order added',
    await kindsOf('actions')
  );
  check(
    (await listShown()) ===
      'Mouse Up: Show/hide a field (Hide email), Run a JavaScript (app.alert("Hello from the button");), Go to a page view (Page 3, Fit width)',
    'the list shows each action and what it does',
    await listShown()
  );
  await shot('05-actions-list');

  // Each change is an Undo step until Apply
  {
    const undo = (await prep()).undo.slice(-3).join();
    check(
      undo === 'Add an action,Add an action,Add an action',
      'each action added is an Undo step',
      undo
    );
    await blur();
    await press('z', [MOD]);
    await sleep(500);
    check(
      (await kindsOf('actions')) === 'U:hide,js',
      'Ctrl+Z takes the last action away',
      await kindsOf('actions')
    );
    await press('z', [MOD, 'Shift']);
    await sleep(500);
    check(
      (await kindsOf('actions')) === 'U:hide,js,goto',
      'Ctrl+Shift+Z puts it back',
      await kindsOf('actions')
    );
  }
  // Moved: the script up, then back down
  await propTab('Actions');
  await pickAction('U', 1);
  check(await listButton('Move up'), 'Move up');
  check(
    (await kindsOf('actions')) === 'U:js,hide,goto',
    'the script moves above Show/hide',
    await kindsOf('actions')
  );
  await listButton('Move down');
  check(
    (await kindsOf('actions')) === 'U:hide,js,goto',
    'and back down',
    await kindsOf('actions')
  );
  // Mouse Enter: a script (pdf.js doesn't run a button's own: Paperwing
  // does)
  await addAction('E', 'js', () =>
    dlg.set('JavaScript', 'this.getField("name").value = "pointed at";')
  );

  /* The other buttons -------------------------------------------------- */
  await selectField('link');
  await sleep(300);
  check(
    (await page.evaluate(() =>
      [...document.querySelectorAll('#side-panel .ffp-tabs .tp-seg-btn')]
        .find((b) => b.classList.contains('is-on'))
        ?.textContent.trim()
    )) === 'Actions',
    'the Actions tab stays chosen for the next field'
  );
  await addAction('U', 'uri', () => dlg.set('Web address', 'example.com/form'));
  check(
    (await fieldOf('link')).actions?.U?.[0]?.url === 'https://example.com/form',
    'a web address typed without https:// gets it'
  );

  await selectField('clear');
  await sleep(300);
  await addAction('U', 'reset', async () => {
    await dlg.radio('Only these fields');
    await dlg.tick('name');
  });

  await selectField('next');
  await sleep(300);
  await addAction('U', 'named', () => dlg.set('Menu item', 'NextPage'));

  await selectField('send');
  await sleep(300);
  await addAction('U', 'submit', async () => {
    await dlg.set('Web address (URL)', 'https://example.com/submit');
    await dlg.set('Export format', 'HTML');
    await dlg.radio('Only these fields');
    await dlg.tick('name');
    await dlg.tick('email');
    await dlg.tick('Include empty fields');
    await shot('06-dialog-submit');
  });
  await addAction('D', 'import', () => dlg.set('Data file', 'answers.fdf'));

  await selectField('agree');
  await sleep(300);
  check(
    (await tabNames()) === 'General,Appearance,Options,Actions',
    'a checkbox has an Actions tab'
  );
  await propTab('Actions');
  await addAction('U', 'hide', async () => {
    await dlg.radio('Show');
    await dlg.tick('email');
  });

  await selectField('name');
  await sleep(300);
  check(
    (await tabNames()) ===
      'General,Appearance,Options,Format,Validate,Calculate,Actions',
    'a text field has seven tabs',
    await tabNames()
  );
  await shot('07-text-tabs');
  await propTab('Actions');
  await addAction('Fo', 'js', () =>
    dlg.set('JavaScript', 'this.getField("email").value = "focused";')
  );
  await addAction('Bl', 'js', () => dlg.set('JavaScript', 'var left = 1;'));
  // Edited: the On Blur script changed
  await pickAction('Bl', 0);
  await listButton('Edit');
  await dialogOpen();
  await dlg.set('JavaScript', 'var left = 2;');
  await dlg.ok();
  await sleep(300);
  check(
    (await fieldOf('name')).actions?.Bl?.[0]?.script === 'var left = 2;' &&
      (await prep()).undo.at(-1) === 'Edit an action',
    'Edit… changes an action (an Undo step)'
  );
  // Deleted, and put back with Ctrl+Z
  await pickAction('Bl', 0);
  await listButton('Delete');
  check(
    !(await fieldOf('name')).actions?.Bl,
    'Delete takes it away',
    await kindsOf('name')
  );
  await blur();
  await press('z', [MOD]);
  await sleep(500);
  check(
    (await kindsOf('name')) === 'Fo:js Bl:js',
    'Ctrl+Z puts it back',
    await kindsOf('name')
  );
  await propTab('Actions');
  await shot('08-text-actions');

  /* Apply, and the PDF ------------------------------------------------- */
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  check(
    !!(await untilToast(/Added 8 fields/, 20000)),
    'Apply fields puts them in the document'
  );
  await sleep(1000);
  const bytes = await docBytes();
  writeFileSync(join(root, 'Prepared.pdf'), bytes);
  // (a copy to fill in, opened in a tab of its own)
  writeFileSync(join(root, 'Fill.pdf'), bytes);
  let before;
  {
    const doc = await PDFDocument.load(bytes);
    const a = (n) => actionsIn(doc, n);
    before = Object.fromEntries(
      FIELDS.map(([, n]) => [n, JSON.stringify(a(n))])
    );
    check(
      words(a('actions').A) ===
        'Hide:email > JavaScript:app.alert("Hello from the button"); > GoTo:2' &&
        a('actions').A[0].H === true &&
        a('actions').A[2].fit === 'FitH',
      'actions: Mouse Up is the widget’s /A, chained by /Next, as Acrobat writes it',
      words(a('actions').A)
    );
    check(
      words(a('actions').E ?? []) ===
        'JavaScript:this.getField("name").value = "pointed at";',
      'actions: Mouse Enter in the widget’s /AA /E'
    );
    check(
      words(a('link').A) === 'URI:https://example.com/form',
      'link: an /URI action'
    );
    check(
      a('clear').A[0]?.S === 'ResetForm' &&
        a('clear').A[0].Fields.join() === 'name' &&
        a('clear').A[0].Flags === 0,
      'clear: a /ResetForm of the name field',
      JSON.stringify(a('clear').A)
    );
    check(words(a('next').A) === 'Named:NextPage', 'next: /Named /NextPage');
    const sub = a('send').A[0];
    check(
      sub?.S === 'SubmitForm' &&
        sub.F === 'https://example.com/submit' &&
        sub.Fields.join() === 'name,email' &&
        sub.Flags === (2 | 4),
      'send: /SubmitForm, HTML, the two fields, empty ones included',
      JSON.stringify(sub)
    );
    check(
      words(a('send').D ?? []) === 'ImportData:answers.fdf',
      'send: Mouse Down imports answers.fdf'
    );
    check(
      a('agree').A[0]?.S === 'Hide' && a('agree').A[0].H === false,
      'agree: shows email (/H false)'
    );
    check(
      Object.keys(a('name'))
        .filter((k) => !['A', 'fieldAA'].includes(k))
        .sort()
        .join() === 'Bl,Fo' && !a('name').fieldAA.includes('Fo'),
      'name: On Focus and On Blur in the widget’s /AA, not the field’s'
    );
  }
  await closeTool();

  /* Reopened: read back, edited, moved, deleted ------------------------ */
  await openFile(join(root, 'Prepared.pdf'), 'Prepared.pdf');
  check(await openTool('Prepare a form'), 'Prepare a form opens on it again');
  await until(
    () => document.querySelectorAll('#side-panel .ffp-row').length === 8,
    undefined,
    15000
  );
  await selectField('actions');
  await sleep(300);
  await propTab('Actions');
  check(
    (await listShown()) ===
      'Mouse Up: Show/hide a field (Hide email), Run a JavaScript (app.alert("Hello from the button");), Go to a page view (Page 3, Fit width) | Mouse Enter: Run a JavaScript (this.getField("name").value = "pointed at";)',
    'reopened: the button’s actions read back in the tab',
    await listShown()
  );
  await shot('09-reopened');
  await selectField('send');
  await sleep(300);
  check(
    (await listShown()) ===
      'Mouse Up: Submit a form (https://example.com/submit (HTML)) | Mouse Down: Import form data (answers.fdf)',
    'reopened: Submit and Import read back',
    await listShown()
  );
  // The submit dialog shows what was set
  await pickAction('U', 0);
  await listButton('Edit');
  await dialogOpen();
  const shown = await page.evaluate(() => {
    const box = document.querySelector('.dlg-backdrop');
    const v = (label) =>
      [...box.querySelectorAll('.tp-field')]
        .find((r) => r.querySelector('.tp-label')?.textContent === label)
        ?.querySelector('input, select')?.value;
    return {
      url: v('Web address (URL)'),
      format: v('Export format'),
      only: [...box.querySelectorAll('.ffp-radio input')].find((i) => i.checked)
        ?.value,
      ticked: [...box.querySelectorAll('.fd-check input')]
        .filter((i) => i.checked)
        .map((i) => i.value)
        .join(),
      empty: [...box.querySelectorAll('label.tp-check')]
        .find((l) => l.textContent.includes('Include empty'))
        ?.querySelector('input')?.checked,
    };
  });
  check(
    shown.url === 'https://example.com/submit' &&
      shown.format === 'HTML' &&
      shown.only === 'only' &&
      shown.ticked === 'name,email' &&
      shown.empty === true,
    'its dialog shows the address, format and fields set',
    JSON.stringify(shown)
  );
  await press('Escape');
  await sleep(300);

  // The button's actions: the page view changed to page 2, the script
  // moved first, Show/hide deleted
  await selectField('actions');
  await sleep(300);
  await propTab('Actions');
  await pickAction('U', 2);
  await listButton('Edit');
  await dialogOpen();
  await dlg.set('Page', '2');
  await dlg.set('View', 'Fit');
  await dlg.ok();
  await sleep(300);
  await pickAction('U', 1);
  await listButton('Move up');
  await pickAction('U', 1);
  await listButton('Delete');
  check(
    (await kindsOf('actions')) === 'U:js,goto E:js',
    'edited, moved and deleted',
    await kindsOf('actions')
  );
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-run')?.click()
  );
  check(!!(await untilToast(/Added 8 fields/, 20000)), 'applied again');
  await sleep(1000);
  const bytes2 = await docBytes();
  writeFileSync(join(root, 'Edited.pdf'), bytes2);
  {
    const doc = await PDFDocument.load(bytes2);
    const a = actionsIn(doc, 'actions');
    check(
      words(a.A) ===
        'JavaScript:app.alert("Hello from the button"); > GoTo:1' &&
        a.A[1].fit === 'Fit',
      'the PDF has the script, then page 2 (Fit page)',
      words(a.A)
    );
    const same = FIELDS.map(([, n]) => n).filter(
      (n) => n !== 'actions' && JSON.stringify(actionsIn(doc, n)) !== before[n]
    );
    check(
      same.length === 0,
      'every other field’s actions come out as they went in',
      same.join()
    );
    check(
      JSON.stringify(a.E) === JSON.stringify(JSON.parse(before.actions).E),
      'the Mouse Enter left alone is as it was'
    );
  }
  await closeTool();
  // (filled in from the first PDF: every action there)
  await openFile(join(root, 'Fill.pdf'), 'Fill.pdf');

  /* Filled in: what Paperwing runs ------------------------------------- */
  await page.evaluate(installField);
  await until(() => !!window.__section('actions'), undefined, 15000);
  await goToPage(1);
  check((await shownOnPage('email')) === true, 'filling in: email shows');
  await clickSection('actions');
  const said = await message();
  check(
    said === 'Hello from the button',
    'filling in: the button’s script shows its message',
    String(said)
  );
  await sleep(800);
  check(
    (await currentPage()) === 3,
    'filling in: then page 3 shows',
    String(await currentPage())
  );
  await goToPage(1);
  check(
    (await shownOnPage('email')) === false,
    'filling in: Show/hide hid the email field'
  );
  await shot('10-fill-hidden');
  await clickSection('agree');
  check(
    (await shownOnPage('email')) === true,
    'filling in: the checkbox’s Show/hide shows it again'
  );
  // Reset: name typed in, then cleared
  {
    const at = await page.evaluate(async () => {
      const c = window.__field('name');
      c.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 300));
      const r = c.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(at.x, at.y);
    await sleep(300);
    check(
      (await fieldValue('email')) === 'focused',
      'filling in: the On Focus script ran',
      String(await fieldValue('email'))
    );
    await press('a', [MOD]);
    await page.keyboard.type('Ada');
    await press('Tab');
    await sleep(400);
    check((await fieldValue('name')) === 'Ada', 'filling in: typed Ada');
    await clickSection('clear');
    await sleep(500);
    check(
      (await fieldValue('name')) === '' &&
        (await fieldValue('email')) === 'focused',
      'filling in: Reset a form clears the name field, only',
      `${await fieldValue('name')}|${await fieldValue('email')}`
    );
  }
  // Pointing at the button runs its Mouse Enter script
  {
    const at = await sectionAt('actions');
    await page.mouse.move(at.x - 300, at.y);
    await sleep(200);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await sleep(600);
    check(
      (await fieldValue('name')) === 'pointed at',
      'filling in: pointing at the button runs its Mouse Enter script',
      String(await fieldValue('name'))
    );
    await page.mouse.move(at.x - 300, at.y);
  }
  // The web link: where it goes, before anything opens
  await clickSection('link');
  const pop = await until(
    () => document.querySelector('.lk-popover .lk-address')?.textContent,
    undefined,
    5000
  );
  check(
    pop === 'example.com/form',
    'filling in: Open a web link shows where it goes, with Open and Copy',
    String(pop)
  );
  await shot('11-fill-link');
  check(
    await page.evaluate(
      () =>
        !document.querySelector('.lk-popover .lk-remove') &&
        !!document.querySelector('.lk-popover .lk-copy')
    ),
    'filling in: its card has no Remove link'
  );
  await press('Escape');
  await sleep(300);
  // The next page
  await goToPage(1);
  await clickSection('next');
  await sleep(700);
  check(
    (await currentPage()) === 2,
    'filling in: Execute a menu item goes to the next page',
    String(await currentPage())
  );
  // Submit and Import: kept for other apps, nothing here
  await goToPage(1);
  const pages = await currentPage();
  await clickSection('send');
  await sleep(800);
  check(
    (await currentPage()) === pages &&
      (await page.evaluate(
        () => !document.querySelector('.dlg-backdrop, .lk-popover')
      )),
    'filling in: Submit a form and Import form data do nothing here'
  );

  /* The tab in the light theme, and in a small window ------------------ */
  await openTool('Prepare a form');
  await until(
    () => document.querySelectorAll('#side-panel .ffp-row').length === 8,
    undefined,
    15000
  );
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'light');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  });
  await sleep(500);
  await selectField('actions');
  await sleep(300);
  await propTab('Actions');
  await shot('12-light');
  await pickAction('U', 1);
  await listButton('Edit');
  await dialogOpen();
  await shot('13-light-dialog');
  await press('Escape');
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'dark');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  });
  await page.setViewport({ width: 360, height: 280 });
  await sleep(800);
  await shot('14-small');
  const over = await page.evaluate(() => {
    const p = document.querySelector('#side-panel .ffp');
    return p ? p.scrollWidth - p.clientWidth : -1;
  });
  check(
    over <= 1,
    'the Actions tab fits a 360×280 window across',
    String(over)
  );
  await page.setViewport({ width: 1440, height: 900 });
  await sleep(500);
  await closeTool();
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
