/**
 * Dragging pages, with the real pointer:
 *   node bench/check-page-drag.mjs
 * Two PDFs open in tabs, each page of a width of its own (so the pages can
 * be told apart in the app and in the files made), and:
 * - Page thumbnails: a page dragged moves, with Ctrl (⌥ on a Mac) it's
 *   copied, several selected go together, Esc cancels and keeps the
 *   selection; Ctrl+click and Shift+click still select
 * - held over the other document's tab, it comes to the front with its
 *   thumbnails open, and the pages go where they're let go: copied, or with
 *   Shift moved (one Undo button takes back both); on the tab itself, at
 *   the end; on the tab bar's empty part, a new document; Esc, or let go
 *   nowhere, brings the first document back
 * - out of the window: a PDF of just those pages, named after them; let go
 *   before it's ready, it says so and the next try works; dragged back in,
 *   the pages go where they're dropped, not in as a file; redaction marks
 *   not applied on those pages are asked about first
 * - Organize pages: the same from its grid, and into another's grid
 * - the thumbnails' menu: Cut, Copy and Paste, across documents
 * - files dropped: PDFs and images on the thumbnails and on the grid go
 *   where they're dropped, in order; what can't be added is named
 * - Extract pages ▸ Delete the pages afterwards, in Organize pages and in the
 *   Extract pages tool: they go once their file is saved
 * - a tab from the last session, not loaded yet, takes pages too
 * PAPERWING_DRAG_DRY_RUN makes the app write what it would drag to
 * drag-log.jsonl in the profile: the system's own drag takes the computer's
 * pointer (check-page-drag-real.mjs does that, in CI).
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { launch, sleep, tidy } from './harness.mjs';
import {
  COPY,
  MOD,
  W,
  are,
  begin,
  cell,
  check,
  clearToasts,
  closeTool,
  dragIn,
  dragged,
  errors,
  failures,
  front,
  go,
  label,
  lift,
  log,
  page,
  pages,
  pickTool,
  said,
  show,
  tabAt,
  tabs,
  thumb,
  thumbnails,
  toasts,
  undo,
  until,
  widths,
} from './page-drag-lib.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
mkdirSync(TMP, { recursive: true });
const root = mkdtempSync(join(TMP, 'pw-page-drag-'));
const saved = join(root, 'saved');
mkdirSync(saved);
const profile = join(root, 'profile');
mkdirSync(profile);
/** Only these parts (PAGE_DRAG_ONLY=tabs,out), all of them otherwise */
const only = process.env.PAGE_DRAG_ONLY?.split(',');

/* The files ------------------------------------------------------------- */

async function make(name, count, width, text = () => '') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = doc.addPage([width + i, 520]);
    p.drawText(`${name} ${i + 1}`, { x: 30, y: 440, size: 36, font });
    if (text(i)) p.drawText(text(i), { x: 60, y: 200, size: 24, font });
  }
  const file = join(root, `${name}.pdf`);
  writeFileSync(file, await doc.save());
  return file;
}
const SECRET = 'KESTREL-9042';
const alpha = await make('Alpha', 8, 400, (i) => (i === 6 ? SECRET : ''));
const beta = await make('Beta', 5, 500);
const extra = await make('Extra', 2, 600);
// (a real PNG: 40 × 30, one colour)
const picture = join(root, 'Photo.png');
{
  const { deflateSync, crc32 } = await import('node:zlib');
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(40, 0);
  head.writeUInt32BE(30, 4);
  head[8] = 8;
  head[9] = 2;
  const rows = Buffer.concat(
    Array.from({ length: 30 }, () =>
      Buffer.concat([Buffer.from([0]), Buffer.alloc(120, 0x7f)])
    )
  );
  writeFileSync(
    picture,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ])
  );
}
const notes = join(root, 'Notes.txt');
writeFileSync(notes, 'not a page');
// (password-protected: pdf-lib can't make one, so one made by hand: an
// Encrypt dictionary is what it looks for)
const locked = join(root, 'Locked.pdf');
{
  const doc = await PDFDocument.create();
  doc.addPage([300, 300]);
  doc.context.trailerInfo.Encrypt = doc.context.register(
    doc.context.obj({ Filter: 'Standard', V: 1, R: 2, P: -4 })
  );
  writeFileSync(locked, await doc.save({ useObjectStreams: false }));
}

/* The app --------------------------------------------------------------- */

