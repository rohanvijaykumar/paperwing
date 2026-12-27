/**
 * Request signature with two signers and everything the sender can set, all
 * the way round, with real clicks and keys:
 *  - who signs and who asks are typed in the panel, checked there, and no
 *    dialog asks again; the sender is known the next time
 *  - a field's settings for the signer: whose it is (its colour), required
 *    or not (also for several at once), label, instructions, only asked for
 *    when another is filled in, so many checkboxes ticked
 *  - a message, a day to sign by, copies
 *  - the signing page as the first signer: only their fields; empty ones say
 *    what they're for; the pointer goes from field to field; what's required
 *    is counted, what's optional is named; a wrong answer is said; Start over
 *    and "I won't sign"; then on to the next signer, addressed to them
 *  - as the second: the first one's answers stay; back to the sender, with
 *    copies
 *  - the banner, after the first and after both
 * PAPERWING_SHARE_DRY_RUN writes the email to a log instead of opening it.
 *   node bench/check-request-signers.mjs [--no-build] [--shots <folder>]
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { launchChrome, servePage } from './sign-page-server.mjs';
import { plain } from './sign-request-fixtures.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'request-signers-'));
const profile = mkdtempSync(join(TMP, 'pw-request-signers-'));
const at = process.argv.indexOf('--shots');
const shots = at > 0 ? resolve(process.argv[at + 1]) : join(root, 'shots');
mkdirSync(shots, { recursive: true });
const logFile = join(profile, 'share-log.jsonl');
const own = join(root, 'Order.pdf');
writeFileSync(own, plain());

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};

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
const shot = (name, on = page) =>
  on.screenshot({ path: join(shots, `${name}.png`) });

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
async function type(selector, text, on = page) {
  await press(selector, undefined, on);
  await on.evaluate((s) => document.querySelector(s).select?.(), selector);
  if (text) await on.keyboard.type(text);
  else await on.keyboard.press('Delete');
}
const pick = (selector, value, on = page) => on.select(selector, value);
const text = (selector, on = page) =>
  on.evaluate(
    (s) =>
      document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    selector
  );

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
/** Where a point of the first page is on the screen */
const spot = (x, y) =>
  until(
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
async function place(what, x, y) {
  await press(`#left-panel .tp-tool-btn[data-type="${what}"]`);
  const p = await spot(x, y);
  if (!p) throw new Error('the page is not shown');
  await page.mouse.click(p.x, p.y);
  await sleep(250);
}
const fields = () =>
  page.evaluate(() =>
    Object.fromEntries(
      window
        .__formPrep(window.__acro.viewer.current)
        .fields.map((f) => [f.name, f])
    )
  );
const choose = async (name) =>
  press(`.ffp-row[data-id="${(await fields())[name].id}"]`);
const sentFiles = () =>
  existsSync(logFile)
    ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
    : [];

/* The signing page ---------------------------------------------------- */

async function onPage(file) {
  const p = await chrome.newPage();
  p.on('pageerror', (e) => check(false, 'an error on the page', String(e)));
  p.on('dialog', (d) => void d.accept());
  await p.setViewport({ width: 1200, height: 860 });
  await p.evaluateOnNewDocument(() => {
    // (an email app mustn't open here)
    window.mails = [];
    document.addEventListener(
      'click',
      (e) => {
        const a = e.target.closest?.('a[href^="mailto:"]');
        if (!a) return;
        e.preventDefault();
        window.mails.push(a.href);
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
  return p;
}
const flag = (p) =>
  p.evaluate(() => {
    const f = document.querySelector('.sp-flag');
    return f && !f.hidden ? f.textContent : '';
  });
const values = (p) =>
  p.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('.sp-fields [data-element-id]')].map(
        (e) => [
          e.name,
          e.type === 'checkbox'
            ? e.checked
            : e.value || (e.disabled ? `(${e.placeholder})` : e.placeholder),
        ]
      )
    )
  );
async function saveSigned(p, name) {
  await press('#sp-next', undefined, p);
  await p.waitForSelector('#sp-send');
  const said = {
    title: await text('.sp-send h2', p),
    facts: await text('.sp-facts', p),
  };
  await sleep(200);
  await shot(`send-${name}`, p);
  const out = join(root, `${name}.pdf`);
  await press('#sp-send', undefined, p);
  for (let i = 0; i < 100 && !existsSync(out); i++) await sleep(100);
  await sleep(600);
  return { ...said, out, mail: (await p.evaluate(() => window.mails)).at(-1) };
}

try {
  // ---- who signs, and who asks ----
  await openPdf(own);
  await press('#global-tabs button, #gb-tabs button, .global-tab', 'E-Sign');
  await press('#left-panel .lp-tool', 'Request signature');
  await until(() => !!window.__formPrep(window.__acro.viewer.current));
  await sleep(900);
  await shot('panel-new');
  await type('#rq-name-0', 'Sam Lee');
  await type('#rq-email-0', 'sam@example.com');
  await place('block', 160, 190);

  // Several at once: required or not
  const many = () =>
    page.$eval('#rqs-required', (e) =>
      e.indeterminate ? 'some' : e.checked ? 'all' : 'none'
    );
  check((await many()) === 'some', 'a signature block: some are required');
  await shot('block');
  await press('#rqs-required');
  check(
    (await many()) === 'all' && (await fields()).Title.required,
    'made required together'
  );
  await choose('Title');
  await press('#rqs-required');
  check(
    !(await fields()).Title.required && (await fields()).Name.required,
    'one of them optional again'
  );
  await type('#rqs-hint', 'As on your card');

  await place('text', 160, 400);
  await type('#rqs-label', 'Boxes');
  await type('#rqs-hint', 'Whole boxes');

  // The second signer
  await press('#rq-add');
  await page.keyboard.type('Priya Shah');
  await type('#rq-email-1', 'priya@example.com');
  check(
    (await page.$eval('#rq-for', (e) => e.selectedOptions[0].text)) ===
      'Priya Shah',
    'the next fields are for the signer just added'
  );
  await place('signature', 400, 190);
  await place('text', 400, 260);
  await type('#rqs-label', 'Dock number');
  await pick('#rq-for', '0');
  await place('checkbox', 160, 460);
  await place('checkbox', 200, 460);
  const boxes = Object.values(await fields()).filter(
    (f) => f.type === 'checkbox'
  );
  await choose(boxes[0].name);
  await page.keyboard.down('Shift');
  await choose(boxes[1].name);
  await page.keyboard.up('Shift');
  await type('#rqs-min', '1');
  await page.keyboard.press('Tab');
  await place('text', 160, 520);
  await type('#rqs-label', 'Why so many');
  const texts = Object.values(await fields()).filter((f) => f.type === 'text');
  const boxesField = texts.find((f) => f.tooltip === 'Boxes').name;
  await pick('#rqs-when', boxesField);
  await pick('#rqs-is', 'equals');
  await type('#rqs-value', '100');
  const now = await fields();
  check(
    Object.values(now).filter((f) => f.signer === 1).length === 2 &&
      now[boxes[0].name].group?.min === 1 &&
      Object.values(now).some((f) => f.when?.value === '100'),
    'whose each is, how many to tick, and when it’s asked for'
  );
  await sleep(300);
  await shot('panel');
  await type('#rq-message', 'Hello Sam,\nplease check the number of boxes.');
  await type('#rq-cc', 'pat@example');
  await page.$eval('#rq-due', (e) => {
    const d = new Date(Date.now() + 20 * 86400000);
    e.value = d.toISOString().slice(0, 10);
    e.dispatchEvent(new Event('input'));
  });

  // What's missing is said beside it; no dialog
  const wrong = () => text('.rq-wrong:not([hidden])');
  await press('#left-panel .tp-run');
  check(
    (await wrong()) === 'Enter your name',
    'your name first',
    await wrong()
  );
  await shot('your-name');
  await page.keyboard.type('Alex Morgan');
  await type('#rq-my-email', 'alex@');
  await press('#left-panel .tp-run');
  check(
    (await wrong()) === 'This isn’t an email address',
    'an address that isn’t one'
  );
  await type('#rq-my-email', 'alex@example.com');
  await press('#left-panel .tp-run');
  check(
    (await wrong()).includes('pat@example'),
    'nor one of the copies',
    await wrong()
  );
  await type('#rq-cc', 'pat@example.com');
  check(!sentFiles().length, 'nothing was sent meanwhile');
  await press('#left-panel .tp-run');
  for (let i = 0; i < 100 && !sentFiles().length; i++) await sleep(100);
  const mail = sentFiles()[0];
  const url = new URL(mail.url ?? 'mailto:x');
  const body = mail.body ?? url.searchParams.get('body') ?? '';
  check(
    !!mail.file &&
      body.includes('please check the number of boxes') &&
      /by \w+ \d+, \d{4}:/.test(body) &&
      body.includes('email it to the next person'),
    'sent, with the message, the day, and where it goes next'
  );
  check(
    !(await page.$('.dlg-backdrop')) &&
      (await text('.rq-me')).startsWith('Alex Morganalex@example.com'),
    'no dialog asked again; who asks is kept',
    await text('.rq-me')
  );
  await until(() => !window.__formPrep(window.__acro.viewer.current).dirty);
  await sleep(600);
  await shot('sent');
  const first = join(root, 'Order to sign.pdf');
  writeFileSync(first, readFileSync(mail.file));

  // ---- the first signer ----
  let p = await onPage(first);
  await shot('sam-1', p);
  const empty = await values(p);
  check(
    empty.Name === 'Sam Lee' &&
      empty.Title === 'Title (optional)' &&
      empty[boxesField] === 'Boxes' &&
      Object.values(empty).includes('(Priya Shah fills this in)'),
    'empty fields say what they’re for, and whose they are',
    JSON.stringify(empty)
  );
  check(
    (await text('.sp-asked p', p)).startsWith(
      'Alex Morgan (alex@example.com) asks you to sign this by '
    ) && (await text('.sp-message', p)).includes('number of boxes'),
    'who asks, by when, and their message'
  );
  check(
    (await flag(p)) === 'Start' && (await text('#sp-next', p)) === 'Start',
    'the pointer says where to start'
  );
  check(
    (await text('.sp-count', p)) === '3 required left',
    'what’s required is counted',
    await text('.sp-count', p)
  );
  await press('#sp-next', undefined, p);
  check((await flag(p)) === 'Sign here', 'then where to sign', await flag(p));
  await press('.sp-flag', undefined, p);
  await p.waitForSelector('.fs-dialog');
  await p.click('.fs-dialog .accent-btn');
  await p.waitForFunction(() => !document.querySelector('.fs-dialog'));
  await sleep(400);
  await shot('sam-2', p);
  check(
    (await flag(p)) === 'Fill in' &&
      (await text('.sp-count', p)) === '2 required left',
    'and on to the next field'
  );
  await press('#sp-next', undefined, p);
  check(
    (await text('.sp-about', p)) === 'Boxes: Whole boxes',
    'the instructions show with the field',
    await text('.sp-about', p)
  );
  await p.keyboard.type('100');
  check(
    await until(
      () =>
        [...document.querySelectorAll('.sp-fields input')].some(
          (e) => e.placeholder === 'Why so many' && !e.closest('section').hidden
        ),
      undefined,
      3000,
      p
    ),
    'a field asked for only then appears'
  );
  await p.keyboard.type('0');
  await sleep(200);
  check(
    await p.evaluate(() =>
      [...document.querySelectorAll('.sp-fields input')].every(
        (e) => e.placeholder !== 'Why so many' || e.closest('section').hidden
      )
    ),
    'and goes again'
  );
  await press('#sp-next', undefined, p);
  check(
    (await text('.sp-about', p)) === 'Choose at least 1 of these 2',
    'how many to tick is said',
    await text('.sp-about', p)
  );
  await p.keyboard.press('Space');
  await sleep(200);
  check(
    (await text('.sp-count', p)) === 'Ready to send. Not sent yet.' &&
      (await text('#sp-optional', p)) === 'Title is still empty (optional)',
    'ready, and what’s still empty is named, not “all filled in”',
    `${await text('.sp-count', p)} | ${await text('.sp-about', p)}`
  );
  await shot('sam-3', p);
  await press('#sp-optional', undefined, p);
  check(
    (await text('.sp-about', p)) === 'Title (optional): As on your card',
    'one press goes to it'
  );
  await p.keyboard.type('Buyer');
  check(
    (await text('.sp-count', p)) === 'All filled in. Not sent yet.',
    'then everything is'
  );

  // Someone who won't, and starting again
  await press('#sp-decline', undefined, p);
  await p.keyboard.type('Too many boxes');
  await shot('decline', p);
  await press('#sp-say-no', undefined, p);
  const no = decodeURIComponent(
    (await p.evaluate(() => window.mails)).at(-1) ?? ''
  );
  check(
    no.startsWith('mailto:alex@example.com?') &&
      no.includes("I'm not signing Order to sign.pdf") &&
      no.includes('Too many boxes'),
    '“I won’t sign” writes to the sender',
    no
  );
  check((await text('#sp-next', p)) === 'Send on', 'it goes on, not back');
  const one = await saveSigned(p, 'Order to sign signed');
  check(
    one.title === 'Last step: email it to Priya Shah' &&
      one.facts.includes('priya@example.com') &&
      one.facts.includes('signs next') &&
      one.mail.startsWith('mailto:priya@example.com?subject=Please%20sign'),
    'to the next signer, and it says why',
    `${one.title} | ${one.facts}`
  );
  await p.keyboard.press('Escape');
  await press('#sp-over', undefined, p);
  await sleep(1200);
  check(
    (await text('.sp-count', p)) === '3 required left',
    'Start over empties it',
    await text('.sp-count', p)
  );
  await p.close();
  check(
    readFileSync(one.out)
      .subarray(0, readFileSync(first).length)
      .equals(readFileSync(first)),
    'the file begins with what was sent'
  );

  // ---- the second signer ----
  const passed = join(root, 'From Sam.pdf');
  copyFileSync(one.out, passed);
  p = await onPage(passed);
  await shot('priya-1', p);
  const second = await values(p);
  check(
    (await p.$eval('#sp-as', (e) => e.selectedOptions[0].text)) ===
      'Priya Shah' &&
      second.Title === 'Buyer' &&
      (await p.evaluate(() =>
        [...document.querySelectorAll('.sp-fields input[name="Title"]')].every(
          (e) => e.disabled
        )
      )),
    'it’s the second one’s turn, and the first one’s answers stay',
    JSON.stringify(second)
  );
  await press('#sp-next', undefined, p);
  await press('.sp-flag', undefined, p);
  await p.waitForSelector('.fs-dialog');
  await p.click('.fs-dialog .accent-btn');
  await p.waitForFunction(() => !document.querySelector('.fs-dialog'));
  await press('#sp-next', undefined, p);
  await p.keyboard.type('7');
  await sleep(200);
  const two = await saveSigned(p, 'From Sam signed');
  check(
    two.title === 'Last step: email it back' &&
      two.facts.includes('Alex Morgan asked you to sign') &&
      two.mail.startsWith(
        'mailto:alex@example.com?cc=pat@example.com&subject='
      ),
    'back to who asked, with a copy, and it says who that is',
    two.facts
  );
  await p.close();

  // ---- what came back ----
  const banner = () =>
    until(
      () => {
        const b = document.querySelector('#return-bar');
        return b && b.dataset.tone !== 'checking'
          ? `${b.dataset.tone}: ${b.querySelector('p').textContent}`
          : '';
      },
      undefined,
      25000
    );
  await openPdf(one.out);
  let says = await banner();
  check(
    says ===
      'missing: Priya Shah hasn’t filled in Signature and Dock number. Nothing else changed.',
    'half way: who it’s waiting for',
    says
  );
  await openPdf(two.out);
  await sleep(500);
  says = await banner();
  await shot('back');
  check(
    says ===
      'ok: Sam Lee and Priya Shah filled in everything. Nothing else changed.',
    'both: everything is filled in and nothing else changed',
    says
  );
} catch (err) {
  await shot('failed').catch(() => {});
  for (const [i, q] of (await chrome.pages()).entries())
    await shot(`failed-page-${i}`, q).catch(() => {});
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
