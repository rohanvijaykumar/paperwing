/**
 * Measuring (All tools ▸ Measure, the floating toolbar's Measure button),
 * in the real app with the real mouse and keys, on drawings with known
 * coordinates (bench/make-measure-fixtures.mjs):
 * - found: in the tools panel by its name and by words people search for
 *   (distance, area, ruler, scale, calibrate…), and in the command palette
 * - the toolbar's Measure button starts Distance; its menu has Distance,
 *   Perimeter, Area and Measure settings (the Measure panel)
 * - each kind drawn at known points reads what the scale says: the file's
 *   own scales, a different one in each part of the page (/VP), feet and
 *   inches with fractions, a scale typed in, a scale calibrated from a
 *   known length
 * - snapping to an endpoint, a midpoint, where lines cross and onto a line;
 *   none with snapping off; Shift keeps a line at 45° steps
 * - the measurement info card: live while drawing, for the one selected
 * - dragging a measurement's end changes its value as it moves; Undo puts
 *   it back, one step for each thing done
 * - Export to CSV: a row for each measurement, with its page, type, value,
 *   unit and scale
 * - a map (/VP with a geographic /Measure): latitude and longitude under
 *   the pointer, distances along the earth
 * - a page turned 90°, a page whose box doesn't start at 0 0
 * - saved and reopened: the measurements are standard measurement
 *   annotations (/IT, /Measure) and still measurements
 * - on a map: Copy coordinates, Find a location (a mark at the place)
 * - a 360×280 window: the Measure button, its menu, the panel and the card
 *   fit
 * - a distance's leader length, extension and offset, its value above the
 *   line and moved (/LL /LLE /LLO /CO), the leader handle; a label (in
 *   /Subj, the CSV) and a comment (a reply); measuring without keeping a
 *   markup (no Undo step); snap distance and colour; the pointer's
 *   position; rulers that follow the zoom, a guide
 *   node bench/check-measure.mjs
 * SHOT_DIR=<dir> saves screenshots there; MEASURE_PARTS=2,4 runs only
 * those parts (1 scales, 2 snapping and calibrating, 3 maps, 4 a small
 * window, 5 leaders, labels, comments, not kept, snapping settings, the
 * pointer's position, rulers).
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';
import {
  DRAWING,
  GEO,
  drawingPdf,
  geoPdf,
  scaledPdf,
} from './make-measure-fixtures.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, PDFName, PDFArray, PDFDict } = require('pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const SHOTS = process.env.SHOT_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PARTS = (process.env.MEASURE_PARTS ?? '').split(',').filter(Boolean);
const part = (n) => !PARTS.length || PARTS.includes(n);
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-measure-'));
const FX = {
  drawing: join(dir, 'drawing.pdf'),
  scaled: join(dir, 'scaled.pdf'),
  geo: join(dir, 'geo.pdf'),
};
writeFileSync(FX.drawing, await drawingPdf());
writeFileSync(FX.scaled, await scaledPdf());
writeFileSync(FX.geo, await geoPdf());

/* Helpers ------------------------------------------------------------ */

/** What the app downloads next (a CSV export): its suggested name and
 *  text. The harness saves downloads into the profile under their ids */
async function downloads(app) {
  const folder = join(app.userData, 'downloads');
  const s = await app.browser.target().createCDPSession();
  await s.send('Browser.setDownloadBehavior', {
    behavior: 'allowAndName',
    downloadPath: folder,
    eventsEnabled: true,
  });
  const names = new Map();
  const done = [];
  s.on('Browser.downloadWillBegin', (e) =>
    names.set(e.guid, e.suggestedFilename)
  );
  s.on('Browser.downloadProgress', (e) => {
    if (e.state === 'completed') done.push(e.guid);
  });
  return async (timeout = 8000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const guid = done.shift();
      if (guid)
        return {
          name: names.get(guid),
          text: readFileSync(join(folder, guid), 'utf8'),
        };
      await sleep(150);
    }
    return null;
  };
}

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
  /** Page `i`'s box on the screen, its size and how it's turned */
  const pageGeom = (i) =>
    page.evaluate((i) => {
      const v = window.__acro.viewer;
      const box = window.__acro.pageBox(v.current, i);
      if (!box) return null;
      const r = box.getBoundingClientRect();
      const s = v.pageSizes(v.current)[i];
      return {
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        W: s.width,
        H: s.height,
        rot: (v.pageRotations(v.current)[i] ?? 0) % 4,
      };
    }, i);
  /** A point in PDF user space (y up, from the box's corner `origin`) on
   *  the screen, for page geometry `g` */
  const screen = (g, x, y, origin = [0, 0]) => {
    const u = x - origin[0];
    const v = g.H - (y - origin[1]);
    const k = g.w / (g.rot % 2 ? g.H : g.W);
    switch (g.rot) {
      case 1:
        return { x: g.x + (g.H - v) * k, y: g.y + u * k };
      case 2:
        return { x: g.x + (g.W - u) * k, y: g.y + (g.H - v) * k };
      case 3:
        return { x: g.x + v * k, y: g.y + (g.W - u) * k };
      default:
        return { x: g.x + u * k, y: g.y + v * k };
    }
  };
  const showPage = async (i) => {
    await page.evaluate((i) => {
      const v = window.__acro.viewer;
      // (100%: a point is a pixel, so the mouse lands on whole points)
      v.setZoom(v.current, 1);
      v.goToPage(v.current, i + 1);
    }, i);
    await sleep(1200);
    return pageGeom(i);
  };
  const hover = async (p) => {
    await page.mouse.move(p.x + 12, p.y + 12);
    await sleep(120);
    await page.mouse.move(p.x, p.y, { steps: 4 });
    await sleep(250);
  };
  const drag = async (a, b, { shift = false } = {}) => {
    await hover(a);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await sleep(200);
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
    await sleep(800);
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
  /** The measurements on page `i`, newest last */
  const annots = (i) =>
    page.evaluate((i) => {
      const v = window.__acro.viewer;
      return v
        .pageAnnotations(v.current, i)
        .filter((a) => /Dimension$/.test(a.intent ?? ''))
        .map((a) => ({
          id: a.id,
          intent: a.intent,
          contents: a.contents,
          line: a.linePoints,
          vertices: a.vertices,
        }));
    }, i);
  const last = async (i) => (await annots(i)).at(-1) ?? null;
  const state = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const d = v.docIdOf(v.current);
      const b = globalThis.__pwMeasure;
      return {
        mode: b?.mode.get(d) ?? null,
        tool: v.annotTool(v.current),
        info: document.querySelector('#measure-info')?.innerText ?? '',
        infoShown: !!document.querySelector('#measure-info')?.getClientRects()
          .length,
        undo: window.__acro.undoState(v.current)?.undo ?? [],
      };
    });
  const quickItem = (label) =>
    page.evaluate((label) => {
      const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find(
        (b) => (b.getAttribute('aria-label') ?? '').startsWith(label)
      );
      return btn
        ? {
            label: btn.getAttribute('aria-label'),
            active: btn.classList.contains('is-active'),
            arrow: !!btn.parentElement.querySelector('.qb-arrow'),
          }
        : null;
    }, label);
  const clickQuick = (label, arrow = false) =>
    page.evaluate(
      (label, arrow) => {
        const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find(
          (b) => (b.getAttribute('aria-label') ?? '').startsWith(label)
        );
        if (!btn) return false;
        btn.scrollIntoView({ block: 'nearest' });
        (arrow ? btn.parentElement.querySelector('.qb-arrow') : btn).click();
        return true;
      },
      label,
      arrow
    );
  const menuItems = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.popover .menu-item')].map(
        (b) =>
          (
            b.querySelector('.mi-name') ?? b.querySelector('.mi-label')
          )?.textContent.trim() ?? b.textContent.trim()
      )
    );
  const clickMenu = (text) =>
    page.evaluate((text) => {
      const b = [...document.querySelectorAll('.popover .menu-item')].find(
        (b) => b.textContent.trim().startsWith(text)
      );
      b?.click();
      return !!b;
    }, text);
  /** A checkbox in the Measure panel by its label */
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
  const panelButton = (text) =>
    page.evaluate((text) => {
      const b = [...document.querySelectorAll('.ms-panel button')].find(
        (b) =>
          b.getClientRects().length &&
          (b.textContent.trim() === text ||
            b.getAttribute('aria-label') === text)
      );
      b?.click();
      return !!b;
    }, text);
  /** Types into one of the panel's fields (by its label) and commits */
  const panelField = (label, value) =>
    page.evaluate(
      (label, value) => {
        const i = document.querySelector(`.ms-panel [aria-label="${label}"]`);
        if (!i) return false;
        i.focus();
        i.value = value;
        i.dispatchEvent(new Event('change', { bubbles: true }));
        i.blur();
        return true;
      },
      label,
      value
    );
  /** Measuring distances (again: Calibrate and the panel can put it down) */
  const ensureDistance = async () => {
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setTool(v.current, null);
    });
    await sleep(300);
    // (the Measure panel's own tools, while it's open; else the toolbar's
    // Measure button's menu)
    const inPanel = await page.evaluate(() => {
      const b = document.querySelector(
        '.ms-panel .tp-tool-btn[data-tool="distance"]'
      );
      b?.click();
      return !!b;
    });
    if (!inPanel) {
      await clickQuick('Measure', true);
      await sleep(300);
      await clickMenu('Measure distance');
    }
    await sleep(500);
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
  return {
    until,
    shot,
    pageGeom,
    screen,
    showPage,
    hover,
    drag,
    clickAt,
    dblClickAt,
    annots,
    last,
    state,
    quickItem,
    clickQuick,
    menuItems,
    clickMenu,
    panelCheck,
    panelButton,
    panelField,
    waitDoc,
    ensureDistance,
  };
}

