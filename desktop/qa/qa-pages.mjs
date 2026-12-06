// Section 4: pages, from the Page thumbnails panel: every action in a
// thumbnail's right-click menu, on one page and on several, dragging a page
// to a new place; each one undone with Ctrl+Z (and redone once).
import * as q from './qa-lib.mjs';
const { check, note, setGroup, sleep, ev, where, click, key, FIX } = q;

await sleep(1500);
await q.settle();
const DOC = 'four-pages.pdf';
await q.openFile(FIX + DOC);
await q.settle();

setGroup('Page thumbnails');
const thumbs = () => ev(() => {
  const r = window.__acro.viewer.shadow();
  const out = [];
  for (const n of r.querySelectorAll('div')) {
    if (n.style.position !== 'absolute' || !/^\d+$/.test(n.textContent.trim()) || !n.querySelector(':scope > div > img, :scope > div > canvas')) continue;
    const b = n.getBoundingClientRect();
    if (!b.width) continue;
    out.push({ n: +n.textContent.trim(), x: b.x + b.width / 2, y: b.y + b.height / 2 - 8, w: b.width, h: b.height, sel: /selected|is-active|ring/.test(n.innerHTML) });
  }
  return out.sort((a, b) => a.n - b.n);
});
let rb = await where('.rr-btn', { text: 'Page thumbnails' });
check(!!rb, 'the rail has Page thumbnails');
await q.page.mouse.click(rb.x, rb.y);
await sleep(1500);
let th = await thumbs();
check(th.length === 4, 'four thumbnails show', th.map((t) => t.n).join(','));
await q.shot('thumbs');

const state = () => q.docState();
const order = () => ev(async () => {
  // each page's first words, to tell the order
  const v = window.__acro.viewer;
  const r = v.shadow();
  return [...r.querySelectorAll('[data-page-index]')].map((p) => p.getAttribute('data-page-index')).join(',');
});
async function menuOn(n, extra = {}) {
  th = await thumbs();
  const t = th.find((x) => x.n === n);
  if (!t) return null;
  await q.page.mouse.click(t.x, t.y, { button: 'right', ...extra });
  await sleep(600);
  return q.menuItems();
}
async function pick(label) {
  return click('.menu .menu-item, .menu [role=menuitem]', { text: '^' + label.replace(/[.*+?()[\]]/g, '\\$&'), wait: 2500 });
}
async function undoRedo(label, before) {
  const mid = await state();
  await click('#viewer-host', { wait: 200 }).catch(() => {});
  await key('Mod+z', 2500);
  const back = await state();
  check(back.pages === before.pages && back.undo === before.undo, `${label}: Ctrl+Z takes it back`, `${back.pages}p "${back.undo}"`);
  await key('Mod+Shift+Z', 2500);
  const again = await state();
  check(again.pages === mid.pages && again.undo === mid.undo, `${label}: Shift+Ctrl+Z redoes it`, `${again.pages}p "${again.undo}" vs ${mid.pages}p "${mid.undo}"`);
  await key('Mod+z', 2500);
}

const items = await menuOn(2);
check(items && items.length >= 7, 'right-click on a thumbnail opens its menu', items?.map((i) => i.t).join(' | '));
await q.shot('thumb-menu');
await key('Escape', 300);

const single = [
  ['Rotate clockwise', (b, a) => a.undo !== b.undo],
  ['Rotate counterclockwise', (b, a) => a.undo !== b.undo],
  ['Insert blank page after', (b, a) => a.pages === b.pages + 1],
  ['Move up', (b, a) => a.undo !== b.undo],
  ['Move down', (b, a) => a.undo !== b.undo],
  ['Delete page', (b, a) => a.pages === b.pages - 1],
];
for (const [label, ok] of single) {
  const before = await state();
  await menuOn(2);
  const hit = await pick(label);
  if (!check(!!hit, `${label}: in the menu`)) { await key('Escape'); continue; }
  await sleep(1000);
  const after = await state();
  check(ok(before, after), `${label}: done`, `${before.pages}p → ${after.pages}p, undo "${after.undo}"`);
  await undoRedo(label, before);
  q.noNewErrors(label);
}

