/**
 * Draws a native tool's panel from its spec (spec.ts), with Paperwing's own
 * controls only: the app's dropdowns, checkboxes, segmented buttons, sliders
 * and colour picker. Every tool's panel comes from here, so they can't drift
 * apart. The panel only gathers values: what pressing its button does is the
 * caller's (app.ts runs the engine and handles the result).
 */
import './panel.css';
import { colorPicker, normalizeHex } from '../color-picker';
import { icon } from '../icons';
import {
  actionLabel,
  defaults,
  fieldsOf,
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
}

/** The open document's place in a file list (see 'files', includeDoc) */
export const DOC = '__doc__';

export interface ToolPanel {
  el: HTMLElement;
  values(): Values;
  /** The button shows the work going on ("Adding page numbers… 40%") */
  busy(text: string, percent?: number): void;
  idle(): void;
  /** Shows what the tool gave back (result 'info'), or clears it */
  info(content: HTMLElement | null): void;
  /** Sets values from outside (what the document says: fromPage) */
  setValues(v: Values): void;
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

/** Options are remembered per tool, as Acrobat does */
const storeKey = (id: string) => `paperwing:tool-options:${id}`;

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

let uid = 0;

export function toolPanel(
  spec: ToolSpec,
  host: PanelHost,
  onRun: (values: Values) => void,
  /** The extra buttons (spec.extra), by index */
  onExtra?: (index: number, values: Values) => void,
  /** Values to start from instead of the remembered ones */
  initial?: Values
): ToolPanel {
  const values = initial ? { ...initial } : remembered(spec);
  const rows = new Map<string, { field: Field; row: HTMLElement }>();
  for (const f of fieldsOf(spec))
    if (f.kind === 'files' && f.includeDoc && !initial) values[f.key] = [DOC];
  // (files aren't remembered: they're picked each time)
  const save = () =>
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
    values[key] = value;
    save();
    refresh();
    host.onChange?.({ ...values });
  };
  // Fields that depend on others show and hide as those change
  const refresh = () => {
    for (const { field, row } of rows.values())
      row.hidden = !!field.when && !field.when(values);
    // The button works once every file list has what it needs
    if (run) {
      const short = fieldsOf(spec).find(
        (f) =>
          f.kind === 'files' &&
          (!f.when || f.when(values)) &&
          ((values[f.key] as unknown[]) ?? []).length < (f.min ?? 1)
      );
      const empty = fieldsOf(spec).find(
        (f) =>
          f.required &&
          (!f.when || f.when(values)) &&
          (Array.isArray(values[f.key])
            ? !(values[f.key] as unknown[]).length
            : !String(values[f.key] ?? '').trim())
      );
      run.disabled = !!short || !!empty;
      run.title = short
        ? `Add ${short.kind === 'files' && (short.min ?? 1) > 1 ? `at least ${short.min} files` : 'a file'} first`
        : empty
          ? `Fill in ${empty.label} first`
          : '';
      for (const b of extraBtns) b.disabled = run.disabled;
      if (!run.classList.contains('is-busy'))
        label.textContent = actionLabel(spec, values);
    }
    for (const g of groupEls)
      g.hidden = ![...g.querySelectorAll<HTMLElement>('.tp-field')].some(
        (r) => !r.hidden
      );
  };

  const field = (f: Field): HTMLElement => {
    const id = `tp-${spec.id}-${f.key}-${++uid}`;
    const hint = f.hint ? el('small', { class: 'tp-hint' }, f.hint) : null;
    let row: HTMLElement;
    if (f.kind === 'note') {
      row = el('p', { class: 'tp-field tp-note' }, f.label);
      rows.set(f.key, { field: f, row });
      return row;
    }
    if (f.kind === 'checkbox') {
      const box = el('input', { type: 'checkbox', id });
      box.checked = !!values[f.key];
      box.addEventListener('change', () => set(f.key, box.checked));
      row = el(
        'label',
        { class: 'tp-field tp-check', for: id },
        box,
        el('span', {}, el('span', { class: 'tp-label' }, f.label), hint)
      );
    } else {
      row = el(
        'div',
        { class: 'tp-field' },
        el('label', { class: 'tp-label', for: id }, f.label),
        control(f, id),
        hint
      );
    }
    rows.set(f.key, { field: f, row });
    return row;
  };

