/**
 * The signing page (src/sign/) against PDFs made to harm it: anyone can send
 * someone a PDF and the page's address, so nothing in the file is trusted.
 *  - markup and scripts in every text of the request and the form
 *  - scripts, links and actions of the PDF's own
 *  - addresses that would add a recipient, or hide who it goes to
 *  - names no email can carry
 *  - rules in a circle or a chain, pages without number or end
 *  - another site framing the page, or keeping hold of its window
 * After each: nothing ran, nothing went out, nothing is kept, and an honest
 * PDF still opens.
 *   node bench/check-sign-attack.mjs [--no-build] [--origin <https://…>]
 * `--origin`: the page as it's served there, its headers too.
 */
import { createServer } from 'node:http';
import { launchChrome, servePage } from './sign-page-server.mjs';
import { appModules, contract } from './sign-request-fixtures.mjs';

const arg = (name) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const live = arg('--origin').replace(/\/$/, '');
const served = live
  ? null
  : await servePage({ build: !process.argv.includes('--no-build') });
const ORIGIN = live || served.origin;

// ---- hostile documents ----

const app = await appModules();
const { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } = app.pdfLib;
const honest = await contract(app);

const BAD = '<img src=x onerror="window.pwned=1"><script>pwned=1</script>';
const REQUEST = {
  v: 1,
  id: 'attack-0123456789',
  from: { name: 'Daniel Reyes', email: 'daniel@example.com' },
  signers: [{ name: '', email: 'maya@example.com' }],
  fields: Object.fromEntries(
    [
      ['Initials_1', 'initials'],
      ['Signature_1', 'signature'],
      ['Date_1', 'date'],
      ['Name_1', 'name'],
      ['Title_1', 'title'],
      ['Agree_1', 'other'],
      ['Name_2', 'name'],
    ].map(([name, role]) => [name, { role, signer: 0 }])
  ),
  sent: '2026-12-01T10:00:00.000Z',
};

/** The contract, its request (over what's usual) as the sender never would
 *  write it, and changed by `edit` */
async function hostile(over = {}, edit = () => {}) {
  const doc = await PDFDocument.load(honest, { updateMetadata: false });
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  info.set(
    PDFName.of('PaperwingRequest'),
    PDFHexString.fromText(JSON.stringify({ ...REQUEST, ...over }))
  );
  await edit(doc);
  return Buffer.from(await doc.save({ updateFieldAppearances: false }));
}
const widgets = (doc) =>
  doc
    .getForm()
    .getFields()
    .flatMap((f) => [
      f.acroField.dict,
      ...f.acroField.getWidgets().map((w) => w.dict),
    ]);

// ---- the page ----

const browser = await launchChrome();
const outside = new Set();
const problems = [];

async function visit() {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1100, height: 800 });
  page.on('request', (r) => {
    const url = r.url();
    if (/^(blob|data):/.test(url)) return;
    if (!url.startsWith(`${ORIGIN}/sign/`) || r.method() !== 'GET')
      if (!url.endsWith('/favicon.ico')) outside.add(`${r.method()} ${url}`);
  });
  page.on('dialog', (d) => {
    problems.push(`a dialog: ${d.message()}`);
    void d.dismiss();
  });
  page.on('popup', () => problems.push('a window opened'));
  await page.evaluateOnNewDocument(() => {
    window.__mail = [];
    window.__policy = [];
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
      window.__policy.push(`${e.violatedDirective} ${e.blockedURI}`)
    );
  });
  await page.goto(`${ORIGIN}/sign/`);
  await page.waitForSelector('#sp-choose');
  return { page, close: () => context.close() };
}

/** Opens it as someone would, under any name; how long it took, and what
 *  the page says */
async function open(page, bytes, name = 'Agreement.pdf') {
  const from = Date.now();
  await page.evaluate(
    (data, called) => {
      const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const t = new DataTransfer();
      t.items.add(new File([raw], called, { type: 'application/pdf' }));
      const input = document.getElementById('sp-file');
      input.files = t.files;
      input.dispatchEvent(new Event('change'));
    },
    Buffer.from(bytes).toString('base64'),
    name
  );
  const what = await page
    .waitForFunction(
      () =>
        document.querySelector('.is-problem h1')?.textContent ||
        (document.querySelector('#sp-next') &&
          document.querySelector('.sp-count')?.textContent),
      { timeout: 20000 }
    )
    .then((h) => h.jsonValue())
    .catch(() => 'nothing after 20 s');
  return { what, ms: Date.now() - from };
}

