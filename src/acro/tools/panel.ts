/**
 * Draws a native tool's panel from its spec (spec.ts), with Paperwing's own
 * controls only: the app's dropdowns, checkboxes, segmented buttons, sliders
 * and colour picker. Every tool's panel comes from here, so they can't drift
 * apart. The panel only gathers values: what pressing its button does is the
 * caller's (app.ts runs the engine and handles the result).
 */
import './panel.css';
import { colorPicker, normalizeHex } from '../color-picker';
import { tipIfCut } from '../dropdowns';
import { icon } from '../icons';
import { withPercent } from './progress-label';
import { STALL_TEXT } from './stall';
import {
  actionLabel,
  defaults,
  fieldsOf,
  rowDefaults,
  type Choice,
  type DocContext,
  type Field,
  type Group,
  type ToolSpec,
  type Values,
} from './spec';

export interface PanelHost {
  /** Shows content in a popover by the anchor (the colour picker) */
  popover(anchor: HTMLElement, content: HTMLElement): void;
  /** The open document's name (its row in a file list) */
  docName(): string;
  /** The options changed (and once as the panel is drawn): a live
   *  preview follows them */
  onChange?(values: Values): void;
  /** The open document's page count (computed notes, limits) */
  pageCount?(): number;
  /** The page shown in the viewer, 1-based (per-page settings) */
  currentPage?(): number;
  /** The document's top-level bookmark count (undefined: not known yet) */
  bookmarkCount?(): number | undefined;
  /** Options gathered for something else (a batch action's step): no
   *  button, and nothing remembered for the tool itself */
  embedded?: boolean;
}

/** The open document's place in a file list (see 'files', includeDoc) */
export const DOC = '__doc__';

export interface ToolPanel {
  el: HTMLElement;
  values(): Values;
  /** The button shows the work going on ("Adding page numbers… 40%") */
  busy(text: string, percent?: number): void;
  idle(): void;
  /** A run that shows no change for a long while: a quiet note with Stop
   *  above the button (null hides it; so does idle) */
  slow(onStop: (() => void) | null): void;
  /** Shows what the tool gave back (its `info`), or clears it */
  info(content: HTMLElement | null): void;
  /** Sets values from outside (what the document says: fromPage) */
  setValues(v: Values): void;
  /** Text read from the hidden page for `live` notes, by field key */
  live(texts: Record<string, string | null>): void;
  /** The document changed: computed notes and limits are worked out again */
  update(): void;
  /** The document's pages were moved, added or removed (page-moves.ts):
   *  each page's own settings stay with it */
  pagesMoved(places: number[]): void;
  /** The viewer shows another page (1-based): with per-page settings on,
   *  the panel shows that page's */
  showPage(page: number): void;
  /** Each page's own settings, when per-page settings are on (else null) */
  pageSettings(): Map<number, Values> | null;
}

type Attrs = Record<string, string | boolean | undefined>;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

/** Options are remembered per tool */
const storeKey = (id: string) => `paperwing:tool-options:${id}`;

/** A repeat field's rows as saved: each a row of its fields, with their
 *  defaults for what's missing, and at least its fewest */
function cleanRows(
  f: Extract<Field, { kind: 'repeat' }>,
  v: unknown
): Values[] | null {
  if (!Array.isArray(v)) return null;
  const rows = v
    .filter((r): r is Values => !!r && typeof r === 'object')
    .map((r) => {
      const row = rowDefaults(f);
      for (const x of f.fields)
        if (typeof r[x.key] === typeof x.default) row[x.key] = r[x.key];
      return row;
    });
  while (rows.length < (f.min ?? 0)) rows.push(rowDefaults(f));
  return rows;
}

function remembered(spec: ToolSpec): Values {
  const base = defaults(spec);
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(spec.id)) ?? '{}');
    for (const f of fieldsOf(spec)) {
      const v = saved[f.key];
      if (v === undefined) continue;
      // (a choice that's no longer offered goes back to the default)
      if (f.kind === 'multi') {
        if (Array.isArray(v))
          base[f.key] = v.filter((x) => f.options.some((o) => o.value === x));
        continue;
      }
      if ('options' in f && !f.options.some((o) => o.value === v)) continue;
      if (!remembers(f)) continue;
      if (f.kind === 'repeat') {
        const rows = cleanRows(f, v);
        if (rows) base[f.key] = rows;
        continue;
      }
      if (typeof v === typeof f.default) base[f.key] = v;
    }
  } catch {
    /* nothing saved, or unreadable: the defaults */
  }
  return base;
}

/** Kept for next time: not files (picked each time), notes, passwords,
 *  or what the document itself says (its title, its labels…) */
function remembers(f: Field): boolean {
  return (
    f.kind !== 'files' &&
    f.kind !== 'note' &&
    f.kind !== 'password' &&
    !f.fromPage &&
    f.remember !== false
  );
}

/** Two values the same (rows and lists compared by content) */
const same = (a: unknown, b: unknown) =>
  a === b ||
  (typeof a === 'object' &&
    typeof b === 'object' &&
    JSON.stringify(a) === JSON.stringify(b));

/** How a control reads and writes its value: a field of the panel, or a
 *  field of one row of a repeat */
interface Bind {
  get(): unknown;
  put(v: unknown): void;
}

let uid = 0;

/** Each page's own settings (spec.perPage), kept by the panel's host: the
 *  panel is drawn again (setValues) without losing them */
const pageStores = new WeakMap<
  PanelHost,
  { store: Map<number, Values>; page: number }
>();

