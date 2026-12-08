/**
 * A problem report as the app sends it and the relay checks it, and the
 * GitHub issue it becomes. Shared by the app (src/acro/report/: the form and
 * its preview) and the relay (relay/src/handler.ts), so the preview shows
 * exactly what gets posted. PLAN-BUG-REPORTS.md has the design.
 *
 * No DOM and no Node: runs in the page, in a Cloudflare Worker and in tests.
 */

/* Categories --------------------------------------------------------------- */

export type FormKind = 'bug' | 'feature' | 'question';

export interface ReportField {
  id: string;
  label: string;
  /** Shown inside the empty box */
  placeholder?: string;
  required?: boolean;
  /** One line (input) or several (textarea); choice: one of `options` */
  kind: 'line' | 'text' | 'choice';
  options?: string[];
  /** The GitHub issue form's field it fills (Report on GitHub instead) */
  githubField?: string;
}

export interface Category {
  id: string;
  /** On the tile */
  label: string;
  /** Under it */
  hint: string;
  icon: string;
  form: FormKind;
  /** Before the summary in the issue's title ('' for none) */
  prefix: string;
  labels: string[];
  /** Extra fields after the form's own */
  extra: ReportField[];
  /** The issue form a GitHub fallback opens */
  githubTemplate: 'bug_report.yml' | 'feature_request.yml';
}

const HAPPENED: ReportField = {
  id: 'happened',
  label: 'What happened?',
  placeholder: 'What did you see, and what did you expect instead?',
  required: true,
  kind: 'text',
  githubField: 'description',
};
const STEPS: ReportField = {
  id: 'steps',
  label: 'How can we make it happen?',
  placeholder: '1. Open a PDF\n2. …\n3. …',
  kind: 'text',
  githubField: 'steps',
};

/** The fields of each kind of form, after the summary */
export const FORM_FIELDS: Record<FormKind, ReportField[]> = {
  bug: [HAPPENED, STEPS],
  feature: [
    {
      id: 'problem',
      label: 'What are you trying to do?',
      placeholder: 'The task or problem. If another app does this, how?',
      required: true,
      kind: 'text',
      githubField: 'problem',
    },
    {
      id: 'idea',
      label: 'How would you like it to work?',
      kind: 'text',
      githubField: 'solution',
    },
    {
      id: 'elsewhere',
      label: 'Does another app do this? Which one, and how?',
      kind: 'line',
      githubField: 'extra',
    },
  ],
  question: [
    {
      id: 'question',
      label: 'Your question',
      required: true,
      kind: 'text',
      githubField: 'description',
    },
  ],
};

export const CATEGORIES: Category[] = [
  {
    id: 'broken',
    label: "Something doesn't work",
    hint: 'A button, tool or feature misbehaves',
    icon: 'bug',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug'],
    extra: [],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'crash',
    label: 'Crash or freeze',
    hint: 'Paperwing closed, froze or went blank',
    icon: 'crash',
    form: 'bug',
    prefix: '[Crash]',
    labels: ['bug', 'crash'],
    extra: [
      {
        id: 'again',
        label: 'Does it happen again?',
        kind: 'choice',
        options: ['Every time', 'Sometimes', 'It happened once'],
      },
    ],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'wrong-result',
    label: 'A tool gave a wrong result',
    hint: 'The PDF came out wrong',
    icon: 'wrench',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug', 'wrong-result'],
    extra: [{ id: 'tool', label: 'Which tool?', kind: 'line' }],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'display',
    label: 'Something looks wrong',
    hint: 'Layout, text or colours are off',
    icon: 'eye',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug', 'display'],
    extra: [],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'slow',
    label: "It's slow",
    hint: 'Opening, scrolling or a tool takes too long',
    icon: 'gauge',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug', 'performance'],
    extra: [
      {
        id: 'size',
        label: 'How big is the PDF?',
        placeholder: 'For example: 300 pages, 25 MB',
        kind: 'line',
      },
    ],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'printing-scanning',
    label: 'Printing or scanning',
    hint: 'A printer or scanner problem',
    icon: 'print',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug', 'printing-scanning'],
    extra: [
      {
        id: 'device',
        label: 'Printer or scanner model',
        placeholder: 'For example: Canon PIXMA TS5350',
        kind: 'line',
      },
    ],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'signing',
    label: 'Signing and certificates',
    hint: 'Digital IDs, signatures, timestamps',
    icon: 'certificate',
    form: 'bug',
    prefix: '[Bug]',
    labels: ['bug', 'signing'],
    extra: [],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'feature',
    label: 'Suggest a feature',
    hint: 'Something Paperwing should do',
    icon: 'idea',
    form: 'feature',
    prefix: '[Feature]',
    labels: ['enhancement'],
    extra: [],
    githubTemplate: 'feature_request.yml',
  },
  {
    id: 'question',
    label: 'Ask a question',
    hint: 'How do I…?',
    icon: 'question',
    form: 'question',
    prefix: '[Question]',
    labels: ['question'],
    extra: [],
    githubTemplate: 'bug_report.yml',
  },
  {
    id: 'other',
    label: 'Something else',
    hint: 'Anything that fits nowhere above',
    icon: 'more',
    form: 'bug',
    prefix: '',
    labels: [],
    extra: [],
    githubTemplate: 'bug_report.yml',
  },
];

