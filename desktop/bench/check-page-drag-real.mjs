/**
 * Pages dragged out of the window by the system's own drag, with the
 * computer's own mouse (CI only: it takes the pointer over):
 *   CI=1 node bench/check-page-drag-real.mjs
 * Beside Paperwing a second app's window takes what's dropped on it
 * (drop-target.cjs), as a folder or an email would:
 * - a page dragged from Page thumbnails out of the window and dropped there
 *   arrives as a PDF file of that page; two selected pages as one PDF
 * - dragged out and back in, they move where they're let go, and nothing
 *   opens as a file
 * - Esc while they're outside: nothing happens
 * - after each, the window's own mouse works as before: a click goes to a
 *   page, a drag inside moves it
 * check-page-drag.mjs covers everything else, with no mouse of its own.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { launch, sleep, tidy } from './harness.mjs';
import { startMouse } from './mouse.mjs';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const TMP = process.env.BENCH_TMP || tmpdir();
mkdirSync(TMP, { recursive: true });
const root = mkdtempSync(join(TMP, 'pw-drag-real-'));
const profile = join(root, 'profile');
mkdirSync(profile);

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${what}${detail !== '' ? `: ${detail}` : ''}`
  );
  return ok;
};

const WIDTHS = [400, 401, 402, 403, 404, 405];
const file = join(root, 'Report.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  WIDTHS.forEach((w, i) =>
    doc
      .addPage([w, 520])
      .drawText(`Page ${i + 1}`, { x: 30, y: 440, size: 36, font })
  );
  writeFileSync(file, await doc.save());
}

const mouse = await startMouse();
const app = await launch({
  profile,
  args: [file],
  mainInspector: true,
  emulateFocus: false,
});
const { page } = app;
const screen = await app.main('electron.screen.getPrimaryDisplay().workArea');
console.log(`     (screen ${screen.width} × ${screen.height})`);
// (a Mac in CI has a screen 1024 wide)
const W = Math.min(1000, screen.width - 190);
const H = Math.min(700, screen.height - 40);
await app.main(
  `(() => { const w = electron.BrowserWindow.getAllWindows()[0];
    w.unmaximize();
    w.setBounds({ x: ${screen.x}, y: ${screen.y}, width: ${W}, height: ${H} });
    w.focus(); return true; })()`
);
await sleep(800);
const box = await app.main(
  'electron.BrowserWindow.getAllWindows()[0].getContentBounds()'
);
console.log(`     (window ${JSON.stringify(box)})`);

const target = spawn(
  require('electron'),
  [
    join(here, 'drop-target.cjs'),
    `--at=${box.x + box.width + 30},${box.y + 120},150,300`,
    ...(process.env.RUNNER_TEMP
      ? [`--shot=${join(process.env.RUNNER_TEMP, 'page-drag-out.png')}`]
      : []),
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  ],
  { stdio: ['ignore', 'pipe', 'ignore'] }
);
const heard = [];
createInterface({ input: target.stdout }).on('line', (l) => {
  if (l.startsWith('{')) heard.push(JSON.parse(l));
});
const hear = async (key, from = 0, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const hit = heard.slice(from).find((h) => h[key]);
    if (hit) return hit[key];
    await sleep(60);
  }
  return null;
};
const there = await hear('ready', 0, 20000);
check(!!there, 'the other window is there', JSON.stringify(there));
// (a Mac gives the first press on a window behind to the window, not the page)
await sleep(500);
await app.main(
  `(() => { electron.app.focus({ steal: true });
    electron.BrowserWindow.getAllWindows()[0].focus(); return true; })()`
);
await sleep(500);

const until = async (fn, arg, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const v = await page.evaluate(fn, arg);
    if (v) return v;
    await sleep(80);
  }
  return false;
};
await page.evaluate(() => {
  window.__drag = {
    pages: () => {
      const v = window.__acro?.viewer;
      return v?.pageSizes(v.current).map((s) => Math.round(s.width)) ?? [];
    },
    thumbs: () => {
      const v = window.__acro.viewer;
      const root = document.querySelector(
        '#viewer-host embedpdf-container'
      )?.shadowRoot;
      return [...(root?.querySelectorAll('div') ?? [])]
        .filter(
          (el) =>
            el.style.position === 'absolute' &&
            el.querySelector(':scope > div > img') &&
            el.querySelector(':scope > div > span') &&
            el.getClientRects().length
        )
        .map((el) => ({
          n: v.thumbPage(v.current, parseFloat(el.style.top)) + 1,
          el,
        }));
    },
    heard: [],
  };
  // (what the page is told: which pointer and drag events reach it)
  for (const type of [
    'pointerdown',
    'pointerup',
    'pointercancel',
    'dragenter',
    'drop',
    'blur',
  ])
    window.addEventListener(
      type,
      (e) =>
        window.__drag.heard.push(
          'clientX' in e
            ? `${type}@${Math.round(e.clientX)},${Math.round(e.clientY)}`
            : type
        ),
      true
    );
});
await until(() => window.__drag.pages().length === 6);
// (the tools panel closed: in a narrow viewer the thumbnails would open as a
// sheet at the bottom, with one page in view)
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel [aria-label^="Close"]')]
    .find((b) => b.getClientRects().length)
    ?.click()
);
await sleep(600);
await page.evaluate(() => {
  const v = window.__acro.viewer;
  if (v.activePanel(v.current)?.tab !== 'thumbnails')
    document.querySelector('[data-panel="sidebar-panel:thumbnails"]').click();
});
await until(() => window.__drag.thumbs().length >= 2);
await sleep(1200);

const pages = () => page.evaluate(() => window.__drag.pages());
/** Thumbnail n, on the screen */
const thumb = async (n) => {
  const r = await page.evaluate((n) => {
    const t = window.__drag.thumbs().find((t) => t.n === n)?.el;
    const r = t?.querySelector('img').getBoundingClientRect();
    return r && { x: r.x + r.width / 2, top: r.y, bottom: r.bottom };
  }, n);
  if (!r) throw new Error(`no thumbnail ${n}`);
  if (r.top < 0 || r.bottom > box.height)
    throw new Error(`thumbnail ${n} is out of view (${r.top} to ${r.bottom})`);
  return {
    x: box.x + r.x,
    y: box.y + (r.top + r.bottom) / 2,
    top: box.y + r.top,
    bottom: box.y + r.bottom,
  };
};
const heardHere = () =>
  page.evaluate(() => window.__drag.heard.splice(0).join(' '));
