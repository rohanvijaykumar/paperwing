/**
 * My reports shows the maintainer's replies, end to end, against a local
 * stand-in for the relay (PAPERWING_REPORT_URL, development builds only):
 *  - the app asks /v1/status with replies=1 at start (online check on)
 *  - no replies, one, several (oldest first, with dates), earlier ones on
 *    GitHub ("are" when counted, "may be" when not read), one cut short,
 *    "Same problem" reports (only replies after their comment: by its id,
 *    or when GitHub posted it)
 *  - hostile markup in a reply is shown as text, never run or drawn
 *  - "The maintainer replied…" once, counting issues (two reports on one
 *    issue are one), View opens My reports at the replies (and marks them
 *    seen); not again after a restart; again for a new one
 *  - "New reply" on a report until it's opened (by keyboard too); an
 *    edited reply is updated, marked "edited", and isn't new again
 *  - the relay down, failing or older: the replies known stay; an issue
 *    deleted from GitHub: "No longer on GitHub", replies as they were
 *  - Help has a dot, and My reports in its menu a count, until the replies
 *    are read (or their report is removed); kept over a restart, offline too
 *  - asked again about every three hours (the clock is moved), half an hour
 *    after a failure, not during a presentation; after a crash as well
 *  - the online check off: no request at all, and My reports says why
 *  - the reporter replies (Reply, "Add details" before any reply): sent
 *    with the report's token, shown as "You" in the conversation; a draft
 *    survives a redraw; offline and a closed issue keep the words and say
 *    so; Ctrl+Enter sends; too long can't be sent; reports without a token
 *    (sent before 2.2) have no Reply
 *  - the window's buttons stay in view while a long list scrolls
 *  - dark theme, a 360×280 window: the replies fit
 *   node bench/check-report-replies.mjs
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

/** The key of the app's shortcuts */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};
const sample = fileURLToPath(
  new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
);
const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
const REPO = 'https://github.com/rohanvijaykumar/paperwing/issues';

/* The stand-in relay ------------------------------------------------------ */

/** A reply as the relay sends it */
const reply = (id, text, createdAt, more = {}) => ({
  id,
  author: 'rohanvijaykumar',
  createdAt,
  updatedAt: createdAt,
  text,
  url: `${REPO}/1#issuecomment-${id}`,
  ...more,
});
const HOSTILE =
  '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>\n' +
  '**not bold** <b>not bold</b> \u202eevil\n' +
  '<a href="javascript:window.__pwned=3">a link</a> &lt;i&gt;';

const relay = {
  /** ok | down (connection dropped) | error (502) | old (no replies) */
  mode: 'ok',
  asked: [],
  /** The reporter's replies posted, and how /v1/replies answers:
   *  ok | down | closed */
  replied: [],
  replyMode: 'ok',
  /** Issues deleted from GitHub */
  gone: [],
  issues: {
    101: { replies: [] },
    105: { replies: [] },
    102: {
      replies: [
        reply(201, 'Thanks! Can you send the file?', '2026-12-06T09:00:00Z'),
      ],
    },
    // (out of order: the app puts them oldest first)
    103: {
      replies: [
        reply(303, 'Fixed in 2.2.1.', '2026-12-08T10:00:00Z'),
        reply(301, HOSTILE, '2026-12-06T10:00:00Z'),
        reply(302, 'A long answer, cut short…', '2026-12-07T10:00:00Z', {
          truncated: true,
        }),
      ],
      olderReplies: 2,
    },
    // A "Same problem" report: the first reply was before it was added
    104: {
      replies: [
        reply(401, 'To the first reporter', '2026-12-01T10:00:00Z'),
        reply(402, 'To everyone who has this', '2026-12-06T10:00:00Z'),
      ],
    },
  },
};
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/v1/replies' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (relay.replyMode === 'down') return req.socket.destroy();
      if (relay.replyMode === 'closed') {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            error:
              'This issue was closed more than 30 days ago. If the problem is back, report it again.',
            closed: true,
          })
        );
      }
      const input = JSON.parse(body);
      relay.replied.push(input);
      const id = 9000 + relay.replied.length;
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id,
          url: `${REPO}/${input.issue}#issuecomment-${id}`,
          createdAt: new Date().toISOString(),
        })
      );
    });
    return;
  }
  if (url.pathname !== '/v1/status') {
    res.writeHead(404).end();
    return;
  }
  relay.asked.push(url.search);
  if (relay.mode === 'down') return req.socket.destroy();
  if (relay.mode === 'error') {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    return res.end('{}');
  }
  const issues = new Map();
  const gone = [];
  const withReplies =
    relay.mode !== 'old' && url.searchParams.get('replies') === '1';
  for (const n of (url.searchParams.get('issues') ?? '').split(',')) {
    const i = Object.hasOwn(relay.issues, n) ? relay.issues[n] : undefined;
    if (relay.gone.includes(Number(n))) gone.push(Number(n));
    if (!i || relay.gone.includes(Number(n))) continue;
    issues.set(n, {
      state: 'open',
      reason: null,
      milestone: null,
      url: `${REPO}/${n}`,
      closedAt: null,
      ...(withReplies ? i : {}),
    });
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      issues: Object.fromEntries(issues),
      ...(withReplies && gone.length ? { gone } : {}),
    })
  );
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const relayUrl = `http://127.0.0.1:${server.address().port}`;

