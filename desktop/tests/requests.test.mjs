// The copies kept of PDFs sent to be signed (requests.cjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createRequests,
  address,
  mailOf,
  putBeside,
  KEEP_MS,
} = require('../requests.cjs');
const { writeAtomic } = require('../save-file.cjs');

const TMP = process.env.BENCH_TMP || tmpdir();
const A = 'a0000000-0000-4000-8000-000000000001';
const B = 'b0000000-0000-4000-8000-000000000002';

function setup(t, overrides = {}) {
  const root = mkdtempSync(join(TMP, 'pw-requests-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'Signature requests');
  const clock = { now: Date.parse('2026-12-25T10:00:00Z') };
  const requests = createRequests({
    dir,
    write: writeAtomic,
    now: () => clock.now,
    ...overrides,
  });
  return { root, dir, clock, requests };
}
const bytes = (s) => new TextEncoder().encode(s);

test('a sent PDF is kept byte for byte, and listed, latest first', async (t) => {
  const { requests, clock, root } = setup(t);
  assert.deepEqual(await requests.list(), []);
  await requests.keep(
    A,
    { name: 'Agreement.pdf', to: 'sam@example.com' },
    bytes('%PDF one')
  );
  clock.now += 1000;
  // (a large one comes as a file, which stays where it is)
  const staged = join(root, 'staged.part');
  writeFileSync(staged, '%PDF two');
  await requests.keep(B, { name: 'Lease.pdf', to: '' }, { file: staged });
  assert.deepEqual(await requests.list(), [
    { id: B, name: 'Lease.pdf', to: '', sent: '2026-12-25T10:00:01.000Z' },
    {
      id: A,
      name: 'Agreement.pdf',
      to: 'sam@example.com',
      sent: '2026-12-25T10:00:00.000Z',
    },
  ]);
  const a = await requests.find(A);
  assert.equal(a.name, 'Agreement.pdf');
  assert.equal(readFileSync(a.file, 'utf8'), '%PDF one');
  assert.equal(readFileSync((await requests.find(B)).file, 'utf8'), '%PDF two');
  assert.ok(existsSync(staged));
});

test('after a year it goes, not a day before', async (t) => {
  const { requests, clock, dir } = setup(t);
  await requests.keep(A, { name: 'Agreement.pdf', to: '' }, bytes('%PDF'));
  clock.now += KEEP_MS - 1000;
  await requests.sweep();
  assert.equal((await requests.list()).length, 1);
  clock.now += 2000;
  await requests.sweep();
  assert.deepEqual(readdirSync(dir), []);
});

test('one is deleted, or all, and nothing else in the folder', async (t) => {
  const { requests, dir } = setup(t);
  await requests.keep(A, { name: 'a.pdf', to: '' }, bytes('%PDF'));
  await requests.keep(B, { name: 'b.pdf', to: '' }, bytes('%PDF'));
  assert.equal(await requests.remove(A), true);
  assert.deepEqual(
    (await requests.list()).map((r) => r.id),
    [B]
  );
  assert.equal(await requests.find(A), null);
  writeFileSync(join(dir, 'x.txt'), 'not ours');
  assert.equal(await requests.clear(), true);
  assert.deepEqual(readdirSync(dir), ['x.txt']);
});

test('an id is only ever a name in the folder', async (t) => {
  const { requests, root } = setup(t);
  writeFileSync(join(root, 'secret-1.pdf'), 'x');
  writeFileSync(join(root, 'secret-1.json'), '{}');
  for (const id of ['../secret-1', '..\\secret-1', '', 'a/b/c/d/e', null, 7]) {
    assert.equal(await requests.find(id), null);
    assert.equal(await requests.remove(id), false);
    await assert.rejects(requests.keep(id, { name: 'a' }, bytes('x')));
  }
  assert.ok(existsSync(join(root, 'secret-1.pdf')));
});

test('a copy that can’t be written leaves nothing, and says so', async (t) => {
  const { requests, dir } = setup(t, {
    write: async (file, data) => {
      if (file.endsWith('.json')) throw new Error('[save:disk-full]');
      await writeAtomic(file, data);
    },
  });
  await assert.rejects(
    requests.keep(A, { name: 'a.pdf', to: '' }, bytes('%PDF')),
    /disk-full/
  );
  assert.deepEqual(readdirSync(dir), []);
});

test('where the sender’s own document is, the latest first', async (t) => {
  const { requests, root } = setup(t);
  const [a, b] = [join(root, 'a.pdf'), join(root, 'b.pdf')];
  await requests.keep(A, { name: 'a.pdf', to: '', path: a }, bytes('%PDF'));
  assert.deepEqual((await requests.find(A)).paths, [a]);
  assert.equal(await requests.savedAs(A, b), true);
  assert.equal(await requests.savedAs(A, b), true);
  assert.deepEqual((await requests.find(A)).paths, [b, a]);
  assert.equal(await requests.savedAs(A, 'not a full path.pdf'), false);
  assert.equal(await requests.savedAs(B, b), false);
  // (kept for a year from when it was sent, whatever is saved since)
  assert.equal((await requests.list())[0].sent, '2026-12-25T10:00:00.000Z');
  await requests.keep(B, { name: 'b.pdf', to: '' }, bytes('%PDF'));
  assert.deepEqual((await requests.find(B)).paths, []);
});

test('a signed PDF goes in a folder under a free name, never over a file', async (t) => {
  const { root } = setup(t);
  const from = join(root, 'from.part');
  writeFileSync(from, 'big');
  writeFileSync(join(root, 'Signed.pdf'), 'first');
  assert.equal(
    await putBeside(root, 'Signed.pdf', bytes('second')),
    join(root, 'Signed (2).pdf')
  );
  assert.equal(
    await putBeside(root, 'Signed.pdf', { file: from }),
    join(root, 'Signed (3).pdf')
  );
  assert.equal(readFileSync(join(root, 'Signed.pdf'), 'utf8'), 'first');
  assert.equal(readFileSync(join(root, 'Signed (2).pdf'), 'utf8'), 'second');
  assert.equal(readFileSync(join(root, 'Signed (3).pdf'), 'utf8'), 'big');
  await assert.rejects(putBeside(join(root, 'gone'), 'a.pdf', bytes('x')));
});

test('damaged notes are passed over', async (t) => {
  const { requests, dir } = setup(t);
  await requests.keep(A, { name: 'a.pdf', to: '' }, bytes('%PDF'));
  writeFileSync(join(dir, `${B}.json`), '{"sent"');
  writeFileSync(join(dir, `${B}.pdf`), 'x');
  assert.deepEqual(
    (await requests.list()).map((r) => r.id),
    [A]
  );
});

test('the email goes to one plain address, whatever the page says', () => {
  assert.equal(address(' sam@example.com '), 'sam@example.com');
  assert.equal(address('sam\u200b@example.com'), '');
  for (const bad of [
    'sam',
    'a@b.com,c@d.com',
    'a@b.com;c@d.com',
    'a@b.com?cc=c@d.com',
    'a@b.com&bcc=c@d.com',
    'a@b.com%0Abcc:c@d.com',
    '--attach@b.com',
    'a b@c.com',
    null,
    ['a@b.com'],
  ])
    assert.equal(address(bad), '', String(bad));
  assert.deepEqual(
    mailOf({ to: 'x', subject: 'Please\r\nBcc: a@b.com', body: 'Hi\n' }),
    { to: '', subject: 'Please Bcc: a@b.com', body: 'Hi\n' }
  );
  assert.deepEqual(mailOf(null), { to: '', subject: '', body: '' });
});
