/**
 * Copy, paste and duplicate comments, shapes, stamps and drawings in the
 * viewer (#96). The document has markups as other PDF apps write them
 * (foreign-markups.mjs, page 1: ink, squares, circle, lines, polylines,
 * polygons, text boxes, a stamp, notes) and ones made here (a square, an
 * ellipse, ink, a text box, a picture stamp). Each one is duplicated (Ctrl+D,
 * or Duplicate in its menu): one Undo step, a step off, the same look;
 * Undo and Redo take one back and put it again. A highlight keeps Ctrl+C as
 * copying its text, and offers no Duplicate. Then all of them are copied at
 * once (Ctrl+C) and pasted on another page and into another document
 * (Ctrl+V, twice there: the second a step off, pressed with the workspace
 * focused), and one onto a turned page. Both documents are saved, and
 * another reader (PyMuPDF, when Python has it) checks what's in the files:
 * each copy where it should be, its kind, colours, width, text and
 * appearance, and that it looks like what it was copied from.
 *   node bench/check-copy-comments.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { editCommands, launch, sleep } from './harness.mjs';
import { makeForeignMarkups } from './foreign-markups.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFNumber,
} = require('../../node_modules/pdf-lib');
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'copy-comments');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const A = join(root, 'Markups.pdf');
const B = join(root, 'Blank.pdf');
const STEP = 12;
const COPYABLE = [1, 3, 4, 5, 6, 7, 8, 13, 15];

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

/* The documents ------------------------------------------------------- */

const made = await makeForeignMarkups();
writeFileSync(A, made.bytes ?? made.pdf ?? made);
{
  // Another document: a page the size of the first one's, and a turned one
  const b = await PDFDocument.create();
  b.addPage([1328, 924]);
  const p2 = b.addPage([792, 612]);
  p2.node.set(PDFName.of('Rotate'), PDFNumber.of(90));
  writeFileSync(B, await b.save());
}

/* The app ------------------------------------------------------------- */

const app = await launch({ args: [A, B] });
const { page } = app;
const cdp = await page.target().createCDPSession();
const mac = process.platform === 'darwin';
const key = async (k, { shift = false, mod = true, wait = 1200 } = {}) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: k,
      code: k.length === 1 ? `Key${k.toUpperCase()}` : k,
      windowsVirtualKeyCode:
        k === 'Escape' ? 27 : k.toUpperCase().charCodeAt(0),
      modifiers: (mod ? (mac ? 4 : 2) : 0) | (shift ? 8 : 0),
      ...(mod && !shift && type === 'rawKeyDown' ? editCommands(k) : {}),
    });
  await sleep(wait);
};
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
await sleep(2500);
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
const toTab = async (name) => {
  await page.evaluate(
    (name) =>
      [...document.querySelectorAll('.tab')]
        .find((t) => t.textContent.includes(name))
        ?.click(),
    name
  );
  await until(() =>
    page.evaluate(
      (name) =>
        [...document.querySelectorAll('.tab.is-active')].some((t) =>
          t.textContent.includes(name)
        ),
      name
    )
  );
  await sleep(1500);
};
const goPage = async (n) => {
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    n
  );
  await sleep(1500);
};
/** The annotations on a page of the tab shown (plain objects) */
const annots = (pageIndex) =>
  page.evaluate((pageIndex) => {
    const v = window.__acro.viewer;
    const st = v
      .cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .getState();
    return (st.pages?.[pageIndex] ?? []).map((uid) =>
      JSON.parse(JSON.stringify(st.byUid[uid].object))
    );
  }, pageIndex);
const selected = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    return v
      .cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .getSelectedAnnotations()
      .map((t) => t.object.id);
  });
const select = (pageIndex, ids) =>
  page.evaluate(
    async (pageIndex, ids) => {
      const v = window.__acro.viewer;
      const d = v.cap('annotation').forDocument(v.docIds.get(v.current));
      d.deselectAnnotation();
      d.selectAnnotation(pageIndex, ids[0]);
      for (const id of ids.slice(1)) d.addToSelection(pageIndex, id);
      await new Promise((r) => setTimeout(r, 700));
    },
    pageIndex,
    ids
  );
