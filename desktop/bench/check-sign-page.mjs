/**
 * The signing page (paperwingapp.com/sign, src/sign/): built, served with
 * its own strict policy, and used in Chrome with real clicks and keys.
 *  - a request is opened, filled in, signed (typed, drawn, a picture) and
 *    sent back: the file saved is the original with an addition at its end,
 *    with every answer and signature in it, each signature inside its field
 *  - what's left is counted; the date and a repeated name fill themselves
 *    in; only the fields asked for can be changed
 *  - what's sent back is locked: the signer's own fields are read only, the
 *    others aren't, and the page says so when it's opened again
 *  - sending back: the email is addressed to the sender; on a phone the
 *    share menu gets the PDF
 *  - what's typed is held to what the sender set: numbers, a range, amounts
 *    and their total, an email address, a date
 *  - pages that are turned; a form that isn't a request; the keyboard only
 *  - a file that isn't a PDF, is damaged, is locked, or has no fields
 *  - nothing goes out, nothing is kept, and nothing breaks the policy
 *  - it fits a phone and a 360×280 window
 *   node bench/check-sign-page.mjs [--no-build] [--shots <folder>]
 * CHROME_PATH picks the browser.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  appModules,
  contract,
  locked,
  order,
  plain,
  SENDER,
} from './sign-request-fixtures.mjs';
import { launchChrome, servePage } from './sign-page-server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const SHOTS = process.argv.includes('--shots') ? resolve(arg('--shots')) : '';
const tmp = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-sign-'));

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

// ---- build and serve ----

const {
  origin: ORIGIN,
  missing,
  close: closeServer,
} = await servePage({
  build: !process.argv.includes('--no-build'),
});

// ---- the documents ----

const app = await appModules();
const { PDFDocument, PDFName, PDFDict, PDFArray } = app.pdfLib;
const put = (name, bytes) => {
  const p = join(tmp, name);
  writeFileSync(p, bytes);
  return p;
};
const request = put('Service Agreement.pdf', await contract(app));
const form = put('Form.pdf', await contract(app, { request: false }));
const turned = {};
for (const turn of [90, 180, 270])
  turned[turn] = put(`Turned ${turn}.pdf`, await contract(app, { turn }));

/** A scan of a signature: a dark stroke on white paper */
function signaturePng() {
  const w = 240;
  const h = 80;
  const rows = Buffer.alloc((w * 3 + 1) * h, 255);
  for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
  for (let x = 20; x < 220; x++) {
    const mid = Math.round(40 + 20 * Math.sin(x / 14));
    for (let y = mid - 3; y <= mid + 3; y++)
      rows.fill(20, y * (w * 3 + 1) + 1 + x * 3, y * (w * 3 + 1) + 4 + x * 3);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let c = 0xffffffff;
    for (const b of body) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const png = put('signature.png', signaturePng());

/** What's in a signed PDF: its answers, and its signatures' places */
async function read(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const values = {};
  const locked = [];
  for (const f of doc.getForm().getFields()) {
    const n = f.getName();
    if (f.isReadOnly()) locked.push(n);
    values[n] = f.getText
      ? (f.getText() ?? '')
      : f.isChecked
        ? f.isChecked()
        : null;
  }
  const stamps = [];
  for (const [p, page] of doc.getPages().entries()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    const all = Array.from({ length: annots?.size() ?? 0 }, (_, i) =>
      annots.lookup(i, PDFDict)
    );
    const rect = (d) =>
      d
        .lookup(PDFName.of('Rect'), PDFArray)
        .asArray()
        .map((n) => n.asNumber());
    const sub = (d) => String(d.get(PDFName.of('Subtype')));
    for (const a of all.filter((d) => sub(d) === '/Stamp')) {
      const r = rect(a);
      const over = all.find((d) => {
        if (sub(d) !== '/Widget') return false;
        const b = rect(d);
        return (
          r[0] >= b[0] - 0.6 &&
          r[1] >= b[1] - 0.6 &&
          r[2] <= b[2] + 0.6 &&
          r[3] <= b[3] + 0.6
        );
      });
      stamps.push({
        page: p,
        field: over
          ? (
              over.lookup(PDFName.of('T')) ??
              over.lookup(PDFName.of('Parent')).lookup(PDFName.of('T'))
            ).decodeText()
          : `nothing (${r.map(Math.round)})`,
      });
    }
  }
  return { values, stamps, locked };
}

const added = (bytes, path) => {
  const original = readFileSync(path);
  return (
    bytes.length > original.length &&
    bytes.subarray(0, original.length).equals(original)
  );
};

// ---- the browser ----

const browser = await launchChrome();

const outside = new Set();
const problems = [];
/** Files that can't be opened: PDF.js's own error is written down */
let expecting = false;
let folder = 0;

/** A visit to the page, in a browser that remembers nothing */
async function visit({ width = 1280, height = 860, dark, phone, share } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({
    width,
    height,
    ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ]);
  page.on('request', (r) => {
    const url = r.url();
    if (/^(blob|data):/.test(url)) return;
    if (!url.startsWith(`${ORIGIN}/sign/`) || r.method() !== 'GET')
      if (!url.endsWith('/favicon.ico')) outside.add(`${r.method()} ${url}`);
  });
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !expecting)
      problems.push(`console: ${m.text()}`);
  });
  page.on('dialog', (d) => void d.accept());
  const downloads = join(tmp, `saved-${++folder}`);
  mkdirSync(downloads);
  const cdp = await context.newPage().then((p) => p.createCDPSession());
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    browserContextId: context.id,
    downloadPath: downloads,
  });
  await page.bringToFront();
  await page.evaluateOnNewDocument((shares) => {
    window.__mail = [];
    window.__shared = [];
    // (an email app mustn't open here)
    document.addEventListener(
      'click',
      (e) => {
        const a = e.target.closest?.('a[href^="mailto:"]');
        if (!a) return;
        e.preventDefault();
        window.__mail.push(a.href);
      },
      true
    );
    addEventListener('securitypolicyviolation', (e) =>
      console.error(`policy: ${e.violatedDirective} ${e.blockedURI}`)
    );
    Object.defineProperty(navigator, 'canShare', {
      value: shares ? (d) => !!d?.files?.length : undefined,
    });
    if (shares)
      Object.defineProperty(navigator, 'share', {
        value: async (d) => {
          const f = d.files[0];
          window.__shared.push({
            name: f.name,
            type: f.type,
            text: d.text,
            bytes: Array.from(new Uint8Array(await f.arrayBuffer())),
          });
        },
      });
  }, !!share);
  await page.goto(`${ORIGIN}/sign/`);
  await page.waitForSelector('#sp-choose');
  const saved = async (n = 1) => {
    for (let i = 0; i < 100; i++) {
      const files = readdirSync(downloads).filter((f) => f.endsWith('.pdf'));
      if (files.length >= n) {
        await sleep(100);
        return files.map((f) => join(downloads, f));
      }
      await sleep(100);
    }
    return [];
  };
  return { page, saved, close: () => context.close() };
}

