/**
 * Duplicate, copy and paste in Edit text & images (#96): shapes from the
 * file (rectangle, ellipse, line, curve, dashed, rotated, transparent,
 * blended, even-odd, clipped), images (upright and rotated) and a text
 * block. Each is duplicated (Ctrl+D, and the selection menu's Duplicate);
 * Undo and Redo take one back and put it again; all of them are copied
 * at once (Ctrl+C) and pasted on page 2 and into another document (Ctrl+V,
 * twice there: the second a step off the first, pressed with the
 * workspace focused). Then both documents are saved, and another reader
 * (PyMuPDF, when Python has it) draws the pages: page 1 must look like the
 * original with a copy of everything a step off, page 2 like the original,
 * the other document like page 1 (pass/fail).
 *   node bench/check-copy-objects.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { editCommands, launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
} = require('../../node_modules/pdf-lib');
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'copy-objects');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const A = join(root, 'Shapes.pdf');
const B = join(root, 'Other.pdf');
const ORIGINAL = join(root, 'original.pdf');

let failed = 0;
let frame = null;
const check = (ok, what, detail = '') => {
  if (!ok) {
    failed++;
    // (the editor puts a script error in its title)
    try {
      void frame
        ?.evaluate(() => document.title)
        .then((t) => /ERROR|UNHANDLED/.test(t) && console.log(`     ${t}`))
        .catch(() => {});
    } catch {
      /* the editor is gone */
    }
  }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

/* The documents ------------------------------------------------------- */

// [name, operators, a point on it (PDF points) to click]. Laid out apart,
// so a copy a step off (right and down) never covers another's point
const TARGETS = [
  ['rectangle', '0.2 0.5 0.9 rg 0 0 0 RG 2 w 40 620 120 90 re B', [48, 702]],
  [
    'ellipse',
    '0.9 0.4 0.2 rg 320 665 m 320 689.9 288.7 710 250 710 c 211.3 710 180 689.9 180 665 c 180 640.1 211.3 620 250 620 c 288.7 620 320 640.1 320 665 c f',
    [250, 706],
  ],
  ['dashed', '[6 3] 0 d 1 0 0 RG 3 w 360 620 100 80 re S', [366, 696]],
  ['line', '0.1 0.6 0.2 RG 6 w 1 J 480 660 m 580 660 l S', [486, 661]],
  [
    'rotated',
    '0.866 0.5 -0.5 0.866 80 450 cm 0 0.5 0 rg 0 0 100 50 re f',
    [70, 520],
  ],
  ['transparent', '/GSa gs 0.8 0 0.8 rg 220 450 110 80 re f', [226, 524]],
  ['blended', '/GSm gs 1 0.85 0 rg 360 450 90 60 re f', [366, 504]],
  ['curve', '0 0 0 RG 1.5 w 470 460 m 500 560 540 400 580 500 c S', [476, 470]],
  ['clipped', '60 300 60 60 re W n 0 0 1 rg 40 280 100 100 re f', [66, 354]],
  ['image', '110 0 0 90 220 280 cm /Im1 Do', [226, 364]],
  ['rotated image', '0 90 -110 0 470 280 cm /Im1 Do', [366, 364]],
  [
    'even-odd',
    '0.3 0.3 0.3 rg 500 280 90 90 re 525 305 40 40 re f*',
    [506, 364],
  ],
];
const TEXT = ['text block', [64, 184]];

async function makeDocs() {
  const a = await PDFDocument.create();
  const p1 = a.addPage([612, 792]);
  a.addPage([612, 792]);
  const ctx = a.context;
  const ops =
    TARGETS.map(([, o]) => `q ${o} Q\n`).join('') +
    'BT /F1 14 Tf 60 180 Td (Copy me as a block.) Tj ET\n';
  const px = new Uint8Array(16 * 16 * 3);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 3;
      px[i] = x < 4 && y < 4 ? 255 : x * 16;
      px[i + 1] = y * 16;
      px[i + 2] = 140;
    }
  const img = PDFRawStream.of(
    ctx.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: 16,
      Height: 16,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
    }),
    deflateSync(px)
  );
  p1.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(ops)));
  p1.node.set(
    PDFName.of('Resources'),
    ctx.obj({
      Font: {
        F1: ctx.obj({
          Type: 'Font',
          Subtype: 'Type1',
          BaseFont: 'Helvetica',
          Encoding: 'WinAnsiEncoding',
        }),
      },
      XObject: { Im1: ctx.register(img) },
      ExtGState: {
        GSa: ctx.obj({ ca: PDFNumber.of(0.5), CA: PDFNumber.of(0.5) }),
        GSm: ctx.obj({ BM: 'Multiply' }),
      },
    })
  );
  const bytes = await a.save();
  writeFileSync(A, bytes);
  writeFileSync(ORIGINAL, bytes);
  const b = await PDFDocument.create();
  b.addPage([612, 792]);
  writeFileSync(B, await b.save());
}
await makeDocs();

