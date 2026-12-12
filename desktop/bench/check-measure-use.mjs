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
 * - another app's dimension line with no scale of its own is valued as it
 *   shows (info card, CSV, after its end is dragged), never at the page
 *   scale; one with /CP /Top keeps its caption above the line, edited
 * - Delete takes away any markup selected (one Undo step), Redo brings it back
 *   (Windows, Linux); a measurement's menu has no Add link
 * - feet and inches keep their 0 inches ("3 ft 0 1/64 in"); a tiny value
 *   never reads 0; a scale in points reads per inch; an outline whose
 *   sides cross has the area of its loops; a unit changed converts
 * - on a page turned 90°, ΔX, ΔY and the angle are as the page is seen
 * - the page scale is saved in the file (a page-sized /VP on each page)
 *   and read back
 * - on a map, a measurement's text is its distance along the earth, the
 *   info card's, also once saved and opened again
 * - a small window: the first-run toast keeps under and clear of the
 *   menus; the info card isn't under the floating panel; the magnifier
 *   stays in the page area; the tour's Show me rings the Measure button
 *   node bench/check-measure-use.mjs
 * SHOT_DIR=<dir> saves screenshots there; PART=3,5 runs those parts.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { DRAWING, drawingPdf, geoPdf } from './make-measure-fixtures.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  rgb,
  degrees,
} = require('pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const SHOTS = process.env.SHOT_DIR;
/** PART=3,5 runs those parts only */
const part = (n) =>
  !process.env.PART || process.env.PART.split(',').includes(String(n));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
/** Remove a temporary folder; a closed app can still be writing its cache */
const tidy = (p) => {
  try {
    rmSync(p, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 300,
    });
  } catch (e) {
    console.log(`(left ${p}: ${e.code})`);
  }
};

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

/**
 * Another app's markups: page 1 has a dimension line with no /Measure
 * (its text "4.00 in", 288 pt long), one with its own /Measure (1 in =
 * 10 ft, 144 pt: 20 ft) and its caption above the line (/CP /Top), and a
 * rectangle (Square); page 2 is turned 90° and empty.
 */
async function othersPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const turned = doc.addPage([612, 792]);
  turned.setRotation(degrees(90));
  const ctx = doc.context;
  const nf = (U, C) =>
    ctx.obj({
      Type: 'NumberFormat',
      U: PDFString.of(U),
      C: PDFNumber.of(C),
      F: 'D',
      D: PDFNumber.of(100),
    });
  const measure = ctx.obj({
    Type: 'Measure',
    Subtype: 'RL',
    R: PDFString.of('1 in = 10 ft'),
    X: ctx.obj([nf('ft', 10 / 72)]),
    D: ctx.obj([nf('ft', 1)]),
    A: ctx.obj([nf('sq ft', 1)]),
  });
  const line = (L, extra) =>
    ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Line',
        IT: 'LineDimension',
        Rect: ctx.obj([L[0] - 10, L[1] - 20, L[2] + 10, L[3] + 20]),
        L: ctx.obj(L),
        C: ctx.obj([1, 0, 0]),
        F: PDFNumber.of(4),
        ...extra,
      })
    );
  const bare = line([100, 650, 388, 650], {
    Contents: PDFString.of('4.00 in'),
  });
  const measured = line([100, 500, 244, 500], {
    Contents: PDFString.of('20.00 ft'),
    Measure: measure,
    Cap: true,
    CP: 'Top',
  });
  const square = ctx.register(
    ctx.obj({
      Type: 'Annot',
      Subtype: 'Square',
      Rect: ctx.obj([300, 200, 400, 300]),
      C: ctx.obj([0, 0, 1]),
      F: PDFNumber.of(4),
    })
  );
  page.node.set(PDFName.of('Annots'), ctx.obj([bare, measured, square]));
  return doc.save();
}

