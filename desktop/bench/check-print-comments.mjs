/**
 * Comments in print, through the real print dialog (print.ts) and saved
 * with its Save as PDF, as Acrobat's Comments & Forms and Summarize
 * Comments do:
 * - "Document and markups": highlights, shapes and stamps print, note icons
 *   don't, unless "Print note icons" is ticked
 * - "Document and stamps": stamps only; "Document": no comments
 * - Summarize comments, in each layout: the comments with their author,
 *   text and replies; the pages shown with their markups
 *   node bench/check-print-comments.mjs   (SHOTS=folder: screenshots)
 */
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFString,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
} = require('../../node_modules/pdf-lib');
const pdfjs = await import(
  pathToFileURL(
    require.resolve('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs')
  ).href
);

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const until = async (page, fn, arg, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    await sleep(150);
  }
  return null;
};

/* A document with comments of each kind, each drawn in a colour of its
   own, so what printed can be told apart */
const COLORS = {
  highlight: '0.111 0.222 0.333 rg',
  square: '0.444 0.555 0.666 rg',
  stamp: '0.777 0.123 0.456 rg',
};
const BUBBLE = '15.5 1.25 l'; // Paperwing's note icon (viewer-patches.ts)
const doc = await PDFDocument.create();
const helv = await doc.embedFont(StandardFonts.Helvetica);
const ctx = doc.context;
const pages = [doc.addPage([612, 792]), doc.addPage([612, 792])];
pages[0].drawText('SERVICE AGREEMENT', { x: 72, y: 700, size: 14, font: helv });
pages[0].drawText('2. Fees. The client pays within 30 days of each invoice.', {
  x: 72,
  y: 670,
  size: 12,
  font: helv,
});
pages[1].drawText('Schedule A: monthly reporting.', {
  x: 72,
  y: 700,
  size: 12,
  font: helv,
});
const ap = (color, w, h) =>
  ctx.register(
    ctx.stream(`${color} 0 0 ${w} ${h} re f`, { BBox: [0, 0, w, h] })
  );
const add = (page, fields) => {
  const ref = ctx.register(ctx.obj({ Type: 'Annot', F: 4, ...fields }));
  const list = page.node.Annots();
  if (list) list.push(ref);
  else page.node.set(PDFName.of('Annots'), ctx.obj([ref]));
  return ref;
};
const hl = add(pages[0], {
  Subtype: 'Highlight',
  Rect: [72, 666, 400, 682],
  QuadPoints: [72, 682, 400, 682, 72, 666, 400, 666],
  C: [0.8, 0.65, 1],
  Contents: PDFString.of('Can we make this 45 days?'),
  T: PDFString.of('Rohan'),
  M: PDFString.of('D:20261208100000Z'),
  NM: PDFString.of('aaaaaaaa-0000-4000-8000-000000000001'),
  AP: { N: ap(COLORS.highlight, 328, 16) },
});
add(pages[0], {
  Subtype: 'Text',
  IRT: hl,
  Contents: PDFString.of('Finance agrees.'),
  T: PDFString.of('Sam'),
  M: PDFString.of('D:20261208120000Z'),
  Rect: [72, 666, 88, 682],
  NM: PDFString.of('aaaaaaaa-0000-4000-8000-000000000002'),
});
add(pages[0], {
  Subtype: 'Text',
  F: 28,
  Rect: [520, 690, 544, 714],
  Name: 'Comment',
  C: [1, 0.8, 0.27],
  Contents: PDFString.of('Check the scope against the SOW.'),
  T: PDFString.of('Avery'),
  M: PDFString.of('D:20261207090000Z'),
  NM: PDFString.of('aaaaaaaa-0000-4000-8000-000000000003'),
});
add(pages[0], {
  Subtype: 'Square',
  Rect: [60, 560, 300, 600],
  C: [1, 0, 0],
  T: PDFString.of('Avery'),
  M: PDFString.of('D:20261206080000Z'),
  NM: PDFString.of('aaaaaaaa-0000-4000-8000-000000000004'),
  AP: { N: ap(COLORS.square, 240, 40) },
});
add(pages[1], {
  Subtype: 'Stamp',
  Rect: [380, 600, 540, 650],
  Name: 'Approved',
  T: PDFString.of('Avery'),
  M: PDFString.of('D:20261203080000Z'),
  Contents: PDFString.of('Approved by legal'),
  NM: PDFString.of('aaaaaaaa-0000-4000-8000-000000000005'),
  AP: { N: ap(COLORS.stamp, 160, 50) },
});
const dir = mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-printc-'));
const file = join(dir, 'Agreement.pdf');
require('node:fs').writeFileSync(file, await doc.save());
const saves = mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-printc-out-'));