let app = await launch({
  profile,
  args: [alpha],
  env: { PAPERWING_DRAG_DRY_RUN: '1', PAPERWING_TEST_SAVE_DIR: saved },
});

await begin(app, profile);
const A = [400, 401, 402, 403, 404, 405, 406, 407];
const B = [500, 501, 502, 503, 504];

await until(() => window.__drag.pages().length === 8);
await app.openFile(beta);
await until(() => window.__drag.pages().length === 5);
await sleep(600);

const part = async (name, run) => {
  if (only && !only.includes(name)) return;
  console.log(`\n${name}`);
  await clearToasts();
  try {
    await run();
  } catch (e) {
    check(false, `${name} ran to its end`, String(e).slice(0, 300));
    await page.mouse.up().catch(() => {});
  }
};

/* ----------------------------------------------------------------------- */

await part('thumbnails', async () => {
  await show('Alpha.pdf');
  await thumbnails(true);
  let to = await thumb(3);
  await lift(await thumb(1));
  await go(to.x, to.bottom - 4);
  check(
    await page.evaluate(() => !!document.querySelector('.page-drop-line')),
    'a line shows where the page would go'
  );
  check(
    (await label()) === 'Page 1',
    'the label names the page',
    await label()
  );
  await page.mouse.up();
  await are(
    [401, 402, 400, 403, 404, 405, 406, 407],
    'dragged, page 1 moves after page 3'
  );
  await undo();
  await are(A, 'Undo puts it back');

  to = await thumb(4);
  await lift(await thumb(2));
  await page.keyboard.down(COPY);
  await go(to.x, to.top + 4);
  check(
    (await label()) === 'Copy page 2',
    `with ${COPY} it says Copy`,
    await label()
  );
  await page.mouse.up();
  await page.keyboard.up(COPY);
  await are(
    [400, 401, 402, 401, 403, 404, 405, 406, 407],
    `with ${COPY} it's copied`
  );
  await undo();
  await are(A, 'Undo takes the copy away');

  // Held from the start: the press alone selects, a drag copies
  to = await thumb(4);
  const from = await thumb(3);
  await page.keyboard.down(COPY);
  await lift(from);
  await go(to.x, to.bottom - 4);
  await page.mouse.up();
  await page.keyboard.up(COPY);
  await are(
    [400, 401, 402, 403, 402, 404, 405, 406, 407],
    `${COPY} held before the press copies too`
  );
  await undo();
  await are(A, 'Undo');

  const selected = () =>
    page.evaluate(() => {
      const r = document.querySelector(
        '#viewer-host embedpdf-container'
      ).shadowRoot;
      return window.__drag
        .thumbs()
        .filter((t) => t.el.hasAttribute('data-pw-selected'))
        .map((t) => t.n)
        .sort()
        .join();
    });
  const one = await thumb(1);
  await page.mouse.click(one.x, one.y);
  check(
    !!(await until(() => {
      const v = window.__acro.viewer;
      return v.pageInfo(v.current).current === 1;
    })),
    'a click goes to the page'
  );
  await sleep(300);
  await page.keyboard.down(MOD);
  const three = await thumb(3);
  await page.mouse.click(three.x, three.y);
  await page.keyboard.up(MOD);
  await sleep(200);
  check(
    (await selected()) === '1,3',
    `${MOD}+click adds a page`,
    await selected()
  );
  await page.keyboard.down('Shift');
  const four = await thumb(4);
  await page.mouse.click(four.x, four.y);
  await page.keyboard.up('Shift');
  await sleep(200);
  check(
    (await selected()) === '3,4',
    'Shift+click selects a run',
    await selected()
  );
  await page.keyboard.down(MOD);
  const again = await thumb(1);
  await page.mouse.click(again.x, again.y);
  await page.keyboard.up(MOD);
  await sleep(200);
  await lift(await thumb(3));
  check(
    (await label()) === '3 pages',
    'a selected page takes the others along',
    await label()
  );
  await page.keyboard.press('Escape');
  check(!(await label()), 'Esc cancels the drag');
  check(
    (await selected()) === '1,3,4',
    'and the pages stay selected',
    await selected()
  );
  await page.mouse.up();
  await sleep(200);
  check((await pages()).join() === A.join(), 'nothing moved');
  const held = await thumb(3);
  await lift(held);
  to = await thumb(6);
  await go(to.x, to.bottom - 4);
  await page.mouse.up();
  await are(
    [401, 404, 405, 400, 402, 403, 406, 407],
    'the three move together, in order'
  );
  await undo();
  await are(A, 'Undo');
});

