/**
 * Batch actions' files (src/acro/batch/): the files and folders an action
 * processes, and where it saves what it makes.
 *
 * The page is never trusted with a path of its own making. What it may do
 * comes only from the person's own choices in this process's dialogs:
 * - read: files picked in Add files…, and files found in a folder picked
 *   in Add folder… (a source folder), by their real path: a link that
 *   leads out of the folder is left out, and a file swapped for a link
 *   after it was picked isn't read;
 * - list: source folders only;
 * - write: into a folder picked to save in (an output folder, never
 *   listed or read), or beside a file it may read or one the person opened
 *   in Paperwing through the app's own ways in (an open dialog, the system
 *   opening a file with Paperwing, Save As): "Same folder as original";
 *   known file types, plain names (no folders in them);
 * - replace: only after the person says so in this process's own dialog,
 *   once a run (the page's question isn't enough); never a password-
 *   protected PDF with one that has no password, and never through a
 *   link. Otherwise the new file gets a number: "Report (2).pdf".
 *
 * Saved actions keep their files and folders across restarts
 * (batch-grants.json in the profile): only what the page's saved actions
 * still use, and only what was picked in a dialog here, is kept.
 *
 * Development: PAPERWING_TEST_BATCH_FILES picks those files ("|" between
 * them), PAPERWING_TEST_SOURCE_FOLDER and PAPERWING_TEST_FOLDER those
 * folders, PAPERWING_TEST_BATCH_REPLACE ("yes"/"no") answers the replace
 * question, without the dialogs.
 */
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

/** What a batch may read: PDFs, and what its steps convert to PDF */
const INPUT_EXT = new Set(
  (
    'pdf jpg jpeg png webp bmp gif heic heif tif tiff svg psd ' +
    'doc docx xls xlsx ppt pptx odt ods odp odg rtf pages pub vsd vsdx ' +
    'wpd wps txt csv json xml md markdown eml msg epub mobi fb2 cbz cbr xps oxps'
  ).split(' ')
);
/** What it may write: PDFs, and what its export steps make */
const OUTPUT_EXT = new Set(
  (
    'pdf zip docx xlsx csv txt md json svg png jpg jpeg webp bmp tif tiff ' +
    'cbz html'
  ).split(' ')
);
/** Most files listed from one folder (with its subfolders) */
const MAX_LISTED = 5000;
/** How deep subfolders are followed */
const MAX_DEPTH = 12;
/** Most files and folders kept for saved actions */
const MAX_KEPT = 500;

const extOf = (p) => path.extname(p).slice(1).toLowerCase();

/** A plain file name: no folders, nothing Windows refuses, a known type */
function cleanName(name) {
  const clean = String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 180);
  if (!clean || !OUTPUT_EXT.has(extOf(clean))) return null;
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)
    ? `_${clean}`
    : clean;
}

/** "Report.pdf" -> "Report (2).pdf" while the name is taken */
async function freeName(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let k = 1; k < 10000; k++) {
    const candidate = k === 1 ? name : `${base} (${k})${ext}`;
    try {
      await fsp.lstat(path.join(dir, candidate));
    } catch {
      return candidate;
    }
  }
  throw new Error('no free name');
}

/** The real path, or null when it isn't there */
const realOf = (p) => fsp.realpath(p).catch(() => null);

/** Whether `p` is `root` or inside it (real paths) */
function inside(root, p, key) {
  const r = key(root);
  const k = key(p);
  return k === r || k.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
}

/**
 * Files of a folder a batch may take, sorted by name (subfolders' too).
 * Each by its real path, which must stay inside the folder: a link (or a
 * junction) to somewhere else is left out, one inside it is followed.
 * Cloud placeholders (OneDrive's files on demand) are ordinary files to
 * this: they aren't links.
 */
async function listFolder(dir, subfolders, key = (p) => p) {
  const out = [];
  const root = await realOf(dir);
  if (!root) return out;
  const seen = new Set();
  const walk = async (folder, shown, depth) => {
    const real = await realOf(folder);
    if (!real || !inside(root, real, key) || seen.has(key(real))) return;
    seen.add(key(real));
    let entries;
    try {
      entries = await fsp.readdir(folder, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true })
    );
    for (const e of entries) {
      if (out.length >= MAX_LISTED) return;
      // (hidden files left out, as a file manager does)
      if (e.name.startsWith('.')) continue;
      const full = path.join(folder, e.name);
      const target = await realOf(full);
      if (!target || !inside(root, target, key)) continue;
      const stat = await fsp.stat(target).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) {
        if (subfolders && depth < MAX_DEPTH)
          await walk(full, path.join(shown, e.name), depth + 1);
      } else if (stat.isFile() && INPUT_EXT.has(extOf(e.name))) {
        out.push({ path: full, real: target, name: e.name, size: stat.size });
      }
    }
  };
  await walk(dir, dir, 0);
  return out;
}

