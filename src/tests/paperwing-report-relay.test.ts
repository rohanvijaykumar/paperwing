// @vitest-environment node
// The report relay (relay/src/): checks, limits, the two GitHub Apps each
// used only for its own repository, uploads, the issue, cleanup, email.
// GitHub is a fake that records every request.
import {
  createPrivateKey,
  createPublicKey,
  createVerify,
  generateKeyPairSync,
} from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  appJwt,
  pkcs1ToPkcs8,
  resetGithubCache,
  type FetchInit,
} from '../../relay/src/github';
import {
  REPLIES_MAX_ISSUES,
  createHandler,
  newestPage,
  sniff,
  type Env,
} from '../../relay/src/handler';
import {
  REPLY_LIMITS,
  cutText,
  maintainerReplies,
  replyText,
  type GithubComment,
} from '../../relay/src/replies';
import {
  REPLY_LIMITS as REPORTER_REPLY_LIMITS,
  buildReply,
  replyProblem,
  replyToken,
  sameToken,
} from '../../relay/src/reply';
import {
  buildIssue,
  problems,
  safeText,
  type ReportInput,
} from '../../relay/src/report';

const keyPair = () =>
  generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
const issuesKey = keyPair();
const mediaKey = keyPair();

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const MP4 = new Uint8Array([
  0,
  0,
  0,
  0x18,
  ...'ftypisom'.split('').map((c) => c.charCodeAt(0)),
]);
const PDF = new TextEncoder().encode('%PDF-1.7\n');

function memoryKv() {
  const m = new Map<string, string>();
  return {
    map: m,
    get: async (k: string) => m.get(k) ?? null,
    put: async (k: string, v: string): Promise<void> => void m.set(k, v),
  };
}

const env = (over: Partial<Env> = {}): Env => ({
  REPO_OWNER: 'owner',
  ISSUES_REPO: 'paperwing',
  MEDIA_REPO: 'paperwing-reports-media',
  MEDIA_BRANCH: 'main',
  ISSUES_APP_ID: '111',
  ISSUES_APP_KEY: issuesKey.privateKey,
  ISSUES_INSTALLATION_ID: '9001',
  MEDIA_APP_ID: '222',
  MEDIA_APP_KEY: mediaKey.privateKey,
  MEDIA_INSTALLATION_ID: '9002',
  IP_SALT: 'salt',
  LIMITS: memoryKv(),
  ...over,
});

interface Call {
  method: string;
  url: string;
  auth: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- whatever JSON the relay sent
  body: any;
}

/** A fake GitHub: answers what the relay asks, records it */
function fakeGithub(
  opts: {
    failUpload?: boolean;
    failIssue?: boolean;
    noUser?: boolean;
    closedIssue?: boolean;
  } = {}
) {
  const calls: Call[] = [];
  let tokenN = 0;
  const fetch = async (url: string, init: FetchInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const auth = String(
      (init.headers as Record<string, string>)?.Authorization ?? ''
    );
    calls.push({ method, url, auth, body });
    const ok = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status });
    const u = new URL(url);
    let m: RegExpMatchArray | null;
    if ((m = u.pathname.match(/^\/app\/installations\/(\d+)\/access_tokens$/)))
      return ok(
        {
          token: `tok-${m[1]}-${++tokenN}`,
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        },
        201
      );
    if (u.pathname.startsWith('/users/'))
      return opts.noUser ? ok({}, 404) : ok({ login: 'x' });
    if (method === 'PUT' && u.pathname.includes('/contents/'))
      return opts.failUpload &&
        calls.filter((c) => c.method === 'PUT').length > 1
        ? ok({}, 500)
        : ok({ content: { sha: `sha-${calls.length}` } }, 201);
    if (method === 'DELETE') return ok({ commit: {} });
    if (method === 'POST' && /\/issues$/.test(u.pathname))
      return opts.failIssue
        ? ok({}, 500)
        : ok(
            {
              number: 123,
              html_url: 'https://github.com/owner/paperwing/issues/123',
            },
            201
          );
    if (method === 'POST' && /\/comments$/.test(u.pathname))
      return ok(
        {
          html_url:
            'https://github.com/owner/paperwing/issues/50#issuecomment-1',
          created_at: '2026-12-02T12:00:01Z',
        },
        201
      );
    if ((m = u.pathname.match(/\/issues\/(\d+)$/)))
      return Number(m[1]) === 404
        ? ok({}, 404)
        : ok({
            state: opts.closedIssue ? 'closed' : 'open',
            state_reason: opts.closedIssue ? 'completed' : null,
            milestone: opts.closedIssue ? { title: '1.3.2' } : null,
            html_url: `https://github.com/owner/paperwing/issues/${m[1]}`,
            closed_at: null,
          });
    if (u.pathname === '/search/issues')
      return ok({
        items: [{ number: 7, title: 'Zoom', html_url: 'u', comments: 2 }],
      });
    return ok({}, 404);
  };
  return { fetch, calls };
}

const base: ReportInput = {
  category: 'broken',
  summary: 'Compress turns images black',
  fields: { happened: 'The photos came out black.', steps: '1. Compress' },
  details: {
    version: '1.3.2',
    system: 'Windows 11, x64',
    errors: ['Ghostscript exited with code 1'],
  },
  credit: {},
  images: 0,
};

function request(
  input: ReportInput,
  files: Record<string, Uint8Array> = {},
  ip = '1.2.3.4'
) {
  const form = new FormData();
  form.set('report', JSON.stringify(input));
  for (const [k, v] of Object.entries(files))
    form.set(k, new Blob([new Uint8Array(v)]), k);
  return new Request('https://report.example/v1/reports', {
    method: 'POST',
    body: form,
    headers: { 'CF-Connecting-IP': ip },
  });
}

function setup(
  gh = fakeGithub(),
  more: Partial<Parameters<typeof createHandler>[0]> = {}
) {
  const emails: { subject: string; text: string }[] = [];
  const logs: Record<string, unknown>[] = [];
  const handle = createHandler({
    fetch: gh.fetch,
    now: () => Date.parse('2026-12-02T12:00:00Z'),
    random: (n) => new Uint8Array(n).map((_, i) => i * 7),
    sendEmail: async (subject, text) => void emails.push({ subject, text }),
    log: (e) => void logs.push(e),
    ...more,
  });
  return { handle, gh, emails, logs };
}

beforeEach(() => resetGithubCache());

