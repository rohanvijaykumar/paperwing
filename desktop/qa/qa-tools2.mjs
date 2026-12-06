// Section 3b: the tools that need something typed or a particular document,
// given it; zoom in Organize's page grid; Use a certificate's bar giving way
// to another tool
import * as q from './qa-lib.mjs';
const { check, note, setGroup, sleep, ev, where, click, key, FIX } = q;

await sleep(1500);
await q.settle();
const DOC = 'four-pages.pdf';
await q.openFile(FIX + DOC);
await q.settle();

const fill = async (labelRe, text) => {
  const p = await ev((re) => {
    const r = new RegExp(re, 'i');
    const inputs = [...document.querySelectorAll('#left-panel input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=range]), #left-panel textarea')].filter((i) => i.getClientRects().length);
    const lab = (i) => (i.labels?.[0]?.textContent || i.getAttribute('aria-label') || i.placeholder || i.closest('label, .tp-field, .tp-row')?.textContent || '');
    const i = inputs.find((x) => r.test(lab(x)));
    if (!i) return null;
    const b = i.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, labelRe);
  if (!p) return false;
  await q.page.mouse.click(p.x, p.y);
  await key('Mod+a', 100);
  await q.type(text);
  await sleep(400);
  return true;
};
const state = () => q.docState();
const tabCount = () => ev(() => document.querySelectorAll('#tabs .tab').length);
const msgs = () => ev(() => [...document.querySelectorAll('.toast, .dlg')].filter((t) => t.getClientRects().length).map((t) => t.innerText.replace(/\s+/g, ' ').trim().slice(0, 160)));
async function closeExtra() {
  const names = await ev((d) => [...document.querySelectorAll('#tabs .tab')].map((t) => t.innerText.trim()).filter((t) => t && !t.includes(d)), DOC);
  for (const n of names) await q.closeTabs(n.split('\n')[0]);
  await q.focusTab(DOC);
}
async function runAndSee(label, expect) {
  const b = await state();
  const t0 = await tabCount();
  const r = await q.runTool();
  const a = await state();
  const t1 = await tabCount();
  const m = await msgs();
  const out = `${r.state}; pages ${b.pages}→${a.pages}; undo "${a.undo}"; tabs ${t0}→${t1}; says: ${m.join(' / ')}`;
  check(expect({ b, a, t0, t1, m, r }), `${label}: runs and does it`, out);
  await q.shot('t2-' + label.replace(/\W+/g, '-'));
  return { b, a, t0, t1 };
}
async function undoBack(label, b) {
  await q.focusTab(DOC);
  await q.backToTools();
  await click('#viewer-host', { wait: 200 });
  await key('Mod+z', 2500);
  const u = await state();
  check(u.pages === b.pages && u.undo === b.undo, `${label}: Ctrl+Z takes it back`, `${u.pages}p "${u.undo}"`);
}

setGroup('Pages typed in');
for (const [tool, field, value, expect] of [
  ['Extract pages', 'page', '2-3', (x) => x.t1 > x.t0 || x.a.pages === 2 || x.m.some((m) => /Saved .*.zip/.test(m))],
  ['Delete pages', 'page|delete', '2', (x) => x.a.pages === x.b.pages - 1],
  ['Split PDF', 'page|range', '1-2, 3-4', (x) => x.t1 > x.t0 || x.m.length > 0],
]) {
  await q.settle();
  await q.focusTab(DOC);
  check(await q.openTool(tool), `${tool}: opens`);
  const typed = await fill(field, value);
  check(typed, `${tool}: pages typed in`);
  const run = await where('#left-panel .tp-run');
  check(run && !run.disabled, `${tool}: its button is ready once pages are given`);
  if (!run || run.disabled) continue;
  const r = await runAndSee(tool, expect);
  if (r.a.pages !== r.b.pages && r.t1 === r.t0) await undoBack(tool, r.b);
  await closeExtra();
  q.noNewErrors(tool);
}

setGroup('A page past the end');
{
  await q.settle(); await q.focusTab(DOC);
  await q.openTool('Delete pages');
  await fill('page|delete', '2-32');
  const run = await where('#left-panel .tp-run');
  const said = await ev(() => document.querySelector('#left-panel .tp-blocked:not([hidden])')?.textContent ?? '');
  check(run?.disabled && /past the end/.test(said), 'Delete pages with 2-32 in four pages: says so, button off', said);
  await q.shot('t2-past-end');
  await fill('page|delete', '');
}

setGroup('Passwords');
{
  await q.settle();
  check(await q.openTool('Protect a PDF'), 'Protect a PDF: opens');
  check(await fill('open|user|^password', 'qa-Pass-1234'), 'a password typed in');
  const run = await where('#left-panel .tp-run');
  check(run && !run.disabled, 'Protect: ready once a password is given');
  if (run && !run.disabled) {
    const r = await runAndSee('Protect a PDF', (x) => x.t1 > x.t0 || x.m.some((s) => /protect|password|saved/i.test(s)) || x.a.undo !== x.b.undo);
    note(`saved files: ${q.downloads().join(', ')}`);
    await closeExtra();
  }
  q.noNewErrors('Protect');
}

setGroup('Documents with what the tool needs');
{
  // Table of contents: a document with bookmarks
  await q.openFile(FIX + 'rich.pdf'); await q.settle();
  check(await q.openTool('Table of contents'), 'Table of contents: opens on rich.pdf (it has bookmarks)');
  const run = await where('#left-panel .tp-run');
  check(run && !run.disabled, 'Table of contents: ready', await q.leftText());
  if (run && !run.disabled) {
    const r = await runAndSee('Table of contents', (x) => x.a.pages === x.b.pages + 1 || x.t1 > x.t0 || x.a.undo !== x.b.undo);
  }
  await q.closeTabs('rich.pdf');
  // Remove blank pages: a document with blank pages
  await q.openFile(FIX + 'blanks.pdf'); await q.settle();
  check(await q.openTool('Remove blank pages'), 'Remove blank pages: opens on blanks.pdf');
  const find = await where('#left-panel button', { text: '^Find blank pages' });
  if (find) { await q.page.mouse.click(find.x, find.y); await sleep(4000); }
  note(await q.leftText());
  const run2 = await where('#left-panel .tp-run');
  check(run2 && !run2.disabled, 'Remove blank pages: finds them, then can remove them', (await q.leftText()).slice(0, 300));
  if (run2 && !run2.disabled) await runAndSee('Remove blank pages', (x) => x.a.pages < x.b.pages || x.t1 > x.t0);
  await q.closeTabs('blanks.pdf');
  await q.focusTab(DOC);
  q.noNewErrors();
}

setGroup('Zoom in the page grid');
for (const tool of ['Organize pages', 'Duplicate & organize']) {
  await q.settle(); await q.focusTab(DOC);
  check(await q.openTool(tool), `${tool}: opens`);
  await sleep(1500);
  const cell = () => ev(() => { const c = [...document.querySelectorAll('.og-list > *')].find((x) => x.getClientRects().length); return c ? Math.round(c.getBoundingClientRect().width) : 0; });
  const grid = await where('.og-scroll');
  if (!check(!!grid, `${tool}: shows the page grid`)) continue;
  const w0 = await cell();
  await q.ctrlWheel(grid.x, grid.y, -120);
  const w1 = await cell();
  check(w1 > w0, `${tool}: Ctrl + wheel up makes the thumbnails larger`, `${w0} → ${w1}px`);
  await q.ctrlWheel(grid.x, grid.y, 120);
  const w2 = await cell();
  check(w2 < w1, `${tool}: Ctrl + wheel down makes them smaller`, `${w1} → ${w2}px`);
  const zi = await where('.og-head [aria-label="Larger thumbnails"]');
  if (zi) { await q.page.mouse.click(zi.x, zi.y); await sleep(500); check((await cell()) > w2, `${tool}: the Larger thumbnails button too`); }
  const zo = await where('.og-head [aria-label="Smaller thumbnails"]');
  if (zo) { await q.page.mouse.click(zo.x, zo.y); await sleep(500); }
  await q.shot('t2-grid-' + tool.replace(/\W+/g, '-'));
  await q.backToTools();
  q.noNewErrors(tool);
}

setGroup("Use a certificate's bar");
{
  await q.settle(); await q.focusTab(DOC);
  await q.openTool('Use a certificate');
  await sleep(800);
  const bar = () => ev(() => [...document.querySelectorAll('#cert-bar')].some((b) => b.getClientRects().length));
  check(await bar(), 'Use a certificate shows its bar over the document');
  await click('#cert-bar button', { text: '^Validate signatures', wait: 1500 });
  check(await bar(), 'its own Validate signatures keeps the bar');
  await q.openTool('Duplicate & organize');
  await sleep(1000);
  check(!(await bar()), 'another tool (Duplicate & organize) takes its place: the bar goes');
  await q.shot('t2-cert-bar-gone');
  await q.backToTools();
  q.noNewErrors();
}
await q.finish();
