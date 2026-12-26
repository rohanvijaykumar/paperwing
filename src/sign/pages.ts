/**
 * The signing page: the document's pages, with its fields ready to fill in.
 * The fields are PDF.js's own (its annotation layer, which keeps what's
 * typed for saving) in the app's look (form-layer.css), and a button for
 * each signature. Pages near the screen are drawn, the others let go.
 */
import '../acro/form-layer.css';
import { el } from '../acro/tools/dom';
import { inkView, type Ink } from '../acro/tools/custom/sign-pdf-ink';
import { tabSort } from '../acro/tab-order';
import { answer, rulesOf, type Answer, type Rules } from './answers';
import type { SignField, Widget } from './fields';
import { pdfjs, type OpenedPdf } from './pdf';

/** No page is drawn with more pixels than phones allow a canvas */
const MAX_PIXELS = 16_000_000;
/** Pages are no wider than this on the screen */
const MAX_WIDTH = 920;

export interface PagesHost {
  /** A signature or initials field was pressed */
  sign(field: SignField, widget: Widget, button: HTMLElement): void;
  /** What's in the fields changed (`field`: the one typed in) */
  changed(field: SignField | null): void;
  /** The signer went to this field */
  entered(field: SignField): void;
  /** …and left it */
  left(field: SignField): void;
  /** Someone else signs here: what it says */
  owner(field: SignField): string;
}

/** Labels that say nothing the field doesn't */
const PLAIN = /^(text field|text|dropdown|optionlist|list|date)( \d+)?$/i;

interface PageView {
  index: number;
  el: HTMLElement;
  /** Points, as shown */
  width: number;
  height: number;
  canvas: HTMLCanvasElement | null;
  /** The scale it's drawn at (0: not drawn) */
  drawn: number;
  drawing: { cancel(): void } | null;
  text: boolean;
}

export class Pages {
  readonly el = el('div', { class: 'sp-pages' });
  private views: PageView[] = [];
  private near = new Set<PageView>();
  private seen: IntersectionObserver;
  private sized: ResizeObserver;
  private byId = new Map<string, SignField>();
  /** Tab goes through the fields as they're read, signatures too (they're
   *  in a layer of their own), then to the rest of the page */
  private tab = new Map<string, number>();
  private signButtons = new Map<string, HTMLButtonElement>();
  private boxes = new Map<string, HTMLInputElement | HTMLSelectElement>();
  private rules = new Map<string, Rules>();
  /** What was typed in a field that shows it another way (a number's
   *  commas, a currency) */
  private typed = new Map<string, string>();
  private hidden = new Set<string>();
  private flag = el(
    'button',
    { type: 'button', class: 'sp-flag', tabindex: '-1', hidden: true },
    el('span', {})
  );
  private flagged: Widget | null = null;
  private closed = false;
  private redraw = 0;
  private paused = false;