describe('report model', () => {
  it('accepts a complete report and names what is missing', () => {
    expect(problems(base)).toEqual([]);
    expect(problems({ ...base, summary: 'short' })[0]).toMatch(/at least 8/);
    expect(problems({ ...base, fields: { steps: 'x' } })[0]).toMatch(
      /What happened/
    );
    expect(problems({ ...base, category: 'nope' })).toHaveLength(1);
    expect(
      problems({ ...base, fields: { ...base.fields, sneaky: 'x' } })[0]
    ).toMatch(/field/);
    expect(problems({ ...base, credit: { github: '-bad-' } })[0]).toMatch(
      /GitHub/
    );
    expect(problems({ ...base, credit: { email: 'nope' } })[0]).toMatch(
      /email/
    );
    expect(problems({ ...base, images: 6 })[0]).toMatch(/5 screenshots/);
    expect(problems({ ...base, video: { seconds: 90 } })[0]).toMatch(
      /60 seconds/
    );
    expect(problems({ ...base, details: { bogus: 'x' } as never })[0]).toMatch(
      /detail/
    );
  });

  it('makes typed text safe: no HTML, no mentions, references kept', () => {
    expect(safeText('<img src=x> @octocat see #12')).toBe(
      '&lt;img src=x&gt; @⁠octocat see #12'
    );
  });

  it('builds the issue: title, sections, pictures, details, credit, labels', () => {
    const issue = buildIssue(
      { ...base, credit: { name: 'Jane' }, images: 1, video: { seconds: 24 } },
      {
        images: [{ url: 'https://img/1.png?raw=true', alt: 'Screenshot 1' }],
        video: {
          url: 'https://v/rec.mp4',
          poster: 'https://v/p.jpg?raw=true',
          seconds: 24,
        },
      },
      'r-abc123',
      'janedoe'
    );
    expect(issue.title).toBe('[Bug] Compress turns images black');
    expect(issue.labels).toEqual(['bug', 'from-app']);
    expect(issue.body).toContain(
      '### What happened?\nThe photos came out black.'
    );
    expect(issue.body).toContain('![Screenshot 1](https://img/1.png?raw=true)');
    expect(issue.body).toContain(
      '[![Screen recording, 0:24 (click to play)](https://v/p.jpg?raw=true)](https://v/rec.mp4)'
    );
    expect(issue.body).toContain('| Paperwing | 1.3.2 |');
    expect(issue.body).toContain('Recent errors (1)');
    expect(issue.body).toContain(
      'Reported by **Jane** (@janedoe) from the Paperwing app'
    );
    expect(issue.body).toContain('<!-- paperwing-report: r-abc123 -->');
    const anon = buildIssue(base, { images: [] }, 'r-x', undefined);
    expect(anon.body).toContain('Reported anonymously');
    expect(anon.body).not.toContain('### Screenshot');
  });

  it('knows files by their first bytes', () => {
    expect(sniff(PNG)).toBe('png');
    expect(sniff(JPEG)).toBe('jpeg');
    expect(sniff(MP4)).toBe('mp4');
    expect(sniff(PDF)).toBeNull();
  });
});

describe('GitHub App sign-in', () => {
  it("signs the App's JWT with GitHub's PKCS#1 key", async () => {
    const jwt = await appJwt('111', issuesKey.privateKey, 1_800_000_000);
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(p, 'base64url').toString())).toMatchObject({
      iss: '111',
      iat: 1_800_000_000 - 60,
      exp: 1_800_000_000 + 540,
    });
    const v = createVerify('RSA-SHA256');
    v.update(`${h}.${p}`);
    expect(
      v.verify(
        createPublicKey(issuesKey.publicKey),
        Buffer.from(s, 'base64url')
      )
    ).toBe(true);
  });

  it('wraps PKCS#1 as PKCS#8 that Node reads as the same key', () => {
    const der = Buffer.from(
      issuesKey.privateKey.replace(/-----[^-]+-----|\s/g, ''),
      'base64'
    );
    const pkcs8 = pkcs1ToPkcs8(new Uint8Array(der));
    const k = createPublicKey(
      createPrivateKey({
        key: Buffer.from(pkcs8),
        format: 'der',
        type: 'pkcs8',
      })
    );
    expect(k.export({ format: 'pem', type: 'spki' })).toBe(issuesKey.publicKey);
  });
});

