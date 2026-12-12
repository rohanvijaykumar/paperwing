/**
 * The relay: takes a report from the app, checks it, saves its pictures to
 * the media repository and posts the issue on Paperwing's repository, as two
 * GitHub Apps (one may only post issues on Paperwing, the other may only
 * write to the media repository). It keeps nothing: no report text, names,
 * emails or addresses are stored or logged. PLAN-BUG-REPORTS.md, section 10.
 *
 *   POST /v1/reports        a report (multipart: "report" JSON + files)
 *   GET  /v1/status?issues= the state of up to 20 issues (My reports), and
 *                           with &replies=1 the maintainer's replies
 *   GET  /v1/search?q=      open issues matching a summary ("Is it one of these?")
 *   POST /v1/replies        the reporter's reply to the maintainer (JSON:
 *                           issue, reportId, token, text), as a comment
 *   GET  /v1/health         { ok, paused }
 *   GET  /v/<y>/<m>/<id>/recording.mp4   a report's recording, played
 */
import {
  type AppCredentials,
  type FetchFn,
  GithubError,
  base64,
  github,
  installationToken,
} from './github';
import {
  LIMITS,
  type ReportInput,
  type ReportMedia,
  buildComment,
  buildIssue,
  githubName,
  newReportId,
  problems,
} from './report';
import { type GithubComment, type Reply, maintainerReplies } from './replies';
import {
  REPLY_LIMITS,
  type ReplyInput,
  buildReply,
  replyProblem,
  replyToken,
  sameToken,
} from './reply';

/** An issue's replies, as /v1/status adds them */
interface IssueReplies {
  replies: Reply[];
  /** Older replies counted among the comments read, not shown */
  olderReplies: number;
  /** Earlier comments weren't read: there may be more replies on GitHub */
  earlierOnGithub?: true;
}

/** The bits of Cloudflare's KV the relay uses (counters) */
export interface CounterStore {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
}

export interface Env {
  REPO_OWNER: string;
  ISSUES_REPO: string;
  MEDIA_REPO: string;
  MEDIA_BRANCH?: string;
  ISSUES_APP_ID: string;
  ISSUES_APP_KEY: string;
  ISSUES_INSTALLATION_ID: string;
  MEDIA_APP_ID: string;
  MEDIA_APP_KEY: string;
  MEDIA_INSTALLATION_ID: string;
  /** Mixed into the hash of an address before it's counted */
  IP_SALT: string;
  LIMITS: CounterStore;
  /** "1": reports are paused (the app offers GitHub instead) */
  REPORTS_PAUSED?: string;
  DAILY_LIMIT?: string;
  HOURLY_LIMIT?: string;
  /** Hashes of addresses that may not send (comma-separated) */
  BLOCKED?: string;
  /**
   * How a recording is linked: "relay" (the default: played from this
   * relay, /v/…), "blob" (GitHub's file page) or "raw" (a download)
   */
  VIDEO_LINK?: string;
  /** Cloudflare's rate limiter for status with replies, per address
   *  (wrangler.toml [[ratelimits]]); without it, no limit but the caps */
  REPLIES_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  /** The key of reporters' reply tokens (reply.ts); without it, IP_SALT */
  REPLY_SECRET?: string;
}

/** The key reply tokens are made with */
const replySecret = (env: Env) =>
  env.REPLY_SECRET?.trim() || env.IP_SALT.trim();

/** Status with replies: replies for at most this many issues a request
 *  (the first ones asked: the app asks newest first) */
export const REPLIES_MAX_ISSUES = 10;

/**
 * The page of an issue's comments (oldest first) that holds the newest at
 * least 30 of them, in one request: a page size from 100 down to 50 whose
 * last page is that full. Null: none fits (two pages of 100 are read).
 */
export function newestPage(
  count: number
): { perPage: number; page: number } | null {
  if (count <= 100) return { perPage: 100, page: 1 };
  for (let perPage = 100; perPage >= 50; perPage--) {
    const rest = count % perPage;
    if (rest === 0 || rest >= 30)
      return { perPage, page: Math.ceil(count / perPage) };
  }
  return null;
}

