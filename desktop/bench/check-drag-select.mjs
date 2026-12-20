/**
 * Selecting text by dragging, in the desktop app with the real pointer, on
 * pages whose files draw their text out of order (as a page printed from a
 * web page does: boxed notes, list numbers and key labels drawn after the
 * rest), in two columns that don't line up, and in a table:
 *  - a drag down the page takes in each line as the pointer reaches it, in
 *    the order they're on the page (never skips a line, never jumps back)
 *  - what's copied (Ctrl+C) is that text, in that order, the key labels in
 *    their place on their line
 *  - the highlight is a box per line, not blocks across lines
 *  - past the end of a short line: to the end of that line
 *  - dragged up instead: the same text
 *  - double click: the word; triple click: the line, labels and all
 *  - Highlight from the selection's menu marks each selected line
 *  - in the left of two columns, down to its last line: only that column,
 *    moving a pixel at a time, never a word of the other column
 *  - along a table's row: that row
 *  - from the end of one page onto the next: both
 *  - held at the foot of the view (or below it): the view scrolls on and the
 *    selection goes on with it onto the next page; at the top, up onto the
 *    page before; let go, it stops
 *   node bench/check-drag-select.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

// --- the file -------------------------------------------------------------
const W = 500;
const H = 700;
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const text = (pg, s, x, top, size = 11, f = font) =>
  pg.drawText(s, { x, y: H - top - size, size, font: f });

// Page 1: drawn out of order
const p1 = doc.addPage([W, H]);
text(p1, 'Turn update checks off', 40, 50, 18, bold);
text(p1, 'Under Startup, turn off Check for updates.', 80, 122, 12);
text(
  p1,
  'Paperwing then never goes online to look for new versions. You',
  40,
  150
);
text(p1, 'can still check any time.', 40, 166);
text(p1, 'After an update', 40, 330, 16, bold);
text(p1, 'The first time the new version starts, a notice says so.', 40, 360);
text(p1, 'You can read it again later.', 40, 376);
// the boxed note, drawn after what's under it
p1.drawRectangle({
  x: 40,
  y: H - 300,
  width: 420,
  height: 100,
  color: rgb(0.93, 0.95, 1),
});
text(p1, 'Managed by your organization', 56, 212, 12, bold);
text(
  p1,
  'Where an organization manages Paperwing, it may turn update',
  56,
  236
);
text(p1, 'checks off for everyone.', 56, 252);
// the list numbers, one under the other
text(p1, '1', 62, 100, 12, bold);
text(p1, '2', 62, 122, 12, bold);
// the first list line, and its key labels last
text(p1, 'Choose Menu', 80, 100, 12);
text(p1, 'or', 188, 100, 12);
text(p1, 'Ctrl', 158, 100, 11);
text(p1, 'K', 206, 100, 11);
const p1Text = [
  'Turn update checks off',
  '1 Choose Menu Ctrl or K',
  '2 Under Startup, turn off Check for updates.',
  'Paperwing then never goes online to look for new versions. You',
  'can still check any time.',
  'Managed by your organization',
  'Where an organization manages Paperwing, it may turn update',
  'checks off for everyone.',
  'After an update',
  'The first time the new version starts, a notice says so.',
  'You can read it again later.',
];

// Page 2: two columns whose lines don't line up
const p2 = doc.addPage([W, H]);
text(p2, 'Two columns side by side', 40, 40, 16, bold);
for (let k = 0; k < 16; k++)
  text(p2, `left column line ${k} goes on`, 40, 90 + 14 * k, 10);
for (let k = 0; k < 15; k++)
  text(p2, `right column line ${k} goes on`, 270, 95 + 15 * k, 10);

// Page 3: a table drawn row by row
const p3 = doc.addPage([W, H]);
text(p3, 'A table', 40, 40, 16, bold);
for (let r = 0; r < 4; r++)
  for (let c = 0; c < 3; c++)
    text(p3, `row ${r} cell ${c}`, 40 + 150 * c, 90 + 22 * r, 11);

const tmp = mkdtempSync(
  join(process.env.BENCH_TMP || process.env.TEMP || '.', 'pw-drag-')
);
const file = join(tmp, 'drag-select.pdf');
writeFileSync(file, await doc.save());

// --- the app ----------------------------------------------------------------
const app = await launch({ args: [file] });
const p = app.page;
p.on('dialog', (d) => d.dismiss().catch(() => {}));
for (let i = 0; i < 120; i++) {
  if (
    await p.evaluate(
      () =>
        !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
    )
  )
    break;
  await sleep(250);
}
const cdp = await p.target().createCDPSession();
const MOD = process.platform === 'darwin' ? 4 : 2;
const key = async (k, code, modifiers = 0) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await cdp.send('Input.dispatchKeyEvent', { type, key: k, code, modifiers });
  await sleep(300);
};
await p.evaluate(() => {
  window.__copied = [];
  const write = navigator.clipboard.writeText.bind(navigator.clipboard);
  navigator.clipboard.writeText = (t) => {
    window.__copied.push(t);
    return write(t).catch(() => {});
  };
});

/** Shows page k (0-based) whole and waits for its text boxes */
const showPage = async (k, zoom = 'fit-page') => {
  await p.evaluate(
    (z) => window.__acro.viewer.setZoom(window.__acro.viewer.current, z),
    zoom
  );
  await sleep(500);
  await p.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    k + 1
  );
  await p.waitForFunction(
    (k) => !!window.__acro.pageBox(window.__acro.viewer.current, k),
    { timeout: 20000 },
    k
  );
  await sleep(600);
  const b = await box(k);
  await p.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await p.waitForFunction(
    (k) => {
      const v = window.__acro.viewer;
      return !!v.registry
        .getPlugin('selection')
        .getDocumentState(v.docIds.get(v.current)).geometry[k];
    },
    { timeout: 15000 },
    k
  );
  return box(k);
};
const box = (k) =>
  p.evaluate((k) => {
    const v = window.__acro.viewer;
    const r = window.__acro.pageBox(v.current, k).getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, k: r.width / 500 };
  }, k);
