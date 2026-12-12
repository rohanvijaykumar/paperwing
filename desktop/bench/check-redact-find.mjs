/**
 * Redact a PDF's Find text & redact, end to end in the app (pass/fail):
 *  - a phrase (across a rotated page too), a word list (a phrase across two
 *    lines, a hyphenated word), each pattern, a custom pattern, a bad one
 *    and one too slow to finish; unchecking results; Undo and Redo of
 *    marking; Mark every instance; overlay text for all marks
 *  - Apply with Sanitize and remove hidden information (Undo, Redo), Save
 *    As, then the saved file's text: no redacted words, every other word,
 *    the overlay text, no metadata; reopened, nothing found
 *  - a 520-page document: progress, Stop, every page found and redacted
 *  - All open documents; a password-protected file (no sanitizing; still
 *    redacted); the dark theme (a screenshot); a 360×280 window, by
 *    keyboard
 *  - redaction properties: Use for all marks (no fill, a redaction code in
 *    Times 9pt, repeated, right-aligned, the outline colour), the
 *    selected mark, Undo and Redo; drawn in the saved file as set
 *  - the checked results highlighted on the pages, a clicked one scrolled
 *    to (on a turned page too); Area mode over text and a picture, Text
 *    mode over a word; a scanned page (no text; an area wiped); month-and-
 *    year dates; part of a card number; an imported list; sanitizing
 *    (comments, attachments, scripts, metadata, a bookmark's words); a
 *    document whose permissions allow no changes
 *  - overlay text: none on a fresh profile's marks (Redact Text over
 *    selected text, the tool's, found ones); turned on and repeated on
 *    narrow, short and tall marks, every row inside its mark and no word
 *    broken, on the page (pointed at) and in the saved file, centred;
 *    Undo waits while the Apply dialog is open
 *  - partly marked results stay open, Marked follows Undo and Redo,
 *    patterns broken at a line end, straight and curly apostrophes, a
 *    name after an emoji, the search in its worker, a closed document's
 *    results, plain Apply; the saved text checked
 *   node bench/check-redact-find.mjs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  PDFName,
  PDFDict,
  PDFHexString,
} = require('../../node_modules/pdf-lib');
const pdfjs = await import(
  pathToFileURL(
    resolve(here, '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs')
  ).href
);
const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const root = join(TMP, 'redact-find');
const src = join(root, 'src');
const out = join(root, 'out');
rmSync(root, { recursive: true, force: true });
mkdirSync(src, { recursive: true });
mkdirSync(out, { recursive: true });
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const PASSWORD = 'redact-me';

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

/* Fixtures ------------------------------------------------------------ */

const LINES = [
  'Contact John Smith at (555) 234-5678 or +44 20 7946 0958 today.',
  'Card 4111 1111 1111 1111 is real; 4111 1111 1111 1112 is not.',
  'His SSN is 123-45-6789 and his email is jane.doe@example.com here.',
  'Dates: 2024-03-15, 03/15/2024, 15.03.2024, March 15, 2024 and 15 mars 2024.',
  'Codename Bluebird is secret. Keep Bluebird safe.',
  'Project Falcon met Project Osprey on Friday.',
  'Order number ZX-4471-Q shipped.',
  'Agent Kestrel and agent kestrel waved.',
  'Keep this sentence exactly as it is.',
  'Then the Acme',
  'Corporation signed the confiden-',
  'tial agreement.',
];
/** What must be gone once applied, and what must stay */
const GONE = [
  'John Smith',
  '(555)',
  '234-5678',
  '7946',
  '4111 1111 1111 1111 is',
  '123-45-6789',
  'jane.doe',
  'example.com',
  '2024-03-15',
  '03/15/2024',
  '15.03.2024',
  'March',
  'mars',
  'Bluebird',
  'Falcon',
  'Osprey',
  'ZX-4471',
  'Kestrel',
  'kestrel',
  'Acme',
  'Corporation',
  'confiden',
];
const KEPT = [
  'Contact',
  'today.',
  '4111 1111 1111 1112 is not.',
  'His SSN is',
  'Codename',
  'is secret. Keep',
  'safe.',
  'Project',
  'met',
  'on Friday.',
  'Order number',
  'shipped.',
  'Agent',
  'waved.',
  'Keep this sentence exactly as it is.',
  'Then the',
  'signed the',
  'agreement.',
  'Rotated page mentions',
  'too.',
];

async function makeFind() {
  const doc = await PDFDocument.create();
  doc.setTitle('Secret file');
  doc.setAuthor('J. Smith');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([612, 792]);
  LINES.forEach((t, i) =>
    p1.drawText(t, { x: 54, y: 730 - i * 22, size: 12, font })
  );
  // Turned a quarter: the same words, found and redacted where they are
  const p2 = doc.addPage([612, 792]);
  p2.setRotation(degrees(90));
  p2.drawText('Rotated page mentions John Smith too.', {
    x: 72,
    y: 600,
    size: 14,
    font,
  });
  // A page a careless pattern takes forever on
  const p3 = doc.addPage([612, 792]);
  p3.drawText(`Filler ${'a'.repeat(40)}!`, { x: 54, y: 700, size: 10, font });
  return doc.save();
}

async function makeLong(n) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++)
    doc.addPage([400, 300]).drawText(`Page ${i}. Agent Falcon reported in.`, {
      x: 30,
      y: 200,
      size: 14,
      font,
    });
  return doc.save();
}

const FIND = join(src, 'Find.pdf');
const LONG = join(src, 'Long.pdf');
const LOCKED = join(src, 'Locked.pdf');
writeFileSync(FIND, await makeFind());
writeFileSync(LONG, await makeLong(520));

/** The text of a PDF, page by page (pdf.js, as another reader sees it) */
async function pdfText(file, password) {
  const data = new Uint8Array(readFileSync(file));
  const doc = await pdfjs.getDocument({ data, password, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    pages.push(
      c.items
        .map((t) => t.str + (t.hasEOL ? '\n' : ' '))
        .join('')
        .replace(/[ \t]+/g, ' ')
    );
  }
  await doc.destroy();
  return pages;
}
const flat = (s) => s.replace(/\s+/g, ' ');

/* Driving the app ----------------------------------------------------- */

let app;
let page;
const ready = () =>
  until(
    () =>
      page.evaluate(
        () =>
          !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)
            ?.total && !document.querySelector('#doc-stage.is-loading')
      ),
    60000
  );
const toasts = () =>
  page.evaluate(() => document.querySelector('#toasts')?.textContent ?? '');
const activeName = () =>
  page.evaluate(
    () =>
      document
        .querySelector('#tabs .tab.is-active .tab-label')
        ?.textContent?.trim() ?? ''
  );

async function openTool(name) {
  const ok = await page.evaluate(async (name) => {
    const s = (ms) => new Promise((r) => setTimeout(r, ms));
    const left = document.querySelector('#left-panel');
    if (left?.classList.contains('is-closed'))
      document.querySelector('#gb-tabs [data-panel="all"]')?.click();
    await s(300);
    document
      .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
      ?.click();
    await s(400);
    const inp = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    if (!inp) return false;
    inp.value = name;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await s(300);
    const t = [...document.querySelectorAll('#left-panel .lp-tool')]
      .filter((x) => x.getClientRects().length)
      .find((x) => x.textContent.trim() === name);
    if (!t) return false;
    t.click();
    return true;
  }, name);
  return ok && !!(await until(() => page.evaluate(() => !!panel()), 15000));
}

