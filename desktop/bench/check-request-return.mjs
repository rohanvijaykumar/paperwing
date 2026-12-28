/**
 * Request signature, all the way round, with real clicks and keys: a PDF is
 * sent from the app, signed on the signing page in Chrome, and opened in the
 * app again, where one banner says what came back, with nothing to press:
 *  - everything filled in and nothing else changed
 *  - fields that aren't filled in, by name; nothing filled in at all
 *  - a price changed, a line covered up, something drawn outside the marked
 *    fields, a page added: said, and Compare shows what was sent beside it
 *  - saved anew by another app: compared page by page, the same and changed
 *  - the sender's own document, saved and opened again: no banner; nor for a
 *    request somebody else sent
 *  - the copy deleted: it says it can't be checked
 *  - saved next to the document that was sent, never over another file
 * PAPERWING_SHARE_DRY_RUN writes the email to a log instead of opening it.
 *   node bench/check-request-return.mjs [--no-build] [--shots <folder>]
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { launchChrome, servePage } from './sign-page-server.mjs';
import {
  addTo,
  appModules,
  contract,
  plain,
} from './sign-request-fixtures.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'request-return-'));
const profile = mkdtempSync(join(TMP, 'pw-request-return-'));
const at = process.argv.indexOf('--shots');
const shots = at > 0 ? resolve(process.argv[at + 1]) : join(root, 'shots');
mkdirSync(shots, { recursive: true });
const mine = join(root, 'Mine');
const downloads = join(root, 'Downloads');
mkdirSync(mine);
mkdirSync(downloads);
const logFile = join(profile, 'share-log.jsonl');

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};

const mods = await appModules();
const { PDFDocument, PDFName, PDFString, StandardFonts, rgb } = mods.pdfLib;
const own = join(mine, 'Agreement.pdf');
writeFileSync(own, plain());

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const [pageServer, app] = await Promise.all([
  servePage({ build: !process.argv.includes('--no-build') }),
  launch({ profile, env: { PAPERWING_SHARE_DRY_RUN: '1' } }),
]);
const chrome = await launchChrome();
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });
await page.evaluate(() => {
  document.documentElement.dataset.theme = 'light';
});
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });

const until = async (fn, arg, timeout = 15000, on = page) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await on.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(80);
  }
  return false;
};
/** Clicks an element that's really there to press */
async function press(selector, text, on = page) {
  const p = await until(
    ({ selector, text }) => {
      const e = [...document.querySelectorAll(selector)].find(
        (x) =>
          x.getClientRects().length &&
          (text === undefined || x.textContent.trim() === text)
      );
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      return e.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    },
    { selector, text },
    8000,
    on
  );
  if (!p) throw new Error(`can't press ${selector} ${text ?? ''}`);
  await on.mouse.click(p.x, p.y);
  await sleep(120);
}
async function chord(key) {
  await page.keyboard.down(MOD);
  await page.keyboard.press(key);
  await page.keyboard.up(MOD);
  await sleep(300);
}

async function openPdf(file) {
  await app.openFile(file);
  const there = await until(
    (name) =>
      document.querySelector('.tab.is-active')?.textContent.includes(name) &&
      !!window.__acro.viewer.pageInfo(window.__acro.viewer.current)?.total,
    basename(file)
  );
  if (!there) throw new Error(`${basename(file)} didn't open`);
}
const banner = (timeout = 25000) =>
  until(
    () => {
      const b = document.querySelector('#return-bar');
      return (
        b &&
        b.dataset.tone !== 'checking' && {
          tone: b.dataset.tone,
          text: b.querySelector('p').textContent,
          buttons: [...b.querySelectorAll('.rb-actions button')].map(
            (x) => x.textContent
          ),
        }
      );
    },
    undefined,
    timeout
  );
async function closeTab() {
  await chord('w');
  if (await page.$('.dlg-backdrop'))
    await press('.dlg-backdrop button', "Don't save");
  await sleep(300);
}

/** A file that came back: opened, and what the banner says */
async function comes(name, bytes) {
  const file = join(downloads, `${name}.pdf`);
  writeFileSync(file, bytes);
  await openPdf(file);
  return { file, says: await banner() };
}
/** How much ink the signature's field has as it's seen (its dark pixels),
 *  and the page's text below the fields as it was drawn. Not the window's
 *  own pixels: the page is a fraction of one off, and how that's smoothed
 *  can change on a slow computer. */
