/**
 * Report a problem, end to end, against a local stand-in for the relay
 * (PAPERWING_REPORT_URL, development builds only):
 *  - Help ▸ Report a problem…, a category, the form
 *  - a screenshot (the window steps aside, Capture), marked up with a box
 *    that's burned into the picture
 *  - a screen recording from the page's own frames (no OS permission), with
 *    the pointer and clicks; the Stop window stops it; MP4 or WebM with a
 *    poster
 *  - check and send: what the relay receives (the form, the files, the
 *    details, credit; never a document or its name), upload progress, the
 *    issue number, My reports and its "Fixed in" status
 *  - offline: the report waits in the outbox and goes once the relay is
 *    back; the daily limit and the kill switch say so, with GitHub instead
 *  - after a crash, the next start offers to report it
 *   node bench/check-report.mjs
 */
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const version = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version;

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const sample = fileURLToPath(
  new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
);

/* The stand-in relay ------------------------------------------------------ */

const relay = { mode: 'ok', reports: [], statusAsked: [], searched: [] };
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url, 'http://x');
  const json = (status, data, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === '/v1/reports' && req.method === 'POST') {
    if (relay.mode === 'down') return req.socket.destroy();
    if (relay.mode === 'limit')
      return json(
        429,
        { error: 'Too many reports today.' },
        { 'Retry-After': '36000' }
      );
    if (relay.mode === 'paused')
      return json(503, { paused: true, error: 'Reporting is paused for now.' });
    const form = await new Response(body, {
      headers: { 'Content-Type': req.headers['content-type'] },
    }).formData();
    const files = {};
    for (const [k, v] of form.entries())
      if (typeof v !== 'string') files[k] = Buffer.from(await v.arrayBuffer());
    relay.reports.push({
      report: JSON.parse(form.get('report')),
      files,
      userAgent: req.headers['user-agent'],
      size: body.length,
    });
    return json(201, {
      issue: 321,
      url: 'https://github.com/rohanvijaykumar/paperwing/issues/321',
      reportId: 'r-bench2',
    });
  }
  if (url.pathname === '/v1/status') {
    relay.statusAsked.push(url.searchParams.get('issues'));
    return json(200, {
      issues: {
        321: {
          state: 'closed',
          reason: 'completed',
          milestone: version,
          url: 'https://github.com/x/321',
          closedAt: null,
        },
      },
    });
  }
  if (url.pathname === '/v1/search') {
    relay.searched.push(url.searchParams.get('q'));
    return json(200, { issues: [] });
  }
  json(404, { error: 'Not found' });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const relayUrl = `http://127.0.0.1:${server.address().port}`;

/* Helpers ------------------------------------------------------------------- */

let app = await launch({
  args: [sample],
  env: { PAPERWING_REPORT_URL: relayUrl },
});
let { page } = app;
page.on('dialog', (d) => d.dismiss().catch(() => {}));
await page.waitForFunction(
  () => document.querySelector('#view-doc.is-active'),
  { timeout: 30000 }
);
await sleep(1500);

/** Clicks the button whose text is `text` (inside `scope`) */
async function press(text, scope = 'body', timeout = 10000) {
  await page.waitForFunction(
    (t, s) =>
      [...document.querySelectorAll(`${s} button`)].some(
        (b) => b.textContent.trim() === t && !b.disabled && b.offsetParent
      ),
    { timeout },
    text,
    scope
  );
  await page.evaluate(
    (t, s) =>
      [...document.querySelectorAll(`${s} button`)]
        .find(
          (b) => b.textContent.trim() === t && !b.disabled && b.offsetParent
        )
        .click(),
    text,
    scope
  );
}
const title = () =>
  page.$eval('#rp-title', (e) => e.textContent).catch(() => null);
const waitTitle = (t, timeout = 15000) =>
  page.waitForFunction(
    (x) => document.querySelector('#rp-title')?.textContent === x,
    { timeout },
    t
  );
async function helpItem(label) {
  await page.click('#help-btn');
  await page.waitForFunction(
    (l) =>
      [...document.querySelectorAll('#popover-layer .menu-item')].some((b) =>
        b.textContent.includes(l)
      ),
    { timeout: 5000 },
    label
  );
  await page.evaluate(
    (l) =>
      [...document.querySelectorAll('#popover-layer .menu-item')]
        .find((b) => b.textContent.includes(l))
        .click(),
    label
  );
}
async function typeInto(selector, text) {
  await page.waitForSelector(selector, { visible: true });
  await page.click(selector);
  await page.keyboard.type(text, { delay: 2 });
}

