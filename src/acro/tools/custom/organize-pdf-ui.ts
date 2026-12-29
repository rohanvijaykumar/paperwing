/**
 * Left-panel pieces shared by Organize pages (pdf-multi-tool) and
 * Duplicate & organize (organize-pdf), drawn with panel.css's tp-* classes
 * so they look like every spec panel: fields, dropdowns, segmented
 * buttons, numbers, the main button with its progress, the grid / document
 * switch, and a page-range field linked to the page selection.
 */
import '../panel.css';
import type { CustomToolHost } from '../custom';
import { el } from '../dom';
import {
  linkPageField,
  parsePageRange,
  type PageSelection,
} from '../page-select';
import type { PageGrid } from './organize-pdf-grid';

let uid = 0;
export const nextId = (p: string) => `og-${p}-${++uid}`;

/** A labelled field */
export function field(
  label: string,
  control: HTMLElement,
  hint?: string | HTMLElement
): HTMLElement {
  const id = control.id || nextId('f');
  control.id = id;
  return el(
    'div',
    { class: 'tp-field' },
    el('label', { class: 'tp-label', for: id }, label),
    control,
    typeof hint === 'string' ? el('small', { class: 'tp-hint' }, hint) : hint
  );
}

export function groupTitle(text: string): HTMLElement {
  return el('h3', { class: 'tp-group-title' }, text);
}

export function hint(text: string): HTMLElement {
  return el('p', { class: 'tp-hint og-hint' }, text);
}

/** An inline error under a field (empty: hidden) */
export function errorLine(): HTMLElement & { say(text: string | null): void } {
  const e = el('small', {
    class: 'tp-hint og-error',
    role: 'alert',
  }) as HTMLElement & { say(text: string | null): void };
  e.hidden = true;
  e.say = (text) => {
    e.textContent = text ?? '';
    e.hidden = !text;
  };
  return e;
}

export function select<T extends string>(
  options: { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void
): HTMLSelectElement {
  const s = el('select', { class: 'pref-select tp-control' });
  for (const o of options) s.append(el('option', { value: o.value }, o.label));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value as T));
  return s;
}

/** Segmented buttons (radio buttons in Paperwing's look) */
export function segmented<T extends string>(
  label: string,
  options: { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void
): HTMLElement & { set(v: T): void; setDisabled(d: boolean): void } {
  let current = value;
  const seg = el('div', {
    class: 'tp-seg',
    role: 'radiogroup',
    'aria-label': label,
  }) as unknown as HTMLElement & {
    set(v: T): void;
    setDisabled(d: boolean): void;
  };
  const btns = options.map((o) => {
    const b = el(
      'button',
      { type: 'button', role: 'radio', class: 'tp-seg-btn' },
      o.label
    );
    b.addEventListener('click', () => {
      seg.set(o.value);
      onChange(o.value);
    });
    seg.append(b);
    return b;
  });
  seg.set = (v) => {
    current = v;
    options.forEach((o, i) => {
      const on = o.value === v;
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-checked', String(on));
      btns[i].tabIndex = on ? 0 : -1;
    });
  };
  seg.setDisabled = (d) => {
    for (const b of btns) b.disabled = d;
    seg.classList.toggle('is-disabled', d);
  };
  seg.addEventListener('keydown', (e) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === current);
    const next = options[(i + step + options.length) % options.length];
    seg.set(next.value);
    onChange(next.value);
    btns[options.indexOf(next)].focus();
  });
  seg.set(value);
  return seg;
}

export function numberInput(
  value: number,
  opts: { min?: number; max?: number; step?: number },
  onChange: (n: number) => void
): HTMLInputElement {
  const input = el('input', {
    class: 'pref-select tp-control tp-number',
    type: 'number',
    min: opts.min === undefined ? undefined : String(opts.min),
    max: opts.max === undefined ? undefined : String(opts.max),
    step: opts.step === undefined ? undefined : String(opts.step),
  });
  input.value = String(value);
  input.addEventListener('input', () => onChange(Number(input.value)));
  return input;
}

export function textInput(
  value: string,
  placeholder: string,
  onInput: (v: string) => void
): HTMLInputElement {
  const input = el('input', {
    class: 'pref-select tp-control tp-text',
    type: 'text',
    placeholder,
    spellcheck: 'false',
    autocomplete: 'off',
  });
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  return input;
}

/** A switch row: label (and hint) on the left, the box on the right */
export function checkbox(
  label: string,
  checked: boolean,
  onChange: (v: boolean) => void,
  hintText?: string
): HTMLElement {
  const id = nextId('c');
  const box = el('input', { type: 'checkbox', id });
  box.checked = checked;
  box.addEventListener('change', () => onChange(box.checked));
  return el(
    'label',
    { class: 'tp-field tp-check', for: id },
    box,
    el(
      'span',
      {},
      el('span', { class: 'tp-label' }, label),
      hintText ? el('small', { class: 'tp-hint' }, hintText) : null
    )
  );
}

