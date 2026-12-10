/**
 * Batch actions' files (src/acro/batch/): the files and folders an action
 * processes, and where it saves what it makes.
 *
 * The page is never trusted with a path of its own making:
 * - it reads only files the person picked here, found in a folder they
 *   picked here, or opened in Paperwing;
 * - it lists only folders the person picked here (kept in batch-folders.json
 *   in the profile, so a saved action's folder works after a restart:
 *   only this process writes that file);
 * - it writes only into a picked folder, or the folder of a file it may
 *   read ("Same folder as original"), files with a known extension, under a
 *   plain name (no folders in it). A file of that name is replaced only
 *   when asked to (overwrite), else the new one gets a number: "Report
 *   (2).pdf".
 *
 * Development: PAPERWING_TEST_BATCH_FILES picks those files ("|" between
 * them) and PAPERWING_TEST_FOLDER that folder, without the dialogs.
 */
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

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
/** Most folders remembered */
const MAX_FOLDERS = 200;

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
      await fsp.access(path.join(dir, candidate));
    } catch {
      return candidate;
    }
  }
  throw new Error('no free name');
}

/** Files of a folder a batch may take, sorted by name (subfolders' too) */
async function listFolder(dir, subfolders) {
  const out = [];
  const walk = async (folder, depth) => {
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
      // (hidden files and links are left out: a link could lead anywhere)
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const full = path.join(folder, e.name);
      if (e.isDirectory()) {
        if (subfolders && depth < MAX_DEPTH) await walk(full, depth + 1);
      } else if (e.isFile() && INPUT_EXT.has(extOf(e.name))) {
        const stat = await fsp.stat(full).catch(() => null);
        if (stat) out.push({ path: full, name: e.name, size: stat.size });
      }
    }
  };
  await walk(dir, 0);
  return out;
}

/**
 * The bridge's handlers. `deps`: ipcMain, dialog, app, the window getter,
 * senderIsApp, pathKey, knownPaths (files opened in Paperwing),
 * chosenFolders (picked in this session), writeAtomic, lastFolder.
 */
