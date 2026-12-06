/**
 * 2.0 native tools, the parity round: what each tool must offer that a
 * first look found missing, checked in the real desktop app.
 *   node bench/check-parity.mjs
 * - left panels that do something (Add stamps' gallery, Edit bookmarks'
 *   import and export, Layers' Show all / Hide all, Edit text's choices)
 * - a multi-file tool lists the open document (PDFs to ZIP)
 * - Rotate PDF turns single pages (Pages) and 180°
 * - information in Paperwing's words (View metadata, Page dimensions)
 * - Markdown to PDF follows its presets both ways
 * - a tool's own verdict is a plain message (no Report button)
 * - PyMuPDF tools: a second run doesn't wait for PyMuPDF to start again
 */
import { launch, sleep } from './harness.mjs';

const FIXTURES = new URL('../../src/tests/fixtures/', import.meta.url);
const file = decodeURIComponent(new URL('rich.pdf', FIXTURES).pathname).replace(
  /^\/([A-Za-z]:)/,
  '$1'
);

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const until = async (page, fn, arg, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};

const app = await launch();
const { page } = app;
await app.openFile(file);
check(
  await until(page, () =>
    [...document.querySelectorAll('#tabs .tab')].some((t) =>
      /rich\.pdf/.test(t.textContent)
    )
  ),
  'rich.pdf opened'
);
await sleep(2500);

/** Opens a tool by name from the left panel's search */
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
  await sleep(2500);
  return ok;
}

/** Visible text of the left panel */
const leftText = () =>
  page.evaluate(() => document.querySelector('#left-panel')?.innerText ?? '');

/** Presses the shown Run button; resolves when it's no longer busy */
async function run(timeout = 120000) {
  return page.evaluate(async (timeout) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const shown = () =>
      [...document.querySelectorAll('#left-panel .tp-run')].find(
        (b) => b.getClientRects().length
      );
    const b = shown();
    if (!b || b.disabled) return -1;
    const t0 = performance.now();
    b.click();
    let started = false;
    while (performance.now() - t0 < timeout) {
      await s(50);
      const busy = shown()?.classList.contains('is-busy');
      if (busy) started = true;
      if (started && !busy) return Math.round(performance.now() - t0);
    }
    return -2;
  }, timeout);
}
const toasts = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())
  );
const undo = async () => {
  await page.keyboard.down(process.platform === 'darwin' ? 'Meta' : 'Control');
  await page.keyboard.press('z');
  await page.keyboard.up(process.platform === 'darwin' ? 'Meta' : 'Control');
  await sleep(1500);
};

// Add stamps: the left panel is the stamp gallery
check(await openTool('Add stamps'), 'Add stamps opens');
check(
  (await page.$$eval(
    '#left-panel .as-left-grid .as-stamp',
    (b) => b.length
  )) === 12,
  "Add stamps' left panel shows the 12 stamps"
);
check(
  /Create stamp/.test(await leftText()) &&
    /Upload image/.test(await leftText()),
  'Add stamps: Create stamp and Upload image in the panel'
);

// Edit bookmarks: import, export and tips on the left
check(await openTool('Edit bookmarks'), 'Edit bookmarks opens');
await sleep(1500);
const bm = await leftText();
check(
  /Import/.test(bm) && /Export/.test(bm) && /Expand all/.test(bm),
  'Edit bookmarks: import, export and expand on the left'
);

// Layers: Show all / Hide all
check(await openTool('Layers'), 'Layers opens');
await sleep(1500);
check(/Show all/.test(await leftText()), 'Layers: Show all / Hide all');

// PDFs to ZIP: the open document is the list's first row
check(await openTool('PDFs to ZIP'), 'PDFs to ZIP opens');
check(
  await page.evaluate(() =>
    /Open document/.test(
      [...document.querySelectorAll('#left-panel .tp-files')]
        .find((u) => u.getClientRects().length)
        ?.querySelector('li')?.innerText ?? ''
    )
  ),
  'PDFs to ZIP lists the open document first'
);