/* The reports list, as if sent earlier --------------------------------------- */

const profile = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-replies-')
);
const historyFile = join(profile, 'reports.json');
const TOKEN2 = 'T2'.repeat(16);
const TOKEN6 = 'T6'.repeat(16);
const sent = (issue, reportId, summary, more = {}) => ({
  issue,
  url: `${REPO}/${issue}`,
  reportId,
  comment: false,
  summary,
  category: 'broken',
  sentAt: Date.parse('2026-12-05T12:00:00Z'),
  ...more,
});
writeFileSync(
  historyFile,
  JSON.stringify([
    // "Same problem" reports: one knows when GitHub posted its comment,
    // one has the comment's id in its link (a second report on #102)
    sent(104, 'r-bench4', 'Bench: same problem as #104', {
      comment: true,
      commentedAt: '2026-12-05T12:00:00.000Z',
    }),
    sent(102, 'r-bench5', 'Bench: me too on #102', {
      comment: true,
      url: `${REPO}/102#issuecomment-150`,
    }),
    // (sent from 2.2: replyable; the others were sent before)
    sent(105, 'r-bench6', 'Bench: replyable, no replies yet', {
      replyToken: TOKEN6,
    }),
    sent(103, 'r-bench3', 'Bench: several replies'),
    sent(102, 'r-bench2', 'Bench: one reply', { replyToken: TOKEN2 }),
    sent(101, 'r-bench1', 'Bench: no replies yet'),
  ])
);
const kept = () => JSON.parse(readFileSync(historyFile, 'utf8'));
const keptReport = (id) => kept().find((r) => r.reportId === id);

/* Helpers ------------------------------------------------------------------- */

let app;
let page;
async function start(windowSize) {
  if (windowSize)
    writeFileSync(
      join(profile, 'window-state.json'),
      JSON.stringify({
        bounds: { x: 40, y: 40, ...windowSize },
        maximized: false,
      })
    );
  app = await launch({
    args: [sample],
    profile,
    env: { PAPERWING_REPORT_URL: relayUrl },
  });
  page = app.page;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  page.on('pageerror', (e) => console.log(`     page error: ${e.message}`));
  await page.waitForFunction(
    () => document.querySelector('#view-doc.is-active'),
    { timeout: 30000 }
  );
}
async function restart(windowSize) {
  await app.close({ keepProfile: true });
  await start(windowSize);
}

/** Waits for the start-up status check (4 s after start) to have asked */
async function startupAsked(before) {
  const until = Date.now() + 20000;
  while (relay.asked.length <= before && Date.now() < until) await sleep(200);
  // (the reply notice comes right after the answer)
  await sleep(1500);
  return relay.asked.length > before;
}
const toastText = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.toast')]
      .map((t) => t.textContent)
      .filter((t) => t.includes('replied'))
  );

/** Help's dot, what the button is called, and the count in its menu */
async function helpNews() {
  await page.click('#help-btn');
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('#popover-layer .menu-item')].some((b) =>
        b.textContent.includes('My reports')
      ),
    { timeout: 5000 }
  );
  const news = await page.evaluate(() => {
    const help = document.querySelector('#help-btn');
    const dot = getComputedStyle(help, '::before');
    const item = [...document.querySelectorAll('.menu-item')].find((b) =>
      b.textContent.includes('My reports')
    );
    const badge = item.querySelector('.mi-badge');
    const box = badge?.getBoundingClientRect();
    return {
      dot: dot.content !== 'none' && dot.width === '8px',
      // (the reply's dot has the badge's colour; an update's is another)
      same:
        !badge ||
        dot.backgroundColor === getComputedStyle(badge).backgroundColor,
      update: getComputedStyle(help, '::after').content !== 'none',
      label: help.getAttribute('aria-label'),
      tip: help.getAttribute('data-tip') ?? help.getAttribute('title'),
      badge: badge?.textContent ?? '',
      fits: !box || (box.left >= 0 && box.right <= innerWidth),
    };
  });
  await page.keyboard.press('Escape');
  await sleep(200);
  return news;
}
const noNews = (n) => !n.dot && n.badge === '' && n.label === 'Help';
/** Moves the page's clock on, and lets the app look at it */
const later = (minutes) =>
  page.evaluate(async (m) => {
    const real = (window.__realNow ??= Date.now.bind(Date));
    const skew = (window.__skew = (window.__skew ?? 0) + m * 60000);
    Date.now = () => real() + skew;
    await window.__acro.tickReplies();
  }, minutes);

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
const waitTitle = (t, timeout = 15000) =>
  page.waitForFunction(
    (x) => document.querySelector('#rp-title')?.textContent === x,
    { timeout },
    t
  );