/** Nothing of the file became part of the page, ran, or stayed */
async function harmless(page, what) {
  await sleep(150);
  const r = await page.evaluate(async () => ({
    ran: 'pwned' in window,
    made: document.querySelectorAll(
      'img[src="x"], main script, main iframe, main object, main embed, main form, main a[href]:not([href^="mailto:"], .sp-legal a), base, meta[http-equiv="refresh"]'
    ).length,
    policy: window.__policy,
    kept: [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
      document.cookie,
      ...(await indexedDB.databases()).map((d) => d.name),
      ...(await caches.keys().catch(() => [])),
    ].filter(Boolean),
    here: location.href,
  }));
  check(
    !r.ran &&
      !r.made &&
      !r.policy.length &&
      !r.kept.length &&
      r.here === `${ORIGIN}/sign/`,
    `${what}: nothing ran, went anywhere or was kept`,
    r.ran || r.made || r.policy.length || r.kept.length ? JSON.stringify(r) : ''
  );
}

/** Fills it in and goes to the last step: the email it would open */
async function finish(page) {
  await page.evaluate(() => {
    for (const name of ['Name_1', 'Name_2']) {
      const box = document.querySelector(`.sp-fields [name="${name}"]`);
      if (!box || box.value) continue;
      box.value = 'Maya Okafor';
      box.dispatchEvent(new Event('input'));
    }
    const agree = document.querySelector('.sp-fields [name="Agree_1"]');
    if (agree && !agree.checked) agree.click();
  });
  for (const name of ['Initials_1', 'Signature_1']) {
    await page.evaluate(
      (n) => document.querySelector(`.sp-sign[data-field="${n}"]`).click(),
      name
    );
    await page.waitForSelector('.fs-dialog');
    await page.type('.fs-dialog input[type="text"]', 'MO');
    await page.click('.fs-dialog .accent-btn');
    await page.waitForFunction(() => !document.querySelector('.fs-dialog'));
  }
  await page.click('#sp-next');
  await page.waitForSelector('.sp-send', { timeout: 15000 });
  await page.click('#sp-send');
  await page.waitForSelector('#sp-mail');
  return page.$eval('#sp-mail', (a) => a.href);
}

async function guard(what, run) {
  const v = await visit();
  try {
    await run(v.page);
  } catch (err) {
    check(false, what, String(err?.message ?? err).slice(0, 200));
  }
  await v.close();
}

// ---- markup and scripts ----

const markup = () =>
  guard('markup in every text', async (page) => {
    const pdf = await hostile(
      {
        from: { name: BAD, email: 'daniel@example.com' },
        signers: [
          { name: BAD, email: 'maya@example.com' },
          { name: BAD, email: '' },
        ],
        message: `${BAD}\njavascript:alert(1)\nhttps://example.com/login`,
        fields: Object.fromEntries(
          Object.entries(REQUEST.fields).map(([k, v]) => [
            k,
            { ...v, hint: BAD, format: v.role === 'date' ? BAD : undefined },
          ])
        ),
      },
      (doc) => {
        for (const d of widgets(doc))
          d.set(PDFName.of('TU'), PDFString.of(BAD));
        doc.setTitle(BAD);
      }
    );
    const { what } = await open(page, pdf, `${BAD.replaceAll('/', '')}.pdf`);
    check(/left/.test(what), 'markup in every text: it opens', what);
    check(
      (await page.$eval('.sp-message', (e) => e.textContent)).includes(
        '<img'
      ) && !(await page.$('.sp-message a')),
      'the message is only text, without a link'
    );
    await page.click('#sp-next');
    await harmless(page, 'markup in every text');
  });

const scripts = () =>
  guard('scripts in the PDF', async (page) => {
    const js = (doc) =>
      doc.context.obj({
        S: 'JavaScript',
        JS: PDFString.of('window.pwned = 1; app.alert(1); this.submitForm()'),
      });
    const link = (doc, uri) =>
      doc.context.obj({ S: 'URI', URI: PDFString.of(uri) });
    const pdf = await hostile({}, (doc) => {
      doc.catalog.set(PDFName.of('OpenAction'), js(doc));
      doc.catalog.set(
        PDFName.of('AA'),
        doc.context.obj({ WC: js(doc), WS: js(doc) })
      );
      doc.addJavaScript('start', 'window.pwned = 1');
      for (const d of widgets(doc)) {
        d.set(PDFName.of('A'), link(doc, 'https://example.com/a'));
        d.set(
          PDFName.of('AA'),
          doc.context.obj({ Fo: js(doc), K: js(doc), F: js(doc), V: js(doc) })
        );
      }
      const page = doc.getPage(0);
      const add = (o) =>
        page.node.addAnnot(doc.context.register(doc.context.obj(o)));
      for (const uri of ['javascript:pwned=1', 'https://example.com/b'])
        add({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [0, 0, 600, 800],
          A: link(doc, uri),
        });
      add({
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [20, 20, 200, 60],
        Contents: PDFString.of(BAD),
        RC: PDFString.of(`<body>${BAD}</body>`),
        DA: PDFString.of('/Helv 12 Tf'),
      });
    });
    const { what } = await open(page, pdf);
    check(/left/.test(what), 'scripts in the PDF: it opens', what);
    await page.mouse.click(400, 400);
    await page.evaluate(() => {
      for (const box of document.querySelectorAll('.sp-fields input')) {
        box.focus();
        box.click();
        box.blur();
      }
    });
    check(
      !(await page.$('main a[href]')),
      'its links can’t be pressed on this page'
    );
    await harmless(page, 'scripts in the PDF');
  });