async function looks() {
  // (nothing under the pointer)
  await page.mouse.move(700, 880);
  // (the page's first tile at the size it's shown comes last, and late on a
  // slow computer)
  await until(() =>
    [...window.__acro.viewer.shadow().querySelectorAll('img')].some(
      (e) => e.naturalWidth === 768 && e.naturalHeight === 768
    )
  );
  const box = await page.evaluate(() => {
    const root = window.__acro.viewer.shadow();
    const r = root.querySelector('.pwf-sig').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const seen = await page.screenshot({ clip: box, encoding: 'base64' });
  return page.evaluate(async (seen) => {
    const pixels = (img, ...area) => {
      const c = document.createElement('canvas');
      [c.width, c.height] = area.slice(2);
      const x = c.getContext('2d');
      x.drawImage(img, -area[0], -area[1]);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    const img = new Image();
    img.src = `data:image/png;base64,${seen}`;
    await img.decode();
    const field = pixels(img, 0, 0, img.width, img.height);
    let ink = 0;
    for (let i = 0; i < field.length; i += 4)
      if (field[i] + field[i + 1] + field[i + 2] < 200) ink++;
    const tile = [
      ...window.__acro.viewer.shadow().querySelectorAll('img'),
    ].find((e) => e.naturalWidth === 768 && e.naturalHeight === 768);
    if (!tile) return { ink, text: null };
    const text = pixels(tile, 90, 490, 670, 200);
    const sum = await crypto.subtle.digest('SHA-256', text);
    const lines = text.some((v, i) => i % 4 === 0 && v < 100);
    return { ink, text: lines && [...new Uint8Array(sum)].join() };
  }, seen);
}
/** The fields that can be filled in or signed in the app */
const open = () =>
  page.evaluate(() =>
    [
      ...window.__acro.viewer
        .shadow()
        .querySelectorAll('.pwf-sign, section :is(input, select, textarea)'),
    ]
      .filter((e) => !e.disabled && !e.readOnly && e.offsetWidth)
      .map((e) => e.name || 'signature')
      .sort()
      .join()
  );
const said = (s) => (s ? `${s.tone}: ${s.text}` : 'nothing');

/* Sent from the app -------------------------------------------------- */

const sentFiles = () =>
  existsSync(logFile)
    ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
    : [];

async function send() {
  await openPdf(own);
  await press('#global-tabs button, #gb-tabs button, .global-tab', 'E-Sign');
  await press('#left-panel .lp-tool', 'Request signature');
  await until(() => !!window.__formPrep(window.__acro.viewer.current));
  await sleep(900);
  await press('#rq-name-0');
  await page.keyboard.type('Sam Lee');
  await press('#rq-email-0');
  await page.keyboard.type('sam@example.com');
  const place = async (pick, x, y) => {
    await press(`#left-panel .tp-tool-btn[data-type="${pick}"]`);
    // (the page may still be being drawn)
    const p = await until(
      ({ x, y }) => {
        const v = window.__acro.viewer;
        const r = v
          .shadow()
          .querySelector('.ffc-layer[data-page="0"]')
          .getBoundingClientRect();
        const s = r.width / v.pageSizes(v.current)[0].width;
        return { x: r.x + x * s, y: r.y + y * s };
      },
      { x, y }
    );
    if (!p) throw new Error('the page is not shown');
    await page.mouse.click(p.x, p.y);
    await sleep(250);
  };
  await place('block', 330, 180);
  await place('checkbox', 480, 200);
  await press('#rq-my-name');
  await page.keyboard.type('Alex Morgan');
  await press('#rq-my-email');
  await page.keyboard.type('alex@example.com');
  await press('#left-panel .tp-run');
  for (let i = 0; i < 100 && !sentFiles().length; i++) await sleep(100);
  const file = sentFiles()[0]?.file;
  if (!file) throw new Error('nothing was sent');
  await until(() => !window.__formPrep(window.__acro.viewer.current).dirty);
  // (the sender keeps working on their own: saved, with the fields in it)
  await chord('s');
  await until(() => !document.querySelector('.tab.is-active.is-dirty'));
  await closeTab();
  return readFileSync(file);
}

/* Signed on the page ------------------------------------------------- */

async function signOnPage(sent) {
  const file = join(root, 'Agreement.pdf');
  writeFileSync(file, sent);
  const p = await chrome.newPage();
  await p.setViewport({ width: 1200, height: 860 });
  await p.evaluateOnNewDocument(() => {
    // (an email app mustn't open here)
    document.addEventListener(
      'click',
      (e) => {
        if (e.target.closest?.('a[href^="mailto:"]')) e.preventDefault();
      },
      true
    );
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  const cdp = await p.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: root,
  });
  await p.goto(`${pageServer.origin}/sign/`);
  await (await p.waitForSelector('#sp-file')).uploadFile(file);
  await p.waitForSelector('#sp-next');
  await p.waitForSelector('.sp-page canvas');
  await sleep(500);
  await press('.sp-sign[data-field="Signature"]', undefined, p);
  await p.waitForSelector('.fs-dialog');
  await p.click('.fs-dialog .accent-btn');
  await p.waitForFunction(() => !document.querySelector('.fs-dialog'));
  await press('.sp-fields input[type="checkbox"]', undefined, p);
  await p.waitForFunction(() =>
    /Ready to send/.test(document.querySelector('.sp-count').textContent)
  );
  await press('#sp-next', undefined, p);
  await p.waitForSelector('#sp-send');
  await press('#sp-send', undefined, p);
  const out = join(root, 'Agreement signed.pdf');
  for (let i = 0; i < 100 && !existsSync(out); i++) await sleep(100);
  await sleep(300);
  await p.close();
  return readFileSync(out);
}

try {
  const sent = await send();
  const signed = await signOnPage(sent);
  writeFileSync(join(shots, 'signed.pdf'), signed);
  check(
    signed.subarray(0, sent.length).equals(sent) && signed.length > sent.length,
    'sent from the app, signed on the page'
  );

  // What the fixtures are made from
  const before = await PDFDocument.load(sent, { updateMetadata: false });
  const { context } = before;
  const trailer = {
    size: context.largestObjectNumber + 200,
    root: String(context.trailerInfo.Root),
    info: String(context.trailerInfo.Info),
  };
  const fresh = (n) => context.largestObjectNumber + 100 + n;

  // ---- as it should be ----
  let { says, file } = await comes('Agreement signed', signed);
  check(
    says?.tone === 'ok' &&
      says.text === 'Sam Lee filled in everything. Nothing else changed.',
    'signed: everything is filled in and nothing else changed',
    said(says)
  );
  check(
    says.buttons.join() === 'Save next to the original',
    'nothing to press; it can be saved next to the original'
  );
  await sleep(1500);
  await shot('ok');
  const inkSigned = await looks();
  check(!(await open()), 'what was signed is locked in the app', await open());

  // ---- next to the original, never over a file ----
  writeFileSync(join(mine, 'Agreement signed.pdf'), 'already here');
  const ownBefore = readFileSync(own);
  await press('#return-bar button', 'Save next to the original');
  const beside = join(mine, 'Agreement signed (2).pdf');
  await until(() =>
    document
      .querySelector('.tab.is-active')
      ?.textContent.includes('Agreement signed (2)')
  );
  check(
    existsSync(beside) &&
      readFileSync(beside).equals(signed) &&
      readFileSync(join(mine, 'Agreement signed.pdf'), 'utf8') ===
        'already here' &&
      readFileSync(own).equals(ownBefore) &&
      readFileSync(file).equals(signed),
    'saved beside it under a free name, byte for byte, nothing overwritten'
  );
  check(
    await until(() => {
      const b = document.querySelector('#return-bar');
      return b && !b.querySelector('.rb-actions button');
    }),
    'the banner stays, without the button'
  );
  await page.keyboard.press('Escape');
  await closeTab();
  await openPdf(beside);
  says = await banner();
  await sleep(1500);
  const { ink: inkBeside } = await looks();
  check(
    says?.tone === 'ok' &&
      Math.abs(inkBeside - inkSigned.ink) < inkSigned.ink / 10,
    'opened again, the copy still shows the signature',
    `${said(says)} ${inkBeside} of ${inkSigned.ink}`
  );
  await closeTab();

  // ---- the sender's own document ----
  await openPdf(own);
  await sleep(2500);
  check(!(await page.$('#return-bar')), 'the sender’s own document has none');
  await closeTab();

  // ---- not filled in ----
  ({ says } = await comes('Not signed', sent));
  check(
    says?.tone === 'missing' && /^Nothing is filled in yet/.test(says.text),
    'nothing filled in',
    said(says)
  );
  await sleep(1500);
  const inkSent = await looks();
  check(/signature/.test(await open()), 'what was sent isn’t', await open());
  check(
    inkSigned.ink > 200 && inkSent.ink < inkSigned.ink / 2,
    'the signature shows on the page',
    `${inkSigned.ink}, ${inkSent.ink} before`
  );
  check(
    inkSigned.text && inkSigned.text === inkSent.text,
    'and the text stays as it was'
  );
  await closeTab();
  const nameField = before.getForm().getField('Name').acroField;
  const named = nameField.dict.clone(context);
  named.set(PDFName.of('V'), PDFString.of('Sam Lee'));
  const nameRef = context.getObjectRef(nameField.dict);
  ({ says } = await comes(
    'Half',
    addTo(sent, trailer, { [nameRef.objectNumber]: named.toString() })
  ));
  check(
    says?.tone === 'missing' &&
      says.text ===
        'Sam Lee hasn’t filled in Signature, Date signed and Checkbox 5. Nothing else changed.',
    'the fields that aren’t filled in, by name',
    said(says)
  );
  await shot('missing');
  await closeTab();

  // ---- changed ----
  // (Fees and payment's line, with the price: covered, and another over it)
  const after = await PDFDocument.load(signed, { updateMetadata: false });
  const pageRef = after.getPage(0).ref;
  const pageDict = after.getPage(0).node.clone();
  const height = after.getPage(0).getHeight();
  const cover = `q 1 1 1 rg 60 ${height - 640} 400 60 re f Q\n`;
  const text = `${cover}BT /F1 11 Tf 66 ${height - 620} Td (The total fee is 4,800.) Tj ET`;
  const stream = (dict, data) =>
    `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
  const withContent = (data) => {
    const d = pageDict.clone(after.context);
    const had = d.get(PDFName.of('Contents'));
    const list = had.asArray ? had.asArray().map(String) : [String(had)];
    const body = d
      .toString()
      .replace(
        /\/Contents (\[[^\]]*\]|\d+ \d+ R)/,
        `/Contents [${list.join(' ')} ${fresh(0)} 0 R]`
      );
    return { [pageRef.objectNumber]: body, [fresh(0)]: stream('', data) };
  };
  ({ says } = await comes(
    'Another price',
    addTo(signed, trailer, withContent(text))
  ));
  check(
    says?.tone === 'changed' &&
      says.text ===
        'This isn’t only signed: page 1 is different from what you sent.' &&
      says.buttons.includes('Compare'),
    'a changed price is said, with its page',
    said(says)
  );
  await sleep(500);
  await shot('changed');

  // Compare: what was sent, beside it
  await press('#return-bar button', 'Compare');
  const compared = await until(
    () =>
      document
        .querySelector('.tab.is-active')
        ?.textContent.includes('Agreement (as sent)') &&
      /Another price/.test(
        document.querySelector('#left-panel')?.textContent ?? ''
      ) &&
      document.querySelector('#side-panel')?.innerText
  );
  check(!!compared, 'Compare opens with what was sent and what came back');
  await sleep(3500);
  await shot('compare');
  check(
    !(await page.$('#return-bar')) &&
      !(await page.$('.tab.is-active.is-dirty')),
    'the copy has no banner of its own, and closing it asks nothing'
  );
  await closeTab();
  await closeTab();

  ({ says } = await comes(
    'Covered',
    addTo(signed, trailer, withContent(cover))
  ));
  check(says?.tone === 'changed', 'a covered-up line', said(says));
  await closeTab();

  // A stamp outside the marked fields, as an annotation of its own
  const annots = pageDict.lookup(PDFName.of('Annots')).asArray().map(String);
  const outside = pageDict
    .toString()
    .replace(
      /\/Annots (\[[^\]]*\]|\d+ \d+ R)/,
      `/Annots [${annots.join(' ')} ${fresh(1)} 0 R]`
    );
  ({ says } = await comes(
    'Stamped',
    addTo(signed, trailer, {
      [pageRef.objectNumber]: outside,
      [fresh(1)]:
        `<< /Type /Annot /Subtype /Stamp /F 4 /Rect [60 ${height - 640} 460 ${height - 580}] /AP << /N ${fresh(2)} 0 R >> >>`,
      [fresh(2)]: stream(
        '/Type /XObject /Subtype /Form /BBox [0 0 100 20]',
        '1 1 1 rg 0 0 100 20 re f'
      ),
    })
  ));
  check(
    says?.tone === 'changed' && /page 1/.test(says.text),
    'something drawn outside the marked fields',
    said(says)
  );
  await closeTab();

  // Added, and nothing shows: not said to be fine
  ({ says } = await comes(
    'Hidden',
    addTo(signed, trailer, { [fresh(3)]: '<< /Hidden true >>' })
  ));
  check(
    says?.tone === 'unsure' &&
      /^This PDF was changed in another way/.test(says.text),
    'something added that doesn’t show',
    said(says)
  );
  await shot('unsure');
  await closeTab();

  // ---- another app saved it anew ----
  const anew = await PDFDocument.load(signed, { updateMetadata: false });
  ({ says } = await comes('Saved anew', await anew.save()));
  check(
    says?.tone === 'ok' &&
      says.text ===
        'Sam Lee filled in everything. Another app saved this PDF, and nothing else looks different.',
    'saved anew by another app: nothing else looks different',
    said(says)
  );
  await closeTab();
  const flat = await PDFDocument.load(signed, { updateMetadata: false });
  // (an empty signature field has no picture, which pdf-lib trips over)
  {
    const { context: c } = flat;
    const picture = c.register(
      c.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 1, 1] })
    );
    for (const w of flat.getForm().getField('Signature').acroField.getWidgets())
      w.dict.set(PDFName.of('AP'), c.obj({ N: picture }));
  }
  flat.getForm().flatten();
  ({ says } = await comes('Flattened', await flat.save()));
  check(
    says?.tone === 'ok' && /nothing else looks different/.test(says.text),
    'its fields made part of the page: still filled in',
    said(says)
  );
  await closeTab();
  const font = await anew.embedFont(StandardFonts.Helvetica);
  const p1 = anew.getPage(0);
  p1.drawRectangle({
    x: 180,
    y: height - 618,
    width: 40,
    height: 12,
    color: rgb(1, 1, 1),
  });
  p1.drawText('48.9', { x: 184, y: height - 616, size: 10, font });
  ({ says } = await comes('Saved anew, changed', await anew.save()));
  check(
    says?.tone === 'changed' && /page 1 is different/.test(says.text),
    'saved anew with another price',
    said(says)
  );
  await closeTab();
  anew.addPage();
  ({ says } = await comes('A page more', await anew.save()));
  check(
    says?.tone === 'changed' && /3 pages, and you sent 2/.test(says.text),
    'a page added',
    said(says)
  );
  await closeTab();

  // ---- somebody else's request, not signed ----
  ({ file } = { file: join(downloads, 'Theirs.pdf') });
  writeFileSync(file, await contract(mods));
  await openPdf(file);
  await sleep(2500);
  check(
    !(await page.$('#return-bar')),
    'a request somebody else sent has none'
  );
  await closeTab();

  // ---- a narrow window, dark ----
  await comes('Again', signed);
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.setViewport({ width: 360, height: 280 });
  await sleep(700);
  await shot('small');
  check(
    await page.evaluate(() => {
      const b = document.querySelector('#return-bar');
      const r = b?.getBoundingClientRect();
      const close = b?.querySelector('[aria-label="Dismiss"]');
      const c = close?.getBoundingClientRect();
      return (
        !!r &&
        r.left >= 0 &&
        r.right <= innerWidth + 0.5 &&
        r.bottom <= innerHeight &&
        close.contains(
          document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2)
        )
      );
    }),
    'the banner fits 360×280, and can be closed there'
  );
  await page.setViewport({ width: 1440, height: 900 });
  await sleep(300);
  await press('#return-bar [aria-label="Dismiss"]');
  check(!(await page.$('#return-bar')), 'and is gone once it’s closed');
  await closeTab();

  // ---- the copy is gone ----
  const copies = join(profile, 'Signature requests');
  for (const f of readdirSync(copies)) rmSync(join(copies, f));
  ({ says } = await comes('Later', signed));
  check(
    says?.tone === 'unsure' && /can’t be checked/.test(says.text),
    'without the copy it says it can’t be checked',
    said(says)
  );
} catch (err) {
  await shot('failed').catch(() => {});
  check(false, String(err.stack || err));
} finally {
  await app.close({ keepProfile: true });
  await chrome.close();
  pageServer.close();
  for (const e of sentFiles())
    if (e.file && basename(dirname(dirname(e.file))) === 'Paperwing Share')
      rmSync(dirname(e.file), { recursive: true, force: true });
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
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
console.log(`screenshots: ${shots}`);
process.exit(failures ? 1 : 0);