export interface Deps {
  fetch: FetchFn;
  now: () => number;
  random: (n: number) => Uint8Array;
  /** Emails the maintainer (only for reports with an email address) */
  sendEmail?: (subject: string, text: string) => Promise<void>;
  /** Responses kept for a while (Cloudflare's cache), keyed by URL */
  cache?: {
    match(key: string): Promise<Response | undefined>;
    put(key: string, res: Response): Promise<void>;
  };
  log?: (entry: Record<string, unknown>) => void;
}

const json = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

/* Files ---------------------------------------------------------------------- */

export type Kind = 'png' | 'jpeg' | 'webp' | 'gif' | 'mp4' | 'webm';

/** What a file is, by its first bytes (never by its name) */
export function sniff(b: Uint8Array): Kind | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  const ascii = (i: number, s: string) =>
    [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp';
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'gif';
  if (ascii(4, 'ftyp')) return 'mp4';
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return 'webm';
  return null;
}

const IMAGE_KINDS: Kind[] = ['png', 'jpeg', 'webp', 'gif'];
const VIDEO_KINDS: Kind[] = ['mp4', 'webm'];
const EXT: Record<Kind, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  mp4: 'mp4',
  webm: 'webm',
};

interface Upload {
  path: string;
  bytes: Uint8Array;
}

/* Limits --------------------------------------------------------------------- */

