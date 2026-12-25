/**
 * Report a problem (PLAN-BUG-REPORTS.md): a window in three steps.
 *   1. What's it about? (a category)
 *   2. Tell us more (a summary, the category's fields, screenshots and a
 *      screen recording)
 *   3. Check and send (a preview, what's included automatically, credit)
 * It's posted as an issue on GitHub by the report relay, with no GitHub
 * account needed (desktop/report.cjs sends it). Also: My reports (with the
 * maintainer's replies), the "Report on GitHub instead" way out, the crash
 * prompt, "it's fixed" and "the maintainer replied".
 */
import { helpContext } from '../help';
import './report.css';
import {
  CATEGORIES,
  DETAIL_LABELS,
  LIMITS,
  categoryById,
  fieldsFor,
  githubName,
  isEmail,
  isGithubName,
  problems,
  type Category,
  type ReportCredit,
  type ReportDetails,
  type ReportField,
  type ReportInput,
} from '../../../relay/src/report';
import {
  desktop,
  type MyReply,
  type ReplySendResult,
  type ReportBridge,
  type ReportSendResult,
  type SentReport,
  type WaitingReport,
} from '../desktop';
import { icon, type IconName } from '../icons';
import { showModal } from '../modal';
import { button, clock, el, iconButton, isTop, nextPaint } from './dom';
import { isAcceptedImage, normaliseImage } from './images';
import {
  CREDIT_KEY,
  DRAFT_KEY,
  NOTIFIED_KEY,
  createErrorLog,
  describeStatus,
  draftHasText,
  githubIssueUrl,
  replyCount,
  replyNotice,
  repliesToNotify,
  scrubError,
  unseenCount,
  unseenReplies,
  wasEdited,
  type Draft,
  type IssueStatus,
  type ReportReply,
} from './logic';
import { editPicture } from './markup';
import { createReplyWatch } from './reply-watch';
import { reportsOff } from '../policy';
import {
  issuePoster,
  startRecording,
  trimRecording,
  type Recording,
} from './recorder';

export interface ReportContext {
  toast(
    message: string,
    action?: { label: string; onClick: () => void },
    showFor?: number
  ): void;
  /** The tool open now, by name ("Compress PDF") */
  openTool(): string | null;
  documentCount(): number;
  theme(): 'Light' | 'Dark';
  version: string;
  repo: string;
  /** The user lets Paperwing check online (Preferences ▸ updates): the
   *  status of their reports is checked only then */
  mayCheckOnline(): boolean;
  /** A presentation is on: nothing pops up over it */
  presenting(): boolean;
  /** How many of the maintainer's replies haven't been read (Help's dot,
   *  and the count by My reports) */
  unreadReplies(count: number): void;
}

export interface OpenOptions {
  category?: string;
  /** An error message to start "What happened?" with */
  error?: string;
}

const bridge: ReportBridge | undefined = desktop?.report;
const errors = createErrorLog();
let ctx: ReportContext;

/* Storage (local, per computer) ----------------------------------------- */

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or off: drafts just aren't kept
  }
}

/* What's being written (kept while the app is open) ---------------------- */

interface Picture {
  blob: Blob;
  url: string;
}
interface Attached extends Recording {
  url: string;
  posterUrl: string;
}

const state = {
  category: null as Category | null,
  summary: '',
  fields: {} as Record<string, string>,
  pictures: [] as Picture[],
  recording: null as Attached | null,
  duplicateOf: null as number | null,
  omit: new Set<keyof ReportDetails>(),
  details: {} as ReportDetails,
};

function resetState() {
  state.pictures.forEach((p) => URL.revokeObjectURL(p.url));
  if (state.recording) {
    URL.revokeObjectURL(state.recording.url);
    URL.revokeObjectURL(state.recording.posterUrl);
  }
  Object.assign(state, {
    category: null,
    summary: '',
    fields: {},
    pictures: [],
    recording: null,
    duplicateOf: null,
    omit: new Set(),
    details: {},
  });
  writeJson(DRAFT_KEY, null);
}

let draftTimer = 0;
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => {
    if (!state.category) return;
    const d: Draft = {
      category: state.category.id,
      summary: state.summary,
      fields: state.fields,
      savedAt: Date.now(),
    };
    writeJson(DRAFT_KEY, draftHasText(d) ? d : null);
  }, 300);
}

/* Details filled in automatically ----------------------------------------- */

const cut = (s: string) => s.slice(0, LIMITS.detail);

async function gatherDetails(): Promise<ReportDetails> {
  const fromShell = await bridge?.details().catch((): null => null);
  let language = navigator.language;
  try {
    language =
      new Intl.DisplayNames(['en'], { type: 'language' }).of(
        navigator.language
      ) ?? language;
  } catch {
    // keep the code
  }
  const tool = ctx.openTool();
  const docs = ctx.documentCount();
  const d: ReportDetails = {
    version: ctx.version,
    install: fromShell?.install,
    system:
      fromShell?.system ??
      navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1'),
    display: cut(
      `${fromShell ? `${fromShell.display}, ` : ''}window ${innerWidth}×${innerHeight}`
    ),
    theme: cut(`${ctx.theme()}, ${language}`),
    open: cut(
      [
        tool ? `Tool: ${tool}` : null,
        `${docs} document${docs === 1 ? '' : 's'} open`,
      ]
        .filter(Boolean)
        .join('; ')
    ),
    errors: errors.recent(),
  };
  if (!d.errors?.length) delete d.errors;
  for (const k of Object.keys(d) as (keyof ReportDetails)[])
    if (d[k] == null) delete d[k];
  return d;
}

/* The report as sent ------------------------------------------------------ */

function buildInput(c: ReportCredit): ReportInput {
  const details: ReportDetails = {};
  for (const [k, v] of Object.entries(state.details) as [
    keyof ReportDetails,
    never,
  ][])
    if (!state.omit.has(k)) details[k] = v;
  const fields: Record<string, string> = {};
  for (const f of state.category ? fieldsFor(state.category) : []) {
    const v = (state.fields[f.id] ?? '').trim();
    if (v) fields[f.id] = v;
  }
  const cleanCredit: ReportCredit = {};
  if (c.name?.trim()) cleanCredit.name = c.name.trim();
  if (c.github?.trim()) cleanCredit.github = githubName(c.github.trim());
  if (c.email?.trim()) cleanCredit.email = c.email.trim();
  return {
    category: state.category?.id ?? '',
    summary: state.summary.trim(),
    fields,
    details,
    credit: cleanCredit,
    images: state.pictures.length,
    ...(state.recording
      ? { video: { seconds: Math.round(state.recording.seconds) } }
      : {}),
    ...(state.duplicateOf ? { duplicateOf: state.duplicateOf } : {}),
  };
}

async function collectFiles(): Promise<{ name: string; data: Uint8Array }[]> {
  const files: { name: string; data: Uint8Array }[] = [];
  for (const [i, p] of state.pictures.entries())
    files.push({
      name: `image-${i + 1}`,
      data: new Uint8Array(await p.blob.arrayBuffer()),
    });
  if (state.recording) {
    files.push({
      name: 'video',
      data: new Uint8Array(await state.recording.video.arrayBuffer()),
    });
    files.push({
      name: 'poster',
      data: new Uint8Array(
        await (
          await issuePoster(state.recording.poster, state.recording.seconds)
        ).arrayBuffer()
      ),
    });
  }
  return files;
}

/** Report on GitHub instead: the issue page, filled in, and the pictures
 *  in a folder to drag in */
