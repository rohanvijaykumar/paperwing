/**
 * Report a problem: the parts without a screen (PLAN-BUG-REPORTS.md).
 * Recent errors with paths cut out, the "Report on GitHub instead" link,
 * what My reports says about an issue and its replies, and drafts.
 */
import {
  categoryById,
  fieldsFor,
  LIMITS,
  type ReportDetails,
  type ReportInput,
} from '../../../relay/src/report';

/* Recent errors -------------------------------------------------------- */

// Where a path starts: a drive ("C:\"), a network share ("\\server") or a
// home or system folder ("/Users/", "/home/"), maybe as a file: URL
const PATH_START =
  /(?:[A-Za-z]:[\\/]|\\\\|\/(?:Users|home|private|var|tmp|Volumes|mnt|media|root|opt)\/)/g;
/** Characters that end a path in a message (line breaks are spaces by
 *  then) */
const PATH_END = new Set(['"', "'", '<', '>', '|', '*', '?', ':']);

/** A path's folders go; its file name stays ("C:\Users\Jane\a.pdf" → "a.pdf") */
function cutFolders(text: string): string {
  let out = '';
  let from = 0;
  PATH_START.lastIndex = 0;
  for (let m = PATH_START.exec(text); m; m = PATH_START.exec(text)) {
    // "app://…" isn't a drive: a drive letter stands on its own
    if (/^[A-Za-z]:/.test(m[0]) && /[A-Za-z0-9]/.test(text[m.index - 1] ?? ''))
      continue;
    out += text.slice(from, m.index);
    let end = m.index + m[0].length;
    let lastSep = end - 1;
    while (end < text.length && !PATH_END.has(text[end])) {
      if (text[end] === '\\' || text[end] === '/') lastSep = end;
      end++;
    }
    // Stopped at the next drive's colon ("… and D:\x"): leave its letter
    if (
      text[end] === ':' &&
      /[A-Za-z]/.test(text[end - 1]) &&
      /\s/.test(text[end - 2] ?? ' ')
    )
      end--;
    out += text.slice(Math.min(lastSep + 1, end), end);
    from = end;
    PATH_START.lastIndex = end;
  }
  return out + text.slice(from);
}

/** An error message as it may be shown and sent: folders (and with them
 *  the user's name) cut out, control characters gone, not too long */
