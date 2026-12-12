/**
 * Every tool's panel, the viewer's chrome, its side panels, menus and the
 * main dialogs look like Paperwing's (pass/fail), in the light and the dark
 * theme, with the panel at its normal and its narrow width (a window under
 * 1100 wide). For each tool: as it opens, then with More options open and
 * each dropdown and segmented choice moved to its last choice (fields that
 * show only for some choices come up). Measured with ui-audit.mjs:
 *  - nothing sticks out of the panel or makes it scroll sideways, no
 *    control or text cut off by its box (text that's cut ends in "…")
 *  - controls side by side in a row are one height
 *  - dropdowns draw the app's list; checkboxes, radios and sliders are in
 *    the app's accent; no button or field in the browser's own look
 *  - text is in the app's font, readable on what's behind it (3:1 at
 *    least), and no near-white patch shows in the dark theme
 *  - every control in a tool's panel shows a focus ring with the keyboard
 *
 *   node bench/check-ui-sweep.mjs [--shots=<dir>] [--quick|--ci] [name filter…]
 *
 * --shots writes pictures for review: <dir>/<theme>-<width>/<part>.png.
 * --quick: the light theme at the normal width and the dark at the narrow
 * one (half the time, every check still made in each theme).
 * --ci: each tool once, in turn in each theme and width (a quarter of the
 * time; every theme and width still seen, by a quarter of the tools)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';
import { focusRings, uiAudit } from './ui-audit.mjs';

const args = process.argv.slice(2);
const shotsDir = args.find((a) => a.startsWith('--shots='))?.slice(8);
const quick = args.includes('--quick');
const ci = args.includes('--ci');
const filters = args.filter((a) => !a.startsWith('--'));
const sample = fileURLToPath(
  new URL('../../src/tests/fixtures/rich.pdf', import.meta.url)
);

/** Parts left to the people working on them, and what's drawn by design
 *  in its own colours (the page itself, colour swatches, thumbnails) */
const IGNORE = [
  'canvas',
  'img',
  '.tp-swatch',
  '.cp-swatch',
  '[data-pw-swatch]',
  '.as-stamp',
  '.tp-run-bar',
  // (the document as it will print, in its own fonts and colours)
  '.md-paper',
  '.og-paper',
  '.mg-paper',
  '.cmp-preview-page',
];

/** What tools float over the page: bars and toolbars */
const BARS = [
  '#cert-bar',
  '#quickbar',
  '#side-panel',
  '.tool-doc-area:not([hidden])',
  '[role="toolbar"]',
];

let failures = 0;
const report = [];
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const app = await launch({ args: [sample] });
const { page } = app;
page.on('dialog', (d) => d.dismiss().catch(() => {}));
await page.waitForFunction(
  () =>
    document.querySelector('#view-doc.is-active') &&
    !document.querySelector('#doc-stage.is-loading'),
  { timeout: 30000 }
);
await sleep(2500);

async function setTheme(theme) {
  await page.evaluate(async (t) => {
    localStorage.setItem('paperwing:theme', t);
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    await window.paperwing?.setTheme?.(t);
  }, theme);
  await sleep(400);
}

/** Pictures of a part (scrolled through when it scrolls) */
async function shoot(dir, name, sel, scrollSel) {
  if (!shotsDir) return;
  const rect = await page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return (
      r && r.width > 0 && { x: r.x, y: r.y, width: r.width, height: r.height }
    );
  }, sel);
  if (!rect) return;
  mkdirSync(join(shotsDir, dir), { recursive: true });
  for (let n = 1; n <= 4; n++) {
    await page.screenshot({
      path: join(shotsDir, dir, `${name}${n > 1 ? `-${n}` : ''}.png`),
      clip: rect,
      captureBeyondViewport: false,
    });
    if (!scrollSel) break;
    const more = await page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const s = [root, ...root.querySelectorAll('*')].find(
        (e) =>
          e.scrollHeight > e.clientHeight + 20 &&
          /auto|scroll/.test(getComputedStyle(e).overflowY) &&
          e.getClientRects().length
      );
      if (!s || s.scrollTop + s.clientHeight >= s.scrollHeight - 4) {
        if (s) s.scrollTop = 0;
        return false;
      }
      s.scrollTop += s.clientHeight * 0.85;
      return true;
    }, scrollSel);
    if (!more) break;
    await sleep(150);
  }
}

/** Measures a part; records what's wrong */
/** Kinds noted for review, not failed on */
const WARN_ONLY = new Set(['untitled-ellipsis']);

async function audit(where, roots, extraIgnore = []) {
  const all = await page.evaluate(uiAudit, {
    roots,
    ignore: [...IGNORE, ...extraIgnore],
  });
  report.push({ where, issues: all });
  for (const w of all.filter((i) => WARN_ONLY.has(i.kind)))
    console.log(`note ${where}: ${w.kind}: ${w.where} (${w.detail})`);
  return all.filter((i) => !WARN_ONLY.has(i.kind));
}