async function reportOnGithub() {
  const input = buildInput({});
  const files = await collectFiles();
  const count = state.pictures.length + (state.recording ? 1 : 0);
  if (files.length && bridge) {
    try {
      await bridge.saveFiles(files.filter((f) => f.name !== 'poster'));
    } catch {
      // the issue still opens
    }
  }
  const { url, clipboard } = githubIssueUrl(ctx.repo, input, count);
  if (clipboard)
    await navigator.clipboard?.writeText(clipboard).catch(() => {});
  window.open(url, '_blank', 'noopener');
  ctx.toast(
    count
      ? 'The issue opened in your browser. Drag the pictures from the folder into it.'
      : 'The issue opened in your browser.',
    undefined,
    7000
  );
}

/* The window ---------------------------------------------------------------- */

let open_: {
  backdrop: HTMLElement;
  body: HTMLElement;
  title: HTMLElement;
  close(): void;
  hide(): void;
  show(): void;
  busy: boolean;
} | null = null;

function frame(): NonNullable<typeof open_> {
  if (open_) return open_;
  const title = el('h2', {}, 'Report a problem');
  const body = el('div', { class: 'dlg-body rp-body' });
  const box = el(
    'div',
    { class: 'dlg dlg-report', role: 'dialog', 'aria-labelledby': 'rp-title' },
    el(
      'div',
      { class: 'dlg-head' },
      Object.assign(title, { id: 'rp-title' }),
      iconButton('close', 'Close', () => f.close(), 'tb-btn')
    ),
    body
  );
  const backdrop = el('div', { class: 'dlg-backdrop rp-backdrop' }, box);
  const onKey = (e: KeyboardEvent) => {
    if (
      e.key === 'Escape' &&
      backdrop.isConnected &&
      isTop(backdrop) &&
      !f.busy
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      f.close();
    }
  };
  // Pictures can be pasted or dropped anywhere on the window
  backdrop.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files ?? [])].filter(isAcceptedImage);
    if (!files.length || !onStep2) return;
    e.preventDefault();
    void addPictureFiles(files);
  });
  backdrop.addEventListener('dragover', (e) => {
    if (onStep2 && e.dataTransfer?.types.includes('Files')) {
      e.preventDefault();
      box.classList.add('is-dropping');
    }
  });
  backdrop.addEventListener('dragleave', (e) => {
    if (e.target === backdrop || !box.contains(e.relatedTarget as Node))
      box.classList.remove('is-dropping');
  });
  backdrop.addEventListener('drop', (e) => {
    box.classList.remove('is-dropping');
    const files = [...(e.dataTransfer?.files ?? [])].filter(isAcceptedImage);
    if (!files.length || !onStep2) return;
    e.preventDefault();
    void addPictureFiles(files);
  });
  const f = {
    backdrop,
    body,
    title,
    busy: false,
    close() {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      open_ = null;
      onStep2 = null;
    },
    /** Out of the way while capturing (the app behind can be used) */
    hide() {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    },
    show() {
      document.addEventListener('keydown', onKey, true);
      showModal(backdrop);
    },
  };
  open_ = f;
  return f;
}

function setStep(titleText: string, ...content: Node[]) {
  const f = frame();
  f.title.textContent = titleText;
  f.body.replaceChildren(...content);
  f.body.scrollTop = 0;
  queueMicrotask(() =>
    f.body
      .querySelector<HTMLElement>('[data-autofocus]')
      ?.focus({ preventScroll: true })
  );
}

/** Opens the window (at step 1, or at a category's form) */
export function openReport(options: OpenOptions = {}) {
  // (an organization turned reports off: app.ts shows no way in either)
  if (reportsOff) return;
  const f = frame();
  helpContext('report', f.backdrop);
  if (!f.backdrop.isConnected) f.show();
  const forced = options.category ? categoryById(options.category) : undefined;
  if (forced) {
    if (state.category?.id !== forced.id) {
      state.category = forced;
      state.fields = {};
    }
    if (options.error && !state.fields.happened)
      state.fields.happened = `I got this message: “${scrubError(options.error)}”\n\n`;
    if (forced.id === 'wrong-result' && !state.fields.tool)
      state.fields.tool = ctx.openTool() ?? '';
    step2();
  } else if (state.category) step2();
  else step1();
}

/* Step 1 -------------------------------------------------------------------- */

function step1() {
  onStep2 = null;
  const draft = readJson<Draft>(DRAFT_KEY);
  const tiles = CATEGORIES.map((c) =>
    el(
      'button',
      {
        type: 'button',
        class: 'rp-tile',
        onClick: () => {
          state.category = c;
          if (c.id === 'wrong-result' && !state.fields.tool)
            state.fields.tool = ctx.openTool() ?? '';
          step2();
        },
      },
      el('span', { class: 'rp-tile-icon' }, icon(c.icon as IconName, 20)),
      el(
        'span',
        { class: 'rp-tile-text' },
        el('b', {}, c.label),
        el('small', {}, c.hint)
      )
    )
  );
  tiles[0].setAttribute('data-autofocus', '');
  const banner =
    draftHasText(draft) && categoryById(draft.category)
      ? el(
          'div',
          { class: 'rp-banner', role: 'status' },
          el(
            'span',
            {},
            `You have an unsent report: “${draft.summary.trim() || categoryById(draft.category)!.label}”`
          ),
          button(
            'Discard',
            () => {
              resetState();
              step1();
            },
            'quiet-btn'
          ),
          button(
            'Continue',
            () => {
              state.category = categoryById(draft.category)!;
              state.summary = draft.summary;
              state.fields = { ...draft.fields };
              step2();
            },
            'pill-btn'
          )
        )
      : null;
  setStep(
    'Report a problem',
    el(
      'p',
      { class: 'rp-lead' },
      'What’s it about? No account needed: it’s posted on GitHub for you.'
    ),
    ...(banner ? [banner] : []),
    el(
      'div',
      { class: 'rp-tiles', role: 'group', 'aria-label': 'What’s it about?' },
      ...tiles
    ),
    el(
      'div',
      { class: 'dlg-actions' },
      bridge
        ? button('My reports', () => void showMyReports(), 'pill-btn')
        : '',
      button('Cancel', () => frame().close(), 'pill-btn')
    )
  );
}

/* Step 2 -------------------------------------------------------------------- */

/** Set while step 2 shows: re-renders its pictures */
let onStep2: (() => void) | null = null;

function fieldControl(f: ReportField): HTMLElement {
  const id = `rp-f-${f.id}`;
  const value = state.fields[f.id] ?? '';
  const update = (v: string) => {
    state.fields[f.id] = v;
    saveDraft();
  };
  const label = el(
    'label',
    { class: 'rp-label', for: id },
    f.label,
    f.required ? '' : el('span', { class: 'rp-optional' }, ' (optional)')
  );
  if (f.kind === 'choice') {
    const group = el('div', {
      class: 'rp-choices',
      role: 'radiogroup',
      'aria-label': f.label,
    });
    for (const o of f.options ?? []) {
      const input = el('input', {
        type: 'radio',
        name: id,
        value: o,
        checked: value === o,
        onChange: () => update(o),
      });
      group.append(el('label', { class: 'pd-radio' }, input, o));
    }
    return el(
      'div',
      { class: 'rp-field' },
      el(
        'span',
        { class: 'rp-label' },
        f.label,
        el('span', { class: 'rp-optional' }, ' (optional)')
      ),
      group
    );
  }
  const control =
    f.kind === 'text'
      ? el('textarea', {
          id,
          class: 'dlg-input rp-textarea',
          rows: 4,
          maxlength: LIMITS.text,
          placeholder: f.placeholder ?? '',
          required: !!f.required,
          onInput: (e: Event) =>
            update((e.target as HTMLTextAreaElement).value),
        })
      : el('input', {
          id,
          class: 'dlg-input',
          maxlength: LIMITS.line,
          placeholder: f.placeholder ?? '',
          onInput: (e: Event) => update((e.target as HTMLInputElement).value),
        });
  control.value = value;
  return el('div', { class: 'rp-field' }, label, control);
}