async function openMyReports() {
  await page.click('#help-btn');
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('#popover-layer .menu-item')].some((b) =>
        b.textContent.includes('My reports')
      ),
    { timeout: 5000 }
  );
  const before = relay.asked.length;
  await page.evaluate(() =>
    [...document.querySelectorAll('#popover-layer .menu-item')]
      .find((b) => b.textContent.includes('My reports'))
      .click()
  );
  await waitTitle('My reports');
  return before;
}
/** Waits for My reports' status check to finish (the cells leave
 *  "Checking…") */
const checked = () =>
  page.waitForFunction(
    () =>
      document.querySelectorAll('.rp-status').length &&
      [...document.querySelectorAll('.rp-status')].every(
        (c) => c.textContent !== 'Checking…'
      ),
    { timeout: 15000 }
  );
/** What My reports shows for a report */
const shown = (reportId) =>
  page.evaluate((id) => {
    const item = document.querySelector(`.rp-item[data-report="${id}"]`);
    if (!item) return null;
    const d = item.querySelector('.rp-replies');
    return {
      status: item.querySelector('.rp-status')?.textContent ?? '',
      hasReplies: !!d,
      open: !!d?.open,
      summary: d?.querySelector('summary')?.textContent ?? '',
      badge: d?.querySelector('summary .rp-new')?.textContent ?? '',
      replies: [...(d?.querySelectorAll('.rp-reply') ?? [])].map((li) => ({
        id: Number(li.dataset.reply),
        head: li.querySelector('.rp-reply-head').textContent,
        text: li.querySelector('.rp-reply-text').textContent,
        isNew: li.hasAttribute('data-new'),
        more: !!li.querySelector('.rp-link-btn'),
      })),
      older:
        d?.querySelector('.rp-reply-more:not(.rp-gone)')?.textContent ?? '',
    };
  }, reportId);
const close = async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.dlg-report'), {
    timeout: 5000,
  });
};

/* 1. First start: the replies are read, and told about once ------------------- */

await start({ width: 1280, height: 860 });
check(await startupAsked(0), 'at start, the app asks the relay');
check(
  relay.asked[0]?.includes('replies=1'),
  'with replies=1 (older apps leave it out)',
  relay.asked[0]
);
let notices = await toastText();
check(
  notices.length === 1 &&
    notices[0].startsWith('The maintainer replied to 3 of your reports.'),
  '"The maintainer replied to 3 of your reports." (4 reports, 3 issues; not the one without replies)',
  JSON.stringify(notices)
);
check(
  ['r-bench2', 'r-bench3', 'r-bench4', 'r-bench5'].every(
    (id) => keptReport(id).notified?.length
  ) && !keptReport('r-bench1').notified?.length,
  'the replies are kept in the reports list, marked as told about',
  JSON.stringify(kept().map((r) => [r.reportId, r.notified ?? []]))
);
check(
  keptReport('r-bench4')
    .replies?.map((x) => x.id)
    .join() === '402',
  'a "Same problem" report keeps only replies after its comment (when GitHub posted it)'
);
check(
  keptReport('r-bench5')
    .replies?.map((x) => x.id)
    .join() === '201',
  '…or after its comment by the comment’s id'
);

let news = await helpNews();
check(
  news.dot &&
    news.badge === '5 new' &&
    news.label === 'Help · 5 new replies' &&
    news.tip === news.label,
  'Help has a dot, My reports says "5 new" (a reply on two reports is one)',
  JSON.stringify(news)
);
check(
  news.same && !news.update,
  "the dot has the count's colour, and there's none for an update",
  JSON.stringify(news)
);
if (process.env.REPLIES_SHOT) {
  await page.click('#help-btn');
  await sleep(300);
  await page.screenshot({
    path: join(process.env.REPLIES_SHOT, 'replies-help.png'),
  });
  await page.keyboard.press('Escape');
}

await press('View', '.toast');
await waitTitle('My reports');
await checked();
const one = await shown('r-bench2');
const several = await shown('r-bench3');
const same = await shown('r-bench4');
const none = await shown('r-bench1');
check(
  one?.open && several?.open && same?.open && !none?.hasReplies,
  'View opens My reports with the replied-to reports open',
  JSON.stringify({ one: one?.open, several: several?.open, same: same?.open })
);
if (process.env.REPLIES_SHOT)
  await page.screenshot({
    path: join(process.env.REPLIES_SHOT, 'replies-view.png'),
  });
