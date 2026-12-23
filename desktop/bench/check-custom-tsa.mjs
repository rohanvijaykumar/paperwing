/**
 * Custom timestamp servers with a login (issue #81), as a user meets them:
 * a timestamp server on this computer that wants a username and password
 * (HTTP Basic), used from Add a timestamp and from the Sign dialog.
 *
 *  - Custom server… shows its address, username, then password and
 *    Remember; http:// with a login asks for agreement first
 *  - a server without a login; the right, a wrong and a missing password;
 *    a redirect; addresses that can't be used: each says what happened
 *  - the login reaches the server only for its exact address, never the
 *    hidden tool page, the app's storage or the log
 *  - Remember: the password kept encrypted by the system (or, where the
 *    system can't, Paperwing says so and keeps nothing), used after a
 *    restart without typing it; unticking it forgets it
 *  - the timestamps are real: Validate signatures reads them
 *
 *   node bench/check-custom-tsa.mjs        (PW_SCREENS=<dir>: screenshots)
 *
 * Against a real timestamp server instead of the one on this computer
 * (what it was asked can't be seen then, so those checks are skipped):
 *   PW_TSA_REMOTE=https://host/base   (POST base/login wants the login,
 *                                      base/open doesn't)
 *   PW_TSA_LOGIN=user:password
 *   PW_TSA_REDIRECT=http://host/base/login   (an address that redirects)
 *   PW_TSA_NAME="its certificate's name"
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const { PDFDocument, StandardFonts } = require(
  join(root, 'node_modules/pdf-lib')
);
const pkijs = require(join(root, 'node_modules/pkijs'));
const asn1js = require(join(root, 'node_modules/asn1js'));
const forge = require(join(root, 'node_modules/node-forge'));

const TMP = process.env.BENCH_TMP || 'D:/tmp/paperwing-bench';
const OUT = join(TMP, 'custom-tsa');
const SCREENS = process.env.PW_SCREENS;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
if (SCREENS) mkdirSync(SCREENS, { recursive: true });

const REMOTE = process.env.PW_TSA_REMOTE?.replace(/\/+$/, '');
const remoteLogin = process.env.PW_TSA_LOGIN ?? '';
const USER = REMOTE
  ? remoteLogin.slice(0, remoteLogin.indexOf(':'))
  : 'stamp-user';
const PASSWORD = REMOTE
  ? remoteLogin.slice(remoteLogin.indexOf(':') + 1)
  : 'Tr0ub4dor:&3 wörd';
/** The login server's path, and its authority's name */
const LOGIN_PATH = REMOTE ? '/login' : '/tsr';
const TSA_NAME = new RegExp(
  (REMOTE ? process.env.PW_TSA_NAME : null) ?? 'Company Timestamp Server'
);
const WRONG = 'not-the-password';
const basic = (u, p) =>
  `Basic ${Buffer.from(`${u}:${p}`, 'utf8').toString('base64')}`;
const SECRETS = [
  PASSWORD,
  WRONG,
  Buffer.from(`${USER}:${PASSWORD}`).toString('base64'),
  Buffer.from(PASSWORD).toString('base64'),
];

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  return ok;
};
const note = (what) => console.log(`     ${what}`);
const until = async (fn, timeout = 20000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(200);
  }
  return v;
};

/* ------------------------------------------------------------------ */
/* Fixtures: documents, an ID file, the timestamp server               */
/* ------------------------------------------------------------------ */

async function agreement(file, title) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([612, 792]);
  p.drawText(title, { x: 72, y: 720, size: 22, font });
  p.drawText('The supplier delivers; the customer pays within 30 days.', {
    x: 72,
    y: 680,
    size: 11,
    font,
  });
  writeFileSync(file, await doc.save());
  return file;
}

