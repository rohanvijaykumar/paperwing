/**
 * Paperwing — Electron main process.
 *
 * Serves the BentoPDF-based web app from the app:// protocol (so it runs fully
 * offline with the cross-origin isolation headers its WebAssembly needs), opens
 * PDFs passed by the OS, and gives the renderer a small file bridge.
 */
const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const crypto = require('node:crypto');
const { createPrinting } = require('./print.cjs');
const {
  createCerts,
  helperPath,
  relayAllowed,
  windowHandleOf,
} = require('./certs.cjs');
const dns = require('node:dns/promises');
const { createScanning } = require('./scan.cjs');
const { createReporting } = require('./report.cjs');
const { createDragOut } = require('./drag-out.cjs');
const { createDefaultApp } = require('./default-app.cjs');
const { copyName, createSharing, sharePath } = require('./share.cjs');
const { createRequests, mailOf, putBeside } = require('./requests.cjs');
const { readPolicies } = require('./policy.cjs');
const { registerBatch } = require('./batch.cjs');
const { createTsaLogins } = require('./tsa-logins.cjs');
const { writeAtomic, SaveError } = require('./save-file.cjs');
const { createPieces } = require('./pieces.cjs');
const { execFile } = require('node:child_process');

/** PAPERWING_TRACE=1 prints startup timings (ms since the process started) */
const trace = process.env.PAPERWING_TRACE
  ? (what) =>
      console.log(`[paperwing] ${Math.round(performance.now())} ms  ${what}`)
  : () => {};

const pkg = require('./package.json');

/* Policies: what an organization turned off on the computers it manages
   (policy.cjs, docs/ADMIN.md). Read while Electron starts; in force from
   the first window on. Development only: PAPERWING_POLICY_TEST names a JSON
   file to use instead (bench/check-policy.mjs). */
let policies = {};
/** Runs a system program: its exit code (null if it couldn't run) and what
 *  it printed */
const runProgram = (cmd, args, opts) =>
  new Promise((done) =>
    execFile(cmd, args, opts, (err, stdout) =>
      done({
        status: err ? (typeof err.code === 'number' ? err.code : null) : 0,
        stdout: String(stdout ?? ''),
      })
    )
  );
const policiesRead = readPolicies({
  platform: process.platform,
  run: runProgram,
  readFile: (file) => fs.readFileSync(file, 'utf8'),
  exists: (file) => fs.existsSync(file),
  env: process.env,
  user: (() => {
    try {
      return require('node:os').userInfo().username;
    } catch {
      return undefined;
    }
  })(),
  testFile: (!app.isPackaged && process.env.PAPERWING_POLICY_TEST) || undefined,
}).catch(() => ({}));

const SCHEME = 'app';
/** The workspace page (app.html), the only page given the file bridge */
const HOST = 'paperwing';
const ORIGIN = `${SCHEME}://${HOST}`;
/**
 * BentoPDF's tool pages, on an origin of their own so the same-origin policy
 * keeps them away from the workspace page and its bridge. The two talk only
 * via postMessage. (Keep in sync with src/reskin/origins.ts.)
 */
const TOOLS_HOST = 'tools';
/** The user manual (dist/manual), shown in its own window: static pages,
 *  on an origin of their own, with no bridge */
const MANUAL_HOST = 'manual';
const MANUAL_ORIGIN = `${SCHEME}://${MANUAL_HOST}`;
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

// Read aloud on Linux: Chromium speaks through speech-dispatcher (the
// system's voices: espeak-ng, Piper, RHVoice…) only when asked to
if (process.platform === 'linux')
  app.commandLine.appendSwitch('enable-speech-dispatcher');

/* ------------------------------------------------------------------ */
/* Portable mode: keep settings next to the executable                 */
/* ------------------------------------------------------------------ */

function portableDataDir() {
  const appDir = path.dirname(process.execPath);
  const beside = path.join(appDir, 'Paperwing Data');
  // An existing "Paperwing Data" folder always wins
  if (fs.existsSync(beside)) return beside;
  // The Windows zip is the portable build: anything that wasn't put there
  // by the installer (which leaves an uninstaller beside the exe) keeps its
  // settings next to itself, if that folder is writable
  if (process.platform !== 'win32') return null;
  if (fs.existsSync(path.join(appDir, `Uninstall ${app.getName()}.exe`)))
    return null;
  try {
    fs.mkdirSync(beside, { recursive: true });
    return beside;
  } catch {
    return null;
  }
}

const portableDir = app.isPackaged ? portableDataDir() : null;
if (portableDir) app.setPath('userData', portableDir);
// Development and benchmarks: a throwaway profile instead of the real one
if (!app.isPackaged && process.env.PAPERWING_USER_DATA)
  app.setPath('userData', process.env.PAPERWING_USER_DATA);

// Benchmarks on a desktop someone is using: PAPERWING_BENCH_OFFSCREEN keeps
// every window just past the right edge of the screens, out of the taskbar
// and never taking the focus. They still draw (the bench turns off
// Chromium's throttling of hidden windows) and take keys through DevTools.
if (!app.isPackaged && process.env.PAPERWING_BENCH_OFFSCREEN === '1') {
  app.on('browser-window-created', (_e, win) => {
    const away = () => {
      const right = Math.max(
        ...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width)
      );
      const b = win.getBounds();
      if (b.x < right + 100) win.setPosition(right + 400, 0);
    };
    win.setSkipTaskbar(true);
    away();
    // (a window placed again, or maximized, goes back off the screen)
    win.on('move', away);
    win.on('maximize', away);
    win.show = () => {
      away();
      win.showInactive();
    };
    win.focus = () => {};
    win.moveTop = () => {};
  });
}

/* ------------------------------------------------------------------ */
/* Single instance + files opened from the OS                          */
/* ------------------------------------------------------------------ */

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

let mainWindow = null;
let rendererReady = false;
/** Set once the renderer has dealt with unsaved documents */
let allowClose = false;
/** macOS: Cmd+Q is in progress, so quit once the window has closed */
let quitting = false;
const pendingFiles = [];
const pendingCommands = [];
/**
 * Files the user opened or saved through Paperwing. The renderer may only
 * write back to these, never to an arbitrary path.
 */
const knownPaths = new Set();
/**
 * Of those, the files the person gave Paperwing themselves: through an
 * open or save dialog, or the system opening a file with it (not a path
 * the page names: Recent and dropped files come from the page). Batch
 * actions may save beside these (batch.cjs).
 */
const givenPaths = new Set();
// (paths are case-insensitive on Windows only)
const pathKey = (p) =>
  process.platform === 'win32'
    ? path.resolve(p).toLowerCase()
    : path.resolve(p);

/** How this Linux build was installed: 'AppImage', 'deb' or 'rpm' (the
 *  .deb and .rpm carry resources/package-type), else null */
const linuxPackage = (() => {
  if (process.platform !== 'linux' || !app.isPackaged) return null;
  // (APPIMAGE alone isn't enough: programs an AppImage starts inherit it,
  // and this copy runs from inside the AppImage's own folder only if it
  // is the AppImage)
  const appDir = process.env.APPDIR;
  if (
    process.env.APPIMAGE &&
    appDir &&
    process.execPath.startsWith(path.join(appDir, path.sep))
  )
    return 'AppImage';
  try {
    const type = fs
      .readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8')
      .trim();
    return /^(deb|rpm)$/.test(type) ? type : null;
  } catch {
    return null;
  }
})();

/** The AppImage was started without Chromium's sandbox: its launcher does
 *  that only where the system won't let it run (Ubuntu 24.04 and later
 *  block the user namespaces it needs for apps without an AppArmor profile;
 *  the .deb brings one) */
const linuxUnsandboxed =
  linuxPackage === 'AppImage' && app.commandLine.hasSwitch('no-sandbox');

/** Preferences ▸ Default PDF app. The packaged app only: in development
 *  the program is Electron's own. Development and benchmarks: with
 *  PAPERWING_DEFAULT_APP_TEST the setting is there, and its answer is that
 *  JSON; nothing on the computer changes */
const defaultAppTest =
  !app.isPackaged && process.env.PAPERWING_DEFAULT_APP_TEST;
const defaultApp = defaultAppTest
  ? { available: true, make: async () => JSON.parse(defaultAppTest) }
  : app.isPackaged
    ? createDefaultApp({
        exe: process.execPath,
        linuxPackage,
        appImage: process.env.APPIMAGE,
        iconFile: path.join(__dirname, 'build', 'icon-linux.png'),
        run: runProgram,
        openExternal: (url) => shell.openExternal(url),
      })
    : { available: false, make: async () => ({ ok: false }) };

const isPdfPath = (p) =>
  typeof p === 'string' && /\.pdf$/i.test(p) && fs.existsSync(p);

/** A file the user opened (or saved) through Paperwing: it may be written
 *  back to, and it goes on the OS's recent documents (the taskbar jump list
 *  on Windows, the Dock menu and File ▸ Open Recent on macOS) */
function openedPath(filePath) {
  knownPaths.add(pathKey(filePath));
  if (process.platform === 'win32') rememberRecent(filePath);
  else if (IS_MAC) app.addRecentDocument(filePath);
}

/* Recent files in the taskbar jump list (Windows) --------------------- */

// Windows' own recent documents keep one shortcut per file *name*, so files
// that share one (versions of a document kept in different folders, say)
// replaced each other and the jump list
// showed just the last. Paperwing keeps its own list instead, and names
// same-named files by their folder, as its tabs do.

const RECENT_MAX = 10;
const recentFile = () =>
  path.join(app.getPath('userData'), 'recent-files.json');

