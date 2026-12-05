/**
 * Edit text & images: the right panels, in Paperwing's controls. Format
 * (BentoPDF's format panel, `#inspector`, and the shape stroke and alt
 * text of the selected object) and Find and replace (its find bar). Each
 * control sets the editor's own control by id (edit-text-bridge.ts); the
 * values shown come back from the editor (EditorState).
 */
import { colorPicker, normalizeHex } from '../../color-picker';
import { icon, type IconName } from '../../icons';
import { el } from '../dom';

/** What the editor shows (edit-text-bridge.ts state()) */
export interface EditorState {
  ready: boolean;
  /** Documents it has opened so far */
  opens: number;
  page: number;
  pages: number;
  zoom: number;
  dirty: boolean;
  editing: boolean;
  held: boolean;
  tool: string;
  scope: string;
  info: string;
  format: {
    enabled: boolean;
    family: string;
    families: string[];
    size: string;
    color: string;
    align: string | null;
    toggles: string[];
    marker: string;
    strokeColor: string;
    strokeW: string;
    line: string;
    para: string;
    char: string;
    word: string;
    hscale: string;
    first: string;
    hang: string;
    dir: string | null;
  };
  path: { color: string; width: string } | null;
  actions: Record<string, boolean>;
  align: boolean;
  selRect: { left: number; top: number; right: number; bottom: number } | null;
  find: { status: string };
}

export interface PanelHost {
  /** Sets the editor's control `id` to `value` */
  set(id: string, value: string | boolean): void;
  /** Presses the editor's control */
  click(selector: string): void;
  popover(anchor: HTMLElement, content: HTMLElement): void;
  /** The image's alt text as it is now */
  altText(): Promise<string>;
  setAltText(text: string): void;
}

const SWATCHES = [
  '#000000',
  '#737373',
  '#d1d1d1',
  '#ed5924',
  '#f2b705',
  '#3b6ef5',
];

let seq = 0;
const uid = (name: string) => `ept-${name}-${++seq}`;

/** A labelled field */
function field(label: string, control: HTMLElement, id?: string) {
  const forId = id ?? control.id;
  return el(
    'div',
    { class: 'tp-field' },
    el('label', { class: 'tp-label', for: forId || undefined }, label),
    control
  );
}

/** A number box that sets `id` when it's changed */
function numberBox(
  host: PanelHost,
  id: string,
  value: string,
  min: number,
  max: number,
  step: number
): HTMLInputElement {
  const input = el('input', {
    type: 'number',
    class: 'dlg-input tp-number ept-num',
    id: uid(id),
    min: String(min),
    max: String(max),
    step: String(step),
    inputmode: 'decimal',
  });
  input.value = value;
  input.dataset.src = id;
  input.addEventListener('change', () => {
    const n = Number(input.value);
    if (input.value === '' || !Number.isFinite(n)) return;
    const v = Math.min(max, Math.max(min, n));
    input.value = String(v);
    host.set(id, String(v));
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.dispatchEvent(new Event('change'));
  });
  return input;
}

/** A colour button with Paperwing's picker, setting `id` */
function colourButton(
  host: PanelHost,
  id: string,
  value: string,
  label: string
): HTMLButtonElement {
  const swatch = el('span', { class: 'tp-swatch' });
  const hex = el('span', { class: 'tp-color-hex' });
  const btn = el(
    'button',
    {
      type: 'button',
      class: 'pref-select tp-control tp-color',
      id: uid(id),
      'aria-haspopup': 'dialog',
      'aria-label': label,
    },
    swatch,
    hex
  );
  btn.dataset.src = id;
  const draw = (v: string) => {
    swatch.style.background = v;
    hex.textContent = v.toUpperCase();
  };
  draw(value || '#000000');
  (btn as HTMLButtonElement & { show?: (v: string) => void }).show = draw;
  let timer = 0;
  btn.addEventListener('click', () => {
    const picker = colorPicker(hex.textContent || '#000000', (c) => {
      const v = normalizeHex(c) ?? c;
      draw(v);
      clearTimeout(timer);
      timer = window.setTimeout(() => host.set(id, v), 80);
    });
    host.popover(btn, picker);
    picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
  });
  return btn;
}