const FX = {
  drawing: join(dir, 'drawing.pdf'),
  four: join(dir, 'four-feet.pdf'),
  locked: join(dir, 'locked.pdf'),
  others: join(dir, 'others.pdf'),
  geo: join(dir, 'geo.pdf'),
};
writeFileSync(FX.drawing, await drawingPdf());
writeFileSync(FX.four, await fourFeetPdf());
writeFileSync(FX.locked, await lockedPdf());
writeFileSync(FX.others, await othersPdf());
writeFileSync(FX.geo, await geoPdf());

/** What the app downloads next (a CSV export): its text */
async function downloads(app) {
  const folder = join(app.userData, 'downloads');
  const s = await app.browser.target().createCDPSession();
  await s.send('Browser.setDownloadBehavior', {
    behavior: 'allowAndName',
    downloadPath: folder,
    eventsEnabled: true,
  });
  const done = [];
  s.on('Browser.downloadProgress', (e) => {
    if (e.state === 'completed') done.push(e.guid);
  });
  return async (timeout = 8000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const guid = done.shift();
      if (guid) return readFileSync(join(folder, guid), 'utf8');
      await sleep(150);
    }
    return null;
  };
}

/** The open document's bytes, as it would be saved */
async function savedBytes(page) {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const buf = new Uint8Array(await v.exportBytes(v.current));
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000)
      s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
}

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

if (part(1)) {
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
  // (select the field's text: a scripted ⌘A doesn't select on a Mac)
  await page.$eval('.ms-panel [aria-label="Real length"]', (el) => el.select());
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
    'the scale typed is kept',
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      return JSON.stringify(
        globalThis.__pwMeasure.scale.active(v.docIdOf(v.current)).world
      );
    })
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