await part('tabs', async () => {
  await show('Beta.pdf');
  await thumbnails(false);
  await show('Alpha.pdf');
  await thumbnails(true);
  const steps = () =>
    page.evaluate(
      () =>
        window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
    );
  const steps0 = await steps();
  let t = await tabAt('Beta.pdf');
  await lift(await thumb(2));
  await go(t.x, t.y);
  check((await front()) === 'Alpha.pdf', "a tab only passed over doesn't open");
  check((await label()) === 'Copy page 2', 'over it: Copy', await label());
  check(
    !!(await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
        'Beta.pdf'
    )),
    'held over it, the document comes to the front'
  );
  check(
    !!(await until(() => window.__drag.thumbs().length >= 3)),
    'with its thumbnails open'
  );
  await sleep(500);
  let to = await thumb(3);
  await go(to.x, to.top + 4);
  await page.mouse.up();
  await are([500, 501, 401, 502, 503, 504], 'the page goes where it is let go');
  check(
    !!(await said('Copied page 2 from Alpha.pdf')),
    'and it says so',
    (await toasts()).join(' | ')
  );
  await undo();
  await are(B, 'Undo takes it out');
  await show('Alpha.pdf');
  check(
    (await steps()) === steps0 && (await pages()).join() === A.join(),
    'the first document has not changed'
  );

  // Shift moves: two documents changed, one Undo button for both
  await clearToasts();
  t = await tabAt('Beta.pdf');
  await lift(await thumb(3));
  await page.keyboard.down('Shift');
  await go(t.x, t.y);
  await until(
    () =>
      document.querySelector('.tab.is-active .tab-label').textContent ===
        'Beta.pdf' && window.__drag.thumbs().length >= 3
  );
  await sleep(500);
  to = await thumb(1);
  await go(to.x, to.top + 4);
  check((await label()) === 'Move page 3', 'with Shift: Move', await label());
  await page.mouse.up();
  await page.keyboard.up('Shift');
  check(
    !!(await said('Moved page 3 from Alpha.pdf')),
    'it says Moved',
    (await toasts()).join(' | ')
  );
  await are([402, ...B], 'moved to the start of the other document');
  const inAlpha = await page.evaluate(() => {
    const { viewer } = window.__acro;
    const id = [...document.querySelectorAll('.tab')].find(
      (t) => t.querySelector('.tab-label').textContent === 'Alpha.pdf'
    ).dataset.tab;
    return viewer.pageSizes(id).map((s) => Math.round(s.width));
  });
  check(
    inAlpha.join() === A.filter((w) => w !== 402).join(),
    'and it has left the first',
    inAlpha.join(' ')
  );
  await page.evaluate(() =>
    [...document.querySelectorAll('#toasts .toast')]
      .find((t) => t.textContent.includes('Moved'))
      ?.querySelector('button')
      ?.click()
  );
  await sleep(300);
  await show('Alpha.pdf');
  await are(A, "the message's Undo brings it back there");
  await show('Beta.pdf');
  await are(B, 'and takes it out here');

  // Quickly on the tab: at the end
  await show('Alpha.pdf');
  t = await tabAt('Beta.pdf');
  await lift(await thumb(1));
  await go(t.x, t.y, 3);
  await page.mouse.up();
  await until(
    () =>
      document.querySelector('.tab.is-active .tab-label').textContent ===
      'Beta.pdf'
  );
  await are([...B, 400], 'let go on the tab, it goes at the end');
  await undo();
  await are(B, 'Undo');

  // Given up: the first document comes back
  await show('Alpha.pdf');
  for (const how of ['Esc', 'let go over the page']) {
    t = await tabAt('Beta.pdf');
    await lift(await thumb(1));
    await go(t.x, t.y, 3);
    await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
        'Beta.pdf'
    );
    await sleep(600);
    await go(700, 500);
    if (how === 'Esc') await page.keyboard.press('Escape');
    await page.mouse.up();
    await sleep(400);
    check(
      (await front()) === 'Alpha.pdf',
      `${how}: the first document is back in front`,
      await front()
    );
  }
  await show('Beta.pdf');
  check((await pages()).join() === B.join(), 'nothing was added');

  // The tab bar's empty part: a new document
  await show('Alpha.pdf');
  await clearToasts();
  await lift(await thumb(4));
  const bar = await page.evaluate(() => {
    const r = document.querySelector('.tb-drag').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await go(bar.x, bar.y || 18);
  check(
    (await label()) === 'New document from page 4',
    'over the empty tab bar: a new document',
    await label()
  );
  await page.mouse.up();
  check(
    !!(await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
          'Alpha (page 4).pdf' && window.__drag.pages().join() === '403'
    )),
    'it opens as Alpha (page 4).pdf',
    `${await front()}: ${(await pages()).join(' ')}`
  );
  await page.keyboard.down(MOD);
  await page.keyboard.press('w');
  await page.keyboard.up(MOD);
  await sleep(500);
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg button')]
      .find((b) => /don.t save/i.test(b.textContent))
      ?.click()
  );
  await sleep(500);
  check(
    (await tabs()).length === 2,
    'two documents again',
    (await tabs()).join(' | ')
  );
});

