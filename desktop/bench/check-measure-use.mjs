/**
 * Measuring the way people use it, with the real mouse and keys (beside
 * bench/check-measure.mjs, which checks the values):
 * - a perimeter or area left unfinished (Escape, another measuring tool)
 *   is forgotten: the next one starts from its own first click, and the
 *   info card no longer shows the unfinished one
 * - zooming in (Ctrl+wheel) between a perimeter's corners keeps them
 * - with Lock angles on, the double-click that finishes a perimeter adds
 *   no extra corner
 * - with Lock angles on and measurements not kept, the next perimeter
 *   starts where it's clicked (not locked to the last one's end)
 * - the Measure panel: the first click after typing a label (Add a
 *   comment…) or a scale (Calibrate) does what it says; Tab moves on
 *   through the fields; a pick in Precision and Space on a snapping box
 *   keep the keyboard where it was
 * - Delete (and Backspace) takes away the measurement selected; Undo
 *   brings it back
 * - a scale from a file's factors reads "1 in = 4 ft", not 4.000003
 * - a locked document that allows no markups says so when Measure is
 *   pressed
 *   node bench/check-measure-use.mjs
 * SHOT_DIR=<dir> saves screenshots there.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { DRAWING, drawingPdf } from './make-measure-fixtures.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  rgb,
} = require('pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const SHOTS = process.env.SHOT_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

/* Fixtures ------------------------------------------------------------ */

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-muse-'));

/** A page whose /VP scale is 1 in = 4 ft, its factor (1/18 ft a point)
 *  kept by the file's reader as a single-precision number */
async function fourFeetPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  page.drawText('Plan 1 in = 4 ft', { x: 60, y: 740, size: 12, font });
  page.drawLine({
    start: { x: 100, y: 500 },
    end: { x: 500, y: 500 },
    thickness: 1,
    color: rgb(0, 0, 0),
  });
  const nf = (o) => {
    const d = doc.context.obj({});
    d.set(PDFName.of('Type'), PDFName.of('NumberFormat'));
    d.set(PDFName.of('U'), PDFString.of(o.U));
    d.set(PDFName.of('C'), PDFNumber.of(o.C));
    d.set(PDFName.of('F'), PDFName.of('D'));
    d.set(PDFName.of('D'), PDFNumber.of(100));
    return d;
  };
  const m = doc.context.obj({});
  m.set(PDFName.of('Type'), PDFName.of('Measure'));
  m.set(PDFName.of('Subtype'), PDFName.of('RL'));
  m.set(PDFName.of('R'), PDFString.of('1 in = 4 ft'));
  m.set(PDFName.of('X'), doc.context.obj([nf({ U: 'ft', C: 1 / 18 })]));
  m.set(PDFName.of('D'), doc.context.obj([nf({ U: 'ft', C: 1 })]));
  m.set(PDFName.of('A'), doc.context.obj([nf({ U: 'sq ft', C: 1 })]));
  const vp = doc.context.obj({});
  vp.set(PDFName.of('Type'), PDFName.of('Viewport'));
  vp.set(PDFName.of('BBox'), doc.context.obj([36, 36, 576, 756]));
  vp.set(PDFName.of('Name'), PDFString.of('Plan'));
  vp.set(PDFName.of('Measure'), m);
  page.node.set(PDFName.of('VP'), doc.context.obj([vp]));
  return doc.save();
}

/** The drawing, locked by its owner: no markups may be added */
async function lockedPdf() {
  const qpdf = await require('@neslinesli93/qpdf-wasm')({
    locateFile: () => require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm'),
  });
  qpdf.FS.writeFile('/in.pdf', await drawingPdf());
  const rc = qpdf.callMain([
    '/in.pdf',
    '--encrypt',
    '',
    'owner-secret',
    '256',
    '--modify=none',
    '--annotate=n',
    '--',
    '/out.pdf',
  ]);
  if (rc !== 0) throw new Error(`qpdf ${rc}`);
  return qpdf.FS.readFile('/out.pdf');
}

const FX = {
  drawing: join(dir, 'drawing.pdf'),
  four: join(dir, 'four-feet.pdf'),
  locked: join(dir, 'locked.pdf'),
};
writeFileSync(FX.drawing, await drawingPdf());
writeFileSync(FX.four, await fourFeetPdf());
writeFileSync(FX.locked, await lockedPdf());

