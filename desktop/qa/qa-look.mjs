// Section 5: how it looks, in the light and the dark theme: the main
// surfaces, menus, panels, dialogs and a tool, each screenshotted for review
// (the theme chosen from Menu ▸ Appearance, as a person would)
import * as q from './qa-lib.mjs';
const { check, note, setGroup, sleep, ev, where, click, key, FIX } = q;

await sleep(1500);
await q.settle();
const shots = [];
const snap = async (name) => { await sleep(500); await q.shot(name); shots.push(name); };
const openMenu = async (sel) => { await click(sel, { wait: 700 }); };

for (const theme of (process.env.QA_THEMES || 'Light,Dark').split(',')) {
  setGroup(theme);
  await q.settle();
  await openMenu('#menu-btn');
  await click('.menu .menu-item', { text: '^Appearance', wait: 700 });
  const picked = await click('.menu .menu-item', { text: `^${theme}$`, wait: 1200 });
  check(!!picked, `Menu ▸ Appearance ▸ ${theme}`);
  const dark = await ev(() => matchMedia('(prefers-color-scheme: dark)').matches || document.documentElement.classList.contains('dark') || document.body.classList.contains('dark') || getComputedStyle(document.body).backgroundColor);
  note(`theme now: ${dark}`);
  const t = theme.toLowerCase();
  // Home
  await click('#home-btn', { wait: 900 });
  await snap(`${t}-home`);
  // A document
  await q.openFile(FIX + 'rich.pdf');
  await q.settle();
  await snap(`${t}-document`);
  // Menus
  await openMenu('#menu-btn'); await snap(`${t}-menu`); await key('Escape');
  await openMenu('#help-btn'); await snap(`${t}-help-menu`); await key('Escape');
  await openMenu('#share-btn'); await snap(`${t}-share-menu`); await key('Escape');
  await openMenu('#find-btn'); await q.type('page'); await sleep(500); await snap(`${t}-find-popover`); await key('Escape');
  const arrow = await where('.qb-arrow');
  if (arrow) { await q.page.mouse.click(arrow.x, arrow.y); await snap(`${t}-quick-tool-menu`); await key('Escape'); }
  // Rail panels
  for (const label of ['Comments', 'Bookmarks', 'Page thumbnails', 'Annotation style', 'Find text']) {
    const b = await where('.rr-btn', { text: label });
    if (!b) { note(`no rail button: ${label}`); continue; }
    await q.page.mouse.click(b.x, b.y); await sleep(900);
    await snap(`${t}-panel-${label.replace(/\W+/g, '-')}`);
    await q.page.mouse.click(b.x, b.y); await sleep(400);
  }
  // A markup selected, with its menu, then the undo list
  await click('.qb-btn', { text: '^Add text', wait: 500 });
  const box = await q.pageBox(0);
  await q.page.mouse.click(box.x + box.w * 0.15, box.y + box.h * 0.3); await sleep(600);
  await q.type('Look at me'); await key('Escape', 500);
  await snap(`${t}-text-box`);
  const u = await where('#undo-btn');
  await q.page.mouse.click(u.x, u.y, { button: 'right' }); await snap(`${t}-undo-list`); await key('Escape');
  await key('Mod+z', 800); await key('Mod+z', 800);
  // A tool, with a dropdown open
  await q.openTool('Compress a PDF');
  await snap(`${t}-tool-compress`);
  const sel = await where('#left-panel select');
  if (sel) { await q.page.mouse.click(sel.x, sel.y); await snap(`${t}-tool-dropdown-open`); await key('Escape'); }
  await q.openTool('Add watermark'); await snap(`${t}-tool-watermark`);
  await q.backToTools(); await snap(`${t}-all-tools`);
  // Dialogs
  await key('Mod+,', 1200); await snap(`${t}-preferences`); await q.settle();
  await openMenu('#help-btn'); await click('.menu .menu-item', { text: 'Keyboard shortcuts', wait: 1200 }); await snap(`${t}-shortcuts`); await q.settle();
  await openMenu('#help-btn'); await click('.menu .menu-item', { text: '^About', wait: 1500 }); await snap(`${t}-about`); await q.settle();
  await openMenu('#help-btn'); await click('.menu .menu-item', { text: 'Report a problem', wait: 1500 }); await snap(`${t}-report`); await q.settle();
  await openMenu('#help-btn'); await click('.menu .menu-item', { text: "What's new|tour", wait: 1500 });
  await snap(`${t}-tour-1`);
  for (let i = 0; i < 12; i++) {
    const n = await where('.tour-next');
    if (!n) break;
    await q.page.mouse.click(n.x, n.y); await sleep(900);
    const title = await ev(() => document.querySelector('.tour-slide.is-active h2, .tour h2')?.textContent ?? '');
    if (/Undo anything|Every tool/i.test(title)) await snap(`${t}-tour-${title.replace(/\W+/g, '-')}`);
  }
  await q.settle();
  // Read aloud's bar
  await openMenu('#menu-btn');
  const ra = await click('.menu .menu-item', { text: 'Read aloud|Read out loud', wait: 900 });
  if (ra) { const sub = await q.menuItems(); if (sub.length) await click('.menu .menu-item', { text: 'this page|Read this page|Start', wait: 1500 }); await snap(`${t}-read-aloud`); }
  await q.settle();
  await q.closeTabs('rich.pdf');
  q.noNewErrors();
}
note(`screens: ${shots.length}`);
await q.finish();
