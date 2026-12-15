/**
 * Saving a document whose file can't be written just now (#96): another app
 * has it open (Windows: a viewer, a sync client, an antivirus scan), or it's
 * read-only.
 *   - another app lets go of it within 1.5 s: Save waits for it and saves,
 *     and nothing is said
 *   - it keeps it: after about 3 s a toast says why, with Save a copy…; the
 *     document stays unsaved and its file as it was (no temporary file left);
 *     Save a copy… saves the changes as a copy
 *   - closing an unsaved document whose file is in use: Save, then a dialog
 *     says why and offers Save a copy… (Cancel keeps it open)
 *   - a read-only file: the toast at once ("it's read-only")
 *   - a normal Save and Save As still save, and the file opens elsewhere
 * (The in-use cases run on Windows only: elsewhere a file another app has
 * open can be saved over.)
 *   node bench/check-save-locked.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'save-locked');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const DOC = join(root, 'Report.pdf');
const RO = join(root, 'Locked down.pdf');
for (const f of [DOC, RO])
  copyFileSync(resolve(here, '../../src/tests/fixtures/sample.pdf'), f);
chmodSync(RO, 0o444);
const win = process.platform === 'win32';

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const until = async (fn, timeout = 20000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(150);
  }
  return v;
};

/** Another app holding the file open (sharing read and write, as most
 *  do; Windows then refuses to replace it) for `ms`; resolves once it has
 *  it, with a promise of its letting go (`.release()` lets go now) */
function hold(file, ms) {
  const ps = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `$f = [System.IO.File]::Open('${file.replace(/'/g, "''")}', 'Open', 'Read', 'ReadWrite'); ` +
        `[Console]::Out.WriteLine('held'); [Console]::Out.Flush(); ` +
        `Start-Sleep -Milliseconds ${ms}; $f.Close()`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  );
  const released = new Promise((r) => ps.on('exit', r));
  released.release = () => {
    ps.kill();
    return released;
  };
  return new Promise((resolveHeld, reject) => {
    ps.stdout.on(
      'data',
      (b) => /held/.test(String(b)) && resolveHeld({ released })
    );
    ps.on('exit', () => reject(new Error('the file could not be held')));
  });
}

const app = await launch({
  args: [DOC, RO],
  env: { PAPERWING_TEST_SAVE_DIR: out },
});
const { page } = app;
const mac = process.platform === 'darwin';
const cdp = await page.target().createCDPSession();
const key = async (k, { shift = false } = {}) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: k,
      code: `Key${k.toUpperCase()}`,
      windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0),
      modifiers: (mac ? 4 : 2) | (shift ? 8 : 0),
    });
};
await until(
  () =>
    page.evaluate(
      () =>
        !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
    ),
  30000
);
await sleep(2500);
await page.evaluate(() => {
  window.__toasts = [];
  new MutationObserver((ms) => {
    for (const m of ms)
      for (const n of m.addedNodes)
        if (n.classList?.contains('toast'))
          window.__toasts.push({
            text: n.querySelector('span')?.textContent.trim() ?? '',
            action: n.querySelector('button')?.textContent.trim() ?? '',
          });
  }).observe(document.body, { subtree: true, childList: true });
});
const toasts = () =>
  page.evaluate(() => window.__toasts.splice(0, window.__toasts.length));
const toTab = async (name) => {
  await page.evaluate(
    (name) =>
      [...document.querySelectorAll('.tab')]
        .find((t) => t.textContent.includes(name))
        ?.click(),
    name
  );
  await sleep(1500);
};
const dirty = (name) =>
  page.evaluate(
    (name) =>
      [...document.querySelectorAll('.tab')]
        .find((t) => t.textContent.includes(name))
        ?.classList.contains('is-dirty') ?? null,
    name
  );