/** Icon buttons in a row (alignment, styles…) that press the editor's */
function iconRow(
  host: PanelHost,
  label: string,
  items: {
    selector: string;
    label: string;
    icon?: IconName;
    text?: string;
    on?: boolean;
  }[],
  pressed: boolean
): HTMLElement {
  return el(
    'div',
    { class: 'tp-seg ept-seg', role: 'group', 'aria-label': label },
    ...items.map((it) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: `tp-seg-btn${it.on ? ' is-on' : ''}`,
          'aria-label': it.label,
          title: it.label,
          'aria-pressed': pressed ? String(!!it.on) : undefined,
        },
        it.icon ? icon(it.icon, 16) : (it.text ?? '')
      );
      b.addEventListener('click', () => host.click(it.selector));
      return b;
    })
  );
}

/** The Format panel for what's selected */
export function renderFormat(
  host: PanelHost,
  s: EditorState | null
): HTMLElement {
  const root = el('div', { class: 'ept-format' });
  if (!s?.ready) {
    root.append(
      el('p', { class: 'tp-field tp-note' }, 'Opening the text editor…')
    );
    return root;
  }
  const f = s.format;
  const altShown = !!s.actions.altText;
  if (!f.enabled && !s.path && !altShown) {
    root.append(
      el(
        'p',
        { class: 'tp-field tp-note' },
        'Click a paragraph to format it, or select a shape or an image.'
      )
    );
    return root;
  }

  if (f.enabled) {
    // Font
    const family = el('select', {
      class: 'pref-select tp-control',
      id: uid('family'),
    });
    const names = f.families.includes(f.family)
      ? f.families
      : [f.family, ...f.families];
    for (const n of names) {
      const o = el('option', { value: n }, n);
      family.append(o);
    }
    family.value = f.family;
    family.dataset.src = 'fFamily';
    family.addEventListener('change', () => host.set('fFamily', family.value));
    const sys = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn ept-sysfonts',
        title: 'List the fonts installed on this device',
      },
      'System fonts'
    );
    sys.addEventListener('click', () => host.click('#sysFonts'));
    root.append(
      el('h3', { class: 'tp-group-title' }, 'Format'),
      field('Font', family),
      el('div', { class: 'ept-row' }, sys),
      field('Size', numberBox(host, 'fSize', f.size, 1, 400, 1))
    );

    // Colour
    const swatches = el(
      'div',
      { class: 'ept-swatches', role: 'group', 'aria-label': 'Colours' },
      ...SWATCHES.map((c, i) => {
        const b = el('button', {
          type: 'button',
          class: 'ept-swatch',
          'aria-label': `Colour ${c.toUpperCase()}`,
          title: c.toUpperCase(),
        });
        b.style.background = c;
        b.addEventListener('click', () =>
          host.click(`#fSwatches > .swatch:nth-child(${i + 1})`)
        );
        return b;
      })
    );
    root.append(
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Colour'),
        swatches,
        colourButton(host, 'fColor', f.color, 'Text colour')
      )
    );

    // Alignment and style
    root.append(
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Alignment'),
        iconRow(
          host,
          'Alignment',
          (
            [
              ['0', 'Align left', 'alignLeft'],
              ['1', 'Centre', 'alignCentre'],
              ['2', 'Align right', 'alignRight'],
              ['3', 'Justify', 'alignJustify'],
            ] as const
          ).map(([a, label, ic]) => ({
            selector: `#fAlign [data-a="${a}"]`,
            label,
            icon: ic,
            on: f.align === a,
          })),
          true
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Style'),
        iconRow(
          host,
          'Style',
          (
            [
              ['bold', 'Bold', 'bold'],
              ['italic', 'Italic', 'italic'],
              ['underline', 'Underline', 'underline'],
              ['strike', 'Strikethrough', 'strikethrough'],
              ['sup', 'Superscript', 'superscript'],
              ['sub', 'Subscript', 'subscript'],
            ] as const
          ).map(([t, label, ic]) => ({
            selector: `#fToggles [data-t="${t}"]`,
            label,
            icon: ic,
            on: f.toggles.includes(t),
          })),
          true
        )
      )
    );

    // Lists
    const marker = el('select', {
      class: 'pref-select tp-control',
      id: uid('marker'),
    });
    for (const [v, label] of [
      ['1', '1. 2. 3.'],
      ['a', 'a. b. c.'],
      ['A', 'A. B. C.'],
      ['i', 'i. ii. iii.'],
      ['I', 'I. II. III.'],
    ])
      marker.append(el('option', { value: v }, label));
    marker.value = f.marker || '1';
    marker.dataset.src = 'fMarkerStyle';
    marker.addEventListener('change', () =>
      host.set('fMarkerStyle', marker.value)
    );
    root.append(
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Lists'),
        el(
          'div',
          { class: 'ept-row' },
          iconRow(
            host,
            'Lists',
            [
              {
                selector: '#fList [data-l="bullet"]',
                label: 'Bulleted list',
                icon: 'list',
              },
              {
                selector: '#fList [data-l="number"]',
                label: 'Numbered list',
                icon: 'listOrdered',
              },
            ],
            false
          ),
          iconRow(
            host,
            'List level',
            [
              {
                selector: '#fLevel [data-lv="-1"]',
                label: 'Indent less (Shift+Tab)',
                icon: 'indentLess',
              },
              {
                selector: '#fLevel [data-lv="1"]',
                label: 'Indent more (Tab)',
                icon: 'indentMore',
              },
            ],
            false
          )
        )
      ),
      field('Number style', marker)
    );

    // Outline
    root.append(
      el('h3', { class: 'tp-group-title' }, 'Outline'),
      field(
        'Outline colour',
        colourButton(host, 'fStrokeColor', f.strokeColor, 'Outline colour')
      ),
      field(
        'Outline width (0 for none)',
        numberBox(host, 'fStrokeW', f.strokeW, 0, 20, 0.1)
      )
    );

    // Spacing
    root.append(
      el('h3', { class: 'tp-group-title' }, 'Spacing'),
      field('Line spacing', numberBox(host, 'fLine', f.line, 0.6, 4, 0.05)),
      field('Paragraph spacing', numberBox(host, 'fPara', f.para, 0, 200, 1)),
      field('Character spacing', numberBox(host, 'fChar', f.char, -3, 30, 0.1)),
      field('Word spacing', numberBox(host, 'fWordSp', f.word, -10, 100, 0.5)),
      field(
        'Horizontal scale %',
        numberBox(host, 'fHScale', f.hscale, 10, 400, 1)
      ),
      field(
        'First-line indent',
        numberBox(host, 'fFirstInd', f.first, 0, 300, 1)
      ),
      field('Hanging indent', numberBox(host, 'fHangInd', f.hang, 0, 300, 1)),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Direction'),
        iconRow(
          host,
          'Direction',
          [
            ['0', 'Auto', 'From the content'],
            ['1', 'LTR', 'Left to right'],
            ['2', 'RTL', 'Right to left'],
          ].map(([d, text, label]) => ({
            selector: `#fDir [data-d="${d}"]`,
            label,
            text,
            on: (f.dir ?? '0') === d,
          })),
          true
        )
      )
    );
  }

  if (s.path) {
    root.append(
      el('h3', { class: 'tp-group-title' }, 'Shape'),
      field(
        'Stroke colour',
        colourButton(host, 'pStrokeColor', s.path.color, 'Stroke colour')
      ),
      field(
        'Stroke width',
        numberBox(host, 'pStrokeW', s.path.width, 0, 40, 0.5)
      )
    );
  }

  if (altShown) {
    const input = el('textarea', {
      class: 'dlg-input tp-textarea ept-alt',
      id: uid('alt'),
      rows: '3',
      placeholder: 'Describe the image',
    });
    void host.altText().then((t) => {
      if (document.activeElement !== input) input.value = t;
    });
    input.addEventListener('change', () => host.setAltText(input.value));
    root.append(
      el('h3', { class: 'tp-group-title' }, 'Image'),
      el(
        'div',
        { class: 'tp-field' },
        el('label', { class: 'tp-label', for: input.id }, 'Alt text'),
        input,
        el('span', { class: 'tp-hint' }, 'Read out by screen readers.')
      )
    );
  }
  return root;
}