/** The first two thumbnails in view, and staying there (the list may still
 *  be gliding to the page shown) */
const scrollUp = async () => {
  for (let still = 0, i = 0; still < 4 && i < 60; i++) {
    const top = await page.evaluate(() => {
      const list = window.__drag.thumbs()[0]?.el.parentElement.parentElement;
      const was = list?.scrollTop;
      if (list) list.scrollTop = 0;
      return was;
    });
    still = top === 0 ? still + 1 : 0;
    await sleep(120);
  }
};
const widths = async (f) =>
  (await PDFDocument.load(readFileSync(f)))
    .getPages()
    .map((p) => Math.round(p.getWidth()));
const inTarget = there && {
  x: there.x + there.width / 2,
  y: there.y + there.height / 2,
};

/** The window's own mouse still works: a click, then a drag inside */
const works = async (after) => {
  await sleep(1500);
  await heardHere();
  await scrollUp();
  await sleep(300);
  const two = await thumb(2);
  await mouse.move(two.x, two.y);
  await mouse.down();
  await mouse.up();
  check(
    !!(await until(
      () => {
        const v = window.__acro.viewer;
        return v.pageInfo(v.current).current === 2;
      },
      undefined,
      5000
    )),
    `${after}: a click goes to page 2`,
    await heardHere()
  );
  await sleep(400);
  await scrollUp();
  await sleep(300);
  const from = await thumb(1);
  const to = await thumb(2);
  await mouse.move(from.x, from.y);
  await mouse.down();
  await mouse.move(to.x, to.bottom - 3);
  await mouse.up();
  const moved = await until(
    () => window.__drag.pages().slice(0, 2).join() === '401,400',
    undefined,
    8000
  );
  check(
    !!moved,
    `${after}: a drag inside moves a page`,
    (await pages()).join(' ')
  );
  if (moved) {
    await page.click('#undo-btn');
    await until(() => window.__drag.pages().slice(0, 2).join() === '400,401');
    await sleep(600);
  }
};