async function open(page, path) {
  const input = await page.$('#sp-file');
  await input.uploadFile(path);
  await page.waitForFunction(
    () => document.querySelector('#sp-next, .is-problem'),
    { timeout: 20000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#sp-next') ||
      document.querySelector('.sp-count')?.textContent,
    { timeout: 20000 }
  );
}

const count = (page) =>
  page.$eval('.sp-count', (e) => e.textContent.replace(/\s+/g, ' ').trim());
const text = (page, sel) =>
  page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
/** What's in the field with this name */
const value = (page, name) =>
  page.$eval(`.sp-fields [name="${name}"]`, (e) =>
    e.type === 'checkbox' ? e.checked : e.value
  );
const focused = (page) =>
  page.evaluate(
    () =>
      document.activeElement?.dataset.field ??
      document.activeElement?.getAttribute('name') ??
      document.activeElement?.id ??
      ''
  );
const drawn = (page) =>
  page.waitForFunction(() => document.querySelector('.sp-page canvas'), {
    timeout: 15000,
  });
const shot = async (page, name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await sleep(350);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

/** In the signature dialog: this tab, and Add */
async function signWith(page, how, words) {
  await page.waitForSelector('.fs-dialog');
  if (how === 'type') {
    if (words) {
      await page.$eval('.fs-type-input', (e) => e.select());
      await page.keyboard.type(words);
    }
  } else if (how === 'draw') {
    await page.click('.fs-tabs [role="tab"]:nth-child(2)');
    const b = await (await page.$('.fs-draw')).boundingBox();
    await page.mouse.move(b.x + 40, b.y + b.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++)
      await page.mouse.move(
        b.x + 40 + i * 14,
        b.y + b.height / 2 + (i % 2 ? -30 : 30),
        { steps: 3 }
      );
    await page.mouse.up();
  } else {
    await page.click('.fs-tabs [role="tab"]:nth-child(3)');
    await (await page.$('.fs-pad-image input[type="file"]')).uploadFile(png);
    await page.waitForSelector('.fs-image-preview:not([hidden]) > *');
  }
  await page.click('.fs-dialog .accent-btn');
  await page.waitForFunction(() => !document.querySelector('.fs-dialog'));
}

const sign = (page, name) => page.click(`.sp-sign[data-field="${name}"]`);

async function guard(what, run) {
  try {
    await run();
  } catch (err) {
    check(false, what, err?.stack ?? String(err));
  }
}

// ---- a request, start to end, on a computer ----

await guard('a request on a computer', async () => {
  const v = await visit({ share: true });
  const { page } = v;
  await shot(page, 'start-computer-light');
  await open(page, request);
  await drawn(page);
  check(
    (await text(page, '.sp-asked')).startsWith(
      'Daniel Reyes (daniel@example.com) asks you to sign'
    ),
    'says who asks, and their address'
  );
  // (initials, signature, two names, the box to tick; the date is in)
  check(
    (await count(page)) === '5 required left',
    "counts what's left",
    await count(page)
  );
  const day = app.formatDateExample('mmmm d, yyyy');
  check((await value(page, 'Date_1')) === day, 'the date is filled in', day);
  check(
    await page.$eval('.sp-fields [name="Office_use"]', (e) => e.disabled),
    "a field that isn't the signer's can't be changed"
  );
  await page.click('#sp-next');
  check((await focused(page)) === 'Initials_1', 'Next goes to the first field');
  check(
    (await text(page, '#sp-next')) === 'Add initials',
    'on it, the button signs it'
  );
  await page.click('#sp-next');
  await signWith(page, 'type', 'MO');
  check((await count(page)) === '4 required left', 'initials count');
  await page.click('#sp-next');
  check(
    (await focused(page)) === 'Signature_1',
    'then to the next page',
    await focused(page)
  );
  await shot(page, 'sign-computer-light');
  await sign(page, 'Signature_1');
  await signWith(page, 'type', 'Maya Okafor');
  check(
    (await value(page, 'Name_1')) === 'Maya Okafor' &&
      (await value(page, 'Name_2')) === 'Maya Okafor',
    'a typed signature fills in the names'
  );
  // Another name in one goes into the other
  await page.click('.sp-fields [name="Name_1"]', { count: 3 });
  await page.keyboard.type('Maya A. Okafor');
  check(
    (await value(page, 'Name_2')) === 'Maya A. Okafor',
    'a name typed once is in every field for it'
  );
  check(
    (await count(page)) === '1 required left',
    'one left',
    await count(page)
  );
  await page.click('.sp-fields [name="Agree_1"]');
  check(
    (await count(page)) === 'Ready to send. Not sent yet.' &&
      (await text(page, '#sp-optional')) === 'Title is still empty (optional)',
    "ready, says it isn't sent, and what's still empty",
    `${await count(page)} ${await text(page, '.sp-about')}`
  );
  await shot(page, 'ready-computer-light');
  await page.click('#sp-next');
  await page.waitForSelector('.sp-send');
  check(
    /It isn't sent yet/.test(await text(page, '.sp-send')) &&
      (await text(page, '.sp-send')).includes(SENDER.email),
    'the last step says it still has to be emailed, and to whom'
  );
  check(
    (await text(page, '#sp-send')) === 'Save it and open an email' &&
      (await text(page, '#sp-instead')) === 'Share the signed PDF',
    'on a computer the email comes first, then sharing'
  );
  await shot(page, 'send-computer-light');
  await page.click('#sp-send');
  const [path] = await v.saved();
  check(
    !!path && path.endsWith('Service Agreement signed.pdf'),
    'saved as a new file',
    path && path.split(sep).at(-1)
  );
  await sleep(600);
  const mail = await page.evaluate(() => window.__mail);
  check(
    mail.length === 1 &&
      mail[0].startsWith(`mailto:${SENDER.email}?subject=Service%20Agreement`),
    'an email to the sender opens',
    mail[0]
  );
  check(
    /Attach Service Agreement signed\.pdf/.test(await text(page, '.sp-next')),
    'and says to attach the file'
  );
  await page.click('#sp-mail');
  check(
    (await page.evaluate(() => window.__mail.length)) === 2 &&
      !(await page.$('#sp-send')),
    'a button opens it again'
  );
  await shot(page, 'sent-computer-light');

  const bytes = readFileSync(path);
  check(added(bytes, request), 'the original is unchanged, with an addition');
  const got = await read(bytes);
  check(
    got.values.Name_1 === 'Maya A. Okafor' &&
      got.values.Name_2 === 'Maya A. Okafor' &&
      got.values.Date_1 === day &&
      got.values.Agree_1 === true &&
      !got.values.Office_use &&
      !got.values.Title_1,
    'every answer is in the PDF, and nothing else',
    JSON.stringify(got.values)
  );
  check(
    got.locked.sort().join() ===
      'Agree_1,Date_1,Initials_1,Name_1,Name_2,Signature_1,Title_1',
    'the signer’s fields are read only now, and no others',
    got.locked.join()
  );
  check(
    JSON.stringify(got.stamps.map((s) => s.field).sort()) ===
      '["Initials_1","Signature_1"]',
    'each signature is in its field',
    JSON.stringify(got.stamps)
  );
  const back = await PDFDocument.load(bytes, { updateMetadata: false });
  check(
    app.readRequest(back)?.id === 'bench-0123456789',
    'the request is still in it'
  );

  const looks = back
    .getForm()
    .getTextField('Name_1')
    .acroField.getWidgets()[0]
    .getNormalAppearance();
  const drawing = Buffer.from(
    app.pdfLib.decodePDFRawStream(back.context.lookup(looks) ?? looks).decode()
  ).toString('latin1');
  check(
    drawing.includes('Tj') && !/\bre\s+S\b/.test(drawing),
    'no box is drawn around an answer that had none',
    drawing.slice(0, 80)
  );

  // The other signature: pressed again, it's changed or removed
  await page.keyboard.press('Escape');
  await sign(page, 'Signature_1');
  await page.waitForSelector('.popover .menu-item');
  const items = await page.$$('.popover .menu-item');
  await items[1].click();
  check(
    (await count(page)) === '1 required left',
    'a signature can be removed'
  );
  await sign(page, 'Signature_1');
  await sleep(100);
  check(
    !(await page.$('.fs-dialog')) && /Ready to send/.test(await count(page)),
    'and put back with one press'
  );

  // Nothing is kept
  const kept = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookies: document.cookie,
    dbs: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
  }));
  check(
    !kept.local && !kept.session && !kept.cookies && !kept.dbs && !kept.caches,
    'nothing is kept in the browser',
    JSON.stringify(kept)
  );

  // The signed file, opened here again
  await open(page, path);
  const said = await text(page, '.is-problem');
  check(
    /signed already/.test(said) && said.includes(SENDER.email),
    'the signed PDF opened again says it’s signed, and where it goes',
    said
  );
  await v.close();
});

