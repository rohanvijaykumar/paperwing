/**
 * Layers (BentoPDF's "PDF OCG", src/pages/pdf-layers.html,
 * logic/pdf-layers-page.ts) on Paperwing's viewer: a right Layers panel,
 * read when it opens. Each change (show or hide, add, add a sublayer,
 * delete) goes straight into the open document as one Ctrl+Z step, and the
 * page is drawn again, so a hidden layer disappears from it (BentoPDF never
 * redrew). Where things go: review/tool-audit/PLACEMENT.md, "Layers
 * (`pdf-layers`)". The layer edits themselves: pdf-layers-ocg.ts.
 */
import './pdf-layers.css';
import { PDFDocument } from 'pdf-lib';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import {
  addLayer,
  deleteLayer,
  readLayers,
  setVisibility,
  type Layer,
} from './pdf-layers-ocg';

const PANEL = 'layers';
const sessions = new Map<string, LayersSession>();

registerSidePanel({
  id: PANEL,
  label: 'Layers',
  icon: 'layers',
  available: (tabId) => sessions.has(tabId),
  render: (tabId) => {
    const s = sessions.get(tabId);
    // (the left panel's "Show the Layers panel" goes)
    if (s) queueMicrotask(() => s.drawLeft());
    return s?.root ?? el('div');
  },
  onClose: (tabId) => {
    const s = sessions.get(tabId);
    if (s) queueMicrotask(() => s.drawLeft());
  },
});

