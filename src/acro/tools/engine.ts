/**
 * The engine behind a native tool: the tool's BentoPDF page, loaded off
 * screen and never seen (see src/reskin/engine.ts for the page's side).
 * Paperwing draws the tool's options itself; this sets them on the page,
 * presses its button and collects what it makes.
 */
import type { EngineControl } from '../../reskin/engine';
import { toolsOrigin } from '../../reskin/origins';
import { getThemePref } from '../../reskin/theme';

export type { EngineControl };

export interface EngineFile {
  blob: Blob;
  name: string;
}

export interface EngineMessage {
  title: string;
  text: string;
  kind: 'success' | 'error' | 'info';
}

export interface EngineResult {
  files: EngineFile[];
  messages: EngineMessage[];
  /** What the tool showed (a spec's `info`), as the page's HTML: sanitize
   *  before use */
  info?: string | null;
  /** What the page copied to the clipboard (the app copies it) */
  clipboard?: string;
}

/** Asks for a locked file's password (null: skip the file) */
export type PasswordAsk = (
  name: string,
  wrong: boolean
) => Promise<string | null>;

export interface RunOptions {
  onProgress?: (p: Progress) => void;
  /** The page's element holding what the tool shows, read once it's done */
  info?: string;
  /** Buttons pressed first, each once the page is quiet again (Generate
   *  preview before Create, Detect before Remove) */
  before?: string[];
  /** A second button the tool shows when its work is done, pressed to get
   *  the result (OCR's "Download searchable PDF") */
  then?: string;
  /** A status line whose text is a message (tools that don't alert) */
  status?: string;
  /** The page asks something (its own confirm dialog): the answer */
  onConfirm?: (title: string, text: string) => Promise<boolean>;
  /** The page asks for a locked file's password (else the engine's own
   *  onPassword; with neither, the file is skipped, as Skip does) */
  onPassword?: PasswordAsk;
  /** Lazily drawn parts the values need, drawn first (spec.reveal) */
  reveal?: string[];
  /** Keys the page may not have (skipped when missing) */
  optional?: string[];
  /** Keys after which the page takes longer to be quiet (a page shown in
   *  its own preview: it renders, then fills its options) */
  slow?: string[];
  /** Rows the page shows once it has read the files (it reads them one
   *  by one, its loader off between them): waited for before the button */
  loaded?: { selector: string; count: number };
}

export interface Progress {
  text: string;
  percent?: number;
}

const ORIGIN = toolsOrigin();
/** Longest a page takes to start, and to answer a quick question. The
 *  work itself (taking the files, a run) has no limit: OCR of a long scan
 *  or a big Office file takes as long as it takes, and closing the tool
 *  stops it. */
const LOAD_TIMEOUT_MS = 30000;
/** No time limit */
const NO_LIMIT = 0;
/** Quiet time after the work seems done before the run counts as over
 *  (a tool may hide its loader, then download, then say so) */
const SETTLE_MS = 700;
/** Quiet time once the page has given its files and said it's done (any
 *  more files it gives come together with them) */
const DONE_MS = 100;
/** Quiet time when the loader went away but nothing came of it yet (no
 *  file, no verdict): many pages hide it to check for passwords between
 *  loading their engine and the work (PDF to Word: load PyMuPDF, hide,
 *  check each file, show again), and that check can take seconds */
const GAP_MS = 5000;
/** A tool that only shows something may never say it's done: the longest
 *  it waits without a sign of work before its run counts as over (sooner
 *  once the page is quiet) */
const QUIET_MS = 1500;
/** Pause after files given to a control (read before anything depends on
 *  them) */
const STEP_MS = 250;
/** Quiet time the page needs after a slow step (spec.perPage's page box) */
const SLOW_QUIET_MS = 1200;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Values that give files to a control */
const givesFiles = (values: Record<string, unknown>) =>
  Object.values(values).some(
    (v) => Array.isArray(v) && v.some((x) => x instanceof File)
  );

/** Copies in memory of files picked from disk, by the file */
const copies = new WeakMap<File, Promise<File>>();

