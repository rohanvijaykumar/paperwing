/**
 * Send to back and Bring to front in Edit text & images hold (issue #94):
 * on pages drawn by one content stream, an array of them in the page, an
 * array object the page refers to, many streams, an image added in the
 * editor, a shape, and moves one after another. For each: the move in the
 * editor, the edit going into the document, the document after leaving the
 * editor (its pixels in the viewer), Undo and Redo, the file saved (the
 * order of its drawing operators read with pdf-lib, its text with PDF.js)
 * and that file opened again (pass/fail).
 *   node bench/check-edit-arrange.mjs [scenario …]
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRef,
  decodePDFRawStream,
} = require('pdf-lib');
const { PNG } = require('pngjs');

const TMP = process.env.BENCH_TMP || tmpdir();
const root = join(TMP, 'edit-arrange');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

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

/* The pages: a red square (50..150), black HELLO at y 200, a blue image
   (40..260) over both, a 300 pt page; their operators in the streams given */
const W = 300;
const RECT = '1 0 0 rg 50 50 100 100 re f\n';
const TEXT = 'BT /F1 40 Tf 0 0 0 rg 50 200 Td (HELLO) Tj ET\n';
const IMG = 'q 220 0 0 220 40 40 cm /Im1 Do Q\n';

async function makePdf(name, streams, layout) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([W, W]);
  const ctx = doc.context;
  const font = ctx.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: 'Helvetica',
  });
  const px = new Uint8Array(4 * 4 * 3);
  for (let i = 0; i < 16; i++) px.set([0, 0, 255], i * 3);
  const img = ctx.flateStream(px, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: 4,
    Height: 4,
    ColorSpace: 'DeviceRGB',
    BitsPerComponent: 8,
  });
  page.node.set(
    PDFName.of('Resources'),
    ctx.obj({
      Font: { F1: ctx.register(font) },
      XObject: { Im1: ctx.register(img) },
    })
  );
  const refs = streams.map((s) => ctx.register(ctx.flateStream(s)));
  page.node.set(
    PDFName.of('Contents'),
    layout === 'single'
      ? refs[0]
      : layout === 'indirect'
        ? ctx.register(ctx.obj(refs))
        : ctx.obj(refs)
  );
  const file = join(root, `${name}.pdf`);
  writeFileSync(file, await doc.save({ useObjectStreams: false }));
  return file;
}

/** The page's content, read with pdf-lib: what's drawn in order (I image,
 *  P filled path, T text; repeats collapsed) and how many streams */
async function drawOrder(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  let c = doc.getPage(0).node.get(PDFName.of('Contents'));
  if (c instanceof PDFRef) c = doc.context.lookup(c);
  const list = c instanceof PDFArray ? c.asArray() : [c];
  const text = list
    .map((r) => {
      const s = r instanceof PDFRef ? doc.context.lookup(r) : r;
      return Buffer.from(decodePDFRawStream(s).decode()).toString('latin1');
    })
    .join('\n');
  let order = '';
  const push = (k) => {
    if (!order.endsWith(k)) order += k;
  };
  for (const t of text
    .replace(/\((?:\\.|[^\\)])*\)/g, ' () ')
    .replace(/ID\s[\s\S]*?\sEI\b/g, ' EI ')
    .split(/[\s[\]<>]+/)) {
    if (t === 'Do' || t === 'EI') push('I');
    else if (/^(f\*?|F|B\*?|b\*?)$/.test(t)) push('P');
    else if (t === 'BT') push('T');
  }
  return { order, streams: list.length, marked: /PWArrange/.test(text) };
}

async function pageText(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0,
  }).promise;
  const tc = await (await doc.getPage(1)).getTextContent();
  await doc.destroy();
  return tc.items
    .map((it) => it.str ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const colour = ([r, g, b]) =>
  r > 190 && g < 80 && b < 80
    ? 'red'
    : b > 190 && r < 80 && g < 80
      ? 'blue'
      : r < 70 && g < 70 && b < 70
        ? 'black'
        : r > 200 && g > 200 && b > 200
          ? 'white'
          : `${r},${g},${b}`;

/* ---- driving the app ---- */

async function openTool(page, name) {
  return page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(300);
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
  }, name);
}

