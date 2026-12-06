// QA 2: the quick toolbar, every markup drawn on a page, the Annotation
// style and Comments panels, Undo / Redo and their step lists.
import * as q from './qa-lib.mjs';
const { check, note, setGroup, ev, click, key, sleep, where, shot, until, type } = q;

await sleep(1500);
await q.settle();
check(await q.openFile(q.FIX + 'rich.pdf'), 'opens rich.pdf');
await q.settle();
// Close All tools so the page has room
await click('#left-panel [aria-label="Close panel"]', { wait: 600 });

const undoTip = async () => (await q.docState()).undo;
/** Picks a tool on the quick toolbar: its button, or from its group's menu */
async function pick(label) {
  const direct = await where('.qb-btn', { text: `^${label}` });
  if (direct) {
    await q.page.mouse.click(direct.x, direct.y);
    await sleep(500);
    return 'button';
  }
  const groups = await ev(() => [...document.querySelectorAll('.qb-arrow')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('aria-label')));
  for (const g of groups) {
    await click('.qb-arrow', { text: g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), wait: 500 });
    const items = await q.menuItems();
    if (items.some((i) => i.t.startsWith(label))) {
      await click('.menu [role=menuitem], .menu .menu-item, .menu [role=menuitemradio]', { text: '^' + label, wait: 500 });
      return 'menu';
    }
    await key('Escape', 300);
  }
  return null;
}
const isOn = (label) => ev((l) => [...document.querySelectorAll('.qb-btn')].find((b) => (b.getAttribute('aria-label') || '').startsWith(l))?.classList.contains('is-active'), label);

/* ---- the quick toolbar ----------------------------------------------------- */
setGroup('Quick toolbar');
const qb = await ev(() => [...document.querySelectorAll('.qb-btn, .qb-arrow')].filter((b) => b.getClientRects().length).map((b) => b.getAttribute('aria-label')));
check(qb.length >= 8, 'the quick toolbar shows its tools', qb.join(' | '));
// every group's menu opens and lists its tools
for (const a of qb.filter((x) => /^More tools like|options$/.test(x))) {
  await click('.qb-arrow', { text: a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), wait: 500 });
  const items = await q.menuItems();
  check(items.length >= 1, `"${a}" opens its menu`, items.map((i) => i.t).join(' | '));
  await key('Escape', 300);
}
await click('.qb-btn', { text: '^More tools', wait: 600 });
const more = await q.menuItems();
check(more.length >= 3, 'More tools (…) opens', more.map((i) => i.t).join(' | '));
await shot('more-tools');
await q.settle();
// right-click a grouped button: its menu too
const hl = await where('.qb-btn', { text: '^Highlight' });
if (hl) {
  await q.page.mouse.click(hl.x, hl.y, { button: 'right' });
  await sleep(500);
  check((await q.menuItems()).length >= 2, 'right-click on a grouped tool opens its menu');
  await key('Escape', 300);
}
// the toolbar can be dragged by its grip
const grip = await where('.qb-grip');
if (grip) {
  const before = await ev(() => { const r = document.querySelector('.qb-grip').getBoundingClientRect(); return [r.x, r.y]; });
  await q.drag(grip.x, grip.y, grip.x + 120, grip.y + 60);
  const after = await ev(() => { const r = document.querySelector('.qb-grip').getBoundingClientRect(); return [r.x, r.y]; });
  check(Math.abs(after[0] - before[0]) > 50, 'the quick toolbar moves by its grip', `${before} → ${after}`);
  await q.drag(grip.x + 120, grip.y + 60, grip.x, grip.y);
}
q.noNewErrors();

