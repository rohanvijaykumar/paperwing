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
 *  - partly marked results stay open, Marked follows Undo and Redo,
 *    patterns broken at a line end, straight and curly apostrophes, a
 *    name after an emoji, the search in its worker, a closed document's
 *    results, plain Apply; the saved text checked
 *   node bench/check-redact-find.mjs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  PDFName,
  PDFDict,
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
