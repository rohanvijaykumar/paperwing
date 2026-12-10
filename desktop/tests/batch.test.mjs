// Batch actions' files (batch.cjs): what the page may read, list and write.
// The page is never trusted with a path of its own making: it reads files
// picked in the app's own dialogs (or found in a folder picked to process),
// saves in folders picked to save in or beside those files, and replaces a
// file only when the app itself asked, never by a copy without its password.
//   node --test desktop/tests/batch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerBatch, cleanName, freeName, listFolder, hasPassword } = require('../batch.cjs');

const root = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-batch-test-'));
test.after(() => rmSync(root, { recursive: true, force: true }));

const key = (p) =>
  process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);

/** A link, when this system lets us make one (Windows may not) */
function link(target, at, type = 'file') {
  try {
    symlinkSync(target, at, process.platform === 'win32' && type === 'dir' ? 'junction' : type);
    return true;
  } catch {
    return false;
  }
}

/**
 * The bridge with stand-ins for Electron. `pick` is what the dialogs pick,
 * `answer` the Replace? dialog's answer (0 = replace); `profile` holds what
 * it keeps between starts.
 */
function bridge(profile, givenPaths = new Set()) {
  mkdirSync(profile, { recursive: true });
  const handlers = new Map();
  const pick = { files: [], folder: '', answer: 1, asked: 0 };
  registerBatch({
    ipcMain: { handle: (name, fn) => handlers.set(name.replace('paperwing:batch-', ''), fn) },
    dialog: {
      showOpenDialog: async (_w, o) =>
        o.properties.includes('openDirectory')
          ? { canceled: !pick.folder, filePaths: [pick.folder] }
          : { canceled: !pick.files.length, filePaths: pick.files },
      showMessageBox: async () => {
        pick.asked++;
        return { response: pick.answer };
      },
    },
    app: { isPackaged: true, getPath: () => profile },
    window: () => null,
    senderIsApp: (e) => e.app === true,
    pathKey: key,
    givenPaths,
    writeAtomic: async (p, data) => writeFileSync(p, data),
    lastFolder: async () => null,
    shell: { showItemInFolder: () => {} },
  });
  const app = { app: true };
  const call = (name, ...args) => handlers.get(name)(app, ...args);
  const pickFiles = (...files) => {
    pick.files = files;
    return call('pick-files');
  };
  const pickFolder = (dir, purpose) => {
    pick.folder = dir;
    return call('pick-folder', purpose);
  };
  return { call, handlers, pick, pickFiles, pickFolder };
}

const make = (dir, files = {}) => {
  mkdirSync(dir, { recursive: true });
  for (const [n, body] of Object.entries(files)) {
    mkdirSync(join(dir, n, '..'), { recursive: true });
    writeFileSync(join(dir, n), body);
  }
};

const data = new Uint8Array(Buffer.from('%PDF-1.7 new'));
const locked = '%PDF-1.7\ntrailer << /Encrypt 5 0 R >>\n%%EOF';

test('file names: plain, a known type, nothing Windows refuses', async () => {
  assert.equal(cleanName('Report.pdf'), 'Report.pdf');
  assert.equal(cleanName('../../evil.pdf'), '_.._evil.pdf');
  assert.equal(cleanName('a/b\\c.pdf'), 'a_b_c.pdf');
  assert.equal(cleanName('con.pdf'), '_con.pdf');
  assert.equal(cleanName('run.exe'), null);
  assert.equal(cleanName('noext'), null);
  assert.equal(cleanName(''), null);
  const dir = join(root, 'free');
  make(dir, { 'a.pdf': 'x', 'a (2).pdf': 'x' });
  assert.equal(await freeName(dir, 'a.pdf'), 'a (3).pdf');
  assert.equal(await freeName(dir, 'b.pdf'), 'b.pdf');
});

test('a password is seen in the trailer, at the end or the start', () => {
  assert.equal(hasPassword(Buffer.from(locked)), true);
  assert.equal(hasPassword(Buffer.from('%PDF-1.7 plain %%EOF')), false);
  const big = Buffer.alloc(2_000_000, 0x20);
  assert.equal(hasPassword(big), false);
  Buffer.from('/Encrypt').copy(big, big.length - 100);
  assert.equal(hasPassword(big), true);
});

