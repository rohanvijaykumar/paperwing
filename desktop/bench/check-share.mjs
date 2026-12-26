/**
 * Share (the Share button and Menu ▸ Share…), with real clicks:
 *  - the menu offers an email with the PDF attached, the system's sharing
 *    (Windows' share sheet, the macOS share menu; Linux has none), copying
 *    the file and showing it in File Explorer / Finder / its folder
 *  - a saved, unchanged document is shared as its own file
 *  - with a change, a copy of it as it is now (the change in it), named
 *    after it, in a folder of its own
 *  - a document never saved (a tool's result) is shared as a copy too, and
 *    can't be shown in a folder
 *  - with redaction marks not applied, email, sharing and copying ask
 *    first: Cancel shares nothing, Apply and share sends a copy without the
 *    text under them (read back with pdf.js); showing the file doesn't ask.
 *    Marks that came with the file too, shared twice, then saved
 *  - the other ways out ask the same: Save a copy, Print ▸ Save as PDF and
 *    exporting (to text, the images in it); so does a tool that would drop
 *    the marks and leave the text (Sanitize PDF)
 *  - Undo pressed as soon as the marks are applied brings them back
 *  - redacted in Annotate & draw, a shared file and a saved copy have the
 *    words cleaned from their properties, as a saved file has, also once
 *    the document's pages have changed
 *  - the menu is there from Menu ▸ Share… as well, and in a narrow window
 *    (where the button gives way) it opens under Menu
 * PAPERWING_SHARE_DRY_RUN makes the app write what it would do to
 * share-log.jsonl in the profile instead of opening an email, a share
 * sheet, the clipboard or a folder.
 *   node bench/check-share.mjs
 */
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { launch, sleep } from './harness.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
const profile = mkdtempSync(join(TMP, 'pw-share-'));
const sample = fileURLToPath(
  new URL(
    '../../docs/screenshots/samples/Invoice INV-2048.pdf',
    import.meta.url
  )
);
const file = join(profile, 'Invoice INV-2048.pdf');
copyFileSync(sample, file);
// (for the redaction marks: a word to hide, on a line of its own)
const SECRET = 'KESTREL-9042';
// (a profile of its own: the first one would open its documents again)
const secretProfile = mkdtempSync(join(TMP, 'pw-share-'));
const secretFile = join(secretProfile, 'Payroll.pdf');
const markedFile = join(secretProfile, 'Marked.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([400, 300]);
  p.drawText(SECRET, { x: 60, y: 160, size: 24, font });
  p.drawText('This line stays', { x: 60, y: 90, size: 24, font });
  doc.setTitle(`Pay of ${SECRET}`);
  writeFileSync(secretFile, await doc.save());
  // …and with a mark over it already in the file, made by another app
  p.node.set(
    PDFName.of('Annots'),
    doc.context.obj([
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Redact',
          Rect: [55, 150, 270, 185],
          QuadPoints: [55, 185, 270, 185, 55, 150, 270, 150],
          IC: [0, 0, 0],
          F: 4,
        })
      ),
    ])
  );
  writeFileSync(markedFile, await doc.save());
}

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

let app;
let page;
let logFile;
let saveDir;
const start = async (profile, ...pdfs) => {
  logFile = join(profile, 'share-log.jsonl');
  // (what's printed to a PDF; downloads go to the profile's own folder)
  saveDir = join(profile, 'saved');
  mkdirSync(saveDir, { recursive: true });
  app = await launch({
    profile,
    args: pdfs,
    env: { PAPERWING_SHARE_DRY_RUN: '1', PAPERWING_TEST_SAVE_DIR: saveDir },
  });
  page = app.page;
  for (let i = 0; i < 80; i++) {
    if (
      await page.evaluate(
        () =>
          !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
      )
    )
      break;
    await sleep(250);
  }
  await sleep(500);
};
await start(profile, file);

const entries = () =>
  existsSync(logFile)
    ? readFileSync(logFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
const menuItems = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.menu .menu-item')].map((b) => ({
      label: b.querySelector('.mi-name')?.textContent ?? b.textContent.trim(),
      disabled: b.disabled,
    }))
  );