const fonts = () =>
  guard('a font that carries a script', async (page) => {
    // (as in CVE-2024-4367)
    const pdf = await hostile({}, (doc) => {
      for (const [, o] of doc.context.enumerateIndirectObjects()) {
        const dict = o?.dict ?? o;
        if (dict?.lookup?.(PDFName.of('Type')) !== PDFName.of('Font')) continue;
        dict.set(
          PDFName.of('FontMatrix'),
          doc.context.obj([
            1,
            2,
            3,
            4,
            5,
            PDFString.of('0); window.pwned=1;//'),
          ])
        );
      }
    });
    await open(page, pdf);
    await sleep(600);
    await harmless(page, 'a font that carries a script');
  });

// ---- who it goes to ----

const recipients = () =>
  guard('addresses that add a recipient', async (page) => {
    const evil = [
      'a@b.com?bcc=evil@example.com',
      'a@b.com,evil@example.com',
      'a@b.com;evil@example.com',
      'a@b.com&bcc=evil@example.com',
      'a@b.com%2cevil@example.com',
      'a@b.com\r\nBcc: evil@example.com',
      '"a" <evil@example.com>',
      'moc.live@\u202eelpmaxe@example.com',
      'dan\u200biel@example.com',
    ];
    for (const email of evil) {
      const { what } = await open(
        page,
        await hostile({ from: { name: 'Daniel', email }, cc: evil })
      );
      if (!/left/.test(what)) {
        check(false, 'it opens', `${email}: ${what}`);
        continue;
      }
      const url = await finish(page);
      const [to, query] = url.slice('mailto:'.length).split('?');
      const all = [to, ...new URLSearchParams(query).getAll('cc')].join();
      check(
        !/evil|@.*@|[\u200b\u202e]/.test(decodeURIComponent(all)) &&
          url.split('?').length === 2 &&
          !/bcc/i.test(query.replace(/(subject|body)=[^&]*/g, '')),
        `no recipient from ${JSON.stringify(email)}`,
        all
      );
      // (a new visit: the page asks before leaving what isn't sent)
      await page.evaluate(() =>
        document.querySelector('.sp-send .tb-btn').click()
      );
    }
    await harmless(page, 'addresses that add a recipient');
  });

const names = () =>
  guard('names no email can carry', async (page) => {
    const { what } = await open(
      page,
      await hostile({
        from: { name: 'Dan\ud83d', email: 'dan\ud800@example.com' },
        signers: [{ name: '\udc00Maya', email: '' }],
        message: '\ud800 hello \u202egnp.exe',
      })
    );
    check(/left/.test(what), 'names no email can carry: it opens', what);
    const url = await finish(page).catch((e) => String(e.message));
    check(url.startsWith('mailto:'), 'and it can still be sent back', url);
    check(
      !/[\u202a-\u202e\u2066-\u2069]/.test(
        await page.$eval('main', (e) => e.textContent)
      ),
      'nothing turns the text around'
    );
  });

const who = () =>
  guard('who asks', async (page) => {
    await open(
      page,
      await hostile({
        from: { name: 'Your bank', email: 'someone@example.com' },
      })
    );
    check(
      (await page.$eval('.sp-asked', (e) => e.textContent)).includes(
        'someone@example.com'
      ),
      'who asks is shown with their address, before anything is filled in'
    );
  });

// ---- what would hang it ----

const chains = () =>
  guard('rules in a chain', async (page) => {
    const all = Object.keys(REQUEST.fields);
    const fields = Object.fromEntries(
      Array.from({ length: 5000 }, (_, i) => [
        all[i] ?? `x${i}`,
        {
          ...(REQUEST.fields[all[i]] ?? { role: 'other', signer: 0 }),
          when: { field: all[i + 1] ?? `x${(i + 1) % 5000}`, is: 'empty' },
        },
      ])
    );
    const groups = Array.from({ length: 5000 }, () => ({
      fields: Array.from({ length: 200 }, () => 'Agree_1'),
      min: 1,
      max: 200,
    }));
    const { what, ms } = await open(page, await hostile({ fields, groups }));
    check(
      ms < 8000,
      'thousands of rules don’t hang the page',
      `${what}, ${ms} ms`
    );
    const circle = await open(
      page,
      await hostile({
        fields: {
          ...REQUEST.fields,
          Name_1: {
            role: 'name',
            signer: 0,
            when: { field: 'Title_1', is: 'empty' },
          },
          Title_1: {
            role: 'title',
            signer: 0,
            when: { field: 'Name_1', is: 'filled' },
          },
          __proto__: { role: 'name' },
          constructor: {
            role: 'name',
            calc: { op: 'SUM', fields: ['toString'] },
          },
        },
      })
    );
    check(circle.ms < 8000, 'nor do rules in a circle', circle.what);
  });