describe('relay', () => {
  it('posts a report: pictures to the media repo, the issue to Paperwing, each App only on its own repo', async () => {
    const { handle, gh, emails } = setup();
    const res = await handle(
      request(
        {
          ...base,
          images: 2,
          video: { seconds: 12 },
          credit: { name: 'Jane', github: '@janedoe' },
        },
        { 'image-1': PNG, 'image-2': JPEG, video: MP4, poster: JPEG }
      ),
      env()
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      issue: 123,
      url: 'https://github.com/owner/paperwing/issues/123',
      reportId: expect.stringMatching(/^r-[a-z2-9]{6}$/),
      replyToken: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/),
    });

    // Tokens: issues App → paperwing, issues only; media App → media repo, contents only
    const tokenCalls = gh.calls.filter((c) => c.url.includes('/access_tokens'));
    const forIssues = tokenCalls.filter((c) => c.url.includes('/9001/'));
    const forMedia = tokenCalls.filter((c) => c.url.includes('/9002/'));
    expect(
      forIssues.every(
        (c) =>
          c.body.repositories[0] === 'paperwing' &&
          Object.keys(c.body.permissions).join() === 'issues'
      )
    ).toBe(true);
    expect(forMedia.map((c) => c.body)).toEqual([
      {
        repositories: ['paperwing-reports-media'],
        permissions: { contents: 'write' },
      },
    ]);

    // Uploads: in order, into the report's folder, with the media App's token
    const puts = gh.calls.filter((c) => c.method === 'PUT');
    expect(puts.map((c) => c.url.split('/contents/')[1])).toEqual([
      expect.stringMatching(
        /^reports\/2026\/12\/r-[a-z2-9]{6}\/screenshot-1\.png$/
      ),
      expect.stringMatching(/screenshot-2\.jpg$/),
      expect.stringMatching(/recording\.mp4$/),
      expect.stringMatching(/poster\.jpg$/),
    ]);
    expect(
      puts.every(
        (c) =>
          c.url.includes('/repos/owner/paperwing-reports-media/') &&
          c.auth.startsWith('Bearer tok-9002-')
      )
    ).toBe(true);
    expect(puts[0].body.content).toBe(Buffer.from(PNG).toString('base64'));

    // The issue: on Paperwing, with the issues App's token
    const post = gh.calls.find(
      (c) =>
        c.method === 'POST' && c.url.endsWith('/repos/owner/paperwing/issues')
    )!;
    expect(post.auth).toMatch(/^Bearer tok-9001-/);
    expect(post.body.labels).toEqual(['bug', 'from-app']);
    expect(post.body.body).toMatch(
      /!\[Screenshot 1\]\(https:\/\/github\.com\/owner\/paperwing-reports-media\/blob\/main\/reports\/2026\/12\/r-[a-z2-9]{6}\/screenshot-1\.png\?raw=true\)/
    );
    // The recording plays from the relay (GitHub's pages don't play it)
    expect(post.body.body).toMatch(
      /\]\(https:\/\/report\.example\/v\/2026\/12\/r-[a-z2-9]{6}\/recording\.mp4\)/
    );
    expect(post.body.body).toContain('Reported by **Jane** (@janedoe)');
    // Nothing was ever written to Paperwing's code
    expect(
      gh.calls.some(
        (c) => c.method === 'PUT' && c.url.includes('/repos/owner/paperwing/')
      )
    ).toBe(false);
    expect(emails).toHaveLength(0);
  });

  it("links GitHub's file page for the recording when VIDEO_LINK says so", async () => {
    const { handle, gh } = setup();
    await handle(
      request({ ...base, video: { seconds: 5 } }, { video: MP4, poster: JPEG }),
      env({ VIDEO_LINK: 'blob' })
    );
    const post = gh.calls.find((c) => c.url.endsWith('/issues'))!;
    expect(post.body.body).toMatch(
      /\]\(https:\/\/github\.com\/owner\/paperwing-reports-media\/blob\/main\/reports\/2026\/12\/r-[a-z2-9]{6}\/recording\.mp4\)/
    );
  });

  it('plays a recording: from the media repo, as video, with ranges, cached', async () => {
    const video = new Uint8Array(1000).map((_, i) => i % 251);
    const fetched: string[] = [];
    const store = new Map<string, Response>();
    const { handle } = setup(
      {
        calls: [],
        fetch: async (url: string) => {
          fetched.push(url);
          return url.endsWith('/r-abc234/recording.mp4')
            ? new Response(video)
            : new Response('Not Found', { status: 404 });
        },
      },
      {
        cache: {
          match: async (k) => store.get(k)?.clone(),
          put: async (k, r) => void store.set(k, r),
        },
      }
    );
    const get = (path: string, headers: Record<string, string> = {}) =>
      handle(new Request(`https://report.example${path}`, { headers }), env());

    const whole = await get('/v/2026/12/r-abc234/recording.mp4');
    expect(whole.status).toBe(200);
    expect(whole.headers.get('Content-Type')).toBe('video/mp4');
    expect(whole.headers.get('Accept-Ranges')).toBe('bytes');
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(video);
    expect(fetched).toEqual([
      'https://raw.githubusercontent.com/owner/paperwing-reports-media/main/reports/2026/12/r-abc234/recording.mp4',
    ]);

    // Seeking asks for ranges; served from the cache, not fetched again
    const part = await get('/v/2026/12/r-abc234/recording.mp4', {
      Range: 'bytes=100-199',
    });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 100-199/1000');
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(
      video.slice(100, 200)
    );
    const tail = await get('/v/2026/12/r-abc234/recording.mp4', {
      Range: 'bytes=-10',
    });
    expect(tail.headers.get('Content-Range')).toBe('bytes 990-999/1000');
    const open = await get('/v/2026/12/r-abc234/recording.mp4', {
      Range: 'bytes=900-',
    });
    expect(open.headers.get('Content-Length')).toBe('100');
    const bad = await get('/v/2026/12/r-abc234/recording.mp4', {
      Range: 'bytes=2000-',
    });
    expect(bad.status).toBe(416);
    expect(fetched).toHaveLength(1);

    // A removed recording; anything that isn't a recording's path
    expect((await get('/v/2026/12/r-zzz234/recording.mp4')).status).toBe(404);
    for (const path of [
      '/v/2026/12/r-abc234/screenshot-1.png',
      '/v/2026/12/../../README.md',
      '/v/2026/12/r-abc234/recording.mp4/x',
      '/v/README.md',
    ])
      expect((await get(path)).status).toBe(404);
    expect(fetched).toHaveLength(2);
  });

  it('reads secrets that were piped in with a trailing newline', async () => {
    const { handle, gh } = setup();
    const res = await handle(
      request(base, {}),
      env({
        ISSUES_APP_ID: '111\r\n',
        ISSUES_INSTALLATION_ID: '9001\r\n',
        ISSUES_APP_KEY: `${issuesKey.privateKey}\r\n`,
        MEDIA_APP_ID: '222\n',
        MEDIA_INSTALLATION_ID: '9002\n',
        IP_SALT: 'salt\r\n',
      })
    );
    expect(res.status).toBe(201);
    const token = gh.calls.find((c) => c.url.includes('/access_tokens'))!;
    expect(token.url).toContain('/app/installations/9001/access_tokens');
    const claims = JSON.parse(
      Buffer.from(
        token.auth.split(' ')[1].split('.')[1],
        'base64url'
      ).toString()
    );
    expect(claims.iss).toBe('111');
  });

  it('emails the maintainer privately, and keeps the address off the issue', async () => {
    const { handle, gh, emails } = setup();
    const res = await handle(
      request({ ...base, credit: { name: 'Jo', email: 'jo@example.com' } }),
      env()
    );
    expect(res.status).toBe(201);
    expect(emails).toHaveLength(1);
    expect(emails[0].text).toContain('Email: jo@example.com');
    const post = gh.calls.find(
      (c) => c.method === 'POST' && c.url.endsWith('/issues')
    )!;
    expect(JSON.stringify(post.body)).not.toContain('jo@example.com');
  });

  it("doesn't mention a GitHub user that doesn't exist", async () => {
    const { handle, gh } = setup(fakeGithub({ noUser: true }));
    await handle(request({ ...base, credit: { github: 'ghost-user' } }), env());
    const post = gh.calls.find(
      (c) => c.method === 'POST' && c.url.endsWith('/issues')
    )!;
    expect(post.body.body).toContain('Reported anonymously');
    expect(post.body.body).not.toContain('@ghost-user');
  });

  it('turns away files that are not what they say, missing or extra', async () => {
    const { handle } = setup();
    expect(
      (await handle(request({ ...base, images: 1 }, { 'image-1': PDF }), env()))
        .status
    ).toBe(422);
    expect(
      (await handle(request({ ...base, images: 2 }, { 'image-1': PNG }), env()))
        .status
    ).toBe(422);
    expect(
      (await handle(request(base, { 'image-1': PNG }), env())).status
    ).toBe(422);
    expect(
      (await handle(request({ ...base, summary: 'x' }), env())).status
    ).toBe(422);
  });

  it('allows 10 reports a day from one address; turned-away reports do not count', async () => {
    const { handle } = setup();
    const e = env();
    await handle(request({ ...base, summary: 'x' }), e); // invalid: not counted
    for (let i = 0; i < 10; i++)
      expect((await handle(request(base), e)).status).toBe(201);
    const over = await handle(request(base), e);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('Retry-After'))).toBe(12 * 3600);
    // Another address still can
    expect((await handle(request(base, {}, '5.6.7.8'), e)).status).toBe(201);
  });

  it('removes the pictures again if the issue cannot be posted', async () => {
    const { handle, gh } = setup(fakeGithub({ failIssue: true }));
    const res = await handle(
      request({ ...base, images: 1 }, { 'image-1': PNG }),
      env()
    );
    expect(res.status).toBe(502);
    const del = gh.calls.filter((c) => c.method === 'DELETE');
    expect(del).toHaveLength(1);
    expect(del[0].body.sha).toMatch(/^sha-/);
  }, 10000);

  it('removes what was saved when an upload fails', async () => {
    const { handle, gh } = setup(fakeGithub({ failUpload: true }));
    const res = await handle(
      request({ ...base, images: 2 }, { 'image-1': PNG, 'image-2': PNG }),
      env()
    );
    expect(res.status).toBe(502);
    expect(gh.calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
    expect(
      gh.calls.some((c) => c.url.endsWith('/issues') && c.method === 'POST')
    ).toBe(false);
  });

  it('adds "Same problem" reports as a comment, only on open issues', async () => {
    const { handle, gh } = setup();
    const res = await handle(request({ ...base, duplicateOf: 50 }), env());
    // (with when GitHub posted it: My reports shows only replies after)
    expect(await res.json()).toMatchObject({
      issue: 50,
      comment: true,
      commentedAt: '2026-12-02T12:00:01Z',
    });
    const c = gh.calls.find((x) => x.url.endsWith('/issues/50/comments'))!;
    expect(c.body.body).toMatch(
      /^\*\*Same problem, reported from the app:\*\*/
    );
    const closed = setup(fakeGithub({ closedIssue: true }));
    expect(
      (await closed.handle(request({ ...base, duplicateOf: 50 }), env())).status
    ).toBe(422);
  });

  it('pauses with the kill switch', async () => {
    const { handle } = setup();
    const res = await handle(request(base), env({ REPORTS_PAUSED: '1' }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ paused: true });
    const health = await handle(
      new Request('https://r/v1/health'),
      env({ REPORTS_PAUSED: '1' })
    );
    expect(await health.json()).toEqual({ ok: true, paused: true });
  });

  it("answers My reports' status and searches open issues", async () => {
    const { handle } = setup(fakeGithub({ closedIssue: true }));
    const s = await handle(
      new Request('https://r/v1/status?issues=12,404'),
      env()
    );
    expect(await s.json()).toEqual({
      issues: {
        12: {
          state: 'closed',
          reason: 'completed',
          milestone: '1.3.2',
          url: 'https://github.com/owner/paperwing/issues/12',
          closedAt: null,
        },
      },
    });
    const gh = fakeGithub();
    const { handle: h2 } = setup(gh);
    const q = await h2(
      new Request('https://r/v1/search?q=zoom%20%3Cscript%3E'),
      env()
    );
    expect(await q.json()).toEqual({
      issues: [{ number: 7, title: 'Zoom', url: 'u', comments: 2 }],
    });
    const searched = gh.calls.find((c) => c.url.includes('/search/issues'))!;
    expect(decodeURIComponent(searched.url)).toContain(
      'zoom script repo:owner/paperwing is:issue is:open'
    );
  });

  it('logs no names, emails or text', async () => {
    const { handle, logs } = setup();
    await handle(
      request({ ...base, credit: { name: 'Jane', email: 'j@x.io' } }),
      env()
    );
    expect(JSON.stringify(logs)).not.toMatch(/Jane|j@x\.io|black|1\.2\.3\.4/);
  });
});

