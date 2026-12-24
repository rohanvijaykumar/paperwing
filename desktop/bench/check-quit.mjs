/**
 * Quitting by its shortcut (⌘Q on a Mac, Ctrl+Q elsewhere; #125): the app
 * itself ends, not only its window (a Mac app outlives its window).
 *  - from Home, from an open document, and from a tool's own page
 *  - unsaved changes are asked about, once however often it's pressed;
 *    Save saves then quits, Don't save quits, Cancel keeps everything
 *  - after Cancel, closing the window is only that: a Mac keeps the app
 *    running (and Quit still quits it, with no window)
 *   node bench/check-quit.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const { PDFDocument, PDFName } = require('../../node_modules/pdf-lib');

const mac = process.platform === 'darwin';
const MOD = mac ? 'Meta' : 'Control';
const KEY = mac ? '⌘Q' : 'Ctrl+Q';
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const until = async (fn, timeout = 20000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(100)) {
    const v = await fn().catch(() => false);
    if (v) return v;
  }
  return false;
};

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-quit-'));
async function pdf(name) {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const path = join(dir, name);
  writeFileSync(path, await doc.save());
  return path;
}
/** How many markups page 1 has in the file */
const markups = async (path) =>
  (await PDFDocument.load(await readFile(path)))
    .getPage(0)
    .node.lookup(PDFName.of('Annots'))
    ?.size() ?? 0;

/** The app, with a document open and (`changed`) a highlight on it */
async function start(path, changed) {
  const app = await launch({ args: path ? [path] : [] });
  const { page, child } = app;
  const running = () => child.exitCode === null && child.signalCode === null;
  const ended = (ms = 15000) => until(async () => !running(), ms);
  const press = async () => {
    // (the app can be gone before the keys are up)
    await page.keyboard.down(MOD).catch(() => {});
    await page.keyboard.press('q').catch(() => {});
    await page.keyboard.up(MOD).catch(() => {});
  };
  const asking = () =>
    page.evaluate(
      () => document.querySelectorAll('.dlg[role="alertdialog"]').length
    );
  const answer = (label) =>
    page
      .evaluate((label) => {
        [...document.querySelectorAll('.dlg-actions button')]
          .find((b) => b.textContent.trim() === label)
          .click();
      }, label)
      .catch(() => {});
  if (path)
    check(
      await until(() =>
        page.evaluate(() => {
          const v = window.__acro?.viewer;
          return (
            !!v?.current &&
            v.pageInfo(v.current)?.total === 1 &&
            !document.querySelector('#doc-stage.is-loading')
          );
        })
      ),
      'the document is open'
    );
  await sleep(1000);
  if (changed) {
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      const rect = {
        origin: { x: 60, y: 60 },
        size: { width: 220, height: 20 },
      };
      v.cap('annotation')
        .forDocument(v.docIds.get(v.current))
        .createAnnotation(0, {
          pageIndex: 0,
          rect,
          type: 9,
          id: crypto.randomUUID(),
          segmentRects: [rect],
          color: '#FFD84D',
        });
    });
    check(
      await until(() =>
        page.evaluate(() => !!document.querySelector('#tabs .tab.is-dirty'))
      ),
      'and changed'
    );
  }
  return { ...app, running, ended, press, asking, answer };
}
/** Ends an app that should have quit by now */
const end = async (app) => {
  if (app.running()) {
    app.child.kill('SIGKILL');
    await app.ended();
  }
  rmSync(app.userData, { recursive: true, force: true, maxRetries: 10 });
};

try {
  console.log('\n— Home');
  let app = await start();
  await app.press();
  check(await app.ended(), `${KEY} quits the app`);
  await end(app);

  console.log('\n— a document');
  app = await start(await pdf('plain.pdf'));
  await app.press();
  check(await app.ended(), `${KEY} quits the app`);
  await end(app);

  console.log("\n— a tool's own page");
  app = await start(await pdf('tool.pdf'));
  await app.page.evaluate(async () => {
    const box = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    box.value = 'Edit text & images';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 500));
    [...document.querySelectorAll('#left-panel .lp-tool')]
      .find(
        (t) =>
          t.getClientRects().length &&
          t.textContent.trim() === 'Edit text & images'
      )
      .click();
  });
  // (the keys go to the tool's page, which hands on those it doesn't use)
  const inTool = await until(() =>
    app.page.evaluate(() => {
      const f = [...document.querySelectorAll('iframe')].find((f) => {
        const r = f.getBoundingClientRect();
        return r.width > 200 && r.height > 200 && f.contentDocument?.body;
      });
      if (!f) return false;
      f.focus();
      f.contentWindow.focus();
      return document.activeElement === f;
    })
  );
  check(inTool, 'its page has the keys');
  await sleep(1500);
  await app.press();
  check(await app.ended(), `${KEY} quits the app`);
  await end(app);

  console.log('\n— unsaved changes, Save');
  let path = await pdf('save.pdf');
  app = await start(path, true);
  await app.press();
  check(await until(app.asking), 'asked about them');
  await app.answer('Save');
  check(await app.ended(30000), 'saved, then the app quits');
  check((await markups(path)) === 1, 'the change is in the file');
  await end(app);

  console.log("\n— unsaved changes, Don't save");
  path = await pdf('discard.pdf');
  app = await start(path, true);
  await app.press();
  check(await until(app.asking), 'asked about them');
  // (a Mac's menu has the key while a dialog is up: Quit, as a polite kill
  // asks for too)
  await app.press();
  if (mac) app.child.kill('SIGTERM');
  await sleep(1000);
  check((await app.asking()) === 1, 'asked once, though it was pressed again');
  await app.answer("Don't save");
  check(await app.ended(), 'the app quits');
  check((await markups(path)) === 0, 'the file is as it was');
  await end(app);

  console.log('\n— unsaved changes, Cancel');
  app = await start(await pdf('cancel.pdf'), true);
  await app.press();
  check(await until(app.asking), 'asked about them');
  await app.answer('Cancel');
  await sleep(1500);
  check(
    app.running() &&
      (await app.page.evaluate(
        () => !!document.querySelector('#tabs .tab.is-dirty')
      )),
    'nothing closes, the changes are there'
  );
  let closed = false;
  app.page.once('close', () => (closed = true));
  await app.page.evaluate(() => void window.paperwing.requestClose());
  check(await until(app.asking), 'closing the window asks too');
  await app.answer("Don't save");
  if (mac) {
    check(await until(async () => closed), 'the window closes');
    await sleep(2000);
    check(app.running(), 'and the app stays, as Mac apps do');
    app.child.kill('SIGTERM');
    check(await app.ended(), 'Quit still quits it, with no window');
  } else check(await app.ended(), 'the app ends with its window');
  await end(app);
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10 });
}
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