// (page helpers, put on the window once per launch)
const HELPERS = () => {
  window.panel = () => document.querySelector('#left-panel .tp.rf');
  window.rfSeg = (label) =>
    [...panel().querySelectorAll('.tp-seg-btn')]
      .find((b) => b.textContent.trim() === label)
      ?.click();
  window.rfCheck = (label, on) => {
    const l = [...panel().querySelectorAll('label.tp-check')].find(
      (x) => x.querySelector('.tp-label')?.textContent.trim() === label
    );
    const box = l?.querySelector('input');
    if (!box) return false;
    if (box.checked !== on) box.click();
    return true;
  };
  window.rfSelect = (label, value) => {
    const l = [...panel().querySelectorAll('.tp-field > label.tp-label')].find(
      (x) => x.textContent.trim() === label
    );
    const sel = l && document.getElementById(l.htmlFor);
    if (!sel || sel.closest('[hidden]')) return false;
    if (value !== undefined) {
      sel.value = value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  };
  window.rfType = (selector, value) => {
    const i = panel().querySelector(selector);
    if (!i) return false;
    i.value = value;
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  window.rfRows = () =>
    [...panel().querySelectorAll('.rf-row')].map((r) => ({
      text: r.querySelector('mark')?.textContent ?? '',
      page: Number(
        r.closest('.rf-page')?.getAttribute('aria-label')?.replace(/\D/g, '') ??
          0
      ),
      checked: !!r.querySelector('input')?.checked,
      tag: r.querySelector('.rf-tag')?.textContent ?? '',
    }));
  window.rdCount = () => {
    const p = document.querySelector('#side-panel[data-panel="redactions"]');
    if (!p) return -1;
    if (p.querySelector('.rd-empty')) return 0;
    const m = /(\d[\d,]*) marks? waiting/.exec(
      p.querySelector('.rd-count')?.textContent ?? ''
    );
    return m ? Number(m[1].replace(/,/g, '')) : -1;
  };
};

/** Runs a search, resolving with the summary and the rows once it's done */
async function search() {
  await page.evaluate(() => panel().querySelector('.rf-search').click());
  await until(
    () =>
      page.evaluate(
        () =>
          !panel().querySelector('.rf-search.is-busy') &&
          !!panel().querySelector('.rf-summary, p.rf-error')
      ),
    60000
  );
  return page.evaluate(() => ({
    summary: panel().querySelector('.rf-summary')?.textContent ?? '',
    error: panel().querySelector('p.rf-error')?.textContent ?? '',
    rows: rfRows(),
  }));
}
/** Marks the checked results; resolves with the marks waiting */
async function markChecked(expect) {
  await page.evaluate(() => panel().querySelector('.rf-mark')?.click());
  return until(
    () =>
      page.evaluate((n) => {
        const c = rdCount();
        return n === undefined ? c > 0 && c : c === n && String(c);
      }, expect),
    10000
  );
}
const marks = () => page.evaluate(() => rdCount());
/** Clicks Apply in the Apply redactions dialog, sanitizing or not */
async function confirmApply(sanitize) {
  const dlg = await until(() =>
    page.evaluate(() => {
      const d = document.querySelector('.rd-apply-dlg');
      if (!d) return null;
      const box = d.querySelector('#rd-sanitize');
      return { disabled: box.disabled, hint: d.textContent };
    })
  );
  if (!dlg) return null;
  await page.evaluate((on) => {
    const d = document.querySelector('.rd-apply-dlg');
    const box = d.querySelector('#rd-sanitize');
    if (!box.disabled && box.checked !== on) box.click();
    d.querySelector('.accent-btn').click();
  }, sanitize);
  return dlg;
}
async function saveAs() {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down(mod);
  await page.keyboard.down('Shift');
  await page.keyboard.press('s');
  await page.keyboard.up('Shift');
  await page.keyboard.up(mod);
}
const clickUndo = (id = 'undo-btn') =>
  page.evaluate((id) => document.getElementById(id)?.click(), id);

async function start(args, env = {}, profile) {
  app = await launch({
    args,
    profile,
    env: { PAPERWING_TEST_SAVE_DIR: out, ...env },
  });
  page = app.page;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(HELPERS).catch(() => {});
  await page.evaluate(HELPERS);
  // A fresh profile's "Welcome to Paperwing" toast goes: on a small window
  // it covers the text a check drags over
  for (let i = 0; i < 30; i++) {
    const gone = await page
      .evaluate(() => {
        const t = [...document.querySelectorAll('.toast')].find((x) =>
          /Welcome to Paperwing/.test(x.textContent)
        );
        t?.remove();
        return !!t;
      })
      .catch(() => false);
    if (gone) break;
    await sleep(200);
  }
}

/* One document, every kind of search -------------------------------- */

await start([FIND]);
try {
  check(!!(await ready()), 'the document opened');
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'Redact a PDF opens its options');
  const head = await page.evaluate(() => ({
    find: /Find text & redact/.test(panel().textContent),
    side: !!document.querySelector('#side-panel[data-panel="redactions"]'),
  }));
  check(head.find, 'the left panel has Find text & redact');
  check(head.side, 'the Redactions panel opens beside it');

  // A phrase: on page 1, and on the rotated page 2
  await page.evaluate(() => rfSeg('Word or phrase'));
  await page.evaluate(() => rfType('input[type=search]', 'John Smith'));
  let r = await search();
  check(
    /^2 results on 2 pages/.test(r.summary) &&
      r.rows.map((x) => x.page).join() === '1,2',
    'a phrase is found on each page, the rotated one too',
    r.summary
  );
  check(
    r.rows.every((x) => x.checked && x.text === 'John Smith'),
    'results come checked, the words highlighted',
    JSON.stringify(r.rows)
  );
  // Uncheck the second; Mark marks one
  await page.evaluate(() =>
    panel().querySelectorAll('.rf-row input')[1].click()
  );
  const label = await page.evaluate(
    () => panel().querySelector('.rf-mark').textContent
  );
  check(
    label === 'Mark 1 result for redaction',
    'unchecking one counts it out',
    label
  );
  check((await markChecked(1)) === '1', 'Mark marks only the checked result');
  r = { rows: await page.evaluate(() => rfRows()) };
  check(
    r.rows[0].tag === 'Marked' && !r.rows[1].tag,
    'the marked result says Marked',
    JSON.stringify(r.rows.map((x) => x.tag))
  );
  // Undo takes the mark away, Redo brings it back
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () => (await marks()) === 0)),
    'Undo takes the mark away'
  );
  await sleep(500);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () => (await marks()) === 1)),
    'Redo brings it back'
  );
  // The rotated page's result too
  await page.evaluate(() => {
    const boxes = panel().querySelectorAll('.rf-row input:not(:disabled)');
    for (const b of boxes) if (!b.checked) b.click();
  });
  check(
    (await markChecked(2)) === '2',
    'the rotated page’s result is marked too'
  );

  // A word list: a phrase across two lines, a hyphenated word
  await page.evaluate(() => rfSeg('Word list'));
  await page.evaluate(() =>
    rfType(
      'textarea',
      'Bluebird\nFalcon\n\nOsprey\nAcme Corporation\nconfidential\n'
    )
  );
  const listCount = await page.evaluate(
    () => panel().querySelector('textarea + .tp-hint')?.textContent ?? ''
  );
  check(
    listCount === '5 words and phrases',
    'the list counts its words',
    listCount
  );
  r = await search();
  const listed = r.rows.map((x) => x.text.replace(/\s+/g, ' '));
  check(
    r.rows.length === 6 &&
      // (the hyphenated word reads whole: PDFium hides its hyphen)
      ['Acme Corporation', 'confidential', 'Osprey'].every((w) =>
        listed.includes(w)
      ),
    'a list finds every word, across lines and hyphens',
    listed.join(' | ')
  );
  check((await markChecked(8)) === '8', 'the list’s results are marked');

  // Each pattern on its own
  await page.evaluate(() => rfSeg('Patterns'));
  const PATTERN_CASES = [
    ['Phone numbers', ['(555) 234-5678', '+44 20 7946 0958']],
    ['Credit card numbers', ['4111 1111 1111 1111']],
    ['Social security numbers', ['123-45-6789']],
    ['Email addresses', ['jane.doe@example.com']],
    [
      'Dates',
      [
        '2024-03-15',
        '03/15/2024',
        '15.03.2024',
        'March 15, 2024',
        '15 mars 2024',
      ],
    ],
  ];
  const ALL = PATTERN_CASES.map(([l]) => l);
  for (const [labelName, want] of PATTERN_CASES) {
    await page.evaluate(
      (all, on) => all.forEach((l) => rfCheck(l, l === on)),
      ALL,
      labelName
    );
    r = await search();
    const got = r.rows.map((x) => x.text);
    check(
      got.join('|') === want.join('|'),
      `${labelName}: finds exactly these`,
      got.join(' | ') || r.error || r.summary
    );
  }
  // All five at once, marked
  await page.evaluate((all) => all.forEach((l) => rfCheck(l, true)), ALL);
  r = await search();
  check(r.rows.length === 10, 'all patterns at once', r.summary);
  check((await markChecked(18)) === '18', 'the patterns’ results are marked');

  // A custom pattern: a bad one, a slow one, a good one
  await page.evaluate((all) => all.forEach((l) => rfCheck(l, false)), ALL);
  await page.evaluate(() => rfCheck('Custom pattern', true));
  await page.evaluate(() => rfType('.rf-regex', '(ZX'));
  let note = await page.evaluate(() => ({
    text: panel().querySelector('.rf-regex-note').textContent,
    error: panel()
      .querySelector('.rf-regex-note')
      .classList.contains('is-error'),
  }));
  check(note.error, 'a broken pattern says so', note.text);
  r = await search();
  check(!!r.error && !r.rows.length, 'and isn’t searched', r.error);
  await page.evaluate(() => rfType('.rf-regex', '(a+)+b'));
  note = await page.evaluate(
    () => panel().querySelector('.rf-regex-note').textContent
  );
  check(/may be slow/.test(note), 'a pattern that may be slow says so', note);
  const t0 = Date.now();
  r = await search();
  check(
    /took too long on page 3/.test(r.error),
    'one too slow is stopped, the page named',
    `${r.error} (${Date.now() - t0} ms)`
  );
  check(
    await page.evaluate(() => !panel().querySelector('.rf-search').disabled),
    'and the panel still works'
  );
  await page.evaluate(() => rfType('.rf-regex', 'ZX-\\d{4}-Q'));
  r = await search();
  check(
    r.rows.length === 1 && r.rows[0].text === 'ZX-4471-Q',
    'a custom pattern finds its match',
    r.rows.map((x) => x.text).join()
  );
  check((await markChecked(19)) === '19', 'and it’s marked');

  // Mark every instance: one marked (case sensitive), then every other
  await page.evaluate(() => rfSeg('Word or phrase'));
  await page.evaluate(() => {
    rfType('input[type=search]', 'Kestrel');
    rfCheck('Case sensitive', true);
  });
  r = await search();
  check(r.rows.length === 1, 'case sensitive finds one case', r.summary);
  await page.evaluate(() => rfCheck('Case sensitive', false));
  check((await markChecked(20)) === '20', 'marked');
  await page.evaluate(() =>
    [...document.querySelectorAll('#side-panel .rd-row')]
      .find((row) => /Kestrel/.test(row.textContent))
      ?.querySelector('[aria-label^="Mark every instance"]')
      ?.click()
  );
  check(
    !!(await until(async () => (await marks()) === 21)),
    'Mark every instance marks the other one (any case)',
    String(await marks())
  );

  // Overlay text on every mark
  await page.evaluate(() => {
    const t = panel().querySelector('.rf-props-toggle');
    if (t.getAttribute('aria-expanded') !== 'true') t.click();
    rfCheck('Use overlay text', true);
  });
  await sleep(200);
  await page.evaluate(() => {
    rfSeg('Custom text');
    rfType('input[aria-label="Custom text"]', 'REDACTED');
    panel().querySelector('.rf-use-all').click();
  });
  check(
    !!(await until(async () => /Changed 21 marks/.test(await toasts()))),
    'Use for all marks puts the overlay text on every mark'
  );

  // The marks sit on their words at another zoom too (page units, so the
  // drawn box scales with the page)
  const zoomed = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const id = v.current;
    const docId = v.docIdOf(id);
    const a = v.cap('annotation').forDocument(docId);
    const list = Object.values(a.getState().byUid ?? {})
      .map((x) => x.object)
      .filter((o) => o?.type === 28 && o.pageIndex === 0);
    const sizes = v.pageSizes(id);
    return {
      n: list.length,
      w: sizes[0]?.width,
      rects: list.flatMap((o) =>
        o.segmentRects?.length ? o.segmentRects : [o.rect]
      ),
    };
  });
  check(
    zoomed.n >= 15 &&
      zoomed.rects.every(
        (r) =>
          r.origin.x >= 40 &&
          r.origin.x + r.size.width <= 600 &&
          r.size.height < 20
      ),
    'each mark is a tight box on its line',
    `${zoomed.n} marks; ${JSON.stringify(zoomed.rects.filter((r) => r.size.height >= 20 || r.origin.x < 40))}`
  );
  await page.screenshot({ path: join(out, 'redact-marks-light.png') });

  // Apply, sanitizing: one step that Undo takes back
  await page.evaluate(() => panel().querySelector('.rf-apply').click());
  const dlg = await confirmApply(true);
  check(
    !!dlg &&
      !dlg.disabled &&
      /Sanitize and remove hidden information/.test(dlg.hint),
    'Apply asks first, offering to sanitize'
  );
  check(
    !!(await until(
      async () => /Applied redactions and sanitized/.test(await toasts()),
      60000
    )) && (await until(async () => (await marks()) === 0)),
    'applied and sanitized, no marks left'
  );
  await sleep(800);
  await clickUndo();
  check(
    !!(await until(async () => (await marks()) === 21, 30000)),
    'Undo brings the marks back, waiting'
  );
  await sleep(800);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () => (await marks()) === 0, 30000)),
    'Redo applies them again'
  );
  await sleep(800);
  await saveAs();
  check(
    !!(await until(async () => /Saved Find/.test(await toasts()), 30000)),
    'Save As saves it',
    (await toasts()).slice(-160)
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
}

// The saved file, as another reader sees it
try {
  const saved = join(out, 'Find.pdf');
  const pages = await pdfText(saved);
  const all = flat(pages.join(' '));
  const left = GONE.filter((w) => all.includes(w));
  check(
    !left.length,
    'the saved text has none of the redacted words',
    left.join(' | ')
  );
  const lost = KEPT.filter((w) => !all.includes(w));
  check(!lost.length, 'and every other word', lost.join(' | '));
  check(
    (all.match(/REDACTED/g) ?? []).length >= 15,
    'the overlay text is drawn in',
    String((all.match(/REDACTED/g) ?? []).length)
  );
  const doc = await PDFDocument.load(readFileSync(saved), {
    updateMetadata: false,
  });
  check(
    !doc.getTitle() && !doc.getAuthor(),
    'sanitized: no title or author left',
    `${doc.getTitle()} / ${doc.getAuthor()}`
  );
  const redacts = doc
    .getPages()
    .flatMap((p) => p.node.Annots()?.asArray() ?? [])
    .map((ref) =>
      doc.context.lookup(ref, PDFDict)?.get(PDFName.of('Subtype'))?.toString()
    )
    .filter((s) => s === '/Redact');
  check(!redacts.length, 'no marks are left in the file');
  check(
    doc.getPage(1).getRotation().angle === 90,
    'the rotated page is still turned'
  );
} catch (e) {
  failed++;
  console.log(`FAIL reading the saved file: ${e?.stack ?? e}`);
}

/* All open documents; a long one; reopening -------------------------- */

