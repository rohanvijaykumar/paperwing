// Share (share.cjs): file names for copies, where the helper is, old copies
// swept, and how an email goes out on each system (with fakes for the
// helper, the shell and the mail app)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  utimesSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createSharing, sharePath, copyName, KEEP_MS } = require('../share.cjs');

const TMP = process.env.BENCH_TMP || tmpdir();

test('copy names: the document’s, safe for a file name, ending in .pdf', () => {
  assert.equal(copyName('Invoice.pdf'), 'Invoice.pdf');
  assert.equal(copyName('Invoice'), 'Invoice.pdf');
  assert.equal(copyName('a/b\\c:d*e?f"g<h>i|j.pdf'), 'a b c d e f g h i j.pdf');
  assert.equal(copyName(''), 'Document.pdf');
  assert.equal(copyName('   '), 'Document.pdf');
  assert.equal(copyName('CON'), '_CON.pdf');
  assert.equal(copyName('Report. '), 'Report.pdf');
  assert.equal(copyName('x'.repeat(300)).length, 120);
  assert.match(copyName('x'.repeat(300)), /\.pdf$/);
});

test('the helper: Windows only, in resources/share once packaged', () => {
  assert.equal(sharePath({ platform: 'darwin' }), null);
  assert.equal(
    sharePath({ platform: 'win32', packaged: true, resourcesPath: 'R' }),
    join('R', 'share', 'paperwing-share.exe')
  );
  assert.equal(
    sharePath({ platform: 'win32', packaged: false, devRoot: 'D' }),
    join('D', 'native', 'win-share', 'out', 'paperwing-share.exe')
  );
});

/** A fake helper process that prints `lines` */
function fakeRun(lines, calls) {
  return (file, args) => {
    calls.push(args);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.unref = () => {};
    setImmediate(() => {
      for (const l of lines) child.stdout.write(`${l}\n`);
      if (!lines.length) child.emit('exit', 2);
    });
    return child;
  };
}