await part('out', async () => {
  await show('Alpha.pdf');
  await thumbnails(true);
  const steps = () =>
    page.evaluate(
      () =>
        window.__acro.undoState(window.__acro.viewer.current)?.undo.length ?? 0
    );
  const steps0 = await steps();
  let n = log().length;
  await lift(await thumb(2));
  await go(W - 2, 400);
  await go(W + 60, 420);
  let file = await dragged(n);
  check(!!file, 'out of the window, the system drag starts');
  check(
    basename(file ?? '') === 'Alpha (page 2).pdf',
    'named after the document and page',
    basename(file ?? '')
  );
  check(file && (await widths(file)).join() === '401', 'a PDF of that page');
  check(!(await label()), 'the window has let go of it');
  await page.mouse.up();
  await sleep(300);
  check(
    (await pages()).join() === A.join() && (await steps()) === steps0,
    'the document has not changed'
  );

  // Back in: where it's dropped, as pages of this document
  n = log().length;
  await lift(await thumb(2));
  await go(W + 60, 420);
  file = await dragged(n);
  check(!!file, 'again (the same copy is used)');
  const to = await thumb(4);
  const before = (await tabs()).length;
  await dragIn('dragEnter', [file], W - 5, 400);
  await dragIn('dragOver', [file], to.x, to.bottom - 4);
  check(
    await page.evaluate(
      () =>
        !!document.querySelector('.page-drop-line') &&
        !document.body.classList.contains('is-dragging')
    ),
    'dragged back in, the line shows, not "Drop to open"'
  );
  await dragIn('drop', [file], to.x, to.bottom - 4);
  await are(
    [400, 402, 403, 401, 404, 405, 406, 407],
    'dropped there, the page moves'
  );
  check((await tabs()).length === before, "and it isn't opened as a file");
  await page.mouse.up();
  await undo();
  await are(A, 'Undo');

  // Over another document's tab on the way back
  n = log().length;
  await lift(await thumb(1));
  await go(W + 60, 420);
  file = await dragged(n);
  const t = await tabAt('Beta.pdf');
  await dragIn('dragEnter', [file], W - 5, 300);
  await dragIn('dragOver', [file], t.x, t.y);
  check(
    !!(await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
          'Beta.pdf' && window.__drag.thumbs().length >= 3
    )),
    'held over a tab on its way back, that document opens'
  );
  await sleep(500);
  const at = await thumb(2);
  await dragIn('dragOver', [file], at.x, at.top + 4);
  await dragIn('drop', [file], at.x, at.top + 4);
  await are([500, 400, 501, 502, 503, 504], 'and the page is copied there');
  await page.mouse.up();
  await undo();
  await are(B, 'Undo');

  // Another file dragged in later is a file again
  await dragIn('dragEnter', [extra], 600, 400);
  await dragIn('dragOver', [extra], 600, 400);
  check(
    await page.evaluate(() => document.body.classList.contains('is-dragging')),
    'a file dragged in afterwards is a file: Drop to open'
  );
  await dragIn('dragCancel', [extra], 600, 400);
  await sleep(200);

  // Too soon
  await show('Alpha.pdf');
  await clearToasts();
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    window.__export = v.exportBytes;
    v.exportBytes = async function (...a) {
      await new Promise((r) => setTimeout(r, 1200));
      return window.__export.apply(this, a);
    };
  });
  n = log().length;
  await lift(await thumb(5));
  await go(W + 60, 420);
  await page.mouse.up();
  check(
    !!(await said("The pages weren't ready yet")),
    'let go before the copy is ready: it says so',
    (await toasts()).join(' | ')
  );
  check(log().length === n, 'and nothing was dragged');
  await sleep(1600);
  await page.evaluate(() => {
    delete window.__acro.viewer.exportBytes;
  });
  await lift(await thumb(5));
  await go(W + 60, 420);
  file = await dragged(n);
  check(file && (await widths(file)).join() === '404', 'the next try works');
  await page.mouse.up();

  // Left in the window: its copy doesn't stay behind
  await lift(await thumb(6));
  await go(700, 400);
  await sleep(1200);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await sleep(500);
  const share = join(TMP, 'Paperwing Share');
  const left = existsSync(share)
    ? readdirSync(share).flatMap((d) => readdirSync(join(share, d)))
    : [];
  check(
    !left.includes('Alpha (page 6).pdf'),
    'pages that stay in the window leave no copy behind'
  );
});

