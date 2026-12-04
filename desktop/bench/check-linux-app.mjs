/**
 * A packaged Linux build, started the way a user starts it (no flags of
 * ours), with a fresh profile:
 *  - it starts and shows its window (not: crashed at once, which is what
 *    a missing library or a blocked Chromium sandbox looks like)
 *  - Home is drawn, the app knows it's on Linux
 *  - Chromium's sandbox is on or off as expected (--sandbox=on|off|auto;
 *    auto, for the AppImage: on where this system lets it run, which is
 *    what the AppImage's launcher tests too), and the page is told when
 *    it's off
 *  - .deb and .rpm: the app knows how it was installed (--package=deb|rpm),
 *    which picks the file its update notice downloads
 *  - it quits when asked
 * What it printed is shown when it fails. A screenshot of Home goes into
 * the --shots folder.
 *
 *   node bench/check-linux-app.mjs [options] <file.AppImage>
 *   node bench/check-linux-app.mjs [options] -- <command> [args…]
 *
 * In a command, {port} is replaced by the debugging port (the command may
 * be a `docker exec …`, with the container on the host's network: then use
 * --sandbox=skip, since the app runs as root there with --no-sandbox).
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const flags = dash < 0 ? argv : argv.slice(0, dash);
const opt = (name) =>
  flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3);
const sandbox = opt('sandbox') ?? 'auto';
const pkg = opt('package');
const shots = opt('shots');
// --wayland: on a Wayland compositor with no X server (DISPLAY unset)
const wayland = flags.includes('--wayland');
let command = dash < 0 ? null : argv.slice(dash + 1);
const image = dash < 0 ? flags.find((f) => !f.startsWith('--')) : null;
if ((!command || !command.length) && !image) {
  console.error(
    'usage: node bench/check-linux-app.mjs [--sandbox=on|off|auto|skip] [--package=deb|rpm] [--shots=folder] [--wayland] (<file.AppImage> | -- <command> [args…])'
  );
  process.exit(2);
}
const isAppImage = !!image || /\.AppImage$/i.test(command?.[0] ?? '');
const label = image ? basename(image) : command.join(' ');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
if (wayland)
  check(
    !process.env.DISPLAY && !!process.env.WAYLAND_DISPLAY,
    'Wayland only: no X server to fall back on',
    `DISPLAY=${process.env.DISPLAY ?? ''} WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY ?? ''}`
  );

const freePort = () =>
  new Promise((done, fail) => {
    const s = createServer();
    s.on('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });

/** Whether this system lets an app make a user namespace (what Chromium's
 *  sandbox needs without a setuid helper): the AppImage launcher's test */
const usernsWorks = () =>
  spawnSync('unshare', ['-Ur', 'true'], { stdio: 'ignore' }).status === 0;

/** The command lines of a process's descendants */
function descendants(pid) {
  const found = [];
  const walk = (p) => {
    let kids = [];
    try {
      for (const t of readdirSync(`/proc/${p}/task`))
        kids.push(
          ...readFileSync(`/proc/${p}/task/${t}/children`, 'utf8')
            .split(/\s+/)
            .filter(Boolean)
        );
    } catch {
      return;
    }
    for (const k of kids) {
      try {
        found.push(
          readFileSync(`/proc/${k}/cmdline`, 'utf8').split('\0').join(' ')
        );
      } catch {}
      walk(k);
    }
  };
  walk(pid);
  return found;
}

if (image) {
  const file = resolve(image);
  console.log(`${file} (${(statSync(file).size / 1048576).toFixed(0)} MB)`);
  chmodSync(file, 0o755);
  command = [file, '--remote-debugging-port={port}'];
} else console.log(label);

