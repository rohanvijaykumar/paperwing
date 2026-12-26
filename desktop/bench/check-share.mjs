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
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
const logFile = join(profile, 'share-log.jsonl');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const app = await launch({
  profile,
  args: [file],
  env: { PAPERWING_SHARE_DRY_RUN: '1' },
});
const { page } = app;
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
/** Clicks a Share menu item; resolves with the log entry it made */
const share = async (label) => {
  const before = entries().length;
  await openShareMenu();
  const clicked = await page.evaluate((label) => {
    const b = [...document.querySelectorAll('.menu .menu-item')].find(
      (x) =>
        (x.querySelector('.mi-name')?.textContent ?? x.textContent.trim()) ===
        label
    );
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, label);
  if (!clicked) return null;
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
// (the copies shared, then the profile)
for (const l of entries())
  if (l.file && basename(dirname(dirname(l.file))) === 'Paperwing Share')
    rmSync(dirname(l.file), { recursive: true, force: true });
// (the app may still be writing there as it goes: a slow CI machine)
try {
  rmSync(profile, {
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