const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
/** Annotation page space (y down from the box's top) of a PDF point */
const pageSpace = (x, y, H = 792, origin = [0, 0]) => ({
  x: x - origin[0],
  y: H - (y - origin[1]),
});

/* 1. A drawing with its own scales (scaled.pdf) ------------------------ */

if (part('1')) {
  const app = await launch({
    args: [FX.scaled],
  });
  const { page } = app;
  const nextDownload = await downloads(app);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  check(
    await page.evaluate(() => !!globalThis.__pwMeasure?.scale),
    'the viewer hands Paperwing its measuring state'
  );

  // Found in the tools panel, by name and by what people search for
  const found = await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(300);
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return null;
    const out = {};
    for (const q of [
      'measure',
      'measurement',
      'distance',
      'length',
      'area',
      'perimeter',
      'ruler',
      'scale',
      'calibrate',
    ]) {
      inp.value = q;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await s(250);
      out[q] = [...document.querySelectorAll('#left-panel .lp-tool')]
        .filter((x) => x.getClientRects().length)
        .some((x) => x.textContent.trim().startsWith('Measure'));
    }
    inp.value = '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(250);
    return out;
  });
  check(
    !!found && Object.values(found).every(Boolean),
    'the tools panel finds Measure by name and by distance, length, area, perimeter, ruler, scale, calibrate',
    JSON.stringify(found)
  );
  // The All tools list (the Edit group)
  check(
    await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '#left-panel .lp-tool, .at-tool, .tool-card'
        ),
      ].some((x) => x.textContent.trim().startsWith('Measure'))
    ),
    'Measure is in the list of tools'
  );

  // The command palette
  await page.evaluate(() => document.querySelector('#find-btn')?.click());
  await sleep(400);
  const palette = await page.evaluate(async () => {
    const inp = document.querySelector('.find-pop input');
    if (!inp) return null;
    inp.value = 'measure';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    return [...document.querySelectorAll('.find-pop .menu-item')].map((b) =>
      b.querySelector('.mi-label')?.textContent.trim()
    );
  });
  check(
    !!palette &&
      [
        'Measure',
        'Measure distance',
        'Measure settings',
        'Export measurements to CSV',
      ].every((l) => palette.includes(l)),
    'the command palette finds Measure, Measure distance, Measure settings and Export measurements to CSV',
    JSON.stringify(palette)
  );
  await page.keyboard.press('Escape');
  await sleep(300);

  // The floating toolbar's Measure button and its menu
  const btn = await H.quickItem('Measure');
  check(
    btn?.label === 'Measure distance' && btn.arrow && !btn.active,
    'the floating toolbar has one Measure button (Distance), with a menu',
    JSON.stringify(btn)
  );
  await H.clickQuick('Measure', true);
  await sleep(400);
  const items = await H.menuItems();
  check(
    JSON.stringify(items) ===
      JSON.stringify([
        'Measure distance',
        'Measure perimeter',
        'Measure area',
        'Measure settings…',
      ]),
    "the button's menu: Distance, Perimeter, Area, Measure settings…",
    JSON.stringify(items)
  );
  await H.shot('toolbar-menu');
  await page.keyboard.press('Escape');
  await sleep(300);

  const g = await H.showPage(0);
  const P = (x, y) => H.screen(g, x, y);

  await H.clickQuick('Measure distance');
  await sleep(500);
  let st = await H.state();
  check(
    st.mode === 'distance' && (await H.quickItem('Measure'))?.active,
    'one click on the button starts measuring distances',
    JSON.stringify({ mode: st.mode, tool: st.tool })
  );
  check(
    st.infoShown && /Distance/.test(st.info) && /Shift/.test(st.info),
    'the info card says what to do',
    st.info.replace(/\n/g, ' | ')
  );

  // Distance in the plan (1 in = 10 ft, feet and inches to 1/16)
  await H.drag(P(100, 600), P(244, 600));
  let m = await H.last(0);
  check(
    m?.intent === 'LineDimension' && m.contents === '20 ft',
    'a 2 in line in the plan (1 in = 10 ft) measures 20 ft',
    m?.contents
  );
  st = await H.state();
  check(
    /20 ft/.test(st.info) && /Plan/.test(st.info) && /1\/16/.test(st.info),
    'the info card shows the value, the scale area and the precision',
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('distance-plan');
  await H.drag(P(100, 650), P(250, 650));
  m = await H.last(0);
  check(
    m?.contents === '20 ft 10 in',
    'feet and inches: 150 pt at 1 in = 10 ft is 20 ft 10 in',
    m?.contents
  );
  await H.drag(P(100, 700), P(200.5, 700));
  m = await H.last(0);
  check(
    /^13 ft 11 ?\d*\/?\d* in$/.test(m?.contents ?? '') &&
      /\d+\/\d+ in$/.test(m?.contents ?? ''),
    'fractions of an inch (to 1/16)',
    m?.contents
  );

  // The detail, with its own scale (1 in = 2 m)
  await H.drag(P(100, 200), P(244, 200));
  m = await H.last(0);
  check(
    /^4(\.00)? m$/.test(m?.contents ?? ''),
    'the same line in the detail (1 in = 2 m) measures 4 m: each part of the page has its scale',
    m?.contents
  );

  // Undo: one step for each measurement, named for it
  st = await H.state();
  const adds = st.undo.filter((s) => /Add distance measurement/.test(s));
  check(
    adds.length === 4 && st.undo.length === 4,
    'one Undo step for each measurement, named for it',
    JSON.stringify(st.undo)
  );

  // Perimeter and area, from the button's menu
  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure perimeter');
  await sleep(500);
  check(
    (await H.quickItem('Measure'))?.label === 'Measure perimeter' &&
      (await H.state()).mode === 'perimeter',
    'the menu starts Perimeter, and the button keeps it'
  );
  await H.clickAt(P(300, 450));
  await H.clickAt(P(444, 450));
  await H.clickAt(P(444, 522));
  await H.hover(P(330, 522));
  st = await H.state();
  check(
    /Perimeter/.test(st.info) && /\d+ ft/.test(st.info),
    'the info card follows a perimeter as it is drawn',
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('perimeter-drawing');
  await H.dblClickAt(P(300, 522));
  m = await H.last(0);
  check(
    m?.intent === 'PolyLineDimension' && m.contents === '50 ft',
    'a perimeter of 20 ft, 10 ft and 20 ft sides measures 50 ft',
    m?.contents
  );
  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure area');
  await sleep(500);
  await H.clickAt(P(300, 450));
  await H.clickAt(P(444, 450));
  await H.clickAt(P(444, 522));
  await H.dblClickAt(P(300, 522));
  m = await H.last(0);
  check(
    m?.intent === 'PolygonDimension' && /^200 ft²$/.test(m.contents ?? ''),
    'an area of 20 ft by 10 ft measures 200 ft²',
    m?.contents
  );
  st = await H.state();
  check(
    st.undo.length === 6 &&
      /Add perimeter measurement/.test(st.undo[4]) &&
      /Add area measurement/.test(st.undo[5]),
    'perimeter and area: one Undo step each',
    JSON.stringify(st.undo)
  );

  // Editing: drag the first measurement's end, its value follows
  await page.keyboard.press('Escape');
  await sleep(400);
  const first = (await H.annots(0))[0];
  await H.clickAt(P(172, 600));
  await sleep(400);
  const handle = await page.evaluate(
    (end) => {
      const r = window.__acro.viewer.shadow();
      const hs = [...r.querySelectorAll('[style*="cursor"]')]
        .map((e) => e.getBoundingClientRect())
        .filter((q) => q.width > 0 && q.width < 30)
        .map((q) => ({ x: q.x + q.width / 2, y: q.y + q.height / 2 }));
      return hs.sort(
        (a, b) =>
          Math.hypot(a.x - end.x, a.y - end.y) -
          Math.hypot(b.x - end.x, b.y - end.y)
      )[0];
    },
    P(244, 600)
  );
  let live = null;
  if (handle) {
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    const to = P(316, 600);
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await sleep(300);
    // (the value on the page, or the card's while it moves)
    live = await page.evaluate(
      (id) =>
        [
          window.__acro.viewer
            .pageAnnotations(window.__acro.viewer.current, 0)
            .find((a) => a.id === id)?.contents,
          document.querySelector('#measure-info')?.innerText ?? '',
        ].join(' / '),
      first.id
    );
    await H.shot('editing');
    await page.mouse.up();
    await sleep(900);
  }
  const edited = (await H.annots(0)).find((a) => a.id === first.id);
  check(
    /30 ft/.test(live ?? '') && /^30 ft( 0 in)?$/.test(edited?.contents ?? ''),
    "dragging a measurement's end updates its value as it moves (20 ft to 30 ft)",
    `${live?.replace(/\n/g, ' | ')} / ${edited?.contents}`
  );
  st = await H.state();
  check(
    st.undo.length === 7 && /Change distance measurement/.test(st.undo[6]),
    'the change is one Undo step',
    JSON.stringify(st.undo)
  );
  await page.keyboard.press('Escape');
  await page.keyboard.down(MOD);
  await page.keyboard.press('z');
  await page.keyboard.up(MOD);
  await sleep(1000);
  const undone = (await H.annots(0)).find((a) => a.id === first.id);
  check(
    undone?.contents === '20 ft' && (await H.annots(0)).length === 6,
    'Undo puts the measurement back as it was (20 ft), the others stay',
    undone?.contents
  );

  // The Measure panel, from the button's menu
  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure settings');
  await H.until(() => !!document.querySelector('.ms-panel'));
  await sleep(600);
  const panel = await page.evaluate(() => ({
    groups: [...document.querySelectorAll('.ms-panel .tp-group-title')].map(
      (h) => h.textContent.trim()
    ),
    count: document.querySelector('.ms-count')?.textContent.trim(),
    areas: [...document.querySelectorAll('.ms-area-name')].map((n) =>
      n.textContent.trim()
    ),
  }));
  check(
    ['Scale', 'Scale areas', 'Snapping', 'Measurements'].every((g) =>
      panel.groups.includes(g)
    ),
    'Measure settings opens the Measure panel: scale, scale areas, snapping, measurements',
    JSON.stringify(panel.groups)
  );
  check(
    panel.count === '6 measurements in this document.' &&
      panel.areas.includes('Plan') &&
      panel.areas.includes('Detail'),
    "the panel counts the measurements and lists the file's scale areas",
    JSON.stringify(panel)
  );
  await H.shot('panel');

  // Export to CSV (a download: the save dialog)
  await H.panelButton('Export to CSV…');
  const csvOut = await nextDownload();
  const csvFile = csvOut?.name;
  check(
    csvFile === 'scaled measurements.csv',
    'Export to CSV saves "<document> measurements.csv"',
    csvFile
  );
  if (csvOut) {
    const text = csvOut.text;
    const lines = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r\n/);
    check(
      lines[0] ===
        'Page,Type,Value,Number,Unit,Scale,Scale area,Geodesic,Label,Author,Date,Replies',
      'the CSV has a header row',
      lines[0]
    );
    check(
      lines.length === 7,
      'and a row for each measurement',
      `${lines.length - 1} rows`
    );
    const row = (re) => lines.find((l) => re.test(l)) ?? '';
    check(
      /^1,Distance,20 ft,20,ft,1 in = 10 ft,Plan,/.test(row(/,20 ft,/)) &&
        /^1,Distance,4(\.00)? m,4,m,1 in = 2 m,Detail,/.test(row(/Detail/)) &&
        /^1,Perimeter,50 ft,50,ft,/.test(row(/Perimeter/)) &&
        /^1,Area,200 ft²,200,ft²,/.test(row(/Area/)),
      'each row has its page, type, value, number, unit, scale and scale area',
      lines.slice(1).join(' / ')
    );
    check(
      /\d{4}-\d\d-\d\dT/.test(lines[1]),
      'with its author and date',
      lines[1]
    );
  }

  // Saved: standard measurement annotations
  const beforeSave = (await H.annots(0)).map((a) => a.contents).sort();
  const bytes = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    return [...new Uint8Array(await v.exportBytes(v.current))];
  });
  const saved = join(dir, 'scaled-saved.pdf');
  writeFileSync(saved, Buffer.from(bytes));
  const pdf = await PDFDocument.load(new Uint8Array(bytes));
  const annotsOut = [];
  const arr = pdf.getPage(0).node.lookup(PDFName.of('Annots'));
  if (arr instanceof PDFArray)
    for (let i = 0; i < arr.size(); i++) {
      const d = arr.lookup(i);
      if (!(d instanceof PDFDict)) continue;
      const m = d.lookup(PDFName.of('Measure'));
      annotsOut.push({
        sub: d.lookup(PDFName.of('Subtype'))?.toString(),
        it: d.lookup(PDFName.of('IT'))?.toString(),
        contents: d.lookup(PDFName.of('Contents'))?.decodeText?.(),
        measure:
          m instanceof PDFDict
            ? {
                sub: m.lookup(PDFName.of('Subtype'))?.toString(),
                r: m.lookup(PDFName.of('R'))?.decodeText?.(),
                x: m.lookup(PDFName.of('X')) instanceof PDFArray,
                d: m.lookup(PDFName.of('D')) instanceof PDFArray,
                a: m.lookup(PDFName.of('A')) instanceof PDFArray,
              }
            : null,
      });
    }
  const its = annotsOut.map((a) => `${a.sub}${a.it}`).sort();
  check(
    its.filter((s) => s === '/Line/LineDimension').length === 4 &&
      its.includes('/PolyLine/PolyLineDimension') &&
      its.includes('/Polygon/PolygonDimension'),
    'saved as /Line, /PolyLine and /Polygon annotations with /IT LineDimension, PolyLineDimension, PolygonDimension',
    JSON.stringify(its)
  );
  check(
    annotsOut.length > 0 &&
      annotsOut.every(
        (a) =>
          a.measure?.sub === '/RL' && a.measure.x && a.measure.d && a.contents
      ) &&
      annotsOut.some((a) => a.measure.r === '1 in = 10 ft'),
    'each with its /Measure (/RL, /R, /X, /D, /A) and its value in /Contents',
    JSON.stringify(annotsOut.slice(0, 2))
  );
  await app.close();

  // Reopened: still measurements, still read
  const app2 = await launch({ args: [saved] });
  const p2 = app2.page;
  await p2.setViewport({ width: 1400, height: 900 });
  const H2 = helpers(p2);
  await H2.waitDoc();
  const back = await H2.annots(0);
  const want = beforeSave.join('|');
  const got = back
    .map((a) => a.contents)
    .sort()
    .join('|');
  check(
    back.length === 6 && got === want,
    'saved and reopened: the six measurements are there with their values',
    got
  );
  const g2 = await H2.showPage(0);
  await H2.clickAt(H2.screen(g2, 172, 600));
  await sleep(500);
  const st2 = await H2.state();
  check(
    /20 ft/.test(st2.info) && /Plan|1 in = 10 ft/.test(st2.info),
    'selecting a reopened measurement shows it in the info card',
    st2.info.replace(/\n/g, ' | ')
  );
  await app2.close();
}