check(
  none?.hasReplies === false && none.status === 'Open',
  'no replies: just the status'
);
check(
  one?.summary.startsWith('1 reply from the maintainer') &&
    one.replies[0]?.text === 'Thanks! Can you send the file?' &&
    one.replies[0].head.startsWith('rohanvijaykumar') &&
    /2026/.test(one.replies[0].head),
  'one reply: who, when and what',
  JSON.stringify(one?.replies)
);
check(
  several?.replies.map((r) => r.id).join() === '301,302,303' &&
    several.summary.startsWith('3 replies'),
  'several: oldest first, newest last',
  several?.replies.map((r) => r.id).join()
);
check(
  several?.replies[1]?.more && !several.replies[0].more,
  'a reply cut short offers "Read the rest on GitHub"'
);
check(
  several?.older.startsWith('Earlier replies are on GitHub.'),
  'earlier replies: "on GitHub"'
);
check(
  same?.replies.map((r) => r.id).join() === '402',
  '"Same problem": only the reply after it'
);
const hostile = await page.evaluate(() => {
  const li = document.querySelector('.rp-reply[data-reply="301"]');
  return {
    pwned: window.__pwned ?? null,
    elements: li
      ? [...li.querySelectorAll('.rp-reply-text *')].map((e) => e.tagName)
      : null,
    text: li?.querySelector('.rp-reply-text').textContent ?? '',
  };
});
check(
  hostile.pwned === null &&
    hostile.elements?.length === 0 &&
    hostile.text.startsWith('<img src=x onerror=') &&
    hostile.text.includes('<script>') &&
    hostile.text.includes('**not bold** <b>not bold</b>') &&
    !hostile.text.includes('\u202e'),
  'hostile markup is shown as text: nothing runs, nothing drawn, no direction tricks',
  JSON.stringify(hostile)
);
check((await shown('r-bench3')).badge === '', 'opened: no "New reply" on it');
await sleep(500);
check(
  ['r-bench2', 'r-bench3', 'r-bench4'].every(
    (id) => keptReport(id).seen?.length === keptReport(id).replies.length
  ),
  'opened reports are marked seen in the reports list'
);
await close();
news = await helpNews();
check(noNews(news), 'all read: the dot and the count go', JSON.stringify(news));

/* 2. A reply comes in while the app is open: "New reply" until opened ---------- */

relay.issues[101].replies = [
  reply(101, 'Which version are you on?', '2026-12-09T08:00:00Z'),
];
// (the relay read only the newest comments of a long issue)
relay.issues[101].earlierOnGithub = true;
await openMyReports();
await checked();
await page.waitForFunction(
  () => document.querySelector('.rp-item[data-report="r-bench1"] .rp-replies'),
  { timeout: 10000 }
);
let fresh = await shown('r-bench1');
check(
  fresh?.hasReplies && !fresh.open && fresh.badge === 'New reply',
  'a new reply: "New reply" on its report, closed',
  JSON.stringify(fresh)
);
check(
  fresh?.older.startsWith('Earlier replies may be on GitHub.'),
  'comments not read: "Earlier replies may be on GitHub" (not "are")',
  fresh?.older
);
if (process.env.REPLIES_SHOT)
  await page.screenshot({
    path: join(process.env.REPLIES_SHOT, 'replies-new.png'),
  });
check(
  (await shown('r-bench3')).badge === '',
  'replies already seen: no marker'
);
await sleep(300);
check(
  keptReport('r-bench1').notified?.includes(101),
  'shown in My reports: no notice about it later'
);
// By keyboard: the summary takes focus, Enter opens it
await page.focus('.rp-item[data-report="r-bench1"] .rp-replies > summary');
await page.keyboard.press('Enter');
await sleep(400);
fresh = await shown('r-bench1');
check(
  fresh.open && fresh.badge === '' && fresh.replies[0]?.isNew,
  'opened with the keyboard: the marker goes, the reply still says "New" for now'
);
await sleep(300);
check(keptReport('r-bench1').seen?.includes(101), 'and it is marked seen');
await close();

/* 3. An edited reply ------------------------------------------------------------- */

relay.issues[102].replies = [
  reply(
    201,
    'Thanks! Fixed in 2.2.1, no file needed.',
    '2026-12-06T09:00:00Z',
    {
      updatedAt: '2026-12-09T09:00:00Z',
    }
  ),
];
await openMyReports();
await checked();
await page.waitForFunction(
  () =>
    document
      .querySelector('.rp-item[data-report="r-bench2"] .rp-reply-text')
      ?.textContent.includes('no file needed'),
  { timeout: 10000 }
);
const edited = await shown('r-bench2');
check(
  edited.replies[0].head.includes('edited') && edited.badge === '',
  'an edited reply: the new words, "edited", not new again',
  JSON.stringify(edited.replies[0])
);
await close();