/** The structure of a Format panel: it's drawn again when this changes,
 *  else its values are updated in place (so typing isn't interrupted) */
export function formatShape(s: EditorState | null): string {
  if (!s?.ready) return 'loading';
  return JSON.stringify([
    s.format.enabled,
    s.format.families.length,
    !!s.path,
    !!s.actions.altText,
    s.format.align,
    s.format.dir,
    s.format.toggles,
  ]);
}

/** Updates the values of a Format panel already drawn */
export function updateFormat(root: HTMLElement, s: EditorState): void {
  const values: Record<string, string> = {
    fFamily: s.format.family,
    fSize: s.format.size,
    fColor: s.format.color,
    fMarkerStyle: s.format.marker,
    fStrokeColor: s.format.strokeColor,
    fStrokeW: s.format.strokeW,
    fLine: s.format.line,
    fPara: s.format.para,
    fChar: s.format.char,
    fWordSp: s.format.word,
    fHScale: s.format.hscale,
    fFirstInd: s.format.first,
    fHangInd: s.format.hang,
    pStrokeColor: s.path?.color ?? '',
    pStrokeW: s.path?.width ?? '',
  };
  for (const node of root.querySelectorAll<HTMLElement>('[data-src]')) {
    const v = values[node.dataset.src!];
    if (v === undefined || node === document.activeElement) continue;
    if (
      node instanceof HTMLSelectElement &&
      v &&
      ![...node.options].some((o) => o.value === v)
    )
      node.prepend(el('option', { value: v }, v));
    if (node instanceof HTMLInputElement || node instanceof HTMLSelectElement)
      node.value = v;
    else (node as HTMLElement & { show?: (v: string) => void }).show?.(v);
  }
}