// A fresh profile: the packaged app keeps its settings under XDG_CONFIG_HOME
const home = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-linux-'));
const port = await freePort();
const [cmd, ...args] = command.map((a) => a.replaceAll('{port}', String(port)));
const child = spawn(cmd, args, {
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
const printed = () =>
  console.log(
    `--- what it printed ---\n${
      output.trim().split('\n').slice(-40).join('\n') || '(nothing)'
    }`
  );

for (let i = 0; i < 360 && !shown && !exited; i++) await sleep(250);
check(
  shown && !exited,
  'it starts and shows its window',
  exited
    ? `exited (code ${exited.code}, signal ${exited.signal})`
    : shown
      ? ''
      : 'nothing after 90 s'
);
if (!shown || exited) {
  printed();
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
let unsandboxedFlag = null;
if (page) {
  await sleep(2500);
  const info = await page.evaluate(async () => ({
    platform: window.paperwing?.platform,
    unsandboxed: window.paperwing?.unsandboxed,
    home: !!document.querySelector('.home-search')?.offsetParent,
    // (the title bar keeps clear of the window buttons: see app.css)
    controls: (() => {
      const r = navigator.windowControlsOverlay?.getTitlebarAreaRect?.();
      const bar = document.querySelector('#titlebar')?.getBoundingClientRect();
      const kept = document
        .querySelector('#win-controls')
        ?.getBoundingClientRect();
      return r && bar && kept
        ? {
            area: [Math.round(r.x), Math.round(r.width)],
            width: Math.round(innerWidth),
            barLeft: Math.round(
              parseFloat(
                getComputedStyle(document.querySelector('#titlebar'))
                  .paddingLeft
              )
            ),
            kept: Math.round(kept.width),
          }
        : null;
    })(),
  }));
  unsandboxedFlag = info.unsandboxed;
  check(
    info.platform === 'linux',
    'the app knows it is on Linux',
    info.platform
  );
  check(info.home, 'Home is drawn');
  if (info.controls) {
    const { area, width, barLeft, kept } = info.controls;
    const right = width - area[0] - area[1];
    check(
      barLeft >= area[0] && Math.abs(kept - right) <= 1,
      'the title bar keeps clear of the window buttons',
      JSON.stringify(info.controls)
    );
  }
  check(
    await page.evaluate(
      () => !!window.paperwing && typeof require === 'undefined'
    ),
    'the page has no Node access (context isolation)'
  );
  if (pkg) {
    const update = await page.evaluate(() => window.paperwing?.checkUpdate?.());
    check(
      update?.package === pkg && update?.auto === false,
      `it knows it was installed from a .${pkg} (its update notice downloads one)`,
      JSON.stringify(update)
    );
  }
  if (shots) {
    mkdirSync(shots, { recursive: true });
    const name =
      (pkg ?? (isAppImage ? 'appimage' : 'app')).toLowerCase() +
      (wayland ? '-wayland' : '');
    await page.screenshot({ path: join(shots, `${name}-home.png`) });
  }
}

if (sandbox !== 'skip') {
  const procs = descendants(child.pid);
  const renderers = procs.filter((c) => /--type=renderer/.test(c));
  const off = renderers.some((c) => /--no-sandbox/.test(c));
  const want = sandbox === 'auto' ? (usernsWorks() ? 'on' : 'off') : sandbox;
  check(
    renderers.length > 0 && (want === 'on' ? !off : off),
    `Chromium's sandbox is ${want}`,
    `${renderers.length} renderer(s), ${off ? 'without' : 'with'} the sandbox`
  );
  if (isAppImage)
    check(
      unsandboxedFlag === off,
      `the page is told the sandbox is ${off ? 'off' : 'on'} (a notice, once, when off)`,
      String(unsandboxedFlag)
    );
}

if (page)
  await page.evaluate(() => window.paperwing?.requestClose()).catch(() => {});
try {
  browser?.disconnect();
} catch {}
for (let i = 0; i < 60 && !exited; i++) await sleep(250);
check(!!exited, 'it quits when asked');
if (!exited) child.kill('SIGKILL');
if (failures) printed();
rmSync(home, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