/* Helpers ------------------------------------------------------------- */

function helpers(page) {
  const until = async (fn, arg, timeout = 8000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const r = await page.evaluate(fn, arg).catch(() => false);
      if (r) return r;
      await sleep(120);
    }
    return false;
  };
  const shot = async (name) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  };
  const waitDoc = async () => {
    await until(
      () =>
        !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
          ?.total && !!globalThis.__pwMeasure,
      undefined,
      30000
    );
    await sleep(1500);
  };
  /** Page 1 at 100% (a point is a pixel); a PDF point on the screen */
  /** Page 1 where it is now */
  const where = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
      return { x: r.x, y: r.y, k: r.width / v.pageSizes(v.current)[0].width };
    });
  const showPage = async () => {
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setZoom(v.current, 1);
      v.goToPage(v.current, 1);
    });
    await sleep(1200);
    return page.evaluate(() => {
      const v = window.__acro.viewer;
      const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
      return { x: r.x, y: r.y, k: r.width / v.pageSizes(v.current)[0].width };
    });
  };
  const at = (g, x, y) => ({ x: g.x + x * g.k, y: g.y + (792 - y) * g.k });
  const hover = async (p) => {
    await page.mouse.move(p.x + 12, p.y + 12);
    await sleep(100);
    await page.mouse.move(p.x, p.y, { steps: 4 });
    await sleep(220);
  };
  const clickAt = async (p) => {
    await hover(p);
    await page.mouse.down();
    await page.mouse.up();
    await sleep(350);
  };
  const dblClickAt = async (p) => {
    await hover(p);
    await page.mouse.down({ clickCount: 1 });
    await page.mouse.up({ clickCount: 1 });
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await sleep(900);
  };
  const measurements = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      return v
        .pageAnnotations(v.current, 0)
        .filter((a) => /Dimension$/.test(a.intent ?? ''))
        .map((a) => ({
          id: a.id,
          intent: a.intent,
          vertices: a.vertices,
          line: a.linePoints,
          label: a.custom?.label,
        }));
    });
  const state = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const d = v.docIdOf(v.current);
      const b = globalThis.__pwMeasure;
      const card = document.querySelector('#measure-info');
      return {
        mode: b?.mode.get(d) ?? null,
        tool: v.annotTool(v.current),
        calibrating: b?.calibration.get(d).phase ?? null,
        card:
          card && !card.hidden && card.getClientRects().length
            ? card.innerText
            : '',
      };
    });
  /** The centre of the first visible element matching, scrolled to */
  const centre = (sel, text) =>
    page.evaluate(
      (sel, text) => {
        const e = [...document.querySelectorAll(sel)].find(
          (x) =>
            x.getClientRects().length &&
            (!text ||
              x.textContent.trim().startsWith(text) ||
              x.getAttribute('aria-label') === text)
        );
        if (!e) return null;
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      sel,
      text
    );
  /** A real click on it */
  const press = async (sel, text) => {
    const p = await centre(sel, text);
    if (!p) return false;
    await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.down();
    await sleep(60);
    await page.mouse.up();
    await sleep(400);
    return true;
  };
  /** The control the keyboard is on: its tag and how it's named */
  const focused = () =>
    page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return 'BODY';
      const label = e.closest('label')?.querySelector('.tp-label')?.textContent;
      return `${e.tagName}:${e.getAttribute('aria-label') ?? e.id ?? ''}:${label ?? ''}`;
    });
  const key = async (k) => {
    await page.keyboard.press(k);
    await sleep(350);
  };
  const toast = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.toast')].map((t) => t.textContent).join()
    );
  /** The toolbar's Measure menu: an item */
  const measureMenu = async (item) => {
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find(
        (b) => (b.getAttribute('aria-label') ?? '').startsWith('Measure')
      );
      btn?.parentElement.querySelector('.qb-arrow')?.click();
    });
    await sleep(350);
    await page.evaluate((item) => {
      [...document.querySelectorAll('.popover .menu-item')]
        .find((b) => b.textContent.trim().startsWith(item))
        ?.click();
    }, item);
    await sleep(600);
  };
  /** A measuring tool, from the open Measure panel */
  const tool = async (kind) => {
    const s = await state();
    if (s.mode === kind && s.tool) return true;
    return press(`.ms-panel .tp-tool-btn[data-tool="${kind}"]`);
  };
  const panelCheck = (label, on) =>
    page.evaluate(
      (label, on) => {
        const f = [...document.querySelectorAll('.ms-panel label')].find(
          (l) => l.querySelector('.tp-label')?.textContent.trim() === label
        );
        const i = f?.querySelector('input[type="checkbox"]');
        if (!i) return null;
        if (on !== undefined && i.checked !== on) i.click();
        return i.checked;
      },
      label,
      on
    );
  const select = (id) =>
    page.evaluate((id) => {
      const v = window.__acro.viewer;
      const a = v.annotation(v.current, id);
      if (a) v.selectAnnot(v.current, a);
      return !!a;
    }, id);
  return {
    until,
    shot,
    waitDoc,
    where,
    showPage,
    at,
    hover,
    clickAt,
    dblClickAt,
    measurements,
    state,
    centre,
    press,
    focused,
    key,
    toast,
    measureMenu,
    tool,
    panelCheck,
    select,
  };
}

