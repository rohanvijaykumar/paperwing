/**
 * PDFs of more than 500 MB (#61): opened, changed, saved to another file and
 * to their own, their pages changed and that undone, and brought back after
 * a crash. The viewer's engine has 2 GB of memory, which three copies of
 * such a file used up, so saving one failed (pass/fail).
 *   node bench/check-large-files.mjs [MB]
 */
import {
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const MB = Number(process.argv[2]) || 560;
const TMP = process.env.BENCH_TMP || tmpdir();
const root = join(TMP, 'large-files');
const out = join(root, 'out');
const profile = join(root, 'profile');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
mkdirSync(profile, { recursive: true });
const file = join(root, 'Large.pdf');
const saved = join(out, 'Large.pdf');

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  return ok;
};
const until = async (fn, timeout) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(250);
  }
  return v;
};

/** A gray JPEG, 8 x 8, made `size` bytes long with comments a reader skips */
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+v//Z',
  'base64'
);
function jpeg(size) {
  const parts = [JPEG.subarray(0, 2)];
  for (let left = size - JPEG.length; left > 4; ) {
    const n = Math.min(65000, left - 4);
    const head = Buffer.from([0xff, 0xfe, 0, 0]);
    head.writeUInt16BE(n + 2, 2);
    // (no 0xff in it: nothing that looks like a marker)
    parts.push(
      head,
      randomBytes(n).map((b) => b & 0x7f)
    );
    left -= n + 4;
  }
  return Buffer.concat([...parts, JPEG.subarray(2)]);
}
function makePdf(path, mb) {
  const fd = openSync(path, 'w');
  let at = 0;
  const offsets = [];
  const write = (b) => {
    const bytes = typeof b === 'string' ? Buffer.from(b, 'latin1') : b;
    writeSync(fd, bytes);
    at += bytes.length;
  };
  const object = (n, dict, stream) => {
    offsets[n] = at;
    write(`${n} 0 obj\n${dict}\n`);
    if (stream) {
      write('stream\n');
      write(stream);
      write('\nendstream\n');
    }
    write('endobj\n');
  };
  write('%PDF-1.7\n');
  const kids = [];
  for (let k = 0; k < mb; k++) {
    const n = 3 + k * 3;
    const picture = jpeg(2 ** 20);
    object(
      n,
      `<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.length} >>`,
      picture
    );
    const draw = Buffer.from('q 595 0 0 842 0 0 cm /Im0 Do Q');
    object(n + 1, `<< /Length ${draw.length} >>`, draw);
    object(
      n + 2,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${n} 0 R >> >> /Contents ${n + 1} 0 R >>`
    );
    kids.push(`${n + 2} 0 R`);
  }
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${mb} /Kids [${kids.join(' ')}] >>`);
  const xref = at;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let n = 1; n < offsets.length; n++)
    write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  write(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  );
  closeSync(fd);
}
/** Its size and whether its end is there */
function whole(path) {
  const size = statSync(path).size;
  const fd = openSync(path, 'r');
  const end = Buffer.alloc(64);
  readSync(fd, end, 0, 64, size - 64);
  closeSync(fd);
  return { size, ok: end.includes('%%EOF') };
}

const pagesOf = (page) =>
  page.evaluate(() => {
    const v = window.__acro?.viewer;
    return (v?.current && v.pageInfo(v.current)?.total) || 0;
  });
const toasts = (page) =>
  page.evaluate(() => document.querySelector('#toasts')?.textContent ?? '');
const clearToasts = (page) =>
  page.evaluate(() => document.querySelector('#toasts')?.replaceChildren());
const highlight = (page, y) =>
  page.evaluate(async (y) => {
    const v = window.__acro.viewer;
    const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
    const rect = { origin: { x: 72, y }, size: { width: 200, height: 30 } };
    a.createAnnotation(0, {
      type: 9,
      id: crypto.randomUUID(),
      pageIndex: 0,
      rect,
      segmentRects: [rect],
      color: '#FFD84D',
    });
    await new Promise((r) => setTimeout(r, 600));
  }, y);
const highlights = (page) =>
  page.evaluate(async () => {
    const v = window.__acro.viewer;
    const doc = v.cap('document-manager').getDocument(v.docIds.get(v.current));
    const list = await v.registry
      .getEngine()
      .getPageAnnotations(doc, doc.pages[0])
      .toPromise();
    return list.filter((a) => a.type === 9).length;
  });
/** That many pages, and nothing still loading */
const settledAt = (page, pages) =>
  page.evaluate(
    (pages) =>
      window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total ===
        pages && !document.querySelector('#doc-stage.is-loading'),
    pages
  );