/**
 * A file picked from disk (an <input>, a drop) is read from its path when
 * it's used. The tool pages run in their own process, which may not read
 * that path: Chromium ends the page ("bad IPC message"), and the run never
 * finishes. So every file goes to the page as a copy in memory (made once
 * per file).
 */
// (-2: the first list also counted engines loaded ahead of a run, so a
// tool once loaded for nothing stayed so; it's learned again from use)
const USED_KEY = 'paperwing:tool-engines-2';

/** Tools that always start PyMuPDF (so even their first run has it
 *  ready); others are learned as they use it (noteEngineUsed). (Not CBZ
 *  to PDF: only its .cbr files need it, and starting it for nothing held
 *  up every .cbz by 2 s.) */
const ALWAYS_PYMUPDF = [
  'deskew-pdf',
  'email-to-pdf',
  'epub-to-pdf',
  'extract-images',
  'extract-tables',
  'fb2-to-pdf',
  'mobi-to-pdf',
  'pdf-to-csv',
  'pdf-to-excel',
  'pdf-to-markdown',
  'pdf-to-svg',
  'pdf-to-text',
  'pdf-to-word',
  'prepare-pdf-for-ai',
  'psd-to-pdf',
  'rasterize-pdf',
  'txt-to-pdf',
  'xps-to-pdf',
];

/** Tools that always start LibreOffice */
const ALWAYS_LIBREOFFICE = [
  'excel-to-pdf',
  'odg-to-pdf',
  'odp-to-pdf',
  'ods-to-pdf',
  'odt-to-pdf',
  'pages-to-pdf',
  'powerpoint-to-pdf',
  'pub-to-pdf',
  'rtf-to-pdf',
  'vsd-to-pdf',
  'word-to-pdf',
  'wpd-to-pdf',
  'wps-to-pdf',
];

/** The engines (PyMuPDF, LibreOffice) each tool page has loaded, by page */
function usedEngines(href: string): string[] {
  const path = new URL(href, location.href).pathname;
  const is = (ids: string[]) => ids.some((id) => path.endsWith(`/${id}.html`));
  const seeded = [
    ...(is(ALWAYS_PYMUPDF) ? ['pymupdf'] : []),
    ...(is(ALWAYS_LIBREOFFICE) ? ['libreoffice'] : []),
  ];
  try {
    const all = JSON.parse(localStorage.getItem(USED_KEY) || '{}');
    const list = all[path];
    const learned: string[] = Array.isArray(list)
      ? list.filter((x) => typeof x === 'string')
      : [];
    return [...new Set([...seeded, ...learned])];
  } catch {
    return seeded;
  }
}

function noteEngineUsed(href: string, name: string): void {
  try {
    const all = JSON.parse(localStorage.getItem(USED_KEY) || '{}');
    const key = new URL(href, location.href).pathname;
    const list: string[] = Array.isArray(all[key]) ? all[key] : [];
    if (list.includes(name)) return;
    all[key] = [...list, name];
    localStorage.setItem(USED_KEY, JSON.stringify(all));
  } catch {
    /* not kept: it's only a head start */
  }
}

/** A page's progress message, as a node's step shows it: its words and
 *  percent while it works; empty words once its loader is gone */
export function nodeProgress(d: Record<string, unknown>): Progress | undefined {
  if (d.type !== 'acro:progress') return undefined;
  if (d.done) return { text: '' };
  return {
    text: String(d.text ?? ''),
    percent:
      typeof d.percent === 'number' && Number.isFinite(d.percent)
        ? d.percent
        : undefined,
  };
}

/** What the tool page itself said went wrong ("No tables were detected
 *  in this PDF."): its verdict on this document, not a fault in the app */
export class ToolSaid extends Error {
  override name = 'ToolSaid';
}

/** The work was stopped (ToolEngine.stop): nothing came of it */
export class ToolStopped extends Error {
  override name = 'ToolStopped';
  constructor() {
    super('Stopped');
  }
}

