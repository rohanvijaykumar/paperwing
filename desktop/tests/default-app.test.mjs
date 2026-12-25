// Default PDF app (default-app.cjs): what it registers on Windows and when,
// and the menu entry an AppImage gets on Linux (with fakes for the system's
// programs). win-installer.ps1 and linux.yml run it for real, in CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createDefaultApp,
  windowsEntries,
  execArg,
  WIN_TYPE,
  APPIMAGE_ENTRY,
} = require('../default-app.cjs');

const EXE = 'D:\\My Tools\\Paperwing\\Paperwing.exe';
const TYPE_KEY = `Software\\Classes\\${WIN_TYPE}\\shell\\open\\command`;

/** Windows with these registry values ("HIVE\key|name" → data) */
function windows({
  values = {},
  release = '10.0.22631',
  addFails = false,
} = {}) {
  const added = [];
  const opened = [];
  const app = createDefaultApp({
    platform: 'win32',
    release,
    exe: EXE,
    env: { SystemRoot: 'C:\\Windows' },
    openExternal: async (url) => void opened.push(url),
    run: async (cmd, args) => {
      assert.equal(cmd, 'C:\\Windows\\System32\\reg.exe');
      if (args[0] === 'add') {
        added.push(args);
        return { status: addFails ? 1 : 0, stdout: '' };
      }
      const name = args[2] === '/ve' ? '' : args[3];
      const data = values[`${args[1]}|${name}`];
      return data === undefined
        ? { status: 1, stdout: '' }
        : {
            status: 0,
            stdout: `\r\n${args[1]}\r\n    (x)    REG_SZ    ${data}\r\n`,
          };
    },
  });
  return { app, added, opened };
}

test('Windows, portable: registers this copy for the user, then Settings', async () => {
  const { app, added, opened } = windows();
  assert.deepEqual(await app.make(), { ok: true, next: 'windows-11' });
  assert.equal(added.length, windowsEntries(EXE).length);
  assert.ok(added.every((a) => a[1].startsWith('HKCU\\')));
  assert.ok(added.every((a) => a.at(-1) === '/f'));
  // The path has a space: it's quoted wherever it's a command
  const commands = added.filter((a) => a[1].endsWith('\\command'));
  assert.equal(commands.length, 2);
  for (const c of commands) assert.ok(c.includes(`"${EXE}" "%1"`));
  assert.deepEqual(opened, [
    'ms-settings:defaultapps?registeredAppUser=Paperwing',
  ]);
});

test('Windows, installed: nothing is written, Settings opens at its page', async () => {
  for (const [hive, whose] of [
    ['HKCU', 'User'],
    ['HKLM', 'Machine'],
  ]) {
    const { app, added, opened } = windows({
      release: '10.0.19045',
      values: {
        // (Windows paths compare without case)
        [`${hive}\\${TYPE_KEY}|`]: `"${EXE.toUpperCase()}" "%1"`,
        [`${hive}\\Software\\RegisteredApplications|Paperwing`]: 'x',
      },
    });
    assert.deepEqual(await app.make(), { ok: true, next: 'windows-10' });
    assert.equal(added.length, 0);
    assert.deepEqual(opened, [
      `ms-settings:defaultapps?registeredApp${whose}=Paperwing`,
    ]);
  }
});

test('Windows: another copy’s registration is replaced by this one’s', async () => {
  const { app, added } = windows({
    values: {
      [`HKCU\\${TYPE_KEY}|`]: '"C:\\Old\\Paperwing.exe" "%1"',
      'HKCU\\Software\\RegisteredApplications|Paperwing': 'x',
      [`HKLM\\${TYPE_KEY}|`]: `"${EXE}" "%1"`,
      'HKLM\\Software\\RegisteredApplications|Paperwing': 'x',
    },
  });
  assert.equal((await app.make()).ok, true);
  assert.equal(added.length, windowsEntries(EXE).length);
});

test('Windows: a registry that can’t be written says so, without Settings', async () => {
  const { app, opened } = windows({ addFails: true });
  assert.deepEqual(await app.make(), { ok: false });
  assert.deepEqual(opened, []);
});

