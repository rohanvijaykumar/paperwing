// Pages dragged out of the window (drag-out.cjs): the copy made for the
// system's drag, started by its id only, and removed if it never left
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createDragOut } = require('../drag-out.cjs');

const TMP = process.env.BENCH_TMP || tmpdir();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setup(t, over = {}) {
  mkdirSync(TMP, { recursive: true });
  const dir = mkdtempSync(join(TMP, 'pw-drag-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let n = 0;
  const drag = createDragOut({
    writeCopy: async (name, data) => {
      const own = join(dir, 'copies', String(++n));
      mkdirSync(own, { recursive: true });
      writeFileSync(join(own, name), data);
      return join(own, name);
    },
    picture: (png, scale) => ({ png, scale }),
    platform: 'win32',
    ...over,
  });
  const dragged = [];
  const contents = { startDrag: (what) => dragged.push(what) };
  return { dir, drag, dragged, contents };
}

test('the copy is dragged by its id, with its picture', async (t) => {
  const { drag, dragged, contents } = setup(t);
  const png = new Uint8Array([1]);
  const { id, file } = await drag.prepare('A (page 1).pdf', 'one', png, 2);
  assert.equal(basename(file), 'A (page 1).pdf');
  assert.deepEqual(drag.start('another', contents), { ok: false, ended: true });
  assert.equal(dragged.length, 0);
  assert.deepEqual(drag.start(id, contents), { ok: true, ended: true });
  assert.deepEqual(dragged, [{ file, icon: { png, scale: 2 } }]);
  // (the same pages dragged out again)
  assert.equal(drag.start(id, contents).ok, true);
});

test('a Mac does not say when the drag is over', async (t) => {
  const { drag, contents } = setup(t, { platform: 'darwin' });
  const { id } = await drag.prepare('A.pdf', 'one', null, 1);
  assert.deepEqual(drag.start(id, contents), { ok: true, ended: false });
});

test('a drag the system refuses is said, not thrown', async (t) => {
  const { drag } = setup(t);
  const { id } = await drag.prepare('A.pdf', 'one', null, 1);
  const refuses = {
    startDrag: () => {
      throw new Error('no');
    },
  };
  assert.deepEqual(drag.start(id, refuses), { ok: false, ended: true });
});

test('copies that never left go; one dragged out stays', async (t) => {
  const { drag, contents, dir } = setup(t);
  const a = await drag.prepare('A.pdf', 'a', null, 1);
  await drag.discard(a.id);
  assert.equal(existsSync(dirname(a.file)), false);
  assert.equal(existsSync(join(dir, 'copies')), false, 'nor their folder');
  const b = await drag.prepare('B.pdf', 'b', null, 1);
  const c = await drag.prepare('C.pdf', 'c', null, 1);
  await wait(50);
  assert.equal(existsSync(b.file), false, 'replaced by the next one');
  drag.start(c.id, contents);
  await drag.discard(c.id);
  drag.dispose();
  assert.equal(readFileSync(c.file, 'utf8'), 'c');
  const d = await drag.prepare('D.pdf', 'd', null, 1);
  drag.dispose();
  assert.equal(existsSync(dirname(d.file)), false, 'gone when it quits');
  assert.equal(existsSync(c.file), true);
});

test('two asked for at once: only the later one is kept', async (t) => {
  const { drag, dir } = setup(t);
  const [first, second] = await Promise.all([
    drag.prepare('A.pdf', 'a', null, 1),
    drag.prepare('B.pdf', 'b', null, 1),
  ]);
  await wait(50);
  assert.equal(first, null);
  assert.equal(existsSync(second.file), true);
  assert.equal(existsSync(join(dir, 'copies', '1')), false);
});

test('a dry run writes what it would drag', async (t) => {
  const { dir, contents, dragged } = setup(t);
  const logFile = join(dir, 'log.jsonl');
  const { drag } = setup(t, { logFile });
  const { id, file } = await drag.prepare('A.pdf', 'a', null, 1);
  assert.deepEqual(drag.start(id, contents), { ok: true, ended: false });
  assert.equal(dragged.length, 0);
  assert.deepEqual(JSON.parse(readFileSync(logFile, 'utf8')), { file });
});