function step2() {
  const c = state.category!;
  const summaryCount = el('small', {
    class: 'rp-count',
    'aria-hidden': 'true',
  });
  const summary = el('input', {
    id: 'rp-summary',
    class: 'dlg-input',
    maxlength: LIMITS.summaryMax,
    placeholder:
      c.form === 'feature'
        ? 'For example: Add page numbers to a PDF'
        : c.form === 'question'
          ? 'For example: How do I combine two PDFs?'
          : 'For example: Compress turns photos black',
    'data-autofocus': '',
    onInput: () => {
      state.summary = summary.value;
      summaryCount.textContent = `${summary.value.length}/${LIMITS.summaryMax}`;
      saveDraft();
    },
  });
  summary.value = state.summary;
  summaryCount.textContent = `${summary.value.length}/${LIMITS.summaryMax}`;
  const error = el('p', { class: 'rp-error', role: 'alert' });

  const warnings: Node[] = [];
  if (c.id === 'signing')
    warnings.push(
      el(
        'p',
        { class: 'rp-note' },
        icon('alert', 16),
        'Don’t attach certificates, digital ID files or PINs, and cover names on signatures.'
      )
    );
  if (c.id === 'display')
    warnings.push(
      el(
        'p',
        { class: 'rp-note' },
        icon('camera', 16),
        'A screenshot helps most here.'
      )
    );

  const pictures = el('div', { class: 'rp-pictures' });
  const renderPictures = () => {
    const items: Node[] = state.pictures.map((p, i) =>
      el(
        'div',
        { class: 'rp-thumb' },
        el(
          'button',
          {
            type: 'button',
            class: 'rp-thumb-img',
            title: 'Mark up',
            'aria-label': `Screenshot ${i + 1}: mark up`,
            onClick: async () => {
              frame().hide();
              const edited = await editPicture(p.blob).catch((): null => null);
              frame().show();
              if (edited) {
                URL.revokeObjectURL(p.url);
                state.pictures[i] = {
                  blob: edited,
                  url: URL.createObjectURL(edited),
                };
              }
              renderPictures();
            },
          },
          el('img', { src: p.url, alt: '' })
        ),
        iconButton(
          'close',
          `Remove screenshot ${i + 1}`,
          () => {
            URL.revokeObjectURL(p.url);
            state.pictures.splice(i, 1);
            renderPictures();
          },
          'rp-thumb-remove'
        )
      )
    );
    const r = state.recording;
    if (r)
      items.push(
        el(
          'div',
          { class: 'rp-thumb rp-thumb-video' },
          el('video', {
            src: r.url,
            poster: r.posterUrl,
            controls: true,
            preload: 'metadata',
            'aria-label': `Screen recording, ${clock(r.seconds)}`,
          }),
          el(
            'div',
            { class: 'rp-video-actions' },
            el('span', { class: 'rp-video-len' }, clock(r.seconds)),
            button('Trim', () => trimPanel(), 'quiet-btn'),
            button('Record again', () => void record(), 'quiet-btn'),
            iconButton('trash', 'Remove the recording', () => {
              URL.revokeObjectURL(r.url);
              URL.revokeObjectURL(r.posterUrl);
              state.recording = null;
              renderPictures();
            })
          )
        )
      );
    pictures.replaceChildren(...items);
    shotBtn.disabled = addBtn.disabled = state.pictures.length >= LIMITS.images;
    recBtn.hidden = !!state.recording;
  };
  onStep2 = renderPictures;

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/png,image/jpeg,image/webp,image/gif',
    multiple: true,
    hidden: true,
    onChange: () => {
      void addPictureFiles([...(fileInput.files ?? [])]);
      fileInput.value = '';
    },
  });
  const shotBtn = button('', () => void screenshot());
  shotBtn.replaceChildren(icon('camera', 16), 'Take a screenshot');
  const recBtn = button('', () => void record());
  recBtn.replaceChildren(icon('video', 16), 'Record the screen');
  const addBtn = button('', () => fileInput.click());
  addBtn.replaceChildren(icon('paperclip', 16), 'Add a picture');

  const picturesSection = bridge
    ? el(
        'section',
        { class: 'rp-section', 'aria-labelledby': 'rp-pics-h' },
        el(
          'h3',
          { id: 'rp-pics-h', class: 'rp-label' },
          'Screenshots and recording',
          el('span', { class: 'rp-optional' }, ' (optional)')
        ),
        el(
          'div',
          { class: 'rp-pic-buttons' },
          shotBtn,
          recBtn,
          addBtn,
          fileInput
        ),
        el(
          'p',
          { class: 'pd-hint' },
          `Up to ${LIMITS.images} screenshots and a recording of up to ${LIMITS.videoSeconds} seconds. They’re public: cover anything private with the Box tool. Recordings can’t be edited, so close anything private before recording. You can also paste or drop pictures here.`
        ),
        pictures
      )
    : el('p', { class: 'pd-hint' }, 'Pictures can be added on GitHub.');

  const next = async () => {
    const input = buildInput({});
    const list = problems(input).filter((p) => !/name|GitHub|email/i.test(p));
    if (list.length) {
      error.textContent = list[0];
      const summaryBad = state.summary.trim().length < LIMITS.summaryMin;
      const emptyRequired = [
        ...frame().body.querySelectorAll<HTMLTextAreaElement>(
          'textarea[required]'
        ),
      ].find((t) => !t.value.trim());
      (summaryBad ? summary : emptyRequired)?.focus();
      return;
    }
    if (state.recording && state.recording.video.size > LIMITS.videoBytes) {
      error.textContent =
        'The recording is too large to send. Trim it to make it shorter.';
      return;
    }
    error.textContent = '';
    await step3();
  };

  setStep(
    'Tell us more',
    el(
      'div',
      { class: 'rp-chip-row' },
      el('span', { class: 'rp-chip' }, icon(c.icon as IconName, 16), c.label),
      button('Change', () => step1(), 'quiet-btn rp-change')
    ),
    ...warnings,
    el(
      'div',
      { class: 'rp-field' },
      el(
        'label',
        { class: 'rp-label', for: 'rp-summary' },
        'Summary',
        summaryCount
      ),
      summary,
      el(
        'small',
        { class: 'pd-hint' },
        'One line. It becomes the issue’s title.'
      )
    ),
    ...fieldsFor(c).map(fieldControl),
    picturesSection,
    error,
    el(
      'div',
      { class: 'dlg-actions' },
      button('Back', () => step1(), 'quiet-btn'),
      button('Next', () => void next(), 'accent-btn')
    )
  );
  renderPictures();
}

async function addPictureFiles(files: File[]) {
  for (const file of files) {
    if (state.pictures.length >= LIMITS.images) {
      ctx.toast(`Up to ${LIMITS.images} screenshots per report.`);
      break;
    }
    try {
      const blob = await normaliseImage(file);
      state.pictures.push({ blob, url: URL.createObjectURL(blob) });
    } catch {
      ctx.toast(`Couldn’t use ${file.name || 'that picture'}.`);
    }
  }
  onStep2?.();
}

