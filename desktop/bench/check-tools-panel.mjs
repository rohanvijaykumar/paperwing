/**
 * The Tools panel stays as it was last left on a document (#110):
 *  - documents open with it shown, at first
 *  - closed (its Close button, the tools pane shortcut, its bar button),
 *    later documents open without it, after a restart too
 *  - opened again, later documents open with it
 *  - Preferences shows the same choice, and changing it there is followed
 *   node bench/check-tools-panel.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require('../../node_modules/pdf-lib');

const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const dir = mkdtempSync(join(TMP, 'pw-tools-panel-'));
const files = [];
for (let i = 0; i < 7; i++) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([400, 300]).drawText(`Document ${i + 1}`, {
    x: 40,
    y: 150,
    size: 24,
    font,
  });
  const file = join(dir, `doc-${i + 1}.pdf`);
  writeFileSync(file, await doc.save());
  files.push(file);
}

let failed = 0;
function check(ok, name, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

const until = async (fn, timeout = 20000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await sleep(200);
  }
  return v;
};

const profile = mkdtempSync(join(TMP, 'pw-tools-panel-profile-'));
let app = await launch({ profile, args: [files[0]] });
let page = app.page;
let tabsOpen = 0;

/** Opens the next file, and waits for its tab and its page */
async function open(n, first = false) {
  if (!first) await app.openFile(files[n]);
  tabsOpen++;
  const want = tabsOpen;
  await until(() =>
    page.evaluate((want) => {
      const v = window.__acro.viewer;
      return (
        document.querySelectorAll('#tabs .tab').length === want &&
        !!v.current &&
        (v.pageInfo(v.current)?.total ?? 0) === 1
      );
    }, want)
  );
  await sleep(500);
}
const panelShown = () =>
  page.evaluate(
    () => !document.querySelector('#left-panel').classList.contains('is-closed')
  );
const remembered = () =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem('paperwing:prefs') || '{}').toolsPanel
  );
const clickClose = () =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '#left-panel .lp-head button[aria-label="Close panel"]'
      ),
    ]
      .find((b) => b.offsetParent)
      ?.click()
  );
const clickAllTools = () =>
  page.evaluate(() =>
    document.querySelector('#gb-tabs button[data-panel="all"]')?.click()
  );

await open(0, true);
check(await panelShown(), 'a document opens with the Tools panel, at first');

await clickClose();
await sleep(300);
check(!(await panelShown()), "the panel's Close button closes it");
check((await remembered()) === false, 'closing it is remembered');

await open(1);
check(!(await panelShown()), 'the next document opens without the panel');

await app.close();
app = await launch({ profile, args: [files[2]] });
page = app.page;
tabsOpen = 0;
await open(2, true);
check(
  !(await panelShown()),
  'after a restart, a document still opens without the panel'
);

await clickAllTools();
await sleep(300);
check(await panelShown(), 'All tools in the bar opens it');
check((await remembered()) === true, 'opening it is remembered');
await open(3);
check(await panelShown(), 'the next document opens with the panel');

// The tools pane shortcut
await page.keyboard.down('Shift');
await page.keyboard.press('F4');
await page.keyboard.up('Shift');
await sleep(300);
check(!(await panelShown()), 'Shift+F4 closes it');
await open(4);
check(!(await panelShown()), '... and the next document opens without it');

// Preferences shows the same choice; changing it there is followed
const prefRow = () =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll('.pref-row')].find((r) =>
      r.textContent.includes('Show the Tools panel when a document opens')
    );
    return row ? row.querySelector('input').checked : null;
  });
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
await page.keyboard.down(mod);
await page.keyboard.press('K');
await page.keyboard.up(mod);
await until(async () => (await prefRow()) !== null, 5000);
check(
  (await prefRow()) === false,
  'Preferences shows it off',
  String(await prefRow())
);
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.pref-row')].find((r) =>
    r.textContent.includes('Show the Tools panel when a document opens')
  );
  row?.querySelector('input').click();
});
await sleep(200);
check((await remembered()) === true, 'turning it on in Preferences is kept');
await page.keyboard.press('Escape');
await sleep(300);
await open(5);
check(await panelShown(), '... and the next document opens with the panel');

await app.close();
rmSync(dir, { recursive: true, force: true });
rmSync(profile, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
