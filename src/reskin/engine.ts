/**
 * A tool page as the engine of a native tool (src/acro/tool-engine.ts).
 *
 * The shell draws the tool's options itself (src/acro/tools/) and loads the
 * page off screen, where it's never seen (?embed=engine). The page's own
 * code still does the work: the shell sets its controls by id and presses
 * its button, and the result comes back as before (acro:download).
 *
 *   shell -> page  { type: 'acro:controls', id }
 *   page  -> shell { type: 'acro:controls', id, controls: EngineControl[] }
 *   shell -> page  { type: 'acro:set', id, values: Record<string, unknown> }
 *   page  -> shell { type: 'acro:set', id, missing: string[], changed }
 *   shell -> page  { type: 'acro:run', id, button: string }
 *   page  -> shell { type: 'acro:run', id, ok: boolean }
 *   page  -> shell { type: 'acro:progress', text: string, percent?: number }
 *   page  -> shell { type: 'acro:message', title: string, text: string,
 *                    kind: string }
 *   shell -> page  { type: 'acro:read', id, selector: string }
 *   page  -> shell { type: 'acro:read', id, html: string | null }
 *   shell -> page  { type: 'acro:await', id, key: string }
 *   page  -> shell { type: 'acro:await', id }     (it's shown and enabled)
 *   page  -> shell { type: 'acro:confirm', title: string, text: string }
 *   shell -> page  { type: 'acro:confirm-answer', yes: boolean }
 *       (a page's own confirm dialog, #confirm-modal: the shell asks)
 *   shell -> page  { type: 'acro:settle', id }
 *   page  -> shell { type: 'acro:settle', id }  (no change for a moment)
 *   shell -> page  { type: 'acro:find', id, keys: string[] }
 *   page  -> shell { type: 'acro:find', id, missing: string[] }
 *   shell -> page  { type: 'acro:watch', selector: string }
 *       (that element's text is a message too: a status line)
 *   shell -> page  { type: 'acro:text', id, selectors: string[] }
 *   page  -> shell { type: 'acro:text', id, texts: (string | null)[] }
 *       (what elements say now: live notes, BentoPDF's own summaries)
 *   shell -> page  { type: 'acro:rows', id, each: string,
 *                    fields: Record<string, string> }
 *   page  -> shell { type: 'acro:rows', id, rows: Record<string, unknown>[] }
 *       (rows the page built, such as custom metadata fields)
 *   shell -> page  { type: 'acro:reveal', id, selectors: string[],
 *                    keys: string[] }
 *   page  -> shell { type: 'acro:reveal', id, missing: string[] }
 *       (lazily drawn parts, drawn as if scrolled to, until the keys exist)
 *   page  -> shell { type: 'acro:password', files: string[], wrong: boolean }
 *   shell -> page  { type: 'acro:password-answer', passwords:
 *                    (string | null)[] }
 *       (the page's password prompt for locked files: the shell asks;
 *       null skips that file, as the prompt's Skip does)
 *   shell -> page  { type: 'acro:node', id, node: string,
 *                    controls: Record<string, unknown>, files: File[] }
 *   page  -> shell { type: 'acro:node', id, files?: { name, blob }[],
 *                    error?: string }
 *       (a Workflow Builder node run on the files: engine-nodes.ts; what
 *       it downloads comes as acro:download first, what it says of its
 *       progress as acro:progress notes)
 *   page  -> shell { type: 'acro:clipboard', text: string }
 *       (what the page copies: the shell puts it on the clipboard)
 *
 * Keys are '#id', 'name=value' (a radio or box without an id), or '@' and
 * a CSS selector (controls with neither, such as a list of checkboxes).
 * '@@' and a selector is every control it matches (none is fine). A button
 * given a number is pressed that many times.
 *
 * Messages are read from the page's own loader and alert (BentoPDF's
 * showLoader/showAlert) and from alert()/confirm(), so no tool page changes.
 */

/** A control on the page, as the shell's coverage test and panels see it */
export interface EngineControl {
  /** '#id', or 'name=value' for a radio without an id */
  key: string;
  tag: string;
  type: string;
  label: string;
  value: string;
  checked?: boolean;
  options?: { value: string; text: string }[];
  min?: string;
  max?: string;
  step?: string;
  visible: boolean;
  disabled: boolean;
}

