/**
 * "Make Paperwing the default PDF app" (Preferences), on the systems where
 * Paperwing may not be among the apps offered for PDFs:
 *  - Windows: only the user can choose the default app, in Windows
 *    Settings. The installer registers Paperwing there; the portable copy
 *    doesn't touch the registry until this is asked for. This registers the
 *    copy that's running, for this user, unless the installer's
 *    registration is in place, and opens Settings where the choice is made.
 *  - Linux: the .deb and .rpm bring a menu entry; an AppImage has none, so
 *    this writes one for it first. The default is then set with xdg-mime.
 *  - macOS always offers an app that says it opens PDFs: nothing to do here
 *    (Finder ▸ Get Info ▸ Change All).
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { hostEnv } = require('./share.cjs');

/** Paperwing's own PDF file type on Windows, also in build/installer.nsh.
 *  (The installer's older one, "PDF Document", is a name other apps use
 *  too, and one of them can take it over or delete it) */
const WIN_TYPE = 'Paperwing.Document';
const WIN_CAPABILITIES = 'Software\\Paperwing\\Capabilities';
const CLASSES = 'Software\\Classes';

const PDF = 'application/pdf';
/** The .deb's and .rpm's menu entry, and the one written for an AppImage */
const LINUX_ENTRY = 'paperwing.desktop';
const APPIMAGE_ENTRY = 'paperwing-appimage.desktop';

/** What registering `exe` writes under HKEY_CURRENT_USER: [key, name ('' is
 *  the key's own value), data, type] */
function windowsEntries(exe) {
  const command = `"${exe}" "%1"`;
  const icon = `${exe},0`;
  const type = `${CLASSES}\\${WIN_TYPE}`;
  const program = `${CLASSES}\\Applications\\Paperwing.exe`;
  return [
    [type, '', 'PDF Document'],
    [`${type}\\DefaultIcon`, '', icon],
    [`${type}\\shell\\open\\command`, '', command],
    // Open with: as an app for .pdf, and as a program that opens them
    [`${CLASSES}\\.pdf\\OpenWithProgids`, WIN_TYPE, '', 'REG_NONE'],
    [program, 'FriendlyAppName', 'Paperwing'],
    [`${program}\\DefaultIcon`, '', icon],
    [`${program}\\shell\\open\\command`, '', command],
    [`${program}\\SupportedTypes`, '.pdf', ''],
    // Settings ▸ Default apps
    [WIN_CAPABILITIES, 'ApplicationName', 'Paperwing'],
    [
      WIN_CAPABILITIES,
      'ApplicationDescription',
      'Free, open-source PDF editor',
    ],
    [WIN_CAPABILITIES, 'ApplicationIcon', icon],
    [`${WIN_CAPABILITIES}\\FileAssociations`, '.pdf', WIN_TYPE],
    ['Software\\RegisteredApplications', 'Paperwing', WIN_CAPABILITIES],
  ];
}

/** A program's path as an argument in a .desktop file's Exec: quoted, with
 *  the quotes' special characters escaped by a backslash, which is itself
 *  written twice, as in any value of the file */
function execArg(file) {
  const escaped = file.replace(/["`$\\%]/g, (c) => {
    if (c === '%') return '%%';
    return c === '\\' ? '\\\\\\\\' : `\\\\${c}`;
  });
  return `"${escaped}"`;
}

/** The menu entry for an AppImage */
function appImageEntry(appImage, icon) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Paperwing',
    'Comment=Free, open-source PDF editor',
    `Exec=${execArg(appImage)} %U`,
    `Icon=${icon.replace(/\\/g, '\\\\')}`,
    'Terminal=false',
    'Categories=Office;',
    `MimeType=${PDF};`,
    'StartupWMClass=paperwing',
    '',
  ].join('\n');
}

/**
 * Everything the outside world provides comes in as an option, so tests can
 * stand in for it.
 * @param {{
 *   platform?: string,
 *   release?: string,
 *   exe: string,
 *   linuxPackage?: string | null,
 *   appImage?: string | null,
 *   iconFile?: string,
 *   env?: Record<string, string | undefined>,
 *   home?: string,
 *   run: (cmd: string, args: string[], opts: object) => Promise<{ status: number | null, stdout: string }>,
 *   openExternal: (url: string) => Promise<void>,
 * }} o  `run` runs a program: its exit code and what it printed
 */
