/**
 * Smoke test of every tool in the desktop app, with a document open: each
 * tool is opened from the All tools sidebar, and the run is recorded:
 *   - how long until it shows (the workspace hides it until it's ready)
 *   - console errors and uncaught exceptions in the tool page
 *   - features the page was refused (permissions policy) and failed
 *     network requests (anything not bundled breaks offline)
 *   - for tools with a main action button (#process-btn): pressing it, and
 *     whether a result comes back to the workspace (acro:download)
 *   - a screenshot of the tool, for reviewing toolbars and layout
 *   - BentoPDF's name, or its website's content (self-hosting, sponsors,
 *     Discord…), anywhere in what the tool shows: Paperwing's tools carry
 *     Paperwing's name (reskin/brand.mjs; check-branding.mjs checks the build)
 *   - upload, download, browser or device in what it shows (and its
 *     tooltips), before and after its main action: a desktop app has no
 *     server (reskin/desktop-words.mjs). Listed as SAYS, for review: a few
 *     are true ("never uploaded", the engine downloading on first use)
 *
 *   - messages: the app's own dialogs that came up, and any browser
 *     dialog (alert, confirm), which Paperwing never shows
 *
 *   node bench/check-tools.mjs <out-dir> [name filter…]
 *
 * PW_SAMPLE=<file.pdf> runs every tool on that document instead (a form
 * with scripts, say: its messages must come up once, as the app's).
 *
 * Writes <out-dir>/report.json and <out-dir>/<tool>.png.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './harness.mjs';

const [outDir, ...filters] = process.argv.slice(2);
if (!outDir)
  throw new Error('usage: node bench/check-tools.mjs <out-dir> [filter…]');
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE = process.env.PW_SAMPLE
  ? pathToFileURL(process.env.PW_SAMPLE)
  : new URL(
      '../../docs/screenshots/samples/Service Agreement - Northbeam.pdf',
      import.meta.url
    );
const SAMPLE_NAME = decodeURIComponent(SAMPLE.pathname.split('/').pop());

/** What a tool page shouldn't say: BentoPDF's website, not Paperwing */
const OFF_BRAND =
  /\bBentoPDF\b|self-host|discord|sponsor|on GitHub|commercial licen[cs]e/i;

/** What a desktop app's tool shouldn't say: there's no server, so nothing
 *  is uploaded or downloaded, and it isn't a browser
 *  (reskin/desktop-words.mjs) */
const SERVER_WORDS =
  /\bupload|\bdownload|\bbrowser\b|never leave|your device|\bservers?\b/i;

/** The lines of what a tool frame shows, with its controls' tooltips */
const shownLines = (frame) =>
  frame
    .evaluate(() => {
      // A tool whose frame is hidden (its result went to the workspace)
      // shows nothing; innerText would then be all of its text, scripts too
      if (!document.body.getBoundingClientRect().height) return [];
      const tips = [
        ...document.querySelectorAll('[title], [placeholder], [aria-label]'),
      ]
        .filter((e) => e.getClientRects().length)
        .flatMap((e) =>
          ['title', 'placeholder', 'aria-label'].map((a) => e.getAttribute(a))
        )
        .filter(Boolean);
      return [document.title, document.body.innerText, ...tips];
    })
    .then((shows) => shows.join('\n').split('\n'))
    .catch(() => []);
const noteServerWords = (lines) => {
  for (const line of lines)
    if (SERVER_WORDS.test(line))
      current.serverWords.push(line.trim().slice(0, 200));
};

const app = await launch();
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });

// What the tool frames say, attributed to the tool being tested
let current = null;
const note = (kind, text) =>
  current && current[kind].push(String(text).slice(0, 400));