try {
  await app.openFile(LONG);
  check(
    !!(await until(async () => (await activeName()) === 'Long.pdf', 30000)) &&
      !!(await ready()),
    'a 520-page document opens beside it'
  );
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'Redact a PDF opens for it');
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'Agent');
  });
  check(
    await page.evaluate(() => rfSelect('Search in')),
    'Search in shows with two documents open'
  );
  await page.evaluate(() => rfSelect('Search in', 'all'));
  let r = await search();
  const docs = await page.evaluate(() =>
    [...panel().querySelectorAll('.rf-doc')].map((d) => d.textContent)
  );
  check(
    docs.length === 2 && /^52[12] results/.test(r.summary),
    'All open documents searches both, listed by document',
    `${r.summary}; ${docs.join(', ')}`
  );
  await page.evaluate(() => rfSelect('Search in', 'this'));

  // Progress and Stop
  await page.evaluate(() => rfType('input[type=search]', 'Falcon'));
  await page.evaluate(() => panel().querySelector('.rf-search').click());
  const progress = await until(
    () =>
      page.evaluate(() => {
        const l = panel().querySelector('.tp-run-label')?.textContent ?? '';
        if (!/Searching page \d+ of 520/.test(l)) return null;
        panel().querySelector('.rf-stop').click();
        return l;
      }),
    20000
  );
  check(!!progress, 'a long search shows its progress', progress ?? '');
  await until(() =>
    page.evaluate(() => !panel().querySelector('.rf-search.is-busy'))
  );
  const stopped = await page.evaluate(
    () => panel().querySelector('.rf-summary')?.textContent ?? ''
  );
  check(/stopped/.test(stopped), 'Stop stops it, saying where', stopped);

  // The whole of it
  const t0 = Date.now();
  r = await search();
  check(
    r.summary.startsWith('520 results on 520 pages'),
    'every page is searched',
    `${r.summary} (${Date.now() - t0} ms)`
  );
  check(
    await page.evaluate(() => !!panel().querySelector('.rf-more')),
    'a long list shows the first ones, with Show more'
  );
  check((await markChecked(520)) === '520', 'all 520 are marked');
  // Apply all from the Redactions panel, not sanitizing
  await page.evaluate(() =>
    document.querySelector('#side-panel .rd-apply')?.click()
  );
  check(!!(await confirmApply(false)), 'Apply asks first');
  const t1 = Date.now();
  check(
    !!(await until(async () => (await marks()) === 0, 120000)),
    'all 520 are applied',
    `${Date.now() - t1} ms`
  );
  r = await search();
  check(r.summary === 'No results', 'searching again finds nothing', r.summary);
  await sleep(800);
  await saveAs();
  check(
    !!(await until(async () => /Saved Long/.test(await toasts()), 60000)),
    'Save As saves it',
    (await toasts()).slice(-160)
  );
  const pages = await pdfText(join(out, 'Long.pdf'));
  check(
    pages.length === 520 &&
      pages.every(
        (t, i) => !/Falcon/.test(t) && flat(t).includes(`Page ${i + 1}. Agent`)
      ),
    'saved: no page has the word, every page the rest'
  );

  // Reopened, the first document has none of it
  await app.openFile(join(out, 'Find.pdf'));
  await until(async () => /Find/.test(await activeName()), 30000);
  await ready();
  await sleep(1200);
  check(await openTool('Redact a PDF'), 'the saved file reopens');
  await page.evaluate(() => {
    rfSeg('Word list');
    rfType('textarea', 'John Smith\nBluebird\nKestrel\njane.doe');
  });
  r = await search();
  check(
    r.summary === 'No results',
    'reopened, nothing redacted is found',
    r.summary
  );

  // The dark theme
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'dark');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    rfSeg('Patterns');
  });
  await sleep(600);
  await page.screenshot({ path: join(out, 'redact-find-dark.png') });
  const dark = await page.evaluate(() => {
    const p = panel();
    const bg = getComputedStyle(
      document.querySelector('#left-panel')
    ).backgroundColor;
    const fg = getComputedStyle(p).color;
    const lum = (c) =>
      (c.match(/\d+/g) ?? []).slice(0, 3).reduce((a, b) => a + Number(b), 0);
    return { bg, fg, ok: lum(fg) > lum(bg) };
  });
  check(
    dark.ok,
    'dark theme: light words on a dark panel',
    `${dark.fg} on ${dark.bg}`
  );
  await page.evaluate(() => {
    localStorage.setItem('paperwing:theme', 'light');
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  });
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
}

/* A password-protected file ------------------------------------------ */

try {
  // (made by the app's own engine: pdf-lib can't encrypt)
  const b64 = readFileSync(FIND).toString('base64');
  const locked = await page.evaluate(
    async (b64, pw) => {
      const engine = window.__acro.viewer.registry.getEngine();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const doc = await engine
        .openDocumentBuffer({ id: 'bench-lock', content: bytes.buffer })
        .toPromise();
      await engine
        .setDocumentEncryption(doc, pw, `${pw}-owner`, -1)
        .toPromise();
      const outBytes = await engine.saveAsCopy(doc).toPromise();
      await engine.closeDocument(doc).toPromise();
      let s = '';
      const u = new Uint8Array(outBytes);
      for (let i = 0; i < u.length; i += 0x8000)
        s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    },
    b64,
    PASSWORD
  );
  writeFileSync(LOCKED, Buffer.from(locked, 'base64'));
  await app.openFile(LOCKED);
  const asked = await until(() =>
    page.evaluate(() => !!document.querySelector('.dlg input[type=password]'))
  );
  check(!!asked, 'the protected file asks for its password');
  await page.type('.dlg input[type=password]', PASSWORD);
  await page.keyboard.press('Enter');
  check(
    !!(await until(async () => (await activeName()) === 'Locked.pdf', 30000)) &&
      !!(await ready()),
    'and opens with it'
  );
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'Redact a PDF opens for it');
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'John Smith');
  });
  const r = await search();
  check(r.rows.length === 2, 'a protected file is searched', r.summary);
  check((await markChecked(2)) === '2', 'and marked');
  await page.evaluate(() => panel().querySelector('.rf-apply').click());
  const dlg = await confirmApply(true);
  check(
    !!dlg && dlg.disabled && /has a password/.test(dlg.hint),
    'it can’t be sanitized here, and the dialog says why'
  );
  check(
    !!(await until(async () => (await marks()) === 0, 30000)),
    'the marks are applied'
  );
  await sleep(800);
  await saveAs();
  check(
    !!(await until(async () => /Saved Locked/.test(await toasts()), 30000)),
    'Save As saves it',
    (await toasts()).slice(-160)
  );
  let opened = null;
  let needsPassword = false;
  try {
    opened = await pdfText(join(out, 'Locked.pdf'));
  } catch {
    needsPassword = true;
    opened = await pdfText(join(out, 'Locked.pdf'), PASSWORD);
  }
  const all = flat(opened.join(' '));
  check(
    !all.includes('John Smith') &&
      all.includes('Contact') &&
      all.includes('Rotated page mentions'),
    'saved: the name is gone, the rest is there',
    needsPassword ? '(still protected)' : '(no longer protected)'
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
}

/* Review fixes: partly marked results, Marked that follows the marks,
   patterns broken at a line end, quotes, characters outside the BMP, the
   search in its worker, a closed document's results, plain Apply --------- */

const REVIEW_GONE = [
  'Smith',
  '4111',
  '123-45',
  '6789',
  'jane.doe',
  'example.com',
  'Brien',
  'Jane Roe',
  'Agent',
];
const REVIEW_KEPT = [
  'Client',
  'signed.',
  'Card',
  'on file.',
  'SSN',
  'Mail',
  'today.',
  'Mr',
  'met.',
  '= 2',
  'owes.',
  'Kestrel',
];

async function makeReview() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([612, 792]);
  const lines = [
    'Client John Smith signed.',
    'Card 4111 1111',
    '1111 1111 on file.',
    'SSN 123-45-',
    '6789 on file.',
    'Mail jane.doe@',
    'example.com today.',
    "Mr O\u2019Brien and Mr O'Brien met.",
    'Agent Kestrel waved.',
  ];
  lines.forEach((t, i) =>
    p.drawText(t, { x: 54, y: 730 - i * 22, size: 12, font })
  );
  // A line whose "~" reads as the math letter x (U+1D465) and "^" as an
  // emoji (U+1F600): two UTF-16 units for one glyph each, before the name
  const odd = await doc.embedFont(StandardFonts.Helvetica);
  p.drawText('~ = 2 ^ Jane Roe owes.', { x: 54, y: 500, size: 12, font: odd });
  await odd.embed();
  const hex = (n, w) => n.toString(16).toUpperCase().padStart(w, '0');
  const pairs = [];
  for (let c = 0x20; c <= 0x7e; c++)
    pairs.push(
      `<${hex(c, 2)}> <${c === 0x7e ? 'D835DC65' : c === 0x5e ? 'D83DDE00' : hex(c, 4)}>`
    );
  const cmap = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<00> <FF>',
    'endcodespacerange',
    `${pairs.length} beginbfchar`,
    ...pairs,
    'endbfchar',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
  const dict = doc.context.lookup(odd.ref, PDFDict);
  dict.set(
    PDFName.of('ToUnicode'),
    doc.context.register(doc.context.stream(cmap))
  );
  return doc.save();
}
async function makeOther() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc
    .addPage([400, 300])
    .drawText('Agent Kestrel is elsewhere.', { x: 30, y: 200, size: 14, font });
  return doc.save();
}
const REVIEW = join(src, 'Review.pdf');
const OTHER = join(src, 'Other.pdf');
writeFileSync(REVIEW, await makeReview());
writeFileSync(OTHER, await makeOther());

