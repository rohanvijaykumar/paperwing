// Section 3: every tool, as a person would use it. From All tools' search:
// open it, look at it, zoom inside it (Ctrl + wheel over what it shows, then
// the rail), give it the files it asks for, run it, check what came of it,
// undo it if it changed the document, and go back to the tools.
//   QA_ONLY="Rotate PDF,N-up" picks tools; QA_FROM="N-up" starts there
import * as q from './qa-lib.mjs';
const { check, note, setGroup, sleep, ev, where, click, key, FIX, INP } = q;
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

await sleep(1500);
await q.settle();
const DOC = 'four-pages.pdf';
await q.openFile(FIX + DOC);
await q.settle();

/* ---- the tools, as All tools lists them ---- */
if (!(await where('#left-panel .lp-search input'))) await click('#gb-tabs button[data-panel=all]', { wait: 600 });
const listed = await ev(() => {
  for (let i = 0; i < 60; i++) { const s = document.querySelector('#left-panel button.lp-section:not(.is-open)'); if (!s) break; s.click(); }
  return [...new Set([...document.querySelectorAll('#left-panel .lp-tool')].map((t) => t.textContent.trim()).filter(Boolean))];
});
note(`All tools lists ${listed.length} tools: ${listed.join(' | ')}`);
let tools = listed;
if (process.env.QA_ONLY) tools = process.env.QA_ONLY.split(',').map((s) => s.trim());
if (process.env.QA_FROM) tools = tools.slice(Math.max(0, tools.indexOf(process.env.QA_FROM)));

/* ---- what each tool is given ---- */
const SAMPLES = Object.fromEntries((existsSync(INP) ? readdirSync(INP) : []).map((f) => [f.split('.').pop().toLowerCase(), INP + f]));
const CONVERT = { bmp: 'bmp', cbz: 'cbz', csv: 'csv', email: 'eml', epub: 'epub', excel: 'xlsx', fb2: 'fb2', heic: 'heic', jpg: 'jpg', json: 'json', mobi: 'mobi', odg: 'odg', odp: 'odp', ods: 'ods', odt: 'odt', png: 'png', powerpoint: 'pptx', psd: 'psd', pub: 'pub', rtf: 'rtf', svg: 'svg', tiff: 'tiff', text: 'txt', vsd: 'vsd', webp: 'webp', word: 'docx', wpd: 'wpd', wps: 'wps', xml: 'xml', xps: 'xps', markdown: 'md' };
function inputsFor(name) {
  const m = /^(\w+) to PDF$/i.exec(name);
  if (m && CONVERT[m[1].toLowerCase()]) {
    const f = SAMPLES[CONVERT[m[1].toLowerCase()]];
    return f ? [f] : null;
  }
  if (/^Create a PDF$/i.test(name)) return [SAMPLES.jpg, SAMPLES.png].filter(Boolean);
  if (/^Images to PDF$/i.test(name)) return [SAMPLES.jpg, SAMPLES.png].filter(Boolean);
  if (/^Pages to PDF$/i.test(name)) return [SAMPLES.odt ?? SAMPLES.docx].filter(Boolean);
  if (/attachments/i.test(name)) return [SAMPLES.txt].filter(Boolean);
  if (/compare/i.test(name)) return [FIX + 'compare-a.pdf', FIX + 'compare-b.pdf'];
  return [FIX + 'rich.pdf', FIX + 'images.pdf'];
}
// Tools whose work is done with the mouse on the page or in their own
// window: opened, looked at and zoomed here; their own QA runs them
const TYPED = /^(Split PDF|Extract pages|Delete pages|Protect a PDF|Protect PDF|Unlock PDF|Table of contents|Remove blank pages)$/;
const HANDS_ON = /^(Use a certificate|Fill & Sign|Prepare a form|Fill a form|Annotate & draw|Edit text & images|Duplicate & organize|Layers|Compare files|Edit bookmarks|Validate signatures)$/;