// Rotate PDF: Pages and 180°
check(await openTool('Rotate PDF'), 'Rotate PDF opens');
const rot = await leftText();
check(/Pages/.test(rot) && /180°/.test(rot), 'Rotate PDF: Pages and 180°');
const pagesInput = await page.evaluateHandle(() =>
  [...document.querySelectorAll('#left-panel .tp-field')]
    .find((f) => /^Pages/.test(f.querySelector('.tp-label')?.textContent ?? ''))
    ?.querySelector('input')
);
await pagesInput.asElement()?.type('1');
await sleep(500);
const rotMs = await run();
check(rotMs > 0, 'Rotate PDF turns page 1', `${rotMs} ms`);
check(
  (await toasts()).some((t) => /Rotated/.test(t)),
  'Rotate PDF says so'
);
await undo();

// View metadata and Page dimensions: Paperwing's words
check(await openTool('View metadata'), 'View metadata opens');
check(
  await until(page, () =>
    /PDF version/.test(document.querySelector('#left-panel')?.innerText ?? '')
  ),
  'View metadata says "PDF version"'
);
check(
  !/PDFFormatVersion|IsAcroFormPresent/.test(await leftText()),
  'View metadata: no pdf.js keys'
);
check(await openTool('Page dimensions'), 'Page dimensions opens');
check(
  await until(
    page,
    () => document.querySelectorAll('#left-panel .tp-info-card').length === 3
  ),
  'Page dimensions: a card per page'
);
check(/612 × 792 pt/.test(await leftText()), 'Page dimensions: "612 × 792 pt"');

// Markdown to PDF: presets both ways
check(await openTool('Markdown to PDF'), 'Markdown to PDF opens');
await sleep(2000);
const presetRuns = await page.evaluate(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms));
  const sel = () => document.querySelector('#left-panel select[id*=preset]');
  const sig = () => {
    const p = document
      .querySelector('.mdt-sheet')
      ?.shadowRoot?.querySelector('.md-page');
    if (!p) return 'no page';
    // Mermaid stamps the time into its diagrams' ids: leave them out
    const html = p.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>');
    return `tables=${p.querySelectorAll('table').length} links=${p.querySelectorAll('a').length} len=${html.length}`;
  };
  // The preview changes (up to 10 s: the first diagrams take a while), then
  // settles: the same for 1.2 s
  const settled = async (before) => {
    for (let t = 0; t < 33 && sig() === before; t++) await s(300);
    let last = sig();
    let same = 0;
    for (let t = 0; t < 50 && same < 4; t++) {
      await s(300);
      const now = sig();
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return last;
  };
  if (!sel()) return 'no presets';
  const seen = [];
  for (const v of ['commonmark', 'zero', 'commonmark', 'zero']) {
    const el = sel();
    const before = sig();
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    seen.push(await settled(before));
  }
  return seen;
});
check(
  Array.isArray(presetRuns) &&
    presetRuns[0] === presetRuns[2] &&
    presetRuns[1] === presetRuns[3] &&
    presetRuns[0] !== presetRuns[1],
  'Markdown to PDF follows its presets back and forth',
  JSON.stringify(presetRuns).slice(0, 200)
);

// (Markdown to PDF has its own tab: back to the document)
await page.evaluate(() =>
  [...document.querySelectorAll('#tabs .tab')]
    .find((t) => /rich\.pdf/.test(t.textContent))
    ?.click()
);
await sleep(1500);
// A tool's own verdict: plain message, no Report
check(await openTool('Extract PDF tables'), 'Extract PDF tables opens');
await run(180000);
const verdict = await page.evaluate(() =>
  [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())
);
check(
  verdict.some((t) => /No tables were detected/.test(t)) &&
    !verdict.some((t) => /Report/.test(t)),
  '"No tables" is a plain message',
  verdict.join(' / ').slice(0, 120)
);

// PyMuPDF: the second run doesn't start it again
check(await openTool('PDF to text'), 'PDF to text opens');
await sleep(6000);
const first = await run(180000);
await sleep(6000);
const second = await run(180000);
check(
  second > 0 && second < 5000,
  "PDF to text's second run is quick",
  `${first} ms, then ${second} ms`
);

await app.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
