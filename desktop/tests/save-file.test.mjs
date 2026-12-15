// Saving a file whole or not at all (save-file.cjs): a lock another app
// lets go of within a few seconds is waited for; otherwise the error says
// why (in use, read-only, …) and the old file stays as it was.
//   node --test desktop/tests/save-file.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  closeSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { writeAtomic, SaveError } = require('../save-file.cjs');

const root = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-save-test-')
);
test.after(() => rmSync(root, { recursive: true, force: true }));

const IS_WIN = process.platform === 'win32';
let n = 0;
const fresh = (body = 'old') => {
  const p = join(root, `doc-${++n}.pdf`);
  writeFileSync(p, body);
  return p;
};
const leftovers = () => readdirSync(root).filter((f) => f.endsWith('.tmp'));
const reasonOf = async (promise) => {
  try {
    await promise;
    return 'saved';
  } catch (err) {
    assert.ok(err instanceof SaveError, `a SaveError, not ${err}`);
    assert.match(err.message, /^\[save:[a-z-]+\]/);
    return err.reason;
  }
};

test('a normal save replaces the file, leaving no temporary file', async () => {
  const p = fresh();
  await writeAtomic(p, new TextEncoder().encode('new'));
  assert.equal(readFileSync(p, 'utf8'), 'new');
  assert.deepEqual(leftovers(), []);
});

test('a new file is written', async () => {
  const p = join(root, 'new-file.pdf');
  await writeAtomic(p, Buffer.from('fresh'));
  assert.equal(readFileSync(p, 'utf8'), 'fresh');
});

test(
  'a file another app lets go of within 1.5 s is saved',
  { skip: !IS_WIN && 'Windows locks open files' },
  async () => {
    const p = fresh();
    const fd = openSync(p, 'r');
    setTimeout(() => closeSync(fd), 1200);
    const t0 = Date.now();
    assert.equal(await reasonOf(writeAtomic(p, Buffer.from('new'))), 'saved');
    assert.ok(Date.now() - t0 >= 1000, 'it waited for the lock');
    assert.equal(readFileSync(p, 'utf8'), 'new');
    assert.deepEqual(leftovers(), []);
  }
);

test(
  'a file another app keeps open: "in-use", the file as it was',
  { skip: !IS_WIN && 'Windows locks open files' },
  async () => {
    const p = fresh();
    const fd = openSync(p, 'r');
    try {
      const t0 = Date.now();
      assert.equal(
        await reasonOf(writeAtomic(p, Buffer.from('new'))),
        'in-use'
      );
      const took = Date.now() - t0;
      assert.ok(took >= 2500 && took < 6000, `gave up after ~3 s (${took} ms)`);
    } finally {
      closeSync(fd);
    }
    assert.equal(readFileSync(p, 'utf8'), 'old');
    assert.deepEqual(leftovers(), []);
  }
);

test(
  'a read-only file: "read-only" at once, the file as it was',
  {
    skip:
      !IS_WIN && process.getuid?.() === 0 && 'root may write read-only files',
  },
  async () => {
    const p = fresh();
    chmodSync(p, 0o444);
    try {
      const t0 = Date.now();
      assert.equal(
        await reasonOf(writeAtomic(p, Buffer.from('new'))),
        'read-only'
      );
      assert.ok(Date.now() - t0 < 1000, 'no waiting');
    } finally {
      chmodSync(p, 0o644);
    }
    assert.equal(readFileSync(p, 'utf8'), 'old');
    assert.deepEqual(leftovers(), []);
  }
);

test('a folder that is gone: "missing"', async () => {
  const p = join(root, 'no-such-folder', 'doc.pdf');
  assert.equal(await reasonOf(writeAtomic(p, Buffer.from('x'))), 'missing');
});

/** fs/promises with some calls failing as given */
function failingFs(over) {
  return {
    access: fsp.access,
    rm: fsp.rm,
    open: fsp.open,
    rename: fsp.rename,
    ...over,
  };
}
const err = (code) => Object.assign(new Error(code), { code });

test('a busy rename is tried again (any system)', async () => {
  const p = fresh();
  let tries = 0;
  const fs = failingFs({
    rename: async (a, b) => {
      if (++tries < 4) throw err('EBUSY');
      return fsp.rename(a, b);
    },
  });
  await writeAtomic(p, Buffer.from('new'), { fs, delays: [1, 1, 1, 1] });
  assert.equal(tries, 4);
  assert.equal(readFileSync(p, 'utf8'), 'new');
  assert.deepEqual(leftovers(), []);
});

test('busy for good: "in-use" once the tries run out', async () => {
  const p = fresh();
  let tries = 0;
  const fs = failingFs({
    rename: async () => {
      tries++;
      throw err('EBUSY');
    },
  });
  assert.equal(
    await reasonOf(writeAtomic(p, Buffer.from('new'), { fs, delays: [1, 1] })),
    'in-use'
  );
  assert.equal(tries, 3);
  assert.equal(readFileSync(p, 'utf8'), 'old');
  assert.deepEqual(leftovers(), []);
});

test('a folder that may not be written to: "no-access"', async () => {
  const p = fresh();
  const fs = failingFs({
    open: async () => {
      throw err(IS_WIN ? 'EPERM' : 'EACCES');
    },
  });
  assert.equal(
    await reasonOf(writeAtomic(p, Buffer.from('new'), { fs })),
    'no-access'
  );
  assert.equal(readFileSync(p, 'utf8'), 'old');
});

test('a full disk: "disk-full", the file as it was', async () => {
  const p = fresh();
  const fs = failingFs({
    open: async (file, flags) => {
      const h = await fsp.open(file, flags);
      return {
        writeFile: async () => {
          throw err('ENOSPC');
        },
        sync: () => h.sync(),
        close: () => h.close(),
      };
    },
  });
  assert.equal(
    await reasonOf(writeAtomic(p, Buffer.from('new'), { fs })),
    'disk-full'
  );
  assert.equal(readFileSync(p, 'utf8'), 'old');
  assert.deepEqual(leftovers(), []);
});

test(
  'a permission error on the rename outside Windows is not waited for',
  { skip: IS_WIN && 'Windows: EPERM on a rename is a lock' },
  async () => {
    const p = fresh();
    let tries = 0;
    const fs = failingFs({
      rename: async () => {
        tries++;
        throw err('EACCES');
      },
    });
    assert.equal(
      await reasonOf(writeAtomic(p, Buffer.from('new'), { fs })),
      'no-access'
    );
    assert.equal(tries, 1);
  }
);

test('saves to one file run one after another', async () => {
  const p = fresh();
  await Promise.all(['a', 'b', 'c'].map((s) => writeAtomic(p, Buffer.from(s))));
  assert.equal(readFileSync(p, 'utf8'), 'c');
  assert.deepEqual(leftovers(), []);
});
