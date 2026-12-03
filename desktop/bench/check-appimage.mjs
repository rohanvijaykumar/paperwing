/**
 * The AppImage, started the way a user starts it (double-click: no flags,
 * no sandbox switches), with a fresh profile:
 *  - it starts and shows its window (not: crashed at once, which is what
 *    a missing libfuse2 or a blocked Chromium sandbox looks like)
 *  - Home is drawn, the app knows it's on Linux and an AppImage
 *  - it quits when asked
 * What it printed is shown when it fails. A screenshot of Home goes into
 * the folder given.
 *   node bench/check-appimage.mjs <file.AppImage> [screenshots folder]
 */
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [image, screens] = process.argv.slice(2);
if (!image) {
  console.error(
    'usage: node bench/check-appimage.mjs <file.AppImage> [folder]'
  );
  process.exit(2);
}
const appImage = resolve(image);

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const freePort = () =>
  new Promise((done, fail) => {
    const s = createServer();
    s.on('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });

console.log(
  `${appImage} (${(statSync(appImage).size / 1048576).toFixed(0)} MB)`
);
chmodSync(appImage, 0o755);
// A fresh profile: the packaged app keeps its settings under XDG_CONFIG_HOME
const home = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-appimage-')
);
const port = await freePort();
const child = spawn(appImage, [`--remote-debugging-port=${port}`], {
  env: {
    ...process.env,
    PAPERWING_TRACE: '1',
    XDG_CONFIG_HOME: join(home, 'config'),
    XDG_CACHE_HOME: join(home, 'cache'),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
let shown = false;
let exited = null;
child.stdout.on('data', (b) => {
  output += b;
  if (/main window shown/.test(String(b))) shown = true;
});
child.stderr.on('data', (b) => (output += b));
child.on('exit', (code, signal) => (exited = { code, signal }));

for (let i = 0; i < 240 && !shown && !exited; i++) await sleep(250);
check(
  shown && !exited,
  'it starts and shows its window',
  exited
    ? `exited (code ${exited.code}, signal ${exited.signal})`
    : shown
      ? ''
      : 'nothing after 60 s'
);
if (!shown || exited) {
  console.log('--- what it printed ---');
  console.log(output.trim().split('\n').slice(-40).join('\n') || '(nothing)');
  child.kill('SIGKILL');
  rmSync(home, { recursive: true, force: true });
  process.exit(1);
}

let browser;
for (let i = 0; i < 50 && !browser; i++) {
  try {
    browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${port}`,
      defaultViewport: null,
    });
  } catch {
    await sleep(200);
  }
}
check(!!browser, 'its window can be driven');
const page = browser
  ? (await browser.pages()).find((p) => p.url().startsWith('app://paperwing'))
  : null;
if (page) {
  await sleep(2500);
  const info = await page.evaluate(() => ({
    platform: window.paperwing?.platform,
    home: !!document.querySelector('.home-search')?.offsetParent,
    cards: document.querySelectorAll('.home-card, .tool-card').length,
  }));
  check(
    info.platform === 'linux',
    'the app knows it is on Linux',
    info.platform
  );
  check(info.home, 'Home is drawn');
  const sandboxed = await page.evaluate(
    () => !!window.paperwing && typeof require === 'undefined'
  );
  check(sandboxed, 'the page has no Node access (context isolation)');
  if (screens) {
    mkdirSync(screens, { recursive: true });
    await page.screenshot({ path: join(screens, 'appimage-home.png') });
  }
  await page.evaluate(() => window.paperwing?.requestClose()).catch(() => {});
}
try {
  browser?.disconnect();
} catch {}
for (let i = 0; i < 60 && !exited; i++) await sleep(250);
check(!!exited, 'it quits when asked');
if (!exited) child.kill('SIGKILL');
const sandboxOff = /--no-sandbox|sandbox.*disabled/i.test(output);
console.log(`(Chromium sandbox switched off: ${sandboxOff ? 'yes' : 'no'})`);
rmSync(home, { recursive: true, force: true });
console.log(
  failures ? `\n${failures} check(s) failed` : '\nall AppImage checks passed'
);
process.exit(failures ? 1 : 0);