function setup(t, overrides = {}) {
  const dir = mkdtempSync(join(TMP, 'pw-share-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const helper = join(dir, 'paperwing-share.exe');
  writeFileSync(helper, '');
  const opened = [];
  const shell = {
    openExternal: async (url) => void opened.push(url),
    showItemInFolder: (p) => void opened.push(`reveal:${p}`),
  };
  const execs = [];
  const exec = (cmd, args, opts, cb) => {
    execs.push([cmd, ...args]);
    cb(null, '', '');
  };
  return {
    dir,
    opened,
    execs,
    share: createSharing({ helper, tempDir: dir, shell, exec, ...overrides }),
  };
}

test('a copy: named after the document, in a folder of its own', async (t) => {
  const { share, dir } = setup(t, { platform: 'win32' });
  const a = await share.writeCopy(
    'Offer letter',
    new Uint8Array([37, 80, 68, 70])
  );
  const b = await share.writeCopy('Offer letter', new Uint8Array([1]));
  assert.equal(basename(a), 'Offer letter.pdf');
  assert.equal(dirname(dirname(a)), join(dir, 'Paperwing Share'));
  assert.notEqual(dirname(a), dirname(b));
  assert.equal(readFileSync(a, 'latin1'), '%PDF');
});

test('copies older than a day are swept, newer ones kept', async (t) => {
  const { share, dir } = setup(t, { platform: 'win32' });
  const root = join(dir, 'Paperwing Share');
  mkdirSync(join(root, 'old'), { recursive: true });
  mkdirSync(join(root, 'new'), { recursive: true });
  const old = (Date.now() - KEEP_MS - 60000) / 1000;
  utimesSync(join(root, 'old'), old, old);
  await share.sweep();
  assert.equal(existsSync(join(root, 'old')), false);
  assert.equal(existsSync(join(root, 'new')), true);
});

test('Windows email: the email app takes it (Simple MAPI)', async (t) => {
  const calls = [];
  const { share, opened } = setup(t, {
    platform: 'win32',
    run: fakeRun(['{"type":"open"}'], calls),
  });
  const r = await share.email('C:\\a\\Offer.pdf', 'Offer');
  assert.deepEqual(r, { ok: true, via: 'mapi' });
  assert.deepEqual(calls[0], [
    'mail',
    '-File',
    'C:\\a\\Offer.pdf',
    '-Subject',
    'Offer',
  ]);
  assert.deepEqual(opened, []);
});

test('Windows email with no email app for attachments: the PDF copied, a mailto: link', async (t) => {
  const calls = [];
  const lines = ['{"type":"error","code":"no-mail-app"}'];
  const { share, opened } = setup(t, {
    platform: 'win32',
    run: (f, args) =>
      fakeRun(args[0] === 'copy' ? ['{"type":"copied"}'] : lines, calls)(
        f,
        args
      ),
  });
  const r = await share.email('C:\\a\\Offer letter.pdf', 'Offer letter');
  assert.deepEqual(r, { ok: true, via: 'mailto', copied: true });
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['mail', 'copy']
  );
  assert.deepEqual(opened, ['mailto:?subject=Offer%20letter']);
});

test('macOS email: the mail app opens the PDF as a new email; a web mail gets mailto:', async (t) => {
  const { share, execs } = setup(t, {
    platform: 'darwin',
    mailApp: async () => ({
      name: 'Mail',
      path: '/System/Applications/Mail.app',
    }),
  });
  assert.deepEqual(await share.email('/a/Offer.pdf', 'Offer'), {
    ok: true,
    via: 'app',
  });
  assert.deepEqual(execs[0], [
    'open',
    '-a',
    '/System/Applications/Mail.app',
    '/a/Offer.pdf',
  ]);

  const web = setup(t, {
    platform: 'darwin',
    mailApp: async () => ({
      name: 'Google Chrome',
      path: '/Applications/Google Chrome.app',
    }),
  });
  const r = await web.share.email('/a/Offer.pdf', 'Offer');
  assert.equal(r.via, 'mailto');
  assert.equal(web.execs[0][0], 'osascript');
  assert.deepEqual(web.opened, ['mailto:?subject=Offer']);
});

test('Windows share sheet: the window handle and title go to the helper', async (t) => {
  const calls = [];
  const { share } = setup(t, {
    platform: 'win32',
    run: fakeRun(['{"type":"open"}'], calls),
  });
  const hwnd = Buffer.alloc(8);
  hwnd.writeBigUInt64LE(0x1234abcdn);
  const r = await share.sheet('C:\\a\\Offer.pdf', 'Offer.pdf', {
    getNativeWindowHandle: () => hwnd,
  });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls[0], [
    'share',
    '-File',
    'C:\\a\\Offer.pdf',
    '-Window',
    String(0x1234abcd),
    '-Title',
    'Offer.pdf',
  ]);
});

test('the share sheet failing is reported, not hidden', async (t) => {
  const { share } = setup(t, {
    platform: 'win32',
    run: fakeRun(['{"type":"error","code":"no-share-sheet"}'], []),
  });
  assert.deepEqual(await share.sheet('C:\\a.pdf', 'a.pdf', null), {
    ok: false,
    code: 'no-share-sheet',
  });
});

test('no helper: copying falls back to PowerShell', async (t) => {
  const dir = mkdtempSync(join(TMP, 'pw-share-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const execs = [];
  const share = createSharing({
    helper: join(dir, 'missing.exe'),
    tempDir: dir,
    platform: 'win32',
    shell: {},
    exec: (cmd, args, opts, cb) => {
      execs.push([cmd, ...args]);
      cb(null);
    },
  });
  assert.deepEqual(await share.copy('C:\\a.pdf'), { ok: true });
  assert.equal(execs[0][0], 'powershell.exe');
  assert.equal(execs[0].at(-1), 'C:\\a.pdf');
});

test('what each system offers', (t) => {
  assert.deepEqual(setup(t, { platform: 'win32' }).share.abilities(), {
    sheet: true,
    copy: true,
    email: true,
  });
  assert.deepEqual(
    setup(t, {
      platform: 'darwin',
      shareMenu: async () => true,
    }).share.abilities(),
    {
      sheet: true,
      copy: true,
      email: true,
    }
  );
  assert.deepEqual(setup(t, { platform: 'linux' }).share.abilities(), {
    sheet: false,
    copy: false,
    email: true,
  });
});
