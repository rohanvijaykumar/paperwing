/**
 * Work goes on at full speed while the window is minimized, covered by
 * another window or hidden (#99), in the real desktop app:
 *   node bench/check-background-work.mjs [pages]
 * - OCR of a scanned PDF (12 pages unless given) with the window shown, then
 *   minimized (started once it has been minimized for a minute), covered
 *   and hidden: each hidden run within 1.5× the shown one's time
 * - a chain of setTimeout(0) in the tool's hidden page and in the
 *   workspace page keeps its pace for 65 s after the window is minimized
 *   (Chromium slows a hidden page's timers to one a second, then one a
 *   minute)
 * - nothing running and the window minimized: the app uses next to no CPU
 *
 * The app is started without the switches the other benches use to keep a
 * hidden window drawing (harness.mjs), so it meets Chromium as it would on
 * someone's computer. The window is minimized, covered and hidden from the
 * main process (Node's inspector: app.main()). Where the window can't be
 * minimized (a virtual X display without a window manager), that part is
 * skipped, and said so.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { launch, sleep } from './harness.mjs';

const PAGES = Number(process.argv[2]) || 12;
/** A hidden run may take this much longer than the shown one (plus a few
 *  seconds for a short run's noise) */
const SLOWER = 1.5;
const SLACK_MS = 4000;

const work = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-bg-'));

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const skip = (label, why) => console.log(`skip ${label} (${why})`);
const until = async (fn, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await sleep(200);
  }
  return false;
};

const app = await launch({
  backgroundFlags: false,
  emulateFocus: false,
  mainInspector: true,
});
const { page } = app;
/** The app's window, in the main process */
const W =
  "electron.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('app://paperwing/'))";
const win = (call) => app.main(`${W}.${call}`);