await start([REVIEW]);
try {
  check(!!(await ready()), 'review: the document opened');
  const odd = flat((await pdfText(REVIEW)).join(' '));
  check(
    odd.includes('\u{1D465} = 2 \u{1F600} Jane Roe'),
    'review: the fixture reads a math letter and an emoji before the name',
    odd.slice(-60)
  );
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'review: Redact a PDF opens');
  await page.evaluate(() => rfSeg('Word or phrase'));

  // "John" marked; "John Smith" found: not Marked (Smith would stay)
  await page.evaluate(() => rfType('input[type=search]', 'John'));
  let r = await search();
  check(r.rows.length === 1, 'review: John is found', r.summary);
  check(
    (await page.evaluate(() => panel().dataset.searchIn)) === 'worker',
    'review: the search ran in its worker (the built app)',
    await page.evaluate(() => panel().dataset.searchIn)
  );
  check((await markChecked(1)) === '1', 'review: John is marked');
  await page.evaluate(() => rfType('input[type=search]', 'John Smith'));
  r = await search();
  check(
    r.rows.length === 1 && r.rows[0].checked && !r.rows[0].tag,
    'review: John Smith, only partly marked, can be marked',
    JSON.stringify(r.rows)
  );
  check((await markChecked(2)) === '2', 'review: and is marked whole');

  // Searched again it's Marked; Undo takes its mark away: open again;
  // Redo: Marked again
  r = await search();
  check(
    r.rows.length === 1 && r.rows[0].tag === 'Marked',
    'review: searched again, it says Marked',
    JSON.stringify(r.rows)
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () => (await marks()) === 1)) &&
      !!(await until(() =>
        page.evaluate(() => {
          const row = rfRows()[0];
          return row && !row.tag && row.checked;
        })
      )),
    'review: its mark undone, the result can be marked again',
    JSON.stringify(await page.evaluate(() => rfRows()))
  );
  await sleep(500);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () => (await marks()) === 2)) &&
      !!(await until(() => page.evaluate(() => rfRows()[0]?.tag === 'Marked'))),
    'review: redone, Marked again'
  );

  // Patterns broken at a line end
  await page.evaluate(() => rfSeg('Patterns'));
  const LABELS = [
    'Phone numbers',
    'Credit card numbers',
    'Social security numbers',
    'Email addresses',
    'Dates',
  ];
  await page.evaluate(
    (all) =>
      all.forEach((l) =>
        rfCheck(l, /Credit card|Social security|Email/.test(l))
      ),
    LABELS
  );
  r = await search();
  const wrapped = r.rows.map((x) => x.text.replace(/\s+/g, ' '));
  check(
    ['4111 1111 1111 1111', '123-45- 6789', 'jane.doe@ example.com'].every(
      (w) => wrapped.includes(w)
    ) && wrapped.length === 3,
    'review: a card number, SSN and email broken at a line end are found',
    wrapped.join(' | ')
  );
  check((await markChecked(5)) === '5', 'review: and marked');

  // Straight and curly apostrophes find each other
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', "O'Brien");
  });
  r = await search();
  check(
    r.rows.length === 2,
    "review: O'Brien finds both O\u2019Brien and O'Brien",
    r.rows.map((x) => x.text).join(' | ')
  );
  check((await markChecked(7)) === '7', 'review: both marked');

  // After a math letter and an emoji: marked exactly
  await page.evaluate(() => rfType('input[type=search]', 'Jane Roe'));
  r = await search();
  check(
    r.rows.length === 1 && r.rows[0].text === 'Jane Roe',
    'review: a name after an emoji is found',
    r.rows.map((x) => x.text).join(' | ') || r.summary
  );
  check((await markChecked(8)) === '8', 'review: and marked');

  // All open documents; one closed: its results go, with a word
  await app.openFile(OTHER);
  check(
    !!(await until(async () => (await activeName()) === 'Other.pdf', 30000)) &&
      !!(await ready()),
    'review: a second document opens'
  );
  await sleep(1000);
  await page.evaluate(() =>
    [...document.querySelectorAll('#tabs .tab')]
      .find((t) => /Review\.pdf/.test(t.textContent))
      ?.click()
  );
  await until(async () => (await activeName()) === 'Review.pdf');
  await sleep(800);
  check(await openTool('Redact a PDF'), 'review: Redact a PDF, back on Review');
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'Kestrel');
    rfSelect('Search in', 'all');
  });
  r = await search();
  check(r.rows.length === 2, 'review: Kestrel in both documents', r.summary);
  await page.evaluate(() =>
    [...document.querySelectorAll('#tabs .tab')]
      .find((t) => /Other\.pdf/.test(t.textContent))
      ?.querySelector('.tab-close, [aria-label^="Close"]')
      ?.click()
  );
  const closed = await until(() =>
    page.evaluate(() =>
      rfRows().length === 1 &&
      /Other\.pdf was closed, so its results were cleared/.test(
        panel().textContent
      )
        ? panel().querySelector('.rf-results').textContent
        : null
    )
  );
  check(
    !!closed,
    'review: the closed document’s results go, with a word',
    closed ?? ''
  );
  await page.evaluate(() => rfSelect('Search in', 'this'));

  // A result marked here and one under an earlier mark, both listed
  await page.evaluate(() => {
    rfSeg('Word list');
    rfType('textarea', 'Agent\nJane Roe');
  });
  r = await search();
  check(
    r.rows.map((x) => `${x.text}:${x.tag}`).join() === 'Agent:,Jane Roe:Marked',
    'review: a new result and one marked before',
    JSON.stringify(r.rows)
  );
  check((await markChecked(9)) === '9', 'review: the new one is marked');

  // Apply without sanitizing (the viewer's own), checked afterwards
  await page.evaluate(() => panel().querySelector('.rf-apply').click());
  check(!!(await confirmApply(false)), 'review: Apply asks first');
  check(
    !!(await until(async () => (await marks()) === 0, 60000)),
    'review: the marks are applied'
  );
  // (checked against what the engine still has: both really went)
  check(
    !!(await until(() =>
      page.evaluate(() => rfRows().every((x) => x.tag === 'Applied'))
    )),
    'review: both results say Applied',
    JSON.stringify(await page.evaluate(() => rfRows()))
  );
  await sleep(500);
  check(
    !/couldn't be applied|weren't ready/i.test(await toasts()),
    'review: and nothing says they weren’t',
    (await toasts()).slice(-160)
  );
  await sleep(500);
  await saveAs();
  check(
    !!(await until(async () => /Saved Review/.test(await toasts()), 30000)),
    'review: Save As saves it',
    (await toasts()).slice(-160)
  );
  const all = flat((await pdfText(join(out, 'Review.pdf'))).join(' '));
  const left = REVIEW_GONE.filter((w) => all.includes(w));
  check(
    !left.length,
    'review: the saved text has none of them',
    left.join(' | ')
  );
  const lost = REVIEW_KEPT.filter((w) => !all.includes(w));
  check(
    !lost.length,
    'review: and every other word',
    `${lost.join(' | ')} in: ${all}`
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
}

/* Redaction properties, results on the page, areas, partial marks, an
   imported list, month-and-year dates, a scanned page, sanitizing and a
   document whose permissions rule out changes ------------------------- */

/** A w×h RGB PNG, px(x, y) giving each pixel's [r, g, b] */
function png(w, h, px) {
  const table = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (buf) => {
    let c = -1;
    for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      [raw[o], raw[o + 1], raw[o + 2]] = px(x, y);
    }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const GREEN = [0, 160, 0];
const INK = [20, 20, 20];
const PAPER = [250, 250, 245];
const PROPS_LINES = [
  'Alpha Bravo Charlie Delta',
  'Echo Foxtrot Golf Hotel',
  'India Juliett Kilo Lima',
  'Card 5555 5555 5555 4444 on file.',
  'Started Jan 2026 and ended Sept. 2026, not in 2026 alone.',
  'Résumé of Zoë.',
];
let propsFont;

async function makeProps() {
  const doc = await PDFDocument.create();
  doc.setTitle('Bravo report');
  doc.setAuthor('Bravo team');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  propsFont = font;
  const p1 = doc.addPage([612, 792]);
  PROPS_LINES.forEach((t, i) =>
    p1.drawText(t, { x: 54, y: 740 - i * 30, size: 12, font })
  );
  // A picture with words on it, and a drawing (top left 100,292 to 300,492)
  const img = await doc.embedPng(png(100, 100, () => GREEN));
  p1.drawImage(img, { x: 100, y: 300, width: 200, height: 200 });
  p1.drawText('Caption over picture', { x: 110, y: 450, size: 12, font });
  p1.drawRectangle({
    x: 350,
    y: 300,
    width: 150,
    height: 200,
    color: rgb(0, 0, 1),
  });
  p1.drawText('Falcon lands near the bottom.', {
    x: 54,
    y: 60,
    size: 12,
    font,
  });
  // A scanned page: a picture of a line of ink, no text
  const scan = await doc.embedPng(
    png(120, 160, (x, y) =>
      y > 40 && y < 50 && x > 10 && x < 110 ? INK : PAPER
    )
  );
  doc
    .addPage([612, 792])
    .drawImage(scan, { x: 0, y: 0, width: 612, height: 792 });
  // Turned a quarter
  const p3 = doc.addPage([612, 792]);
  p3.setRotation(degrees(90));
  p3.drawText('Rotated Falcon line.', { x: 72, y: 600, size: 14, font });
  // Hidden information: a comment, an attachment, a script, a bookmark
  const note = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: [500, 700, 520, 720],
    Contents: PDFHexString.fromText('Bravo note'),
  });
  p1.node.addAnnot(doc.context.register(note));
  await doc.attach(Buffer.from('Bravo secrets'), 'notes.txt', {
    mimeType: 'text/plain',
  });
  doc.addJavaScript('hello', 'var codename = "Bravo";');
  const outlines = doc.context.nextRef();
  const item = doc.context.nextRef();
  doc.context.assign(
    item,
    doc.context.obj({
      Title: PDFHexString.fromText('Secret Charlie plan'),
      Parent: outlines,
      Dest: [p1.ref, 'Fit'],
    })
  );
  doc.context.assign(
    outlines,
    doc.context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 })
  );
  doc.catalog.set(PDFName.of('Outlines'), outlines);
  return doc.save();
}
const PROPS = join(src, 'Props.pdf');
const LIST = join(src, 'list.txt');
writeFileSync(PROPS, await makeProps());
writeFileSync(LIST, 'Charlie\r\nGolf\r\n');

/** A point of a page (PDF points from its top left, unrotated) on the
 *  screen */
const toScreen = (index, x, y) =>
  page.evaluate(
    (index, x, y) => {
      const v = window.__acro.viewer;
      const box = window.__acro.pageBox(v.current, index);
      const r = box.getBoundingClientRect();
      const s = r.width / v.pageSizes(v.current)[index].width;
      return { x: r.left + x * s, y: r.top + y * s };
    },
    index,
    x,
    y
  );
async function drag(a, b) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(
      a.x + ((b.x - a.x) * i) / 8,
      a.y + ((b.y - a.y) * i) / 8
    );
    await sleep(30);
  }
  await page.mouse.up();
  await sleep(500);
}
/** The marks (Redact annotations) as the viewer has them */
const markObjects = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const a = v.cap('annotation').forDocument(v.docIdOf(v.current));
    return Object.values(a.getState().byUid ?? {})
      .map((x) => x.object)
      .filter((o) => o?.type === 28)
      .map((o) => ({ ...o, created: undefined, keys: Object.keys(o) }));
  });
/** Lets the selected mark go (its menu can cover the next place to drag) */
const letMarksGo = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const id = v.docIdOf(v.current);
    v.cap('redaction').forDocument(id).deselectPending?.();
    v.cap('annotation').forDocument(id).deselectAnnotation?.();
  });
/** Scrolls until points a and b ([x, y] in PDF points from a page's top
 *  left) are in the viewer's view and the page is still; then their places
 *  on the screen, and the view's */
async function pointsInView(index, a, b) {
  let last = null;
  for (let i = 0; i < 40; i++) {
    const r = await page.evaluate(
      (index, a, b) => {
        const v = window.__acro.viewer;
        const box = window.__acro.pageBox(v.current, index);
        if (!box) {
          v.goToPage(v.current, index + 1);
          return null;
        }
        const area = v.scrollArea();
        const view = area.getBoundingClientRect();
        // (less the floating toolbar where it's over the view)
        const ar = {
          left: view.left,
          top: view.top,
          right: view.right,
          bottom: view.bottom,
        };
        const q = document.getElementById('quickbar')?.getBoundingClientRect();
        if (q?.width && q.bottom > ar.top && q.top < ar.bottom) {
          if (q.left + q.width / 2 < (ar.left + ar.right) / 2)
            ar.left = Math.max(ar.left, q.right);
          else ar.right = Math.min(ar.right, q.left);
        }
        ar.width = ar.right - ar.left;
        ar.height = ar.bottom - ar.top;
        const pr = box.getBoundingClientRect();
        const s = pr.width / v.pageSizes(v.current)[index].width;
        const pa = { x: pr.left + a[0] * s, y: pr.top + a[1] * s };
        const pb = { x: pr.left + b[0] * s, y: pr.top + b[1] * s };
        const l = Math.min(pa.x, pb.x);
        const rt = Math.max(pa.x, pb.x);
        const t = Math.min(pa.y, pb.y);
        const bt = Math.max(pa.y, pb.y);
        const pad = 24;
        let dx = 0;
        let dy = 0;
        if (t < ar.top + pad || bt > ar.bottom - pad)
          dy = Math.round((t + bt) / 2 - (ar.top + ar.bottom) / 2);
        if (l < ar.left + pad || rt > ar.right - pad)
          dx = Math.round((l + rt) / 2 - (ar.left + ar.right) / 2);
        const before = [area.scrollLeft, area.scrollTop];
        if (dx) area.scrollLeft += dx;
        if (dy) area.scrollTop += dy;
        const moved =
          area.scrollLeft !== before[0] || area.scrollTop !== before[1];
        // (is the drag in the clear part of the view? If scrolling can't
        // get it there, zooming out may)
        const fits =
          l >= ar.left + pad / 2 &&
          rt <= ar.right - pad / 2 &&
          t >= ar.top + pad / 2 &&
          bt <= ar.bottom - pad / 2;
        const zoom = Math.min(
          0.8,
          (ar.width - 3 * pad) / Math.max(1, rt - l),
          (ar.height - 3 * pad) / Math.max(1, bt - t)
        );
        // (what's under the points: the page, or something over it)
        const hit = [pa, pb].map((p) => {
          const e = document.elementFromPoint(p.x, p.y);
          return e?.id || e?.tagName.toLowerCase() || null;
        });
        return {
          a: pa,
          b: pb,
          moved,
          fits,
          zoom,
          hit,
          view: [ar.left, ar.top, ar.right, ar.bottom].map(Math.round),
        };
      },
      index,
      a,
      b
    );
    if (
      r &&
      !r.moved &&
      last &&
      Math.abs(r.a.x - last.a.x) < 0.5 &&
      Math.abs(r.a.y - last.a.y) < 0.5
    )
      return r;
    last = r;
    await sleep(150);
  }
  return last;
}
/** Zooms by a factor (or back to a scale given), and waits for it */
const zoomBy = (factor, scale) =>
  page.evaluate(
    async (factor, scale) => {
      const v = window.__acro.viewer;
      const was = v.zoom(v.current);
      v.setZoom(v.current, scale ?? was * factor);
      for (let i = 0; i < 40 && v.zoom(v.current) === was; i++)
        await new Promise((r) => setTimeout(r, 100));
      return was;
    },
    factor,
    scale
  );