await part('redactions', async () => {
  await show('Alpha.pdf');
  await thumbnails(true);
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const id = v.docIdOf(v.current);
    const rect = {
      origin: { x: 50, y: 290 },
      size: { width: 260, height: 50 },
    };
    v.cap('annotation').forDocument(id).createAnnotation(6, {
      id: crypto.randomUUID(),
      type: 28,
      pageIndex: 6,
      rect,
      segmentRects: [],
      color: '#000000',
      opacity: 1,
      created: new Date(),
    });
  });
  await sleep(800);
  let n = log().length;
  await lift(await thumb(2));
  await go(W + 60, 420);
  check(!!(await dragged(n)), 'a page with no mark on it goes without asking');
  await page.mouse.up();
  n = log().length;
  await lift(await thumb(7));
  await go(W + 60, 420);
  const asks = await until(() =>
    document.querySelector('.dlg')?.textContent.includes('Apply redactions?')
  );
  check(!!asks, "a page whose mark isn't applied: it asks");
  await page.mouse.up();
  check(log().length === n, 'and nothing has left');
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg button')]
      .find((b) => /^Apply and/.test(b.textContent))
      ?.click()
  );
  check(
    !!(await said('Drag the pages out again')),
    'applied, it says to drag again',
    (await toasts()).join(' | ')
  );
  await sleep(1200);
  await lift(await thumb(7));
  await go(W + 60, 420);
  const file = await dragged(n);
  await page.mouse.up();
  check(!!file, 'now it goes');
  if (file) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await getDocument({ data: new Uint8Array(readFileSync(file)) })
      .promise;
    const text = (await (await doc.getPage(1)).getTextContent()).items
      .map((i) => i.str)
      .join(' ');
    check(
      text.includes('Alpha 7') && !text.includes(SECRET),
      'without the text that was under the mark',
      text
    );
  }
  await undo();
  await undo();
  await sleep(500);
});