const clickBox = async (selector) => {
  const box = await page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r && r.width
      ? { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      : null;
  }, selector);
  if (box) await page.mouse.click(box.x, box.y);
  return box;
};
const openShareMenu = async () => {
  await page.keyboard.press('Escape');
  await sleep(150);
  await clickBox('#share-btn');
  await sleep(400);
  return menuItems();
};
/** Clicks a Share menu item */
const pick = async (label) => {
  await openShareMenu();
  return page.evaluate((label) => {
    const b = [...document.querySelectorAll('.menu .menu-item')].find(
      (x) =>
        (x.querySelector('.mi-name')?.textContent ?? x.textContent.trim()) ===
        label
    );
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, label);
};
/** …and resolves with the log entry it made */
const share = async (label) => {
  const before = entries().length;
  if (!(await pick(label))) return null;
  for (let i = 0; i < 40 && entries().length === before; i++) await sleep(150);
  return entries()[before] ?? null;
};
const pdfText = (p) => readFileSync(p).toString('latin1');

const mac = process.platform === 'darwin';
const linux = process.platform === 'linux';
const sheetLabel = mac ? 'AirDrop, Messages and more…' : 'Share with an app…';
const revealLabel = mac
  ? 'Show in Finder'
  : linux
    ? 'Show in folder'
    : 'Show in File Explorer';

// The button, next to Print
const btn = await page.evaluate(() => {
  const b = document.querySelector('#share-btn');
  const p = document.querySelector('#print-btn');
  return {
    shown: !!b?.offsetParent,
    disabled: b?.disabled,
    afterPrint: p?.nextElementSibling === b,
    label: b?.textContent.trim(),
    // (the word shows, not only to screen readers)
    labelShown:
      (b?.querySelector('.gb-label')?.getBoundingClientRect().width ?? 0) > 20,
    icon: !!b?.querySelector('svg'),
  };
});
check(
  btn.shown &&
    !btn.disabled &&
    btn.afterPrint &&
    btn.label === 'Share' &&
    btn.labelShown &&
    btn.icon,
  'a Share button next to Print: its icon and the word',
  JSON.stringify(btn)
);

const items = await openShareMenu();
const labels = items.map((i) => i.label);
check(
  JSON.stringify(labels) ===
    JSON.stringify([
      'Email as attachment',
      'Request signature…',
      ...(linux ? [] : [sheetLabel]),
      'Copy the file',
      revealLabel,
    ]) && items.every((i) => !i.disabled),
  linux
    ? 'its menu: email, request a signature, copy, show in folder (Linux has no share sheet)'
    : 'its menu: email, request a signature, the system’s sharing, copy, show in folder',
  JSON.stringify(labels)
);

// A saved, unchanged document: its own file. (On Linux with no email
// app for attachments, as on the test machine, a mailto: link: the PDF
// is copied to paste into the email)
const sameFile = (e) => e && e.file.toLowerCase() === file.toLowerCase();
let e = await share('Email as attachment');
check(
  sameFile(e) &&
    e.action === 'email' &&
    e.via === (mac || linux ? 'mailto' : 'mapi'),
  'email: a new email with the file itself attached',
  JSON.stringify(e)
);
if (!mac && !linux)
  check(
    e?.subject === 'Invoice INV-2048',
    'the email’s subject is the document’s name',
    e?.subject
  );
if (!linux) {
  e = await share(sheetLabel);
  check(
    sameFile(e) && e.action === 'sheet' && e.title === 'Invoice INV-2048.pdf',
    'the system’s sharing: the file itself, titled with its name',
    JSON.stringify(e)
  );
}
e = await share('Copy the file');
check(
  sameFile(e) && e.action === 'copy',
  'copy: the file itself',
  JSON.stringify(e)
);
e = await share(revealLabel);
check(
  sameFile(e) && e.action === 'reveal',
  'show in folder: the file',
  JSON.stringify(e)
);

// Changed: a copy as it is now
await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const docId = v.docIds.get(v.current);
  const a = v.cap('annotation').forDocument(docId);
  a.createAnnotation(0, {
    type: 1,
    id: crypto.randomUUID(),
    pageIndex: 0,
    rect: { origin: { x: 60, y: 60 }, size: { width: 24, height: 24 } },
    contents: 'Shared note 4471',
    color: '#FFD84D',
  });
  await new Promise((r) => setTimeout(r, 600));
});
const dirty = await page.evaluate(
  () => !!document.querySelector('.tab.is-active.is-dirty')
);
e = await share('Copy the file');
const copied = e?.file;
check(
  dirty &&
    copied &&
    !sameFile(e) &&
    basename(copied) === 'Invoice INV-2048.pdf' &&
    basename(dirname(dirname(copied))) === 'Paperwing Share' &&
    existsSync(copied) &&
    pdfText(copied).includes('Shared note 4471'),
  'changed: a copy as it is now, named after it, in a folder of its own',
  JSON.stringify({ dirty, file: copied })
);
check(
  !pdfText(file).includes('Shared note 4471'),
  'and the file itself is left as it was'
);
e = await share('Email as attachment');
check(
  e?.file &&
    e.file !== copied &&
    existsSync(e.file) &&
    pdfText(e.file).includes('Shared note 4471'),
  'each share gets a copy of its own',
  e?.file
);