export function inMemory(file: File): Promise<File> {
  let copy = copies.get(file);
  if (!copy) {
    copy = file.arrayBuffer().then(
      (data) =>
        new File([data], file.name, {
          type: file.type,
          lastModified: file.lastModified,
        })
    );
    copies.set(file, copy);
    copy.catch(() => copies.delete(file));
  }
  return copy;
}

/** Values with every file in them (alone or in a list) in memory */
async function valuesInMemory(
  values: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values))
    out[k] =
      v instanceof File
        ? await inMemory(v)
        : Array.isArray(v) && v.some((x) => x instanceof File)
          ? await Promise.all(
              v.map((x) => (x instanceof File ? inMemory(x) : x))
            )
          : v;
  return out;
}

let host: HTMLElement | null = null;
/** Where engines live: in the page but out of sight and out of reach */
function engineHost(): HTMLElement {
  if (host?.isConnected) return host;
  host = document.createElement('div');
  host.className = 'tool-engines';
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  // Full size (tools lay out and measure) and on screen, but unseen,
  // behind everything: Chromium runs an off-screen cross-origin frame's
  // timers once a second, which made every step of a run wait a second
  Object.assign(host.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '-1',
    width: '1280px',
    height: '900px',
    overflow: 'hidden',
    opacity: '0',
    pointerEvents: 'none',
    contain: 'strict',
  });
  document.body.append(host);
  return host;
}

let nextId = 1;

