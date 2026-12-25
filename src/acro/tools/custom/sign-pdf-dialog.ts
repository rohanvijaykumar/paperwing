/**
 * Fill & Sign's "Add a signature" (and "Add initials") dialog, in place of
 * the one in BentoPDF's PDF.js viewer: Type (with BentoPDF's font and colour
 * choices), Draw (with its thickness) or Image, a description, Clear, and
 * "Save this signature" (up to 5 saved). The signing page (src/sign/) uses
 * it too, without what only the app keeps (the description, saving).
 */
import { colorPicker, normalizeHex } from '../../color-picker';
import { icon } from '../../icons';
import { showModal } from '../../modal';
import { el } from '../dom';
import {
  imageTypes,
  inkFromImage,
  inkFromText,
  inkView,
  SIGN_FONTS,
  signFont,
  type Ink,
  type SigKind,
} from './sign-pdf-ink';

export interface SigChoice {
  ink: Ink;
  description: string;
  /** The colour it's placed in */
  color: string;
  save: boolean;
  /** What was typed, if it was */
  text?: string;
}

type Tab = 'type' | 'draw' | 'image';

const WORDS: Record<
  SigKind,
  {
    title: string;
    typePlaceholder: string;
    drawHint: string;
    description: string;
    save: string;
    full: string;
  }
> = {
  signature: {
    title: 'Add a signature',
    typePlaceholder: 'Type your signature',
    drawHint: 'Draw your signature here',
    description: 'Signature',
    save: 'Save this signature',
    full: 'You can save up to 5 signatures. Remove one to save another.',
  },
  initials: {
    title: 'Add initials',
    typePlaceholder: 'Type your initials',
    drawHint: 'Draw your initials here',
    description: 'Initials',
    save: 'Save these initials',
    full: 'You can save up to 5 sets of initials. Remove one to save another.',
  },
};

let uid = 0;

/** Ink placed when no colour was picked: black, as BentoPDF places it */
export const DEFAULT_INK = '#000000';

/** The last font picked, for next time */
let lastFont = 'cursive';

export interface SigDialogOptions {
  /** There's room to save another; undefined where nothing is saved (no
   *  "Save this signature", and no description) */
  canSave?: boolean;
  /** Typed to start with (the signer's name) */
  text?: string;
  /** Whether a picture can be used (default true) */
  images?: boolean;
}

