/**
 * Share (the Share button, Menu ▸ Share): the document goes out as a PDF
 * file, with no cloud in between:
 *
 * - email: a new email with the PDF attached, in the email app. On Windows
 *   through Simple MAPI (Outlook, Thunderbird…), on macOS by opening the
 *   file with the mail app, on Linux through xdg-email (Thunderbird,
 *   Evolution, KMail…); where the email app can't take an attachment that
 *   way (a web mail, the new Outlook) the PDF is copied and a mailto: link
 *   opens, so it's pasted into the email. A signature request (requests.cjs)
 *   comes with its recipient and message too
 * - sheet: the system's own sharing, Windows' share sheet (Outlook, Teams,
 *   WhatsApp, Phone Link, Nearby sharing…) or the macOS share menu
 *   (AirDrop, Mail, Messages, Notes…). Linux has none
 * - copy: the PDF on the clipboard as a file, pasted into an email, a chat
 *   or a folder
 * - reveal: the file in File Explorer / Finder / the file manager
 *
 * The file shared is the one on disk when the document is saved and
 * unchanged; otherwise a copy of the document as it is now, named after it,
 * in a folder of its own under the temp folder (kept a day: the app it was
 * shared with may read it later).
 *
 * On Windows a helper (native/win-share, paperwing-share.exe) does the share
 * sheet, the email and the clipboard. PAPERWING_SHARE_DRY_RUN (development
 * builds, the benches) writes what would be done to share-log.jsonl in
 * the profile instead of doing it.
 */
'use strict';

const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

/** Shared copies are kept this long (the app shared with may read later) */
const KEEP_MS = 24 * 60 * 60 * 1000;
/** Waiting for the helper's first line (the share sheet, the email app) */
const HELPER_TIMEOUT_MS = 20000;

/** Where the helper is: the app's resources once packaged, the build output
 *  in a development checkout. null off Windows */
function sharePath({
  platform = process.platform,
  packaged,
  resourcesPath,
  devRoot = __dirname,
} = {}) {
  if (platform !== 'win32') return null;
  const exe = 'paperwing-share.exe';
  if (packaged) return path.join(resourcesPath, 'share', exe);
  return path.join(devRoot, 'native', 'win-share', 'out', exe);
}

/** A file name for the copy: the document's, without what a file name
 *  can't hold, ending in .pdf */
function copyName(name) {
  let base = String(name ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (!/\.pdf$/i.test(base)) base = `${base || 'Document'}.pdf`;
  // (Windows' reserved names, and a sane length)
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) base = `_${base}`;
  if (base.length > 120) base = `${base.slice(0, 116).trim()}.pdf`;
  return base;
}

/** Lines ending as an email's do */
const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

/** Browsers: a mailto: link opening in one is a web mail */
const BROWSERS =
  /^(safari|google chrome|chrome|chromium|firefox|microsoft edge|edge|brave|arc|opera|vivaldi|orion|duckduckgo)/i;
/** macOS mail apps that open a PDF as a new email with it attached (with
 *  nothing else filled in) */
const MAC_MAIL_APPS = /^(mail|microsoft outlook|outlook|spark|airmail)/i;
/** macOS's own */
const APPLE_MAIL = /\/Mail\.app\/?$/;
/**
 * A new email in macOS's Mail with its recipient, subject and message, and
 * the PDF attached: the system's own "Compose email" sharing service, run by
 * osascript as JavaScript. It needs no permission to control Mail. Prints
 * "open", or why not.
 */
const MAC_COMPOSE = `
ObjC.import('AppKit');
function run(argv) {
  $.NSApplication.sharedApplication;
  var service = $.NSSharingService.sharingServiceNamed('com.apple.share.Mail.compose');
  if (service.isNil()) return 'no-service';
  var failed = false;
  ObjC.registerSubclass({
    name: 'PaperwingMailDelegate',
    protocols: ['NSSharingServiceDelegate'],
    methods: {
      'sharingService:didFailToShareItems:error:': {
        types: ['void', ['id', 'id', 'id']],
        implementation: function () { failed = true; },
      },
    },
  });
  var delegate = $.PaperwingMailDelegate.alloc.init;
  service.delegate = delegate;
  if (argv[1]) service.recipients = $([argv[1]]);
  service.subject = $(argv[2]);
  var items = $.NSMutableArray.alloc.init;
  items.addObject($(argv[3]));
  items.addObject($.NSURL.fileURLWithPath(argv[0]));
  if (!service.canPerformWithItems(items)) return 'no-account';
  service.performWithItems(items);
  for (var i = 0; i < 12 && !failed; i++)
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));
  return failed ? 'failed' : 'open';
}`;
/** Linux email apps (their .desktop file) that xdg-email gives an
 *  attachment to; with any other (a browser: a web mail) it would be lost */