const CONTROLS = 'input, select, textarea, button';

function labelOf(el: Element): string {
  const id = el.id;
  const byFor = id
    ? document.querySelector(`label[for="${CSS.escape(id)}"]`)
    : null;
  const text =
    el.getAttribute('aria-label') ||
    byFor?.textContent ||
    el.closest('label')?.textContent ||
    (el.tagName === 'BUTTON' ? el.textContent : '') ||
    el.getAttribute('placeholder') ||
    el.getAttribute('title') ||
    '';
  return text.replace(/\s+/g, ' ').trim();
}

function keyOf(el: Element): string | null {
  if (el.id) return `#${el.id}`;
  const input = el as HTMLInputElement;
  if (input.name && (input.type === 'radio' || input.type === 'checkbox'))
    return `${input.name}=${input.value}`;
  return null;
}

/** Every control on the page that has a way to be addressed */
export function describeControls(): EngineControl[] {
  const out: EngineControl[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
    // The page's website chrome isn't the tool
    if (el.closest('nav, footer, #back-to-tools')) continue;
    const key = keyOf(el);
    if (!key) continue;
    const input = el as HTMLInputElement;
    const c: EngineControl = {
      key,
      tag: el.tagName.toLowerCase(),
      type: (input.type || '').toLowerCase(),
      label: labelOf(el),
      value: 'value' in input ? String(input.value ?? '') : '',
      visible: el.getClientRects().length > 0,
      disabled: !!input.disabled,
    };
    if (c.type === 'checkbox' || c.type === 'radio') c.checked = input.checked;
    if (el instanceof HTMLSelectElement)
      c.options = [...el.options].map((o) => ({
        value: o.value,
        text: o.text.trim(),
      }));
    for (const k of ['min', 'max', 'step'] as const)
      if (el.hasAttribute(k)) c[k] = el.getAttribute(k) ?? '';
    out.push(c);
  }
  return out;
}

/** Every control a key reaches ('@@' keys: all their matches) */
function findAll(key: string): HTMLElement[] {
  if (key.startsWith('@@')) {
    try {
      return [...document.querySelectorAll<HTMLElement>(key.slice(2))];
    } catch {
      return [];
    }
  }
  const el = find(key);
  return el ? [el] : [];
}

function find(key: string): HTMLElement | null {
  if (key.startsWith('drag:')) return find(key.slice(5));
  if (key.startsWith('#')) return document.getElementById(key.slice(1));
  if (key.startsWith('@@')) return findAll(key)[0] ?? null;
  if (key.startsWith('@')) {
    try {
      return document.querySelector<HTMLElement>(key.slice(1));
    } catch {
      return null;
    }
  }
  const at = key.indexOf('=');
  if (at < 0) return null;
  const name = key.slice(0, at);
  const value = key.slice(at + 1);
  return (
    [...document.getElementsByName(name)].find(
      (el) => (el as HTMLInputElement).value === value
    ) ?? null
  );
}

/** Sets one control as a person would; false when it already had the
 *  value (as a person choosing what's chosen, nothing happens: no events,
 *  and nothing to wait for) */