// ---- answers held to what the sender set ----

await guard('numbers, a total, an address, a date', async () => {
  const v = await visit();
  const { page } = v;
  const { bytes: sent, request: asked } = await order(app);
  const file = join(tmp, 'Order.pdf');
  writeFileSync(file, sent);
  await open(page, file);
  await drawn(page);
  const put = async (name, typed) => {
    await page.click(`.sp-fields [name="${name}"]`, { count: 3 });
    await page.keyboard.type(typed);
  };
  const about = () => text(page, '.sp-about');
  await put('Boxes', '900');
  await page.click('#sp-next');
  check(
    (await about()) === 'Boxes: Enter a number from 1 to 500' &&
      (await page.$eval('.sp-fields [name="Boxes"]', (e) =>
        e.closest('section').classList.contains('is-wrong')
      )),
    'a number out of its range is said, beside the button',
    await about()
  );
  await shot(page, 'wrong-computer-light');
  await put('Boxes', '120');
  await put('Delivery', '1,250.5');
  await page.keyboard.press('Tab');
  check(
    (await value(page, 'Delivery')) === '$1,250.50' &&
      (await value(page, 'Total')) === '$1,370.50',
    'an amount is shown as one, and the total worked out',
    `${await value(page, 'Delivery')} ${await value(page, 'Total')}`
  );
  await put('Email', 'maya@');
  await put('Needed by', '15 january 2027');
  await sign(page, 'Signature');
  await signWith(page, 'type', 'Maya Okafor');
  check(
    (await value(page, 'Needed by')) === '01/15/2027',
    'a date is put as the sender has it'
  );
  check(
    (await count(page)) === '1 required left',
    'an address that isn’t one keeps it from going back',
    await count(page)
  );
  await page.click('#sp-next');
  check((await focused(page)) === 'Email', 'Next goes to it');
  await put('Email', 'maya@example.com');
  await page.click('#sp-next');
  await page.waitForSelector('.sp-send');
  await page.click('#sp-send');
  const [path] = await v.saved();
  const bytes = readFileSync(path);
  const got = await read(bytes);
  check(
    got.values.Boxes === '120' &&
      got.values.Delivery === '1250.5' &&
      got.values.Total === '1370.5' &&
      got.values['Needed by'] === '01/15/2027',
    'the PDF keeps the plain numbers',
    JSON.stringify(got.values)
  );
  const back = await app.checkReturned(
    new Uint8Array(sent),
    new Uint8Array(bytes),
    asked
  );
  check(
    back.kind === 'filled' && !back.filled.missing.length,
    'and Paperwing’s check takes it as filled in',
    JSON.stringify(back)
  );
  writeFileSync(join(SHOTS || tmp, 'order-signed.pdf'), bytes);
  await v.close();
});