// Menu ▸ Share… opens the same menu
await page.keyboard.press('Escape');
await clickBox('#menu-btn');
await sleep(400);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.menu .menu-item')].find((x) =>
    x.textContent.trim().startsWith('Share…')
  );
  b?.click();
});
await sleep(500);
const viaMenu = (await menuItems()).map((i) => i.label);
check(
  viaMenu[0] === 'Email as attachment' && viaMenu.includes('Copy the file'),
  'Menu ▸ Share… opens it too',
  JSON.stringify(viaMenu)
);
await page.keyboard.press('Escape');

// A narrow window: the button gives way, Menu ▸ Share… opens under Menu
await page.setViewport({ width: 460, height: 640 });
await sleep(800);
const narrow = await page.evaluate(() => ({
  width: innerWidth,
  shareShown: !!document.querySelector('#share-btn')?.offsetParent,
}));
await clickBox('#menu-btn');
await sleep(400);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.menu .menu-item')].find((x) =>
    x.textContent.trim().startsWith('Share…')
  );
  b?.click();
});
await sleep(500);
const narrowMenu = await page.evaluate(() => {
  const m = document.querySelector('.menu');
  const r = m?.getBoundingClientRect();
  const a = document.querySelector('#menu-btn').getBoundingClientRect();
  return {
    first: m?.querySelector('.mi-name')?.textContent,
    inView:
      !!r && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= a.bottom - 2,
  };
});
check(
  narrow.width <= 480 &&
    !narrow.shareShown &&
    narrowMenu.first === 'Email as attachment' &&
    narrowMenu.inView,
  'a narrow window: Menu ▸ Share… opens it under Menu',
  JSON.stringify({ narrow, narrowMenu })
);
await page.keyboard.press('Escape');
await page.setViewport(null);
await sleep(600);

// A document never saved (dropped from an email: no path): a copy, and
// nothing to show in a folder
const opened = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const bytes = await v.exportBytes(v.current);
  const dt = new DataTransfer();
  dt.items.add(
    new File([bytes], 'Result of a tool.pdf', { type: 'application/pdf' })
  );
  window.dispatchEvent(
    new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
  );
  return true;
});
for (let i = 0; i < 40; i++) {
  const ready = await page.evaluate(
    () =>
      document
        .querySelector('.tab.is-active')
        ?.textContent.includes('Result of a tool') &&
      !!window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total
  );
  if (ready) break;
  await sleep(250);
}
const unsavedItems = await openShareMenu();
await page.keyboard.press('Escape');
e = await share('Copy the file');
check(
  opened &&
    unsavedItems.find((i) => i.label === revealLabel)?.disabled === true &&
    e?.file &&
    basename(e.file) === 'Result of a tool.pdf' &&
    existsSync(e.file),
  'never saved: shared as a copy, not shown in a folder',
  JSON.stringify({
    reveal: unsavedItems.find((i) => i.label === revealLabel),
    file: e?.file,
  })
);

await app.close({ keepProfile: true });

// Redaction marks not applied yet: the text under them is still in the file
const firstShares = entries();
await start(secretProfile, markedFile, secretFile);
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
/** The text of a shared PDF's page, as another reader finds it */
const readText = async (p) => {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(readFileSync(p)),
    isEvalSupported: false,
    useWasm: false,
    verbosity: 0,
  }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  await doc.destroy();
  return items.map((i) => i.str).join(' ');
};
const until = async (fn, timeout = 10000) => {
  const end = Date.now() + timeout;
  let v;
  while (!(v = await fn()) && Date.now() < end) await sleep(150);
  return v;
};
const pendingMarks = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const id = v.docIds.get(v.current);
    if (!id) return -1;
    return v.cap('redaction').forDocument(id).getState().pendingCount;
  });
const question = () =>
  page.evaluate(() => {
    const d = document.querySelector('.dlg[role="alertdialog"]');
    return d
      ? {
          title: d.querySelector('h2').textContent,
          text: d.querySelector('p').textContent,
          buttons: [...d.querySelectorAll('.dlg-actions button')].map((b) =>
            b.textContent.trim()
          ),
        }
      : null;
  });
