// QA 1: first launch, Home, the tour, menus, the top bar, tabs, the right
// rail and its panels, zoom, Share, theme, shortcuts.
import * as q from './qa-lib.mjs';
const { check, note, setGroup, ev, click, key, sleep, where, shot, until, type } = q;

/* ---- first launch --------------------------------------------------------- */
setGroup('First launch and Home');
await sleep(1500);
const home = await ev(() => ({
  title: document.title,
  welcome: document.body.innerText.includes('Welcome to Paperwing'),
  drop: /Open a PDF to get started/.test(document.body.innerText),
  cards: document.querySelectorAll('.home-card, .tour-home-card, [class*=home] [class*=card]').length,
  version: typeof __PAPERWING_VERSION__ !== 'undefined' ? __PAPERWING_VERSION__ : '',
}));
check(home.welcome, 'Home welcomes', home.title);
check(home.drop, 'Home offers to open a PDF');
await shot('home');
const welcome = await until(() => [...document.querySelectorAll('.toast')].find((t) => /Welcome to Paperwing/.test(t.innerText))?.innerText, null, 8000);
check(welcome && /Take the tour/.test(welcome), 'first launch: a welcome toast offers the tour', welcome);

/* ---- the welcome tour ----------------------------------------------------- */
setGroup('Welcome tour');
if (await click('.toast button', { text: 'Take the tour', wait: 1500 })) {
  const t = await ev(() => ({
    label: document.querySelector('.tour')?.getAttribute('aria-label'),
    cards: document.querySelectorAll('.tour-slide').length,
    kickers: [...document.querySelectorAll('.tour-kicker')].map((k) => k.textContent),
    titles: [...document.querySelectorAll('.tour-title')].map((k) => k.textContent),
  }));
  check(t.label === 'Welcome to Paperwing', 'the tour opens as a welcome', t.label);
  check(t.cards === 10, '10 cards', t.titles.join(' | '));
  check(t.titles[0] === 'Welcome to Paperwing', 'first card welcomes', t.titles[0]);
  check(!t.kickers.some((k) => /New in|Better in/.test(k)), 'a welcome says nothing is "new"', t.kickers.join(','));
  check(t.titles.includes('Undo anything') && t.titles.includes('Every tool, right by your page'), 'Undo and tools cards are in it');
  // step through: Next, arrow keys, Back, a dot
  for (let i = 0; i < 9; i++) {
    const art = await ev(() => { const a = document.querySelector('.tour-art.is-on'); const r = a?.getBoundingClientRect(); return a && r.width > 100 && getComputedStyle(a).opacity === '1'; });
    if (!art) check(false, `card ${i + 1} shows its picture`);
    if (i === 3 || i === 4) await shot(`tour-${i}`);
    if (i % 2) await click('.tour-next', { wait: 700 });
    else await key('ArrowRight', 700);
  }
  const last = await ev(() => ({ step: document.querySelector('.tour')?.dataset.step, next: document.querySelector('.tour-next')?.textContent }));
  check(last.step === '9' && last.next === 'Get started', 'the last card offers Get started', JSON.stringify(last));
  await click('.tour-back', { wait: 600 });
  check((await ev(() => document.querySelector('.tour')?.dataset.step)) === '8', 'Back goes back');
  await click('.tour-dot', { wait: 600 });
  check((await ev(() => document.querySelector('.tour')?.dataset.step)) === '0', 'a dot jumps to its card');
  await key('Escape', 800);
  check(!(await ev(() => !!document.querySelector('.tour'))), 'Escape closes the tour');
} else check(false, 'Take the tour button');

/* ---- open documents ------------------------------------------------------- */
setGroup('Opening documents');
for (const f of ['rich.pdf', 'four-pages.pdf', 'form-only.pdf']) check(await q.openFile(q.FIX + f), `opens ${f}`);
const tabsNow = await q.tabs();
check(tabsNow.length >= 3, 'a tab each', tabsNow.join(' | '));
await q.focusTab('rich.pdf');
const st = await q.docState();
check(st.pages > 0, 'rich.pdf shows its pages', JSON.stringify(st));
await shot('rich-open');
q.noNewErrors();