try {
  /* A scanned document: a picture of text on every page ---------------- */
  const doc = await PDFDocument.create();
  for (let p = 0; p < PAGES; p++) {
    const jpeg = await page.evaluate((p) => {
      const c = document.createElement('canvas');
      c.width = 1275;
      c.height = 1650;
      const g = c.getContext('2d');
      g.fillStyle = '#f4f1ea';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#222';
      g.font = 'bold 40px Georgia';
      g.fillText(`Scanned record ${p + 1}`, 100, 160);
      g.font = '24px Georgia';
      const words =
        'the quick brown fox jumps over a lazy dog while seven bold wizards quietly judge every boxing match'.split(
          ' '
        );
      for (let l = 0; l < 40; l++)
        g.fillText(
          Array.from(
            { length: 10 },
            (_, k) => words[(l * 7 + k * 3 + p) % words.length]
          ).join(' '),
          100,
          240 + l * 33
        );
      return c.toDataURL('image/jpeg', 0.8).split(',')[1];
    }, p);
    const img = await doc.embedJpg(Buffer.from(jpeg, 'base64'));
    doc
      .addPage([612, 792])
      .drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  }
  const file = join(work, 'scanned.pdf');
  writeFileSync(file, await doc.save());

  await app.openFile(file);
  check(
    await until(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('#tabs .tab')].some((t) =>
          /scanned\.pdf/.test(t.textContent)
        )
      )
    ),
    `the scanned document (${PAGES} pages) opened`
  );
  await sleep(2000);

  /* OCR PDF on it (Scan & OCR ▸ Select a file, with it open) ----------- */
  await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    inp.value = 'Scan & OCR';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === 'Scan & OCR')
      .click();
    await s(800);
    [...document.querySelectorAll('.so-tile')]
      .find((x) => /Select a file/.test(x.textContent))
      .click();
  });
  const engine = () =>
    page.frames().find((f) => f.url().startsWith('app://tools/ocr-pdf'));
  check(await until(async () => !!engine()), 'OCR PDF open, its page loaded');
  await sleep(3000);

  const busy = () =>
    page.evaluate(
      () =>
        !![...document.querySelectorAll('#left-panel .tp-run')].find(
          (b) => b.getClientRects().length && b.classList.contains('is-busy')
        )
    );
  /** Presses Start OCR; resolves with how long it took (ms), or the limit.
   *  Timed from here: the workspace page is the one being slowed */
  async function ocr(limit = 15 * 60000) {
    const t0 = Date.now();
    const pressed = await page.evaluate(() => {
      const b = [...document.querySelectorAll('#left-panel .tp-run')].find(
        (b) => b.getClientRects().length
      );
      if (!b || b.disabled) return false;
      b.click();
      return true;
    });
    if (!pressed) return -1;
    let started = false;
    while (Date.now() - t0 < limit) {
      await sleep(200);
      const now = await busy();
      if (now) started = true;
      if (started && !now) return Date.now() - t0;
    }
    return limit;
  }
  /** A run cut short at its limit finishes with the window shown */
  const settle = async () => {
    await until(async () => !(await busy()), 10 * 60000);
    await sleep(1500);
  };

  /* Shown ----------------------------------------------------------------- */
  check(
    (await page.evaluate(() => document.visibilityState)) === 'visible',
    'to start with, the window counts as shown'
  );
  const shown = await ocr();
  check(
    shown > 0,
    'OCR with the window shown',
    `${(shown / 1000).toFixed(1)} s`
  );
  // (the recognized text, shown in the panel with Copy and Save as…)
  const recognized = await page.evaluate(() =>
    [...document.querySelectorAll('#left-panel .tp-info-text')]
      .map((t) => t.value)
      .join('\n')
  );
  check(
    /Scanned record/i.test(recognized),
    'it recognized the text',
    recognized.slice(0, 60).replace(/\s+/g, ' ')
  );
  const allowed = shown * SLOWER + SLACK_MS;

  /* The timers of a page no one sees ------------------------------------ */
  const startTicks = (frame) =>
    frame.evaluate(() => {
      window.pwTicks = 0;
      window.pwTicking = true;
      const tick = () => {
        window.pwTicks++;
        if (window.pwTicking) setTimeout(tick, 0);
      };
      tick();
    });
  const ticks = (frame) => frame.evaluate(() => window.pwTicks);
  const stopTicks = (frame) =>
    frame.evaluate(() => (window.pwTicking = false)).catch(() => {});
  // (after a run the tool gets a fresh page, which takes a moment to load)
  await until(async () => !!engine());
  await sleep(1500);
  const frames = {
    'the tool’s page': engine(),
    'the workspace': page.mainFrame(),
  };
  for (const f of Object.values(frames)) await startTicks(f);
  const base = {};
  for (const f of Object.values(frames)) base[f.url()] = await ticks(f);
  await sleep(5000);
  const pace = {};
  for (const f of Object.values(frames))
    pace[f.url()] = (await ticks(f)) - base[f.url()];

  // Minimized: is there a window manager to minimize it? (An off-screen
  // bench window counts as shown until it has been minimized once, so
  // this first one also gets Chromium watching it as it would a window
  // on the screen)
  await win('minimize()');
  const canMinimize = await until(() => win('isMinimized()'), 3000);
  if (canMinimize) {
    await win('restore()');
    await until(async () => !(await win('isMinimized()')), 3000);
    await sleep(1000);
  }

  const hideFor = async (how) => {
    if (how === 'minimized') {
      await win('minimize()');
      await until(() => win('isMinimized()'), 3000);
    } else if (how === 'hidden') {
      await win('hide()');
    } else {
      // Covered: another window just as big, on top of it
      await app.main(`(() => {
        const w = ${W};
        const b = w.getBounds();
        const c = new electron.BrowserWindow({ ...b, show: false, frame: false,
          backgroundColor: '#000000', skipTaskbar: true, focusable: false });
        c.loadURL('data:text/html,<body style="background:black">');
        c.once('ready-to-show', () => { c.setBounds(b); c.showInactive(); c.moveTop(); });
        globalThis.pwCover = c;
      })()`);
      await sleep(1500);
    }
    await sleep(300);
  };
  const showAgain = async (how) => {
    if (how === 'minimized') await win('restore()');
    else if (how === 'hidden') await win('showInactive()');
    else await app.main('globalThis.pwCover?.destroy()');
    await sleep(1000);
  };
  if (!canMinimize)
    skip(
      'minimized',
      'the window can’t be minimized here: no window manager (a virtual X display?)'
    );
  // (the first way out of sight is the one sure to hide the page: covering
  // a window hides it only where the system says it's covered)
  const away = canMinimize ? 'minimized' : 'hidden';
  const ways = [away, 'covered', ...(canMinimize ? ['hidden'] : [])];

  // 65 s of ticks in 5 s steps, the window out of sight
  await hideFor(away);
  for (const f of Object.values(frames)) base[f.url()] = await ticks(f);
  const steps = {};
  for (let s = 0; s < 13; s++) {
    await sleep(5000);
    for (const f of Object.values(frames)) {
      const n = await ticks(f).catch(() => 0);
      (steps[f.url()] ??= []).push(n - base[f.url()]);
      base[f.url()] = n;
    }
  }
  for (const [name, f] of Object.entries(frames)) {
    await stopTicks(f);
    const want = Math.max(20, pace[f.url()] / 4);
    const each = steps[f.url()];
    check(
      each.every((n) => n >= want),
      `${name}: setTimeout(0) keeps its pace for 65 s ${away}`,
      `${pace[f.url()]} in 5 s shown; then ${each.join(' ')}`
    );
  }

  /* OCR out of sight ------------------------------------------------------ */
  // The first run starts with the window already a minute out of sight,
  // as for a long job: Chromium then lets a hidden page's timers run only
  // once a minute (pdf-lib's save waits on one every 50 objects)
  const times = { shown };
  for (const how of ways) {
    if (how !== away) await hideFor(how);
    const ms = await ocr(Math.max(allowed * 2, 120000));
    await showAgain(how);
    times[how] = ms;
    check(
      ms > 0 && ms <= allowed,
      `OCR with the window ${how}: within ${SLOWER}× the shown run`,
      `${(ms / 1000).toFixed(1)} s, shown ${(shown / 1000).toFixed(1)} s`
    );
    await settle();
  }

  /* Idle, out of sight: next to no CPU ----------------------------------- */
  await hideFor(away);
  await sleep(5000);
  await app.main('electron.app.getAppMetrics()');
  await sleep(10000);
  const cpu = await app.main(
    'electron.app.getAppMetrics().map((m) => [m.type, Math.round(m.cpu.percentCPUUsage * 10) / 10])'
  );
  await showAgain(away);
  const total = cpu.reduce((n, [, c]) => n + c, 0);
  check(
    total < 5,
    `nothing running, window ${away}: the app uses next to no CPU`,
    `${total.toFixed(1)}% of a core: ${cpu.map(([t, c]) => `${t} ${c}`).join(', ')}`
  );

  console.log(
    `\nOCR of ${PAGES} pages: ${Object.entries(times)
      .map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} s`)
      .join(', ')}`
  );
} catch (e) {
  check(false, 'the bench ran to the end', e.stack ?? String(e));
} finally {
  await app.close();
  rmSync(work, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