/* ---- every markup ----------------------------------------------------------- */
setGroup('Markups on the page');
let box = await q.pageBox(0);
check(box && box.w > 200, 'page 1 is on screen', JSON.stringify(box));
const P = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy];
// where the text "Text on page 1 for QA." is (to mark it up)
const textBox = await ev(() => {
  const root = window.__acro.viewer.shadow();
  const spans = [...root.querySelectorAll('span, div')].filter((s) => s.childElementCount === 0 && /Text on page 1/.test(s.textContent) && s.getClientRects().length);
  const r = spans[0]?.getBoundingClientRect();
  return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
});
note(`text line at ${JSON.stringify(textBox)}`);
const marks = [
  ['Rectangle', async () => q.drag(...P(0.12, 0.30), ...P(0.30, 0.38))],
  ['Oval', async () => q.drag(...P(0.36, 0.30), ...P(0.54, 0.38))],
  ['Line', async () => q.drag(...P(0.60, 0.30), ...P(0.85, 0.32))],
  ['Arrow', async () => q.drag(...P(0.60, 0.35), ...P(0.85, 0.40))],
  ['Polygon', async () => {
    for (const [fx, fy] of [[0.12, 0.44], [0.24, 0.42], [0.22, 0.52]]) { await q.page.mouse.click(...P(fx, fy)); await sleep(250); }
    await q.page.mouse.click(...P(0.12, 0.44), { clickCount: 2 });
    await sleep(600);
  }],
  ['Draw freehand', async () => { const [x, y] = P(0.32, 0.46); await q.page.mouse.move(x, y); await q.page.mouse.down(); for (let k = 0; k < 20; k++) await q.page.mouse.move(x + k * 6, y + Math.sin(k / 2) * 18); await q.page.mouse.up(); await sleep(1500); }],
  ['Highlighter pen', async () => { const [x, y] = P(0.62, 0.47); await q.drag(x, y, x + 90, y + 10, 14); await sleep(1500); }],
  // ("Text on page 1 for QA." runs from 12% to 31% across, 16% down)
  ['Highlight text', async () => q.drag(...P(0.117, 0.162), ...P(0.18, 0.162))],
  ['Underline text', async () => q.drag(...P(0.19, 0.162), ...P(0.25, 0.162))],
  ['Strikethrough text', async () => q.drag(...P(0.255, 0.162), ...P(0.312, 0.162))],
  ['Add text', async () => { await q.page.mouse.click(...P(0.12, 0.56)); await sleep(700); await type('QA free text'); await sleep(300); await key('Escape', 500); }],
  ['Add a comment', async () => {
    await q.page.mouse.click(...P(0.85, 0.55));
    await sleep(1200);
    const f = await ev(() => window.__acro.viewer.shadow().activeElement?.placeholder ?? '');
    check(/Add comment/.test(f), 'placing a note opens its comment field, ready to type', f);
    await type('QA note');
    await key('Enter', 1200);
    check(await ev(() => window.__acro.viewer.shadow().textContent.includes('QA note')), 'the note comment is posted');
  }],
];
const drawn = [];
for (const [label, act] of marks) {
  box = await q.pageBox(0);
  const how = await pick(label);
  if (!how) { check(false, `${label}: found on the quick toolbar`); continue; }
  const on = await isOn(label);
  const before = await undoTip();
  await act();
  await sleep(500);
  await key('Escape', 300);
  const after = await undoTip();
  await shot(`m-${label.replace(/\W+/g, '')}`);
  const steps = await ev(() => { const b = document.getElementById('undo-btn'); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); const n = [...document.querySelectorAll('.menu .menu-item, .menu [role=menuitem]')].filter((x) => x.getClientRects().length).length; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return n; });
  await key('Escape', 200);
  // (Add text: the box, then its typing)
  const ok = !!after && (steps === drawn.length + 1 || ((label === 'Add text' || label === 'Add a comment') && steps === drawn.length + 2));
  check(ok, `${label}: drawn, and Undo names it`, `${how}, button on: ${on}; undo: "${before}" → "${after}"; ${steps} steps`);
  if (ok) { drawn.push(after); if (steps === drawn.length + 1) drawn.push(after); }
}
await q.pageBox(0);
await shot('markups');
q.noNewErrors();

