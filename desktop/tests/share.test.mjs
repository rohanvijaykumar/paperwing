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
import { execFileSync } from 'node:child_process';
import { join, basename, dirname } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createSharing,
  sharePath,
  copyName,
  hostEnv,
  KEEP_MS,
  MAC_COMPOSE,
} = require('../share.cjs');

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
  assert.deepEqual(
    setup(t, {
      platform: 'linux',
      clipboard: { writeBuffer: () => {} },
    }).share.abilities(),
    { sheet: false, copy: true, email: true }
  );
  assert.deepEqual(setup(t, { platform: 'linux' }).share.abilities(), {
    sheet: false,
    copy: false,
    email: true,
  });
});

/** Linux: exec answering xdg-mime with `mailApp`, recording every call */
function linuxSetup(t, mailApp, { xdgEmailFails = false } = {}) {
  const written = [];
  const s = setup(t, {
    platform: 'linux',
    clipboard: {
      writeBuffer: (format, data) => void written.push([format, String(data)]),
    },
  });
  const calls = [];
  s.share = createSharing({
    helper: null,
    tempDir: s.dir,
    platform: 'linux',
    shell: {
      openExternal: async (url) => void s.opened.push(url),
      showItemInFolder: (p) => void s.opened.push(`reveal:${p}`),
    },
    clipboard: {
      writeBuffer: (format, data) => void written.push([format, String(data)]),
    },
    exec: (cmd, args, opts, cb) => {
      calls.push([cmd, ...args]);
      if (cmd === 'xdg-mime')
        return cb(
          mailApp ? null : new Error('none'),
          mailApp ? `${mailApp}\n` : ''
        );
      cb(new Error(`unexpected ${cmd}`));
    },
    // xdg-email: started on its own; it fails at once, or keeps running
    // (the email app it started is open)
    run: (cmd, args, opts) => {
      calls.push([cmd, ...args]);
      if (cmd !== 'xdg-email') throw new Error(`unexpected ${cmd}`);
      assert.equal(opts.detached, true);
      const child = new EventEmitter();
      child.unref = () => {};
      if (xdgEmailFails) setImmediate(() => child.emit('exit', 1));
      return child;
    },
  });
  return { ...s, calls, written };
}

test('Linux email: Thunderbird, Evolution or KMail get the PDF attached (xdg-email)', async (t) => {
  for (const app of [
    'thunderbird.desktop',
    'org.mozilla.Thunderbird.desktop',
    'net.thunderbird.Thunderbird.desktop',
    'org.gnome.Evolution.desktop',
    'org.kde.kmail2.desktop',
    'claws-mail.desktop',
  ]) {
    const { share, calls, opened } = linuxSetup(t, app);
    assert.deepEqual(
      await share.email('/home/a/Offer 2.pdf', 'Offer 2'),
      {
        ok: true,
        via: 'app',
      },
      app
    );
    assert.deepEqual(calls[1], [
      'xdg-email',
      '--utf8',
      '--subject',
      'Offer 2',
      '--attach',
      '/home/a/Offer 2.pdf',
    ]);
    assert.deepEqual(opened, []);
  }
});

test('Linux email with a browser, no email app or xdg-email failing: the PDF copied, a mailto: link', async (t) => {
  for (const [app, opts] of [
    ['firefox.desktop', {}],
    ['google-chrome.desktop', {}],
    ['org.mozilla.firefox.desktop', {}],
    [null, {}],
    ['thunderbird.desktop', { xdgEmailFails: true }],
  ]) {
    const { share, opened, written, calls } = linuxSetup(t, app, opts);
    const r = await share.email('/home/a/Offer.pdf', 'Offer');
    assert.equal(r.via, 'mailto', String(app));
    assert.equal(r.copied, true);
    assert.deepEqual(opened, ['mailto:?subject=Offer']);
    assert.deepEqual(written, [
      ['text/uri-list', 'file:///home/a/Offer.pdf\r\n'],
    ]);
    assert.equal(
      calls.some((c) => c[0] === 'xdg-email'),
      !!opts.xdgEmailFails
    );
  }
});

