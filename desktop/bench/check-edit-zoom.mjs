/**
 * The zoom holds still while objects are edited in Edit text & images
 * (issue #95): each edit goes into the document, which the viewer opens
 * again (at its own zoom first, then the zoom kept), and the editor used to
 * follow both, the page jumping with every move. At 125% display scaling,
 * two documents open, at Fit page, Fit width and a fixed zoom: arrow and
 * Shift+arrow nudges of an image, a shape and a paragraph, quick repeated
 * presses, a drag, a resize by a handle, Undo and Redo. Through each, the
 * editor must not be sent another zoom and the page it draws must not
 * change size, and the zoom box must stay where it was. Ctrl + wheel over
 * the editor and the zoom box must still zoom it (pass/fail).
 *   node bench/check-edit-zoom.mjs
 *   DSF=1 MODES=fit-width node bench/check-edit-zoom.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'edit-zoom-'));
const DSF = process.env.DSF || '1.25';
const MODES = (process.env.MODES || 'fit-page,fit-width,1.25').split(',');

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
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
// The document's Undo and Redo steps, and whether a menu is open
const steps = () =>
  page.evaluate(() => {
    const u = window.__acro.undoState(window.__acro.viewer.current);
    return {
      undo: u?.undo.length ?? 0,
      redo: u?.redo.length ?? 0,
      menu: !!document.querySelector('.popover'),
    };
  });

/* Two letter pages: a heading, an image, a row of shapes, a paragraph */
async function makePdf(name, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const px = new Uint8Array(64 * 48 * 3);
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 64; x++) px.set([x * 3, y * 4, 160], (y * 64 + x) * 3);
  const img = await doc.embedPng(await pngOf(64, 48, px));
  for (let p = 0; p < pages; p++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`Page ${p + 1} of ${name}`, {
      x: 54,
      y: 740,
      size: 18,
      font: bold,
    });
    page.drawImage(img, { x: 54, y: 470, width: 504, height: 250 });
    for (let i = 0; i < 12; i++)
      page.drawRectangle({
        x: 54 + i * 42,
        y: 440,
        width: 30,
        height: 10 + (i % 7) * 3,
        color: rgb((i * 20) / 255, 0.4, 0.7),
      });
    for (let line = 0; line < 12; line++)
      page.drawText(
        `Line ${line + 1} of a paragraph that is long enough to wrap`,
        {
          x: 54,
          y: 420 - line * 13,
          size: 10.5,
          font,
        }
      );
  }
  const file = join(root, `${name}.pdf`);
  writeFileSync(file, await doc.save());
  return file;
}

/** A PNG of RGB pixels (via a canvas-free encoder: zlib) */
async function pngOf(w, h, rgbPx) {
  const { deflateSync } = await import('node:zlib');
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    Buffer.from(rgbPx.subarray(y * w * 3, (y + 1) * w * 3)).copy(
      raw,
      y * (w * 3 + 1) + 1
    );
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const A = await makePdf('objects', 2);
const B = await makePdf('other', 1);

const profile = mkdtempSync(join(TMP, 'pw-edit-zoom-'));
writeFileSync(
  join(profile, 'window-state.json'),
  JSON.stringify({
    bounds: { x: 40, y: 40, width: 1638, height: 883 },
    maximized: false,
  })
);
const app = await launch({
  profile,
  args: [`--force-device-scale-factor=${DSF}`, B],
});
const { page } = app;
page.on('dialog', (d) => d.dismiss().catch(() => {}));
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));