/* 4. Restarts: told once, not again; a new reply, once ------------------------- */

let before = relay.asked.length;
await restart();
check(await startupAsked(before), 'after a restart, the app asks again');
check(
  (await toastText()).length === 0,
  'no notice again for replies already told about (or seen)'
);
relay.issues[102].replies.push(
  reply(202, 'Released: 2.2.1 is out.', '2026-12-09T12:00:00Z')
);
before = relay.asked.length;
await restart();
await startupAsked(before);
notices = await toastText();
check(
  notices.length === 1 &&
    notices[0].startsWith('The maintainer replied to your report.'),
  'a new reply on #102 (two of the reports): "The maintainer replied to your report.", once',
  JSON.stringify(notices)
);
before = relay.asked.length;
await restart();
await startupAsked(before);
check((await toastText()).length === 0, 'and not after the next restart');

/* 5. The relay down, failing, or older: the replies known stay --------------- */

for (const mode of ['down', 'error', 'old']) {
  relay.mode = mode;
  before = await openMyReports();
  await checked();
  await sleep(300);
  const s = await shown('r-bench3');
  check(
    relay.asked.length > before &&
      s.replies.map((r) => r.id).join() === '301,302,303',
    `relay ${mode === 'old' ? 'older (no replies)' : mode}: the replies known stay`,
    `${s.replies.length} replies, status "${s.status}"`
  );
  await close();
}
relay.mode = 'ok';
check(
  keptReport('r-bench3').replies?.length === 3,
  'and stay in the reports list'
);

// An issue deleted from GitHub: said so, its replies as they were, no links
relay.gone = [103];
await openMyReports();
await checked();
await page.waitForFunction(
  () => document.querySelector('.rp-item[data-report="r-bench3"] .rp-gone'),
  { timeout: 10000 }
);
let deleted = await shown('r-bench3');
check(
  deleted.status === 'No longer on GitHub' &&
    deleted.replies.length === 3 &&
    deleted.replies.every((r) => !r.more) &&
    deleted.older === '' &&
    (await page.$eval(
      '.rp-item[data-report="r-bench3"] .rp-gone',
      (e) => e.textContent
    )) ===
      'This issue is no longer on GitHub. These are the replies as they were.',
  'a deleted issue: "No longer on GitHub", its replies as they were, no links',
  JSON.stringify(deleted)
);
check(keptReport('r-bench3').gone === true, 'marked in the reports list');
await close();
relay.gone = [];
await openMyReports();
await checked();
await sleep(500);
deleted = await shown('r-bench3');
check(
  deleted.status === 'Open' &&
    !(await page.$('.rp-item[data-report="r-bench3"] .rp-gone')) &&
    !keptReport('r-bench3').gone,
  'back on GitHub (a 404 for a while): the mark goes',
  deleted.status
);
await close();

/* 5b. The reporter replies ----------------------------------------------------- */

const replyState = (id) =>
  page.evaluate((rid) => {
    const item = document.querySelector(`.rp-item[data-report="${rid}"]`);
    const input = item?.querySelector('.rp-reply-input');
    return {
      start: item?.querySelector('.rp-reply-start')?.textContent ?? null,
      input: input ? input.value : null,
      focused: !!input && document.activeElement === input,
      readOnly: !!input?.readOnly,
      send: item?.querySelector('.rp-reply-send')?.disabled ?? null,
      sendText: item?.querySelector('.rp-reply-send')?.textContent ?? null,
      error: item?.querySelector('.rp-reply-area .rp-error')?.textContent ?? '',
      count: item?.querySelector('.rp-reply-count')?.textContent ?? '',
      summary: item?.querySelector('.rp-replies > summary')?.textContent ?? '',
      mine: [...(item?.querySelectorAll('.rp-reply.rp-mine') ?? [])].map(
        (li) => ({
          head: li.querySelector('.rp-reply-head').textContent,
          text: li.querySelector('.rp-reply-text').textContent,
        })
      ),
      order: [...(item?.querySelectorAll('.rp-reply') ?? [])].map(
        (li) => li.dataset.reply ?? `mine-${li.dataset.mine}`
      ),
    };
  }, id);
const startReply = (id) =>
  page.evaluate((rid) => {
    const item = document.querySelector(`.rp-item[data-report="${rid}"]`);
    const d = item.querySelector('.rp-replies');
    if (d && !d.open) item.querySelector('.rp-replies > summary').click();
    item.querySelector('.rp-reply-start').click();
  }, id);