/* 1. The form ---------------------------------------------------------------- */

await helpItem('Report a problem');
await waitTitle('Report a problem');
check(
  (await page.$$('.rp-tile')).length === 10,
  'step 1 shows the ten categories'
);
await page.evaluate(() =>
  [...document.querySelectorAll('.rp-tile')]
    .find((b) => b.textContent.includes("Something doesn't work"))
    .click()
);
await waitTitle('Tell us more');
await press('Next');
check(
  (await page.$eval('.rp-error', (e) => e.textContent)).length > 0,
  'Next with nothing typed names what is missing',
  await page.$eval('.rp-error', (e) => e.textContent)
);
await typeInto('#rp-summary', 'Bench: the Compress tool turns photos black');
await typeInto('#rp-f-happened', 'The photos in the PDF came out black.');

/* 2. A screenshot, marked up ------------------------------------------------- */

await press('Take a screenshot');
await page.waitForSelector('.rp-capture-bar', { visible: true });
check(
  !(await page.$('.dlg-report')),
  'the window steps aside for the screenshot bar'
);
await press('Capture', '.rp-capture-bar');
await page.waitForSelector('.rp-markup-canvas', {
  visible: true,
  timeout: 15000,
});
const shot = await page.$eval('.rp-markup-canvas', (c) => ({
  w: c.width,
  h: c.height,
  dpr: devicePixelRatio,
  iw: innerWidth,
}));
check(
  Math.abs(shot.w - shot.iw * shot.dpr) <= 2,
  'the screenshot is the whole window, at full resolution',
  `${shot.w}×${shot.h}`
);
const box = await (await page.$('.rp-markup-canvas')).boundingBox();
await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4, {
  steps: 6,
});
await page.mouse.up();
await press('Done', '.rp-markup');
await page.waitForSelector('.rp-thumb-img img', { visible: true });
const covered = await page.$eval('.rp-thumb-img img', async (img) => {
  const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  const [r, gg, b] = g.getImageData(
    Math.round(bmp.width * 0.3),
    Math.round(bmp.height * 0.3),
    1,
    1
  ).data;
  return { r, g: gg, b };
});
check(
  covered.r + covered.g + covered.b === 0,
  'the box is burned into the picture',
  JSON.stringify(covered)
);

/* 3. A screen recording -------------------------------------------------------- */

await page.evaluate(() => {
  window.__frames = [];
  window.paperwing.report.onFrame((f) =>
    window.__frames.push({
      t: f.t,
      pic: !!f.jpeg,
      cursor: !!f.cursor,
      clicks: f.clicks.length,
    })
  );
});
await press('Record the screen');
const pillTarget = await app.browser.waitForTarget(
  (t) => t.url().startsWith('data:text/html'),
  { timeout: 10000 }
);
check(!!pillTarget, 'a separate Stop window appears while recording');
await page.mouse.move(300, 300);
for (let i = 0; i < 12; i++) {
  await page.mouse.move(300 + i * 20, 300 + i * 8, { steps: 4 });
  await sleep(200);
}
await page.mouse.click(520, 400);
await sleep(800);
const pill = await pillTarget.page();
await pill.click('#stop');
await page.waitForSelector('.rp-thumb-video video', {
  visible: true,
  timeout: 20000,
});
const frames = await page.evaluate(() => window.__frames);
const span = (frames.at(-1).t - frames[0].t) / 1000;
const rate = frames.length / span;
console.log(
  `     recording: ${frames.length} frames in ${span.toFixed(1)} s (${rate.toFixed(1)}/s), ${frames.filter((f) => f.pic).length} new pictures, pointer in ${frames.filter((f) => f.cursor).length}, clicks ${frames.reduce((n, f) => n + f.clicks, 0)}`
);
check(rate > 9, 'frames arrive about 12 times a second', rate.toFixed(1));
check(
  frames.some((f) => f.pic),
  'the page’s pictures arrive'
);
check(
  frames.reduce((n, f) => n + f.clicks, 0) >= 1,
  'clicks are seen (for the click rings)'
);
const video = await page.$eval('.rp-thumb-video video', async (v) => {
  const blob = await (await fetch(v.src)).blob();
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  return { size: blob.size, type: blob.type, head: [...head] };
});
const isMp4 = String.fromCharCode(...video.head.slice(4, 8)) === 'ftyp';
const isWebm = video.head[0] === 0x1a && video.head[1] === 0x45;
check(
  isMp4 || isWebm,
  `the recording is a real ${isMp4 ? 'MP4' : 'WebM'}`,
  `${video.type}, ${video.size} bytes`
);

