/**
 * Saved signatures. Fill & Sign (2.0, Paperwing's own) keeps up to 5 in the
 * app's storage ('paperwing:fill-sign:signatures'); 1.x kept them in
 * PDF.js's storage ('pdfjs.signature') on the tool pages' origin, which in
 * the desktop app is another origin. Checks that:
 *  - a signature saved by 1.x comes over the first time Fill & Sign opens
 *    (read there by a hidden tool page), and
 *  - the saved signatures survive restarting the app.
 *   node bench/check-signatures.mjs <a.pdf>
 */
import { rmSync } from 'node:fs';
import { launch, sleep } from './harness.mjs';

const file = process.argv[2];
const STORE = 'paperwing:fill-sign:signatures';
const IMPORTED = 'paperwing:fill-sign:imported';
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

async function openDoc(app) {
  const { page } = app;
  await app.openFile(file);
  for (let i = 0; i < 200; i++) {
    const ready = await page.evaluate(
      () =>
        document.querySelector('#view-doc.is-active') &&
        !document.querySelector('#doc-stage.is-loading')
    );
    if (ready) break;
    await sleep(150);
  }
  await sleep(1000);
}

async function openTool(page, name) {
  await page.evaluate((name) => {
    document.querySelector('#left-panel [aria-label="Back to tools"]')?.click();
    const all = document.querySelector('#gb-tabs [data-panel="all"]');
    if (!all?.classList.contains('is-active')) all?.click();
  }, name);
  await sleep(300);
  await page.evaluate((name) => {
    for (const s of document.querySelectorAll(
      '#left-panel .lp-section:not(.is-open)'
    ))
      s.click();
    [...document.querySelectorAll('.lp:not([hidden]) .lp-tool')]
      .find((b) => b.textContent.trim() === name)
      .click();
  }, name);
}

const until = async (fn, ms = 20000) => {
  for (let t = 0; t < ms; t += 200) {
    const v = await fn();
    if (v) return v;
    await sleep(200);
  }
  return null;
};

// 1. As 1.x left it: a signature in the tool pages' storage, nothing
//    brought over yet
let app = await launch();
const profile = app.userData;
await openDoc(app);
await openTool(app.page, 'Remove metadata');
const toolFrame = await until(async () =>
  app.page
    .frames()
    .find((f) => f.url().startsWith('app://tools/') && !f.isDetached())
);
check(!!toolFrame, 'a tool page loads (its engine)');
const origin = await toolFrame.evaluate(() => location.origin);
await toolFrame.evaluate(() =>
  localStorage.setItem(
    'pdfjs.signature',
    JSON.stringify({
      'pw-check': { description: 'pw-check', signatureData: 'pw-check-data' },
    })
  )
);
await app.page.evaluate(
  (keys) => keys.forEach((k) => localStorage.removeItem(k)),
  [STORE, IMPORTED]
);
await sleep(1000);
await app.close({ keepProfile: true });
await sleep(800);

// 2. Fill & Sign opens: the 1.x signature comes over
app = await launch({ profile });
await openDoc(app);
await openTool(app.page, 'Fill & Sign');
const brought = await until(() =>
  app.page
    .evaluate((k) => localStorage.getItem(k), STORE)
    .then((v) => (v?.includes('pw-check-data') ? v : null))
);
check(
  !!brought,
  `a signature saved by 1.x (origin ${origin}) comes over when Fill & Sign opens`,
  brought ?? 'nothing'
);
await sleep(1000);
await app.close({ keepProfile: true });
await sleep(800);

// 3. And stays after a restart
app = await launch({ profile });
await openDoc(app);
const kept = await app.page.evaluate((k) => localStorage.getItem(k), STORE);
check(
  !!kept && kept.includes('pw-check-data'),
  'saved signatures survive a restart',
  kept ?? 'nothing'
);
await app.close();
try {
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
} catch {}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
