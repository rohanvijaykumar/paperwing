// CI only: installs 2.2.1, uses it, installs the test build over it as the updater does, uses it
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
if (!process.env.CI) throw new Error('CI only');
const pp = createRequire(resolve('t/x.js')).resolve('puppeteer-core');
const puppeteer = (await import(pathToFileURL(pp))).default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, m, d = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${d ? `: ${d}` : ''}`); };
mkdirSync('shots', { recursive: true });
const setup = (d) => join(resolve(d), readdirSync(d).find((f) => /Setup.*\.exe$/.test(f)));
const exe = join(process.env.LOCALAPPDATA, 'Programs', 'Paperwing', 'Paperwing.exe');
const install = (d, a) => spawnSync(setup(d), a, { stdio: 'inherit' }).status;
const pdf = resolve('my test file.pdf'); copyFileSync('src/tests/fixtures/four-pages.pdf', pdf);
const NEW = JSON.parse(readFileSync('desktop/package.json')).version;
let port = 9333;
async function use(name, fn) {
  port++;
  const child = spawn(exe, [`--remote-debugging-port=${port}`, pdf], { stdio: 'ignore' });
  let b; for (let i = 0; i < 90 && !b; i++) { await sleep(1000); b = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null }).catch(() => null); }
  if (!b) { ok(false, `${name}: starts`); return null; }
  let page; for (let i = 0; i < 60 && !page; i++) { for (const p of await b.pages()) if (await p.evaluate(() => !!document.querySelector('#tabs')).catch(() => false)) page = p; if (!page) await sleep(1000); }
  const until = async (f, a, t = 60000) => { const e = Date.now() + t; while (Date.now() < e) { const v = await page.evaluate(f, a).catch(() => 0); if (v) return v; await sleep(200); } return false; };
  ok(!!page, `${name}: starts`);
  ok(await until(() => [...document.querySelectorAll('#tabs .tab')].some((t) => /my test file/.test(t.textContent))), `${name}: opens the PDF it was started with`);
  await sleep(4000);
  const out = await fn(page, until, b);
  await page.screenshot({ path: `shots/${name}.png` });
  const gone = new Promise((r) => child.on('exit', () => r(true)));
  await page.evaluate(() => window.close()).catch(() => {});
  ok(await Promise.race([gone, sleep(20000)]), `${name}: closing the window ends it`);
  if (child.exitCode === null) spawnSync('taskkill', ['/f', '/t', '/pid', String(child.pid)]);
  await sleep(2000);
  return out;
}
// Request signature in the packaged app, for real (nothing here takes emails): the copy is kept, and a PDF that comes back is checked
async function request(page, until) {
  const press = async (s, t, has) => {
    const p = await until(({ s, t, has }) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length && (!t || (has ? x.textContent.includes(t) : x.textContent.trim() === t))); if (!e) return 0; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 }; return e.contains(document.elementFromPoint(at.x, at.y)) && at; }, { s, t, has }, 15000);
    if (!p) { ok(false, `can press ${s} ${t ?? ''}`); return; }
    await page.mouse.click(p.x, p.y); await sleep(300);
  };
  const who = '#left-panel .tp-group:first-of-type > ';
  await press('#share-btn'); await press('.menu .menu-item', 'Request signature…', true);
  ok(await until(() => document.querySelector('#left-panel .tp-run')?.textContent.trim() === 'Email request' && !!window.__formPrep?.(window.__acro.viewer.current)), 'Request signature opens');
  await press(`${who}:nth-child(2) input`); await page.keyboard.type('Sam Lee');
  await press(`${who}:nth-child(3) input`); await page.keyboard.type('sam@example.com');
  await press('#left-panel .tp-tool-btn[data-type="block"]');
  const at = await until(() => { const v = window.__acro.viewer; const r = v.shadow().querySelector('.ffc-layer[data-page="0"]').getBoundingClientRect(); return { x: r.x + r.width / 3, y: r.y + Math.min(r.height, innerHeight - r.y) / 3 }; });
  await page.mouse.click(at.x, at.y); await sleep(600);
  await page.screenshot({ path: 'shots/request.png' });
  await press('#left-panel .tp-run');
  ok(await until(() => !!document.querySelector('.dlg-backdrop')?.textContent.includes('Your name and email')), 'it asks who is sending it');
  await page.keyboard.type('Alex Morgan'); await page.keyboard.press('Tab'); await page.keyboard.type('alex@example.com'); await page.keyboard.press('Enter');
  const dir = join(process.env.APPDATA, 'Paperwing', 'Signature requests');
  let kept = []; for (let i = 0; i < 120 && !kept.length; i++) { await sleep(500); kept = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.pdf')) : []; }
  ok(kept.length === 1, 'the copy is kept', existsSync(dir) ? readdirSync(dir).join(', ') : `no ${dir}`);
  await sleep(6000);
  console.log('     says:', await page.evaluate(() => [...document.querySelectorAll('.toast, .dlg')].map((t) => t.innerText.replace(/\s+/g, ' ')).join(' | ')));
  await page.screenshot({ path: 'shots/request-sent.png' });
  if (!kept.length) return;
  const back = resolve('come back.pdf'); copyFileSync(join(dir, kept[0]), back);
  spawn(exe, [back], { stdio: 'ignore' });
  const says = await until(() => document.querySelector('.tab.is-active')?.textContent.includes('come back') && document.querySelector('#return-bar')?.innerText.replace(/\s+/g, ' '), undefined, 40000);
  ok(/Nothing is filled in yet\. This is the PDF as you sent it\./.test(says || ''), 'a PDF that comes back is checked', says || 'no banner');
  await page.screenshot({ path: 'shots/request-back.png' });
}
const store = () => Object.fromEntries(Object.entries({ ...localStorage }));
ok(install('old', ['/S', '/currentuser']) === 0 && existsSync(exe), '2.2.1 installs');
const before = await use('2.2.1', async (page) => { await page.evaluate(() => localStorage.setItem('pw-check-kept', 'yes')); return page.evaluate(store); });
// Someone whose default is already Paperwing has 2.2.1's type as their choice: it must keep opening PDFs
const opens = (t) => (spawnSync('reg', ['query', `HKCU\\Software\\Classes\\${t}\\shell\\open\\command`, '/ve'], { encoding: 'utf8' }).stdout ?? '').split('REG_SZ')[1]?.trim() ?? '';
const was = opens('PDF Document'); ok(was.includes(exe), "2.2.1's type opens PDFs with Paperwing", was);
ok(install('new', ['--updated', '/S', '/currentuser']) === 0 && existsSync(exe), 'the test build installs over it, as an update');
ok(opens('PDF Document') === was, 'an existing default still opens Paperwing after the update', opens('PDF Document'));
ok(opens('Paperwing.Document') === `"${exe}" "%1"`, "Paperwing's own type is there too", opens('Paperwing.Document'));
await use(NEW, async (page, until, b) => {
  const now = await page.evaluate(store);
  ok(now['pw-check-kept'] === 'yes', 'its settings are kept');
  const lost = Object.keys(before ?? {}).filter((k) => !(k in now)); ok(!lost.length, 'nothing stored is lost', lost.join(', ') || Object.keys(now).join(', ').slice(0, 300));
  console.log('     on screen:', await page.evaluate(() => [...document.querySelectorAll('.toast, .dlg')].map((t) => t.innerText.replace(/\s+/g, ' ').slice(0, 160)).join(' | ')));
  await page.screenshot({ path: 'shots/after-update.png' });
  await page.keyboard.press('Escape'); await sleep(500);
  await request(page, until);
  await page.keyboard.press('F1'); let man;
  for (let i = 0; i < 40 && !man; i++) { await sleep(500); man = (await b.pages()).find((p) => /manual/.test(p.url())); }
  ok(!!man, 'F1 opens the manual', man?.url());
  if (man) { await sleep(1500); console.log('     manual:', await man.title()); await man.screenshot({ path: 'shots/manual.png' }).catch(() => {}); }
});
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