  constructor(
    private doc: OpenedPdf,
    private fields: SignField[],
    private host: PagesHost
  ) {
    for (const f of fields) {
      for (const w of f.widgets) this.byId.set(w.id, f);
      if (f.kind === 'text')
        this.rules.set(
          f.name,
          rulesOf(
            f.widgets[0].actions ?? null,
            f.format || f.widgets[0].dateFormat
          )
        );
    }
    for (let n = 0; n < doc.pages.length; n++)
      for (const w of tabSort(
        doc.widgets.filter((x) => x.page === n),
        (x) => x.box,
        'R'
      ))
        this.tab.set(w.id, this.tab.size + 1);
    this.seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const view = this.views.find((v) => v.el === e.target);
          if (!view) continue;
          if (e.isIntersecting) this.near.add(view);
          else {
            this.near.delete(view);
            this.letGo(view);
          }
        }
        this.draw();
      },
      { rootMargin: '100% 0px' }
    );
    this.sized = new ResizeObserver(() => this.fit());
  }

  async show(): Promise<void> {
    const count = this.doc.pages.length;
    for (const [index, page] of this.doc.pages.entries()) {
      const { width, height } = page.getViewport({ scale: 1 });
      const view: PageView = {
        index,
        el: el('section', {
          class: 'sp-page',
          'aria-label': `Page ${index + 1} of ${count}`,
        }),
        width,
        height,
        canvas: null,
        drawn: 0,
        drawing: null,
        text: false,
      };
      this.views.push(view);
      this.el.append(view.el);
    }
    this.fit();
    for (const index of this.doc.annotations.keys())
      await this.addFields(this.views[index]);
    for (const v of this.views) this.seen.observe(v.el);
    this.sized.observe(this.el);
  }

  close() {
    this.closed = true;
    this.seen.disconnect();
    this.sized.disconnect();
    for (const v of this.views) this.letGo(v);
    this.el.remove();
  }

  // ---- drawing ----

  /** How wide the pages are (measured once for all of them: asking again
   *  after each one is sized has them all laid out each time) */
  private room = MAX_WIDTH;
  private scaleOf = (v: PageView) => this.room / v.width;

  private fit() {
    this.room = Math.min(this.el.clientWidth || MAX_WIDTH, MAX_WIDTH);
    for (const v of this.views) {
      const scale = this.scaleOf(v);
      v.el.style.width = `${v.width * scale}px`;
      v.el.style.height = `${v.height * scale}px`;
      v.el.style.setProperty('--scale-factor', String(scale));
      v.el.style.setProperty('--total-scale-factor', String(scale));
    }
    this.placeFlag();
    clearTimeout(this.redraw);
    this.redraw = window.setTimeout(() => this.draw(), 80);
  }

  private draw() {
    if (this.closed || this.paused) return;
    for (const v of this.near) void this.drawPage(v);
  }

  /** Stops drawing for a while (what's drawn stays) */
  pause(on: boolean) {
    this.paused = on;
    if (on) {
      for (const v of this.views)
        if (v.drawing) {
          v.drawing.cancel();
          v.drawing = null;
          v.drawn = 0;
        }
    } else this.draw();
  }

  private async drawPage(v: PageView) {
    const shown = this.scaleOf(v);
    const dense = Math.min(
      shown * Math.max(1, window.devicePixelRatio || 1),
      Math.sqrt(MAX_PIXELS / (v.width * v.height))
    );
    if (Math.abs(v.drawn - dense) < 0.001) return;
    v.drawing?.cancel();
    v.drawn = dense;
    const page = this.doc.pages[v.index];
    const viewport = page.getViewport({ scale: dense });
    const canvas = el('canvas', { class: 'sp-canvas', 'aria-hidden': 'true' });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const task = page.render({
      canvas,
      viewport,
      // (the fields are drawn by the layer over it)
      annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS,
    });
    v.drawing = task;
    try {
      await task.promise;
    } catch (err) {
      if ((err as Error)?.name !== 'RenderingCancelledException') {
        console.error(err);
        v.drawn = 0;
      }
      canvas.width = canvas.height = 0;
      return;
    }
    if (v.drawing !== task || this.closed) return;
    v.drawing = null;
    if (v.canvas) {
      v.canvas.replaceWith(canvas);
      v.canvas.width = v.canvas.height = 0;
    } else v.el.prepend(canvas);
    v.canvas = canvas;
    if (!v.text) {
      v.text = true;
      await this.addText(v).catch((err) => console.warn('text', err));
    }
  }

  private letGo(v: PageView) {
    v.drawing?.cancel();
    v.drawing = null;
    v.drawn = 0;
    if (v.canvas) {
      v.canvas.width = v.canvas.height = 0;
      v.canvas.remove();
      v.canvas = null;
    }
  }

  /** The page's words, to select and for screen readers */
  private async addText(v: PageView) {
    const page = this.doc.pages[v.index];
    const div = el('div', { class: 'textLayer' });
    v.canvas!.after(div);
    await new pdfjs.TextLayer({
      textContentSource: page.streamTextContent({
        includeMarkedContent: true,
        disableNormalization: true,
      }),
      container: div,
      viewport: page.getViewport({ scale: 1 }),
    }).render();
  }

  // ---- the fields ----

  private async addFields(v: PageView) {
    const page = this.doc.pages[v.index];
    const viewport = page.getViewport({ scale: 1, dontFlip: true });
    const div = el('div', { class: 'pwf-layer is-highlight sp-fields' });
    // (the layer lies as the page is stored, then turns with it)
    const turned = viewport.rotation % 180 !== 0;
    div.style.setProperty('--sp-w', `${turned ? v.height : v.width}px`);
    div.style.setProperty('--sp-h', `${turned ? v.width : v.height}px`);
    v.el.append(div);
    const layer = new pdfjs.AnnotationLayer({
      div,
      page,
      viewport,
      annotationStorage: this.doc.pdf.annotationStorage,
      linkService: NO_LINKS,
      accessibilityManager: null,
      annotationCanvasMap: null,
      annotationEditorUIManager: null,
      structTreeLayer: null,
      commentManager: null,
    } as any);
    await layer.render({
      annotations: (this.doc.annotations.get(v.index) ?? []).filter(
        (a) => a.subtype === 'Widget' && !a.pushButton
      ),
      renderForms: true,
      enableScripting: false,
      hasJSActions: false,
      fieldObjects: await this.doc.pdf.getFieldObjects(),
    } as any);
    this.wire(div);

    const signs = el('div', { class: 'pwf-layer is-highlight sp-signs' });
    for (const f of this.fields)
      for (const w of f.widgets) {
        if (w.kind !== 'signature' || w.page !== v.index) continue;
        const at = el('div', { class: 'pwf-sig' });
        at.style.left = `${(100 * w.box.x) / v.width}%`;
        at.style.top = `${(100 * w.box.y) / v.height}%`;
        at.style.width = `${(100 * w.box.width) / v.width}%`;
        at.style.height = `${(100 * w.box.height) / v.height}%`;
        const button = el('button', {
          type: 'button',
          class: 'pwf-sign sp-sign',
          'data-field': f.name,
          disabled: f.locked || !!w.signed,
        });
        button.addEventListener('click', () => this.host.sign(f, w, button));
        button.addEventListener('focus', () => this.host.entered(f));
        button.tabIndex = this.tab.get(w.id) ?? 0;
        at.append(button);
        signs.append(at);
        this.signButtons.set(w.id, button);
        this.drawSignature(f, w, null);
      }
    v.el.append(signs);
  }

  private wire(layer: HTMLElement) {
    for (const box of layer.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >('[data-element-id]')) {
      this.boxes.set(
        box.dataset.elementId!,
        box as HTMLInputElement | HTMLSelectElement
      );
      const f = this.byId.get(box.dataset.elementId!);
      if (!f) continue;
      if (f.locked) box.disabled = true;
      box.tabIndex = this.tab.get(box.dataset.elementId!) ?? 0;
      const more = f.kind === 'radio' ? `, ${box.getAttribute('value')}` : '';
      if (!box.getAttribute('aria-label'))
        box.setAttribute('aria-label', `${f.label}${more}`);
      box.addEventListener('focus', () => this.host.entered(f));
      const changed = () => this.host.changed(f);
      box.addEventListener('input', () => {
        this.typed.delete(f.name);
        changed();
      });
      box.addEventListener('change', changed);
      box.addEventListener('blur', () => {
        this.settle(f);
        this.host.left(f);
      });
      if (f.locked) {
        if (f.kind === 'text')
          (box as HTMLInputElement).placeholder = this.host.owner(f);
        continue;
      }
      const label = `${PLAIN.test(f.label) ? 'Type here' : f.label}${f.needed ? '' : ' (optional)'}`;
      if (f.kind === 'text') {
        (box as HTMLInputElement).placeholder = label;
        box.addEventListener('focus', () => this.unsettle(f));
      } else if (box instanceof HTMLSelectElement && !box.multiple) {
        // (PDF.js's own empty choice, until something is chosen)
        const none = box.options[0];
        if (none?.value === ' ')
          none.textContent = PLAIN.test(f.label)
            ? label.replace('Type here', 'Choose')
            : label;
      }
    }
    // (typing in a field mustn't bring up what was typed on other sites)
    for (const box of layer.querySelectorAll('input[type="text"]'))
      box.setAttribute('autocomplete', 'off');
  }

  /** A signature in its field, or the field waiting for one */
  drawSignature(
    f: SignField,
    w: Widget,
    placed: { ink: Ink; color: string } | null
  ) {
    const button = this.signButtons.get(w.id);
    if (!button) return;
    button.replaceChildren();
    button.classList.toggle('is-signed', !!placed || !!w.signed);
    if (placed) {
      const view = el('span', { class: 'sp-ink' });
      view.append(inkView(placed.ink, placed.color));
      button.append(view);
      button.setAttribute('aria-label', `${f.label}: signed. Change it`);
    } else if (w.signed) {
      button.setAttribute('aria-label', `${f.label}: signed`);
    } else if (f.locked) {
      const owner = this.host.owner(f);
      button.append(el('span', { class: 'sp-here' }, owner));
      button.setAttribute('aria-label', `${f.label}: ${owner}`);
    } else {
      button.append(
        el(
          'span',
          { class: 'sp-here', 'aria-hidden': 'true' },
          f.role === 'initials'
            ? 'Initials'
            : matchMedia('(pointer: coarse)').matches
              ? 'Tap to sign'
              : 'Click to sign',
          f.needed ? el('b', {}, ' *') : ' (optional)'
        )
      );
      button.setAttribute(
        'aria-label',
        `${f.label}${f.needed ? ', required' : ''}: ${
          f.role === 'initials' ? 'add your initials' : 'sign here'
        }`
      );
    }
  }

  private boxOf = (id: string) => this.boxes.get(id) ?? null;

  /** Puts text in a field (and everywhere it shows) */
  setText(f: SignField, value: string) {
    const box = this.boxOf(f.widgets[0].id);
    if (!box || this.value(f) === value) return;
    this.unsettle(f);
    const max = (box as HTMLInputElement).maxLength;
    box.value = max > 0 ? value.slice(0, max) : value;
    box.dispatchEvent(new Event('input'));
    if (document.activeElement !== box) this.settle(f);
  }

  /** What's typed, put as the sender wants it, now that the signer has left
   *  the field: "1200" shows as "$1,200.00", and is kept as 1200 */
  private settle(f: SignField) {
    const rules = this.rules.get(f.name);
    const box = this.boxOf(f.widgets[0].id);
    if (!rules || !box || this.typed.has(f.name)) return;
    const a = answer(box.value, rules, f.role);
    if (a.problem || (a.value === box.value && a.shown === box.value)) return;
    this.typed.set(f.name, a.value);
    for (const w of f.widgets) {
      this.doc.pdf.annotationStorage.setValue(w.id, {
        value: a.value,
        formattedValue: a.shown,
      });
      const at = this.boxOf(w.id);
      if (at) at.value = a.shown;
    }
  }

  /** …and as it was typed, to change it */
  private unsettle(f: SignField) {
    const value = this.typed.get(f.name);
    if (value === undefined) return;
    this.typed.delete(f.name);
    for (const w of f.widgets) {
      this.doc.pdf.annotationStorage.setValue(w.id, {
        value,
        formattedValue: null,
      });
      const at = this.boxOf(w.id);
      if (at) at.value = value;
    }
  }

  /** What's typed in a field, and what's wrong with it */
  answer(f: SignField): Answer {
    const value = this.value(f);
    const rules = this.rules.get(f.name);
    return rules ? answer(value, rules, f.role) : { value, shown: value };
  }

  /** Whether the signer is typing in it */
  typing(f: SignField): boolean {
    const at = document.activeElement as HTMLElement | null;
    return (
      f.kind === 'text' &&
      !!at?.dataset.elementId &&
      this.byId.get(at.dataset.elementId) === f
    );
  }

  /** Empties a field */
  clear(f: SignField) {
    if (f.kind === 'text') return this.setText(f, '');
    for (const w of f.widgets) {
      const box = this.boxOf(w.id);
      if (box instanceof HTMLInputElement && box.checked) {
        box.checked = false;
        box.dispatchEvent(new Event('change'));
        this.doc.pdf.annotationStorage.setValue(w.id, { value: false });
      } else if (box instanceof HTMLSelectElement) {
        const none = [...box.options].find((o) => !o.value.trim());
        box.selectedIndex = none ? none.index : -1;
        this.doc.pdf.annotationStorage.setValue(w.id, {
          value: box.multiple ? [] : '',
        });
      }
    }
  }

  /** Whether a field shows (one that's only asked for sometimes) */
  setAsked(f: SignField, on: boolean) {
    if (on !== this.hidden.has(f.name)) return;
    if (on) this.hidden.delete(f.name);
    else this.hidden.add(f.name);
    for (const w of f.widgets) {
      const at =
        this.signButtons.get(w.id)?.parentElement ??
        this.boxOf(w.id)?.closest('section');
      if (at) (at as HTMLElement).hidden = !on;
    }
  }

  /** How each field looks: filled in, or something wrong with it */
  states(filled: (f: SignField) => boolean, wrong: (f: SignField) => boolean) {
    for (const f of this.fields) {
      const [is, bad] = [filled(f), wrong(f)];
      for (const w of f.widgets) {
        const at =
          this.signButtons.get(w.id) ?? this.boxOf(w.id)?.closest('section');
        at?.classList.toggle('is-filled', is && !bad);
        at?.classList.toggle('is-wrong', bad);
        if (f.kind !== 'signature')
          this.boxOf(w.id)?.setAttribute('aria-invalid', String(bad));
      }
    }
  }

  /** The pointer beside the next field ("Sign here"); null: none */
  point(w: Widget | null, text = '', press?: () => void) {
    this.flagged = w;
    this.flag.hidden = !w;
    if (!w) return;
    this.flag.firstElementChild!.textContent = text;
    this.flag.onclick = press ?? null;
    const page = this.views[w.page].el;
    if (this.flag.parentElement !== page) page.append(this.flag);
    this.placeFlag();
  }

  private placeFlag() {
    const w = this.flagged;
    const v = w && this.views[w.page];
    if (!v) return;
    const scale = this.scaleOf(v);
    const width = this.flag.offsetWidth;
    // (left of the field; over it, or under it, where there's no room)
    const beside = w.box.x * scale >= width + 6;
    const over = w.box.y * scale >= this.flag.offsetHeight + 8;
    this.flag.dataset.at = beside ? 'left' : over ? 'over' : 'under';
    const x = Math.min(w.box.x * scale, Math.max(0, v.width * scale - width));
    Object.assign(this.flag.style, {
      left: beside ? `${w.box.x * scale - width - 4}px` : `${x}px`,
      top: beside
        ? `${(w.box.y + w.box.height / 2) * scale}px`
        : over
          ? `${w.box.y * scale - this.flag.offsetHeight - 6}px`
          : `${(w.box.y + w.box.height) * scale + 6}px`,
    });
  }

  /** What's in a field: text, or whether it's ticked or chosen */
  value(f: SignField): string {
    if (f.kind === 'checkbox' || f.kind === 'radio') {
      const on = f.widgets.find(
        (w) => (this.boxOf(w.id) as HTMLInputElement | null)?.checked
      );
      return on ? on.choice || 'on' : '';
    }
    const typed = this.typed.get(f.name);
    if (typed !== undefined) return typed.trim();
    return this.boxOf(f.widgets[0].id)?.value.trim() ?? '';
  }

  /** Marks the field the signer is on, wherever it shows */
  mark(f: SignField | null) {
    for (const x of this.el.querySelectorAll('.is-current'))
      x.classList.remove('is-current');
    for (const w of f?.widgets ?? [])
      (
        this.signButtons.get(w.id) ?? this.boxOf(w.id)?.parentElement
      )?.classList.add('is-current');
  }

  /** Brings a field to the middle of the screen, ready to fill in */
  goTo(f: SignField, w = f.widgets[0]) {
    const target = this.signButtons.get(w.id) ?? this.boxOf(w.id);
    if (!target) return;
    target.focus({ preventScroll: true });
    // (straight to one far away: the pages in between needn't be drawn)
    const far = Math.abs(target.getBoundingClientRect().top) > 3 * innerHeight;
    const calm = far || matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: calm ? 'auto' : 'smooth',
    });
  }
}

/** PDF.js asks a viewer about links: there are none here */
const NO_LINKS = {
  externalLinkEnabled: false,
  isInPresentationMode: false,
  eventBus: null as null,
  getDestinationHash: () => '',
  getAnchorUrl: () => '',
  addLinkAttributes() {},
  executeNamedAction() {},
  executeSetOCGState() {},
};
