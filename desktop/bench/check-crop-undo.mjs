/**
 * The 1205.6 round, checked in the real desktop app:
 *   node bench/check-crop-undo.mjs
 * - Crop PDF: a box on the page to start with; dragging draws a new one;
 *   Crop crops to it; the Undo button beside Save undoes it (its tooltip
 *   names the step) and Redo crops again
 * - Redact a PDF: Paperwing's Redactions panel lists a mark; Apply all
 *   applies it, and Undo brings it back pending
 * - right-clicking Undo lists the steps
 * - Keyboard shortcuts: the search keeps only what matches
 */
import { launch, sleep } from './harness.mjs';

const FIXTURES = new URL('../../src/tests/fixtures/', import.meta.url);
const file = decodeURIComponent(
  new URL('four-pages.pdf', FIXTURES).pathname
).replace(/^\/([A-Za-z]:)/, '$1');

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

const app = await launch();
const { page } = app;
await app.openFile(file);
check(
  !!(await until(page, () =>
    [...document.querySelectorAll('#tabs .tab')].some((t) =>
      /four-pages\.pdf/.test(t.textContent)
    )
  )),
  'four-pages.pdf opened'
);
await sleep(2500);

const tabId = () => page.evaluate(() => window.__acro.viewer.current ?? null);
const sizes = async () => {
  const id = await tabId();
  return page.evaluate((id) => window.__acro.viewer.pageSizes(id), id);
};
const shadowEval = (fn, arg) =>
  page.evaluate(
    (src, arg) => {
      const root = window.__acro.viewer.shadow();
      return new Function('root', 'arg', `return (${src})(root, arg)`)(
        root,
        arg
      );
    },
    fn.toString(),
    arg
  );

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

const tip = (id) =>
  page.evaluate((id) => {
    const b = document.getElementById(id);
    return {
      on: !!b && !b.disabled,
      text: b?.getAttribute('title') || b?.getAttribute('data-tip') || '',
    };
  }, id);
const click = (id) =>
  page.evaluate((id) => document.getElementById(id)?.click(), id);

/* Crop -------------------------------------------------------------- */