/* The app ------------------------------------------------------------- */

const app = await launch({ args: [A] });
const { page } = app;
// (the same room on every screen: in a small window the selection's menu is
// over the next thing to click)
await page.setViewport({ width: 1600, height: 1100 });
const cdp = await page.target().createCDPSession();
const key = async (k, { shift = false, wait = 1200 } = {}) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: k,
      code: `Key${k.toUpperCase()}`,
      windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0),
      modifiers: (process.platform === 'darwin' ? 4 : 2) | (shift ? 8 : 0),
      ...(!shift && type === 'rawKeyDown' ? editCommands(k) : {}),
    });
  await sleep(wait);
};
await page.evaluate(() => {
  window.__toasts = [];
  new MutationObserver((ms) => {
    for (const m of ms)
      for (const n of m.addedNodes)
        if (n.classList?.contains('toast'))
          window.__toasts.push(n.textContent.trim());
  }).observe(document.body, { subtree: true, childList: true });
});
const toasts = () =>
  page.evaluate(() => window.__toasts.splice(0, window.__toasts.length));
const until = async (fn, timeout = 30000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(250);
  }
  return v;
};
await until(() =>
  page.evaluate(
    () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
  )
);
await app.openFile(B);
await sleep(2500);
const tabs = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim())
  );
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
check(
  (await tabs()).length >= 2,
  'both documents open',
  (await tabs()).join(' | ')
);

async function openEditor() {
  const ok = await page.evaluate(async () => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(400);
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return false;
    inp.value = 'Edit text & images';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === 'Edit text & images');
    t?.click();
    return !!t;
  });
  const before = new Set(page.frames());
  await until(async () => {
    const wrap = await page.evaluate(() => {
      const w = [...document.querySelectorAll('.ept-wrap')].find(
        (x) => x.getClientRects().length
      );
      return w && !w.classList.contains('is-loading');
    });
    return wrap;
  }, 60000);
  await sleep(1500);
  await pickFrame();
  void before;
  return ok && !!frame;
}

/** The editor's frame in the tab shown */
async function pickFrame() {
  // the visible editor's frame
  await until(() =>
    page.evaluate(() =>
      [...document.querySelectorAll('.ept-wrap')].some(
        (w) => w.getClientRects().length && !w.classList.contains('is-loading')
      )
    )
  );
  const src = await page.evaluate(() => {
    const f = [...document.querySelectorAll('.ept-frame')].find(
      (x) => x.getClientRects().length
    );
    f.dataset.benchFrame = String(Date.now());
    return f.dataset.benchFrame;
  });
  for (const f of page.frames()) {
    if (!/edit-pdf-text/.test(f.url())) continue;
    const el = await f.frameElement();
    const mark = el && (await el.evaluate((n) => n.dataset.benchFrame));
    if (mark === src) frame = f;
  }
}

/** The screen point of a PDF point on the editor's page */
async function pt(x, y) {
  const fr = await page.evaluate(() => {
    const f = [...document.querySelectorAll('.ept-frame')].find(
      (x) => x.getClientRects().length
    );
    const r = f.getBoundingClientRect();
    return { left: r.left, top: r.top };
  });
  const inner = await frame.evaluate(
    (x, y) => {
      const c = document.getElementById('page');
      let r = c.getBoundingClientRect();
      const st = document.getElementById('stage');
      const H = r.height / (r.width / 612);
      st.scrollTop += r.top + ((H - y) / H) * r.height - innerHeight / 2;
      st.scrollLeft += r.left + (x / 612) * r.width - innerWidth / 2;
      r = c.getBoundingClientRect();
      return {
        x: r.left + (x / 612) * r.width,
        y: r.top + ((H - y) / H) * r.height,
      };
    },
    x,
    y
  );
  return { x: fr.left + inner.x, y: fr.top + inner.y };
}
const click = async ([x, y], shift = false) => {
  const p = await pt(x, y);
  const over = await page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y);
    return e?.closest('.ept-frame') ? '' : (e?.outerHTML.slice(0, 80) ?? '?');
  }, p);
  if (over) check(false, `nothing is over the page at ${x},${y}`, over);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up('Shift');
  await sleep(700);
};
const info = () =>
  frame.evaluate(() =>
    (document.getElementById('info')?.textContent ?? '').trim()
  );
