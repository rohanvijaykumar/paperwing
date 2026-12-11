/**
 * Batch actions' dialogs (actions.ts): the app's own dialog look
 * (.dlg, modal.ts), for what a custom tool's host.ask can't show: a name
 * to type, a password, a step's options, an instruction.
 */
import { el } from '../dom';
import { showModal } from '../../modal';
import { toolPanel, type ToolPanel } from '../panel';
import { defaults, fieldsOf, type ToolSpec, type Values } from '../spec';

export interface Button<T> {
  label: string;
  value: T;
  kind?: 'primary' | 'secondary' | 'quiet';
}

/** Every dialog's buttons in one order: a quiet one on the left, then the
 *  others, the main one last (as app.ts's askDialog) */
const RANK = { quiet: 0, secondary: 1, primary: 2 } as const;

let uid = 0;

/** The dialogs showing, each with a way to cancel it */
const showing = new Set<() => void>();

/** Cancels every dialog showing (the run they belong to stopped, or the
 *  tool closed: a password dialog mustn't stay over the app) */
export function closeDialogs(): void {
  for (const cancel of [...showing]) cancel();
}

/**
 * A dialog with this content; resolves with the button pressed (Escape:
 * `cancel`). `accept`, when given, is asked before a primary button closes
 * it (false keeps it open: something to fix first).
 */
export function dialog<T>(opts: {
  title: string;
  body: (Node | string | null | false)[];
  buttons: Button<T>[];
  cancel: T;
  focus?: HTMLElement;
  wide?: boolean;
  className?: string;
  accept?: (value: T) => boolean;
  /** Enter presses the primary button (from a text box) */
  enter?: boolean;
}): Promise<T> {
  return new Promise((resolve) => {
    const id = `ba-dlg-${++uid}`;
    const box = el(
      'div',
      {
        class: `dlg ba-dlg${opts.wide ? ' ba-dlg-wide' : ''}${opts.className ? ` ${opts.className}` : ''}`,
        role: 'dialog',
        'aria-labelledby': id,
      },
      el('div', { class: 'dlg-head' }, el('h2', { id }, opts.title))
    );
    const body = el('div', { class: 'dlg-body' });
    for (const b of opts.body)
      if (b) body.append(typeof b === 'string' ? el('p', {}, b) : b);
    const primary = opts.buttons.find((b) => b.kind === 'primary');
    const finish = (v: T) => {
      if (
        v !== opts.cancel &&
        v === primary?.value &&
        opts.accept?.(v) === false
      )
        return;
      document.removeEventListener('keydown', onKey, true);
      showing.delete(cancel);
      backdrop.remove();
      resolve(v);
    };
    const cancel = () => finish(opts.cancel);
    const actions = el(
      'div',
      { class: 'dlg-actions' },
      ...[...opts.buttons]
        .sort(
          (a, b) => RANK[a.kind ?? 'secondary'] - RANK[b.kind ?? 'secondary']
        )
        .map((b) =>
          el(
            'button',
            {
              type: 'button',
              class:
                b.kind === 'primary'
                  ? 'accent-btn'
                  : b.kind === 'quiet'
                    ? 'quiet-btn'
                    : 'pill-btn',
              onClick: () => finish(b.value),
            },
            b.label
          )
        )
    );
    body.append(actions);
    box.append(body);
    const backdrop = el('div', { class: 'dlg-backdrop' }, box);
    const onKey = (e: KeyboardEvent) => {
      const all = document.querySelectorAll('.dlg-backdrop');
      if (all[all.length - 1] !== backdrop) return;
      // (a menu or colour picker over it closes first)
      if (document.querySelector('#popover-layer .popover')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(opts.cancel);
      } else if (
        e.key === 'Enter' &&
        opts.enter &&
        primary &&
        (e.target as HTMLElement)?.matches?.('input')
      ) {
        e.preventDefault();
        finish(primary.value);
      }
    };
    document.addEventListener('keydown', onKey, true);
    showing.add(cancel);
    showModal(backdrop);
    if (opts.focus) {
      opts.focus.focus();
      if (opts.focus instanceof HTMLInputElement) opts.focus.select();
    }
  });
}