const undoList = () =>
  page.evaluate(
    () => window.__acro.undoState(window.__acro.viewer.current)?.undo ?? []
  );
/** The menu over the selection: its buttons shown */
const menuButtons = () =>
  page.evaluate(() => {
    const root = document.querySelector('embedpdf-container')?.shadowRoot;
    return [...(root?.querySelectorAll('button') ?? [])]
      .filter((b) => b.getClientRects().length)
      .map((b) => b.getAttribute('aria-label') || b.title || '')
      .filter(Boolean);
  });
const clickDuplicate = () =>
  page.evaluate(() => {
    const root = document.querySelector('embedpdf-container')?.shadowRoot;
    const b = [...(root?.querySelectorAll('button') ?? [])].find(
      (b) =>
        b.getClientRects().length &&
        (b.getAttribute('aria-label') || b.title) === 'Duplicate'
    );
    b?.click();
    return !!b;
  });
const dialogOpen = () =>
  page.evaluate(() => !!document.querySelector('.dlg-backdrop, dialog[open]'));
const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
// (a measurement's box is worked out again too: its points must move)
const shifted = (a, b, d) =>
  measured(a)
    ? pointsShifted(a, b, d)
    : near(b.rect.origin.x, a.rect.origin.x + d) &&
      near(b.rect.origin.y, a.rect.origin.y + d) &&
      near(b.rect.size.width, a.rect.size.width) &&
      near(b.rect.size.height, a.rect.size.height);
/** The points it's drawn through, a step off */
const pointsShifted = (a, b, d) => {
  const pts = (o) => [
    ...(o.vertices ?? []),
    ...(o.inkList ?? []).flatMap((s) => s.points),
    ...(o.linePoints ? [o.linePoints.start, o.linePoints.end] : []),
  ];
  const p = pts(a);
  const q = pts(b);
  return (
    p.length === q.length &&
    p.every((pt, i) => near(q[i].x, pt.x + d) && near(q[i].y, pt.y + d))
  );
};
const SAME = [
  'type',
  'contents',
  'strokeColor',
  'color',
  'strokeWidth',
  'strokeStyle',
  'opacity',
  'fontSize',
  'fontColor',
  'lineEndings',
  'cloudyBorderIntensity',
  'intent',
];
// (a measurement's value is worked out again for the copy, from its scale)
const measured = (a) => /Dimension/.test(a.intent ?? '');
const sameLook = (a, b) =>
  SAME.filter(
    (k) =>
      !(k === 'contents' && measured(a)) &&
      JSON.stringify(a[k]) !== JSON.stringify(b[k])
  );

check(
  (await page.evaluate(() => document.querySelectorAll('.tab').length)) >= 2,
  'both documents open'
);

/* Markups made here ---------------------------------------------------- */