const pressSend = (id) =>
  page.click(`.rp-item[data-report="${id}"] .rp-reply-send`);

await openMyReports();
await checked();
let st = await replyState('r-bench4');
check(
  st.start === null,
  'a report sent before 2.2 (no token) has no Reply',
  JSON.stringify(st)
);
st = await replyState('r-bench6');
check(
  st.start === 'Add details' && st.summary === '',
  'no replies yet, but replyable: "Add details"',
  JSON.stringify(st)
);
await startReply('r-bench2');
st = await replyState('r-bench2');
check(
  st.input === '' && st.focused && st.send === true,
  'Reply opens a box, in focus; Send waits for words',
  JSON.stringify(st)
);
await page.type(
  '.rp-item[data-report="r-bench2"] .rp-reply-input',
  'It happens with every file.\nVersion 2.2.0.'
);
check((await replyState('r-bench2')).send === false, 'words typed: Send is on');
await pressSend('r-bench2');
await page.waitForFunction(
  () =>
    document.querySelector(
      '.rp-item[data-report="r-bench2"] .rp-reply.rp-mine'
    ),
  { timeout: 10000 }
);
st = await replyState('r-bench2');
check(
  relay.replied.length === 1 &&
    relay.replied[0].issue === 102 &&
    relay.replied[0].reportId === 'r-bench2' &&
    relay.replied[0].token === TOKEN2 &&
    relay.replied[0].text === 'It happens with every file.\nVersion 2.2.0.',
  'sent to the relay with the report’s token',
  JSON.stringify(relay.replied)
);
check(
  st.mine.length === 1 &&
    st.mine[0].head.startsWith('You') &&
    st.mine[0].text === 'It happens with every file.\nVersion 2.2.0.' &&
    st.order.at(-1) === 'mine-9001' &&
    st.summary.includes('2 replies from the maintainer · 1 from you') &&
    st.input === null &&
    st.start === 'Reply',
  'shown as "You", last in the conversation; the box closes',
  JSON.stringify(st)
);
check(
  keptReport('r-bench2').mine?.[0]?.id === 9001 &&
    keptReport('r-bench2').replyToken === TOKEN2,
  'kept with the report (the token stays in the main process)'
);
check(
  await page.evaluate(
    (t) => !document.documentElement.outerHTML.includes(t),
    TOKEN2
  ),
  'the page never sees a reply token'
);
// A draft survives My reports being closed and opened again
await startReply('r-bench6');
await page.type(
  '.rp-item[data-report="r-bench6"] .rp-reply-input',
  'Draft words'
);
await close();
await openMyReports();
await checked();
await sleep(500);
st = await replyState('r-bench6');
check(
  st.input === 'Draft words',
  'a reply being written is still there after closing and opening My reports',
  JSON.stringify(st)
);
// Offline: the words stay, and it says so
relay.replyMode = 'down';
await pressSend('r-bench6');
await page.waitForFunction(
  () =>
    document.querySelector(
      '.rp-item[data-report="r-bench6"] .rp-reply-area .rp-error'
    )?.textContent.length > 0,
  { timeout: 40000 }
);
st = await replyState('r-bench6');
check(
  st.error.includes('can’t be reached') &&
    st.input === 'Draft words' &&
    !st.readOnly &&
    st.send === false &&
    st.sendText === 'Send',
  'offline: "can’t be reached", the words stay, Send again',
  JSON.stringify(st)
);
// Closed for replies: says so, can't send
relay.replyMode = 'closed';
await pressSend('r-bench6');
await page.waitForFunction(
  () =>
    document
      .querySelector(
        '.rp-item[data-report="r-bench6"] .rp-reply-area .rp-error'
      )
      ?.textContent.includes('closed'),
  { timeout: 10000 }
);
st = await replyState('r-bench6');
check(
  st.error.startsWith('This issue was closed more than 30 days ago') &&
    st.send === true,
  'closed long ago: says so, Send off',
  JSON.stringify(st)
);
check(relay.replied.length === 1, 'nothing was posted for those');
// Cancel, then again: Ctrl+Enter sends
relay.replyMode = 'ok';
await page.evaluate(() =>
  [...document.querySelectorAll('.rp-item[data-report="r-bench6"] button')]
    .find((b) => b.textContent === 'Cancel')
    .click()
);
st = await replyState('r-bench6');
check(st.input === null && st.start === 'Add details', 'Cancel closes the box');
await startReply('r-bench6');
check((await replyState('r-bench6')).input === '', 'Cancel dropped the draft');
// Too long: Send off, the count says so
await page.evaluate(() => {
  const t = document.querySelector(
    '.rp-item[data-report="r-bench6"] .rp-reply-input'
  );
  t.value = 'x'.repeat(2001);
  t.dispatchEvent(new Event('input'));
});
st = await replyState('r-bench6');
check(
  st.send === true && st.count.startsWith('2,001 of 2,000'),
  'too long: Send off, "2,001 of 2,000 characters"',
  JSON.stringify(st)
);
await page.evaluate(() => {
  const t = document.querySelector(
    '.rp-item[data-report="r-bench6"] .rp-reply-input'
  );
  t.value = '';
  t.dispatchEvent(new Event('input'));
});
await page.type(
  '.rp-item[data-report="r-bench6"] .rp-reply-input',
  'Every file, every time.'
);
await page.keyboard.down('Control');
await page.keyboard.press('Enter');
await page.keyboard.up('Control');
await page.waitForFunction(
  () =>
    document.querySelector(
      '.rp-item[data-report="r-bench6"] .rp-reply.rp-mine'
    ),
  { timeout: 10000 }
);
st = await replyState('r-bench6');
check(
  relay.replied.length === 2 &&
    relay.replied[1].token === TOKEN6 &&
    st.summary.includes('1 reply from you') &&
    st.start === 'Reply',
  'Ctrl+Enter sends; "1 reply from you", and Reply for more',
  JSON.stringify(st)
);
// The window's buttons stay in view while the list scrolls
const actions = await page.evaluate(() => {
  const body = document.querySelector('.rp-body');
  body.scrollTop = 0;
  const dlg = document.querySelector('.dlg-report').getBoundingClientRect();
  const a = document
    .querySelector('.rp-body > .dlg-actions')
    .getBoundingClientRect();
  return {
    scrolls: body.scrollHeight > body.clientHeight,
    inView: a.bottom <= dlg.bottom + 1 && a.top >= dlg.top,
  };
});
check(
  actions.inView,
  'the window’s buttons are in view (sticky while the list scrolls)',
  JSON.stringify(actions)
);
await close();