/** What a saved PDF draws: the marking colours found, its note icons, and
 *  its text */
async function look(path) {
  const bytes = readFileSync(path);
  const d = await PDFDocument.load(bytes);
  let streams = '';
  // (pictures of comments drawn in: forms of their own)
  let forms = 0;
  for (const [, obj] of d.context.enumerateIndirectObjects())
    if (
      obj instanceof PDFRawStream &&
      obj.dict.get(PDFName.of('Subtype'))?.toString() === '/Form'
    )
      forms++;
  for (const [, obj] of d.context.enumerateIndirectObjects())
    if (obj instanceof PDFRawStream)
      try {
        streams += Buffer.from(decodePDFRawStream(obj).decode()).toString(
          'latin1'
        );
      } catch {
        /* (images) */
      }
  const found = Object.fromEntries(
    Object.entries(COLORS).map(([k, c]) => [k, streams.includes(c)])
  );
  found.noteIcon = streams.includes(BUBBLE);
  const p = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  let text = '';
  for (let i = 1; i <= p.numPages; i++)
    text +=
      (await (await p.getPage(i)).getTextContent()).items
        .map((it) => it.str ?? '')
        .join(' ') + '\n';
  const pagesOut = p.numPages;
  await p.destroy();
  return {
    ...found,
    forms,
    text: text.replace(/[ \t]+/g, ' '),
    pages: pagesOut,
  };
}

const app = await launch({
  args: [file],
  env: { PAPERWING_TEST_SAVE_DIR: saves },
});
const { page } = app;
await page.setViewport({ width: 1440, height: 950 });
await until(
  page,
  () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
);
// (the note gets Paperwing's picture as the file opens)
await sleep(5000);

const shot = async (name) => {
  if (!process.env.SHOTS) return;
  // (Comments & forms is at the end of the settings)
  await page.evaluate(() => {
    const s = document.querySelector('.pd-settings');
    if (s) s.scrollTop = s.scrollHeight;
  });
  await sleep(500);
  await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) });
};

async function openPrint() {
  await page.evaluate(() => {
    document.querySelector('#menu-btn')?.click();
  });
  await sleep(300);
  await page.evaluate(() => {
    [...document.querySelectorAll('.menu-item')]
      .find((m) => m.textContent.trim().startsWith('Print'))
      ?.click();
  });
  return until(
    page,
    () =>
      /^(Sheet 1 of \d+|1 sheet)$/.test(
        document.querySelector('.pd-count')?.textContent ?? ''
      ),
    undefined,
    30000
  );
}
const setField = (label, value) =>
  page.evaluate(
    ({ label, value }) => {
      const f = [
        ...document.querySelectorAll('.dlg-print select, .dlg-print input'),
      ].find((e) => e.getAttribute('aria-label') === label);
      if (!f) return false;
      if (typeof value === 'boolean') f.checked = value;
      else f.value = value;
      f.dispatchEvent(new Event('change'));
      return true;
    },
    { label, value }
  );
const ready = () =>
  until(
    page,
    () => {
      const b = [
        ...document.querySelectorAll('.dlg-print .dlg-actions button'),
      ].find((x) => x.textContent === 'Save as PDF…');
      return (
        b &&
        !b.disabled &&
        /^(Sheet 1 of \d+|1 sheet)$/.test(
          document.querySelector('.pd-count')?.textContent ?? ''
        )
      );
    },
    undefined,
    30000
  );
async function saveAs(name) {
  const out = join(saves, name);
  if (existsSync(out)) rmSync(out);
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg-print .dlg-actions button')]
      .find((x) => x.textContent === 'Save as PDF…')
      ?.click()
  );
  const end = Date.now() + 30000;
  while (!existsSync(out) && Date.now() < end) await sleep(200);
  await until(page, () => !document.querySelector('.dlg-print'));
  await sleep(300);
  return existsSync(out) ? look(out) : null;
}