/** Every app-sent issue gets this label too */
export const FROM_APP_LABEL = 'from-app';

export const categoryById = (id: string): Category | undefined =>
  CATEGORIES.find((c) => c.id === id);

/** The fields a category's form shows, in order (after the summary) */
export const fieldsFor = (c: Category): ReportField[] => [
  ...FORM_FIELDS[c.form],
  ...c.extra,
];

/* Limits ------------------------------------------------------------------- */

export const LIMITS = {
  summaryMin: 8,
  summaryMax: 120,
  text: 8000,
  line: 200,
  name: 60,
  email: 254,
  images: 5,
  imageBytes: 5 * 1024 * 1024,
  videoBytes: 20 * 1024 * 1024,
  videoSeconds: 60,
  posterBytes: 1024 * 1024,
  totalBytes: 45 * 1024 * 1024,
  errors: 5,
  errorLength: 300,
  detail: 120,
} as const;

/* The report ----------------------------------------------------------------- */

/** Filled in automatically (each can be removed before sending) */
export interface ReportDetails {
  version?: string;
  install?: string;
  system?: string;
  display?: string;
  theme?: string;
  open?: string;
  errors?: string[];
}

export const DETAIL_LABELS: Record<
  Exclude<keyof ReportDetails, 'errors'>,
  string
> = {
  version: 'Paperwing',
  install: 'Installed from',
  system: 'System',
  display: 'Display',
  theme: 'Theme, language',
  open: 'Open',
};

export interface ReportCredit {
  name?: string;
  github?: string;
  email?: string;
}

/** What the app sends (the pictures go alongside, as files) */
export interface ReportInput {
  category: string;
  summary: string;
  fields: Record<string, string>;
  details: ReportDetails;
  credit: ReportCredit;
  /** How many screenshots, and whether there's a recording (its length in
   *  seconds), so the relay can check the files match */
  images: number;
  video?: { seconds: number };
  /** "Same problem": add to this issue instead of opening a new one */
  duplicateOf?: number;
}

export interface MediaFile {
  name: string;
  type: string;
  size: number;
}

/** Where the pictures ended up (links the issue shows) */
export interface ReportMedia {
  images: { url: string; alt: string }[];
  video?: { url: string; poster: string; seconds: number };
}

/* Checks ------------------------------------------------------------------- */

const GITHUB_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const EMAIL = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]+$/;

export const isGithubName = (s: string): boolean => GITHUB_NAME.test(s);
export const isEmail = (s: string): boolean =>
  s.length <= LIMITS.email && EMAIL.test(s);

/** The GitHub username as typed: with or without its @ */
export const githubName = (s: string | undefined): string =>
  (s ?? '').trim().replace(/^@/, '');

/**
 * What's wrong with a report, as messages for the person sending it ([] if
 * nothing). The relay runs the same check.
 */
export function problems(input: ReportInput): string[] {
  const out: string[] = [];
  const category = categoryById(input?.category);
  if (!category) return ['Choose what the report is about.'];
  const summary = (input.summary ?? '').trim();
  if (summary.length < LIMITS.summaryMin)
    out.push(`The summary needs at least ${LIMITS.summaryMin} characters.`);
  if (summary.length > LIMITS.summaryMax)
    out.push(`The summary can be up to ${LIMITS.summaryMax} characters.`);
  const fields = input.fields ?? {};
  for (const f of fieldsFor(category)) {
    const v = (fields[f.id] ?? '').trim();
    if (f.required && !v) out.push(`Fill in "${f.label}".`);
    const max = f.kind === 'text' ? LIMITS.text : LIMITS.line;
    if (v.length > max) out.push(`"${f.label}" is too long.`);
    if (f.kind === 'choice' && v && !f.options?.includes(v))
      out.push(`Choose an answer for "${f.label}".`);
  }
  const known = new Set(fieldsFor(category).map((f) => f.id));
  if (Object.keys(fields).some((k) => !known.has(k)))
    out.push('The report has a field this form doesn’t have.');
  const credit = input.credit ?? {};
  if ((credit.name ?? '').length > LIMITS.name)
    out.push(`The name can be up to ${LIMITS.name} characters.`);
  const gh = githubName(credit.github);
  if (gh && !isGithubName(gh)) out.push("That isn't a GitHub username.");
  if (credit.email && !isEmail(credit.email.trim()))
    out.push("That email address doesn't look right.");
  if (!Number.isInteger(input.images) || input.images < 0)
    out.push('The screenshots are missing.');
  else if (input.images > LIMITS.images)
    out.push(`Up to ${LIMITS.images} screenshots.`);
  if (input.video) {
    const s = input.video.seconds;
    if (typeof s !== 'number' || !(s > 0) || s > LIMITS.videoSeconds + 1)
      out.push(`Recordings can be up to ${LIMITS.videoSeconds} seconds.`);
  }
  if (
    input.duplicateOf !== undefined &&
    !(Number.isInteger(input.duplicateOf) && input.duplicateOf > 0)
  )
    out.push('That issue number is wrong.');
  const d = input.details ?? {};
  for (const [k, v] of Object.entries(d)) {
    if (k === 'errors') {
      if (!Array.isArray(v) || v.length > LIMITS.errors)
        out.push('Too many errors listed.');
      else if (
        v.some((e) => typeof e !== 'string' || e.length > LIMITS.errorLength)
      )
        out.push('An error message is too long.');
    } else if (
      !(k in DETAIL_LABELS) ||
      typeof v !== 'string' ||
      v.length > LIMITS.detail
    )
      out.push('A detail is wrong.');
  }
  return out;
}