const menu = () =>
  page.evaluate(() => {
    const m = document.querySelector('.ept-selmenu');
    return m && !m.hidden
      ? [...m.querySelectorAll('button')].map((b) =>
          b.getAttribute('aria-label')
        )
      : [];
  });
const undoList = () =>
  page.evaluate(
    () => window.__acro.undoState(window.__acro.viewer.current)?.undo ?? []
  );
const editorDirty = () =>
  page.evaluate(() => {
    const w = [...document.querySelectorAll('.tab')].find((t) =>
      t.classList.contains('is-active')
    );
    return w?.className ?? '';
  });
void editorDirty;

/* Copy everything, paste on page 2 and in the other document ---------- */

await toTab('Shapes');
check(await openEditor(), 'Edit text & images opened (Shapes.pdf)');
await toasts();
const all = [...TARGETS.map(([n, , p]) => [n, p]), TEXT];
const blank = [560, 120];

let first = true;
for (const [, at] of all) {
  await click(at, !first);
  first = false;
}
check(/\d+ selected/.test(await info()), 'everything selected', await info());
await key('c');
const copied = await toasts();
check(
  copied.some((t) => /^Copied as a picture/.test(t)),
  'Ctrl+C copies the selection (the clipped shape as a picture)',
  copied.join(' / ')
);
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 2)
);
await sleep(2500);
const pageLabel = () =>
  frame.evaluate(() => document.getElementById('pageLabel')?.textContent);
check(
  /^2 \//.test(await pageLabel()),
  'the editor on page 2',
  await pageLabel()
);
await click(blank);
let steps = (await undoList()).length;
await key('v', { wait: 2500 });
await until(async () => (await undoList()).length > steps, 8000);
check(
  (await undoList()).length === steps + 1,
  'pasted on page 2, one Undo step',
  `${(await toasts()).join(' / ')}; ${await info()}`
);

await toTab('Other');
check(await openEditor(), 'Edit text & images opened (Other.pdf)');
await click(blank);
steps = (await undoList()).length;
await key('v', { wait: 2500 });
await until(async () => (await undoList()).length > steps, 8000);
check(
  (await undoList()).length === steps + 1,
  'pasted into the other document',
  `${(await toasts()).join(' / ')}; ${await info()}`
);
// again, with the workspace focused: a step off the first
await page.evaluate(() => {
  document.activeElement?.blur?.();
  document.querySelector('#left-panel')?.focus?.();
});
await page.mouse.click(5, 300);
await sleep(300);
steps = (await undoList()).length;
await key('v', { wait: 2500 });
await until(async () => (await undoList()).length > steps, 8000);
check(
  (await undoList()).length === steps + 1,
  'pasted again (workspace focused), a step off',
  (await toasts()).join(' / ')
);
await click(blank);
await key('s', { wait: 4000 });
check(
  (await toasts()).some((t) => /^Saved Other/.test(t)),
  'Other.pdf saved'
);

/* Duplicate each on page 1 (Ctrl+D; the ellipse with the menu's button) */