/** A drag over a page that should make a mark: the selected mark let go,
 *  the place scrolled into view (zoomed out while it's dragged, if it
 *  doesn't fit a small window), and again if no mark came of it. Says
 *  where it dragged, for a check's details */
async function dragOnPage(index, a, b) {
  let where = null;
  let scale = null;
  try {
    for (let i = 0; i < 2; i++) {
      await letMarksGo();
      await sleep(200);
      const before = (await markObjects()).length;
      where = await pointsInView(index, a, b);
      for (let z = 0; z < 4 && where && !where.fits; z++) {
        const was = await zoomBy(where.zoom);
        scale ??= was;
        await sleep(300);
        where = await pointsInView(index, a, b);
      }
      if (!where) break;
      await drag(where.a, where.b);
      if (await until(async () => (await markObjects()).length > before, 4000))
        return { ok: true, where };
    }
    return { ok: false, where };
  } finally {
    if (scale) await zoomBy(1, scale);
  }
}
/** The results' highlights on the pages */
const highlights = () =>
  page.evaluate(() => {
    const area = window.__acro.viewer.scrollArea().getBoundingClientRect();
    return [...window.__acro.viewer.shadow().querySelectorAll('.rf-hl')].map(
      (d) => {
        const r = d.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return {
          active: d.classList.contains('is-active'),
          page: Number(d.parentElement.dataset.page),
          w: r.width,
          h: r.height,
          inView:
            cx > area.left &&
            cx < area.right &&
            cy > area.top &&
            cy < area.bottom,
        };
      }
    );
  });
const activeMode = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    return v
      .cap('interaction-manager')
      .forDocument(v.docIdOf(v.current))
      .getActiveMode();
  });
/** Types a colour into a colour field's picker */
async function pickColour(label, hex) {
  await page.evaluate((label) => {
    const l = [...panel().querySelectorAll('.tp-field > label.tp-label')].find(
      (x) => x.textContent.trim() === label
    );
    document.getElementById(l.htmlFor).click();
  }, label);
  await until(() => page.evaluate(() => !!document.querySelector('.cp-hex')));
  await page.evaluate((hex) => {
    const i = document.querySelector('.cp-hex');
    i.value = hex;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, hex);
  await page.keyboard.press('Escape');
  await sleep(200);
}
/** The images of a saved file's page, decoded (Flate, 8-bit RGB) */
async function pageImages(file, index) {
  const doc = await PDFDocument.load(readFileSync(file), {
    updateMetadata: false,
  });
  const xo = doc.getPage(index).node.Resources()?.lookup(PDFName.of('XObject'));
  const found = [];
  for (const [, ref] of xo?.entries() ?? []) {
    const s = doc.context.lookup(ref);
    const d = s?.dict;
    if (d?.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    const w = d.get(PDFName.of('Width')).asNumber();
    const h = d.get(PDFName.of('Height')).asNumber();
    let raw;
    try {
      raw = inflateSync(s.contents);
    } catch {
      continue;
    }
    const n = raw.length / (w * h);
    found.push({
      w,
      h,
      at: (x, y) => [...raw.subarray((y * w + x) * n, (y * w + x) * n + 3)],
    });
  }
  return found;
}
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 8);

await start([PROPS]);
let propMarks = [];
try {
  check(!!(await ready()), 'props: the document opened');
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'props: Redact a PDF opens');

  // The results on the pages: the checked ones highlighted
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'Falcon');
  });
  let r = await search();
  check(r.rows.length === 2, 'props: Falcon is found twice', r.summary);
  check(
    /No text to search on 1 page/.test(
      await page.evaluate(
        () => panel().querySelector('.rf-results').textContent
      )
    ),
    'props: the scanned page is said to have no text'
  );
  let hl = await until(async () => {
    const h = await highlights();
    return h.length ? h : null;
  });
  check(
    !!hl?.length && hl.every((h) => !h.active),
    'props: checked results are highlighted on their pages',
    JSON.stringify(hl)
  );
  await page.evaluate(() =>
    [...panel().querySelectorAll('.rf-link')]
      .find((b) => b.textContent === 'Uncheck all')
      .click()
  );
  check(!(await highlights()).length, 'props: unchecked, they aren’t');
  await page.evaluate(() =>
    [...panel().querySelectorAll('.rf-link')]
      .find((b) => b.textContent === 'Check all')
      .click()
  );
  // Clicking a result shows it on its page, highlighted more
  await page.evaluate(() => panel().querySelectorAll('.rf-snip')[0].click());
  hl = await until(async () => {
    const h = (await highlights()).filter((x) => x.active);
    return h.length && h[0].inView ? h : null;
  });
  check(
    !!hl,
    'props: a result clicked is scrolled to and highlighted',
    JSON.stringify(await highlights())
  );
  await page.evaluate(() => panel().querySelectorAll('.rf-snip')[1].click());
  hl = await until(async () => {
    const h = (await highlights()).filter((x) => x.active);
    return h.length && h[0].inView && h[0].page === 2 ? h : null;
  });
  check(
    !!hl && hl[0].h > hl[0].w,
    'props: one on the turned page too, turned with it',
    JSON.stringify(await highlights())
  );
  check(
    await page.evaluate(() =>
      panel().querySelectorAll('.rf-row')[1].classList.contains('is-active')
    ),
    'props: and its row is picked out in the list'
  );
  // Marked: their marks show them, not highlights
  check((await markChecked(2)) === '2', 'props: both marked');
  check(
    !(await highlights()).length,
    'props: marked results lose their highlights'
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(
      async () => (await marks()) === 0 && (await highlights()).length > 0
    )),
    'props: Undo: highlighted again'
  );
  await sleep(500);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () => (await marks()) === 2)),
    'props: Redo: marked again'
  );

  // Whole words only; Ignore accents
  await page.evaluate(() => rfType('input[type=search]', 'lta'));
  r = await search();
  check(r.rows.length === 1, 'props: part of a word is found', r.summary);
  await page.evaluate(() => rfCheck('Whole words only', true));
  r = await search();
  check(
    r.summary === 'No results',
    'props: not with Whole words only',
    r.summary
  );
  await page.evaluate(() => {
    rfCheck('Whole words only', false);
    rfType('input[type=search]', 'resume');
  });
  r = await search();
  check(
    r.summary === 'No results',
    'props: resume doesn’t find Résumé',
    r.summary
  );
  await page.evaluate(() => rfCheck('Ignore accents', true));
  r = await search();
  check(
    r.rows.length === 1 && r.rows[0].text === 'Résumé',
    'props: with Ignore accents it does',
    r.summary
  );
  await page.evaluate(() => rfCheck('Ignore accents', false));

  // The Redactions panel: a mark shown (selected), removed, put back
  await page.evaluate(() =>
    document.querySelectorAll('#side-panel .rd-item')[0]?.click()
  );
  check(
    !!(await until(() =>
      page.evaluate(
        () => !!document.querySelector('#side-panel .rd-row.is-selected')
      )
    )),
    'props: a mark clicked in the Redactions panel is selected'
  );
  await page.evaluate(() =>
    document
      .querySelector('#side-panel .rd-row [aria-label^="Remove the mark"]')
      ?.click()
  );
  check(
    !!(await until(async () => (await marks()) === 1)),
    'props: Remove takes one mark away'
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () => (await marks()) === 2)),
    'props: Undo puts it back'
  );

  // Month and year
  await page.evaluate(() => {
    rfSeg('Patterns');
    for (const l of [
      'Phone numbers',
      'Credit card numbers',
      'Social security numbers',
      'Email addresses',
      'Custom pattern',
    ])
      rfCheck(l, false);
    rfCheck('Dates', true);
  });
  r = await search();
  check(
    r.rows.map((x) => x.text).join('|') === 'Jan 2026|Sept. 2026',
    'props: dates with only a month and year are found (not a lone year)',
    r.rows.map((x) => x.text).join(' | ') || r.summary
  );
  check((await markChecked(4)) === '4', 'props: and marked');

  // Part of it: a card number's first 12 digits
  await page.evaluate(() => {
    rfCheck('Dates', false);
    rfCheck('Credit card numbers', true);
    rfSeg('Part of it');
    const n = panel().querySelector('input[aria-label="Characters to mark"]');
    n.value = '12';
    n.dispatchEvent(new Event('change', { bubbles: true }));
    const s = panel().querySelector('select[aria-label="Counted from"]');
    s.value = 'start';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  r = await search();
  check(
    r.rows.length === 1 &&
      /Marking part of each result: 12/.test(
        await page.evaluate(() => panel().textContent)
      ),
    'props: Part of it says how much it marks',
    r.summary
  );
  check(
    (await markChecked(5)) === '5',
    'props: the card number is partly marked'
  );
  await page.evaluate(() => rfSeg('Whole result'));

  // An imported list
  await page.evaluate(() => rfSeg('Word list'));
  const file = await page.$('#left-panel .tp.rf input[type=file]');
  await file.uploadFile(LIST);
  const count = await until(() =>
    page.evaluate(() => {
      const t = panel().querySelector('textarea + .tp-hint')?.textContent ?? '';
      return /2 words/.test(t) && t;
    })
  );
  check(!!count, 'props: a list file is imported', count || '');
  r = await search();
  check(
    r.rows.map((x) => x.text).join('|') === 'Charlie|Golf',
    'props: and its words are found',
    r.rows.map((x) => x.text).join(' | ')
  );
  check((await markChecked(7)) === '7', 'props: and marked');

  // Redaction properties, for every mark: no fill, a Privacy Act code in
  // Times 9pt, repeated, on the right; a blue outline
  await page.evaluate(() => {
    const t = panel().querySelector('.rf-props-toggle');
    if (t.getAttribute('aria-expanded') !== 'true') t.click();
    // (nothing selected on the page: marks already made stay as they are)
    const v = window.__acro.viewer;
    v.cap('redaction').forDocument(v.docIdOf(v.current)).deselectPending?.();
    rfCheck('No fill colour', true);
    rfCheck('Use overlay text', true);
  });
  await sleep(200);
  await page.evaluate(() => rfSeg('Redaction code'));
  await sleep(200);
  await page.evaluate(() => rfSelect('Code set', 'privacy'));
  await sleep(200);
  await page.evaluate(() => {
    rfSelect('Code', '(k)(2)');
    rfSelect('Font', 'times');
    rfCheck('Auto-size text', false);
  });
  await sleep(200);
  await page.evaluate(() => {
    const i = [...panel().querySelectorAll('input[type=number]')].find(
      (x) => x.min === '4'
    );
    i.value = '9';
    i.dispatchEvent(new Event('change', { bubbles: true }));
    rfCheck('Repeat overlay text', true);
    rfSeg('Right');
  });
  await pickColour('Outline colour', '#0055FF');
  await sleep(400);
  let objs = await markObjects();
  check(
    objs.every((o) => !o.overlayText),
    'props: marks already made keep their look until Use for all marks'
  );
  await page.evaluate(() => panel().querySelector('.rf-use-all').click());
  check(
    !!(await until(async () => /Changed 7 marks/.test(await toasts()))),
    'props: Use for all marks changes them all'
  );
  objs = await markObjects();
  check(
    objs.length === 7 &&
      objs.every(
        (o) =>
          o.color === 'transparent' &&
          o.overlayText === '(k)(2)' &&
          o.fontFamily === 8 &&
          o.fontSize === 9 &&
          o.overlayTextRepeat === true &&
          o.textAlign === 2 &&
          o.strokeColor?.toUpperCase() === '#0055FF'
      ),
    'props: no fill, the code, Times 9pt, repeated, right, blue outline',
    JSON.stringify(
      objs.map((o) => [
        o.color,
        o.overlayText,
        o.fontFamily,
        o.fontSize,
        o.overlayTextRepeat,
        o.textAlign,
        o.strokeColor,
      ])
    )
  );
  const outline = await page.evaluate(() =>
    [...window.__acro.viewer.shadow().querySelectorAll('div')]
      .map((d) => d.style.border)
      .filter((b) => /2px solid/.test(b))
  );
  check(
    outline.length > 0 && outline.every((b) => /rgb\(0, 85, 255\)/.test(b)),
    'props: the marks are outlined in the new colour on the page',
    outline.slice(0, 3).join(' | ')
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () =>
      (await markObjects()).every(
        (o) => !o.overlayText && o.color === '#000000'
      )
    )),
    'props: Undo puts their look back'
  );
  await sleep(500);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () =>
      (await markObjects()).every((o) => o.overlayText === '(k)(2)')
    )),
    'props: Redo changes them again'
  );

  // Areas: Area mode marks a box even over text; Text mode marks text
  await page.evaluate(() => {
    rfCheck('Auto-size text', true);
    rfSeg('Area');
  });
  check(
    (await activeMode()) === 'marqueeRedact',
    'props: Area turns on drawing boxes'
  );
  await page.evaluate(() =>
    window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
  );
  await sleep(600);
  const before = (await markObjects()).length;
  // (over "Echo Foxtrot", 72 to 86 from the top)
  let dragged = await dragOnPage(0, [50, 66], [140, 92]);
  objs = await markObjects();
  const box = objs.find(
    (o) =>
      !o.segmentRects?.length && o.rect.origin.y > 60 && o.rect.origin.y < 70
  );
  check(
    objs.length === before + 1 && !!box && !box.custom?.text,
    'props: dragging over text in Area mode makes an area mark',
    JSON.stringify([
      objs.slice(-1).map((o) => [o.rect, o.segmentRects?.length]),
      dragged.where,
    ])
  );
  check(
    !!box &&
      box.overlayText === '(k)(2)' &&
      box.fontSize <= 12 &&
      !box.keys.includes('pwAutoSize'),
    'props: a drawn mark gets the properties, its text sized to fit',
    JSON.stringify(box && [box.overlayText, box.fontSize, box.keys])
  );
  // The picture's top left quarter, with the caption on it
  await dragOnPage(0, [100, 292], [200, 392]);
  // The selected mark (the one just drawn) takes a change of property
  await page.evaluate(() => rfSeg('Left'));
  objs = await until(async () => {
    const o = await markObjects();
    return o.at(-1)?.textAlign === 0 ? o : null;
  });
  check(
    !!objs && objs.filter((o) => o.textAlign === 0).length === 1,
    'props: a change of property goes on the selected mark (and only it)',
    JSON.stringify((await markObjects()).map((o) => o.textAlign))
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () =>
      (await markObjects()).every((o) => o.textAlign === 2)
    )),
    'props: Undo takes that change back'
  );
  await sleep(500);
  await clickUndo();
  check(
    !!(await until(async () => (await markObjects()).length === before + 1)),
    'props: Undo takes a drawn mark away'
  );
  await sleep(500);
  await clickUndo('redo-btn');
  check(
    !!(await until(async () => (await markObjects()).length === before + 2)),
    'props: Redo puts it back'
  );
  // On the scanned page: an area over its line of ink
  await page.evaluate(() =>
    window.__acro.viewer.goToPage(window.__acro.viewer.current, 2)
  );
  dragged = await dragOnPage(1, [40, 180], [560, 260]);
  check(
    dragged.ok && (await markObjects()).length === before + 3,
    'props: an area is marked on the scanned page',
    JSON.stringify([(await markObjects()).length - before, dragged.where])
  );
  // Text mode: a word dragged over is a text mark
  await page.evaluate(() => rfSeg('Text'));
  check(
    (await activeMode()) === 'redact',
    'props: Text turns marking text back on'
  );
  await page.evaluate(() =>
    window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
  );
  const kiloX = 54 + propsFont.widthOfTextAtSize('India Juliett ', 12);
  const kiloW = propsFont.widthOfTextAtSize('Kilo', 12);
  dragged = await dragOnPage(
    0,
    [kiloX + 1, 792 - 680 - 4],
    [kiloX + kiloW - 1, 792 - 680 - 4]
  );
  objs = await markObjects();
  const kilo = objs.find((o) => /Kilo/.test(o.custom?.text ?? ''));
  check(
    !!kilo &&
      kilo.segmentRects?.length >= 1 &&
      /Kilo/.test(kilo.custom?.text ?? ''),
    'props: in Text mode, dragging over a word marks the word',
    JSON.stringify([
      kilo && [kilo.custom, kilo.segmentRects?.length],
      dragged.where,
    ])
  );
  propMarks = (await markObjects()).map((o) => ({
    page: o.pageIndex,
    rect: o.rect,
    rects: o.segmentRects ?? [],
    text: o.custom?.text ?? '',
  }));
  await page.screenshot({ path: join(out, 'redact-props.png') });

  // Apply, sanitizing
  await page.evaluate(() => panel().querySelector('.rf-apply').click());
  check(!!(await confirmApply(true)), 'props: Apply asks first');
  check(
    !!(await until(
      async () => /Applied redactions and sanitized/.test(await toasts()),
      60000
    )) && !!(await until(async () => (await marks()) === 0)),
    'props: applied and sanitized'
  );
  await sleep(800);
  await saveAs();
  check(
    !!(await until(async () => /Saved Props/.test(await toasts()), 30000)),
    'props: Save As saves it'
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
}

