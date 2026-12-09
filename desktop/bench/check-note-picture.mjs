/**
 * A note looks the same wherever it's drawn (Acrobat-like):
 * - on the page: the small bubble, 16 px at any zoom, its selection box
 *   the icon's size (however large its place in the file)
 * - in the file (what thumbnails, Organize pages, other tools and other
 *   PDF apps draw): the same bubble, in the note's colour; a reply draws
 *   nothing (it's part of its comment)
 * - not in print: like Acrobat (its "Print notes and pop-ups" is off by
 *   default), "Document and Markups" prints no note icons
 * - a file's notes drawn by another app (or an older Paperwing) get the
 *   bubble when it opens, without the document being marked changed
 * - a new note is made the icon's size
 *   node bench/check-note-picture.mjs
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFString,
  PDFRawStream,
  decodePDFRawStream,
} = require('../../node_modules/pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const until = async (page, fn, arg, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    await sleep(150);
  }
  return null;
};

/* A file with a note (and a reply) drawn by "another app": a blue square */
const OLD = '0 0 1 rg 0 0 24 24 re f';
const doc = await PDFDocument.create();
const pg = doc.addPage([612, 792]);
const ctx = doc.context;
const ap = () => ctx.register(ctx.stream(OLD, { BBox: [0, 0, 24, 24] }));
const note = ctx.register(
  ctx.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [100, 650, 124, 674],
    Name: 'Comment',
    C: [1, 0.8, 0.27],
    F: 28,
    Contents: PDFString.of('An older note'),
    NM: PDFString.of('11111111-2222-4333-8444-555555555555'),
    AP: { N: ap() },
  })
);
const reply = ctx.register(
  ctx.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [100, 650, 124, 674],
    Name: 'Comment',
    C: [1, 0.8, 0.27],
    F: 28,
    Contents: PDFString.of('A reply'),
    NM: PDFString.of('66666666-7777-4888-9999-aaaaaaaaaaaa'),
    IRT: note,
    AP: { N: ap() },
  })
);
pg.node.set(PDFName.of('Annots'), ctx.obj([note, reply]));
pg.drawText('A page with notes', { x: 72, y: 720, size: 18 });
const file = join(
  mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-note-')),
  'old-notes.pdf'
);
writeFileSync(file, await doc.save());

/** Each Text annotation's picture (its /AP /N content), by its NM */
const pictures = async (bytes) => {
  const d = await PDFDocument.load(Uint8Array.from(bytes));
  const out = {};
  for (const p of d.getPages()) {
    const annots = p.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    for (const ref of annots?.asArray() ?? []) {
      const a = d.context.lookup(ref, PDFDict);
      if (a.get(PDFName.of('Subtype'))?.toString() !== '/Text') continue;
      const nm = a.lookup(PDFName.of('NM'))?.decodeText?.() ?? '?';
      const apd = a.lookup(PDFName.of('AP'), PDFDict);
      const n = apd?.lookup(PDFName.of('N'));
      let text = null;
      if (n instanceof PDFRawStream)
        text = Buffer.from(decodePDFRawStream(n).decode()).toString('latin1');
      const rect = a
        .lookup(PDFName.of('Rect'), PDFArray)
        ?.asArray()
        .map((x) => x.asNumber());
      out[nm] = { text, rect, irt: !!a.get(PDFName.of('IRT')) };
    }
  }
  return out;
};
const exportBytes = (page) =>
  page.evaluate(async () => {
    const v = window.__acro.viewer;
    return [...new Uint8Array(await v.exportBytes(v.current))];
  });
const BUBBLE = '15.5 1.25 l';

const app = await launch({ args: [file] });
const { page } = app;
await page.setViewport({ width: 1600, height: 1000 });
await until(
  page,
  () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total,
  undefined,
  20000
);
await until(page, () => {
  const v = window.__acro.viewer;
  return v.pageAnnotations(v.current, 0).some((a) => a.type === 1);
});
await sleep(2000);

/* An older note: Paperwing's picture, quietly ------------------------- */
let pics = await pictures(await exportBytes(page));
const old = pics['11111111-2222-4333-8444-555555555555'];
const oldReply = pics['66666666-7777-4888-9999-aaaaaaaaaaaa'];
check(
  !!old?.text && old.text.includes(BUBBLE) && !old.text.includes(OLD),
  "an older note's picture in the file becomes the bubble",
  JSON.stringify(old?.text?.slice(0, 60))
);
check(
  !!oldReply && (oldReply.text ?? '').trim() === '',
  "a reply's picture is empty (it's part of its comment)",
  JSON.stringify(oldReply?.text)
);
check(
  await page.evaluate(
    () =>
      !document.querySelector('.tab.is-active')?.classList.contains('is-dirty')
  ),
  "the document isn't marked changed by it"
);
check(
  await page
    .evaluate(() => {
      const v = window.__acro.viewer;
      return !v.canHistory?.(v.current, 'undo');
    })
    .catch(() => true),
  'no undo step for it'
);
// The page drawn as thumbnails and Organize pages draw it: the bubble in
// the note's colour (yellow here), not the old blue square
const px = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const blob = await v.pageImage(v.current, 0, 2, 'image/png');
  const img = await createImageBitmap(blob);
  const c = new OffscreenCanvas(img.width, img.height);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  // (inside the bubble: 6 pt in, 5 pt down from the note's top left, at
  // 100 pt from the left and 792 - 674 = 118 pt from the top)
  const [r, gr, b] = g.getImageData(
    Math.round((100 + 6) * 2),
    Math.round((118 + 5) * 2),
    1,
    1
  ).data;
  return { r, g: gr, b };
});
check(
  px.r > 200 && px.g > 150 && px.b < 160,
  'the page as thumbnails draw it shows the bubble in its colour',
  JSON.stringify(px)
);

