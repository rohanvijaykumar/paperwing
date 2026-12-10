/**
 * Prepare a form, beside the document: the Form fields panel. The fields
 * on the form, listed (choosing one selects it on the page), and the
 * selected field's properties: everything BentoPDF's properties panel had,
 * in Paperwing's controls (PLACEMENT.md, Prepare a form, Right panel).
 *
 * The panel is drawn once and kept: typing in it never redraws it (only
 * choosing another field does), so the focus stays where it is.
 */
import { colorPicker, normalizeHex } from '../../color-picker';
import { icon } from '../../icons';
import { pickFieldsDialog } from '../../form-dialogs';
import {
  BARCODE_FORMATS,
  BARCODE_HINTS,
  BARCODE_SAMPLES,
  DATE_FORMATS,
  TYPES,
  takesLook,
  takesRequired,
  takesScripts,
  type PrepField,
} from './form-creator-model';
import {
  CURRENCIES,
  FORMAT_KINDS,
  SEPARATORS,
  SIMPLE_OPS,
  SPECIALS,
  SYMBOL_PLACES,
  TIME_FORMATS,
  defaultFormat,
  formatExample,
  sfnToJs,
  type FieldCalculate,
  type FieldFormat,
  type FieldValidate,
  type FormatKind,
  type SepStyle,
  type SimpleOp,
  type Special,
  type SymbolPlace,
} from './form-creator-scripts';
import type { TabOrder } from './form-creator-build';
import { keptList } from './form-creator-actions';

/** The tab orders a form's pages can have (Acrobat's Fields panel ▸
 *  Order) */
export const TAB_ORDERS: { value: TabOrder; label: string }[] = [
  { value: '', label: 'Unspecified' },
  { value: 'R', label: 'By row' },
  { value: 'C', label: 'By column' },
  { value: 'S', label: 'By structure' },
  { value: 'W', label: 'Manually' },
];

type PropTab = 'general' | 'format' | 'validate' | 'calculate';
/** The properties tab last shown (kept for the next field, as Acrobat's
 *  Properties dialog keeps it) */
let lastTab: PropTab = 'general';

export interface PropsControl {
  fields(): PrepField[];
  selected(): PrepField | null;
  /** A field chosen in the list */
  choose(id: string): void;
  /** A property changed (`redraw`: the list shows it too: its name) */
  changed(f: PrepField, redraw?: boolean): void;
  remove(f: PrepField): void;
  /** What's wrong with this name for this field (null: nothing) */
  nameError(f: PrepField, name: string): string | null;
  /** Radio groups this radio could join */
  radioGroups(f: PrepField): string[];
  popover(anchor: HTMLElement, content: HTMLElement): void;
  /** The fields in tab order, page by page */
  ordered(): PrepField[];
  /** The pages' tab order (null: they differ) */
  tabOrder(): TabOrder | null;
  setTabOrder(order: TabOrder): void;
  /** Tab numbers shown on the fields */
  tabNumbers(): boolean;
  setTabNumbers(on: boolean): void;
  /** Moves a field before or after the one beside it on its page (the
   *  tab order becomes manual) */
  move(f: PrepField, dir: -1 | 1): void;
  /** A field was renamed (what refers to it by name follows) */
  renamed(from: string, to: string): void;
  /** The other fields' names, for a calculation */
  fieldNames(f: PrepField): string[];
  /** Opens Set field calculation order */
  calcOrder(): void;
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

let uid = 0;
const nextId = () => `ffp-${++uid}`;

export class PropsPanel {
  readonly el: HTMLElement;
  private count = el('p', { class: 'ffp-count', 'aria-live': 'polite' });
  private list = el('ul', { class: 'ffp-list', 'aria-label': 'Fields' });
  private props = el('div', { class: 'ffp-props' });
  private shownId: string | null | undefined = undefined;
  private order = el('select', {
    class: 'pref-select tp-control ffp-order',
    id: 'ffp-tab-order',
  });
  private numbers = el('input', { type: 'checkbox', id: 'ffp-tab-numbers' });
  private up = el(
    'button',
    {
      type: 'button',
      class: 'tb-btn ffp-move',
      title: 'Move up in the tab order (Alt+↑)',
      'aria-label': 'Move up in the tab order',
    },
    icon('chevronUp', 16)
  );
  private down = el(
    'button',
    {
      type: 'button',
      class: 'tb-btn ffp-move',
      title: 'Move down in the tab order (Alt+↓)',
      'aria-label': 'Move down in the tab order',
    },
    icon('chevronDown', 16)
  );

