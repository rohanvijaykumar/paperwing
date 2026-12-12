/**
 * Comments on the page (comment-box.ts), with the real
 * mouse and keys:
 * - selected text: "Add comment" in the menu over it highlights exactly
 *   that text (its words only, not the line) and opens its comment box,
 *   the field ready; the text isn't repeated in the box or the panel
 * - Enter posts the comment (the highlight's /Contents), then a reply (a
 *   note in reply to it); Esc closes the box
 * - hovering the highlight shows the comment, who wrote it, its replies
 * - clicking it opens the box again; ⋯ Edit changes the comment
 * - with the Comments panel open, a click picks its card instead
 * - Add comment then Esc with nothing written: no highlight left
 * - ⋯ Delete takes the comment and its replies away; Undo brings them back
 * - commented text is marked in the comment lilac (not the highlighter's
 *   yellow), with a small comment mark at its start: hovering the mark
 *   shows the comment, a click opens it
 * - saved and reopened: notes keep Paperwing's bubble (not the engine's
 *   saved picture), commented text keeps its colour and mark
 *   node bench/check-comments.mjs
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const file = fileURLToPath(
  new URL(
    '../../docs/screenshots/samples/Service Agreement - Northbeam.pdf',
    import.meta.url
  )
);
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const until = async (page, fn, arg, timeout = 8000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return true;
    await sleep(120);
  }
  return false;
};

const app = await launch({ args: [file] });
const { page } = app;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
await page.setViewport({ width: 1600, height: 1000 });
await until(
  page,
  () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total,
  undefined,
  20000
);
await sleep(1500);

/** A run of words on one line of page 1, and where it is on the screen */
const phraseAt = (nth) =>
  page.evaluate(async (nth) => {
    const v = window.__acro.viewer;
    const tabId = v.current;
    const docId = v.docIds.get(tabId);
    const doc = v.cap('document-manager').getDocument(docId);
    const engine = v.registry.getEngine();
    const glyphs = await engine.getPageGlyphs(doc, doc.pages[0]).toPromise();
    const [text] = await engine
      .getTextSlices(doc, [
        { pageIndex: 0, charIndex: 0, charCount: glyphs.length },
      ])
      .toPromise();
    // (a line well into the page: 4 words or more on the same baseline)
    const words = [
      ...text.matchAll(/[A-Za-z][A-Za-z,]+( [A-Za-z][A-Za-z,]+){3}/g),
    ];
    for (const m of words.slice(3 + nth)) {
      const from = m.index;
      const to = from + m[0].length;
      const gs = glyphs.slice(from, to);
      const y = gs[0].origin.y;
      if (gs.some((g) => Math.abs(g.origin.y - y) > 2)) continue;
      // (on a slow machine the page can still be on its way)
      let box = window.__acro.pageBox(tabId, 0);
      for (let i = 0; !box && i < 100; i++) {
        await new Promise((r) => setTimeout(r, 100));
        box = window.__acro.pageBox(tabId, 0);
      }
      const size = v.pageSizes(tabId)[0];
      const r = box.getBoundingClientRect();
      const k = r.width / size.width;
      const first = gs[0];
      const last = gs[gs.length - 1];
      return {
        phrase: m[0],
        x0: r.x + first.origin.x * k + 1,
        x1: r.x + (last.origin.x + last.size.width) * k - 1,
        y: r.y + (first.origin.y + first.size.height / 2) * k,
      };
    }
    return null;
  }, nth);
const at = await phraseAt(0);
// (another line, for a second comment)
const at2 = await phraseAt(4);
check(!!at, 'a line of text to comment on', at?.phrase);
let mid = { x: (at.x0 + at.x1) / 2, y: at.y };