function setOne(el: HTMLElement, value: unknown): boolean {
  const input = el as HTMLInputElement;
  // A button that acts as a choice (Left / Right): pressed for true; a
  // number presses it that many times (Add rule, for each rule)
  if (el.tagName === 'BUTTON' || input.type === 'button') {
    const times = typeof value === 'number' ? value : value ? 1 : 0;
    for (let i = 0; i < times; i++) el.click();
    return times > 0;
  }
  if (input.type === 'file') {
    const dt = new DataTransfer();
    for (const f of (value as File[]) ?? []) dt.items.add(f);
    input.files = dt.files;
  } else if (input.type === 'checkbox' || input.type === 'radio') {
    if (input.checked === !!value) return false;
    input.checked = !!value;
  } else if ('value' in input) {
    const text = String(value ?? '');
    if (input.value === text) return false;
    input.value = text;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** Sets the page's controls as a person would, so its own code reacts:
 *  values for fields, true/false for boxes and radios, File[] for files.
 *  The keys that reach nothing, and whether anything changed. */
export function applyControls(values: Record<string, unknown>): {
  missing: string[];
  changed: boolean;
} {
  const missing: string[] = [];
  let changed = false;
  for (const [key, value] of Object.entries(values)) {
    // (every match, found before any is pressed: removing rows one by one)
    if (key.startsWith('@@')) {
      for (const el of findAll(key)) changed = setOne(el, value) || changed;
      continue;
    }
    const el = find(key);
    if (!el) {
      missing.push(key);
      continue;
    }
    if (key.startsWith('drag:')) {
      dragTo(el, value as DragTarget);
      changed = true;
    } else changed = setOne(el, value) || changed;
  }
  return { missing, changed };
}

/** As applyControls: the keys that reach nothing */
export function setControls(values: Record<string, unknown>): string[] {
  return applyControls(values).missing;
}

/** Where 'drag:' moves a box: its centre, as fractions of `within` (by
 *  default its parent), measured from the top left */
export interface DragTarget {
  x: number;
  y: number;
  within?: string;
}

/**
 * Drags a box as a person would: pressed at its centre, moved so its
 * centre lands at (x, y) of the area, released. The page's own pointer
 * handlers place it (BentoPDF's watermark box keeps a dragged position
 * only in its own state, with no input to set).
 */
export function dragTo(box: HTMLElement, to: DragTarget): void {
  const area =
    (to.within ? document.querySelector<HTMLElement>(to.within) : null) ??
    box.parentElement ??
    box;
  const b = box.getBoundingClientRect();
  const a = area.getBoundingClientRect();
  const at = (el: Element, type: string, x: number, y: number) => {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    };
    const Ctor =
      typeof PointerEvent === 'function'
        ? PointerEvent
        : (MouseEvent as unknown as typeof PointerEvent);
    try {
      el.dispatchEvent(new Ctor(type, init));
    } catch {
      /* (the page's pointer capture refuses a pointer that isn't real:
         its own state is already set by then) */
    }
  };
  const x = a.left + Math.max(0, Math.min(1, to.x)) * a.width;
  const y = a.top + Math.max(0, Math.min(1, to.y)) * a.height;
  at(box, 'pointerdown', b.left + b.width / 2, b.top + b.height / 2);
  at(area, 'pointermove', x, y);
  at(area, 'pointerup', x, y);
}

/** What elements say now (null for one that's missing or hidden): a
 *  summary or warning BentoPDF writes as its options change. Lines are
 *  kept (a preview of several lines). */
export function readTexts(selectors: string[]): (string | null)[] {
  return selectors.map((sel) => {
    let el: HTMLElement | null;
    try {
      el = document.querySelector<HTMLElement>(sel);
    } catch {
      return null;
    }
    if (!el || el.hidden || el.closest('.hidden')) return null;
    const text = (el.textContent ?? '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
    return text || null;
  });
}

/** Rows the page built (custom metadata fields): each row's controls'
 *  values, by the field keys given */
export function readRows(
  each: string,
  fields: Record<string, string>
): Record<string, unknown>[] {
  let rows: HTMLElement[];
  try {
    rows = [...document.querySelectorAll<HTMLElement>(each)];
  } catch {
    return [];
  }
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(fields).map(([k, sel]) => {
        const c = row.querySelector<HTMLInputElement>(sel);
        return [
          k,
          !c ? undefined : c.type === 'checkbox' ? c.checked : c.value,
        ];
      })
    )
  );
}

/* Lazily drawn parts ---------------------------------------------------- */

interface Tracked {
  callback: IntersectionObserverCallback;
  observer: IntersectionObserver;
  targets: Set<Element>;
}
const tracked = new Set<Tracked>();

/**
 * Keeps track of the page's IntersectionObservers and what they watch.
 * Lazily drawn lists (thumbnails) draw an item once it's scrolled near;
 * in the hidden page nothing is ever seen, so `revealControls` tells their
 * observer an item is in view, exactly as scrolling to it would.
 */
