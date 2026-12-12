/**
 * The reporter's replies: a reporter answers the maintainer from My reports,
 * and the relay adds the answer to the report's issue as a comment.
 *
 * Only the reporter can: when a report is sent, the relay hands the app a
 * reply token, an HMAC of the repository, the issue and the report id under
 * a key only the relay has. Nothing is stored: the relay checks the token
 * by working it out again. Reports sent before 2.2 have no token, so they
 * can't be replied to from the app.
 */
import { safeText } from './report';

export const REPLY_LIMITS = {
  /** Characters of a reply */
  chars: 2000,
  /** A closed issue still takes replies this long after it was closed */
  closedDays: 30,
};

/** What the app sends to POST /v1/replies */
export interface ReplyInput {
  issue: number;
  reportId: string;
  token: string;
  text: string;
}

const REPORT_ID = /^r-[a-z2-9]{6}$/;
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

const base64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** The reply token of a report: the same inputs, the same token */
export async function replyToken(
  secret: string,
  repo: string,
  issue: number,
  reportId: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`paperwing-reply-v1:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${repo}#${issue}#${reportId}`)
  );
  return base64url(new Uint8Array(mac).slice(0, 24));
}

/** Same strings, compared in a time that doesn't depend on where they differ */
export function sameToken(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** What's wrong with a reply, in words for the app (none: empty) */
export function replyProblem(input: unknown): string | null {
  if (!input || typeof input !== 'object')
    return 'The reply could not be read.';
  const r = input as Partial<ReplyInput>;
  if (!Number.isInteger(r.issue) || (r.issue as number) <= 0)
    return 'The reply could not be read.';
  if (typeof r.reportId !== 'string' || !REPORT_ID.test(r.reportId))
    return 'The reply could not be read.';
  if (typeof r.token !== 'string' || !TOKEN.test(r.token))
    return 'This report can’t be replied to from the app.';
  if (typeof r.text !== 'string' || !r.text.trim())
    return 'Write a reply first.';
  if ([...r.text.trim()].length > REPLY_LIMITS.chars)
    return `A reply can be at most ${REPLY_LIMITS.chars.toLocaleString('en-US')} characters.`;
  return null;
}

/** The comment a reply becomes: the reporter's words, quoted and made safe
 *  (no HTML, no @mentions), with the report id. The marker keeps it out of
 *  the maintainer's replies (replies.ts) */
export function buildReply(text: string, reportId: string): string {
  const quoted = safeText(text)
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');
  return `**Reply from the reporter, sent from the app:**\n\n${quoted}\n\n---\n\`${reportId}\`\n<!-- paperwing-reply: ${reportId} -->`;
}
