// Batch actions' files (batch.cjs): what the page may read, list and write.
// The page is never trusted with a path of its own making.
//   node --test desktop/tests/batch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerBatch, cleanName, freeName, listFolder } = require('../batch.cjs');

const root = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-batch-test-'));
mkdirSync(join(root, 'profile'));
test.after(() => rmSync(root, { recursive: true, force: true }));

/** The bridge with stand-ins for Electron; `pick` is what the dialogs pick */
function bridge() {
  const handlers = new Map();
  const pick = { files: [], folder: '' };
  const knownPaths = new Set();
  const chosenFolders = new Set();
  const key = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  registerBatch({
    ipcMain: { handle: (name, fn) => handlers.set(name.replace('paperwing:batch-', ''), fn) },
    dialog: {
      showOpenDialog: async (_w, o) =>
        o.properties.includes('openDirectory')
          ? { canceled: !pick.folder, filePaths: [pick.folder] }
          : { canceled: !pick.files.length, filePaths: pick.files },
    },
    app: { isPackaged: true, getPath: () => join(root, 'profile') },
    window: () => null,
    senderIsApp: (e) => e.app === true,
    pathKey: key,
    knownPaths,
    chosenFolders,
    writeAtomic: async (p, data) => writeFileSync(p, data),
    lastFolder: async () => null,
    shell: { showItemInFolder: () => {} },
  });
  const app = { app: true };
  const call = (name, ...args) => handlers.get(name)(app, ...args);
  return { call, handlers, pick, knownPaths, chosenFolders, key };
}

const make = (dir, files) => {
  mkdirSync(dir, { recursive: true });
  for (const [n, body] of Object.entries(files)) {
    mkdirSync(join(dir, n, '..'), { recursive: true });
    writeFileSync(join(dir, n), body);
  }
};

test('file names: plain, a known type, nothing Windows refuses', () => {
  assert.equal(cleanName('Report.pdf'), 'Report.pdf');
  assert.equal(cleanName('../../evil.pdf'), '_.._evil.pdf');
  assert.equal(cleanName('a/b\\c.pdf'), 'a_b_c.pdf');
  assert.equal(cleanName('con.pdf'), '_con.pdf');
  assert.equal(cleanName('run.exe'), null);
  assert.equal(cleanName('noext'), null);
  assert.equal(cleanName(''), null);
});

test('a taken name gets a number', async () => {
  const dir = join(root, 'free');
  make(dir, { 'a.pdf': 'x', 'a (2).pdf': 'x' });
  assert.equal(await freeName(dir, 'a.pdf'), 'a (3).pdf');
  assert.equal(await freeName(dir, 'b.pdf'), 'b.pdf');
});

test('a folder lists the files a step takes, not hidden ones', async () => {
  const dir = join(root, 'list');
  make(dir, {
    'b.pdf': 'x',
    'a.docx': 'x',
    'notes.exe': 'x',
    '.hidden.pdf': 'x',
    'sub/c.pdf': 'x',
  });
  assert.deepEqual(
    (await listFolder(dir, false)).map((f) => f.name),
    ['a.docx', 'b.pdf']
  );
  assert.deepEqual(
    (await listFolder(dir, true)).map((f) => f.name),
    ['a.docx', 'b.pdf', 'c.pdf']
  );
});

test('it reads and lists only what was picked', async () => {
  const b = bridge();
  const dir = join(root, 'picked');
  const other = join(root, 'other');
  make(dir, { 'one.pdf': '%PDF-one', 'two.pdf': '%PDF-two' });
  make(other, { 'secret.pdf': '%PDF-secret' });
  // Not from the app: nothing
  assert.deepEqual(await b.handlers.get('pick-files')({ app: false }), []);
  // Not picked: refused
  assert.equal(await b.call('read', join(other, 'secret.pdf')), null);
  assert.deepEqual(await b.call('list-folder', other, true), { ok: false, error: 'not-allowed' });
  b.pick.files = [join(dir, 'one.pdf'), join(dir, 'x.exe')];
  const picked = await b.call('pick-files');
  assert.deepEqual(picked.map((f) => f.name), ['one.pdf']);
  assert.equal(String(await b.call('read', join(dir, 'one.pdf'))), '%PDF-one');
  assert.equal(await b.call('read', join(dir, 'two.pdf')), null);
  // A picked folder: listed, its files readable, remembered after a restart
  b.pick.folder = dir;
  await b.call('pick-folder', 'Add a folder');
  const listed = await b.call('list-folder', dir, false);
  assert.equal(listed.ok, true);
  assert.equal(String(await b.call('read', join(dir, 'two.pdf'))), '%PDF-two');
  await new Promise((r) => setTimeout(r, 100));
  const after = bridge();
  assert.equal((await after.call('list-folder', dir, false)).ok, true);
  assert.deepEqual(
    (await after.call('check-files', [join(dir, 'one.pdf'), join(other, 'secret.pdf')])).map(
      (f) => f?.name ?? null
    ),
    ['one.pdf', null]
  );
});

test('it writes only into a picked folder or beside a file it may read', async () => {
  const b = bridge();
  const dir = join(root, 'write');
  const out = join(root, 'write-out');
  const elsewhere = join(root, 'elsewhere');
  make(dir, { 'in.pdf': '%PDF' });
  make(out, {});
  make(elsewhere, {});
  const data = new Uint8Array([37, 80, 68, 70]);
  assert.deepEqual(await b.call('write', elsewhere, 'a.pdf', data, false), {
    ok: false,
    error: 'not-allowed',
  });
  b.pick.files = [join(dir, 'in.pdf')];
  await b.call('pick-files');
  // Beside the original
  const beside = await b.call('write', dir, 'in_done.pdf', data, false);
  assert.equal(beside.ok, true);
  // A picked folder; a taken name gets a number unless overwrite
  b.pick.folder = out;
  await b.call('pick-folder');
  const first = await b.call('write', out, 'r.pdf', data, false);
  const second = await b.call('write', out, 'r.pdf', data, false);
  assert.equal(first.name, 'r.pdf');
  assert.equal(second.name, 'r (2).pdf');
  assert.equal(second.replaced, false);
  const over = await b.call('write', out, 'r.pdf', new Uint8Array([1]), true);
  assert.equal(over.name, 'r.pdf');
  assert.equal(over.replaced, true);
  assert.equal(readFileSync(join(out, 'r.pdf')).length, 1);
  // No way out of the folder, no unknown types
  const sneaky = await b.call('write', out, '../escape.pdf', data, false);
  assert.equal(sneaky.ok, true);
  assert.equal(sneaky.name, '.._escape.pdf'.replace(/^[.\s]+/, ''));
  assert.deepEqual(await b.call('write', out, 'run.exe', data, false), { ok: false, error: 'name' });
  assert.deepEqual(await b.call('write', out, 'a.pdf', 'not bytes', false), {
    ok: false,
    error: 'invalid',
  });
  // Show in folder: only files it saved
  assert.equal(await b.call('show', first.path), true);
  assert.equal(await b.call('show', join(elsewhere, 'a.pdf')), false);
});