if (part(2)) {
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

if (part(2)) {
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

/* 3. Other apps' markups, Delete and Redo, numbers, the page scale ---- */

/** Export measurements to CSV, from the command palette: its rows */
async function exportCsv(page, nextDownload) {
  await page.evaluate(() => document.querySelector('#find-btn')?.click());
  await sleep(300);
  await page.evaluate(async () => {
    const inp = document.querySelector('.find-pop input');
    inp.value = 'export measurements';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    [...document.querySelectorAll('.find-pop .menu-item')]
      .find((b) => b.textContent.includes('Export measurements to CSV'))
      ?.click();
  });
  const csv = await nextDownload();
  return (csv ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r\n/)
    .slice(1);
}

/** The info card's rows, by name */
const cardRows = (text) => {
  const out = {};
  const lines = text.split('\n').map((l) => l.trim());
  for (let i = 1; i + 1 < lines.length; i += 2) out[lines[i]] = lines[i + 1];
  return out;
};

const others = join(dir, 'others-saved.pdf');
if (part(3)) {
  const app = await launch({ args: [FX.others] });
  const { page } = app;
  const nextDownload = await downloads(app);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  await page.evaluate(() =>
    document.querySelectorAll('.toast').forEach((t) => t.remove())
  );
  const annots = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      return v.pageAnnotations(v.current, 0).map((a) => ({
        id: a.id,
        type: a.type,
        intent: a.intent ?? '',
        contents: a.contents ?? '',
        line: a.linePoints,
        top: !!a.captionTop,
      }));
    });
  const list = await annots();
  const bare = list.find((a) => a.contents === '4.00 in');
  const measured = list.find((a) => a.contents === '20.00 ft');
  const square = list.find((a) => !a.intent && a.id !== bare?.id);
  check(
    !!bare && !!measured && !!square,
    "another app's markups are read: a bare dimension line, a measured one, a rectangle",
    JSON.stringify(list.map((a) => `${a.type}:${a.intent}:${a.contents}`))
  );
  // A page scale the bare line would read 40 ft at
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const d = v.docIdOf(v.current);
    const b = globalThis.__pwMeasure;
    b.scale.update(d, b.scale.active(d).id, {
      page: { value: 1, unit: 'in' },
      world: { value: 10, unit: 'ft' },
      precision: 0.01,
    });
  });
  await sleep(400);
  let g = await H.showPage();
  await H.select(bare.id);
  await sleep(600);
  let card = cardRows((await H.state()).card);
  check(
    card.Distance === '4.00 in' && /Its text/.test(card['Scale from'] ?? ''),
    'a dimension line with no scale of its own: the info card shows it as its text says, not at the page scale',
    JSON.stringify(card)
  );
  // Its end dragged: still its text, never the page scale's 40 ft
  await H.hover(H.at(g, 388, 650));
  await page.mouse.down();
  await page.mouse.move(H.at(g, 430, 650).x, H.at(g, 430, 650).y, {
    steps: 6,
  });
  await page.mouse.up();
  await sleep(800);
  let now = (await annots()).find((a) => a.id === bare.id);
  check(
    now?.contents === '4.00 in' && near(now?.line?.end?.x ?? 0, 430, 2),
    'its end dragged: its text stays as it was (not worked out at the page scale)',
    `${now?.contents} ${JSON.stringify(now?.line)}`
  );
  // The CSV: valued as it shows
  const rows = await exportCsv(page, nextDownload);
  check(
    rows.length === 2 &&
      rows.some((r) => /^1,Distance,4\.00 in,4,in,,/.test(r)) &&
      rows.some((r) => /^1,Distance,20(\.00)? ft,20,ft,/.test(r)),
    'the CSV lists the measurements; the line with no scale at its text (4.00 in), no page scale',
    JSON.stringify(rows)
  );

  // The measured line: its caption above the line, kept when edited
  check(
    measured.top,
    "a line with /CP /Top: its caption's place is read",
    JSON.stringify(measured)
  );
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.deselect(v.current);
  });
  await H.select(measured.id);
  await sleep(500);
  await H.hover(H.at(g, 244, 500));
  await page.mouse.down();
  await page.mouse.move(H.at(g, 316, 500).x, H.at(g, 316, 500).y, {
    steps: 6,
  });
  await page.mouse.up();
  await sleep(800);
  const edited = await page.evaluate((id) => {
    const v = window.__acro.viewer;
    const a = v.annotation(v.current, id);
    const c = globalThis.__pwCaption?.(a, 'x', { x: 0, y: 0 }, 0);
    return { contents: a?.contents, top: !!a?.captionTop, off: !!c?.off };
  }, measured.id);
  check(
    /^30(\.00)? ft$/.test(edited.contents ?? '') && edited.top && edited.off,
    'edited, it reads 30 ft at its own scale and its caption is still drawn above the line',
    JSON.stringify(edited)
  );
  await H.shot('use-caption-top');

  // A measurement's menu has no Add link; a rectangle's has (clicked)
  const linkAt = async (pt) => {
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.deselect(v.current);
    });
    await H.clickAt(pt);
    await sleep(700);
    return page.evaluate(() =>
      [...window.__acro.viewer.shadow().querySelectorAll('button')]
        .filter((b) => b.getClientRects().length)
        .map((b) => b.getAttribute('aria-label') ?? '')
        .join('|')
    );
  };
  const menuMeasure = await linkAt(H.at(g, 200, 500));
  const menuSquare = await linkAt(H.at(g, 300, 250));
  check(
    /Delete/.test(menuMeasure) &&
      !/link/i.test(menuMeasure) &&
      /link/i.test(menuSquare),
    "a measurement's selection menu has no Add link (a rectangle's still has)",
    `${menuMeasure} / ${menuSquare}`
  );
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.deselect(v.current);
  });

  // Delete takes away any markup selected; Undo, then Redo
  const count = async () => (await annots()).length;
  const n0 = await count();
  await page.evaluate(() => document.activeElement?.blur());
  await H.select(square.id);
  await sleep(400);
  await H.key('Delete');
  check(
    (await count()) === n0 - 1,
    'Delete takes away a rectangle selected (any markup)',
    `${n0} > ${await count()}`
  );
  await page.keyboard.down(MOD);
  await page.keyboard.press('z');
  await page.keyboard.up(MOD);
  await sleep(900);
  check((await count()) === n0, 'one Undo brings it back');
  {
    // Two steps undone (the rectangle, then the bare line deleted): Redo
    // (Shift+Ctrl+Z) redoes one
    const ctrl = async (k, shift = false) => {
      if (shift) await page.keyboard.down('Shift');
      await page.keyboard.down(MOD);
      await page.keyboard.press(k);
      await page.keyboard.up(MOD);
      if (shift) await page.keyboard.up('Shift');
      await sleep(900);
    };
    const redoList = () =>
      page.evaluate(
        () => window.__acro.undoState(window.__acro.viewer.current).redo.length
      );
    await H.select(square.id);
    await sleep(400);
    await H.key('Delete');
    await H.select(bare.id);
    await sleep(400);
    await H.key('Delete');
    await ctrl('z');
    await ctrl('z');
    const before = { n: await count(), redo: await redoList() };
    await ctrl('z', true);
    const after = { n: await count(), redo: await redoList() };
    check(
      before.n === n0 &&
        before.redo === 2 &&
        after.n === n0 - 1 &&
        after.redo === 1,
      'Redo redoes one step (of two undone)',
      `${JSON.stringify(before)} > ${JSON.stringify(after)}`
    );
    await ctrl('z');
  }
  // Typing in a field: Delete is the field's
  const sq = (await annots()).find((a) => !a.intent && a.id !== bare.id);
  await H.select(sq.id);
  await sleep(400);
  await page.evaluate(() => document.querySelector('#find-btn')?.click());
  await sleep(300);
  await page.keyboard.type('ab');
  await H.key('Backspace');
  await H.key('Delete');
  check(
    (await count()) === n0,
    "typing in a field, Backspace and Delete are the field's, no markup goes",
    String(await count())
  );
  await H.key('Escape');

  // Numbers: feet and inches keep their 0 inches; tiny values show; an
  // outline whose sides cross; a scale in points reads per inch
  const numbers = await page.evaluate(() => {
    const b = globalThis.__pwMeasure;
    const p = (o) => ({
      id: 't',
      name: '',
      page: { value: 1, unit: 'in' },
      world: { value: 1, unit: 'ft' },
      precision: 0.01,
      showSecondary: false,
      ...o,
    });
    const ftIn = p({
      precision: -64,
      showSecondary: true,
      secondary: { unit: 'in' },
    });
    const tiny = p({ world: { value: 1, unit: 'mm' } });
    const plain = p({ world: { value: 1, unit: 'in' } });
    const bowTie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    return {
      ftIn: b.format.value(216.09375, b.format.distance(ftIn)),
      tiny: b.format.value(0.1, b.format.distance(tiny)),
      bowTie: b.areaOf(bowTie, { preset: plain, userUnit: 1, area: null }),
    };
  });
  check(
    numbers.ftIn === '3 ft 0 1/64 in',
    'feet and inches with a fraction keep the 0 inches: 3 ft 0 1/64 in',
    numbers.ftIn
  );
  check(
    /[1-9]/.test(numbers.tiny) && /mm$/.test(numbers.tiny),
    'a tiny length never reads 0 mm',
    numbers.tiny
  );
  check(
    near(numbers.bowTie, 5000, 0.01),
    'an outline whose sides cross (a bow tie) has the area of its two loops, not 0',
    String(numbers.bowTie)
  );
  await H.measureMenu('Measure settings');
  await H.until(
    () => !!document.querySelector('.ms-panel')?.getClientRects().length
  );
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const d = v.docIdOf(v.current);
    const b = globalThis.__pwMeasure;
    b.scale.update(d, b.scale.active(d).id, {
      page: { value: 283.464569, unit: 'pt' },
      world: { value: 4, unit: 'in' },
    });
  });
  await sleep(500);
  const hint = await page.evaluate(
    () =>
      document.querySelector('.ms-panel .ms-ratio')?.nextElementSibling
        ?.textContent ?? ''
  );
  check(
    /1 in = 1\.016 in/.test(hint) && !/pt/.test(hint),
    'a scale whose page side is in points reads per inch: 1 in = 1.016 in',
    JSON.stringify(hint)
  );
  // A unit changed converts the number: 0.5 m is 1.64 ft
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const d = v.docIdOf(v.current);
    const b = globalThis.__pwMeasure;
    b.scale.update(d, b.scale.active(d).id, {
      page: { value: 1, unit: 'in' },
      world: { value: 0.5, unit: 'm' },
      precision: 0.01,
    });
  });
  await sleep(500);
  await page.select('.ms-panel [aria-label="Real unit"]', 'ft');
  await sleep(500);
  const world = await page.evaluate(() => {
    const v = window.__acro.viewer;
    return globalThis.__pwMeasure.scale.active(v.docIdOf(v.current)).world;
  });
  check(
    world.unit === 'ft' && world.value === 1.64,
    'Real unit changed from m to ft: 0.5 m becomes 1.64 ft',
    JSON.stringify(world)
  );

  // The page scale: saved in the file, on each page
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const d = v.docIdOf(v.current);
    const b = globalThis.__pwMeasure;
    b.scale.update(d, b.scale.active(d).id, {
      page: { value: 1, unit: 'in' },
      world: { value: 8, unit: 'ft' },
      precision: 0.01,
    });
  });
  await sleep(1500);
  const panelAreas = await page.evaluate(
    () => document.querySelector('.ms-panel .ms-area-list')?.innerText ?? ''
  );
  check(
    !/Page scale/.test(panelAreas),
    "the page scale isn't listed as one of the page's scale areas",
    JSON.stringify(panelAreas)
  );
  check(
    await page.evaluate(
      () => !!document.querySelector('.tab.is-active.is-dirty')
    ),
    'a page scale set marks the document changed'
  );
  const bytes = await savedBytes(page);
  writeFileSync(others, bytes);
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const vps = pdf.getPages().map((pg) => {
    const arr = pg.node.lookup(PDFName.of('VP'));
    const first = arr?.lookup?.(0);
    return first
      ? {
          name: first.lookup(PDFName.of('Name'))?.decodeText?.(),
          bbox: first
            .lookup(PDFName.of('BBox'))
            ?.asArray()
            .map((n) => Math.round(n.asNumber())),
          r: first
            .lookup(PDFName.of('Measure'))
            ?.lookup(PDFName.of('R'))
            ?.decodeText?.(),
        }
      : null;
  });
  check(
    vps.length === 2 &&
      vps.every(
        (v) =>
          v?.name === 'Page scale' &&
          v.bbox?.join() === '0,0,612,792' &&
          /8/.test(v.r ?? '')
      ),
    'saved: each page has a page-sized viewport (/VP) with the page scale (1 in = 8 ft)',
    JSON.stringify(vps)
  );

  // A page turned 90°: ΔX, ΔY and the angle as the page is seen
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.deselect(v.current);
    v.goToPage(v.current, 2);
  });
  await sleep(1200);
  const r2 = await page.evaluate(() => {
    const r = window.__acro
      .pageBox(window.__acro.viewer.current, 1)
      .getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await H.tool('distance');
  const from = { x: r2.x + r2.w * 0.3, y: r2.y + r2.h * 0.5 };
  const to = { x: r2.x + r2.w * 0.7, y: r2.y + r2.h * 0.5 };
  await H.hover(from);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await sleep(300);
  card = cardRows((await H.state()).card);
  await page.mouse.up();
  await sleep(500);
  check(
    /^0 (ft|in)/.test(card['ΔY'] ?? '') &&
      !/^0 /.test(card['ΔX'] ?? '') &&
      card.Angle === '0.0°',
    'on a page turned 90°, a line drawn across the screen: ΔY 0, the angle 0°',
    JSON.stringify(card)
  );
  await H.key('Escape');
  await app.close();
}

// Opened again: the page scale is read back
if (part(3)) {
  const app = await launch({ args: [others] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  const back = await H.until(() => {
    const v = window.__acro.viewer;
    const d = v.docIdOf(v.current);
    const p = globalThis.__pwMeasure.scale.active(d);
    return p.world.value === 8 && p.world.unit === 'ft'
      ? JSON.stringify(p.world)
      : false;
  });
  check(!!back, 'opened again, the page scale is read back: 1 in = 8 ft', back);
  const areas = await page.evaluate(() => {
    const v = window.__acro.viewer;
    return globalThis.__pwMeasure.areas.get(v.docIdOf(v.current), 0).length;
  });
  check(
    areas === 0,
    "and it's the page scale, not a scale area",
    String(areas)
  );
  await app.close();
}

/* 4. A map: the text is the distance along the earth ------------------- */

const mapSaved = join(dir, 'geo-saved.pdf');
if (part(4)) {
  const app = await launch({ args: [FX.geo] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  await H.until(
    () => {
      const v = window.__acro.viewer;
      return globalThis.__pwMeasure.areas
        .get(v.docIdOf(v.current), 0)
        ?.some?.((a) => a.preset?.geo);
    },
    undefined,
    10000
  );
  await page.evaluate(() =>
    document.querySelectorAll('.toast').forEach((t) => t.remove())
  );
  await H.measureMenu('Measure settings');
  const g = await H.showPage();
  await H.tool('distance');
  // corner to corner, where one scale for the whole map is furthest out
  await H.hover(H.at(g, 80, 80));
  await page.mouse.down();
  await page.mouse.move(H.at(g, 535, 715).x, H.at(g, 535, 715).y, {
    steps: 10,
  });
  await page.mouse.up();
  await sleep(900);
  const read = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const a = v
        .pageAnnotations(v.current, 0)
        .filter((x) => x.intent === 'LineDimension')
        .at(-1);
      if (a) v.selectAnnot(v.current, a);
      return a?.contents ?? '';
    });
  const text = await read();
  await sleep(600);
  let card = cardRows((await H.state()).card);
  const km = (s) => Number.parseFloat(s ?? '');
  check(
    /km$/.test(text) &&
      Math.abs(km(text) - km(card['Geodesic distance'])) < 0.006 &&
      card.Distance === text,
    "on a map, the measurement's text is its distance along the earth, the info card's",
    `${text} / ${JSON.stringify(card)}`
  );
  writeFileSync(mapSaved, await savedBytes(page));
  await app.close();
  const again = await launch({ args: [mapSaved] });
  const p2 = again.page;
  await p2.setViewport({ width: 1400, height: 900 });
  const H2 = helpers(p2);
  await H2.waitDoc();
  await H2.until(
    () => {
      const v = window.__acro.viewer;
      return globalThis.__pwMeasure.areas
        .get(v.docIdOf(v.current), 0)
        ?.some?.((a) => a.preset?.geo);
    },
    undefined,
    10000
  );
  await sleep(800);
  await p2.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v
      .pageAnnotations(v.current, 0)
      .filter((x) => x.intent === 'LineDimension')
      .at(-1);
    if (a) v.selectAnnot(v.current, a);
  });
  await sleep(800);
  card = cardRows((await H2.state()).card);
  check(
    card.Distance === text,
    'opened again, it reads the same (along the earth)',
    `${text} / ${JSON.stringify(card)}`
  );
  await again.close();
}

/** Help ▸ What's new ▸ Measure ▸ Show me: 'ok' if the ring is around the
 *  floating toolbar's Measure button (or its measuring tools, with the
 *  Measure panel open), in view and not covered */
async function showMeOn(page) {
  await page.evaluate(async () => {
    document.querySelector('#help-btn')?.click();
    await new Promise((r) => setTimeout(r, 300));
    [...document.querySelectorAll('.menu-item')]
      .find((b) => b.textContent.trim().startsWith("What's new"))
      ?.click();
  });
  await sleep(1000);
  return page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t = document.querySelector('.tour');
    if (!t) return 'no tour';
    const i = [...t.querySelectorAll('.tour-title')].findIndex(
      (x) => x.textContent === 'Measure'
    );
    if (i < 0) return 'no Measure card';
    t.querySelectorAll('.tour-dot')[i].click();
    await wait(300);
    t.querySelector('.tour-slide.is-on .tour-action')?.click();
    await wait(500);
    const s = document.querySelector('.tour-spotlight');
    const bar = document.querySelector('#quickbar');
    const btn =
      bar?.getAttribute('aria-label') === 'Measure'
        ? bar
        : [...document.querySelectorAll('#quickbar .qb-btn')].find((b) =>
            (b.getAttribute('aria-label') ?? '').startsWith('Measure')
          );
    if (!s || !btn) return `ring ${!!s}, button ${!!btn}`;
    const a = s.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const inView = b.top >= 0 && b.bottom <= innerHeight;
    const around =
      a.left <= b.left &&
      a.top <= b.top &&
      a.right >= b.right &&
      a.bottom >= b.bottom;
    // (and nothing covers it: the panel, say)
    const at = document.elementFromPoint(
      b.left + b.width / 2,
      b.top + Math.min(b.height / 2, 16)
    );
    return around && inView && (at === btn || btn.contains(at))
      ? 'ok'
      : JSON.stringify({ a, b, at: at?.id || at?.className });
  });
}