/* 2. A drawing without a scale (drawing.pdf): snapping, scales ----------- */

if (part('2')) {
  const app = await launch({ args: [FX.drawing] });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  let g = await H.showPage(0);
  let P = (x, y) => H.screen(g, x, y);
  await H.clickQuick('Measure distance');
  await sleep(500);
  // (the drawing's lines are read once the pointer is on the page)
  await H.hover(P(400, 300));
  await H.hover(P(420, 320));

  const at = (m, which) => m?.line?.[which];
  const is = (p, x, y) => !!p && near(p.x, x) && near(p.y, 792 - y);
  // Endpoint to midpoint (3 pt off each)
  await H.drag(P(103, 503), P(297, 497));
  let m = await H.last(0);
  check(
    is(at(m, 'start'), 100, 500) && is(at(m, 'end'), 300, 500),
    'snaps to an endpoint and to a midpoint',
    JSON.stringify(m?.line)
  );
  check(
    m?.contents === '2.78 in',
    'with no scale: 200 pt is 2.78 in (1 in = 1 in)',
    m?.contents
  );
  // Where the lines cross, then onto a line
  await H.drag(P(203, 503), P(204, 640));
  m = await H.last(0);
  check(
    is(at(m, 'start'), 200, 500),
    'snaps to where two lines cross',
    JSON.stringify(m?.line)
  );
  check(
    !!at(m, 'end') && near(at(m, 'end').x, 200),
    'snaps onto a line',
    JSON.stringify(m?.line)
  );
  await H.shot('snapping');

  // The Measure panel: snapping off, Lock angles, scale typed in
  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure settings');
  await H.until(() => !!document.querySelector('.ms-panel'));
  await sleep(500);
  check((await H.panelCheck('Snap')) === true, 'snapping is on to start with');
  await H.panelCheck('Snap', false);
  await sleep(300);
  const subOff = await page.evaluate(() =>
    [...document.querySelectorAll('.ms-panel label')]
      .filter((l) =>
        /^Snap to /.test(l.querySelector('.tp-label')?.textContent ?? '')
      )
      .every((l) => l.querySelector('input').disabled)
  );
  check(subOff, "with Snap off, its kinds can't be changed");
  // (the panel picked Distance again? keep measuring distances)
  await H.ensureDistance();
  g = await H.showPage(0);
  P = (x, y) => H.screen(g, x, y);
  await H.drag(P(103, 503), P(297, 497));
  m = await H.last(0);
  check(
    !!m && !is(at(m, 'start'), 100, 500) && near(at(m, 'start').x, 103, 0.6),
    'with Snap off, the measurement starts where the pointer was',
    JSON.stringify(m?.line)
  );
  check(
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const s = JSON.parse(
        localStorage.getItem(`measurement:snap:${v.docIdOf(v.current)}`)
      );
      return s.enabled === false;
    }),
    "Snap off is handed to the viewer's document"
  );
  await H.panelCheck('Snap', true);
  await sleep(300);

  // Shift: 45° steps
  await H.hover(P(400, 250));
  await H.drag(P(380, 300), P(470, 312), { shift: true });
  m = await H.last(0);
  check(
    !!m && near(at(m, 'start').y, at(m, 'end').y, 0.01),
    'Shift keeps a measurement level (45° steps)',
    JSON.stringify(m?.line)
  );
  await H.drag(P(380, 260), P(450, 335), { shift: true });
  m = await H.last(0);
  check(
    !!m &&
      near(
        Math.abs(at(m, 'end').x - at(m, 'start').x),
        Math.abs(at(m, 'end').y - at(m, 'start').y),
        0.01
      ),
    'and at 45°',
    JSON.stringify(m?.line)
  );

  // A scale typed in: 1 in = 4 ft
  await H.panelField('Length on the page', '1');
  await page.evaluate(() => {
    const s = document.querySelector('.ms-panel [aria-label="Real unit"]');
    s.value = 'ft';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(300);
  await H.panelField('Real length', '4');
  await sleep(500);
  await H.ensureDistance();
  await H.drag(P(103, 503), P(297, 497));
  m = await H.last(0);
  check(
    /^11\.11 ft$/.test(m?.contents ?? ''),
    'a scale typed in the panel (1 in = 4 ft): 200 pt measures 11.11 ft',
    m?.contents
  );
  // Feet and inches, to 1/16
  const fi = await H.panelCheck('Feet and inches', true);
  await sleep(500);
  await H.ensureDistance();
  await H.drag(P(103, 503), P(297, 497));
  m = await H.last(0);
  check(
    fi === true && /^11 ft 1 5\/16 in$/.test(m?.contents ?? ''),
    'Feet and inches: 11 ft 1 5/16 in',
    m?.contents
  );
  await H.panelCheck('Feet and inches', false);
  await sleep(400);

  // Calibrate: the H line (400 pt) is 50 ft
  await H.panelButton('Calibrate');
  await sleep(500);
  // (on the ends exactly: a whole point is a whole pixel at 100%)
  await H.clickAt(P(100, 500));
  await sleep(300);
  await H.clickAt(P(500, 500));
  const dlg = await H.until(
    () =>
      !!window.__acro.viewer
        .shadow()
        .querySelector('[aria-label="Real length"]')
  );
  let calibrated = false;
  if (dlg) {
    await H.shot('calibrate');
    calibrated = await page.evaluate(async () => {
      const r = window.__acro.viewer.shadow();
      const i = r.querySelector('[aria-label="Real length"]');
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      ).set;
      set.call(i, '50');
      i.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));
      const unit = r.querySelector('[aria-label="Real unit"]');
      if (unit instanceof HTMLSelectElement && unit.value !== 'ft') {
        unit.value = 'ft';
        unit.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 200));
      }
      const ok = [...r.querySelectorAll('button')].find(
        (b) => b.textContent.trim() === 'Set scale'
      );
      ok?.click();
      return !!ok;
    });
    await sleep(800);
  }
  const scaleNow = await page.evaluate(() => {
    const v = window.__acro.viewer;
    const p = globalThis.__pwMeasure.scale.active(v.docIdOf(v.current));
    return p && { page: p.page, world: p.world };
  });
  check(
    calibrated &&
      scaleNow?.world.unit === 'ft' &&
      near(
        scaleNow.world.value /
          (scaleNow.page.value *
            { in: 1, pt: 1 / 72, mm: 1 / 25.4, cm: 1 / 2.54 }[
              scaleNow.page.unit
            ]),
        9,
        0.01
      ),
    'Calibrate: two clicks on a 400 pt line called 50 ft give 1 in = 9 ft',
    JSON.stringify(scaleNow)
  );
  await H.ensureDistance();
  await H.drag(P(203, 403), P(197, 697));
  m = await H.last(0);
  check(
    /^37\.5(0)? ft$/.test(m?.contents ?? ''),
    'measured with it, the 300 pt line is 37.5 ft',
    m?.contents
  );

  // A page turned 90°
  g = await H.showPage(1);
  check(g?.rot === 1, 'page 2 is turned 90°', JSON.stringify(g));
  const Q = (x, y) => H.screen(g, x, y);
  await H.hover(Q(400, 300));
  await H.hover(Q(410, 310));
  await H.drag(Q(102, 502), Q(498, 498));
  m = await H.last(1);
  check(
    !!m &&
      is(m.line?.start, 100, 500) &&
      is(m.line?.end, 500, 500) &&
      /^50(\.00)? ft$/.test(m.contents ?? ''),
    'on the turned page, snapped to both ends of the 400 pt line: 50 ft',
    `${m?.contents} ${JSON.stringify(m?.line)}`
  );
  await H.shot('rotated');

  // A page whose box starts at (1000, 2000), with its own scale area
  g = await H.showPage(2);
  const O = (x, y) =>
    H.screen(g, x + DRAWING.offset[0], y + DRAWING.offset[1], DRAWING.offset);
  await H.hover(O(400, 300));
  await H.hover(O(410, 310));
  await H.drag(O(102, 502), O(498, 498));
  m = await H.last(2);
  check(
    !!m &&
      is(m.line?.start, 100, 500) &&
      is(m.line?.end, 500, 500) &&
      m.contents === '55.56 ft',
    "on a page whose box doesn't start at 0 0: snapped, and its scale area (1 in = 10 ft) gives 55.56 ft",
    `${m?.contents} ${JSON.stringify(m?.line)}`
  );
  await H.shot('offset-page');

  // Right-click while measuring: finish a perimeter there (Perimeter from
  // the Measure panel, open since Measure settings)
  await page.evaluate(() =>
    document
      .querySelector('.ms-panel .tp-tool-btn[data-tool="perimeter"]')
      ?.click()
  );
  await sleep(500);
  await H.clickAt(O(300, 300));
  await H.clickAt(O(400, 300));
  await H.clickAt(O(400, 372));
  const rc = O(400, 372);
  await page.mouse.click(rc.x, rc.y, { button: 'right' });
  await sleep(400);
  const rmenu = await H.menuItems();
  check(
    [
      'Finish measurement',
      'Cancel measurement',
      'Measure distance',
      'Measure perimeter',
      'Measure area',
      'Snap to the drawing',
      'Lock angles',
      'Measure settings…',
      'Export measurements to CSV…',
    ].every((l) => rmenu.includes(l)),
    'right-click while measuring: finish, cancel, the kinds, snapping, Lock angles, settings, export',
    JSON.stringify(rmenu)
  );
  await H.shot('right-click');
  await H.clickMenu('Finish measurement');
  await sleep(900);
  m = await H.last(2);
  check(
    m?.intent === 'PolyLineDimension' &&
      m.vertices?.length === 3 &&
      m.contents === '23.89 ft',
    'Finish measurement ends the perimeter at its last corner (100 + 72 pt at 1 in = 10 ft: 23.89 ft)',
    `${m?.contents} ${m?.vertices?.length}`
  );
  await app.close();
}