/** Where a phrase is on page k, in points (its first line only) */
const find = (k, phrase) =>
  p.evaluate(
    async ({ k, phrase }) => {
      const v = window.__acro.viewer;
      const doc = v
        .cap('document-manager')
        .getDocument(v.docIds.get(v.current));
      const engine = v.registry.getEngine();
      const glyphs = await engine.getPageGlyphs(doc, doc.pages[k]).toPromise();
      const [t] = await engine
        .getTextSlices(doc, [
          { pageIndex: k, charIndex: 0, charCount: glyphs.length },
        ])
        .toPromise();
      const at = t.indexOf(phrase);
      if (at < 0) return null;
      const gs = glyphs
        .slice(at, at + phrase.length)
        .filter((g) => g.size.width > 0);
      return {
        x0: Math.min(...gs.map((g) => g.origin.x)),
        x1: Math.max(...gs.map((g) => g.origin.x + g.size.width)),
        y: gs[0].origin.y + gs[0].size.height / 2,
        h: gs[0].size.height,
      };
    },
    { k, phrase }
  );
const selected = () =>
  p.evaluate(
    () =>
      new Promise((res) => {
        const v = window.__acro.viewer;
        const s = v.cap('selection').forDocument(v.docIds.get(v.current));
        const st = s.getState?.();
        if (!st?.selection) return res('');
        try {
          s.getSelectedText().wait(
            (t) => res(t.join('\n')),
            () => res(null)
          );
        } catch {
          res(null);
        }
        setTimeout(() => res(null), 3000);
      })
  );
