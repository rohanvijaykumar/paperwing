/**
 * Request signature ▸ Email request, in the real desktop app, with real
 * clicks and keys:
 * - the sender's name and email are asked for once; closing that changes
 *   nothing
 * - the PDF attached is the document with its unsaved changes, the fields
 *   and the request in it (who asks, who signs, what each field is for), and
 *   the copy kept is the same, byte for byte; the file on disk isn't touched
 * - the email has the address, the subject and the message
 * - an address that isn't one, redactions not applied yet and a
 *   password-protected PDF are said; a digitally signed PDF is asked about;
 *   when the copy can't be kept, nothing is sent and the document stays as
 *   it was
 * - Preferences ▸ Signatures: the name, the copies, deleting them
 * - a word redacted in Annotate & draw is gone from the title of what's
 *   sent as well, and the copy kept is still what was sent
 * - opened from the Share menu
 * PAPERWING_SHARE_DRY_RUN makes the app write the email to share-log.jsonl
 * in the profile instead of opening it.
 *   node bench/check-request-email.mjs [--shots <folder>]
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { appModules, plain } from './sign-request-fixtures.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'request-email-'));
const profile = mkdtempSync(join(TMP, 'pw-request-email-'));
const at = process.argv.indexOf('--shots');
const shots = at > 0 ? resolve(process.argv[at + 1]) : join(root, 'shots');
mkdirSync(shots, { recursive: true });
const copies = join(profile, 'Signature requests');
const logFile = join(profile, 'share-log.jsonl');

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};

const mods = await appModules();
const { PDFDocument, PDFHexString, PDFName, StandardFonts } = mods.pdfLib;

/* The documents ------------------------------------------------------- */

const agreement = join(root, 'Agreement.pdf');
writeFileSync(agreement, plain());
const original = readFileSync(agreement);

/** Signed with a certificate, as far as anyone reading the form can tell */
const signed = join(root, 'Signed.pdf');
{
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  page.drawText('Signed already', {
    x: 60,
    y: 700,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  const bytes = await mods.buildForm((await doc.save()).slice().buffer, [
    { ...mods.newField('a', 'signature', 1, 0, 60, 600), name: 'Certified' },
    { ...mods.newField('b', 'signature', 2, 0, 300, 600), name: 'Theirs' },
  ]);
  const made = await PDFDocument.load(bytes);
  made
    .getForm()
    .getField('Certified')
    .acroField.dict.set(
      PDFName.of('V'),
      made.context.register(
        made.context.obj({
          Type: 'Sig',
          Filter: 'Test.Handler',
          ByteRange: [0, 10, 20, 10],
          Contents: PDFHexString.of('00'.repeat(64)),
        })
      )
    );
  writeFileSync(signed, await made.save());
}

/** A word to redact, in its title too */
const SECRET = 'KESTREL-9042';
const secret = join(root, 'Payroll.pdf');
{
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawText(SECRET, {
    x: 60,
    y: 700,
    size: 24,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  doc.setTitle(`Pay of ${SECRET}`);
  writeFileSync(secret, await doc.save());
}

/** Opens without a password, but is encrypted (a blank page: nothing in it
 *  to encrypt) */
const locked = join(root, 'Locked.pdf');
{
  const PAD = Buffer.from(
    '28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a',
    'hex'
  );
  const md5 = (...b) =>
    createHash('md5').update(Buffer.concat(b)).digest().subarray(0, 5);
  const rc4 = (key, data) => {
    const s = [...Array(256).keys()];
    for (let i = 0, j = 0; i < 256; i++) {
      j = (j + s[i] + key[i % key.length]) & 255;
      [s[i], s[j]] = [s[j], s[i]];
    }
    let a = 0;
    let b = 0;
    return Buffer.from(data).map((x) => {
      a = (a + 1) & 255;
      b = (b + s[a]) & 255;
      [s[a], s[b]] = [s[b], s[a]];
      return x ^ s[(s[a] + s[b]) & 255];
    });
  };
  const owner = Buffer.concat([Buffer.from('owner'), PAD]).subarray(0, 32);
  const O = rc4(md5(owner), PAD);
  const id = Buffer.alloc(16, 7);
  const P = Buffer.alloc(4);
  P.writeInt32LE(-44);
  const U = rc4(md5(PAD, O, P, id), PAD);
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([612, 792]);
  const hex = (b) => PDFHexString.of(b.toString('hex'));
  doc.context.trailerInfo.Encrypt = doc.context.register(
    doc.context.obj({
      Filter: 'Standard',
      V: 1,
      R: 2,
      O: hex(O),
      U: hex(U),
      P: -44,
    })
  );
  doc.context.trailerInfo.ID = doc.context.obj([hex(id), hex(id)]);
  writeFileSync(locked, await doc.save({ useObjectStreams: false }));
}

/* The app ------------------------------------------------------------- */

const app = await launch({
  profile,
  env: { PAPERWING_SHARE_DRY_RUN: '1' },
});
const { page } = app;
await page.setViewport({ width: 1440, height: 900 });
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });

const until = async (fn, arg, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    await sleep(80);
  }
  return false;
};
/** Clicks an element that's really there to press */
async function press(selector, text) {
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
    8000
  );
  if (!p) throw new Error(`can't press ${selector} ${text ?? ''}`);
  await page.mouse.click(p.x, p.y);
  await sleep(120);
}
/** Types into an empty (or emptied) box */
async function type(selector, text) {
  await press(selector);
  await page.evaluate((s) => document.querySelector(s).select(), selector);
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Delete');
}
/** Who signs: the panel's first boxes */
const NAME = '#rq-name-0';
const EMAIL = '#rq-email-0';
/** What's said beside a box */
const wrong = (text) =>
  until(
    (t) =>
      [...document.querySelectorAll('.rq-wrong:not([hidden])')].some((e) =>
        e.textContent.includes(t)
      ),
    text,
    8000
  );