/* 3. A map (geo.pdf) ----------------------------------------------------- */

if (part('3')) {
  const app = await launch({
    args: [FX.geo],
  });
  const { page } = app;
  const nextDownload = await downloads(app);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  await H.until(
    () => {
      const v = window.__acro.viewer;
      return globalThis.__pwMeasure.areas
        .get(v.docIdOf(v.current), 0)
        ?.some?.((a) => a.preset?.geo || /km/.test(JSON.stringify(a.preset)));
    },
    undefined,
    8000
  );
  const g = await H.showPage(0);
  const P = (x, y) => H.screen(g, x, y);
  await H.clickQuick('Measure distance');
  await sleep(500);
  await H.hover(P(306, 396));
  await sleep(300);
  let st = await H.state();
  check(
    /51\.05000° N, 0\.90000° W/.test(st.info),
    "on the map, the info card shows the pointer's latitude and longitude",
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('map-pointer');
  // The map's bottom edge: 0.2° of longitude along latitude 51°
  await H.hover(P(80, 80));
  await H.drag(P(73, 73), P(539, 73));
  const m = await H.last(0);
  const km = Number.parseFloat(m?.contents ?? '');
  check(
    /km$/.test(m?.contents ?? '') && km > 13.9 && km < 14.2,
    'measured on the map, in its unit: the bottom edge is about 14.04 km',
    m?.contents
  );
  st = await H.state();
  const geo = /Geodesic[^\d]*([\d.]+) km/.exec(st.info.replace(/\n/g, ' '));
  check(
    !!geo && Number(geo[1]) > 13.95 && Number(geo[1]) < 14.1,
    'the info card gives the distance along the earth (14.04 km)',
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('map-distance');
  // CSV: the Geodesic column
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
  const csv = (await nextDownload())?.text;
  const row =
    csv
      ?.replace(/^\uFEFF/, '')
      .trim()
      .split(/\r\n/)[1] ?? '';
  check(
    /^1,Distance,[\d.]+ km,[\d.]+,km,.*,Map,1[34]\.\d+ km,,/.test(row),
    'Export measurements to CSV (from the palette): the map row has its distance along the earth',
    row
  );
  // Copy coordinates (right-click while measuring): the app's clipboard
  // path, caught here (the real clipboard is left alone)
  await page.evaluate(() => {
    window.__copied = [];
    navigator.clipboard.writeText = async (t) => void window.__copied.push(t);
  });
  await page.mouse.click(P(306, 396).x, P(306, 396).y, { button: 'right' });
  await sleep(400);
  const items3 = await H.menuItems();
  check(
    items3.includes('Copy coordinates'),
    'right-click on the map while measuring: Copy coordinates',
    JSON.stringify(items3)
  );
  await H.clickMenu('Copy coordinates');
  await sleep(300);
  const copied = await page.evaluate(() => window.__copied);
  check(
    copied.length === 1 && copied[0] === '51.05000, -0.90000',
    'it copies the latitude and longitude under the pointer',
    JSON.stringify(copied)
  );
  // (measuring goes on as before after the menu)
  await sleep(300);
  const tool3 = await H.state();
  const before3 = (await H.annots(0)).length;
  await H.hover(P(210, 410));
  await H.drag(P(200, 400), P(300, 400));
  check(
    (await H.annots(0)).length === before3 + 1,
    'and measuring goes on after it',
    `${before3} → ${(await H.annots(0)).length}, mode ${tool3.mode}`
  );
  // Find a location (the palette): a place on the map, marked
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.evaluate(() => document.querySelector('#find-btn')?.click());
  await sleep(300);
  const asked = await page.evaluate(async () => {
    const inp = document.querySelector('.find-pop input');
    inp.value = 'find a location';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    const item = [...document.querySelectorAll('.find-pop .menu-item')].find(
      (b) => b.textContent.includes('Find a location on the map')
    );
    item?.click();
    return !!item;
  });
  check(asked, 'the command palette has Find a location on the map');
  await H.until(() => !!document.querySelector('.dlg-input'));
  await page.evaluate(() => document.querySelector('.dlg-input').focus());
  await page.keyboard.type('51.02, -0.95');
  await page.keyboard.press('Enter');
  await H.until(() => !!document.querySelector('.ms-find-mark:not([hidden])'));
  await sleep(900);
  const g3 = await H.pageGeom(0);
  const want = H.screen(g3, 72 + 0.25 * 468, 72 + 0.2 * 648);
  const mark = await page.evaluate(() => {
    const r = document.querySelector('.ms-find-mark')?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  });
  check(
    !!mark && Math.abs(mark.x - want.x) < 3 && Math.abs(mark.y - want.y) < 3,
    'typing 51.02, -0.95 marks that place on the map',
    JSON.stringify({ mark, want })
  );
  check(
    !!mark &&
      mark.y > 0 &&
      mark.y < 900 &&
      (await page.evaluate(() =>
        document.querySelector('.ms-find-mark').getAttribute('aria-label')
      )) === 'Found 51.02000, -0.95000',
    'the mark is in view and says where it is'
  );
  await H.shot('map-find');
  // Somewhere the map doesn't show (the panel's own field): said
  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure settings');
  await H.until(() => !!document.querySelector('#ms-find'));
  await sleep(500);
  await page.evaluate(() => {
    const i = document.querySelector('#ms-find');
    i.value = '40, -100';
    i.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
  });
  await sleep(400);
  const said = await page.evaluate(() =>
    [...document.querySelectorAll('.toast')]
      .map((t) => t.textContent)
      .join(' | ')
  );
  check(
    /No map in this document shows 40\.00000, -100\.00000/.test(said),
    "a place the map doesn't show: said so",
    said
  );
  await H.shot('map-find-panel');
  // Signed latitude and longitude
  await H.panelCheck('Signed', true);
  const g4 = await H.pageGeom(0);
  await H.hover(H.screen(g4, 306, 396));
  const signed = await H.state();
  check(
    /51\.05000°, -0\.90000°/.test(signed.info),
    'Signed: the pointer as 51.05000°, -0.90000°',
    signed.info.replace(/\n/g, ' | ')
  );
  await H.panelCheck('Signed', false);
  await app.close();
}

/* 4. A 360×280 window ---------------------------------------------------- */

if (part('4')) {
  const profile = mkdtempSync(
    join(process.env.BENCH_TMP || tmpdir(), 'pw-measure-sw-')
  );
  writeFileSync(
    join(profile, 'window-state.json'),
    JSON.stringify({
      bounds: { x: 40, y: 40, width: 360, height: 280 },
      maximized: false,
    })
  );
  const app = await launch({ args: [FX.scaled], profile });
  const { page } = app;
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const H = helpers(page);
  await H.waitDoc();
  await sleep(1000);
  const fits = (sel) =>
    page.evaluate((sel) => {
      const el = [...document.querySelectorAll(sel)].find(
        (e) => e.getClientRects().length
      );
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        inside:
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1,
        r: [r.left, r.top, r.right, r.bottom].map(Math.round),
        win: [innerWidth, innerHeight],
      };
    }, sel);
  const size = await page.evaluate(() => [innerWidth, innerHeight]);
  check(
    size[0] <= 364 && size[1] <= 284,
    'the window is 360×280',
    JSON.stringify(size)
  );
  await H.clickQuick('Measure', true);
  await sleep(500);
  const b = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Measure')
    );
    const r = btn.getBoundingClientRect();
    const q = document.querySelector('#quickbar').getBoundingClientRect();
    return (
      r.top >= q.top - 1 && r.bottom <= q.bottom + 1 && r.bottom <= innerHeight
    );
  });
  check(b, 'the Measure button can be reached in the toolbar (it scrolls)');
  const menu = await fits('.popover');
  check(
    !!menu?.inside && (await H.menuItems()).includes('Measure settings…'),
    'its menu fits the window',
    JSON.stringify(menu)
  );
  await H.shot('small-menu');
  await H.clickMenu('Measure settings');
  await H.until(() => !!document.querySelector('.ms-panel'));
  await sleep(800);
  const panel = await fits('#left-panel');
  check(
    !!panel?.inside,
    'the Measure panel fits the window',
    JSON.stringify(panel)
  );
  await H.shot('small-panel');
  const card = await fits('#measure-info');
  check(
    !card || card.inside,
    'the measurement info card fits the window',
    JSON.stringify(card)
  );
  await app.close();
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}

