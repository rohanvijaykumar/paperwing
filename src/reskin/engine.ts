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
 *   page  -> shell { type: 'acro:set', id, missing: string[] }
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
 *
 * Keys are '#id', 'name=value' (a radio or box without an id), or '@' and
 * a CSS selector (controls with neither, such as a list of checkboxes).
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

function find(key: string): HTMLElement | null {
  if (key.startsWith('#')) return document.getElementById(key.slice(1));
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

/** Sets the page's controls as a person would, so its own code reacts:
 *  values for fields, true/false for boxes and radios, File[] for files */
export function setControls(values: Record<string, unknown>): string[] {
  const missing: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const el = find(key);
    if (!el) {
      missing.push(key);
      continue;
    }
    const input = el as HTMLInputElement;
    // A button that acts as a choice (Left / Right): pressed for true
    if (el.tagName === 'BUTTON' || input.type === 'button') {
      if (value) el.click();
      continue;
    }
    if (input.type === 'file') {
      const dt = new DataTransfer();
      for (const f of (value as File[]) ?? []) dt.items.add(f);
      input.files = dt.files;
    } else if (input.type === 'checkbox' || input.type === 'radio') {
      input.checked = !!value;
    } else if ('value' in input) {
      input.value = String(value ?? '');
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return missing;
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

/** A status line the tool writes to instead of alerting (its errors):
 *  each new text is a message */
function watchStatus(selector: string, toShell: (m: unknown) => void) {
  let last = '';
  const check = () => {
    const el = document.querySelector<HTMLElement>(selector);
    const t =
      el && usable(el)
        ? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
        : '';
    if (t === last) return;
    last = t;
    if (!t) return;
    const kind = messageKind('', t);
    // ("Converting…" is the work going on, not its end)
    if (kind === 'info')
      toShell({ type: 'acro:progress', text: t, note: true });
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
  let alertShown = false;
  let confirmShown = false;
  const check = () => {
    if (shown('loader-modal')) {
      const t = text('loader-text');
      const bar = document.querySelector<HTMLElement>(
        '#loader-modal .loader-progress-bar'
      );
      const percent = bar ? parseFloat(bar.style.width) : undefined;
      const key = `${t}|${percent}`;
      if (key !== lastProgress) {
        lastProgress = key;
        toShell({ type: 'acro:progress', text: t, percent });
      }
    } else if (lastProgress) {
      lastProgress = '';
      toShell({ type: 'acro:progress', text: '', done: true });
    }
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

/** Replies once the page has stopped changing for a moment (it has read
 *  its files and drawn their options), or after `max` regardless */
function settle(reply: () => void, quiet = 400, max = 20000) {
  let timer = window.setTimeout(done, quiet);
  const cap = window.setTimeout(done, max);
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(done, quiet);
  });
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

/** Starts answering the shell, for a page loaded as an engine */
export function initEngine(shell: string): void {
  const toShell = (m: unknown) => window.parent.postMessage(m, shell);
  watchMessages(toShell);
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
      toShell({ type: 'acro:set', id: d.id, missing: setControls(d.values) });
    } else if (d?.type === 'acro:run' && typeof d.button === 'string') {
      const b = find(d.button);
      b?.click();
      toShell({ type: 'acro:run', id: d.id, ok: !!b });
    } else if (d?.type === 'acro:settle') {
      settle(() => toShell({ type: 'acro:settle', id: d.id }));
    } else if (d?.type === 'acro:find' && Array.isArray(d.keys)) {
      toShell({
        type: 'acro:find',
        id: d.id,
        missing: (d.keys as string[]).filter((k) => !find(k)),
      });
    } else if (d?.type === 'acro:confirm-answer') {
      document
        .getElementById(d.yes ? 'confirm-proceed' : 'confirm-cancel')
        ?.click();
    } else if (d?.type === 'acro:await' && typeof d.key === 'string') {
      awaitControl(d.key, () => toShell({ type: 'acro:await', id: d.id }));
    } else if (d?.type === 'acro:watch' && typeof d.selector === 'string') {
      watchStatus(d.selector, toShell);
    } else if (d?.type === 'acro:read' && typeof d.selector === 'string') {
      // Information the tool shows (page sizes, metadata): the shell keeps
      // only the structure (sanitized there)
      toShell({ type: 'acro:read', id: d.id, html: readShown(d.selector) });
    }
  });
}
