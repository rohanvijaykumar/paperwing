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
import { createHandler, sniff, type Env } from '../../relay/src/handler';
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
    expect(await res.json()).toMatchObject({ issue: 50, comment: true });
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