/** The editor's frame, once it shows the page */
async function editor(page) {
  const ok = await until(
    () =>
      page.evaluate(() => {
        const w = document.querySelector('.ept-wrap');
        return !!w && !w.classList.contains('is-loading');
      }),
    60000
  );
  if (!ok) return null;
  const frame = page.frames().find((f) => f.url().includes('edit-pdf-text'));
  if (!frame) return null;
  const drawn = await until(() =>
    frame.evaluate(() => {
      const c = document.querySelector('#pageWrap canvas');
      return !!c && c.width > 50 && !document.getElementById('pageWrap').hidden;
    })
  );
  await sleep(800);
  return drawn ? frame : null;
}

/** The editor's canvas at PDF point (x, y) */
const editorAt = (frame, x, y) =>
  frame.evaluate(
    (x, y, W) => {
      const c = document.querySelector('#pageWrap canvas');
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const d = ctx.getImageData(
        Math.round((x / W) * c.width),
        Math.round(((W - y) / W) * c.height),
        1,
        1
      ).data;
      return [d[0], d[1], d[2]];
    },
    x,
    y,
    W
  );

/** A point of the page in the editor, in the window */
async function editorPoint(page, frame, x, y) {
  const fr = await page.evaluate(() => {
    const r = document.querySelector('.ept-frame').getBoundingClientRect();
    return { x: r.x, y: r.y };
  });
  const r = await frame.evaluate(() => {
    const b = document
      .querySelector('#pageWrap canvas')
      .getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  return { x: fr.x + r.x + (x / W) * r.w, y: fr.y + r.y + ((W - y) / W) * r.h };
}

/** The viewer's page at PDF points: the colours shown there */
async function viewerAt(page, points) {
  await sleep(600);
  const box = await page.evaluate(() => {
    const a = window.__acro;
    const el = a.pageBox(a.viewer.current, 0);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  if (!box) return null;
  const shot = PNG.sync.read(
    Buffer.from(
      await page.screenshot({
        clip: { x: box.x, y: box.y, width: box.w, height: box.h },
        captureBeyondViewport: false,
      })
    )
  );
  return points.map(([x, y]) => {
    const px = Math.round((x / W) * (shot.width - 1));
    const py = Math.round(((W - y) / W) * (shot.height - 1));
    const i = (py * shot.width + px) * 4;
    return colour([shot.data[i], shot.data[i + 1], shot.data[i + 2]]);
  });
}

const undoCount = (page) =>
  page.evaluate(
    () =>
      window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
  );

async function clickButton(page, label) {
  return page.evaluate((label) => {
    const b = [...document.querySelectorAll('.ept-selmenu button')].find(
      (b) =>
        (b.getAttribute('aria-label') || b.title) === label &&
        b.getClientRects().length
    );
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, label);
}

async function key(page, k, shift = false) {
  await page.keyboard.down(mod);
  if (shift) await page.keyboard.down('Shift');
  await page.keyboard.press(k);
  if (shift) await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
}

async function backToTools(page) {
  await page.evaluate(() =>
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click()
  );
  await until(
    async () =>
      !page.frames().some((f) => f.url().includes('edit-pdf-text')) ||
      (await page.evaluate(() => !document.querySelector('.ept-wrap'))),
    15000
  );
  await sleep(1200);
}

/* ---- the scenarios ---- */

/**
 * pick: the PDF point to click to select the object; ops: the moves, each
 * with what the square's middle (100,100) and HELLO's (60,215) show after
 * it; order: the saved drawing order after the last; addImage: an image
 * added in the editor first (selected as it's added)
 */
const scenarios = {
  single: {
    streams: [RECT + TEXT + IMG],
    layout: 'single',
    pick: [230, 120],
    ops: [['Send to back', 'red', 'black']],
    order: 'IPT',
  },
  inline: {
    streams: [RECT + TEXT, IMG],
    layout: 'inline',
    pick: [230, 120],
    ops: [['Send to back', 'red', 'black']],
    order: 'IPT',
  },
  indirect: {
    streams: [RECT + TEXT, IMG],
    layout: 'indirect',
    pick: [230, 120],
    ops: [['Send to back', 'red', 'black']],
    order: 'IPT',
  },
  many: {
    streams: [RECT, TEXT, 'q\n', IMG, 'Q\n', ' '],
    layout: 'indirect',
    pick: [230, 120],
    ops: [['Send to back', 'red', 'black']],
    order: 'IPT',
  },
  'added image': {
    streams: [RECT + TEXT],
    layout: 'single',
    addImage: true,
    pick: [230, 120],
    ops: [['Send to back', 'red', 'black']],
    order: 'IPT',
  },
  'bring to front': {
    streams: [IMG, RECT + TEXT],
    layout: 'indirect',
    pick: [230, 120],
    ops: [['Bring to front', 'blue', 'blue']],
    order: 'PTI',
  },
  shape: {
    streams: [IMG, RECT],
    layout: 'indirect',
    pick: [100, 100],
    ops: [['Send to back', 'blue', 'blue']],
    order: 'PI',
  },
  repeated: {
    streams: [RECT + TEXT, IMG],
    layout: 'indirect',
    pick: [230, 120],
    ops: [
      ['Send to back', 'red', 'black'],
      ['Bring to front', 'blue', 'blue'],
      ['Send to back', 'red', 'black'],
    ],
    order: 'IPT',
  },
};

const only = process.argv.slice(2);
for (const [name, sc] of Object.entries(scenarios)) {
  if (only.length && !only.includes(name)) continue;
  console.log(`\n-- ${name}`);
  const file = await makePdf(name.replace(/\s+/g, '-'), sc.streams, sc.layout);
  const saved = join(out, `${name.replace(/\s+/g, '-')}.pdf`);
  const textBefore = await pageText(readFileSync(file));
  let app = await launch({
    args: [file],
    env: { PAPERWING_TEST_SAVE_DIR: out },
  });
  let { page } = app;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  try {
    await until(
      () =>
        page.evaluate(
          () =>
            !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
              ?.total
        ),
      30000
    );
    await sleep(1500);
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setZoom(v.current, 'fit-page');
    });
    await sleep(1200);
    const first = await viewerAt(page, [
      [100, 100],
      [60, 215],
    ]);
    check(true, `${name}: opened`, `square ${first?.[0]}, HELLO ${first?.[1]}`);
    check(
      (await openTool(page, 'Edit text & images')) === 'ok',
      `${name}: the tool opened`
    );
    let frame = await editor(page);
    check(!!frame, `${name}: the editor shows the page`);
    if (!frame) continue;

    if (sc.addImage) {
      const n0 = await undoCount(page);
      await page.evaluate(async () => {
        const c = document.createElement('canvas');
        c.width = c.height = 240;
        const x = c.getContext('2d');
        x.fillStyle = '#0000ff';
        x.fillRect(0, 0, 240, 240);
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        const file = new File([blob], 'blue.png', { type: 'image/png' });
        document
          .querySelector('.ept-frame')
          .contentWindow.postMessage(
            { type: 'pw-edit:image', file, replace: false },
            '*'
          );
      });
      await until(async () => (await undoCount(page)) > n0, 15000);
      await sleep(600);
      check(
        colour(await editorAt(frame, 100, 100)) === 'blue',
        `${name}: the added image covers the square`
      );
    }
    {
      const p = await editorPoint(page, frame, ...sc.pick);
      await page.mouse.click(p.x, p.y);
      await sleep(700);
    }

    for (const [op, sq, hello] of sc.ops) {
      const n0 = await undoCount(page);
      check(await clickButton(page, op), `${name}: ${op} offered`);
      await sleep(900);
      const ed = [
        colour(await editorAt(frame, 100, 100)),
        colour(await editorAt(frame, 60, 215)),
      ];
      check(
        ed[0] === sq && ed[1] === hello,
        `${name}: ${op}, in the editor`,
        `square ${ed[0]}, HELLO ${ed[1]}`
      );
      const went = await until(async () => (await undoCount(page)) > n0, 15000);
      check(!!went, `${name}: ${op} went into the document`);
      await sleep(400);
    }
    const [lastOp, sq, hello] = sc.ops[sc.ops.length - 1];

    // Out of the editor: the document as it now is
    await backToTools(page);
    let v = await viewerAt(page, [
      [100, 100],
      [60, 215],
    ]);
    check(
      v?.[0] === sq && v?.[1] === hello,
      `${name}: after leaving the editor, as moved (${lastOp})`,
      `square ${v?.[0]}, HELLO ${v?.[1]}`
    );

    // Undo, then Redo
    await page.mouse.click(5, 300);
    await key(page, 'z');
    await sleep(1800);
    v = await viewerAt(page, [
      [100, 100],
      [60, 215],
    ]);
    const undone = sc.ops.length > 1 ? sc.ops[sc.ops.length - 2] : null;
    // (before the move: as opened, or with the added image over all)
    const want = undone
      ? [undone[1], undone[2]]
      : sc.addImage
        ? ['blue', 'blue']
        : first;
    check(
      v?.[0] === want?.[0] && v?.[1] === want?.[1],
      `${name}: Undo takes the last move back`,
      `square ${v?.[0]}, HELLO ${v?.[1]}; want ${want?.join(', ')}`
    );
    await key(page, 'z', true);
    await sleep(1800);
    v = await viewerAt(page, [
      [100, 100],
      [60, 215],
    ]);
    check(
      v?.[0] === sq && v?.[1] === hello,
      `${name}: Redo puts it back`,
      `square ${v?.[0]}, HELLO ${v?.[1]}`
    );

    // Saved: its content and text
    await key(page, 's', true);
    const bytes = await until(async () => {
      try {
        return readFileSync(saved);
      } catch {
        return null;
      }
    }, 15000);
    check(!!bytes, `${name}: saved`);
    if (bytes) {
      const d = await drawOrder(bytes);
      check(
        d.order === sc.order && !d.marked,
        `${name}: the saved file draws in order ${sc.order}`,
        `${d.order} in ${d.streams} stream(s)${d.marked ? ', a mark left in it' : ''}`
      );
      const t = await pageText(bytes);
      check(t === textBefore, `${name}: its text is as it was`, `"${t}"`);
    }
    check(
      !errors.length,
      `${name}: no errors on the page`,
      errors.slice(0, 3).join(' | ')
    );
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e?.stack ?? e}`);
  } finally {
    await app.close();
  }

  // The saved file, opened again: in the viewer and in the editor
  try {
    readFileSync(saved);
  } catch {
    continue;
  }
  app = await launch({ args: [saved] });
  page = app.page;
  try {
    await until(
      () =>
        page.evaluate(
          () =>
            !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
              ?.total
        ),
      30000
    );
    await sleep(1500);
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setZoom(v.current, 'fit-page');
    });
    await sleep(1200);
    const [, sq, hello] = sc.ops[sc.ops.length - 1];
    const v = await viewerAt(page, [
      [100, 100],
      [60, 215],
    ]);
    check(
      v?.[0] === sq && v?.[1] === hello,
      `${name}: opened again, as saved`,
      `square ${v?.[0]}, HELLO ${v?.[1]}`
    );
    await openTool(page, 'Edit text & images');
    const frame = await editor(page);
    const ed = frame
      ? [
          colour(await editorAt(frame, 100, 100)),
          colour(await editorAt(frame, 60, 215)),
        ]
      : [];
    check(
      ed[0] === sq && ed[1] === hello,
      `${name}: opened again, in the editor too`,
      `square ${ed[0]}, HELLO ${ed[1]}`
    );
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} (opened again): ${e?.stack ?? e}`);
  } finally {
    await app.close();
  }
}

rmSync(root, { recursive: true, force: true });
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