export function trackObservers(win: Window = window): void {
  const w = win as Window & {
    IntersectionObserver?: typeof IntersectionObserver;
  };
  const Native = w.IntersectionObserver;
  if (!Native || (Native as unknown as { tracked?: true }).tracked) return;
  const records = new WeakMap<IntersectionObserver, Tracked>();
  class TrackedObserver extends Native {
    static tracked = true;
    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      super(callback, options);
      const rec: Tracked = { callback, observer: this, targets: new Set() };
      records.set(this, rec);
      tracked.add(rec);
    }
    observe(target: Element) {
      records.get(this)?.targets.add(target);
      super.observe(target);
    }
    unobserve(target: Element) {
      records.get(this)?.targets.delete(target);
      super.unobserve(target);
    }
    disconnect() {
      const rec = records.get(this);
      if (rec) {
        rec.targets.clear();
        tracked.delete(rec);
      }
      super.disconnect();
    }
  }
  w.IntersectionObserver = TrackedObserver;
}

/** An entry saying a watched element is in view */
function inView(target: Element): IntersectionObserverEntry {
  const rect = target.getBoundingClientRect();
  return {
    target,
    isIntersecting: true,
    intersectionRatio: 1,
    boundingClientRect: rect,
    intersectionRect: rect,
    rootBounds: null,
    time: performance.now(),
  } as IntersectionObserverEntry;
}

/**
 * Draws lazily drawn items (the elements the selectors match, if an
 * observer watches them) as if they'd been scrolled to, then waits until
 * the keys exist. Resolves with the keys still missing.
 */
export function revealControls(
  selectors: string[],
  keys: string[],
  timeout = Math.min(60000, 3000 + 400 * selectors.length)
): Promise<string[]> {
  for (const sel of selectors) {
    let els: Element[];
    try {
      els = [...document.querySelectorAll(sel)];
    } catch {
      continue;
    }
    for (const el of els)
      for (const rec of [...tracked])
        if (rec.targets.has(el)) rec.callback([inView(el)], rec.observer);
  }
  const missing = () => keys.filter((k) => !find(k));
  return new Promise((resolve) => {
    if (!missing().length) return resolve([]);
    const obs = new MutationObserver(() => {
      if (missing().length) return;
      done();
    });
    const timer = window.setTimeout(done, timeout);
    obs.observe(document.documentElement, { subtree: true, childList: true });
    function done() {
      obs.disconnect();
      clearTimeout(timer);
      resolve(missing());
    }
  });
}

/** Whether a message from the tool reports success, a failure or neither */
export function messageKind(
  title: string,
  message: string
): 'success' | 'error' | 'info' {
  const all = `${title} ${message}`;
  // ("No files", "No tables found", "Invalid pages"…)
  if (/^(no|invalid)\b/i.test(title)) return 'error';
  // ("Please choose at least two PDF files": the run cannot go on)
  if (/^please (select|choose|enter|upload|add|provide|pick)/i.test(message))
    return 'error';
  if (/success|complete|done|finished|saved|created|added|ready/i.test(title))
    return 'success';
  if (
    /error|fail|invalid|unable|could ?n.t|cannot|can.t|not supported|missing|required|corrupt/i.test(
      all
    )
  )
    return 'error';
  if (/success|complete/i.test(message)) return 'success';
  return 'info';
}

/** Shown and usable: in the layout, not disabled, not inside .hidden */
function usable(el: HTMLElement | null): boolean {
  return (
    !!el &&
    el.getClientRects().length > 0 &&
    !(el as HTMLButtonElement).disabled &&
    !el.closest('.hidden')
  );
}

/** Replies once the control is shown and usable (a second step's button,
 *  such as OCR's "Download searchable PDF") */
function awaitControl(key: string, reply: () => void) {
  if (usable(find(key))) return reply();
  const obs = new MutationObserver(() => {
    if (!usable(find(key))) return;
    obs.disconnect();
    reply();
  });
  obs.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'disabled', 'hidden'],
  });
}

/** What a status line's text is: its colours say it where the page gives
 *  them (BentoPDF's showStatus: red, green, blue), else its words */
export function statusKind(
  el: Element,
  text: string
): 'success' | 'error' | 'info' {
  const cls = typeof el.className === 'string' ? el.className : '';
  if (/(?:^|\s)(?:bg|text|border)-red-\d/.test(cls)) return 'error';
  if (/(?:^|\s)(?:bg|text|border)-green-\d/.test(cls)) return 'success';
  if (
    /(?:^|\s)(?:bg|text|border)-(?:blue|indigo|gray|yellow|amber)-\d/.test(cls)
  )
    return 'info';
  return messageKind('', text);
}

