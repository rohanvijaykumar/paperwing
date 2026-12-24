// Large files to and from the page, a piece at a time (pieces.cjs), and a
// save from one (save-file.cjs).
//   node --test desktop/tests/pieces.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPieces, MAX_PIECE } = require('../pieces.cjs');
const { writeAtomic } = require('../save-file.cjs');

const root = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-pieces-test-')
);
test.after(() => rmSync(root, { recursive: true, force: true }));
const dir = join(root, 'In transit');
const pieces = createPieces({ dir });
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** (without its note of files made beside documents) */
const inTransit = () =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f !== 'beside.txt') : [];

const body = randomBytes(3_000_001);
const PIECE = 1_000_000;
async function handOver(bytes = body, target) {
  const id = await pieces.begin(target);
  for (let at = 0; at < bytes.length; at += PIECE)
    assert.equal(
      await pieces.add(id, new Uint8Array(bytes.subarray(at, at + PIECE))),
      true
    );
  return id;
}

test('what the page hands over is saved whole, and its copy goes', async () => {
  const id = await handOver();
  assert.equal(pieces.given({ staged: id }), null, 'not before it is whole');
  assert.deepEqual(await pieces.end(id), {
    hash: sha(body),
    size: body.length,
  });
  const target = join(root, 'saved.pdf');
  writeFileSync(target, 'old');
  await writeAtomic(target, pieces.given({ staged: id }));
  assert.deepEqual(readFileSync(target), body);
  assert.equal(inTransit().length, 1, 'kept until the page drops it');
  await pieces.drop(id);
  assert.deepEqual(inTransit(), []);
  assert.deepEqual(
    readdirSync(root).filter((f) => f.endsWith('.tmp')),
    []
  );
});

test('one made for its target takes its place, written once', async () => {
  const target = join(root, 'made-for.pdf');
  writeFileSync(target, 'old');
  const id = await handOver(body, target);
  await pieces.end(id);
  const given = pieces.given({ staged: id }, target);
  assert.equal(dirname(given.file), root, 'beside it');
  assert.equal(given.move, true);
  assert.equal(
    pieces.given({ staged: id }, join(root, 'other.pdf')).move,
    false,
    'not moved anywhere else'
  );
  assert.equal(readFileSync(target, 'utf8'), 'old', 'the old one until then');
  await writeAtomic(target, given);
  assert.deepEqual(readFileSync(target), body);
  assert.equal(existsSync(given.file), false);
  await pieces.drop(id);
  assert.deepEqual(readFileSync(target), body, 'dropping it leaves the save');
});

test('a read-only target is said before anything is sent', async () => {
  const target = join(root, 'read-only.pdf');
  writeFileSync(target, 'old');
  chmodSync(target, 0o444);
  // (root may write anything)
  if (process.getuid?.() !== 0)
    await assert.rejects(pieces.begin(target), /\[save:read-only\]/);
  chmodSync(target, 0o666);
});

test('small contents go as they are; anything else is refused', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(pieces.given(bytes), bytes);
  // (an ArrayBuffer as well, as before there were pieces)
  assert.deepEqual(pieces.given(bytes.slice().buffer), new Uint8Array(bytes));
  for (const bad of [
    null,
    undefined,
    'x',
    { file: join(root, 'saved.pdf') },
    { staged: 'nothing' },
    { staged: 7 },
  ])
    assert.equal(pieces.given(bad), null);
  const id = await pieces.begin();
  assert.equal(await pieces.add(id, 'text'), false);
  assert.equal(await pieces.add(id, new Uint8Array(MAX_PIECE + 1)), false);
  assert.equal(await pieces.add('nothing', bytes), false);
  assert.equal(await pieces.end('nothing'), null);
  await pieces.drop(id);
  assert.equal(await pieces.add(id, bytes), false);
});

test('a failed save leaves the old file, and says why', async () => {
  const id = await handOver();
  await pieces.end(id);
  await assert.rejects(
    writeAtomic(join(root, 'nowhere', 'a.pdf'), pieces.given({ staged: id })),
    /^SaveError: \[save:missing\]/
  );
  await pieces.drop(id);
});

test('a file is read in pieces, with its hash', async () => {
  const file = join(root, 'read.pdf');
  writeFileSync(file, body);
  const { id, size } = await pieces.openFile(file);
  assert.equal(size, body.length);
  const got = [];
  for (let at = 0; at < size; at += PIECE)
    got.push(await pieces.read(id, at, Math.min(PIECE, size - at)));
  assert.deepEqual(Buffer.concat(got), body);
  assert.equal(await pieces.closeFile(id), sha(body));
  assert.equal(await pieces.read(id, 0, 1), null, 'closed');
});

test('read in part: no hash; past the end or cut short: nothing', async () => {
  const file = join(root, 'part.pdf');
  writeFileSync(file, body);
  const { id } = await pieces.openFile(file);
  assert.equal((await pieces.read(id, 0, 10)).length, 10);
  assert.equal(await pieces.read(id, body.length - 5, 10), null);
  assert.equal(await pieces.read(id, -1, 10), null);
  assert.equal(await pieces.read(id, 0, MAX_PIECE + 1), null);
  truncateSync(file, 100);
  assert.equal(await pieces.read(id, 10, 200), null);
  assert.equal(await pieces.closeFile(id), null);
});

test('nothing is left when the page goes away, or after a crash', async () => {
  const half = await handOver();
  await pieces.end(await handOver());
  const { id } = await pieces.openFile(join(root, 'read.pdf'));
  await pieces.abandon();
  assert.deepEqual(inTransit(), []);
  assert.equal(await pieces.add(half, new Uint8Array(1)), false);
  assert.equal(await pieces.read(id, 0, 1), null);
  writeFileSync(join(dir, 'left.part'), 'x');
  await pieces.clear();
  assert.deepEqual(inTransit(), []);
});

test('a save cut off by a crash leaves nothing beside the document', async () => {
  const target = join(root, 'Crashed.pdf');
  writeFileSync(target, 'as it was');
  await handOver(body, target);
  const beside = () =>
    readdirSync(root).filter((f) => f.startsWith('Crashed.pdf.'));
  assert.equal(beside().length, 1);
  // (whatever else is in the note, only such files are deleted)
  writeFileSync(
    join(dir, 'beside.txt'),
    `${JSON.stringify(target)}\nnot json\n`,
    { flag: 'a' }
  );
  // The next start, and a save begun at once waits for its clean-up
  const next = createPieces({ dir });
  void next.clear();
  const id = await next.begin();
  assert.deepEqual(beside(), []);
  assert.equal(readFileSync(target, 'utf8'), 'as it was');
  assert.equal(await next.add(id, new Uint8Array(3)), true);
  await next.end(id);
  assert.ok(existsSync(next.given({ staged: id }).file));
  await next.abandon();
  await pieces.abandon();
});