/* The maintainer's replies (My reports) -------------------------------------- */

let commentId = 1000;
/** A GitHub issue comment */
const comment = (over: Partial<GithubComment> = {}): GithubComment => {
  const id = over.id ?? ++commentId;
  return {
    id,
    html_url: `https://github.com/owner/paperwing/issues/12#issuecomment-${id}`,
    body: 'Thanks, looking into it.',
    created_at: '2026-12-03T10:00:00Z',
    updated_at: '2026-12-03T10:00:00Z',
    author_association: 'OWNER',
    user: { login: 'maintainer', type: 'User' },
    ...over,
  };
};

/** A fake GitHub with issues that have comments */
function githubWithComments(
  issues: Record<number, GithubComment[]>,
  opts: {
    failComments?: boolean;
    /** A comment count from before newer comments came */
    counts?: Record<number, number>;
  } = {}
) {
  const calls: string[] = [];
  const fetch = async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const ok = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status });
    if (u.pathname.endsWith('/access_tokens'))
      return ok(
        {
          token: 'tok',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        },
        201
      );
    let m = u.pathname.match(/\/issues\/(\d+)\/comments$/);
    if (m) {
      if (opts.failComments) return ok({ message: 'rate limited' }, 403);
      const page = Number(u.searchParams.get('page') ?? 1);
      const per = Number(u.searchParams.get('per_page') ?? 30);
      return ok(
        (issues[Number(m[1])] ?? []).slice((page - 1) * per, page * per)
      );
    }
    m = u.pathname.match(/\/issues\/(\d+)$/);
    if (m && issues[Number(m[1])])
      return ok({
        state: 'open',
        state_reason: null,
        milestone: null,
        html_url: `https://github.com/owner/paperwing/issues/${m[1]}`,
        closed_at: null,
        comments: opts.counts?.[Number(m[1])] ?? issues[Number(m[1])].length,
      });
    return ok({ message: 'Not Found' }, 404);
  };
  return { fetch, calls };
}

/** Cloudflare's cache, in memory */
function memoryCache() {
  const store = new Map<string, Response>();
  return {
    store,
    match: async (k: string) => store.get(k)?.clone(),
    put: async (k: string, r: Response): Promise<void> => void store.set(k, r),
  };
}