  constructor(private ctl: PropsControl) {
    for (const o of TAB_ORDERS)
      this.order.append(el('option', { value: o.value }, o.label));
    this.order.append(
      el('option', { value: 'mixed', disabled: true }, 'Differs by page')
    );
    this.order.addEventListener('change', () => {
      if (this.order.value === 'mixed') return;
      this.ctl.setTabOrder(this.order.value as TabOrder);
    });
    this.numbers.addEventListener('change', () =>
      this.ctl.setTabNumbers(this.numbers.checked)
    );
    const move = (dir: -1 | 1) => {
      const f = this.ctl.selected();
      if (f) this.ctl.move(f, dir);
    };
    this.up.addEventListener('click', () => move(-1));
    this.down.addEventListener('click', () => move(1));
    // Alt+↑ and Alt+↓ on a field in the list move it, as bookmarks move
    this.list.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      e.stopPropagation();
      move(e.key === 'ArrowUp' ? -1 : 1);
    });
    const head = el(
      'div',
      { class: 'ffp-order-row' },
      el('label', { class: 'tp-label', for: 'ffp-tab-order' }, 'Tab order'),
      this.order,
      this.up,
      this.down
    );
    const numbersRow = el(
      'label',
      { class: 'tp-field tp-check ffp-numbers', for: 'ffp-tab-numbers' },
      this.numbers,
      el('span', {}, el('span', { class: 'tp-label' }, 'Show tab numbers'))
    );
    this.el = el(
      'div',
      { class: 'ffp' },
      this.count,
      head,
      numbersRow,
      this.list,
      this.props
    );
  }

  /** Draws the list again, and the properties if another field is chosen */
  update(): void {
    this.drawList();
    const f = this.ctl.selected();
    if ((f?.id ?? null) !== this.shownId) this.drawProps();
  }

  /** The properties drawn again (the field changed from elsewhere) */
  redrawProps(): void {
    this.drawProps();
  }

  private drawList() {
    const fields = this.ctl.fields();
    const sel = this.ctl.selected();
    const focused =
      document.activeElement instanceof HTMLElement &&
      this.list.contains(document.activeElement);
    this.count.textContent = fields.length
      ? `${fields.length} field${fields.length === 1 ? '' : 's'}`
      : 'No fields yet';
    this.list.hidden = !fields.length;
    // In tab order (as Acrobat's Fields panel lists them)
    const order = this.ctl.ordered();
    const tabOrder = this.ctl.tabOrder();
    if (document.activeElement !== this.order)
      this.order.value = tabOrder === null ? 'mixed' : tabOrder;
    this.numbers.checked = this.ctl.tabNumbers();
    const at = sel ? order.indexOf(sel) : -1;
    const samePage = (i: number) =>
      i >= 0 && i < order.length && order[i].pageIndex === sel?.pageIndex;
    this.up.disabled = !samePage(at - 1);
    this.down.disabled = !samePage(at + 1);
    this.list.replaceChildren(
      ...order.map((f) => {
        const on = f.id === sel?.id;
        const b = el(
          'button',
          {
            type: 'button',
            class: `ffp-row${on ? ' is-on' : ''}`,
            'aria-current': on ? 'true' : undefined,
            title: `${f.name} (${TYPES[f.type].label})`,
          },
          icon(TYPES[f.type].icon, 16),
          el('span', { class: 'ffp-row-name' }, f.name),
          el('small', { class: 'ffp-row-page' }, `p. ${f.pageIndex + 1}`)
        );
        b.dataset.id = f.id;
        b.addEventListener('click', () => this.ctl.choose(f.id));
        return el('li', {}, b);
      })
    );
    if (focused)
      this.list
        .querySelector<HTMLElement>('.ffp-row.is-on')
        ?.focus({ preventScroll: true });
    // The chosen row in view, within the list only (the panel itself
    // stays where it is, under the box being typed in)
    const row = this.list.querySelector<HTMLElement>('.ffp-row.is-on');
    if (row) {
      const top = row.offsetTop - this.list.offsetTop;
      if (top < this.list.scrollTop) this.list.scrollTop = top;
      else if (
        top + row.offsetHeight >
        this.list.scrollTop + this.list.clientHeight
      )
        this.list.scrollTop = top + row.offsetHeight - this.list.clientHeight;
    }
  }

  // ---- controls, as in tool panels (panel.ts) ----

  private row(label: string, control: HTMLElement, hint?: string) {
    const id = control.id || nextId();
    control.id = id;
    return el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: id }, label),
      control,
      hint ? el('small', { class: 'tp-hint' }, hint) : null
    );
  }

  private text(
    value: string,
    onInput: (v: string) => void,
    placeholder?: string
  ) {
    const input = el('input', {
      class: 'pref-select tp-control tp-text',
      type: 'text',
      spellcheck: 'false',
      autocomplete: 'off',
      placeholder,
    });
    input.value = value;
    input.addEventListener('input', () => onInput(input.value));
    return input;
  }

  private number(
    value: number,
    min: number,
    max: number | undefined,
    onInput: (n: number) => void
  ) {
    const input = el('input', {
      class: 'pref-select tp-control tp-number',
      type: 'number',
      min: String(min),
      max: max === undefined ? undefined : String(max),
      step: '1',
    });
    input.value = String(value);
    input.addEventListener('input', () => {
      const n = parseInt(input.value, 10);
      onInput(Number.isNaN(n) ? NaN : n);
    });
    return input;
  }

  private select(
    options: { value: string; label: string }[],
    value: string,
    onChange: (v: string) => void
  ) {
    const s = el('select', { class: 'pref-select tp-control' });
    for (const o of options)
      s.append(el('option', { value: o.value }, o.label));
    s.value = value;
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  private check(label: string, value: boolean, onChange: (v: boolean) => void) {
    const id = nextId();
    const box = el('input', { type: 'checkbox', id });
    box.checked = value;
    box.addEventListener('change', () => onChange(box.checked));
    const row = el(
      'label',
      { class: 'tp-field tp-check', for: id },
      box,
      el('span', {}, el('span', { class: 'tp-label' }, label))
    );
    return { row, box };
  }

  private seg(
    label: string,
    options: { value: string; label: string }[],
    value: string,
    onChange: (v: string) => void
  ) {
    let current = value;
    const seg = el('div', {
      class: 'tp-seg',
      role: 'radiogroup',
      'aria-label': label,
    });
    const draw = () => {
      for (const b of seg.children) {
        const on = (b as HTMLElement).dataset.value === current;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
        (b as HTMLElement).tabIndex = on ? 0 : -1;
      }
    };
    const set = (v: string) => {
      current = v;
      draw();
      onChange(v);
    };
    for (const o of options) {
      const b = el(
        'button',
        { type: 'button', role: 'radio', class: 'tp-seg-btn' },
        o.label
      );
      b.dataset.value = o.value;
      b.addEventListener('click', () => set(o.value));
      seg.append(b);
    }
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
      set(next.value);
      (seg.children[options.indexOf(next)] as HTMLElement).focus();
    });
    draw();
    return el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, label),
      seg
    );
  }

  private color(value: string, onChange: (hex: string) => void) {
    let current = value;
    const swatch = el('span', { class: 'tp-swatch' });
    const hex = el('span', { class: 'tp-color-hex' });
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'pref-select tp-control tp-color',
        'aria-haspopup': 'dialog',
      },
      swatch,
      hex
    );
    const draw = () => {
      swatch.style.background = current;
      hex.textContent = current.toUpperCase();
    };
    btn.addEventListener('click', () => {
      const picker = colorPicker(current, (h) => {
        current = normalizeHex(h) ?? h;
        draw();
        onChange(current);
      });
      this.ctl.popover(btn, picker);
      picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
    });
    draw();
    return btn;
  }

  // ---- the selected field's properties ----

  private drawProps() {
    const f = this.ctl.selected();
    this.shownId = f?.id ?? null;
    if (!f) {
      this.props.replaceChildren(
        el('p', { class: 'ffp-empty' }, 'Select a field to edit it.')
      );
      return;
    }
    const changed = (redraw = false) => this.ctl.changed(f, redraw);
    const parts: (HTMLElement | null)[] = [];

    // Name (a radio's is its group's), and its inline error
    const error = el('small', { class: 'ffp-error', role: 'alert' });
    error.hidden = true;
    const name = this.text(f.name, (v) => {
      const problem = this.ctl.nameError(f, v.trim());
      error.textContent = problem ?? '';
      error.hidden = !problem;
      name.classList.toggle('is-invalid', !!problem);
      name.setAttribute('aria-invalid', String(!!problem));
      if (problem) return;
      const before = f.name;
      f.name = v.trim();
      if (before !== f.name) this.ctl.renamed(before, f.name);
      changed(true);
    });
    // (a name that can't be used goes back to the last good one)
    name.addEventListener('change', () => {
      if (!this.ctl.nameError(f, name.value.trim())) return;
      name.value = f.name;
      error.hidden = true;
      name.classList.remove('is-invalid');
      name.setAttribute('aria-invalid', 'false');
    });
    const nameRow = this.row(f.type === 'radio' ? 'Group name' : 'Name', name);
    nameRow.append(error);
    parts.push(nameRow);

    if (f.type === 'radio') {
      const groups = this.ctl.radioGroups(f);
      if (groups.length) {
        const join = this.select(
          [
            { value: '', label: 'Choose a group…' },
            ...groups.map((g) => ({ value: g, label: g })),
          ],
          '',
          (v) => {
            if (!v) return;
            f.name = v;
            name.value = v;
            error.hidden = true;
            name.classList.remove('is-invalid');
            changed(true);
            join.value = '';
          }
        );
        parts.push(this.row('Join group', join));
      }
    }

    parts.push(...this.typeRows(f, changed));

    // Common rows, for the types they work on
    if (takesLook(f.type))
      parts.push(
        this.row(
          'Tooltip',
          this.text(
            f.tooltip,
            (v) => {
              f.tooltip = v;
              changed();
            },
            'Read out by screen readers'
          )
        )
      );
    if (takesRequired(f.type)) {
      parts.push(
        this.check('Required', f.required, (v) => {
          f.required = v;
          changed();
        }).row,
        this.check('Read only', f.readOnly, (v) => {
          f.readOnly = v;
          changed();
        }).row
      );
    }
    if (takesLook(f.type)) {
      parts.push(
        el('hr', { class: 'ffp-rule' }),
        this.row(
          'Border colour',
          this.color(f.borderColor || '#000000', (hex) => {
            f.borderColor = hex;
            changed();
          })
        ),
        this.check('Hide border', !!f.hideBorder, (v) => {
          f.hideBorder = v;
          changed();
        }).row,
        this.check('Transparent background', !!f.transparentBackground, (v) => {
          f.transparentBackground = v;
          changed();
        }).row
      );
    }
    // Actions from the document there are no settings for: listed, and
    // written back as they are
    const kept = keptList(f);
    if (kept.length)
      parts.push(
        el('hr', { class: 'ffp-rule' }),
        el(
          'div',
          { class: 'ffp-kept', role: 'group', 'aria-label': 'Other actions' },
          el('div', { class: 'ffp-kept-title' }, 'Other actions'),
          el('ul', {}, ...kept.map((k) => el('li', {}, k))),
          el(
            'p',
            { class: 'tp-hint' },
            "Kept as they are. Paperwing can't edit these actions."
          )
        )
      );
    const del = el(
      'button',
      { type: 'button', class: 'pill-btn ffp-delete', title: 'Delete' },
      icon('trash', 16),
      'Delete field'
    );
    del.addEventListener('click', () => this.ctl.remove(f));
    parts.push(el('div', { class: 'ffp-actions' }, del));

    const general = parts.filter((p): p is HTMLElement => !!p);
    if (!takesScripts(f.type)) {
      this.props.replaceChildren(...general);
      return;
    }
    // Text fields, dates and dropdowns: Acrobat's tabs for the rest
    const pages: Record<PropTab, HTMLElement> = {
      general: el('div', { class: 'ffp-page' }, ...general),
      format: el('div', { class: 'ffp-page' }, ...this.formatRows(f, changed)),
      validate: el(
        'div',
        { class: 'ffp-page' },
        ...this.validateRows(f, changed)
      ),
      calculate: el(
        'div',
        { class: 'ffp-page' },
        ...this.calculateRows(f, changed)
      ),
    };
    const show = (t: PropTab) => {
      lastTab = t;
      for (const [k, page] of Object.entries(pages)) page.hidden = k !== t;
    };
    const tabs = this.seg(
      'Properties',
      [
        { value: 'general', label: 'General' },
        { value: 'format', label: 'Format' },
        { value: 'validate', label: 'Validate' },
        { value: 'calculate', label: 'Calculate' },
      ],
      lastTab,
      (v) => show(v as PropTab)
    );
    tabs.classList.add('ffp-tabs');
    show(lastTab);
    this.props.replaceChildren(
      tabs,
      pages.general,
      pages.format,
      pages.validate,
      pages.calculate
    );
  }

  /** A choice of a few, as radio buttons (Validate's and Calculate's) */
  private radios<T extends string>(
    label: string,
    options: { value: T; label: string; extra?: HTMLElement }[],
    value: T,
    onChange: (v: T) => void
  ): HTMLElement {
    const name = nextId();
    const group = el('div', {
      class: 'ffp-radios',
      role: 'radiogroup',
      'aria-label': label,
    });
    for (const o of options) {
      const id = nextId();
      const input = el('input', { type: 'radio', name, id, value: o.value });
      input.checked = o.value === value;
      input.addEventListener('change', () => {
        if (input.checked) onChange(o.value);
      });
      group.append(
        el(
          'div',
          { class: 'ffp-radio' },
          el(
            'label',
            { class: 'tp-check', for: id },
            input,
            el('span', {}, o.label)
          ),
          o.extra ?? null
        )
      );
    }
    return group;
  }

  private code(value: string, onInput: (v: string) => void, label: string) {
    const area = el('textarea', {
      class: 'pref-select tp-control tp-textarea ffp-code',
      rows: '4',
      spellcheck: 'false',
      'aria-label': label,
    });
    area.value = value;
    area.addEventListener('input', () => onInput(area.value));
    return area;
  }

  // ---- Format ----

  private formatRows(
    f: PrepField,
    changed: (redraw?: boolean) => void
  ): HTMLElement[] {
    if (f.type === 'date') return this.dateRows(f, changed);
    const options = el('div', { class: 'ffp-sub' });
    const example = el('span', { class: 'ffp-example-value' });
    const exampleRow = el(
      'p',
      { class: 'ffp-example' },
      el('span', { class: 'tp-label' }, 'Example: '),
      example
    );
    const current = (): FieldFormat => f.format ?? { kind: 'none' };
    const showExample = () => {
      const ex = formatExample(current());
      exampleRow.hidden = !ex || !ex.text;
      example.textContent = ex?.text ?? '';
      example.classList.toggle('is-red', !!ex?.red);
    };
    const update = () => {
      showExample();
      changed();
    };
    const draw = () => {
      options.replaceChildren(...this.formatOptions(f, current(), update));
      showExample();
    };
    const category = this.select(
      FORMAT_KINDS.map((k) => ({ value: k.value, label: k.label })),
      current().kind,
      (v) => {
        f.format = v === 'none' ? undefined : defaultFormat(v as FormatKind);
        draw();
        changed();
      }
    );
    draw();
    return [
      this.row(
        'Format category',
        category,
        'How the value shows, and what can be typed.'
      ),
      options,
      exampleRow,
    ];
  }

  private formatOptions(
    f: PrepField,
    fmt: FieldFormat,
    update: () => void
  ): HTMLElement[] {
    const decimals = (value: number, set: (n: number) => void) =>
      this.row(
        'Decimal places',
        this.select(
          Array.from({ length: 11 }, (_, i) => ({
            value: String(i),
            label: String(i),
          })),
          String(Math.min(10, value)),
          (v) => {
            set(Number(v));
            update();
          }
        )
      );
    const separator = (value: SepStyle, set: (s: SepStyle) => void) =>
      this.row(
        'Separator style',
        this.select(
          SEPARATORS.map((s) => ({ value: String(s.value), label: s.label })),
          String(value),
          (v) => {
            set(Number(v) as SepStyle);
            update();
          }
        )
      );
    switch (fmt.kind) {
      case 'number': {
        const currencies = [...CURRENCIES];
        if (!currencies.some((c) => c.value === fmt.currency))
          currencies.push({ value: fmt.currency, label: fmt.currency });
        const place = this.select(SYMBOL_PLACES, fmt.place, (v) => {
          fmt.place = v as SymbolPlace;
          update();
        });
        place.disabled = !fmt.currency;
        const parens = this.check(
          'Show parentheses',
          fmt.neg === 2 || fmt.neg === 3,
          (v) => {
            fmt.neg = ((v ? 2 : 0) + (fmt.neg % 2)) as 0 | 1 | 2 | 3;
            update();
          }
        );
        const red = this.check(
          'Use red text',
          fmt.neg === 1 || fmt.neg === 3,
          (v) => {
            fmt.neg = ((fmt.neg >= 2 ? 2 : 0) + (v ? 1 : 0)) as 0 | 1 | 2 | 3;
            update();
          }
        );
        return [
          decimals(fmt.decimals, (n) => (fmt.decimals = n)),
          separator(fmt.sep, (s) => (fmt.sep = s)),
          this.row(
            'Currency symbol',
            this.select(currencies, fmt.currency, (v) => {
              fmt.currency = v;
              place.disabled = !v;
              update();
            })
          ),
          this.row('Symbol location', place),
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'Negative number style'),
            parens.row,
            red.row
          ),
        ];
      }
      case 'percent':
        return [
          decimals(fmt.decimals, (n) => (fmt.decimals = n)),
          separator(fmt.sep, (s) => (fmt.sep = s)),
        ];
      case 'date':
      case 'time':
        return this.patternRows(
          fmt.kind === 'date' ? DATE_FORMATS : TIME_FORMATS,
          fmt.pattern,
          fmt.kind === 'date' ? 'Date format' : 'Time format',
          fmt.kind === 'date'
            ? 'For example dd/mm/yyyy'
            : 'For example HH:MM:ss',
          (v) => {
            fmt.pattern = v;
            update();
          }
        );
      case 'special': {
        const mask = this.text(
          fmt.mask,
          (v) => {
            fmt.mask = v;
            update();
          },
          'For example (999) 999-9999'
        );
        const maskRow = this.row(
          'Mask',
          mask,
          'A: a letter. 9: a digit. O: a letter or digit. X: any character. Anything else is typed as it is.'
        );
        maskRow.hidden = fmt.special !== 'mask';
        return [
          this.row(
            'Special option',
            this.select(SPECIALS, fmt.special, (v) => {
              fmt.special = v as Special;
              maskRow.hidden = v !== 'mask';
              update();
            })
          ),
          maskRow,
        ];
      }
      case 'custom':
        return [
          this.row(
            'Custom format script',
            this.code(
              fmt.format,
              (v) => {
                fmt.format = v;
                update();
              },
              'Custom format script'
            )
          ),
          this.row(
            'Custom keystroke script',
            this.code(
              fmt.keystroke,
              (v) => {
                fmt.keystroke = v;
                update();
              },
              'Custom keystroke script'
            )
          ),
        ];
      default:
        void f;
        return [];
    }
  }

  /** A date or time format: Acrobat's list, or a pattern of one's own */
  private patternRows(
    presets: string[],
    value: string,
    label: string,
    placeholder: string,
    set: (v: string) => void
  ): HTMLElement[] {
    const isCustom = !presets.includes(value);
    const custom = this.text(
      isCustom ? value : '',
      (v) => {
        if (v) set(v);
      },
      placeholder
    );
    const customRow = this.row(
      'Custom format',
      custom,
      'd, m and y for the date; H or h, MM and ss for the time; tt for am or pm.'
    );
    customRow.hidden = !isCustom;
    const pick = this.select(
      [
        ...presets.map((d) => ({ value: d, label: d })),
        { value: 'custom', label: 'Custom' },
      ],
      isCustom ? 'custom' : value,
      (v) => {
        customRow.hidden = v !== 'custom';
        if (v !== 'custom') set(v);
        else if (custom.value) set(custom.value);
        else custom.focus();
      }
    );
    return [this.row(label, pick), customRow];
  }

  // ---- Validate ----

  private validateRows(f: PrepField, changed: () => void): HTMLElement[] {
    const v0: FieldValidate = f.validate ?? { kind: 'none' };
    const range: { min: number | null; max: number | null } =
      v0.kind === 'range'
        ? { min: v0.min, max: v0.max }
        : { min: null, max: null };
    let script = v0.kind === 'custom' ? v0.script : '';
    const error = el('small', { class: 'ffp-error', role: 'alert' });
    error.hidden = true;
    const bound = (value: number | null, set: (n: number | null) => void) => {
      const input = el('input', {
        class: 'pref-select tp-control tp-text ffp-bound',
        type: 'text',
        inputmode: 'decimal',
        autocomplete: 'off',
      });
      input.value = value === null ? '' : String(value);
      input.addEventListener('input', () => {
        const t = input.value.trim();
        const n = t === '' ? null : Number(t);
        const bad = n !== null && !Number.isFinite(n);
        input.classList.toggle('is-invalid', bad);
        input.setAttribute('aria-invalid', String(bad));
        error.textContent = bad ? 'Type a number, or leave it empty.' : '';
        error.hidden = !bad;
        if (bad) return;
        set(n);
        commit();
      });
      return input;
    };
    const from = bound(range.min, (n) => (range.min = n));
    const to = bound(range.max, (n) => (range.max = n));
    const rangeBox = el(
      'div',
      { class: 'ffp-range' },
      el('label', {}, 'From', from),
      el('label', {}, 'To', to)
    );
    const area = this.code(
      script,
      (v) => {
        script = v;
        commit();
      },
      'Custom validation script'
    );
    let kind = v0.kind;
    const commit = () => {
      f.validate =
        kind === 'range'
          ? { kind, min: range.min, max: range.max }
          : kind === 'custom'
            ? { kind, script }
            : undefined;
      changed();
    };
    const enable = () => {
      from.disabled = to.disabled = kind !== 'range';
      area.disabled = kind !== 'custom';
    };
    enable();
    return [
      this.radios(
        'Validation',
        [
          { value: 'none', label: 'Field value is not validated' },
          {
            value: 'range',
            label: 'Field value is in range',
            extra: el('div', {}, rangeBox, error),
          },
          {
            value: 'custom',
            label: 'Run custom validation script',
            extra: area,
          },
        ],
        kind,
        (v) => {
          kind = v;
          enable();
          commit();
        }
      ),
      el(
        'p',
        { class: 'tp-hint' },
        'A value outside the range is refused, with a message saying why.'
      ),
    ];
  }

  // ---- Calculate ----

  private calculateRows(f: PrepField, changed: () => void): HTMLElement[] {
    const cur = (): FieldCalculate => f.calculate ?? { kind: 'none' };
    const c0 = cur();
    let op: SimpleOp = c0.kind === 'simple' ? c0.op : 'SUM';
    let list: string[] = c0.kind === 'simple' ? [...c0.fields] : [];
    let expr = c0.kind === 'sfn' ? c0.expr : '';
    let script = c0.kind === 'custom' ? c0.script : '';
    let kind = c0.kind;
    const commit = () => {
      f.calculate =
        kind === 'simple'
          ? { kind, op, fields: [...list] }
          : kind === 'sfn'
            ? { kind, expr }
            : kind === 'custom'
              ? { kind, script }
              : undefined;
      changed();
    };
    const opSelect = this.select(SIMPLE_OPS, op, (v) => {
      op = v as SimpleOp;
      commit();
    });
    opSelect.setAttribute('aria-label', 'Calculation');
    const fields = this.text(
      list.join(', '),
      (v) => {
        list = v
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        commit();
      },
      'Pick the fields'
    );
    fields.setAttribute('aria-label', 'Fields to calculate from');
    const pick = el(
      'button',
      { type: 'button', class: 'pill-btn ffp-pick' },
      'Pick…'
    );
    pick.addEventListener('click', async () => {
      const chosen = await pickFieldsDialog(this.ctl.fieldNames(f), list);
      if (!chosen) return;
      list = chosen;
      fields.value = list.join(', ');
      commit();
    });
    const simpleBox = el(
      'div',
      { class: 'ffp-simple' },
      el(
        'div',
        { class: 'ffp-inline' },
        opSelect,
        el('span', {}, 'of the fields')
      ),
      el('div', { class: 'ffp-inline' }, fields, pick)
    );
    const sfnError = el('small', { class: 'ffp-error', role: 'alert' });
    sfnError.hidden = true;
    const checkSfn = () => {
      const res = expr.trim() ? sfnToJs(expr) : null;
      const problem = res && 'error' in res ? res.error : '';
      sfnError.textContent = problem;
      sfnError.hidden = !problem;
      sfnArea.classList.toggle('is-invalid', !!problem);
      sfnArea.setAttribute('aria-invalid', String(!!problem));
    };
    const sfnArea = this.code(
      expr,
      (v) => {
        expr = v;
        checkSfn();
        commit();
      },
      'Simplified field notation'
    );
    sfnArea.rows = 2;
    sfnArea.placeholder = 'For example (Price * Quantity) - Discount';
    checkSfn();
    const area = this.code(
      script,
      (v) => {
        script = v;
        commit();
      },
      'Custom calculation script'
    );
    const enable = () => {
      opSelect.disabled = fields.disabled = pick.disabled = kind !== 'simple';
      sfnArea.disabled = kind !== 'sfn';
      area.disabled = kind !== 'custom';
    };
    enable();
    const orderBtn = el(
      'button',
      { type: 'button', class: 'quiet-btn ffp-calc-order' },
      'Calculation order…'
    );
    orderBtn.addEventListener('click', () => this.ctl.calcOrder());
    return [
      this.radios(
        'Calculation',
        [
          { value: 'none', label: 'Value is not calculated' },
          { value: 'simple', label: 'Value is the', extra: simpleBox },
          {
            value: 'sfn',
            label: 'Simplified field notation',
            extra: el('div', {}, sfnArea, sfnError),
          },
          {
            value: 'custom',
            label: 'Custom calculation script',
            extra: area,
          },
        ],
        kind,
        (v) => {
          kind = v;
          enable();
          checkSfn();
          commit();
        }
      ),
      el(
        'p',
        { class: 'tp-hint' },
        'Put a backslash before spaces and punctuation in field names: Unit\\ price.'
      ),
      orderBtn,
    ];
  }

  private typeRows(
    f: PrepField,
    changed: (redraw?: boolean) => void
  ): HTMLElement[] {
    switch (f.type) {
      case 'text':
        return this.textRows(f, changed);
      case 'checkbox':
        return [
          this.check('Checked', !!f.checked, (v) => {
            f.checked = v;
            changed();
          }).row,
        ];
      case 'radio':
        return [
          this.row(
            'Value',
            this.text(f.exportValue ?? 'Yes', (v) => {
              f.exportValue = v;
              changed();
            })
          ),
          this.check('Checked', !!f.checked, (v) => {
            f.checked = v;
            // (one radio of a group is on: the PDF keeps the last one)
            if (v)
              for (const o of this.ctl.fields())
                if (
                  o !== f &&
                  o.type === 'radio' &&
                  o.name === f.name &&
                  o.checked
                ) {
                  o.checked = false;
                  this.ctl.changed(o);
                }
            changed();
          }).row,
        ];
      case 'dropdown':
      case 'optionlist':
        return this.choiceRows(f, changed);
      case 'button':
        return this.buttonRows(f, changed);
      case 'signature':
        return [
          el(
            'p',
            { class: 'tp-hint ffp-note' },
            "Marks where someone signs. Some PDF viewers don't show signature fields."
          ),
        ];
      case 'date':
        // (its format is on the Format tab)
        return [];
      case 'image':
        return [
          this.row(
            'Prompt',
            this.text(f.label ?? '', (v) => {
              f.label = v;
              changed();
            }),
            'Clicking the field lets people pick an image.'
          ),
        ];
      case 'barcode':
        return this.barcodeRows(f, changed);
    }
  }

  private textRows(f: PrepField, changed: () => void): HTMLElement[] {
    const value = this.text(f.defaultValue, (v) => {
      f.defaultValue = v;
      changed();
    });
    const limit = () => {
      const n = f.combCells > 0 ? f.combCells : f.maxLength;
      if (n > 0) value.maxLength = n;
      else value.removeAttribute('maxlength');
      if (n > 0 && f.defaultValue.length > n) {
        f.defaultValue = f.defaultValue.substring(0, n);
        value.value = f.defaultValue;
      }
    };
    const maxLength = this.number(
      f.combCells > 0 ? f.combCells : f.maxLength,
      0,
      undefined,
      (n) => {
        f.maxLength = Number.isNaN(n) ? 0 : Math.max(0, n);
        limit();
        changed();
      }
    );
    maxLength.disabled = f.combCells > 0;
    const boxes = this.number(f.combCells, 0, undefined, (n) => {
      f.combCells = Number.isNaN(n) ? 0 : Math.max(0, n);
      if (f.combCells > 0) {
        f.maxLength = f.combCells;
        maxLength.value = String(f.combCells);
        maxLength.disabled = true;
      } else {
        maxLength.disabled = false;
      }
      limit();
      changed();
    });
    limit();
    const fontSize = this.number(f.fontSize, 8, 72, (n) => {
      if (Number.isNaN(n) || n < 8 || n > 72) return;
      f.fontSize = n;
      changed();
    });
    fontSize.addEventListener('change', () => {
      let n = parseInt(fontSize.value, 10);
      if (Number.isNaN(n)) n = 12;
      f.fontSize = Math.min(72, Math.max(8, n));
      fontSize.value = String(f.fontSize);
      changed();
    });
    return [
      this.row('Default value', value),
      this.row('Max length', maxLength, '0 = no limit.'),
      this.row('Boxes', boxes, '0 = off. Each character gets its own box.'),
      this.row('Font size', fontSize),
      this.row(
        'Text colour',
        this.color(f.textColor || '#000000', (hex) => {
          f.textColor = hex;
          changed();
        })
      ),
      this.seg(
        'Alignment',
        [
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Centre' },
          { value: 'right', label: 'Right' },
        ],
        f.alignment,
        (v) => {
          f.alignment = v as PrepField['alignment'];
          changed();
        }
      ),
      this.check('Multi-line', !!f.multiline, (v) => {
        f.multiline = v;
        changed();
      }).row,
    ];
  }

  private choiceRows(f: PrepField, changed: () => void): HTMLElement[] {
    const area = el('textarea', {
      class: 'pref-select tp-control tp-textarea',
      rows: '4',
      spellcheck: 'false',
    });
    area.value = (f.options ?? []).join('\n');
    const chosen = el('select', { class: 'pref-select tp-control' });
    const fill = () => {
      chosen.replaceChildren(
        el('option', { value: '' }, 'None'),
        ...(f.options ?? []).map((o) => el('option', { value: o }, o))
      );
      chosen.value = f.defaultValue;
    };
    area.addEventListener('input', () => {
      // One per line (BentoPDF also split on commas, so an option
      // couldn't have one)
      f.options = area.value
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (f.defaultValue && !f.options.includes(f.defaultValue))
        f.defaultValue = '';
      fill();
      changed();
    });
    chosen.addEventListener('change', () => {
      f.defaultValue = chosen.value;
      changed();
    });
    fill();
    return [
      this.row('Options', area, 'One per line.'),
      this.row(
        'Selected option',
        chosen,
        'People pick from these when filling in the form.'
      ),
    ];
  }

  private buttonRows(f: PrepField, changed: () => void): HTMLElement[] {
    const url = this.row(
      'URL',
      this.text(
        f.actionUrl ?? '',
        (v) => {
          f.actionUrl = v;
          changed();
        },
        'https://example.com'
      )
    );
    const js = el('textarea', {
      class: 'pref-select tp-control tp-textarea ffp-code',
      rows: '5',
      spellcheck: 'false',
    });
    js.value = f.jsScript ?? '';
    js.addEventListener('input', () => {
      f.jsScript = js.value;
      changed();
    });
    const jsRow = this.row('JavaScript', js);
    // The other fields, by name (kept by the field, so a rename follows)
    const target = el('select', { class: 'pref-select tp-control' });
    const fillTargets = () => {
      const others = this.ctl.fields().filter((o) => o !== f);
      target.replaceChildren(
        el('option', { value: '' }, 'Choose a field…'),
        ...others.map((o) =>
          el('option', { value: o.id }, `${o.name} (${TYPES[o.type].label})`)
        )
      );
      const known = others.some((o) => o.id === f.targetFieldId);
      if (!known && f.targetFieldName && !f.targetFieldId) {
        // (a field of the document not in the list)
        target.append(el('option', { value: '__name__' }, f.targetFieldName));
        target.value = '__name__';
      } else target.value = known ? f.targetFieldId! : '';
    };
    target.addEventListener('pointerdown', fillTargets);
    target.addEventListener('focus', fillTargets);
    target.addEventListener('change', () => {
      if (target.value === '__name__') return;
      f.targetFieldId = target.value || undefined;
      f.targetFieldName = undefined;
      changed();
    });
    fillTargets();
    const showHide = el(
      'div',
      { class: 'ffp-sub' },
      this.row('Field', target),
      this.seg(
        'Visibility',
        [
          { value: 'show', label: 'Show' },
          { value: 'hide', label: 'Hide' },
          { value: 'toggle', label: 'Toggle' },
        ],
        f.visibilityAction ?? 'toggle',
        (v) => {
          f.visibilityAction = v as PrepField['visibilityAction'];
          changed();
        }
      )
    );
    const show = () => {
      url.hidden = f.action !== 'url';
      jsRow.hidden = f.action !== 'js';
      showHide.hidden = f.action !== 'showHide';
    };
    const action = this.select(
      [
        { value: 'none', label: 'None' },
        { value: 'reset', label: 'Reset form' },
        { value: 'print', label: 'Print form' },
        { value: 'url', label: 'Open URL' },
        { value: 'js', label: 'Run JavaScript' },
        { value: 'showHide', label: 'Show or hide a field' },
      ],
      f.action ?? 'none',
      (v) => {
        f.action = v as PrepField['action'];
        show();
        changed();
      }
    );
    show();
    return [
      this.row(
        'Label',
        this.text(f.label ?? '', (v) => {
          f.label = v;
          changed();
        })
      ),
      this.row('Action', action),
      url,
      jsRow,
      showHide,
    ];
  }

  private dateRows(f: PrepField, changed: () => void): HTMLElement[] {
    const example = el('span', { class: 'ffp-example-value' });
    const showExample = () =>
      (example.textContent =
        formatExample({ kind: 'date', pattern: f.dateFormat || 'mm/dd/yyyy' })
          ?.text ?? '');
    showExample();
    return [
      ...this.patternRows(
        DATE_FORMATS,
        f.dateFormat || 'mm/dd/yyyy',
        'Date format',
        'For example dd/mm/yyyy HH:MM:ss',
        (v) => {
          f.dateFormat = v;
          showExample();
          changed();
        }
      ),
      el(
        'p',
        { class: 'ffp-example' },
        el('span', { class: 'tp-label' }, 'Example: '),
        example
      ),
    ];
  }

  private barcodeRows(f: PrepField, changed: () => void): HTMLElement[] {
    const hint = el('small', { class: 'tp-hint' });
    const value = this.text(f.barcodeValue ?? '', (v) => {
      f.barcodeValue = v;
      changed();
    });
    hint.textContent = BARCODE_HINTS[f.barcodeFormat || 'qrcode'] ?? '';
    const format = this.select(
      BARCODE_FORMATS,
      f.barcodeFormat || 'qrcode',
      (v) => {
        const before = f.barcodeFormat || 'qrcode';
        f.barcodeFormat = v;
        // A sample that fits only when there's nothing of the person's to
        // keep (BentoPDF replaced any value)
        if (!f.barcodeValue || f.barcodeValue === BARCODE_SAMPLES[before]) {
          f.barcodeValue = BARCODE_SAMPLES[v] || 'hello';
          value.value = f.barcodeValue;
        }
        hint.textContent = BARCODE_HINTS[v] ?? '';
        changed();
      }
    );
    const valueRow = this.row('Value', value);
    valueRow.append(hint);
    return [this.row('Format', format), valueRow];
  }
}