/** Take a screenshot: the window steps aside for a bar ("Set up what you
 *  want to show, then Capture"), which hides itself for the capture */
async function screenshot() {
  if (!bridge) return;
  const f = frame();
  f.hide();
  const png = await new Promise<Uint8Array | null>((resolve) => {
    const finish = (v: Uint8Array | null) => {
      document.removeEventListener('keydown', onKey, true);
      bar.remove();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(null);
      }
    };
    const capture = async () => {
      bar.style.visibility = 'hidden';
      await nextPaint();
      const data = await bridge.capture().catch((): null => null);
      finish(data);
    };
    const captureBtn = button('Capture', () => void capture(), 'accent-btn');
    const bar = el(
      'div',
      { class: 'rp-capture-bar', role: 'toolbar', 'aria-label': 'Screenshot' },
      icon('camera', 18),
      el(
        'span',
        {},
        el('b', {}, 'Set up what you want to show, then Capture.'),
        el(
          'small',
          {},
          'Menus from the system and other windows aren’t captured.'
        )
      ),
      button('Cancel', () => finish(null), 'pill-btn'),
      captureBtn
    );
    document.addEventListener('keydown', onKey, true);
    document.body.append(bar);
    captureBtn.focus();
  });
  if (!png) {
    f.show();
    return;
  }
  const edited = await editPicture(
    new Blob([new Uint8Array(png)], { type: 'image/png' })
  ).catch((): null => null);
  f.show();
  if (edited && state.pictures.length < LIMITS.images)
    state.pictures.push({ blob: edited, url: URL.createObjectURL(edited) });
  onStep2?.();
}

async function record() {
  if (!bridge) return;
  const f = frame();
  f.hide();
  try {
    const session = await startRecording(bridge);
    const rec = await session.done;
    if (state.recording) {
      URL.revokeObjectURL(state.recording.url);
      URL.revokeObjectURL(state.recording.posterUrl);
    }
    state.recording = {
      ...rec,
      url: URL.createObjectURL(rec.video),
      posterUrl: URL.createObjectURL(rec.poster),
    };
  } catch (err) {
    ctx.toast((err as Error).message || 'The recording didn’t work.');
  }
  f.show();
  onStep2?.();
}

/** Trim: start and end handles, then the part is recorded again */
function trimPanel() {
  const r = state.recording;
  if (!r) return;
  const total = r.seconds;
  const startIn = el('input', {
    type: 'range',
    min: 0,
    max: total,
    step: 0.1,
    value: 0,
    'aria-label': 'Start',
  });
  const endIn = el('input', {
    type: 'range',
    min: 0,
    max: total,
    step: 0.1,
    value: total,
    'aria-label': 'End',
  });
  const label = el('span', { class: 'rp-trim-label' });
  const video = el('video', {
    src: r.url,
    poster: r.posterUrl,
    muted: true,
    preload: 'auto',
    class: 'rp-trim-video',
  });
  const show = () => {
    let a = Number(startIn.value);
    let b = Number(endIn.value);
    if (b - a < 1) {
      if (document.activeElement === startIn) a = Math.max(0, b - 1);
      else b = Math.min(total, a + 1);
      startIn.value = String(a);
      endIn.value = String(b);
    }
    label.textContent = `${clock(a)} to ${clock(b)} (${clock(b - a)})`;
  };
  startIn.addEventListener('input', () => {
    show();
    video.currentTime = Number(startIn.value);
  });
  endIn.addEventListener('input', () => {
    show();
    video.currentTime = Number(endIn.value);
  });
  show();
  const progress = el('progress', {
    class: 'rp-progress',
    max: 1,
    value: 0,
    hidden: true,
  });
  const abort = new AbortController();
  const apply = button(
    'Trim',
    async () => {
      apply.disabled = true;
      progress.hidden = false;
      frame().busy = true;
      try {
        const out = await trimRecording(
          r,
          Number(startIn.value),
          Number(endIn.value),
          (p) => (progress.value = p),
          abort.signal
        );
        URL.revokeObjectURL(r.url);
        URL.revokeObjectURL(r.posterUrl);
        state.recording = {
          ...out,
          url: URL.createObjectURL(out.video),
          posterUrl: URL.createObjectURL(out.poster),
        };
      } catch {
        // cancelled or failed: the recording stays as it was
      }
      frame().busy = false;
      step2();
    },
    'accent-btn'
  );
  setStep(
    'Trim the recording',
    video,
    el(
      'div',
      { class: 'rp-trim' },
      el('label', {}, 'Start', startIn),
      el('label', {}, 'End', endIn),
      label
    ),
    el(
      'p',
      { class: 'pd-hint' },
      'Trimming plays the part you keep once, so it takes as long as that part.'
    ),
    progress,
    el(
      'div',
      { class: 'dlg-actions' },
      button(
        'Cancel',
        () => {
          abort.abort();
          if (!frame().busy) step2();
        },
        'pill-btn'
      ),
      apply
    )
  );
}

/* Step 3 -------------------------------------------------------------------- */