// The saved file
try {
  const saved = join(out, 'Props.pdf');
  const all = flat((await pdfText(saved)).join(' '));
  const gone = [
    'Charlie',
    'Golf',
    'Echo',
    'Foxtrot',
    'Kilo',
    'Falcon',
    'Jan 2026',
    'Sept. 2026',
    '5555',
    'Caption',
  ];
  const kept = [
    'Alpha Bravo',
    'Delta',
    'Hotel',
    'India',
    'Juliett',
    'Lima',
    '4444 on file.',
    'Started',
    'and ended',
    'not in 2026 alone.',
    'lands near the bottom.',
    'Résumé of Zoë.',
    'Rotated',
    'line.',
  ];
  const left = gone.filter((w) => all.includes(w));
  check(
    !left.length,
    'props saved: none of the redacted words',
    left.join(' | ')
  );
  const lost = kept.filter((w) => !all.includes(w));
  check(
    !lost.length,
    'props saved: every other word, the card’s last 4 digits too',
    lost.join(' | ')
  );
  // The overlay text as set: the code, Times, 9pt, right-aligned, repeated
  const data = new Uint8Array(readFileSync(saved));
  const pdf = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const p1 = await pdf.getPage(1);
  const tc = await p1.getTextContent();
  const ops = await p1.getOperatorList();
  const H = p1.view[3];
  const codes = tc.items
    .filter((t) => t.str.includes('(k)(2)'))
    .map((t) => ({
      str: t.str,
      x: t.transform[4],
      y: H - t.transform[5],
      w: t.width,
      size: Math.hypot(t.transform[0], t.transform[1]),
      font: tc.styles[t.fontName]?.fontFamily,
    }));
  check(
    codes.length >= 5,
    'props saved: the redaction code is drawn on the marks',
    String(codes.length)
  );
  const textMarks = propMarks.filter(
    (m) => m.page === 0 && m.text && m.rects.length
  );
  const rightOk = textMarks.filter((m) =>
    codes.some(
      (c) =>
        c.size > 8.9 &&
        c.size < 9.1 &&
        Math.abs(c.x + c.w - (m.rect.origin.x + m.rect.size.width)) < 3 &&
        c.y > m.rect.origin.y - 2 &&
        c.y < m.rect.origin.y + m.rect.size.height + 12
    )
  );
  check(
    textMarks.length >= 4 && rightOk.length >= 3,
    'props saved: 9pt, right-aligned on its mark',
    `${rightOk.length} of ${textMarks.length}; ${JSON.stringify(codes.slice(0, 4))}`
  );
  check(
    codes.some((c) => c.font === 'serif'),
    'props saved: in Times',
    JSON.stringify(codes.map((c) => c.font))
  );
  const area = propMarks.find(
    (m) =>
      m.page === 0 &&
      !m.rects.length &&
      m.rect.size.width > 80 &&
      m.rect.origin.y > 60 &&
      m.rect.origin.y < 70
  );
  check(
    !!area &&
      codes.some(
        (c) =>
          (c.str.match(/\(k\)\(2\)/g) ?? []).length >= 2 &&
          c.x >= area.rect.origin.x - 1 &&
          c.x < area.rect.origin.x + area.rect.size.width
      ),
    'props saved: repeated across a wide mark',
    JSON.stringify(codes.map((c) => c.str))
  );
  // No fill colour: nothing painted over the marks
  const fills = [];
  for (let k = 0; k < ops.fnArray.length; k++)
    if (
      ops.fnArray[k] === pdfjs.OPS.constructPath &&
      ops.argsArray[k][0] === pdfjs.OPS.fill
    ) {
      const mm = ops.argsArray[k][2];
      fills.push([mm[0], H - mm[3], mm[2] - mm[0]]);
    }
  const painted = textMarks.filter((m) =>
    fills.some(
      (f) =>
        Math.abs(f[0] - m.rect.origin.x) < 1.5 &&
        Math.abs(f[1] - m.rect.origin.y) < 1.5 &&
        Math.abs(f[2] - m.rect.size.width) < 1.5
    )
  );
  check(
    !painted.length,
    'props saved: No fill colour paints nothing over the marks',
    `${painted.length} painted of ${textMarks.length}`
  );
  await pdf.destroy();
  // The picture: its top left quarter wiped, the rest as it was
  const pic = (await pageImages(saved, 0)).find(
    (i) => i.w === 100 && i.h === 100
  );
  check(
    !!pic &&
      !same(pic.at(10, 10), GREEN) &&
      !same(pic.at(45, 45), GREEN) &&
      same(pic.at(75, 75), GREEN) &&
      same(pic.at(75, 10), GREEN),
    'props saved: the picture under an area mark is wiped there, and only there',
    pic
      ? JSON.stringify([pic.at(10, 10), pic.at(45, 45), pic.at(75, 75)])
      : 'no picture'
  );
  // (the scanned page's mark is 180 to 260 down of 792: rows 36 to 52)
  const scan = (await pageImages(saved, 1))[0];
  check(
    !!scan && !same(scan.at(60, 45), INK) && same(scan.at(60, 100), PAPER),
    'props saved: the scanned page’s picture is wiped under its mark',
    scan ? JSON.stringify([scan.at(60, 45), scan.at(60, 100)]) : 'no picture'
  );
  // Sanitized: no comments, attachments, scripts or metadata; the
  // bookmark's redacted word gone
  const doc = await PDFDocument.load(readFileSync(saved), {
    updateMetadata: false,
  });
  const names = doc.catalog.lookup(PDFName.of('Names'));
  const annots = doc
    .getPages()
    .flatMap((p) => p.node.Annots()?.asArray() ?? []);
  check(!annots.length, 'props saved: no comments left', String(annots.length));
  check(
    !names ||
      (!names.get(PDFName.of('EmbeddedFiles')) &&
        !names.get(PDFName.of('JavaScript'))),
    'props saved: no attachments or scripts'
  );
  check(!doc.getTitle() && !doc.getAuthor(), 'props saved: no title or author');
  const outline = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict);
  const first = outline?.lookup(PDFName.of('First'), PDFDict);
  const title = first?.lookup(PDFName.of('Title'))?.decodeText?.() ?? '';
  check(
    !!first && !/Charlie/.test(title),
    'props saved: a redacted word is taken out of a bookmark’s title',
    title
  );
  check(
    doc.getPage(2).getRotation().angle === 90,
    'props saved: the turned page is still turned'
  );
} catch (e) {
  failed++;
  console.log(`FAIL reading the saved file: ${e?.stack ?? e}`);
}

