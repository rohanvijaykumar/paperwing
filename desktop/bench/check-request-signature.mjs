/**
 * Request signature, in the real desktop app, as a person would use it:
 * - opened from E-Sign; every field placed by clicking, on a page that's
 *   turned too, with its name, what it's for and whether it has to be
 *   filled in (a *); the signature block, clicked and dragged, one step to
 *   undo
 * - without a signature field it says so, and changes nothing
 * - Email request puts the fields in the document as one Undo step, as
 *   ordinary form fields
 * - Prepare a form hands its fields over, not applied yet, and changes to
 *   the document's own
 * - both tools side by side: the same panel, light and dark, and at 360×280
 *
 *   node bench/check-request-signature.mjs [--shots <folder>]
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, PDFName, StandardFonts, degrees } = require('pdf-lib');

const root = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'request-signature-')
);
const at = process.argv.indexOf('--shots');
const shots = at > 0 ? resolve(process.argv[at + 1]) : join(root, 'shots');
mkdirSync(shots, { recursive: true });

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};

/* A contract with nothing to fill in yet; its second page is turned ---- */
const file = join(root, 'Agreement.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  page.drawText('Consulting agreement', {
    x: 60,
    y: 720,
    size: 20,
    font: bold,
  });
  [
    'This agreement is between Northwind Studio and the consultant named below.',
    'The consultant will review the drawings for the Harbour Street project and',
    'send written comments within ten working days of receiving them.',
    '',
    'The fee is $4,800, paid within 30 days of the final invoice.',
    'Either side may end this agreement with 14 days of written notice.',
  ].forEach((line, i) =>
    page.drawText(line, { x: 60, y: 684 - i * 19, size: 11.5, font })
  );
  page.drawText('For the consultant', { x: 60, y: 520, size: 12, font: bold });
  const turned = doc.addPage([612, 792]);
  turned.setRotation(degrees(90));
  writeFileSync(file, await doc.save());
}

// (an email would open: PAPERWING_SHARE_DRY_RUN only writes it down)
const app = await launch({ env: { PAPERWING_SHARE_DRY_RUN: '1' } });
const { page } = app;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
await page.setViewport({ width: 1440, height: 900 });
const theme = async (name) => {
  await page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
  }, name);
  await sleep(400);
};

const until = async (fn, arg, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(100);
  }
  return false;
};
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });

/** The middle of an element that's really there to press */
async function press(selector, text) {
  const p = await until(
    ({ selector, text }) => {
      const e = [...document.querySelectorAll(selector)].find(
        (x) =>
          x.getClientRects().length &&
          (text === undefined || x.textContent.trim() === text)
      );
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      return e.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    },
    { selector, text },
    8000
  );
  if (!p) throw new Error(`can't press ${selector} ${text ?? ''}`);
  await page.mouse.click(p.x, p.y);
  await sleep(150);
}

const state = () =>
  page.evaluate(() => window.__formPrep(window.__acro.viewer.current));
const count = (n) =>
  until(
    (n) => window.__formPrep(window.__acro.viewer.current)?.fields.length === n,
    n
  );

/** A point of a page as it's shown (points from its top left) */
async function pagePoint(index, x, y) {
  return page.evaluate(
    async ({ index, x, y }) => {
      const v = window.__acro.viewer;
      const layer = v
        .shadow()
        .querySelector(`.ffc-layer[data-page="${index}"]`);
      const size = v.pageSizes(v.current)[index];
      const spot = () => {
        const r = layer.getBoundingClientRect();
        const s =
          Math.max(r.width, r.height) / Math.max(size.width, size.height);
        return { x: r.x + x * s, y: r.y + y * s, s };
      };
      let p = spot();
      let hit = v.shadow().elementFromPoint(p.x, p.y);
      if (!hit || !layer.contains(hit)) {
        let s = layer.parentElement;
        while (
          s &&
          !(
            s.scrollHeight > s.clientHeight + 4 &&
            /auto|scroll/.test(getComputedStyle(s).overflowY)
          )
        )
          s = s.parentElement;
        const r = s.getBoundingClientRect();
        s.scrollTop += p.y - (r.y + r.height / 2);
        await new Promise((done) => setTimeout(done, 400));
        p = spot();
      }
      // (under a panel or the toolbar: not a click on the page)
      const e = document.elementFromPoint(p.x, p.y);
      if (!e || e !== v.shadow().host)
        throw new Error(`page ${index + 1} at ${x},${y} is covered`);
      return p;
    },
    { index, x, y }
  );
}
async function place(type, index, x, y) {
  await press(`#left-panel .tp-tool-btn[data-type="${type}"]`);
  const p = await pagePoint(index, x, y);
  await page.mouse.click(p.x, p.y);
  await sleep(250);
}
async function undo() {
  await page.keyboard.down(MOD);
  await page.keyboard.press('z');
  await page.keyboard.up(MOD);
  await sleep(300);
}