function readRecent() {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function rememberRecent(filePath) {
  const key = pathKey(filePath);
  const list = [
    filePath,
    ...readRecent().filter((p) => pathKey(p) !== key),
  ].slice(0, 30);
  try {
    fs.writeFileSync(recentFile(), JSON.stringify(list));
  } catch {
    /* read-only profile: the jump list just doesn't change */
  }
  // (once for files opened together, or a session restored)
  clearTimeout(jumpListTimer);
  jumpListTimer = setTimeout(() => updateJumpList(), 1500);
}
let jumpListTimer;

/** For files that share a name: the fewest trailing folders that tell each
 *  apart ("Acme Corp", "Globex › Product Manager"); '' for unique names */
function folderHints(paths) {
  const hints = paths.map(() => '');
  const groups = new Map();
  paths.forEach((p, i) => {
    const name = path.basename(p).toLowerCase();
    groups.set(name, [...(groups.get(name) ?? []), i]);
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const dirs = group.map((i) =>
      path
        .dirname(paths[i])
        .split(/[\\/]+/)
        .filter(Boolean)
    );
    // Folders all of them end with say nothing: leave them out
    let common = 0;
    while (
      dirs.every((d) => d.length > common) &&
      dirs.every(
        (d) =>
          d[d.length - 1 - common].toLowerCase() ===
          dirs[0][dirs[0].length - 1 - common].toLowerCase()
      )
    )
      common++;
    const trimmed = dirs.map((d) => d.slice(0, d.length - common));
    const tail = (d, n) => d.slice(-n).join(' › ').toLowerCase();
    group.forEach((i, g) => {
      const d = trimmed[g];
      let n = 1;
      while (
        n < d.length &&
        trimmed.some((o, h) => h !== g && tail(o, n) === tail(d, n))
      )
        n++;
      hints[i] = d.slice(-n).join(' › ');
    });
  }
  return hints;
}

function updateJumpList(list = readRecent()) {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  // Entries the user removed from the jump list must stay out of it
  // (Windows refuses the whole list otherwise)
  const removed = new Set(
    (app.getJumpListSettings().removedItems ?? []).map((item) => item.args)
  );
  const files = list
    .filter((p) => isPdfPath(p))
    .map((p) => ({ p, args: `"${p}"` }))
    .filter(({ args }) => !removed.has(args))
    .slice(0, RECENT_MAX);
  const hints = folderHints(files.map(({ p }) => p));
  const items = files.map(({ p, args }, i) => ({
    type: 'task',
    title:
      path.basename(p, path.extname(p)) + (hints[i] ? ` (${hints[i]})` : ''),
    description: p,
    program: process.execPath,
    args,
    iconPath: process.execPath,
    iconIndex: 0,
  }));
  try {
    // Never null: that brings back Windows' own list, the one we replace
    app.setJumpList(
      items.length ? [{ type: 'custom', name: 'Recent', items }] : []
    );
  } catch {
    /* the jump list is a nicety */
  }
}

function clearRecent() {
  try {
    fs.rmSync(recentFile(), { force: true });
  } catch {
    /* nothing to clear */
  }
  app.clearRecentDocuments();
  updateJumpList([]);
}

/** The PDFs named on a command line, relative to the folder it ran in */
function pdfArgs(argv, cwd = process.cwd()) {
  const links = [];
  const files = argv
    .slice(app.isPackaged ? 1 : 2)
    .map((p) => {
      if (typeof p !== 'string') return p;
      // (Linux file managers may pass file:// URLs: the .desktop file's %U)
      if (/^file:\/\//i.test(p))
        try {
          return fileURLToPath(p);
        } catch {
          return null;
        }
      // Other links (a PDF on a network share, smb://…) can't be read
      // here: the user is told, not left wondering
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) {
        if (/\.pdf$/i.test(p)) links.push(p);
        return null;
      }
      return path.resolve(cwd, p);
    })
    .filter(isPdfPath);
  if (links.length)
    void app
      .whenReady()
      .then(() =>
        dialog.showErrorBox(
          'Could not open file',
          `${links.join('\n')}\n\nPaperwing opens files on this computer. Copy the file here first, or open it from the network folder once your file manager has connected to it.`
        )
      );
  return files;
}

/** The startup is done and the first window was made */
let started = false;

async function sendFile(filePath) {
  if (!mainWindow || !rendererReady) {
    pendingFiles.push(filePath);
    // macOS: a file opened while the app runs with no window (not while
    // it's starting: the first window comes once the policies are read)
    if (!mainWindow && started) createWindow();
    return;
  }
  try {
    const data = await contentsOf(filePath);
    openedPath(filePath);
    givenPaths.add(filePath);
    mainWindow.webContents.send('paperwing:open-file', {
      path: filePath,
      name: path.basename(filePath),
      data,
    });
  } catch (err) {
    dialog.showErrorBox('Could not open file', `${filePath}\n\n${err.message}`);
  }
}

pendingFiles.push(...pdfArgs(process.argv));

app.on('second-instance', (_e, argv, workingDirectory) => {
  // (a file named relative to where the second copy was started)
  pdfArgs(argv, workingDirectory || process.cwd()).forEach(sendFile);
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// macOS: Finder "Open With", dock drops
app.on('open-file', (e, filePath) => {
  e.preventDefault();
  if (isPdfPath(filePath)) sendFile(filePath);
});

/* ------------------------------------------------------------------ */
/* app:// protocol                                                     */
/* ------------------------------------------------------------------ */

// A standard scheme, so each host is its own origin: app://paperwing (the
// workspace) and app://tools (tool pages) can't script each other.
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
]);

const WEB_ROOT = app.isPackaged
  ? path.join(process.resourcesPath, 'web')
  : path.resolve(__dirname, '..', 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.icc': 'application/vnd.iccprofile',
  '.data': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.gz': 'application/gzip',
  '.zip': 'application/zip',
  // Python packages of the bundled PyMuPDF engine
  '.whl': 'application/zip',
};

const SECURITY_HEADERS = {
  // Same isolation policy as upstream's nginx config: enables
  // SharedArrayBuffer for the multi-threaded WebAssembly engines. Both
  // origins send it; the workspace delegates isolation to its cross-origin
  // tool frames (allow="cross-origin-isolated"), which CORP lets it embed.
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
};

const APP_PAGE = path.join(WEB_ROOT, 'app.html');

function resolveRequestPath(url) {
  let host;
  let pathname;
  try {
    const parsed = new URL(url);
    host = parsed.host;
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null; // malformed URL
  }
  if (host === MANUAL_HOST) return resolveManualPath(pathname);
  if (host !== HOST && host !== TOOLS_HOST) return null;
  if ((pathname === '/' || pathname === '') && host === HOST)
    pathname = '/app.html';
  let file = path.normalize(path.join(WEB_ROOT, pathname));
  // Path traversal: must stay inside the web folder
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + path.sep)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, 'index.html');
  } else if (!path.extname(file) && fs.existsSync(`${file}.html`)) {
    file = `${file}.html`;
  }
  // Each origin serves only its own pages: tool pages never run on the
  // workspace origin (where the bridge is), nor the workspace on the tools one
  if (/\.html?$/i.test(file) && (file === APP_PAGE) !== (host === HOST))
    return null;
  return file;
}

/** app://manual/… is the manual's folder, and nothing else */
function resolveManualPath(pathname) {
  const root = path.join(WEB_ROOT, 'manual');
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  let file = path.normalize(path.join(root, pathname));
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, 'index.html');
  } else if (!path.extname(file) && fs.existsSync(`${file}.html`)) {
    file = `${file}.html`;
  }
  return file;
}

/* ------------------------------------------------------------------ */
/* Relay for timestamp and certificate servers                         */
/* ------------------------------------------------------------------ */

/**
 * Timestamping and digital signatures contact timestamp authorities and the
 * servers that publish certificates. Those don't allow requests from web
 * pages (no CORS), so in a browser BentoPDF goes through a proxy configured
 * at build time (VITE_CORS_PROXY_URL). Here the app is that proxy: tool
 * pages ask app://tools/__relay?url=… and the request goes out from the
 * main process. Only tool pages can reach it (it's on their origin, inside
 * the app), only for http(s), GET or POST, and size- and time-limited.
 */
const RELAY_PATH = '/__relay';
const RELAY_MAX_BYTES = 4 * 1024 * 1024;
const RELAY_TIMEOUT_MS = 30000;
const relayLocalForTests =
  !app.isPackaged && process.env.PAPERWING_TEST_RELAY_LOCAL === '1';

// Custom timestamp servers' logins (tsa-logins.cjs): added by the relay to
// requests for exactly that address, never logged
const tsaLoginsFile = () =>
  path.join(app.getPath('userData'), 'timestamp-servers.json');
const tsaLogins = createTsaLogins({
  read: () => fsp.readFile(tsaLoginsFile(), 'utf8').catch(() => null),
  write: (text) => writeAtomic(tsaLoginsFile(), text),
  safeStorage,
});

function isRelayRequest(url) {
  try {
    const u = new URL(url);
    return u.host === TOOLS_HOST && u.pathname === RELAY_PATH;
  } catch {
    return false;
  }
}

/** A request to a timestamp or certificate server, from the main process
 *  (http(s), GET or POST, size- and time-limited, never this computer).
 *  Resolves with { status, contentType, body } or { error, status } */
async function relayFetch(url, method, contentType, body) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return { error: 'Bad URL', status: 400 };
  }
  if (!/^https?:$/.test(target.protocol))
    return { error: 'Bad URL', status: 400 };
  // Timestamp and certificate servers are on the internet: not this
  // computer or the cloud metadata address (the tests' own servers can be,
  // in a development build)
  if (!relayLocalForTests && !(await relayAllowed(target.hostname, dns.lookup)))
    return { error: 'Not allowed', status: 403 };
  if (method !== 'GET' && method !== 'POST')
    return { error: 'Method not allowed', status: 405 };
  if (body && body.length > RELAY_MAX_BYTES)
    return { error: 'Too large', status: 413 };
  // A custom timestamp server (the user's own): its login, if it has one.
  // Not followed through a redirect, which could take the login elsewhere
  const custom = await tsaLogins.forRequest(target.href);
  trace(
    `relay ${method} ${target.href}${custom?.headers ? ' (with login)' : ''}`
  );
  try {
    const res = await net.fetch(target.href, {
      method,
      headers: {
        ...(contentType ? { 'Content-Type': contentType } : {}),
        ...(custom?.headers ?? {}),
      },
      body: method === 'POST' ? body : null,
      redirect: custom ? 'error' : 'follow',
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
    if (custom) tsaLogins.noteStatus(target.href, res.status);
    // Read up to the limit (not a whole endless response first)
    const parts = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > RELAY_MAX_BYTES)
        return { error: 'Response too large', status: 502 };
      parts.push(Buffer.from(chunk));
    }
    return {
      status: res.status,
      contentType:
        res.headers.get('Content-Type') || 'application/octet-stream',
      body: Buffer.concat(parts),
    };
  } catch (err) {
    // (a redirect, refused: the login could have gone elsewhere)
    if (custom)
      tsaLogins.noteStatus(
        target.href,
        /redirect/i.test(String(err?.message ?? err))
          ? 'redirect'
          : 'unreachable'
      );
    return { error: `Relay failed: ${err?.message ?? err}`, status: 502 };
  }
}

async function relay(request) {
  const deny = (status, text) =>
    new Response(text, {
      status,
      headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS },
    });
  const target = new URL(request.url).searchParams.get('url') || '';
  const body =
    request.method === 'POST' ? Buffer.from(await request.arrayBuffer()) : null;
  const res = await relayFetch(
    target,
    request.method,
    request.headers.get('Content-Type'),
    body
  );
  if (res.error) return deny(res.status, res.error);
  return new Response(res.body, {
    status: res.status,
    headers: { 'Content-Type': res.contentType, ...SECURITY_HEADERS },
  });
}

/* ------------------------------------------------------------------ */
/* Engines downloaded on first use                                     */
/* ------------------------------------------------------------------ */

// Large engine files (LibreOffice, ~77 MB) aren't shipped in the installer.
// The first time a tool requests one, it's downloaded from this project's
// GitHub Releases, cached in the user data folder and served from there.
let engines = { tag: '', files: [] };
try {
  engines = require('./engines.json');
} catch {
  /* dev run without a desktop build: all engine files are in ../dist */
}
const ENGINE_DIR = () =>
  path.join(app.getPath('userData'), 'engines', engines.tag);
const engineDownloads = new Map();

function engineUrl(name) {
  const base =
    process.env.PAPERWING_ENGINE_BASE ||
    `https://github.com/${pkg.paperwing.repository}/releases/download/${engines.tag}`;
  return `${base.replace(/\/$/, '')}/${name}`;
}