/* 5c. Asked again while the app is open; the dot until read --------------------- */

await sleep(300);
news = await helpNews();
check(
  news.dot && news.badge === '1 new' && news.label === 'Help · 1 new reply',
  'one reply not opened yet (the last restart): the dot is there',
  JSON.stringify(news)
);
const before5c = relay.asked.length;
relay.issues[101].replies.push(
  reply(102, 'Try 2.2.1, please.', '2026-12-10T08:00:00Z')
);
await later(170);
check(
  relay.asked.length === before5c,
  'under three hours after the last look: nothing is asked'
);
// (a presentation, without the window going full screen)
await page.evaluate(() => {
  document.documentElement.requestFullscreen = () => Promise.resolve();
});
await page.keyboard.down(MOD);
await page.keyboard.press('KeyL');
await page.keyboard.up(MOD);
await page.waitForFunction(
  () => document.body.classList.contains('is-reading'),
  { timeout: 10000 }
);
await sleep(1000);
await later(20);
check(
  relay.asked.length === before5c && (await toastText()).length === 0,
  'three hours, but a presentation is on: not now'
);
await page.keyboard.press('Escape');
await page.waitForFunction(
  () => !document.body.classList.contains('is-reading'),
  { timeout: 10000 }
);
relay.mode = 'down';
await later(10);
check(relay.asked.length > before5c, 'after it: asked (the relay is down)');
let failed5c = relay.asked.length;
relay.mode = 'ok';
await later(20);
check(relay.asked.length === failed5c, 'a failure: not again at once');
await later(10);
await sleep(500);
notices = await toastText();
check(
  relay.asked.length === failed5c + 1 &&
    notices.length === 1 &&
    notices[0].startsWith('The maintainer replied to your report.'),
  'half an hour later it is: the new reply is told about, with no restart',
  JSON.stringify(notices)
);
news = await helpNews();
check(
  news.dot && news.badge === '2 new',
  'and counted on Help',
  JSON.stringify(news)
);
await openMyReports();
await checked();
check(
  (await shown('r-bench1')).badge === 'New reply',
  'My reports shows which one'
);
await page.click('.rp-item[data-report="r-bench1"] .rp-replies > summary');
await sleep(500);
await close();
news = await helpNews();
check(news.badge === '1 new', 'opened: one fewer', JSON.stringify(news));
// After a crash the app still asks, and offers to report the crash
relay.issues[101].replies.push(
  reply(103, 'Did that help?', '2026-12-11T08:00:00Z')
);
await app.close({ keepProfile: true });
writeFileSync(
  join(profile, 'last-crash.json'),
  JSON.stringify({ reason: 'crashed', exitCode: 1, at: Date.now(), version })
);
before = relay.asked.length;
await start();
check(await startupAsked(before), 'after a crash, replies are asked about too');
const both = await page.evaluate(() =>
  [...document.querySelectorAll('.toast')].map((t) => t.textContent)
);
check(
  both.some((t) => t.includes('closed unexpectedly')) &&
    both.some((t) => t.includes('replied')),
  'both are said: the crash and the reply',
  JSON.stringify(both)
);
// A report removed from the list takes its replies with it
await openMyReports();
await checked();
await page.click(
  '.rp-item[data-report="r-bench1"] button[aria-label="Remove from this list"]'
);
await page.waitForFunction(
  () => !document.querySelector('.rp-item[data-report="r-bench1"]'),
  { timeout: 10000 }
);
await sleep(300);
await close();
news = await helpNews();
check(news.badge === '1 new', 'its report removed: not counted', news.badge);