/** How long xdg-email may take to fail before it counts as done */
const XDG_EMAIL_WAIT_MS = 3000;
const LINUX_MAIL_APPS =
  /(^|[.-])(thunderbird|betterbird|icedove|seamonkey|evolution|kmail2?|claws-mail)[^/]*\.desktop$/i;

/**
 * The environment for the system's own programs (xdg-email, xdg-mime and
 * the email app they start): inside an AppImage the AppImage's own
 * libraries and folders come first in it, which the system's programs
 * mustn't load.
 */
function hostEnv(env = process.env) {
  const appDir = env.APPDIR;
  if (!appDir) return env;
  const out = { ...env };
  for (const key of [
    'LD_LIBRARY_PATH',
    'PATH',
    'XDG_DATA_DIRS',
    'GSETTINGS_SCHEMA_DIR',
  ]) {
    if (!env[key]) continue;
    const kept = env[key].split(':').filter((p) => p && !p.startsWith(appDir));
    if (kept.length) out[key] = kept.join(':');
    else delete out[key];
  }
  return out;
}

/**
 * @param {{
 *   helper: string | null,
 *   tempDir: string,
 *   logFile?: string | null,
 *   platform?: string,
 *   shell: { openExternal: (url: string) => Promise<void>, showItemInFolder: (p: string) => void },
 *   mailApp?: () => Promise<{ name?: string, path?: string } | null>,
 *   shareMenu?: (file: string, win: any, at: { x: number, y: number }) => Promise<boolean>,
 *   clipboard?: { writeBuffer: (format: string, data: Buffer) => void,
 *     writeText?: (text: string) => void },
 *   run?: typeof spawn,
 *   exec?: typeof execFile,
 * }} deps
 */