/** What the open document holds now */
async function docNow() {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const u = new Uint8Array(await v.exportBytes(v.current));
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000)
      s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return PDFDocument.load(Buffer.from(b64, 'base64'));
}

const openPanel = async (from, name) => {
  await press('#menubar button, #global-tabs button, .global-tab', from).catch(
    () => {}
  );
  await press('#left-panel .lp-tool', name);
  await until(() => !!window.__formPrep(window.__acro.viewer.current));
  await sleep(800);
};
const back = async () => {
  await press('#left-panel .lp-head-tool [aria-label="Back to tools"]');
  await sleep(300);
};
const inPanel = () =>
  page.evaluate(() => {
    const g = (e, p) => getComputedStyle(e)[p];
    const q = (s) => document.querySelector(`#left-panel ${s}`);
    const b = q('.tp-tool-btn');
    const run = q('.tp-run');
    return {
      button: [
        g(b, 'height'),
        g(b, 'borderRadius'),
        g(b, 'fontSize'),
        g(b, 'borderColor'),
      ].join(),
      run: [
        g(run, 'height'),
        g(run, 'borderRadius'),
        g(run, 'backgroundColor'),
      ].join(),
      wide: q('.tp-body').scrollWidth > q('.tp-body').clientWidth + 1,
    };
  });