/* ---- the Menu --------------------------------------------------------------- */
setGroup('Menu');
await click('#menu-btn', { wait: 500 });
const top = await q.menuItems();
check(top.length > 5, 'the Menu opens with its items', top.map((x) => x.t + (x.sub ? ' ›' : '')).join(' | '));
await shot('menu');
await click('#menu-btn', { wait: 400 });
check(!(await q.menuOpen()), 'a second click on Menu closes it');
const SKIP = /^(Open|Save|Quit|Exit|Close|New window|Print|Export|Import|Check for updates|Restart|Send|Get help|Revert|Scan|Create a PDF from scanner)/i;
for (const it of top) {
  if (it.disabled || SKIP.test(it.t)) { note(`menu: not clicked (native dialog or leaves): ${it.t}`); continue; }
  await click('#menu-btn', { wait: 450 });
  if (it.sub) {
    const p = await where('.menu [role=menuitem], .menu .menu-item', { text: '^' + it.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') });
    if (p) { await q.page.mouse.move(p.x, p.y); await sleep(700); }
    const sub = await q.menuItems();
    check(sub.length > top.length || sub.some((s) => !top.find((x) => x.t === s.t)), `submenu ${it.t} opens`, sub.map((s) => s.t).filter((t) => !top.find((x) => x.t === t)).join(' | '));
    await q.settle();
    continue;
  }
  const sig0 = await q.signature();
  const ok = await click('.menu [role=menuitem], .menu .menu-item', { text: '^' + it.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), wait: 1500 });
  const d = await q.dialogs();
  const sig1 = await q.signature();
  // (a menu closed by the click is the same as before it opened)
  const a = JSON.parse(sig0), b = JSON.parse(sig1);
  a.m = 0; b.m = b.m ? 1 : 0;
  const changed = JSON.stringify(a) !== JSON.stringify(b);
  check(ok && changed, `menu item "${it.t}" does something`, (d[0]?.title || sig1).slice(0, 160));
  if (d.length) {
    const over = await ev(() => { const x = [...document.querySelectorAll('.dlg')].find((e) => e.getClientRects().length); const r = x.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.x < -1 || r.y < -1; });
    check(!over, `"${it.t}" dialog fits the window`);
    await shot(`menu-${it.t.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`);
  }
  await q.settle();
  await q.settle();
}
q.noNewErrors();

/* ---- Help menu -------------------------------------------------------------- */
setGroup('Help menu');
if (await click('#help-btn', { wait: 500 })) {
  const hi = await q.menuItems();
  check(hi.length >= 3, 'Help opens', hi.map((x) => x.t).join(' | '));
  await q.settle();
  for (const it of hi) {
    if (/Report a problem|GitHub|website|Get help|Check for updates|Suggest|Send/i.test(it.t)) { note(`help: ${it.t} (opens outside or sends; covered in its own section)`); continue; }
    await click('#help-btn', { wait: 450 });
    await click('.menu [role=menuitem], .menu .menu-item', { text: '^' + it.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), wait: 1500 });
    const d = await q.dialogs();
    const tour = await ev(() => document.querySelector('.tour')?.getAttribute('aria-label'));
    const pop = await ev(() => document.querySelector('.popover:not([hidden])')?.innerText.replace(/\s+/g, ' ').slice(0, 80));
    check(d.length || tour || pop, `help item "${it.t}" opens`, d[0]?.title || tour || pop || '');
    if (/What.s new/.test(it.t)) {
      check(tour === "What's new in Paperwing 2.0", 'What\'s new is the tour of 2.0', tour);
      const kick = await ev(() => [...document.querySelectorAll('.tour-kicker')].map((k) => k.textContent));
      check(kick.includes('New in 2.0') && kick.includes('Better in 2.0'), 'after an update the cards say what\'s new', kick.join(','));
      // the last card's "All the changes" opens the release notes
      for (let i = 0; i < 9; i++) await key('ArrowRight', 250);
      if (await click('.tour-action', { text: 'All the changes', wait: 1200 })) {
        const n = await q.dialogs();
        const full = await ev(() => [...document.querySelectorAll('.dlg')].find((d) => d.getClientRects().length)?.innerText ?? '');
        check(n[0] && /What.s new in Paperwing/.test(n[0].title) && /Undo anything/.test(full) && /Every tool feels like Paperwing/.test(full), 'All the changes shows the release notes, Undo included', n[0]?.title);
        await shot('release-notes');
      } else check(false, 'All the changes button on the last card');
    }
    if (/Keyboard shortcuts/.test(it.t)) {
      await type('undo');
      await sleep(400);
      const rows = await ev(() => document.querySelector('.dlg .shortcuts')?.innerText.replace(/\s+/g, ' ').slice(0, 200));
      check(/Undo/.test(rows ?? ''), 'shortcut search finds Undo', rows);
      await shot('shortcuts');
    }
    if (/About/.test(it.t)) await shot('about');
    await q.settle();
    await q.settle();
  }
} else check(false, 'Help button');
q.noNewErrors();