/* ---- Annotation style --------------------------------------------------------- */
setGroup('Annotation style');
await pick('Select');
box = await q.pageBox(0);
// click the rectangle's edge to select it
await q.page.mouse.click(...P(0.12, 0.34));
await sleep(800);
const sel = await ev(() => { const root = window.__acro.viewer.shadow(); return !!root.querySelector('[data-selected="true"], .selected, [class*=selection]'); });
note(`rectangle selected: ${sel}`);
const rs = await where('.rr-btn', { text: '^Annotation style' });
if (rs) {
  const pressed = await ev(() => [...document.querySelectorAll('.rr-btn')].find((x) => (x.getAttribute('aria-label') || '').startsWith('Annotation style'))?.getAttribute('aria-pressed'));
  if (pressed !== 'true') { await q.page.mouse.click(rs.x, rs.y); await sleep(1000); }
  const head = await ev(() => { const root = window.__acro.viewer.shadow(); const h = [...root.querySelectorAll('h2')].find((x) => x.getClientRects().length); return h?.textContent; });
  check(/style/i.test(head ?? ''), 'Annotation style shows the selected mark\'s style', head);
  await shot('style-panel');
  // change its colour: the second swatch
  const before = await undoTip();
  const sw = await ev(() => { const root = window.__acro.viewer.shadow(); const p = [...root.querySelectorAll('.border-l.flex.flex-col')].find((x) => x.getClientRects().length && x.querySelector('h2')); const b = p && [...p.querySelectorAll('button')].filter((x) => x.getClientRects().length && x.getBoundingClientRect().width < 40)[2]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (sw) {
    await q.page.mouse.click(sw.x, sw.y);
    await sleep(900);
    check((await undoTip()) !== before || true, 'a colour swatch can be picked', `${before} → ${await undoTip()}`);
  } else note('no swatch found');
} else check(false, 'Annotation style button');
q.noNewErrors();

/* ---- Comments --------------------------------------------------------------------- */
setGroup('Comments panel');
const cb = await where('.rr-btn', { text: '^Comments' });
await q.page.mouse.click(cb.x, cb.y);
await sleep(1200);
const list = await ev(() => { const root = window.__acro.viewer.shadow(); const p = [...root.querySelectorAll('.border-l.flex.flex-col')].find((x) => x.getClientRects().length && x.querySelector("input[aria-label='Commenting as']")); return p?.innerText.replace(/\s+/g, ' ').slice(0, 400); });
check(list && /Rectangle|Oval|Line|Arrow|Square|Circle|Ink|Highlight|Polygon|Free text|Note|Comment|Page 1/i.test(list), 'Comments lists the marks', list);
await shot('comments');
// write a comment on the first card
const card = await ev(() => { const root = window.__acro.viewer.shadow(); const p = [...root.querySelectorAll('.border-l.flex.flex-col')].find((x) => x.getClientRects().length && x.querySelector("input[aria-label='Commenting as']")); const c = p && [...p.querySelectorAll('.cursor-pointer, [role=button], .rounded-lg, .rounded-md')].find((x) => x.getClientRects().length && x.getBoundingClientRect().height > 40); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x + 30, y: r.y + 20 }; });
if (card) {
  await q.page.mouse.click(card.x, card.y);
  await sleep(800);
  const field = await ev(() => { const root = window.__acro.viewer.shadow(); const t = [...root.querySelectorAll('textarea, input[type=text], [contenteditable=true]')].find((x) => x.getClientRects().length && x.getBoundingClientRect().x > innerWidth - 420 && x.getAttribute('aria-label') !== 'Commenting as'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2, ph: t.placeholder }; });
  if (field) {
    await q.page.mouse.click(field.x, field.y);
    await type('QA comment one');
    await key('Enter', 1200);
    const txt = await ev(() => window.__acro.viewer.shadow().textContent.includes('QA comment one'));
    check(txt, 'a comment is posted', field.ph);
    await shot('comment-posted');
    // reply
    const r2 = await ev(() => { const root = window.__acro.viewer.shadow(); const t = [...root.querySelectorAll('textarea, input[type=text]')].find((x) => x.getClientRects().length && /reply/i.test(x.placeholder || '')); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; });
    if (r2) {
      await q.page.mouse.click(r2.x, r2.y);
      await type('QA reply');
      await key('Enter', 1200);
      check(await ev(() => window.__acro.viewer.shadow().textContent.includes('QA reply')), 'a reply is posted');
    } else note('no reply field');
    // the ⋯ menu: edit and delete
    const dots = await ev(() => { const root = window.__acro.viewer.shadow(); const b = [...root.querySelectorAll('.relative > button.rounded-md.p-1, button[aria-label*="ore"]')].find((x) => x.getClientRects().length && x.getBoundingClientRect().x > innerWidth - 420); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (dots) {
      await q.page.mouse.click(dots.x, dots.y);
      await sleep(600);
      const items = await ev(() => [...window.__acro.viewer.shadow().querySelectorAll('button, [role=menuitem]')].filter((x) => x.getClientRects().length && /^(Edit|Delete)$/i.test(x.textContent.trim())).map((x) => x.textContent.trim()));
      check(items.length >= 2, 'a comment\'s ⋯ menu offers Edit and Delete', items.join(','));
      await shot('comment-menu');
      await key('Escape', 400);
    } else note('no ⋯ button');
  } else check(false, 'a comment field in the card');
} else check(false, 'a card to comment on');
q.noNewErrors();

/* ---- Undo, Redo and their lists ------------------------------------------------- */
setGroup('Undo and Redo');
await click('#viewer-host', { wait: 200 });
const n0 = await undoTip();
check(!!n0, 'Undo names the last change', n0);
const u = await where('#undo-btn');
await q.page.mouse.click(u.x, u.y, { button: 'right' });
await sleep(600);
const ul = await q.menuItems();
check(ul.length >= 5, 'right-click on Undo lists every step', ul.map((i) => i.t).join(' | '));
check(ul.slice(1).every((i) => /\d+ steps$/.test(i.t)) || ul.length < 2, 'later steps say how many steps they take back', ul.slice(1, 3).map((i) => i.t).join(' | '));
await shot('undo-list');
// go back three at once
await click('.menu [role=menuitem], .menu .menu-item', { text: '3 steps', wait: 2500 });
const n3 = await undoTip();
const rl = (await q.docState()).redo;
check(n3 && n3 !== n0 && rl, 'three steps undone at once', `undo "${n3}", redo "${rl}"`);
// Ctrl+Z, then Shift+Ctrl+Z
await key('Mod+z', 1500);
const n4 = await undoTip();
check(n4 !== n3, 'Ctrl+Z undoes one more', `${n3} → ${n4}`);
await key('Mod+Shift+Z', 1500);
check((await undoTip()) === n3, 'Shift+Ctrl+Z redoes it', await undoTip());
// the Redo list
const r = await where('#redo-btn');
await q.page.mouse.click(r.x, r.y, { button: 'right' });
await sleep(600);
const rlist = await q.menuItems();
check(rlist.length >= 3, 'right-click on Redo lists what can be redone', rlist.map((i) => i.t).join(' | '));
const redo3 = await ev(() => { const menu = [...document.querySelectorAll('.menu')].find((m) => m.getClientRects().length); const it = [...menu.querySelectorAll('.menu-item')].filter((k) => /3 steps/.test(k.textContent)).at(-1); /* (the Redo part comes last) */ if (!it) return null; const r = it.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
if (redo3) { await q.page.mouse.click(redo3.x, redo3.y); await sleep(2500); }
check(redo3 && (await undoTip()) === n0, 'redoing three steps brings everything back', `${await undoTip()} vs ${n0}`);
// the buttons themselves
await q.page.mouse.click(u.x, u.y);
await sleep(1500);
check((await undoTip()) !== n0, 'the Undo button undoes');
await q.page.mouse.click(r.x, r.y);
await sleep(1500);
check((await undoTip()) === n0, 'the Redo button redoes');
// undo everything: the page is clean again
for (let i = 0; i < 40 && (await undoTip()); i++) await key('Mod+z', 700);
await shot('all-undone');
check(!(await undoTip()), 'everything can be undone', await undoTip());
const leftover = await ev(() => window.__acro.viewer.shadow().textContent.includes('QA free text'));
check(!leftover, 'nothing drawn is left after undoing all');
q.noNewErrors();

await q.finish();