// A document whose permissions rule out changes
try {
  const b64 = readFileSync(PROPS).toString('base64');
  const locked = await page.evaluate(async (b64) => {
    const engine = window.__acro.viewer.registry.getEngine();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const doc = await engine
      .openDocumentBuffer({ id: 'bench-perm', content: bytes.buffer })
      .toPromise();
    // (no password to open it; printing only)
    await engine.setDocumentEncryption(doc, '', 'owner-secret', 4).toPromise();
    const outBytes = await engine.saveAsCopy(doc).toPromise();
    await engine.closeDocument(doc).toPromise();
    let s = '';
    const u = new Uint8Array(outBytes);
    for (let i = 0; i < u.length; i += 0x8000)
      s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  }, b64);
  const NOCHANGE = join(src, 'NoChanges.pdf');
  writeFileSync(NOCHANGE, Buffer.from(locked, 'base64'));
  await app.openFile(NOCHANGE);
  check(
    !!(await until(
      async () => (await activeName()) === 'NoChanges.pdf',
      30000
    )) && !!(await ready()),
    'no changes: a document that allows no changes opens'
  );
  await sleep(1200);
  check(await openTool('Redact a PDF'), 'no changes: Redact a PDF opens');
  const note = await page.evaluate(() => {
    const n = panel().querySelector('.rf-locked');
    return n && !n.hidden ? n.textContent : '';
  });
  check(
    /permissions don.t allow changes/.test(note),
    'no changes: the panel says it can’t be redacted',
    note
  );
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'Alpha');
  });
  const r = await search();
  check(r.rows.length === 1, 'no changes: it can still be searched', r.summary);
  await page.evaluate(() => panel().querySelector('.rf-mark').click());
  check(
    !!(await until(async () =>
      /permissions don.t allow changes/.test(await toasts())
    )) && (await marks()) <= 0,
    'no changes: Mark says why it can’t, and marks nothing'
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
}

/* Overlay text: off by default; drawn inside the marks ---------------- */

const OVERLAY_LINES = [
  'Contact John Smith at the office today.',
  'Codename Bluebird is secret.',
  'Keep this sentence exactly as it is.',
];
let overlayFont;
async function makeOverlay() {
  const doc = await PDFDocument.create();
  overlayFont = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([612, 792]);
  OVERLAY_LINES.forEach((t, i) =>
    p.drawText(t, { x: 54, y: 740 - i * 30, size: 12, font: overlayFont })
  );
  // Words under the areas drawn below (they go once applied)
  p.drawText('Narrow', { x: 62, y: 792 - 300, size: 6, font: overlayFont });
  p.drawText('Shortline', { x: 130, y: 792 - 209, size: 8, font: overlayFont });
  p.drawText('Tallblock', {
    x: 130,
    y: 792 - 340,
    size: 12,
    font: overlayFont,
  });
  // A page turned a quarter: the overlay text reads across it as shown
  const t = doc.addPage([612, 792]);
  t.setRotation(degrees(90));
  t.drawText('Sidewaysword', { x: 300, y: 500, size: 12, font: overlayFont });
  return doc.save();
}
const OVERLAY = join(src, 'Overlay.pdf');
writeFileSync(OVERLAY, await makeOverlay());
const SHOTS = process.env.REDACT_SHOTS || join(out, 'shots');
mkdirSync(SHOTS, { recursive: true });
/** Where a word of a line of Overlay.pdf is, on page 1 (top left, width) */
const overlayWord = (line, word) => {
  const t = OVERLAY_LINES[line];
  return {
    x: 54 + overlayFont.widthOfTextAtSize(t.slice(0, t.indexOf(word)), 12),
    y: 792 - (740 - line * 30) - 4,
    w: overlayFont.widthOfTextAtSize(word, 12),
  };
};
/** The overlay text a mark shows while pointed at: its box, the mark's,
 *  its rows' boxes and words (screen pixels) */
const overlayShown = () =>
  page.evaluate(() =>
    [...window.__acro.viewer.shadow().querySelectorAll('.pw-redact-text')].map(
      (t) => {
        const box = (e) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        };
        return {
          mark: box(t.parentElement),
          text: box(t),
          rows: [...t.children].map((row) => ({
            ...box(row),
            text: row.textContent,
            over: row.scrollWidth > t.clientWidth + 1,
          })),
        };
      }
    )
  );
const inBox = (a, b, slack = 1) =>
  a.l >= b.l - slack &&
  a.t >= b.t - slack &&
  a.r <= b.r + slack &&
  a.b <= b.b + slack;

await start([OVERLAY]);
let overlayMarks = [];
let turnedMarks;
let turnedRect = null;
try {
  check(!!(await ready()), 'overlay: the document opened');
  await sleep(1500);
  // Text selected, then Redact Text in the menu over it (the tool closed)
  const john = overlayWord(0, 'John Smith');
  // (scrolled into the clear part of the view: on a small window the
  // document opens with its first lines under the toolbar)
  const johnAt = await pointsInView(
    0,
    [john.x + 1, john.y],
    [john.x + john.w - 1, john.y]
  );
  await drag(
    johnAt?.a ?? (await toScreen(0, john.x + 1, john.y)),
    johnAt?.b ?? (await toScreen(0, john.x + john.w - 1, john.y))
  );
  await sleep(500);
  const viaMenu = await page.evaluate(() => {
    const b = [...window.__acro.viewer.shadow().querySelectorAll('button')]
      .filter((x) => x.getClientRects().length)
      .find((x) =>
        /^Redact Text$/i.test(
          x.getAttribute('aria-label') || x.getAttribute('title') || ''
        )
      );
    if (b) b.click();
    else {
      const v = window.__acro.viewer;
      v.command(v.current, 'redaction:redact-text');
    }
    return !!b;
  });
  let objs = await until(async () => {
    const o = await markObjects();
    return o.length === 1 ? o : null;
  });
  check(
    !!objs && objs[0].segmentRects?.length >= 1,
    `overlay: Redact Text over selected text marks it (${viaMenu ? 'its button' : 'the command'})`,
    JSON.stringify(objs?.map((o) => [o.custom, o.segmentRects?.length]))
  );
  check(
    !!objs && !objs[0].overlayText && objs[0].color === '#000000',
    'overlay: a fresh profile’s right-clicked mark has no overlay text, a black fill',
    JSON.stringify(objs?.map((o) => [o.overlayText, o.color]))
  );
  // The tool: a word dragged over, a find marked
  check(await openTool('Redact a PDF'), 'overlay: Redact a PDF opens');
  const props0 = await page.evaluate(() => {
    const t = panel().querySelector('.rf-props-toggle');
    if (t.getAttribute('aria-expanded') !== 'true') t.click();
    const l = [...panel().querySelectorAll('label.tp-check')].find(
      (x) =>
        x.querySelector('.tp-label')?.textContent.trim() === 'Use overlay text'
    );
    return { overlay: l?.querySelector('input')?.checked };
  });
  check(props0.overlay === false, 'overlay: Use overlay text starts off');
  await page.evaluate(() => rfSeg('Text'));
  await sleep(300);
  const blue = overlayWord(1, 'Bluebird');
  await dragOnPage(0, [blue.x + 1, blue.y], [blue.x + blue.w - 1, blue.y]);
  await page.evaluate(() => {
    rfSeg('Word or phrase');
    rfType('input[type=search]', 'office');
  });
  await search();
  await markChecked(3);
  objs = await markObjects();
  check(
    objs.length === 3 && objs.every((o) => !o.overlayText),
    'overlay: marks drawn and found have no overlay text either',
    JSON.stringify(objs.map((o) => o.overlayText))
  );

  // Overlay text on, repeated, sized to fit; on every mark
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.cap('redaction').forDocument(v.docIdOf(v.current)).deselectPending?.();
    rfCheck('Use overlay text', true);
  });
  await sleep(300);
  await page.evaluate(() => {
    rfType('.rf-overlay input.tp-text', 'Redacted');
    rfCheck('Repeat overlay text', true);
    rfCheck('Auto-size text', true);
  });
  await sleep(300);
  await page.evaluate(() => panel().querySelector('.rf-use-all').click());
  await until(async () => /Changed 3 marks/.test(await toasts()));
  // Areas: narrow and tall, short and wide, tall, small
  await page.evaluate(() => rfSeg('Area'));
  await sleep(300);
  const areas = [
    [60, 200, 78, 420],
    [120, 200, 400, 212],
    [120, 260, 400, 437],
    [450, 200, 480, 215],
  ];
  for (const [x0, y0, x1, y1] of areas) await dragOnPage(0, [x0, y0], [x1, y1]);
  objs = await markObjects();
  check(
    objs.length === 7 && objs.every((o) => o.overlayText === 'Redacted'),
    'overlay: with it on, every mark gets it',
    JSON.stringify(objs.map((o) => [o.overlayText, o.fontSize]))
  );
  overlayMarks = objs.map((o) => ({
    rects: o.segmentRects?.length ? o.segmentRects : [o.rect],
    text: !!o.segmentRects?.length,
  }));
  // Pointed at, each shows its text inside it: whole rows, whole words
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.cap('redaction').forDocument(v.docIdOf(v.current)).deselectPending?.();
  });
  const bad = [];
  const missed = [];
  let shown = 0;
  let k = 0;
  for (const m of overlayMarks) {
    const r = m.rects[0];
    // (scrolled into the clear part of the view first: on a small window
    // some marks start below it or under the floating toolbar)
    const mid = [r.origin.x + r.size.width / 2, r.origin.y + r.size.height / 2];
    const where = await pointsInView(0, mid, mid);
    const c = where?.a ?? (await toScreen(0, mid[0], mid[1]));
    await page.mouse.move(c.x, c.y);
    await sleep(350);
    await page.screenshot({ path: join(SHOTS, `overlay-hover-${k++}.png`) });
    const now = await overlayShown();
    if (!now.length)
      missed.push(
        `${k - 1}@${Math.round(c.x)},${Math.round(c.y)}:${await page.evaluate(
          ({ x, y }) => {
            const e = document.elementFromPoint(x, y);
            const inner = e?.shadowRoot?.elementFromPoint(x, y) ?? e;
            return `${inner?.tagName.toLowerCase()}.${String(inner?.className).slice(0, 30)}`;
          },
          c
        )}`
      );
    for (const s of now) {
      shown++;
      if (!inBox(s.text, s.mark)) bad.push(`box ${JSON.stringify(s)}`);
      for (const row of s.rows) {
        if (!inBox(row, s.mark) || row.over)
          bad.push(`row outside ${JSON.stringify(row)}`);
        if (!/^Redacted( Redacted)*$/.test(row.text))
          bad.push(`row "${row.text}"`);
      }
    }
  }
  await page.mouse.move(5, 300);
  check(
    shown >= 5,
    'overlay: pointed at, the marks show their text',
    `${shown}${missed.length ? `; none at ${missed.join(' ')}` : ''}`
  );
  check(
    !bad.length,
    'overlay: on the page, every row inside its mark, whole words (narrow, short, tall)',
    bad.slice(0, 3).join(' | ')
  );

  // On the page turned a quarter: a mark wide as shown (tall on the page
  // as it's stored) shows its rows across the screen, as applying draws
  // them, not turned with the page
  const turnedAt = await page.evaluate(() => {
    const v = window.__acro.viewer;
    const s = v.pageSizes(v.current)[1];
    return { w: s.width, h: s.height };
  });
  const before = (await markObjects()).length;
  const turnedDrag = await dragOnPage(
    1,
    [turnedAt.w * 0.2, turnedAt.h * 0.25],
    [turnedAt.w * 0.75, turnedAt.h * 0.5]
  );
  turnedMarks = (await markObjects()).length - before;
  check(
    turnedDrag.ok && turnedMarks === 1,
    'overlay: a mark drawn on the turned page',
    JSON.stringify({ turnedAt, where: turnedDrag.where, turnedMarks })
  );
  if (turnedDrag.ok) {
    const o = (await markObjects()).at(-1);
    const r = o.rect;
    turnedRect = r;
    await letMarksGo();
    const mid = [turnedAt.w * 0.475, turnedAt.h * 0.375];
    const where = await pointsInView(1, mid, mid);
    if (where) await page.mouse.move(where.a.x, where.a.y);
    await sleep(400);
    await page.screenshot({ path: join(SHOTS, 'overlay-hover-turned.png') });
    const shownT = await overlayShown();
    const rows = shownT.flatMap((x) => x.rows);
    check(
      rows.length >= 2 &&
        rows.every(
          (row) =>
            row.r - row.l > (row.b - row.t) * 2 &&
            /^Redacted( Redacted)*$/.test(row.text)
        ) &&
        shownT.every((x) => inBox(x.text, x.mark, 2)),
      'overlay: on the turned page, the rows run across the screen, inside the mark',
      JSON.stringify({
        stored: [r.size.width, r.size.height],
        rows: rows.slice(0, 3),
      })
    );
    await page.mouse.move(5, 300);
  }

  // Undo waits while a dialog is open: neither Ctrl+Z nor the button
  // takes a mark away behind it
  await page.evaluate(() => panel().querySelector('.rf-apply').click());
  await until(() =>
    page.evaluate(() => !!document.querySelector('.rd-apply-dlg'))
  );
  await page.keyboard.down(mod);
  await page.keyboard.press('z');
  await page.keyboard.up(mod);
  await clickUndo();
  await sleep(800);
  check(
    (await markObjects()).length === 7 + turnedMarks &&
      (await page.evaluate(() => !!document.querySelector('.rd-apply-dlg'))),
    'overlay: with the Apply dialog open, Undo takes no mark away behind it'
  );
  // Apply (the viewer's own, not sanitizing), then saved
  await page.evaluate(() => {
    const d = document.querySelector('.rd-apply-dlg');
    const box = d.querySelector('#rd-sanitize');
    if (box.checked) box.click();
    d.querySelector('.accent-btn').click();
  });
  check(
    !!(await until(async () => (await marks()) === 0, 30000)),
    'overlay: applied'
  );
  await sleep(800);
  await page.mouse.move(5, 300);
  await page.screenshot({ path: join(SHOTS, 'overlay-applied.png') });
  if (turnedRect) {
    await pointsInView(1, [300, 300], [300, 300]);
    await sleep(800);
    await page.screenshot({
      path: join(SHOTS, 'overlay-applied-turned.png'),
    });
  }
  await saveAs();
  check(
    !!(await until(async () => /Saved Overlay/.test(await toasts()), 30000)),
    'overlay: Save As saves it'
  );
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
}