async function backToTools() {
  await page.evaluate(() =>
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click()
  );
  await sleep(300);
  // (a tool with work not applied asks first)
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('.dlg button'))
      if (/discard|don.?t (save|apply)|leave|close tool/i.test(b.textContent))
        return b.click();
  });
  await page.keyboard.press('Escape');
  await sleep(200);
  // Results open in new tabs: back to the document, the others closed
  await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const tabs = [...document.querySelectorAll('#tabs .tab')];
    for (const t of tabs.slice(1)) {
      t.querySelector('.tab-close, [aria-label^="Close"]')?.click();
      await s(200);
      for (const b of document.querySelectorAll('.dlg button'))
        if (/don.?t save|discard/i.test(b.textContent)) b.click();
    }
    document.querySelector('#tabs .tab')?.click();
  });
  await sleep(300);
  await page.evaluate(() => {
    const lp = document.querySelector('#left-panel');
    const all = document.querySelector('#gb-tabs [data-panel="all"]');
    if (
      lp?.classList.contains('is-closed') ||
      !all?.classList.contains('is-active')
    )
      all?.click();
  });
  await sleep(200);
}

async function toolNames() {
  await backToTools();
  return page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 40; i++) {
      const closed = document.querySelector(
        '#left-panel .lp-section:not(.is-open)'
      );
      if (!closed) break;
      closed.click();
      await s(50);
    }
    const names = [];
    for (const el of document.querySelectorAll('#left-panel .lp-tool')) {
      const n = el.querySelector('span')?.textContent.trim();
      if (n && !names.includes(n)) names.push(n);
    }
    return names;
  });
}

async function openTool(name) {
  await backToTools();
  const ok = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    // (each tool starts from its defaults: the same panel every run)
    for (const k of Object.keys(localStorage))
      if (k.startsWith('paperwing:tool-options:')) localStorage.removeItem(k);
    const inp = document.querySelector('#left-panel .lp-search input');
    if (!inp) return false;
    inp.value = name;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(200);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')].find(
      (x) => x.querySelector('span')?.textContent.trim() === name
    );
    inp.value = '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    if (!t) return false;
    t.click();
    return true;
  }, name);
  if (!ok) return false;
  await page
    .waitForFunction(
      () =>
        document.querySelector('#left-panel .lp-head-tool') ||
        document.querySelector('.dlg'),
      { timeout: 15000 }
    )
    .catch(() => {});
  await sleep(1500);
  return true;
}

/** More options open, each dropdown and segmented choice on its last */
async function vary() {
  return page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const lp = document.querySelector('#left-panel');
    let changed = 0;
    for (const b of lp.querySelectorAll('.tp-more[aria-expanded="false"]')) {
      b.click();
      changed++;
    }
    await s(150);
    const shown = (e) => e.getClientRects().length && !e.disabled;
    for (const sel of [
      ...lp.querySelectorAll('.tp-body select, .lp-export select'),
    ].filter(shown)) {
      if (sel.closest('.lp-export')) continue;
      const opts = [...sel.options].filter((o) => !o.disabled);
      const last = opts[opts.length - 1];
      if (!last || last.selected) continue;
      sel.value = last.value;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      changed++;
      await s(80);
    }
    for (const seg of [...lp.querySelectorAll('.tp-seg')].filter(shown)) {
      const btns = [...seg.querySelectorAll('.tp-seg-btn')];
      const last = btns[btns.length - 1];
      if (last && !last.classList.contains('is-on') && !last.disabled) {
        last.click();
        changed++;
        await s(80);
      }
    }
    await s(300);
    return changed;
  });
}

const fmt = (issues) =>
  issues
    .map(
      (i) => `\n      ${i.kind}: ${i.where}${i.detail ? ` (${i.detail})` : ''}`
    )
    .join('');

const COMBOS = [
  { theme: 'light', width: 1280, height: 860 },
  { theme: 'dark', width: 1280, height: 860 },
  { theme: 'light', width: 820, height: 640 },
  { theme: 'dark', width: 820, height: 640 },
].filter((c, i) => !quick || i === 0 || i === 3);

const names = (await toolNames()).filter(
  (n) =>
    !filters.length ||
    filters.some((f) => n.toLowerCase().includes(f.toLowerCase()))
);
console.log(`${names.length} tools`);

