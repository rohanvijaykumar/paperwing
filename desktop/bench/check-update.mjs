/**
 * Self-update, everything short of installing: against a local test feed
 * announcing version 9.9.9, the app finds the update and announces it,
 * downloads nothing until Update is chosen, then downloads it, checks its
 * SHA-512 and offers a restart; Help ▸ Check for updates reports it.
 * In this test mode (PAPERWING_UPDATE_TEST_FEED) nothing is ever installed.
 * A reply to a report waits too: Help's one dot stands for both.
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
// A report sent earlier, with a reply not read yet (the feed's server
// stands in for the relay and knows nothing of it: what's kept stays)
const profile = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-update-')
);
const at = '2026-12-06T09:00:00.000Z';
writeFileSync(
  join(profile, 'reports.json'),
  JSON.stringify([
    {
      issue: 101,
      url: 'https://github.com/rohanvijaykumar/paperwing/issues/101',
      reportId: 'r-update1',
      comment: false,
      summary: 'Bench: a reply not read yet',
      category: 'broken',
      sentAt: Date.parse('2026-12-05T12:00:00Z'),
      replies: [
        {
          id: 201,
          author: 'rohanvijaykumar',
          createdAt: at,
          updatedAt: at,
          text: 'Fixed in the next version.',
          url: 'https://github.com/rohanvijaykumar/paperwing/issues/101#issuecomment-201',
        },
      ],
    },
  ])
);
const app = await launch({
  profile,
  env: {
    PAPERWING_REPORT_URL: feed.replace(/\/$/, ''),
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
const helpLabel = () =>
  page.evaluate(() =>
    document.querySelector('#help-btn').getAttribute('aria-label')
  );
check(
  (await helpLabel()) === 'Help · Paperwing 9.9.9 is available · 1 new reply',
  `and the reply not read yet: "${await helpLabel()}"`
);
// Two dots, apart from each other and in their own colours: the update's is
// the one on its entry in the menu
/** Help's dots, and the one on the menu's Update entry (the menu open) */
const helpDots = () =>
  page.evaluate(() => {
    const help = document.querySelector('#help-btn');
    const dot = (pseudo) => {
      const s = getComputedStyle(help, pseudo);
      return s.content === 'none'
        ? null
        : { color: s.backgroundColor, top: parseFloat(s.top) };
    };
    const item = [...document.querySelectorAll('.menu-item')].find((b) =>
      b.textContent.includes('Update to Paperwing 9.9.9')
    );
    const own = item?.querySelector('.mi-dot');
    return {
      update: dot('::after'),
      reply: dot('::before'),
      entry: own ? getComputedStyle(own).backgroundColor : null,
      others: document.querySelectorAll('.menu-item .mi-dot').length,
    };
  });
await page.evaluate(() => window.paperwing.report.markSeen('r-update1'));
await page.evaluate(() => document.querySelector('#help-btn').click());
await page.waitForSelector('.menu-item .mi-dot', { timeout: 5000 });
const both = await helpDots();
check(
  both.update &&
    both.reply &&
    both.update.color !== both.reply.color &&
    both.reply.top - both.update.top >= 10,
  `a dot for each, in its own colour, not on top of each other: ${JSON.stringify(both)}`
);
check(
  both.entry === both.update?.color && both.others === 1,
  "the menu's Update entry has the update's dot"
);
await page.waitForFunction(() =>
  [...document.querySelectorAll('.menu-item')].some((b) =>
    b.textContent.includes('My reports')
  )
);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu-item')]
    .find((b) => b.textContent.includes('My reports'))
    .click()
);
await page
  .waitForFunction(
    () =>
      document.querySelector('#help-btn').getAttribute('aria-label') ===
        'Help · Paperwing 9.9.9 is available' &&
      document.querySelector('#help-btn').classList.contains('has-update'),
    { timeout: 10000 }
  )
  .then(() => check(true, 'the reply read: the dot stays for the update'))
  .catch(async () =>
    check(
      false,
      `the reply read: the dot stays for the update ("${await helpLabel()}")`
    )
  );
const left = await helpDots();
check(
  !left.reply && left.update?.color === both.update?.color,
  "only the update's dot is left"
);
await page.keyboard.press('Escape');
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
rmSync(profile, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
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