const rects = (k) =>
  p.evaluate((k) => {
    const v = window.__acro.viewer;
    const st = v.registry
      .getPlugin('selection')
      .getDocumentState(v.docIds.get(v.current));
    return (st.rects[k] ?? []).map((r) => ({
      x: r.origin.x,
      y: r.origin.y,
      w: r.size.width,
      h: r.size.height,
    }));
  }, k);
const clear = async (b) => {
  await p.mouse.click(b.x + 3, b.y + 3);
  await key('Escape', 'Escape');
  await sleep(200);
};
const scr = (b, x, y) => [b.x + x * b.k, b.y + y * b.k];

// --- page 1: drawn out of order -------------------------------------------
{
  let b = await showPage(0);
  const start = await find(0, 'Turn update');
  check(!!start, 'the page has its text');
  // Lines from top to bottom, each passed at its middle and past its end
  const tops = [];
  for (const l of p1Text) {
    const f = await find(0, l.split(' ').slice(-2).join(' '));
    if (f) tops.push(f);
    else console.log('   (no', JSON.stringify(l), 'on the page)');
  }
  await p.mouse.move(...scr(b, start.x0 - 1, start.y));
  await p.mouse.down();
  let prev = '';
  let skips = 0;
  let back = 0;
  const seen = [];
  for (const f of tops) {
    for (const x of [(f.x0 + f.x1) / 2, Math.min(W - 10, f.x1 + 30)]) {
      await p.mouse.move(...scr(b, x, f.y), { steps: 3 });
      await sleep(100);
      const t = norm(await selected());
      if (!t.startsWith(prev)) {
        back++;
        console.log(
          '   went back at',
          Math.round(x),
          Math.round(f.y),
          '…' + t.slice(-50)
        );
      }
      prev = t;
    }
    seen.push(prev);
  }
  await p.mouse.up();
  await sleep(300);
  // each line is in once the pointer has passed it
  const lines = p1Text.map(norm);
  for (let k = 0; k < Math.min(lines.length, seen.length); k++)
    if (!seen[k].endsWith(lines[k])) {
      skips++;
      console.log(
        '   line',
        k,
        'not taken in:',
        JSON.stringify(seen[k].slice(-60))
      );
    }
  check(back === 0, 'a drag down the page never goes back', `${back} times`);
  check(
    skips === 0,
    'each line is taken in as the pointer reaches it',
    `${skips} lines`
  );
  const all = norm(await selected());
  check(
    all === lines.join(' '),
    'the whole selection is the page in reading order',
    JSON.stringify(all)
  );
  // copied
  await p.evaluate(() => (window.__copied = []));
  await key('c', 'KeyC', MOD);
  await sleep(400);
  const copied = await p.evaluate(() => window.__copied.at(-1) ?? null);
  check(
    norm(copied) === lines.join(' '),
    'Ctrl+C copies it in that order',
    JSON.stringify(copied)
  );
  check(
    /1 Choose Menu Ctrl or K\s*\r?\n/.test(copied ?? '') &&
      /\n\s*2 Under Startup/.test(copied ?? ''),
    'key labels in their place on their line, a line break between lines',
    JSON.stringify((copied ?? '').slice(0, 90))
  );
  // the highlight: a box per line
  const rs = await rects(0);
  const tall = rs.filter((r) => r.h > 30);
  if (tall.length) console.log('   tall boxes', JSON.stringify(tall));
  check(
    rs.length >= lines.length && tall.length === 0,
    'the highlight is a box per line, none across lines',
    `${rs.length} boxes, ${tall.length} taller than a line`
  );
  await clear(b);

  // dragged up: the same
  const endL = await find(0, 'again later.');
  await p.mouse.move(...scr(b, endL.x1 + 1, endL.y));
  await p.mouse.down();
  await p.mouse.move(...scr(b, 250, 200), { steps: 6 });
  await p.mouse.move(...scr(b, start.x0 - 1, start.y), { steps: 6 });
  await p.mouse.up();
  await sleep(300);
  check(
    norm(await selected()) === lines.join(' '),
    'dragged up instead: the same text',
    JSON.stringify(norm(await selected()).slice(0, 80))
  );
  await clear(b);

  // past the end of a short line: its end
  const para = await find(0, 'Paperwing then');
  const short = await find(0, 'any time.');
  await p.mouse.move(...scr(b, para.x0 - 1, para.y));
  await p.mouse.down();
  await p.mouse.move(...scr(b, 300, short.y), { steps: 6 });
  await p.mouse.move(...scr(b, 420, short.y), { steps: 6 });
  await sleep(150);
  const t1 = norm(await selected());
  await p.mouse.up();
  check(
    t1 === norm(p1Text[3] + ' ' + p1Text[4]),
    'past the end of a short line: to the end of that line',
    JSON.stringify(t1)
  );
  await clear(b);

  // double and triple click
  const word = await find(0, 'Startup');
  const wx = (word.x0 + word.x1) / 2;
  await p.mouse.click(...scr(b, wx, word.y), { count: 2 });
  await sleep(300);
  check(
    norm(await selected()).replace(/[,.]$/, '') === 'Startup',
    'double click: the word',
    JSON.stringify(norm(await selected()))
  );
  await clear(b);
  const menuW = await find(0, 'Menu');
  const mx = (menuW.x0 + menuW.x1) / 2;
  await p.mouse.click(...scr(b, mx, menuW.y), { count: 3 });
  await sleep(300);
  const tl = norm(await selected());
  check(
    tl === '1 Choose Menu Ctrl or K',
    'triple click: the line, its labels too',
    JSON.stringify(tl)
  );
  await clear(b);

  // Highlight from the selection's menu
  const before = await p.evaluate(
    () =>
      window.__acro.viewer
        .pageAnnotations(window.__acro.viewer.current, 0)
        .filter((a) => a.type === 9).length
  );
  await p.mouse.move(...scr(b, start.x0 - 1, start.y));
  await p.mouse.down();
  const und = await find(0, 'Check for updates.');
  await p.mouse.move(...scr(b, 300, 110), { steps: 4 });
  await p.mouse.move(...scr(b, und.x1 + 1, und.y), { steps: 4 });
  await p.mouse.up();
  await sleep(600);
  const labels = await p.evaluate(() =>
    [
      ...window.__acro.viewer
        .shadow()
        .querySelectorAll('button, [role="button"]'),
    ]
      .filter((x) => x.getClientRects().length)
      .map((x) => x.getAttribute('aria-label') || x.getAttribute('title'))
      .filter(Boolean)
  );
  const hl = labels.find((l) => /^highlight/i.test(l));
  if (hl)
    await p.evaluate((label) => {
      const x = [
        ...window.__acro.viewer
          .shadow()
          .querySelectorAll('button, [role="button"]'),
      ].find(
        (x) =>
          (x.getAttribute('aria-label') === label ||
            x.getAttribute('title') === label) &&
          x.getClientRects().length
      );
      x?.click();
    }, hl);
  await sleep(800);
  const made = await p.evaluate(() => {
    const list = window.__acro.viewer
      .pageAnnotations(window.__acro.viewer.current, 0)
      .filter((a) => a.type === 9);
    const a = list.at(-1);
    const r = a?.segmentRects ?? [];
    return {
      count: list.length,
      lines: r.length,
      tall: r.filter((q) => q.size.height > 30).length,
      text: a?.custom?.text ?? '',
    };
  });
  check(
    !!hl && made.count === before + 1 && made.lines === 3 && made.tall === 0,
    'Highlight from the menu marks each selected line',
    JSON.stringify({ button: hl, ...made, labels: hl ? undefined : labels })
  );
  check(
    norm(made.text) === norm(p1Text.slice(0, 3).join(' ')),
    'and notes the text in reading order',
    JSON.stringify(made.text)
  );
  await key('z', 'KeyZ', MOD);
  await clear(b);
}