export function scrubError(message: string): string {
  const visible = Array.from(String(message), (ch) => {
    const c = ch.charCodeAt(0);
    return c < 32 || c === 127 ? ' ' : ch;
  }).join('');
  return cutFolders(visible.replace(/file:\/{2,3}/gi, ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.errorLength);
}

export interface ErrorLog {
  add(message: string, at?: number): void;
  /** The newest few, oldest first, each with its time ("14:02:11 …") */
  recent(count?: number): string[];
  clear(): void;
}

/** The last errors, in memory only */
export function createErrorLog(max = 20): ErrorLog {
  const items: { at: number; text: string }[] = [];
  return {
    add(message, at = Date.now()) {
      const text = scrubError(message);
      if (!text) return;
      // The same error over and over is one entry
      if (items.at(-1)?.text === text) items.at(-1)!.at = at;
      else items.push({ at, text });
      if (items.length > max) items.splice(0, items.length - max);
    },
    recent(count = LIMITS.errors) {
      return items.slice(-count).map((e) => {
        const d = new Date(e.at);
        const t = [d.getHours(), d.getMinutes(), d.getSeconds()]
          .map((n) => String(n).padStart(2, '0'))
          .join(':');
        return `${t} ${e.text}`.slice(0, LIMITS.errorLength);
      });
    },
    clear() {
      items.length = 0;
    },
  };
}

/* Report on GitHub instead --------------------------------------------- */

/** The issue form's "Operating system" choice for a system description */
export function osOption(system = ''): string {
  if (/^Windows 11/.test(system)) return 'Windows 11';
  if (/^Windows 10/.test(system)) return 'Windows 10';
  if (/^macOS/.test(system))
    return /arm64/.test(system) ? 'macOS (Apple Silicon)' : 'macOS (Intel)';
  return 'Other';
}

/** GitHub's links stop working somewhere past 8,000 characters */
const MAX_URL = 7500;

/**
 * The new-issue page on GitHub, its form filled in from the report (issue
 * forms fill fields from the URL by their ids). If the text is too long for
 * a link, it comes back as `clipboard` and the form asks to paste it.
 */
export function githubIssueUrl(
  repo: string,
  input: ReportInput,
  pictures: number
): { url: string; clipboard: string | null } {
  const category = categoryById(input.category);
  if (!category) throw new Error('Unknown category');
  const fields: Record<string, string> = {};
  const add = (key: string, text: string) => {
    if (!text) return;
    fields[key] = fields[key] ? `${fields[key]}\n\n${text}` : text;
  };
  const main = category.form === 'feature' ? 'problem' : 'description';
  for (const f of fieldsFor(category)) {
    const value = (input.fields[f.id] ?? '').trim();
    if (!value) continue;
    if (f.githubField) add(f.githubField, value);
    else add(main, `**${f.label}** ${value}`);
  }
  const d: ReportDetails = input.details;
  if (category.form === 'bug') {
    if (d.version) fields.version = d.version;
    fields.os = osOption(d.system);
    if (d.install) fields.install = d.install;
    if (d.theme) fields.theme = /^Dark/.test(d.theme) ? 'Dark' : 'Light';
  }
  const extra: string[] = [];
  if (pictures)
    extra.push(
      `${pictures === 1 ? 'The picture is' : `The ${pictures} pictures are`} in the folder Paperwing opened: drag ${pictures === 1 ? 'it' : 'them'} here.`
    );
  if (d.errors?.length)
    extra.push(`Recent errors:\n\`\`\`\n${d.errors.join('\n')}\n\`\`\``);
  const otherDetails = (['system', 'display', 'open'] as const)
    .filter((k) => d[k])
    .map(
      (k) =>
        `${k === 'open' ? 'Open' : k[0].toUpperCase() + k.slice(1)}: ${d[k]}`
    );
  if (otherDetails.length) extra.push(otherDetails.join('\n'));
  if (extra.length) add('extra', extra.join('\n\n'));

  const title = `${category.prefix ? `${category.prefix} ` : ''}${input.summary.trim()}`;
  const make = (f: Record<string, string>) => {
    const p = new URLSearchParams({
      template: category.githubTemplate,
      title,
      ...f,
    });
    return `https://github.com/${repo}/issues/new?${p}`;
  };
  const url = make(fields);
  if (url.length <= MAX_URL) return { url, clipboard: null };
  // Too long: the long text goes to the clipboard, the short fields stay
  const long = Object.keys(fields).filter((k) => fields[k].length > 200);
  const clipboard = long.map((k) => fields[k]).join('\n\n');
  const short = { ...fields };
  for (const k of long) delete short[k];
  short[long.includes(main) ? main : (long[0] ?? main)] =
    'Paste the report here (Ctrl+V, or ⌘V on a Mac): Paperwing copied it.';
  return { url: make(short), clipboard };
}

/* My reports ----------------------------------------------------------- */

export interface IssueStatus {
  /** The issue is no longer on GitHub (deleted) */
  gone?: boolean;
  state: 'open' | 'closed';
  reason: string | null;
  milestone: string | null;
  url: string;
  closedAt: string | null;
}

/** -1, 0 or 1, comparing versions like 1.3.2 (a leading "v" is fine) */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .replace(/^v/i, '')
      .split(/[.+-]/)
      .map((x) => Number.parseInt(x, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const isVersion = (s: string | null): s is string =>
  !!s && /^v?\d+\.\d/.test(s);

/** What My reports shows for an issue, and whether it's fixed in this
 *  version (then the app says so, once) */
export function describeStatus(
  status: IssueStatus | undefined,
  version: string
): {
  label: string;
  kind: 'open' | 'fixed' | 'coming' | 'closed' | 'unknown';
  fixedHere: boolean;
} {
  if (!status)
    return { label: 'Status unknown', kind: 'unknown', fixedHere: false };
  if (status.gone)
    return { label: 'No longer on GitHub', kind: 'closed', fixedHere: false };
  if (status.state === 'open')
    return { label: 'Open', kind: 'open', fixedHere: false };
  if (status.reason === 'not_planned' || status.reason === 'duplicate')
    return { label: 'Closed', kind: 'closed', fixedHere: false };
  if (isVersion(status.milestone)) {
    const m = status.milestone.replace(/^v/i, '');
    return compareVersions(m, version) <= 0
      ? { label: `Fixed in ${m}`, kind: 'fixed', fixedHere: true }
      : { label: `Fixed, coming in ${m}`, kind: 'coming', fixedHere: false };
  }
  return {
    label: 'Fixed (coming in the next update)',
    kind: 'coming',
    fixedHere: false,
  };
}

/* The maintainer's replies --------------------------------------------- */

/** A reply on a report's issue, as My reports keeps it (desktop/report.cjs
 *  checked it: plain text, a link only to GitHub) */
export interface ReportReply {
  id: number;
  author: string;
  createdAt: string;
  updatedAt: string;
  text: string;
  /** Cut short: the rest is on GitHub */
  truncated?: boolean;
  url: string | null;
}

interface WithReplies {
  replies?: ReportReply[];
  seen?: number[];
  notified?: number[];
}

/** Replies the user hasn't seen in My reports yet */
export function unseenReplies(r: WithReplies): ReportReply[] {
  const seen = new Set(r.seen ?? []);
  return (r.replies ?? []).filter((x) => !seen.has(x.id));
}

/** How many replies the user hasn't seen, over all reports (two reports on
 *  one issue have the same reply: that's one) */
export const unseenCount = (list: WithReplies[]): number =>
  new Set(list.flatMap((r) => unseenReplies(r).map((x) => x.id))).size;

/** Reports with a reply the app hasn't told about (nor the user seen) */
export function repliesToNotify<T extends WithReplies>(list: T[]): T[] {
  return list.filter((r) => {
    const told = new Set(r.notified ?? []);
    return unseenReplies(r).some((x) => !told.has(x.id));
  });
}

/** Edited after it was posted (GitHub's own "edited") */
export const wasEdited = (x: ReportReply): boolean =>
  Date.parse(x.updatedAt) - Date.parse(x.createdAt) > 1000;

/** What the one-time notice says, for the reports with new replies (two
 *  reports on one issue share its replies: that's one) */
export function replyNotice(reports: { issue: number }[]): string {
  const issues = new Set(reports.map((r) => r.issue)).size;
  return issues === 1
    ? 'The maintainer replied to your report.'
    : `The maintainer replied to ${issues} of your reports.`;
}

/** "1 reply", "3 replies" */
export const replyCount = (n: number): string =>
  n === 1 ? '1 reply' : `${n} replies`;

/* Drafts --------------------------------------------------------------- */

export interface Draft {
  category: string;
  summary: string;
  fields: Record<string, string>;
  savedAt: number;
}

export const DRAFT_KEY = 'paperwing.report.draft';
export const CREDIT_KEY = 'paperwing.report.credit';
export const NOTIFIED_KEY = 'paperwing.report.notified';

/** A draft worth offering back: something was typed */
export const draftHasText = (d: Draft | null | undefined): d is Draft =>
  !!d &&
  typeof d.category === 'string' &&
  (!!d.summary?.trim() ||
    Object.values(d.fields ?? {}).some((v) => !!String(v).trim()));
