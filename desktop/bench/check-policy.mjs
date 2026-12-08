/**
 * Policies (an organization's locked settings: policy.cjs, docs/ADMIN.md),
 * in the real app. The development app takes them from the JSON file in
 * PAPERWING_POLICY_TEST instead of the system's. A local update feed and a
 * local report relay count what reaches them, and PAPERWING_TRACE lists
 * every request that leaves the app.
 *  - both policies: nothing is checked or sent; Help, the command search,
 *    About and Settings show no way to report and say updates are managed;
 *    the app's own update and report calls refuse
 *  - each policy on its own leaves the other feature as it was
 *   node bench/check-policy.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
  if (!ok) failures++;
};

// What reaches the update feed and the report relay
const hits = { feed: [], relay: [] };
const serve = (list, handler) =>
  new Promise((done) => {
    const s = createServer((req, res) => {
      list.push(req.url);
      handler(req, res);
    });
    s.listen(0, '127.0.0.1', () => done(s));
  });
const feedServer = await serve(hits.feed, (_req, res) => {
  // (no newer version: only whether it's asked matters here)
  res.writeHead(200, { 'Content-Type': 'text/yaml' });
  res.end(
    "version: 0.0.1\nfiles: []\npath: x.exe\nsha512: x\nreleaseDate: '2026-01-01T00:00:00.000Z'\n"
  );
});
const relayServer = await serve(hits.relay, (_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end('{}');
});
const feed = `http://127.0.0.1:${feedServer.address().port}/`;
const relay = `http://127.0.0.1:${relayServer.address().port}`;

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-policy-'));
const cache = join(dir, 'updater');

/** The app with these policies; what it shows and what it asked for */
async function run(name, policies) {
  console.log(`\n${name}: ${JSON.stringify(policies)}`);
  hits.feed.length = 0;
  hits.relay.length = 0;
  const file = join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify(policies));
  const app = await launch({
    env: {
      PAPERWING_POLICY_TEST: file,
      PAPERWING_UPDATE_TEST_FEED: feed,
      PAPERWING_REPORT_URL: relay,
      LOCALAPPDATA: cache,
    },
  });
  const { page } = app;
  const toasts = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#toasts .toast')]
        .map((t) => t.textContent)
        .join(' | ')
    );
  const menuLabels = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#popover-layer .menu-item')].map((b) =>
        b.textContent.trim()
      )
    );
  const closePopups = async () => {
    await page.keyboard.press('Escape');
    await sleep(200);
  };

  // The launch check runs 8 s after startup (and the report checks at 4 s)
  await sleep(11000);
  const seen = await page.evaluate(() => window.paperwing?.policies);

  // Help
  await page.click('#help-btn');
  await sleep(300);
  const help = await menuLabels();
  const updatesItem = help.some((l) => /Check for updates/.test(l));
  if (updatesItem) {
    await page.evaluate(() =>
      [...document.querySelectorAll('#popover-layer .menu-item')]
        .find((b) => /Check for updates/.test(b.textContent))
        .click()
    );
  } else await closePopups();
  let afterCheck = '';
  for (
    let i = 0;
    i < 30 && !/managed|up to date|Couldn/.test(afterCheck);
    i++
  ) {
    await sleep(200);
    afterCheck = await toasts();
  }

  // The command search
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyP');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await page.waitForSelector('.find-input', { visible: true, timeout: 5000 });
  await page.type('.find-input', 'report', { delay: 5 });
  await sleep(300);
  const search = await page.evaluate(() =>
    [...document.querySelectorAll('.find-results .menu-item')].map((b) =>
      b.textContent.trim()
    )
  );
  await closePopups();

  // About
  await page.click('#help-btn');
  await sleep(300);
  await page.evaluate(() =>
    [...document.querySelectorAll('#popover-layer .menu-item')]
      .find((b) => /About Paperwing/.test(b.textContent))
      .click()
  );
  await page.waitForSelector('.dlg-about', { visible: true, timeout: 5000 });
  const about = await page.evaluate(
    () => document.querySelector('.dlg-about .about-chips')?.textContent ?? ''
  );
  const managedNote = await page.evaluate(
    () => document.querySelector('.dlg-about .about-managed')?.textContent ?? ''
  );
  await closePopups();

  // Settings
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyK');
  await page.keyboard.up('Control');
  await sleep(500);
  const setting = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.pref-row')].find((r) =>
      /Check for updates/.test(r.textContent)
    );
    const box = row?.querySelector('input');
    return row
      ? { text: row.textContent, disabled: box.disabled, checked: box.checked }
      : null;
  });
  await closePopups();

  // The app's own calls
  const ipc = await page.evaluate(async () => ({
    update: await window.paperwing.checkUpdate(),
    download: await window.paperwing.downloadUpdate?.(),
    details: await window.paperwing.report.details(),
  }));
  const network = Object.keys(app.marks).filter((m) =>
    /^network .*(api\.github\.com|127\.0\.0\.1)/.test(m)
  );
  await app.close();
  return {
    seen,
    help,
    afterCheck,
    search,
    about,
    managedNote,
    setting,
    ipc,
    network,
    feed: [...hits.feed],
    relay: [...hits.relay],
  };
}