let marks = 0;
/** A change: a square on page 1 */
const change = async () => {
  marks++;
  await page.evaluate(async (n) => {
    const v = window.__acro.viewer;
    v.cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .createAnnotation(0, {
        type: 5,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect: {
          origin: { x: 40 + 30 * n, y: 60 },
          size: { width: 24, height: 24 },
        },
        strokeColor: '#D7193A',
        color: 'transparent',
        strokeWidth: 2,
        flags: ['print'],
      });
    await new Promise((r) => setTimeout(r, 800));
  }, marks);
};
const squaresIn = (file) =>
  (String(readFileSync(file, 'latin1')).match(/\/Subtype\s*\/Square/g) ?? [])
    .length;
const leftovers = () =>
  readdirSync(root).filter((f) => /\.tmp|~/.test(f) && f !== 'out');
/** The dialog shown: its title and buttons */
const dialog = () =>
  page.evaluate(() => {
    const d = document.querySelector('.dlg-backdrop');
    return d
      ? {
          title: d.querySelector('h2, .dlg-title')?.textContent.trim() ?? '',
          text: d.textContent.trim(),
          buttons: [...d.querySelectorAll('.dlg-actions button')].map((b) =>
            b.textContent.trim()
          ),
        }
      : null;
  });
const press = (label) =>
  page.evaluate((label) => {
    const b = [
      ...document.querySelectorAll('.dlg-backdrop .dlg-actions button'),
    ].find((b) => b.textContent.trim() === label);
    b?.click();
    return !!b;
  }, label);