/** How far along words like "Processing page 3 of 10" or "3/10" say the
 *  work is, as a percent (undefined when they don't say) */
export function percentInText(text: string): number | undefined {
  const m = /(\d+)\s*(?:of|\/)\s*(\d+)/i.exec(text);
  if (!m) return undefined;
  const [n, all] = [Number(m[1]), Number(m[2])];
  if (!(all > 0) || n > all) return undefined;
  // (page 3 of 10 is being worked on: 2 are done)
  return (Math.max(0, n - 1) / all) * 100;
}

/** A status line the tool writes to instead of alerting (its errors):
 *  each new text is a message. Only its successes and errors are: a line
 *  saying what's going on ("Converting…") is words for the button, and
 *  never ends the run. */
function watchStatus(selector: string, toShell: (m: unknown) => void) {
  let last = '';
  const check = () => {
    const el = document.querySelector<HTMLElement>(selector);
    const t =
      el && usable(el)
        ? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
        : '';
    const kind = el ? statusKind(el, t) : 'info';
    // (the same words shown again as another kind are a new message)
    const key = `${kind}|${t}`;
    if (key === last) return;
    last = key;
    if (!t) return;
    // ("Converting…" is the work going on, not its end)
    if (kind === 'info')
      toShell({
        type: 'acro:progress',
        text: t,
        percent: percentInText(t),
        note: true,
      });
    else toShell({ type: 'acro:message', title: '', text: t, kind });
  };
  new MutationObserver(check).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden'],
  });
}

/** Watches the page's loader and alert, and alert()/confirm() */
function watchMessages(toShell: (m: unknown) => void) {
  const text = (id: string) =>
    (document.getElementById(id)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const shown = (id: string) => {
    const el = document.getElementById(id);
    return !!el && !el.classList.contains('hidden');
  };
  let lastProgress = '';
  let lastStep = '';
  let alertShown = false;
  let confirmShown = false;
  const check = () => {
    if (shown('loader-modal')) {
      const t = text('loader-text');
      // (the bar's width only while it's shown: a step without a percent
      // hides it and leaves the last step's width behind)
      const box = document.querySelector<HTMLElement>(
        '#loader-modal .loader-progress-container'
      );
      const bar = box?.classList.contains('hidden')
        ? null
        : document.querySelector<HTMLElement>(
            '#loader-modal .loader-progress-bar'
          );
      const width = bar ? parseFloat(bar.style.width) : NaN;
      const percent = Number.isFinite(width) ? width : percentInText(t);
      const key = `${t}|${percent}`;
      if (key !== lastProgress) {
        lastProgress = key;
        toShell({ type: 'acro:progress', text: t, percent });
      }
    } else if (lastProgress) {
      lastProgress = '';
      toShell({ type: 'acro:progress', text: '', done: true });
    }
    // A page's own progress line and bar, shown while it works with its
    // loader hidden (OCR: page 3 of 50): words for the button, which
    // don't decide when the run is over
    const step = document.getElementById('progress-status');
    if (step && !step.closest('.hidden')) {
      const t = text('progress-status');
      const bar = document.getElementById('progress-bar');
      const percent = bar ? parseFloat(bar.style.width) : NaN;
      const key = `${t}|${Math.floor(percent)}`;
      if (t && key !== lastStep) {
        lastStep = key;
        toShell({
          type: 'acro:progress',
          text: t,
          percent: Number.isFinite(percent) ? percent : percentInText(t),
          note: true,
        });
      }
    } else lastStep = '';
    const alertOn = shown('alert-modal');
    if (alertOn && !alertShown) {
      // (showAlert's type isn't drawn: its words say which it is)
      const title = text('alert-title');
      const message = text('alert-message');
      toShell({
        type: 'acro:message',
        title,
        text: message,
        kind: messageKind(title, message),
      });
      // Dismissed here, as a person would, so the tool goes on (some
      // continue from the alert's callback)
      document.getElementById('alert-ok')?.click();
    }
    alertShown = alertOn;
    // A page's own question (duplex's "proceed anyway?"): the shell asks it
    const confirmOn = shown('confirm-modal');
    if (confirmOn && !confirmShown)
      toShell({
        type: 'acro:confirm',
        title: text('confirm-title'),
        text: text('confirm-message'),
      });
    confirmShown = confirmOn;
  };
  new MutationObserver(check).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style'],
  });
  window.alert = (message?: unknown) =>
    toShell({
      type: 'acro:message',
      title: '',
      text: String(message ?? ''),
      kind: 'info',
    });
  // A question the tool asks: the shell's panel asks it beforehand where it
  // matters (the spec's confirmations); here the answer is yes
  window.confirm = () => true;
}