const reportItems = (labels) =>
  labels.filter((l) => /Report a problem|Suggest a feature|My reports/.test(l));

/* Both ---------------------------------------------------------------------- */
{
  const r = await run('both', {
    DisableUpdateChecks: true,
    DisableReportProblem: true,
  });
  check(
    r.seen?.DisableUpdateChecks === true &&
      r.seen?.DisableReportProblem === true,
    'the page is told the policies',
    JSON.stringify(r.seen)
  );
  check(
    r.feed.length === 0 && r.relay.length === 0,
    'nothing reaches the update feed or the report relay',
    JSON.stringify({ feed: r.feed, relay: r.relay })
  );
  check(
    !r.network.some((m) => {
      const url = m.match(/https?:\/\/[^\s/?#]+/)?.[0];
      try {
        return !!url && new URL(url).hostname === 'api.github.com';
      } catch {
        return false;
      }
    }),
    'no request to GitHub for updates',
    r.network.join(', ')
  );
  check(
    reportItems(r.help).length === 0,
    'Help: no Report a problem, Suggest a feature or My reports',
    r.help.join(' / ')
  );
  check(
    /Updates are managed by your organization/.test(r.afterCheck),
    'Help ▸ Check for updates says updates are managed',
    r.afterCheck
  );
  check(
    reportItems(r.search).length === 0,
    'the command search finds no way to report',
    r.search.join(' / ')
  );
  check(
    !!r.about && !/Report a problem/.test(r.about),
    'About has no Report a problem link',
    r.about
  );
  check(
    /managed by your organization/.test(r.managedNote),
    'About says some features are managed by your organization',
    r.managedNote
  );
  check(
    r.setting?.disabled === true &&
      r.setting.checked === false &&
      /Managed by your organization/.test(r.setting.text),
    'Settings: Check for updates is locked off, managed by your organization',
    JSON.stringify(r.setting)
  );
  check(
    r.ipc.update?.managed === true && r.ipc.update?.auto === false,
    'the app refuses to check for updates',
    JSON.stringify(r.ipc.update)
  );
  check(
    r.ipc.download?.ok === false,
    'the app refuses to download an update',
    JSON.stringify(r.ipc.download)
  );
  check(
    r.ipc.details === null,
    'the app refuses report calls',
    JSON.stringify(r.ipc.details)
  );
}

/* Reports off only ------------------------------------------------------------ */
{
  const r = await run('reports', { DisableReportProblem: true });
  check(
    reportItems(r.help).length === 0,
    'reports off: no way to report in Help'
  );
  check(
    /managed by your organization/.test(r.managedNote),
    'reports off: About says some features are managed',
    r.managedNote
  );
  check(
    r.feed.length > 0 && r.ipc.update?.auto === true,
    'reports off: updates are checked as before',
    JSON.stringify({ feed: r.feed, update: r.ipc.update })
  );
  check(
    r.setting?.disabled === false && !/Managed/.test(r.setting.text),
    'reports off: Check for updates is the user’s',
    JSON.stringify(r.setting)
  );
}

/* Update checks off only -------------------------------------------------------- */
{
  const r = await run('updates', { DisableUpdateChecks: true });
  check(
    r.feed.length === 0,
    'update checks off: the feed is never asked',
    r.feed.join(' ')
  );
  check(
    reportItems(r.help).length === 3 &&
      reportItems(r.search).length >= 1 &&
      /Report a problem/.test(r.about),
    'update checks off: Report a problem is there as before',
    `${r.help.join(' / ')} | ${r.search.join(' / ')}`
  );
  check(
    r.ipc.details !== null,
    'update checks off: report calls work',
    JSON.stringify(r.ipc.details)?.slice(0, 80)
  );
}

/* No policy file ---------------------------------------------------------------- */
{
  const r = await run('none', {});
  check(
    r.seen && Object.keys(r.seen).length === 0,
    'no policies: the page is told none',
    JSON.stringify(r.seen)
  );
  check(
    reportItems(r.help).length === 3 && r.feed.length > 0,
    'no policies: Report a problem there, updates checked',
    `${r.help.join(' / ')} | feed ${r.feed.length}`
  );
  check(
    r.managedNote === '',
    'no policies: About says nothing about management',
    r.managedNote
  );
}

feedServer.close();
relayServer.close();
try {
  rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
} catch {}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