await part('organize', async () => {
  await show('Beta.pdf');
  await closeTool();
  await show('Alpha.pdf');
  await pickTool('Organize pages');
  await until(() => document.querySelectorAll('.og-cell').length === 8);
  await sleep(800);
  const settled = (count) =>
    until(
      (count) =>
        [...document.querySelectorAll('.og-cell')].filter(
          (c) => c.getClientRects().length
        ).length === count && !document.querySelector('.og.is-busy'),
      count
    );
  let to = await cell(3);
  await lift(await cell(1));
  await go(to.right - 3, to.y);
  check(
    await page.evaluate(
      () =>
        !!document.querySelector('.og-cell.is-lifted') &&
        !document.querySelector('.og-line.is-on')
    ),
    'in the grid the other pages make room'
  );
  await page.keyboard.down(COPY);
  await sleep(100);
  check(
    await page.evaluate(
      () =>
        !document.querySelector('.og-cell.is-lifted') &&
        !!document.querySelector('.og-line.is-on')
    ),
    `with ${COPY} the pages stay and a line shows`
  );
  await page.keyboard.up(COPY);
  await sleep(100);
  await page.mouse.up();
  await are(
    [401, 402, 400, 403, 404, 405, 406, 407],
    'let go without it, the page moves'
  );
  await undo();
  await settled(8);
  to = await cell(3);
  await page.keyboard.down(COPY);
  await lift(await cell(1));
  await go(to.right - 3, to.y);
  await page.mouse.up();
  await page.keyboard.up(COPY);
  await are(
    [400, 401, 402, 400, 403, 404, 405, 406, 407],
    `with ${COPY} it's copied`
  );
  await settled(9);
  await undo();
  await settled(8);

  // To the other document's thumbnails, then into its grid
  let t = await tabAt('Beta.pdf');
  const first = await cell(1);
  await page.mouse.click(first.x, first.y);
  await page.keyboard.down('Shift');
  const second = await cell(2);
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up('Shift');
  await lift(await cell(2));
  await go(t.x, t.y);
  await until(
    () =>
      document.querySelector('.tab.is-active .tab-label').textContent ===
        'Beta.pdf' && window.__drag.thumbs().length >= 3
  );
  await sleep(500);
  const at = await thumb(2);
  await go(at.x, at.top + 4);
  check(
    (await label()) === 'Copy 2 pages',
    'two pages from the grid',
    await label()
  );
  await page.mouse.up();
  await are(
    [500, 400, 401, 501, 502, 503, 504],
    'go among the other document’s thumbnails'
  );
  await undo();
  await are(B, 'Undo');
  await pickTool('Organize pages');
  await settled(5);
  await show('Alpha.pdf');
  await settled(8);
  t = await tabAt('Beta.pdf');
  await lift(await cell(2));
  await go(t.x, t.y);
  await until(
    () =>
      document.querySelector('.tab.is-active .tab-label').textContent ===
      'Beta.pdf'
  );
  await sleep(700);
  to = await cell(4);
  await go(to.left + 3, to.y);
  await page.mouse.up();
  await are([500, 501, 502, 400, 401, 503, 504], 'and into its grid');
  check(
    (await page.evaluate(
      () =>
        [...document.querySelectorAll('.og-cell.is-selected')].filter(
          (c) => c.getClientRects().length
        ).length
    )) === 2,
    'where they are selected'
  );
  await undo();
  await are(B, 'Undo');

  // Out of the window from the grid
  await show('Alpha.pdf');
  const n = log().length;
  await lift(await cell(2));
  await go(-40, 500);
  const file = await dragged(n);
  await page.mouse.up();
  check(
    basename(file ?? '') === 'Alpha (2 pages).pdf' &&
      (await widths(file)).join() === '400,401',
    'out of the window: a PDF of the two',
    basename(file ?? '')
  );
  check(
    await page.evaluate(() => !document.querySelector('.og-cell.is-lifted')),
    'and the grid is as it was'
  );
});

await part('menu', async () => {
  const menu = async (n, item) => {
    const t = await thumb(n);
    await page.mouse.click(t.x, t.y, { button: 'right' });
    await sleep(250);
    const got = await page.evaluate((item) => {
      const all = [...document.querySelectorAll('.popover .menu-item')];
      const b = all.find((b) => b.textContent.trim() === item);
      if (b && !b.disabled) b.click();
      return {
        ok: !!b && !b.disabled,
        all: all.map(
          (b) => b.textContent.trim() + (b.disabled ? ' (off)' : '')
        ),
      };
    }, item);
    if (!got.ok) await page.keyboard.press('Escape');
    return got;
  };
  for (const name of ['Beta.pdf', 'Alpha.pdf']) {
    await show(name);
    await closeTool();
    await sleep(300);
    await thumbnails(true);
    // (one page, none selected from before)
    const first = await thumb(1);
    await page.mouse.click(first.x, first.y);
    await sleep(300);
  }
  if (!only) {
    // (the grid's Copy, in the part before, wasn't used: nothing held yet)
    const off = await menu(1, 'Paste after');
    check(
      off.all.includes('Paste after (off)'),
      'nothing copied: Paste is off',
      off.all.join(' | ')
    );
  }
  check((await menu(2, 'Copy')).ok, 'Copy in the menu');
  check(!!(await said('Copied 1 page')), 'says so');
  await show('Beta.pdf');
  check(
    (await menu(1, 'Paste 1 page after')).ok,
    'Paste in the other document'
  );
  await are([500, 401, 501, 502, 503, 504], 'after the page clicked');
  await undo();
  await are(B, 'Undo');
  await show('Alpha.pdf');
  check((await menu(3, 'Cut')).ok, 'Cut');
  await are(
    A.filter((w) => w !== 402),
    'takes the page out'
  );
  await menu(1, 'Paste 1 page after');
  await are(
    [400, 402, 401, 403, 404, 405, 406, 407],
    'and Paste puts it elsewhere'
  );
  await undo();
  await undo();
  await are(A, 'Undo, twice');
});