const select = async (p = at) => {
  await page.mouse.move(p.x0, p.y);
  await page.mouse.down();
  await page.mouse.move((p.x0 + p.x1) / 2, p.y, { steps: 5 });
  await page.mouse.move(p.x1, p.y, { steps: 5 });
  await page.mouse.up();
  await sleep(700);
};
const menuButton = (label) =>
  page.evaluate((label) => {
    const b = [
      ...window.__acro.viewer
        .shadow()
        .querySelectorAll('button, [role="button"]'),
    ].find(
      (b) =>
        (b.getAttribute('aria-label') === label ||
          b.getAttribute('title') === label) &&
        b.getClientRects().length
    );
    if (!b) return false;
    b.click();
    return true;
  }, label);
const state = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const tabId = v.current;
    const list = v.pageAnnotations(tabId, 0).filter((a) => a.type === 9);
    const a = list.at(-1);
    const box = document.querySelector('.cmt-box');
    return {
      count: list.length,
      id: a?.id,
      contents: a?.contents ?? '',
      text: a?.custom?.text ?? '',
      replies: a ? v.replies(tabId, a.id).map((r) => r.contents) : [],
      box: !!box && box.style.visibility !== 'hidden',
      quote: box?.querySelector('.cmt-quote')?.textContent ?? '',
      // (the highlight's extent on the page, in points)
      span: a
        ? (() => {
            const r = a.segmentRects?.length ? a.segmentRects : [a.rect];
            return {
              x0: Math.min(...r.map((q) => q.origin.x)),
              x1: Math.max(...r.map((q) => q.origin.x + q.size.width)),
              lines: r.length,
            };
          })()
        : null,
      items: [...(box?.querySelectorAll('.cmt-text') ?? [])].map(
        (t) => t.textContent
      ),
      focused: document.activeElement?.tagName === 'TEXTAREA',
      tip: document.querySelector('.cmt-tip')?.textContent ?? '',
    };
  });
const type = async (text) => {
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await sleep(500);
};

/* Add comment over selected text ---------------------------------------- */
await select();
check(
  await menuButton('Add comment'),
  'menu over the selection has Add comment'
);
await until(page, () => !!document.querySelector('.cmt-box textarea'));
let s = await state();
check(s.count === 1, 'a highlight on the selected text', `${s.count}`);
check(
  s.text.replace(/\s+/g, ' ').trim() === at.phrase,
  'it marks exactly the selected text',
  JSON.stringify(s.text)
);
check(s.box && s.focused, 'its comment box opens, the field ready');
check(!s.quote, 'the box doesn’t repeat the text');
const words = await page.evaluate(({ x0, x1 }) => {
  const v = window.__acro.viewer;
  const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
  const k = r.width / v.pageSizes(v.current)[0].width;
  return { x0: (x0 - r.x) / k, x1: (x1 - r.x) / k };
}, at);
check(
  s.span &&
    s.span.lines === 1 &&
    Math.abs(s.span.x0 - words.x0) < 3 &&
    Math.abs(s.span.x1 - words.x1) < 3,
  'the highlight covers the selected words, not the whole line',
  JSON.stringify({ span: s.span, words })
);
await type('Please check this clause');
s = await state();
check(
  s.contents === 'Please check this clause',
  'Enter posts the comment (the highlight’s contents)',
  s.contents
);
check(s.items[0] === 'Please check this clause', 'the box shows it');
await type('Agreed, will fix');
s = await state();
check(
  s.replies.length === 1 && s.replies[0] === 'Agreed, will fix',
  'then Enter posts a reply',
  JSON.stringify(s.replies)
);
await page.keyboard.press('Escape');
await sleep(300);
check(!(await state()).box, 'Esc closes the box');

/* Its colour and mark ---------------------------------------------------- */
const markInfo = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v
      .pageAnnotations(v.current, 0)
      .filter((a) => a.type === 9)
      .at(0);
    const m = a && v.shadow().querySelector(`[data-cmt-mark="${a.id}"]`);
    const r = m?.getBoundingClientRect();
    return {
      color: (a?.strokeColor ?? a?.color ?? '').toUpperCase(),
      mark:
        r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null,
    };
  });