await toTab('Markups');
await goPage(1);
const ours = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const tab = v.current;
  const cap = v.cap('annotation');
  const d = cap.forDocument(v.docIds.get(tab));
  const tool = (type) =>
    cap.getTools().find((t) => t.defaults?.type === type)?.defaults ?? {};
  const rect = (x, y, w, h) => ({
    origin: { x, y },
    size: { width: w, height: h },
  });
  const made = [];
  const add = (a) => {
    const id = crypto.randomUUID();
    d.createAnnotation(0, {
      flags: ['print'],
      ...tool(a.type),
      ...a,
      id,
      pageIndex: 0,
      created: new Date(),
    });
    made.push(id);
  };
  add({
    type: 5,
    rect: rect(1010, 760, 100, 60),
    strokeColor: '#D7193A',
    color: 'transparent',
    strokeWidth: 3,
    opacity: 1,
  });
  add({
    type: 6,
    rect: rect(1100, 120, 70, 50),
    strokeColor: '#2050D0',
    color: '#FFE08A',
    strokeWidth: 2,
    opacity: 0.6,
  });
  add({
    type: 15,
    rect: rect(440, 840, 140, 40),
    strokeColor: '#118833',
    color: '#118833',
    strokeWidth: 4,
    opacity: 1,
    inkList: [
      {
        points: [
          { x: 444, y: 876 },
          { x: 480, y: 844 },
          { x: 520, y: 874 },
          { x: 576, y: 846 },
        ],
      },
    ],
  });
  add({
    type: 3,
    rect: rect(620, 850, 200, 36),
    contents: 'Made here',
    fontSize: 16,
    fontColor: '#1A1A1A',
    opacity: 1,
  });
  // A picture stamp, as Add stamps makes them
  const w = 120;
  const h = 60;
  const px = new ImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      px.data[i] = (x * 2) & 255;
      px.data[i + 1] = y * 4;
      px.data[i + 2] = x < 20 && y < 20 ? 255 : 90;
      px.data[i + 3] = 255;
    }
  const before = new Set(
    d.getState().pages[0].map((uid) => d.getState().byUid[uid].object.id)
  );
  await v.addStamp(tab, 0, px, { x: 860, y: 830, width: 120, height: 60 });
  const st = d.getState();
  const stamp = st.pages[0]
    .map((uid) => st.byUid[uid].object)
    .find((o) => o.type === 13 && !before.has(o.id));
  if (stamp) made.push(stamp.id);
  await new Promise((r) => setTimeout(r, 1500));
  return made;
});
check(ours.length === 5, 'markups made here', `${ours.length} of 5`);

const start = await annots(0);
let targets = start.filter((a) => COPYABLE.includes(a.type) && !a.inReplyToId);
const ourSet = new Set(ours);
console.log(
  `   ${targets.length} to copy:`,
  targets.map((a) => `${a.type}${ourSet.has(a.id) ? '*' : ''}`).join(' ')
);

/* Duplicate each on its page ------------------------------------------- */

const hidden = new Set();
for (const [i, t] of targets.entries()) {
  const name = `${t.type}${ourSet.has(t.id) ? ' (made here)' : ''} "${(t.contents ?? '').slice(0, 18)}"`;
  await select(0, [t.id]);
  const buttons = await menuButtons();
  // (hidden ones, and ones in a layer that's off, can't be picked)
  if (!buttons.some((b) => /^Delete/.test(b))) {
    console.log(`   ${name}: not shown, left out`);
    hidden.add(t.id);
    continue;
  }
  check(
    buttons.includes('Duplicate'),
    `${name}: Duplicate offered`,
    buttons.slice(-6).join(', ')
  );
  const was = new Set((await annots(0)).map((a) => a.id));
  const steps = (await undoList()).length;
  await toasts();
  if (i % 3 === 2) check(await clickDuplicate(), `${name}: Duplicate clicked`);
  else await key('d');
  await until(
    async () =>
      (await annots(0)).length > was.size && (await undoList()).length > steps,
    8000
  );
  await sleep(300);
  const now = await annots(0);
  const added = now.filter((a) => !was.has(a.id));
  const copy = added[0];
  const said = await toasts();
  check(
    added.length === 1 &&
      (await undoList()).length === steps + 1 &&
      !(await dialogOpen()),
    `${name}: duplicated, one Undo step`,
    `${added.length} added; ${said.join(' / ') || 'no toast'}`
  );
  if (!copy) continue;
  const sel = await selected();
  const diff = sameLook(t, copy);
  check(
    shifted(t, copy, STEP) &&
      pointsShifted(t, copy, STEP) &&
      !diff.length &&
      sel.length === 1 &&
      sel[0] === copy.id,
    `${name}: a step off, alike, selected`,
    diff.length
      ? `differs in ${diff.map((k) => `${k} ${JSON.stringify(t[k])} -> ${JSON.stringify(copy[k])}`).join(', ')}`
      : `${JSON.stringify(t.rect)} -> ${JSON.stringify(copy.rect)}; ${pointsShifted(t, copy, STEP)}; ${sel.length}`
  );
}
targets = targets.filter((t) => !hidden.has(t.id));

