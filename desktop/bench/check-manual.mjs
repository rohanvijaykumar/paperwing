/**
 * The user manual inside the app, end to end in the real desktop app:
 *   node bench/check-manual.mjs   (after npm run build:web)
 * - Help ▸ Paperwing manual opens the manual in its own window, at its
 *   first page, offline (app://manual/), and its search finds pages
 * - F1 opens the page for what you're doing: a tool in the panel, the
 *   Preferences dialog, the document; the ? in a tool panel's header opens
 *   that tool's page; each opens in the same window
 * - a link in the manual goes to another of its pages
 * - command search lists the manual's pages, and one opens its page
 * - Help ▸ Manual as a PDF… saves the PDF and opens it in a tab (when the
 *   build has the PDF: desktop/scripts/build-manual-pdf.mjs)
 * - every page F1 and the ? can open is in the build
 * - closing Paperwing's window with the manual open: Paperwing ends, as it
 *   does without it; on a Mac the manual stays, and the Dock icon brings
 *   the workspace back
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(here, '..', '..', 'dist', 'manual');
const SAMPLE = resolve(
  here,
  '..',
  '..',
  'docs',
  'screenshots',
  'samples',
  'Service Agreement - Northbeam.pdf'
);
const saved = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'paperwing-manual-')
);
let failed = 0;
const check = (ok, what, detail) => {
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`
  );
  if (!ok) failed++;
};

// The build's own pages, before the app
check(
  existsSync(join(DIST, 'index.html')),
  'the manual is built into dist/manual'
);
const helpMap = JSON.parse(readFileSync(join(DIST, 'help-map.json'), 'utf8'));
const missing = [
  ...Object.values(helpMap.tools),
  ...Object.values(helpMap.contexts),
]
  .map((p) => p.split('#')[0])
  .filter(
    (p, i, all) => all.indexOf(p) === i && !existsSync(join(DIST, `${p}.html`))
  );
check(!missing.length, 'every page F1 and the ? open is in the build', missing);

const app = await launch({
  args: [SAMPLE],
  env: { PAPERWING_TEST_SAVE_DIR: saved },
  mainInspector: true,
});
const { page, browser } = app;
try {
  await page.waitForFunction(
    () =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading'),
    {
      timeout: 45000,
    }
  );
  await sleep(1500);

  const menuItem = async (button, label) => {
    await page.click(button);
    await sleep(300);
    const ok = await page.evaluate((label) => {
      const b = [...document.querySelectorAll('.menu-item')].find((x) =>
        x.textContent.includes(label)
      );
      b?.click();
      return !!b;
    }, label);
    await sleep(500);
    return ok;
  };
  /** The manual's window, once it shows `path` */
  const manualAt = async (path, what) => {
    const target = await browser
      .waitForTarget(
        (t) =>
          t.type() === 'page' &&
          t.url().startsWith('app://manual/') &&
          t.url().split('#')[0].endsWith(path),
        {
          timeout: 15000,
        }
      )
      .catch(() => null);
    const urls = browser
      .targets()
      .filter((t) => t.url().startsWith('app://manual/'))
      .map((t) => t.url());
    check(!!target, what, urls);
    return target;
  };
  const manualWindows = () =>
    browser
      .targets()
      .filter((t) => t.type() === 'page' && t.url().startsWith('app://manual/'))
      .length;

  // Help ▸ Paperwing manual
  check(
    await menuItem('#help-btn', 'Paperwing manual'),
    'Help has Paperwing manual'
  );
  const first = await manualAt(
    '/index.html',
    'Help ▸ Paperwing manual opens the first page'
  );
  const m = first && (await first.page());
  if (m) {
    await m.waitForSelector('h1', { timeout: 10000 });
    const info = await m.evaluate(() => ({
      title: document.title,
      h1: document.querySelector('h1')?.textContent.trim(),
      chapters: document.querySelectorAll('nav a').length,
      css: getComputedStyle(document.body).fontFamily,
    }));
    check(
      /Paperwing/.test(info.title) && info.chapters > 50,
      'the first page has its contents',
      info
    );
    // the manual's own search
    const box = await m.$('input[type="search"], .m-search input');
    if (box) {
      await box.click();
      await m.keyboard.type('compress', { delay: 20 });
      await sleep(800);
      const hits = await m.evaluate(() =>
        [...document.querySelectorAll('.m-results .m-result')]
          .map((a) => a.textContent.trim())
          .slice(0, 5)
      );
      check(
        hits.some((h) => /Compress/i.test(h)),
        "the manual's search finds Compress a PDF",
        hits
      );
      await m.keyboard.press('Escape');
    } else check(false, 'the manual has a search box');
    // a link to another page
    const href = await m.evaluate(() => {
      const a = [...document.querySelectorAll('.m-main a[href$=".html"]')].find(
        (x) => !x.closest('.m-pager')
      );
      a?.click();
      return a?.getAttribute('href');
    });
    await sleep(1200);
    check(
      !!href &&
        m.url().includes(href.replace(/^\.\//, '').replace(/^(\.\.\/)+/, '')),
      'a link in the manual opens its page',
      { href, url: m.url() }
    );
  }

  // F1 in a tool, and the ? in its header
  await page.bringToFront();
  await page.evaluate(
    () =>
      document
        .querySelector('#gb-tabs [data-panel="all"]')
        ?.classList.contains('is-active') ||
      document.querySelector('#gb-tabs [data-panel="all"]')?.click()
  );
  await sleep(500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.lp-tool')].find(
      (x) => x.textContent.trim() === 'Compress a PDF'
    );
    b?.click();
  });
  await sleep(2500);
  await page.keyboard.press('F1');
  await manualAt(
    '/tools/compress-pdf.html',
    'F1 in Compress a PDF opens its page'
  );
  check(manualWindows() === 1, 'it opens in the same window', manualWindows());
  await page.bringToFront();
  // back from Compress a PDF to the tool list, then Split PDF
  await page.evaluate(() =>
    document
      .querySelector('.lp-head-tool [aria-label="Back to tools"]')
      ?.click()
  );
  await sleep(700);
  const search = await page
    .waitForSelector('.lp-search input', { visible: true, timeout: 5000 })
    .catch(() => null);
  if (search) {
    await search.click();
    await page.keyboard.type('Split PDF');
    await sleep(500);
  }
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.lp-tool')].find((x) =>
      /^Split PDF\b/.test(x.textContent.trim())
    );
    b?.click();
  });
  await sleep(2500);
  const q = await page.$('#left-panel [aria-label="Help for this tool"]');
  check(!!q, 'a tool panel has Help for this tool');
  if (q) {
    await q.click();
    await manualAt(
      '/tools/split-pdf.html',
      'the ? in Split PDF opens its page'
    );
  }
  // F1 in Preferences
  await page.bringToFront();
  await page.keyboard.press('Escape');
  check(await menuItem('#menu-btn', 'Preferences'), 'Menu has Preferences');
  await sleep(600);
  await page.keyboard.press('F1');
  await manualAt(
    '/reference/preferences.html',
    'F1 in Preferences opens the Preferences page'
  );
  await page.keyboard.press('Escape');
  await sleep(400);

  // Command search lists the manual's pages
  await page.click('#find-btn');
  await sleep(400);
  await page.keyboard.type('watermark', { delay: 30 });
  await sleep(900);
  const entries = await page.evaluate(() =>
    [
      ...document.querySelectorAll('#popover-layer .find-results .menu-item'),
    ].map((b) => b.textContent.trim())
  );
  const head = await page.evaluate(() =>
    [...document.querySelectorAll('#popover-layer .find-results *')].some(
      (e) => e.textContent.trim() === 'Manual'
    )
  );
  check(
    head && entries.length > 1,
    'command search has a Manual section',
    entries
  );
  const opened = await page.evaluate(() => {
    const items = [
      ...document.querySelectorAll('#popover-layer .find-results .menu-item'),
    ];
    const heading = [
      ...document.querySelectorAll('#popover-layer .find-results *'),
    ].find((e) => e.textContent.trim() === 'Manual');
    const after = items.find(
      (b) =>
        heading &&
        heading.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    after?.click();
    return after?.textContent.trim();
  });
  check(!!opened, 'a manual entry in command search can be chosen', opened);
  if (opened) await manualAt('.html', 'choosing it opens the manual');

  // Help ▸ Manual as a PDF…
  if (existsSync(join(DIST, 'paperwing-manual.pdf'))) {
    await page.bringToFront();
    const tabsBefore = await page.$$eval('#tabs [role="tab"]', (t) => t.length);
    check(
      await menuItem('#help-btn', 'Manual as a PDF'),
      'Help has Manual as a PDF…'
    );
    const tabNames = () =>
      page.$$eval('#tabs [role="tab"]', (t) =>
        t.map((x) => x.textContent.trim())
      );
    for (
      let i = 0;
      i < 60 && !(await tabNames()).some((t) => /Paperwing Manual/.test(t));
      i++
    )
      await sleep(500);
    const files = readdirSync(saved).filter((f) => f.endsWith('.pdf'));
    check(
      files.length === 1 && /^Paperwing Manual .*\.pdf$/.test(files[0]),
      'the manual is saved as a PDF',
      files
    );
    const tabs = await tabNames();
    check(
      tabs.length === tabsBefore + 1 &&
        tabs.some((t) => /Paperwing Manual/.test(t)),
      'and opens in a tab',
      tabs
    );
  } else
    console.log(
      'skip Manual as a PDF… (no PDF in this build: desktop/scripts/build-manual-pdf.mjs)'
    );

  // Closing Paperwing's window with the manual still open
  check(manualWindows() === 1, 'the manual is still open', manualWindows());
  const running = () =>
    app.child.exitCode === null && app.child.signalCode === null;
  const workspaces = () =>
    browser
      .targets()
      .filter(
        (t) => t.type() === 'page' && t.url().startsWith('app://paperwing/')
      ).length;
  const until = async (fn, timeout = 20000) => {
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(100))
      if (fn()) return true;
    return false;
  };
  await page.evaluate(() => void window.paperwing.requestClose());
  if (process.platform === 'darwin') {
    check(await until(() => workspaces() === 0), "Paperwing's window closes");
    await sleep(1500);
    check(
      running() && manualWindows() === 1,
      'the manual stays open, as Mac windows do',
      manualWindows()
    );
    await app.main("electron.app.emit('activate')");
    check(
      await until(() => workspaces() === 1),
      'the Dock icon brings the workspace back',
      workspaces()
    );
  } else
    check(
      await until(() => !running()),
      'closing Paperwing with the manual open ends it',
      browser.targets().map((t) => t.url())
    );
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await app.close();
}
console.log(
  failed ? `\n${failed} check(s) failed` : '\nThe manual works in the app.'
);
process.exit(failed ? 1 : 0);