export class ToolEngine {
  /** The page (a new one after stop()) */
  frame: HTMLIFrameElement;
  /** The page's address (to load it afresh) */
  private readonly href: string;
  /** Run once already: the next run starts from a fresh page (tools keep
   *  their last result on screen, or start over half way) */
  private used = false;
  private disposed = false;
  /** The files it works on (the document first), given again before each
   *  run: many tools start over once they've made their result */
  private files: File[] = [];
  private listeners = new Set<(data: Record<string, unknown>) => void>();
  /** Asks for locked files' passwords when the page's prompt shows (the
   *  app's password dialog); a run's own onPassword comes first */
  onPassword: PasswordAsk | null = null;
  private runPassword: PasswordAsk | null = null;
  /** The page's password prompt being answered */
  private prompting: Promise<void> | null = null;
  /** One thing at a time on the page (a run, a read, a live mirror) */
  private chain: Promise<unknown> = Promise.resolve();
  /** Stopped (stop()): what's going on on the page ends, and anything it
   *  waits for next fails at once, until the next thing starts */
  private halted = false;
  /** How each wait going on fails (stop()) */
  private waits = new Set<(err: Error) => void>();
  /** What the page has for live notes (spec `live`): its files, by
   *  identity; null once anything else used the page */
  private mirrored: { files: File[] } | null = null;
  private onMessage = (e: MessageEvent) => {
    if (e.origin !== ORIGIN || e.source !== this.frame.contentWindow) return;
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'acro:password') this.answerPasswords(e.data);
    if (e.data.type === 'acro:engine-used' && typeof e.data.name === 'string')
      noteEngineUsed(this.href, e.data.name);
    for (const fn of [...this.listeners]) fn(e.data);
  };

  /** The page's password prompt: each file asked for in turn, the answers
   *  sent back. Listeners hear 'acro:password-done' afterwards. */
  private answerPasswords(d: Record<string, unknown>) {
    const names = Array.isArray(d.files) ? d.files.map(String) : [];
    const wrong = d.wrong === true;
    const ask = this.runPassword ?? this.onPassword;
    const work = (async (): Promise<void> => {
      const passwords: (string | null)[] = [];
      for (const name of names)
        passwords.push(
          ask ? await ask(name, wrong).catch((): null => null) : null
        );
      this.post({ type: 'acro:password-answer', passwords });
    })();
    const done: Promise<void> = work.finally(() => {
      if (this.prompting === done) this.prompting = null;
      for (const fn of [...this.listeners]) fn({ type: 'acro:password-done' });
    });
    this.prompting = done;
  }

  /** Runs on the page once whatever else is using it is done */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const start = () => {
      this.halted = false;
      return fn();
    };
    const next = this.chain.then(start, start);
    this.chain = next.catch(() => {});
    return next;
  }

  private constructor(href: string) {
    const src = new URL(
      href,
      ORIGIN === location.origin ? location.href : `${ORIGIN}/`
    );
    src.searchParams.set('embed', 'engine');
    src.searchParams.set('theme', getThemePref());
    src.searchParams.set('doc', '1');
    this.href = src.href;
    this.frame = ToolEngine.makeFrame(src.href);
    window.addEventListener('message', this.onMessage);
    engineHost().append(this.frame);
  }

  private static makeFrame(src: string): HTMLIFrameElement {
    const frame = document.createElement('iframe');
    frame.className = 'tool-engine';
    frame.src = src;
    frame.tabIndex = -1;
    // As the visible tool frames have (see createFrameTool)
    frame.allow =
      'cross-origin-isolated; clipboard-read; clipboard-write; local-fonts';
    Object.assign(frame.style, {
      width: '100%',
      height: '100%',
      border: '0',
    });
    return frame;
  }

  /**
   * Stops what the page is doing (a run that shows no sign of finishing:
   * Stop): it fails with ToolStopped, and the page goes, with its workers
   * and whatever they were stuck on. A new page loads for the next run.
   */
  stop(): void {
    if (this.disposed) return;
    this.halted = true;
    // (a blank page in its place, loaded with the tool once nothing else
    // is going on: freshen)
    const old = this.frame;
    this.frame = ToolEngine.makeFrame('about:blank');
    old.replaceWith(this.frame);
    this.used = true;
    this.mirrored = null;
    const err = new ToolStopped();
    for (const fail of [...this.waits]) fail(err);
    this.waits.clear();
    this.freshen();
  }

  /** Loads a tool page and gives it its files (the document first) */
  static async open(href: string, files: File[]): Promise<ToolEngine> {
    const engine = new ToolEngine(href);
    try {
      await engine.ready();
      await engine.load(files);
      return engine;
    } catch (err) {
      engine.dispose();
      throw err;
    }
  }

  private async ready() {
    await this.waitFor((d) => d.type === 'acro:ready', LOAD_TIMEOUT_MS);
    this.post({ type: 'acro:theme', pref: getThemePref() });
    // The engines this tool used before start loading now
    const used = usedEngines(this.href);
    if (used.length) this.post({ type: 'acro:warm', names: used });
  }

  /** The page again, as it first was */
  private async reload() {
    const loaded = this.ready();
    this.frame.src = 'about:blank';
    this.frame.src = this.href;
    await loaded;
  }

  /** Forgets what the page was given (passwords): it's loaded afresh
   *  now, ready for the next run */
  clear(): void {
    this.used = true;
    this.mirrored = null;
    this.freshen();
  }

  /** A used page loaded afresh while nothing needs it (just after a run),
   *  so the next run doesn't wait for it. In turn with everything else
   *  on the page; a failed load leaves it to the next run. */
  private freshen(): void {
    void this.exclusive(async () => {
      if (!this.used || this.disposed) return;
      await this.reload();
      this.used = false;
      this.mirrored = null;
    }).catch(() => {});
  }

  /** Gives the page its files, as the shell's tool frames do */
  async load(files: File[]): Promise<void> {
    this.files = files;
    if (!files.length) return;
    this.post({
      type: 'acro:load-files',
      files: await Promise.all(files.map(inMemory)),
    });
    await this.waitFor((d) => d.type === 'acro:files-loaded', NO_LIMIT);
  }

  /**
   * One run, from the start: a fresh page, the files, the options (in
   * steps: a choice that makes more options appear comes first), then the
   * button. Values are set after the files: some tools redraw their
   * options for each document.
   */
  perform(
    files: File[],
    steps: Record<string, unknown>[],
    button: string,
    options: RunOptions = {}
  ): Promise<EngineResult> {
    const run = this.exclusive(async () => {
      this.runPassword = options.onPassword ?? null;
      try {
        return await this.performNow(files, steps, button, options);
      } finally {
        this.runPassword = null;
      }
    });
    // (queued behind the run: the page is fresh for the next one)
    this.freshen();
    return run;
  }

  private async performNow(
    files: File[],
    steps: Record<string, unknown>[],
    button: string,
    options: RunOptions
  ): Promise<EngineResult> {
    if (this.used) await this.reload();
    this.used = true;
    this.mirrored = null;
    if (options.status)
      this.post({ type: 'acro:watch', selector: options.status });
    await this.load(files);
    // (the page reads its files asynchronously: let it draw its options)
    await this.settle();
    // Lazily drawn controls the values need (thumbnails past the first few)
    if (options.reveal?.length) {
      const keys = [...new Set(steps.flatMap((s) => Object.keys(s)))];
      await this.reveal(options.reveal, keys);
    }
    const optional = new Set(options.optional ?? []);
    for (const values of steps) {
      const set = await this.set(values);
      const missing = set.missing.filter((k) => !optional.has(k));
      if (missing.length)
        throw new Error(`The tool has no ${missing.join(', ')} any more`);
      // (values the page already had: nothing happened, nothing to wait for)
      if (!set.changed) continue;
      // Files given here are read before anything depends on them
      if (givesFiles(values)) await sleep(STEP_MS);
      const slow = Object.keys(values).some((k) => options.slow?.includes(k));
      await this.settle(slow ? SLOW_QUIET_MS : undefined);
    }
    if (options.loaded) await this.settle(undefined, options.loaded);
    const earlier: EngineMessage[] = [];
    for (const b of options.before ?? []) {
      const r = await this.run(b, { ...options, info: undefined, quiet: true });
      earlier.push(...r.messages);
    }
    let result: EngineResult;
    if (options.then) {
      // The work, until its second button shows; then that button
      const first = await this.run(button, { ...options, until: options.then });
      result = await this.run(options.then, options);
      result.messages.unshift(...first.messages);
      result.files.unshift(...first.files);
    } else result = await this.run(button, options);
    result.messages.unshift(...earlier);
    if (options.info) result.info = await this.read(options.info);
    return result;
  }

  /**
   * The page's controls once it has these files (a tool that shows what the
   * document says: its title, its permissions), for the panel to start
   * from. The next run starts from a fresh page.
   */
  async valuesWith(files: File[]): Promise<EngineControl[]> {
    return (await this.readWith(files)).controls;
  }

  /** As valuesWith, and the rows the page built (spec 'repeat' fields
   *  read from the page: custom metadata), by field key */
  readWith(
    files: File[],
    rows: Record<string, { each: string; fields: Record<string, string> }> = {}
  ): Promise<{
    controls: EngineControl[];
    rows: Record<string, Record<string, unknown>[]>;
  }> {
    return this.exclusive(async () => {
      if (this.used) await this.reload();
      this.used = true;
      this.mirrored = null;
      await this.load(files);
      await this.settle();
      const found: Record<string, Record<string, unknown>[]> = {};
      for (const [key, r] of Object.entries(rows))
        found[key] = await this.ask<Record<string, unknown>[]>(
          { type: 'acro:rows', each: r.each, fields: r.fields },
          'rows'
        );
      return { controls: await this.controls(), rows: found };
    });
  }

  /**
   * The page with these files and values, for text it shows as they
   * change (live notes: duplex's summary, Bates' preview): read from these
   * selectors. The page is loaded afresh only when the files changed;
   * otherwise only the values are set again (files aren't given twice).
   * The next run starts from a fresh page.
   */
  mirror(
    files: File[],
    steps: Record<string, unknown>[],
    selectors: string[]
  ): Promise<(string | null)[]> {
    return this.exclusive(async () => {
      // (the document and any files the values give: a new one, or one
      // taken away, means a fresh page, as files are only ever added)
      const all = [
        ...files,
        ...steps.flatMap((s) =>
          Object.values(s).flatMap((v) =>
            Array.isArray(v)
              ? v.filter((x): x is File => x instanceof File)
              : []
          )
        ),
      ];
      const fresh =
        !this.mirrored ||
        this.mirrored.files.length !== all.length ||
        this.mirrored.files.some((f, i) => f !== all[i]);
      if (fresh) {
        if (this.used) await this.reload();
        this.used = true;
        await this.load(files);
        await this.settle();
      }
      for (const values of steps) {
        // (files already given stay as they are: a page adds them again)
        const set = fresh
          ? values
          : Object.fromEntries(
              Object.entries(values).filter(
                ([, v]) =>
                  !(Array.isArray(v) && v.some((x) => x instanceof File))
              )
            );
        if (!Object.keys(set).length) continue;
        if (!(await this.set(set)).changed) continue;
        if (givesFiles(set)) await sleep(STEP_MS);
        await this.settle();
      }
      this.mirrored = { files: all };
      return this.ask<(string | null)[]>(
        { type: 'acro:text', selectors },
        'texts'
      );
    });
  }

  /** Draws lazily drawn parts (as if scrolled to) until the keys exist;
   *  the keys still missing */
  reveal(selectors: string[], keys: string[]): Promise<string[]> {
    return this.ask<string[]>(
      { type: 'acro:reveal', selectors, keys },
      'missing',
      90000
    );
  }

  /** Once the page has stopped changing for a moment (and no password
   *  prompt is waiting for an answer) */
  async settle(
    quiet?: number,
    loaded?: RunOptions['loaded']
  ): Promise<unknown> {
    while (this.prompting) await this.prompting;
    const r = await this.ask(
      { type: 'acro:settle', quiet, loaded },
      'id',
      // (a prompt waits for the person: its time isn't the page's; rows
      // for many large files take as long as they take)
      loaded ? NO_LIMIT : LOAD_TIMEOUT_MS * 4
    );
    while (this.prompting) await this.prompting;
    return r;
  }

  /** Which of these keys reach nothing on the page */
  missing(keys: string[]): Promise<string[]> {
    return this.ask<string[]>({ type: 'acro:find', keys }, 'missing');
  }

  /** Fill & Sign's signatures saved by 1.x in the tool pages' storage
   *  (PDF.js's `pdfjs.signature`, as JSON), or null */
  oldSignatures(): Promise<string | null> {
    return this.ask<string | null>({ type: 'acro:old-signatures' }, 'data');
  }

  /**
   * Runs one of the Workflow Builder's nodes on these files (the page is
   * the Workflow Builder's: see src/reskin/engine-nodes.ts), from a fresh
   * page: the PDFs it returns and anything it downloads. What the page
   * says of its progress goes to `onProgress` (empty words once its loader
   * is gone: the step's own words again).
   */
  node(
    type: string,
    controls: Record<string, unknown>,
    files: File[],
    options: { onProgress?: (p: Progress) => void } = {}
  ): Promise<EngineFile[]> {
    const run = this.exclusive(async () => {
      if (this.used) await this.reload();
      this.used = true;
      this.mirrored = null;
      const made: EngineFile[] = [];
      const fn = (d: Record<string, unknown>) => {
        if (d.type === 'acro:download' && d.blob instanceof Blob)
          made.push({ blob: d.blob, name: String(d.name || 'download') });
        const p = nodeProgress(d);
        if (p) options.onProgress?.(p);
      };
      this.listeners.add(fn);
      try {
        const reply = await this.ask<{ files?: unknown; error?: unknown }>(
          {
            type: 'acro:node',
            node: type,
            controls,
            files: await Promise.all(files.map(inMemory)),
          },
          '',
          NO_LIMIT
        );
        if (typeof reply.error === 'string') throw new ToolSaid(reply.error);
        for (const f of Array.isArray(reply.files) ? reply.files : [])
          if (f && f.blob instanceof Blob)
            made.push({ blob: f.blob, name: String(f.name || 'document.pdf') });
        return made;
      } finally {
        this.listeners.delete(fn);
      }
    });
    this.freshen();
    return run;
  }

  /** The HTML of an element on the page (null if it's missing or hidden) */
  read(selector: string): Promise<string | null> {
    return this.ask<string | null>({ type: 'acro:read', selector }, 'html');
  }

  private post(message: unknown) {
    this.frame.contentWindow?.postMessage(message, ORIGIN);
  }

  private waitFor(
    test: (d: Record<string, unknown>) => boolean,
    timeout: number
  ): Promise<Record<string, unknown>> {
    if (this.halted) return Promise.reject(new ToolStopped());
    return new Promise((resolve, reject) => {
      const end = () => {
        clearTimeout(timer);
        this.listeners.delete(fn);
        this.waits.delete(fail);
      };
      // (NO_LIMIT: until the answer comes, Stop, or the tool is closed)
      const timer =
        timeout === NO_LIMIT
          ? undefined
          : setTimeout(() => {
              end();
              reject(new Error('The tool took too long to respond'));
            }, timeout);
      const fn = (d: Record<string, unknown>) => {
        if (!test(d)) return;
        end();
        resolve(d);
      };
      const fail = (err: Error) => {
        end();
        reject(err);
      };
      this.listeners.add(fn);
      this.waits.add(fail);
    });
  }

  private async ask<T>(
    message: Record<string, unknown>,
    field: string,
    timeout = LOAD_TIMEOUT_MS
  ) {
    const id = nextId++;
    const reply = this.waitFor(
      (d) => d.type === message.type && d.id === id,
      timeout
    );
    this.post({ ...message, id });
    const d = await reply;
    // ('' : the whole reply)
    return (field ? d[field] : d) as T;
  }

  /** Every control on the page, as it is now */
  controls(): Promise<EngineControl[]> {
    return this.ask<EngineControl[]>({ type: 'acro:controls' }, 'controls');
  }

  /** Sets controls by key ('#id' or 'name=value'): those missing, and
   *  whether anything changed */
  async set(
    values: Record<string, unknown>
  ): Promise<{ missing: string[]; changed: boolean }> {
    const d = await this.ask<{ missing?: unknown; changed?: unknown }>(
      { type: 'acro:set', values: await valuesInMemory(values) },
      ''
    );
    return {
      missing: Array.isArray(d.missing) ? d.missing.map(String) : [],
      changed: d.changed !== false,
    };
  }

  /**
   * Presses the page's button and waits until the work is done: what it
   * downloaded and what it said. An error it reports (with nothing made)
   * rejects with its message.
   */
  async run(
    button: string,
    options: RunOptions & {
      /** Done once this control shows (and nothing failed) */
      until?: string;
      /** Done once the page is quiet (a step before the real one) */
      quiet?: boolean;
    } = {}
  ): Promise<EngineResult> {
    const { onProgress } = options;
    const result: EngineResult = { files: [], messages: [] };
    let busy = false;
    /** The page's password prompt is waiting for an answer */
    let prompting = this.prompting !== null;
    /** It showed its loader, and it's gone again */
    let worked = false;
    let settle = 0;
    /** Bumped by everything the page says: a quiet check that comes back
     *  after something else happened counts for nothing */
    let seen = 0;
    return new Promise<EngineResult>((resolve, reject) => {
      /** Over once the page is quiet: no loader, nothing changing (a tool
       *  that only shows something, a step before the real one), or after
       *  `longest` regardless (a page that never stops changing) */
      const whenQuiet = (longest: number) => {
        const at = seen;
        settle = window.setTimeout(() => finish(), longest);
        void this.ask({ type: 'acro:settle' }, 'id', NO_LIMIT).then(
          async () => {
            // (a tool that shows something: once it shows)
            if (options.info && !(await this.read(options.info))) return;
            if (at === seen && !busy && !prompting) finish();
          },
          () => {}
        );
      };
      const finish = (err?: Error) => {
        clearTimeout(settle);
        this.listeners.delete(fn);
        this.waits.delete(finish);
        if (err) reject(err);
        else resolve(result);
      };
      const maybeDone = (): void => {
        clearTimeout(settle);
        seen++;
        if (busy || prompting) return;
        const failed = result.messages.find((m) => m.kind === 'error');
        if (failed && !result.files.length) {
          settle = window.setTimeout(
            () => finish(new ToolSaid(failed.text || failed.title)),
            SETTLE_MS
          );
          return;
        }
        if (options.until) return;
        // (only a verdict counts: a remark ("Reading files…") doesn't end it
        // at once)
        const verdict = result.messages.some((m) => m.kind !== 'info');
        // Files, and the page saying it's done: over
        const said = result.messages.some((m) => m.kind === 'success');
        if (result.files.length && said)
          settle = window.setTimeout(() => finish(), DONE_MS);
        else if (result.files.length || verdict || result.clipboard)
          settle = window.setTimeout(() => finish(), SETTLE_MS);
        // (a step before the real one, its work done: over once the page is
        // quiet. Other work may hide the loader between its parts: OCR
        // loads its engine, then its language, then reads)
        else if (worked && options.quiet) whenQuiet(GAP_MS);
        else if (worked) settle = window.setTimeout(() => finish(), GAP_MS);
        else if (options.info || options.quiet) whenQuiet(QUIET_MS);
        else if (result.messages.length)
          settle = window.setTimeout(() => finish(), QUIET_MS);
      };
      const fn = (d: Record<string, unknown>) => {
        if (d.type === 'acro:progress' && d.note) {
          // A status line saying what's going on: only words for the button
          onProgress?.({
            text: String(d.text ?? ''),
            percent: typeof d.percent === 'number' ? d.percent : undefined,
          });
        } else if (d.type === 'acro:progress') {
          if (busy && d.done) worked = true;
          busy = !d.done;
          if (busy)
            onProgress?.({
              text: String(d.text ?? ''),
              percent: typeof d.percent === 'number' ? d.percent : undefined,
            });
          maybeDone();
        } else if (d.type === 'acro:download' && d.blob instanceof Blob) {
          result.files.push({
            blob: d.blob,
            name: String(d.name || 'download'),
          });
          maybeDone();
        } else if (d.type === 'acro:message') {
          const kind =
            d.kind === 'success' || d.kind === 'error' ? d.kind : 'info';
          result.messages.push({
            title: String(d.title ?? ''),
            text: String(d.text ?? ''),
            kind,
          });
          // Its verdict ends the work, even where the page leaves its loader
          // up behind the alert (Extract attachments never hides it)
          if (kind !== 'info' && busy) {
            busy = false;
            worked = true;
          }
          maybeDone();
        } else if (d.type === 'acro:password') {
          // (waiting for the password isn't the tool being slow, or done)
          clearTimeout(settle);
          seen++;
          prompting = true;
        } else if (d.type === 'acro:password-done') {
          prompting = false;
          maybeDone();
        } else if (d.type === 'acro:clipboard') {
          result.clipboard = String(d.text ?? '');
          maybeDone();
        } else if (d.type === 'acro:confirm') {
          // (waiting for the answer isn't the tool being slow)
          clearTimeout(settle);
          seen++;
          const ask =
            options.onConfirm?.(String(d.title ?? ''), String(d.text ?? '')) ??
            Promise.resolve(true);
          void ask.then((yes) => {
            this.post({ type: 'acro:confirm-answer', yes });
            if (!yes) finish(new Error('Cancelled'));
          });
        } else if (d.type === 'acro:run' && d.ok === false) {
          finish(new Error(`The tool's ${button} button isn't there`));
        } else if (d.type === 'acro:run' && d.ok) {
          // (a tool that only shows something: nothing more may come)
          maybeDone();
        }
      };
      // (no time limit: the work takes as long as it takes, or until Stop)
      if (this.halted) return finish(new ToolStopped());
      this.listeners.add(fn);
      this.waits.add(finish);
      this.post({ type: 'acro:run', id: nextId++, button });
      if (options.until)
        void this.ask(
          { type: 'acro:await', key: options.until },
          'id',
          NO_LIMIT
        )
          .then(() => finish())
          .catch((err) => finish(err as Error));
    });
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('message', this.onMessage);
    this.listeners.clear();
    this.waits.clear();
    this.frame.remove();
  }
}