let mk = await markInfo();
check(
  mk.color === '#CBA6FF',
  'commented text is marked in the comment lilac',
  mk.color
);
await until(
  page,
  () => !!window.__acro.viewer.shadow().querySelector('[data-cmt-mark]')
);
mk = await markInfo();
check(
  !!mk.mark && mk.mark.y < at.y && Math.abs(mk.mark.x - at.x0) < 14,
  'a small comment mark sits at the start of the text',
  JSON.stringify({ mark: mk.mark, at: { x: at.x0, y: at.y } })
);
if (mk.mark) {
  await page.mouse.move(mk.mark.x + 60, mk.mark.y - 60);
  await sleep(200);
  await page.mouse.move(mk.mark.x, mk.mark.y, { steps: 4 });
  await until(
    page,
    () => !!document.querySelector('.cmt-tip'),
    undefined,
    3000
  );
  check(
    (await state()).tip.includes('Please check this clause'),
    'hovering the mark shows the comment'
  );
  await page.mouse.click(mk.mark.x, mk.mark.y);
  await until(page, () => !!document.querySelector('.cmt-box'));
  check((await state()).box, 'clicking the mark opens the comment');
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.mouse.move(mid.x, at.y - 120, { steps: 3 });
  await sleep(300);
}

/* Hover ------------------------------------------------------------------ */
await page.mouse.move(mid.x - 40, at.y - 60);
await sleep(200);
await page.mouse.move(mid.x, at.y, { steps: 4 });
await until(page, () => !!document.querySelector('.cmt-tip'), undefined, 3000);
s = await state();
check(
  s.tip.includes('Please check this clause') && s.tip.includes('1 reply'),
  'hovering it shows the comment and its replies',
  s.tip
);
await page.mouse.move(mid.x, at.y - 120, { steps: 3 });
await sleep(300);
check(!(await state()).tip, 'moving away hides it');

/* Click: the box; Edit ------------------------------------------------- */
await page.mouse.click(mid.x, at.y);
await until(page, () => !!document.querySelector('.cmt-box'));
s = await state();
check(
  s.box && s.items.length === 2,
  'clicking it opens its box',
  JSON.stringify(s.items)
);
check(
  await page.evaluate(
    () =>
      ![
        ...window.__acro.viewer
          .shadow()
          .querySelectorAll('[data-epdf-i="annotation"]'),
      ].some((m) => m.getClientRects().length)
  ),
  'the viewer’s menu over it is hidden while the box is open'
);
await page.evaluate(() => {
  const item = document.querySelector('.cmt-item.is-main');
  item.querySelector('[aria-label="More"]').click();
});
await sleep(300);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')]
    .find((b) => b.textContent.trim() === 'Edit')
    ?.click()
);
await sleep(300);
// (the text picked whole: a synthesized ⌘A isn't Select All on macOS)
await page.evaluate(() => document.activeElement?.select?.());
await type('Please check clause 4');
s = await state();
check(
  s.contents === 'Please check clause 4',
  '⋯ Edit changes the comment',
  s.contents
);
await page.keyboard.press('Escape');
await sleep(300);

/* With the Comments panel open: its card --------------------------------- */
await page.evaluate(() =>
  document.querySelector('#right-rail [data-panel="comment-panel"]').click()
);
await sleep(1200);
// (the panel narrows the view: the page moves)
const atP = await phraseAt(0);
await page.mouse.click((atP.x0 + atP.x1) / 2, atP.y);
await sleep(900);
const card = await page.evaluate(() => {
  const root = window.__acro.viewer.shadow();
  const cards = [...root.querySelectorAll('.rounded-lg.border.cursor-pointer')];
  const sel = cards.find((c) => c.classList.contains('border-accent'));
  return sel
    ? sel.innerText
    : `none of ${cards.length}; selected: ${window.__acro.viewer.selectedAnnot(window.__acro.viewer.current)?.contents}`;
});
s = await state();
check(!s.box, 'Comments panel open: no box over the page');
check(
  card.includes('Please check clause 4'),
  'its card is picked in the panel',
  card.slice(0, 80)
);
check(
  !card.replace(/\s+/g, ' ').includes(at.phrase),
  'the card doesn’t repeat the text either'
);
await page.evaluate(() =>
  document.querySelector('#right-rail [data-panel="comment-panel"]').click()
);
await sleep(1200);
// (the page moves back when the panel closes)
{
  const back = await phraseAt(0);
  mid = { x: (back.x0 + back.x1) / 2, y: back.y };
}
await page.mouse.click(mid.x, mid.y + 200);
await sleep(300);