/** What an element shows, as HTML: a text box's text is its value, which
 *  innerHTML leaves out (OCR's recognised text) */
function readShown(selector: string): string | null {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el || el.closest('.hidden')) return null;
  const pre = (text: string) => {
    const p = document.createElement('pre');
    p.textContent = text;
    return p.outerHTML;
  };
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)
    return el.value ? pre(el.value) : null;
  const copy = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(
    'textarea, input[type=text]'
  );
  copy
    .querySelectorAll<HTMLElement>('textarea, input[type=text]')
    .forEach((c, i) => {
      const v = from[i]?.value ?? '';
      const p = document.createElement('pre');
      p.textContent = v;
      c.replaceWith(p);
    });
  return copy.innerHTML;
}

/** The page is visibly still at work, or waiting for a password */
function blocked(): boolean {
  const shown = (id: string) => {
    const el = document.getElementById(id);
    return !!el && !el.classList.contains('hidden');
  };
  return (
    shown('loader-modal') ||
    shown('password-modal') ||
    shown('password-batch-modal')
  );
}

/** Replies once the page has stopped changing for a moment (it has read
 *  its files and drawn their options) and shows no loader or password
 *  prompt (and, when asked, shows a row for each file), or after `max`
 *  regardless */
function settle(
  reply: () => void,
  quiet = 400,
  loaded?: { selector: string; count: number }
) {
  // (rows still to come: given up on after a minute with no change, as a
  // file the page skipped never gets one; many large files take longer
  // than that in all, so the minute starts again with each change, with
  // no limit on the whole)
  const max = loaded ? 60000 : 20000;
  const short = () =>
    !!loaded &&
    document.querySelectorAll(loaded.selector).length < loaded.count;
  let timer = window.setTimeout(maybe, quiet);
  let cap = window.setTimeout(done, max);
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(maybe, quiet);
    if (loaded) {
      clearTimeout(cap);
      cap = window.setTimeout(done, max);
    }
  });
  function maybe() {
    if (blocked() || short()) timer = window.setTimeout(maybe, quiet);
    else done();
  }
  obs.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  function done() {
    clearTimeout(timer);
    clearTimeout(cap);
    obs.disconnect();
    reply();
  }
}

/**
 * The page's password prompt for locked files (BentoPDF's
 * password-prompt.ts: #password-modal for one file, #password-batch-modal
 * for several): the shell asks for each file in its own dialog, and the
 * answers are typed in and submitted here. A wrong password shows the
 * prompt's error, and the shell asks again. Returns the answer handler.
 */
