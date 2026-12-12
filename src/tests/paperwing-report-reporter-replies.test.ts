// @vitest-environment node
// The reporter's replies, in the app (desktop/report.cjs): the reply token a
// sent report gets is kept in the main process (the page only learns that
// the report can be replied to), a reply goes to the relay with it and is
// kept with the report, and every answer the relay can give is told apart.
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a CommonJS module
const { createReporting, forPage } = require('../../desktop/report.cjs') as any;

const TOKEN = 'A'.repeat(16) + 'b_-9'.repeat(4);

describe("the reporter's replies (app)", () => {
  let dir: string;
  let answers: (() => Response | Promise<Response>)[];
  let asked: { url: string; init?: RequestInit }[];
  let sentAnswer: object = {};

  /** net.request for a sent report: the relay answers `sentAnswer` */
  const request = () => {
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
          res.emit('data', Buffer.from(JSON.stringify(sentAnswer)));
          res.emit('end');
        }, 1),
    });
    return req;
  };
  const reporting = () =>
    createReporting({
      app: { getPath: () => dir },
      net: {
        fetch: async (url: string, init?: RequestInit) => {
          asked.push({ url, init });
          const next = answers.shift();
          if (!next) throw new Error('offline');
          return next();
        },
        request,
      },
      version: '2.2.0',
      trace: () => {},
      window: (): null => null,
    });
  const answer =
    (status: number, body: object, headers: Record<string, string> = {}) =>
    () =>
      new Response(JSON.stringify(body), { status, headers });
  const kept = () =>
    JSON.parse(readFileSync(join(dir, 'reports.json'), 'utf8'));
  const report = (over: object = {}) => ({
    issue: 12,
    url: 'https://github.com/o/paperwing/issues/12',
    reportId: 'r-aaaaaa',
    comment: false,
    summary: 'Zoom',
    category: 'broken',
    sentAt: 1,
    replyToken: TOKEN,
    ...over,
  });

  beforeEach(() => {
    dir = mkdtempSync(join(process.env.TEMP || tmpdir(), 'pw-myreplies-'));
    answers = [];
    asked = [];
    writeFileSync(
      join(dir, 'reports.json'),
      JSON.stringify([
        report(),
        report({ issue: 13, reportId: 'r-old222', replyToken: undefined }),
      ])
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('a sent report keeps its reply token here; the page never sees it', async () => {
    writeFileSync(join(dir, 'reports.json'), '[]');
    sentAnswer = {
      issue: 40,
      url: 'https://github.com/o/paperwing/issues/40',
      reportId: 'r-new234',
      replyToken: TOKEN,
    };
    const app = reporting();
    const result = await app.sendReport(
      { summary: 'Black photos', category: 'broken' },
      []
    );
    expect(result).toMatchObject({ ok: true, issue: 40, reportId: 'r-new234' });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(kept()[0].replyToken).toBe(TOKEN);
    const [shown] = await app.historyForPage();
    expect(shown.canReply).toBe(true);
    expect(JSON.stringify(shown)).not.toContain(TOKEN);
    expect('replyToken' in shown).toBe(false);
    // An odd token from the relay isn't kept
    sentAnswer = {
      ...sentAnswer,
      reportId: 'r-new235',
      replyToken: '<script>',
    };
    await app.sendReport({ summary: 'x', category: 'broken' }, []);
    expect(kept()[0].replyToken).toBeUndefined();
    expect((await app.historyForPage())[0].canReply).toBe(false);
  });

  it('reports from before 2.2 (no token) can’t be replied to', async () => {
    const list = await reporting().historyForPage();
    expect(list.map((r: { canReply: boolean }) => r.canReply)).toEqual([
      true,
      false,
    ]);
    expect(forPage({ reportId: 'x', replyToken: 'short' }).canReply).toBe(
      false
    );
    const res = await reporting().sendReply('r-old222', 'More');
    expect(res).toMatchObject({ ok: false, kind: 'rejected' });
    expect(asked).toHaveLength(0);
    const unknown = await reporting().sendReply('r-nope99', 'More');
    expect(unknown).toMatchObject({ ok: false, kind: 'rejected' });
    expect(asked).toHaveLength(0);
  });

  it('sends the reply with the token and keeps it with the report (after a restart too, and after the status is read)', async () => {
    answers.push(
      answer(201, {
        id: 901,
        url: 'https://github.com/o/paperwing/issues/12#issuecomment-901',
        createdAt: '2026-12-10T10:00:00Z',
      })
    );
    const app = reporting();
    const res = await app.sendReply(
      'r-aaaaaa',
      '  It happens with every file.\n\u202eok  '
    );
    expect(res).toEqual({
      ok: true,
      reply: {
        id: 901,
        createdAt: '2026-12-10T10:00:00.000Z',
        text: 'It happens with every file.\nok',
        url: 'https://github.com/o/paperwing/issues/12#issuecomment-901',
      },
    });
    expect(asked[0].url).toMatch(/\/v1\/replies$/);
    expect(asked[0].init?.method).toBe('POST');
    expect(JSON.parse(String(asked[0].init?.body))).toEqual({
      issue: 12,
      reportId: 'r-aaaaaa',
      token: TOKEN,
      text: 'It happens with every file.\nok',
    });
    // A restart: still there; reading the status keeps it
    answers.push(
      answer(200, { issues: { 12: { state: 'open', replies: [] } } })
    );
    const again = reporting();
    await again.status([12]);
    const [r] = await again.historyForPage();
    expect(r.mine.map((x: { id: number }) => x.id)).toEqual([901]);
    expect(r.replies).toEqual([]);
    // A link that isn't GitHub's isn't kept
    answers.push(
      answer(201, { id: 902, url: 'https://evil.example/x', createdAt: 'x' })
    );
    const odd = await again.sendReply('r-aaaaaa', 'Second');
    expect(odd.reply.url).toBeNull();
    expect(Number.isFinite(Date.parse(odd.reply.createdAt))).toBe(true);
  });

  it('keeps the newest 20 of the reporter’s replies', async () => {
    const app = reporting();
    for (let i = 1; i <= 22; i++) {
      answers.push(
        answer(201, {
          id: i,
          url: `https://github.com/o/paperwing/issues/12#issuecomment-${i}`,
          createdAt: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString(),
        })
      );
      await app.sendReply('r-aaaaaa', `Reply ${i}`);
    }
    const mine = kept()[0].mine;
    expect(mine).toHaveLength(20);
    expect(mine[0].id).toBe(3);
    expect(mine[19].id).toBe(22);
  });

  it('empty or too long: turned down here, nothing sent', async () => {
    const app = reporting();
    expect(await app.sendReply('r-aaaaaa', ' \n ')).toMatchObject({
      ok: false,
      kind: 'rejected',
      error: 'Write a reply first.',
    });
    expect(await app.sendReply('r-aaaaaa', 'x'.repeat(2001))).toMatchObject({
      ok: false,
      kind: 'rejected',
    });
    expect(asked).toHaveLength(0);
    // 2,000 emoji are 2,000 characters
    answers.push(
      answer(201, { id: 5, url: null, createdAt: '2026-12-10T10:00:00Z' })
    );
    expect((await app.sendReply('r-aaaaaa', '😀'.repeat(2000))).ok).toBe(true);
  });

  it('tells apart what the relay says: closed, gone, refused, limit, paused, offline', async () => {
    const app = reporting();
    answers.push(
      answer(422, {
        error: 'This issue was closed more than 30 days ago.',
        closed: true,
      })
    );
    expect(await app.sendReply('r-aaaaaa', 'More')).toEqual({
      ok: false,
      kind: 'rejected',
      error: 'This issue was closed more than 30 days ago.',
      closed: true,
    });
    answers.push(
      answer(403, { error: 'This report can’t be replied to from the app.' })
    );
    expect(await app.sendReply('r-aaaaaa', 'More')).toMatchObject({
      ok: false,
      kind: 'rejected',
    });
    answers.push(
      answer(
        429,
        { error: 'Too many reports and replies from here today.' },
        { 'Retry-After': '120' }
      )
    );
    expect(await app.sendReply('r-aaaaaa', 'More')).toEqual({
      ok: false,
      kind: 'limit',
      error: 'Too many reports and replies from here today.',
      retryAfter: 120,
    });
    answers.push(
      answer(503, { paused: true, error: 'Reporting is paused for now.' })
    );
    expect(await app.sendReply('r-aaaaaa', 'More')).toMatchObject({
      ok: false,
      kind: 'paused',
    });
    answers.push(answer(502, { error: 'GitHub can’t be reached right now.' }));
    expect(await app.sendReply('r-aaaaaa', 'More')).toMatchObject({
      ok: false,
      kind: 'offline',
    });
    // (fetch throws: no connection)
    expect(await app.sendReply('r-aaaaaa', 'More')).toEqual({
      ok: false,
      kind: 'offline',
    });
    answers.push(() => new Response('<html>proxy</html>', { status: 200 }));
    expect(await app.sendReply('r-aaaaaa', 'More')).toMatchObject({
      ok: false,
      kind: 'offline',
    });
    expect(kept()[0].mine).toBeUndefined();
    // Gone: the report is marked so
    answers.push(
      answer(422, { error: 'This issue is no longer on GitHub.', gone: true })
    );
    expect(await app.sendReply('r-aaaaaa', 'More')).toMatchObject({
      kind: 'rejected',
      gone: true,
    });
    expect(kept()[0].gone).toBe(true);
  });
});
