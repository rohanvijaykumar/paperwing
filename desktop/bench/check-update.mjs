/**
 * Self-update, everything short of installing: against a local test feed
 * announcing version 9.9.9, the app finds the update and announces it,
 * downloads nothing until Update is chosen, then downloads it, checks its
 * SHA-512 and offers a restart; Help ▸ Check for updates reports it.
 * In this test mode (PAPERWING_UPDATE_TEST_FEED) nothing is ever installed.
 *   node bench/check-update.mjs
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

// The Windows installer and the Linux AppImage update themselves; macOS,
// the portable build and Linux's .deb and .rpm show a "new version
// available" notice (src/tests/paperwing-updates.test.ts)
const linux = process.platform === 'linux';
if (process.platform !== 'win32' && !linux) {
  console.log('skipped: only Windows and the Linux AppImage update themselves');
  process.exit(0);
}

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures++;
};

// The feed: latest.yml and a stand-in installer
const installer = randomBytes(256 * 1024);
const sha512 = createHash('sha512').update(installer).digest('base64');
// (Linux: the feed electron-updater reads for an x64 AppImage)
const name = linux
  ? 'Paperwing-9.9.9-linux-x86_64.AppImage'
  : 'Paperwing-Setup-9.9.9-x64.exe';
const feedFile = linux ? '/latest-linux.yml' : '/latest.yml';
const latest = `version: 9.9.9
files:
  - url: ${name}
    sha512: ${sha512}
    size: ${installer.length}
path: ${name}
sha512: ${sha512}
releaseDate: '2026-10-14T00:00:00.000Z'
`;
const served = [];
const server = createServer((req, res) => {
  served.push(req.url);
  if (req.url.startsWith(feedFile)) {
    res.writeHead(200, { 'Content-Type': 'text/yaml' });
    res.end(latest);
  } else if (req.url.startsWith(`/${name}`)) {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': installer.length,
    });
    res.end(installer);
  } else {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const feed = `http://127.0.0.1:${server.address().port}/`;

// The updater's download folder (LOCALAPPDATA) goes to a temp folder too
const cache = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-updater-')
);
// (Linux: an AppImage knows where its own file is, APPIMAGE; a stand-in
// file here, which nothing replaces in this test mode. The download goes
// to XDG_CACHE_HOME)
const appImage = join(cache, 'Paperwing-old.AppImage');
if (linux) writeFileSync(appImage, randomBytes(64 * 1024));
const app = await launch({
  env: {
    PAPERWING_UPDATE_TEST_FEED: feed,
    LOCALAPPDATA: cache,
    ...(linux ? { APPIMAGE: appImage, XDG_CACHE_HOME: cache } : {}),
  },
});
const { page } = app;
const updaterLog = [];
const keep = (b) =>
  String(b)
    .split(String.fromCharCode(10))
    .filter((l) => /update/i.test(l))
    .forEach((l) => updaterLog.push(l.trim()));
app.child.stdout.on('data', keep);
app.child.stderr.on('data', keep);

// The launch check runs a few seconds after startup: it announces the
// update and downloads nothing until the user chooses Update
const toastText = () =>
  page.evaluate(
    () => document.querySelector('#update-toast')?.textContent ?? ''
  );
let toast = '';
for (let i = 0; i < 120 && !toast; i++) {
  await sleep(250);
  toast = await toastText();
}
check(
  served.some((u) => u.startsWith(feedFile)),
  'checked the feed'
);
check(
  /Paperwing 9\.9\.9 is available/.test(toast) && /Update/.test(toast),
  `update announced: "${toast}"`
);
await sleep(1500);
check(
  !served.some((u) => u.startsWith(`/${name}`)),
  'nothing downloaded before the user agrees'
);
check(
  await page.evaluate(() =>
    document.querySelector('#help-btn').classList.contains('has-update')
  ),
  'Help shows the update'
);
// Update: downloads (with progress), then offers the restart
await page.evaluate(() =>
  [...document.querySelectorAll('#update-toast button')]
    .find((b) => b.textContent.trim() === 'Update')
    .click()
);
toast = '';
for (let i = 0; i < 120 && !/ready to install/.test(toast); i++) {
  await sleep(250);
  toast = await toastText();
}
check(
  served.some((u) => u.startsWith(`/${name}`)),
  'Update downloads it'
);
check(
  /Paperwing 9\.9\.9 is ready to install/.test(toast),
  `restart offered: "${toast}"`
);

// Help ▸ Check for updates now reports it
await page.evaluate(() => document.querySelector('#update-toast')?.remove());
await page.evaluate(() => {
  document.querySelector('#help-btn').click();
});
await sleep(300);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu-item')]
    .find((b) => /Check for updates/.test(b.textContent))
    ?.click()
);
let manual = '';
for (let i = 0; i < 40 && !/ready to install/.test(manual); i++) {
  await sleep(250);
  manual = await page.evaluate(() =>
    [...document.querySelectorAll('#toasts .toast')]
      .map((t) => t.textContent)
      .join(' | ')
  );
}
check(
  /9\.9\.9 is ready to install/.test(manual),
  `manual check offers the restart again: "${manual}"`
);

if (failures || process.env.VERBOSE) {
  console.log('served:', served.join(' '));
  console.log('updater:', updaterLog.join(' || '));
}
await app.close();
server.close();
try {
  rmSync(cache, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
} catch {}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