const answer = async (label) => {
  const box = await page.evaluate((label) => {
    const b = [
      ...document.querySelectorAll('.dlg[role="alertdialog"] button'),
    ].find((x) => x.textContent.trim() === label);
    const r = b?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, label);
  if (box) await page.mouse.click(box.x, box.y);
};
/** Clicks a document's tab, and waits for its page */
const showTab = async (name) => {
  const box = await page.evaluate((name) => {
    const t = [...document.querySelectorAll('.tab')].find((x) =>
      x.textContent.includes(name)
    );
    const r = t?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  }, name);
  if (box) await page.mouse.click(box.x, box.y);
  await until(() =>
    page.evaluate((name) => {
      const v = window.__acro.viewer;
      return (
        !!document
          .querySelector('.tab.is-active')
          ?.textContent.includes(name) &&
        !!v.docIds.get(v.current) &&
        !!v.pageInfo(v.current)?.total
      );
    }, name)
  );
  await sleep(1000);
};
/** The word is dragged over, then Redact Text in the menu over it */
const mark = async () => {
  const [a, b] = await page.evaluate(() => {
    const v = window.__acro.viewer;
    const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
    const s = r.width / v.pageSizes(v.current)[0].width;
    const at = (x) => ({ x: r.left + x * s, y: r.top + (300 - 168) * s });
    return [at(61), at(260)];
  });
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 6 });
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  // (the menu over the text is put in its place)
  await sleep(700);
  const box = await until(() =>
    page.evaluate(() => {
      const b = [
        ...window.__acro.viewer.shadow().querySelectorAll('button'),
      ].find(
        (x) =>
          x.getClientRects().length &&
          /^Redact Text$/i.test(
            x.getAttribute('aria-label') || x.getAttribute('title') || ''
          )
      );
      const r = b?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    })
  );
  if (box) await page.mouse.click(box.x, box.y);
  return until(async () => (await pendingMarks()) === 1);
};
await showTab('Payroll.pdf');
check(
  (await mark()) && (await readText(secretFile)).includes(SECRET),
  'a word marked for redaction, not applied'
);
const ways = [
  ['Copy the file', 'copy'],
  ['Email as attachment', 'email'],
  ...(linux ? [] : [[sheetLabel, 'sheet']]),
];
for (const [i, [label, action]] of ways.entries()) {
  // (applied by the share before: taken back, the mark is pending again)
  if (i) {
    await clickBox('#undo-btn');
    check(
      await until(async () => (await pendingMarks()) === 1),
      `${action}: Undo brings the mark back`
    );
    await sleep(500);
  }
  let before = entries().length;
  await pick(label);
  const asked = await until(question, 4000);
  const early = entries()[before];
  check(
    asked?.title === 'Apply redactions?' &&
      /text under it is still in the file/.test(asked.text) &&
      JSON.stringify(asked.buttons) ===
        JSON.stringify(['Cancel', 'Apply and share']) &&
      !early,
    `${action}: a mark not applied is asked about before anything is shared`,
    JSON.stringify({ asked, shared: early && (await readText(early.file)) })
  );
  await answer('Cancel');
  await sleep(1200);
  check(
    !!asked &&
      !(await question()) &&
      entries().length === before &&
      (await pendingMarks()) === 1,
    `${action}: Cancel shares nothing and leaves the mark`
  );
  before = entries().length;
  await pick(label);
  await until(question, 4000);
  await answer('Apply and share');
  const sent = await until(() => entries()[before]);
  const text = sent?.file ? await readText(sent.file) : '';
  check(
    sent?.action === action &&
      basename(sent.file) === 'Payroll.pdf' &&
      !text.includes(SECRET) &&
      text.includes('This line stays') &&
      (await pendingMarks()) === 0,
    `${action}: Apply and share sends a copy without the text under it`,
    JSON.stringify({ file: sent?.file, text })
  );
}
check(
  (await readText(secretFile)).includes(SECRET),
  'the file itself is left as it was'
);
// Applied: nothing to ask. Showing the file sends nothing
e = await share('Copy the file');
check(
  e?.file && !(await question()) && !(await readText(e.file)).includes(SECRET),
  'applied already: shared without asking'
);
await clickBox('#undo-btn');
await until(async () => (await pendingMarks()) === 1);
e = await share(revealLabel);
check(
  e?.action === 'reveal' && !(await question()),
  `${revealLabel}: doesn’t ask`,
  JSON.stringify(e)
);

