/**
 * The maintainer's replies on a report's issue, for My reports: which
 * comments count (the maintainer's; not bots', not the relay's own "Same
 * problem" comments) and their words as plain text (no markdown, no HTML),
 * cut to a length. The app shows them as text, never as markup; this makes
 * them read well there.
 */

/** The bits of a GitHub issue comment the relay reads */
export interface GithubComment {
  id: number;
  html_url: string;
  body?: string | null;
  created_at: string;
  updated_at: string;
  author_association: string;
  user: { login: string; type: string } | null;
}

/** A reply, as /v1/status hands it to the app */
export interface Reply {
  id: number;
  /** The GitHub login of whoever replied */
  author: string;
  createdAt: string;
  /** Later than createdAt once the reply was edited */
  updatedAt: string;
  text: string;
  /** Cut short: the rest is on GitHub, at url */
  truncated?: true;
  url: string;
}

export const REPLY_LIMITS = {
  /** The newest this many replies per issue */
  replies: 10,
  /** Characters of each reply's text */
  chars: 1500,
  /** Characters of markdown read (a comment can be 65,536; 1,500
   *  characters of text never need more) */
  source: 4000,
};

/** People who can speak for the project on its issues */
const MAINTAINER = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
/** The relay's own comments carry this; "paperwing-app: skip" lets the
 *  maintainer keep a comment out of the app (a script's, say) */
const NOT_A_REPLY = /<!--\s*paperwing-(?:report:|reply:|app:\s*skip)/i;

/** A comment the maintainer wrote (not a bot, not the relay, not marked) */
export function isMaintainerReply(c: GithubComment): boolean {
  const login = c.user?.login ?? '';
  return (
    !!c.user &&
    c.user.type === 'User' &&
    !!login &&
    !login.endsWith('[bot]') &&
    MAINTAINER.has(c.author_association) &&
    !NOT_A_REPLY.test(c.body ?? '')
  );
}

/* Plain text ----------------------------------------------------------------- */

// (bidirectional overrides and isolates could make text read backwards)
const INVISIBLE =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;