/** The last step's buttons that can be seen, the big one first */
const buttons = (page) =>
  page.$$eval('.sp-send :is(.sp-big, .dlg-actions button)', (all) =>
    all
      .filter((e) => e.offsetWidth)
      .map((e) => e.textContent)
      .join('|')
  );

// ---- a phone: a drawn signature, and the share menu ----

await guard('a phone', async () => {
  const v = await visit({ width: 390, height: 844, phone: true, share: true });
  const { page } = v;
  await shot(page, 'start-phone-light');
  await open(page, request);
  await drawn(page);
  await page.click('#sp-next');
  await shot(page, 'sign-phone-light');
  await page.click('#sp-next');
  await signWith(page, 'draw');
  await sign(page, 'Signature_1');
  await page.waitForSelector('.fs-dialog');
  await shot(page, 'dialog-phone-light');
  await signWith(page, 'draw');
  await page.click('.sp-fields [name="Name_1"]');
  await page.keyboard.type('Maya Okafor');
  await page.click('.sp-fields [name="Agree_1"]');
  await shot(page, 'ready-phone-light');
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth
  );
  check(wide <= 0, 'the page fits a phone', `${wide} px too wide`);
  await page.click('#sp-next');
  await page.waitForSelector('.sp-send');
  await shot(page, 'send-phone-light');
  check(
    (await buttons(page)) === 'Share the signed PDF|Save it and write an email',
    'a phone shares it, or saves it: one button each'
  );
  await page.click('#sp-send');
  await page.waitForFunction(() => window.__shared.length);
  await page.waitForSelector('.sp-next li');
  check(
    (await buttons(page)) === 'Share the signed PDF|Save a copy to keep',
    'and a copy can be kept once it was shared'
  );
  await shot(page, 'shared-phone-light');
  const [s] = await page.evaluate(() => window.__shared);
  const bytes = Buffer.from(s.bytes);
  check(
    s.name === 'Service Agreement signed.pdf' &&
      s.type === 'application/pdf' &&
      added(bytes, request),
    'the share menu gets the signed PDF',
    s.name
  );
  const got = await read(bytes);
  check(
    got.stamps
      .map((x) => x.field)
      .sort()
      .join() === 'Initials_1,Signature_1',
    'drawn signatures are in their fields',
    JSON.stringify(got.stamps)
  );
  await v.close();
});