function registerBatch(deps) {
  const {
    ipcMain,
    dialog,
    app,
    window,
    senderIsApp,
    pathKey,
    knownPaths,
    chosenFolders,
    writeAtomic,
    lastFolder,
  } = deps;
  /** Files the page may read (picked, or found in a picked folder) */
  const readable = new Set();
  const foldersFile = () =>
    path.join(app.getPath('userData'), 'batch-folders.json');
  /** Folders picked for batch actions, remembered across restarts */
  let remembered = null;
  const loadFolders = () => {
    if (remembered) return remembered;
    remembered = new Set();
    try {
      const list = JSON.parse(fs.readFileSync(foldersFile(), 'utf8'));
      if (Array.isArray(list))
        for (const p of list.slice(-MAX_FOLDERS))
          if (typeof p === 'string') remembered.add(p);
    } catch {
      /* none yet */
    }
    return remembered;
  };
  const rememberFolder = (dir) => {
    const set = loadFolders();
    set.delete(dir);
    set.add(dir);
    const list = [...set].slice(-MAX_FOLDERS);
    remembered = new Set(list);
    fsp.writeFile(foldersFile(), JSON.stringify(list)).catch(() => {});
  };
  const folderAllowed = (dir) =>
    chosenFolders.has(pathKey(dir)) ||
    [...loadFolders()].some((p) => pathKey(p) === pathKey(dir));
  /** A folder it may save into: a picked one, or one a file it may read
   *  is in (Same folder as original) */
  const writableDir = (dir) => {
    if (folderAllowed(dir)) return true;
    const key = pathKey(dir);
    for (const p of [...readable, ...knownPaths])
      if (pathKey(path.dirname(p)) === key) return true;
    return false;
  };
  const isFile = (p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  };

  const testFiles =
    (!app.isPackaged && process.env.PAPERWING_TEST_BATCH_FILES) || '';
  const testFolder = (!app.isPackaged && process.env.PAPERWING_TEST_FOLDER) || '';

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
      if (!INPUT_EXT.has(extOf(p)) || !isFile(p)) continue;
      readable.add(pathKey(p));
      out.push({ path: p, name: path.basename(p), size: fs.statSync(p).size });
    }
    return out;
  });

  // Add folder… (and A specific folder): remembered for saved actions
  ipcMain.handle('paperwing:batch-pick-folder', async (e, title) => {
    if (!senderIsApp(e)) return null;
    let dir = testFolder;
    if (!dir) {
      const { canceled, filePaths } = await dialog.showOpenDialog(window(), {
        title: typeof title === 'string' ? title.slice(0, 100) : undefined,
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: (await lastFolder()) ?? app.getPath('documents'),
      });
      if (canceled || !filePaths[0]) return null;
      dir = filePaths[0];
    }
    chosenFolders.add(pathKey(dir));
    rememberFolder(dir);
    return { path: dir, name: path.basename(dir) || dir };
  });

  // The files in a folder the person picked
  ipcMain.handle('paperwing:batch-list-folder', async (e, dir, subfolders) => {
    if (!senderIsApp(e) || typeof dir !== 'string') return null;
    if (!folderAllowed(dir)) return { ok: false, error: 'not-allowed' };
    try {
      if (!(await fsp.stat(dir)).isDirectory())
        return { ok: false, error: 'missing' };
    } catch {
      return { ok: false, error: 'missing' };
    }
    const files = await listFolder(dir, subfolders !== false);
    for (const f of files) readable.add(pathKey(f.path));
    return { ok: true, files };
  });

  // Saved files of an action (picked in an earlier session): which are
  // still there. Only ones it may read are said to be.
  ipcMain.handle('paperwing:batch-check-files', async (e, paths) => {
    if (!senderIsApp(e) || !Array.isArray(paths)) return [];
    return paths.slice(0, 500).map((p) => {
      if (typeof p !== 'string') return null;
      const key = pathKey(p);
      const inFolder = folderAllowed(path.dirname(p));
      if (!readable.has(key) && !knownPaths.has(key) && !inFolder) return null;
      if (!INPUT_EXT.has(extOf(p)) || !isFile(p)) return null;
      readable.add(key);
      return { path: p, name: path.basename(p), size: fs.statSync(p).size };
    });
  });

  // A file's bytes, when its turn comes
  ipcMain.handle('paperwing:batch-read', async (e, filePath) => {
    if (!senderIsApp(e) || typeof filePath !== 'string') return null;
    const key = pathKey(filePath);
    if (!readable.has(key) && !knownPaths.has(key)) return null;
    return fsp.readFile(filePath);
  });

  // A made file saved; never over another unless overwrite is asked for
  ipcMain.handle(
    'paperwing:batch-write',
    async (e, dir, name, data, overwrite) => {
      if (!senderIsApp(e) || typeof dir !== 'string')
        return { ok: false, error: 'invalid' };
      if (!(data instanceof Uint8Array)) return { ok: false, error: 'invalid' };
      const clean = cleanName(name);
      if (!clean) return { ok: false, error: 'name' };
      if (!writableDir(dir)) return { ok: false, error: 'not-allowed' };
      try {
        if (!(await fsp.stat(dir)).isDirectory())
          return { ok: false, error: 'missing' };
      } catch {
        return { ok: false, error: 'missing' };
      }
      const target =
        overwrite === true ? clean : await freeName(dir, clean);
      const full = path.join(dir, target);
      // (the name has no folders in it, so it stays in the folder)
      if (pathKey(path.dirname(full)) !== pathKey(dir))
        return { ok: false, error: 'name' };
      const replaced = fs.existsSync(full);
      try {
        await writeAtomic(full, data);
      } catch (err) {
        return { ok: false, error: 'failed', message: String(err?.message ?? err) };
      }
      // (it may be opened, saved over or shown in its folder from here)
      knownPaths.add(pathKey(full));
      return { ok: true, path: full, name: target, replaced };
    }
  );

  // Show in folder, for any file the run saved (not only PDFs)
  ipcMain.handle('paperwing:batch-show', (e, filePath) => {
    if (!senderIsApp(e) || typeof filePath !== 'string') return false;
    if (!knownPaths.has(pathKey(filePath)) || !isFile(filePath)) return false;
    deps.shell.showItemInFolder(filePath);
    return true;
  });
}

module.exports = { registerBatch, cleanName, freeName, listFolder, INPUT_EXT };