/** Whether PDF bytes have a password: its trailer says so (/Encrypt),
 *  near the end of the file, or near the start for a linearized one */
function hasPassword(buf) {
  const n = 256 * 1024;
  const look = (b) => Buffer.from(b).toString('latin1').includes('/Encrypt');
  return buf.length <= 2 * n
    ? look(buf)
    : look(buf.subarray(0, n)) || look(buf.subarray(buf.length - n));
}

async function fileHasPassword(p) {
  const handle = await fsp.open(p, 'r').catch(() => null);
  if (!handle) return false;
  try {
    const { size } = await handle.stat();
    const n = 256 * 1024;
    const read = async (pos, len) => {
      const b = Buffer.alloc(len);
      await handle.read(b, 0, len, pos);
      return b;
    };
    if (size <= 2 * n) return hasPassword(await read(0, size));
    return hasPassword(
      Buffer.concat([await read(0, n), await read(size - n, n)])
    );
  } finally {
    await handle.close();
  }
}

/**
 * The bridge's handlers. `deps`: ipcMain, dialog, app, shell, the window
 * getter, senderIsApp, pathKey, givenPaths (files the person opened in
 * Paperwing through its own dialogs or the system), writeAtomic,
 * lastFolder.
 */
function registerBatch(deps) {
  const {
    ipcMain,
    dialog,
    app,
    window,
    senderIsApp,
    pathKey,
    givenPaths,
    writeAtomic,
    lastFolder,
  } = deps;

  /** Files it may read: path key -> { path, real } */
  const readable = new Map();
  /** Of those, the ones picked in Add files… (a saved action keeps these) */
  const picked = new Set();
  /** Folders it may list (and read from): path key -> path */
  const sources = new Map();
  /** Folders it may only save in: path key -> path */
  const outputs = new Map();
  /** Files it saved (Show in folder) */
  const written = new Set();
  /** The run allowed to replace files (the person said so here) */
  let replaceToken = null;
  /** ZIPs being written: id -> { tmp, handle, dir, name, overwrite } */
  const zips = new Map();

  const grantsFile = () =>
    path.join(app.getPath('userData'), 'batch-grants.json');
  /** What saved actions keep (read at start, written by batch-keep) */
  let kept = { files: [], sources: [], outputs: [] };
  try {
    const data = JSON.parse(fs.readFileSync(grantsFile(), 'utf8'));
    const list = (v) =>
      Array.isArray(v)
        ? v.filter((p) => typeof p === 'string' && path.isAbsolute(p))
        : [];
    kept = {
      files: list(data.files).slice(0, MAX_KEPT),
      sources: list(data.sources).slice(0, MAX_KEPT),
      outputs: list(data.outputs).slice(0, MAX_KEPT),
    };
  } catch {
    /* none yet */
  }
  // (a kept file is read by its real path, found again when it's used)
  for (const p of kept.files) {
    readable.set(pathKey(p), { path: p, real: null });
    picked.add(pathKey(p));
  }
  for (const p of kept.sources) sources.set(pathKey(p), p);
  for (const p of kept.outputs) outputs.set(pathKey(p), p);
  /** Keys allowed only because a saved action kept them (not picked
   *  since): they go when no saved action uses them any more */
  const keptOnly = {
    files: new Set(kept.files.map(pathKey)),
    sources: new Set(kept.sources.map(pathKey)),
    outputs: new Set(kept.outputs.map(pathKey)),
  };

  const addReadable = (p, real) => readable.set(pathKey(p), { path: p, real });

  /** The file's info, when it may be read and is still the file picked */
  const readableInfo = async (p) => {
    const entry = readable.get(pathKey(p));
    if (!entry || !INPUT_EXT.has(extOf(p))) return null;
    const real = await realOf(p);
    if (!real) return null;
    if (entry.real && pathKey(real) !== pathKey(entry.real)) return null;
    // (a kept file: its folder may hold links; it must not have become one)
    if (!entry.real) {
      const l = await fsp.lstat(p).catch(() => null);
      if (!l || l.isSymbolicLink()) return null;
      entry.real = real;
    }
    const stat = await fsp.stat(real).catch(() => null);
    if (!stat?.isFile()) return null;
    return { path: p, name: path.basename(p), size: stat.size, real };
  };

  /** Folders it may save into: picked ones, and those of files it may
   *  read or the person opened */
  const writableDir = (dir) => {
    const key = pathKey(dir);
    if (outputs.has(key) || sources.has(key)) return true;
    for (const k of readable.keys()) if (pathKey(path.dirname(k)) === key) return true;
    for (const p of givenPaths) if (pathKey(path.dirname(p)) === key) return true;
    return false;
  };

  const testFiles =
    (!app.isPackaged && process.env.PAPERWING_TEST_BATCH_FILES) || '';
  const testFolder = (!app.isPackaged && process.env.PAPERWING_TEST_FOLDER) || '';
  const testSource =
    (!app.isPackaged && process.env.PAPERWING_TEST_SOURCE_FOLDER) || testFolder;
  const testReplace =
    (!app.isPackaged && process.env.PAPERWING_TEST_BATCH_REPLACE) || '';

  // Add files…: any file a step takes, several at once
  ipcMain.handle('paperwing:batch-pick-files', async (e) => {
    if (!senderIsApp(e)) return [];
    let paths;
    if (testFiles) paths = testFiles.split('|').filter(Boolean);
    else {
      const start = await lastFolder();
      const { canceled, filePaths } = await dialog.showOpenDialog(window(), {
        title: 'Add files',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'PDFs and files Paperwing converts', extensions: [...INPUT_EXT] },
          { name: 'PDF', extensions: ['pdf'] },
        ],
        ...(start ? { defaultPath: start } : {}),
      });
      if (canceled) return [];
      paths = filePaths;
    }
    const out = [];
    for (const p of paths) {
      if (!INPUT_EXT.has(extOf(p))) continue;
      const real = await realOf(p);
      const stat = real && (await fsp.stat(real).catch(() => null));
      if (!stat?.isFile()) continue;
      addReadable(p, real);
      picked.add(pathKey(p));
      keptOnly.files.delete(pathKey(p));
      out.push({ path: p, name: path.basename(p), size: stat.size });
    }
    return out;
  });

  // A folder: to process its files ('source'), or to save in ('output'):
  // the dialog's title is this process's, whatever the page asks
  ipcMain.handle('paperwing:batch-pick-folder', async (e, purpose) => {
    if (!senderIsApp(e)) return null;
    const source = purpose === 'source';
    let dir = source ? testSource : testFolder;
    if (!dir) {
      const { canceled, filePaths } = await dialog.showOpenDialog(window(), {
        title: source ? 'Add a folder to process' : 'Save the files in',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: (await lastFolder()) ?? app.getPath('documents'),
      });
      if (canceled || !filePaths[0]) return null;
      dir = filePaths[0];
    }
    (source ? sources : outputs).set(pathKey(dir), dir);
    keptOnly[source ? 'sources' : 'outputs'].delete(pathKey(dir));
    return { path: dir, name: path.basename(dir) || dir };
  });

  // The files in a folder picked to process
  ipcMain.handle('paperwing:batch-list-folder', async (e, dir, subfolders) => {
    if (!senderIsApp(e) || typeof dir !== 'string') return null;
    if (!sources.has(pathKey(dir))) return { ok: false, error: 'not-allowed' };
    try {
      if (!(await fsp.stat(dir)).isDirectory())
        return { ok: false, error: 'missing' };
    } catch {
      return { ok: false, error: 'missing' };
    }
    const found = await listFolder(dir, subfolders !== false, pathKey);
    for (const f of found) addReadable(f.path, f.real);
    return {
      ok: true,
      files: found.map(({ path: p, name, size }) => ({ path: p, name, size })),
    };
  });

  // A saved action's files: each still there, gone, or to be picked again
  // (not one picked here, or no longer the file that was)
  ipcMain.handle('paperwing:batch-check-files', async (e, paths) => {
    if (!senderIsApp(e) || !Array.isArray(paths)) return [];
    const out = [];
    for (const p of paths.slice(0, 500)) {
      if (typeof p !== 'string') {
        out.push({ state: 'pick' });
        continue;
      }
      if (!readable.has(pathKey(p))) {
        out.push({ state: 'pick' });
        continue;
      }
      const info = await readableInfo(p);
      if (info) out.push({ state: 'ok', path: p, name: info.name, size: info.size });
      else out.push({ state: (await realOf(p)) ? 'pick' : 'missing' });
    }
    return out;
  });

  // A file's bytes, when its turn comes
  ipcMain.handle('paperwing:batch-read', async (e, filePath) => {
    if (!senderIsApp(e) || typeof filePath !== 'string') return null;
    const info = await readableInfo(filePath);
    return info ? fsp.readFile(info.real) : null;
  });

  // Which of these files Same folder may save beside (open documents not
  // opened through Paperwing's own ways in are asked a folder instead)
  ipcMain.handle('paperwing:batch-beside', (e, paths) => {
    if (!senderIsApp(e) || !Array.isArray(paths)) return [];
    return paths
      .slice(0, 5000)
      .map(
        (p) =>
          typeof p === 'string' &&
          (readable.has(pathKey(p)) ||
            [...givenPaths].some((g) => pathKey(g) === pathKey(p)))
      );
  });

  // A saved action's own folder: may it still save there (kept, or picked
  // since)? If not, the page asks for it again
  ipcMain.handle('paperwing:batch-can-save', async (e, dir) => {
    if (!senderIsApp(e) || typeof dir !== 'string') return false;
    if (!outputs.has(pathKey(dir)) && !sources.has(pathKey(dir))) return false;
    return !!(await fsp.stat(dir).catch(() => null))?.isDirectory();
  });

  // A run starts: may it replace files? Asked here, in this process's own
  // dialog, once a run
  ipcMain.handle('paperwing:batch-run-start', async (e, opts) => {
    if (!senderIsApp(e)) return { replace: false, token: null };
    replaceToken = null;
    if (!opts?.replace) return { replace: false, token: null };
    const action = String(opts.action ?? '').slice(0, 80);
    const originals = opts.originals === true;
    let yes;
    if (testReplace) yes = testReplace === 'yes';
    else {
      const { response } = await dialog.showMessageBox(window(), {
        type: 'warning',
        buttons: [originals ? 'Replace the originals' : 'Replace them', 'Add a number instead'],
        defaultId: 1,
        cancelId: 1,
        title: 'Replace files?',
        message: originals
          ? `“${action}” saves over the files it processes.`
          : `“${action}” replaces files with the same names as the ones it makes.`,
        detail:
          'Their old contents can’t be got back. A file with a password is never replaced by one without.',
      });
      yes = response === 0;
    }
    if (!yes) return { replace: false, token: null };
    replaceToken = crypto.randomBytes(16).toString('hex');
    return { replace: true, token: replaceToken };
  });

  ipcMain.handle('paperwing:batch-run-end', async (e, token) => {
    if (!senderIsApp(e)) return;
    if (token && token === replaceToken) replaceToken = null;
    // (a ZIP the run didn't finish)
    for (const id of [...zips.keys()]) await closeZip(id, false);
  });

  /**
   * Where a new file goes: the folder checked, the name cleaned; replacing
   * only with the run's permission, never through a link, never a file
   * with a password by one without
   */
  async function target(dir, name, data, overwrite, token) {
    if (typeof dir !== 'string') return { error: 'invalid' };
    const clean = cleanName(name);
    if (!clean) return { error: 'name' };
    if (!writableDir(dir)) return { error: 'not-allowed' };
    try {
      if (!(await fsp.stat(dir)).isDirectory()) return { error: 'missing' };
    } catch {
      return { error: 'missing' };
    }
    let replace = overwrite === true && !!token && token === replaceToken;
    const existing = await fsp.lstat(path.join(dir, clean)).catch(() => null);
    if (replace && existing) {
      if (!existing.isFile()) replace = false;
      else if (
        extOf(clean) === 'pdf' &&
        data &&
        (await fileHasPassword(path.join(dir, clean))) &&
        !hasPassword(data)
      )
        replace = false;
    }
    const final = replace ? clean : await freeName(dir, clean);
    const full = path.join(dir, final);
    // (the name has no folders in it, so it stays in the folder)
    if (pathKey(path.dirname(full)) !== pathKey(dir)) return { error: 'name' };
    return { full, name: final, replaced: !!existing && final === clean };
  }

  // A made file saved
  ipcMain.handle(
    'paperwing:batch-write',
    async (e, dir, name, data, overwrite, token) => {
      if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
      if (!(data instanceof Uint8Array)) return { ok: false, error: 'invalid' };
      const t = await target(dir, name, data, overwrite, token);
      if (t.error) return { ok: false, error: t.error };
      try {
        await writeAtomic(t.full, data);
      } catch (err) {
        return { ok: false, error: 'failed', message: String(err?.message ?? err) };
      }
      written.add(pathKey(t.full));
      return { ok: true, path: t.full, name: t.name, replaced: t.replaced };
    }
  );

  // One ZIP of everything, written as the files come (none of them kept
  // in memory): a hidden part file, renamed into place when it's done
  ipcMain.handle('paperwing:batch-zip-open', async (e, dir, name) => {
    if (!senderIsApp(e)) return { ok: false, error: 'invalid' };
    if (extOf(String(name)) !== 'zip') return { ok: false, error: 'name' };
    const t = await target(dir, name, null, false, null);
    if (t.error) return { ok: false, error: t.error };
    const id = crypto.randomBytes(8).toString('hex');
    const tmp = path.join(dir, `.${t.name}.${id}.part`);
    try {
      const handle = await fsp.open(tmp, 'wx');
      zips.set(id, { tmp, handle, dir, name });
      return { ok: true, id };
    } catch (err) {
      return { ok: false, error: 'failed', message: String(err?.message ?? err) };
    }
  });

  ipcMain.handle('paperwing:batch-zip-add', async (e, id, data) => {
    const z = senderIsApp(e) && zips.get(id);
    if (!z || !(data instanceof Uint8Array)) return false;
    await z.handle.write(data);
    return true;
  });

  async function closeZip(id, keep, overwrite, token) {
    const z = zips.get(id);
    if (!z) return { ok: false, error: 'invalid' };
    zips.delete(id);
    try {
      await z.handle.sync();
    } finally {
      await z.handle.close();
    }
    if (!keep) {
      await fsp.rm(z.tmp, { force: true });
      return { ok: false, error: 'cancelled' };
    }
    const t = await target(z.dir, z.name, null, overwrite, token);
    if (t.error) {
      await fsp.rm(z.tmp, { force: true });
      return { ok: false, error: t.error };
    }
    await fsp.rename(z.tmp, t.full);
    written.add(pathKey(t.full));
    return { ok: true, path: t.full, name: t.name, replaced: t.replaced };
  }

  ipcMain.handle('paperwing:batch-zip-close', (e, id, keep, overwrite, token) =>
    senderIsApp(e)
      ? closeZip(id, keep === true, overwrite, token)
      : { ok: false, error: 'invalid' }
  );

  // What the saved actions use: kept across restarts (only what was
  // picked here; anything else asked for is ignored)
  ipcMain.handle('paperwing:batch-keep', async (e, use) => {
    if (!senderIsApp(e) || !use) return false;
    const pick = (list, has) =>
      (Array.isArray(list) ? list : [])
        .filter((p) => typeof p === 'string' && has(pathKey(p)))
        .slice(0, MAX_KEPT);
    kept = {
      files: pick(use.files, (k) => picked.has(k)),
      sources: pick(use.sources, (k) => sources.has(k)),
      outputs: pick(use.outputs, (k) => outputs.has(k)),
    };
    // (what was allowed only for a saved action that no longer uses it
    // goes now, not just at the next start)
    const still = (list) => new Set(list.map(pathKey));
    const keep = { files: still(kept.files), sources: still(kept.sources), outputs: still(kept.outputs) };
    for (const k of [...keptOnly.files])
      if (!keep.files.has(k)) {
        keptOnly.files.delete(k);
        picked.delete(k);
        readable.delete(k);
      }
    for (const k of [...keptOnly.sources])
      if (!keep.sources.has(k)) {
        keptOnly.sources.delete(k);
        sources.delete(k);
      }
    for (const k of [...keptOnly.outputs])
      if (!keep.outputs.has(k)) {
        keptOnly.outputs.delete(k);
        outputs.delete(k);
      }
    await fsp.writeFile(grantsFile(), JSON.stringify(kept)).catch(() => {});
    return true;
  });

  // Show in folder, for any file the run saved (not only PDFs)
  ipcMain.handle('paperwing:batch-show', async (e, filePath) => {
    if (!senderIsApp(e) || typeof filePath !== 'string') return false;
    if (!written.has(pathKey(filePath))) return false;
    const l = await fsp.lstat(filePath).catch(() => null);
    if (!l?.isFile()) return false;
    deps.shell.showItemInFolder(filePath);
    return true;
  });
}

module.exports = {
  registerBatch,
  cleanName,
  freeName,
  listFolder,
  hasPassword,
  INPUT_EXT,
};