const dialog = (text) =>
  until(
    (t) =>
      [...document.querySelectorAll('.dlg-backdrop')].some((d) =>
        d.textContent.includes(t)
      ),
    text,
    8000
  );
const noDialog = () => until(() => !document.querySelector('.dlg-backdrop'));
const toasted = (text) =>
  until(
    (t) => document.querySelector('#toasts')?.textContent.includes(t),
    text,
    8000
  );

const entries = () =>
  existsSync(logFile)
    ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
    : [];
const kept = () =>
  existsSync(copies)
    ? readdirSync(copies).filter((n) => n.endsWith('.pdf'))
    : [];
/** The next email, once it's there */
async function email(before) {
  for (let i = 0; i < 150 && entries().length === before; i++) await sleep(100);
  const e = entries()[before];
  if (!e) return null;
  if (!e.url) return e;
  // (no email app that takes attachments: it's all in the mailto: link)
  const u = new URL(e.url);
  return {
    ...e,
    to: decodeURIComponent(u.pathname),
    subject: u.searchParams.get('subject'),
    body: u.searchParams.get('body').replaceAll('\r\n', '\n'),
  };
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
  await sleep(700);
}
const ready = () =>
  until(() => !!window.__formPrep(window.__acro.viewer.current));
async function fromShareMenu() {
  await press('#share-btn');
  await until(() => !!document.querySelector('.menu .menu-item'));
  const item = await until(() => {
    const e = [...document.querySelectorAll('.menu .menu-item')].find((x) =>
      x.textContent.includes('Request signature…')
    );
    const r = e?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (!item) throw new Error('not in the Share menu');
  await page.mouse.click(item.x, item.y);
  await until(
    () =>
      document.querySelector('#left-panel .tp-run')?.textContent.trim() ===
      'Email request'
  );
  await ready();
  await sleep(700);
}
/** A pick from the panel, clicked onto the first page (points from its top
 *  left) */
async function place(pick, x, y) {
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
      const at = { x: r.x + x * s, y: r.y + y * s };
      return document.elementFromPoint(at.x, at.y) === v.shadow().host
        ? at
        : null;
    },
    { x, y }
  );
  if (!p) throw new Error(`the page at ${x},${y} is covered`);
  await page.mouse.click(p.x, p.y);
  await sleep(250);
}
const fieldCount = () =>
  page.evaluate(
    () => window.__formPrep(window.__acro.viewer.current)?.fields.length
  );
const settled = () =>
  until(() => {
    const s = window.__formPrep(window.__acro.viewer.current);
    return s && !s.dirty;
  });
const same = (a, b) => Buffer.compare(readFileSync(a), readFileSync(b)) === 0;

