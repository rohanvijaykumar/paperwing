// @vitest-environment node
// The maintainer's replies in My reports, in the app: what the relay sends
// checked and kept in the reports list (desktop/report.cjs), seen and
// told-about state that lasts across restarts, new-reply detection, and
// offline or an older relay keeping what was known.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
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

  it('says "edited" only when the reply changed after it was posted', () => {
    expect(wasEdited(reply())).toBe(false);
    expect(wasEdited(reply({ updatedAt: '2026-12-04T09:00:00.000Z' }))).toBe(
      true
    );
  });

  it('words the notice and the count', () => {
    expect(replyNotice(1)).toBe('The maintainer replied to your report.');
    expect(replyNotice(3)).toBe('The maintainer replied to 3 of your reports.');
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
    // A deleted reply goes, and with it its seen mark
    list[0].seen = [1, 2];
    mergeReplies(list, { 12: { replies: [reply({ id: 2 })] } });
    expect(list[0].replies.map((x: ReportReply) => x.id)).toEqual([2]);
    expect(list[0].seen).toEqual([2]);
    expect(mergeReplies(list, null)).toBe(false);
  });

  it('a "Same problem" report only gets replies from after it was added', () => {
    const sentAt = Date.parse('2026-12-05T12:00:00Z');
    const list = [{ issue: 12, reportId: 'a', comment: true, sentAt }];
    mergeReplies(list, {
      12: {
        replies: [
          reply({ id: 1, createdAt: '2026-12-01T00:00:00Z' }),
          reply({ id: 2, createdAt: '2026-12-05T11:30:00Z' }),
          reply({ id: 3, createdAt: '2026-12-06T00:00:00Z' }),
        ],
        olderReplies: 4,
      },
    });
    // (half an hour early is the computer's clock, not an older reply)
    expect(
      (list[0] as unknown as { replies: ReportReply[] }).replies.map(
        (x) => x.id
      )
    ).toEqual([2, 3]);
  });
});

/* The reports list, as the app keeps it -------------------------------------- */

describe('My reports, kept across restarts', () => {
  let dir: string;
  let answers: (() => Response | Promise<Response>)[];
  let asked: string[];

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