async function step3() {
  onStep2 = null;
  state.details = await gatherDetails();
  const c = state.category!;
  const saved = readJson<ReportCredit>(CREDIT_KEY) ?? {};
  const cred: ReportCredit = { ...saved };

  // Already reported? (one search, when the summary is done)
  const similar = el('div', { class: 'rp-similar' });
  if (bridge && c.form === 'bug' && ctx.mayCheckOnline()) {
    void bridge.search(state.summary).then((issues) => {
      if (!issues.length) return;
      const choice = (n: number | null, text: Node | string) =>
        el(
          'label',
          { class: 'pd-radio' },
          el('input', {
            type: 'radio',
            name: 'rp-dup',
            checked: state.duplicateOf === n,
            onChange: () => {
              state.duplicateOf = n;
              renderPreview();
            },
          }),
          text
        );
      similar.replaceChildren(
        el('h3', { class: 'rp-label' }, 'Is it one of these?'),
        choice(null, 'No, it’s a new problem'),
        ...issues
          .slice(0, 3)
          .map((i) =>
            choice(
              i.number,
              el(
                'span',
                {},
                `Same problem as #${i.number}: ${i.title} `,
                el(
                  'a',
                  { href: i.url, target: '_blank', rel: 'noopener' },
                  'see it'
                )
              )
            )
          ),
        el(
          'p',
          { class: 'pd-hint' },
          'If it’s the same, your report is added to that issue.'
        )
      );
    });
  }

  // The preview: the issue as it will look on GitHub
  const preview = el('div', { class: 'rp-preview', 'aria-label': 'Preview' });
  const renderPreview = () => {
    const input = buildInput(cred);
    const body: Node[] = [];
    if (input.duplicateOf)
      body.push(
        el(
          'p',
          { class: 'rp-preview-dup' },
          `Added as a comment on issue #${input.duplicateOf}.`
        )
      );
    else
      body.push(
        el(
          'h3',
          { class: 'rp-preview-title' },
          `${c.prefix ? `${c.prefix} ` : ''}${input.summary}`
        )
      );
    for (const f of fieldsFor(c)) {
      const v = input.fields[f.id];
      if (!v) continue;
      body.push(
        el('h4', {}, f.label),
        el('p', { class: 'rp-preview-text' }, v)
      );
    }
    if (state.pictures.length || state.recording) {
      body.push(el('h4', {}, 'Screenshots and recording'));
      body.push(
        el(
          'div',
          { class: 'rp-preview-pics' },
          ...state.pictures.map((p, i) =>
            el('img', { src: p.url, alt: `Screenshot ${i + 1}` })
          ),
          state.recording
            ? el('img', {
                src: state.recording.posterUrl,
                alt: `Screen recording, ${clock(state.recording.seconds)}`,
              })
            : ''
        )
      );
    }
    const rows = (Object.keys(DETAIL_LABELS) as (keyof typeof DETAIL_LABELS)[])
      .filter((k) => input.details[k])
      .map((k) =>
        el(
          'tr',
          {},
          el('th', {}, DETAIL_LABELS[k]),
          el('td', {}, String(input.details[k]))
        )
      );
    if (rows.length)
      body.push(
        el('h4', {}, 'Details'),
        el('table', { class: 'rp-preview-table' }, ...rows)
      );
    if (input.details.errors?.length)
      body.push(
        el(
          'details',
          {},
          el('summary', {}, `Recent errors (${input.details.errors.length})`),
          el('pre', {}, input.details.errors.join('\n'))
        )
      );
    const who = input.credit.name
      ? `Reported by ${input.credit.name}${input.credit.github ? ` (@${input.credit.github})` : ''}`
      : input.credit.github
        ? `Reported by @${input.credit.github}`
        : 'Reported anonymously';
    body.push(
      el('p', { class: 'rp-preview-foot' }, `${who} from the Paperwing app`)
    );
    preview.replaceChildren(...body);
  };

  // Included automatically, each can be left out
  const included = el(
    'div',
    { class: 'rp-included' },
    ...(Object.keys(state.details) as (keyof ReportDetails)[]).map((k) => {
      const v = state.details[k]!;
      const text =
        k === 'errors'
          ? `${(v as string[]).length} recent error message${(v as string[]).length === 1 ? '' : 's'}`
          : String(v);
      const label =
        k === 'errors'
          ? 'Errors'
          : DETAIL_LABELS[k as keyof typeof DETAIL_LABELS];
      return el(
        'label',
        { class: 'pd-check' },
        el('input', {
          type: 'checkbox',
          checked: !state.omit.has(k),
          onChange: (e: Event) => {
            if ((e.target as HTMLInputElement).checked) state.omit.delete(k);
            else state.omit.add(k);
            renderPreview();
          },
        }),
        el('span', {}, el('b', {}, `${label}: `), text)
      );
    })
  );

  // Credit
  const creditError = el('p', { class: 'rp-error', role: 'alert' });
  const remember = el('input', { type: 'checkbox', checked: true });
  const creditInput = (
    key: keyof ReportCredit,
    labelText: string,
    hint: string,
    attrs: Record<string, string>
  ) => {
    const input = el('input', {
      class: 'dlg-input',
      id: `rp-c-${key}`,
      ...attrs,
      onInput: () => {
        cred[key] = input.value;
        renderPreview();
      },
    });
    input.value = cred[key] ?? '';
    return el(
      'div',
      { class: 'rp-field' },
      el('label', { class: 'rp-label', for: `rp-c-${key}` }, labelText),
      input,
      el('small', { class: 'pd-hint' }, hint)
    );
  };
  const creditBox = el(
    'details',
    { class: 'rp-credit', open: !!(saved.name || saved.github || saved.email) },
    el('summary', {}, 'Want credit if this gets fixed? (optional)'),
    creditInput(
      'name',
      'Name to credit',
      'Shown on the issue and in the thank-yous.',
      { maxlength: String(LIMITS.name), autocomplete: 'nickname' }
    ),
    creditInput(
      'github',
      'GitHub username',
      'Mentioned on the issue, so you can follow it.',
      { maxlength: '40', autocomplete: 'off', spellcheck: 'false' }
    ),
    creditInput(
      'email',
      'Email',
      'Private: only the maintainer sees it, for questions about the problem.',
      { type: 'email', maxlength: String(LIMITS.email), autocomplete: 'email' }
    ),
    el(
      'div',
      { class: 'rp-remember' },
      el('label', { class: 'pd-check' }, remember, 'Remember on this computer'),
      saved.name || saved.github || saved.email
        ? button(
            'Forget',
            () => {
              writeJson(CREDIT_KEY, null);
              for (const k of ['name', 'github', 'email'] as const) {
                cred[k] = '';
                const i = creditBox.querySelector<HTMLInputElement>(
                  `#rp-c-${k}`
                );
                if (i) i.value = '';
              }
              renderPreview();
            },
            'quiet-btn'
          )
        : ''
    ),
    creditError
  );

  const progress = el('progress', {
    class: 'rp-progress',
    max: 1,
    value: 0,
    hidden: true,
  });
  const sendBtn = button('', () => void send(), 'accent-btn', {
    'data-autofocus': '',
  });
  sendBtn.replaceChildren(
    icon('send', 16),
    bridge ? 'Send' : 'Continue on GitHub'
  );
  const actions = el(
    'div',
    { class: 'dlg-actions' },
    button('Back', () => step2(), 'quiet-btn'),
    bridge
      ? button(
          'Report on GitHub instead',
          () => void reportOnGithub(),
          'pill-btn'
        )
      : '',
    sendBtn
  );

  const send = async (): Promise<void> => {
    if (!bridge) return void reportOnGithub();
    const input = buildInput(cred);
    if (input.credit.github && !isGithubName(input.credit.github)) {
      creditError.textContent =
        'That isn’t a GitHub username (letters, numbers and dashes).';
      creditBox.open = true;
      return;
    }
    if (input.credit.email && !isEmail(input.credit.email)) {
      creditError.textContent = 'That email address doesn’t look right.';
      creditBox.open = true;
      return;
    }
    const list = problems(input);
    if (list.length) {
      creditError.textContent = list[0];
      return;
    }
    writeJson(CREDIT_KEY, remember.checked ? input.credit : null);
    const files = await collectFiles();
    const f = frame();
    f.busy = true;
    progress.hidden = files.length === 0;
    progress.value = 0;
    sendBtn.disabled = true;
    const cancel = button('Cancel', () => void bridge.cancel(), 'pill-btn');
    actions.replaceChildren(
      el('span', { class: 'rp-sending', role: 'status' }, 'Sending…'),
      cancel
    );
    const off = bridge.onProgress((p) => (progress.value = p));
    let result: ReportSendResult;
    try {
      result = await bridge.send(input, files);
    } catch (err) {
      result = {
        ok: false as const,
        kind: 'rejected' as const,
        error: (err as Error).message,
      };
    } finally {
      off();
      f.busy = false;
    }
    if (result.ok === true) {
      resetState();
      sentStep(result.issue, result.url, !!result.comment);
      return;
    }
    const failed = result as Extract<ReportSendResult, { ok: false }>;
    if (failed.kind === 'cancelled') step3Again();
    else if (failed.queued) {
      resetState();
      queuedStep();
    } else failedStep(failed.kind, failed.error, failed.retryAfter ?? null);
  };
  const step3Again = (): void => void step3();

  renderPreview();
  setStep(
    'Check and send',
    similar,
    el('h3', { class: 'rp-label' }, 'Preview'),
    preview,
    el('h3', { class: 'rp-label' }, 'Included automatically'),
    el(
      'p',
      { class: 'pd-hint' },
      'Never your documents, their names or where they are.'
    ),
    included,
    creditBox,
    el(
      'p',
      { class: 'rp-public' },
      icon('alert', 16),
      'This will be posted publicly on GitHub, pictures included. Don’t include anything private.'
    ),
    progress,
    actions
  );
}

/* After sending ------------------------------------------------------------ */