test('the installer writes the same names', () => {
  const nsh = readFileSync(
    new URL('../build/installer.nsh', import.meta.url),
    'utf8'
  );
  assert.match(nsh, new RegExp(`PW_OWN_PROGID "${WIN_TYPE}"`));
  assert.match(nsh, /PW_CAPABILITIES "Software\\Paperwing\\Capabilities"/);
});

/** Linux with a home of its own; `keeps`: xdg-mime does as it's told */
function linux({ linuxPackage, appImage = null, keeps = true, before } = {}) {
  const home = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-home-'));
  const icon = join(home, 'icon.png');
  writeFileSync(icon, 'png');
  const dir = join(home, '.local', 'share', 'applications');
  before?.(dir);
  let set = 'other.desktop';
  const ran = [];
  const app = createDefaultApp({
    platform: 'linux',
    exe: '/opt/Paperwing/paperwing',
    linuxPackage,
    appImage,
    iconFile: icon,
    env: {},
    home,
    openExternal: async () => assert.fail('nothing to open on Linux'),
    run: async (cmd, args) => {
      ran.push([cmd, ...args]);
      if (cmd === 'xdg-mime' && args[0] === 'default' && keeps) set = args[1];
      return { status: 0, stdout: args[0] === 'query' ? `${set}\n` : '' };
    },
  });
  return { app, dir, ran, done: () => rmSync(home, { recursive: true }) };
}

test('Linux, .deb and .rpm: their own menu entry becomes the default', async () => {
  const l = linux({ linuxPackage: 'deb' });
  assert.deepEqual(await l.app.make(), { ok: true, next: null });
  assert.deepEqual(l.ran[0], [
    'xdg-mime',
    'default',
    'paperwing.desktop',
    'application/pdf',
  ]);
  l.done();
});

test('Linux, AppImage: gets a menu entry that starts it', async () => {
  const l = linux({
    linuxPackage: 'AppImage',
    appImage: '/home/me/My Apps/Paperwing.AppImage',
  });
  assert.deepEqual(await l.app.make(), { ok: true, next: null });
  const entry = readFileSync(join(l.dir, APPIMAGE_ENTRY), 'utf8');
  assert.match(entry, /^Exec="\/home\/me\/My Apps\/Paperwing\.AppImage" %U$/m);
  assert.match(entry, /^MimeType=application\/pdf;$/m);
  // Again: the same one, not a second
  assert.equal((await l.app.make()).ok, true);
  assert.deepEqual(readdirSync(l.dir), [APPIMAGE_ENTRY]);
  l.done();
});

test('Linux, AppImage: one the desktop already added is used', async () => {
  const appImage = '/home/me/Applications/Paperwing.AppImage';
  const l = linux({
    linuxPackage: 'AppImage',
    appImage,
    before: (dir) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'appimagekit-paperwing.desktop'),
        `[Desktop Entry]\nExec=${appImage} %U\nMimeType=application/pdf;\n`
      );
    },
  });
  assert.equal((await l.app.make()).ok, true);
  assert.deepEqual(readdirSync(l.dir), ['appimagekit-paperwing.desktop']);
  l.done();
});

test('Linux: a default that didn’t change is a failure', async () => {
  const l = linux({ linuxPackage: 'rpm', keeps: false });
  assert.deepEqual(await l.app.make(), { ok: false });
  l.done();
});

test('awkward paths are escaped as .desktop files ask', () => {
  assert.equal(execArg('/a/100% "x"$y'), '"/a/100%% \\\\"x\\\\"\\\\$y"');
  assert.equal(execArg('/a\\b'), '"/a\\\\\\\\b"');
});

test('macOS, and Linux from source: not offered', async () => {
  const none = { exe: 'x', run: assert.fail, openExternal: assert.fail };
  for (const platform of ['darwin', 'linux']) {
    const app = createDefaultApp({ platform, ...none });
    assert.equal(app.available, false);
    assert.deepEqual(await app.make(), { ok: false });
  }
});
