/**
 * Launches the desktop app (unpackaged, serving ../dist) with a throwaway
 * profile and connects to its window, for the performance benchmarks.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer, { ElementHandle } from 'puppeteer-core';

// (puppeteer 26 refuses to click an element that something else, such as a
// toast, covers at the click point; the benches were written for a click
// that lands there anyway, and retry or check what it did)
const click = ElementHandle.prototype.click;
ElementHandle.prototype.click = function (options = {}) {
  return click.call(this, { checkCoverage: false, ...options });
};

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
/** The app to measure (BENCH_DESKTOP: another checkout's desktop folder) */
export const DESKTOP = process.env.BENCH_DESKTOP || resolve(here, '..');
const ELECTRON = require('electron');
/** BENCH_APP: an installed (packaged) Paperwing to test instead, such as
 *  /opt/Paperwing/paperwing on Linux. Its test hooks are off (it's
 *  packaged), so only benches that drive it as a user would work */
const BENCH_APP = process.env.BENCH_APP || '';
const OFFSCREEN =
  process.platform === 'win32' &&
  !process.env.CI &&
  process.env.BENCH_VISIBLE !== '1' &&
  !BENCH_APP;
/** How to start the app, with these arguments */
const command = (args) =>
  BENCH_APP ? [BENCH_APP, args] : [ELECTRON, ['.', ...args]];
/** The environment that points the app at a profile folder: a packaged app
 *  ignores PAPERWING_USER_DATA and keeps its profile under the system's
 *  config folder (Linux: $XDG_CONFIG_HOME/Paperwing), so the profile is
 *  linked in there */
function profileEnv(userData) {
  if (!BENCH_APP) return { PAPERWING_USER_DATA: userData };
  // (the Windows portable copy keeps its profile beside itself)
  if (process.platform === 'win32' && process.env.CI) return {};
  if (process.platform !== 'linux')
    throw new Error('BENCH_APP: only Linux packages are supported');
  const config = `${userData}.config`;
  try {
    mkdirSync(config, { recursive: true });
    symlinkSync(userData, join(config, 'Paperwing'));
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  return { XDG_CONFIG_HOME: config };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Deletes a bench's own folder. A helper process of the app that just quit
 *  can still write to it for a while (seen on Linux, where Node's own
 *  retries weren't enough); one that stays doesn't fail the bench */
async function tidy(folder) {
  for (let i = 0; i < 20; i++) {
    try {
      rmSync(folder, { recursive: true, force: true });
      return;
    } catch {
      await sleep(250);
    }
  }
  console.log(`     (left behind: ${folder})`);
}

/** Profiles and Chromium temp files go here (BENCH_TMP overrides the OS temp dir) */
const TMP_ROOT = process.env.BENCH_TMP || tmpdir();

let port = Number(process.env.BENCH_PORT) || 0;

/** A port nothing is listening on. Fixed ports collided when tests ran back
 *  to back: the previous app could still hold one, and the next app then
 *  never showed its window */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port: free } = server.address();
      server.close(() => resolve(free));
    });
  });
}

/**
 * Starts the app. Resolves once the main window is visible, with the
 * main-process trace timings (ms since the process started) and a
 * puppeteer page for the workspace.
 */