async function save(doc: PDFDocument): Promise<ArrayBuffer> {
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input, textarea, select');

class LayersSession {
  readonly root: HTMLElement;
  private layers: Layer[] = [];
  private state: 'loading' | 'ready' | 'error' | 'locked' = 'loading';
  private busy = false;
  private addingUnder: string | null = null;
  private loadToken = 0;
  private disposed = false;
  private offs: (() => void)[] = [];
  private listEl: HTMLUListElement;
  private statusEl: HTMLElement;
  private nameInput: HTMLInputElement;
  private addBtn: HTMLButtonElement;
  /** The left panel (drawLeft): what the document has, Show all / Hide
   *  all, and how the list is worked */
  readonly left: HTMLElement = el('div', { class: 'tp-body ly-left' });

  constructor(private host: CustomToolHost) {
    this.statusEl = el('p', { class: 'ly-status', role: 'status' });
    this.listEl = el('ul', { class: 'ly-list', 'aria-label': 'Layers' });
    this.listEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' || isTyping(e.target)) return;
      const key = (e.target as Element).closest<HTMLElement>('[data-key]')
        ?.dataset.key;
      const layer = this.layers.find((l) => l.key === key);
      if (!layer || layer.locked || layer.label) return;
      e.preventDefault();
      void this.remove(layer);
    });
    this.nameInput = el('input', {
      type: 'text',
      class: 'dlg-input',
      placeholder: 'New layer name',
      'aria-label': 'New layer name',
      autocomplete: 'off',
    });
    this.addBtn = el(
      'button',
      { type: 'button', class: 'pill-btn ly-add-btn', disabled: true },
      'Add layer'
    );
    this.nameInput.addEventListener('input', () => this.drawControls());
    this.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.add(this.nameInput.value, null);
      }
    });
    this.addBtn.addEventListener(
      'click',
      () => void this.add(this.nameInput.value, null)
    );
    this.root = el(
      'div',
      { class: 'ly' },
      this.statusEl,
      this.listEl,
      el('div', { class: 'ly-new' }, this.nameInput, this.addBtn)
    );
    this.offs.push(
      host.onDocChanged(() => {
        // (our own change is already what the panel shows)
        if (!this.busy) void this.load();
      })
    );
    this.draw();
  }

  /** Layers are read when the panel opens, and after other changes */
  async load(): Promise<void> {
    const token = ++this.loadToken;
    if (this.state !== 'ready') {
      this.state = 'loading';
      this.draw();
    }
    const bytes = await this.host.exportDoc();
    if (token !== this.loadToken || this.disposed) return;
    if (!bytes) {
      this.state = 'error';
      this.draw();
      return;
    }
    try {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      if (token !== this.loadToken || this.disposed) return;
      this.layers = readLayers(doc);
      this.state = 'ready';
    } catch (err) {
      if (token !== this.loadToken || this.disposed) return;
      console.error(err);
      this.state = /encrypt/i.test(String(err)) ? 'locked' : 'error';
      if (this.state === 'error') this.host.error("Couldn't read the layers.");
    }
    this.draw();
  }

  /** One change to the document's layers: one Undo step */
  private async change(
    fn: (doc: PDFDocument) => void,
    done: string,
    failed: string
  ): Promise<boolean> {
    if (this.busy || this.state !== 'ready') return false;
    this.busy = true;
    this.draw();
    let next: Layer[] | null = null;
    let ok = false;
    try {
      ok = await this.host.apply(
        async (bytes) => {
          const doc = await PDFDocument.load(bytes, { updateMetadata: false });
          fn(doc);
          next = readLayers(doc);
          return save(doc);
        },
        done,
        failed
      );
    } catch (err) {
      console.error(err);
    } finally {
      this.busy = false;
    }
    if (this.disposed) return ok;
    if (ok && next) {
      this.layers = next;
      this.draw();
    } else await this.load();
    return ok;
  }

  private async toggle(layer: Layer): Promise<void> {
    const on = !layer.on;
    await this.change(
      (doc) => setVisibility(doc, layer.key, on),
      '',
      "Couldn't change the layer"
    );
    this.focusRow(layer.key, '.ly-eye');
  }

  private async add(name: string, parent: string | null): Promise<void> {
    const clean = name.trim();
    if (!clean) return;
    const ok = await this.change(
      (doc) => void addLayer(doc, clean, parent),
      '',
      "Couldn't add the layer"
    );
    if (!ok) return;
    if (parent) {
      this.addingUnder = null;
      this.draw();
      this.focusRow(parent, '.ly-eye');
    } else {
      this.nameInput.value = '';
      this.drawControls();
      this.nameInput.focus();
    }
  }

  /** No question first: Undo brings it back */
  private async remove(layer: Layer): Promise<void> {
    const i = this.layers.indexOf(layer);
    const ok = await this.change(
      (doc) => deleteLayer(doc, layer.key),
      'Layer deleted',
      "Couldn't delete the layer"
    );
    if (!ok) return;
    const near = this.layers[Math.min(i, this.layers.length - 1)];
    if (near) this.focusRow(near.key, '.ly-eye, .ly-name');
    else this.nameInput.focus();
  }

  private focusRow(key: string, sel: string): void {
    this.listEl
      .querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)
      ?.querySelector<HTMLElement>(sel)
      ?.focus();
  }

  /* Drawing ------------------------------------------------------------- */

  private drawControls(): void {
    const ready = this.state === 'ready' && !this.busy;
    this.nameInput.disabled = this.state !== 'ready';
    this.addBtn.disabled = !ready || !this.nameInput.value.trim();
    this.root.classList.toggle('is-busy', this.busy);
    this.root.setAttribute('aria-busy', String(this.busy));
    this.drawLeft();
  }

  /** Every unlocked layer shown or hidden: one change, one Ctrl+Z step */
  private async showAll(on: boolean): Promise<void> {
    const keys = this.layers
      .filter((l) => !l.label && !l.locked && l.on !== on)
      .map((l) => l.key);
    if (!keys.length) return;
    await this.change(
      (doc) => {
        for (const key of keys) setVisibility(doc, key, on);
      },
      on ? 'All layers shown' : 'All layers hidden',
      "Couldn't change the layers"
    );
  }

  drawLeft(): void {
    if (this.disposed) return;
    const idle = this.state === 'ready' && !this.busy;
    const layers = this.layers.filter((l) => !l.label);
    const n = layers.length;
    const hidden = layers.filter((l) => !l.on).length;
    const locked = layers.filter((l) => l.locked).length;
    const status =
      this.state === 'loading'
        ? 'Reading layers\u2026'
        : this.state === 'error'
          ? "Couldn't read the layers."
          : this.state === 'locked'
            ? 'This PDF is password-protected. Remove its password first (Protect \u25b8 Remove password).'
            : !n
              ? 'This document has no layers yet. Name one in the Layers panel and add it.'
              : `This document has ${n} ${n === 1 ? 'layer' : 'layers'}` +
                (hidden ? `, ${hidden} hidden` : ', all shown') +
                (locked ? ` (${locked} locked)` : '') +
                '.';
    const btn = (
      label: string,
      name: IconName,
      onClick: () => void,
      disabled: boolean
    ) => {
      const b = el(
        'button',
        { type: 'button', class: 'pill-btn tp-add' },
        icon(name, 14),
        label
      );
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };
    const changeable = layers.filter((l) => !l.locked);
    const focused = this.left.contains(document.activeElement)
      ? document.activeElement?.textContent
      : null;
    this.left.replaceChildren(
      el('p', { class: 'tp-field tp-note' }, status),
      ...(openSidePanelId(this.host.tabId) === PANEL
        ? []
        : [
            btn(
              'Show the Layers panel',
              'layers',
              () => openSidePanel(this.host.tabId, PANEL),
              false
            ),
          ]),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'All layers'),
        el(
          'div',
          { class: 'ly-left-row' },
          btn(
            'Show all',
            'eye',
            () => void this.showAll(true),
            !idle || !changeable.some((l) => !l.on)
          ),
          btn(
            'Hide all',
            'hide',
            () => void this.showAll(false),
            !idle || !changeable.some((l) => l.on)
          )
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Tips'),
        el(
          'ul',
          { class: 'ly-left-tips' },
          ...[
            'The eye shows or hides a layer on the pages; it stays in the PDF either way.',
            'Name a layer at the bottom of the Layers panel and press Add layer.',
            '+ on a layer adds a sublayer inside it; × deletes it (or press Delete).',
            'Each change goes into the document at once; Ctrl+Z undoes it.',
          ].map((t) => el('li', {}, t))
        )
      )
    );
    if (focused)
      [...this.left.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent === focused && !b.disabled)
        ?.focus();
  }

  private draw(): void {
    if (this.disposed) return;
    this.drawControls();
    const status =
      this.state === 'loading'
        ? 'Reading layers…'
        : this.state === 'error'
          ? "Couldn't read the layers."
          : this.state === 'locked'
            ? "Layers of a password-protected PDF can't be changed here. Remove its password first (Protect ▸ Remove password)."
            : !this.layers.length
              ? 'This PDF has no layers. Add one to get started.'
              : '';
    this.statusEl.textContent = status;
    this.statusEl.hidden = !status;
    const hadFocus = this.listEl.contains(document.activeElement);
    const rows: HTMLElement[] = [];
    if (this.state === 'ready')
      this.layers.forEach((layer, i) => {
        rows.push(this.row(layer, i));
        if (this.addingUnder === layer.key) rows.push(this.subField(layer));
      });
    this.listEl.replaceChildren(...rows);
    if (hadFocus && !this.listEl.contains(document.activeElement))
      this.listEl.querySelector<HTMLElement>('button, input')?.focus();
  }

  private row(layer: Layer, i: number): HTMLElement {
    const name = layer.name || `Layer ${i + 1}`;
    const btn = (
      cls: string,
      ic: IconName,
      label: string,
      fn: () => void,
      disabled = false
    ) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: cls,
          title: label,
          'aria-label': label,
          disabled: disabled || this.busy,
        },
        icon(ic, 16)
      );
      b.addEventListener('click', fn);
      return b;
    };
    const li = el('li', {
      class: `ly-row${layer.on ? '' : ' is-off'}${layer.label ? ' is-label' : ''}`,
    });
    li.dataset.key = layer.key;
    li.style.setProperty('--depth', String(layer.depth));
    // A click on a layer picks it, so Delete deletes it (as in Bookmarks)
    li.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) return;
      li.querySelector<HTMLElement>('.ly-name')?.focus();
    });
    if (layer.label) {
      li.append(el('span', { class: 'ly-name', tabindex: '-1' }, name));
      return li;
    }
    const eye = btn(
      'ly-eye',
      layer.on ? 'eye' : 'hide',
      layer.on ? `Hide ${name}` : `Show ${name}`,
      () => void this.toggle(layer),
      layer.locked
    );
    eye.setAttribute('aria-pressed', String(layer.on));
    // (append writes false as text: only the parts that apply)
    li.append(
      ...[
        eye,
        el('span', { class: 'ly-name', title: name, tabindex: '-1' }, name),
        layer.locked &&
          el(
            'span',
            { class: 'ly-lock', title: 'Locked', 'aria-label': 'Locked' },
            icon('lock', 14)
          ),
        !layer.locked &&
          el(
            'span',
            { class: 'ly-acts' },
            btn('ly-act', 'plus', `Add sublayer to ${name}`, () => {
              this.addingUnder = layer.key;
              this.draw();
            }),
            btn(
              'ly-act',
              'close',
              `Delete ${name}`,
              () => void this.remove(layer)
            )
          ),
      ].filter((x): x is HTMLElement => !!x)
    );
    return li;
  }

  /** "Add sublayer": a name field under the layer (Enter adds, Esc cancels) */
  private subField(parent: Layer): HTMLElement {
    const input = el('input', {
      type: 'text',
      class: 'dlg-input ly-inline',
      placeholder: 'Sublayer name',
      'aria-label': `New sublayer under ${parent.name || 'the layer'}`,
      autocomplete: 'off',
    });
    const cancel = () => {
      if (this.addingUnder !== parent.key) return;
      this.addingUnder = null;
      this.draw();
      this.focusRow(parent.key, '.ly-eye');
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.add(input.value, parent.key);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    });
    input.addEventListener('blur', () =>
      setTimeout(() => {
        if (!this.busy && !input.value.trim()) cancel();
      })
    );
    const li = el('li', { class: 'ly-row is-new' }, input);
    li.style.setProperty('--depth', String(parent.depth + 1));
    requestAnimationFrame(() => input.focus());
    return li;
  }

  dispose(): void {
    this.disposed = true;
    for (const off of this.offs) off();
  }
}

const tool: CustomTool = {
  id: 'pdf-layers',
  mount(host: CustomToolHost): MountedTool {
    const session = new LayersSession(host);
    sessions.set(host.tabId, session);
    openSidePanel(host.tabId, PANEL);
    void session.load();
    const left = el('div', { class: 'tp' }, session.left);
    return {
      el: left,
      dispose() {
        const wasOpen = openSidePanelId(host.tabId) === PANEL;
        session.dispose();
        sessions.delete(host.tabId);
        if (wasOpen) closeSidePanel(host.tabId, PANEL);
        else refreshSidePanel(host.tabId);
      },
    };
  },
};

export default tool;