// ---- a phone whose browser can't share a PDF ----
// It asks about the download first, and an email opened meanwhile is lost

await guard('a phone without sharing', async () => {
  const v = await visit({ width: 390, height: 844, phone: true });
  const { page } = v;
  await open(page, request);
  await drawn(page);
  await sign(page, 'Signature_1');
  await signWith(page, 'type', 'Maya Okafor');
  await sign(page, 'Initials_1');
  await signWith(page, 'type', 'MO');
  await page.click('.sp-fields [name="Name_1"]', { count: 3 });
  await page.keyboard.type('Maya Okafor');
  await page.click('.sp-fields [name="Agree_1"]');
  await page.click('#sp-next');
  await page.waitForSelector('.sp-send');
  check(
    (await text(page, '#sp-send')) === 'Save the signed PDF',
    'the PDF is saved first'
  );
  check(
    (await buttons(page)) === 'Save the signed PDF',
    'with one button for that'
  );
  await shot(page, 'save-phone-light');
  await page.click('#sp-send');
  const [path] = await v.saved();
  await sleep(700);
  check(
    !!path && !(await page.evaluate(() => window.__mail.length)),
    'and no email opens by itself while the phone asks about it'
  );
  check(
    (await buttons(page)) === 'Open the email|Save it again',
    'it can be saved again'
  );
  await shot(page, 'saved-phone-light');
  const wide = await page.$eval(
    '.sp-send',
    (e) => e.scrollWidth - e.clientWidth
  );
  check(wide <= 0, 'the last step fits a phone', `${wide} px too wide`);
  await page.click('#sp-mail');
  const mail = await page.evaluate(() => window.__mail);
  check(
    mail.length === 1 && mail[0].startsWith(`mailto:${SENDER.email}?`),
    'then one press opens the email, addressed',
    mail[0]
  );
  await v.close();
});