const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
/** Annotation page space (y down) of a PDF point on the letter page */
const ps = (x, y) => ({ x, y: 792 - y });
const samePoints = (got, want) =>
  !!got &&
  got.length === want.length &&
  got.every((p, i) => near(p.x, want[i].x) && near(p.y, want[i].y));
const fmt = (vs) =>
  (vs ?? []).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/* 1. Unfinished shapes, Lock angles, the panel's keys, Delete --------- */

{
  const app = await launch({ args: [FX.drawing] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  // (away from the lines: no snapping onto them)
  void DRAWING;
  await H.measureMenu('Measure settings');
  check(
    !!(await H.until(
      () => !!document.querySelector('.ms-panel')?.getClientRects().length
    )),
    'Measure settings opens the Measure panel'
  );
  let g = await H.showPage();
  const A = [380, 300];
  const B = [450, 300];
  const C = [450, 240];

  // Perimeter: two corners, Escape, then a new one
  await H.tool('perimeter');
  await H.clickAt(H.at(g, 330, 650));
  await H.clickAt(H.at(g, 420, 650));
  await H.hover(H.at(g, 440, 620));
  check(
    /Perimeter/.test((await H.state()).card),
    'the info card shows the perimeter being drawn'
  );
  await H.key('Escape');
  const afterEsc = await H.state();
  check(
    !/Perimeter|Distance/.test(afterEsc.card),
    'Escape: the info card no longer shows the unfinished perimeter',
    JSON.stringify(afterEsc.card)
  );
  await H.tool('perimeter');
  const before = (await H.measurements()).length;
  await H.clickAt(H.at(g, ...A));
  await H.clickAt(H.at(g, ...B));
  await H.dblClickAt(H.at(g, ...C));
  let made = (await H.measurements()).at(-1);
  check(
    (await H.measurements()).length === before + 1 &&
      samePoints(made?.vertices, [ps(...A), ps(...B), ps(...C)]),
    'after Escape, the next perimeter has only its own three corners',
    fmt(made?.vertices)
  );

  // Two corners, Area, back to Perimeter
  await H.clickAt(H.at(g, 330, 650));
  await H.clickAt(H.at(g, 420, 650));
  await H.tool('area');
  await H.tool('perimeter');
  await H.clickAt(H.at(g, ...A));
  await H.clickAt(H.at(g, ...B));
  await H.dblClickAt(H.at(g, ...C));
  made = (await H.measurements()).at(-1);
  check(
    samePoints(made?.vertices, [ps(...A), ps(...B), ps(...C)]),
    'after switching to Area and back, the perimeter has only its own corners',
    fmt(made?.vertices)
  );

  // Zoomed in (Ctrl+wheel) between corners: the corners placed stay
  await H.clickAt(H.at(g, ...A));
  await H.clickAt(H.at(g, ...B));
  await page.mouse.move(H.at(g, ...B).x, H.at(g, ...B).y);
  await page.keyboard.down(MOD);
  await page.mouse.wheel({ deltaY: -300 });
  await page.keyboard.up(MOD);
  await sleep(1200);
  const zoomed = await H.where();
  await H.dblClickAt(H.at(zoomed, ...C));
  made = (await H.measurements()).at(-1);
  check(
    zoomed.k > 1.2 &&
      samePoints(made?.vertices, [ps(...A), ps(...B), ps(...C)]),
    'zoomed in between corners: the perimeter keeps the corners placed before',
    `${zoomed.k.toFixed(2)}x: ${fmt(made?.vertices)}`
  );
  g = await H.showPage();

  // Area: two corners, Escape, then a new one
  await H.tool('area');
  await H.clickAt(H.at(g, 330, 650));
  await H.clickAt(H.at(g, 420, 650));
  await H.key('Escape');
  await H.tool('area');
  await H.clickAt(H.at(g, ...A));
  await H.clickAt(H.at(g, ...B));
  await H.dblClickAt(H.at(g, ...C));
  made = (await H.measurements()).at(-1);
  check(
    made?.intent === 'PolygonDimension' &&
      samePoints(made?.vertices, [ps(...A), ps(...B), ps(...C)]),
    'after Escape, the next area has only its own corners',
    fmt(made?.vertices)
  );

  // Lock angles: the double-click that finishes adds no corner
  await H.panelCheck('Lock angles', true);
  await H.tool('perimeter');
  await H.clickAt(H.at(g, 380, 300));
  await H.clickAt(H.at(g, 450, 303));
  await H.dblClickAt(H.at(g, 460, 240));
  made = (await H.measurements()).at(-1);
  check(
    samePoints(made?.vertices, [ps(380, 300), ps(450, 300), ps(450, 240)]),
    'Lock angles: a perimeter finished with a double-click has the corners clicked, locked, and no more',
    fmt(made?.vertices)
  );

  // Lock angles, not kept: the next perimeter starts where it's clicked
  await H.panelCheck('Keep measurements on the page', false);
  await H.clickAt(H.at(g, 380, 300));
  await H.dblClickAt(H.at(g, 450, 305));
  await H.panelCheck('Keep measurements on the page', true);
  await H.clickAt(H.at(g, 330, 263));
  await H.clickAt(H.at(g, 400, 266));
  await H.dblClickAt(H.at(g, 410, 200));
  made = (await H.measurements()).at(-1);
  check(
    samePoints(made?.vertices, [ps(330, 263), ps(400, 263), ps(400, 200)]),
    'Lock angles with measurements not kept: the next perimeter starts at its own first click',
    fmt(made?.vertices)
  );
  await H.panelCheck('Lock angles', false);
  await H.key('Escape');

  // The panel: a label typed, then Add a comment… with one click
  const target = (await H.measurements()).at(-1);
  await H.select(target.id);
  await sleep(500);
  await H.press('.ms-panel #ms-label');
  await page.keyboard.type('Wall A');
  await H.press('.ms-panel .ms-comment');
  await sleep(400);
  check(
    await page.evaluate(
      () => !!document.querySelector('.cmt-box')?.getClientRects().length
    ),
    'after typing a label, one click on Add a comment… opens the comment'
  );
  check(
    (await H.measurements()).find((m) => m.id === target.id)?.label ===
      'Wall A',
    'the label typed is kept'
  );
  await H.shot('use-comment');
  await H.key('Escape');
  await H.key('Escape');
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.deselect(v.current);
  });
  await sleep(300);

  // A scale typed, then Calibrate with one click
  await H.press('.ms-panel [aria-label="Real length"]');
  await page.keyboard.down(MOD);
  await page.keyboard.press('a');
  await page.keyboard.up(MOD);
  await page.keyboard.type('20');
  await H.press('.ms-panel .ms-calibrate');
  const cal = await H.state();
  check(
    cal.calibrating && cal.calibrating !== 'idle',
    'after typing a scale, one click on Calibrate starts calibrating',
    String(cal.calibrating)
  );
  check(
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const b = globalThis.__pwMeasure;
      return b.scale.active(v.docIdOf(v.current)).world.value === 20;
    }),
    'the scale typed is kept'
  );
  await H.key('Escape');
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    globalThis.__pwMeasure.calibration.reset(v.docIdOf(v.current));
  });
  await sleep(400);

  // Tab moves on through the scale's fields
  await H.press('.ms-panel [aria-label="Length on the page"]');
  const tabs = [];
  for (let i = 0; i < 4; i++) {
    await H.key('Tab');
    tabs.push(await H.focused());
  }
  check(
    /Unit on the page/.test(tabs[0]) &&
      /Real length/.test(tabs[1]) &&
      /Real unit/.test(tabs[2]) &&
      !tabs.includes('BODY'),
    'Tab moves from Length on the page to its unit, Real length and its unit',
    tabs.join(' > ')
  );

  // A pick in Precision, Space on a snapping box
  await page.evaluate(() => document.querySelector('#ms-precision')?.focus());
  const precBefore = await page.evaluate(
    () => document.querySelector('#ms-precision')?.value
  );
  // (the list's own keys differ by system: a pick from the keyboard is a
  // change while the list has the keyboard)
  const other = await page.evaluate(
    () =>
      [...document.querySelector('#ms-precision').options].find(
        (o) => !o.selected
      )?.value
  );
  await page.select('#ms-precision', other);
  await sleep(400);
  const precAfter = await page.evaluate(() => ({
    value: document.querySelector('#ms-precision')?.value,
    focused: document.activeElement?.id,
  }));
  check(
    precAfter.value !== precBefore && precAfter.focused === 'ms-precision',
    'a pick in Precision keeps the keyboard there',
    JSON.stringify({ precBefore, ...precAfter })
  );
  await page.select('#ms-precision', precBefore);
  await sleep(300);
  const snapLabel = await page.evaluate(() => {
    const l = document.querySelector('.ms-aids label');
    l?.querySelector('input')?.focus();
    return l?.querySelector('.tp-label')?.textContent.trim();
  });
  const snapOn = await H.panelCheck(snapLabel);
  await H.key('Space');
  const afterSpace = await H.focused();
  check(
    (await H.panelCheck(snapLabel)) === !snapOn &&
      afterSpace.includes(snapLabel),
    `Space on "${snapLabel}" ticks it and keeps the keyboard there`,
    afterSpace
  );
  await H.key('Space');
  check(
    (await H.panelCheck(snapLabel)) === snapOn,
    'and Space again puts it back'
  );

  // Delete takes the selected measurement away; Undo brings it back
  await H.showPage();
  const n0 = (await H.measurements()).length;
  const victim = (await H.measurements()).at(-1);
  await page.evaluate(() => document.activeElement?.blur());
  await H.select(victim.id);
  await sleep(400);
  await H.key('Delete');
  const n1 = (await H.measurements()).length;
  check(
    n1 === n0 - 1 && !(await H.measurements()).some((m) => m.id === victim.id),
    'Delete takes away the measurement selected',
    `${n0} > ${n1}`
  );
  await page.keyboard.down(MOD);
  await page.keyboard.press('z');
  await page.keyboard.up(MOD);
  await sleep(900);
  check(
    (await H.measurements()).length === n0,
    'Undo brings it back',
    String((await H.measurements()).length)
  );
  const again = (await H.measurements()).at(-1);
  await H.select(again.id);
  await sleep(400);
  await H.key('Backspace');
  check((await H.measurements()).length === n0 - 1, 'Backspace does too');
  // (typing a label: Backspace is the label's)
  const kept = (await H.measurements()).at(-1);
  await H.select(kept.id);
  await sleep(400);
  await H.press('.ms-panel #ms-label');
  await page.keyboard.type('ab');
  await H.key('Backspace');
  check(
    (await H.measurements()).some((m) => m.id === kept.id),
    "Backspace while typing a label is the label's, not a delete",
    await H.focused()
  );
  await app.close();
}

/* 2. A file's scale, a locked file ------------------------------------ */

{
  const app = await launch({ args: [FX.four] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  await H.measureMenu('Measure settings');
  await H.until(
    () =>
      !!document.querySelector('.ms-panel .ms-area-list')?.getClientRects()
        .length,
    undefined,
    10000
  );
  const areas = await page.evaluate(
    () => document.querySelector('.ms-panel .ms-area-list')?.innerText ?? ''
  );
  check(
    /1 in = 4 ft/.test(areas) && !/4\.0000/.test(areas),
    "the file's scale reads 1 in = 4 ft",
    JSON.stringify(areas)
  );
  await app.close();
}

{
  const app = await launch({ args: [FX.locked] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Measure')
    );
    btn?.click();
  });
  await sleep(600);
  const s = await H.state();
  const said = await H.toast();
  check(
    /doesn't allow markups/.test(said) && !s.tool,
    'a locked document that allows no markups: Measure says so',
    JSON.stringify({ said, tool: s.tool })
  );
  await H.shot('use-locked');
  await app.close();
}

rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall ok');
process.exit(failures ? 1 : 0);