/** Downloads an engine file into the cache and checks its SHA-256 */
async function fetchEngine(entry) {
  const cached = path.join(ENGINE_DIR(), entry.name);
  const tmp = `${cached}.part`;
  await fsp.mkdir(ENGINE_DIR(), { recursive: true });
  // A download that stalls fails (and can be tried again) instead of
  // hanging for good
  const abort = new AbortController();
  let idle;
  const stillGoing = () => {
    clearTimeout(idle);
    idle = setTimeout(() => abort.abort(new Error('Download stalled')), 60000);
  };
  stillGoing();
  const res = await net
    .fetch(engineUrl(entry.name), { signal: abort.signal })
    .catch((err) => {
      clearTimeout(idle);
      throw err;
    });
  if (!res.ok || !res.body) {
    clearTimeout(idle);
    throw new Error(`HTTP ${res.status}`);
  }
  const hash = crypto.createHash('sha256');
  let received = 0;
  const check = new Transform({
    transform(chunk, _enc, done) {
      stillGoing();
      hash.update(chunk);
      received += chunk.length;
      engineProgress(entry, received);
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(res.body),
      check,
      fs.createWriteStream(tmp)
    );
    if (hash.digest('hex') !== entry.sha256)
      throw new Error('Checksum mismatch');
    await fsp.rename(tmp, cached);
  } catch (err) {
    await fsp.rm(tmp, { force: true });
    throw err;
  } finally {
    clearTimeout(idle);
  }
}

/** One download per file, however many requests ask for it */
function downloadEngine(entry) {
  if (!engineDownloads.has(entry.name)) {
    const job = fetchEngine(entry).finally(() =>
      engineDownloads.delete(entry.name)
    );
    engineDownloads.set(entry.name, job);
  }
  return engineDownloads.get(entry.name);
}

/** Tells the app how the first-use download is going (shown as a toast) */
const engineReceived = new Map();
function engineProgress(entry, received) {
  engineReceived.set(entry.name, received);
  const total = engines.files.reduce((n, f) => n + f.size, 0);
  const got = [...engineReceived.values()].reduce((n, v) => n + v, 0);
  mainWindow?.webContents.send('paperwing:engine-progress', {
    percent: Math.min(100, Math.floor((got / total) * 100)),
  });
}

let engineErrorShown = false;
function engineFailed(err) {
  console.error('Engine download failed:', err);
  engineReceived.clear();
  mainWindow?.webContents.send('paperwing:engine-progress', { error: true });
  if (engineErrorShown || !mainWindow) return;
  engineErrorShown = true;
  dialog
    .showMessageBox(mainWindow, {
      type: 'warning',
      message: "Couldn't download the Office conversion engine",
      detail:
        'Converting Word, Excel and PowerPoint files needs a one-time download (about 75 MB). ' +
        'Check your internet connection and try the tool again.',
    })
    .finally(() => (engineErrorShown = false));
}

/** Response for an on-demand engine file, downloading it first if needed */
async function serveEngineFile(entry, headers) {
  const cached = path.join(ENGINE_DIR(), entry.name);
  if (!fs.existsSync(cached)) {
    try {
      // Only verified bytes ever reach the page
      await downloadEngine(entry);
    } catch (err) {
      engineFailed(err);
      return new Response('Engine download failed', { status: 503, headers });
    }
  }
  headers.set('Content-Length', String(entry.size));
  const res = await net.fetch(pathToFileURL(cached).toString());
  return new Response(res.body, { status: 200, headers });
}

/** Removes engine downloads left over from older versions */
async function pruneOldEngines() {
  const root = path.join(app.getPath('userData'), 'engines');
  const dirs = await fsp.readdir(root).catch(() => []);
  await Promise.all(
    dirs
      .filter((d) => d !== engines.tag)
      .map((d) => fsp.rm(path.join(root, d), { recursive: true, force: true }))
  );
}

function registerProtocol() {
  protocol.handle(SCHEME, async (request) => {
    if (isRelayRequest(request.url)) return relay(request);
    const file = resolveRequestPath(request.url);
    if (!file) return new Response('Not found', { status: 404 });
    const headers = new Headers({
      'Content-Type':
        MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      ...SECURITY_HEADERS,
    });
    if (!fs.existsSync(file)) {
      const rel = path.relative(WEB_ROOT, file).split(path.sep).join('/');
      const entry = engines.files.find((f) => f.path === rel);
      if (entry) return serveEngineFile(entry, headers);
      return new Response('Not found', { status: 404 });
    }
    const res = await net.fetch(pathToFileURL(file).toString());
    const length = res.headers.get('Content-Length');
    if (length) headers.set('Content-Length', length);
    return new Response(res.body, { status: 200, headers });
  });
}

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

const TITLEBAR_HEIGHT = 40;

/**
 * The window is created hidden and shown once it has painted and the app has
 * rendered its first screen, so it appears fully drawn, with no launch screen.
 */
let windowPainted = false;

function revealMainWindow() {
  if (!mainWindow || mainWindow.isVisible()) return;
  if (!windowPainted || !rendererReady) return;
  // Maximized last time: maximizing shows it, already filling the screen
  if (startMaximized) mainWindow.maximize();
  else mainWindow.show();
  mainWindow.focus();
  trace('main window shown');
}

/** Title bar colours matching the app's light/dark chrome */
function chromeColors() {
  return nativeTheme.shouldUseDarkColors
    ? { color: '#1a1a1a', symbolColor: '#d0d0d0' }
    : { color: '#f3f3f3', symbolColor: '#4b4b4b' };
}

nativeTheme.on('updated', () => {
  if (!mainWindow) return;
  const { color, symbolColor } = chromeColors();
  mainWindow.setBackgroundColor(color);
  if (!IS_MAC) {
    mainWindow.setTitleBarOverlay({
      color,
      symbolColor,
      height: TITLEBAR_HEIGHT,
    });
  }
});

/* Window size and place, remembered between runs ------------------- */

/** The smallest the window goes, so it fits every Snap layout and Mac
 *  tile: a quarter of a 1920×1080 screen at 175% (548×284), half of a
 *  portrait screen at 150% (360 wide), a quarter of a 13" MacBook set to
 *  Larger Text (512×314), thirds, Split View, Stage Manager. Microsoft asks
 *  for 500 at most, ideally 330 (learn.microsoft.com, "Support snap
 *  layouts"); Teams goes to 360. Below 720 wide the layout folds up, and
 *  again below 480 (app.css, "Small windows") */
const MIN_WIDTH = 360;
const MIN_HEIGHT = 280;

const windowStateFile = () =>
  path.join(app.getPath('userData'), 'window-state.json');
/** Set from the saved state; revealMainWindow maximizes instead of showing */
let startMaximized = false;

/** Where the window was last time, if that's still on a connected screen */
function savedWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    const { x, y, width, height } = s.bounds ?? {};
    if (![x, y, width, height].every(Number.isFinite)) return null;
    // Enough of its top edge on some screen to grab it (screens change:
    // a laptop away from its monitor)
    const reachable = screen.getAllDisplays().some(({ workArea: a }) => {
      const left = Math.max(x, a.x);
      const right = Math.min(x + width, a.x + a.width);
      return right - left >= 120 && y >= a.y - 8 && y + 40 <= a.y + a.height;
    });
    if (!reachable) return null;
    return {
      bounds: {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(Math.round(width), MIN_WIDTH),
        height: Math.max(Math.round(height), MIN_HEIGHT),
      },
      maximized: !!s.maximized,
    };
  } catch {
    return null; // first run, or an unreadable file
  }
}

/** Saves the window's place after it moves or resizes, and when it closes */
function rememberWindowState(win) {
  let timer = null;
  let maximized = win.isMaximized();
  const save = () => {
    clearTimeout(timer);
    if (win.isDestroyed()) return;
    // Minimized says nothing about how it should come back
    if (!win.isMinimized()) maximized = win.isMaximized() || win.isFullScreen();
    try {
      fs.writeFileSync(
        windowStateFile(),
        JSON.stringify({ bounds: win.getNormalBounds(), maximized })
      );
    } catch {
      /* read-only profile: start at the default size next time */
    }
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  };
  for (const event of [
    'resize',
    'move',
    'maximize',
    'unmaximize',
    'enter-full-screen',
    'leave-full-screen',
  ])
    win.on(event, later);
  win.on('close', save);
}

/** Windows at fractional scaling (125%) sizes a hidden-title-bar window a
 *  few pixels larger than asked, so the window grew a little on every
 *  restart: take the difference off */
function placeWindow(win, bounds) {
  win.setBounds(bounds);
  const got = win.getBounds();
  const dw = got.width - bounds.width;
  const dh = got.height - bounds.height;
  if (dw || dh)
    win.setBounds({
      ...bounds,
      width: bounds.width - dw,
      height: bounds.height - dh,
    });
}

/** The first time: 1400×900, or the screen if that's smaller (a 1366×768
 *  laptop) */
function firstRunSize() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1400, width), height: Math.min(900, height) };
}

/** Packaged apps use the executable's icon (Linux has none: there the
 *  window gets it, for desktops that don't match it to a .desktop file) */
function windowIcon() {
  if (app.isPackaged && process.platform !== 'linux') return undefined;
  return path.join(
    __dirname,
    'build',
    process.platform === 'win32'
      ? 'icon.ico'
      : process.platform === 'linux'
        ? 'icon-linux.png'
        : 'icon.png'
  );
}

function createWindow() {
  const saved = savedWindowState();
  startMaximized = !!saved?.maximized;
  mainWindow = new BrowserWindow({
    ...(saved ? saved.bounds : firstRunSize()),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    // Hidden until the first screen is drawn (see revealMainWindow)
    show: false,
    title: 'Paperwing',
    backgroundColor: chromeColors().color,
    titleBarStyle: 'hidden',
    ...(IS_MAC
      ? { trafficLightPosition: { x: 14, y: 13 } }
      : { titleBarOverlay: { ...chromeColors(), height: TITLEBAR_HEIGHT } }),
    icon: windowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // Tools keep working at full speed while the window is minimized,
      // covered or hidden (#99): no slowed timers or animation frames
      backgroundThrottling: false,
      // Linux AppImage started without Chromium's sandbox (the page says
      // so once: see linuxUnsandboxed), and the policies in force, for the
      // page to follow (main.cjs enforces them too)
      ...(linuxUnsandboxed ||
      defaultApp.available ||
      Object.keys(policies).length
        ? {
            additionalArguments: [
              ...(linuxUnsandboxed ? ['--paperwing-unsandboxed'] : []),
              ...(defaultApp.available ? ['--paperwing-default-app'] : []),
              ...(Object.keys(policies).length
                ? [
                    `--paperwing-policies=${encodeURIComponent(JSON.stringify(policies))}`,
                  ]
                : []),
            ],
          }
        : {}),
    },
  });

  if (saved) placeWindow(mainWindow, saved.bounds);
  rememberWindowState(mainWindow);
  // Let the app ask about unsaved documents before the window closes
  mainWindow.on('close', (e) => {
    if (allowClose || !rendererReady) return;
    e.preventDefault();
    mainWindow.webContents.send('paperwing:close-requested');
  });
  mainWindow.on('closed', () => {
    watchFiles([]);
    void pieces?.abandon();
    mainWindow = null;
    rendererReady = false;
    allowClose = false;
    if (quitting) app.quit();
    // The manual alone would keep Paperwing running, and starting it again
    // would show nothing. (A Mac app outlives its windows: it stays there.)
    else if (!IS_MAC && manualWindow && !manualWindow.isDestroyed())
      manualWindow.close();
  });
  // Full screen on a Mac hides the window buttons: the title bar stops
  // keeping room for them (#62). A Mac resizes the window as its full-screen
  // animation starts, and already says it's full screen (or not) then;
  // 'enter-full-screen' and 'leave-full-screen' only come at the end, 0.7
  // to 1 s later, so the title bar moved after the window had (and, leaving,
  // the buttons came back over the Home button for a moment)
  let fullScreenSent = null;
  const sendFullScreen = (always = false) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const on = mainWindow.isFullScreen();
    if (on === fullScreenSent && !always) return;
    fullScreenSent = on;
    mainWindow.webContents.send('paperwing:full-screen', on);
  };
  for (const event of [
    'will-resize',
    'resize',
    'enter-full-screen',
    'leave-full-screen',
  ])
    mainWindow.on(event, () => sendFullScreen());
  mainWindow.webContents.on('did-finish-load', () => sendFullScreen(true));
  // A crashed page can't answer the unsaved-changes check: let it close
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    rendererReady = false;
    void pieces?.abandon();
    // Next start, the page offers to report it
    if (!policies.DisableReportProblem) getReporting().noteCrash(details);
  });

  // Links to the web open in the default browser; nothing else may open windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Web pages in the browser; a PDF's email link in the mail app, and its
    // phone link (tel:, sms:) in the app for calls or texts
    if (/^(https?:\/\/|mailto:|tel:|sms:)/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // The window only shows the workspace page, and only the workspace itself
  // may (re)load it: a tool frame can't navigate it anywhere
  mainWindow.webContents.on('will-navigate', (e) => {
    if (isWorkspaceUrl(e.url) && isWorkspaceFrame(e.initiator)) return;
    e.preventDefault();
    if (/^https?:\/\//.test(e.url)) shell.openExternal(e.url);
  });

  // Tool frames stay inside the app too
  mainWindow.webContents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame || frameMayLoad(e.url, e.initiator)) return;
    e.preventDefault();
    if (/^https?:\/\//.test(e.url)) shell.openExternal(e.url);
  });

  mainWindow.webContents.once('dom-ready', () => trace('app.html parsed'));
  windowPainted = false;
  mainWindow.once('ready-to-show', () => {
    windowPainted = true;
    trace('first paint');
    revealMainWindow();
  });
  mainWindow.loadURL(`${ORIGIN}/app.html`);
  // Safety net: show the window even if the page never reports ready
  const win = mainWindow;
  setTimeout(() => {
    if (win.isDestroyed() || win.isVisible()) return;
    if (startMaximized) win.maximize();
    else win.show();
    trace('main window shown (timeout)');
  }, 6000);
}