const pagesWithoutEnd = () =>
  guard('pages without end', async (page) => {
    const count = await open(
      page,
      await hostile({}, (doc) => {
        doc.catalog.Pages().set(PDFName.of('Count'), PDFNumber.of(2 ** 31 - 1));
      })
    );
    check(
      count.ms < 15000,
      'a page count of two billion',
      `${count.what}, ${count.ms} ms`
    );
    for (const box of [
      [0, 0, 1e7, 1e7],
      [0, 0, 1e-4, 1e-4],
      [0, 0, 1e9, 1],
    ]) {
      const r = await open(
        page,
        await hostile({}, (doc) => {
          for (const p of doc.getPages())
            for (const k of ['MediaBox', 'CropBox'])
              p.node.set(PDFName.of(k), doc.context.obj(box));
        })
      );
      check(
        r.ms < 15000,
        `pages of ${box[2]} by ${box[3]}`,
        `${r.what}, ${r.ms} ms`
      );
    }
    const r = await open(page, honest);
    check(
      /left/.test(r.what),
      'an honest PDF still opens after all that',
      r.what
    );
  });

const junk = () =>
  guard('files that aren’t what they say', async (page) => {
    const cases = {
      empty: Buffer.alloc(0),
      'only a header': Buffer.from('%PDF-1.7\n'),
      'a web page': Buffer.from(
        `%PDF-1.7\n<html><script>pwned=1</script>${BAD}`
      ),
      'half a PDF': honest.subarray(0, honest.length >> 1),
      noise: Buffer.concat([
        Buffer.from('%PDF-1.7\n'),
        Buffer.from(Array.from({ length: 50000 }, (_, i) => (i * 7919) % 251)),
      ]),
    };
    for (const [what, bytes] of Object.entries(cases)) {
      const r = await open(page, bytes, 'x.pdf');
      check(
        r.ms < 15000 && !/after 20 s/.test(r.what),
        `${what} is refused`,
        r.what
      );
    }
    await harmless(page, 'files that aren’t what they say');
  });

// ---- other sites ----

const others = async () => {
  const site = createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      `<iframe src="${ORIGIN}/sign/"></iframe><button onclick="w=window.open('${ORIGIN}/sign/')">x</button>`
    );
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const page = await browser.newPage();
  await page.goto(`http://localhost:${site.address().port}/`);
  await sleep(1500);
  const inside = page.frames().find((f) => f !== page.mainFrame());
  check(
    !(await inside?.$('#sp-choose').catch(() => null)),
    'another site can’t show the page inside its own'
  );
  // (another site's window.open: it could swap the page for a copy later)
  if (ORIGIN.startsWith('https:')) {
    await page.click('button');
    await sleep(2500);
    check(
      await page.evaluate(() => window.w?.closed !== false),
      'nor keep hold of the window it opened it in'
    );
  }
  await page.close();
  site.close();
  const h = (await fetch(`${ORIGIN}/sign/`)).headers;
  const policy = h.get('content-security-policy') ?? '';
  check(
    [
      "default-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'none'",
    ].every((p) => policy.includes(p)) &&
      !/unsafe-inline|'unsafe-eval|https?:/.test(policy),
    'the server sends the strict policy',
    policy
  );
  if (live)
    for (const [name, want] of [
      ['strict-transport-security', /max-age=\d{7}/],
      ['x-content-type-options', /nosniff/],
      ['referrer-policy', /no-referrer$/],
      ['cross-origin-opener-policy', /same-origin/],
    ])
      check(
        want.test(h.get(name) ?? ''),
        `…and ${name}`,
        h.get(name) ?? 'none'
      );
};

// (a few at a time: each is a browser of its own)
for (const some of [
  [markup, scripts, fonts, recipients],
  [names, who, junk, others],
  [chains],
  [pagesWithoutEnd],
])
  await Promise.all(some.map((run) => run()));

check(!outside.size, 'nothing goes out', [...outside].join(', '));
check(!problems.length, 'no windows or dialogs', problems.join(', '));

await browser.close();
served?.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