const before = (await sizes())[0];
check(await openTool('Crop PDF'), 'Crop PDF opens');
const start = await until(page, () => {
  const root = window.__acro.viewer.shadow();
  const box = root?.querySelector('.crop-layer[data-page="0"] .crop-box');
  return !!box;
});
check(!!start, 'a box on the page shown, to start with');
// A new box: dragged from outside the first one (above it, clear of the
// floating toolbar at the page's left)
const layer = await shadowEval(async (root) => {
  const l = root.querySelector('.crop-layer[data-page="0"]');
  l.scrollIntoView({ block: 'start' });
  await new Promise((r) => setTimeout(r, 700));
  const r = l.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const at = (fx, fy) => [layer.x + layer.w * fx, layer.y + layer.h * fy];
const hit = await shadowEval(
  (root, [x, y]) => {
    const e = root.elementFromPoint(x, y);
    return e ? `${e.tagName}.${e.className}` : 'nothing';
  },
  at(0.3, 0.04)
);
await page.mouse.move(...at(0.3, 0.04));
await page.mouse.down();
for (let k = 1; k <= 10; k++)
  await page.mouse.move(...at(0.3 + (0.46 * k) / 10, 0.04 + (0.36 * k) / 10));
await page.mouse.up();
await sleep(300);
const drawn = await shadowEval((root) => {
  const l = root.querySelector('.crop-layer[data-page="0"]');
  const b = l.querySelector('.crop-box');
  const L = l.getBoundingClientRect();
  const B = b.getBoundingClientRect();
  return {
    x: (B.x - L.x) / L.width,
    y: (B.y - L.y) / L.height,
    w: B.width / L.width,
    h: B.height / L.height,
  };
});
check(
  Math.abs(drawn.x - 0.3) < 0.02 &&
    Math.abs(drawn.w - 0.46) < 0.03 &&
    Math.abs(drawn.h - 0.36) < 0.03,
  'dragging draws a new box',
  `${JSON.stringify(drawn)}; pressed on ${hit}`
);
const label = await page.evaluate(
  () => document.querySelector('#left-panel .tp-run')?.textContent.trim() ?? ''
);
check(/Crop 1 page/.test(label), 'the button says what it crops', label);
await page.evaluate(() =>
  document.querySelector('#left-panel .tp-run')?.click()
);
const cropped = await until(
  page,
  () =>
    [...document.querySelectorAll('.toast')].some((t) =>
      /Cropped 1 page/.test(t.textContent)
    ),
  undefined,
  30000
);
await sleep(1200);
await until(page, () => {
  const id = window.__acro.viewer.current;
  return window.__acro.viewer.pageSizes(id)?.length > 0;
});
const after = (await sizes())[0] ?? { width: 0, height: 0 };
check(
  !!cropped &&
    Math.abs(after.width - before.width * 0.46) < 6 &&
    Math.abs(after.height - before.height * 0.36) < 6,
  'Crop crops the page to the box',
  `${JSON.stringify(before)} → ${JSON.stringify(after)}`
);
const undoTip = await tip('undo-btn');
check(
  undoTip.on && /Cropped 1 page/.test(undoTip.text),
  'the Undo button names the step',
  undoTip.text
);
await click('undo-btn');
const undone = await until(
  page,
  (w) => {
    const id = window.__acro.viewer.current;
    const s = window.__acro.viewer.pageSizes(id)[0];
    return s && Math.abs(s.width - w) < 1;
  },
  before.width,
  20000
);
check(!!undone, 'Undo (the button) brings the page back');
await sleep(800);
const redoTip = await tip('redo-btn');
check(redoTip.on, 'Redo is on after Undo', redoTip.text);
await click('redo-btn');
const redone = await until(
  page,
  (w) => {
    const id = window.__acro.viewer.current;
    const s = window.__acro.viewer.pageSizes(id)[0];
    return s && Math.abs(s.width - w) < 6;
  },
  after.width,
  20000
);
check(!!redone, 'Redo (the button) crops it again');
await sleep(800);

/* Redact ------------------------------------------------------------ */

check(await openTool('Redact a PDF'), 'Redact a PDF opens');
check(
  !!(await until(page, () =>
    document.querySelector('#side-panel[data-panel="redactions"]')
  )),
  "Paperwing's Redactions panel opens"
);
// An area mark, dragged on the page shown
const shown = await page.evaluate(async () => {
  const id = window.__acro.viewer.current;
  const box = window.__acro.pageBox(id, 0);
  if (!box) return null;
  box.scrollIntoView({ block: 'start' });
  await new Promise((r) => setTimeout(r, 600));
  const r = window.__acro.pageBox(id, 0)?.getBoundingClientRect();
  return r ? { x: r.x, y: r.y + 20, w: r.width, h: r.height } : null;
});
if (shown) {
  await page.mouse.move(shown.x + shown.w * 0.3, shown.y + 80);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++)
    await page.mouse.move(
      shown.x + shown.w * (0.3 + k * 0.03),
      shown.y + 80 + k * 6
    );
  await page.mouse.up();
}
const marked = await until(page, () =>
  /1 mark waiting/.test(document.querySelector('#side-panel')?.innerText ?? '')
);
check(!!marked, 'the mark is listed', shown ? '' : 'no page found');
await page.evaluate(() =>
  document.querySelector('#side-panel .rd-apply')?.click()
);
// Apply asks first (left unsanitized: the viewer's own step)
const asked = await until(page, () => {
  const d = document.querySelector('.rd-apply-dlg');
  if (!d) return false;
  const box = d.querySelector('#rd-sanitize');
  if (box?.checked) box.click();
  d.querySelector('.accent-btn')?.click();
  return true;
});
check(!!asked, 'Apply asks first');
const applied = await until(
  page,
  () =>
    /No marks yet/.test(document.querySelector('#side-panel')?.innerText ?? ''),
  undefined,
  20000
);
check(!!applied, 'Apply all applies it');
await sleep(800);
const rTip = await tip('undo-btn');
check(/Apply redactions/.test(rTip.text), 'Undo names it', rTip.text);
await click('undo-btn');
const back = await until(
  page,
  () =>
    /1 mark waiting/.test(
      document.querySelector('#side-panel')?.innerText ?? ''
    ),
  undefined,
  20000
);
// (it failed once, on a busy computer: what's there then says where to look)
const found = back
  ? ''
  : await page.evaluate(() => {
      const v = window.__acro.viewer;
      const id = v.docIds.get(v.current);
      const annots = v.cap('annotation').forDocument(id).getState().byUid;
      return JSON.stringify({
        pending: v.cap('redaction').forDocument(id).getState().pendingCount,
        annots: Object.values(annots).map((a) => a.object.type),
        panel: document.querySelector('#side-panel')?.innerText.slice(0, 200),
        undo: document.getElementById('undo-btn')?.getAttribute('aria-label'),
      });
    });
check(!!back, 'Undo brings the mark back, pending', found);

/* The list of steps --------------------------------------------------- */

await page.evaluate(() =>
  document
    .getElementById('undo-btn')
    ?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
);
await sleep(400);
const steps = await page.evaluate(() =>
  [...document.querySelectorAll('.menu-item, [role=menuitem]')]
    .filter((x) => x.getClientRects().length)
    .map((x) => x.textContent.trim())
);
check(
  steps.some((s) => /Cropped 1 page/.test(s)),
  'right-clicking Undo lists the steps',
  steps.join(' / ').slice(0, 160)
);
await page.keyboard.press('Escape');
await sleep(300);

/* Keyboard shortcuts' search ------------------------------------------ */

await page.evaluate(() => document.getElementById('help-btn')?.click());
await sleep(400);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu-item, [role=menuitem]')]
    .find((x) => /Keyboard shortcuts/.test(x.textContent))
    ?.click()
);
const dlg = await until(page, () =>
  document.querySelector('.dlg .kbd-search input')
);
check(!!dlg, 'Keyboard shortcuts has a search');
// The search takes the focus a frame after the dialog opens: typed before
// that, "redo" loses its first letter, and "edo" is in "PageDown" too
check(
  !!(await until(page, () =>
    document.activeElement?.matches('.dlg .kbd-search input')
  )),
  'the search has the focus'
);
await page.keyboard.type('redo');
await sleep(300);
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('.dlg .kbd-table tr')]
    .filter((r) => !r.hidden && r.closest('table:not([hidden])'))
    .map((r) => r.cells[0].textContent.trim())
);
check(
  rows.length >= 1 && rows.every((r) => /redo/i.test(r)),
  'the search keeps only what matches',
  rows.join(', ')
);
await page.keyboard.press('Escape');
await sleep(200);
const cleared = await page.evaluate(
  () => document.querySelector('.dlg .kbd-search input')?.value ?? null
);
check(cleared === '', 'Escape clears the search first', String(cleared));

await app.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