export function watchPasswords(
  toShell: (m: unknown) => void
): (passwords: (string | null)[]) => void {
  const byId = <T extends HTMLElement>(id: string) =>
    document.getElementById(id) as T | null;
  const shown = (el: HTMLElement | null) =>
    !!el && !el.classList.contains('hidden');
  /** Asked and not answered yet; answered and not settled */
  let asking: 'single' | 'batch' | null = null;
  let answered = false;
  /** The batch rows asked about, by their index in the prompt */
  let batchRows: number[] = [];

  const pendingRows = (): HTMLElement[] =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '#batch-modal-filelist [data-file-idx]'
      ),
    ].filter(
      (row) =>
        !row.classList.contains('opacity-40') &&
        !row.querySelector<HTMLInputElement>('input[data-pw-idx]')?.disabled
    );

  const check = () => {
    if (asking) return;
    const single = byId('password-modal');
    const batch = byId('password-batch-modal');
    if (!shown(single) && !shown(batch)) {
      answered = false;
      return;
    }
    if (shown(single)) {
      const submit = byId<HTMLButtonElement>('password-modal-submit');
      // (checking the password: wait for its verdict)
      if (!submit || submit.disabled) return;
      const wrong = shown(byId('password-modal-error'));
      if (answered && !wrong) return;
      asking = 'single';
      toShell({
        type: 'acro:password',
        files: [byId('password-modal-subtitle')?.textContent?.trim() || ''],
        wrong: answered && wrong,
      });
      return;
    }
    const submit = byId<HTMLButtonElement>('batch-modal-submit');
    if (!submit || submit.disabled) return;
    const wrong = shown(byId('batch-modal-error'));
    if (answered && !wrong) return;
    const rows = pendingRows();
    if (!rows.length) return;
    asking = 'batch';
    batchRows = rows.map((r) => Number(r.dataset.fileIdx));
    toShell({
      type: 'acro:password',
      files: rows.map(
        (r) => r.querySelector('span[title]')?.getAttribute('title') ?? ''
      ),
      wrong: answered && wrong,
    });
  };
  new MutationObserver(check).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'disabled'],
  });

  return (passwords) => {
    const which = asking;
    asking = null;
    answered = true;
    if (which === 'single') {
      const pw = passwords[0];
      if (pw == null) {
        byId('password-modal-cancel')?.click();
        return;
      }
      const input = byId<HTMLInputElement>('password-modal-input');
      if (input) input.value = pw;
      byId('password-modal-submit')?.click();
      return;
    }
    if (which !== 'batch') return;
    // One password per file: the prompt's own list of fields
    const same = byId<HTMLInputElement>('batch-modal-same-pw');
    if (same?.checked) {
      same.checked = false;
      same.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const list = byId('batch-modal-filelist');
    batchRows.forEach((idx, i) => {
      const pw = passwords[i];
      if (pw == null)
        list
          ?.querySelector<HTMLButtonElement>(`[data-skip-idx="${idx}"]`)
          ?.click();
      else {
        const input = list?.querySelector<HTMLInputElement>(
          `input[data-pw-idx="${idx}"]`
        );
        if (input) input.value = pw;
      }
    });
    // (skipping every file closes the prompt by itself)
    if (shown(byId('password-batch-modal')))
      byId('batch-modal-submit')?.click();
  };
}

/** What the page copies goes to the shell, which puts it on the
 *  clipboard: the hidden page can't (it never has focus) */
function routeClipboard(toShell: (m: unknown) => void) {
  const writeText = async (text: string) => {
    toShell({ type: 'acro:clipboard', text: String(text ?? '') });
  };
  try {
    if (navigator.clipboard)
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: writeText,
        configurable: true,
      });
    else
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
  } catch {
    /* left as it is */
  }
}

/** Loading an engine ahead of a run: what it says of itself then isn't
 *  the tool using it (it says so as each load starts) */
let warming = false;

/** Starts loading an engine without it counting as used */
function warmOne(start: () => Promise<unknown>): Promise<unknown> {
  warming = true;
  try {
    return start();
  } finally {
    warming = false;
  }
}

/** The engines a tool used last time, loaded before it's asked to run:
 *  PyMuPDF and LibreOffice take seconds to start, and the page is fresh
 *  for every run */
async function warmEngines(names: unknown[]): Promise<void> {
  // (the page's own start first)
  await new Promise((r) => setTimeout(r, 300));
  // (a failure here is left to the run: it loads the engine again, and
  // says what's wrong)
  if (names.includes('pymupdf')) {
    try {
      const { loadPyMuPDF } = await import('../js/utils/pymupdf-loader');
      await warmOne(loadPyMuPDF);
    } catch {
      /* the run's */
    }
  }
  if (names.includes('libreoffice')) {
    try {
      const { getLibreOfficeConverter } =
        await import('../js/utils/libreoffice-loader');
      await warmOne(() => getLibreOfficeConverter().initialize());
    } catch {
      /* the run's */
    }
  }
}