page.on('console', (m) => {
  const url = m.location()?.url ?? '';
  if (!url.startsWith('app://tools')) return;
  if (m.type() === 'error') note('errors', m.text());
  if (/permissions policy|disallowed|not allowed/i.test(m.text()))
    note('blocked', m.text());
});
page.on('pageerror', (e) => note('errors', 'uncaught: ' + e.message));
// The workspace itself crashing or reloading spoils every tool after it:
// say so, and when
page.on('error', (e) =>
  console.log(`WORKSPACE CRASHED (after ${current?.name}): ${e.message}`)
);
page.on('framenavigated', (f) => {
  if (f === page.mainFrame() && current)
    console.log(`WORKSPACE RELOADED (during ${current.name}): ${f.url()}`);
});
page.on('console', (m) => {
  if (
    !(m.location()?.url ?? '').startsWith('app://tools') &&
    m.type() === 'error'
  )
    console.log(
      `workspace error (during ${current?.name}): ${m.text().slice(0, 300)}`
    );
});
page.on('requestfailed', (r) => {
  if (/^(app|data|blob):/.test(r.url())) return;
  note('network', `${r.failure()?.errorText} ${r.url()}`);
});
page.on('request', (r) => {
  // (the update check is the app's own, and optional)
  if (
    !/^(app|data|blob|devtools|chrome-extension):/.test(r.url()) &&
    !r.url().startsWith('https://api.github.com/repos/')
  )
    note('online', r.url());
});
page.on('dialog', (d) => {
  note('dialogs', `${d.type()}: ${d.message()}`);
  d.dismiss().catch(() => {});
});

// The results the workspace receives, and the app's messages shown
await page.evaluate(() => {
  window.__results = [];
  window.__messages = [];
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes) {
        const d =
          n instanceof Element &&
          (n.matches('.dlg[role="alertdialog"]')
            ? n
            : n.querySelector?.('.dlg[role="alertdialog"]'));
        if (d) window.__messages.push(d.textContent.slice(0, 120));
      }
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('message', (e) => {
    // Only the tool frames (as the workspace itself checks)
    if (e.origin !== 'app://tools') return;
    if (e.data?.type === 'acro:download')
      window.__results.push({
        name: e.data.name,
        size: e.data.blob?.size ?? 0,
      });
  });
});

async function openSample() {
  const b64 = readFileSync(SAMPLE).toString('base64');
  await page.evaluate(
    (b64, name) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(
        new File([bytes], name, {
          type: 'application/pdf',
        })
      );
      window.dispatchEvent(
        new DragEvent('drop', {
          dataTransfer: dt,
          bubbles: true,
          cancelable: true,
        })
      );
    },
    b64,
    SAMPLE_NAME
  );
  await page.waitForFunction(
    () =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading'),
    { timeout: 30000 }
  );
  await sleep(1200);
}

/** Every tool in the All tools sidebar: [{ name, group }] */
async function toolList() {
  return page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // Each click redraws the list: look again every time
    for (let i = 0; i < 40; i++) {
      const closed = document.querySelector(
        '#left-panel .lp-section:not(.is-open)'
      );
      if (!closed) break;
      closed.click();
      await wait(60);
    }
    await wait(200);
    const seen = new Set();
    const out = [];
    let group = '';
    for (const el of document.querySelectorAll(
      '#left-panel .lp-section, #left-panel .lp-group, #left-panel .lp-tool'
    )) {
      if (!el.getClientRects().length) continue;
      if (!el.classList.contains('lp-tool')) {
        group = el.textContent.replace(/\d+$/, '').trim();
        continue;
      }
      const name =
        el.querySelector('span')?.textContent.trim() || el.textContent.trim();
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({ name, group });
    }
    return out;
  });
}

async function clickTool(name) {
  return page.evaluate((name) => {
    const b = [...document.querySelectorAll('#left-panel .lp-tool')].find(
      (x) =>
        x.getClientRects().length &&
        (x.querySelector('span')?.textContent.trim() ||
          x.textContent.trim()) === name
    );
    if (!b) return false;
    b.click();
    return true;
  }, name);
}

async function closeTools() {
  await page.evaluate(() => {
    document.querySelector('.full-head .pill-btn')?.click();
    document.querySelector('#left-panel [aria-label="Back to tools"]')?.click();
  });
  await sleep(300);
}

/** Close every tab but the sample document (results open in new tabs) */
async function closeExtraTabs() {
  await page.evaluate(() => {
    const tabs = [
      ...document.querySelectorAll('#tabs [role="tab"]:not(.tab-home)'),
    ];
    for (const t of tabs.slice(1))
      t.querySelector('.tab-close, [aria-label^="Close"]')?.click();
  });
  await sleep(400);
  // "Save changes?" for unsaved results: don't save
  await page.evaluate(() => {
    for (const b of document.querySelectorAll(
      'dialog[open] button, .dlg button'
    ))
      if (/don.?t save|discard/i.test(b.textContent)) b.click();
  });
  await sleep(300);
}