/* 4. Check and send -------------------------------------------------------------- */

await press('Next');
await waitTitle('Check and send');
const previewText = await page.$eval('.rp-preview', (e) => e.textContent);
check(
  previewText.includes('[Bug] Bench: the Compress tool'),
  'the preview shows the issue title'
);
check(
  previewText.includes('Reported anonymously'),
  'reports are anonymous unless credit is given'
);
await page.evaluate(() => (document.querySelector('.rp-credit').open = true));
await typeInto('#rp-c-name', 'Bench Tester');
await typeInto('#rp-c-email', 'bench@example.com');
check(
  (await page.$eval('.rp-preview', (e) => e.textContent)).includes(
    'Reported by Bench Tester'
  ),
  'the preview shows the credit'
);
await press('Send');
await page.waitForFunction(
  () => document.querySelector('.rp-result')?.textContent.includes('#321'),
  { timeout: 30000 }
);
check(true, 'the window says which issue it became');
// (large enough to read at a glance)
const sizes = await page.evaluate(() => {
  const [head, issue] = document.querySelectorAll('.rp-result p');
  const px = (e) => parseFloat(getComputedStyle(e).fontSize);
  return { head: px(head.querySelector('b')), issue: px(issue) };
});
check(
  sizes.head >= 18 && sizes.issue >= 15,
  '"Sent. Thank you!" and the issue number: large',
  JSON.stringify(sizes)
);
if (process.env.REPORT_SHOT)
  await page.screenshot({ path: join(process.env.REPORT_SHOT, 'sent.png') });
const sent = relay.reports[0];
check(!!sent, 'the relay got the report');
if (sent) {
  const r = sent.report;
  check(
    r.category === 'broken' && r.summary.startsWith('Bench:'),
    'the form arrives',
    `${r.category}: ${r.summary}`
  );
  check(
    r.fields.happened === 'The photos in the PDF came out black.',
    '"What happened?" arrives'
  );
  check(
    r.images === 1 &&
      !!sent.files['image-1'] &&
      sent.files['image-1'][1] === 0x50,
    'the screenshot arrives as a PNG'
  );
  check(
    !!sent.files.video && r.video?.seconds >= 2,
    'the recording arrives with its length',
    `${r.video?.seconds} s`
  );
  check(
    !!sent.files.poster && sent.files.poster[0] === 0xff,
    'its poster arrives as a JPEG'
  );
  // A play button on it (dark ring around a white arrow), so the issue
  // doesn't show it as one more screenshot
  if (process.env.REPORT_SHOT)
    writeFileSync(
      join(process.env.REPORT_SHOT, 'poster.jpg'),
      Buffer.from(sent.files.poster)
    );
  const mark = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes]));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const r = Math.max(28, (Math.max(bmp.width, bmp.height) / 100) * 7);
    const lum = (x, y) => {
      const [R, G, B] = g.getImageData(Math.round(x), Math.round(y), 1, 1).data;
      return 0.299 * R + 0.587 * G + 0.114 * B;
    };
    const cx = bmp.width / 2;
    const cy = bmp.height / 2;
    return { arrow: lum(cx + r * 0.05, cy), ring: lum(cx - r * 0.65, cy) };
  }, Buffer.from(sent.files.poster).toString('base64'));
  check(
    mark.arrow > 200 && mark.ring < 120,
    'the poster shows a play button',
    JSON.stringify(mark)
  );
  check(
    r.details.version === version,
    'the version is filled in',
    r.details.version
  );
  check(
    /Windows|macOS|Linux|Ubuntu|Debian|Fedora/.test(r.details.system ?? ''),
    'the system is filled in',
    r.details.system
  );
  check(
    r.details.open === '1 document open',
    'what was open: a count, no names',
    r.details.open
  );
  check(
    r.credit.name === 'Bench Tester' && r.credit.email === 'bench@example.com',
    'credit arrives (the email for the relay to email privately)'
  );
  const whole = JSON.stringify(r);
  check(
    !/sample|\.pdf|[A-Z]:\\\\|\/Users\//i.test(whole),
    'no document name or path in the report'
  );
  check(
    Object.keys(sent.files).every((k) => /^(image-\d|video|poster)$/.test(k)),
    'only pictures are sent, never a document',
    Object.keys(sent.files).join(', ')
  );
  check(
    sent.userAgent === `Paperwing/${version}`,
    'sent by the app',
    sent.userAgent
  );
}