function sentStep(issue: number, url: string, comment: boolean) {
  const copy = button(
    '',
    async () => {
      await navigator.clipboard?.writeText(url).catch(() => {});
      copy.replaceChildren(icon('check', 16), 'Copied');
    },
    'pill-btn'
  );
  copy.replaceChildren(icon('copy', 16), 'Copy link');
  const openBtn = button(
    '',
    () => window.open(url, '_blank', 'noopener'),
    'pill-btn'
  );
  openBtn.replaceChildren(icon('externalLink', 16), 'Open on GitHub');
  setStep(
    'Sent',
    el(
      'div',
      { class: 'rp-result', role: 'status' },
      el('span', { class: 'rp-result-icon is-ok' }, icon('check', 28)),
      el('p', {}, el('b', {}, 'Sent. Thank you!')),
      el(
        'p',
        {},
        comment ? `It was added to issue #${issue}.` : `It’s issue #${issue}.`
      ),
      el(
        'p',
        { class: 'pd-hint' },
        'It’s in Help ▸ My reports, which shows when it’s fixed and the maintainer’s replies.'
      )
    ),
    el(
      'div',
      { class: 'dlg-actions' },
      openBtn,
      copy,
      button('Done', () => frame().close(), 'accent-btn', {
        'data-autofocus': '',
      })
    )
  );
}

function queuedStep() {
  setStep(
    'Saved to send later',
    el(
      'div',
      { class: 'rp-result', role: 'status' },
      el('span', { class: 'rp-result-icon' }, icon('clock', 28)),
      el('p', {}, el('b', {}, 'Paperwing can’t reach the internet right now.')),
      el(
        'p',
        {},
        'Your report is saved, and it’s sent as soon as you’re back online. It’s in Help ▸ My reports until then.'
      )
    ),
    el(
      'div',
      { class: 'dlg-actions' },
      button('Done', () => frame().close(), 'accent-btn', {
        'data-autofocus': '',
      })
    )
  );
}

function failedStep(
  kind: string,
  error: string | undefined,
  retryAfter: number | null
) {
  const hours = retryAfter ? Math.max(1, Math.round(retryAfter / 3600)) : null;
  const message =
    kind === 'limit'
      ? `That’s the most reports one computer can send in a day. Try again ${hours && hours < 20 ? `in about ${hours} hour${hours === 1 ? '' : 's'}` : 'tomorrow'}, or report it on GitHub instead.`
      : kind === 'paused'
        ? 'Reporting from the app is paused for now. You can report it on GitHub instead.'
        : `${error ?? 'It couldn’t be sent.'} You can report it on GitHub instead.`;
  setStep(
    'Not sent',
    el(
      'div',
      { class: 'rp-result', role: 'alert' },
      el('span', { class: 'rp-result-icon is-bad' }, icon('alert', 28)),
      el('p', {}, message),
      el('p', { class: 'pd-hint' }, 'Your report is kept as a draft.')
    ),
    el(
      'div',
      { class: 'dlg-actions' },
      button('Back', () => void step3(), 'quiet-btn'),
      button(
        'Report on GitHub instead',
        () => void reportOnGithub(),
        'accent-btn',
        { 'data-autofocus': '' }
      )
    )
  );
}

/* My reports ---------------------------------------------------------------- */

const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const dateTimeText = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
/** GitHub pages only (the relay's links are checked, this is belt and
 *  braces) */