try {
  // Out, and dropped on the other window
  let from = heard.length;
  let t = await thumb(2);
  await mouse.move(t.x, t.y);
  await mouse.down();
  await mouse.move(t.x + 10, t.y + 12, 4);
  await mouse.move(inTarget.x, inTarget.y, 30);
  let over = await hear('over', from, 6000);
  if (!over) {
    await mouse.move(inTarget.x + 12, inTarget.y + 12, 6);
    over = await hear('over', from, 3000);
  }
  check(
    !!over,
    'out of the window, the other one is offered a file',
    String(over)
  );
  await sleep(300);
  await mouse.up();
  let files = await hear('files', from);
  check(
    files?.length === 1,
    'dropped there, it gets one file',
    JSON.stringify(files)
  );
  if (files?.[0]) {
    check(
      basename(files[0]) === 'Report (page 2).pdf',
      'named after the document and page',
      basename(files[0])
    );
    check((await widths(files[0])).join() === '401', 'a PDF of that page');
  }
  console.log(`     (the page heard: ${await heardHere()})`);
  check(
    (await pages()).join() === WIDTHS.join(),
    'the document has not changed'
  );
  await works('after it');

  // Out and back in
  await scrollUp();
  await sleep(300);
  from = heard.length;
  t = await thumb(1);
  await mouse.move(t.x, t.y);
  await mouse.down();
  await mouse.move(t.x + 10, t.y + 12, 4);
  await mouse.move(inTarget.x, inTarget.y, 30);
  await hear('over', from, 6000);
  const back = await thumb(2);
  await mouse.move(back.x, back.bottom - 3, 30);
  await sleep(400);
  await mouse.move(back.x + 2, back.bottom - 4, 3);
  check(
    !!(await until(
      () => document.querySelector('.page-drop-line'),
      undefined,
      3000
    ).catch(() => false)) ||
      (await page.evaluate(() => !!document.querySelector('.page-drop-line'))),
    'back in the window, the line shows where they would go'
  );
  await mouse.up();
  check(
    !!(await until(
      () => window.__drag.pages().join() === '401,400,402,403,404,405'
    )),
    'let go there, the page moves',
    `${(await pages()).join(' ')} (heard: ${await heardHere()})`
  );
  check(
    (await page.evaluate(() => document.querySelectorAll('.tab').length)) === 1,
    'and nothing opens as a file'
  );
  await page.click('#undo-btn');
  await until(() => window.__drag.pages().join() === '400,401,402,403,404,405');
  await works('after that');

  // Esc outside
  await scrollUp();
  await sleep(300);
  from = heard.length;
  t = await thumb(1);
  await mouse.move(t.x, t.y);
  await mouse.down();
  await mouse.move(t.x + 10, t.y + 12, 4);
  await mouse.move(inTarget.x, inTarget.y, 30);
  await hear('over', from, 6000);
  await mouse.escape();
  await sleep(500);
  await mouse.up();
  check(!(await hear('files', from, 1500)), 'Esc outside: nothing is dropped');
  check((await pages()).join() === WIDTHS.join(), 'and nothing changes');
  await works('after Esc');
} catch (e) {
  check(false, 'the bench ran to its end', String(e).slice(0, 300));
  await mouse.up();
}
if (process.env.RUNNER_TEMP)
  await page
    .screenshot({ path: join(process.env.RUNNER_TEMP, 'page-drag-real.png') })
    .catch(() => {});

target.kill();
await app.close();
mouse.end();
await tidy(root);
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