const saveDir = join(q.OUT, 'saves');
const saved = () => (existsSync(saveDir) ? readdirSync(saveDir).length : 0);
const tabCount = () => ev(() => document.querySelectorAll('#tabs .tab').length);
const view = () => ev(() => {
  const vis = (s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const full = [...document.querySelectorAll('#tool-full')].some((e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 200 && getComputedStyle(e).display !== 'none'); return vis('#left-panel .tp-run') ? 'panel' : vis('#left-panel .frame-wrap') ? 'frame' : full ? 'full' : vis('#left-panel .lp-head-tool') ? 'panel (no run button)' : 'viewer';
});
// Where the tool shows what it works on (zooming happens there)
const stage = (v) => ev((v) => {
  for (const s of v === 'full' ? ['#tool-full .frame-body', '#tool-full'] : ['#viewer-host', '#doc-stage']) {
    const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length && x.getBoundingClientRect().width > 200);
    if (e) { const r = e.getBoundingClientRect(); return { s, x: r.x + r.width / 2, y: r.y + r.height / 2, clip: { x: r.x, y: r.y, width: r.width, height: r.height } }; }
  }
  return null;
}, v);
const messages = () => ev(() => [...document.querySelectorAll('.toast, .dlg')].filter((t) => t.getClientRects().length).map((t) => t.innerText.replace(/\s+/g, ' ').trim().slice(0, 160)));
const panelAll = () => ev(() => (document.querySelector('#left-panel')?.innerText ?? '').replace(/\s+/g, ' '));
const panelText = async () => (await panelAll()).slice(0, 400);
const offBrand = () => ev(() => {
  const roots = [document.querySelector('#left-panel'), document.querySelector('#tool-full')].filter(Boolean);
  const bad = [];
  for (const r of roots) {
    if (/bento/i.test(r.innerText)) bad.push('says BentoPDF');
    // controls drawn by the browser rather than the app's own
    for (const s of r.querySelectorAll('select')) if (s.getClientRects().length && !s.matches('select.pref-select') && getComputedStyle(s).appearance !== 'base-select') bad.push('native dropdown: ' + (s.getAttribute('aria-label') || s.id || s.name));
  }
  return bad.slice(0, 4);
});

const summary = [];
for (const name of tools) {
  setGroup(name);
  const row = { name };
  summary.push(row);
  try {
    await q.settle();
    // Back to the document (a result may have opened in its own tab)
    if (!(await q.focusTab(DOC))) { await q.openFile(FIX + DOC); }
    const before = await q.docState();
    const saved0 = saved();
    const opened = await q.openTool(name);
    if (!check(opened, 'found in All tools and opened')) { row.result = 'not found'; continue; }
    await sleep(800);
    const tabs0 = await tabCount();
    row.view = await view();
    note(`shows as: ${row.view}`);
    await q.shot('tool-' + name.replace(/\W+/g, '-'));
    const bad = await offBrand();
    check(!bad.length, 'looks like Paperwing (no BentoPDF name, no browser-drawn dropdowns)', bad.join('; '));

    // Zoom inside it
    const st = await stage(row.view);
    const noDoc = (await q.docState()).pages === 0 || (await ev(() => !!document.querySelector('#doc-stage.is-blank')));
    const emptyScan = await ev(() => !!document.querySelector('.scan-dialog, dialog[open]') && /Scanned pages show here/.test(document.body.innerText));
    if (noDoc) note('opens on its own, with no document: nothing to zoom');
    if (emptyScan) note('the scanner window, no pages scanned yet: nothing to zoom (the scan benches cover it)');
    if (st && !noDoc && !emptyScan) {
      const z0 = (await q.docState()).zoom;
      const l0 = await q.look(st.clip);
      await q.ctrlWheel(st.x, st.y, -120);
      const z1 = (await q.docState()).zoom;
      const l1 = await q.look(st.clip);
      row.zoom = z0 !== z1 ? `${z0} → ${z1}` : l0 !== l1 ? 'view changed' : 'nothing';
      check(z0 !== z1 || l0 !== l1, 'Ctrl + wheel zooms in what the tool shows', `${st.s}: ${row.zoom}`);
      await q.ctrlWheel(st.x, st.y, 120);
      const z2 = (await q.docState()).zoom;
      check(z2 === z0 || (await q.look(st.clip)) !== l1, 'Ctrl + wheel the other way zooms back out', `${z1} → ${z2}`);
      const zi = await where('.rr-btn', { text: 'Zoom in' });
      if (zi && !zi.disabled) {
        await page().mouse.click(zi.x, zi.y); await sleep(700);
        const z3 = (await q.docState()).zoom;
        const zo = await where('.rr-btn', { text: 'Zoom out' });
        if (zo) { await page().mouse.click(zo.x, zo.y); await sleep(700); }
        check(z3 !== z2 || row.view === 'full', 'the rail zooms too', `${z2} → ${z3}`);
      }
    }
    q.noNewErrors('no errors opening and zooming');

    if (HANDS_ON.test(name) || row.view === 'viewer') {
      row.result = 'hands-on: opened, looked at, zoomed (run in its own QA)';
      note(row.result);
      continue;
    }
    // Files it asks for
    let run = await where('#left-panel .tp-run');
    const hasInput = await ev(() => document.querySelectorAll('#left-panel input[type=file]').length);
    if (hasInput && (!run || run.disabled || /to PDF$|Combine|mix|overlay|ZIP|attachments/i.test(name))) {
      const files = inputsFor(name);
      if (!files) { row.result = 'no sample file of this kind here (the tool opened and asks for one)'; note(row.result); continue; }
      const multi = await ev(() => document.querySelector('#left-panel input[type=file]')?.multiple);
      await q.upload(multi ? files : files.slice(0, 1));
      note(`gave it: ${files.map((f) => f.split(/[\\/]/).pop()).join(', ')}`);
      run = await where('#left-panel .tp-run');
    }
    if (!run) { row.result = `no run button (${row.view})`; note(row.result); check(row.view !== 'panel (no run button)' || /View metadata|Page dimensions|Extract attachments/.test(name), 'has something to do', await panelText()); continue; }
    if (run.disabled) {
      // (tools that look first: Find blank pages, Detect…)
      const pre = await where('#left-panel button', { text: '^(Find|Detect|Analy[sz]e|Scan for|Preview)' });
      if (pre && !pre.disabled) { await q.page.mouse.click(pre.x, pre.y); for (let i = 0; i < 60 && (await where('#left-panel .tp-run'))?.disabled; i++) await sleep(500); note('pressed its first step first'); run = await where('#left-panel .tp-run'); }
    }
    // Tools that need something typed (pages, a password) or a particular
    // document: qa-tools2 gives them that and runs them
    if (run.disabled && TYPED.test(name)) { row.result = 'asks for something typed or a particular document: run in qa-tools2'; note(row.result + ' | ' + (await panelText()).slice(0, 200)); continue; }
    if (run.disabled) { row.result = 'run button stays disabled'; check(false, 'can be run once given what it asks for', await panelText()); continue; }

    const panel0 = await panelAll();
    const r = await q.runTool();
    const panel1 = await panelAll();
    const after = await q.docState();
    const msgs = await messages();
    const tabs1 = await tabCount();
    const saved1 = saved();
    const changed = tabs1 === tabs0 && (after.undo !== before.undo || after.pages !== before.pages || after.w !== before.w);
    const out = [changed && `document changed (${before.pages}p → ${after.pages}p, undo: "${after.undo}")`, tabs1 > tabs0 && `${tabs1 - tabs0} new tab(s)`, saved1 > saved0 && `${saved1 - saved0} file(s) saved`, msgs.length && `says: ${msgs.join(' / ')}`, panel1 !== panel0 && panel1.length > panel0.length + 40 && `the panel shows what it found (${panel1.length - panel0.length} more characters)`].filter(Boolean);
    row.result = `${r.state}${r.ms ? ` in ${(r.ms / 1000).toFixed(1)}s` : ''}: ${out.join('; ') || 'nothing visible'}`;
    // JSON to PDF is given an ordinary JSON file: it must say so clearly
    if (/^Extract attachments$/.test(name) && msgs.some((m) => /(no|not contain any) attachments/i.test(m))) { check(true, 'a PDF with no attachments: says so', msgs.join(' / ')); q.dropErrors(); continue; }
    if (/^JSON to PDF$/.test(name)) { check(msgs.some((m) => /JSON/i.test(m)), 'an ordinary JSON file (not a PDF saved as JSON): says so', msgs.join(' / ')); q.dropErrors(); continue; }
    const failed = msgs.some((m) => /couldn.t|failed|error|went wrong|not supported/i.test(m)) || r.state === 'timeout' || r.state === 'dialogs';
    check(!failed && out.length > 0, 'runs, and something comes of it', row.result + (r.dialogs?.length ? ` | dialogs: ${r.dialogs.join(' / ')}` : ''));
    await q.shot('tool-' + name.replace(/\W+/g, '-') + '-done');

    // Undo it
    if (changed) {
      await q.focusTab(DOC);
      await q.backToTools();
      await click('#viewer-host', { wait: 200 });
      await key('Mod+z', 2500);
      const u = await q.docState();
      row.undo = `${u.pages}p, undo: "${u.undo}"`;
      check(u.undo === before.undo && u.pages === before.pages, 'Ctrl+Z takes it back', `${row.undo} (before: ${before.pages}p, "${before.undo}")`);
    }
    // Results that opened in their own tab: a look, then closed
    if (tabs1 > tabs0) {
      const ok = await ev(() => { const v = window.__acro.viewer; return v.current ? v.pageSizes(v.current)?.length ?? 0 : -1; });
      note(`result tab shows ${ok} page(s)`);
      const names = await ev((d) => [...document.querySelectorAll('#tabs .tab')].map((t) => t.innerText.trim()).filter((t) => t && !t.includes(d)), DOC);
      for (const n of names) await q.closeTabs(n.split('\n')[0]);
    }
    q.noNewErrors('no errors running it');
  } catch (e) {
    row.result = 'QA error: ' + e.message;
    check(false, 'QA script ran through', e.stack?.slice(0, 300));
  }
}
setGroup('Summary');
for (const r of summary) note(`${r.name} | ${r.view ?? ''} | zoom: ${r.zoom ?? '-'} | ${r.result ?? ''}${r.undo ? ' | undone: ' + r.undo : ''}`);
function page() { return q.page; }
await q.finish();