// --- page 2: two columns -----------------------------------------------------
{
  const b = await showPage(1);
  const first = await find(1, 'left column line 0');
  const last = await find(1, 'left column line 15 goes on');
  await p.mouse.move(...scr(b, first.x0 - 1, first.y));
  await p.mouse.down();
  let crossed = 0;
  let back = 0;
  let prev = '';
  const x = (first.x0 + first.x1) / 2;
  for (let y = first.y; y <= last.y; y += 1) {
    await p.mouse.move(...scr(b, x, y));
    await sleep(25);
    if ((Math.round(y) - Math.round(first.y)) % 3) continue;
    const t = norm(await selected());
    if (t.includes('right')) {
      crossed++;
      if (crossed < 4) console.log('   other column at y', y.toFixed(1));
    }
    if (!t.startsWith(prev.slice(0, -12))) back++;
    prev = t;
  }
  await p.mouse.move(...scr(b, last.x1 + 1, last.y), { steps: 3 });
  await sleep(150);
  const t = norm(await selected());
  await p.mouse.up();
  check(
    crossed === 0,
    'down the left column a pixel at a time: never the other column',
    `${crossed} times`
  );
  check(back === 0, 'and never goes back', `${back} times`);
  const want = Array.from(
    { length: 16 },
    (_, k) => `left column line ${k} goes on`
  ).join(' ');
  check(
    t === want,
    'to the last line of the column: the whole column',
    JSON.stringify(t.slice(-80))
  );
  await clear(b);
}