describe("the maintainer's replies", () => {
  const status = async (
    gh: ReturnType<typeof githubWithComments>,
    query: string,
    more: Partial<Parameters<typeof createHandler>[0]> = {}
  ) => {
    const { handle } = setup({ calls: [], fetch: gh.fetch }, more);
    const res = await handle(
      new Request(`https://r/v1/status?${query}`),
      env()
    );
    expect(res.status).toBe(200);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the relay's JSON
    return ((await res.json()) as any).issues;
  };

  beforeEach(() => resetGithubCache());

  it('old apps (no replies=1) get the status as before, and cost no comment requests', async () => {
    const gh = githubWithComments({ 12: [comment()] });
    const issues = await status(gh, 'issues=12');
    expect(issues).toEqual({
      12: {
        state: 'open',
        reason: null,
        milestone: null,
        url: 'https://github.com/owner/paperwing/issues/12',
        closedAt: null,
      },
    });
    expect(gh.calls.some((c) => c.includes('/comments'))).toBe(false);
  });

  it("returns the maintainer's replies, oldest first; not bots, the relay, outsiders or marked comments", async () => {
    const gh = githubWithComments({
      12: [
        comment({
          id: 3,
          body: 'Second',
          created_at: '2026-12-04T10:00:00Z',
          updated_at: '2026-12-05T08:00:00Z',
          author_association: 'MEMBER',
          user: { login: 'helper', type: 'User' },
        }),
        comment({ id: 1, body: 'First' }),
        comment({
          id: 4,
          body: 'Same problem here',
          author_association: 'NONE',
          user: { login: 'someone', type: 'User' },
        }),
        comment({
          id: 5,
          body: 'Me too',
          author_association: 'CONTRIBUTOR',
          user: { login: 'dev', type: 'User' },
        }),
        comment({
          id: 6,
          body: '**Same problem, reported from the app:** x\n<!-- paperwing-report: r-abc234 -->',
          author_association: 'COLLABORATOR',
          user: { login: 'paperwing-reports[bot]', type: 'Bot' },
        }),
        comment({
          id: 7,
          body: 'Stale issue',
          user: { login: 'github-actions[bot]', type: 'Bot' },
        }),
        comment({
          id: 8,
          body: 'Release notes link <!-- paperwing-app: skip -->',
        }),
        comment({ id: 9, body: '<!-- only a hidden note -->' }),
        comment({
          id: 10,
          body: 'A collaborator',
          created_at: '2026-12-06T10:00:00Z',
          updated_at: '2026-12-06T10:00:00Z',
          author_association: 'COLLABORATOR',
          user: { login: 'collab', type: 'User' },
        }),
        comment({ id: 11, body: 'no user', user: null }),
      ],
    });
    const issues = await status(gh, 'issues=12&replies=1');
    expect(issues[12].state).toBe('open');
    expect(issues[12].comments).toBeUndefined();
    expect(issues[12].olderReplies).toBe(0);
    expect(issues[12].replies).toEqual([
      {
        id: 1,
        author: 'maintainer',
        createdAt: '2026-12-03T10:00:00Z',
        updatedAt: '2026-12-03T10:00:00Z',
        text: 'First',
        url: 'https://github.com/owner/paperwing/issues/12#issuecomment-1',
      },
      {
        id: 3,
        author: 'helper',
        createdAt: '2026-12-04T10:00:00Z',
        updatedAt: '2026-12-05T08:00:00Z',
        text: 'Second',
        url: 'https://github.com/owner/paperwing/issues/12#issuecomment-3',
      },
      {
        id: 10,
        author: 'collab',
        createdAt: '2026-12-06T10:00:00Z',
        updatedAt: '2026-12-06T10:00:00Z',
        text: 'A collaborator',
        url: 'https://github.com/owner/paperwing/issues/12#issuecomment-10',
      },
    ]);
    const asked = gh.calls.find((c) => c.includes('/comments'))!;
    expect(asked).toBe(
      'https://api.github.com/repos/owner/paperwing/issues/12/comments?per_page=100&page=1'
    );
  });

  it('asks GitHub nothing more for an issue without comments', async () => {
    const gh = githubWithComments({ 12: [] });
    const issues = await status(gh, 'issues=12&replies=1');
    expect(issues[12].replies).toEqual([]);
    expect(gh.calls.some((c) => c.includes('/comments'))).toBe(false);
  });

  it('reads the one page with the newest comments of a long issue, and keeps the newest ten', async () => {
    const many = Array.from({ length: 250 }, (_, i) =>
      comment({
        id: i + 1,
        body: `Reply ${i + 1}`,
        created_at: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString(),
        // (every other comment is someone else's)
        ...(i % 2
          ? {
              author_association: 'NONE',
              user: { login: 'other', type: 'User' },
            }
          : {}),
      })
    );
    const gh = githubWithComments({ 12: many });
    const issues = await status(gh, 'issues=12&replies=1');
    const asked = gh.calls
      .filter((c) => c.includes('/comments'))
      .map((c) => new URL(c).search);
    expect(asked).toEqual(['?per_page=100&page=3']);
    expect(issues[12].replies).toHaveLength(REPLY_LIMITS.replies);
    expect(issues[12].replies.at(-1).text).toBe('Reply 249');
    expect(issues[12].replies[0].text).toBe('Reply 231');
    // Older ones only as counted (15 more on page 3); pages 1 and 2 weren't
    // read, so "may be"
    expect(issues[12].olderReplies).toBe(15);
    expect(issues[12].earlierOnGithub).toBe(true);
  });

  it('picks a page size whose last page holds the newest 30 comments or more', () => {
    expect(newestPage(1)).toEqual({ perPage: 100, page: 1 });
    expect(newestPage(100)).toEqual({ perPage: 100, page: 1 });
    expect(newestPage(250)).toEqual({ perPage: 100, page: 3 });
    // 101: not 1 comment on page 2 of 100, but 30 on page 2 of 71
    expect(newestPage(101)).toEqual({ perPage: 71, page: 2 });
    let fallbacks = 0;
    for (let count = 101; count <= 20000; count++) {
      const at = newestPage(count);
      if (!at) {
        fallbacks++;
        continue;
      }
      const onLast = count - (at.page - 1) * at.perPage;
      expect(onLast).toBeGreaterThanOrEqual(30);
      expect(onLast).toBeLessThanOrEqual(at.perPage);
    }
    // (two pages only when no size fits: rare)
    expect(fallbacks).toBeLessThan(200);
  });

  it('reads on once when the count is older than the comments (a page fuller than it said)', async () => {
    const list = Array.from({ length: 130 }, (_, i) =>
      comment({
        id: i + 1,
        body: `Reply ${i + 1}`,
        created_at: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString(),
      })
    );
    const gh = githubWithComments({ 12: list }, { counts: { 12: 90 } });
    const issues = await status(gh, 'issues=12&replies=1');
    expect(
      gh.calls
        .filter((c) => c.includes('/comments'))
        .map((c) => new URL(c).search)
    ).toEqual(['?per_page=100&page=1', '?per_page=100&page=2']);
    expect(issues[12].replies.at(-1).text).toBe('Reply 130');
  });

  it('replies for the first 10 issues asked only (at most about 20 GitHub requests)', async () => {
    const issuesWith: Record<number, GithubComment[]> = {};
    for (let n = 1; n <= 20; n++)
      issuesWith[n] = [comment({ body: `On ${n}` })];
    const gh = githubWithComments(issuesWith);
    const ask = Array.from({ length: 20 }, (_, i) => i + 1).join(',');
    const issues = await status(gh, `issues=${ask}&replies=1`);
    const withReplies = Object.keys(issues).filter(
      (n) => 'replies' in issues[n]
    );
    expect(withReplies.map(Number)).toEqual(
      Array.from({ length: REPLIES_MAX_ISSUES }, (_, i) => i + 1)
    );
    expect(Object.keys(issues)).toHaveLength(20);
    expect(gh.calls.filter((c) => c.includes('/comments'))).toHaveLength(
      REPLIES_MAX_ISSUES
    );
  });

  it('an address asking too often gets the status without replies (keyed by a hash, not the address)', async () => {
    const keys: string[] = [];
    let allow = false;
    const REPLIES_LIMIT = {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: allow };
      },
    };
    const gh = githubWithComments({ 12: [comment()] });
    const { handle, logs } = setup({ calls: [], fetch: gh.fetch });
    const ask = () =>
      handle(
        new Request('https://r/v1/status?issues=12&replies=1', {
          headers: { 'CF-Connecting-IP': '9.8.7.6' },
        }),
        env({ REPLIES_LIMIT })
      ).then((r) => r.json() as Promise<{ issues: Record<string, object> }>);
    const limited = await ask();
    expect(limited.issues[12]).toMatchObject({ state: 'open' });
    expect('replies' in limited.issues[12]).toBe(false);
    expect(gh.calls.some((c) => c.includes('/comments'))).toBe(false);
    expect(keys[0]).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(logs)).not.toContain('9.8.7.6');
    allow = true;
    expect('replies' in (await ask()).issues[12]).toBe(true);
    // Older apps (no replies=1) aren't counted at all
    keys.length = 0;
    await handle(
      new Request('https://r/v1/status?issues=12'),
      env({ REPLIES_LIMIT })
    );
    expect(keys).toEqual([]);
  });

  it('names issues no longer on GitHub, for apps that read replies only', async () => {
    const gh = githubWithComments({ 12: [comment()] });
    const { handle } = setup({ calls: [], fetch: gh.fetch });
    const res = await handle(
      new Request('https://r/v1/status?issues=12,404&replies=1'),
      env()
    );
    const body = (await res.json()) as { issues: object; gone?: number[] };
    expect(body.gone).toEqual([404]);
    expect(Object.keys(body.issues)).toEqual(['12']);
    const old = await handle(
      new Request('https://r/v1/status?issues=12,404'),
      env()
    );
    expect('gone' in ((await old.json()) as object)).toBe(false);
  });

  it('cuts a long reply and says so, with the link to the rest', async () => {
    const gh = githubWithComments({
      12: [comment({ id: 2, body: 'word '.repeat(1000) })],
    });
    const [r] = (await status(gh, 'issues=12&replies=1'))[12].replies;
    expect(r.truncated).toBe(true);
    expect(Array.from(r.text).length).toBeLessThanOrEqual(REPLY_LIMITS.chars);
    expect(r.text.endsWith('word…')).toBe(true);
    expect(r.url).toContain('#issuecomment-2');
  });

  it("keeps the status when the replies can't be read (the app keeps what it knew)", async () => {
    const gh = githubWithComments({ 12: [comment()] }, { failComments: true });
    const issues = await status(gh, 'issues=12&replies=1');
    expect(issues[12].state).toBe('open');
    expect('replies' in issues[12]).toBe(false);
  });

  it('keeps replies as long as the status, and reads them again once there is a new comment', async () => {
    const cache = memoryCache();
    const list = [comment({ id: 1, body: 'One' })];
    const gh = githubWithComments({ 12: list });
    const ask = () => status(gh, 'issues=12&replies=1', { cache });
    expect(
      (await ask())[12].replies.map((r: { text: string }) => r.text)
    ).toEqual(['One']);
    const first = gh.calls.length;
    await ask();
    expect(gh.calls.length - first).toBeLessThanOrEqual(1); // (the token at most)
    // Ten minutes on, the status is read again: a new comment, new replies
    list.push(
      comment({ id: 2, body: 'Two', created_at: '2026-12-04T00:00:00Z' })
    );
    cache.store.delete('https://relay.cache/status/paperwing/12');
    expect(
      (await ask())[12].replies.map((r: { text: string }) => r.text)
    ).toEqual(['One', 'Two']);
    expect(
      [...cache.store.keys()].filter((k) => k.includes('/replies/'))
    ).toEqual([
      'https://relay.cache/replies/paperwing/12?comments=1',
      'https://relay.cache/replies/paperwing/12?comments=2',
    ]);
  });

  it('reads replies even for a status kept by the relay before replies existed', async () => {
    const cache = memoryCache();
    await cache.put(
      'https://relay.cache/status/paperwing/12',
      new Response(
        JSON.stringify({
          state: 'open',
          reason: null,
          milestone: null,
          url: 'u',
          closedAt: null,
        })
      )
    );
    const gh = githubWithComments({ 12: [comment({ body: 'Old cache' })] });
    const issues = await status(gh, 'issues=12&replies=1', { cache });
    expect(issues[12].replies[0].text).toBe('Old cache');
  });
});