// A highlight: Ctrl+C copies its text (#38); no Duplicate
const hl = start.find((a) => a.type === 9);
await select(0, [hl.id]);
check(
  !(await menuButtons()).includes('Duplicate'),
  'a highlight offers no Duplicate'
);
await toasts();
await key('c');
check(
  !(await toasts()).includes('Copied'),
  'Ctrl+C on a highlight is left to copying its text'
);
// A highlight and a shape: the shape is copied, and it says the rest isn't
await select(0, [hl.id, ours[0]]);
await toasts();
await key('c', { wait: 1500 });
const mixed = await toasts();
check(
  mixed.includes('Copied') &&
    mixed.includes("Some of the selection can't be copied."),
  'a highlight and a shape: the shape copied, the rest said',
  mixed.join(' / ')
);
// Nothing selected: Ctrl+D is Document properties, as before
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.cap('annotation').forDocument(v.docIds.get(v.current)).deselectAnnotation();
});
await sleep(400);
await key('d');
check(
  await dialogOpen(),
  'with nothing selected Ctrl+D is Document properties'
);
await key('Escape', { mod: false, wait: 600 });

// Undo takes the last duplicate back; Redo puts it again
const n0 = (await annots(0)).length;
await key('z', { wait: 2000 });
const n1 = (await annots(0)).length;
await key('z', { shift: true, wait: 2000 });
const n2 = (await annots(0)).length;
check(
  n1 === n0 - 1 && n2 === n0,
  'Undo and Redo of a duplicate',
  `${n0} -> ${n1} -> ${n2}`
);

/* Copy all, paste elsewhere --------------------------------------------- */

await select(
  0,
  targets.map((t) => t.id)
);
check(
  (await selected()).length === targets.length,
  'all of them selected',
  `${(await selected()).length}`
);
await toasts();
await key('c', { wait: 2500 });
check((await toasts()).includes('Copied'), 'Ctrl+C copies them');

// Page 3 of the same document: where they were
await goPage(3);
const p3 = (await annots(2)).length;
let steps = (await undoList()).length;
await key('v', { wait: 3000 });
await until(
  async () =>
    (await annots(2)).length >= p3 + targets.length &&
    (await undoList()).length > steps,
  10000
);
const onP3 = (await annots(2)).slice(p3);
check(
  onP3.length === targets.length && (await undoList()).length === steps + 1,
  'pasted on page 3, one Undo step',
  `${onP3.length} of ${targets.length}`
);
const placedAt = (list, d) =>
  targets.filter((t) => {
    const c = list.find(
      (a) =>
        a.type === t.type &&
        (measured(t) || a.contents === t.contents) &&
        shifted(t, a, d)
    );
    const bad = !c || sameLook(t, c).length || !pointsShifted(t, c, d);
    if (bad) {
      const any = list.find(
        (a) => a.type === t.type && a.subject === t.subject
      );
      console.log(
        `   ${t.type}: ${JSON.stringify(t.rect)} ${t.contents} ->`,
        c ? sameLook(t, c) : `${JSON.stringify(any?.rect)} ${any?.contents}`
      );
    }
    return bad;
  });
let off = placedAt(onP3, 0);
check(
  !off.length,
  'page 3: each where it was on page 1, alike',
  off.map((t) => t.type).join(' ')
);
check(
  (await selected()).length === targets.length,
  'what was pasted is selected'
);