// --- page 3: a table ---------------------------------------------------------
{
  const b = await showPage(2);
  const a = await find(2, 'row 2 cell 0');
  const z = await find(2, 'row 2 cell 2');
  await p.mouse.move(...scr(b, a.x0 - 1, a.y));
  await p.mouse.down();
  await p.mouse.move(...scr(b, (a.x0 + z.x1) / 2, a.y), { steps: 6 });
  await p.mouse.move(...scr(b, z.x1 + 1, z.y), { steps: 6 });
  await p.mouse.up();
  await sleep(300);
  const t = norm(await selected());
  check(
    t === 'row 2 cell 0 row 2 cell 1 row 2 cell 2',
    'along a table row: that row',
    JSON.stringify(t)
  );
  await clear(b);
}

// --- from one page onto the next ---------------------------------------------
{
  await showPage(0, 0.45);
  await p.evaluate(() =>
    window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
  );
  await sleep(800);
  const b1 = await box(0);
  const b2 = await box(1);
  const from = await find(0, 'The first time');
  const to = await find(1, 'Two columns side by side');
  const visible =
    b2.y + to.y * b2.k < (await p.evaluate(() => innerHeight)) - 10;
  if (!visible)
    console.log('   (the next page is off the window here; skipped)');
  else {
    // (the gap between the pages: halfway between page 1's foot and page 2's
    // top)
    const gapY = (b1.y + b1.h + b2.y) / 2;
    await p.mouse.move(...scr(b1, from.x0 - 1, from.y));
    await p.mouse.down();
    await p.mouse.move(...scr(b1, 250, 600), { steps: 6 });
    await p.mouse.move(b1.x + 200 * b1.k, gapY, { steps: 4 });
    await sleep(200);
    const inGap = norm(await selected());
    await p.mouse.move(...scr(b2, to.x1 + 1, to.y), { steps: 10 });
    await p.mouse.up();
    await sleep(400);
    const t = norm(await selected());
    check(
      inGap ===
        'The first time the new version starts, a notice says so. You can read it again later.',
      'in the gap between pages: to the end of the page, nothing of the next',
      JSON.stringify(inGap)
    );
    check(
      t.startsWith('The first time') &&
        t.endsWith('Two columns side by side') &&
        !t.includes('left column'),
      'from the end of one page onto the next: both',
      JSON.stringify(t)
    );
    await clear(b1);
    // and up from page 2's heading into the gap: that heading only
    await p.mouse.move(...scr(b2, to.x1 + 1, to.y));
    await p.mouse.down();
    await p.mouse.move(b2.x + 200 * b2.k, gapY, { steps: 6 });
    await sleep(200);
    const up = norm(await selected());
    await p.mouse.up();
    check(
      up === 'Two columns side by side',
      'up from the next page into the gap: nothing of the page before',
      JSON.stringify(up)
    );
    await clear(b1);
  }
}