/** The middle of the first page's thumbnail */
const firstThumb = (page) =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    let at = null;
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) walk(el.shadowRoot);
        if (
          el.style?.position === 'absolute' &&
          el.querySelector(':scope > div > span') &&
          v.thumbPage(v.current, parseFloat(el.style.top)) === 0
        ) {
          const r = el
            .querySelector(':scope > div > img')
            ?.getBoundingClientRect();
          if (r?.width) at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }
      }
    };
    walk(document);
    return at;
  });
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const keys = async (page, key, shift) => {
  await page.keyboard.down(mod);
  if (shift) await page.keyboard.down('Shift');
  await page.keyboard.press(key);
  if (shift) await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
};
/** Saves, and what the app said of it */
async function save(page, saveAs) {
  await clearToasts(page);
  const t = Date.now();
  await keys(page, 's', saveAs);
  const said = await until(async () => {
    const text = await toasts(page);
    return /Saved |Couldn/.test(text) && text;
  }, 180000);
  return { said, seconds: ((Date.now() - t) / 1000).toFixed(1) };
}

makePdf(file, MB);
const size = statSync(file).size;
console.log(`     a ${(size / 2 ** 20).toFixed(0)} MB PDF, ${MB} pages`);

const env = { PAPERWING_TEST_SAVE_DIR: out };
let app = await launch({ profile, args: [file], env });
let { page } = app;
try {
  check(
    (await until(() => pagesOf(page), 90000)) === MB,
    'it opens, all its pages'
  );
  await sleep(1500);

  let t = 0;
  await highlight(page, 72);
  let r = await save(page, true);
  check(
    /^Saved /.test(r.said ?? ''),
    'with a highlight, Save As saves it',
    `${r.said} (${r.seconds} s)`
  );
  let now = whole(saved);
  check(
    now.ok && now.size > size * 0.98,
    'the whole of it',
    `${now.size} bytes of ${size}`
  );

  await highlight(page, 172);
  r = await save(page, false);
  check(
    /^Saved /.test(r.said ?? ''),
    'another, and Save writes over the file',
    `${r.said} (${r.seconds} s)`
  );
  now = whole(saved);
  check(now.ok && now.size > size * 0.98, 'the whole of it again');
  check(
    readdirSync(out).join() === 'Large.pdf',
    'nothing else is left in the folder',
    readdirSync(out).join()
  );
  await sleep(2500);
  check(
    await page.evaluate(() => !document.querySelector('#disk-bar')),
    "its own save isn't taken for another app's"
  );

  // Pages: one deleted, and that undone
  await page.evaluate(() =>
    document
      .querySelector('#right-rail [data-panel="sidebar-panel:thumbnails"]')
      .click()
  );
  const at = await until(() => firstThumb(page), 20000);
  if (at) await page.mouse.click(at.x, at.y, { button: 'right' });
  await sleep(500);
  t = Date.now();
  const chosen = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.popover .menu-item')].find(
      (b) => b.textContent.trim() === 'Delete page' && !b.disabled
    );
    b?.click();
    return !!b;
  });
  check(
    chosen && !!(await until(() => settledAt(page, MB - 1), 120000)),
    'a page is deleted',
    `${((Date.now() - t) / 1000).toFixed(1)} s ${await toasts(page)}`
  );
  await sleep(1000);
  t = Date.now();
  await page.evaluate(() => document.getElementById('undo-btn').click());
  check(
    !!(await until(() => settledAt(page, MB), 120000)),
    'and Undo brings it back',
    `${((Date.now() - t) / 1000).toFixed(1)} s ${await toasts(page)}`
  );
  await sleep(1500);

  // Crash with an unsaved change: it's there at the next start
  await highlight(page, 272);
  const unsaved = join(profile, 'Unsaved');
  const kept = await until(
    async () => readdirSync(unsaved).some((f) => f.endsWith('.json')),
    150000
  );
  check(!!kept, 'an unsaved change is kept for after a crash');
  await sleep(2000);
  app.child.kill('SIGKILL'); // (a plain kill on macOS only asks it to quit)
  await sleep(1500);
  app = await launch({ profile, env });
  page = app.page;
  check(
    !!(await until(
      async () =>
        page.evaluate(() =>
          [...document.querySelectorAll('#tabs [role="tab"]')].some((t) =>
            t.textContent.includes('(Recovered)')
          )
        ),
      120000
    )),
    'after a crash it comes back'
  );
  check(
    (await until(async () => (await highlights(page)) === 3, 60000)) === true,
    'with all three highlights'
  );
} catch (err) {
  check(false, 'the bench ran', String(err?.stack ?? err).slice(0, 500));
} finally {
  await app.close();
  rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