export function signatureDialog(
  kind: SigKind,
  popover: (anchor: HTMLElement, content: HTMLElement) => void,
  { canSave, text = '', images = true }: SigDialogOptions
): Promise<SigChoice | null> {
  return new Promise((resolve) => {
    const words = WORDS[kind];
    const id = `fs-dlg-${++uid}`;
    let tab: Tab = 'type';
    /** A colour picked (until then the theme's ink shows, and black is
     *  placed) */
    let picked: string | null = null;
    let busy = false;
    const descriptions: Record<Tab, { value: string; auto: boolean }> = {
      type: { value: '', auto: true },
      draw: { value: '', auto: true },
      image: { value: '', auto: true },
    };

    /* Tabs */
    const tabs: Record<Tab, HTMLButtonElement> = {
      type: tabBtn('type', 'Type'),
      draw: tabBtn('draw', 'Draw'),
      image: tabBtn('image', 'Image'),
    };
    function tabBtn(t: Tab, label: string) {
      return el(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'tp-seg-btn',
          id: `${id}-tab-${t}`,
          'aria-controls': `${id}-panel-${t}`,
        },
        label
      );
    }
    const tablist = el(
      'div',
      { class: 'tp-seg fs-tabs', role: 'tablist', 'aria-label': 'How' },
      tabs.type,
      tabs.draw,
      images && tabs.image
    );

    /* Type */
    const typeInput = el('input', {
      type: 'text',
      class: 'fs-type-input',
      placeholder: words.typePlaceholder,
      'aria-label': words.typePlaceholder,
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const fontSelect = el('select', {
      class: 'pref-select fs-font',
      id: `${id}-font`,
    });
    for (const f of SIGN_FONTS)
      fontSelect.append(
        el(
          'option',
          { value: f.value },
          f.value === 'cursive' ? `${f.label} (default)` : f.label
        )
      );
    fontSelect.value = lastFont;
    // (a Colour button on Type, and on Image for a picture that takes one:
    // one colour, for whichever is added)
    const colourButton = (bid: string) =>
      el(
        'button',
        {
          type: 'button',
          class: 'pref-select tp-color fs-color',
          id: bid,
          'aria-haspopup': 'dialog',
        },
        el('span', { class: 'tp-swatch' }),
        el('span', { class: 'tp-color-hex' })
      );
    const colorBtn = colourButton(`${id}-colour`);
    const imageColorBtn = colourButton(`${id}-image-colour`);
    const typePanel = el(
      'div',
      {
        class: 'fs-panel',
        role: 'tabpanel',
        id: `${id}-panel-type`,
        'aria-labelledby': `${id}-tab-type`,
      },
      el('div', { class: 'fs-pad' }, typeInput),
      el(
        'div',
        { class: 'fs-row' },
        el(
          'label',
          { class: 'fs-row-field', for: `${id}-font` },
          el('span', { class: 'tp-label' }, 'Font'),
          fontSelect
        ),
        el(
          'label',
          { class: 'fs-row-field', for: `${id}-colour` },
          el('span', { class: 'tp-label' }, 'Colour'),
          colorBtn
        )
      )
    );

    /* Draw */
    const NS = 'http://www.w3.org/2000/svg';
    const drawSvg = document.createElementNS(NS, 'svg');
    drawSvg.classList.add('fs-draw');
    drawSvg.setAttribute('role', 'img');
    drawSvg.setAttribute('aria-label', words.drawHint);
    const drawHint = el('span', { class: 'fs-pad-hint' }, words.drawHint);
    const thickness = el('input', {
      type: 'range',
      class: 'tp-range',
      id: `${id}-thick`,
      min: '1',
      max: '5',
      step: '1',
      value: '1',
    });
    const thickOut = el(
      'output',
      { class: 'tp-range-value', for: `${id}-thick` },
      '1'
    );
    const drawPanel = el(
      'div',
      {
        class: 'fs-panel',
        role: 'tabpanel',
        id: `${id}-panel-draw`,
        'aria-labelledby': `${id}-tab-draw`,
      },
      el('div', { class: 'fs-pad fs-pad-draw' }, drawSvg, drawHint),
      el(
        'div',
        { class: 'fs-row' },
        el(
          'label',
          { class: 'fs-row-field fs-grow', for: `${id}-thick` },
          el('span', { class: 'tp-label' }, 'Thickness'),
          el('span', { class: 'tp-range-row' }, thickness, thickOut)
        )
      )
    );
    let drawn: {
      width: number;
      height: number;
      curves: number[][];
    } | null = null;
    let drawPath: SVGPathElement | null = null;

    /* Image */
    const fileInput = el('input', { type: 'file', hidden: true });
    void imageTypes().then((t) => (fileInput.accept = t.join(',')));
    const chooseBtn = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Choose an image…'
    );
    const imageEmpty = el(
      'div',
      { class: 'fs-image-empty' },
      el('span', { class: 'fs-pad-hint' }, 'Drop an image here'),
      chooseBtn
    );
    const imagePreview = el('div', { class: 'fs-image-preview' });
    imagePreview.hidden = true;
    const imagePad = el(
      'div',
      { class: 'fs-pad fs-pad-image' },
      imageEmpty,
      imagePreview,
      fileInput
    );
    const imageColour = el(
      'div',
      { class: 'fs-row' },
      el(
        'label',
        { class: 'fs-row-field', for: imageColorBtn.id },
        el('span', { class: 'tp-label' }, 'Colour'),
        imageColorBtn
      )
    );
    imageColour.hidden = true;
    const ownColours = el(
      'p',
      { class: 'pd-hint fs-image-note' },
      'This image has more than one colour, so it keeps its own colours.'
    );
    ownColours.hidden = true;
    const imagePanel = el(
      'div',
      {
        class: 'fs-panel',
        role: 'tabpanel',
        id: `${id}-panel-image`,
        'aria-labelledby': `${id}-tab-image`,
      },
      imagePad,
      imageColour,
      ownColours
    );
    let imageInk: Ink | null = null;
    const error = el('p', { class: 'fs-error', role: 'alert' });
    error.hidden = true;
    const IMAGE_ERROR = "Couldn't use this image. Try another one.";
    const showError = (text = IMAGE_ERROR) => {
      error.textContent = text;
      error.hidden = false;
    };

    /* Description, save */
    const desc = el('input', {
      type: 'text',
      class: 'dlg-input',
      id: `${id}-desc`,
      autocomplete: 'off',
    });
    const clearDesc = el(
      'button',
      {
        type: 'button',
        class: 'fs-clear-desc',
        title: 'Clear description',
        'aria-label': 'Clear description',
      },
      icon('close', 14)
    );
    const keeps = canSave !== undefined;
    const full = canSave === false;
    const save = el('input', { type: 'checkbox', id: `${id}-save` });
    save.checked = keeps && !full;
    save.disabled = full;
    const fullNote = el('p', { class: 'pd-hint' }, words.full);
    fullNote.hidden = !full;

    /* Actions */
    const clearBtn = el(
      'button',
      { type: 'button', class: 'quiet-btn' },
      'Clear'
    );
    const cancelBtn = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Cancel'
    );
    const addBtn = el('button', { type: 'button', class: 'accent-btn' }, 'Add');

    const panels: Record<Tab, HTMLElement> = {
      type: typePanel,
      draw: drawPanel,
      image: imagePanel,
    };
    const heading = el('h2', { id: `${id}-title` }, words.title);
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
      { class: 'dlg fs-dialog', role: 'dialog', 'aria-labelledby': heading.id },
      el('div', { class: 'dlg-head' }, heading, closeX),
      el(
        'div',
        { class: 'dlg-body' },
        tablist,
        typePanel,
        drawPanel,
        imagePanel,
        error,
        keeps &&
          el(
            'div',
            { class: 'fs-desc-field' },
            el('label', { class: 'tp-label', for: desc.id }, 'Description'),
            el('div', { class: 'fs-desc' }, desc, clearDesc)
          ),
        keeps &&
          el(
            'label',
            { class: 'pd-check', for: save.id },
            save,
            el('span', {}, words.save)
          ),
        keeps && fullNote,
        el('div', { class: 'dlg-actions' }, clearBtn, cancelBtn, addBtn)
      )
    );
    const backdrop = el('div', { class: 'dlg-backdrop' }, dialog);

    /* Behaviour */
    const ink = () => (picked ? picked : 'var(--text)');
    const paintColour = () => {
      const shown =
        picked ??
        normalizeHex(
          getComputedStyle(document.documentElement)
            .getPropertyValue('--text')
            .trim()
        ) ??
        DEFAULT_INK;
      for (const b of [colorBtn, imageColorBtn]) {
        b.querySelector<HTMLElement>('.tp-swatch')!.style.background = shown;
        b.querySelector('.tp-color-hex')!.textContent = shown.toUpperCase();
      }
      typeInput.style.color = ink();
      // (styles, not attributes: the theme's ink is a CSS variable)
      if (drawPath) drawPath.style.stroke = ink();
      const tinted = imagePreview.querySelector<HTMLElement>('.is-tinted');
      if (tinted) tinted.style.backgroundColor = ink();
    };
    const hasContent = () =>
      tab === 'type'
        ? !!typeInput.value.trim()
        : tab === 'draw'
          ? !!drawn?.curves.length
          : !!imageInk;
    const update = () => {
      const on = hasContent() && !busy;
      addBtn.disabled = !on;
      clearDesc.disabled = !desc.value;
    };
    const setDesc = (value: string, auto: boolean) => {
      desc.value = value;
      descriptions[tab] = { value, auto };
      update();
    };

    const showTab = (t: Tab, focus = false) => {
      descriptions[tab].value = desc.value;
      tab = t;
      for (const k of Object.keys(tabs) as Tab[]) {
        const on = k === t;
        tabs[k].classList.toggle('is-on', on);
        tabs[k].setAttribute('aria-selected', String(on));
        tabs[k].tabIndex = on ? 0 : -1;
        panels[k].hidden = !on;
      }
      desc.value = descriptions[t].value;
      error.hidden = true;
      update();
      if (focus) tabs[t].focus();
    };
    for (const k of Object.keys(tabs) as Tab[])
      tabs[k].addEventListener('click', () => showTab(k));
    tablist.addEventListener('keydown', (e) => {
      const order: Tab[] = images
        ? ['type', 'draw', 'image']
        : ['type', 'draw'];
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      showTab(
        order[(order.indexOf(tab) + step + order.length) % order.length],
        true
      );
    });

    // Type
    const applyFont = async () => {
      lastFont = fontSelect.value;
      typeInput.style.fontFamily = await signFont(fontSelect.value);
    };
    fontSelect.addEventListener('change', () => void applyFont());
    void applyFont();
    typeInput.addEventListener('input', () => {
      if (descriptions.type.auto) setDesc(typeInput.value, true);
      update();
    });
    for (const b of [colorBtn, imageColorBtn])
      b.addEventListener('click', () => {
        const pick = colorPicker(picked ?? DEFAULT_INK, (c) => {
          picked = normalizeHex(c) ?? c;
          paintColour();
        });
        popover(b, pick);
        pick.querySelector<HTMLElement>('[role="slider"]')?.focus();
      });

    // Draw (as PDF.js's: points in the drawing area's pixels)
    const drawD = () =>
      (drawn?.curves ?? [])
        .map((c) => {
          let d = `M${c[0]} ${c[1]}`;
          for (let i = 2; i + 1 < c.length; i += 2) d += `L${c[i]} ${c[i + 1]}`;
          if (c.length === 2) d += `L${c[0]} ${c[1]}`;
          return d;
        })
        .join('');
    drawSvg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      drawSvg.setPointerCapture(e.pointerId);
      const r = drawSvg.getBoundingClientRect();
      const at = (ev: PointerEvent): [number, number] => [
        Math.round(Math.max(0, Math.min(r.width, ev.clientX - r.left))),
        Math.round(Math.max(0, Math.min(r.height, ev.clientY - r.top))),
      ];
      if (!drawn) {
        drawn = { width: r.width, height: r.height, curves: [] };
        drawPath = document.createElementNS(NS, 'path');
        drawPath.setAttribute('fill', 'none');
        drawPath.setAttribute('stroke-linecap', 'round');
        drawPath.setAttribute('stroke-linejoin', 'round');
        drawPath.setAttribute('stroke-width', thickness.value);
        drawSvg.append(drawPath);
        drawHint.hidden = true;
        paintColour();
        if (!desc.value) setDesc(words.description, true);
      }
      const points = at(e);
      drawn.curves.push(points);
      drawPath!.setAttribute('d', drawD());
      update();
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const [x, y] = at(ev);
        if (x === points.at(-2) && y === points.at(-1)) return;
        points.push(x, y);
        drawPath!.setAttribute('d', drawD());
      };
      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        drawSvg.removeEventListener('pointermove', move);
        drawSvg.removeEventListener('pointerup', up);
        drawSvg.removeEventListener('pointercancel', up);
      };
      drawSvg.addEventListener('pointermove', move);
      drawSvg.addEventListener('pointerup', up);
      drawSvg.addEventListener('pointercancel', up);
    });
    thickness.addEventListener('input', () => {
      thickOut.textContent = thickness.value;
      drawPath?.setAttribute('stroke-width', thickness.value);
    });

    // Image
    const useImage = async (file: File | undefined) => {
      error.hidden = true;
      if (!file) return;
      const types = await imageTypes();
      if (!types.includes(file.type)) {
        showError();
        return;
      }
      busy = true;
      imagePad.classList.add('is-busy');
      update();
      try {
        const found = await inkFromImage(file);
        if (!found) throw new Error('nothing found on the image');
        imageInk = found;
        imagePreview.replaceChildren(inkView(found, DEFAULT_INK));
        paintColour();
        imagePreview.hidden = false;
        imageEmpty.hidden = true;
        // (one colour of ink takes the colour chosen; more keep theirs)
        const tint = !!found.image?.tint;
        imageColour.hidden = !tint;
        ownColours.hidden = tint;
        // (another image chosen: its name, unless one was typed)
        if (!desc.value || descriptions.image.auto) setDesc(file.name, true);
      } catch (err) {
        console.warn('Fill & Sign: image signature', err);
        showError();
      } finally {
        busy = false;
        imagePad.classList.remove('is-busy');
        update();
      }
    };
    chooseBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      void useImage(fileInput.files?.[0]);
      fileInput.value = '';
    });
    imagePad.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      imagePad.classList.add('is-over');
    });
    imagePad.addEventListener('dragleave', () =>
      imagePad.classList.remove('is-over')
    );
    imagePad.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      imagePad.classList.remove('is-over');
      void useImage(e.dataTransfer.files[0]);
    });

    // Description
    desc.addEventListener('input', () => {
      descriptions[tab] = {
        value: desc.value,
        auto: tab === 'type' && desc.value === typeInput.value,
      };
      update();
    });
    clearDesc.addEventListener('click', () => {
      setDesc('', false);
      desc.focus();
    });

    // Clear: this tab starts again
    clearBtn.addEventListener('click', () => {
      if (tab === 'type') {
        typeInput.value = '';
        typeInput.focus();
      } else if (tab === 'draw') {
        drawn = null;
        drawPath?.remove();
        drawPath = null;
        drawHint.hidden = false;
        thickness.value = '1';
        thickOut.textContent = '1';
      } else {
        imageInk = null;
        imagePreview.replaceChildren();
        imagePreview.hidden = true;
        imageEmpty.hidden = false;
        imageColour.hidden = true;
        ownColours.hidden = true;
      }
      error.hidden = true;
      setDesc('', true);
    });

    const finish = (value: SigChoice | null) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.dlg-backdrop');
      if (all[all.length - 1] !== backdrop) return;
      // (the colour picker over it closes first)
      if (document.querySelector('#popover-layer .popover')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      finish(null);
    };
    document.addEventListener('keydown', onKey, true);
    cancelBtn.addEventListener('click', () => finish(null));
    closeX.addEventListener('click', () => finish(null));
    addBtn.addEventListener('click', async () => {
      if (!hasContent() || busy) return;
      let made: Ink | null = null;
      if (tab === 'type') {
        busy = true;
        update();
        try {
          made = await inkFromText(typeInput.value.trim(), fontSelect.value);
        } catch (err) {
          console.warn('Fill & Sign: typed signature', err);
        }
        busy = false;
        update();
      } else if (tab === 'draw' && drawn) {
        made = {
          areContours: false,
          curves: drawn.curves,
          width: drawn.width,
          height: drawn.height,
          thickness: Number(thickness.value),
        };
      } else made = imageInk;
      if (!made) {
        showError(
          tab === 'type'
            ? `Couldn't make ${kind === 'signature' ? 'a signature' : 'initials'} from this text. Try another font.`
            : IMAGE_ERROR
        );
        return;
      }
      finish({
        ink: made,
        description: desc.value.trim() || words.description,
        color: picked ?? DEFAULT_INK,
        save: save.checked && !save.disabled,
        ...(tab === 'type' ? { text: typeInput.value.trim() } : {}),
      });
    });

    if (text) {
      typeInput.value = text;
      descriptions.type.value = text;
    }
    showTab('type');
    paintColour();
    showModal(backdrop);
    typeInput.focus();
  });
}