// --- held at the edge of the view: it scrolls, the selection goes on --------
{
  await showPage(0, 'fit-width');
  const view = () =>
    p.evaluate(() => {
      const v = window.__acro.viewer;
      const r = v.scrollArea().getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        y: v.scrollPos(v.current)?.y ?? 0,
      };
    });
  const b1 = await box(0);
  const from = await find(0, 'Turn update');
  let v = await view();
  if (b1.h < v.bottom - v.top + 100)
    console.log('   (the page fits the window here; skipped)');
  else {
    await p.mouse.move(...scr(b1, from.x0 - 1, from.y));
    await p.mouse.down();
    const midX = (v.left + v.right) / 2;
    await p.mouse.move(midX, v.bottom - 60, { steps: 8 });
    await p.mouse.move(midX, v.bottom - 6, { steps: 4 });
    const y0 = (await view()).y;
    await sleep(2500);
    const y1 = (await view()).y;
    const t = norm(await selected());
    check(
      y1 - y0 > 400,
      'held at the foot of the view: it scrolls on',
      `${Math.round(y0)} → ${Math.round(y1)}`
    );
    check(
      t.startsWith('Turn update checks off') &&
        t.includes('Two columns side by side'),
      'and the selection goes on with it onto the next page',
      JSON.stringify(t.slice(0, 60) + ' … ' + t.slice(-60))
    );
    // below the view altogether: on, faster
    await p.mouse.move(midX, v.bottom + 30, { steps: 2 });
    const y2 = (await view()).y;
    await sleep(800);
    const y3 = (await view()).y;
    check(
      y3 - y2 > 300,
      'below the view: on, faster',
      `${Math.round(y2)} → ${Math.round(y3)}`
    );
    await p.mouse.up();
    await sleep(300);
    const after = norm(await selected());
    const y4 = (await view()).y;
    await sleep(600);
    const y5 = (await view()).y;
    check(
      Math.abs(y5 - y4) < 2,
      'let go: it stops',
      `${Math.round(y4)} → ${Math.round(y5)}`
    );
    check(
      after.startsWith('Turn update checks off') &&
        after.includes('left column'),
      'and the selection stays',
      JSON.stringify(after.slice(0, 40) + ' … ' + after.slice(-40))
    );
    const bc = await box(1);
    await clear(bc);
    // up: from page 2's heading, held at the top of the view
    await p.evaluate(() =>
      window.__acro.viewer.goToPage(window.__acro.viewer.current, 2)
    );
    await sleep(800);
    const b2 = await box(1);
    const to = await find(1, 'Two columns side by side');
    v = await view();
    await p.mouse.move(...scr(b2, to.x1 + 1, to.y));
    await p.mouse.down();
    await p.mouse.move(midX, v.top + 6, { steps: 8 });
    const u0 = (await view()).y;
    await sleep(2500);
    const u1 = (await view()).y;
    const up = norm(await selected());
    await p.mouse.up();
    check(
      u0 - u1 > 300,
      'held at the top of the view: it scrolls back',
      `${Math.round(u0)} → ${Math.round(u1)}`
    );
    check(
      up.endsWith('Two columns side by side') &&
        up.includes('You can read it again later.'),
      'and the selection goes up onto the page before',
      JSON.stringify(up.slice(0, 40) + ' … ' + up.slice(-40))
    );
    await clear(await box(1));
  }
}

await app.close();
rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