const openGithub = (url: string | null) => {
  if (url && /^https:\/\/github\.com\//.test(url))
    window.open(url, '_blank', 'noopener');
};

/** My reports. `open`: reports to show with their replies open (the
 *  "replied" notice's View), which marks them seen */
export async function showMyReports(options: { open?: string[] } = {}) {
  if (!bridge || reportsOff) return;
  const list = el('div', { class: 'rp-list' });
  const f = frame();
  helpContext('my-reports', f.backdrop);
  if (!f.backdrop.isConnected) f.show();
  onStep2 = null;
  // Reports shown with their replies open (kept when the list is redrawn)
  const opened = new Set(options.open ?? []);
  const render = async () => {
    const [sent, waiting] = await Promise.all([
      bridge.history(),
      bridge.outbox(),
    ]);
    const rows: Node[] = [];
    // Status and replies come from the relay, only with the online check on
    if (sent.length && !ctx.mayCheckOnline())
      rows.push(
        el(
          'p',
          { class: 'rp-note rp-offline-note' },
          icon('alert', 16),
          'What became of your reports, and the maintainer’s replies, are checked online. Turn on “Check for updates” in Preferences to see them.'
        )
      );
    for (const w of waiting) rows.push(waitingRow(w, render));
    const statusCells = new Map<number, HTMLElement[]>();
    const replySlots = new Map<string, HTMLElement>();
    for (const r of sent) {
      const cell = el('span', { class: 'rp-status' }, '');
      statusCells.set(r.issue, [...(statusCells.get(r.issue) ?? []), cell]);
      const slot = el('div', { class: 'rp-reply-slot' });
      replySlots.set(r.reportId, slot);
      rows.push(
        el(
          'div',
          { class: 'rp-item', 'data-report': r.reportId },
          sentRow(r, cell, render),
          slot
        )
      );
    }
    if (!rows.length)
      rows.push(
        el(
          'p',
          { class: 'rp-empty' },
          'Reports you send from Paperwing show up here, with what became of them and the maintainer’s replies.'
        )
      );
    list.replaceChildren(...rows);
    // The replies known so far (kept from last time: offline, they stay)
    const showReplies = (reports: SentReport[]) => {
      for (const r of reports) {
        const slot = replySlots.get(r.reportId);
        if (!slot) continue;
        // (a reply being written stays as it is, with the cursor in it)
        const writing =
          slot.querySelector<HTMLTextAreaElement>('.rp-reply-input');
        const focused = !!writing && document.activeElement === writing;
        const caret = writing?.selectionStart ?? null;
        // (a reply that came in while it was open is seen too)
        slot.replaceChildren(
          repliesBlock(
            r,
            opened.has(r.reportId),
            (open) =>
              open ? opened.add(r.reportId) : opened.delete(r.reportId),
            render
          ) ?? ''
        );
        const again =
          slot.querySelector<HTMLTextAreaElement>('.rp-reply-input');
        if (again && focused) {
          again.focus({ preventScroll: true });
          if (caret !== null) again.setSelectionRange(caret, caret);
        }
      }
    };
    showReplies(sent);
    if (sent.length && ctx.mayCheckOnline()) {
      for (const cells of statusCells.values())
        for (const c of cells) c.textContent = 'Checking…';
      const statuses = await bridge.status([
        ...new Set(sent.map((r) => r.issue)),
      ]);
      replyWatch.checked(!!statuses);
      void refreshUnread();
      for (const [n, cells] of statusCells) {
        const d = describeStatus(statuses?.[n] ?? undefined, ctx.version);
        for (const c of cells) {
          c.textContent = statuses ? d.label : '';
          c.dataset.kind = d.kind;
        }
      }
      if (statuses && list.isConnected) {
        const fresh = await bridge.history();
        showReplies(fresh);
        // Shown here: no notice about them later
        const told = repliesToNotify(fresh).map((r) => r.reportId);
        if (told.length) await bridge.markNotified(told);
      }
    }
  };
  setStep(
    'My reports',
    list,
    el(
      'div',
      { class: 'dlg-actions' },
      button(
        'Report a problem…',
        () => {
          state.category = null;
          step1();
        },
        'pill-btn'
      ),
      button('Close', () => frame().close(), 'accent-btn', {
        'data-autofocus': '',
      })
    )
  );
  await render();
  // (from the notice: the report with the reply, in view)
  list.querySelector('.rp-replies[open]')?.scrollIntoView({ block: 'nearest' });
}

/**
 * A report's replies from the maintainer, oldest first: closed until it's
 * opened, which marks them seen. "New reply" stands on it until then; each
 * new one keeps its "New" while the list is open.
 */
function repliesBlock(
  r: SentReport,
  open: boolean,
  onToggle: (open: boolean) => void,
  rerender: () => Promise<void>
): HTMLElement | null {
  const replies = r.replies ?? [];
  const mine = r.mine ?? [];
  const canReply = !!r.canReply && !r.gone;
  // Nothing yet: the reporter can add details for the maintainer
  if (!replies.length && !mine.length)
    return canReply ? replyArea(r, rerender, 'Add details') : null;
  const unseen = new Set(unseenReplies(r).map((x) => x.id));
  // The conversation: the maintainer's replies and the reporter's, by time
  const thread = [
    ...replies.map((x) => ({
      at: Date.parse(x.createdAt),
      item: replyItem(x, unseen.has(x.id), !r.gone),
    })),
    ...mine.map((x) => ({ at: Date.parse(x.createdAt), item: myReplyItem(x) })),
  ].sort((a, b) => a.at - b.at);
  const badge = unseen.size
    ? el(
        'span',
        { class: 'rp-new' },
        unseen.size === 1 ? 'New reply' : `${unseen.size} new replies`
      )
    : null;
  const details = el(
    'details',
    { class: 'rp-replies' },
    el(
      'summary',
      {},
      icon('chevronRight', 14),
      el(
        'span',
        {},
        replies.length
          ? `${replyCount(replies.length)} from the maintainer${mine.length ? ` · ${mine.length} from you` : ''}`
          : `${replyCount(mine.length)} from you`
      ),
      badge
    ),
    // (the issue was deleted: its replies stay, as they were, with no
    // links to a page that's gone)
    r.gone
      ? el(
          'p',
          { class: 'rp-reply-more rp-gone' },
          'This issue is no longer on GitHub. These are the replies as they were.'
        )
      : null,
    el('ol', { class: 'rp-reply-list' }, ...thread.map((t) => t.item)),
    !r.gone && (r.olderReplies || r.earlierOnGithub)
      ? el(
          'p',
          { class: 'rp-reply-more' },
          // (only counted ones are "are"; pages not read "may be")
          r.olderReplies
            ? 'Earlier replies are on GitHub. '
            : 'Earlier replies may be on GitHub. ',
          button('Open the issue', () => openGithub(r.url), 'rp-link-btn')
        )
      : null,
    canReply ? replyArea(r, rerender, 'Reply') : null
  );
  let marked = false;
  const markSeen = () => {
    if (marked || !unseen.size) return;
    marked = true;
    badge?.remove();
    void seen(r.reportId);
  };
  details.addEventListener('toggle', () => {
    onToggle(details.open);
    if (details.open) markSeen();
  });
  if (open) {
    details.open = true;
    markSeen();
  }
  return details;
}

/** One reply: who and when (and "edited"), its words as text */
function replyItem(
  x: ReportReply,
  isNew: boolean,
  linked: boolean
): HTMLElement {
  return el(
    'li',
    { class: 'rp-reply', 'data-reply': x.id, 'data-new': isNew },
    el(
      'div',
      { class: 'rp-reply-head' },
      el('b', {}, x.author),
      el(
        'span',
        {},
        `${dateTimeText(x.createdAt)}${wasEdited(x) ? ' · edited' : ''}`
      ),
      isNew ? el('span', { class: 'rp-new' }, 'New') : null
    ),
    // (text only: the reply is never read as markup)
    el('p', { class: 'rp-reply-text' }, x.text),
    linked && x.truncated && x.url
      ? button(
          'Read the rest on GitHub',
          () => openGithub(x.url),
          'rp-link-btn'
        )
      : null
  );
}

/** A reply the reporter sent: "You", when, the words */
function myReplyItem(x: MyReply): HTMLElement {
  return el(
    'li',
    { class: 'rp-reply rp-mine', 'data-mine': x.id },
    el(
      'div',
      { class: 'rp-reply-head' },
      el('b', {}, 'You'),
      el('span', {}, dateTimeText(x.createdAt))
    ),
    el('p', { class: 'rp-reply-text' }, x.text)
  );
}

/** What the reporter is writing, per report (kept while My reports redraws
 *  and between openings, until it's sent or cancelled) */
const replyDrafts = new Map<string, string>();
/** The most characters of a reply (relay/src/reply.ts) */
const MAX_REPLY = 2000;

/**
 * Reply (or "Add details" before anyone replied): a box for the reporter's
 * answer, posted on the report's issue by the relay, without their name.
 */
function replyArea(
  r: SentReport,
  rerender: () => Promise<void>,
  label: 'Reply' | 'Add details'
): HTMLElement {
  const area = el('div', { class: 'rp-reply-area' });
  const startButton = () =>
    button(
      label,
      () => {
        replyDrafts.set(r.reportId, replyDrafts.get(r.reportId) ?? '');
        showForm(true);
      },
      'rp-link-btn rp-reply-start',
      { 'aria-expanded': 'false' }
    );
  const showForm = (focus: boolean) => {
    const input = el('textarea', {
      class: 'dlg-input rp-textarea rp-reply-input',
      rows: '4',
      'aria-label':
        label === 'Reply'
          ? 'Your reply to the maintainer'
          : 'More details for the maintainer',
      placeholder:
        label === 'Reply'
          ? 'Answer the maintainer’s questions, or add anything that helps.'
          : 'Anything you’ve found out since: when it happens, what you tried.',
    });
    input.value = replyDrafts.get(r.reportId) ?? '';
    const count = el('small', {
      class: 'rp-reply-count',
      'aria-live': 'polite',
    });
    const error = el('p', { class: 'rp-error', role: 'alert' });
    const sendBtn = button(
      'Send',
      () => void send(),
      'accent-btn rp-reply-send'
    );
    const cancelBtn = button(
      'Cancel',
      () => {
        replyDrafts.delete(r.reportId);
        area.replaceChildren(startButton());
      },
      'pill-btn'
    );
    const length = () => [...input.value.trim()].length;
    const update = () => {
      const n = length();
      count.textContent =
        n > MAX_REPLY - 200
          ? `${n.toLocaleString()} of ${MAX_REPLY.toLocaleString()} characters`
          : '';
      count.dataset.over = String(n > MAX_REPLY);
      sendBtn.disabled = n === 0 || n > MAX_REPLY;
    };
    input.addEventListener('input', () => {
      replyDrafts.set(r.reportId, input.value);
      error.textContent = '';
      update();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (!sendBtn.disabled) void send();
      }
    });
    const send = async () => {
      if (!bridge || sendBtn.disabled) return;
      sendBtn.disabled = true;
      cancelBtn.disabled = true;
      input.readOnly = true;
      sendBtn.textContent = 'Sending…';
      const result = await bridge
        .reply(r.reportId, input.value)
        .catch((): ReplySendResult => ({ ok: false, kind: 'offline' }));
      if (result.ok) {
        replyDrafts.delete(r.reportId);
        await rerender();
        return;
      }
      const failed = result as Extract<ReplySendResult, { ok: false }>;
      input.readOnly = false;
      cancelBtn.disabled = false;
      sendBtn.textContent = 'Send';
      update();
      error.textContent =
        failed.kind === 'offline'
          ? 'Couldn’t send it: Paperwing’s report service can’t be reached. Your reply is still here; try again in a while.'
          : failed.kind === 'paused'
            ? 'Replies are paused for now. Your reply is still here; try again later.'
            : failed.error || 'Couldn’t send it.';
      if (failed.gone || failed.closed) {
        input.readOnly = true;
        sendBtn.disabled = true;
      }
      if (failed.gone) await rerender();
    };
    area.replaceChildren(
      el(
        'div',
        { class: 'rp-reply-form' },
        input,
        el(
          'p',
          { class: 'rp-note rp-reply-note' },
          'Posted on the report’s public page on GitHub, without your name.'
        ),
        error,
        el('div', { class: 'rp-reply-actions' }, count, cancelBtn, sendBtn)
      )
    );
    update();
    if (focus) {
      input.focus({ preventScroll: true });
      area.scrollIntoView({ block: 'nearest' });
    }
  };
  if (replyDrafts.has(r.reportId)) showForm(false);
  else area.append(startButton());
  return area;
}