await openSample();
const tools = (await toolList()).filter(
  (t) =>
    !filters.length ||
    filters.some((f) => t.name.toLowerCase().includes(f.toLowerCase()))
);
console.log(`${tools.length} tools`);

const report = [];
for (const t of tools) {
  current = {
    ...t,
    errors: [],
    blocked: [],
    network: [],
    online: [],
    dialogs: [],
    offBrand: [],
    serverWords: [],
  };
  report.push(current);
  try {
    // (a tool that opens a dialog of its own, such as Scan & OCR's start
    // page, leaves it open: closed, or it covers every tool after it)
    for (let i = 0; i < 3; i++) {
      if (
        !(await page.evaluate(() => !!document.querySelector('.dlg-backdrop')))
      )
        break;
      await page.keyboard.press('Escape');
      await sleep(300);
    }
    await closeTools();
    await closeExtraTabs();
    await page.evaluate(() => {
      // (clicking it while it's open would close the panel)
      const all = document.querySelector('#gb-tabs [data-panel="all"]');
      if (!all?.classList.contains('is-active')) all?.click();
      window.__results.length = 0;
      window.__messages.length = 0;
    });
    await sleep(200);
    await toolList(); // expands the sections again
    const t0 = Date.now();
    if (!(await clickTool(t.name))) {
      current.status = 'not found in sidebar';
      continue;
    }
    // Viewer actions (Add comments, Redact) open no frame
    const shown = await page
      .waitForFunction(
        () => {
          const b = document.querySelector('.frame-body');
          return b && !b.classList.contains('is-loading');
        },
        { timeout: 15000 }
      )
      .then(() => true)
      .catch(() => false);
    current.shownMs = shown ? Date.now() - t0 : null;
    await sleep(1500);
    const frame = page
      .frames()
      .find((f) => f.url().startsWith('app://tools/') && !f.isDetached());
    current.page = frame ? new URL(frame.url()).pathname : null;
    const where = await page.evaluate(() =>
      document.querySelector('#tool-full .frame-wrap')
        ? 'full'
        : document.querySelector('#left-panel .frame-wrap')
          ? 'panel'
          : 'none'
    );
    current.where = where;
    const clip = await page.evaluate((where) => {
      const el =
        where === 'full'
          ? document.querySelector('#doc-stage')
          : document.querySelector('#view-doc');
      const r = el?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height };
    }, where);
    await page.screenshot({
      path: join(outDir, `${t.name.replace(/[^\w-]+/g, '_')}.png`),
      clip: clip ?? undefined,
      // (otherwise the page is resized while it's taken: Crop's cropper and
      // the PDF viewers would show mid-relayout)
      captureBeyondViewport: false,
    });
    // The card over an empty workspace: what it says and whether it offers
    // to open a PDF
    current.card = await page.evaluate(() => {
      const c = document.querySelector('#doc-empty');
      if (!c?.getClientRects().length) return null;
      return {
        says: c.querySelector('.de-sub')?.textContent.trim(),
        openButton: !!document
          .querySelector('#doc-empty-open')
          ?.getClientRects().length,
      };
    });
    if (!frame) {
      current.status = shown ? 'no tool frame' : 'viewer action';
      continue;
    }
    // What it shows (the page's title is the window's when it's open)
    const shows = await shownLines(frame);
    for (const line of shows)
      if (OFF_BRAND.test(line) && !/©|all rights reserved/i.test(line))
        current.offBrand.push(line.trim().slice(0, 200));
    noteServerWords(shows);
    // Main action
    const action = await frame
      .evaluate(() => {
        const b = document.getElementById('process-btn');
        if (!b) return 'none';
        if (!b.getClientRects().length) return 'hidden';
        if (b.disabled) return 'disabled';
        b.click();
        return 'clicked';
      })
      .catch((e) => 'error: ' + e.message);
    current.action = action;
    if (action === 'clicked') {
      const got = await page
        .waitForFunction(() => window.__results.length > 0, {
          timeout: 45000,
          polling: 250,
        })
        .then(() => true)
        .catch(() => false);
      current.results = await page.evaluate(() => window.__results.slice());
      if (!got) {
        // What the tool says instead (an error or a request for input)
        current.toolSays = await frame
          .evaluate(() =>
            [
              ...document.querySelectorAll(
                '[role="alert"], .alert, #alert-modal, [id*="alert"], [id*="error"], .toast'
              ),
            ]
              .filter((e) => e.getClientRects().length)
              .map((e) =>
                e.textContent.trim().replace(/\s+/g, ' ').slice(0, 200)
              )
              .filter(Boolean)
          )
          .catch(() => []);
      }
      current.status = got ? 'result returned' : 'no result';
      // (what it shows once it's done: its result's buttons)
      noteServerWords(await shownLines(frame));
      // What the tool says (status and error lines) must be readable, not
      // under the sticky main button or anything else
      const covered = await frame
        .evaluate(() => {
          const out = [];
          const says = document.querySelectorAll(
            '[id*="status"], [id*="error"], [role="alert"], .alert'
          );
          for (const el of says) {
            if (!el.getClientRects().length || !el.textContent.trim()) continue;
            if (el.closest('#alert-modal, [id$="-modal"]')) continue;
            el.scrollIntoView({ block: 'nearest' });
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + 12, r.top + 8);
            if (hit && !el.contains(hit))
              out.push(el.textContent.trim().slice(0, 60));
          }
          return out;
        })
        .catch(() => []);
      if (covered.length) current.status += `, COVERED: ${covered[0]}`;
      if (got) {
        // Once its result is out, after its "done" message: a tool that
        // starts over must not leave a blank page behind
        await frame
          .evaluate(() =>
            document
              .querySelector('#alert-modal:not(.hidden) #alert-ok')
              ?.click()
          )
          .catch(() => {});
        await sleep(2000);
        const blank = await frame
          .evaluate(
            () =>
              document.body.innerText.replace(/\s+/g, '').length <= 2 &&
              ![
                ...document.querySelectorAll(
                  'canvas, img, iframe, embed, input:not([type="file"]), select, textarea, button'
                ),
              ].some((el) => el.getClientRects().length)
          )
          .catch(() => false);
        if (blank) current.status += ', then BLANK';
      }
    } else {
      current.status = `action ${action}`;
    }
  } catch (e) {
    current.status = 'error: ' + e.message.slice(0, 200);
  } finally {
    current.messages = await page
      .evaluate(() => {
        // (closed, so the next tool starts clear)
        for (const b of document.querySelectorAll(
          '.dlg[role="alertdialog"] .accent-btn'
        ))
          b.click();
        return [...window.__messages];
      })
      .catch(() => []);
    for (const d of current.dialogs)
      if (OFF_BRAND.test(d)) current.offBrand.push(d.slice(0, 200));
    current.online = [...new Set(current.online)];
    current.serverWords = [...new Set(current.serverWords)];
    console.log(
      `${t.name.padEnd(28)} ${current.status}${current.shownMs ? ` (${current.shownMs} ms)` : ''}${current.errors.length ? ` errors:${current.errors.length}` : ''}${current.blocked.length ? ' BLOCKED' : ''}${current.online.length ? ` online:${current.online.length}` : ''}${current.offBrand.length ? ` OFF-BRAND: ${current.offBrand[0]}` : ''}${current.serverWords.length ? ` SAYS: ${current.serverWords[0]}` : ''}${current.dialogs.length ? ` BROWSER DIALOG: ${current.dialogs[0].slice(0, 80)}` : ''}${current.messages.length ? ` messages:${current.messages.length}` : ''}`
    );
  }
}
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 1));
// A tool that makes a PDF from other files (Text to PDF, Word to PDF…) works
// on no PDF: its card mustn't ask for one
const asks = report.filter(
  (t) =>
    t.card &&
    / to PDF$/.test(t.name) &&
    !/^PDF/.test(t.name) &&
    (t.card.openButton || /on a PDF/.test(t.card.says))
);
for (const t of asks)
  console.log(`FAIL ${t.name}: its empty workspace asks for a PDF`);
if (asks.length) process.exitCode = 1;
await app.close();
