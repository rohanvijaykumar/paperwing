// @vitest-environment node
// The maintainer's replies in My reports, in the app: what the relay sends
// checked and kept in the reports list (desktop/report.cjs), seen and
// told-about state that lasts across restarts, new-reply detection, and
// offline or an older relay keeping what was known.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  describeStatus,
  repliesToNotify,
  replyCount,
  replyNotice,
  unseenReplies,
  wasEdited,
  type ReportReply,
} from '../acro/report/logic';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a CommonJS module
const reportCjs: any = require('../../desktop/report.cjs');
const { createReporting, cleanReply, mergeReplies } = reportCjs;

const reply = (over: Partial<ReportReply> = {}): ReportReply => ({
  id: 1,
  author: 'maintainer',
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
  text: 'Thanks, looking into it.',
  url: 'https://github.com/o/paperwing/issues/12#issuecomment-1',
  ...over,
});

describe('new replies', () => {
  it('knows which replies are unseen and which reports to tell about', () => {
    const a = { reportId: 'a', replies: [reply({ id: 1 }), reply({ id: 2 })] };
    expect(unseenReplies(a).map((x) => x.id)).toEqual([1, 2]);
    expect(unseenReplies({ ...a, seen: [1] }).map((x) => x.id)).toEqual([2]);
    expect(unseenReplies({})).toEqual([]);
    const list = [
      a,
      { reportId: 'b', replies: [reply({ id: 3 })], notified: [3] },
      { reportId: 'c', replies: [reply({ id: 4 })], seen: [4] },
      { reportId: 'd' },
      {
        reportId: 'e',
        replies: [reply({ id: 5 }), reply({ id: 6 })],
        notified: [5],
      },
    ];
    expect(repliesToNotify(list).map((r) => r.reportId)).toEqual(['a', 'e']);
  });

  it('says a deleted issue is no longer on GitHub (not "fixed")', () => {
    expect(
      describeStatus(
        { gone: true } as Parameters<typeof describeStatus>[0],
        '2.2.0'
      )
    ).toEqual({
      label: 'No longer on GitHub',
      kind: 'closed',
      fixedHere: false,
    });
  });

  it('says "edited" only when the reply changed after it was posted', () => {
    expect(wasEdited(reply())).toBe(false);
    expect(wasEdited(reply({ updatedAt: '2026-12-04T09:00:00.000Z' }))).toBe(
      true
    );
  });

  it('words the notice and the count', () => {
    expect(replyNotice([{ issue: 1 }])).toBe(
      'The maintainer replied to your report.'
    );
    expect(replyNotice([{ issue: 1 }, { issue: 2 }, { issue: 3 }])).toBe(
      'The maintainer replied to 3 of your reports.'
    );
    // Two reports on one issue share its reply: one report replied to
    expect(replyNotice([{ issue: 7 }, { issue: 7 }])).toBe(
      'The maintainer replied to your report.'
    );
    expect(replyNotice([{ issue: 7 }, { issue: 7 }, { issue: 8 }])).toBe(
      'The maintainer replied to 2 of your reports.'
    );
    expect(replyCount(1)).toBe('1 reply');
    expect(replyCount(2)).toBe('2 replies');
  });
});