/** "app://host/…" or "blob:app://host/…" -> "host", otherwise null */
function appHost(url) {
  const m = /^(?:blob:)?app:\/\/([^/?#]*)/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

const isWorkspaceUrl = (url) => /^app:\/\/paperwing(?:[/?#]|$)/i.test(url);

/** The window's top-level frame, showing the workspace */
function isWorkspaceFrame(frame) {
  try {
    return (
      !!frame &&
      !!mainWindow &&
      frame === mainWindow.webContents.mainFrame &&
      frame.origin === ORIGIN
    );
  } catch {
    return false; // frame already gone
  }
}

/**
 * What a frame inside the window may load: tool pages, and documents with
 * no origin of their own (about:, data:). Never the workspace origin, where
 * the bridge lives, apart from the viewer's own print frame (a blob: PDF the
 * workspace creates).
 */
function frameMayLoad(url, initiator) {
  if (/^(about|data):/i.test(url)) return true;
  const host = appHost(url);
  if (host === TOOLS_HOST) return true;
  if (host === HOST && /^blob:/i.test(url)) return isWorkspaceFrame(initiator);
  return false;
}

/* ------------------------------------------------------------------ */
/* IPC bridge (see preload.cjs)                                        */
/* ------------------------------------------------------------------ */

/**
 * Requests must come through the workspace page's own bridge. Tool pages are
 * cross-origin frames (app://tools), so they can't reach it via window.top.
 * The bridge stays narrow anyway: PDFs only, and writes only to files the
 * user opened or saved.
 */
function senderIsApp(e) {
  return !!e.senderFrame && isWorkspaceFrame(e.senderFrame);
}

/* ------------------------------------------------------------------ */
/* The user manual                                                     */
/* ------------------------------------------------------------------ */

/**
 * Help ▸ Paperwing manual, F1 and the ? in tool panels open the manual
 * (built into dist/manual with the app, so it matches this version and
 * works offline) in a window of its own, beside the documents. One window:
 * asking for another page shows it there.
 */
let manualWindow = null;
/** A page of the manual: its path, maybe with a heading's anchor */
const MANUAL_PAGE = /^[a-z0-9][a-z0-9/-]{0,120}(#[\w-]{1,80})?$/i;
const MANUAL_PDF = 'paperwing-manual.pdf';

function manualUrl(page) {
  const [slug, anchor] = (
    typeof page === 'string' && MANUAL_PAGE.test(page) ? page : 'index'
  ).split('#');
  return `${MANUAL_ORIGIN}/${slug}.html${anchor ? `#${anchor}` : ''}`;
}

function openManual(page) {
  const url = manualUrl(page);
  if (manualWindow && !manualWindow.isDestroyed()) {
    manualWindow.loadURL(url);
    if (manualWindow.isMinimized()) manualWindow.restore();
    manualWindow.show();
    manualWindow.focus();
    return;
  }
  const area = screen.getDisplayMatching(
    mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.getBounds()
      : screen.getPrimaryDisplay().bounds
  ).workArea;
  const win = new BrowserWindow({
    width: Math.min(1180, area.width),
    height: Math.min(860, area.height),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    title: 'Paperwing Manual',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e0b0b' : '#fbfaf8',
    autoHideMenuBar: true,
    icon: windowIcon(),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  manualWindow = win;
  if (!IS_MAC) win.setMenu(null);
  const wc = win.webContents;
  // Links to the web open in the browser; the manual's own pages stay here
  wc.setWindowOpenHandler(({ url: to }) => {
    if (/^(https?:\/\/|mailto:)/i.test(to)) shell.openExternal(to);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e) => {
    if (isManualPdfUrl(e.url)) {
      e.preventDefault();
      void saveManualPdf(win);
      return;
    }
    if (e.url.startsWith(`${MANUAL_ORIGIN}/`)) return;
    e.preventDefault();
    if (/^(https?:\/\/|mailto:)/i.test(e.url)) shell.openExternal(e.url);
  });
  wc.on('will-frame-navigate', (e) => {
    if (!e.isMainFrame) e.preventDefault();
  });
  // Windows and Linux have no menu bar: the usual keys for a reading window
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const mod = IS_MAC ? input.meta : input.control;
    const key = input.key.toLowerCase();
    let handled = true;
    if (mod && key === 'w') win.close();
    else if (mod && (key === '=' || key === '+')) zoomManual(1);
    else if (mod && key === '-') zoomManual(-1);
    else if (mod && key === '0') zoomManual(0);
    else if (input.key === 'F1') {
      // (already in the manual: F1 shows where to start)
    } else handled = false;
    if (handled && !IS_MAC) e.preventDefault();
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    if (manualWindow === win) manualWindow = null;
  });
  win.loadURL(url);
}

function zoomManual(step) {
  if (!manualWindow || manualWindow.isDestroyed()) return;
  const wc = manualWindow.webContents;
  const level = step ? wc.getZoomLevel() + step * 0.5 : 0;
  wc.setZoomLevel(Math.max(-3, Math.min(4, level)));
}

function isManualPdfUrl(url) {
  try {
    const u = new URL(url);
    return (
      (u.host === MANUAL_HOST || u.host === HOST) &&
      u.pathname.replace(/^\/manual\//, '/') === `/${MANUAL_PDF}`
    );
  } catch {
    return false;
  }
}

/**
 * The manual as a PDF: saved where the user chooses, then opened in
 * Paperwing (release builds carry it; a build without it says where it is)
 */
async function saveManualPdf(parent) {
  const owner = parent && !parent.isDestroyed() ? parent : mainWindow;
  const source = path.join(WEB_ROOT, 'manual', MANUAL_PDF);
  if (!fs.existsSync(source)) {
    await dialog.showMessageBox(owner, {
      type: 'info',
      message: 'This copy of Paperwing has no PDF of the manual',
      detail: `You can download it from ${pkg.homepage.replace(/\/$/, '')}/manual/`,
    });
    return;
  }
  const { canceled, filePath } = await showSaveDialog(owner, {
    title: 'Save the manual as a PDF',
    defaultPath: path.join(
      app.getPath('downloads'),
      `Paperwing Manual ${app.getVersion()}.pdf`
    ),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return;
  try {
    await fsp.copyFile(source, filePath);
  } catch (err) {
    dialog.showErrorBox('Could not save the manual', err.message);
    return;
  }
  await sendFile(filePath);
  mainWindow?.focus();
}

ipcMain.handle('paperwing:open-manual', (e, page) => {
  if (senderIsApp(e)) openManual(page);
});

ipcMain.handle('paperwing:save-manual-pdf', (e) => {
  if (senderIsApp(e)) return saveManualPdf(mainWindow);
});

ipcMain.handle('paperwing:ready', (e) => {
  if (!senderIsApp(e)) return;
  rendererReady = true;
  trace('app ready');
  revealMainWindow();
  pendingFiles.splice(0).forEach(sendFile);
  pendingCommands
    .splice(0)
    .forEach((c) => mainWindow?.webContents.send('paperwing:menu', c));
});

ipcMain.handle('paperwing:set-theme', (e, pref) => {
  if (!senderIsApp(e)) return;
  nativeTheme.themeSource = ['light', 'dark'].includes(pref) ? pref : 'system';
});

// What the page keeps in localStorage (the open tabs, Preferences) is on disk
// only some time after it's set: up to a minute and more, lost in a crash
ipcMain.on('paperwing:keep-storage', (e) => {
  if (senderIsApp(e)) e.sender.session.flushStorageData();
});

// Same path as the window's close button (so unsaved work is checked)
ipcMain.handle('paperwing:request-close', (e) => {
  if (senderIsApp(e)) mainWindow?.close();
});

// Quit, by its shortcut (the page has the key before the menu does). A Mac
// app outlives its window, so closing that isn't quitting (#125)
ipcMain.handle('paperwing:request-quit', (e) => {
  if (!senderIsApp(e)) return;
  if (IS_MAC) app.quit();
  else mainWindow?.close();
});

// The user kept the window open (Cancel): it isn't quitting any more, so
// closing the window later only closes it
ipcMain.handle('paperwing:cancel-close', (e) => {
  if (senderIsApp(e)) quitting = false;
});

ipcMain.handle('paperwing:confirm-close', (e) => {
  if (!senderIsApp(e) || !mainWindow) return;
  allowClose = true;
  mainWindow.close();
});

/* Large files go to and from the page a piece at a time (pieces.cjs) ---- */

/** Larger than this in pieces (as in src/acro/pieces.ts) */
const LARGE_BYTES = 64 * 1024 * 1024;
let pieces = null;
const getPieces = () =>
  (pieces ??= createPieces({
    // (not the temporary folder: on Linux that's often in memory)
    dir: path.join(app.getPath('userData'), 'In transit'),
  }));

/** A file for the page: its bytes, or, if it's large, what to read it by */
async function contentsOf(filePath) {
  const { size } = await fsp.stat(filePath);
  return size > LARGE_BYTES
    ? getPieces().openFile(filePath)
    : fsp.readFile(filePath);
}

/** What the page handed over, as writeAtomic takes it */
function handed(data, target) {
  const given = getPieces().given(data, target);
  if (!given) throw new SaveError('failed');
  return given;
}

for (const [channel, method, refused] of [
  ['add', 'add', false],
  ['end', 'end', null],
  ['drop', 'drop', undefined],
  ['read', 'read', null],
  ['close', 'closeFile', null],
])
  ipcMain.handle(`paperwing:pieces-${channel}`, (e, ...args) =>
    senderIsApp(e) ? getPieces()[method](...args) : refused
  );

/** Files picked in Save As that are still to be written */
const pickedSaves = new Set();
const mayWrite = (filePath) =>
  typeof filePath === 'string' &&
  (knownPaths.has(pathKey(filePath)) || pickedSaves.has(filePath));

// (null: Paperwing doesn't write to that file; Save As asks where to)
ipcMain.handle('paperwing:pieces-begin', (e, target) => {
  if (!senderIsApp(e)) return null;
  if (target === undefined) return getPieces().begin();
  return mayWrite(target) ? getPieces().begin(target) : null;
});

// Reopening a recent file or the last session
ipcMain.handle('paperwing:read-file', async (e, filePath) => {
  if (!senderIsApp(e) || !isPdfPath(filePath)) return null;
  const data = await contentsOf(filePath);
  openedPath(filePath);
  return data;
});

// Previews of recent files on Home: read-only, so (unlike read-file) this
// doesn't make the file writable. Very large files get no preview.
const PREVIEW_MAX_BYTES = 150 * 1024 * 1024;
ipcMain.handle('paperwing:read-preview', async (e, filePath) => {
  if (!senderIsApp(e) || !isPdfPath(filePath)) return null;
  const { size } = await fsp.stat(filePath);
  if (size > PREVIEW_MAX_BYTES) return null;
  return fsp.readFile(filePath);
});

// "Save" back to a file the user opened
ipcMain.handle('paperwing:write-file', async (e, filePath, data) => {
  if (!senderIsApp(e) || !mayWrite(filePath)) return false;
  await writeAtomic(filePath, handed(data, filePath));
  if (pickedSaves.delete(filePath)) savedAs(filePath);
  return true;
});

// The folder the Open and Save As dialogs start in: the
// last one a PDF was opened from or saved to (Save As starts in the
// document's own folder when it has one)
const foldersFile = () => path.join(app.getPath('userData'), 'folders.json');

/** A folder that's there (quickly: a missing network drive doesn't hold
 *  up the dialog) */
async function folderThere(dir) {
  if (typeof dir !== 'string' || !dir) return null;
  const there = fsp.stat(dir).then(
    (s) => s.isDirectory(),
    () => false
  );
  const quick = new Promise((r) => setTimeout(() => r(false), 1500));
  return (await Promise.race([there, quick])) ? dir : null;
}

async function lastFolder() {
  try {
    const { last } = JSON.parse(await fsp.readFile(foldersFile(), 'utf8'));
    return await folderThere(last);
  } catch {
    return null;
  }
}

function rememberFolder(filePath) {
  fsp
    .writeFile(foldersFile(), JSON.stringify({ last: path.dirname(filePath) }))
    .catch(() => {
      // (only a convenience)
    });
}

// Benches of a development build save without the dialog, into this folder
const testSaveDir = !app.isPackaged && process.env.PAPERWING_TEST_SAVE_DIR;
function showSaveDialog(win, options) {
  // (a test's "Cancel" in the next Save As: this file in the folder)
  const cancel = testSaveDir && path.join(testSaveDir, '.cancel-next-save');
  if (cancel && fs.existsSync(cancel)) {
    fs.rmSync(cancel);
    return Promise.resolve({ canceled: true, filePath: '' });
  }
  if (testSaveDir)
    return Promise.resolve({
      canceled: false,
      filePath: path.join(testSaveDir, path.basename(options.defaultPath)),
    });
  return dialog.showSaveDialog(win, options);
}

/** A file saved with Save As is one the user opened, from then on */
function savedAs(filePath) {
  openedPath(filePath);
  givenPaths.add(filePath);
  rememberFolder(filePath);
}

/** Save As's dialog: the file picked, or null */
async function pickSave(suggestedName, near) {
  const own =
    typeof near === 'string' ? await folderThere(path.dirname(near)) : null;
  const start = own ?? (await lastFolder()) ?? app.getPath('documents');
  const { canceled, filePath } = await showSaveDialog(mainWindow, {
    defaultPath: path.join(start, suggestedName),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  return canceled || !filePath ? null : filePath;
}

ipcMain.handle('paperwing:save-as', async (e, suggestedName, data, near) => {
  if (!senderIsApp(e)) return null;
  const filePath = await pickSave(suggestedName, near);
  if (!filePath) return null;
  await writeAtomic(filePath, handed(data));
  savedAs(filePath);
  return { path: filePath, name: path.basename(filePath) };
});

// A large document's Save As: where first, then its pieces go there
// (pieces-begin) and write-file makes them the file
ipcMain.handle('paperwing:pick-save', async (e, suggestedName, near) => {
  if (!senderIsApp(e)) return null;
  const filePath = await pickSave(suggestedName, near);
  if (!filePath) return null;
  pickedSaves.add(filePath);
  return { path: filePath, name: path.basename(filePath) };
});

// Development: PAPERWING_TEST_OPEN picks that file without the dialog
// (benches can't drive the system's file dialog). Several, separated by
// "|", are picked in turn (the last one again after that); ":cancel" is the
// dialog cancelled.
const testOpen = (!app.isPackaged && process.env.PAPERWING_TEST_OPEN) || '';
const testPicks = testOpen.split('|');
let testPicked = 0;

ipcMain.handle('paperwing:open-dialog', async (e) => {
  if (!senderIsApp(e)) return [];
  const start = await lastFolder();
  const pick = testPicks[Math.min(testPicked++, testPicks.length - 1)];
  const { canceled, filePaths } = testOpen
    ? { canceled: pick === ':cancel', filePaths: [pick] }
    : await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
        ...(start ? { defaultPath: start } : {}),
      });
  if (canceled) return [];
  if (filePaths[0]) rememberFolder(filePaths[0]);
  return Promise.all(
    filePaths.map(async (p) => {
      openedPath(p);
      givenPaths.add(p);
      return { path: p, name: path.basename(p), data: await contentsOf(p) };
    })
  );
});

// Printing (see print.cjs): the page's print dialog lists the printers,
// then sends the prepared document to a printer or to a PDF file
let printing = null;
const getPrinting = () =>
  (printing ??= createPrinting({
    BrowserWindow,
    // (Save as PDF; a bench of a development build saves without asking)
    dialog: { showSaveDialog },
    session,
    settingsFile: path.join(app.getPath('userData'), 'print-settings.json'),
    documentsDir: app.getPath('documents'),
    writeFile: writeAtomic,
  }));

ipcMain.handle('paperwing:printers', (e) => {
  if (!senderIsApp(e)) return { printers: [], selected: null };
  return getPrinting().printers(e.sender);
});

ipcMain.handle('paperwing:print-pages', (e, data, request) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  return getPrinting().run(
    e.sender,
    mainWindow,
    getPieces().given(data),
    request
  );
});

// A tool's print-styled page (Markdown to PDF) made into a PDF document
ipcMain.handle('paperwing:html-to-pdf', (e, html) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  return getPrinting().htmlToPdf(html);
});

// Signing with certificates installed on this computer (certs.cjs): the
// certificate store, the Keychain, smart cards. Listing never opens a key;
// signing shows the system's PIN prompt in front of this window.
let certs = null;
const getCerts = () =>
  (certs ??= createCerts({
    helper: helperPath({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
    }),
  }));

ipcMain.handle('paperwing:certs-list', (e) => {
  if (!senderIsApp(e)) return { ok: false, error: 'failed', certs: [] };
  return getCerts().list();
});

ipcMain.handle('paperwing:certs-sign', (e, id, hash, alg) => {
  if (!senderIsApp(e)) return { ok: false, error: 'failed' };
  return getCerts().sign(id, hash, alg, windowHandleOf(mainWindow));
});

ipcMain.handle('paperwing:certs-roots', (e) => {
  if (!senderIsApp(e)) return { ok: false, certs: [] };
  return getCerts().roots();
});

// Configure New Digital ID ▸ Create: the new ID's .pfx, where the user
// chooses (only that file is written)
ipcMain.handle('paperwing:certs-save-id', async (e, suggestedName, data) => {
  if (!senderIsApp(e) || !(data instanceof Uint8Array)) return false;
  const name =
    typeof suggestedName === 'string' &&
    /^[^\\/:*?"<>|]{1,120}\.pfx$/i.test(suggestedName)
      ? suggestedName
      : 'Digital ID.pfx';
  const { canceled, filePath } = await showSaveDialog(mainWindow, {
    defaultPath: path.join(
      (await lastFolder()) ?? app.getPath('documents'),
      name
    ),
    filters: [{ name: 'Digital ID', extensions: ['pfx', 'p12'] }],
  });
  if (canceled || !filePath) return false;
  await writeAtomic(filePath, data);
  return true;
});

// Timestamp servers and the servers that answer certificate checks, for
// signing in the app page (as the relay does for tool pages)
ipcMain.handle('paperwing:certs-fetch', async (e, url, init) => {
  if (!senderIsApp(e) || typeof url !== 'string' || !init)
    return { error: 'Not allowed', status: 403 };
  const body = init.body instanceof Uint8Array ? Buffer.from(init.body) : null;
  const contentType =
    typeof init.contentType === 'string' ? init.contentType : null;
  const res = await relayFetch(url, init.method, contentType, body);
  return res.error
    ? { error: res.error, status: res.status }
    : { status: res.status, contentType: res.contentType, body: res.body };
});

// Custom timestamp servers (tsa-logins.cjs): the app page gives the
// server and its login before a timestamp; tool pages never see them
ipcMain.handle('paperwing:tsa-login-set', (e, input) =>
  senderIsApp(e) && input && typeof input === 'object'
    ? tsaLogins.set({
        url: input.url,
        username: typeof input.username === 'string' ? input.username : '',
        password: typeof input.password === 'string' ? input.password : null,
        remember: input.remember === true,
        allowHttp: input.allowHttp === true,
      })
    : { ok: false, error: 'Not allowed' }
);
ipcMain.handle('paperwing:tsa-login-get', (e, url) =>
  senderIsApp(e) ? tsaLogins.get(url) : null
);
ipcMain.handle('paperwing:tsa-login-forget', (e, url) =>
  senderIsApp(e) ? tsaLogins.forget(url) : false
);
ipcMain.handle('paperwing:tsa-status', (e, url) =>
  senderIsApp(e) ? tsaLogins.lastStatus(url) : null
);
ipcMain.handle('paperwing:tsa-can-remember', (e) =>
  senderIsApp(e) ? tsaLogins.canRemember() : false
);

// Scanning (see scan.cjs): the page's scan dialog lists the scanners and
// what each can do, previews and scans; each page comes back as it's scanned
let scanning = null;
const getScanning = () =>
  (scanning ??= createScanning({
    isPackaged: app.isPackaged,
    helpers: scannerHelpers(),
    escl: createNetworkScanners(),
    tempDir: app.getPath('temp'),
    windowHandle: scannerWindowHandle,
  }));

/** The window the scanner's own window opens in front of (Windows: its
 *  HWND as a number) */
function scannerWindowHandle() {
  if (!mainWindow || mainWindow.isDestroyed() || IS_MAC) return null;
  const h = mainWindow.getNativeWindowHandle();
  return h.length >= 8 ? h.readBigUInt64LE(0).toString() : h.readUInt32LE(0);
}

/** Where the scanner helpers are: packaged in resources/scanner, built in
 *  development by native/win-scanner and native/mac-scanner */
function scannerHelpers() {
  const res = (name) => path.join(process.resourcesPath, 'scanner', name);
  if (IS_MAC)
    return {
      scan: app.isPackaged
        ? res('paperwing-scan')
        : path.join(
            __dirname,
            'native',
            'mac-scanner',
            'out',
            'paperwing-scan'
          ),
    };
  const dev = (name) =>
    path.join(__dirname, 'native', 'win-scanner', 'out', name);
  return {
    scan: app.isPackaged
      ? res('paperwing-scan.exe')
      : dev('paperwing-scan.exe'),
    twain32: app.isPackaged
      ? res('paperwing-twain32.exe')
      : dev('paperwing-twain32.exe'),
  };
}

/** Network scanners added by IP address, searched for again every time */
const networkScannersFile = () =>
  path.join(app.getPath('userData'), 'network-scanners.json');

function savedScannerAddresses() {
  try {
    const { addresses } = JSON.parse(
      fs.readFileSync(networkScannersFile(), 'utf8')
    );
    return Array.isArray(addresses)
      ? addresses.filter((a) => typeof a === 'string').slice(0, 50)
      : [];
  } catch {
    return [];
  }
}

function rememberScannerAddress(address) {
  const addresses = [
    ...new Set([...savedScannerAddresses(), address.trim()]),
  ].slice(-50);
  fsp
    .writeFile(networkScannersFile(), JSON.stringify({ addresses }))
    .catch(() => {
      // (only a convenience: it can be added again)
    });
}

/** Network (eSCL) scanners, when escl.cjs is there */
function createNetworkScanners() {
  try {
    return require('./escl.cjs').createEscl({
      manualHosts: savedScannerAddresses(),
    });
  } catch {
    return null;
  }
}

const sendTo = (wc, channel, ...args) => {
  if (!wc.isDestroyed()) wc.send(channel, ...args);
};

ipcMain.handle('paperwing:scanners', (e) => {
  if (!senderIsApp(e)) return { ok: false, scanners: [] };
  return getScanning().list();
});

ipcMain.handle('paperwing:scanner-add', async (e, address) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  const r = await getScanning().addByAddress(address);
  if (r.ok && !getScanning().testMode) rememberScannerAddress(address);
  return r;
});

ipcMain.handle('paperwing:scanner-caps', (e, id) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  return getScanning().capabilities(id);
});

ipcMain.handle('paperwing:scan-preview', (e, id, options) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  return getScanning().preview(id, options);
});

ipcMain.handle('paperwing:scan', (e, id, options) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  const wc = e.sender;
  return getScanning().scan(
    id,
    options,
    (data, info) => sendTo(wc, 'paperwing:scan-page', data, info),
    (message) => sendTo(wc, 'paperwing:scan-status', message)
  );
});

ipcMain.handle('paperwing:scan-cancel', (e) => {
  if (!senderIsApp(e)) return false;
  return getScanning().cancel();
});

// Import from a scanner app: new files in a folder the person chose
ipcMain.handle('paperwing:scan-watch', (e, dir) => {
  if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
  if (dir !== null && !chosenFolders.has(pathKey(String(dir))))
    return { ok: false, error: 'invalid' };
  const wc = e.sender;
  return getScanning().watch(dir, (file) =>
    sendTo(wc, 'paperwing:scan-import', file)
  );
});

// Folders the person picked (Save multiple files, Import from a scanner
// app): the page may write new files into these, and nowhere else.
// Development: PAPERWING_TEST_FOLDER picks one without the dialog (benches)
const chosenFolders = new Set();
ipcMain.handle('paperwing:choose-folder', async (e, title) => {
  if (!senderIsApp(e)) return null;
  let dir = !app.isPackaged ? process.env.PAPERWING_TEST_FOLDER : '';
  if (!dir) {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: typeof title === 'string' ? title.slice(0, 100) : undefined,
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: (await lastFolder()) ?? app.getPath('documents'),
    });
    if (canceled || !filePaths[0]) return null;
    dir = filePaths[0];
  }
  chosenFolders.add(pathKey(dir));
  return { path: dir, name: path.basename(dir) || dir };
});

/** "Scan 1.pdf" -> "Scan 1 (2).pdf" while the name is taken */
async function freeName(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let k = 1; ; k++) {
    const candidate = k === 1 ? name : `${base} (${k})${ext}`;
    try {
      await fsp.access(path.join(dir, candidate));
    } catch {
      return candidate;
    }
  }
}

// Save multiple files: new PDFs in a chosen folder, never over a file
ipcMain.handle('paperwing:save-files', async (e, dir, files) => {
  if (!senderIsApp(e) || typeof dir !== 'string') return null;
  if (!chosenFolders.has(pathKey(dir)) || !Array.isArray(files)) return null;
  const saved = [];
  for (const f of files) {
    const clean = String(f?.name ?? '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 150);
    const data = getPieces().given(f?.data);
    if (!clean || !data) continue;
    const name = await freeName(
      dir,
      /\.pdf$/i.test(clean) ? clean : `${clean}.pdf`
    );
    const full = path.join(dir, name);
    await writeAtomic(full, data);
    openedPath(full);
    givenPaths.add(full);
    saved.push({ path: full, name });
  }
  if (saved[0]) rememberFolder(saved[0].path);
  return saved;
});

// Batch actions: their files and folders (batch.cjs)
registerBatch({
  ipcMain,
  dialog,
  app,
  shell,
  window: () => mainWindow,
  senderIsApp,
  pathKey,
  givenPaths,
  writeAtomic,
  lastFolder,
});

// Home ▸ Clear recent also clears the OS's list
ipcMain.handle('paperwing:clear-recent-documents', (e) => {
  if (senderIsApp(e)) clearRecent();
});

// Recent files' "Show in File Explorer / Finder"
ipcMain.handle('paperwing:show-in-folder', (e, filePath) => {
  if (!senderIsApp(e) || !isPdfPath(filePath)) return;
  shell.showItemInFolder(filePath);
});

/* Files changed by other apps --------------------------------------- */

/** SHA-256 of a file's contents (the page fingerprints what it shows the
 *  same way), read in chunks so a large PDF never sits in memory twice */
function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

// Has another app changed an open file? null if it's gone
ipcMain.handle('paperwing:file-hash', async (e, filePath) => {
  if (!senderIsApp(e) || typeof filePath !== 'string') return null;
  if (!knownPaths.has(pathKey(filePath))) return null;
  return hashFile(filePath).catch(() => null);
});

/**
 * Open files are watched, so a document another app saves while it's open
 * here gets a notice. Their folders are watched rather than the files: apps
 * often save by writing a new file and renaming it over the old one, which
 * ends a watch on the file itself. One watcher per folder.
 */
const nameKey = (name) =>
  process.platform === 'linux' ? name : name.toLowerCase();
/** folder key -> { watcher, names: Map<file name key, path the page uses> } */
const watchers = new Map();
const changeTimers = new Map();

function watchFiles(paths) {
  const want = new Map();
  for (const p of paths) {
    if (typeof p !== 'string' || !knownPaths.has(pathKey(p))) continue;
    const dir = path.dirname(p);
    const key = pathKey(dir);
    if (!want.has(key)) want.set(key, { dir, names: new Map() });
    want.get(key).names.set(nameKey(path.basename(p)), p);
  }
  for (const [key, w] of watchers) {
    if (want.has(key)) continue;
    w.watcher.close();
    watchers.delete(key);
  }
  for (const [key, w] of want) {
    const current = watchers.get(key);
    if (current) {
      current.names = w.names;
      continue;
    }
    try {
      const watcher = fs.watch(w.dir, { persistent: false }, (_event, name) => {
        const entry = watchers.get(key);
        const filePath = name && entry?.names.get(nameKey(String(name)));
        if (!filePath) return;
        // Apps write in several steps: report once it has settled
        clearTimeout(changeTimers.get(filePath));
        changeTimers.set(
          filePath,
          setTimeout(() => {
            changeTimers.delete(filePath);
            mainWindow?.webContents.send('paperwing:file-changed', filePath);
          }, 700)
        );
      });
      watcher.on('error', () => {
        watcher.close();
        watchers.delete(key);
      });
      watchers.set(key, { watcher, names: w.names });
    } catch {
      /* folder gone, or not watchable (some network drives) */
    }
  }
}

ipcMain.handle('paperwing:watch-files', (e, paths) => {
  if (!senderIsApp(e) || !Array.isArray(paths)) return;
  watchFiles(paths.slice(0, 500));
});

// Files dropped onto the window: the page gets their real path (webUtils in
// preload.cjs) and registers it, so "Save" can write back to the file, as
// for files opened with the dialog
ipcMain.handle('paperwing:allow-path', (e, filePath) => {
  if (!senderIsApp(e) || !isPdfPath(filePath)) return false;
  openedPath(filePath);
  return true;
});

/* Unsaved documents (tool results not saved yet) ------------------------
 * While such a document is open, a recovery copy is kept in the Unsaved
 * folder of the user data, so it survives a crash. The copy is deleted as
 * soon as the document is saved or discarded; anything left behind is
 * reopened at the next launch, and removed after RECOVERY_MAX_AGE.
 */
const RECOVERY_DIR = () => path.join(app.getPath('userData'), 'Unsaved');
const RECOVERY_MAX_AGE = 14 * 24 * 60 * 60 * 1000;
const isRecoveryId = (id) =>
  typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id);
const recoveryFile = (id, ext) => path.join(RECOVERY_DIR(), `${id}.${ext}`);

ipcMain.handle('paperwing:recovery-save', async (e, id, name, data) => {
  if (!senderIsApp(e) || !isRecoveryId(id) || typeof name !== 'string')
    return false;
  await fsp.mkdir(RECOVERY_DIR(), { recursive: true });
  const given = handed(data);
  // (both folders are the user data's own: moved, not copied)
  await writeAtomic(
    recoveryFile(id, 'pdf'),
    given.file ? { ...given, move: true } : given
  );
  await fsp.writeFile(
    recoveryFile(id, 'json'),
    JSON.stringify({ name: name.slice(0, 255), savedAt: Date.now() })
  );
  return true;
});

ipcMain.handle('paperwing:recovery-list', async (e) => {
  if (!senderIsApp(e)) return [];
  const names = await fsp.readdir(RECOVERY_DIR()).catch(() => []);
  const found = [];
  for (const file of names) {
    const id = file.replace(/\.json$/, '');
    if (id === file || !isRecoveryId(id)) continue;
    try {
      const meta = JSON.parse(
        await fsp.readFile(recoveryFile(id, 'json'), 'utf8')
      );
      await fsp.access(recoveryFile(id, 'pdf'));
      found.push({
        id,
        name: String(meta.name || 'Untitled.pdf'),
        savedAt: Number(meta.savedAt) || 0,
      });
    } catch {
      /* incomplete copy */
    }
  }
  return found.sort((a, b) => a.savedAt - b.savedAt);
});

ipcMain.handle('paperwing:recovery-read', async (e, id) => {
  if (!senderIsApp(e) || !isRecoveryId(id)) return null;
  return contentsOf(recoveryFile(id, 'pdf')).catch(() => null);
});

ipcMain.handle('paperwing:recovery-delete', async (e, id) => {
  if (!senderIsApp(e) || !isRecoveryId(id)) return;
  await Promise.all(
    ['pdf', 'json'].map((ext) => fsp.rm(recoveryFile(id, ext), { force: true }))
  );
});

/** Removes recovery copies nobody came back for */
async function pruneRecovery() {
  const dir = RECOVERY_DIR();
  const names = await fsp.readdir(dir).catch(() => []);
  const now = Date.now();
  await Promise.all(
    names.map(async (file) => {
      const full = path.join(dir, file);
      const { mtimeMs } = await fsp.stat(full).catch(() => ({ mtimeMs: now }));
      if (now - mtimeMs > RECOVERY_MAX_AGE) await fsp.rm(full, { force: true });
    })
  );
}

/* ------------------------------------------------------------------ */
/* Report a problem (see report.cjs)                                   */
/* ------------------------------------------------------------------ */

// Development and benchmarks only: a local relay instead of the real one
const reportUrlForTests = !app.isPackaged && process.env.PAPERWING_REPORT_URL;
let reporting = null;
function getReporting() {
  return (reporting ??= createReporting({
    app,
    BrowserWindow,
    net,
    screen,
    shell,
    window: () => mainWindow,
    version: pkg.version,
    install: !app.isPackaged
      ? 'Built from source'
      : process.platform === 'win32'
        ? portableDir
          ? 'Windows portable (.zip)'
          : 'Windows installer'
        : IS_MAC
          ? 'macOS .dmg'
          : linuxPackage
            ? `Linux ${linuxPackage === 'AppImage' ? 'AppImage' : `.${linuxPackage}`}`
            : process.platform,
    trace,
    relayUrl: reportUrlForTests || undefined,
  }));
}

/** IPC for the report window: the workspace page only, and never when an
 *  organization turned reports off (nothing is sent, nothing is kept) */
function reportHandle(channel, fn, fallback = null) {
  ipcMain.handle(`paperwing:report-${channel}`, async (e, ...args) => {
    if (!senderIsApp(e) || policies.DisableReportProblem) return fallback;
    return fn(...args);
  });
}
reportHandle('details', () => getReporting().details());
reportHandle('capture', () => getReporting().capture());
reportHandle('record-start', () => getReporting().startRecording(), {
  ok: false,
});
reportHandle('record-stop', () => getReporting().stopRecording('stopped'));
reportHandle('send', (input, files) => getReporting().sendReport(input, files));
reportHandle('cancel', () => getReporting().cancelSend());
reportHandle('outbox', () => getReporting().outbox(), []);
reportHandle('outbox-send', () => getReporting().flushOutbox());
reportHandle('outbox-discard', (id) => getReporting().discardOutbox(id));
reportHandle('history', () => getReporting().historyForPage(), []);
reportHandle(
  'reply',
  (reportId, text) =>
    typeof reportId === 'string' && typeof text === 'string'
      ? getReporting().sendReply(reportId, text)
      : { ok: false, kind: 'rejected' },
  { ok: false, kind: 'rejected' }
);
reportHandle('forget', (reportId) => getReporting().forget(reportId));
reportHandle('seen', (reportId) => getReporting().markSeen(reportId));
reportHandle('notified', (reportIds) => getReporting().markNotified(reportIds));
reportHandle('status', (numbers) => getReporting().status(numbers));
reportHandle('search', (q) => getReporting().search(q), []);
reportHandle('save-files', (files) => getReporting().saveForGithub(files));
reportHandle('last-crash', () => getReporting().takeLastCrash());

/* ------------------------------------------------------------------ */
/* Share                                                               */
/* ------------------------------------------------------------------ */

let sharing = null;
function getSharing() {
  sharing ??= createSharing({
    helper: sharePath({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
    }),
    // Linux: email apps and others installed as snaps (Ubuntu's own
    // Thunderbird) have a /tmp of their own and can't open files in the
    // system's, nor in hidden folders, so the copies go in Downloads
    tempDir: IS_LINUX ? app.getPath('downloads') : app.getPath('temp'),
    logFile:
      !app.isPackaged && process.env.PAPERWING_SHARE_DRY_RUN
        ? path.join(app.getPath('userData'), 'share-log.jsonl')
        : null,
    shell,
    clipboard,
    mailApp: () =>
      IS_MAC ? app.getApplicationInfoForProtocol('mailto:') : null,
    shareMenu: IS_MAC
      ? async (file, win, at) => {
          const { ShareMenu } = require('electron');
          new ShareMenu({ filePaths: [file] }).popup({
            window: win,
            x: Math.round(at?.x ?? 0),
            y: Math.round(at?.y ?? 0),
          });
          return true;
        }
      : undefined,
  });
  return sharing;
}

// Preferences ▸ Default PDF app
ipcMain.handle('paperwing:default-app', (e) =>
  senderIsApp(e) ? defaultApp.make() : { ok: false }
);

// What the Share menu can offer here
ipcMain.handle('paperwing:share-abilities', (e) =>
  senderIsApp(e) ? getSharing().abilities() : null
);

/**
 * Share ▸ email, sheet, copy or reveal. `doc` is the document's file on
 * disk ({ path }, one opened or saved through Paperwing, unchanged) or its
 * bytes as they are now ({ name, data }, shared as a copy). `at`: where
 * the Share button is (the macOS share menu opens there)
 */
ipcMain.handle('paperwing:share', async (e, action, doc, at) => {
  if (!senderIsApp(e) || !doc || typeof doc !== 'object')
    return { ok: false, code: 'bad-request' };
  const share = getSharing();
  let file;
  if (typeof doc.path === 'string') {
    if (!knownPaths.has(pathKey(doc.path)) || !isPdfPath(doc.path))
      return { ok: false, code: 'bad-request' };
    file = doc.path;
  } else if (action === 'reveal') {
    return { ok: false, code: 'bad-request' };
  } else if (getPieces().given(doc.data)) {
    try {
      file = await share.writeCopy(doc.name, getPieces().given(doc.data));
    } catch {
      return { ok: false, code: 'no-copy' };
    }
  } else return { ok: false, code: 'bad-request' };
  const name = path.basename(file);
  const subject = name.replace(/\.pdf$/i, '');
  const win = BrowserWindow.fromWebContents(e.sender);
  switch (action) {
    case 'email':
      return { ...(await share.email(file, subject)), file };
    case 'sheet':
      return { ...(await share.sheet(file, name, win, at)), file };
    case 'copy':
      return { ...(await share.copy(file)), file };
    case 'reveal':
      return { ...(await share.reveal(file)), file };
    default:
      return { ok: false, code: 'bad-request' };
  }
});

/* ------------------------------------------------------------------ */
/* Request signature                                                   */
/* ------------------------------------------------------------------ */

let requests = null;
/** The copies of what was sent to be signed (requests.cjs) */
const getRequests = () =>
  (requests ??= createRequests({
    dir: path.join(app.getPath('userData'), 'Signature requests'),
    write: writeAtomic,
  }));

/** Keeps the PDF about to be sent; true once it's on disk */
ipcMain.handle('paperwing:request-keep', async (e, id, about, data) => {
  const given = senderIsApp(e) && getPieces().given(data);
  if (!given || typeof id !== 'string') return false;
  const { name, to, path: own } = about ?? {};
  // (its folder is where the signed PDF is offered to go: only one that was
  // opened or saved here)
  const known = typeof own === 'string' && knownPaths.has(pathKey(own));
  await getRequests().keep(
    id,
    { name, to, path: known ? own : undefined },
    given
  );
  return true;
});

/** A file of the kept copy for another app to take, named after the
 *  document (the one kept is never given out) */
async function requestFile(id) {
  const kept = await getRequests().find(id);
  return kept && getSharing().writeCopy(kept.name, { file: kept.file });
}

/** An email with it attached: { to, subject, body } */
ipcMain.handle('paperwing:request-email', async (e, id, mail) => {
  const file = senderIsApp(e) && (await requestFile(id));
  if (!file) return { ok: false, code: 'bad-request' };
  const { subject, to, body } = mailOf(mail);
  return getSharing().email(file, subject, { to, body });
});

ipcMain.handle('paperwing:request-copy', async (e, id) => {
  const file = senderIsApp(e) && (await requestFile(id));
  return file ? getSharing().copy(file) : { ok: false, code: 'bad-request' };
});

/** The folder the sender's document is in, if it's still there */
async function besideFolder(kept) {
  for (const p of kept.paths)
    if (
      await fsp.access(p).then(
        () => true,
        () => false
      )
    )
      return path.dirname(p);
  return null;
}

/**
 * The copy of a request, to check a PDF that has its id: its contents,
 * whether the file at `filePath` is the sender's own document, and the folder
 * that one is in (null when `filePath` is there too)
 */
ipcMain.handle('paperwing:request-open', async (e, id, filePath) => {
  const kept = senderIsApp(e) && (await getRequests().find(id));
  if (!kept) return null;
  const key = typeof filePath === 'string' ? pathKey(filePath) : null;
  const folder = await besideFolder(kept);
  return {
    name: kept.name,
    data: await contentsOf(kept.file),
    own: !!key && kept.paths.some((p) => pathKey(p) === key),
    beside:
      folder && !(key && pathKey(path.dirname(filePath)) === pathKey(folder))
        ? folder
        : null,
  };
});

/** The sender saved the document a request went out from */
ipcMain.handle('paperwing:request-saved-as', (e, id, filePath) =>
  senderIsApp(e) &&
  typeof filePath === 'string' &&
  knownPaths.has(pathKey(filePath))
    ? getRequests().savedAs(id, filePath)
    : false
);

/** The signed PDF ({ name, data }) into the folder of the document that was
 *  sent, under a free name */
ipcMain.handle('paperwing:request-save-beside', async (e, id, doc) => {
  const kept = senderIsApp(e) && (await getRequests().find(id));
  const folder = kept && (await besideFolder(kept));
  const given = folder && getPieces().given(doc?.data);
  if (!given) return null;
  const file = await putBeside(folder, copyName(doc.name), given);
  savedAs(file);
  return { path: file, name: path.basename(file) };
});

ipcMain.handle('paperwing:request-list', (e) =>
  senderIsApp(e) ? getRequests().list() : []
);
ipcMain.handle('paperwing:request-delete', (e, id) =>
  senderIsApp(e) ? getRequests().remove(id) : false
);
ipcMain.handle('paperwing:request-clear', (e) =>
  senderIsApp(e) ? getRequests().clear() : false
);

/* ------------------------------------------------------------------ */
/* Pages dragged out of the window (drag-out.cjs)                      */
/* ------------------------------------------------------------------ */

let dragOut = null;
function getDragOut() {
  dragOut ??= createDragOut({
    writeCopy: (name, data) => getSharing().writeCopy(name, data),
    picture: (png, scale) => {
      const image = png
        ? nativeImage.createFromBuffer(Buffer.from(png), {
            scaleFactor: scale >= 1 && scale <= 8 ? scale : 1,
          })
        : null;
      // (startDrag refuses an empty picture: a blank page instead)
      return image && !image.isEmpty()
        ? image
        : nativeImage.createFromBitmap(Buffer.alloc(138 * 50 * 4, 255), {
            width: 138,
            height: 50,
          });
    },
    logFile:
      !app.isPackaged && process.env.PAPERWING_DRAG_DRY_RUN
        ? path.join(app.getPath('userData'), 'drag-log.jsonl')
        : null,
  });
  return dragOut;
}

ipcMain.handle('paperwing:drag-prepare', async (e, name, data, png, scale) => {
  const given = senderIsApp(e) ? getPieces().given(data) : null;
  if (!given) return null;
  return getDragOut().prepare(
    String(name),
    given,
    png instanceof Uint8Array ? png : null,
    Number(scale)
  );
});
ipcMain.handle('paperwing:drag-start', (e, id) =>
  senderIsApp(e) ? getDragOut().start(id, e.sender) : { ok: false, ended: true }
);
ipcMain.handle('paperwing:drag-discard', (e, id) =>
  senderIsApp(e) ? dragOut?.discard(id) : undefined
);

/* ------------------------------------------------------------------ */
/* Updates                                                             */
/* ------------------------------------------------------------------ */

/**
 * The Windows installer updates itself (electron-updater, from this
 * project's GitHub Releases): a new version downloads in the background and
 * installs when the user restarts from the notice, or quits. The portable
 * build and macOS (which only allows this for signed apps) get the page's
 * "new version available" notice instead (src/acro/updates.ts).
 */
// Development: PAPERWING_UPDATE_TEST_FEED points the updater at a local test
// feed (bench/check-update.mjs); it never installs anything in that mode
const updateTestFeed =
  !app.isPackaged && process.env.PAPERWING_UPDATE_TEST_FEED;
/** Whether this AppImage can replace its own file (the new one is put in
 *  its folder, then over it): one in a folder the user can't write to
 *  (/opt, a read-only disk) downloads the new AppImage for them instead */
function appImageWritable() {
  try {
    fs.accessSync(process.env.APPIMAGE, fs.constants.W_OK);
    fs.accessSync(path.dirname(process.env.APPIMAGE), fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
// (an AppImage replaces its own file; APPIMAGE is where it is. The .deb
// and .rpm builds download the new package for the user to open: installing
// it needs an administrator, which is the system's software app's job. An
// organization that turned update checks off deploys updates itself)
const canAutoUpdate = () =>
  !policies.DisableUpdateChecks &&
  ((app.isPackaged && process.platform === 'win32' && !portableDir) ||
    (linuxPackage === 'AppImage' && appImageWritable()) ||
    !!updateTestFeed);
let updater = null;
let updateReady = null;

function getUpdater() {
  if (updater) return updater;
  ({ autoUpdater: updater } = require('electron-updater'));
  // Nothing downloads until the user chooses Update (paperwing:update-download);
  // once they have, the update also installs if they quit instead of restarting
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = true;
  if (updateTestFeed) {
    // Stands in for the app-update.yml a packaged app has
    const config = path.join(app.getPath('userData'), 'dev-app-update.yml');
    fs.writeFileSync(
      config,
      `provider: generic
url: ${updateTestFeed}
updaterCacheDirName: paperwing-updater-test
`
    );
    updater.updateConfigPath = config;
    updater.forceDevUpdateConfig = true;
    updater.autoInstallOnAppQuit = false;
  }
  updater.logger = {
    info: (m) => trace(`update: ${m}`),
    warn: (m) => console.warn('[update]', m),
    error: (m) => console.error('[update]', m),
    debug: () => {},
  };
  updater.on('update-downloaded', (info) => {
    updateReady = { version: info.version };
    mainWindow?.webContents.send('paperwing:update-ready', updateReady);
  });
  updater.on('download-progress', (p) =>
    mainWindow?.webContents.send('paperwing:update-progress', {
      percent: p?.percent ?? null,
    })
  );
  updater.on('error', (err) => console.warn('[update]', err?.message ?? err));
  return updater;
}
let updateDownloading = false;

// The page checks on every launch, every two hours and from Help ▸ Check for updates
ipcMain.handle('paperwing:update-check', async (e) => {
  if (!senderIsApp(e)) return { auto: false };
  // Updates are the organization's (the page doesn't look either)
  if (policies.DisableUpdateChecks) return { auto: false, managed: true };
  // Builds that don't update themselves download the file for their
  // platform and chip (an x64 build under Rosetta gets the Apple silicon one)
  if (!canAutoUpdate())
    return {
      auto: false,
      platform: process.platform,
      arch: app.runningUnderARM64Translation ? 'arm64' : process.arch,
      portable: !!portableDir,
      package: linuxPackage,
    };
  if (updateReady) {
    // Already downloaded: offer the restart again
    mainWindow?.webContents.send('paperwing:update-ready', updateReady);
    return { auto: true, available: true, ready: true, ...updateReady };
  }
  try {
    const result = await getUpdater().checkForUpdates();
    const version = result?.updateInfo?.version ?? null;
    return {
      auto: true,
      available: !!result?.isUpdateAvailable,
      version,
      downloading: updateDownloading,
    };
  } catch (err) {
    return { auto: true, error: String(err?.message ?? err) };
  }
});

// The user chose Update: download it (progress and the "ready" notice
// follow as events)
ipcMain.handle('paperwing:update-download', async (e) => {
  if (!senderIsApp(e) || !canAutoUpdate()) return { ok: false };
  if (updateReady) {
    mainWindow?.webContents.send('paperwing:update-ready', updateReady);
    return { ok: true };
  }
  if (updateDownloading) return { ok: true };
  updateDownloading = true;
  try {
    // (a check first: after a restart the updater doesn't know the version)
    const result = await getUpdater().checkForUpdates();
    if (!result?.isUpdateAvailable) return { ok: false, error: 'No update' };
    await updater.downloadUpdate();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message ?? err) };
  } finally {
    updateDownloading = false;
  }
});

// The system's languages (preload: window.paperwing.languages)
ipcMain.on('paperwing:languages', (e) => {
  try {
    e.returnValue = app.getPreferredSystemLanguages();
  } catch {
    e.returnValue = [];
  }
});

// "Restart now" (the page has dealt with unsaved documents first)
ipcMain.handle('paperwing:update-install', (e) => {
  if (!senderIsApp(e) || !updater || !updateReady || updateTestFeed)
    return false;
  allowClose = true;
  // Silent install, then start the new version. If it can't install (the
  // AppImage's file can't be replaced, say), the app stays and says so
  let failed = null;
  const onError = (err) => (failed ??= err);
  updater.once('error', onError);
  updater.quitAndInstall(true, true);
  setTimeout(
    () => {
      updater.removeListener('error', onError);
      allowClose = false;
      quitting = false;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      void dialog.showMessageBox(mainWindow, {
        type: 'warning',
        message: 'The update could not be installed',
        detail: `${failed ? `${failed.message ?? failed}\n\n` : ''}Download the new version from paperwingapp.com instead.`,
      });
    },
    failed ? 0 : 15000
  ).unref();
  return true;
});

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

/** The scan presets (scan-settings.ts), for File ▸ Create PDF from Scanner */
const SCAN_PRESETS = [
  ['mine', 'My Settings'],
  ['auto', 'Autodetect Color Mode'],
  ['bw', 'Black and White Document'],
  ['gray', 'Grayscale Document'],
  ['color', 'Color Document'],
  ['photo', 'Color Photograph'],
];

function buildMenu() {
  if (!IS_MAC) {
    // Windows/Linux: no menu bar; the app handles every shortcut itself
    Menu.setApplicationMenu(null);
    return;
  }
  // macOS: menu accelerators win over page key handling, so each item
  // forwards its command to the app instead of acting on the page.
  const send = (command) => () => {
    // The manual's window has the keys of a reading window: close, zoom,
    // find in the manual
    const focused = BrowserWindow.getFocusedWindow();
    if (focused && focused === manualWindow) {
      if (command === 'close' || command === 'closeAll') return focused.close();
      if (command === 'zoomIn') return zoomManual(1);
      if (command === 'zoomOut') return zoomManual(-1);
      if (command === 'actualSize') return zoomManual(0);
      if (command === 'help') return;
      if (command === 'find')
        return void focused.webContents
          .executeJavaScript(
            "document.querySelector('.m-search input')?.focus()",
            true
          )
          .catch(() => {});
    }
    if (mainWindow && rendererReady) {
      mainWindow.webContents.send('paperwing:menu', command);
    } else {
      // No window (app still running on macOS): open one, then run it
      pendingCommands.push(command);
      if (!mainWindow) createWindow();
    }
  };
  const item = (label, accelerator, command) => ({
    label,
    accelerator,
    click: send(command),
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          item('About Paperwing', undefined, 'about'),
          { type: 'separator' },
          item('Preferences…', 'Cmd+,', 'prefs'),
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' }, // Cmd+H, so Read Mode uses Shift+Cmd+H
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'File',
        submenu: [
          item('Open…', 'Cmd+O', 'open'),
          {
            role: 'recentDocuments',
            submenu: [{ role: 'clearRecentDocuments' }],
          },
          item('Create PDF…', 'Cmd+N', 'create'),
          {
            label: 'Create PDF from Scanner',
            submenu: [
              item('Scan…', undefined, 'scan'),
              { type: 'separator' },
              ...SCAN_PRESETS.map(([id, label]) =>
                item(label, undefined, `scan:${id}`)
              ),
            ],
          },
          item('Reopen Closed Document', 'Shift+Cmd+T', 'reopen'),
          { type: 'separator' },
          item('Save', 'Cmd+S', 'save'),
          item('Save As…', 'Shift+Cmd+S', 'saveAs'),
          item('Print…', 'Cmd+P', 'print'),
          item('Document Properties…', 'Cmd+D', 'properties'),
          { type: 'separator' },
          item('Close Document', 'Cmd+W', 'close'),
          item('Close All', 'Alt+Cmd+W', 'closeAll'),
        ],
      },
      {
        label: 'Edit',
        submenu: [
          item('Undo', 'Cmd+Z', 'undo'),
          item('Redo', 'Shift+Cmd+Z', 'redo'),
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
          { type: 'separator' },
          item('Find', 'Cmd+F', 'find'),
          item('Find Next', 'Cmd+G', 'findNext'),
          item('Find Previous', 'Shift+Cmd+G', 'findPrev'),
          item('Search Tools & Commands…', 'Shift+Cmd+P', 'palette'),
        ],
      },
      {
        label: 'View',
        submenu: [
          item('Zoom In', 'Cmd+=', 'zoomIn'),
          item('Zoom Out', 'Cmd+-', 'zoomOut'),
          item('Zoom To…', 'Cmd+Y', 'zoomTo'),
          item('Actual Size', 'Cmd+1', 'actualSize'),
          item('Fit Page', 'Cmd+0', 'fitPage'),
          item('Fit Width', 'Cmd+2', 'fitWidth'),
          { type: 'separator' },
          item('Rotate Clockwise', 'Shift+Cmd+=', 'rotateCw'),
          item('Rotate Counterclockwise', 'Shift+Cmd+-', 'rotateCcw'),
          { type: 'separator' },
          item('Read Mode', 'Shift+Cmd+H', 'readMode'),
          item('Full Screen', 'Cmd+L', 'fullScreen'),
          item('Page Thumbnails', 'F4', 'navPane'),
          item('Tools Panel', 'Shift+F4', 'toolsPane'),
        ],
      },
      {
        // (the Mac's Window menu: macOS adds its tiling to it, Move &
        // Resize, Fill, Centre, with their Globe+Ctrl shortcuts, and the
        // list of windows)
        label: 'Window',
        role: 'window',
        submenu: [
          { role: 'minimize' },
          { role: 'zoom' },
          { type: 'separator' },
          item('Next Document', 'Ctrl+Tab', 'nextTab'),
          item('Previous Document', 'Ctrl+Shift+Tab', 'prevTab'),
          { type: 'separator' },
          { role: 'front' },
        ],
      },
      {
        role: 'help',
        submenu: [
          item('Paperwing Manual', 'F1', 'help'),
          {
            label: 'Paperwing Manual as a PDF…',
            click: () => void saveManualPdf(mainWindow),
          },
          { type: 'separator' },
          ...(policies.DisableReportProblem
            ? []
            : [
                item('Report a Problem…', undefined, 'reportProblem'),
                item('Suggest a Feature…', undefined, 'suggestFeature'),
                item('My Reports', undefined, 'myReports'),
                { type: 'separator' },
              ]),
          item("What's New in Paperwing", undefined, 'whatsNew'),
          item('Keyboard Shortcuts', undefined, 'shortcuts'),
          {
            label: 'Paperwing Website',
            click: () => shell.openExternal(pkg.homepage),
          },
          {
            label: 'Paperwing on GitHub',
            click: () =>
              shell.openExternal(
                `https://github.com/${pkg.paperwing.repository}`
              ),
          },
        ],
      },
    ])
  );
}