// The other ways out: Save a copy, Print ▸ Save as PDF, exporting
/** Files saved so far: the save folder's, and the downloads */
const savedFiles = () =>
  [saveDir, join(secretProfile, 'downloads')].flatMap((dir) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => !/\.(crdownload|tmp)$/.test(f))
          .map((f) => join(dir, f))
      : []
  );
const clickText = (selector, text) =>
  page.evaluate(
    (selector, text) => {
      const b = [...document.querySelectorAll(selector)].find(
        (x) =>
          x.getClientRects().length &&
          !x.disabled &&
          x.textContent.trim() === text
      );
      b?.click();
      return !!b;
    },
    selector,
    text
  );
const openTool = async (name) => {
  await page.evaluate(() => {
    const left = document.querySelector('#left-panel');
    if (left?.classList.contains('is-closed'))
      document.querySelector('#gb-tabs [data-panel="all"]')?.click();
    left?.querySelector('.lp-head-tool [aria-label="Back to tools"]')?.click();
  });
  await sleep(600);
  await page.evaluate((name) => {
    const search = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    search.value = name;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  }, name);
  await sleep(400);
  await clickText('#left-panel .lp-tool', name);
};
/** What a saved file says: a PDF's text, or the file's own */
const said = async (f) =>
  readFileSync(f).subarray(0, 5).toString() === '%PDF-'
    ? readText(f)
    : readFileSync(f, 'utf8');
/** `go` starts it; asked with `button`: Cancel, then again and yes */
const wayOut = async (what, button, go) => {
  const had = savedFiles();
  const started = await go();
  const asked = await until(question, 6000);
  await answer('Cancel');
  await sleep(1200);
  check(
    started &&
      asked?.title === 'Apply redactions?' &&
      JSON.stringify(asked.buttons) === JSON.stringify(['Cancel', button]) &&
      savedFiles().length === had.length &&
      (await pendingMarks()) === 1,
    `${what}: asks, and Cancel saves nothing`,
    JSON.stringify({ started, asked, saved: savedFiles().length - had.length })
  );
  await go();
  await until(question, 6000);
  await answer(button);
  const made = await until(
    () => savedFiles().find((f) => !had.includes(f)),
    30000
  );
  await sleep(500);
  const text = made ? await said(made) : '';
  check(
    text.includes('This line stays') &&
      !text.includes(SECRET) &&
      (await pendingMarks()) === 0,
    `${what}: ${button} saves it without the text under the mark`,
    JSON.stringify({ made, text: text.slice(0, 200) })
  );
  await sleep(500);
  await clickBox('#undo-btn');
  await until(async () => (await pendingMarks()) === 1);
  await sleep(500);
};
await wayOut('Save a copy', 'Apply and save', async () => {
  await page.keyboard.press('Escape');
  return !!(await clickBox('#download-btn'));
});
await wayOut('Print ▸ Save as PDF', 'Apply and save', async () => {
  // (still open after Cancel, to choose again)
  if (!(await page.$('.pd-settings'))) await clickBox('#print-btn');
  return until(() => clickText('.dlg button', 'Save as PDF…'));
});
check(!(await page.$('.pd-settings')), 'the print dialog closes once saved');
await wayOut('Export to text', 'Apply and export', async () => {
  if (!(await page.$('#left-panel .lp-export'))) await openTool('PDF to text');
  return until(() => clickText('#left-panel .accent-btn', 'Extract text'));
});
await openTool('Extract images');
const extracting = await until(() =>
  clickText('#left-panel .accent-btn', 'Extract images')
);
const askedImages = await until(question, 6000);
await answer('Cancel');
check(
  extracting &&
    askedImages?.buttons.includes('Apply and export') &&
    (await pendingMarks()) === 1,
  'Extract images asks too',
  JSON.stringify({ extracting, askedImages })
);

await openTool('Sanitize PDF');
await until(() =>
  page.evaluate(() => {
    const b = document.querySelector('#left-panel .tp-run');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  })
);
const askedTool = await until(question, 6000);
await answer('Cancel');
await sleep(500);
check(
  askedTool?.buttons.includes('Apply and continue') &&
    (await pendingMarks()) === 1,
  'a tool that would drop the marks and leave the text asks too',
  JSON.stringify(askedTool)
);