  const control = (f: Field, id: string): HTMLElement => {
    switch (f.kind) {
      case 'select': {
        const s = el('select', { class: 'pref-select tp-control', id });
        for (const o of f.options)
          s.append(el('option', { value: o.value }, o.label));
        s.value = String(values[f.key]);
        s.addEventListener('change', () => set(f.key, s.value));
        return s;
      }
      case 'segmented': {
        const seg = el('div', {
          class: 'tp-seg',
          role: 'radiogroup',
          id,
          'aria-label': f.label,
        });
        const draw = () => {
          for (const b of seg.children) {
            const on = (b as HTMLElement).dataset.value === values[f.key];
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
            set(f.key, o.value);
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
          const i = f.options.findIndex((o) => o.value === values[f.key]);
          const next =
            f.options[(i + step + f.options.length) % f.options.length];
          set(f.key, next.value);
          draw();
          (seg.children[f.options.indexOf(next)] as HTMLElement).focus();
        });
        draw();
        return seg;
      }
      case 'number': {
        const input = el('input', {
          class: 'pref-select tp-control tp-number',
          type: 'number',
          id,
          min: f.min === undefined ? undefined : String(f.min),
          max: f.max === undefined ? undefined : String(f.max),
          step: f.step === undefined ? undefined : String(f.step),
        });
        input.value = String(values[f.key]);
        input.addEventListener('change', () => {
          let n = Number(input.value);
          if (!Number.isFinite(n)) n = f.default;
          if (f.min !== undefined) n = Math.max(f.min, n);
          if (f.max !== undefined) n = Math.min(f.max, n);
          input.value = String(n);
          set(f.key, n);
        });
        return f.unit
          ? el(
              'span',
              { class: 'tp-unit-row' },
              input,
              el('span', { class: 'tp-unit' }, f.unit)
            )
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
        input.value = String(values[f.key]);
        const out = el('output', { class: 'tp-range-value', for: id });
        const show = () => (out.textContent = `${input.value}${f.unit ?? ''}`);
        input.addEventListener('input', () => {
          show();
          set(f.key, Number(input.value));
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
          placeholder: f.kind === 'pages' ? 'All pages' : f.placeholder,
          spellcheck: f.kind === 'text' ? undefined : 'false',
          autocomplete: 'off',
        });
        input.value = String(values[f.key] ?? '');
        input.addEventListener('input', () => set(f.key, input.value));
        return input;
      }
      case 'textarea': {
        const area = el('textarea', {
          class: 'pref-select tp-control tp-textarea',
          id,
          placeholder: f.placeholder,
          rows: '4',
        });
        area.value = String(values[f.key] ?? '');
        area.addEventListener('input', () => set(f.key, area.value));
        return area;
      }
      case 'multi':
        return checklist(f, id);
      case 'files':
        return fileList(f, id);
      case 'note':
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
          const hex = String(values[f.key]);
          swatch.style.background = hex;
          label.textContent = hex.toUpperCase();
        };
        btn.addEventListener('click', () => {
          const picker = colorPicker(String(values[f.key]), (hex) => {
            set(f.key, normalizeHex(hex) ?? hex);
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

  /** A list of files: add (or drop), remove, and put in order */
  const fileList = (f: Extract<Field, { kind: 'files' }>, id: string) => {
    const list = el('ul', { class: 'tp-files', id, 'aria-label': f.label });
    const input = el('input', {
      type: 'file',
      accept: f.accept,
      multiple: f.multiple,
      hidden: true,
    });
    const files = () => (values[f.key] as (File | string)[]) ?? [];
    const update = (next: (File | string)[]) => {
      set(f.key, next);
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
    const draw = () => {
      const all = files();
      list.replaceChildren(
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
              isDoc ? 'Open document' : size((file as File).size)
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
      f.multiple
        ? 'Add files'
        : files().some((x) => x !== DOC)
          ? 'Choose another file'
          : 'Choose a file'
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
      ...g.fields.map(field)
    );
    groupEls.push(box);
    return box;
  };

  /** A list of checkboxes, with a search box when it's long */
  const checklist = (
    f: Extract<Field, { kind: 'multi' }>,
    id: string
  ): HTMLElement => {
    const chosen = () => new Set((values[f.key] as string[]) ?? []);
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
        set(
          f.key,
          f.options.map((x) => x.value).filter((v) => next.has(v))
        );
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
  reset.addEventListener('click', () => {
    localStorage.removeItem(storeKey(spec.id));
    const fresh = toolPanel(spec, host, onRun, onExtra);
    panel.el.replaceWith(fresh.el);
    Object.assign(panel, fresh);
  });
  // What the tool gives back (result 'info'): under its options
  const infoBox = el('div', { class: 'tp-info', 'aria-live': 'polite' });
  infoBox.hidden = true;
  body.append(infoBox, reset);

  const label = el(
    'span',
    { class: 'tp-run-label' },
    actionLabel(spec, values)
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
  const root = el(
    'div',
    { class: 'tp' },
    body,
    el(
      'div',
      { class: 'tp-foot' },
      extraBtns.length ? el('div', { class: 'tp-extras' }, ...extraBtns) : null,
      run
    )
  );
  refresh();

  const panel: ToolPanel = {
    el: root,
    values: () => ({ ...values }),
    busy(text, percent) {
      run.classList.add('is-busy');
      run.setAttribute('aria-busy', 'true');
      label.textContent =
        percent === undefined || !Number.isFinite(percent)
          ? text || spec.action.busy
          : `${text || spec.action.busy} ${Math.round(percent)}%`;
      bar.style.width = percent === undefined ? '' : `${percent}%`;
      bar.classList.toggle('is-indeterminate', percent === undefined);
    },
    info(content) {
      infoBox.replaceChildren(...(content ? [content] : []));
      infoBox.hidden = !content;
      if (content) infoBox.scrollIntoView({ block: 'nearest' });
    },
    idle() {
      run.classList.remove('is-busy');
      run.removeAttribute('aria-busy');
      label.textContent = actionLabel(spec, values);
      bar.style.width = '';
      bar.classList.remove('is-indeterminate');
      for (const b of extraBtns) b.disabled = run.disabled;
    },
    setValues(v) {
      // Drawn again from these values, in place
      const fresh = toolPanel(spec, host, onRun, onExtra, { ...values, ...v });
      panel.el.replaceWith(fresh.el);
      Object.assign(panel, fresh);
    },
  };
  // (a live preview starts from these)
  host.onChange?.({ ...values });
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
export function infoContent(html: string | null): HTMLElement | null {
  if (!html) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const copy = (from: Node): Node | null => {
    if (from.nodeType === Node.TEXT_NODE)
      return document.createTextNode(from.textContent ?? '');
    if (!(from instanceof Element)) return null;
    // (hidden parts of the page stay hidden; buttons aren't the panel's)
    if (
      from.classList.contains('hidden') ||
      from.matches('button, svg, i[data-lucide]')
    )
      return null;
    const kids = [...from.childNodes].map(copy).filter((n): n is Node => !!n);
    if (!INFO_TAGS.has(from.tagName)) {
      const frag = document.createDocumentFragment();
      frag.append(...kids);
      return frag;
    }
    const out = document.createElement(from.tagName.toLowerCase());
    out.append(...kids);
    return out;
  };
  const root = el('div', { class: 'tp-info-body' });
  for (const n of [...doc.body.childNodes]) {
    const c = copy(n);
    if (c) root.append(c);
  }
  return root.textContent?.trim() ? root : null;
}