describe('checking what the relay sends', () => {
  it('keeps only the fields expected, as text, links only to GitHub', () => {
    const r = cleanReply({
      id: 7,
      author: 'maint\u202eainer\n',
      createdAt: '2026-12-03T10:00:00Z',
      updatedAt: '2026-12-03T09:00:00Z',
      text: '<img src=x onerror=alert(1)>\u0007 hi\r\nthere',
      truncated: true,
      url: 'javascript:alert(1)',
      extra: '<script>',
    });
    expect(r).toEqual({
      id: 7,
      author: 'maintainer',
      createdAt: '2026-12-03T10:00:00.000Z',
      // (never before it was posted)
      updatedAt: '2026-12-03T10:00:00.000Z',
      // (still angle brackets: the page shows it as text, never markup)
      text: '<img src=x onerror=alert(1)> hi\nthere',
      truncated: true,
      url: null,
    });
    expect(
      cleanReply({ ...r, url: 'https://github.com/o/r/issues/1' }).url
    ).toBe('https://github.com/o/r/issues/1');
    expect(
      cleanReply({ ...r, url: 'https://evil.example/github.com/' }).url
    ).toBe(null);
    expect(cleanReply({ ...r, id: 'x' })).toBe(null);
    expect(cleanReply({ ...r, id: -1 })).toBe(null);
    expect(cleanReply({ ...r, createdAt: 'never' })).toBe(null);
    expect(cleanReply({ ...r, text: '  ' })).toBe(null);
    expect(cleanReply(null)).toBe(null);
    expect(cleanReply({ ...r, text: 'x'.repeat(5000) }).text).toHaveLength(
      2000
    );
  });

  it("merges an issue's replies; an issue the relay said nothing about keeps its own", () => {
    const list = [
      { issue: 12, reportId: 'a', comment: false, sentAt: 0 },
      {
        issue: 13,
        reportId: 'b',
        comment: false,
        sentAt: 0,
        replies: [reply({ id: 9 })],
        seen: [9],
      },
    ];
    expect(
      mergeReplies(list, {
        12: {
          state: 'open',
          replies: [
            reply({ id: 2 }),
            reply({ id: 1, createdAt: '2026-12-01T00:00:00Z' }),
          ],
        },
        13: { state: 'open' }, // (an older relay, or GitHub couldn't be read)
      })
    ).toBe(true);
    expect(list[0].replies.map((x: ReportReply) => x.id)).toEqual([1, 2]);
    expect(list[1].replies.map((x: ReportReply) => x.id)).toEqual([9]);
    expect(list[1].seen).toEqual([9]);
    // The same again: nothing changed, nothing to write
    expect(
      mergeReplies(list, {
        12: {
          replies: [
            reply({ id: 2 }),
            reply({ id: 1, createdAt: '2026-12-01T00:00:00Z' }),
          ],
        },
      })
    ).toBe(false);
    // A deleted reply goes; its seen mark stays (one that drops out of
    // the relay's newest ten and comes back isn't new again)
    list[0].seen = [1, 2];
    mergeReplies(list, { 12: { replies: [reply({ id: 2 })] } });
    expect(list[0].replies.map((x: ReportReply) => x.id)).toEqual([2]);
    expect(list[0].seen).toEqual([1, 2]);
    mergeReplies(list, {
      12: { replies: [reply({ id: 1 }), reply({ id: 2 })] },
    });
    expect(unseenReplies(list[0])).toEqual([]);
    expect(mergeReplies(list, null)).toBe(false);
  });

  it('keeps at most the newest 500 seen and told-about marks per report', () => {
    const list = [
      {
        issue: 12,
        reportId: 'a',
        comment: false,
        sentAt: 0,
        seen: Array.from({ length: 600 }, (_, i) => i + 1),
        notified: [1, 1, 2, 'x'],
      },
    ];
    mergeReplies(list, { 12: { replies: [reply({ id: 601 })] } });
    expect(list[0].seen).toHaveLength(500);
    expect(list[0].seen.at(-1)).toBe(600);
    expect(list[0].notified).toEqual([1, 2]);
  });

  it('says "may be on GitHub" only when earlier comments were not read', () => {
    const list = [
      { issue: 12, reportId: 'a', comment: false, sentAt: 0 },
      { issue: 12, reportId: 'b', comment: true, sentAt: 0 },
    ];
    mergeReplies(list, {
      12: { replies: [reply()], olderReplies: 0, earlierOnGithub: true },
    });
    expect(list[0]).toMatchObject({ olderReplies: 0, earlierOnGithub: true });
    // (a "Same problem" report's earlier replies were to someone else)
    expect('earlierOnGithub' in list[1]).toBe(false);
    mergeReplies(list, { 12: { replies: [reply()], olderReplies: 3 } });
    expect(list[0]).toMatchObject({ olderReplies: 3 });
    expect('earlierOnGithub' in list[0]).toBe(false);
  });

  it('marks reports whose issue is gone, keeps their replies, and clears it when the issue is back', () => {
    const list = [
      {
        issue: 12,
        reportId: 'a',
        comment: false,
        sentAt: 0,
        replies: [reply()],
      },
      { issue: 13, reportId: 'b', comment: false, sentAt: 0 },
    ];
    expect(mergeReplies(list, { 13: { state: 'open' } }, [12])).toBe(true);
    expect(list[0]).toMatchObject({ gone: true });
    expect(list[0].replies).toHaveLength(1);
    expect('gone' in list[1]).toBe(false);
    expect(mergeReplies(list, {}, [12])).toBe(false);
    // (a 404 that was only for a while: back, and the mark goes)
    expect(
      mergeReplies(list, { 12: { state: 'open', replies: [reply()] } })
    ).toBe(true);
    expect('gone' in list[0]).toBe(false);
  });

  it('a "Same problem" report only gets replies after its own comment, by its id, else by when GitHub posted it', () => {
    const replies = [
      reply({ id: 100, createdAt: '2026-12-05T11:59:00Z' }),
      reply({ id: 150, createdAt: '2026-12-05T12:00:30Z' }),
      reply({ id: 200, createdAt: '2026-12-05T12:01:00Z' }),
    ];
    const ids = (r: object) =>
      (r as { replies: ReportReply[] }).replies.map((x) => x.id);
    const sentAt = Date.parse('2026-12-05T13:00:00Z'); // (a clock an hour fast)
    // Its comment's id is in its link: exact, whatever the clocks say
    const byId = {
      issue: 12,
      reportId: 'a',
      comment: true,
      sentAt,
      url: 'https://github.com/o/r/issues/12#issuecomment-120',
    };
    // A link without the id: when GitHub said it was posted, no slack
    const byTime = {
      issue: 12,
      reportId: 'b',
      comment: true,
      sentAt,
      url: 'https://github.com/o/r/issues/12',
      commentedAt: '2026-12-05T12:00:00Z',
    };
    // Neither (sent before 2.2 by a relay without either): the clock, an
    // hour's grace
    const byClock = {
      issue: 12,
      reportId: 'c',
      comment: true,
      sentAt: Date.parse('2026-12-05T12:30:00Z'),
      url: 'https://github.com/o/r/issues/12',
    };
    const list = [byId, byTime, byClock];
    mergeReplies(list, { 12: { replies, olderReplies: 4 } });
    expect(ids(byId)).toEqual([150, 200]);
    expect(ids(byTime)).toEqual([150, 200]);
    expect(ids(byClock)).toEqual([100, 150, 200]);
    expect((byId as { olderReplies?: number }).olderReplies).toBe(0);
  });
});