await part('files', async () => {
  await show('Beta.pdf');
  await closeTool();
  await thumbnails(true);
  await clearToasts();
  const count = (await tabs()).length;
  let at = await thumb(2);
  const drop = async (files, x, y) => {
    await dragIn('dragEnter', files, x, y);
    await dragIn('dragOver', files, x, y);
    await dragIn('drop', files, x, y);
  };
  await drop([extra, picture, notes], at.x, at.top + 4);
  await until(() => window.__drag.pages().length === 8);
  let now = await pages();
  check(
    now[0] === 500 &&
      now[1] === 600 &&
      now[2] === 601 &&
      now.slice(4).join() === '501,502,503,504',
    'a PDF and a picture on the thumbnails go in there, in order',
    now.join(' ')
  );
  check(
    !!(await said('Skipped: Notes.txt')),
    'the text file is named as left out',
    (await toasts()).join(' | ')
  );
  check((await tabs()).length === count, 'nothing else opened');
  await undo();
  await are(B, 'Undo');
  await clearToasts();
  at = await thumb(2);
  await drop([locked], at.x, at.top + 4);
  check(
    !!(await said("Couldn't add Locked.pdf (password-protected)")),
    'a protected PDF is named, not the open document',
    (await toasts()).join(' | ')
  );
  check((await pages()).join() === B.join(), 'and nothing changes');

  await pickTool('Organize pages');
  await until(
    () =>
      [...document.querySelectorAll('.og-cell')].filter(
        (c) => c.getClientRects().length
      ).length === 5
  );
  await sleep(700);
  const c = await cell(3);
  await dragIn('dragEnter', [extra], c.left + 3, c.y);
  await dragIn('dragOver', [extra], c.left + 3, c.y);
  check(
    await page.evaluate(() => !!document.querySelector('.og-line.is-on')),
    'on the grid a line shows where'
  );
  await dragIn('drop', [extra], c.left + 3, c.y);
  await are([500, 501, 600, 601, 502, 503, 504], 'and the pages go in there');
  await undo();
  await are(B, 'Undo');
  // Below the last page (beside the thumbnails): the end
  await sleep(600);
  const last = await cell(5);
  await dragIn('dragEnter', [extra], last.right - 10, last.y + 260);
  await dragIn('dragOver', [extra], last.right - 10, last.y + 260);
  await dragIn('drop', [extra], last.right - 10, last.y + 260);
  await are([...B, 600, 601], 'in the empty space, at the end');
  await undo();
  await are(B, 'Undo');
  await closeTool();
});