/* Text for GitHub ------------------------------------------------------------ */

/**
 * Text someone typed, made safe to put in an issue: no HTML, no @mentions
 * (they'd notify strangers; an invisible joiner after the @ keeps it
 * readable), no control characters. #123 references and links stay.
 */
export function safeText(s: string): string {
  return (
    (s ?? '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/@(?=[A-Za-z0-9_-])/g, '@⁠')
      .trim()
  );
}

/** One line (titles, table cells): no line breaks or table pipes */
const safeLine = (s: string) =>
  safeText(s)
    .replace(/\s*\n\s*/g, ' ')
    // backslashes first, so one before a pipe can't undo the pipe's escape
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|');

/** Seconds as m:ss */
export const duration = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface Issue {
  title: string;
  body: string;
  labels: string[];
}

/**
 * The GitHub issue a report becomes. `reportId` ties it to its files;
 * `github` is the reporter's GitHub username once the relay has checked it
 * exists (only then is it a real mention).
 */
export function buildIssue(
  input: ReportInput,
  media: ReportMedia,
  reportId: string,
  github?: string
): Issue {
  const category = categoryById(input.category) ?? CATEGORIES[0];
  const summary = safeLine(input.summary);
  const title = category.prefix ? `${category.prefix} ${summary}` : summary;
  const parts: string[] = [];
  for (const f of fieldsFor(category)) {
    const v = (input.fields?.[f.id] ?? '').trim();
    if (!v) continue;
    parts.push(`### ${f.label}\n${safeText(v)}`);
  }
  const pictures: string[] = [];
  media.images.forEach((img) =>
    pictures.push(`![${safeLine(img.alt)}](${img.url})`)
  );
  if (media.video)
    pictures.push(
      `[![Screen recording, ${duration(media.video.seconds)} (click to play)](${media.video.poster})](${media.video.url})`
    );
  if (pictures.length)
    parts.push(
      `### ${media.video ? (media.images.length ? 'Screenshots and recording' : 'Recording') : media.images.length > 1 ? 'Screenshots' : 'Screenshot'}\n${pictures.join('\n\n')}`
    );
  parts.push(detailsSection(input.details ?? {}));
  const credit = input.credit ?? {};
  const name = safeLine(credit.name ?? '');
  const who = name
    ? `Reported by **${name}**${github ? ` (@${github})` : ''}`
    : github
      ? `Reported by @${github}`
      : 'Reported anonymously';
  parts.push(
    `---\n${who} from the Paperwing app · \`${reportId}\`\n<!-- paperwing-report: ${reportId} -->`
  );
  const labels = [...new Set([...category.labels, FROM_APP_LABEL])];
  return { title, body: parts.filter(Boolean).join('\n\n'), labels };
}

function detailsSection(d: ReportDetails): string {
  const rows = (Object.keys(DETAIL_LABELS) as (keyof typeof DETAIL_LABELS)[])
    .filter((k) => d[k])
    .map((k) => `| ${DETAIL_LABELS[k]} | ${safeLine(d[k] as string)} |`);
  const errors = (d.errors ?? []).filter(Boolean);
  if (!rows.length && !errors.length) return '';
  let out = '### Details';
  if (rows.length) out += `\n| | |\n| --- | --- |\n${rows.join('\n')}`;
  if (errors.length)
    out += `\n\n<details><summary>Recent errors (${errors.length})</summary>\n\n${errors
      .map((e) => `    ${safeLine(e)}`)
      .join('\n')}\n\n</details>`;
  return out;
}

/** The comment a "Same problem" report adds to an existing issue */
export function buildComment(
  input: ReportInput,
  media: ReportMedia,
  reportId: string,
  github?: string
): string {
  const issue = buildIssue(input, media, reportId, github);
  return `**Same problem, reported from the app:** ${safeLine(input.summary)}\n\n${issue.body}`;
}

/** A new report id: r- and six letters or digits */
export function newReportId(random: (n: number) => Uint8Array): string {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return `r-${[...random(6)].map((b) => abc[b % abc.length]).join('')}`;
}
