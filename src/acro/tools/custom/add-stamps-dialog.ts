/**
 * Add stamps' "Create stamp" dialog, in place of the one in BentoPDF's
 * annotation viewer (review/tool-audit/PLACEMENT.md, "Add stamps"): the
 * preview, Text, Text colour, Style, Font, Background, Border, Border style,
 * Add (Name, Date), Name, Date format and Extra text, with the extension's
 * defaults. OK gives the stamp as a PNG (add-stamps-builder.ts), as the
 * preview shows it. What was chosen is kept for the next stamp while the
 * app runs, as the extension keeps it.
 */
import { colorPicker, normalizeHex } from '../../color-picker';
import { icon, type IconName } from '../../icons';
import { showModal } from '../../modal';
import { el } from '../dom';
import {
  DATE_FORMATS,
  defaultStampOptions,
  drawStampPreview,
  renderStampPng,
  STAGE_H,
  STAGE_W,
  STAMP_COLOURS,
  STAMP_FONTS,
  UNKNOWN_USER,
  type FontStyle,
  type StampOptions,
} from './add-stamps-builder';

export interface MadeStamp {
  /** A PNG data URL */
  url: string;
  /** In pixels */
  width: number;
  height: number;
  /** Its text, to name it */
  label: string;
}

type Popover = (anchor: HTMLElement, content: HTMLElement) => () => void;

/** The last values, for the next stamp */
let last: StampOptions | null = null;
let uid = 0;

const STYLES: { id: FontStyle; label: string; icon: IconName }[] = [
  { id: 'bold', label: 'Bold', icon: 'bold' },
  { id: 'italic', label: 'Italic', icon: 'italic' },
  { id: 'underline', label: 'Underline', icon: 'underline' },
  { id: 'strikeout', label: 'Strikethrough', icon: 'strikethrough' },
];