/** The accent button at the bottom, with its progress */
export class RunButton {
  readonly el: HTMLButtonElement;
  private label: HTMLElement;
  private bar: HTMLElement;
  private text: string;
  private working = false;

  constructor(text: string, onRun: () => void) {
    this.text = text;
    this.bar = el('span', { class: 'tp-run-bar' });
    this.label = el('span', { class: 'tp-run-label' }, text);
    this.el = el(
      'button',
      { type: 'button', class: 'accent-btn tp-run' },
      this.bar,
      this.label
    );
    this.el.addEventListener('click', () => {
      if (!this.working && !this.el.disabled) onRun();
    });
  }

  get busy(): boolean {
    return this.working;
  }

  setText(text: string) {
    this.text = text;
    if (!this.working) this.label.textContent = text;
  }

  setDisabled(disabled: boolean, why = '') {
    this.el.disabled = disabled;
    this.el.title = disabled ? why : '';
  }

  progress(text: string, percent?: number) {
    this.working = true;
    this.el.classList.add('is-busy');
    this.el.setAttribute('aria-busy', 'true');
    this.label.textContent = text;
    this.bar.style.width = percent === undefined ? '' : `${percent}%`;
    this.bar.classList.toggle('is-indeterminate', percent === undefined);
  }

  idle() {
    this.working = false;
    this.el.classList.remove('is-busy');
    this.el.removeAttribute('aria-busy');
    this.label.textContent = this.text;
    this.bar.style.width = '';
    this.bar.classList.remove('is-indeterminate');
  }
}

/** The panel's frame: options that scroll, the button kept at the bottom */
export function panelFrame(
  body: HTMLElement[],
  foot: HTMLElement[]
): { root: HTMLElement; body: HTMLElement; foot: HTMLElement } {
  const b = el('div', { class: 'tp-body' }, ...body);
  const f = el('div', { class: 'tp-foot' }, ...foot);
  return { root: el('div', { class: 'tp og-panel' }, b, f), body: b, foot: f };
}

/**
 * The page grid over the document area, with the switch between it and the
 * document. Double-clicking a page (or Enter) shows it in the document.
 */
export class GridView {
  readonly toggle: HTMLElement & { set(v: 'grid' | 'doc'): void };
  private area: HTMLElement;

  constructor(
    private host: CustomToolHost,
    private grid: PageGrid
  ) {
    this.area = host.documentArea({
      zoom: grid.gridZoom,
      pages: grid.gridPages,
      drop: grid.gridDrop,
    });
    this.area.classList.add('og-area');
    this.area.append(grid.root);
    this.toggle = segmented<'grid' | 'doc'>(
      'View',
      [
        { value: 'grid', label: 'Page grid' },
        { value: 'doc', label: 'Document' },
      ],
      'grid',
      (v) => this.show(v)
    );
  }

  show(v: 'grid' | 'doc') {
    // (Document view opens where the grid was)
    if (v === 'doc' && !this.area.classList.contains('og-area-off'))
      this.host.goToPage(this.grid.gridPages.current());
    this.toggle.set(v);
    this.area.classList.toggle('og-area-off', v === 'doc');
    // (the rail's zoom works the grid, or the document again)
    this.host.refreshRail();
  }

  openPage(page: number) {
    this.show('doc');
    this.host.goToPage(page);
  }
}

/** A page-range field linked to the page selection (blank: all pages) */
export class PagesField {
  readonly row: HTMLElement;
  readonly input: HTMLInputElement;
  private err = errorLine();
  private unlink: () => void;

  constructor(
    label: string,
    sel: PageSelection,
    private total: () => number,
    onChange: () => void,
    hintText = 'Blank for all pages. Or select pages in the grid.',
    private blankIsAll = true
  ) {
    this.input = textInput('', blankIsAll ? 'All pages' : 'e.g. 1-3, 5', () => {
      this.check();
      onChange();
    });
    this.row = field(label, this.input);
    this.row.append(el('small', { class: 'tp-hint' }, hintText), this.err);
    this.unlink = linkPageField(this.input, sel, { total });
  }

  /** The pages (0-based, sorted, once each), or null when it's invalid */
  pages(): number[] | null {
    const text = this.input.value.trim();
    if (!text) return this.blankIsAll ? [...Array(this.total()).keys()] : null;
    const r = parsePageRange(text, this.total());
    return r.ok ? [...new Set(r.pages)].sort((a, b) => a - b) : null;
  }

  /** Shows what's wrong, if anything; true when it's fine */
  check(): boolean {
    const text = this.input.value.trim();
    if (!text) {
      this.err.say(null);
      return this.blankIsAll;
    }
    const r = parsePageRange(text, this.total());
    this.err.say(r.ok ? null : r.error);
    return r.ok;
  }

  set(text: string) {
    this.input.value = text;
    this.input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  dispose() {
    this.unlink();
  }
}

/** "3 pages" / "1 page" */
export const pagesText = (n: number) => (n === 1 ? '1 page' : `${n} pages`);