describe('replies as plain text', () => {
  it('drops markdown: emphasis, headings, lists, quotes, rules, tables', () => {
    expect(
      replyText(
        [
          '## Fixed',
          '',
          'This is **fixed** in _1.3.2_, ~~maybe~~ *surely*.',
          '',
          '- one',
          '* two',
          '- [x] done',
          '- [ ] to do',
          '',
          '> You said',
          '>> it broke',
          '',
          '---',
          '| a | b |',
          '| --- | :-: |',
          '| 1 | 2 |',
        ].join('\n')
      )
    ).toBe(
      [
        'Fixed',
        '',
        'This is fixed in 1.3.2, maybe surely.',
        '',
        '• one',
        '• two',
        '☑ done',
        '☐ to do',
        '',
        '│ You said',
        '│ │ it broke',
        '',
        '| a | b |',
        '',
        '| 1 | 2 |',
      ].join('\n')
    );
  });

  it('keeps links as text and address, pictures as "(picture)", code as written', () => {
    expect(
      replyText(
        'Try [the new build](https://github.com/o/r/releases/tag/v1.3.2 "title") or <https://paperwingapp.com>.\n' +
          '![screenshot](https://github.com/user-attachments/x.png)\n' +
          'See https://example.com/__init__ and `a <b> **c**`.\n' +
          '```js\nconst x = "<script>" && **y**;\n```\n' +
          'snake_case_name stays, 2 * 3 * 4 too, and \\*stars\\*.'
      )
    ).toBe(
      'Try the new build (https://github.com/o/r/releases/tag/v1.3.2) or https://paperwingapp.com.\n' +
        '(picture)\n' +
        'See https://example.com/__init__ and a <b> **c**.\n' +
        'const x = "<script>" && **y**;\n' +
        'snake_case_name stays, 2 * 3 * 4 too, and *stars*.'
    );
  });

  it('neutralises hostile markup: tags go, entities read once, nothing hidden', () => {
    const hostile = [
      '<script>alert(1)</script>Hi<img src=x onerror="alert(2)">',
      '<<b>script>alert(3)</<i>script>',
      '<a href="javascript:alert(4)">click</a> &lt;b&gt;bold&lt;/b&gt; &amp;lt; &#60;i&#62; &#0; &#x202E;',
      '<details><summary>More</summary>Hidden?</details>',
      'a < b > c, 1 <2 and x->y',
      '<iframe src="https://evil.example"></iframe><style>body{}</style>',
      '\u202eevil\u202c \u0007bell',
      // (one left open hides the rest, as on GitHub)
      '<!-- secret --> visible <!-- open forever',
      'hidden too',
    ].join('\n');
    const t = replyText(hostile);
    // As text, never markup: whatever angle brackets are left are words
    expect(t).not.toMatch(/<(script|img|iframe|a |style)/i);
    expect(t).toContain('alert(1)Hi(picture)');
    expect(t).toContain('\nalert(3)\n');
    expect(t).toContain('click <b>bold</b> &lt; <i>');
    expect(t).toContain('More\nHidden?');
    expect(t).toContain('visible');
    expect(t).not.toContain('secret');
    expect(t).not.toContain('hidden too');
    expect(t).toContain('a < b > c, 1 <2 and x->y');
    // eslint-disable-next-line no-control-regex
    expect(t).not.toMatch(/[\u202a-\u202e\u2066-\u2069\u0000-\u0008]/);
    expect(t).toContain('evil bell');
  });

  it('reads 20 issues of 10 worst-case replies in well under half a second', () => {
    const n = REPLY_LIMITS.source;
    const worst = [
      '['.repeat(n),
      '![a]('.repeat(n / 5),
      '[a](b "'.repeat(n / 7),
      '<a'.repeat(n / 2),
      '<<b>'.repeat(n / 4),
      '> '.repeat(n / 2),
      '*a'.repeat(n / 2),
      '_a_ '.repeat(n / 4),
      '&#x41;'.repeat(n / 6),
      '``a'.repeat(n / 3),
    ];
    const t0 = performance.now();
    for (let issue = 0; issue < 20; issue++)
      maintainerReplies(
        worst.map((body, i) => comment({ id: issue * 100 + i + 1, body }))
      );
    const ms = performance.now() - t0;
    console.log(`     20 × 10 worst-case replies: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(500);
  });

  it('reads pathological text quickly (a Worker has little CPU time)', () => {
    const n = REPLY_LIMITS.source;
    for (const bad of [
      '*'.repeat(n),
      '_a'.repeat(n / 2),
      '['.repeat(n),
      '[a]('.repeat(n / 4),
      '<a'.repeat(n / 2),
      '<'.repeat(n),
      '<!--'.repeat(n / 4),
      '&#'.repeat(n / 2),
      '`'.repeat(n),
      '> '.repeat(n / 2),
      '<<b>'.repeat(n / 4),
    ]) {
      const t0 = performance.now();
      replyText(bad);
      expect(performance.now() - t0).toBeLessThan(250);
    }
  });

  it('cuts at a word, with an ellipsis', () => {
    expect(cutText('short')).toEqual({ text: 'short', truncated: false });
    const cut = cutText('alpha beta gamma delta', 20);
    expect(cut).toEqual({ text: 'alpha beta gamma…', truncated: true });
    expect(cutText('x'.repeat(30), 10).text).toBe(`${'x'.repeat(9)}…`);
  });

  it('marks a reply cut when its markdown was longer than what is read', () => {
    const body = `${'a '.repeat(REPLY_LIMITS.source / 2)}tail`;
    const { replies } = maintainerReplies([comment({ body })]);
    expect(replies[0].truncated).toBe(true);
    expect(replies[0].text.endsWith('…')).toBe(true);
  });
});