function createSharing({
  helper,
  tempDir,
  logFile = null,
  platform = process.platform,
  shell,
  mailApp = async () => null,
  shareMenu,
  clipboard,
  run = spawn,
  exec = execFile,
}) {
  const root = path.join(tempDir, 'Paperwing Share');
  /** Helpers still running (a share sheet or an email open) */
  const running = new Set();

  async function log(entry) {
    await fsp.appendFile(logFile, `${JSON.stringify(entry)}\n`);
    return { ok: true, dryRun: true, ...entry.result };
  }

  /** Removes copies older than a day */
  async function sweep(now = Date.now()) {
    const dirs = await fsp
      .readdir(root, { withFileTypes: true })
      .catch(() => []);
    await Promise.all(
      dirs
        .filter((d) => d.isDirectory())
        .map(async (d) => {
          const dir = path.join(root, d.name);
          try {
            const { mtimeMs } = await fsp.stat(dir);
            if (now - mtimeMs > KEEP_MS)
              await fsp.rm(dir, { recursive: true, force: true });
          } catch {
            /* (gone already) */
          }
        })
    );
  }

  /** A copy of the document to share, named after it: its bytes, or a
   *  large one's `{ file }` (pieces.cjs) */
  async function writeCopy(name, data) {
    const dir = path.join(root, crypto.randomUUID());
    await fsp.mkdir(dir, { recursive: true });
    const file = path.join(dir, copyName(name));
    if (data.file) await fsp.copyFile(data.file, file);
    else await fsp.writeFile(file, Buffer.from(data));
    void sweep();
    return file;
  }

  /**
   * Runs the helper; resolves with its first JSON line ({"type":"open"}
   * while a share sheet or an email stays open), or an error
   */
  function runHelper(args) {
    return new Promise((resolve) => {
      if (!helper || !fs.existsSync(helper)) {
        resolve({ type: 'error', code: 'no-helper' });
        return;
      }
      let child;
      try {
        // (detached: a share sheet or an email still open goes on if
        // Paperwing quits)
        child = run(helper, args, {
          windowsHide: true,
          detached: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        child.unref();
      } catch {
        resolve({ type: 'error', code: 'failed' });
        return;
      }
      running.add(child);
      let buffer = '';
      let settled = false;
      const settle = (msg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(msg);
      };
      const timer = setTimeout(
        () => settle({ type: 'error', code: 'timeout' }),
        HELPER_TIMEOUT_MS
      );
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('{')) continue;
          try {
            settle(JSON.parse(line));
          } catch {
            /* (not a line of ours) */
          }
        }
      });
      child.on('error', () => settle({ type: 'error', code: 'failed' }));
      child.on('exit', () => {
        running.delete(child);
        settle({ type: 'error', code: 'failed' });
      });
    });
  }

  /** The file on the clipboard, as a file */
  async function copy(file) {
    if (logFile) return log({ action: 'copy', file });
    if (platform === 'win32') {
      const msg = await runHelper(['copy', '-File', file]);
      if (msg.type === 'copied') return { ok: true };
      // (no helper: PowerShell can put a file on the clipboard too)
      if (msg.code === 'no-helper') return copyWithPowerShell(file);
      return { ok: false, code: msg.code ?? 'failed' };
    }
    if (platform === 'darwin') {
      return new Promise((resolve) =>
        exec(
          'osascript',
          [
            '-e',
            'on run argv',
            '-e',
            'set the clipboard to (POSIX file (item 1 of argv))',
            '-e',
            'end run',
            file,
          ],
          { timeout: 10000 },
          (err) => resolve(err ? { ok: false, code: 'failed' } : { ok: true })
        )
      );
    }
    if (platform === 'linux' && clipboard) {
      // A file on the clipboard is its address in a uri-list (what file
      // managers, email apps and chats paste as a file)
      try {
        clipboard.writeBuffer(
          'text/uri-list',
          Buffer.from(`${pathToFileURL(file, { windows: false }).href}\r\n`)
        );
        return { ok: true };
      } catch {
        return { ok: false, code: 'failed' };
      }
    }
    return { ok: false, code: 'unsupported' };
  }

  /** Linux: the email app (its .desktop file), or null */
  function linuxMailApp() {
    return new Promise((resolve) =>
      exec(
        'xdg-mime',
        ['query', 'default', 'x-scheme-handler/mailto'],
        { timeout: 5000, env: hostEnv() },
        (err, out) => resolve(err ? null : String(out ?? '').trim() || null)
      )
    );
  }

  function copyWithPowerShell(file) {
    return new Promise((resolve) =>
      exec(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Sta',
          '-Command',
          'Set-Clipboard -LiteralPath $args[0]',
          file,
        ],
        { timeout: 15000, windowsHide: true },
        (err) => resolve(err ? { ok: false, code: 'failed' } : { ok: true })
      )
    );
  }

  /** The PDF copied and a mailto: link opened: pasted into the email */
  async function mailto(file, subject, { to, body }) {
    // (an @ stays as it is: some email apps don't read %40)
    const url = `mailto:${encodeURIComponent(to).replaceAll('%40', '@')}?subject=${encodeURIComponent(subject)}${
      body ? `&body=${encodeURIComponent(crlf(body))}` : ''
    }`;
    if (logFile)
      return log({
        action: 'email',
        via: 'mailto',
        file,
        url,
        result: { via: 'mailto' },
      });
    const copied = await copy(file);
    try {
      await shell.openExternal(url);
    } catch {
      return { ok: false, code: 'no-mail-app' };
    }
    return { ok: true, via: 'mailto', copied: copied.ok };
  }

  /** macOS's Mail, with everything filled in; false if it couldn't */
  function appleMail(file, subject, { to, body }) {
    return new Promise((resolve) =>
      exec(
        'osascript',
        ['-l', 'JavaScript', '-e', MAC_COMPOSE, file, to, subject, body],
        { timeout: 20000 },
        (err, out) => resolve(!err && String(out ?? '').trim() === 'open')
      )
    );
  }

  /** A new email with the file attached; `to` (one address) and `body` (the
   *  message, its lines ending in \n) for a signature request */
  async function email(file, subject, { to = '', body = '' } = {}) {
    const text = { to, body };
    /** What the benches read, when there's more than the file */
    const more = { ...(to ? { to } : {}), ...(body ? { body } : {}) };
    if (platform === 'win32') {
      if (logFile)
        return log({
          action: 'email',
          via: 'mapi',
          file,
          subject,
          ...more,
          result: { via: 'mapi' },
        });
      const msg = await runHelper([
        'mail',
        '-File',
        file,
        '-Subject',
        subject,
        ...(to ? ['-To', to] : []),
        ...(body ? ['-Body', crlf(body)] : []),
      ]);
      if (msg.type === 'open' || msg.type === 'sent')
        return { ok: true, via: 'mapi' };
      if (msg.type === 'cancelled')
        return { ok: true, via: 'mapi', cancelled: true };
      return mailto(file, subject, text);
    }
    if (platform === 'darwin') {
      const appInfo = await mailApp().catch(() => null);
      const name = appInfo?.name ?? '';
      if (appInfo?.path && MAC_MAIL_APPS.test(name) && !BROWSERS.test(name)) {
        if (logFile)
          return log({
            action: 'email',
            via: 'app',
            app: name,
            file,
            ...(to || body ? { subject, ...more } : {}),
            result: { via: 'app' },
          });
        if (
          (to || body) &&
          APPLE_MAIL.test(appInfo.path) &&
          (await appleMail(file, subject, text))
        )
          return { ok: true, via: 'app' };
        const opened = await new Promise((resolve) =>
          exec('open', ['-a', appInfo.path, file], { timeout: 15000 }, (err) =>
            resolve(!err)
          )
        );
        if (opened) {
          if (!body) return { ok: true, via: 'app' };
          // (it takes only the file: the message is pasted in)
          clipboard?.writeText?.(body);
          return { ok: true, via: 'app', messageCopied: true };
        }
      }
      return mailto(file, subject, text);
    }
    if (platform === 'linux') {
      const app = await linuxMailApp();
      if (app && LINUX_MAIL_APPS.test(app)) {
        if (logFile)
          return log({
            action: 'email',
            via: 'app',
            app,
            file,
            ...(to || body ? { subject, ...more } : {}),
            result: { via: 'app' },
          });
        // xdg-email runs the email app itself when it isn't open already,
        // and then lasts as long as it does: it's left running, and counts
        // as done unless it fails within a few seconds (waiting for it,
        // then falling back to mailto:, made a second email)
        const opened = await new Promise((resolve) => {
          let child;
          try {
            child = run(
              'xdg-email',
              [
                '--utf8',
                '--subject',
                subject,
                ...(body ? ['--body', body] : []),
                '--attach',
                file,
                ...(to ? [to] : []),
              ],
              { detached: true, stdio: 'ignore', env: hostEnv() }
            );
          } catch {
            resolve(false);
            return;
          }
          const timer = setTimeout(() => {
            child.unref?.();
            resolve(true);
          }, XDG_EMAIL_WAIT_MS);
          child.on('error', () => {
            clearTimeout(timer);
            resolve(false);
          });
          child.on('exit', (code) => {
            clearTimeout(timer);
            resolve(code === 0);
          });
        });
        if (opened) return { ok: true, via: 'app' };
      }
      return mailto(file, subject, text);
    }
    return mailto(file, subject, text);
  }

  /** The system's own sharing */
  async function sheet(file, title, win, at) {
    if (platform === 'win32') {
      if (logFile) return log({ action: 'sheet', file, title });
      const hwnd = win?.getNativeWindowHandle?.();
      const handle = hwnd
        ? hwnd.length >= 8
          ? hwnd.readBigUInt64LE(0)
          : BigInt(hwnd.readUInt32LE(0))
        : 0n;
      const msg = await runHelper([
        'share',
        '-File',
        file,
        '-Window',
        String(handle),
        '-Title',
        title,
      ]);
      if (msg.type === 'open' || msg.type === 'shared') return { ok: true };
      if (msg.type === 'cancelled') return { ok: true, cancelled: true };
      return { ok: false, code: msg.code ?? 'failed' };
    }
    if (platform === 'darwin' && shareMenu) {
      if (logFile) return log({ action: 'sheet', file, title, at });
      const shown = await shareMenu(file, win, at);
      return shown ? { ok: true } : { ok: false, code: 'failed' };
    }
    return { ok: false, code: 'unsupported' };
  }

  async function reveal(file) {
    if (logFile) return log({ action: 'reveal', file });
    shell.showItemInFolder(file);
    return { ok: true };
  }

  return {
    writeCopy,
    sweep,
    copy,
    email,
    sheet,
    reveal,
    /** What this system can share with (the menu shows these) */
    abilities: () => ({
      sheet: platform === 'win32' || (platform === 'darwin' && !!shareMenu),
      copy:
        platform === 'win32' ||
        platform === 'darwin' ||
        (platform === 'linux' && !!clipboard),
      email: true,
    }),
    /** Helpers still running (a share sheet or an email open) */
    running: () => running.size,
  };
}

module.exports = {
  createSharing,
  sharePath,
  copyName,
  hostEnv,
  KEEP_MS,
  MAC_COMPOSE,
};