test('Linux copy: the file as a uri-list (spaces and non-ASCII encoded)', async (t) => {
  const { share, written } = linuxSetup(t, null);
  assert.deepEqual(await share.copy('/home/a/Résumé 2026.pdf'), { ok: true });
  assert.deepEqual(written, [
    ['text/uri-list', 'file:///home/a/R%C3%A9sum%C3%A9%202026.pdf\r\n'],
  ]);
  const none = setup(t, { platform: 'linux' });
  assert.deepEqual(await none.share.copy('/a.pdf'), {
    ok: false,
    code: 'unsupported',
  });
});

test('Linux has no share sheet', async (t) => {
  const { share } = linuxSetup(t, null);
  assert.deepEqual(await share.sheet('/a.pdf', 'a', null, null), {
    ok: false,
    code: 'unsupported',
  });
});

test('the system’s programs get the environment without the AppImage’s folders', () => {
  const env = {
    APPDIR: '/tmp/.mount_Paper1',
    LD_LIBRARY_PATH: '/tmp/.mount_Paper1/usr/lib:/opt/lib',
    PATH: '/tmp/.mount_Paper1/usr/bin:/usr/bin:/bin',
    XDG_DATA_DIRS: '/tmp/.mount_Paper1/usr/share',
    HOME: '/home/a',
  };
  const out = hostEnv(env);
  assert.equal(out.LD_LIBRARY_PATH, '/opt/lib');
  assert.equal(out.PATH, '/usr/bin:/bin');
  assert.equal('XDG_DATA_DIRS' in out, false);
  assert.equal(out.HOME, '/home/a');
  assert.equal(env.PATH, '/tmp/.mount_Paper1/usr/bin:/usr/bin:/bin');
  // Not an AppImage: left as it is
  const plain = { PATH: '/usr/bin' };
  assert.equal(hostEnv(plain), plain);
});

/** A signature request's email */
const REQUEST = {
  to: 'sam@example.com',
  body: "Hi Sam,\n\nThere's nothing to install & nothing is uploaded.\n",
};
const REQUEST_URL =
  "mailto:sam@example.com?subject=Please%20sign%3A%20Offer.pdf&body=Hi%20Sam%2C%0D%0A%0D%0AThere's%20nothing%20to%20install%20%26%20nothing%20is%20uploaded.%0D%0A";

test('a signature request on Windows: the recipient and the message too', async (t) => {
  const calls = [];
  const { share } = setup(t, {
    platform: 'win32',
    run: fakeRun(['{"type":"open"}'], calls),
  });
  await share.email('C:\\a\\Offer.pdf', 'Please sign: Offer.pdf', REQUEST);
  assert.deepEqual(calls[0], [
    'mail',
    '-File',
    'C:\\a\\Offer.pdf',
    '-Subject',
    'Please sign: Offer.pdf',
    '-To',
    'sam@example.com',
    '-Body',
    REQUEST.body.replaceAll('\n', '\r\n'),
  ]);
  // Its email app takes no attachments: all of it in the mailto: link
  const web = setup(t, {
    platform: 'win32',
    run: (f, args) =>
      fakeRun(
        args[0] === 'copy'
          ? ['{"type":"copied"}']
          : ['{"type":"error","code":"no-mail-app"}'],
        []
      )(f, args),
  });
  assert.deepEqual(
    await web.share.email(
      'C:\\a\\Offer.pdf',
      'Please sign: Offer.pdf',
      REQUEST
    ),
    { ok: true, via: 'mailto', copied: true }
  );
  assert.deepEqual(web.opened, [REQUEST_URL]);
});

/** macOS: `compose` is what the system's email service answers */
function macRequest(t, app, compose) {
  const texts = [];
  const execs = [];
  const s = setup(t, {
    platform: 'darwin',
    mailApp: async () => app,
    clipboard: { writeText: (x) => void texts.push(x) },
    exec: (cmd, args, opts, cb) => {
      execs.push([cmd, ...args]);
      if (args[0] === '-l') return cb(null, `${compose}\n`, '');
      cb(null, '', '');
    },
  });
  return { ...s, texts, execs };
}
const MAIL = { name: 'Mail', path: '/System/Applications/Mail.app' };