describe("the reporter's replies", () => {
  const NOW = Date.parse('2026-12-02T12:00:00Z');
  /** A fake GitHub for replies: issue 7 open, 8 closed 10 days ago, 9
   *  closed 40 days ago, 10 locked, 404 gone, 11 a pull request */
  function replyGithub(opts: { failComment?: number } = {}) {
    const calls: Call[] = [];
    let failures = opts.failComment ?? 0;
    const fetch = async (url: string, init: FetchInit = {}) => {
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      const auth = String(
        (init.headers as Record<string, string>)?.Authorization ?? ''
      );
      calls.push({ method, url, auth, body });
      const ok = (b: unknown, status = 200) =>
        new Response(JSON.stringify(b), { status });
      const u = new URL(url);
      let m: RegExpMatchArray | null;
      if (/\/access_tokens$/.test(u.pathname))
        return ok(
          {
            token: 'tok-9001',
            expires_at: new Date(NOW + 3600_000).toISOString(),
          },
          201
        );
      if (
        method === 'POST' &&
        (m = u.pathname.match(/\/issues\/(\d+)\/comments$/))
      ) {
        if (failures-- > 0) return ok({}, 502);
        return ok(
          {
            id: 777,
            html_url: `https://github.com/owner/paperwing/issues/${m[1]}#issuecomment-777`,
            created_at: '2026-12-02T12:00:02Z',
          },
          201
        );
      }
      if ((m = u.pathname.match(/\/issues\/(\d+)$/))) {
        const n = Number(m[1]);
        if (n === 404) return ok({}, 404);
        const days = (d: number) =>
          new Date(NOW - d * 86_400_000).toISOString();
        return ok({
          state: n === 8 || n === 9 ? 'closed' : 'open',
          closed_at: n === 8 ? days(10) : n === 9 ? days(40) : null,
          locked: n === 10,
          ...(n === 11 ? { pull_request: {} } : {}),
        });
      }
      return ok({}, 404);
    };
    return { fetch, calls };
  }
  const replySetup = (gh = replyGithub()) => {
    const logs: Record<string, unknown>[] = [];
    const handle = createHandler({
      fetch: gh.fetch,
      now: () => NOW,
      random: (n) => new Uint8Array(n).map((_, i) => i * 7),
      log: (e) => void logs.push(e),
    });
    return { handle, gh, logs };
  };
  const tokenFor = (issue: number, reportId = 'r-abc234', e = env()) =>
    replyToken(
      e.REPLY_SECRET || e.IP_SALT,
      `${e.REPO_OWNER}/${e.ISSUES_REPO}`,
      issue,
      reportId
    );
  const post = (body: unknown, ip = '1.2.3.4') =>
    new Request('https://report.example/v1/replies', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    });
  const comments = (gh: { calls: Call[] }) =>
    gh.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/comments'));

  it('a report hands back a reply token that is the one the relay expects for it', async () => {
    const { handle } = setup();
    const e = env();
    const r = (await (await handle(request(base), e)).json()) as {
      issue: number;
      reportId: string;
      replyToken: string;
    };
    expect(r.replyToken).toBe(await tokenFor(r.issue, r.reportId, e));
    // "Same problem": the token is for the issue it was added to
    const { handle: h2 } = setup();
    const d = (await (
      await h2(request({ ...base, duplicateOf: 50 }), e)
    ).json()) as {
      issue: number;
      reportId: string;
      replyToken: string;
    };
    expect(d.issue).toBe(50);
    expect(d.replyToken).toBe(await tokenFor(50, d.reportId, e));
  });

  it('tokens depend on the issue, the report, the repository and the key', async () => {
    const a = await tokenFor(7);
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await tokenFor(7)).toBe(a);
    expect(await tokenFor(8)).not.toBe(a);
    expect(await tokenFor(7, 'r-abc235')).not.toBe(a);
    expect(
      await tokenFor(7, 'r-abc234', env({ ISSUES_REPO: 'other' }))
    ).not.toBe(a);
    expect(await tokenFor(7, 'r-abc234', env({ IP_SALT: 'pepper' }))).not.toBe(
      a
    );
    expect(await tokenFor(7, 'r-abc234', env({ REPLY_SECRET: 'k' }))).not.toBe(
      a
    );
    expect(sameToken(a, a)).toBe(true);
    expect(sameToken(a, a.slice(0, -1) + (a.endsWith('A') ? 'B' : 'A'))).toBe(
      false
    );
    expect(sameToken(a, a.slice(1))).toBe(false);
  });

  it('posts the reply on the issue, quoted, safe, marked, with the issues App', async () => {
    const { handle, gh, logs } = replySetup();
    const res = await handle(
      post({
        issue: 7,
        reportId: 'r-abc234',
        token: await tokenFor(7),
        text: '  It happens on 2.2.0.\n\nSee <img src=x onerror=alert(1)> and ping @someone **bold**  ',
      }),
      env()
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      id: 777,
      url: 'https://github.com/owner/paperwing/issues/7#issuecomment-777',
      createdAt: '2026-12-02T12:00:02Z',
    });
    const [c] = comments(gh);
    expect(c.url).toBe(
      'https://api.github.com/repos/owner/paperwing/issues/7/comments'
    );
    expect(c.auth).toBe('Bearer tok-9001');
    const body: string = c.body.body;
    expect(body).toMatch(
      /^\*\*Reply from the reporter, sent from the app:\*\*\n\n> It happens on 2\.2\.0\.\n>\n> See &lt;img/
    );
    expect(body).not.toContain('<img');
    expect(body).toContain('@⁠someone');
    expect(body).toContain('<!-- paperwing-reply: r-abc234 -->');
    // The token asked for is for writing issues on Paperwing only
    const tok = gh.calls.find((x) => x.url.endsWith('/access_tokens'))!;
    expect(tok.body).toEqual({
      repositories: ['paperwing'],
      permissions: { issues: 'write' },
    });
    // No words in the log
    expect(JSON.stringify(logs)).not.toContain('happens');
    // The relay's own reply comment is never shown as the maintainer's
    expect(
      maintainerReplies([
        {
          id: 777,
          html_url: 'u',
          body,
          created_at: '2026-12-02T12:00:02Z',
          updated_at: '2026-12-02T12:00:02Z',
          author_association: 'OWNER',
          user: { login: 'rohanvijaykumar', type: 'User' },
        },
      ]).replies
    ).toEqual([]);
  });

  it('turns away a wrong, missing or other report’s token, and posts nothing', async () => {
    const { handle, gh } = replySetup();
    const good = await tokenFor(7);
    const cases: [unknown, number][] = [
      [
        { issue: 7, reportId: 'r-abc234', token: await tokenFor(8), text: 'x' },
        403,
      ],
      [{ issue: 7, reportId: 'r-abc235', token: good, text: 'x' }, 403],
      [
        {
          issue: 7,
          reportId: 'r-abc234',
          token: good.slice(0, -1) + (good.endsWith('A') ? 'B' : 'A'),
          text: 'x',
        },
        403,
      ],
      [{ issue: 7, reportId: 'r-abc234', text: 'x' }, 422],
      [{ issue: 7, reportId: 'r-abc234', token: 'short', text: 'x' }, 422],
      [{ issue: 7, reportId: 'R-ABC234', token: good, text: 'x' }, 422],
      [{ issue: -7, reportId: 'r-abc234', token: good, text: 'x' }, 422],
      [{ issue: '7', reportId: 'r-abc234', token: good, text: 'x' }, 422],
      ['not json', 400],
      [[], 422],
    ];
    for (const [body, code] of cases) {
      const res = await handle(post(body), env());
      expect([JSON.stringify(body), res.status]).toEqual([
        JSON.stringify(body),
        code,
      ]);
      expect((await res.json()).error).toBeTruthy();
    }
    expect(comments(gh)).toHaveLength(0);
    // (and a wrong token costs no GitHub request at all)
    expect(gh.calls).toHaveLength(0);
  });

  it('empty or too long: says so', async () => {
    const { handle, gh } = replySetup();
    const token = await tokenFor(7);
    const empty = await handle(
      post({ issue: 7, reportId: 'r-abc234', token, text: ' \n ' }),
      env()
    );
    expect(empty.status).toBe(422);
    expect((await empty.json()).error).toBe('Write a reply first.');
    const long = await handle(
      post({
        issue: 7,
        reportId: 'r-abc234',
        token,
        text: 'é'.repeat(REPORTER_REPLY_LIMITS.chars + 1),
      }),
      env()
    );
    expect(long.status).toBe(422);
    expect((await long.json()).error).toMatch(/at most 2,000 characters/);
    // 2,000 characters (not UTF-16 units: emoji count once) go
    const ok = await handle(
      post({
        issue: 7,
        reportId: 'r-abc234',
        token,
        text: '😀'.repeat(REPORTER_REPLY_LIMITS.chars),
      }),
      env()
    );
    expect(ok.status).toBe(201);
    const big = await handle(post('x'.repeat(40 * 1024)), env());
    expect(big.status).toBe(413);
    expect(comments(gh)).toHaveLength(1);
    expect(
      replyProblem({ issue: 7, reportId: 'r-abc234', token, text: 'fine' })
    ).toBeNull();
  });

  it('closed: takes replies for 30 days; locked, gone or a pull request: says so', async () => {
    const { handle, gh } = replySetup();
    const send = async (issue: number) => {
      const res = await handle(
        post({
          issue,
          reportId: 'r-abc234',
          token: await tokenFor(issue),
          text: 'More info',
        }),
        env()
      );
      return { status: res.status, body: await res.json() };
    };
    expect((await send(8)).status).toBe(201);
    const old = await send(9);
    expect(old).toMatchObject({ status: 422, body: { closed: true } });
    expect(old.body.error).toMatch(/closed more than 30 days ago/);
    expect(await send(10)).toMatchObject({
      status: 422,
      body: { closed: true },
    });
    expect(await send(404)).toMatchObject({
      status: 422,
      body: { gone: true, error: 'This issue is no longer on GitHub.' },
    });
    expect((await send(11)).status).toBe(422);
    expect(comments(gh).map((c) => c.url.split('/issues/')[1])).toEqual([
      '8/comments',
    ]);
  });

  it('counts against the daily limit (only replies that get through), and honours the kill switch and blocks', async () => {
    const { handle } = replySetup();
    const e = env({ DAILY_LIMIT: '2' });
    const body = async (issue = 7) => ({
      issue,
      reportId: 'r-abc234',
      token: await tokenFor(issue),
      text: 'More',
    });
    // (a refused one doesn't count)
    expect((await handle(post(await body(9)), e)).status).toBe(422);
    expect((await handle(post(await body()), e)).status).toBe(201);
    expect((await handle(post(await body()), e)).status).toBe(201);
    const third = await handle(post(await body()), e);
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('Retry-After'))).toBeGreaterThan(0);
    // another address may
    expect((await handle(post(await body(), '5.6.7.8'), e)).status).toBe(201);
    const paused = await handle(
      post(await body()),
      env({ REPORTS_PAUSED: '1' })
    );
    expect(paused.status).toBe(503);
    expect(await paused.json()).toMatchObject({ paused: true });
  });

  it('GitHub failing: tries again, then says so', async () => {
    const flaky = replySetup(replyGithub({ failComment: 2 }));
    const token = await tokenFor(7);
    const res = await flaky.handle(
      post({ issue: 7, reportId: 'r-abc234', token, text: 'x' }),
      env()
    );
    expect(res.status).toBe(201);
    const down = replySetup(replyGithub({ failComment: 9 }));
    const res2 = await down.handle(
      post({ issue: 7, reportId: 'r-abc234', token, text: 'x' }),
      env()
    );
    expect(res2.status).toBe(502);
    expect(comments(down.gh)).toHaveLength(3);
  });

  it('buildReply quotes every line and keeps blank ones', () => {
    expect(buildReply('a\n\nb', 'r-abc234')).toBe(
      '**Reply from the reporter, sent from the app:**\n\n> a\n>\n> b\n\n---\n`r-abc234`\n<!-- paperwing-reply: r-abc234 -->'
    );
  });
});