/** Starts answering the shell, for a page loaded as an engine */
export function initEngine(shell: string): void {
  const toShell = (m: unknown) => window.parent.postMessage(m, shell);
  window.addEventListener('pw-engine-used', (e) => {
    // (loaded ahead of the run, not used by it: a tool loaded for nothing
    // would be loaded again every time)
    if (warming) return;
    toShell({
      type: 'acro:engine-used',
      name: String((e as CustomEvent).detail ?? ''),
    });
  });
  trackObservers();
  watchMessages(toShell);
  routeClipboard(toShell);
  const answerPasswords = watchPasswords(toShell);
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== shell || e.source !== window.parent) return;
    const d = e.data;
    if (d?.type === 'acro:controls') {
      toShell({
        type: 'acro:controls',
        id: d.id,
        controls: describeControls(),
      });
    } else if (d?.type === 'acro:set' && d.values) {
      toShell({ type: 'acro:set', id: d.id, ...applyControls(d.values) });
    } else if (d?.type === 'acro:run' && typeof d.button === 'string') {
      const b = find(d.button);
      b?.click();
      toShell({ type: 'acro:run', id: d.id, ok: !!b });
    } else if (d?.type === 'acro:settle') {
      const loaded = d.loaded as
        | { selector?: unknown; count?: unknown }
        | undefined;
      settle(
        () => toShell({ type: 'acro:settle', id: d.id }),
        typeof d.quiet === 'number' ? d.quiet : undefined,
        loaded &&
          typeof loaded.selector === 'string' &&
          typeof loaded.count === 'number'
          ? { selector: loaded.selector, count: loaded.count }
          : undefined
      );
    } else if (d?.type === 'acro:find' && Array.isArray(d.keys)) {
      toShell({
        type: 'acro:find',
        id: d.id,
        // ('@@' keys reach every match, and none is fine)
        missing: (d.keys as string[]).filter(
          (k) => !k.startsWith('@@') && !find(k)
        ),
      });
    } else if (d?.type === 'acro:text' && Array.isArray(d.selectors)) {
      toShell({ type: 'acro:text', id: d.id, texts: readTexts(d.selectors) });
    } else if (d?.type === 'acro:rows' && typeof d.each === 'string') {
      toShell({
        type: 'acro:rows',
        id: d.id,
        rows: readRows(d.each, d.fields ?? {}),
      });
    } else if (d?.type === 'acro:reveal' && Array.isArray(d.selectors)) {
      void revealControls(d.selectors, d.keys ?? []).then((missing) =>
        toShell({ type: 'acro:reveal', id: d.id, missing })
      );
    } else if (
      d?.type === 'acro:password-answer' &&
      Array.isArray(d.passwords)
    ) {
      answerPasswords(d.passwords);
    } else if (d?.type === 'acro:confirm-answer') {
      document
        .getElementById(d.yes ? 'confirm-proceed' : 'confirm-cancel')
        ?.click();
    } else if (d?.type === 'acro:await' && typeof d.key === 'string') {
      awaitControl(d.key, () => toShell({ type: 'acro:await', id: d.id }));
    } else if (d?.type === 'acro:watch' && typeof d.selector === 'string') {
      watchStatus(d.selector, toShell);
    } else if (d?.type === 'acro:old-signatures') {
      // Fill & Sign's signatures saved by 1.x (BentoPDF's PDF.js viewer
      // kept them in this origin's storage), for the shell to bring over
      let data: string | null = null;
      try {
        data = localStorage.getItem('pdfjs.signature');
      } catch {
        /* none */
      }
      toShell({ type: 'acro:old-signatures', id: d.id, data });
    } else if (d?.type === 'acro:warm' && Array.isArray(d.names)) {
      void warmEngines(d.names);
    } else if (d?.type === 'acro:node' && typeof d.node === 'string') {
      // A Workflow Builder node run on its own (a batch action's step)
      const files = Array.isArray(d.files)
        ? (d.files as unknown[]).filter((f): f is File => f instanceof File)
        : [];
      const controls =
        d.controls && typeof d.controls === 'object' ? d.controls : {};
      void import('./engine-nodes')
        .then((m) =>
          m.runNode(d.node, controls, files, (text, percent) =>
            toShell({ type: 'acro:progress', text, percent, note: true })
          )
        )
        .then(
          (made) => toShell({ type: 'acro:node', id: d.id, files: made }),
          (err: unknown) =>
            toShell({
              type: 'acro:node',
              id: d.id,
              error: String((err as Error)?.message ?? err),
            })
        );
    } else if (d?.type === 'acro:read' && typeof d.selector === 'string') {
      // Information the tool shows (page sizes, metadata): the shell keeps
      // only the structure (sanitized there)
      toShell({ type: 'acro:read', id: d.id, html: readShown(d.selector) });
    }
  });
}