test('a folder lists the files a step takes: not hidden ones, not links out of it', async () => {
  const dir = join(root, 'list');
  const outside = join(root, 'list-outside');
  make(outside, { 'id_rsa.txt': 'SECRET', 'deep/x.pdf': 'x' });
  make(dir, {
    'b.pdf': 'x',
    'a.docx': 'x',
    'notes.exe': 'x',
    '.hidden.pdf': 'x',
    'sub/c.pdf': 'x',
  });
  const fileLink = link(join(outside, 'id_rsa.txt'), join(dir, 'notes.txt'));
  const dirLink = link(join(outside, 'deep'), join(dir, 'away'), 'dir');
  // (a link to a file inside the folder is just that file again)
  const innerLink = link(join(dir, 'b.pdf'), join(dir, 'b-link.pdf'));
  const names = (list) => list.map((f) => f.name);
  assert.deepEqual(
    names(await listFolder(dir, false, key)),
    ['a.docx', ...(innerLink ? ['b-link.pdf'] : []), 'b.pdf']
  );
  const deep = await listFolder(dir, true, key);
  assert.deepEqual(names(deep), ['a.docx', ...(innerLink ? ['b-link.pdf'] : []), 'b.pdf', 'c.pdf']);
  // Each by its real path, inside the folder
  assert.ok(deep.every((f) => key(f.real).startsWith(key(realpathSync.native(dir)))));
  if (!fileLink || !dirLink) console.log('# links not allowed here: link checks partly skipped');
});

test('it reads only what was picked; source folders list, output folders only save', async () => {
  const b = bridge(join(root, 'p-read'));
  const dir = join(root, 'picked');
  const other = join(root, 'other');
  const out = join(root, 'picked-out');
  make(dir, { 'one.pdf': '%PDF-one', 'two.pdf': '%PDF-two' });
  make(other, { 'secret.pdf': '%PDF-secret' });
  make(out, { 'old.pdf': '%PDF-old' });
  // Not from the app: nothing
  assert.deepEqual(await b.handlers.get('pick-files')({ app: false }), []);
  assert.equal(await b.handlers.get('read')({ app: false }, join(dir, 'one.pdf')), null);
  // Not picked: refused
  assert.equal(await b.call('read', join(other, 'secret.pdf')), null);
  assert.deepEqual(await b.call('list-folder', other, true), { ok: false, error: 'not-allowed' });
  const picked = await b.pickFiles(join(dir, 'one.pdf'), join(dir, 'x.exe'));
  assert.deepEqual(picked.map((f) => f.name), ['one.pdf']);
  assert.equal(String(await b.call('read', join(dir, 'one.pdf'))), '%PDF-one');
  assert.equal(await b.call('read', join(dir, 'two.pdf')), null);
  // A folder picked to save in: never listed or read
  assert.equal((await b.pickFolder(out, 'output')).path, out);
  assert.deepEqual(await b.call('list-folder', out, true), { ok: false, error: 'not-allowed' });
  assert.equal(await b.call('read', join(out, 'old.pdf')), null);
  // A folder picked to process: listed, its files readable
  await b.pickFolder(dir, 'source');
  assert.equal((await b.call('list-folder', dir, false)).ok, true);
  assert.equal(String(await b.call('read', join(dir, 'two.pdf'))), '%PDF-two');
});

test('a file swapped for a link after it was picked is not read', async (t) => {
  const b = bridge(join(root, 'p-swap'));
  const dir = join(root, 'swap');
  const secret = join(root, 'swap-secret.txt');
  make(dir, { 'notes.txt': 'mine' });
  writeFileSync(secret, 'SECRET');
  await b.pickFiles(join(dir, 'notes.txt'));
  assert.equal(String(await b.call('read', join(dir, 'notes.txt'))), 'mine');
  unlinkSync(join(dir, 'notes.txt'));
  if (!link(secret, join(dir, 'notes.txt'))) return t.skip('links not allowed here');
  assert.equal(await b.call('read', join(dir, 'notes.txt')), null);
  assert.deepEqual(await b.call('check-files', [join(dir, 'notes.txt')]), [{ state: 'pick' }]);
  // Nor a link planted in a folder picked to process
  const src = join(root, 'swap-src');
  make(src, { 'a.pdf': '%PDF' });
  link(secret, join(src, 'planted.txt'));
  await b.pickFolder(src, 'source');
  const listed = await b.call('list-folder', src, true);
  assert.deepEqual(listed.files.map((f) => f.name), ['a.pdf']);
  assert.equal(await b.call('read', join(src, 'planted.txt')), null);
});