/** "3 of 12 on page 2: the text" -> "3 of 12 on page 2" */
const findStatus = (raw: string) => raw.replace(/:\s.*$/s, '');

/** Find and replace */
export function renderFind(
  host: PanelHost,
  s: EditorState | null,
  remembered: { find: string; replace: string; flags: Record<string, boolean> }
): HTMLElement {
  const find = el('input', {
    type: 'search',
    class: 'dlg-input tp-text',
    id: uid('find'),
    placeholder: 'Find',
    'aria-label': 'Find',
  });
  find.value = remembered.find;
  find.addEventListener('input', () => {
    remembered.find = find.value;
    host.set('findText', find.value);
  });
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    host.click(e.shiftKey ? '#findPrev' : '#findNext');
  });
  const nav = (dir: 'Prev' | 'Next') => {
    const b = el(
      'button',
      {
        type: 'button',
        class: 'tp-seg-btn',
        'aria-label': dir === 'Prev' ? 'Previous match' : 'Next match',
        title:
          dir === 'Prev'
            ? 'Previous match (Shift+Enter)'
            : 'Next match (Enter)',
      },
      icon(dir === 'Prev' ? 'chevronUp' : 'chevronDown', 16)
    );
    b.addEventListener('click', () => host.click(`#find${dir}`));
    return b;
  };
  const replace = el('input', {
    type: 'text',
    class: 'dlg-input tp-text',
    id: uid('replace'),
    placeholder: 'Replace with',
    'aria-label': 'Replace with',
  });
  replace.value = remembered.replace;
  replace.addEventListener('input', () => {
    remembered.replace = replace.value;
    host.set('replText', replace.value);
  });
  const btn = (label: string, selector: string) => {
    const b = el('button', { type: 'button', class: 'pill-btn' }, label);
    b.addEventListener('click', () => host.click(selector));
    return b;
  };
  const check = (id: string, label: string) => {
    const input = el('input', { type: 'checkbox' });
    input.checked = !!remembered.flags[id];
    input.addEventListener('change', () => {
      remembered.flags[id] = input.checked;
      host.set(id, input.checked);
    });
    return el(
      'label',
      { class: 'tp-field tp-check' },
      el('span', {}, el('span', { class: 'tp-label' }, label)),
      input
    );
  };
  const status = el('p', {
    class: 'tp-field tp-hint ept-find-status',
    role: 'status',
  });
  status.textContent = findStatus(s?.find.status ?? '');
  return el(
    'div',
    { class: 'ept-find' },
    el(
      'div',
      { class: 'tp-field' },
      el(
        'div',
        { class: 'ept-row' },
        find,
        el('div', { class: 'tp-seg ept-nav' }, nav('Prev'), nav('Next'))
      )
    ),
    el('div', { class: 'tp-field' }, replace),
    el(
      'div',
      { class: 'ept-row ept-wrap-row' },
      btn('Replace', '#replOne'),
      btn('Replace all', '#replAll')
    ),
    check('caseSens', 'Match case'),
    check('wholeWord', 'Whole word'),
    check('noAccents', 'Ignore accents'),
    status
  );
}

export function updateFind(root: HTMLElement, s: EditorState): void {
  const status = root.querySelector('.ept-find-status');
  if (status) status.textContent = findStatus(s.find.status);
}