function sentRow(
  r: SentReport,
  statusCell: HTMLElement,
  rerender: () => Promise<void>
) {
  return el(
    'div',
    { class: 'rp-row' },
    el(
      'div',
      { class: 'rp-row-text' },
      el('b', {}, r.summary),
      el(
        'small',
        {},
        `${r.comment ? `Added to #${r.issue}` : `#${r.issue}`} · ${dateText(r.sentAt)}`
      )
    ),
    statusCell,
    iconButton('externalLink', `Open #${r.issue} on GitHub`, () => {
      // (the replies are read there)
      if (unseenReplies(r).length) void seen(r.reportId);
      window.open(r.url, '_blank', 'noopener');
    }),
    iconButton('trash', 'Remove from this list', async () => {
      await bridge!.forget(r.reportId);
      void refreshUnread();
      await rerender();
    })
  );
}

function waitingRow(w: WaitingReport, rerender: () => Promise<void>) {
  const days = Math.floor((Date.now() - w.savedAt) / 86_400_000);
  return el(
    'div',
    { class: 'rp-row' },
    el(
      'div',
      { class: 'rp-row-text' },
      el('b', {}, w.summary),
      el(
        'small',
        {},
        w.failed
          ? `Couldn’t be sent: ${w.failed}`
          : `Waiting to send · saved ${days ? `${days} day${days === 1 ? '' : 's'} ago` : 'today'}`
      )
    ),
    w.failed
      ? ''
      : button(
          'Send now',
          async () => {
            const { sent } = await bridge!.sendOutbox();
            if (!sent)
              ctx.toast('Still can’t reach the internet. It’ll be sent later.');
            await rerender();
          },
          'quiet-btn'
        ),
    iconButton('trash', 'Delete this report', async () => {
      await bridge!.discardOutbox(w.id);
      await rerender();
    })
  );
}

/* Replies not read yet ------------------------------------------------------ */

let unreadAsked = 0;
/** Tells the app how many replies wait to be read (from the list kept on
 *  this computer: nothing is asked online) */
async function refreshUnread() {
  if (!bridge) return;
  const mine = ++unreadAsked;
  const list = await bridge.history().catch((): null => null);
  // (a later count is on its way: that one tells)
  if (list && mine === unreadAsked) ctx.unreadReplies(unseenCount(list));
}

/** The user read a report's replies */
async function seen(reportId: string) {
  await bridge?.markSeen(reportId).catch(() => {});
  await refreshUnread();
}

/* Start-up: errors, crashes, waiting reports, "it's fixed", replies --------- */

/** An error the user saw (it goes in the next report's recent errors) */
export function noteError(message: string) {
  errors.add(message);
}

export function initReports(context: ReportContext) {
  ctx = context;
  window.addEventListener('error', (e) => {
    const where = e.filename
      ? ` (${e.filename.split('/').pop()}:${e.lineno})`
      : '';
    errors.add(`${e.message}${where}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string } | undefined;
    errors.add(`Unhandled: ${r?.message ?? String(e.reason)}`);
  });
  // (reports turned off: no crash prompt, nothing waiting is sent, no
  // "it's fixed")
  if (!bridge || reportsOff) return;

  bridge.onSent((r) =>
    ctx.toast(
      `Your report was sent: issue #${r.issue}`,
      {
        label: 'Open',
        onClick: () => window.open(r.url, '_blank', 'noopener'),
      },
      8000
    )
  );
  window.addEventListener('online', () => void bridge.sendOutbox());

  void refreshUnread();
  setTimeout(() => {
    void startupChecks().finally(() => void replyWatch.tick());
  }, 4000);
  replyWatch.start();
}

async function startupChecks() {
  if (!bridge) return;
  const crash = await bridge.lastCrash();
  if (crash) {
    ctx.toast(
      'Paperwing closed unexpectedly last time. Report it?',
      { label: 'Report', onClick: () => openReport({ category: 'crash' }) },
      15000
    );
    // (and on: a reply may be waiting too, and toasts stack)
  }
  const waiting = await bridge.outbox();
  const old = waiting.filter(
    (w) => !w.failed && Date.now() - w.savedAt > 7 * 86_400_000
  );
  if (old.length) {
    ctx.toast(
      old.length === 1
        ? 'A report you wrote a week ago still hasn’t been sent.'
        : `${old.length} reports from over a week ago still haven’t been sent.`,
      { label: 'Show', onClick: () => void showMyReports() },
      12000
    );
  }
}

/** What became of the reports, and the maintainer's replies: at start and
 *  every few hours after (reply-watch.ts) */
const replyWatch = createReplyWatch(async () => {
  if (!bridge || !ctx.mayCheckOnline() || ctx.presenting()) return null;
  const before = await bridge.history();
  if (!before.length) return null;
  const statuses = await bridge.status(
    [...new Set(before.map((r) => r.issue))].slice(0, 20)
  );
  if (!statuses) return false;
  // (read again: the status check kept the replies it found)
  const sent = await bridge.history();
  void refreshUnread();
  // (a presentation began meanwhile: told about after it)
  if (ctx.presenting()) return null;
  notifyFixed(sent, statuses);
  await notifyReplies(sent);
  return true;
});

/** Asks now if it's time to (the app checks drive the clock) */
export const tickReplies = () => replyWatch.tick();

/** "It's fixed in this version", once per issue */
function notifyFixed(
  sent: SentReport[],
  statuses: Record<string, IssueStatus>
) {
  const notified = new Set(readJson<number[]>(NOTIFIED_KEY) ?? []);
  const fixed = sent.filter(
    (r) =>
      !notified.has(r.issue) &&
      describeStatus(statuses[r.issue], ctx.version).fixedHere
  );
  if (!fixed.length) return;
  writeJson(
    NOTIFIED_KEY,
    [...notified, ...fixed.map((r) => r.issue)].slice(-200)
  );
  if (fixed.length === 1)
    ctx.toast(
      `The problem you reported (#${fixed[0].issue}) is fixed in this version. Thank you!`,
      {
        label: 'Open',
        onClick: () => window.open(fixed[0].url, '_blank', 'noopener'),
      },
      12000
    );
  else
    ctx.toast(
      `${fixed.length} problems you reported are fixed in this version. Thank you!`,
      { label: 'Show', onClick: () => void showMyReports() },
      12000
    );
}

/** "The maintainer replied", once per reply (kept in My reports' list, so
 *  not again after a restart); View opens My reports at the reply */
async function notifyReplies(sent: SentReport[]) {
  const replied = repliesToNotify(sent);
  if (!replied.length) return;
  const ids = replied.map((r) => r.reportId);
  await bridge!.markNotified(ids);
  ctx.toast(
    replyNotice(replied),
    { label: 'View', onClick: () => void showMyReports({ open: ids }) },
    12000
  );
}