try {
  // ---- from the Share menu ----
  await openPdf(agreement);
  await fromShareMenu();
  check(true, 'Request signature opens from the Share menu');

  // A change that isn't saved goes along
  await page.evaluate(async () => {
    const v = window.__acro.viewer;
    v.cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .createAnnotation(0, {
        type: 1,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect: { origin: { x: 60, y: 60 }, size: { width: 24, height: 24 } },
        contents: 'Unsaved note 5512',
        color: '#FFD84D',
      });
    await new Promise((r) => setTimeout(r, 500));
  });
  await place('block', 120, 180);
  await place('initials', 330, 180);
  await place('checkbox', 330, 240);
  const placed = await fieldCount();
  check(placed === 6, 'the fields are placed', String(placed));

  // An address that isn't one
  await type(EMAIL, 'sam@example.com, x@y.z');
  await type(NAME, 'Sam Lee');
  await press('#left-panel .tp-run');
  check(await wrong('One address only'), 'two addresses are refused');
  await type(EMAIL, 'sam@example.com');

  // ---- who asks ----
  await press('#left-panel .tp-run');
  check(
    (await wrong('Enter your name')) && !(await page.$('.dlg-backdrop')),
    'who sends it is asked in the panel, not in a dialog'
  );
  await shot('sender');
  check(
    !entries().length && !kept().length && (await fieldCount()) === placed,
    'and nothing is sent without it'
  );
  await page.keyboard.type('Alex Morgan');
  await type('#rq-my-email', 'alex@');
  await press('#left-panel .tp-run');
  check(await wrong('This isn’t an email address'), 'a real address is needed');
  await type('#rq-my-email', 'alex@example.com');

  // Redaction marks not applied: the text is still under them
  const mark = (on) =>
    page.evaluate(async (on) => {
      const v = window.__acro.viewer;
      const r = v.cap('redaction').forDocument(v.docIds.get(v.current));
      if (on)
        r.addPending([
          {
            id: crypto.randomUUID(),
            kind: 'area',
            page: 0,
            rect: {
              origin: { x: 60, y: 300 },
              size: { width: 80, height: 20 },
            },
          },
        ]);
      else r.clearPending();
      await new Promise((done) => setTimeout(done, 400));
    }, on);
  await mark(true);
  await press('#left-panel .tp-run');
  check(
    await dialog('1 redaction mark isn’t applied yet'),
    'a redaction that isn’t applied yet has to be first'
  );
  await press('.dlg-backdrop button', 'OK');
  await mark(false);

  await press('#left-panel .tp-run');

  // ---- the email ----
  const first = await email(0);
  check(
    first?.action === 'email' &&
      first.to === 'sam@example.com' &&
      first.subject === 'Please sign: Agreement.pdf',
    'an email to them, with its subject',
    `${first?.via} ${first?.to} ${first?.subject}`
  );
  check(
    first?.body.startsWith('Hi Sam,\n\nPlease sign the attached PDF:\n') &&
      first.body.includes('https://paperwingapp.com/sign') &&
      first.body.endsWith('Thanks,\nAlex Morgan\n'),
    'the message: how to sign, from the sender',
    JSON.stringify(first?.body)
  );
  check(await toasted('Opening an email with Agreement.pdf'), 'it’s said');
  await settled();
  await sleep(300);
  await shot('sent');
  const [copy] = kept();
  check(
    kept().length === 1 &&
      basename(first.file) === 'Agreement.pdf' &&
      dirname(first.file) !== copies &&
      same(first.file, join(copies, copy)),
    'the copy kept is what was attached, byte for byte'
  );
  writeFileSync(join(shots, 'sent.pdf'), readFileSync(first.file));
  const sent = await PDFDocument.load(readFileSync(first.file));
  const request = mods.readRequest(sent);
  check(
    request?.id === copy.replace('.pdf', '') &&
      request.from.name === 'Alex Morgan' &&
      request.from.email === 'alex@example.com' &&
      request.signers.length === 1 &&
      request.signers[0].name === 'Sam Lee' &&
      request.signers[0].email === 'sam@example.com',
    'the request is in it: its id, who asks, who signs'
  );
  const roles = Object.entries(request?.fields ?? {})
    .map(([n, f]) => `${n}:${f.role}`)
    .sort()
    .join();
  check(
    roles ===
      'Checkbox_6:other,Date signed:date,Initials:initials,Name:name,Signature:signature,Title:title' &&
      sent
        .getForm()
        .getFields()
        .every((f) => request.fields[f.getName()]),
    'and what each field is for',
    roles
  );
  check(
    !sent.context
      .enumerateIndirectObjects()
      .some(([, o]) => String(o.get?.(PDFName.of('Subtype'))) === '/Redact'),
    'and no redaction mark'
  );
  check(
    sent.getPageCount() === 2 &&
      sent.context.enumerateIndirectObjects().some(([, o]) => {
        const c = o.get?.(PDFName.of('Contents'));
        return c?.decodeText?.() === 'Unsaved note 5512';
      }),
    'with the change that wasn’t saved'
  );
  check(
    Buffer.compare(readFileSync(agreement), original) === 0,
    'the file on disk is as it was'
  );

  // Again: not asked again, and a copy of its own
  await press('#left-panel .tp-run');
  const second = await email(1);
  await settled();
  check(
    second?.to === 'sam@example.com' && kept().length === 2,
    'sent again without asking, with a copy of its own'
  );

  // One Undo step each: the fields go with the second
  const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
  await press('#left-panel .tp-group-title');
  for (let i = 0; i < 2; i++) {
    await page.keyboard.down(MOD);
    await page.keyboard.press('z');
    await page.keyboard.up(MOD);
    await sleep(900);
  }
  check(
    (await until(
      () => window.__formPrep(window.__acro.viewer.current)?.fields.length === 0
    )) === true,
    'one Undo step for each request'
  );

  // ---- the copy can't be kept ----
  await place('signature', 120, 180);
  const aside = `${copies} aside`;
  renameSync(copies, aside);
  writeFileSync(copies, 'in the way');
  await press('#left-panel .tp-run');
  check(
    await toasted('Couldn’t prepare the request'),
    'without a copy nothing is sent, and it says so'
  );
  await sleep(500);
  rmSync(copies);
  renameSync(aside, copies);
  check(
    entries().length === 2 &&
      (await page.evaluate(
        () => window.__formPrep(window.__acro.viewer.current).dirty
      )),
    'the fields are still there, not in the document'
  );

  // ---- a digitally signed PDF ----
  await openPdf(signed);
  await fromShareMenu();
  await press('#left-panel .tp-run');
  check(
    await dialog('is digitally signed with a certificate'),
    'a digitally signed PDF is asked about'
  );
  await shot('signed');
  await press('.dlg-backdrop button', 'Cancel');
  await sleep(300);
  check(
    entries().length === 2 && kept().length === 2,
    'Cancel leaves it alone'
  );
  await press('#left-panel .tp-run');
  await dialog('is digitally signed with a certificate');
  await press('.dlg-backdrop button', 'Send anyway');
  const third = await email(2);
  const theirs = third
    ? mods.readRequest(await PDFDocument.load(readFileSync(third.file)))
    : null;
  check(
    third?.to === undefined || third.to === '',
    'without an address the email has none'
  );
  check(
    third?.body.startsWith('Hi,\n') && theirs && !theirs.fields.Certified,
    'the signature already there isn’t theirs to fill in',
    Object.keys(theirs?.fields ?? {}).join()
  );
  await settled();

  // ---- a password-protected PDF ----
  await openPdf(locked);
  await fromShareMenu();
  await press('#left-panel .tp-run');
  check(
    await dialog('This PDF is password-protected'),
    'a password-protected PDF is said to be one'
  );
  await press('.dlg-backdrop button', 'OK');
  check(entries().length === 3, 'and isn’t sent');

  // ---- Preferences ----
  await page.keyboard.down(process.platform === 'darwin' ? 'Meta' : 'Control');
  await page.keyboard.press(process.platform === 'darwin' ? ',' : 'k');
  await page.keyboard.up(process.platform === 'darwin' ? 'Meta' : 'Control');
  await press('.prefs-tabs button', 'Signatures');
  const rows = await until(() => {
    const r = [...document.querySelectorAll('.rq-sent li')].map((x) =>
      x.innerText.replace(/\s+/g, ' ').trim()
    );
    return r.length === 3 && r;
  });
  check(
    rows && rows[0].startsWith('Signed.pdf') && /sam@example/.test(rows[1]),
    'Preferences lists the copies, latest first',
    JSON.stringify(rows)
  );
  await sleep(300);
  await shot('preferences');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await sleep(300);
  await shot('preferences-dark');
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await press('.rq-sent li .tb-btn');
  await until(() => document.querySelectorAll('.rq-sent li').length === 2);
  check(
    kept().length === 2 && !kept().includes(`${theirs.id}.pdf`),
    'one is deleted'
  );
  await type('#rq-pref-email', 'alex.morgan@example.com');
  await page.keyboard.press('Tab');
  await press('#rq-delete-all');
  await dialog('Delete all copies?');
  await press('.dlg-backdrop button', 'Delete all');
  check(
    (await until(
      () =>
        !document.querySelector('.rq-sent li') &&
        !!document.querySelector('.dlg-prefs')
    )) && !readdirSync(copies).length,
    'then all of them'
  );
  const from = await page.evaluate(
    () => JSON.parse(localStorage.getItem('paperwing:prefs')).requestFrom
  );
  check(
    from.name === 'Alex Morgan' && from.email === 'alex.morgan@example.com',
    'and the address is changed',
    JSON.stringify(from)
  );
  await page.setViewport({ width: 360, height: 280 });
  await sleep(500);
  await shot('preferences-small');
  check(
    await page.evaluate(() => {
      const d = document.querySelector('.dlg-prefs');
      const tabs = document.querySelector('.prefs-tabs');
      return (
        d.getBoundingClientRect().right <= innerWidth &&
        tabs.scrollWidth <= tabs.clientWidth + 1 &&
        [...tabs.children].every(
          (b) =>
            b.scrollWidth <= b.clientWidth + 1 &&
            b.scrollHeight <= b.clientHeight + 1
        ) &&
        d.querySelector('.dlg-body').scrollWidth <=
          d.querySelector('.dlg-body').clientWidth + 1
      );
    }),
    'Preferences fits 360×280'
  );
  await page.setViewport({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');
  await noDialog();

  // ---- redacted in Annotate & draw ----
  await openPdf(secret);
  // (the word selected, then Redact text in the menu over it)
  const word = await page.evaluate(() => {
    const v = window.__acro.viewer;
    const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
    const s = r.width / v.pageSizes(v.current)[0].width;
    return { from: r.x + 61 * s, to: r.x + 260 * s, y: r.y + 84 * s };
  });
  await page.mouse.move(word.from, word.y);
  await page.mouse.down();
  await page.mouse.move((word.from + word.to) / 2, word.y, { steps: 6 });
  await page.mouse.move(word.to, word.y, { steps: 6 });
  await page.mouse.up();
  await sleep(700);
  const redact = await until(() => {
    const b = [
      ...window.__acro.viewer.shadow().querySelectorAll('button'),
    ].find(
      (x) =>
        x.getClientRects().length &&
        /^Redact Text$/i.test(x.getAttribute('aria-label') || x.title)
    );
    const r = b?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (redact) await page.mouse.click(redact.x, redact.y);
  await sleep(500);
  const back = () => {
    const left = document.querySelector('#left-panel');
    if (left?.classList.contains('is-closed'))
      document.querySelector('#gb-tabs [data-panel="all"]')?.click();
    left?.querySelector('.lp-head-tool [aria-label="Back to tools"]')?.click();
  };
  await page.evaluate(back);
  await sleep(600);
  // (the field in the PDF before, which can't be sent)
  if (await page.$('.dlg-backdrop')) {
    await press('.dlg-backdrop button', 'Discard');
    await noDialog();
    await page.evaluate(back);
    await sleep(600);
  }
  await page.evaluate(() => {
    const search = [
      ...document.querySelectorAll('#left-panel .lp-search input'),
    ].find((i) => i.getClientRects().length);
    search.value = 'Annotate & draw';
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(400);
  await press('#left-panel .lp-tool', 'Annotate & draw');
  await sleep(1500);
  const left = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const r = v.cap('redaction').forDocument(v.docIds.get(v.current));
    const marks = r.getState().pendingCount;
    await r.commitAllPending().toPromise();
    return `${marks} marked, ${r.getState().pendingCount} left`;
  });
  await sleep(1000);
  await fromShareMenu();
  await place('signature', 120, 300);
  await type(NAME, 'Sam Lee');
  await type(EMAIL, 'sam@example.com');
  await press('#left-panel .tp-run');
  const last = await email(3);
  const out = last && readFileSync(last.file);
  const title =
    out && (await PDFDocument.load(out, { updateMetadata: false })).getTitle();
  check(
    left === '1 marked, 0 left' &&
      title?.startsWith('Pay of') &&
      !title.includes(SECRET) &&
      mods.readRequest(await PDFDocument.load(out)),
    'a redacted word is gone from the title of what’s sent',
    `${left}; ${title}`
  );
  check(
    out && kept().length === 1 && same(last.file, join(copies, kept()[0])),
    'and the copy kept is what was sent'
  );
} catch (err) {
  await shot('failed').catch(() => {});
  check(false, String(err.stack || err));
} finally {
  await app.close({ keepProfile: true });
  // (the copies shared, then the profile)
  for (const e of entries())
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