/** A line of text to type (a name); null: cancelled */
export async function askText(opts: {
  title: string;
  label: string;
  value: string;
  ok: string;
  max?: number;
  /** Said when nothing's typed (else "Type a name.") */
  empty?: string;
  check?: (v: string) => string | null;
}): Promise<string | null> {
  const id = `ba-text-${++uid}`;
  const input = el('input', {
    id,
    type: 'text',
    class: 'dlg-input',
    maxlength: String(opts.max ?? 80),
    spellcheck: 'false',
  });
  input.value = opts.value;
  const error = el('p', { class: 'ba-error', role: 'alert' });
  error.hidden = true;
  const yes = await dialog({
    title: opts.title,
    body: [
      el('label', { class: 'ba-dlg-label', for: id }, opts.label),
      input,
      error,
    ],
    buttons: [
      { label: 'Cancel', value: false },
      { label: opts.ok, value: true, kind: 'primary' },
    ],
    cancel: false,
    focus: input,
    enter: true,
    accept: () => {
      const v = input.value.trim();
      const problem = !v
        ? (opts.empty ?? 'Type a name.')
        : (opts.check?.(v) ?? null);
      error.textContent = problem ?? '';
      error.hidden = !problem;
      if (problem) input.focus();
      return !problem;
    },
  });
  return yes ? input.value.trim() : null;
}

/** A locked file's password, or skip it (or every locked file) */
export async function askPassword(
  name: string,
  wrong: boolean
): Promise<string | 'skip' | 'skip-all'> {
  const id = `ba-pw-${++uid}`;
  const input = el('input', {
    id,
    type: 'password',
    class: 'dlg-input',
    autocomplete: 'off',
  });
  const error = el('p', { class: 'ba-error', role: 'alert' });
  error.hidden = true;
  const answer = await dialog<'unlock' | 'skip' | 'skip-all'>({
    title: 'Password',
    body: [
      el(
        'label',
        { class: 'ba-dlg-label', for: id },
        wrong
          ? `That password isn't right. Enter the password for “${name}”.`
          : `“${name}” is protected. Enter its password to process it, or skip it.`
      ),
      input,
      error,
    ],
    buttons: [
      { label: 'Skip all locked files', value: 'skip-all', kind: 'quiet' },
      { label: 'Skip this file', value: 'skip' },
      { label: 'Unlock', value: 'unlock', kind: 'primary' },
    ],
    cancel: 'skip',
    focus: input,
    enter: true,
    accept: () => {
      if (input.value) return true;
      error.textContent = 'Enter the password, or skip the file.';
      error.hidden = false;
      return false;
    },
  });
  return answer === 'unlock' ? input.value : answer;
}

/** What's missing from options before they can run: a file list without
 *  its files, a required box left empty (shown only) */
export function missingIn(spec: ToolSpec, values: Values): string | null {
  for (const f of fieldsOf(spec)) {
    if (f.when && !f.when(values)) continue;
    const v = values[f.key];
    if (f.kind === 'files' && (f.min ?? 1) > (Array.isArray(v) ? v.length : 0))
      return `Choose ${f.label.toLowerCase()}.`;
    if (f.required && (Array.isArray(v) ? !v.length : !String(v ?? '').trim()))
      return `Fill in ${f.label.toLowerCase()}.`;
  }
  return null;
}

/**
 * A step's options for this run (Prompt user): its panel in a
 * dialog. Resolves with the values, or null when the run is cancelled.
 */
export async function askStepOptions(opts: {
  title: string;
  intro: string;
  spec: ToolSpec;
  values: Values;
  popover: (anchor: HTMLElement, content: HTMLElement) => void;
}): Promise<Values | null> {
  let panel: ToolPanel | null = null;
  panel = toolPanel(
    opts.spec,
    {
      embedded: true,
      popover: opts.popover,
      docName: () => '',
    },
    () => {},
    undefined,
    { ...defaults(opts.spec), ...opts.values }
  );
  const error = el('p', { class: 'ba-error', role: 'alert' });
  error.hidden = true;
  const ok = await dialog({
    title: opts.title,
    body: [
      el('p', { class: 'ba-dlg-intro' }, opts.intro),
      el('div', { class: 'native-tool ba-dlg-panel' }, panel.el),
      error,
    ],
    buttons: [
      { label: 'Cancel', value: false },
      { label: 'Continue', value: true, kind: 'primary' },
    ],
    cancel: false,
    wide: true,
    accept: () => {
      const problem = missingIn(opts.spec, panel!.values());
      error.textContent = problem ?? '';
      error.hidden = !problem;
      return !problem;
    },
  });
  return ok ? panel.values() : null;
}

/** A checkbox row as the tool panels draw theirs (label, hint, box) */
export function checkRow(
  label: string,
  hint: string,
  on: boolean,
  set: (v: boolean) => void
): HTMLElement {
  const id = `ba-check-${++uid}`;
  const box = el('input', { type: 'checkbox', id });
  box.checked = on;
  box.addEventListener('change', () => set(box.checked));
  return el(
    'label',
    { class: 'tp-field tp-check', for: id },
    box,
    el(
      'span',
      {},
      el('span', { class: 'tp-label' }, label),
      hint ? el('span', { class: 'tp-hint' }, hint) : null
    )
  );
}