/* 5. Leaders, labels, comments, read-outs, snapping, position, rulers --- */

if (part('5')) {
  const app = await launch({ args: [FX.drawing] });
  const { page } = app;
  const nextDownload = await downloads(app);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport({ width: 1400, height: 900 });
  const H = helpers(page);
  await H.waitDoc();
  const prefs = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem('paperwing:measure-prefs') ?? '{}')
    );
  /** The newest measurement on page 0, with its leader and caption */
  const newest = () =>
    page.evaluate(() => {
      const v = window.__acro.viewer;
      const a = v
        .pageAnnotations(v.current, 0)
        .filter((a) => /Dimension$/.test(a.intent ?? ''))
        .at(-1);
      return a
        ? {
            id: a.id,
            contents: a.contents,
            line: a.linePoints,
            ll: a.leaderLength,
            lle: a.leaderExtension,
            llo: a.leaderOffset,
            co: a.captionOffset ?? null,
            custom: a.custom ?? null,
            replies: v.replies(v.current, a.id).map((r) => r.contents),
          }
        : null;
    });
  /** The selected distance's leader handle and its value on the page */
  const drawn = (text) =>
    page.evaluate((text) => {
      const root = window.__acro.viewer.shadow();
      const c = root.querySelector('circle[style*="ns-resize"]');
      const t = [...root.querySelectorAll('text, div, span')]
        .filter(
          (e) =>
            !e.children.length &&
            e.textContent.includes(text) &&
            e.getClientRects().length
        )
        .at(-1);
      const mid = (e) => {
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      return {
        handle: c ? mid(c) : null,
        text: t ? { ...mid(t), s: t.textContent } : null,
      };
    }, text);
  const setSelect = (sel, value) =>
    page.evaluate(
      (sel, value) => {
        const s = document.querySelector(sel);
        if (!s) return false;
        s.value = value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      sel,
      value
    );

  await H.clickQuick('Measure', true);
  await sleep(300);
  await H.clickMenu('Measure settings');
  await H.until(() => !!document.querySelector('.ms-panel'));
  await sleep(600);
  const groups = await page.evaluate(() =>
    [...document.querySelectorAll('.ms-panel .tp-group-title')].map((h) =>
      h.textContent.trim()
    )
  );
  check(
    ['Distance lines', 'Snapping', 'View'].every((g) => groups.includes(g)),
    'the Measure panel has Distance lines, Snapping and View',
    JSON.stringify(groups)
  );
  check(
    (await H.panelCheck('Keep measurements on the page')) === true,
    'Keep measurements on the page is on to start with'
  );

  // Leader settings for new distances: written into the distance
  await H.panelField('Leader length', '20');
  await H.panelField('Leader extension', '5');
  await H.panelField('Leader offset', '3');
  await sleep(300);
  const pf = await prefs();
  check(
    pf.leader?.ll === 20 && pf.leader?.lle === 5 && pf.leader?.llo === 3,
    'leader length, extension and offset are kept as preferences',
    JSON.stringify(pf.leader)
  );
  let g = await H.showPage(0);
  let P = (x, y) => H.screen(g, x, y);
  await H.ensureDistance();
  await H.hover(P(400, 300));
  await H.drag(P(350, 300), P(494, 300));
  let m = await newest();
  check(
    /^2(\.00)? in$/.test(m?.contents ?? '') &&
      m.ll === 20 &&
      m.lle === 5 &&
      m.llo === 3,
    'a new distance has them (/LL 20, /LLE 5, /LLO 3)',
    JSON.stringify(m)
  );
  await H.shot('p5-leaders');
  const value = m?.contents ?? '2 in';
  let d0 = await drawn(value);
  check(
    !!d0.handle && !!d0.text && Math.abs(d0.text.y - d0.handle.y) < 3,
    'its value sits on the measuring line',
    JSON.stringify(d0)
  );
  check(
    await page.evaluate(() =>
      /distance selected/.test(
        document.querySelector('.ms-style .tp-hint')?.textContent ?? ''
      )
    ),
    'with a distance selected, Distance lines changes that distance'
  );

  // The value above the line, then moved along it
  await setSelect('#ms-caption', 'top');
  await sleep(500);
  m = await newest();
  let d1 = await drawn(value);
  check(
    m?.custom?.captionPosition === 'top' &&
      !!d1.text &&
      !!d1.handle &&
      d1.text.y < d1.handle.y - 5,
    'Value: Above the line puts it over the measuring line',
    JSON.stringify({ custom: m?.custom, d1 })
  );
  await H.panelField('Value moved along the line', '10');
  await sleep(500);
  m = await newest();
  const d2 = await drawn(value);
  check(
    m?.co?.dx === 10 && !!d2.text && Math.abs(d2.text.x - d1.text.x - 10) < 2.5,
    'Value moved along the line (/CO): 10 pt along',
    JSON.stringify({ co: m?.co, before: d1.text, after: d2.text })
  );
  await H.shot('p5-caption-top');

  // A label and a comment: the value stays the measured one
  await page.evaluate(() => {
    const i = document.querySelector('#ms-label');
    i.focus();
    i.value = 'Wall A';
    i.dispatchEvent(new Event('change', { bubbles: true }));
    i.blur();
  });
  await sleep(500);
  m = await newest();
  check(
    m?.custom?.label === 'Wall A' &&
      m.custom.captionPosition === 'top' &&
      m.contents === value,
    'a label goes with the measurement; its value is still the measured one',
    JSON.stringify(m)
  );
  const d3 = await drawn('Wall A');
  check(
    d3.text?.s === `Wall A: ${value}`,
    'on the page: the label, then the value',
    JSON.stringify(d3.text)
  );
  await H.panelButton('Add a comment…');
  await H.until(() => !!document.querySelector('.cmt-box textarea'));
  check(
    await page.evaluate(() =>
      /^Distance · Page 1/.test(
        document.querySelector('.cmt-box .cmt-kind')?.textContent ?? ''
      )
    ),
    'Add a comment… opens the comment box for the distance'
  );
  await page.keyboard.type('Check on site');
  await page.keyboard.press('Enter');
  await sleep(600);
  m = await newest();
  check(
    m?.replies?.length === 1 &&
      m.replies[0] === 'Check on site' &&
      m.contents === value,
    'the comment is a reply to it (its value unchanged)',
    JSON.stringify(m)
  );
  await page.keyboard.press('Escape');
  await sleep(300);
  let st = await H.state();
  check(
    /Label\s*Wall A/.test(st.info) && /Comment\s*Check on site/.test(st.info),
    'the info card shows the label and the comment',
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('p5-label-comment');
  check(
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      return v
        .pageAnnotations(v.current, 0)
        .some((a) => /Dimension$/.test(a.intent ?? '') && v.isCommentable(a));
    }),
    'the Comments panel lists it (with its comment as a reply)'
  );

  // The leader handle: dragging the line (and its value) clear
  await page.evaluate(() => {
    document
      .querySelector('.ms-panel .tp-tool-btn[data-tool="select"]')
      ?.click();
  });
  await sleep(300);
  await page.evaluate((id) => {
    const v = window.__acro.viewer;
    const a = v.pageAnnotations(v.current, 0).find((a) => a.id === id);
    v.selectAnnot(v.current, a);
  }, m.id);
  await sleep(500);
  const h0 = (await drawn(value)).handle;
  if (h0) {
    await page.mouse.move(h0.x, h0.y);
    await page.mouse.down();
    await page.mouse.move(h0.x, h0.y + 15, { steps: 4 });
    await page.mouse.move(h0.x, h0.y + 30, { steps: 4 });
    await page.mouse.up();
    await sleep(600);
  }
  m = await newest();
  check(
    !!h0 && Math.abs((m?.ll ?? 20) - 20) > 15,
    'dragging the leader handle moves the line and its value (/LL)',
    JSON.stringify({ ll: m?.ll })
  );
  const ll = m?.ll;

  // The CSV: label and comment
  await H.panelButton('Export to CSV…');
  const csv = (await nextDownload())?.text ?? '';
  const row =
    csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r\n/)
      .find((l) => l.includes('Wall A')) ?? '';
  check(
    /^1,Distance,2(\.00)? in,2,in,.*,Wall A,.*,Check on site$/.test(row),
    'the CSV row has the label and the comment',
    row
  );

  // Saved: /LL /LLE /LLO /CO and the label in /Subj
  const bytes = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    return [...new Uint8Array(await v.exportBytes(v.current))];
  });
  const saved = join(dir, 'leaders-saved.pdf');
  writeFileSync(saved, Buffer.from(bytes));
  const pdf = await PDFDocument.load(new Uint8Array(bytes));
  const arr = pdf.getPage(0).node.lookup(PDFName.of('Annots'));
  let line = null;
  if (arr instanceof PDFArray)
    for (let i = 0; i < arr.size(); i++) {
      const d = arr.lookup(i);
      if (
        d instanceof PDFDict &&
        d.lookup(PDFName.of('IT'))?.toString() === '/LineDimension'
      ) {
        const num = (k) => d.lookup(PDFName.of(k))?.asNumber?.();
        const co = d.lookup(PDFName.of('CO'));
        line = {
          ll: num('LL'),
          lle: num('LLE'),
          llo: num('LLO'),
          co:
            co instanceof PDFArray
              ? co.asArray().map((n) => n.asNumber())
              : null,
          subj: d.lookup(PDFName.of('Subj'))?.decodeText?.(),
          contents: d.lookup(PDFName.of('Contents'))?.decodeText?.(),
        };
      }
    }
  check(
    !!line &&
      Math.abs(line.ll - ll) < 0.01 &&
      line.lle === 5 &&
      line.llo === 3 &&
      line.co?.[0] === 10 &&
      line.subj === 'Wall A' &&
      line.contents === value,
    'saved: /LL, /LLE 5, /LLO 3, /CO [10 …], /Subj (the label), /Contents (the value)',
    JSON.stringify(line)
  );

  // Not kept: read out in the info card, nothing added, no Undo step
  await H.panelCheck('Keep measurements on the page', false);
  await sleep(200);
  check((await prefs()).keep === false, 'Keep measurements… off is kept');
  await H.ensureDistance();
  const before = {
    n: (await H.annots(0)).length,
    undo: (await H.state()).undo.length,
  };
  await H.hover(P(360, 250));
  await H.drag(P(350, 250), P(422, 250));
  st = await H.state();
  const after = { n: (await H.annots(0)).length, undo: st.undo.length };
  check(
    after.n === before.n && after.undo === before.undo,
    'with it off, a measurement adds nothing to the document (no Undo step)',
    JSON.stringify({ before, after })
  );
  check(
    /Distance \(not kept\)/.test(st.info) &&
      /Distance\s*1(\.00)? in/.test(st.info),
    'and the info card shows what was measured',
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('p5-not-kept');
  await H.panelCheck('Keep measurements on the page', true);
  await sleep(200);

  // Snap distance and the snap mark's colour
  const setSnapPx = (px) =>
    page.evaluate((px) => {
      const r = document.querySelector('#ms-snap-px');
      r.value = String(px);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        g: globalThis.__pwSnapPx,
        out: document.querySelector('.tp-range-value')?.textContent,
      };
    }, px);
  const s20 = await setSnapPx(20);
  check(
    s20.g === 20 && /20 px/.test(s20.out ?? ''),
    'Snap distance: 20 px',
    JSON.stringify(s20)
  );
  await H.ensureDistance();
  await H.hover(P(520, 520));
  await H.drag(P(512, 512), P(580, 640));
  m = await newest();
  check(
    !!m?.line && near(m.line.start.x, 500) && near(m.line.start.y, 292),
    'at 20 px, a point 17 px from an end snaps to it',
    JSON.stringify(m?.line)
  );
  await setSnapPx(8);
  await H.ensureDistance();
  await H.hover(P(520, 520));
  await H.drag(P(512, 512), P(580, 640));
  m = await newest();
  check(
    !!m?.line && !near(m.line.start.x, 500, 2),
    'at 8 px, it does not',
    JSON.stringify(m?.line)
  );
  await setSelect('#ms-snap-color', '#30a46c');
  await sleep(200);
  await H.ensureDistance();
  await H.hover(P(503, 503));
  await sleep(300);
  const colour = await page.evaluate(() => ({
    g: globalThis.__pwSnapColor,
    shown: [...window.__acro.viewer.shadow().querySelectorAll('*')].some(
      (e) =>
        /#30a46c/i.test(
          `${e.getAttribute('fill')} ${e.getAttribute('stroke')} ${e.getAttribute('style')}`
        ) || /48,\s*164,\s*108/.test(e.getAttribute('style') ?? '')
    ),
  }));
  check(
    colour.g === '#30a46c' && colour.shown,
    'Snap mark colour: the mark near an end is drawn in it',
    JSON.stringify(colour)
  );
  await H.shot('p5-snap-colour');
  check(
    (await prefs()).snapPx === 8 && (await prefs()).snapColor === '#30a46c',
    'both are kept as preferences'
  );
  await setSelect('#ms-snap-color', '');

  // Lock angles, level and upright only
  await H.panelCheck('Lock angles', true);
  await H.panelCheck('Level and upright only', true);
  await H.ensureDistance();
  await H.hover(P(360, 610));
  await H.drag(P(350, 600), P(430, 660));
  m = await newest();
  check(
    !!m?.line &&
      near(m.line.start.y, m.line.end.y) &&
      near(m.line.end.x, 430, 0.5),
    'Level and upright only: a line drawn at 37° keeps level',
    JSON.stringify(m?.line)
  );
  await H.panelCheck('Level and upright only', false);
  await H.panelCheck('Lock angles', false);

  // The pointer's position, in the scale's units
  await H.panelCheck('Show the pointer position', true);
  await H.hover(P(172, 300));
  st = await H.state();
  check(
    /Position\s*x 2\.39 in, y 4\.17 in/.test(st.info),
    "the info card shows the pointer's position from the page's bottom left",
    st.info.replace(/\n/g, ' | ')
  );
  await H.shot('p5-position');
  await H.panelCheck('Show the pointer position', false);

  // Rulers, in the scale's units, following the zoom; a guide
  await H.panelCheck('Rulers', true);
  await H.until(() => !!document.querySelector('.ms-ruler-top'));
  await sleep(600);
  const ruler = () =>
    page.evaluate(() => {
      const t = document.querySelector('.ms-ruler-top');
      const st = document.querySelector('#doc-stage').getBoundingClientRect();
      const vh = document.querySelector('#viewer-host').getBoundingClientRect();
      return t
        ? {
            step: t.dataset.step,
            unit: document.querySelector('.ms-ruler-corner')?.textContent,
            inset: [vh.left - st.left, vh.top - st.top],
            r: t.getBoundingClientRect().toJSON(),
          }
        : null;
    });
  let r1 = await ruler();
  check(
    r1?.unit === 'in' && r1.step === '1' && r1.inset.join() === '20,20',
    'Rulers: along the top and left, in inches, a mark each inch at 100%',
    JSON.stringify(r1)
  );
  await H.shot('p5-rulers');
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.setZoom(v.current, 2);
  });
  await sleep(1200);
  const r2 = await ruler();
  check(r2?.step === '0.5', 'at 200%, every half inch', JSON.stringify(r2));
  g = await H.showPage(0);
  P = (x, y) => H.screen(g, x, y);
  r1 = await ruler();
  const yLine = P(300, 500).y;
  await page.mouse.move(r1.r.x + 400, r1.r.y + 10);
  await page.mouse.down();
  await page.mouse.move(r1.r.x + 400, yLine - 20, { steps: 5 });
  await page.mouse.move(r1.r.x + 400, yLine, { steps: 5 });
  await page.mouse.up();
  await sleep(400);
  const guide = await page.evaluate(() => {
    const e = document.querySelector('.ms-guide-y');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return {
      y: r.y + r.height / 2,
      n: document.querySelectorAll('.ms-guide').length,
    };
  });
  check(
    !!guide && guide.n === 1 && Math.abs(guide.y - yLine) < 1.5,
    'dragging down from the top ruler places a guide where it is let go',
    JSON.stringify({ guide, yLine })
  );
  await H.shot('p5-guide');
  // (scrolled: it stays on the page)
  await page.evaluate(() => window.__acro.viewer.scrollArea().scrollBy(0, 40));
  await sleep(500);
  const moved = await page.evaluate(() => {
    const r = document.querySelector('.ms-guide-y').getBoundingClientRect();
    return r.y + r.height / 2;
  });
  check(
    Math.abs(moved - (yLine - 40)) < 1.5,
    'the guide stays at its place on the page as it scrolls',
    `${moved} vs ${yLine - 40}`
  );
  await page.mouse.move(r1.r.x + 400, moved);
  await page.mouse.down();
  await page.mouse.move(r1.r.x + 400, r1.r.y + 30, { steps: 5 });
  await page.mouse.move(r1.r.x + 400, r1.r.y + 8, { steps: 5 });
  await page.mouse.up();
  await sleep(400);
  check(
    await page.evaluate(() => !document.querySelector('.ms-guide')),
    'dragged back onto the ruler, it goes'
  );
  // Page display has Rulers too
  await page.evaluate(() =>
    document.querySelector('#right-rail [aria-label="Page display"]')?.click()
  );
  await sleep(400);
  const pd = await H.menuItems();
  check(pd.includes('Rulers'), 'Page display has Rulers', JSON.stringify(pd));
  await H.clickMenu('Rulers');
  await sleep(400);
  check(
    (await prefs()).rulers === false &&
      (await page.evaluate(() => !document.querySelector('.ms-ruler-top'))) &&
      (await H.panelCheck('Rulers')) === false,
    'and turns them off (the panel follows)'
  );
  await app.close();

  // Reopened: leader extension and offset, label and caption place read back
  const app2 = await launch({ args: [saved] });
  const p2 = app2.page;
  await p2.setViewport({ width: 1400, height: 900 });
  const H2 = helpers(p2);
  await H2.waitDoc();
  const back = await p2.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v
      .pageAnnotations(v.current, 0)
      .find((a) => a.intent === 'LineDimension');
    return a
      ? {
          lle: a.leaderExtension,
          llo: a.leaderOffset,
          ll: a.leaderLength,
          custom: a.custom,
          replies: v.replies(v.current, a.id).map((r) => r.contents),
        }
      : null;
  });
  check(
    back?.lle === 5 &&
      back.llo === 3 &&
      back.custom?.label === 'Wall A' &&
      back.custom?.captionPosition === 'top' &&
      back.replies?.[0] === 'Check on site',
    'reopened: leader extension and offset, the label, the value above the line and the comment are read back',
    JSON.stringify(back)
  );
  await app2.close();
}

rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