/* 6. The online check off: no requests, and My reports says why -------------- */

await page.evaluate(() => {
  const p = JSON.parse(localStorage.getItem('paperwing:prefs') || '{}');
  localStorage.setItem(
    'paperwing:prefs',
    JSON.stringify({ ...p, checkUpdates: false })
  );
});
await restart();
before = relay.asked.length;
await sleep(7000);
await openMyReports();
await sleep(1500);
check(
  relay.asked.length === before,
  'online check off: nothing is asked, at start or in My reports',
  `${relay.asked.length - before} requests`
);
await later(200);
check(relay.asked.length === before, '…nor hours later');
const note = await page.evaluate(
  () => document.querySelector('.rp-offline-note')?.textContent ?? ''
);
check(
  note.includes('Check for updates'),
  'My reports says replies need the online check',
  note
);
check(
  (await shown('r-bench3')).replies.length === 3,
  'the replies known still show'
);
await close();
news = await helpNews();
check(
  news.dot && news.badge === '1 new',
  'a reply not read yet keeps its dot, offline and after a restart',
  JSON.stringify(news)
);

/* 7. Dark theme, a 360×280 window: the notice and the replies fit -------------- */

await page.evaluate(() => {
  const p = JSON.parse(localStorage.getItem('paperwing:prefs') || '{}');
  localStorage.setItem(
    'paperwing:prefs',
    JSON.stringify({ ...p, checkUpdates: true })
  );
  localStorage.setItem('paperwing:theme', 'dark');
});
relay.issues[103].replies.push(
  reply(
    304,
    'A reply with a long address: https://github.com/rohanvijaykumar/paperwing/releases/download/v2.2.1/Paperwing-2.2.1-Setup-x64-with-a-very-long-name.exe and words after it.',
    '2026-12-09T13:00:00Z'
  )
);
before = relay.asked.length;
await restart({ width: 360, height: 280 });
await startupAsked(before);
notices = await toastText();
check(notices.length === 1, 'small window: the notice shows');
news = await helpNews();
check(
  news.dot && news.badge === '2 new' && news.fits,
  'small window: the dot, and the count fits in the menu',
  JSON.stringify(news)
);
await press('View', '.toast');
await waitTitle('My reports');
await checked();
await page.waitForFunction(
  () => document.querySelector('.rp-reply[data-reply="304"]'),
  { timeout: 10000 }
);
const fit = await page.evaluate(() => {
  const dlg = document.querySelector('.dlg-report').getBoundingClientRect();
  const li = document.querySelector('.rp-reply[data-reply="304"]');
  li.scrollIntoView();
  const text = li.querySelector('.rp-reply-text');
  const body = document.querySelector('.rp-body');
  const badge = document.querySelector('.rp-new');
  const dark = document.documentElement.dataset.theme ?? '';
  // (the list scrolls here: the window's buttons stay in view)
  const actions = document
    .querySelector('.rp-body > .dlg-actions')
    .getBoundingClientRect();
  return {
    scrolls: body.scrollHeight > body.clientHeight,
    buttonsInView: actions.bottom <= dlg.bottom + 1 && actions.top >= dlg.top,
    inside: dlg.left >= 0 && dlg.right <= innerWidth + 1,
    noSideScroll: body.scrollWidth <= body.clientWidth + 1,
    wraps: text.scrollWidth <= text.clientWidth + 1,
    w: innerWidth,
    dark,
    bg: getComputedStyle(document.body).backgroundColor,
    badge: badge
      ? [getComputedStyle(badge).color, getComputedStyle(badge).backgroundColor]
      : null,
  };
});
check(
  fit.inside && fit.noSideScroll && fit.wraps,
  'small window: the replies fit, long addresses wrap',
  JSON.stringify(fit)
);
check(
  fit.scrolls && fit.buttonsInView,
  'small window: the list scrolls, the window’s buttons stay in view',
  JSON.stringify(fit)
);
if (process.env.REPLIES_SHOT)
  await page.screenshot({
    path: join(process.env.REPLIES_SHOT, 'replies-small-dark.png'),
  });

await app.close({ keepProfile: true });
rmSync(profile, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