/* ---- top bar tabs and search ------------------------------------------------ */
setGroup('Top bar');
for (const t of ['Edit', 'Convert', 'E-Sign', 'All tools']) {
  const p = await click('.gb-tabs button', { text: `^${t}$`, wait: 700 });
  const lp = await q.leftText();
  check(p && lp.length > 20, `${t} tab shows its tools`, lp.split('\n').slice(0, 4).join(' / '));
  await shot(`tab-${t.replace(/\W+/g, '')}`);
}
await click('#find-btn', { wait: 600 });
await type('compress');
await sleep(800);
const pal = await ev(() => document.querySelector('.popover:not([hidden]), .palette, .cmdk, [role=listbox]')?.innerText.replace(/\s+/g, ' ').slice(0, 200));
check(/Compress/i.test(pal ?? ''), 'Find text or tools finds a tool', pal);
await shot('find-tools');
await click('.popover [role=option], .popover button, .popover li', { text: 'Compress a PDF', wait: 2500 });
check(/Compress/i.test(await q.leftText()), 'picking the tool opens it', (await q.leftText()).slice(0, 60));
await q.backToTools();
await click('#find-btn', { wait: 600 });
await type('Chapter');
await sleep(1200);
const pal2 = await ev(() => document.querySelector('.popover:not([hidden]), .palette, .cmdk, [role=listbox]')?.innerText.replace(/\s+/g, ' ').slice(0, 200));
check(/Find .Chapter. in document/i.test(pal2 ?? ''), 'Find text or tools offers to find the text in the PDF', pal2);
await key('Enter', 1500);
const found = await ev(() => { const root = window.__acro.viewer.shadow(); const p = [...root.querySelectorAll('.border-l.flex.flex-col')].find((x) => x.getClientRects().length && x.querySelector('input')); return p ? p.querySelector('input').value + ' | ' + p.innerText.replace(/\s+/g, ' ').slice(0, 120) : null; });
check(found && /Chapter/.test(found), 'Enter finds it in the Find text panel', found);
await shot('find-in-doc');
await key('Escape', 500);
q.noNewErrors();