try {
  await until(
    () =>
      page.evaluate(
        () =>
          !!document.querySelector('#view-doc.is-active') &&
          !document.querySelector('#doc-stage.is-loading')
      ),
    30000
  );
  await sleep(1500);
  await app.openFile(A);
  await until(
    () =>
      page.evaluate(
        () =>
          document.querySelectorAll('#tabs .tab').length >= 2 &&
          !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
      ),
    30000
  );
  await sleep(2500);
  const win = await page.evaluate(() => ({
    dpr: devicePixelRatio,
    tabs: document.querySelectorAll('#tabs .tab').length,
  }));
  check(
    win.tabs === 2 && Math.abs(win.dpr - Number(DSF)) < 0.01,
    'two documents open',
    JSON.stringify(win)
  );

  // The tool
  const opened = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return 'no search box';
    inp.value = name;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === name);
    if (!t) return 'no tool';
    t.click();
    return 'ok';
  }, 'Edit text & images');
  check(opened === 'ok', 'the tool opened', opened);
  await until(
    () =>
      page.evaluate(() => {
        const w = document.querySelector('.ept-wrap');
        return !!w && !w.classList.contains('is-loading');
      }),
    60000
  );
  await sleep(2000);
  const frame = page.frames().find((f) => f.url().includes('edit-pdf-text'));
  check(!!frame, 'the editor is there');

  // What the editor is sent, and the size it draws the page at, frame by
  // frame; the viewer's zoom changes
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    window.__zl = [];
    v.onZoom((t) => window.__zl.push(v.zoom(t)));
  });
  await frame.evaluate(() => {
    window.__sent = [];
    window.__widths = new Set();
    // (only the workspace's messages: the frame's parent)
    const shell = window.location.ancestorOrigins?.[0];
    window.addEventListener('message', (e) => {
      if (e.origin !== shell || e.source !== window.parent) return;
      if (e.data?.type === 'pw-edit:zoom') window.__sent.push(e.data.zoom);
    });
    const cv = document.getElementById('page');
    const tick = () => {
      if (!document.getElementById('pageWrap').hidden)
        window.__widths.add(Math.round(cv.getBoundingClientRect().width));
      requestAnimationFrame(tick);
    };
    tick();
  });
  const reset = async () => {
    await page.evaluate(() => (window.__zl.length = 0));
    await frame.evaluate(() => {
      window.__sent.length = 0;
      window.__widths.clear();
    });
  };
  const seen = async () => ({
    viewer: await page.evaluate(() => {
      const v = window.__acro.viewer;
      return {
        zoom: v.zoom(v.current),
        label:
          document.querySelector('#right-rail .rr-zoom')?.textContent ?? '',
      };
    }),
    sent: await frame.evaluate(() => window.__sent.slice()),
    widths: await frame.evaluate(() => [...window.__widths]),
    width: await frame.evaluate(() =>
      Math.round(document.getElementById('page').getBoundingClientRect().width)
    ),
  });
  const undoCount = () =>
    page.evaluate(
      () =>
        window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
    );

  /** A point of page 1 in the window (PDF points) */
  async function at(px, py) {
    const fr = await page.evaluate(() => {
      const r = document.querySelector('.ept-frame').getBoundingClientRect();
      return { x: r.left, y: r.top };
    });
    const c = await frame.evaluate(() => {
      const r = document.getElementById('page').getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width };
    });
    const k = c.w / 612;
    return [fr.x + c.x + px * k, fr.y + c.y + (792 - py) * k];
  }
  const top = () =>
    frame.evaluate(() => {
      document.getElementById('stage').scrollTop = 0;
    });

  /** Does `act`, waits for its edit to go in, and checks nothing moved */
  async function steady(label, act, { edits = 1 } = {}) {
    await sleep(300);
    const before = await seen();
    await reset();
    const n0 = await undoCount();
    await act();
    const went = await until(
      async () => (await undoCount()) >= n0 + edits,
      15000
    );
    await sleep(2200);
    const after = await seen();
    const ok =
      !!went &&
      Math.abs(after.viewer.zoom - before.viewer.zoom) < 1e-4 &&
      after.viewer.label === before.viewer.label &&
      after.sent.every((z) => Math.abs(z - before.viewer.zoom) < 1e-3) &&
      after.widths.length === 1 &&
      after.widths[0] === before.width;
    check(
      ok,
      label,
      `${went ? 'edit in' : 'NO EDIT'}; zoom ${before.viewer.label} -> ${after.viewer.label}; ` +
        `sent ${JSON.stringify(after.sent.map((z) => +z.toFixed(3)))}; ` +
        `page widths ${JSON.stringify(after.widths)} (was ${before.width})`
    );
  }

  const press = async (k, shift = false, times = 1) => {
    if (shift) await page.keyboard.down('Shift');
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(k);
      if (times > 1) await sleep(40);
    }
    if (shift) await page.keyboard.up('Shift');
  };

  const targets = {
    image: [306, 595],
    shape: [54 + 15 + 42 * 3, 444],
    paragraph: [150, 416],
  };

  for (const mode of MODES) {
    await page.evaluate((m) => {
      const v = window.__acro.viewer;
      v.setZoom(v.current, isNaN(Number(m)) ? m : Number(m));
    }, mode);
    await sleep(2500);
    for (const [what, [px, py]] of Object.entries(targets)) {
      await top();
      await sleep(300);
      const [x, y] = await at(px, py);
      await page.mouse.click(x, y);
      await sleep(600);
      // (a click in a paragraph puts the caret in it: Escape, and the
      // paragraph is what's selected)
      if (what === 'paragraph') {
        await page.keyboard.press('Escape');
        await sleep(500);
      }
      await steady(`[${mode}] ${what}: arrow`, () => press('ArrowRight'));
      await steady(`[${mode}] ${what}: Shift+arrow`, () =>
        press('ArrowDown', true)
      );
      await steady(`[${mode}] ${what}: quick presses`, () =>
        press('ArrowLeft', false, 6)
      );
    }
    // A drag, and a resize by a corner handle
    await top();
    await sleep(300);
    await steady(`[${mode}] image: drag`, async () => {
      const [x, y] = await at(306, 595);
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let j = 1; j <= 8; j++) {
        await page.mouse.move(x + j * 3, y + j * 2);
        await sleep(30);
      }
      await page.mouse.up();
    });
    await steady(`[${mode}] image: resize by a handle`, async () => {
      const [x, y] = await at(320, 600);
      await page.mouse.click(x, y);
      await sleep(500);
      const h = await frame.evaluate(() => {
        const hs = [
          ...document.querySelectorAll('#overlay .obj-handle'),
        ].filter((e) => !e.classList.contains('rot-handle'));
        const e = hs[hs.length - 1];
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      if (!h) throw new Error('no handle');
      const fr = await page.evaluate(() => {
        const r = document.querySelector('.ept-frame').getBoundingClientRect();
        return { x: r.left, y: r.top };
      });
      const hx = fr.x + h[0];
      const hy = fr.y + h[1];
      await page.mouse.move(hx, hy);
      await page.mouse.down();
      for (let j = 1; j <= 6; j++) {
        await page.mouse.move(hx - j * 3, hy - j * 3);
        await sleep(30);
      }
      await page.mouse.up();
    });
    // Undo and Redo (the document changes under the editor: it opens again)
    for (const [label, shift] of [
      ['Undo', false],
      ['Redo', true],
    ]) {
      await sleep(300);
      const before = await seen();
      const steps0 = await steps();
      await reset();
      await page.keyboard.down(mod);
      if (shift) await page.keyboard.down('Shift');
      await page.keyboard.press('z');
      if (shift) await page.keyboard.up('Shift');
      await page.keyboard.up(mod);
      await sleep(3500);
      await until(
        () =>
          page.evaluate(() => {
            const w = document.querySelector('.ept-wrap');
            return !!w && !w.classList.contains('is-loading');
          }),
        20000
      );
      await sleep(800);
      const after = await seen();
      const steps1 = await steps();
      // (it went back or forward a step: Undo leaves one more to redo,
      // Redo one more to undo; and no menu opened instead)
      const stepped = shift
        ? steps1.undo === steps0.undo + 1
        : steps1.redo === steps0.redo + 1;
      check(
        stepped && !steps1.menu,
        `[${mode}] ${label} takes a step`,
        `steps ${JSON.stringify(steps0)} -> ${JSON.stringify(steps1)}`
      );
      check(
        Math.abs(after.viewer.zoom - before.viewer.zoom) < 1e-4 &&
          after.width === before.width &&
          after.sent.every((z) => Math.abs(z - before.viewer.zoom) < 1e-3),
        `[${mode}] ${label}: the zoom stays`,
        `zoom ${before.viewer.label} -> ${after.viewer.label}; sent ${JSON.stringify(
          after.sent.map((z) => +z.toFixed(3))
        )}; width ${before.width} -> ${after.width}`
      );
    }
  }

  // Ctrl + wheel over the editor zooms it (and Paperwing's zoom)
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.setZoom(v.current, 1);
  });
  await sleep(2000);
  {
    const before = await seen();
    const [x, y] = await at(306, 300);
    await page.mouse.move(x, y);
    await page.keyboard.down(mod);
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel({ deltaY: -100 });
      await sleep(60);
    }
    await page.keyboard.up(mod);
    await sleep(2000);
    const after = await seen();
    const ratio = after.width / before.width;
    check(
      after.viewer.zoom > before.viewer.zoom * 1.1 &&
        Math.abs(ratio - after.viewer.zoom / before.viewer.zoom) < 0.03,
      'Ctrl + wheel over the editor zooms it in',
      `zoom ${before.viewer.label} -> ${after.viewer.label}; page ${before.width} -> ${after.width} px`
    );
  }
  // The zoom box: a percentage typed in
  {
    const before = await seen();
    await page.click('#right-rail .rr-zoom');
    await sleep(500);
    await until(
      () =>
        page.evaluate(
          () => !!document.querySelector('input[aria-label="Zoom percentage"]')
        ),
      3000
    );
    const typed = await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Zoom percentage"]');
      if (!i) return false;
      i.value = '80';
      i.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      return true;
    });
    await sleep(2000);
    const after = await seen();
    check(
      typed &&
        Math.abs(after.viewer.zoom - 0.8) < 0.005 &&
        Math.abs(after.width / before.width - 0.8 / before.viewer.zoom) < 0.03,
      'the zoom box zooms the editor',
      `${typed ? '' : 'no zoom box; '}zoom ${before.viewer.label} -> ${after.viewer.label}; page ${before.width} -> ${after.width} px`
    );
  }
  // And a fit, from the zoom box's menu
  {
    const before = await seen();
    await page.click('#right-rail .rr-zoom');
    await sleep(400);
    const picked = await page.evaluate(() => {
      const item = [
        ...document.querySelectorAll('button, [role^="menuitem"]'),
      ].find(
        (e) => e.getClientRects().length && e.textContent.trim() === 'Fit width'
      );
      item?.click();
      return !!item;
    });
    await sleep(2000);
    const after = await seen();
    check(
      picked &&
        after.width !== before.width &&
        Math.abs(after.viewer.zoom - before.viewer.zoom) > 0.01,
      'Fit width from the zoom box zooms the editor',
      `zoom ${before.viewer.label} -> ${after.viewer.label}; page ${before.width} -> ${after.width} px`
    );
  }
  check(
    !errors.length,
    'no errors on the page',
    errors.slice(0, 3).join(' | ')
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
  rmSync(root, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