test('what saved actions use is kept after a restart; the rest is forgotten', async () => {
  const profile = join(root, 'p-keep');
  const dir = join(root, 'keep');
  const src = join(root, 'keep-src');
  const out = join(root, 'keep-out');
  make(dir, { 'one.pdf': '%PDF-one', 'two.pdf': '%PDF-two', 'gone.pdf': 'x' });
  make(src, { 'a.pdf': '%PDF-a' });
  make(out);
  const b = bridge(profile);
  await b.pickFiles(join(dir, 'one.pdf'), join(dir, 'two.pdf'), join(dir, 'gone.pdf'));
  await b.pickFolder(src, 'source');
  await b.pickFolder(out, 'output');
  // Nothing kept until a saved action uses it (and only what was picked)
  assert.equal(bridge(profile).handlers.size > 0, true);
  assert.deepEqual(await bridge(profile).call('check-files', [join(dir, 'one.pdf')]), [
    { state: 'pick' },
  ]);
  await b.call('keep', {
    files: [join(dir, 'one.pdf'), join(dir, 'gone.pdf'), join(root, 'other', 'secret.pdf')],
    sources: [src, root],
    outputs: [out],
  });
  rmSync(join(dir, 'gone.pdf'));
  const after = bridge(profile);
  const states = await after.call('check-files', [
    join(dir, 'one.pdf'),
    join(dir, 'two.pdf'),
    join(dir, 'gone.pdf'),
    join(root, 'other', 'secret.pdf'),
  ]);
  assert.deepEqual(
    states.map((s) => s.state),
    ['ok', 'pick', 'missing', 'pick']
  );
  assert.equal(String(await after.call('read', join(dir, 'one.pdf'))), '%PDF-one');
  assert.equal((await after.call('list-folder', src, false)).ok, true);
  assert.deepEqual(await after.call('list-folder', root, false), { ok: false, error: 'not-allowed' });
  assert.equal(await after.call('can-save', out), true);
  assert.equal(await after.call('can-save', join(root, 'other')), false);
  // The output folder kept is still only for saving
  assert.deepEqual(await after.call('list-folder', out, false), { ok: false, error: 'not-allowed' });
  // An action deleted: what only it used goes at once, and after a restart
  await after.call('keep', { files: [], sources: [], outputs: [] });
  assert.equal(await after.call('read', join(dir, 'one.pdf')), null);
  assert.deepEqual(await after.call('list-folder', src, false), { ok: false, error: 'not-allowed' });
  assert.equal(await after.call('can-save', out), false);
  const again = bridge(profile);
  assert.deepEqual(await again.call('check-files', [join(dir, 'one.pdf')]), [{ state: 'pick' }]);
});

test('Same folder: only beside files it was given', async () => {
  const opened = join(root, 'opened', 'Opened.pdf');
  make(join(root, 'opened'), { 'Opened.pdf': '%PDF', 'Notes.docx': 'mine' });
  const b = bridge(join(root, 'p-beside'), new Set([opened]));
  const dir = join(root, 'beside');
  make(dir, { 'in.pdf': '%PDF' });
  const elsewhere = join(root, 'beside-else');
  make(elsewhere, { 'x.pdf': '%PDF' });
  await b.pickFiles(join(dir, 'in.pdf'));
  assert.deepEqual(await b.call('beside', [join(dir, 'in.pdf'), opened, join(elsewhere, 'x.pdf')]), [
    true,
    true,
    false,
  ]);
  assert.equal((await b.call('write', dir, 'in_done.pdf', data, false)).ok, true);
  assert.equal((await b.call('write', join(root, 'opened'), 'Opened_done.pdf', data, false)).ok, true);
  assert.deepEqual(await b.call('write', elsewhere, 'a.pdf', data, false), {
    ok: false,
    error: 'not-allowed',
  });
});