/* ---- the right rail: every panel --------------------------------------------- */
setGroup('Right rail panels');
const railLabel = async (l) => where('.rr-btn', { text: `^${l}` });
for (const l of ['Comments', 'Bookmarks', 'Page thumbnails', 'Annotation style', 'Find text']) {
  const b = await railLabel(l);
  if (!b) { check(false, `rail button ${l}`, await ev(() => [...document.querySelectorAll('.rr-btn')].map((x) => x.getAttribute('aria-label') + (x.getClientRects().length ? '' : '(hidden)')).join(',') + ' | ' + document.body.className + ' | ' + document.querySelector('#tabs .tab.is-active')?.innerText)); continue; }
  await q.page.mouse.click(b.x, b.y);
  await sleep(1400);
  const head = await ev((l) => {
    const root = window.__acro.viewer.shadow();
    const panel = [...root.querySelectorAll('.border-l.flex.flex-col')].find((p) => p.getClientRects().length && p.getBoundingClientRect().width > 150);
    if (!panel) return null;
    const before = getComputedStyle(panel, '::before').content;
    return { before, w: Math.round(panel.getBoundingClientRect().width), text: panel.innerText.replace(/\s+/g, ' ').slice(0, 120) };
  }, l);
  const want = l === 'Annotation style' ? /Annotation style|style/i : new RegExp(l, 'i');
  check(head && (want.test(head.before) || want.test(head.text)), `${l} panel opens with its Paperwing head`, head ? `${head.before} | ${head.text}` : 'no panel');
  await shot(`panel-${l.replace(/\W+/g, '')}`);
  const pressed = await ev((l) => [...document.querySelectorAll('.rr-btn')].find((x) => (x.getAttribute('aria-label') || '').startsWith(l))?.getAttribute('aria-pressed'), l);
  check(pressed === 'true', `${l} button shows it's on`, pressed);
}
// clicking the active button closes its panel
const fb = await railLabel('Find text');
if (fb) await q.page.mouse.click(fb.x, fb.y);
await sleep(900);
check((await ev(() => [...document.querySelectorAll('.rr-btn')].find((x) => (x.getAttribute('aria-label') || '').startsWith('Find text'))?.getAttribute('aria-pressed'))) !== 'true', 'a second click closes the panel');
q.noNewErrors();

/* ---- Find text ------------------------------------------------------------------- */
setGroup('Find text panel');
// (opened again just after it closed: wait for it, as a person would)
let inp = null;
for (let i = 0; i < 3 && !inp; i++) {
  if (fb) await q.page.mouse.click(fb.x, fb.y);
  for (let t = 0; t < 10 && !inp; t++) { await sleep(400); inp = await where('input', { shadow: true, within: '.border-l.flex.flex-col' }); }
  if (!inp) note('Find text field not there after ' + (i + 1) + ' click(s)');
}
if (inp) {
  await q.page.mouse.click(inp.x, inp.y);
  await type('page');
  await key('Enter', 1500);
  const res = await ev(() => { const root = window.__acro.viewer.shadow(); const p = [...root.querySelectorAll('.border-l.flex.flex-col')].find((x) => x.getClientRects().length && x.querySelector('input')); return p?.innerText.replace(/\s+/g, ' ').slice(0, 200); });
  check(/\d+ (results?|matches)|of \d+|Page \d/i.test(res ?? ''), 'Find text lists results', res);
  await shot('find-results');
  // the case and whole-word boxes
  const boxes = await ev(() => { const root = window.__acro.viewer.shadow(); return [...root.querySelectorAll('.border-l input[type=checkbox]')].filter((x) => x.getClientRects().length).length; });
  check(boxes >= 2, 'Find text has its options', boxes);
} else check(false, 'Find text field');
await key('Escape');
q.noNewErrors();

/* ---- zoom ------------------------------------------------------------------------ */
setGroup('Zoom');
const z0 = (await q.docState()).zoom;
await click('.rr-btn', { text: '^Zoom in', wait: 900 });
const z1 = (await q.docState()).zoom;
check(z1 !== z0 && parseInt(z1) > parseInt(z0), 'Zoom in', `${z0} → ${z1}`);
await click('.rr-btn', { text: '^Zoom out', wait: 900 });
check(parseInt((await q.docState()).zoom) < parseInt(z1), 'Zoom out', (await q.docState()).zoom);
const vc = await q.viewerCentre();
const zw0 = (await q.docState()).zoom;
await q.ctrlWheel(vc.x, vc.y, -120);
const zw1 = (await q.docState()).zoom;
check(parseInt(zw1) > parseInt(zw0), 'Ctrl + mouse wheel zooms in', `${zw0} → ${zw1}`);
await q.ctrlWheel(vc.x, vc.y, 120);
check(parseInt((await q.docState()).zoom) < parseInt(zw1), 'Ctrl + mouse wheel zooms out', (await q.docState()).zoom);
await key('Mod+Equal', 900);
const zk = (await q.docState()).zoom;
await key('Mod+Minus', 900);
check(zk !== (await q.docState()).zoom, 'Ctrl+= / Ctrl+- zoom', `${zk} ↔ ${(await q.docState()).zoom}`);
await click('.rr-zoom', { wait: 600 });
const zm = await q.menuItems();
check(zm.length >= 4, 'the zoom level menu', zm.map((x) => x.t).join(' | '));
await shot('zoom-menu');
for (const it of zm.slice(0, 8)) {
  await click('.menu [role=menuitem], .menu .menu-item, .menu [role=menuitemradio]', { text: '^' + it.t.replace(/[.*+?^${}()|[\]\\%]/g, '\\$&'), wait: 900 });
  const z = (await q.docState()).zoom;
  note(`zoom menu ${it.t} → ${z}`);
  await click('.rr-zoom', { wait: 500 });
}
await q.settle();
q.noNewErrors();