// ---- turned pages, with a picture ----

await guard('turned pages', async () => {
  for (const [turn, path] of Object.entries(turned)) {
    const v = await visit();
    const { page } = v;
    await open(page, path);
    await drawn(page);
    // Each field is where the page has it: over its button, on the page
    const off = await page.evaluate(() => {
      const pages = [...document.querySelectorAll('.sp-page')];
      return [...document.querySelectorAll('.sp-fields section')].filter(
        (s) => {
          const r = s.getBoundingClientRect();
          return !pages.some((p) => {
            const b = p.getBoundingClientRect();
            return (
              !r.width ||
              (r.left >= b.left - 1 &&
                r.top >= b.top - 1 &&
                r.right <= b.right + 1 &&
                r.bottom <= b.bottom + 1)
            );
          });
        }
      ).length;
    });
    check(!off, `turned ${turn}°: the fields are on the page`, `${off} off`);
    await sign(page, 'Signature_1');
    await signWith(page, 'image');
    await sign(page, 'Initials_1');
    await signWith(page, 'type', 'MO');
    await page.click('.sp-fields [name="Name_1"]');
    await page.keyboard.type('Maya Okafor');
    await page.click('.sp-fields [name="Agree_1"]');
    if (turn === '90') await shot(page, 'turned-90');
    await page.click('#sp-next');
    await page.waitForSelector('.sp-send');
    await page.click('#sp-copy');
    const [saved] = await v.saved();
    const bytes = readFileSync(saved);
    const got = await read(bytes);
    check(
      added(bytes, path) &&
        got.stamps
          .map((x) => x.field)
          .sort()
          .join() === 'Initials_1,Signature_1' &&
        got.values.Name_1 === 'Maya Okafor' &&
        got.values.Agree_1 === true,
      `turned ${turn}°: signed with a picture, in its field`,
      JSON.stringify(got.stamps)
    );
    if (SHOTS) writeFileSync(join(SHOTS, `turned-${turn}.pdf`), bytes);
    await v.close();
  }
});

// ---- the keyboard only, on a form that isn't a request ----