test('replacing: only when the app asked, never a link, never a locked file by an open one', async (t) => {
  const b = bridge(join(root, 'p-replace'));
  const out = join(root, 'replace');
  make(out, { 'r.pdf': '%PDF-old', 'locked.pdf': locked, 'Notes.docx': 'mine' });
  await b.pickFolder(out, 'output');
  // Asked for, "overwrite" alone does nothing: a number instead
  const plain = await b.call('write', out, 'r.pdf', data, true);
  assert.equal(plain.name, 'r (2).pdf');
  assert.equal(readFileSync(join(out, 'r.pdf'), 'utf8'), '%PDF-old');
  assert.equal(
    (await b.call('write', out, 'Notes.docx', new Uint8Array([1]), true, 'made-up')).name,
    'Notes (2).docx'
  );
  assert.equal(readFileSync(join(out, 'Notes.docx'), 'utf8'), 'mine');
  // The app's own dialog, answered "Add a number instead"
  b.pick.answer = 1;
  assert.deepEqual(await b.call('run-start', { action: 'A', replace: true }), {
    replace: false,
    token: null,
  });
  // ... and "Replace"
  b.pick.answer = 0;
  const grant = await b.call('run-start', { action: 'A', replace: true, originals: true });
  assert.equal(grant.replace, true);
  assert.equal(b.pick.asked, 2);
  const over = await b.call('write', out, 'r.pdf', new Uint8Array([1]), true, grant.token);
  assert.deepEqual([over.name, over.replaced], ['r.pdf', true]);
  assert.equal(readFileSync(join(out, 'r.pdf')).length, 1);
  // A file with a password isn't replaced by one without
  const open = await b.call('write', out, 'locked.pdf', data, true, grant.token);
  assert.equal(open.name, 'locked (2).pdf');
  assert.equal(readFileSync(join(out, 'locked.pdf'), 'utf8'), locked);
  const still = await b.call('write', out, 'locked.pdf', Buffer.from(locked + ' new'), true, grant.token);
  assert.equal(still.name, 'locked.pdf');
  // The run over: its permission goes
  await b.call('run-end', grant.token);
  assert.equal((await b.call('write', out, 'r.pdf', data, true, grant.token)).name, 'r (3).pdf');
  // Not through a link
  const target = join(root, 'replace-target.pdf');
  writeFileSync(target, '%PDF-target');
  if (!link(target, join(out, 'via.pdf'))) return t.skip('links not allowed here');
  const g2 = await b.call('run-start', { action: 'A', replace: true });
  assert.equal((await b.call('write', out, 'via.pdf', data, true, g2.token)).name, 'via (2).pdf');
  assert.equal(readFileSync(target, 'utf8'), '%PDF-target');
});

test('writes: no way out of the folder, no unknown types; Show only what it saved', async () => {
  const b = bridge(join(root, 'p-write'));
  const out = join(root, 'write-out');
  make(out);
  await b.pickFolder(out, 'output');
  const sneaky = await b.call('write', out, '../escape.pdf', data, false);
  assert.equal(sneaky.ok, true);
  assert.equal(sneaky.name, '_escape.pdf');
  assert.equal(sneaky.path, join(out, '_escape.pdf'));
  assert.deepEqual(await b.call('write', out, 'run.exe', data, false), { ok: false, error: 'name' });
  assert.deepEqual(await b.call('write', out, 'a.pdf', 'not bytes', false), {
    ok: false,
    error: 'invalid',
  });
  assert.equal(await b.call('show', sneaky.path), true);
  assert.equal(await b.call('show', join(root, 'other', 'secret.pdf')), false);
});

test('a ZIP is written as the files come, then put in place (or thrown away)', async () => {
  const b = bridge(join(root, 'p-zip'));
  const out = join(root, 'zip-out');
  make(out, { 'Run.zip': 'old' });
  await b.pickFolder(out, 'output');
  assert.deepEqual(await b.call('zip-open', out, 'Run.pdf'), { ok: false, error: 'name' });
  assert.deepEqual(await b.call('zip-open', join(root, 'other'), 'Run.zip'), {
    ok: false,
    error: 'not-allowed',
  });
  const z = await b.call('zip-open', out, 'Run.zip');
  assert.equal(z.ok, true);
  assert.equal(await b.call('zip-add', z.id, new Uint8Array([1, 2])), true);
  assert.equal(await b.call('zip-add', z.id, new Uint8Array([3])), true);
  assert.equal(await b.call('zip-add', 'nope', new Uint8Array([3])), false);
  // (a hidden part file while it's written)
  assert.ok(readdirSync(out).some((n) => n.startsWith('.Run') && n.endsWith('.part')));
  const done = await b.call('zip-close', z.id, true, false, null);
  assert.deepEqual([done.ok, done.name], [true, 'Run (2).zip']);
  assert.deepEqual([...readFileSync(join(out, 'Run (2).zip'))], [1, 2, 3]);
  assert.equal(readFileSync(join(out, 'Run.zip'), 'utf8'), 'old');
  // A run that ends without finishing it: nothing left behind
  const z2 = await b.call('zip-open', out, 'Run.zip');
  await b.call('zip-add', z2.id, new Uint8Array([9]));
  await b.call('run-end', null);
  assert.deepEqual(readdirSync(out).sort(), ['Run (2).zip', 'Run.zip']);
  assert.equal(existsSync(join(out, 'Run (3).zip')), false);
});