try {
  await app.openFile(file);
  await until(
    () =>
      window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total === 2
  );
  await sleep(1200);
  await theme('light');

  // ---- Prepare a form, to compare with ----
  await openPanel('E-Sign', 'Prepare a form');
  const prepare = await inPanel();
  await shot('prepare-a-form');
  await theme('dark');
  await shot('prepare-a-form-dark');
  await theme('light');
  await place('text', 0, 150, 330);
  check(!!(await count(1)), 'a field placed in Prepare a form');

  // ---- handed over ----
  await press('#left-panel .ffc-action', 'Request signature…');
  const over = await until(() => {
    const s = window.__formPrep(window.__acro.viewer.current);
    return (
      document.querySelector('#left-panel .tp-run')?.textContent.trim() ===
        'Email request' &&
      s?.fields.length === 1 &&
      s
    );
  });
  check(
    over && over.fields[0].name === 'Text_1' && over.dirty,
    'Request signature opens with the field, still not applied'
  );
  await sleep(600);
  await press('#left-panel .ffc-clear');
  await press('.dlg-backdrop button', 'Clear');
  check(!!(await count(0)), 'the handed-over field cleared');
  await back();

  // ---- the tool, from E-Sign ----
  await openPanel('E-Sign', 'Request signature');
  const mine = await inPanel();
  check(
    mine.button === prepare.button && mine.run === prepare.run,
    'the same buttons as Prepare a form',
    `${mine.button} | ${mine.run}`
  );
  check(!mine.wide, 'the panel fits its width');
  const words = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '#left-panel .tp-group-title, #left-panel .tp-tool-btn, #left-panel .tp-run'
      ),
    ]
      .filter((e) => e.getClientRects().length)
      .map((e) => e.textContent.trim())
      .join('|')
  );
  check(
    words ===
      'Who signs|For signing|Signature block|Signature|Initials|Name|Date signed|Text field|Checkbox|More fields|Email|Company|Title|Date|Radio|Dropdown|List|Button|Image|Barcode|Email request',
    'the panel’s parts, top to bottom',
    words
  );
  await shot('request-signature-empty');

  // Nowhere to sign: said, and nothing changes
  await place('name', 0, 150, 420);
  await press('#left-panel .tp-run');
  check(
    !!(await until(() =>
      /nowhere to sign yet/.test(
        document.querySelector('.dlg-backdrop')?.textContent ?? ''
      )
    )),
    'without a signature field it says so'
  );
  await press('.dlg-backdrop button', 'OK');
  check(
    (await docNow()).getForm().getFields().length === 0,
    'and the document is as it was'
  );
  await undo();
  check(!!(await count(0)), 'the name taken back');

  // The signature block: a click
  await place('block', 0, 165, 370);
  let s = await state();
  check(
    s.fields
      .map((f) => `${f.name}${f.required ? '*' : ''}:${f.role}`)
      .join() ===
      'Signature*:signature,Name*:name,Title:title,Date signed*:date',
    'the block: signature, name, title, date signed; all but the title required',
    s.fields.map((f) => f.name + (f.required ? '*' : '')).join()
  );
  check(
    s.fields.every(
      (f, i) =>
        f.x === s.fields[0].x &&
        (!i || f.y > s.fields[i - 1].y + s.fields[i - 1].height)
    ),
    'one under the other'
  );
  check(s.selection.length === 4, 'all four selected');
  await undo();
  check(!!(await count(0)), 'one step to undo');

  // The block dragged out, and every other field
  await press('#left-panel .tp-tool-btn[data-type="block"]');
  const a = await pagePoint(0, 60, 290);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 120 * a.s, a.y + 60 * a.s, { steps: 4 });
  await page.mouse.move(a.x + 220 * a.s, a.y + 150 * a.s, { steps: 4 });
  await page.mouse.up();
  await sleep(300);
  s = await state();
  const bottom = Math.max(...s.fields.map((f) => f.y + f.height));
  check(
    s.fields.length === 4 &&
      s.fields.every((f) => Math.abs(f.width - 220) < 14) &&
      Math.abs(bottom - 440) < 14,
    'a block dragged out fills the box',
    `${s.fields.map((f) => Math.round(f.width))} to ${Math.round(bottom)}`
  );
  await place('initials', 0, 400, 500);
  await place('checkbox', 0, 70, 490);
  await place('email', 0, 420, 330);
  await shot('request-signature');
  await place('name', 0, 420, 370);
  s = await state();
  check(
    s.fields.at(-1).name === 'Name_2' && s.fields.at(-1).tooltip === 'Name',
    'a second name has a name of its own'
  );
  check(
    s.fields.every((f) => f.required === (f.role !== 'title')),
    'every field is required, but the title'
  );
  const stars = await page.evaluate(() => {
    const root = window.__acro.viewer.shadow();
    return [...root.querySelectorAll('.ffc-field')].map(
      (e) => !!e.querySelector('.ffc-star')
    );
  });
  check(
    stars.filter(Boolean).length === s.fields.filter((f) => f.required).length,
    'a * on each required field on the page'
  );
  check(
    (await page.evaluate(
      () => document.querySelectorAll('.ffp-row-star').length
    )) === s.fields.filter((f) => f.required).length,
    'and in Form fields'
  );

  // On the turned page the block reads the way the page does
  await place('block', 1, 300, 300);
  s = await state();
  const boxes = await page.evaluate(
    (ids) =>
      ids.map((id) => {
        const r = window.__acro.viewer
          .shadow()
          .querySelector(`.ffc-field[data-id="${id}"]`)
          .getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    s.fields.slice(-4).map((f) => f.id)
  );
  check(
    boxes.every(
      (b, i) =>
        b.w > b.h &&
        Math.abs(b.x - boxes[0].x) < 1.5 &&
        (!i || b.y > boxes[i - 1].y)
    ) && s.fields.slice(-4).every((f) => f.rotation === 90),
    'on a turned page the block is upright, top to bottom'
  );
  await shot('request-signature-turned');

  // Into the document, as one step
  const total = s.fields.length;
  await press('#left-panel .tp-run');
  // (who asks: check-request-email.mjs goes through it)
  await until(() => !!document.querySelector('#rq-name'));
  await page.keyboard.type('Alex Morgan');
  await page.keyboard.press('Tab');
  await page.keyboard.type('alex@example.com');
  await page.keyboard.press('Enter');
  await until(() => !window.__formPrep(window.__acro.viewer.current).dirty);
  await sleep(500);
  let form = (await docNow()).getForm();
  const types = Object.fromEntries(
    form
      .getFields()
      .map((f) => [
        f.getName(),
        `${f.constructor.name}${f.isRequired() ? '*' : ''}`,
      ])
  );
  check(
    Object.keys(types).length === total &&
      types.Signature === 'PDFSignature*' &&
      types.Name === 'PDFTextField*' &&
      types.Title === 'PDFTextField' &&
      types.Initials === 'PDFSignature*' &&
      Object.values(types).includes('PDFCheckBox*'),
    'ordinary form fields in the document, required ones marked',
    JSON.stringify(types)
  );
  check(
    form
      .getField('Name')
      .acroField.dict.lookup(PDFName.of('TU'))
      ?.decodeText?.() === 'Name',
    'each says what it’s for in other PDF apps'
  );
  await undo();
  await until(
    () => !window.__formPrep(window.__acro.viewer.current)?.fields.length
  );
  form = (await docNow()).getForm();
  check(form.getFields().length === 0, 'one Undo takes them all out');

  // Dark, and a small window
  await place('block', 0, 165, 370);
  await theme('dark');
  await shot('request-signature-dark');
  await theme('light');
  await page.setViewport({ width: 360, height: 280 });
  await sleep(700);
  await shot('request-signature-small');
  const small = await page.evaluate(() => {
    const run = document.querySelector('#left-panel .tp-run');
    const r = run?.getBoundingClientRect();
    return (
      !!r &&
      r.width > 0 &&
      r.left >= 0 &&
      r.right <= innerWidth + 0.5 &&
      r.bottom <= innerHeight + 0.5
    );
  });
  check(small, 'Email request is in reach at 360×280');
} catch (err) {
  await shot('failed').catch(() => {});
  check(false, String(err.stack || err));
} finally {
  await app.close();
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
console.log(`screenshots: ${shots}`);
process.exit(failures ? 1 : 0);