/* On the page: 16 px, the box the icon's size ------------------------- */
const onPage = await page.evaluate(() => {
  const root = window.__acro.viewer.shadow();
  const svg = [...root.querySelectorAll('svg')].find((s) =>
    (s.querySelector('path')?.getAttribute('d') ?? '').startsWith('M4.5 1.25')
  );
  const r = svg?.getBoundingClientRect();
  return r
    ? { w: Math.round(r.width), x: r.x + r.width / 2, y: r.y + r.height / 2 }
    : null;
});
check(
  !!onPage && onPage.w === 16,
  'on the page the note is the 16 px bubble',
  JSON.stringify(onPage)
);
if (onPage) {
  await page.mouse.click(onPage.x, onPage.y);
  await sleep(600);
  await page.keyboard.press('Escape');
  await sleep(300);
  const box = await page.evaluate(({ x, y }) => {
    // (the picked note's box: the smallest element around the icon that
    // the viewer draws its selection on)
    const root = window.__acro.viewer.shadow();
    const svg = [...root.querySelectorAll('svg')].find((s) =>
      (s.querySelector('path')?.getAttribute('d') ?? '').startsWith('M4.5 1.25')
    );
    let n = svg?.parentElement;
    while (n && n.getBoundingClientRect().width < 15) n = n.parentElement;
    const r = n?.parentElement?.getBoundingClientRect();
    return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null;
  }, onPage);
  check(
    !!box && box.w <= 18 && box.h <= 18,
    "the note's box (its selection outline) is the icon's size",
    JSON.stringify(box)
  );
}

/* A new note: the icon's size, its picture the bubble; a reply: none ---- */
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.cap('annotation')
    .forDocument(v.docIds.get(v.current))
    .setActiveTool('textComment');
});
const spot = await page.evaluate(() => {
  const r = window.__acro
    .pageBox(window.__acro.viewer.current, 0)
    .getBoundingClientRect();
  return { x: r.x + r.width * 0.6, y: r.y + r.height * 0.4 };
});
await page.mouse.click(spot.x, spot.y);
await sleep(800);
await page.keyboard.press('Escape');
const made = await until(page, () => {
  const v = window.__acro.viewer;
  const list = v
    .pageAnnotations(v.current, 0)
    .filter(
      (a) =>
        a.type === 1 &&
        !a.inReplyToId &&
        a.id !== '11111111-2222-4333-8444-555555555555'
    );
  const a = list.at(-1);
  return a
    ? {
        id: a.id,
        w: a.rect.size.width,
        h: a.rect.size.height,
        color: a.strokeColor,
      }
    : null;
});
check(
  !!made && made.w === 16 && made.h === 16,
  'a new note is made the icon’s size (16)',
  JSON.stringify(made)
);
await page.evaluate((id) => {
  const v = window.__acro.viewer;
  v.cap('annotation').forDocument(v.docIds.get(v.current)).setActiveTool(null);
  const a = v.annotation(v.current, id);
  if (a) v.addReply(v.current, a, 'Replying');
}, made?.id);
await sleep(1500);
pics = await pictures(await exportBytes(page));
const mine = made && pics[made.id];
check(
  !!mine?.text && mine.text.includes(BUBBLE),
  "a new note's picture in the file is the bubble",
  JSON.stringify(mine?.text?.slice(0, 60))
);
const myReply = Object.entries(pics).find(
  ([nm, p]) => p.irt && nm !== '66666666-7777-4888-9999-aaaaaaaaaaaa'
)?.[1];
check(
  !!myReply && (myReply.text ?? '').trim() === '',
  "a new reply's picture is empty",
  JSON.stringify(myReply?.text)
);

/* Printing: no note icons, as in Acrobat by default ------------------ */
const printed = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const bytes = await v.exportBytes(v.current);
  return [...(await v.printReady(bytes, true))];
});
const printedDoc = await PDFDocument.load(Uint8Array.from(printed));
let bubbles = 0;
for (const [, obj] of printedDoc.context.enumerateIndirectObjects())
  if (
    obj instanceof PDFRawStream &&
    Buffer.from(decodePDFRawStream(obj).decode())
      .toString('latin1')
      .includes(BUBBLE)
  )
    bubbles++;
check(
  Object.keys(await pictures(printed)).length === 0 && bubbles === 0,
  'printing leaves note icons out (Acrobat’s default)',
  `notes ${Object.keys(await pictures(printed)).length}, bubbles drawn ${bubbles}`
);

await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