/* 5. A small window -------------------------------------------------- */

for (const [w, h] of part(5)
  ? [
      [548, 284],
      [360, 280],
      [1400, 900],
    ]
  : []) {
  const prof = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-msw-'));
  writeFileSync(
    join(prof, 'window-state.json'),
    JSON.stringify({
      bounds: { x: 40, y: 40, width: w, height: h },
      maximized: false,
    })
  );
  const app = await launch({ args: [FX.drawing], profile: prof });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const H = helpers(page);
  await H.waitDoc();
  const size = `${w}×${h}`;
  const showMe = async () => (showMe.last = await showMeOn(page));
  // The first-run Welcome toast, and the toolbar's Measure menu opened
  const welcome = await H.until(() =>
    [...document.querySelectorAll('.toast')].some((t) =>
      /Welcome/.test(t.textContent)
    )
  );
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Measure')
    );
    btn?.scrollIntoView({ block: 'nearest' });
    btn?.parentElement.querySelector('.qb-arrow')?.click();
  });
  await sleep(500);
  const z = await page.evaluate(() => {
    const menu = document.querySelector('#popover-layer .popover');
    const toasts = document.querySelector('#toasts');
    if (!menu || !toasts?.childElementCount) return null;
    const m = menu.getBoundingClientRect();
    const t = toasts.getBoundingClientRect();
    const overlap =
      m.left < t.right &&
      m.right > t.left &&
      m.top < t.bottom &&
      m.bottom > t.top;
    // (what's on top in the middle of the menu: the menu)
    const at = document.elementFromPoint(
      m.left + m.width / 2,
      m.top + m.height / 2
    );
    return {
      overlap,
      onTop: !!at?.closest('.popover'),
      under:
        Number(getComputedStyle(toasts).zIndex) <
        Number(
          getComputedStyle(document.querySelector('#popover-layer')).zIndex
        ),
    };
  });
  check(
    !!welcome && !!z && z.under && z.onTop && !z.overlap,
    `${size}: the Welcome toast is under the menus and clear of the Measure menu`,
    JSON.stringify(z)
  );
  await H.shot(`use-small-${w}-menu`);
  await H.key('Escape');
  check(
    (await showMe()) === 'ok',
    `${size}: the tour's Measure "Show me" rings the floating toolbar's Measure button`,
    showMe.last
  );
  await H.shot(`use-small-${w}-tour`);
  await H.measureMenu('Measure settings');
  await sleep(1200);
  await page.evaluate(() =>
    document.querySelectorAll('.toast').forEach((t) => t.remove())
  );
  // Drawing a distance where the page shows: the info card is seen
  const where = await page.evaluate(() => {
    const r = window.__acro
      .pageBox(window.__acro.viewer.current, 0)
      .getBoundingClientRect();
    const a = window.__acro.viewer.scrollArea().getBoundingClientRect();
    const p = document.querySelector('#left-panel').getBoundingClientRect();
    return {
      page: [r.left, r.top, r.right, r.bottom],
      area: [a.left, a.top, a.right, a.bottom],
      panel: [p.left, p.top, p.right, p.bottom],
    };
  });
  const x0 = Math.max(where.page[0], where.area[0], where.panel[2]) + 6;
  const y0 = Math.max(where.page[1], where.area[1]) + 4;
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    globalThis.__pwMeasure.snap.set(v.docIdOf(v.current), {
      enabled: true,
      loupe: true,
    });
  });
  await H.tool('distance');
  await H.hover({ x: x0, y: y0 });
  await page.mouse.down();
  await page.mouse.move(x0 + 8, y0 + 2, { steps: 4 });
  await sleep(500);
  const seen = await page.evaluate(() => {
    const c = document.querySelector('#measure-info');
    const panel = document.querySelector('#left-panel');
    if (!c || c.hidden || !c.getClientRects().length) return null;
    const r = c.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const overPanel =
      p.width > 0 &&
      r.left < p.right &&
      r.right > p.left &&
      r.top < p.bottom &&
      r.bottom > p.top;
    // (where it overlaps the panel, it's drawn over it)
    const z = (e) => Number(getComputedStyle(e).zIndex) || 0;
    const onTop =
      !overPanel ||
      (c.parentElement === panel.parentElement && z(c) > z(panel));
    // The magnifier: inside the page area
    const root = window.__acro.viewer.shadow();
    const canvas = [...root.querySelectorAll('canvas')].find(
      (k) => k.style.width === '160px'
    );
    const loupe = canvas?.parentElement?.getBoundingClientRect();
    const area = window.__acro.viewer.scrollArea().getBoundingClientRect();
    return {
      card: [r.left, r.top, r.right, r.bottom].map(Math.round),
      text: c.innerText.split('\n').slice(0, 2).join(' '),
      onTop,
      loupe: loupe
        ? [loupe.left, loupe.top, loupe.right, loupe.bottom].map(Math.round)
        : null,
      loupeInside: loupe
        ? loupe.top >= area.top - 1 &&
          loupe.left >= area.left - 1 &&
          loupe.right <= area.right + 1 &&
          loupe.bottom <= area.bottom + 1
        : null,
      area: [area.left, area.top, area.right, area.bottom].map(Math.round),
    };
  });
  check(
    !!seen && seen.onTop && /Distance/.test(seen.text),
    `${size}: drawing a distance, the info card shows (not under the panel)`,
    JSON.stringify(seen)
  );
  check(
    !!seen && seen.loupeInside !== false,
    `${size}: the magnifier stays inside the page area`,
    JSON.stringify(seen && { loupe: seen.loupe, area: seen.area })
  );
  await H.shot(`use-small-${w}-drawing`);
  await page.mouse.up();
  await H.key('Escape');
  await H.key('Escape');
  check(
    (await showMe()) === 'ok',
    `${size}: with the Measure panel open, Show me rings the toolbar's measuring tools`,
    showMe.last
  );
  await H.shot(`use-small-${w}-tour-panel`);
  await app.close();
  // (the closed app can hold its profile for a moment on Windows)
  tidy(prof);
}

tidy(dir);
console.log(failures ? `\n${failures} failed` : '\nall ok');
process.exit(failures ? 1 : 0);