/** Tags that end a line where they stand */
const BREAKS = new Set([
  'br',
  'p',
  'div',
  'li',
  'tr',
  'ul',
  'ol',
  'table',
  'blockquote',
  'details',
  'summary',
  'pre',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

/**
 * HTML out, its words kept: a tag goes (a line break if it's a block, a
 * picture becomes "(picture)"), a comment goes, and "a < b" stays (a
 * character scan, not a pattern: a pattern removing one tag can join the
 * pieces of another)
 */
function dropHtml(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, lt);
    if (s.startsWith('<!--', lt)) {
      const end = s.indexOf('-->', lt + 4);
      // (one left open hides the rest, as on GitHub)
      i = end < 0 ? s.length : end + 3;
      continue;
    }
    const name = /^<\/?([A-Za-z][A-Za-z0-9-]*)/.exec(s.slice(lt, lt + 40));
    if (!name) {
      out += '<';
      i = lt + 1;
      continue;
    }
    const gt = s.indexOf('>', lt);
    // (no ">" anywhere after: the rest is words, not tags)
    if (gt < 0) {
      out += s.slice(lt);
      break;
    }
    const tag = name[1].toLowerCase();
    if (tag === 'img') out += '(picture)';
    else if (BREAKS.has(tag)) out += '\n';
    i = gt + 1;
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Entities read once ("&amp;lt;" is "&lt;", as GitHub shows it) */
function readEntities(s: string): string {
  return s.replace(
    /&(?:([a-z]+)|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi,
    (all, name?: string, dec?: string, hex?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : Number.parseInt(hex!, 16);
      // (no control characters, no direction overrides, nothing past
      // Unicode)
      if (
        (code < 32 && code !== 9 && code !== 10) ||
        code === 127 ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069) ||
        code > 0x10ffff
      )
        return '';
      return String.fromCodePoint(code);
    }
  );
}

/**
 * A comment's markdown as plain text: code kept as written, links as
 * "text (address)", pictures as "(picture)", lists with bullets, quotes
 * with a bar, emphasis and HTML gone, entities read
 */
export function replyText(markdown: string): string {
  const kept: string[] = [];
  // Kept as written until the end (code, escaped characters); \u0000 can't
  // be in the text by then
  const keep = (s: string) => `\u0000${kept.push(s) - 1}\u0000`;
  const lines = String(markdown ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE, '')
    .split('\n');

  // Fenced code blocks: kept line for line, fences dropped
  const plain: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]);
    if (!open) {
      plain.push(lines[i]);
      continue;
    }
    const fence = open[1];
    const code: string[] = [];
    for (i++; i < lines.length; i++) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[i]);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length)
        break;
      code.push(lines[i]);
    }
    plain.push(keep(code.join('\n')));
  }

  let t = plain
    .join('\n')
    // Inline code and escaped characters: as written
    .replace(/``([^\n]+?)``|`([^`\n]+)`/g, (_, a?: string, b?: string) =>
      keep((a ?? b ?? '').trim())
    )
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~<])/g, (_, c: string) => keep(c))
    // Bare links in angle brackets, before tags go
    .replace(/<(https?:\/\/[^\s<>]+)>/g, (_, url: string) => keep(url));
  // (again until none is left: "<<b>script>" is a tag once "<b>" goes)
  for (let before = '', n = 0; before !== t && n < 10; n++) {
    before = t;
    t = dropHtml(t);
  }

  // (each part bounded, and link text has no "[": a row of "[" with no
  // "]" mustn't be read on from each one)
  t = t
    .replace(/!\[([^[\]\n]{0,500})\]\([^()\n]{0,2000}\)/g, '(picture)')
    // (a link's title goes first: [text](address "title"))
    .replace(/\]\(([^()\s]{1,2000}) {1,10}"[^"\n]{0,500}"\)/g, ']($1)')
    .replace(
      /\[([^[\]\n]{1,500})\]\(([^()\s]{1,2000})\)/g,
      (_, text: string, url: string) =>
        text.trim() === url ? keep(url) : `${text.trim()} (${keep(url)})`
    )
    // Addresses as written (an "__init__" in one isn't emphasis)
    .replace(/https?:\/\/[^\s<>()]+/g, (url) => keep(url));

  t = t
    .split('\n')
    .map((line) => {
      // Table rules ("| --- | :-: |") go; the cells' pipes stay
      if (/^[\s|:-]+$/.test(line) && line.includes('---')) return '';
      // Quotes, each ">" a bar (read along the line, not cut off again
      // and again)
      let at = 0;
      let quote = '';
      for (;;) {
        let i = at;
        while (i < at + 3 && line[i] === ' ') i++;
        if (line[i] !== '>') break;
        quote += '│ ';
        at = line[i + 1] === ' ' ? i + 2 : i + 1;
      }
      let l = line.slice(at);
      // A rule ("---", "* * *") goes
      const bare = l.replace(/ /g, '');
      if (/^ {0,3}[-*_]/.test(l) && /^(?:\*{3,}|-{3,}|_{3,})$/.test(bare))
        l = '';
      l = l
        .replace(/^ {0,3}#{1,6}(?: +|$)/, '')
        .replace(
          /^(\s*)[-*+] +\[([ xX])\] +/,
          (_, sp: string, x: string) => sp + (x === ' ' ? '☐ ' : '☑ ')
        )
        .replace(/^(\s*)[-*+] +/, '$1• ');
      return quote + l;
    })
    .join('\n')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    // (only around words: "2 * 3 * 4" and snake_case stay)
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*[^*\s])\*(?![\w*])/gm, '$1$2')
    .replace(/(^|[^\w])_(?=\S)([^_\n]*[^_\s])_(?!\w)/gm, '$1$2');

  t = readEntities(t).replace(
    // eslint-disable-next-line no-control-regex
    /\u0000(\d+)\u0000/g,
    (_, n: string) => kept[Number(n)] ?? ''
  );
  return t
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Text no longer than `max`, cut at a word where it can be */
export function cutText(
  text: string,
  max = REPLY_LIMITS.chars
): { text: string; truncated: boolean } {
  const chars = Array.from(text);
  if (chars.length <= max) return { text, truncated: false };
  let cut = chars.slice(0, max - 1).join('');
  const space = cut.search(/\s\S*$/);
  if (space > max * 0.7) cut = cut.slice(0, space);
  return { text: `${cut.trimEnd()}…`, truncated: true };
}

/**
 * The maintainer's replies among an issue's comments (any order), oldest
 * first: the newest REPLY_LIMITS.replies of them, and how many older ones
 * were left out. Only those shown are read as text (newest first, until
 * there are enough), so a long issue costs no more than a short one.
 */
export function maintainerReplies(comments: GithubComment[]): {
  replies: Reply[];
  older: number;
} {
  const theirs = comments
    .filter(isMaintainerReply)
    .sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id
    );
  const all: Reply[] = [];
  let left = theirs.length;
  while (left > 0 && all.length < REPLY_LIMITS.replies) {
    const c = theirs[--left];
    const source = String(c.body ?? '');
    const text = replyText(source.slice(0, REPLY_LIMITS.source));
    if (!text) continue;
    const cut = cutText(text);
    // (the markdown itself was cut: say so too)
    if (!cut.truncated && source.length > REPLY_LIMITS.source) cut.text += '…';
    all.push({
      id: c.id,
      author: c.user!.login,
      createdAt: c.created_at,
      updatedAt: c.updated_at || c.created_at,
      text: cut.text,
      ...(cut.truncated || source.length > REPLY_LIMITS.source
        ? { truncated: true as const }
        : {}),
      url: c.html_url,
    });
  }
  // (the older ones are counted, not read: one that's only a hidden note
  // would count too)
  return { replies: all.reverse(), older: left };
}