// Extract page: a new tab with that page
{
  const tabs0 = (await q.tabs()).length;
  await menuOn(3);
  await pick('Extract page');
  await sleep(2500);
  const tabs1 = await q.tabs();
  const pages = (await state()).pages;
  check(tabs1.length === tabs0 + 1 && pages === 1, 'Extract page: opens that page in a new tab', `${tabs1.length} tabs, ${pages} page(s)`);
  const extra = tabs1.filter((t) => !t.includes(DOC)).pop();
  if (extra) await q.closeTabs(extra.split('\n')[0]);
  await q.focusTab(DOC);
  rb = await where('.rr-btn', { text: 'Page thumbnails' });
  for (let i = 0; i < 3 && (await thumbs()).length < 4; i++) { await sleep(1500); if ((await thumbs()).length < 4 && rb) { await q.page.mouse.click(rb.x, rb.y); await sleep(1500); } }
}

note('tabs now: ' + JSON.stringify(await q.tabs()) + ' thumbs: ' + (await thumbs()).length + ' panel: ' + await ev(() => document.querySelector('.rr-btn[aria-label="Page thumbnails"]')?.className));
await q.shot('after-extract');
setGroup('Several pages');
th = await thumbs();
await q.page.mouse.click(th[0].x, th[0].y); await sleep(400);
await q.page.keyboard.down('Shift');
await q.page.mouse.click(th[2].x, th[2].y);
await q.page.keyboard.up('Shift');
await sleep(500);
const multi = await menuOn(2);
check(multi?.some((i) => /3/.test(i.t)), 'shift-click selects three; the menu speaks of 3 pages', multi?.map((i) => i.t).join(' | '));
await key('Escape', 300);
for (const [label, ok] of [['Rotate 3 pages clockwise', (b, a) => a.undo !== b.undo], ['Delete 3 pages', (b, a) => a.pages === b.pages - 3]]) {
  const before = await state();
  const its = await menuOn(2);
  const real = its?.find((i) => i.t.toLowerCase().startsWith(label.split(' ')[0].toLowerCase()) && /3/.test(i.t))?.t;
  if (!check(!!real, `${label}: in the menu`, its?.map((i) => i.t).join(' | '))) { await key('Escape'); continue; }
  await pick(real);
  await sleep(1200);
  const after = await state();
  check(ok(before, after), `${real}: done`, `${before.pages}p → ${after.pages}p, undo "${after.undo}"`);
  await undoRedo(real, before);
  // (the selection may be gone after undo: select again)
  th = await thumbs();
  await q.page.mouse.click(th[0].x, th[0].y); await sleep(300);
  await q.page.keyboard.down('Shift'); await q.page.mouse.click(th[2].x, th[2].y); await q.page.keyboard.up('Shift'); await sleep(400);
}
q.noNewErrors();

setGroup('Dragging a page');
th = await thumbs();
await q.page.mouse.click(th[3].x, th[3].y); await sleep(300);
{
  const before = await state();
  const a = th[0], b = th[2];
  await q.drag(a.x, a.y, b.x, b.y + b.h * 0.45, 20);
  await sleep(2000);
  const after = await state();
  check(after.undo !== before.undo && after.pages === before.pages, 'a thumbnail dragged lower moves the page', `undo "${after.undo}"`);
  await q.shot('thumb-dragged');
  await undoRedo('Moving a page by dragging', before);
  // Escape while dragging: nothing moves
  th = await thumbs();
  const b2 = await state();
  await q.page.mouse.move(th[0].x, th[0].y); await q.page.mouse.down();
  for (let k = 1; k <= 10; k++) await q.page.mouse.move(th[0].x, th[0].y + (th[2].y - th[0].y) * k / 10);
  await q.page.keyboard.press('Escape');
  await q.page.mouse.up();
  await sleep(1500);
  check((await state()).undo === b2.undo, 'Escape during a drag leaves the pages as they were');
}
q.noNewErrors();
await q.finish();