await part('extract', async () => {
  await show('Beta.pdf');
  await closeTool();
  await pickTool('Organize pages');
  await until(
    () =>
      [...document.querySelectorAll('.og-cell')].filter(
        (c) => c.getClientRects().length
      ).length === 5
  );
  await sleep(500);
  const second = await cell(2);
  await page.mouse.click(second.x, second.y);
  const panel = (fn, arg) => page.evaluate(fn, arg);
  const openExtract = () =>
    panel(() =>
      [...document.querySelectorAll('#left-panel [data-task="extract"]')]
        .find((b) => b.getClientRects().length)
        ?.click()
    );
  const tick = () =>
    panel(() => {
      const box = [...document.querySelectorAll('#left-panel .tp-check')].find(
        (l) =>
          l.getClientRects().length &&
          l.textContent.includes('Delete the pages afterwards')
      );
      box?.querySelector('input').click();
      return !!box;
    });
  const run = () =>
    panel(() =>
      [...document.querySelectorAll('#left-panel button')]
        .find((b) => b.getClientRects().length && b.textContent === 'Extract')
        ?.click()
    );
  await openExtract();
  await sleep(300);
  check(await tick(), 'Extract pages offers Delete the pages afterwards');
  await run();
  check(
    !!(await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
          'Beta (page 2).pdf' && window.__drag.pages().join() === '501'
    )),
    'the page opens in a new tab'
  );
  await sleep(1200);
  await show('Beta.pdf');
  await are([500, 502, 503, 504], 'and has left the document');
  await undo();
  await are(B, 'Undo brings it back');
  // As files: deleted once they're saved
  const two = await cell(1);
  await page.mouse.click(two.x, two.y);
  await page.keyboard.down('Shift');
  const three = await cell(3);
  await page.mouse.click(three.x, three.y);
  await page.keyboard.up('Shift');
  await sleep(200);
  await panel(() =>
    [...document.querySelectorAll('#left-panel button')]
      .find(
        (b) => b.getClientRects().length && b.textContent === 'One PDF per page'
      )
      ?.click()
  );
  await run();
  await are([503, 504], 'one PDF per page: they go once the ZIP is saved');
  // (the harness keeps downloads in the profile, under names of their own)
  const zips = readdirSync(join(profile, 'downloads')).filter(
    (f) =>
      readFileSync(join(profile, 'downloads', f)).toString('latin1', 0, 2) ===
      'PK'
  );
  check(zips.length === 1, 'the ZIP is there');
  await undo();
  await are(B, 'Undo');
  // The Extract pages tool: the same choice
  await closeTool();
  await pickTool('Extract pages');
  const typed = () =>
    panel(
      () =>
        [...document.querySelectorAll('#left-panel input[type="text"]')].find(
          (i) => i.getClientRects().length && !i.closest('.lp-search')
        )?.value
    );
  await until(() =>
    [...document.querySelectorAll('#left-panel .tp-check')].some(
      (l) => l.getClientRects().length
    )
  );
  await panel(() => {
    const i = [
      ...document.querySelectorAll('#left-panel input[type="text"]'),
    ].find((i) => i.getClientRects().length && !i.closest('.lp-search'));
    i.value = '2, 4';
    i.dispatchEvent(new Event('input', { bubbles: true }));
    i.dispatchEvent(new Event('change', { bubbles: true }));
  });
  check(await tick(), 'the Extract pages tool offers it too');
  await panel(() =>
    [...document.querySelectorAll('#left-panel button')]
      .find(
        (b) =>
          b.getClientRects().length &&
          b.textContent.trim() === 'Extract pages' &&
          !b.classList.contains('lp-tool')
      )
      ?.click()
  );
  await are([500, 502, 504], 'its pages leave once their file is saved');
  check((await typed()) === '', 'and their numbers are cleared', await typed());
  await undo();
  await are(B, 'Undo');
  await closeTool();
});

await part('restored', async () => {
  // Tabs from the last session: a document loads when it's first shown
  await app.close();
  const again = join(root, 'again');
  mkdirSync(again);
  const env = { PAPERWING_DRAG_DRY_RUN: '1' };
  app = await launch({ profile: again, args: [alpha], env });
  await begin(app, again);
  await until(() => window.__drag.pages().length === 8);
  await app.openFile(beta);
  await until(() => window.__drag.pages().length === 5);
  await show('Alpha.pdf');
  await sleep(1500);
  await app.close();
  for (const how of ['held over', 'let go on']) {
    // (a profile each: the first one's changes would come back as recovered)
    const mine = join(root, how);
    cpSync(again, mine, { recursive: true });
    app = await launch({ profile: mine, env });
    await begin(app, mine);
    check(
      !!(await until(() => window.__drag.pages().length === 8)) &&
        (await tabs()).join() === 'Alpha.pdf,Beta.pdf',
      'both tabs are back',
      (await tabs()).join(' | ')
    );
    await thumbnails(true);
    const t = await tabAt('Beta.pdf');
    await lift(await thumb(1));
    await go(t.x, t.y, 3);
    if (how === 'held over') {
      check(
        !!(await until(() => window.__drag.pages().length === 5)) &&
          !!(await until(() => window.__drag.thumbs().length >= 3)),
        'held over the other tab, its document loads, with its thumbnails'
      );
      await sleep(500);
      const to = await thumb(2);
      await go(to.x, to.top + 4);
      await page.mouse.up();
      await are([500, 400, 501, 502, 503, 504], 'and takes the page');
      await undo();
      await are(B, 'Undo');
      await show('Alpha.pdf');
      await sleep(1000);
    } else {
      await page.mouse.up();
      await are(
        [...B, 400],
        'let go on its tab at once: at its end, once loaded'
      );
    }
    await app.close();
  }
});

const bad = errors.filter(
  // (a thumbnail's picture drawn again before it loaded; the locked file;
  // GitHub refusing the update check from a busy CI machine)
  (e) =>
    !/status of 403|ERR_FILE_NOT_FOUND|EncryptedPDFError|is encrypted/i.test(e)
);
check(!bad.length, 'no errors in the app', bad.slice(0, 3).join(' | '));
await app.close().catch(() => {});
await tidy(root);
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