try {
  await toTab('Report');
  const original = readFileSync(DOC);

  if (win) {
    /* Let go of within 1.5 s: saved, nothing said ---------------------- */
    await change();
    const { released } = await hold(DOC, 1200);
    await toasts();
    const t0 = Date.now();
    await key('s');
    await until(async () => !(await dirty('Report')), 8000);
    const took = Date.now() - t0;
    await released;
    const said = await toasts();
    check(
      !(await dirty('Report')) && squaresIn(DOC) === 1,
      'in use for 1.2 s: Save waits for it and saves',
      `${took} ms`
    );
    check(
      said.every((t) => !/Couldn't/.test(t.text)),
      '…and says nothing of it',
      said.map((t) => t.text).join(' / ')
    );

    /* Kept: why, Save a copy…, the document stays unsaved ----------------- */
    await change();
    const before = readFileSync(DOC);
    const { released: releasedLater } = await hold(DOC, 9000);
    const t1 = Date.now();
    await key('s');
    const shown = await until(async () => {
      const t = await page.evaluate(() => window.__toasts.slice());
      return t.find((x) => /Couldn't save/.test(x.text));
    }, 9000);
    const after = Date.now() - t1;
    check(
      shown?.text === "Couldn't save Report.pdf: another app is using it." &&
        shown?.action === 'Save a copy…',
      'kept open by another app: the toast says why, with Save a copy…',
      `${shown?.text} [${shown?.action}] after ${after} ms`
    );
    check(
      after >= 2500 && after < 7000,
      '…after trying for about 3 s',
      `${after} ms`
    );
    check(
      (await dirty('Report')) === true &&
        readFileSync(DOC).equals(before) &&
        !leftovers().length,
      '…the document stays unsaved, its file as it was, nothing left behind',
      leftovers().join(' ')
    );
    await toasts();
    const clicked = await page.evaluate(() => {
      const b = [...document.querySelectorAll('#toasts .toast button')].find(
        (b) => b.textContent.trim() === 'Save a copy…'
      );
      b?.click();
      return !!b;
    });
    const copy = join(out, 'Report.pdf');
    await until(async () => existsSync(copy) && !(await dirty('Report')));
    check(
      clicked && existsSync(copy) && squaresIn(copy) === 2,
      'Save a copy… saves the changes as a copy',
      existsSync(copy) ? `${squaresIn(copy)} squares` : 'no copy'
    );
    await releasedLater;
    check(
      readFileSync(DOC).equals(before),
      '…and the file in use is left as it was'
    );

    /* Closing: Save, then why and Save a copy… ------------------------- */
    // (the tab is the copy now: in use in its turn)
    await change();
    const copyBefore = readFileSync(copy);
    const { released: releasedClose } = await hold(copy, 25000);
    await key('w');
    await until(dialog, 5000);
    check(
      (await dialog())?.buttons.includes('Save'),
      'closing with changes asks to save'
    );
    await press('Save');
    await until(
      async () => /Couldn't save/.test((await dialog())?.title ?? ''),
      9000
    );
    const d = await dialog();
    check(
      d?.title === "Couldn't save “Report.pdf”" &&
        /Another app is using it\./.test(d.text) &&
        JSON.stringify(d.buttons) ===
          JSON.stringify(["Don't save", 'Cancel', 'Save a copy…']),
      '…its file in use: a dialog says why, with Save a copy…',
      `${d?.title} | ${d?.buttons.join(', ')}`
    );
    await press('Cancel');
    await sleep(800);
    check(
      (await dirty('Report')) === true && !(await dialog()),
      'Cancel keeps it open, unsaved'
    );
    // Again, and Save a copy… (where the bench's Save As saves: that same
    // file, let go of by then)
    await key('w');
    await until(dialog, 5000);
    await press('Save');
    await until(
      async () => /Couldn't save/.test((await dialog())?.title ?? ''),
      9000
    );
    await releasedClose.release();
    await press('Save a copy…');
    const closed = await until(
      async () =>
        !(await page.evaluate(() =>
          [...document.querySelectorAll('.tab')].some((t) =>
            t.textContent.includes('Report')
          )
        )),
      10000
    );
    check(
      !!closed &&
        squaresIn(copy) === 3 &&
        !readFileSync(copy).equals(copyBefore),
      'Save a copy… there saves it and the document closes',
      `closed ${!!closed}, ${squaresIn(copy)} squares`
    );
  } else {
    console.log('(not Windows: a file in use can be saved over; skipped)');
  }

  /* Read-only: at once ------------------------------------------------ */
  await toTab('Locked down');
  await change();
  await toasts();
  const t2 = Date.now();
  await key('s');
  const ro = await until(async () => {
    const t = await page.evaluate(() => window.__toasts.slice());
    return t.find((x) => /Couldn't save/.test(x.text));
  }, 8000);
  const roTook = Date.now() - t2;
  check(
    ro?.text === "Couldn't save Locked down.pdf: it's read-only." &&
      ro?.action === 'Save a copy…' &&
      roTook < 2000,
    'a read-only file: the toast at once, with Save a copy…',
    `${ro?.text} after ${roTook} ms`
  );
  check(
    (await dirty('Locked down')) === true && squaresIn(RO) === 0,
    '…unsaved, its file untouched'
  );

  /* Save As, and a normal save ---------------------------------------- */
  await toasts();
  await key('s', { shift: true });
  const asFile = join(out, 'Locked down.pdf');
  await until(async () => existsSync(asFile) && !(await dirty('Locked down')));
  check(
    existsSync(asFile) && squaresIn(asFile) === 1,
    'Save As saves it elsewhere'
  );
  await change();
  await key('s');
  await until(async () => !(await dirty('Locked down')), 8000);
  check(
    squaresIn(asFile) === 2 && !leftovers().length,
    'then Save saves there, nothing left behind'
  );
  void original;
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
  chmodSync(RO, 0o644);
}

// Another reader opens what was saved
const files = [join(out, 'Report.pdf'), join(out, 'Locked down.pdf')].filter(
  existsSync
);
const py = spawnSync(
  win ? 'python' : 'python3',
  [
    '-c',
    'import sys, pymupdf\nfor f in sys.argv[1:]: print(len(list(pymupdf.open(f)[0].annots())))',
    ...files,
  ],
  { encoding: 'utf8' }
);
if (py.status !== 0 && /No module named/.test(py.stderr))
  console.log('(PyMuPDF not installed: the reading check is skipped)');
else
  check(
    py.status === 0,
    'the saved files open in another reader',
    `${py.stdout.trim().split(/\s+/).join(', ')} annotations ${py.stderr.slice(-200)}`
  );

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