/** A Digital ID file (.pfx), password qa-pass */
function idFile(file) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '0a1b2c3d';
  cert.validity.notBefore = new Date(Date.now() - 86400000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const name = [{ name: 'commonName', value: 'Custom TSA Tester' }];
  cert.setSubject(name);
  cert.setIssuer(name);
  cert.setExtensions([
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'qa-pass', {
    algorithm: '3des',
  });
  writeFileSync(file, Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary'));
  return file;
}

/**
 * An RFC 3161 timestamp server on this computer:
 *   /tsr     wants USER / PASSWORD (401 otherwise)
 *   /open    no login
 *   /moved   a redirect to /tsr
 * Notes every request: its path and Authorization header.
 */
async function timestampServer() {
  const keys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const cn = new pkijs.RelativeDistinguishedNames();
  cn.typesAndValues.push(
    new pkijs.AttributeTypeAndValue({
      type: '2.5.4.3',
      value: new asn1js.Utf8String({ value: 'Company Timestamp Server' }),
    })
  );
  const cert = new pkijs.Certificate();
  cert.version = 2;
  cert.serialNumber = new asn1js.Integer({ value: 4242 });
  cert.subject = cn;
  cert.issuer = cn;
  cert.notBefore.value = new Date(Date.now() - 86400000);
  cert.notAfter.value = new Date(Date.now() + 365 * 86400000);
  await cert.subjectPublicKeyInfo.importKey(keys.publicKey);
  cert.extensions = [
    // Extended key usage: time stamping (critical, as RFC 3161 asks)
    new pkijs.Extension({
      extnID: '2.5.29.37',
      critical: true,
      extnValue: new pkijs.ExtKeyUsage({
        keyPurposes: ['1.3.6.1.5.5.7.3.8'],
      })
        .toSchema()
        .toBER(false),
    }),
  ];
  await cert.sign(keys.privateKey, 'SHA-256');

  let serial = 0;
  const token = async (body) => {
    const req = pkijs.TimeStampReq.fromBER(new Uint8Array(body));
    const tst = new pkijs.TSTInfo({
      version: 1,
      policy: '1.2.3.4.1',
      messageImprint: req.messageImprint,
      serialNumber: new asn1js.Integer({ value: ++serial }),
      genTime: new Date(),
      ...(req.nonce ? { nonce: req.nonce } : {}),
    });
    const sd = new pkijs.SignedData({
      version: 3,
      encapContentInfo: new pkijs.EncapsulatedContentInfo({
        eContentType: '1.2.840.113549.1.9.16.1.4',
        eContent: new asn1js.OctetString({
          valueHex: tst.toSchema().toBER(),
        }),
      }),
      signerInfos: [
        new pkijs.SignerInfo({
          version: 1,
          sid: new pkijs.IssuerAndSerialNumber({
            issuer: cert.issuer,
            serialNumber: cert.serialNumber,
          }),
        }),
      ],
      certificates: req.certReq ? [cert] : [],
    });
    await sd.sign(keys.privateKey, 0, 'SHA-256');
    // (eContent as a primitive OCTET STRING, as timestamp servers write it)
    const schema = sd.toSchema(true);
    schema.valueBlock.value[2].valueBlock.value[1].valueBlock.value[0] =
      new asn1js.OctetString({ valueHex: tst.toSchema().toBER() });
    const resp = new pkijs.TimeStampResp({
      status: new pkijs.PKIStatusInfo({ status: 0 }),
      timeStampToken: new pkijs.ContentInfo({
        contentType: '1.2.840.113549.1.7.2',
        content: schema,
      }),
    });
    return Buffer.from(resp.toSchema().toBER());
  };

  const asked = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const path = new URL(req.url, 'http://x').pathname;
    asked.push({ path, auth: req.headers.authorization ?? null });
    if (path === '/moved') {
      res.writeHead(302, { Location: '/tsr' });
      return res.end();
    }
    if (path !== '/tsr' && path !== '/open') {
      res.writeHead(404);
      return res.end();
    }
    if (
      path === '/tsr' &&
      req.headers.authorization !== basic(USER, PASSWORD)
    ) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="tsa"' });
      return res.end('login needed');
    }
    try {
      const body = await token(Buffer.concat(chunks));
      res.writeHead(200, { 'Content-Type': 'application/timestamp-reply' });
      res.end(body);
    } catch {
      res.writeHead(400);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { asked, base, close: () => server.close() };
}

/* ------------------------------------------------------------------ */
/* The app, as a user                                                  */
/* ------------------------------------------------------------------ */

async function open(files, profile) {
  const app = await launch({
    profile,
    args: files,
    env: { PAPERWING_TEST_SAVE_DIR: OUT, PAPERWING_TEST_RELAY_LOCAL: '1' },
  });
  const { page } = app;
  let log = '';
  app.child.stdout.on('data', (b) => (log += String(b)));
  app.child.stderr.on('data', (b) => (log += String(b)));
  page.on('pageerror', (e) => note(`[page] ${String(e).slice(0, 300)}`));
  page.on('console', (m) => (log += `[console] ${m.text()}\n`));
  const u = { app, page, log: () => log };
  u.text = (sel) =>
    page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
  u.visible = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      return !!el && el.getBoundingClientRect().width > 0;
    }, sel);
  u.shot = async (name, selector) => {
    if (!SCREENS) return;
    await sleep(300);
    const el = selector ? await page.$(selector) : null;
    await (el ?? page).screenshot({ path: join(SCREENS, `${name}.png`) });
  };
  u.clickText = async (selector, label) => {
    for (const el of await page.$$(selector))
      if ((await el.evaluate((e) => e.textContent.trim())).startsWith(label)) {
        await el.click();
        return true;
      }
    return false;
  };
  u.ready = async () => {
    await until(
      () =>
        page.evaluate(
          () =>
            document.querySelector('#view-doc.is-active') &&
            !document.querySelector('#doc-stage.is-loading')
        ),
      30000
    );
    await sleep(1200);
  };
  u.activate = async (name) => {
    await page.evaluate(
      (n) =>
        [...document.querySelectorAll('[role=tab]')]
          .find((t) => t.textContent.includes(n))
          ?.click(),
      name
    );
    await sleep(800);
    await u.ready();
  };
  u.toastSince = async (before, re, timeout = 30000) =>
    until(async () => {
      const t = await u.text('#toasts');
      return t !== before && re.test(t) ? t.replace(before, '') : null;
    }, timeout);
  u.bar = async () => {
    if (await u.visible('#cert-bar')) return;
    await page.evaluate(() =>
      document
        .querySelector('#left-panel .lp-head-tool [aria-label="Back to tools"]')
        ?.click()
    );
    await sleep(300);
    await u.clickText('.lp:not([hidden]) .lp-tool', 'Use a certificate');
    await until(() => u.visible('#cert-bar'));
  };

  /* Add a timestamp's panel */
  const F = (key) => `#left-panel .tp [id^="tp-timestamp-pdf-${key}-"]`;
  u.F = F;
  u.openTimestamp = async () => {
    await u.bar();
    await u.clickText('#cert-bar button', 'Add a timestamp');
    await until(() => u.visible(F('server')), 30000);
    await sleep(500);
  };
  /** Which of the custom server's boxes are shown */
  u.shown = () =>
    page.evaluate(
      (keys) =>
        Object.fromEntries(
          keys.map((k) => {
            const el = document.querySelector(
              `#left-panel .tp [id^="tp-timestamp-pdf-${k}-"]`
            );
            return [k, !!el && el.getBoundingClientRect().width > 0];
          })
        ),
      ['customUrl', 'username', 'password', 'rememberPassword', 'allowHttp']
    );
  /** Types into a panel box (whatever was there goes) */
  u.fill = async (key, value) => {
    const sel = F(key);
    await page.$eval(sel, (e) => {
      e.value = '';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (value) await page.type(sel, value);
    await sleep(150);
  };
  u.tick = async (key, on) => {
    const sel = F(key);
    // (the panel may draw itself again just after it opens: until it holds)
    // (scrolled into view first: on a small screen the panel's run bar can
    // cover the box, and a click there misses it)
    for (let n = 0; n < 5; n++) {
      if ((await page.$eval(sel, (e) => e.checked)) !== on) {
        await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' }));
        await sleep(150);
        if (n < 2) await page.click(sel);
        else await page.$eval(sel, (e) => e.click());
      }
      await sleep(400);
      if ((await page.$eval(sel, (e) => e.checked)) === on) return;
    }
    throw new Error(`couldn’t ${on ? 'tick' : 'untick'} ${key}`);
  };
  u.runDisabled = () =>
    page.evaluate(
      () => !!document.querySelector('#left-panel .tp-run')?.disabled
    );
  /** Add timestamp; resolves with the toast it gives */
  /** Add timestamp; resolves with every toast this run gives (a toast
   *  already shown, or one going away, isn't one), once its result is in */
  u.run = async () => {
    await page.evaluate(() =>
      document
        .querySelectorAll('#toasts .toast')
        .forEach((t) => (t.dataset.seen = '1'))
    );
    await page.click('#left-panel .tp-run');
    const said = [];
    await until(async () => {
      const now = await page.evaluate(() =>
        [...document.querySelectorAll('#toasts .toast:not([data-seen])')].map(
          (t) => {
            t.dataset.seen = '1';
            return t.textContent.trim();
          }
        )
      );
      said.push(...now.filter(Boolean));
      return said.some((t) => /Added a timestamp|Couldn.t add/.test(t));
    }, 60000);
    return said.join(' / ');
  };

  /* Signing */
  u.startSign = async () => {
    for (let n = 0; n < 4; n++) {
      await page.click('#cb-sign');
      if (
        await until(
          async () => /Drag a box/.test(await u.text('#cert-bar')),
          4000
        )
      )
        return;
    }
    throw new Error('Digitally sign didn’t start');
  };
  u.dragBox = async () => {
    const r = await until(() =>
      page.evaluate(() => {
        const host = [...document.querySelectorAll('#viewer-host *')].find(
          (e) => e.shadowRoot
        );
        const l = host?.shadowRoot?.querySelector(
          '.pwsig-layer[data-page="0"]'
        );
        if (!l) return null;
        const b = l.getBoundingClientRect();
        return b.width > 0 && b.top < innerHeight - 100
          ? {
              x: b.left,
              y: b.top,
              w: b.width,
              h: Math.min(b.height, innerHeight - b.top),
            }
          : null;
      })
    );
    if (!r) throw new Error('page 1 takes no box');
    const [x0, y0, x1, y1] = [
      r.x + r.w * 0.15,
      r.y + r.h * 0.45,
      r.x + r.w * 0.55,
      r.y + r.h * 0.55,
    ];
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 6 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
  };
  u.addIdFile = async (file) => {
    if (!(await until(() => u.visible('#cid-dialog'))))
      throw new Error('Sign with a Digital ID didn’t open');
    await until(
      async () => !/Looking for/.test(await u.text('#cid-dialog .cid-list')),
      30000
    );
    await page.click('#cid-configure');
    await until(() => u.visible('#cfg-dialog'));
    const choosing = page.waitForFileChooser({ timeout: 10000 });
    await page.click('#cfg-continue');
    await (await choosing).accept([file]);
    await until(() => u.visible('#idfile-dialog'));
    await page.type('#idfile-password', 'qa-pass');
    await page.click('#idfile-add');
    await until(async () => !(await u.visible('#idfile-dialog')), 20000);
    await page.click('#cid-continue');
    await until(() => u.visible('#sas-dialog'));
  };
  u.sasFill = async (sel, value) => {
    await page.$eval(sel, (e) => {
      e.value = '';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (value) await page.type(sel, value);
  };
  /** Sign; resolves with the toast once saved, or the dialog's message */
  u.sign = async (timeout = 60000) => {
    const before = await u.text('#toasts');
    await page.click('#sas-sign');
    return until(async () => {
      const t = await u.text('#toasts');
      if (t !== before && /Signed and saved/.test(t))
        return { saved: t.replace(before, '') };
      const busy = await page.evaluate(
        () => document.querySelector('#sas-sign')?.disabled
      );
      const st = await u.text('#sas-dialog .cs-status');
      if (!busy && st && !/Signing…|Waiting for|Choose where/.test(st))
        return { message: st };
      return null;
    }, timeout);
  };

  /** Validate signatures: each card's title, status and explanation */
  u.validate = async (want = () => true) => {
    await u.bar();
    await u.clickText('#cert-bar button', 'Validate signatures');
    const frame = await until(async () =>
      page
        .frames()
        .find(
          (f) => f.url().includes('validate-signature-pdf') && !f.isDetached()
        )
    );
    let last = null;
    const read = () =>
      frame.evaluate(() => {
        const box = document.querySelector('#results-container');
        if (
          !box ||
          !/Signature 1|No Signatures|Document timestamp/.test(box.innerText)
        )
          return null;
        return [...box.querySelectorAll(':scope > div')]
          .filter((c) => c.querySelector('h3'))
          .map((c) => ({
            title: c.querySelector('h3')?.textContent ?? '',
            status: c.querySelector('h3 + p')?.textContent ?? '',
            explanation: c.querySelector('.sig-explanation')?.innerText ?? '',
          }));
      });
    // (its results from an earlier run in this tab may still be there:
    // the ones wanted, or the last read)
    return (
      (await until(async () => {
        last = (await read()) ?? last;
        return last && want(last) ? last : null;
      }, 30000)) ?? last
    );
  };

  /** Is any secret in a page of the app (the hidden tool pages too), its
   *  storage, or what it has logged? */
  u.leaks = async () => {
    const found = [];
    for (const f of page.frames()) {
      if (f.isDetached()) continue;
      const text = await f
        .evaluate(() => {
          const values = [...document.querySelectorAll('input, textarea')]
            .filter((e) => e.type !== 'password')
            .map((e) => e.value);
          let stored = '';
          try {
            stored = JSON.stringify({ ...localStorage, ...sessionStorage });
          } catch {
            /* (an opaque origin) */
          }
          return `${document.documentElement.outerHTML}\n${values.join('\n')}\n${stored}`;
        })
        .catch(() => '');
      for (const s of SECRETS)
        if (text.includes(s))
          found.push(`${s.slice(0, 6)}… in ${f.url().slice(0, 60)}`);
    }
    for (const s of SECRETS)
      if (log.includes(s)) found.push(`${s.slice(0, 6)}… in the log`);
    return found;
  };
  return u;
}

/* ------------------------------------------------------------------ */

const tsa = REMOTE
  ? { asked: [], base: REMOTE, close: () => {} }
  : await timestampServer();
const MOVED = REMOTE ? process.env.PW_TSA_REDIRECT : `${tsa.base}/moved`;
/** A check on what the server was asked (only for the server here) */
const logged = (fn) => (REMOTE ? true : fn());
/** The login server's address, and an http:// one for the agreement
 *  checks (the same here; a real https server's redirecting address) */
const LOGIN_URL = `${tsa.base}${LOGIN_PATH}`;
const HTTP_LOGIN = tsa.base.startsWith('http:') ? LOGIN_URL : MOVED;
if (REMOTE) note(`a real timestamp server: ${REMOTE}`);
const pfx = idFile(join(OUT, 'tester.pfx'));
const notice = await agreement(join(OUT, 'Notice.pdf'), 'Notice');
const contract = await agreement(join(OUT, 'Contract.pdf'), 'Contract');
const profile = mkdtempSync(join(TMP, 'pw-custom-tsa-'));
const savedFile = join(profile, 'timestamp-servers.json');
const since = () => tsa.asked.length;
const askedSince = (n) => tsa.asked.slice(n);
let canRemember;

console.log('== Add a timestamp: a custom server');
let u = await open([notice], profile);
try {
  await u.ready();
  await u.openTimestamp();
  let shown = await u.shown();
  check(
    !Object.values(shown).some(Boolean),
    'a preset server: none of the custom server’s boxes',
    JSON.stringify(shown)
  );
  await u.page.select(u.F('server'), 'custom');
  await sleep(300);
  shown = await u.shown();
  check(
    shown.customUrl && shown.username && !shown.password && !shown.allowHttp,
    'Custom server…: its address and username; no password until a username is typed',
    JSON.stringify(shown)
  );
  check(await u.runDisabled(), 'Add timestamp waits for an address');

  // A server with no login
  await u.fill('customUrl', `${tsa.base}/open`);
  check(!(await u.runDisabled()), 'with an address, Add timestamp is ready');
  let n = since();
  let said = await u.run();
  check(
    /Added a timestamp/.test(said ?? ''),
    'a server without a login: the timestamp is added',
    said
  );
  check(
    logged(
      () =>
        askedSince(n).length === 1 &&
        askedSince(n)[0].path === '/open' &&
        askedSince(n)[0].auth === null
    ),
    'it was asked once, with no login',
    JSON.stringify(askedSince(n))
  );
  await sleep(1500);

  // The login server, without a login
  await u.fill('customUrl', `${tsa.base}${LOGIN_PATH}`);
  n = since();
  said = await u.run();
  check(
    /asks for a username and password/.test(said ?? ''),
    'a server that wants a login, without one: says it asks for a username and password',
    said
  );

  // Username: the password and Remember appear; http:// needs agreement
  await u.fill('customUrl', HTTP_LOGIN);
  await u.fill('username', USER);
  shown = await u.shown();
  check(
    shown.password && shown.rememberPassword && shown.allowHttp,
    'with a username: Password, Remember, and (an http:// address) the agreement to send it unencrypted',
    JSON.stringify(shown)
  );
  await u.fill('password', PASSWORD);
  n = since();
  said = await u.run();
  check(
    /unencrypted/.test(said ?? '') && logged(() => askedSince(n).length === 0),
    'a login over http:// not agreed to: refused before the server is asked',
    said
  );
  await u.shot('custom-server-http', '#left-panel');
  await u.tick('allowHttp', true);
  await u.fill('customUrl', LOGIN_URL);

  // A wrong password
  await u.fill('password', WRONG);
  n = since();
  said = await u.run();
  check(
    /didn’t accept the username or password/.test(said ?? ''),
    'a wrong password: “didn’t accept the username or password”',
    said
  );
  check(
    logged(() => askedSince(n).some((a) => a.auth === basic(USER, WRONG))),
    'the server was sent the login as typed',
    JSON.stringify(askedSince(n).map((a) => a.path))
  );
  await sleep(500);

  // The right one, not remembered
  await u.fill('password', PASSWORD);
  n = since();
  said = await u.run();
  check(
    /Added a timestamp/.test(said ?? ''),
    'the right password: the timestamp is added',
    said
  );
  check(
    logged(
      () =>
        askedSince(n).length >= 1 &&
        askedSince(n).every(
          (a) => a.path === '/tsr' && a.auth === basic(USER, PASSWORD)
        )
    ),
    'the server got the login (Basic), for its own address only',
    JSON.stringify(askedSince(n).map((a) => [a.path, !!a.auth]))
  );
  await u.shot('custom-server-added', '#left-panel');
  await sleep(1500);
  // Real timestamps: Validate signatures reads both (no login, and login)
  let cards = await u.validate();
  check(
    cards?.filter(
      (c) =>
        /Document timestamp/.test(c.title) &&
        /Timestamp intact|Valid timestamp/.test(c.status)
    ).length === 2 && cards.every((c) => !/Invalid/.test(c.status)),
    'Validate signatures: both document timestamps from the company servers, intact',
    cards?.map((c) => `${c.title}: ${c.status}`).join(' | ')
  );
  await u.openTimestamp();
  check(
    !existsSync(savedFile) ||
      !SECRETS.some((s) => readFileSync(savedFile, 'utf8').includes(s)),
    'not remembered: the password isn’t on disk',
    existsSync(savedFile) ? readFileSync(savedFile, 'utf8') : '(no file)'
  );
  const leaks = await u.leaks();
  check(
    leaks.length === 0,
    'the password is in no page (the hidden tool page included), no storage and no log',
    leaks.join('; ')
  );

  // A redirect, with a login: not followed
  await u.fill('customUrl', MOVED);
  await u.fill('password', PASSWORD);
  n = since();
  said = await u.run();
  check(
    /another address/.test(said ?? ''),
    'a redirect, with a login: not followed, and said',
    said
  );
  check(
    logged(() => askedSince(n).every((a) => a.path === '/moved')),
    'the login never went where the redirect pointed',
    JSON.stringify(askedSince(n).map((a) => a.path))
  );

  // Addresses that can't be used
  for (const [addr, re, what] of [
    ['ftp://tsa.example.com/', /https:\/\//, 'an ftp:// address'],
    [
      `http://${USER}:x@127.0.0.1/tsr`,
      /own boxes/,
      'a login written in the address',
    ],
  ]) {
    await u.fill('customUrl', addr);
    n = since();
    said = await u.run();
    check(
      re.test(said ?? '') && logged(() => askedSince(n).length === 0),
      `${what}: refused, in plain words`,
      said
    );
  }

  // Remember it
  await u.fill('customUrl', `${tsa.base}${LOGIN_PATH}`);
  await u.fill('password', PASSWORD);
  await u.tick('rememberPassword', true);
  said = await u.run();
  const toasts = said;
  check(
    /Added a timestamp/.test(said ?? ''),
    'Remember ticked: the timestamp is added',
    said
  );
  await sleep(800);
  const saved = existsSync(savedFile) ? readFileSync(savedFile, 'utf8') : '';
  check(
    !SECRETS.some((s) => saved.includes(s)) && saved.includes(USER),
    'the saved list has the server and username, never the password as typed',
    saved
  );
  canRemember = /"secret"/.test(saved);
  if (canRemember) check(true, 'the password is kept encrypted by the system');
  else
    check(
      /forget it when it quits/.test(toasts),
      'this system can’t encrypt it: Paperwing says it will forget it, and keeps nothing',
      toasts
    );
  await sleep(1500);
  cards = await u.validate();
  check(
    cards?.filter((c) => /Document timestamp/.test(c.title)).length === 3 &&
      cards.every((c) => /Timestamp intact|Valid timestamp/.test(c.status)),
    'three timestamps in a row: each still intact',
    cards?.map((c) => `${c.title}: ${c.status}`).join(' | ')
  );
  // Saved (as a user would before quitting)
  const beforeSave = await u.text('#toasts');
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await u.page.keyboard.down(mod);
  await u.page.keyboard.press('s');
  await u.page.keyboard.up(mod);
  check(
    !!(await u.toastSince(beforeSave, /Saved/)),
    'saved, timestamps and all'
  );
  // (the panel's settings written to disk before quitting)
  const kept = await until(
    () =>
      u.page.evaluate(() => {
        const v = localStorage.getItem('paperwing:tool-options:timestamp-pdf');
        return v && JSON.parse(v).rememberPassword === true ? v : null;
      }),
    5000
  );
  note(`panel settings: ${kept}`);
  await sleep(5000);
} finally {
  await u.app.close();
}

console.log('== After a restart');
u = await open([contract], profile);
try {
  await u.ready();
  await u.openTimestamp();
  const values = {
    server: await u.page.$eval(u.F('server'), (e) => e.value),
    url: await u.page.$eval(u.F('customUrl'), (e) => e.value),
    user: await u.page.$eval(u.F('username'), (e) => e.value),
    password: await u.page.$eval(u.F('password'), (e) => e.value),
    remember: await u.page.$eval(u.F('rememberPassword'), (e) => e.checked),
  };
  check(
    values.server === 'custom' &&
      values.url === LOGIN_URL &&
      values.user === USER &&
      values.password === '' &&
      values.remember === true,
    'the custom server, username and Remember are kept; the password box starts empty',
    JSON.stringify(values)
  );
  const n = since();
  const said = await u.run();
  if (canRemember) {
    check(
      /Added a timestamp/.test(said ?? '') &&
        logged(() =>
          askedSince(n).some((a) => a.auth === basic(USER, PASSWORD))
        ),
      'the remembered password is used without typing it',
      said
    );
    await sleep(1500);
    const cards = await u.validate();
    check(
      cards?.some(
        (c) =>
          /Document timestamp/.test(c.title) &&
          /Timestamp intact|Valid timestamp/.test(c.status)
      ),
      'Validate signatures: the document timestamp from the company server, intact',
      cards?.map((c) => `${c.title}: ${c.status}`).join(' | ')
    );
    await u.openTimestamp();
  } else
    check(
      /Enter the password/.test(said ?? '') &&
        logged(() => askedSince(n).length === 0),
      'nothing was remembered: asks for the password',
      said
    );
  // Unticking Remember forgets it at once
  await u.tick('rememberPassword', false);
  const read = () =>
    existsSync(savedFile) ? readFileSync(savedFile, 'utf8') : '';
  await until(async () => !/"secret"/.test(read()), 5000);
  const saved = read();
  check(
    !/"secret"/.test(saved),
    'Remember unticked: the saved password is gone from disk',
    saved
  );

  // The Sign dialog: Custom server…
  console.log('== Sign dialog: a custom server');
  await u.bar();
  await u.startSign();
  await u.dragBox();
  await u.addIdFile(pfx);
  await u.page.select('#sas-tsa', 'custom');
  await sleep(200);
  const sas = await u.page.evaluate(() => {
    const v = (s) => {
      const e = document.querySelector(s);
      return !!e && e.getBoundingClientRect().width > 0;
    };
    return {
      url: v('#sas-tsa-url'),
      user: v('#sas-tsa-user'),
      pass: v('#sas-tsa-pass'),
    };
  });
  check(
    sas.url && sas.user && !sas.pass,
    'Custom server…: address and username; the password once a username is typed',
    JSON.stringify(sas)
  );
  await u.sasFill('#sas-tsa-url', HTTP_LOGIN);
  await u.sasFill('#sas-tsa-user', USER);
  await u.sasFill('#sas-tsa-pass', PASSWORD);
  let res = await u.sign();
  check(
    /unencrypted/.test(res?.message ?? ''),
    'a login over http:// not agreed to: refused before signing',
    res?.message ?? res?.saved
  );
  await u.page.click('#sas-tsa-http');
  await u.sasFill('#sas-tsa-url', LOGIN_URL);
  await u.sasFill('#sas-tsa-pass', WRONG);
  res = await u.sign();
  check(
    !res?.saved &&
      /didn’t accept the username or password/.test(res?.message ?? ''),
    'a wrong password: not signed, and says the server didn’t accept it',
    res?.message ?? res?.saved
  );
  await u.shot('sign-dialog-custom', '#sas-dialog');
  await u.sasFill('#sas-tsa-pass', PASSWORD);
  let n2 = since();
  res = await u.sign();
  check(
    !!res?.saved,
    'the right password: signed with a timestamp from the company server, and saved',
    res?.saved ?? res?.message
  );
  check(
    logged(() =>
      askedSince(n2).some(
        (a) => a.path === '/tsr' && a.auth === basic(USER, PASSWORD)
      )
    ),
    'the server got the login',
    JSON.stringify(askedSince(n2).map((a) => [a.path, !!a.auth]))
  );
  const stored = await u.page.evaluate(
    () => localStorage.getItem('paperwing:signTimestampCustom') ?? ''
  );
  check(
    stored.includes(USER) && !SECRETS.some((s) => stored.includes(s)),
    'the dialog keeps the address and username for next time, not the password',
    stored
  );
  await sleep(1500);
  // The tab now shows the signed document: Validate checks it, not what
  // the timestamp before it left
  const inTab = await u.validate((r) =>
    r.some((c) => /^Signature/.test(c.title))
  );
  check(
    !!inTab?.some(
      (c) =>
        /^Signature/.test(c.title) &&
        TSA_NAME.test(c.explanation) &&
        /Timestamped by/.test(c.explanation)
    ),
    'in the tab: Validate signatures checks the signed document (timestamped by the company server)',
    inTab?.map((c) => `${c.title}: ${c.status}`).join(' | ')
  );
  const leaks = await u.leaks();
  check(
    leaks.length === 0,
    'the password is in no page, no storage and no log',
    leaks.join('; ')
  );
} finally {
  await u.app.close();
}

console.log('== The signed document, opened again');
u = await open([join(OUT, 'Contract (signed).pdf')], profile);
try {
  await u.ready();
  const cards = await u.validate((r) =>
    r.some((c) => /^Signature/.test(c.title))
  );
  check(
    !!cards?.some(
      (c) =>
        /^Signature/.test(c.title) &&
        TSA_NAME.test(c.explanation) &&
        /Timestamped by/.test(c.explanation)
    ),
    'Validate signatures: the signature is timestamped by the company server',
    cards?.map((c) => `${c.title}: ${c.status} — ${c.explanation}`).join(' | ')
  );
} finally {
  await u.app.close();
  tsa.close();
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