await toTab('Shapes');
// one editor at a time: it opens again on this document
check(await openEditor(), 'Edit text & images opened again (Shapes.pdf)');
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
);
await sleep(2500);
check(
  /^1 \//.test(await pageLabel()),
  'the editor on page 1',
  await pageLabel()
);
for (const [name, at] of all) {
  await click(at);
  const what = await info();
  const items = await menu();
  check(
    items.includes('Duplicate'),
    `${name}: selected, Duplicate offered`,
    `${what || 'text block'} | ${items.join(', ')}`
  );
  const steps = (await undoList()).length;
  if (name === 'ellipse') {
    // the selection menu's button
    await page.evaluate(() =>
      document
        .querySelector('.ept-selmenu:not([hidden]) [aria-label="Duplicate"]')
        ?.click()
    );
    await sleep(1200);
  } else await key('d');
  const said = await toasts();
  await until(async () => (await undoList()).length > steps, 8000);
  check(
    (await undoList()).length === steps + 1,
    `${name}: duplicated, one Undo step`,
    `${said.join(' / ') || 'no toast'}; now ${(await info()) || 'text block'}`
  );
  check(
    !said.some((t) => /Couldn|can't|Only/i.test(t)),
    `${name}: no refusal`,
    said.join(' / ')
  );
}

// Undo takes the last one back; Redo puts it again
await click(blank);
await key('z', { wait: 4000 });
const afterUndo = await undoList();
await key('y', { wait: 4000 });
const afterRedo = await undoList();
check(
  afterRedo.length === afterUndo.length + 1,
  'Undo and Redo of a duplicate',
  `${afterUndo.length} -> ${afterRedo.length}`
);

await key('s', { wait: 4000 });
check(
  (await toasts()).some((t) => /^Saved Shapes/.test(t)),
  'Shapes.pdf saved'
);
await app.close();

/* Another reader draws them --------------------------------------------- */

const PY = String.raw`
import sys, json
import pymupdf as fitz
orig, a, b = sys.argv[1:4]
src = fitz.open(orig)
def composite():
    out = fitz.open()
    p = out.new_page(width=612, height=792)
    r = p.rect
    p.show_pdf_page(r, src, 0)
    # a step right and down (12 pt)
    p.show_pdf_page(r + (12, 12, 12, 12), src, 0, clip=None)
    return out
def pix(doc, i):
    pm = doc[i].get_pixmap(dpi=144, alpha=False)
    return pm.samples, pm.width, pm.height
def diff(x, y):
    sx, w, h = x; sy, w2, h2 = y
    if (w, h) != (w2, h2): return 1.0
    n = 0; ink = 0
    for i in range(0, len(sx), 3):
        a = sx[i:i+3]; c = sy[i:i+3]
        if min(a) < 245 or min(c) < 245: ink += 1
        if max(abs(a[0]-c[0]), abs(a[1]-c[1]), abs(a[2]-c[2])) > 64: n += 1
    return n / max(ink, 1)
da, db = fitz.open(a), fitz.open(b)
comp = composite()
res = {
  'page1': diff(pix(da, 0), pix(comp, 0)),
  'page2': diff(pix(da, 1), pix(src, 0)),
  'other': diff(pix(db, 0), pix(comp, 0)),
  'paths1': len(da[0].get_drawings()), 'paths0': len(src[0].get_drawings()),
  'paths2': len(da[1].get_drawings()), 'pathsB': len(db[0].get_drawings()),
  'text1': da[0].get_text().count('Copy me'), 'text2': da[1].get_text().count('Copy me'),
  'textB': db[0].get_text().count('Copy me'),
}
print(json.dumps(res))
`;
const py = spawnSync(
  process.platform === 'win32' ? 'python' : 'python3',
  ['-c', PY, ORIGINAL, A, B],
  { encoding: 'utf8' }
);
if (py.status !== 0 && /No module named/.test(py.stderr)) {
  console.log('(PyMuPDF not installed: the drawing checks are skipped)');
} else if (py.status !== 0) {
  check(false, 'PyMuPDF read the saved documents', py.stderr.slice(-400));
} else {
  const r = JSON.parse(py.stdout);
  console.log('  ', JSON.stringify(r));
  check(
    r.page1 < 0.02,
    'page 1: the original and a copy of everything a step off',
    `${(r.page1 * 100).toFixed(2)}% differs`
  );
  check(
    r.page2 < 0.02,
    'page 2: a copy of everything where it was',
    `${(r.page2 * 100).toFixed(2)}% differs`
  );
  check(
    r.other < 0.02,
    'other document: two copies, a step apart',
    `${(r.other * 100).toFixed(2)}% differs`
  );
  check(
    r.text1 === 2 && r.text2 === 1 && r.textB === 2,
    'the text block copied as text',
    `${r.text1}, ${r.text2}, ${r.textB}`
  );
  check(
    r.paths1 >= 2 * (r.paths0 - 1) && r.paths2 >= r.paths0 - 1,
    'shapes copied as shapes',
    `${r.paths0} -> ${r.paths1}, ${r.paths2}, ${r.pathsB}`
  );
}
void readFileSync;

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