export async function launch({
  profile,
  args = [],
  env = {},
  waitFor = 'main window shown',
  backgroundFlags = true,
  mainInspector = false,
  emulateFocus = true,
} = {}) {
  const userData = profile ?? mkdtempSync(join(TMP_ROOT, 'pw-bench-'));
  const debugPort = port ? ++port : await freePort();
  // (mainInspector: Node's inspector in the main process, for main())
  const inspectPort = mainInspector && !BENCH_APP ? await freePort() : 0;
  // Keep rendering even if the window ends up behind others while measuring
  // (backgroundFlags: false leaves Chromium to treat a hidden window as it
  // would for a user: benches of the app's own handling of that)
  const flags = backgroundFlags
    ? [
        '--disable-features=CalculateNativeWinOcclusion',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
      ]
    : [];
  const child = spawn(
    ...command([
      `--remote-debugging-port=${debugPort}`,
      ...(inspectPort ? [`--inspect=127.0.0.1:${inspectPort}`] : []),
      ...flags,
      ...args,
    ]),
    {
      cwd: DESKTOP,
      env: {
        ...process.env,
        ...env,
        PAPERWING_TRACE: '1',
        // (windows off the screen on a desktop someone is using; BENCH_VISIBLE=1
        // shows them; CI runners have no one to disturb)
        ...(OFFSCREEN ? { PAPERWING_BENCH_OFFSCREEN: '1' } : {}),
        ...profileEnv(userData),
        TEMP: TMP_ROOT,
        TMP: TMP_ROOT,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const marks = {};
  let resolveSeen;
  const seen = new Promise((r) => (resolveSeen = r));
  child.stdout.on('data', (buf) => {
    for (const line of String(buf).split(/\r?\n/)) {
      const m = /\[paperwing\]\s+(\d+) ms\s+(.+)$/.exec(line);
      if (!m) continue;
      const mark = m[2].trim();
      marks[mark] ??= Number(m[1]);
      // A slow first start (a fresh build) is shown by main.cjs's safety net:
      // "main window shown (timeout)"
      if (mark === waitFor || mark.startsWith(`${waitFor} (`)) resolveSeen();
    }
  });
  child.stderr.on('data', () => {});
  await Promise.race([
    seen,
    sleep(30000).then(() => {
      throw new Error(`timed out waiting for "${waitFor}"`);
    }),
  ]);

  // (a busy CI computer took more than 5 s to answer)
  let browser;
  for (const end = Date.now() + 30000; !browser && Date.now() < end; ) {
    try {
      browser = await puppeteer.connect({
        browserURL: `http://127.0.0.1:${debugPort}`,
        defaultViewport: null,
        protocolTimeout: 120000,
      });
    } catch {
      await sleep(100);
    }
  }
  if (!browser) {
    child.kill();
    throw new Error("the app started, but couldn't be connected to in 30 s");
  }
  // What a test saves (a tool's ZIP or image result…) goes into its
  // profile, never the computer's Downloads folder
  const downloads = join(userData, 'downloads');
  mkdirSync(downloads, { recursive: true });
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allowAndName',
    downloadPath: downloads,
  });
  const pages = await browser.pages();
  const page = pages.find((p) => p.url().startsWith('app://paperwing'));
  // An off-screen window never has the focus: the page acts as if it had.
  // (This also keeps the page shown to Chromium when the window is hidden
  // or minimized: emulateFocus: false for benches of a hidden window)
  if (OFFSCREEN && emulateFocus) {
    const s = await page.createCDPSession();
    await s.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  // A request the server refuses, named (the console only says "Failed to
  // load resource: … 403" without the address)
  page.on('response', (r) => {
    if (r.status() >= 400)
      console.log(
        `  [http ${r.status()}] ${r.request().method()} ${r.url().slice(0, 240)}`
      );
  });

  async function close({ keepProfile = false } = {}) {
    // Quit like a user would (so storage is flushed), killing it if it hangs
    // (a bench may have had it quit already: its 'exit' won't come again)
    const exited =
      child.exitCode !== null || child.signalCode !== null
        ? Promise.resolve()
        : new Promise((r) => child.once('exit', r));
    try {
      await page.evaluate(() => window.paperwing?.requestClose());
    } catch {}
    try {
      browser.disconnect();
    } catch {}
    // (on macOS a polite kill is a request to quit, which unsaved changes
    // can hold up, so it's forced after that)
    const timer = setTimeout(() => child.kill(), 8000);
    const force = setTimeout(() => child.kill('SIGKILL'), 12000);
    await exited;
    clearTimeout(timer);
    clearTimeout(force);
    if (!profile && !keepProfile) {
      try {
        rmSync(userData, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 200,
        });
      } catch {
        /* a helper process still holds a file; the OS temp cleaner gets it */
      }
    }
  }
  /** Opens a file the way Explorer/Finder does while the app is running */
  function openFile(file) {
    const second = spawn(...command([file]), {
      cwd: DESKTOP,
      env: {
        ...process.env,
        ...profileEnv(userData),
        TEMP: TMP_ROOT,
        TMP: TMP_ROOT,
      },
      stdio: 'ignore',
    });
    return new Promise((r) => second.once('exit', r));
  }
  /**
   * Runs an expression in the main process (launch({ mainInspector: true })
   * only) and resolves with its JSON-able value; `electron` is in scope:
   *   await app.main('electron.BrowserWindow.getAllWindows()[0].minimize()')
   */
  let inspector = null;
  let nextId = 1;
  const replies = new Map();
  async function main(expression) {
    if (!inspectPort) throw new Error('launch({ mainInspector: true }) first');
    if (!inspector) {
      const list = await (
        await fetch(`http://127.0.0.1:${inspectPort}/json/list`)
      ).json();
      const ws = new WebSocket(list[0].webSocketDebuggerUrl);
      await new Promise((r, j) => {
        ws.onopen = r;
        ws.onerror = () => j(new Error('main process inspector refused'));
      });
      ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        // (only replies to our own requests: events carry no id)
        if (!Number.isInteger(msg?.id) || !replies.has(msg.id)) return;
        const done = replies.get(msg.id);
        replies.delete(msg.id);
        if (typeof done === 'function') done(msg);
      };
      // (the app quit: nothing more will answer)
      ws.onclose = () => {
        for (const r of replies.values()) r({ error: { message: 'app quit' } });
        replies.clear();
      };
      inspector = ws;
    }
    const id = nextId++;
    const reply = new Promise((r) => replies.set(id, r));
    inspector.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: {
          expression: `(async (electron) => (${expression}))(process.mainModule.require('electron'))`,
          awaitPromise: true,
          returnByValue: true,
        },
      })
    );
    const { result, error } = await reply;
    if (error) throw new Error(error.message);
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text
      );
    return result.result.value;
  }
  child.once('exit', () => inspector?.close());
  return { marks, page, browser, child, userData, close, openFile, main };
}

export function stats(values) {
  const v = [...values].sort((a, b) => a - b);
  const median = v[Math.floor(v.length / 2)];
  const mean = v.reduce((n, x) => n + x, 0) / v.length;
  return {
    median: Math.round(median),
    mean: Math.round(mean),
    min: Math.round(v[0]),
    max: Math.round(v[v.length - 1]),
  };
}

/** What ⌘C, ⌘V, ⌘X and ⌘A do on a Mac comes from its Edit menu, which keys
 *  sent to the page don't reach: they're sent with the command itself */
const EDIT_COMMANDS = { a: 'SelectAll', c: 'Copy', v: 'Paste', x: 'Cut' };
export const editCommands = (key) =>
  process.platform === 'darwin' && EDIT_COMMANDS[key]
    ? { commands: [EDIT_COMMANDS[key]] }
    : {};

export { sleep, tidy };