function createDefaultApp({
  platform = process.platform,
  release = os.release(),
  exe,
  linuxPackage = null,
  appImage = null,
  iconFile,
  env = process.env,
  home = os.homedir(),
  run,
  openExternal,
}) {
  const available =
    platform === 'win32' || (platform === 'linux' && !!linuxPackage);

  const reg = path.win32.join(
    env.SystemRoot || env.windir || 'C:\\Windows',
    'System32',
    'reg.exe'
  );
  const regRun = (args) =>
    run(reg, args, { encoding: 'utf8', windowsHide: true, timeout: 10000 });

  /** The installer's registration of this copy: 'User' or 'Machine', the
   *  one Settings shows it under; null when there's none, or it's another
   *  copy's. (A path reg.exe can't print in full doesn't match, and this
   *  copy is then registered for the user: harmless) */
  async function installed() {
    for (const [hive, whose] of [
      ['HKCU', 'User'],
      ['HKLM', 'Machine'],
    ]) {
      const command = await regRun([
        'query',
        `${hive}\\${CLASSES}\\${WIN_TYPE}\\shell\\open\\command`,
        '/ve',
      ]);
      if (command.status !== 0) continue;
      // (the user's own type hides the computer's)
      if (!command.stdout.toLowerCase().includes(`"${exe.toLowerCase()}"`))
        return null;
      const listed = await regRun([
        'query',
        `${hive}\\Software\\RegisteredApplications`,
        '/v',
        'Paperwing',
      ]);
      return listed.status === 0 ? whose : null;
    }
    return null;
  }

  async function makeWindows() {
    let whose = await installed();
    if (!whose) {
      for (const [key, name, data, type = 'REG_SZ'] of windowsEntries(exe)) {
        const r = await regRun([
          'add',
          `HKCU\\${key}`,
          ...(name ? ['/v', name] : ['/ve']),
          '/t',
          type,
          '/d',
          data,
          '/f',
        ]);
        if (r.status !== 0) return { ok: false };
      }
      whose = 'User';
    }
    // Windows 11 opens Paperwing's own page; Windows 10 the list of apps
    await openExternal(
      `ms-settings:defaultapps?registeredApp${whose}=Paperwing`
    );
    const build = Number(release.split('.')[2]) || 0;
    return { ok: true, next: build >= 22000 ? 'windows-11' : 'windows-10' };
  }

  /** The AppImage's menu entry: one that already starts it (the desktop's
   *  own integration writes one), or a new one */
  async function appImageMenuEntry() {
    const data = env.XDG_DATA_HOME || path.join(home, '.local', 'share');
    const dir = path.join(data, 'applications');
    await fsp.mkdir(dir, { recursive: true });
    for (const name of await fsp.readdir(dir)) {
      if (!name.endsWith('.desktop') || name === APPIMAGE_ENTRY) continue;
      const text = await fsp
        .readFile(path.join(dir, name), 'utf8')
        .catch(() => '');
      if (
        /^Exec=/m.test(text) &&
        text.match(/^Exec=.*$/m)[0].includes(appImage) &&
        /^MimeType=.*application\/pdf/m.test(text)
      )
        return name;
    }
    const icon = path.join(data, 'icons', 'paperwing-appimage.png');
    await fsp.mkdir(path.dirname(icon), { recursive: true });
    // (read and written: the file is inside the app's archive)
    await fsp.writeFile(icon, fs.readFileSync(iconFile));
    await fsp.writeFile(
      path.join(dir, APPIMAGE_ENTRY),
      appImageEntry(appImage, icon)
    );
    // Which apps open which files, for the file managers that ask it
    await run('update-desktop-database', [dir], {
      encoding: 'utf8',
      timeout: 15000,
      env: hostEnv(env),
    });
    return APPIMAGE_ENTRY;
  }

  async function makeLinux() {
    const opts = { encoding: 'utf8', timeout: 15000, env: hostEnv(env) };
    const entry =
      linuxPackage === 'AppImage' ? await appImageMenuEntry() : LINUX_ENTRY;
    await run('xdg-mime', ['default', entry, PDF], opts);
    // (what it prints is what counts: some desktops' tools fail quietly)
    const now = await run('xdg-mime', ['query', 'default', PDF], opts);
    return now.stdout.trim() === entry
      ? { ok: true, next: null }
      : { ok: false };
  }

  return {
    available,
    /** { ok, next }: `next` is what's left for the user to do */
    async make() {
      if (!available) return { ok: false };
      try {
        return await (platform === 'win32' ? makeWindows() : makeLinux());
      } catch {
        return { ok: false };
      }
    },
  };
}

module.exports = {
  createDefaultApp,
  windowsEntries,
  appImageEntry,
  execArg,
  WIN_TYPE,
  APPIMAGE_ENTRY,
};