/* ------------------------------------------------------------------ */
/* Startup                                                             */
/* ------------------------------------------------------------------ */

app.whenReady().then(async () => {
  trace('electron ready');
  policies = await policiesRead;
  if (Object.keys(policies).length)
    trace(`policies ${JSON.stringify(policies)}`);
  registerProtocol();
  // (documents on their way as it crashed)
  void getPieces().clear();
  buildMenu();
  // Recent files that were moved or deleted since leave the jump list (not
  // while the window is starting up)
  setTimeout(() => updateJumpList(), 5000);
  // (copies of signature requests kept for a year)
  setTimeout(
    () =>
      void getRequests()
        .sweep()
        .catch(() => {}),
    20000
  );

  // Exports that aren't PDFs (images, Word, ZIP...) ask where to save
  session.defaultSession.on('will-download', (_e, item) => {
    // (the page is told whether it was saved, or its dialog cancelled)
    item.once('done', (_done, state) => {
      if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send(
          'paperwing:download-done',
          item.getURL(),
          state === 'completed'
        );
    });
    // (tests and benches: straight into their folder, no dialog)
    if (testSaveDir) {
      item.setSavePath(path.join(testSaveDir, item.getFilename()));
      return;
    }
    item.setSaveDialogOptions({
      // (without a title, Electron puts the download's address there:
      // blob:app://paperwing/…, as Linux's save dialog showed)
      title: 'Save As',
      defaultPath: path.join(app.getPath('downloads'), item.getFilename()),
    });
  });

  // PAPERWING_TRACE=1 also lists every request that leaves the machine
  if (process.env.PAPERWING_TRACE) {
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        trace(`network ${details.method} ${details.url}`);
        callback({});
      }
    );
  }

  // Nothing in Paperwing needs the camera, location, notifications etc.
  // Installed fonts (Edit a PDF's "System fonts") only for Paperwing's own
  // pages.
  const allowed = new Set([
    'fullscreen',
    'clipboard-read',
    'clipboard-sanitized-write',
  ]);
  const ownPage = (url) => /^app:\/\/(paperwing|tools)(\/|$)/.test(url || '');
  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, cb, details) => {
      trace(`permission request ${permission} from ${details?.requestingUrl}`);
      cb(
        allowed.has(permission) ||
          (permission === 'local-fonts' && ownPage(details?.requestingUrl))
      );
    }
  );

  createWindow();
  started = true;
  setTimeout(() => {
    pruneOldEngines().catch(() => {});
    pruneRecovery().catch(() => {});
  }, 10000);
  // Reports saved while offline go once the connection is back
  if (!policies.DisableReportProblem) getReporting().startOutbox();

  // (the manual, or a window that's printing, may still be open)
  app.on('activate', () => {
    if (!mainWindow) createWindow();
  });
});

// macOS: the window's close is checked for unsaved work first; once it has
// closed, finish quitting
app.on('before-quit', () => {
  quitting = true;
  reporting?.stopRecording('closed');
});
// (only now is it sure to quit: Cancel keeps the app, and what it does in
// the background, going)
app.on('will-quit', () => {
  reporting?.dispose();
  dragOut?.dispose();
});

app.on('window-all-closed', () => {
  if (!IS_MAC) app.quit();
});