// Undo as soon as they're applied: the marks come back, not the step before
const pressed = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  const marks = v.cap('redaction').forDocument(v.docIds.get(v.current));
  await marks.commitAllPending().toPromise();
  const left = marks.getState().pendingCount;
  document.querySelector('#undo-btn').click();
  return left;
});
check(
  pressed === 0 && (await until(async () => (await pendingMarks()) === 1)),
  'Undo right after Apply brings the marks back',
  JSON.stringify({ pressed, pending: await pendingMarks() })
);

// Redacted with Annotate & draw: the words go from the properties as well
await openTool('Annotate & draw');
await sleep(1500);
const titleOf = async (f) =>
  (
    await PDFDocument.load(readFileSync(f), { updateMetadata: false })
  ).getTitle();
const cleaned = (t) => !!t && t.includes('Pay of') && !t.includes(SECRET);
let from = entries().length;
await pick('Copy the file');
await until(question, 4000);
await answer('Apply and share');
const sharedClean = await until(() => entries()[from]);
const copyOf = async () => {
  const had = savedFiles();
  await page.keyboard.press('Escape');
  await clickBox('#download-btn');
  return until(() => savedFiles().find((f) => !had.includes(f)));
};
const copyClean = await copyOf();
await sleep(500);
const titles = [
  sharedClean && (await titleOf(sharedClean.file)),
  copyClean && (await titleOf(copyClean)),
];
check(
  titles.every(cleaned),
  'redacted in Annotate & draw: gone from the title of what’s shared and copied',
  JSON.stringify(titles)
);
await openTool('Page numbers');
const numbered = await until(() =>
  page.evaluate(() => {
    const b = document.querySelector('#left-panel .tp-run');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  })
);
const changed = await until(() =>
  page.evaluate(
    () =>
      /number/i.test(
        document.querySelector('#undo-btn')?.getAttribute('aria-label') ?? ''
      ) && !!window.__acro.viewer.docIds.get(window.__acro.viewer.current)
  )
);
await sleep(800);
const later = await copyOf();
await sleep(500);
const laterTitle = later && (await titleOf(later));
check(
  numbered && changed && cleaned(laterTitle),
  'and still once its pages have changed',
  JSON.stringify({
    numbered,
    changed,
    laterTitle,
    said: await page.evaluate(() =>
      [...document.querySelectorAll('.toast, .dlg')].map((t) => t.textContent)
    ),
  })
);

// A mark that came with the file, the document unchanged since: applied, it
// has changed, so its file isn't what's shared or left as saved
await showTab('Marked.pdf');
const cameWith = await until(async () => (await pendingMarks()) === 1);
let before = entries().length;
await pick('Copy the file');
const askedIt = await until(question, 4000);
await answer('Apply and share');
const first = await until(() => entries()[before]);
const again = await share('Copy the file');
const texts = [];
for (const s of [first, again]) texts.push(s && (await readText(s.file)));
check(
  cameWith &&
    !!askedIt &&
    texts.every((t) => t?.includes('This line stays') && !t.includes(SECRET)),
  'a mark that came with the file: asked about, and gone from both shares after',
  JSON.stringify({ cameWith, asked: askedIt?.title, texts })
);
await clickBox('#undo-btn');
await until(async () => (await pendingMarks()) === 1);
await sleep(500);
await clickBox('#save-btn');
const askedToSave = await until(question, 4000);
await answer('Apply and save');
await until(async () => !(await readText(markedFile)).includes(SECRET));
const savedText = await readText(markedFile);
check(
  JSON.stringify(askedToSave?.buttons) ===
    JSON.stringify(['Cancel', 'Apply and save']) &&
    savedText.includes('This line stays') &&
    !savedText.includes(SECRET),
  'and Apply and save takes it out of the file',
  JSON.stringify({ asked: askedToSave?.buttons, savedText })
);
await app.close({ keepProfile: true });
// (the copies shared, then the profiles)
for (const l of [...firstShares, ...entries()])
  if (l.file && basename(dirname(dirname(l.file))) === 'Paperwing Share')
    rmSync(dirname(l.file), { recursive: true, force: true });
// (the app may still be writing there as it goes: a slow CI machine)
for (const dir of [profile, secretProfile])
  try {
    rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 30,
      retryDelay: 300,
    });
  } catch (e) {
    console.log(`note the profile was left behind: ${e.code}`);
  }
console.log(
  failures ? `${failures} check(s) failed` : 'all share checks passed'
);
process.exit(failures ? 1 : 0);