// Another document, twice: the second a step off
await toTab('Blank');
await goPage(1);
steps = (await undoList()).length;
await key('v', { wait: 3000 });
await until(
  async () =>
    (await annots(0)).length >= targets.length &&
    (await undoList()).length > steps,
  10000
);
let inB = await annots(0);
check(
  inB.length === targets.length && (await undoList()).length === steps + 1,
  'pasted into the other document, one Undo step',
  `${inB.length}`
);
off = placedAt(inB, 0);
check(
  !off.length,
  'there: each where it was, alike',
  off.map((t) => t.type).join(' ')
);
await page.mouse.click(5, 300);
await sleep(300);
steps = (await undoList()).length;
await key('v', { wait: 3000 });
await until(
  async () =>
    (await annots(0)).length >= 2 * targets.length &&
    (await undoList()).length > steps,
  10000
);
inB = await annots(0);
off = placedAt(inB.slice(targets.length), STEP);
check(
  inB.length === 2 * targets.length && !off.length,
  'pasted again (workspace focused), a step off',
  `${inB.length}; ${off.map((t) => t.type).join(' ')}`
);
// Undo takes the whole paste back, Redo puts it again
await key('z', { wait: 2000 });
const u = (await annots(0)).length;
await key('z', { shift: true, wait: 2000 });
check(
  u === targets.length && (await annots(0)).length === 2 * targets.length,
  'Undo and Redo of a paste',
  `${2 * targets.length} -> ${u} -> ${(await annots(0)).length}`
);

// One shape onto a turned page (it stays on the page)
await toTab('Markups');
const square = targets.find((t) => t.type === 5 && ourSet.has(t.id));
await select(0, [square.id]);
await key('c', { wait: 1500 });
await toTab('Blank');
await goPage(2);
await key('v', { wait: 2500 });
const turned = await annots(1);
check(
  turned.length === 1 &&
    turned[0].type === 5 &&
    turned[0].rect.origin.x >= 0 &&
    turned[0].rect.origin.y >= 0 &&
    turned[0].rect.origin.x + turned[0].rect.size.width <= 792.5 &&
    turned[0].rect.origin.y + turned[0].rect.size.height <= 612.5,
  'pasted on a turned page, kept on it',
  JSON.stringify(turned[0]?.rect)
);

/* Save both ------------------------------------------------------------ */

await toasts();
await key('s', { wait: 4000 });
check(
  (await toasts()).some((t) => /^Saved Blank/.test(t)),
  'Blank.pdf saved'
);
await toTab('Markups');
await key('s', { wait: 5000 });
check(
  (await toasts()).some((t) => /^Saved Markups/.test(t)),
  'Markups.pdf saved'
);
await app.close();

/* Another reader -------------------------------------------------------- */