// The saved file: the overlay text only inside the marks, whole rows
try {
  const saved = join(out, 'Overlay.pdf');
  const all = flat((await pdfText(saved)).join(' '));
  const left = [
    'John Smith',
    'Bluebird',
    'office',
    'Narrow',
    'Shortline',
    'Tallblock',
  ].filter((w) => all.includes(w));
  check(
    !left.length,
    'overlay saved: the words under the marks are gone',
    left.join(' | ')
  );
  check(
    all.includes('Keep this sentence exactly as it is.'),
    'overlay saved: the rest stays'
  );
  const data = new Uint8Array(readFileSync(saved));
  const pdf = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const p1 = await pdf.getPage(1);
  const H = p1.view[3];
  // (the overlay text's rows, and any piece of the word on its own)
  const items = (await p1.getTextContent()).items
    .filter(
      (t) =>
        t.str.includes('Redacted') ||
        (t.str.trim().length > 0 &&
          t.str.trim().length <= 4 &&
          'Redacted'.includes(t.str.trim()))
    )
    .map((t) => {
      const size = Math.hypot(t.transform[0], t.transform[1]);
      const base = H - t.transform[5];
      // (the glyphs: capitals' top to the descent)
      return {
        str: t.str,
        size,
        l: t.transform[4],
        r: t.transform[4] + t.width,
        t: base - 0.72 * size,
        b: base + 0.21 * size,
      };
    });
  const boxes = overlayMarks.flatMap((m) =>
    m.rects.map((r) => ({
      l: r.origin.x,
      t: r.origin.y,
      r: r.origin.x + r.size.width,
      b: r.origin.y + r.size.height,
    }))
  );
  const outside = items.filter(
    (it) => /\S/.test(it.str) && !boxes.some((b) => inBox(it, b, 0.5))
  );
  check(
    items.length >= 10 && !outside.length,
    'overlay saved: no overlay text outside its mark (none clipped, none past it)',
    `${items.length} rows; ${JSON.stringify(outside.slice(0, 3))}`
  );
  const broken = items.filter(
    (it) => /\S/.test(it.str) && !/^\s*Redacted( Redacted)*\s*$/.test(it.str)
  );
  check(
    !broken.length,
    'overlay saved: whole words only, no letters one under another',
    JSON.stringify(broken.slice(0, 5).map((b) => b.str))
  );
  const tall = boxes.find((b) => b.b - b.t > 150 && b.r - b.l > 200);
  const inTall = items.filter((it) => inBox(it, tall, 0.5));
  check(
    inTall.length >= 8 &&
      inTall.every((it) => it.str.trim().split(' ').length >= 2),
    'overlay saved: the tall area is filled with whole rows',
    `${inTall.length} rows: ${inTall.map((i) => i.str.trim().split(' ').length).join(',')}`
  );
  // (centred: as much room above the rows as below, within a row)
  if (inTall.length) {
    const top = Math.min(...inTall.map((i) => i.t)) - tall.t;
    const bottom = tall.b - Math.max(...inTall.map((i) => i.b));
    check(
      Math.abs(top - bottom) < inTall[0].size * 1.2,
      'overlay saved: the rows sit in the middle of the mark',
      `${top.toFixed(1)} above, ${bottom.toFixed(1)} below`
    );
  }
  // The turned page: its rows read across the page as it's shown
  if (turnedRect) {
    const p2 = await pdf.getPage(2);
    const vp = p2.getViewport({ scale: 1 });
    const rowsT = (await p2.getTextContent()).items.filter((t) =>
      t.str.includes('Redacted')
    );
    const upright = rowsT.filter((t) => {
      const m = pdfjs.Util.transform(vp.transform, t.transform);
      return m[0] > 0 && Math.abs(m[1]) < 0.01 * m[0];
    });
    check(
      rowsT.length >= 2 && upright.length === rowsT.length,
      'overlay saved: on the turned page, the rows read across it as shown',
      `${upright.length} upright of ${rowsT.length}`
    );
    // (and inside the mark, as the page is shown)
    const H2 = p2.view[3];
    const [ml, mt, mr, mb] = vp.convertToViewportRectangle([
      turnedRect.origin.x,
      H2 - turnedRect.origin.y - turnedRect.size.height,
      turnedRect.origin.x + turnedRect.size.width,
      H2 - turnedRect.origin.y,
    ]);
    const markBox = {
      l: Math.min(ml, mr),
      r: Math.max(ml, mr),
      t: Math.min(mt, mb),
      b: Math.max(mt, mb),
    };
    const outsideT = rowsT.filter((t) => {
      const m = pdfjs.Util.transform(vp.transform, t.transform);
      const size = Math.hypot(m[0], m[1]);
      const box = {
        l: m[4],
        r: m[4] + t.width,
        t: m[5] - 0.72 * size,
        b: m[5] + 0.21 * size,
      };
      return !inBox(box, markBox, 0.5);
    });
    check(
      !outsideT.length,
      'overlay saved: on the turned page, every row inside its mark',
      JSON.stringify({
        markBox,
        outside: outsideT.slice(0, 2).map((t) => t.str),
      })
    );
    check(
      !(await pdfText(saved)).join(' ').includes('Sidewaysword'),
      'overlay saved: the word under the turned page’s mark is gone'
    );
  }
  const narrow = boxes.find((b) => b.b - b.t > 150 && b.r - b.l < 25);
  check(
    items
      .filter((it) => inBox(it, narrow, 0.5))
      .every((it) => it.str.trim() === 'Redacted'),
    'overlay saved: a narrow mark gets whole words or nothing'
  );
  await pdf.destroy();
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
}

/* A 360×280 window, by keyboard -------------------------------------- */

const profile = join(root, 'small-profile');
mkdirSync(profile, { recursive: true });
writeFileSync(
  join(profile, 'window-state.json'),
  JSON.stringify({
    bounds: { x: 40, y: 40, width: 360, height: 280 },
    maximized: false,
  })
);
await start([FIND], {}, profile);
try {
  check(!!(await ready()), 'small window: the document opened');
  await sleep(1500);
  check(await openTool('Redact a PDF'), 'small window: Redact a PDF opens');
  const fits = await page.evaluate(() => {
    const p = panel();
    const box = document.querySelector('#left-panel').getBoundingClientRect();
    const wide = [...p.querySelectorAll('button, input, select, textarea')]
      .filter((x) => x.getClientRects().length)
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return r.right > box.right + 1 || r.left < box.left - 1;
      })
      .map(
        (x) => x.textContent.trim() || x.getAttribute('aria-label') || x.tagName
      );
    return { wide, innerWidth };
  });
  check(
    !fits.wide.length,
    'small window: every control fits the panel',
    `${fits.innerWidth}px; ${fits.wide.join(' | ')}`
  );
  // By keyboard: type, Enter searches, Tab to Mark, Enter marks
  await page.evaluate(() => rfSeg('Word or phrase'));
  await page.focus('#left-panel .tp.rf input[type=search]');
  await page.keyboard.down(mod);
  await page.keyboard.press('a');
  await page.keyboard.up(mod);
  await page.keyboard.type('Bluebird');
  await page.keyboard.press('Enter');
  await until(() =>
    page.evaluate(() =>
      /^2 results/.test(panel().querySelector('.rf-summary')?.textContent ?? '')
    )
  );
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() =>
      document.activeElement?.classList.contains('rf-mark')
    );
  }
  check(reached, 'small window: Tab reaches Mark');
  await page.keyboard.press('Enter');
  check(
    !!(await until(async () => (await marks()) === 2)),
    'small window: Enter marks both, by keyboard'
  );
  await page.screenshot({ path: join(out, 'redact-find-small.png') });
} catch (e) {
  failed++;
  console.log(`FAIL ${e?.stack ?? e}`);
} finally {
  await app.close();
}

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