async function hashAddress(ip: string, salt: string): Promise<string> {
  const d = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${salt}:${ip}`)
  );
  return [...new Uint8Array(d).slice(0, 8)]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

/** Counts a report against the address's daily limit and everyone's hourly
 *  one; null if it may go, else the seconds until it may */
async function overLimit(
  env: Env,
  who: string,
  nowMs: number
): Promise<number | null> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const hour = new Date(nowMs).toISOString().slice(0, 13);
  const dayKey = `d:${day}:${who}`;
  const hourKey = `h:${hour}`;
  const [dayCount, hourCount] = await Promise.all([
    env.LIMITS.get(dayKey),
    env.LIMITS.get(hourKey),
  ]);
  const daily = Number(env.DAILY_LIMIT) || 10;
  const hourly = Number(env.HOURLY_LIMIT) || 60;
  if (Number(dayCount) >= daily) {
    const midnight = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
    return Math.ceil((midnight - nowMs) / 1000);
  }
  if (Number(hourCount) >= hourly) return 600;
  await Promise.all([
    env.LIMITS.put(dayKey, String(Number(dayCount) + 1), {
      expirationTtl: 2 * 86_400,
    }),
    env.LIMITS.put(hourKey, String(Number(hourCount) + 1), {
      expirationTtl: 2 * 3_600,
    }),
  ]);
  return null;
}

/* The handler ---------------------------------------------------------------- */

export function createHandler(deps: Deps) {
  const log = deps.log ?? ((e) => console.log(JSON.stringify(e)));

  // (secrets piped into wrangler keep the shell's trailing newline)
  const issuesApp = (env: Env): AppCredentials => ({
    appId: env.ISSUES_APP_ID.trim(),
    privateKey: env.ISSUES_APP_KEY.trim(),
    installationId: env.ISSUES_INSTALLATION_ID.trim(),
  });
  const mediaApp = (env: Env): AppCredentials => ({
    appId: env.MEDIA_APP_ID.trim(),
    privateKey: env.MEDIA_APP_KEY.trim(),
    installationId: env.MEDIA_INSTALLATION_ID.trim(),
  });
  const issuesToken = (env: Env, write = false) =>
    installationToken(
      deps.fetch,
      issuesApp(env),
      env.ISSUES_REPO,
      { issues: write ? 'write' : 'read' },
      deps.now()
    );
  const mediaToken = (env: Env) =>
    installationToken(
      deps.fetch,
      mediaApp(env),
      env.MEDIA_REPO,
      { contents: 'write' },
      deps.now()
    );

  async function cached(
    key: string,
    seconds: number,
    make: () => Promise<Response>
  ): Promise<Response> {
    const hit = await deps.cache?.match(key);
    if (hit) return hit;
    const res = await make();
    if (res.ok && deps.cache) {
      const copy = new Response(await res.clone().text(), res);
      copy.headers.set('Cache-Control', `max-age=${seconds}`);
      await deps.cache.put(key, copy);
    }
    return res;
  }

  async function report(request: Request, env: Env): Promise<Response> {
    const length = Number(request.headers.get('Content-Length') || 0);
    if (length > LIMITS.totalBytes + 64 * 1024)
      return json(413, { error: 'The report is too large.' });
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const who = await hashAddress(ip, env.IP_SALT.trim());
    if ((env.BLOCKED ?? '').split(',').includes(who))
      return json(403, { error: 'Reports from this address are blocked.' });

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json(400, { error: 'The report could not be read.' });
    }
    let input: ReportInput;
    try {
      input = JSON.parse(String(form.get('report') ?? ''));
    } catch {
      return json(400, { error: 'The report could not be read.' });
    }
    const issues = problems(input);
    if (issues.length) return json(422, { error: issues[0], problems: issues });

    // The files: as many as the report says, each the kind and size allowed
    const reportId = newReportId(deps.random);
    const d = new Date(deps.now());
    const dir = `reports/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${reportId}`;
    const uploads: Upload[] = [];
    let total = 0;
    const take = async (
      field: string,
      kinds: Kind[],
      max: number,
      name: string
    ): Promise<string | null> => {
      const f = form.get(field);
      if (!f || typeof f === 'string') return 'missing';
      if (f.size > max) return 'too large';
      const bytes = new Uint8Array(await f.arrayBuffer());
      const kind = sniff(bytes);
      if (!kind || !kinds.includes(kind)) return 'not allowed';
      total += bytes.length;
      uploads.push({ path: `${dir}/${name}.${EXT[kind]}`, bytes });
      return null;
    };
    for (let i = 1; i <= input.images; i++) {
      const bad = await take(
        `image-${i}`,
        IMAGE_KINDS,
        LIMITS.imageBytes,
        `screenshot-${i}`
      );
      if (bad) return json(422, { error: `Screenshot ${i}: ${bad}.` });
    }
    if (input.video) {
      const bad =
        (await take('video', VIDEO_KINDS, LIMITS.videoBytes, 'recording')) ??
        (await take('poster', IMAGE_KINDS, LIMITS.posterBytes, 'poster'));
      if (bad) return json(422, { error: `The recording: ${bad}.` });
    }
    const allowed = new Set(['report', 'video', 'poster']);
    for (let i = 1; i <= input.images; i++) allowed.add(`image-${i}`);
    for (const key of form.keys())
      if (!allowed.has(key))
        return json(422, { error: 'The report has files it shouldn’t.' });
    if (total > LIMITS.totalBytes)
      return json(413, { error: 'The report is too large.' });

    // Only now count it (a report the checks turned away doesn't use one up)
    const wait = await overLimit(env, who, deps.now());
    if (wait !== null)
      return json(
        429,
        { error: 'Too many reports from here today.', retryAfter: wait },
        { 'Retry-After': String(wait) }
      );

    let token: string;
    try {
      token = await issuesToken(env, true);
    } catch (err) {
      log({ reportId, outcome: 'issues token failed', status: status(err) });
      return json(502, { error: 'GitHub can’t be reached right now.' });
    }

    // A GitHub username is only mentioned if that account exists
    let gh = githubName(input.credit?.github);
    if (gh) {
      try {
        await github(
          deps.fetch,
          token,
          'GET',
          `/users/${encodeURIComponent(gh)}`
        );
      } catch {
        gh = '';
      }
    }

    // "Same problem": that issue has to exist, be open and be an issue
    if (input.duplicateOf) {
      try {
        const target = await github<{ state: string; pull_request?: unknown }>(
          deps.fetch,
          token,
          'GET',
          `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${input.duplicateOf}`
        );
        if (target.state !== 'open' || target.pull_request)
          return json(422, { error: 'That issue is closed.' });
      } catch (err) {
        return json(status(err) === 404 ? 422 : 502, {
          error:
            status(err) === 404
              ? 'That issue doesn’t exist.'
              : 'GitHub can’t be reached right now.',
        });
      }
    }

    // The pictures, one after another (GitHub asks for no parallel writes)
    const branch = env.MEDIA_BRANCH || 'main';
    const saved: { path: string; sha: string }[] = [];
    if (uploads.length) {
      let mtoken: string;
      try {
        mtoken = await mediaToken(env);
        for (const u of uploads) {
          const res = await github<{ content: { sha: string } }>(
            deps.fetch,
            mtoken,
            'PUT',
            `/repos/${env.REPO_OWNER}/${env.MEDIA_REPO}/contents/${u.path}`,
            {
              message: `Report ${reportId}`,
              content: base64(u.bytes),
              branch,
            }
          );
          saved.push({ path: u.path, sha: res.content.sha });
        }
      } catch (err) {
        log({ reportId, outcome: 'upload failed', status: status(err) });
        await removeFiles(env, saved, reportId);
        return json(502, {
          error: 'The pictures couldn’t be saved. Try again.',
        });
      }
    }
    const fileUrl = (path: string, raw: boolean) =>
      `https://github.com/${env.REPO_OWNER}/${env.MEDIA_REPO}/blob/${branch}/${path}${raw ? '?raw=true' : ''}`;
    // GitHub's pages don't play an MP4 (its file page has no player, raw
    // is a download), so by default the recording is played from here
    const videoUrl = (path: string) =>
      env.VIDEO_LINK === 'blob' || env.VIDEO_LINK === 'raw'
        ? fileUrl(path, env.VIDEO_LINK === 'raw')
        : `${new URL(request.url).origin}/v/${path.replace(/^reports\//, '')}`;
    const byName = (name: string) =>
      uploads.find((u) => u.path.slice(dir.length + 1).startsWith(`${name}.`));
    const media: ReportMedia = {
      images: Array.from({ length: input.images }, (_, i) => ({
        url: fileUrl(byName(`screenshot-${i + 1}`)!.path, true),
        alt: `Screenshot ${i + 1}`,
      })),
      video: input.video
        ? {
            url: videoUrl(byName('recording')!.path),
            poster: fileUrl(byName('poster')!.path, true),
            seconds: input.video.seconds,
          }
        : undefined,
    };

    // The issue (or the comment), tried up to three times
    let result: {
      number: number;
      url: string;
      comment?: boolean;
      /** When GitHub says the "Same problem" comment was posted (My
       *  reports shows only replies after it) */
      commentedAt?: string;
    } | null = null;
    for (let attempt = 0; attempt < 3 && !result; attempt++) {
      try {
        if (input.duplicateOf) {
          const c = await github<{ html_url: string; created_at?: string }>(
            deps.fetch,
            token,
            'POST',
            `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${input.duplicateOf}/comments`,
            { body: buildComment(input, media, reportId, gh || undefined) }
          );
          result = {
            number: input.duplicateOf,
            url: c.html_url,
            comment: true,
            commentedAt: c.created_at,
          };
        } else {
          const issue = buildIssue(input, media, reportId, gh || undefined);
          const created = await github<{ number: number; html_url: string }>(
            deps.fetch,
            token,
            'POST',
            `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues`,
            issue
          );
          result = { number: created.number, url: created.html_url };
        }
      } catch (err) {
        const s = status(err);
        if (s >= 400 && s < 500 && s !== 429) break;
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    if (!result) {
      log({ reportId, outcome: 'issue failed' });
      await removeFiles(env, saved, reportId);
      return json(502, {
        error: 'GitHub can’t be reached right now. Try again.',
      });
    }

    // The reporter's email, privately, to the maintainer
    const email = input.credit?.email?.trim();
    if (email && deps.sendEmail) {
      try {
        await deps.sendEmail(
          `Paperwing report ${reportId} (#${result.number})`,
          [
            `Report ${reportId}, ${result.comment ? 'added to' : 'issue'} #${result.number}`,
            result.url,
            '',
            `Name: ${input.credit?.name?.trim() || '(not given)'}`,
            `GitHub: ${gh ? '@' + gh : '(not given)'}`,
            `Email: ${email}`,
            '',
            'Sent by the Paperwing report relay. The email address is not on the issue.',
          ].join('\n')
        );
      } catch {
        log({ reportId, outcome: 'email failed' });
      }
    }

    log({
      reportId,
      outcome: result.comment ? 'commented' : 'created',
      issue: result.number,
    });
    return json(201, {
      issue: result.number,
      url: result.url,
      reportId,
      // (lets this report's sender reply from My reports: reply.ts)
      replyToken: await replyToken(
        replySecret(env),
        `${env.REPO_OWNER}/${env.ISSUES_REPO}`,
        result.number,
        reportId
      ),
      ...(result.comment
        ? {
            comment: true,
            ...(result.commentedAt ? { commentedAt: result.commentedAt } : {}),
          }
        : {}),
    });
  }

  /**
   * The reporter's reply (reply.ts): only with the report's reply token, on
   * an issue that's open or closed less than 30 days ago (and not locked),
   * counted like a report against the address's daily limit.
   */
  async function reply(request: Request, env: Env): Promise<Response> {
    if (Number(request.headers.get('Content-Length') || 0) > 32 * 1024)
      return json(413, { error: 'The reply is too long.' });
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const who = await hashAddress(ip, env.IP_SALT.trim());
    if ((env.BLOCKED ?? '').split(',').includes(who))
      return json(403, { error: 'Replies from this address are blocked.' });
    let input: ReplyInput;
    try {
      const text = await request.text();
      if (text.length > 32 * 1024)
        return json(413, { error: 'The reply is too long.' });
      input = JSON.parse(text);
    } catch {
      return json(400, { error: 'The reply could not be read.' });
    }
    const problem = replyProblem(input);
    if (problem) return json(422, { error: problem });
    const expected = await replyToken(
      replySecret(env),
      `${env.REPO_OWNER}/${env.ISSUES_REPO}`,
      input.issue,
      input.reportId
    );
    if (!sameToken(expected, input.token)) {
      log({ outcome: 'reply refused', issue: input.issue });
      return json(403, {
        error: 'This report can’t be replied to from the app.',
      });
    }

    let token: string;
    try {
      token = await issuesToken(env, true);
    } catch (err) {
      log({ outcome: 'issues token failed', status: status(err) });
      return json(502, { error: 'GitHub can’t be reached right now.' });
    }
    try {
      const issue = await github<{
        state: string;
        closed_at: string | null;
        locked?: boolean;
        pull_request?: unknown;
      }>(
        deps.fetch,
        token,
        'GET',
        `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${input.issue}`
      );
      if (issue.pull_request)
        return json(422, { error: 'That issue doesn’t exist.' });
      if (issue.locked)
        return json(422, {
          error: 'This issue is closed to new comments.',
          closed: true,
        });
      const closedFor =
        issue.state === 'closed' && issue.closed_at
          ? deps.now() - Date.parse(issue.closed_at)
          : 0;
      if (closedFor > REPLY_LIMITS.closedDays * 86_400_000)
        return json(422, {
          error: `This issue was closed more than ${REPLY_LIMITS.closedDays} days ago. If the problem is back, report it again.`,
          closed: true,
        });
    } catch (err) {
      const s = status(err);
      return json(s === 404 || s === 410 ? 422 : 502, {
        error:
          s === 404 || s === 410
            ? 'This issue is no longer on GitHub.'
            : 'GitHub can’t be reached right now.',
        ...(s === 404 || s === 410 ? { gone: true } : {}),
      });
    }

    // Only now count it (a reply turned away doesn't use one up)
    const wait = await overLimit(env, who, deps.now());
    if (wait !== null)
      return json(
        429,
        {
          error: 'Too many reports and replies from here today.',
          retryAfter: wait,
        },
        { 'Retry-After': String(wait) }
      );

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const c = await github<{
          id: number;
          html_url: string;
          created_at: string;
        }>(
          deps.fetch,
          token,
          'POST',
          `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${input.issue}/comments`,
          { body: buildReply(input.text.trim(), input.reportId) }
        );
        log({
          reportId: input.reportId,
          outcome: 'replied',
          issue: input.issue,
        });
        return json(201, {
          id: c.id,
          url: c.html_url,
          createdAt: c.created_at,
        });
      } catch (err) {
        const s = status(err);
        if (s >= 400 && s < 500 && s !== 429) break;
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    log({ reportId: input.reportId, outcome: 'reply failed' });
    return json(502, {
      error: 'GitHub can’t be reached right now. Try again.',
    });
  }

  async function removeFiles(
    env: Env,
    files: { path: string; sha: string }[],
    reportId: string
  ) {
    if (!files.length) return;
    try {
      const mtoken = await mediaToken(env);
      for (const f of files)
        await github(
          deps.fetch,
          mtoken,
          'DELETE',
          `/repos/${env.REPO_OWNER}/${env.MEDIA_REPO}/contents/${f.path}`,
          {
            message: `Remove report ${reportId} (not posted)`,
            sha: f.sha,
            branch: env.MEDIA_BRANCH || 'main',
          }
        );
    } catch {
      log({ reportId, outcome: 'cleanup failed' });
    }
  }

  /**
   * The maintainer's replies on an issue (replies.ts), kept as long as its
   * status: the cache key has the comment count, so a new comment is read
   * as soon as the status is. No comments, no request; otherwise one (the
   * page with the newest comments), rarely two. Null if GitHub couldn't be
   * read (the app keeps the replies it knew).
   */
  async function issueReplies(
    env: Env,
    token: string | undefined,
    n: number,
    count: number | null
  ): Promise<IssueReplies | null> {
    if (count === 0) return { replies: [], olderReplies: 0 };
    const res = await cached(
      `https://relay.cache/replies/${env.ISSUES_REPO}/${n}?comments=${count ?? 'unknown'}`,
      600,
      async () => {
        const get = (perPage: number, page: number) =>
          github<GithubComment[]>(
            deps.fetch,
            token,
            'GET',
            `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${n}/comments?per_page=${perPage}&page=${page}`
          );
        try {
          const at = newestPage(count ?? 1);
          const pages = at
            ? [{ ...at, list: await get(at.perPage, at.page) }]
            : await Promise.all(
                [Math.ceil(count! / 100) - 1, Math.ceil(count! / 100)].map(
                  async (page) => ({
                    perPage: 100,
                    page,
                    list: await get(100, page),
                  })
                )
              );
          // A page fuller than the count said: newer comments came since
          // the status was read (it's kept 10 minutes), so read on once
          const last = pages[pages.length - 1];
          const expected = (count ?? 0) - (last.page - 1) * last.perPage;
          if (
            count !== null &&
            last.list.length === last.perPage &&
            last.list.length > expected
          )
            pages.push({
              ...last,
              page: last.page + 1,
              list: await get(last.perPage, last.page + 1),
            });
          const { replies, older } = maintainerReplies(
            pages.flatMap((p) => p.list)
          );
          return json(200, {
            replies,
            // (counted among the comments read; earlier pages weren't)
            olderReplies: older,
            ...(pages[0].page > 1 ? { earlierOnGithub: true } : {}),
          });
        } catch (err) {
          log({ outcome: 'replies failed', issue: n, status: status(err) });
          return json(502, {});
        }
      }
    );
    if (!res.ok) return null;
    return (await res.json()) as IssueReplies;
  }

  async function issueStatus(
    request: Request,
    url: URL,
    env: Env
  ): Promise<Response> {
    const numbers = (url.searchParams.get('issues') ?? '')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!numbers.length || numbers.length > 20)
      return json(400, { error: 'Ask for 1 to 20 issues.' });
    // Apps from 2.2 ask for the maintainer's replies too; older ones get
    // what they always did (and cost no more GitHub requests). Replies for
    // the first 10 issues only, and not for an address asking too often
    // (then the status alone: the app keeps the replies it knew)
    let withReplies = url.searchParams.get('replies') === '1';
    if (withReplies && env.REPLIES_LIMIT) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const who = await hashAddress(ip, env.IP_SALT.trim());
      const { success } = await env.REPLIES_LIMIT.limit({ key: who }).catch(
        () => ({ success: true })
      );
      if (!success) {
        log({ outcome: 'replies limited', who });
        withReplies = false;
      }
    }
    const repliesFor = new Set(numbers.slice(0, REPLIES_MAX_ISSUES));
    const token = await issuesToken(env).catch((): undefined => undefined);
    const out: Record<string, unknown> = {};
    const gone: number[] = [];
    await Promise.all(
      numbers.map(async (n) => {
        const res = await cached(
          `https://relay.cache/status/${env.ISSUES_REPO}/${n}`,
          600,
          async () => {
            try {
              const i = await github<{
                state: string;
                state_reason: string | null;
                milestone: { title: string } | null;
                html_url: string;
                closed_at: string | null;
                comments?: number;
              }>(
                deps.fetch,
                token,
                'GET',
                `/repos/${env.REPO_OWNER}/${env.ISSUES_REPO}/issues/${n}`
              );
              return json(200, {
                state: i.state,
                reason: i.state_reason,
                milestone: i.milestone?.title ?? null,
                url: i.html_url,
                closedAt: i.closed_at,
                comments: i.comments ?? null,
              });
            } catch (err) {
              // (410: deleted; a transferred issue is followed to its new
              // place)
              const s = status(err);
              return json(s === 404 || s === 410 ? 404 : 502, {});
            }
          }
        );
        if (res.status === 404) gone.push(n);
        if (!res.ok) return;
        // (the comment count is only for reading replies; a status kept
        // from before this relay has none, so they're read anyway)
        const { comments, ...issue } = (await res.json()) as Record<
          string,
          unknown
        >;
        out[n] = issue;
        if (!withReplies || !repliesFor.has(n)) return;
        const r = await issueReplies(
          env,
          token,
          n,
          typeof comments === 'number' ? comments : null
        );
        if (r) Object.assign(issue, r);
      })
    );
    // Issues that are gone (deleted), for apps that read replies: theirs
    // are marked so (older apps don't get the field)
    return json(200, {
      issues: out,
      ...(url.searchParams.get('replies') === '1' && gone.length
        ? { gone: gone.sort((a, b) => a - b) }
        : {}),
    });
  }

  async function search(url: URL, env: Env): Promise<Response> {
    const q = (url.searchParams.get('q') ?? '')
      .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
    if (q.length < 4) return json(200, { issues: [] });
    return cached(
      `https://relay.cache/search/${env.ISSUES_REPO}?q=${encodeURIComponent(q.toLowerCase())}`,
      600,
      async () => {
        try {
          const token = await issuesToken(env);
          const r = await github<{
            items: {
              number: number;
              title: string;
              html_url: string;
              comments: number;
            }[];
          }>(
            deps.fetch,
            token,
            'GET',
            `/search/issues?per_page=5&q=${encodeURIComponent(
              `${q} repo:${env.REPO_OWNER}/${env.ISSUES_REPO} is:issue is:open`
            )}`
          );
          return json(200, {
            issues: r.items.map((i) => ({
              number: i.number,
              title: i.title,
              url: i.html_url,
              comments: i.comments,
            })),
          });
        } catch {
          return json(200, { issues: [] });
        }
      }
    );
  }

  /**
   * A report's recording, played in the browser: fetched from the media
   * repository and served as video, with ranges (seeking). Only the exact
   * path of a recording is accepted. Kept an hour at the edge, so a removed
   * recording is gone within the hour.
   */
  async function playVideo(
    request: Request,
    env: Env,
    [, year, month, id, ext]: RegExpMatchArray
  ): Promise<Response> {
    const key = `https://relay.cache/video/${env.MEDIA_REPO}/${year}/${month}/${id}.${ext}`;
    let bytes: ArrayBuffer;
    const hit = await deps.cache?.match(key);
    if (hit) bytes = await hit.arrayBuffer();
    else {
      const res = await deps.fetch(
        `https://raw.githubusercontent.com/${env.REPO_OWNER}/${env.MEDIA_REPO}/${env.MEDIA_BRANCH ?? 'main'}/reports/${year}/${month}/${id}/recording.${ext}`,
        { headers: { 'User-Agent': 'paperwing-report-relay' } }
      );
      if (res.status === 404)
        return new Response('This recording was removed.', { status: 404 });
      if (!res.ok)
        return new Response('The recording couldn’t be loaded.', {
          status: 502,
        });
      bytes = await res.arrayBuffer();
      if (bytes.byteLength > LIMITS.videoBytes)
        return new Response('Not a recording.', { status: 404 });
      await deps.cache?.put(
        key,
        new Response(bytes, { headers: { 'Cache-Control': 'max-age=3600' } })
      );
    }
    const size = bytes.byteLength;
    const headers: Record<string, string> = {
      'Content-Type': ext === 'webm' ? 'video/webm' : 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    const range = request.headers.get('Range');
    let body = bytes;
    let code = 200;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      let from = m && m[1] ? Number(m[1]) : NaN;
      let to = m && m[2] ? Number(m[2]) : size - 1;
      if (m && !m[1] && m[2]) {
        from = Math.max(0, size - Number(m[2]));
        to = size - 1;
      }
      to = Math.min(to, size - 1);
      if (!m || !(from >= 0) || from > to)
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'Content-Range': `bytes */${size}` },
        });
      body = bytes.slice(from, to + 1);
      code = 206;
      headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
    }
    headers['Content-Length'] = String(body.byteLength);
    return new Response(request.method === 'HEAD' ? null : body, {
      status: code,
      headers,
    });
  }

  return async function handle(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const paused = env.REPORTS_PAUSED === '1';
    try {
      if (url.pathname === '/v1/health' && request.method === 'GET')
        return json(200, { ok: true, paused });
      if (url.pathname === '/v1/reports' && request.method === 'POST') {
        if (paused)
          return json(503, {
            paused: true,
            error: 'Reporting is paused for now.',
          });
        return await report(request, env);
      }
      if (url.pathname === '/v1/replies' && request.method === 'POST') {
        if (paused)
          return json(503, {
            paused: true,
            error: 'Reporting is paused for now.',
          });
        return await reply(request, env);
      }
      if (url.pathname === '/v1/status' && request.method === 'GET')
        return await issueStatus(request, url, env);
      if (url.pathname === '/v1/search' && request.method === 'GET')
        return await search(url, env);
      const video =
        /^\/v\/(\d{4})\/(\d{2})\/(r-[a-z2-9]{6})\/recording\.(mp4|webm)$/.exec(
          url.pathname
        );
      if (video && (request.method === 'GET' || request.method === 'HEAD'))
        return await playVideo(request, env, video);
      return json(404, { error: 'Not found' });
    } catch (err) {
      log({
        outcome: 'error',
        message: String((err as Error)?.message ?? err),
      });
      return json(500, { error: 'Something went wrong. Try again.' });
    }
  };
}

const status = (err: unknown): number =>
  err instanceof GithubError ? err.status : 0;