/* 5. My reports ---------------------------------------------------------------------- */

await press('Done');
await helpItem('My reports');
await waitTitle('My reports');
await page.waitForFunction(
  () => document.querySelector('.rp-status')?.textContent.startsWith('Fixed'),
  { timeout: 15000 }
);
check(
  (await page.$eval('.rp-status', (e) => e.textContent)) ===
    `Fixed in ${version}`,
  'My reports shows the issue’s status',
  await page.$eval('.rp-status', (e) => e.textContent)
);
check(relay.statusAsked.includes('321'), 'the status comes from the relay');
await page.keyboard.press('Escape');
check(!(await page.$('.dlg-report')), 'Escape closes the window');

/* 6. Offline, the limit, the kill switch -------------------------------------------- */

async function writeFeature(summary) {
  await helpItem('Suggest a feature');
  await waitTitle('Tell us more');
  await typeInto('#rp-summary', summary);
  await typeInto('#rp-f-problem', 'Numbering the pages of a long PDF.');
  await press('Next');
  await waitTitle('Check and send');
  await press('Send');
}

relay.mode = 'down';
await writeFeature('Bench: add page numbers when offline');
await waitTitle('Saved to send later', 30000);
check(true, 'offline: the report is saved to send later');
const outbox = join(app.userData, 'report-outbox');
check(
  existsSync(outbox) && readdirSync(outbox).length === 1,
  'it waits in the outbox'
);
await press('Done');
relay.mode = 'ok';
const flushed = await page.evaluate(() => window.paperwing.report.sendOutbox());
check(
  flushed.sent === 1 && relay.reports.at(-1)?.report.category === 'feature',
  'once the relay is back, it goes'
);
check(readdirSync(outbox).length === 0, 'and leaves the outbox');
await page
  .waitForFunction(
    () =>
      [...document.querySelectorAll('.toast')].some((t) =>
        t.textContent.includes('Your report was sent')
      ),
    { timeout: 5000 }
  )
  .then(() => check(true, 'a toast says it was sent'))
  .catch(() => check(false, 'a toast says it was sent'));

relay.mode = 'limit';
await writeFeature('Bench: one report too many today');
await waitTitle('Not sent');
check(
  (await page.$eval('.rp-result', (e) => e.textContent)).includes(
    'most reports'
  ),
  'the daily limit says so, and offers GitHub instead'
);
check(
  await page.evaluate(() =>
    [...document.querySelectorAll('.dlg-report button')].some((b) =>
      b.textContent.includes('Report on GitHub instead')
    )
  ),
  '"Report on GitHub instead" is offered'
);
relay.mode = 'paused';
await press('Back');
await waitTitle('Check and send');
await press('Send');
await waitTitle('Not sent');
check(
  (await page.$eval('.rp-result', (e) => e.textContent)).includes('paused'),
  'the kill switch says reporting is paused'
);
await page.keyboard.press('Escape');

/* 7. After a crash ------------------------------------------------------------------- */

const profile = app.userData;
await app.close({ keepProfile: true });
writeFileSync(
  join(profile, 'last-crash.json'),
  JSON.stringify({ reason: 'crashed', exitCode: 1, at: Date.now(), version })
);
app = await launch({ profile, env: { PAPERWING_REPORT_URL: relayUrl } });
page = app.page;
await page
  .waitForFunction(
    () =>
      [...document.querySelectorAll('.toast')].some((t) =>
        t.textContent.includes('closed unexpectedly')
      ),
    { timeout: 15000 }
  )
  .then(() => check(true, 'the next start offers to report the crash'))
  .catch(() => check(false, 'the next start offers to report the crash'));
await press('Report', '.toast').catch(() => {});
await page
  .waitForFunction(
    () => document.querySelector('.rp-chip')?.textContent === 'Crash or freeze',
    { timeout: 15000 }
  )
  .then(
    () => check(true, '"Report" opens the crash form'),
    async () =>
      check(false, '"Report" opens the crash form', String(await title()))
  );
check(
  !existsSync(join(profile, 'last-crash.json')),
  'the crash is asked about once'
);

await app.close();
rmSync(profile, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