export function createStampDialog(popover: Popover): Promise<MadeStamp | null> {
  return new Promise((resolve) => {
    const id = `as-dlg-${++uid}`;
    // (changes are kept even when it's cancelled, as the extension keeps
    // them)
    const o: StampOptions = (last ??= defaultStampOptions());
    let renderedAt = new Date();

    const field = (label: string, control: HTMLElement, forId?: string) =>
      el(
        'div',
        { class: 'as-field' },
        forId
          ? el('label', { class: 'tp-label', for: forId }, label)
          : el('span', { class: 'tp-label' }, label),
        control
      );

    /* Preview */
    const preview = el('canvas', {
      class: 'as-preview-canvas',
      role: 'img',
      'aria-label': 'Preview',
    });
    preview.style.width = `${STAGE_W}px`;
    preview.style.height = `${STAGE_H}px`;
    const redraw = () => {
      renderedAt = new Date();
      drawStampPreview(preview, o, renderedAt);
      preview.setAttribute('aria-label', `Preview: ${o.text || 'empty'}`);
    };

    /* Text */
    const text = el('input', {
      type: 'text',
      class: 'dlg-input',
      id: `${id}-text`,
      autocomplete: 'off',
    });
    text.value = o.text;
    text.addEventListener('input', () => {
      o.text = text.value;
      redraw();
    });

    /* Colours */
    const colour = (
      label: string,
      key: 'textColor' | 'backgroundColor' | 'borderColor',
      presets: string[],
      clearable: boolean
    ) => {
      const swatch = el('span', { class: 'tp-swatch' });
      const hex = el('span', { class: 'tp-color-hex' });
      const btn = el(
        'button',
        {
          type: 'button',
          class: 'pref-select tp-control tp-color as-colour',
          id: `${id}-${key}`,
          'aria-haspopup': 'dialog',
        },
        swatch,
        hex
      );
      const clear = el(
        'button',
        {
          type: 'button',
          class: 'as-clear',
          title: `No ${label.toLowerCase()}`,
          'aria-label': `No ${label.toLowerCase()}`,
        },
        icon('close', 14)
      );
      const show = () => {
        const value = o[key];
        swatch.classList.toggle('is-none', !value);
        swatch.style.background = value ?? '';
        hex.textContent = value ? value.toUpperCase() : 'None';
        clear.disabled = !value;
      };
      const set = (value: string | null) => {
        if (key === 'textColor') o.textColor = value ?? o.textColor;
        else o[key] = value;
        show();
        redraw();
      };
      btn.addEventListener('click', () => {
        let close = () => {};
        const swatches = el(
          'div',
          { class: 'as-presets', role: 'group', 'aria-label': 'Colours' },
          ...presets.map((c) => {
            const b = el('button', {
              type: 'button',
              class: 'as-preset',
              title: c.toUpperCase(),
              'aria-label': c.toUpperCase(),
            });
            b.style.background = c;
            b.addEventListener('click', () => {
              set(c);
              close();
            });
            return b;
          })
        );
        const picker = colorPicker(o[key] ?? presets[0], (c) =>
          set(normalizeHex(c) ?? c)
        );
        close = popover(
          btn,
          el('div', { class: 'as-colours' }, swatches, picker)
        );
        swatches.querySelector<HTMLElement>('button')?.focus();
      });
      clear.addEventListener('click', () => {
        set(null);
        btn.focus();
      });
      show();
      return field(
        label,
        clearable ? el('div', { class: 'as-colour-row' }, btn, clear) : btn,
        btn.id
      );
    };

    /* Style */
    const styleGroup = el('div', {
      class: 'as-styles',
      role: 'group',
      'aria-label': 'Style',
    });
    for (const s of STYLES) {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'as-style',
          title: s.label,
          'aria-label': s.label,
        },
        icon(s.icon, 16)
      );
      const show = () =>
        b.setAttribute('aria-pressed', String(o.fontStyle.includes(s.id)));
      b.addEventListener('click', () => {
        o.fontStyle = o.fontStyle.includes(s.id)
          ? o.fontStyle.filter((x) => x !== s.id)
          : [...o.fontStyle, s.id];
        show();
        redraw();
      });
      show();
      styleGroup.append(b);
    }

    /* Font */
    const font = el('select', {
      class: 'pref-select tp-control',
      id: `${id}-font`,
    });
    for (const f of STAMP_FONTS)
      font.append(el('option', { value: f.value }, f.label));
    font.value = o.fontFamily;
    font.addEventListener('change', () => {
      o.fontFamily = font.value;
      redraw();
    });

    /* Border style */
    const borderSeg = el('div', {
      class: 'tp-seg as-seg',
      role: 'radiogroup',
      'aria-label': 'Border style',
    });
    const segBtns = (['solid', 'dashed'] as const).map((v) => {
      const b = el(
        'button',
        { type: 'button', class: 'tp-seg-btn', role: 'radio' },
        v === 'solid' ? 'Solid' : 'Dashed'
      );
      b.addEventListener('click', () => {
        o.borderStyle = v;
        showSeg();
        redraw();
      });
      borderSeg.append(b);
      return b;
    });
    const showSeg = () =>
      segBtns.forEach((b, i) => {
        const on = (i === 0 ? 'solid' : 'dashed') === o.borderStyle;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
    borderSeg.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      o.borderStyle = o.borderStyle === 'solid' ? 'dashed' : 'solid';
      showSeg();
      redraw();
      segBtns[o.borderStyle === 'solid' ? 0 : 1].focus();
    });
    showSeg();

    /* Add: Name, Date */
    const check = (label: string, key: 'showName' | 'showDate') => {
      const box = el('input', { type: 'checkbox', id: `${id}-${key}` });
      box.checked = o[key];
      box.addEventListener('change', () => {
        o[key] = box.checked;
        nameField.hidden = !o.showName;
        redraw();
      });
      return el(
        'label',
        { class: 'as-check', for: box.id },
        box,
        el('span', {}, label)
      );
    };

    /* Name (#stamp-username: only the second line uses it) */
    const name = el('input', {
      type: 'text',
      class: 'dlg-input',
      id: 'stamp-username',
      placeholder: UNKNOWN_USER,
      autocomplete: 'name',
    });
    name.value = o.userName;
    name.addEventListener('input', () => {
      o.userName = name.value;
      redraw();
    });
    const nameField = field('Name', name, name.id);
    nameField.hidden = !o.showName;

    /* Date format */
    const dateFormat = el('select', {
      class: 'pref-select tp-control',
      id: `${id}-date`,
    });
    for (const g of DATE_FORMATS)
      dateFormat.append(
        el(
          'optgroup',
          { label: g.label },
          ...g.formats.map((f) => el('option', { value: f }, f))
        )
      );
    dateFormat.value = o.dateFormat;
    dateFormat.addEventListener('change', () => {
      o.dateFormat = dateFormat.value;
      redraw();
    });

    /* Extra text */
    const extra = el('input', {
      type: 'text',
      class: 'dlg-input',
      id: `${id}-extra`,
      autocomplete: 'off',
    });
    extra.value = o.extraText;
    extra.addEventListener('input', () => {
      o.extraText = extra.value;
      redraw();
    });

    /* Actions */
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Cancel'
    );
    const ok = el('button', { type: 'button', class: 'accent-btn' }, 'OK');
    const heading = el('h2', { id: `${id}-title` }, 'Create stamp');
    const closeX = el(
      'button',
      {
        type: 'button',
        class: 'tb-btn',
        title: 'Close',
        'aria-label': 'Close',
      },
      icon('close')
    );
    const dialog = el(
      'div',
      {
        class: 'dlg as-dialog',
        role: 'dialog',
        'aria-labelledby': heading.id,
      },
      el('div', { class: 'dlg-head' }, heading, closeX),
      el(
        'div',
        { class: 'dlg-body' },
        el('div', { class: 'as-preview' }, preview),
        field('Text', text, text.id),
        el(
          'div',
          { class: 'as-row' },
          colour(
            'Text colour',
            'textColor',
            ['#ffffff', '#000000', ...STAMP_COLOURS],
            false
          ),
          field('Style', styleGroup),
          field('Font', font, font.id)
        ),
        el(
          'div',
          { class: 'as-row' },
          colour('Background', 'backgroundColor', STAMP_COLOURS, true),
          colour('Border', 'borderColor', STAMP_COLOURS, true),
          field('Border style', borderSeg)
        ),
        el('hr', { class: 'as-rule' }),
        el(
          'div',
          { class: 'as-row' },
          field(
            'Add',
            el(
              'div',
              { class: 'as-checks' },
              check('Name', 'showName'),
              check('Date', 'showDate')
            )
          ),
          field('Date format', dateFormat, dateFormat.id)
        ),
        nameField,
        field('Extra text', extra, extra.id),
        el('div', { class: 'dlg-actions' }, cancel, ok)
      )
    );
    const backdrop = el('div', { class: 'dlg-backdrop' }, dialog);

    const finish = (value: MadeStamp | null) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.dlg-backdrop');
      if (all[all.length - 1] !== backdrop) return;
      // (a colour picker over it closes first)
      if (document.querySelector('#popover-layer .popover')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      finish(null);
    };
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', () => finish(null));
    closeX.addEventListener('click', () => finish(null));
    ok.addEventListener('click', () => {
      // What the preview shows (its time too)
      const png = renderStampPng(o, renderedAt);
      finish(png && { ...png, label: o.text.trim() || 'Custom stamp' });
    });

    redraw();
    showModal(backdrop);
    text.focus();
    text.select();
  });
}
