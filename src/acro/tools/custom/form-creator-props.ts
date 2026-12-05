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
import {
  BARCODE_FORMATS,
  BARCODE_HINTS,
  BARCODE_SAMPLES,
  DATE_FORMATS,
  TYPES,
  formatDateExample,
  takesLook,
  takesRequired,
  type PrepField,
} from './form-creator-model';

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

  constructor(private ctl: PropsControl) {
    this.el = el('div', { class: 'ffp' }, this.count, this.list, this.props);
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
    const order = [...fields].sort(
      (a, b) => a.pageIndex - b.pageIndex || a.y - b.y || a.x - b.x
    );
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
      f.name = v.trim();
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
    const del = el(
      'button',
      { type: 'button', class: 'pill-btn ffp-delete', title: 'Delete' },
      icon('trash', 16),
      'Delete field'
    );
    del.addEventListener('click', () => this.ctl.remove(f));
    parts.push(el('div', { class: 'ffp-actions' }, del));

    this.props.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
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
        return this.dateRows(f, changed);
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
    const isCustom = !DATE_FORMATS.includes(f.dateFormat || 'mm/dd/yyyy');
    const example = el('span', { class: 'ffp-example-value' });
    const showExample = () =>
      (example.textContent = formatDateExample(f.dateFormat || 'mm/dd/yyyy'));
    const custom = this.text(
      isCustom ? (f.dateFormat ?? '') : '',
      (v) => {
        f.dateFormat = v || 'mm/dd/yyyy';
        showExample();
        changed();
      },
      'For example dd/mm/yyyy HH:MM:ss'
    );
    const customRow = this.row('Custom format', custom);
    customRow.hidden = !isCustom;
    const format = this.select(
      [
        ...DATE_FORMATS.map((d) => ({ value: d, label: d })),
        { value: 'custom', label: 'Custom' },
      ],
      isCustom ? 'custom' : f.dateFormat || 'mm/dd/yyyy',
      (v) => {
        if (v === 'custom') {
          customRow.hidden = false;
          if (custom.value) f.dateFormat = custom.value;
        } else {
          customRow.hidden = true;
          f.dateFormat = v;
        }
        showExample();
        changed();
      }
    );
    showExample();
    return [
      this.row('Date format', format),
      customRow,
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