/* Add comment, then Esc: no highlight left --------------------------------- */
const before = (await state()).count;
await select(at2);
await menuButton('Add comment');
await until(page, () => !!document.querySelector('.cmt-box textarea'));
check((await state()).count === before + 1, 'Add comment again: a highlight');
await page.keyboard.press('Escape');
await sleep(500);
check((await state()).count === before, 'Esc with nothing written: it goes');

/* Delete, Undo ------------------------------------------------------------ */
await page.mouse.click(mid.x, mid.y);
await until(page, () => !!document.querySelector('.cmt-box'));
await page.evaluate(() =>
  document.querySelector('.cmt-item.is-main [aria-label="More"]').click()
);
await sleep(300);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')]
    .find((b) => b.textContent.trim() === 'Delete')
    ?.click()
);
await sleep(600);
s = await state();
check(s.count === 0 && !s.box, '⋯ Delete: the comment goes, the box closes');
const replyLeft = await page.evaluate(() => {
  const v = window.__acro.viewer;
  return v.pageAnnotations(v.current, 0).filter((a) => a.inReplyToId).length;
});
check(replyLeft === 0, 'its replies go with it', `${replyLeft}`);
await page.mouse.click(mid.x, mid.y + 200);
for (let i = 0; i < 2; i++) {
  await page.keyboard.down(MOD);
  await page.keyboard.press('z');
  await page.keyboard.up(MOD);
  await sleep(500);
}
s = await state();
check(
  s.count === 1 &&
    s.contents === 'Please check clause 4' &&
    s.replies.length === 1,
  'Undo brings the comment and its reply back',
  JSON.stringify({ c: s.count, t: s.contents, r: s.replies })
);
/* A note: the new icon; a click opens its box --------------------------- */
const note = await page.evaluate(
  ({ x, y }) => {
    const v = window.__acro.viewer;
    const tabId = v.current;
    const box = window.__acro.pageBox(tabId, 0).getBoundingClientRect();
    const k = box.width / v.pageSizes(tabId)[0].width;
    const px = (x - box.x) / k;
    const py = (y - box.y) / k;
    const d = v.cap('annotation').forDocument(v.docIds.get(tabId));
    const id = crypto.randomUUID();
    d.createAnnotation(0, {
      id,
      type: 1,
      icon: 0,
      contents: 'A note on the margin',
      author: 'Guest',
      created: new Date(),
      flags: ['print', 'noRotate', 'noZoom'],
      strokeColor: '#FFCD45',
      opacity: 1,
      pageIndex: 0,
      rect: { origin: { x: px, y: py }, size: { width: 24, height: 24 } },
    });
    return id;
  },
  { x: mid.x, y: mid.y + 260 }
);
await sleep(800);
check(
  await page.evaluate(() =>
    [...window.__acro.viewer.shadow().querySelectorAll('svg path')].some((p) =>
      (p.getAttribute('d') ?? '').startsWith('M4.5 1.25')
    )
  ),
  'a note is drawn as the rounded bubble'
);
const looks = await page.evaluate(() => {
  const root = window.__acro.viewer.shadow();
  const svg = [...root.querySelectorAll('svg')].find((s) =>
    (s.querySelector('path')?.getAttribute('d') ?? '').startsWith('M4.5 1.25')
  );
  const mark = root.querySelector('[data-cmt-mark] svg');
  const v = window.__acro.viewer;
  return {
    note: svg ? Math.round(svg.getBoundingClientRect().width) : 0,
    mark: mark ? Math.round(mark.getBoundingClientRect().width) : 0,
    noteStroke: svg?.querySelector('path')?.getAttribute('stroke'),
    markStroke: mark?.querySelector('path')?.getAttribute('stroke'),
    color: v.cap('annotation').getTool?.('textComment')?.defaults?.strokeColor,
  };
});
check(
  looks.note > 0 &&
    Math.abs(looks.note - looks.mark) <= 1 &&
    looks.noteStroke === looks.markStroke,
  'a note looks like the comment mark (same small bubble)',
  JSON.stringify(looks)
);
check(
  (looks.color ?? '').toUpperCase() === '#CBA6FF',
  'new notes are in the comment lilac',
  looks.color
);
if (process.env.SHOT_DIR)
  await page.screenshot({
    path: `${process.env.SHOT_DIR}/note.png`,
    clip: { x: mid.x - 60, y: mid.y + 225, width: 140, height: 90 },
    scale: 1,
  });
