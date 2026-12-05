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
}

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
}

export interface Progress {
  text: string;
  percent?: number;
}

const ORIGIN = toolsOrigin();
/** Longest a page takes to load and take its document */
const LOAD_TIMEOUT_MS = 30000;
/** Longest a run may take (OCR and Office conversions are slow) */
const RUN_TIMEOUT_MS = 15 * 60 * 1000;
/** Quiet time after the work seems done before the run counts as over
 *  (a tool may hide its loader, then download, then say so) */
const SETTLE_MS = 700;
/** A tool that only shows something may never say it's done: how long
 *  without a sign of work before its run counts as over */
const QUIET_MS = 1500;
/** Pause after a value that makes the page draw more of its options */
const STEP_MS = 250;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let host: HTMLElement | null = null;
/** Where engines live: in the page but out of sight and out of reach */
function engineHost(): HTMLElement {
  if (host?.isConnected) return host;
  host = document.createElement('div');
  host.className = 'tool-engines';
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  // Full size (tools lay out and measure), but off screen
  Object.assign(host.style, {
    position: 'fixed',
    left: '-20000px',
    top: '0',
    width: '1280px',
    height: '900px',
    overflow: 'hidden',
    pointerEvents: 'none',
  });
  document.body.append(host);
  return host;
}

let nextId = 1;

export class ToolEngine {
  readonly frame: HTMLIFrameElement;
  /** The page's address (to load it afresh) */
  private readonly href: string;
  /** Run once already: the next run starts from a fresh page (tools keep
   *  their last result on screen, or start over half way) */
  private used = false;
  /** The files it works on (the document first), given again before each
   *  run: many tools start over once they've made their result */
  private files: File[] = [];
  private listeners = new Set<(data: Record<string, unknown>) => void>();
  private onMessage = (e: MessageEvent) => {
    if (e.origin !== ORIGIN || e.source !== this.frame.contentWindow) return;
    if (e.data && typeof e.data === 'object')
      for (const fn of [...this.listeners]) fn(e.data);
  };

  private constructor(href: string) {
    const src = new URL(
      href,
      ORIGIN === location.origin ? location.href : `${ORIGIN}/`
    );
    src.searchParams.set('embed', 'engine');
    src.searchParams.set('theme', getThemePref());
    src.searchParams.set('doc', '1');
    this.href = src.href;
    this.frame = document.createElement('iframe');
    this.frame.className = 'tool-engine';
    this.frame.src = src.href;
    this.frame.tabIndex = -1;
    // As the visible tool frames have (see createFrameTool)
    this.frame.allow =
      'cross-origin-isolated; clipboard-read; clipboard-write; local-fonts';
    Object.assign(this.frame.style, {
      width: '100%',
      height: '100%',
      border: '0',
    });
    window.addEventListener('message', this.onMessage);
    engineHost().append(this.frame);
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
  }

  /** The page again, as it first was */
  private async reload() {
    const loaded = this.ready();
    this.frame.src = 'about:blank';
    this.frame.src = this.href;
    await loaded;
  }

  /** Forgets what the page was given (passwords): it's loaded afresh
   *  before the next run */
  clear(): void {
    this.used = true;
    this.frame.src = 'about:blank';
  }

  /** Gives the page its files, as the shell's tool frames do */
  async load(files: File[]): Promise<void> {
    this.files = files;
    if (!files.length) return;
    this.post({ type: 'acro:load-files', files });
    await this.waitFor((d) => d.type === 'acro:files-loaded', LOAD_TIMEOUT_MS);
  }

  /**
   * One run, from the start: a fresh page, the files, the options (in
   * steps: a choice that makes more options appear comes first), then the
   * button. Values are set after the files: some tools redraw their
   * options for each document.
   */
  async perform(
    files: File[],
    steps: Record<string, unknown>[],
    button: string,
    options: RunOptions = {}
  ): Promise<EngineResult> {
    if (this.used) await this.reload();
    this.used = true;
    if (options.status)
      this.post({ type: 'acro:watch', selector: options.status });
    await this.load(files);
    // (the page reads its files asynchronously: let it draw its options)
    await this.settle();
    for (const values of steps) {
      const missing = await this.set(values);
      if (missing.length)
        throw new Error(`The tool has no ${missing.join(', ')} any more`);
      // Files given here are read before anything depends on them
      await sleep(STEP_MS);
      await this.settle();
    }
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
    if (this.used) await this.reload();
    this.used = true;
    await this.load(files);
    await this.settle();
    return this.controls();
  }

  /** Once the page has stopped changing for a moment */
  settle(): Promise<unknown> {
    return this.ask({ type: 'acro:settle' }, 'id', LOAD_TIMEOUT_MS);
  }

  /** Which of these keys reach nothing on the page */
  missing(keys: string[]): Promise<string[]> {
    return this.ask<string[]>({ type: 'acro:find', keys }, 'missing');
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
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(fn);
        reject(new Error('The tool took too long to respond'));
      }, timeout);
      const fn = (d: Record<string, unknown>) => {
        if (!test(d)) return;
        clearTimeout(timer);
        this.listeners.delete(fn);
        resolve(d);
      };
      this.listeners.add(fn);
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
    return (await reply)[field] as T;
  }

  /** Every control on the page, as it is now */
  controls(): Promise<EngineControl[]> {
    return this.ask<EngineControl[]>({ type: 'acro:controls' }, 'controls');
  }

  /** Sets controls by key ('#id' or 'name=value'); returns those missing */
  set(values: Record<string, unknown>): Promise<string[]> {
    return this.ask<string[]>({ type: 'acro:set', values }, 'missing');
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
    /** It showed its loader, and it's gone again */
    let worked = false;
    let settle = 0;
    return new Promise<EngineResult>((resolve, reject) => {
      const finish = (err?: Error) => {
        clearTimeout(settle);
        clearTimeout(timer);
        this.listeners.delete(fn);
        if (err) reject(err);
        else resolve(result);
      };
      const maybeDone = (): void => {
        clearTimeout(settle);
        if (busy) return;
        const failed = result.messages.find((m) => m.kind === 'error');
        if (failed && !result.files.length) {
          settle = window.setTimeout(
            () => finish(new Error(failed.text || failed.title)),
            SETTLE_MS
          );
          return;
        }
        if (options.until) return;
        if (result.files.length || result.messages.length || worked)
          settle = window.setTimeout(() => finish(), SETTLE_MS);
        else if (options.info || options.quiet)
          settle = window.setTimeout(() => finish(), QUIET_MS);
      };
      const fn = (d: Record<string, unknown>) => {
        if (d.type === 'acro:progress' && d.note) {
          // A status line saying what's going on: only words for the button
          onProgress?.({ text: String(d.text ?? '') });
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
        } else if (d.type === 'acro:confirm') {
          // (waiting for the answer isn't the tool being slow)
          clearTimeout(settle);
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
      const timer = setTimeout(
        () => finish(new Error('The tool took too long')),
        RUN_TIMEOUT_MS
      );
      this.listeners.add(fn);
      this.post({ type: 'acro:run', id: nextId++, button });
      if (options.until)
        void this.ask(
          { type: 'acro:await', key: options.until },
          'id',
          RUN_TIMEOUT_MS
        )
          .then(() => finish())
          .catch((err) => finish(err as Error));
    });
  }

  dispose() {
    window.removeEventListener('message', this.onMessage);
    this.listeners.clear();
    this.frame.remove();
  }
}