const expected = targets.map((t) => ({
  type: t.type,
  ours: ourSet.has(t.id),
  rect: [
    t.rect.origin.x,
    t.rect.origin.y,
    t.rect.origin.x + t.rect.size.width,
    t.rect.origin.y + t.rect.size.height,
  ],
  contents: measured(t) ? null : (t.contents ?? ''),
}));
const PY = String.raw`
import sys, json
import pymupdf as fitz
a_path, b_path, step = sys.argv[1], sys.argv[2], float(sys.argv[3])
want = json.load(sys.stdin)
NAMES = {1:'Text',3:'FreeText',4:'Line',5:'Square',6:'Circle',7:'Polygon',8:'PolyLine',13:'Stamp',15:'Ink'}
def alone(an):
    pm = an.get_pixmap(dpi=144, alpha=False)
    return pm.samples, pm.width, pm.height, pm.n
def diff(x, y):
    sx, w, h, nx = x; sy, w2, h2, ny = y
    if abs(w - w2) > 1 or abs(h - h2) > 1: return 1.0
    w, h = min(w, w2), min(h, h2)
    n = ink = 0
    for j in range(h):
        for i in range(w):
            k1 = (j * x[1] + i) * nx; k2 = (j * y[1] + i) * ny
            a = sx[k1:k1+3]; c = sy[k2:k2+3]
            if min(a) < 245 or min(c) < 245: ink += 1
            if max(abs(a[0]-c[0]), abs(a[1]-c[1]), abs(a[2]-c[2])) > 64: n += 1
    return n / max(ink, 1)
def cols(x, y):
    # (as the viewer holds them: 8 bits a channel)
    return all(len(x[k]) == len(y[k]) and all(abs(p - q) < 0.006 for p, q in zip(x[k], y[k])) for k in ('stroke', 'fill'))
def width(an):
    # (no width given is 1)
    w = an.border.get('width')
    return 1 if w is None or w < 0 else w
def find(page, w, d, not_xref=0):
    # the one of its kind (and text) nearest where it should be: the viewer
    # works some boxes out again (a drawing's, a measurement's)
    r = fitz.Rect(w['rect']) + (d, d, d, d)
    e = (r.tl + r.br) / 2
    best, far = None, 30 if w['contents'] is None else 8
    for an in page.annots():
        if an.type[1] != NAMES[w['type']] or an.xref == not_xref: continue
        if w['contents'] is not None and (an.info.get('content') or '') != w['contents']: continue
        c = (an.rect.tl + an.rect.br) / 2
        dist = max(abs(c.x - e.x), abs(c.y - e.y))
        if dist < far:
            best, far = an, dist
    return best
def orig(page, w):
    return find(page, w, 0)
out = []
A, B = fitz.open(a_path), fitz.open(b_path)
# (pages held: an annotation of a page let go of crashes the reader)
A0, A2, B0, B1 = A[0], A[2], B[0], B[1]
for w in want:
    o = orig(A0, w)
    row = {'type': w['type'], 'ours': w['ours']}
    for name, doc, pg, d in (('dup', A, A0, step), ('p3', A, A2, 0), ('b1', B, B0, 0), ('b2', B, B0, step)):
        # (the original is on the duplicate's page: not it)
        c = find(pg, w, d, o.xref if o and pg is A0 else -1)
        if not c or not o:
            row[name] = None
            continue
        has_ap = doc.xref_get_key(c.xref, 'AP')[0] != 'null'
        # (a stamp is its picture)
        same = w['type'] == 13 or (cols(c.colors, o.colors) and width(c) == width(o))
        row[name] = {'ap': has_ap, 'same': same,
            'look': round(diff(alone(o), alone(c)), 4)}
    out.append(row)
turned = [ (an.type[1], list(an.rect)) for an in B1.annots() ]
print(json.dumps({'rows': out, 'turned': turned, 'b1': len(list(B0.annots())), 'p3': len(list(A2.annots())), 'p1': len(list(A0.annots()))}))
`;
const py = spawnSync(
  process.platform === 'win32' ? 'python' : 'python3',
  ['-c', PY, A, B, String(STEP)],
  { encoding: 'utf8', input: JSON.stringify(expected) }
);
if (py.status !== 0 && /No module named/.test(py.stderr)) {
  console.log('(PyMuPDF not installed: the file checks are skipped)');
} else if (py.status !== 0) {
  check(
    false,
    'PyMuPDF read the saved documents',
    `${py.status} ${py.error?.message ?? ''} ${py.stderr.slice(-600)}`
  );
} else {
  const r = JSON.parse(py.stdout);
  console.log(
    `   in the files: page 1 ${r.p1}, page 3 ${r.p3}, other ${r.b1} annotations`
  );
  for (const row of r.rows) {
    const name = `${row.type}${row.ours ? ' (made here)' : ''}`;
    const cells = ['dup', 'p3', 'b1', 'b2'].map((k) => row[k]);
    const found = cells.every(Boolean);
    const ap = found && cells.every((c) => c.ap);
    const same = found && cells.every((c) => c.same);
    const looks = found ? cells.map((c) => c.look) : [];
    // (a markup made here, or a stamp: the copy is drawn as the original;
    // one another app drew is drawn again by the viewer, its own way)
    const strict = row.ours || row.type === 13;
    const looksOk = !strict || (found && looks.every((l) => l < 0.03));
    check(
      found && ap && same && looksOk,
      `file: ${name} copied 4 times (duplicate, page 3, other document x2) with colours, width, appearance`,
      found
        ? `${same ? '' : 'colours or width differ; '}looks ${looks.map((l) => `${(l * 100).toFixed(1)}%`).join(' ')} off${strict ? '' : ' (drawn again)'}`
        : `found ${cells.map((c) => (c ? 'y' : 'n')).join('')}`
    );
  }
  check(
    r.turned.length === 1 && r.turned[0][0] === 'Square',
    'file: the square on the turned page',
    JSON.stringify(r.turned)
  );
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