test('a signature request on macOS: Mail through the system’s email service', async (t) => {
  const s = macRequest(t, MAIL, 'open');
  assert.deepEqual(
    await s.share.email('/a/Offer.pdf', 'Please sign: Offer.pdf', REQUEST),
    { ok: true, via: 'app' }
  );
  assert.deepEqual(s.execs, [
    [
      'osascript',
      '-l',
      'JavaScript',
      '-e',
      MAC_COMPOSE,
      '/a/Offer.pdf',
      'sam@example.com',
      'Please sign: Offer.pdf',
      REQUEST.body,
    ],
  ]);
  assert.deepEqual(s.texts, []);
});

test('…and where that can’t be used the PDF is attached, the message copied', async (t) => {
  const outlook = {
    name: 'Microsoft Outlook',
    path: '/Applications/Microsoft Outlook.app',
  };
  for (const [app, compose] of [
    [MAIL, 'no-account'],
    [outlook, 'open'],
  ]) {
    const s = macRequest(t, app, compose);
    assert.deepEqual(
      await s.share.email('/a/Offer.pdf', 'Please sign: Offer.pdf', REQUEST),
      { ok: true, via: 'app', messageCopied: true }
    );
    assert.deepEqual(s.execs.at(-1), ['open', '-a', app.path, '/a/Offer.pdf']);
    assert.equal(s.execs.length, app === MAIL ? 2 : 1);
    assert.deepEqual(s.texts, [REQUEST.body]);
  }
  const web = macRequest(
    t,
    { name: 'Safari', path: '/Applications/Safari.app' },
    'open'
  );
  await web.share.email('/a/Offer.pdf', 'Please sign: Offer.pdf', REQUEST);
  assert.deepEqual(web.opened, [REQUEST_URL]);
});

test(
  'macOS runs the email service’s script (up to opening the email)',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const { dir } = setup(t);
    const file = join(dir, 'Offer.pdf');
    writeFileSync(file, '%PDF-1.4');
    // (whether Mail has an account is this Mac's business: not opened)
    const dry = MAC_COMPOSE.replace(
      "if (!service.canPerformWithItems(items)) return 'no-account';",
      `service.canPerformWithItems(items);
       return [ObjC.unwrap(service.subject), ObjC.deepUnwrap(service.recipients).join(),
         items.count, ObjC.unwrap(items.objectAtIndex(1).path)].join('|');`
    );
    assert.notEqual(dry, MAC_COMPOSE);
    const out = execFileSync(
      'osascript',
      ['-l', 'JavaScript', '-e', dry, file, REQUEST.to, 'Sign: é', 'Hi'],
      { encoding: 'utf8', timeout: 60000 }
    ).trim();
    assert.match(out, /^Sign: é\|sam@example\.com\|2\|.*Offer\.pdf$/);
  }
);

test('a signature request on Linux: xdg-email gets the message and the address', async (t) => {
  const calls = [];
  const { share } = setup(t, {
    platform: 'linux',
    exec: (cmd, args, opts, cb) => cb(null, 'thunderbird.desktop\n'),
    run: (cmd, args) => {
      calls.push([cmd, ...args]);
      const child = new EventEmitter();
      setImmediate(() => child.emit('exit', 0));
      return child;
    },
  });
  assert.deepEqual(
    await share.email('/a/Offer.pdf', 'Please sign: Offer.pdf', REQUEST),
    { ok: true, via: 'app' }
  );
  assert.deepEqual(calls, [
    [
      'xdg-email',
      '--utf8',
      '--subject',
      'Please sign: Offer.pdf',
      '--body',
      REQUEST.body,
      '--attach',
      '/a/Offer.pdf',
      'sam@example.com',
    ],
  ]);
});