await guard('the keyboard', async () => {
  const v = await visit();
  const { page } = v;
  await open(page, form);
  await drawn(page);
  check(
    !/asks you/.test(await text(page, '.sp-asked')) &&
      !(await page.$eval('.sp-fields [name="Office_use"]', (e) => e.disabled)),
    'any PDF form can be filled in and signed'
  );
  const tabTo = async (want) => {
    for (let i = 0; i < 40; i++) {
      if ((await focused(page)) === want) return true;
      await page.keyboard.press('Tab');
    }
    return false;
  };
  check(await tabTo('Initials_1'), 'Tab reaches a signature field');
  const order = ['Initials_1'];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    order.push(await focused(page));
  }
  check(
    order.join() ===
      'Initials_1,Signature_1,Date_1,Office_use,Name_1,Title_1,Agree_1',
    'Tab goes through the fields as they are read',
    order.join()
  );
  await page.focus('.sp-sign[data-field="Initials_1"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.fs-dialog');
  await page.keyboard.type('Maya');
  for (let i = 0; i < 12; i++) {
    if (
      await page.evaluate(
        () => document.activeElement?.className === 'accent-btn'
      )
    )
      break;
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.fs-dialog'));
  check(
    (await focused(page)) === 'Initials_1',
    'the dialog gives the keyboard back to the field',
    await focused(page)
  );
  check(await tabTo('Name_1'), 'Tab goes on to a text field');
  await page.keyboard.type('Maya');
  await page.keyboard.press('Enter');
  check(
    (await focused(page)) !== 'Name_1',
    'Enter goes on to the next',
    await focused(page)
  );
  const names = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.sp-fields :is(input, textarea, select), .sp button'
      ),
    ]
      .filter(
        (e) =>
          !e.getAttribute('aria-label') &&
          !e.textContent.trim() &&
          e.checkVisibility()
      )
      .map((e) => e.outerHTML.slice(0, 80))
  );
  check(!names.length, 'everything has a name to be read out', names.join());
  await v.close();
});

// ---- files that can't be signed ----

await guard('files that cannot be signed', async () => {
  const v = await visit();
  const { page } = v;
  const cases = [
    ['Notes.txt.pdf', Buffer.from('just text'), /isn't a PDF/],
    [
      'Damaged.pdf',
      Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(4000, 65)]),
      /damaged/,
    ],
    ['Locked.pdf', await locked(app), /needs a password/],
    ['No fields.pdf', plain(), /no fields to sign/],
  ];
  expecting = true;
  for (const [name, bytes, says] of cases) {
    await open(page, put(name, bytes));
    const said = await text(page, '.sp-drop').catch(() => '(nothing)');
    check(says.test(said), `${name}: says so`, said);
    check(
      !(await page.$('input[type="password"]')),
      `${name}: no password is asked for`
    );
  }
  await shot(page, 'problem-computer-light');
  expecting = false;
  await v.close();
});

// ---- a small window, and dark ----

await guard('small windows', async () => {
  const v = await visit({ width: 360, height: 280 });
  const { page } = v;
  await open(page, request);
  await drawn(page);
  await page.click('#sp-next');
  await page.click('#sp-next');
  await page.waitForSelector('.fs-dialog');
  const fits = await page.evaluate(() => {
    const d = document.querySelector('.dlg').getBoundingClientRect();
    return (
      d.left >= 0 &&
      d.right <= innerWidth &&
      d.top >= 0 &&
      d.bottom <= innerHeight &&
      document.documentElement.scrollWidth <= innerWidth
    );
  });
  check(fits, 'the page and its dialog fit in 360×280');
  await shot(page, 'small-window');
  await v.close();
});

if (SHOTS)
  await guard('dark pictures', async () => {
    for (const [name, size] of [
      ['computer', {}],
      ['phone', { width: 390, height: 844, phone: true, share: true }],
    ]) {
      const v = await visit({ ...size, dark: true });
      const { page } = v;
      await shot(page, `start-${name}-dark`);
      await open(page, request);
      await drawn(page);
      await page.click('#sp-next');
      await page.click('#sp-next');
      await signWith(page, 'type', 'MO');
      await page.click('#sp-next');
      await shot(page, `sign-${name}-dark`);
      await sign(page, 'Signature_1');
      await page.waitForSelector('.fs-dialog');
      await page.keyboard.type('Maya Okafor');
      await shot(page, `dialog-${name}-dark`);
      await signWith(page, 'type');
      await page.click('.sp-fields [name="Agree_1"]');
      await shot(page, `ready-${name}-dark`);
      await page.click('#sp-next');
      await page.waitForSelector('.sp-send');
      await shot(page, `send-${name}-dark`);
      await v.close();
    }
  });

check(!outside.size, 'nothing goes out', [...outside].join(', '));
check(!missing.length, 'every file it asks for is there', missing.join(', '));
check(
  !problems.length,
  'no errors, and the policy holds',
  problems.join(' | ')
);

await browser.close();
closeServer();
rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