export function toolPanel(
  spec: ToolSpec,
  host: PanelHost,
  onRun: (values: Values) => void,
  /** The extra buttons (spec.extra), by index */
  onExtra?: (index: number, values: Values) => void,
  /** Values to start from instead of the remembered ones */
  initial?: Values,
  /** The panel this one is drawn again as (setValues, Reset): it takes
   *  this one's methods, so the tool's handle keeps working however many
   *  times it's drawn again */
  into?: ToolPanel
): ToolPanel {
  const values = initial ? { ...initial } : remembered(spec);
  const rows = new Map<string, { field: Field; row: HTMLElement }>();
  for (const f of fieldsOf(spec))
    if (f.kind === 'files' && f.includeDoc && !initial) values[f.key] = [DOC];
  // Fields that follow others start in step with them
  if (spec.link) Object.assign(values, spec.link(null, { ...values }) || {});
  /** Text read from the hidden page (live notes) */
  let liveTexts: Record<string, string | null> = {};
  /** Select fields drawn as another field's unit, by their owner */
  const unitOwner = new Map<string, string>();
  for (const f of fieldsOf(spec))
    if (f.kind === 'number' && f.unitField) unitOwner.set(f.unitField, f.key);
  /** Files a list needs before the button works: as the spec says, else
   *  one for a tool that starts empty (a converter) and none for a tool on
   *  the open document, whose lists are "More files" */
  const minFiles = (f: Field) =>
    f.kind === 'files' ? (f.min ?? (spec.input === 'none' ? 1 : 0)) : 0;
  /** Why the tool can't run on this document (spec.blocked) */
  let blockedEl: HTMLElement | null = null;
  const ctx = (): DocContext => ({
    pageCount: host.pageCount?.() ?? 0,
    bookmarks: host.bookmarkCount?.(),
  });
  // Per-page settings (BentoPDF's watermark with "Apply to all pages" off)
  const per = spec.perPage;
  const pages = per
    ? (pageStores.get(host) ?? {
        store: new Map<number, Values>(),
        page: host.currentPage?.() ?? 1,
      })
    : null;
  if (pages) pageStores.set(host, pages);
  const pick = (v: Values): Values =>
    Object.fromEntries((per?.keys ?? []).map((k) => [k, v[k]]));

  // (files aren't remembered: they're picked each time)
  const save = () =>
    !host.embedded &&
    localStorage.setItem(
      storeKey(spec.id),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(values).filter(([k]) => {
            const f = fieldsOf(spec).find((x) => x.key === k);
            return f && remembers(f);
          })
        )
      )
    );
  const set = (key: string, value: unknown) => {
    const wasPerPage = !!per?.when(values);
    values[key] = value;
    // What follows it changes too, and is drawn again (not the field being
    // edited: it keeps its focus)
    const linked: Values = spec.link?.(key, { ...values }) || {};
    const changed = Object.keys(linked).filter(
      (k) => k !== key && !same(values[k], linked[k])
    );
    Object.assign(values, linked);
    for (const k of changed) redraw(unitOwner.get(k) ?? k);
    if (per && pages && per.when(values)) {
      // Turned on: every page without its own settings gets these, as
      // BentoPDF copies the settings shown to every page
      if (!wasPerPage) {
        const now = pick(values);
        const count = Math.max(1, host.pageCount?.() ?? 1);
        for (let p = 1; p <= count; p++)
          if (!pages.store.has(p)) pages.store.set(p, { ...now });
      }
      pages.store.set(pages.page, pick(values));
    }
    save();
    refresh();
    host.onChange?.({ ...values });
  };
  const bindTop = (f: Field): Bind => ({
    get: () => values[f.key],
    put: (v) => set(f.key, v),
  });
  /** A field drawn again from its value (changed from outside it) */
  const redraw = (key: string) => {
    const r = rows.get(key);
    if (!r) return;
    const fresh = fieldRow(r.field, bindTop(r.field), true);
    r.row.replaceWith(fresh);
  };

  // Fields that depend on others show and hide as those change
  const refresh = () => {
    const c = ctx();
    for (const { field, row } of rows.values()) {
      row.hidden = !!field.when && !field.when(values);
      if (field.kind === 'note' && !row.hidden) {
        const text = field.live
          ? (liveTexts[field.key] ?? '')
          : field.text
            ? field.text(values, c)
            : field.label;
        row.textContent = text;
        row.hidden = !text;
      }
      if (field.readOnly) {
        const ro = field.readOnly(values);
        row.classList.toggle('is-readonly', ro);
        for (const input of row.querySelectorAll<
          HTMLInputElement | HTMLTextAreaElement
        >('input, textarea'))
          input.readOnly = ro;
        for (const s of row.querySelectorAll<HTMLSelectElement>('select'))
          s.disabled = ro;
      }
      if (field.kind === 'number' && field.maxPageCount) {
        const input = row.querySelector<HTMLInputElement>('.tp-number');
        const max = maxOf(field);
        if (input && max !== undefined) input.max = String(max);
      }
    }
    // The button works once every file list has what it needs
    if (run) {
      const short = fieldsOf(spec).find(
        (f) =>
          f.kind === 'files' &&
          (!f.when || f.when(values)) &&
          ((values[f.key] as unknown[]) ?? []).length < minFiles(f)
      );
      const empty = fieldsOf(spec).find(
        (f) =>
          f.required &&
          (!f.when || f.when(values)) &&
          (Array.isArray(values[f.key])
            ? !(values[f.key] as unknown[]).length
            : !String(values[f.key] ?? '').trim())
      );
      // A page past the document's end ("2-32" in four pages): said here,
      // not by the tool failing once run ("Delete 31 pages" then "Please
      // select pages to delete")
      const total = host.pageCount?.() ?? 0;
      const pastEnd =
        total > 0
          ? fieldsOf(spec)
              .filter(
                (f) =>
                  f.kind === 'pages' &&
                  (!f.when || f.when(values)) &&
                  String(values[f.key] ?? '').trim()
              )
              .map((f) => {
                const page = (String(values[f.key]).match(/(?<!~)\d+/g) ?? [])
                  .map(Number)
                  .find((p) => p > total);
                return page
                  ? `${f.label}: page ${page} is past the end (${total} ${total === 1 ? 'page' : 'pages'})`
                  : null;
              })
              .find(Boolean)
          : null;
      const why = spec.blocked?.(c) ?? pastEnd ?? null;
      if (blockedEl) {
        blockedEl.textContent = why ?? '';
        blockedEl.hidden = !why;
      }
      run.disabled = !!short || !!empty || !!why;
      run.title = why
        ? why
        : short
          ? `Add ${short.kind === 'files' && minFiles(short) > 1 ? `at least ${minFiles(short)} files` : 'a file'} first`
          : empty
            ? `Fill in ${empty.label} first`
            : '';
      for (const b of extraBtns) b.disabled = run.disabled;
      if (!run.classList.contains('is-busy'))
        label.textContent = actionLabel(spec, values, ctx());
    }
    for (const g of groupEls)
      g.hidden = ![...g.querySelectorAll<HTMLElement>('.tp-field')].some(
        (r) => !r.hidden
      );
  };

  /** A number field's maximum (the document's page count, for some) */
  const maxOf = (f: Extract<Field, { kind: 'number' }>) => {
    if (!f.maxPageCount) return f.max;
    const n = host.pageCount?.() ?? 0;
    return n > 0 ? Math.min(n, f.max ?? n) : f.max;
  };

  /** A field's row: its label, its control and its hint. Rows of the
   *  panel itself are kept (to show, hide and draw again); a repeat's
   *  rows aren't. */
  const fieldRow = (f: Field, bind: Bind, top: boolean): HTMLElement => {
    const id = `tp-${spec.id}-${f.key}-${++uid}`;
    const hint = f.hint ? el('small', { class: 'tp-hint' }, f.hint) : null;
    let row: HTMLElement;
    if (f.kind === 'note') {
      row = el('p', { class: 'tp-field tp-note' }, f.label);
    } else if (f.kind === 'checkbox') {
      const box = el('input', { type: 'checkbox', id });
      box.checked = !!bind.get();
      box.addEventListener('change', () => bind.put(box.checked));
      row = el(
        'label',
        { class: 'tp-field tp-check', for: id },
        box,
        el('span', {}, el('span', { class: 'tp-label' }, f.label), hint)
      );
    } else if (f.kind === 'repeat') {
      row = repeatField(f, bind, hint);
    } else {
      row = el(
        'div',
        { class: 'tp-field' },
        el('label', { class: 'tp-label', for: id }, f.label),
        control(f, id, bind),
        hint
      );
    }
    if (top) rows.set(f.key, { field: f, row });
    return row;
  };

  const control = (f: Field, id: string, bind: Bind): HTMLElement => {
    switch (f.kind) {
      case 'select': {
        const s = el('select', { class: 'pref-select tp-control', id });
        s.append(...optionEls(f.options));
        s.value = String(bind.get());
        // A long choice cut short with "…" shows in full on hover
        const tip = () => tipIfCut(s);
        requestAnimationFrame(tip);
        s.addEventListener('pointerenter', tip);
        s.addEventListener('change', () => {
          bind.put(s.value);
          tip();
        });
        return s;
      }
      case 'segmented': {
        // (more than five choices don't fit in a row: a grid of three,
        // as Watermark's nine positions)
        const seg = el('div', {
          class: f.options.length > 5 ? 'tp-seg is-grid' : 'tp-seg',
          role: 'radiogroup',
          id,
          'aria-label': f.label,
        });
        const draw = () => {
          for (const b of seg.children) {
            const on = (b as HTMLElement).dataset.value === bind.get();
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-checked', String(on));
            (b as HTMLElement).tabIndex = on ? 0 : -1;
          }
        };
        for (const o of f.options) {
          const b = el(
            'button',
            { type: 'button', role: 'radio', class: 'tp-seg-btn' },
            o.label
          );
          b.dataset.value = o.value;
          b.addEventListener('click', () => {
            bind.put(o.value);
            draw();
          });
          seg.append(b);
        }
        // Arrow keys move between them, as radio buttons do
        seg.addEventListener('keydown', (e) => {
          const step =
            e.key === 'ArrowRight' || e.key === 'ArrowDown'
              ? 1
              : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                ? -1
                : 0;
          if (!step) return;
          e.preventDefault();
          const i = f.options.findIndex((o) => o.value === bind.get());
          const next =
            f.options[(i + step + f.options.length) % f.options.length];
          bind.put(next.value);
          draw();
          (seg.children[f.options.indexOf(next)] as HTMLElement).focus();
        });
        draw();
        return seg;
      }
      case 'number': {
        const max = maxOf(f);
        const input = el('input', {
          class: 'pref-select tp-control tp-number',
          type: 'number',
          id,
          min: f.min === undefined ? undefined : String(f.min),
          max: max === undefined ? undefined : String(max),
          step: f.step === undefined ? undefined : String(f.step),
        });
        input.value = String(bind.get());
        input.addEventListener('change', () => {
          let n = Number(input.value);
          if (!Number.isFinite(n)) n = f.default;
          if (f.min !== undefined) n = Math.max(f.min, n);
          const top = maxOf(f);
          if (top !== undefined) n = Math.min(top, n);
          input.value = String(n);
          bind.put(n);
        });
        const parts: HTMLElement[] = [input];
        // Its unit: a dropdown in the same row (Overlap: pt, in, mm)
        const unit = f.unitField
          ? fieldsOf(spec).find((x) => x.key === f.unitField)
          : undefined;
        if (unit?.kind === 'select') {
          const s = el('select', {
            class: 'pref-select tp-unit-select',
            'aria-label': unit.label,
          });
          s.append(...optionEls(unit.options));
          s.value = String(values[unit.key]);
          s.addEventListener('change', () => set(unit.key, s.value));
          parts.push(s);
        } else if (f.unit) {
          parts.push(el('span', { class: 'tp-unit' }, f.unit));
        }
        // A value worked out from the document ("Use half")
        if (f.reset) {
          const { label: words, value } = f.reset;
          const b = el(
            'button',
            { type: 'button', class: 'pill-btn tp-reset-value' },
            words
          );
          b.addEventListener('click', () => {
            const n = value(ctx());
            input.value = String(n);
            bind.put(n);
          });
          parts.push(b);
        }
        return parts.length > 1
          ? el('span', { class: 'tp-unit-row' }, ...parts)
          : input;
      }
      case 'range': {
        const input = el('input', {
          class: 'tp-range',
          type: 'range',
          id,
          min: String(f.min),
          max: String(f.max),
          step: String(f.step ?? 1),
        });
        input.value = String(bind.get());
        const out = el('output', { class: 'tp-range-value', for: id });
        // (a word unit takes a space: 300 DPI, but 30%, 45°, 2×, 4px)
        const unit =
          f.unit && /^[A-Za-z]{2,}/.test(f.unit) && f.unit !== 'px'
            ? ` ${f.unit}`
            : (f.unit ?? '');
        const show = () => (out.textContent = `${input.value}${unit}`);
        input.addEventListener('input', () => {
          show();
          bind.put(Number(input.value));
        });
        show();
        return el('span', { class: 'tp-range-row' }, input, out);
      }
      case 'text':
      case 'password':
      case 'pages': {
        const input = el('input', {
          class: 'pref-select tp-control tp-text',
          type: f.kind === 'password' ? 'password' : 'text',
          id,
          // (pages left blank mean all of them, unless pages must be named:
          // "Pages to delete" can't be all of them)
          placeholder:
            f.kind === 'pages'
              ? f.required
                ? 'e.g. 2, 5-7'
                : 'All pages'
              : f.placeholder,
          spellcheck: f.kind === 'text' ? undefined : 'false',
          autocomplete: 'off',
        });
        input.value = String(bind.get() ?? '');
        input.addEventListener('input', () => bind.put(input.value));
        return input;
      }
      case 'datetime': {
        // (as BentoPDF's own: a date and a time, to the minute)
        const input = el('input', {
          class: 'pref-select tp-control tp-text tp-datetime',
          type: 'datetime-local',
          id,
        });
        input.value = String(bind.get() ?? '');
        // (empty, its mm/dd/yyyy reads as a placeholder, as other fields')
        const empty = () => input.classList.toggle('is-empty', !input.value);
        empty();
        input.addEventListener('input', empty);
        input.addEventListener('change', () => {
          empty();
          bind.put(input.value);
        });
        return input;
      }
      case 'textarea': {
        const area = el('textarea', {
          class: 'pref-select tp-control tp-textarea',
          id,
          placeholder: f.placeholder,
          rows: '4',
        });
        area.value = String(bind.get() ?? '');
        area.addEventListener('input', () => bind.put(area.value));
        return area;
      }
      case 'multi':
        return checklist(f, id, bind);
      case 'files':
        return fileList(f, id, bind);
      case 'note':
      case 'checkbox':
      case 'repeat':
        return el('span');
      case 'color': {
        const swatch = el('span', { class: 'tp-swatch' });
        const label = el('span', { class: 'tp-color-hex' });
        const btn = el(
          'button',
          {
            type: 'button',
            class: 'pref-select tp-control tp-color',
            id,
            'aria-haspopup': 'dialog',
          },
          swatch,
          label
        );
        const draw = () => {
          const hex = String(bind.get());
          swatch.style.background = hex;
          label.textContent = hex.toUpperCase();
        };
        btn.addEventListener('click', () => {
          const picker = colorPicker(String(bind.get()), (hex) => {
            bind.put(normalizeHex(hex) ?? hex);
            draw();
          });
          host.popover(btn, picker);
          picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
        });
        draw();
        return btn;
      }
    }
  };

  /** A select's options, under their group headings where they have them
   *  (consecutive options of one group share its heading) */
  const optionEls = (options: Choice[]): HTMLElement[] => {
    const out: HTMLElement[] = [];
    let group: HTMLOptGroupElement | null = null;
    for (const o of options) {
      const opt = el('option', { value: o.value }, o.label);
      if (!o.group) {
        group = null;
        out.push(opt);
        continue;
      }
      if (group?.label !== o.group) {
        group = el('optgroup', { label: o.group });
        out.push(group);
      }
      group.append(opt);
    }
    return out;
  };

  /**
   * Any number of rows of the same fields: a card per row (a title, its
   * remove button and its fields), or a line per row when compact; and an
   * add button under them.
   */
  const repeatField = (
    f: Extract<Field, { kind: 'repeat' }>,
    bind: Bind,
    hint: HTMLElement | null
  ): HTMLElement => {
    const list = el('div', { class: 'tp-repeat-list' });
    const all = () => (bind.get() as Values[]) ?? [];
    const draw = (focus?: number) => {
      const now = all();
      list.replaceChildren(...now.map((_, i) => item(i, now.length)));
      if (focus !== undefined)
        list.children[focus]
          ?.querySelector<HTMLElement>('input, select, textarea, button')
          ?.focus();
    };
    const item = (i: number, count: number): HTMLElement => {
      const sub = (x: Field): Bind => ({
        get: () => all()[i]?.[x.key],
        put: (v) =>
          bind.put(all().map((r, k) => (k === i ? { ...r, [x.key]: v } : r))),
      });
      const title = f.compact
        ? `${f.label} ${i + 1}`
        : `${f.item ?? f.label} ${i + 1}`;
      const remove = el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn tp-repeat-remove',
          title: `Remove ${title.toLowerCase()}`,
          'aria-label': `Remove ${title.toLowerCase()}`,
          disabled: count <= (f.min ?? 0),
        },
        icon('close', 14)
      );
      remove.addEventListener('click', () => {
        bind.put(all().filter((_, k) => k !== i));
        draw(Math.max(0, Math.min(i, all().length - 1)));
      });
      if (f.compact) {
        const line = el('div', {
          class: 'tp-repeat-row',
          role: 'group',
          'aria-label': title,
        });
        for (const x of f.fields) {
          const c = control(x, `tp-${spec.id}-${x.key}-${++uid}`, sub(x));
          c.setAttribute('aria-label', x.label);
          if (c instanceof HTMLInputElement && !c.placeholder)
            c.placeholder = x.label;
          line.append(c);
        }
        line.append(remove);
        return line;
      }
      return el(
        'section',
        { class: 'tp-repeat-item', 'aria-label': title },
        el(
          'div',
          { class: 'tp-repeat-head' },
          el('h4', { class: 'tp-repeat-title' }, title),
          remove
        ),
        ...f.fields.map((x) => fieldRow(x, sub(x), false))
      );
    };
    const add = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      f.add
    );
    add.addEventListener('click', () => {
      bind.put([...all(), rowDefaults(f)]);
      draw(all().length - 1);
    });
    draw();
    list.setAttribute('aria-label', f.label);
    return el('div', { class: 'tp-field tp-repeat' }, list, add, hint);
  };

  /** A list of files: add (or drop), remove, and put in order */
  const fileList = (
    f: Extract<Field, { kind: 'files' }>,
    id: string,
    bind: Bind
  ) => {
    const list = el('ul', { class: 'tp-files', id, 'aria-label': f.label });
    const input = el('input', {
      type: 'file',
      accept: f.accept,
      multiple: f.multiple,
      hidden: true,
    });
    const files = () => (bind.get() as (File | string)[]) ?? [];
    /** The open document goes in with these files but isn't one of the
     *  list's values (the shell gives it to the page first): shown as a
     *  fixed first row, so every file the tool uses is listed */
    const pinned =
      spec.input !== 'none' && !f.includeDoc && /pdf/i.test(f.accept);
    const role = (i: 0 | 1) => (f.roles ? `${f.roles[i]} \u00b7 ` : '');
    const docMeta = () => {
      const n = host.pageCount?.() ?? 0;
      return (
        role(0) +
        (n
          ? `Open document \u00b7 ${n} page${n === 1 ? '' : 's'}`
          : 'Open document')
      );
    };
    const docRow = () =>
      el(
        'li',
        { class: 'tp-file is-doc is-pinned' },
        el(
          'span',
          { class: 'tp-file-name', title: host.docName() },
          host.docName()
        ),
        el('small', { class: 'tp-file-meta' }, docMeta())
      );
    const update = (next: (File | string)[]) => {
      bind.put(next);
      draw();
    };
    const add = (picked: File[]) => {
      if (!picked.length) return;
      update(
        f.multiple
          ? [...files(), ...picked]
          : [...files().filter((x) => x === DOC), picked[0]]
      );
    };
    const size = (n: number) =>
      n < 1024 * 1024
        ? `${Math.max(1, Math.round(n / 1024))} KB`
        : `${(n / 1024 / 1024).toFixed(1)} MB`;
    const btn = (
      label: string,
      name: Parameters<typeof icon>[0],
      fn: () => void,
      disabled = false
    ) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn',
          title: label,
          'aria-label': label,
          disabled,
        },
        icon(name, 14)
      );
      b.addEventListener('click', fn);
      return b;
    };
    /** The button's words follow the list (a second pick replaces a
     *  single file) */
    const pickText = document.createTextNode('');
    const draw = () => {
      const all = files();
      pickText.data = f.multiple
        ? 'Add files'
        : all.some((x) => x !== DOC)
          ? 'Choose another file'
          : 'Choose a file';
      list.replaceChildren(
        ...(pinned ? [docRow()] : []),
        ...all.map((file, i) => {
          const isDoc = file === DOC;
          const name = isDoc ? host.docName() : (file as File).name;
          const move = (to: number) => {
            const next = [...all];
            next.splice(to, 0, ...next.splice(i, 1));
            update(next);
            list
              .querySelectorAll<HTMLElement>('.tp-file')
              [to]?.querySelector<HTMLElement>('.tp-file-btn:not(:disabled)')
              ?.focus();
          };
          return el(
            'li',
            { class: `tp-file${isDoc ? ' is-doc' : ''}` },
            el('span', { class: 'tp-file-name', title: name }, name),
            el(
              'small',
              { class: 'tp-file-meta' },
              isDoc ? docMeta() : role(1) + size((file as File).size)
            ),
            f.order && btn('Move up', 'chevronUp', () => move(i - 1), i === 0),
            f.order &&
              btn(
                'Move down',
                'chevronDown',
                () => move(i + 1),
                i === all.length - 1
              ),
            !isDoc &&
              btn('Remove', 'close', () =>
                update(all.filter((_, k) => k !== i))
              )
          );
        })
      );
    };
    input.addEventListener('change', () => {
      add([...(input.files ?? [])]);
      input.value = '';
    });
    const pick = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      pickText
    );
    pick.addEventListener('click', () => input.click());
    const box = el('div', { class: 'tp-files-box' }, list, pick, input);
    // Files dropped on the list are added
    box.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.add('is-over');
    });
    box.addEventListener('dragleave', () => box.classList.remove('is-over'));
    box.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.remove('is-over');
      add([...e.dataTransfer.files]);
    });
    draw();
    return box;
  };

  const groupEls: HTMLElement[] = [];
  const drawGroup = (g: Group) => {
    const box = el(
      'section',
      { class: 'tp-group' },
      g.title && el('h3', { class: 'tp-group-title' }, g.title),
      // (a field drawn as another's unit isn't drawn on its own)
      ...g.fields
        .filter((f) => !unitOwner.has(f.key))
        .map((f) => fieldRow(f, bindTop(f), true))
    );
    groupEls.push(box);
    return box;
  };

  /** A list of checkboxes, with a search box when it's long */
  const checklist = (
    f: Extract<Field, { kind: 'multi' }>,
    id: string,
    bind: Bind
  ): HTMLElement => {
    const chosen = () => new Set((bind.get() as string[]) ?? []);
    const summary = () => {
      const n = chosen().size;
      return n === 0 ? 'None chosen' : n === 1 ? '1 chosen' : `${n} chosen`;
    };
    const count = el('small', { class: 'tp-hint' }, summary());
    const list = el('div', { class: 'tp-multi-list', role: 'group' });
    const items = f.options.map((o) => {
      const box = el('input', { type: 'checkbox' });
      box.checked = chosen().has(o.value);
      box.addEventListener('change', () => {
        const next = chosen();
        if (box.checked) next.add(o.value);
        else next.delete(o.value);
        bind.put(f.options.map((x) => x.value).filter((v) => next.has(v)));
        count.textContent = summary();
      });
      const row = el(
        'label',
        { class: 'tp-multi-item' },
        box,
        el('span', {}, o.label)
      );
      list.append(row);
      return { o, row };
    });
    const wrap = el('div', { class: 'tp-multi', id });
    if (f.options.length > 8) {
      const search = el('input', {
        type: 'search',
        class: 'dlg-input tp-text tp-control',
        placeholder: 'Search',
        'aria-label': `Search ${f.label}`,
      });
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        for (const { o, row } of items)
          row.hidden = !!q && !o.label.toLowerCase().includes(q);
      });
      wrap.append(search);
    }
    wrap.append(list, count);
    return wrap;
  };

  const body = el('div', { class: 'tp-body' });
  // every panel: a page past the end is said here too, not only spec.blocked
  blockedEl = el('p', { class: 'tp-note tp-blocked', role: 'status' });
  blockedEl.hidden = true;
  body.append(blockedEl);
  for (const g of spec.groups.filter((x) => !x.more)) body.append(drawGroup(g));
  const more = spec.groups.filter((x) => x.more);
  if (more.length) {
    const inner = el('div', { class: 'tp-more-body' }, ...more.map(drawGroup));
    const toggle = el(
      'button',
      { type: 'button', class: 'tp-more', 'aria-expanded': 'false' },
      icon('chevronRight', 14),
      'More options'
    );
    inner.hidden = true;
    toggle.addEventListener('click', () => {
      inner.hidden = !inner.hidden;
      toggle.setAttribute('aria-expanded', String(!inner.hidden));
    });
    body.append(toggle, inner);
  }
  // Back to how the tool starts
  const reset = el(
    'button',
    { type: 'button', class: 'tp-reset' },
    'Reset to defaults'
  );
  // (a tool with nothing to set, only notes and files to add, has no
  // defaults to go back to: no lone link under its note)
  reset.hidden = !fieldsOf(spec).some(
    (f) => f.kind !== 'note' && f.kind !== 'files'
  );
  reset.addEventListener('click', () => {
    if (!host.embedded) localStorage.removeItem(storeKey(spec.id));
    pageStores.delete(host);
    const old = panel.el;
    toolPanel(
      spec,
      host,
      onRun,
      onExtra,
      host.embedded ? defaults(spec) : undefined,
      panel
    );
    old.replaceWith(panel.el);
  });
  // What the tool gives back (its info): under its options
  const infoBox = el('div', { class: 'tp-info', 'aria-live': 'polite' });
  infoBox.hidden = true;
  body.append(infoBox, reset);

  /** Text the tool gave back (OCR's recognised text): a read-only box,
   *  with Copy and Save as… working on what's already read */
  const infoAsText = (
    text: string,
    how: NonNullable<ToolSpec['infoText']>
  ): HTMLElement => {
    const area = el('textarea', {
      class: 'pref-select tp-control tp-textarea tp-info-text',
      readonly: true,
      rows: '8',
      'aria-label': how.title,
      spellcheck: 'false',
    });
    area.value = text;
    const copy = el(
      'button',
      { type: 'button', class: 'pill-btn tp-extra' },
      icon('copy', 14),
      'Copy'
    );
    let shown = 0;
    copy.addEventListener('click', () => {
      void navigator.clipboard.writeText(text).then(
        () => {
          copy.lastChild!.textContent = 'Copied';
          clearTimeout(shown);
          shown = window.setTimeout(
            () => (copy.lastChild!.textContent = 'Copy'),
            1500
          );
        },
        () => {
          // (refused: the text stays selected, to copy by hand)
          area.select();
        }
      );
    });
    const saveAs = el(
      'button',
      { type: 'button', class: 'pill-btn tp-extra' },
      icon('save', 14),
      'Save as…'
    );
    saveAs.addEventListener('click', () => {
      const base = host.docName().replace(/\.pdf$/i, '') || 'text';
      const url = URL.createObjectURL(new Blob([text], { type: how.type }));
      const a = el('a', { href: url, download: `${base}.${how.ext}` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
    return el(
      'div',
      { class: 'tp-info-body' },
      el('h3', { class: 'tp-group-title' }, how.title),
      area,
      el('div', { class: 'tp-extras tp-info-actions' }, copy, saveAs)
    );
  };

  const label = el(
    'span',
    { class: 'tp-run-label' },
    actionLabel(spec, values, ctx())
  );
  const extraBtns = (spec.extra ?? []).map((x, i) => {
    const b = el(
      'button',
      { type: 'button', class: 'pill-btn tp-extra' },
      x.label
    );
    b.addEventListener('click', () => onExtra?.(i, { ...values }));
    return b;
  });
  const bar = el('span', { class: 'tp-run-bar' });
  const run = el(
    'button',
    { type: 'button', class: 'accent-btn tp-run' },
    bar,
    label
  );
  run.addEventListener('click', () => {
    if (!run.classList.contains('is-busy')) onRun({ ...values });
  });
  // A run that seems stuck: said quietly, with Stop (never stopped for you)
  let stopSlow: (() => void) | null = null;
  const slowStop = el(
    'button',
    { type: 'button', class: 'pill-btn tp-slow-stop' },
    icon('stop', 14),
    'Stop'
  );
  slowStop.addEventListener('click', () => {
    const fn = stopSlow;
    slowNote.hidden = true;
    stopSlow = null;
    fn?.();
  });
  const slowNote = el(
    'div',
    { class: 'tp-slow', role: 'status' },
    el('span', { class: 'tp-slow-text' }, STALL_TEXT),
    slowStop
  );
  slowNote.hidden = true;
  const root = el(
    'div',
    { class: 'tp' },
    body,
    !host.embedded &&
      el(
        'div',
        { class: 'tp-foot' },
        slowNote,
        extraBtns.length
          ? el('div', { class: 'tp-extras' }, ...extraBtns)
          : null,
        run
      )
  );
  refresh();

  const methods: ToolPanel = {
    el: root,
    values: () => ({ ...values }),
    busy(text, percent) {
      // (BentoPDF's status lines end in three dots)
      text = text?.replace(/\.\.\.$/, '…');
      run.classList.add('is-busy');
      run.setAttribute('aria-busy', 'true');
      label.textContent = withPercent(text || spec.action.busy, percent);
      bar.style.width = percent === undefined ? '' : `${percent}%`;
      bar.classList.toggle('is-indeterminate', percent === undefined);
    },
    info(content) {
      const shown =
        content && spec.infoText
          ? infoAsText(content.textContent ?? '', spec.infoText)
          : content;
      infoBox.replaceChildren(...(shown ? [shown] : []));
      infoBox.hidden = !shown;
      if (shown) infoBox.scrollIntoView({ block: 'nearest' });
    },
    idle() {
      methods.slow(null);
      run.classList.remove('is-busy');
      run.removeAttribute('aria-busy');
      label.textContent = actionLabel(spec, values, ctx());
      bar.style.width = '';
      bar.classList.remove('is-indeterminate');
      for (const b of extraBtns) b.disabled = run.disabled;
    },
    slow(onStop) {
      stopSlow = onStop;
      slowNote.hidden = !onStop;
    },
    setValues(v) {
      // Drawn again from these values, in place
      const old = panel.el;
      const texts = liveTexts;
      toolPanel(spec, host, onRun, onExtra, { ...values, ...v }, panel);
      panel.live(texts);
      old.replaceWith(panel.el);
    },
    live(texts) {
      liveTexts = { ...liveTexts, ...texts };
      refresh();
    },
    update() {
      refresh();
    },
    pagesMoved(places) {
      if (!pages) return;
      const old = [...pages.store];
      pages.store.clear();
      for (const [page, v] of old) {
        const to = places[page - 1] ?? -1;
        if (to >= 0) pages.store.set(to + 1, v);
      }
      const now = places[pages.page - 1] ?? -1;
      // (the page shown is gone: what the panel shows is no page's)
      pages.page = now + 1;
    },
    showPage(page) {
      if (!per || !pages || page === pages.page) return;
      const old = pages.page;
      pages.page = page;
      if (!per.when(values)) return;
      // This page's settings (a page never given any: the defaults, as
      // BentoPDF's getDefaultConfig)
      if (old > 0) pages.store.set(old, pick(values));
      const next = pages.store.get(page) ?? pick(defaults(spec));
      panel.setValues(next);
    },
    pageSettings() {
      if (!per || !pages || !per.when(values)) return null;
      const all = new Map(pages.store);
      if (pages.page > 0) all.set(pages.page, pick(values));
      return all;
    },
  };
  // (a live preview starts from these)
  host.onChange?.({ ...values });
  const panel: ToolPanel = into ? Object.assign(into, methods) : methods;
  return panel;
}

/** Tags kept from what a tool shows: its structure, never its styles,
 *  scripts or links (it's drawn again in Paperwing's look) */
const INFO_TAGS = new Set([
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  'P',
  'DIV',
  'SPAN',
  'UL',
  'OL',
  'LI',
  'DL',
  'DT',
  'DD',
  'STRONG',
  'B',
  'EM',
  'I',
  'H2',
  'H3',
  'H4',
  'H5',
  'BR',
  'CODE',
  'PRE',
]);

/** What a tool showed, rebuilt from its HTML with only plain structure
 *  (null when it showed nothing) */
export function infoContent(
  html: string | null,
  opts: {
    /** The page's words in Paperwing's (each text, trimmed; '' drops it) */
    words?: (text: string) => string;
    /** Tables as one card per row, each cell under its heading: a wide
     *  table doesn't fit the panel */
    tableCards?: boolean;
    /** A label and its value side by side ("Total pages  3"): a block
     *  holding just two parts, the first a short label */
    rows?: boolean;
  } = {}
): HTMLElement | null {
  if (!html) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const say = (t: string) => {
    if (!opts.words) return t;
    const core = t.trim();
    if (!core) return t;
    return t.replace(core, opts.words(core));
  };
  const cards = (table: Element): Node => {
    const head = [...table.querySelectorAll('thead th, tr:first-child th')].map(
      (c) => say(c.textContent?.trim() ?? '')
    );
    const rows = [...table.querySelectorAll('tbody tr, tr')].filter(
      (r) => !r.querySelector('th')
    );
    const box = el('div', { class: 'tp-info-cards' });
    for (const r of rows) {
      const cells = [...r.querySelectorAll('td')].map((c) =>
        say(c.textContent?.trim() ?? '')
      );
      if (!cells.length) continue;
      box.append(
        el(
          'div',
          { class: 'tp-info-card' },
          el('strong', {}, `${head[0] ?? ''} ${cells[0]}`.trim()),
          ...cells
            .slice(1)
            .map((v, i) =>
              el(
                'div',
                { class: 'tp-info-row' },
                el('span', {}, head[i + 1] ?? ''),
                el('span', {}, v)
              )
            )
        )
      );
    }
    return box;
  };
  const copy = (from: Node): Node | null => {
    if (from.nodeType === Node.TEXT_NODE)
      return document.createTextNode(say(from.textContent ?? ''));
    if (!(from instanceof Element)) return null;
    if (opts.tableCards && from.tagName === 'TABLE') return cards(from);
    // (hidden parts of the page stay hidden; its controls aren't the
    // panel's: the panel has its own)
    if (
      from.classList.contains('hidden') ||
      from.matches('button, select, label[for], svg, i[data-lucide]')
    )
      return null;
    if (opts.rows && /^(DIV|LI)$/.test(from.tagName)) {
      const parts = [...from.children];
      const [label, value] = parts;
      // (a label for one of the page's controls, "Units: [list]": the
      // panel has its own)
      const control = 'select, input, button, textarea';
      if (
        parts.length === 2 &&
        (value.matches(control) || value.querySelector(control))
      )
        return null;
      const text = (e: Element) => e.textContent?.trim() ?? '';
      // (not a section: a heading over a list or other blocks)
      if (
        parts.length === 2 &&
        !label.children.length &&
        !/^H[1-6]$/.test(label.tagName) &&
        !value.matches('ul, ol, table') &&
        !value.querySelector('li, table, div, p') &&
        text(label).length <= 40 &&
        text(value)
      )
        return el(
          'div',
          { class: 'tp-info-row' },
          el('span', {}, say(text(label))),
          // (a web address breaks after its slashes, not at its hyphens)
          el(
            'span',
            {},
            say(text(value)).replace(/(:\/\/[^\s)]*)/g, (url) =>
              url.replace(/\//g, '/\u200b').replace(/-/g, '\u2011')
            )
          )
        );
    }
    const kids: Node[] = [];
    for (const child of from.childNodes) {
      const c = copy(child);
      if (!c) continue;
      // Badges side by side ("Full Coverage" "Trusted") with nothing
      // between them on the page: a separator, so they don't run together
      const prev = child.previousSibling;
      if (
        child instanceof Element &&
        child.tagName === 'SPAN' &&
        prev instanceof Element &&
        prev.tagName === 'SPAN' &&
        prev.textContent?.trim() &&
        child.textContent?.trim()
      )
        kids.push(document.createTextNode(' · '));
      kids.push(c);
    }
    if (!INFO_TAGS.has(from.tagName)) {
      const frag = document.createDocumentFragment();
      frag.append(...kids);
      return frag;
    }
    const out = document.createElement(from.tagName.toLowerCase());
    out.append(...kids);
    // BentoPDF's headings are in Title Case: Paperwing's, sentence case
    // ("No Signatures Found" -> "No signatures found"; PDF, XMP stay)
    if (/^H[2-5]$/.test(from.tagName))
      out.textContent = (out.textContent ?? '').replace(
        /(?<=\s)([A-Z])([a-z]+)/g,
        (_, a: string, b: string) => a.toLowerCase() + b
      );
    return out;
  };
  const root = el('div', { class: 'tp-info-body' });
  for (const n of [...doc.body.childNodes]) {
    const c = copy(n);
    if (c) root.append(c);
  }
  return root.textContent?.trim() ? root : null;
}