/* The reports list, as the app keeps it -------------------------------------- */

describe('My reports, kept across restarts', () => {
  let dir: string;
  let answers: (() => Response | Promise<Response>)[];
  let asked: string[];

  /** A relay answering a sent report with `answer` (net.request's events) */
  const posting = (answer: object) => () => {
    const req = new EventEmitter() as EventEmitter & Record<string, unknown>;
    Object.assign(req, {
      setHeader: () => {},
      getUploadProgress: () => ({ current: 1, total: 1 }),
      abort: () => {},
      end: () =>
        setTimeout(() => {
          const res = Object.assign(new EventEmitter(), {
            statusCode: 201,
            headers: {},
          });
          req.emit('response', res);
          res.emit('data', Buffer.from(JSON.stringify(answer)));
          res.emit('end');
        }, 1),
    });
    return req;
  };
  let request: (() => unknown) | undefined;
  const reporting = () =>
    createReporting({
      app: { getPath: () => dir },
      net: {
        fetch: async (url: string) => {
          asked.push(url);
          const next = answers.shift();
          if (!next) throw new Error('offline');
          return next();
        },
        request: () => request!(),
      },
      version: '2.2.0',
      trace: () => {},
      window: (): null => null,
    });
  const ok = (issues: unknown) => (): Response =>
    new Response(JSON.stringify({ issues }), { status: 200 });

  beforeEach(() => {
    dir = mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-replies-'));
    answers = [];
    asked = [];
    writeFileSync(
      join(dir, 'reports.json'),
      JSON.stringify([
        {
          issue: 12,
          url: 'u',
          reportId: 'r-aaaaaa',
          comment: false,
          summary: 'Zoom',
          category: 'broken',
          sentAt: 1,
        },
      ])
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('asks the relay for replies, keeps them, and keeps seen and told-about marks', async () => {
    answers.push(ok({ 12: { state: 'open', replies: [reply({ id: 5 })] } }));
    const one = reporting();
    const statuses = await one.status([12]);
    expect(statuses[12].state).toBe('open');
    expect(asked[0]).toMatch(/\/v1\/status\?issues=12&replies=1$/);
    let [r] = await one.history();
    expect(r.replies.map((x: ReportReply) => x.id)).toEqual([5]);
    expect(repliesToNotify([r])).toHaveLength(1);

    await one.markNotified(['r-aaaaaa']);
    // A restart: a new app, the same list
    const two = reporting();
    [r] = await two.history();
    expect(repliesToNotify([r])).toHaveLength(0);
    expect(unseenReplies(r)).toHaveLength(1);
    await two.markSeen('r-aaaaaa');
    [r] = await reporting().history();
    expect(unseenReplies(r)).toHaveLength(0);

    // An edit: the text changes, it's not new again
    answers.push(
      ok({
        12: {
          state: 'open',
          replies: [
            reply({
              id: 5,
              text: 'Fixed in 2.2.1',
              updatedAt: '2026-12-04T00:00:00Z',
            }),
          ],
        },
      })
    );
    await two.status([12]);
    [r] = await two.history();
    expect(r.replies[0].text).toBe('Fixed in 2.2.1');
    expect(wasEdited(r.replies[0])).toBe(true);
    expect(unseenReplies(r)).toHaveLength(0);

    // A second reply: new, to tell about
    answers.push(
      ok({
        12: {
          state: 'open',
          replies: [
            reply({ id: 5 }),
            reply({ id: 6, createdAt: '2026-12-05T00:00:00Z' }),
          ],
        },
      })
    );
    await two.status([12]);
    [r] = await two.history();
    expect(unseenReplies(r).map((x: ReportReply) => x.id)).toEqual([6]);
    expect(repliesToNotify([r])).toHaveLength(1);
  });

  it('offline, the relay down or an older relay: the replies known stay', async () => {
    answers.push(ok({ 12: { state: 'open', replies: [reply({ id: 5 })] } }));
    const app = reporting();
    await app.status([12]);
    // Offline (fetch throws), a 502, then an older relay (no replies)
    answers.push(() => {
      throw new Error('ENOTFOUND');
    });
    expect(await app.status([12])).toBe(null);
    answers.push(() => new Response('Bad gateway', { status: 502 }));
    expect(await app.status([12])).toBe(null);
    answers.push(ok({ 12: { state: 'open' } }));
    expect((await app.status([12]))[12].state).toBe('open');
    const [r] = await app.history();
    expect(r.replies.map((x: ReportReply) => x.id)).toEqual([5]);
  });

  it('names issues no longer on GitHub (only ones asked about) and keeps their replies', async () => {
    answers.push(ok({ 12: { state: 'open', replies: [reply({ id: 5 })] } }));
    const app = reporting();
    await app.status([12]);
    answers.push(
      () =>
        new Response(JSON.stringify({ issues: {}, gone: [12, 999] }), {
          status: 200,
        })
    );
    const statuses = await app.status([12]);
    expect(statuses).toEqual({ 12: { gone: true } });
    const [r] = await app.history();
    expect(r.gone).toBe(true);
    expect(r.replies).toHaveLength(1);
  });

  it('keeps when GitHub posted a "Same problem" comment', async () => {
    request = posting({
      issue: 50,
      url: 'https://github.com/o/paperwing/issues/50#issuecomment-77',
      reportId: 'r-bbbbbb',
      comment: true,
      commentedAt: '2026-12-05T12:00:01Z',
    });
    const app = reporting();
    const sent = await app.sendReport(
      { summary: 'Same here', category: 'broken' },
      []
    );
    expect(sent).toMatchObject({ ok: true, issue: 50, comment: true });
    const [r] = await app.history();
    expect(r).toMatchObject({
      reportId: 'r-bbbbbb',
      comment: true,
      commentedAt: '2026-12-05T12:00:01.000Z',
    });
  });

  it('a report sent while replies are saved keeps both', async () => {
    answers.push(ok({ 12: { state: 'open', replies: [reply({ id: 5 })] } }));
    const app = reporting();
    await Promise.all([
      app.status([12]),
      app.forget('nothing'),
      app.markSeen('r-aaaaaa'),
    ]);
    const list = JSON.parse(readFileSync(join(dir, 'reports.json'), 'utf8'));
    expect(list).toHaveLength(1);
    expect(list[0].replies).toHaveLength(1);
  });
});