/* Comments & forms ----------------------------------------------------- */
const modes = [
  [
    'markups',
    false,
    { highlight: true, square: true, stamp: true, noteIcon: false },
  ],
  [
    'markups',
    true,
    { highlight: true, square: true, stamp: true, noteIcon: true },
  ],
  [
    'stamps',
    false,
    { highlight: false, square: false, stamp: true, noteIcon: false },
  ],
  [
    'document',
    false,
    { highlight: false, square: false, stamp: false, noteIcon: false },
  ],
];
const drawn = {};
for (const [mode, icons, want] of modes) {
  check(!!(await openPrint()), `print dialog opens (${mode})`);
  await setField('Comments & forms', mode);
  if (mode === 'markups') await setField('Print note icons', icons);
  const iconsShown = await page.evaluate(
    () =>
      !document
        .querySelector('[aria-label="Print note icons"]')
        ?.closest('label')?.hidden
  );
  check(
    iconsShown === (mode === 'markups'),
    `"Print note icons" offered only with markups (${mode})`
  );
  await ready();
  await shot(`print-${mode}${icons ? '-icons' : ''}`);
  const got = await saveAs('Agreement.pdf');
  const label = `${mode}${icons ? ' + note icons' : ''}`;
  check(!!got, `${label}: saved as a PDF`);
  if (!got) continue;
  const pick = ({ highlight, square, stamp, noteIcon }) => ({
    highlight,
    square,
    stamp,
    noteIcon,
  });
  check(
    JSON.stringify(pick(got)) === JSON.stringify(want),
    `${label}: prints ${
      Object.entries(want)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join(', ') || 'no comments'
    }`,
    JSON.stringify(pick(got))
  );
  check(
    got.text.includes('SERVICE AGREEMENT') && got.pages === 2,
    `${label}: both pages, their text`,
    `${got.pages} pages`
  );
  drawn[label] = got.forms;
}
// Note icons add the note's picture alone: its reply isn't drawn
check(
  drawn['markups + note icons'] - drawn.markups === 1,
  'note icons: the note, not its reply',
  JSON.stringify(drawn)
);
// Back to the usual for what follows (remembered between prints)
await openPrint();
await setField('Comments & forms', 'markups');
await setField('Print note icons', false);
await page.evaluate(() =>
  [...document.querySelectorAll('.dlg-print .dlg-actions button')]
    .find((x) => x.textContent === 'Cancel')
    ?.click()
);
await sleep(500);

/* Summarize comments ---------------------------------------------------- */
const layouts = [
  ['comments', 'Comments only'],
  ['separate', 'Document, then its comments'],
  ['sheet', 'Document and comments side by side'],
];
for (const [layout, title] of layouts) {
  await openPrint();
  const opened = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.dlg-print button')].find(
      (x) => x.textContent === 'Summarize comments…'
    );
    if (!b || b.hidden) return false;
    b.click();
    return true;
  });
  check(opened, `${layout}: Summarize comments… is there`);
  check(
    !!(await until(
      page,
      () => !!document.querySelector('[aria-label="Summarize comments"]')
    )),
    `${layout}: its options open`
  );
  await page.evaluate((title) => {
    const r = document.querySelector(
      `[aria-label="Summarize comments"] input[aria-label="${title}"]`
    );
    r.checked = true;
    r.dispatchEvent(new Event('change'));
  }, title);
  await shot(`summary-options-${layout}`);
  await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label="Summarize comments"] button')]
      .find((x) => x.textContent === 'Summarize')
      .click()
  );
  const closed = await until(
    page,
    () => !document.querySelector('[aria-label="Summarize comments"]'),
    undefined,
    30000
  );
  check(
    !!closed,
    `${layout}: summarized`,
    closed
      ? ''
      : await page.evaluate(
          () =>
            document.querySelector(
              '[aria-label="Summarize comments"] .pd-status'
            )?.textContent
        )
  );
  await ready();
  const info = await page.evaluate(
    () => document.querySelector('.pd-summary-text')?.textContent
  );
  check(
    info === 'Printing a summary of 4 comments instead of the document.',
    `${layout}: the dialog says a summary prints`,
    info
  );
  await shot(`summary-${layout}`);
  const got = await saveAs('Agreement - comment summary.pdf');
  check(!!got, `${layout}: the summary saved as a PDF, under its own name`);
  if (!got) continue;
  const has = (t) => got.text.includes(t);
  check(
    [
      'Can we make this 45 days?',
      'Finance agrees.',
      'Check the scope against the SOW.',
      'Approved by legal',
      'Rohan',
      'Avery',
    ].every(has),
    `${layout}: every comment, its author and replies`,
    got.text.slice(0, 160)
  );
  check(has('Summary of comments on Agreement.pdf'), `${layout}: its footer`);
  if (layout === 'comments') {
    check(
      has('Summary of comments') &&
        has('4 comments') &&
        !has('SERVICE AGREEMENT'),
      'comments only: a list, no pages'
    );
  } else {
    check(
      has('SERVICE AGREEMENT') && got.highlight && got.stamp,
      `${layout}: the pages, with their markups`,
      JSON.stringify({ hl: got.highlight, stamp: got.stamp })
    );
    check(got.noteIcon, `${layout}: the note's icon shows where it is`);
  }
  if (layout === 'separate')
    check(
      has('Comments on page 1') && has('Comments on page 2'),
      'separate: a list after each page'
    );
}

await app.close();
rmSync(dir, { recursive: true, force: true });
rmSync(saves, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