// Hovering the note, with the note tool still in hand (as after placing one)
await page.mouse.click(mid.x, mid.y + 200);
await sleep(300);
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.cap('annotation')
    .forDocument(v.docIds.get(v.current))
    .setActiveTool('textComment');
});
await page.mouse.move(mid.x + 40, mid.y + 300);
await sleep(200);
await page.mouse.move(mid.x + 10, mid.y + 270, { steps: 4 });
await until(page, () => !!document.querySelector('.cmt-tip'), undefined, 3000);
check(
  (await state()).tip.includes('A note on the margin'),
  'hovering a note shows its comment (also with the note tool in hand)',
  (await state()).tip
);
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.cap('annotation').forDocument(v.docIds.get(v.current)).setActiveTool(null);
});
await page.mouse.click(mid.x + 12, mid.y + 272);
await until(page, () => !!document.querySelector('.cmt-box'));
s = await state();
check(
  s.items.includes('A note on the margin'),
  'clicking a note opens its box',
  JSON.stringify(s.items)
);

await page.keyboard.press('Escape');
await sleep(300);
void note;

if (process.env.SHOT_DIR) {
  await page.mouse.click(mid.x, mid.y);
  await sleep(800);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/comment-box.png` });
}

// Saved and reopened (a note, commented text)
const bytes = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const d = v.cap('annotation').forDocument(v.docIds.get(v.current));
  d.createAnnotation(0, {
    id: crypto.randomUUID(),
    type: 1,
    icon: 0,
    contents: 'Saved note',
    author: 'Guest',
    created: new Date(),
    flags: ['print', 'noRotate', 'noZoom'],
    strokeColor: '#FFCD45',
    opacity: 1,
    pageIndex: 0,
    rect: { origin: { x: 40, y: 40 }, size: { width: 24, height: 24 } },
  });
  await new Promise((r) => setTimeout(r, 600));
  return [...new Uint8Array(await v.exportBytes(v.current))];
});
await app.close();
const savedFile = join(
  mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-cmt-')),
  'saved.pdf'
);
writeFileSync(savedFile, Buffer.from(bytes));
const app2 = await launch({ args: [savedFile] });
const p2 = app2.page;
await p2.setViewport({ width: 1600, height: 1000 });
await until(
  p2,
  () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total,
  undefined,
  20000
);
await sleep(2000);
const reopened = await p2.evaluate(() => {
  const v = window.__acro.viewer;
  const root = v.shadow();
  const list = v.pageAnnotations(v.current, 0);
  const hl = list.find((a) => a.type === 9 && a.contents);
  return {
    notes: list.filter((a) => a.type === 1 && !a.inReplyToId).length,
    bubble: [...root.querySelectorAll('svg path')].some((p) =>
      (p.getAttribute('d') ?? '').startsWith('M4.5 1.25')
    ),
    color: (hl?.strokeColor ?? hl?.color ?? '').toUpperCase(),
    mark: !!root.querySelector('[data-cmt-mark]'),
  };
});
check(
  reopened.notes >= 1 && reopened.bubble,
  'saved and reopened, a note keeps the rounded bubble',
  JSON.stringify(reopened)
);
check(
  reopened.color === '#CBA6FF' && reopened.mark,
  'saved and reopened, commented text keeps its colour and mark',
  JSON.stringify(reopened)
);
await app2.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