for (const [comboIndex, combo] of COMBOS.entries()) {
  const { theme, width, height } = combo;
  const dir = `${theme}-${width}`;
  await page.setViewport({ width, height });
  await setTheme(theme);
  await backToTools();
  console.log(`\n== ${theme}, ${width}×${height}`);

  // The viewer's chrome, with the tools list
  if (!filters.length) {
    const chrome = await audit(`${dir} chrome`, [
      '#titlebar',
      '#globalbar',
      '#left-panel',
      '#right-rail',
      '#quickbar',
    ]);
    check(
      !chrome.length,
      `${dir}: the title bar, tool list, quick toolbar and rail`,
      fmt(chrome)
    );
    await shoot(dir, '_window', 'body');
    await shoot(dir, '_tool-list', '#left-panel', '#left-panel');
    for (const tab of ['edit', 'convert', 'sign']) {
      await page.click(`#gb-tabs [data-panel="${tab}"]`);
      await sleep(400);
      const list = await audit(`${dir} ${tab} list`, ['#left-panel']);
      check(!list.length, `${dir}: the ${tab} list`, fmt(list));
      await shoot(dir, `_list-${tab}`, '#left-panel', '#left-panel');
    }
    await backToTools();
  }

  for (const [toolIndex, name] of names.entries()) {
    if (ci && toolIndex % COMBOS.length !== comboIndex) continue;
    const base = name.replace(/[^\w-]+/g, '_');
    if (!(await openTool(name))) {
      check(false, `${dir}: ${name} opens`);
      continue;
    }
    const dlg = await page.evaluate(() => !!document.querySelector('.dlg'));
    if (dlg) {
      const issues = await audit(`${dir} ${name} dialog`, ['.dlg']);
      check(!issues.length, `${dir}: ${name}'s dialog`, fmt(issues));
      await shoot(dir, `${base}-dialog`, '.dlg');
      await page.keyboard.press('Escape');
      await sleep(300);
      continue;
    }
    // A tool without a panel of its own (a mode of the viewer, Use a
    // certificate's bar): what it shows over the page
    const panel = await page.evaluate(
      () => !!document.querySelector('#left-panel .lp-head-tool')
    );
    if (!panel) {
      const issues = await audit(`${dir} ${name} (page)`, BARS);
      check(!issues.length, `${dir}: ${name} (over the page)`, fmt(issues));
      await shoot(dir, `${base}-page`, '#doc-body');
      continue;
    }
    const first = await audit(`${dir} ${name}`, ['#left-panel', ...BARS]);
    await shoot(dir, base, '#left-panel', '#left-panel');
    // (and its own view over the pages, or its panel on the right)
    if (
      await page.evaluate(() =>
        document.querySelector('.tool-doc-area:not([hidden]), #side-panel')
      )
    )
      await shoot(dir, `${base}-page`, '#doc-body');
    const changed = await vary();
    let second = [];
    if (changed) {
      second = await audit(`${dir} ${name} (options)`, [
        '#left-panel',
        ...BARS,
      ]);
      await shoot(dir, `${base}-options`, '#left-panel', '#left-panel');
    }
    let rings = [];
    if (comboIndex === 0 || ci) rings = await focusRings(page, '#left-panel');
    const issues = [
      ...first,
      ...second.filter(
        (i) => !first.some((f) => f.kind === i.kind && f.where === i.where)
      ),
    ];
    check(
      !issues.length && !rings.length,
      `${dir}: ${name}`,
      fmt(issues) + rings.map((r) => `\n      no focus ring: ${r}`).join('')
    );
  }
  if (filters.length) continue;

  // Side panels: the viewer's and the tools'
  await backToTools();
  const sides = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '#right-rail .rr-top .rr-btn:not(.rr-collapse)'
      ),
    ].map((b) => b.getAttribute('aria-label'))
  );
  for (const label of sides) {
    await page.evaluate(
      (l) => document.querySelector(`#right-rail [aria-label="${l}"]`)?.click(),
      label
    );
    await sleep(900);
    const issues = await audit(
      `${dir} side ${label}`,
      ['#side-panel', '#form-panel', '#doc-stage'],
      [
        '#left-panel',
        '#quickbar',
        '.tool-doc-area',
        '[data-pw-page]',
        '.textLayer',
        '[data-text-layer]',
      ]
    );
    check(!issues.length, `${dir}: the ${label} panel`, fmt(issues));
    await shoot(dir, `_side-${label.replace(/\W+/g, '_')}`, '#doc-stage');
    await page.evaluate(
      (l) => document.querySelector(`#right-rail [aria-label="${l}"]`)?.click(),
      label
    );
    await sleep(400);
  }

  // Menus and popovers
  for (const [label, btn] of [
    ['main menu', '#menu-btn'],
    ['help menu', '#help-btn'],
    ['zoom menu', '#right-rail .rr-zoom'],
    ['page display', '#right-rail .rr-display'],
    ['create menu', '#create-btn'],
    ['find', '#find-btn'],
    ['quick toolbar more', '#quickbar [aria-label="More tools"]'],
  ]) {
    await page.evaluate((b) => document.querySelector(b)?.click(), btn);
    await sleep(500);
    const open = await page.evaluate(
      () => !!document.querySelector('#popover-layer > *')
    );
    const issues = await audit(`${dir} ${label}`, ['#popover-layer']);
    check(
      open && !issues.length,
      `${dir}: the ${label}`,
      open ? fmt(issues) : 'did not open'
    );
    await shoot(
      dir,
      `_menu-${label.replace(/\W+/g, '_')}`,
      '#popover-layer > *'
    );
    await page.keyboard.press('Escape');
    await sleep(300);
  }

  // A toast
  await page.evaluate(() => {
    document.querySelector('#left-panel .lp-tool .lp-pin')?.click();
  });
  await sleep(300);
  const toasted = await page.evaluate(
    () => !!document.querySelector('#toasts .toast')
  );
  const toastIssues = await audit(`${dir} toast`, ['#toasts']);
  check(
    toasted && !toastIssues.length,
    `${dir}: a toast`,
    toasted ? fmt(toastIssues) : 'no toast'
  );
  await shoot(dir, '_toast', '#toasts .toast');
  await page.evaluate(() => {
    document.querySelector('#left-panel .lp-tool .lp-pin.is-on')?.click();
  });

  // The main dialogs
  const fromMenu = async (button, label) => {
    await page.click(button);
    await sleep(300);
    return page.evaluate((label) => {
      const m = [...document.querySelectorAll('.menu-item')].find((x) =>
        x.textContent.trim().startsWith(label)
      );
      m?.click();
      return !!m;
    }, label);
  };
  for (const [name, button, label] of [
    ['preferences', '#menu-btn', 'Preferences'],
    ['document-properties', '#menu-btn', 'Document properties'],
    ['print', '#menu-btn', 'Print'],
    ['shortcuts', '#help-btn', 'Keyboard shortcuts'],
    ['about', '#help-btn', 'About Paperwing'],
  ]) {
    if (!(await fromMenu(button, label))) {
      check(false, `${dir}: ${label} is in its menu`);
      await page.keyboard.press('Escape');
      continue;
    }
    await sleep(1200);
    const issues = await audit(
      `${dir} ${name}`,
      ['.dlg'],
      ['.pp-page', '.print-preview']
    );
    check(!issues.length, `${dir}: the ${label} dialog`, fmt(issues));
    await shoot(dir, `_dialog-${name}`, '.dlg', '.dlg');
    await page.keyboard.press('Escape');
    await sleep(400);
    await page.evaluate(() =>
      document.querySelector('.dlg-backdrop')?.remove()
    );
  }

  // Tools' own dialogs: a signature, a stamp, a certificate signature
  for (const [name, tool, label] of [
    ['signature', 'Fill & Sign', 'New signature'],
    ['stamp', 'Add stamps', 'Create stamp'],
  ]) {
    await openTool(tool);
    const opened = await page.evaluate((label) => {
      const b = [...document.querySelectorAll('#left-panel button')].find((x) =>
        x.textContent.trim().startsWith(label)
      );
      b?.click();
      return !!b;
    }, label);
    await sleep(1200);
    if (!opened || !(await page.$('.dlg'))) {
      check(false, `${dir}: ${tool}'s ${label} dialog opens`);
      continue;
    }
    const issues = await audit(
      `${dir} ${name} dialog`,
      ['.dlg'],
      ['.sig-pad', '.as-canvas']
    );
    check(!issues.length, `${dir}: ${tool}'s ${label} dialog`, fmt(issues));
    await shoot(dir, `_dialog-${name}`, '.dlg', '.dlg');
    await page.keyboard.press('Escape');
    await sleep(400);
  }
  await openTool('Use a certificate');
  await page.evaluate(() => document.querySelector('#cb-sign')?.click());
  await sleep(800);
  const at = await page.evaluate(() => {
    const r = document.querySelector('#viewer-host')?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 3 };
  });
  if (at) {
    await page.mouse.move(at.x - 80, at.y - 30);
    await page.mouse.down();
    await page.mouse.move(at.x + 80, at.y + 30, { steps: 6 });
    await page.mouse.up();
  }
  await sleep(1500);
  if (await page.$('.dlg')) {
    const issues = await audit(`${dir} certificate dialog`, ['.dlg']);
    check(!issues.length, `${dir}: Digitally sign's dialog`, fmt(issues));
    await shoot(dir, '_dialog-certificate', '.dlg', '.dlg');
  } else {
    check(false, `${dir}: Digitally sign opens its dialog`);
  }
  await page.keyboard.press('Escape');
  await sleep(400);
  await page.evaluate(() =>
    document.querySelector('#cert-bar .db-close')?.click()
  );
}

if (shotsDir)
  writeFileSync(join(shotsDir, 'report.json'), JSON.stringify(report, null, 2));
await app.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