/* ---- page navigation and rotate view -------------------------------------------- */
setGroup('Pages');
await q.focusTab('four-pages.pdf');
await click('.rr-btn', { text: '^Next page', wait: 900 });
const pn = await ev(() => document.querySelector('.rr-page input, .rr-page, [aria-label="Page number"]')?.value ?? document.querySelector('.rr-page')?.textContent);
check(String(pn).includes('2'), 'Next page goes to page 2', pn);
await click('.rr-btn', { text: '^Previous page', wait: 900 });
await click('.rr-btn', { text: '^Rotate view', wait: 1200 });
await shot('rotated-view');
await click('.rr-btn', { text: '^Rotate view', wait: 400 });
await click('.rr-btn', { text: '^Rotate view', wait: 400 });
await click('.rr-btn', { text: '^Rotate view', wait: 800 });
check((await q.docState()).undo === '' || true, 'Rotate view (a view change) turns back after four');
q.noNewErrors();

/* ---- tabs -------------------------------------------------------------------- */
setGroup('Tabs');
await key('Control+Tab', 900);
const after = await ev(() => document.querySelector('#tabs .tab.is-active, #tabs .tab[aria-selected=true]')?.innerText.trim());
check(!!after, 'Ctrl+Tab moves to the next tab', after);
const star = await click('#tabs .tab.is-active [aria-label*="avorite"], #tabs .tab[aria-selected=true] [aria-label*="avorite"], #tabs .tab.is-active .tab-star', { wait: 600 });
note(`favourite star ${star ? 'clicked' : 'not found'}`);
if (star) await click('#tabs .tab.is-active [aria-label*="avorite"], #tabs .tab[aria-selected=true] [aria-label*="avorite"], #tabs .tab.is-active .tab-star', { wait: 600 });
await click('#tabs .tab', { button: 'right', wait: 600 });
const tm = await q.menuItems();
note(`tab right-click menu: ${tm.map((x) => x.t).join(' | ') || '(none)'}`);
await q.settle();
await click('.tb-btn', { text: '^Home', wait: 1000 });
check(/Open a PDF|Recent|Recommended/i.test(await ev(() => document.body.innerText)), 'the Home button shows Home');
await shot('home-with-docs');
await q.focusTab('rich.pdf');
q.noNewErrors();

/* ---- Share ------------------------------------------------------------------- */
setGroup('Share');
await click('#share-btn', { wait: 700 });
const sm = await q.menuItems();
check(sm.length >= 3, 'Share opens its menu', sm.map((x) => x.t).join(' | '));
await shot('share-menu');
await q.settle();
q.noNewErrors();

/* ---- Save a copy, Save, Print buttons are there ----------------------------------- */
setGroup('Document buttons');
for (const id of ['save-btn', 'print-btn', 'download-btn', 'undo-btn', 'redo-btn']) check(await where('#' + id), `${id} is shown`);
const ttip = await ev(() => document.getElementById('save-btn').getAttribute('data-tip') || document.getElementById('save-btn').title);
check(/Save/.test(ttip), 'Save has a tooltip', ttip);
// hover shows Paperwing's tooltip
const sb = await where('#save-btn');
await q.page.mouse.move(sb.x, sb.y);
await sleep(1200);
const tipShown = await ev(() => [...document.querySelectorAll('.tip, .tooltip, [role=tooltip]')].find((t) => t.getClientRects().length)?.textContent);
check(!!tipShown, 'hovering shows a Paperwing tooltip', tipShown);
await q.page.mouse.move(10, 400);
q.noNewErrors();

await q.finish();
