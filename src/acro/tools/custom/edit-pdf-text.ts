/**
 * Edit text & images (BentoPDF's Edit PDF Text, `edit-pdf-text`) as a
 * Paperwing tool (review/tool-audit/PLACEMENT.md, "Edit text & images").
 *
 * The editing engine stays BentoPDF's (editcore: its own PDFium, paragraph
 * model, reflow, in-place editor and on-page handles), so its editing
 * surface is its page, shown in the document area with nothing else of it:
 * its toolbars, format panel, find bar, view bar, menus, toasts and dialogs
 * are hidden (src/reskin/edit-text-bridge.ts). Everything around it is
 * Paperwing's:
 * - floating toolbar: Select (the Edit tool), the Edit scope menu, Add
 *   text, Add image;
 * - right panels: Format (the selected paragraph, shape or image) and Find
 *   and replace;
 * - on the page: a selection menu (rotate, flip, replace image, arrange,
 *   duplicate, delete, align and distribute);
 * - Paperwing's zoom and page box drive the editor (its page and zoom
 *   follow the viewer's), Ctrl + wheel zooms Paperwing's view;
 * - each edit goes into the open document once it's done (host.apply: one
 *   Ctrl+Z step, unsaved changes); Ctrl+S is Paperwing's Save, Ctrl+Z
 *   Paperwing's Undo (the editor then reopens the document as it is).
 * Its messages become Paperwing's toasts, in Paperwing's words.
 */
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { getTool } from '../../catalog';
import { icon, type IconName } from '../../icons';
import { toolsOrigin } from '../../../reskin/origins';
import { getThemePref, onThemeChange } from '../../../reskin/theme';
import { el } from '../dom';
import { menuList, quickButton } from './edit-menu';
import {
  formatShape,
  renderFind,
  renderFormat,
  updateFind,
  updateFormat,
  type EditorState,
  type PanelHost,
} from './edit-pdf-text-panels';
import './edit-pdf-text.css';

/** After an edit goes in, the viewer's own page moves (reopening the
 *  document) are ignored this long */
const SETTLE_MS = 1500;

const FORMAT = 'edit-pdf-text-format';
const FIND = 'edit-pdf-text-find';
const ORIGIN = toolsOrigin();
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
/** The editor's zoom range */
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 6;
/** Quiet time after an edit before it goes into the document */
const FLUSH_DELAY_MS = 450;

const SCOPES: [string, string, IconName][] = [
  ['text', 'Text', 'text'],
  ['image', 'Images', 'image'],
  ['shape', 'Shapes', 'rectangle'],
];

/** "Edit all", "Edit text and images" */
function scopeLabel(scope: string): string {
  const on = scope === 'all' ? [] : scope.split(',');
  if (!on.length || on.length === 3) return 'Edit all';
  const names = SCOPES.filter(([k]) => on.includes(k)).map(([, n]) =>
    n.toLowerCase()
  );
  return `Edit ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}`;
}

/** The editor's words -> Paperwing's (null: not shown) */
function toastFor(text: string): { text: string; error?: boolean } | null {
  const rules: [RegExp, string | null, boolean?][] = [
    [
      /^Scanned page/i,
      "This page is a scan. Its text is an invisible OCR layer, so there's nothing to edit.",
    ],
    [
      /digitally signed/i,
      'This document is signed. Editing breaks the signature; saving adds a new revision so the signed one stays checkable.',
    ],
    [/PDF\/A/i, 'This document claims PDF/A. Edits may break it.'],
    [/^Save failed/i, "Couldn't save.", true],
    [/^Undo failed/i, "Couldn't undo.", true],
    [/^Nothing to (undo|redo)/i, null],
    [/^(Image replaced|External edit re-imported)/i, 'Image updated.'],
    [/^Image replace failed/i, "Couldn't replace the image.", true],
    [/carries no structure tag/i, null],
    [/^Alt text staged/i, null],
    [/^Could not export this image/i, "Couldn't export the image.", true],
    [
      /^Exported\. Edit/i,
      'Saved as PNG. Edit it in any app; changes come back automatically.',
    ],
    [/^(\d+) system font families/i, 'Showing $1 system fonts.'],
    [/^Font access denied/i, 'Font access was denied.'],
    [/^System font access needs/i, 'Needs Local Font Access.'],
    [/^(Selected text copied|Block copied|Copied \d+ blocks)/i, 'Copied.'],
    [/^Block pasted/i, 'Pasted.'],
    [/^Selected \d+ characters/i, null],
    [/^(Image added|Drop a PDF|Saved \d+ KB)/i, null],
    [/WASM engine/i, "Couldn't start the text editor.", true],
  ];
  for (const [re, out, error] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    return out === null ? null : { text: out.replace('$1', m[1] ?? ''), error };
  }
  return { text };
}

/** The editor's alerts -> Paperwing's */
function alertFor(title: string, text: string) {
  if (/could not be downloaded|font needed/i.test(text))
    return { text: "A font for some characters couldn't be downloaded." };
  if (/Failed to load/i.test(text))
    return { text: "Couldn't start the text editor.", error: true };
  if (/Invalid File/i.test(title)) return null;
  return { text: text || title };
}

/** A file from the user (Add image, Replace image) */
function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

class TextEditor {
  readonly el: HTMLElement;
  private frame: HTMLIFrameElement;
  private wrap: HTMLElement;
  private loading: HTMLElement;
  private selMenu: HTMLElement;
  private status: HTMLElement;
  /** The left panel's controls (drawLeft): Add, what Edit changes, the
   *  panels, and tips */
  private left: HTMLElement;
  state: EditorState | null = null;
  private opened = false;
  /** It counts as open once it has opened this many documents */
  private needOpens = 1;
  private disposed = false;
  private offs: (() => void)[] = [];
  /** Our own change is going into the document (not one to reopen for) */
  private applying = false;
  /** Until then, the viewer's page moves are its reopening (ignored) */
  private settleUntil = 0;
  /** Our own edits going in, each until the viewer shows the new version
   *  at the zoom kept: its zoom changes meanwhile are the reopening's (it
   *  opens at its own zoom first), not to follow (issue #95) */
  private zoomHolds = 0;
  /** The zoom last sent to the editor (0: none since it opened) */
  private sentZoom = 0;
  private flushTimer = 0;
  private flushing: Promise<boolean> | null = null;
  private flushSeq = 0;
  private flushWaits = new Map<
    number,
    (r: { ok: boolean; none?: boolean }) => void
  >();
  private flushBlob: Blob | null = null;
  /** Alt text staged since the last flush: reopen after it (the editor
   *  forgets staged alt text once it has saved) */
  private altStaged = false;
  private altWaits = new Map<number, (text: string) => void>();
  /** A page asked of the editor, on its way */
  private wantPage: number | null = null;
  private wantPageAt = 0;
  private formatEl: HTMLElement | null = null;
  private formatKey = '';
  private findEl: HTMLElement | null = null;
  readonly findMemory = {
    find: '',
    replace: '',
    flags: {} as Record<string, boolean>,
  };
  readonly panelHost: PanelHost;

  constructor(private host: CustomToolHost) {
    const tool = getTool('edit-pdf-text');
    const src = new URL(
      tool?.href ?? 'src/pages/edit-pdf-text.html',
      ORIGIN === location.origin ? location.href : `${ORIGIN}/`
    );
    src.searchParams.set('embed', 'full');
    src.searchParams.set('native', '1');
    src.searchParams.set('theme', getThemePref());
    src.searchParams.set('doc', '1');
    this.frame = el('iframe', {
      class: 'ept-frame',
      src: src.href,
      title: 'Edit text & images',
      // As the shell's tool frames have (createFrameTool): local fonts for
      // System fonts, the clipboard for copying blocks
      allow:
        'cross-origin-isolated; clipboard-read; clipboard-write; local-fonts',
    });
    this.loading = el(
      'div',
      { class: 'ept-loading', role: 'status' },
      'Opening the text editor…'
    );
    this.selMenu = el('div', {
      class: 'ept-selmenu',
      role: 'toolbar',
      'aria-label': 'Selection',
    });
    this.selMenu.hidden = true;
    this.wrap = el(
      'div',
      { class: 'ept-wrap is-loading' },
      this.frame,
      this.loading,
      this.selMenu
    );
    host.documentArea({ viewerControls: true }).append(this.wrap);

    this.status = el('p', {
      class: 'tp-field tp-hint ept-status',
      role: 'status',
    });
    this.left = el('div', { class: 'ept-left' });
    this.el = el(
      'div',
      { class: 'tp' },
      el(
        'div',
        { class: 'tp-body' },
        el(
          'p',
          { class: 'tp-field tp-note' },
          'Click a paragraph, image or shape on the page to edit it.'
        ),
        this.status,
        this.left
      )
    );
    this.drawLeft();

    this.panelHost = {
      set: (id, value) => this.post({ type: 'pw-edit:set', id, value }),
      click: (selector) => this.post({ type: 'pw-edit:click', selector }),
      popover: (a, c) => host.popover(a, c),
      altText: () =>
        new Promise<string>((resolve) => {
          const id = ++this.flushSeq;
          this.altWaits.set(id, resolve);
          this.post({ type: 'pw-edit:alt-get', id });
        }),
      setAltText: (text) => {
        this.altStaged = true;
        this.post({ type: 'pw-edit:alt-set', text });
      },
    };

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== this.frame.contentWindow) return;
      if (e.data && typeof e.data === 'object') void this.onMessage(e.data);
    };
    window.addEventListener('message', onMessage);
    this.offs.push(() => window.removeEventListener('message', onMessage));
    const v = host.viewer;
    this.offs.push(
      v.onZoom((tabId) => {
        if (tabId === host.tabId) this.syncZoom();
      }),
      // (not while our own edit goes in, nor just after: the viewer passes
      // page 1 as it opens the new bytes, and the editor jumped there from
      // the page being edited)
      host.onPage((page) => {
        if (this.applying || performance.now() < this.settleUntil) return;
        this.syncPage(page);
      }),
      host.onDocChanged(() => {
        if (!this.applying) void this.reload();
      }),
      // (what's being typed goes in first: the pages are opened again)
      host.onBeforePages(async () => void (await this.flush(true)))
    );
    onThemeChange(() => {
      if (!this.disposed)
        this.post({ type: 'acro:theme', pref: getThemePref() });
    });
    setQuickMode(host.tabId, this.quickMode());
  }

  private post(message: unknown) {
    this.frame.contentWindow?.postMessage(message, ORIGIN);
  }

  isFront() {
    return !this.disposed && this.host.viewer.isShowing(this.host.tabId);
  }

  /* The document, in and out ---------------------------------------- */

  private async sendDocument() {
    const bytes = await this.host.exportDoc();
    if (this.disposed) return;
    if (!bytes) {
      this.host.error("Couldn't start the text editor.");
      return;
    }
    const file = new File([bytes], this.host.docName() || 'document.pdf', {
      type: 'application/pdf',
    });
    this.post({ type: 'acro:load-files', files: [file] });
  }

  /** The document changed under the editor (Undo, Redo, another tool):
   *  it opens it again */
  private async reload() {
    if (this.disposed) return;
    this.opened = false;
    this.needOpens = (this.state?.opens ?? 0) + 1;
    this.wrap.classList.add('is-loading');
    this.selMenu.hidden = true;
    await this.sendDocument();
  }

  /** Edits made so far go into the document (`commit`: the paragraph
   *  being typed too). false: they couldn't (said) */
  flush(commit = false): Promise<boolean> {
    clearTimeout(this.flushTimer);
    const run = async (): Promise<boolean> => {
      if (!this.opened || this.disposed) return true;
      if (!commit && !this.state?.dirty) return true;
      const id = ++this.flushSeq;
      this.flushBlob = null;
      const reply = await new Promise<{ ok: boolean; none?: boolean }>(
        (resolve) => {
          this.flushWaits.set(id, resolve);
          this.post({ type: 'pw-edit:flush', id, commit });
        }
      );
      if (reply.none) return true;
      const blob = this.flushBlob as Blob | null;
      this.flushBlob = null;
      if (!reply.ok || !blob) {
        this.host.error("Couldn't save.");
        this.post({ type: 'pw-edit:dirty' });
        return false;
      }
      const bytes = await blob.arrayBuffer();
      if (this.disposed) return false;
      this.applying = true;
      this.zoomHolds++;
      let ok: boolean;
      try {
        ok = await this.host.apply(
          async () => bytes,
          '',
          "Couldn't save the edit",
          this.state?.page || this.host.currentPage()
        );
      } finally {
        this.applying = false;
        this.settleUntil = performance.now() + SETTLE_MS;
        // The zoom follows again once the new version shows at the zoom
        // kept: where it is then (Ctrl + wheel meanwhile included)
        void this.host.viewer.viewShown(this.host.tabId).then(() => {
          this.zoomHolds--;
          this.syncZoom();
        });
      }
      if (!ok) {
        this.post({ type: 'pw-edit:dirty' });
        return false;
      }
      if (this.altStaged) {
        this.altStaged = false;
        void this.reload();
      }
      return true;
    };
    const prev = this.flushing ?? Promise.resolve(true);
    const next = prev.then(run, run);
    this.flushing = next;
    void next.finally(() => {
      if (this.flushing === next) this.flushing = null;
    });
    return next;
  }

  private scheduleFlush() {
    clearTimeout(this.flushTimer);
    const s = this.state;
    if (!s?.dirty || s.editing || s.held || !this.opened) return;
    this.flushTimer = window.setTimeout(() => {
      void this.flush();
    }, FLUSH_DELAY_MS);
  }

  /* Paperwing's view drives the editor ------------------------------- */

  private syncZoom() {
    if (!this.opened || this.disposed || this.zoomHolds > 0) return;
    // A new version on its way in (Undo, Redo): once it shows at its zoom
    if (this.host.viewer.viewPending(this.host.tabId)) {
      this.zoomHolds++;
      void this.host.viewer.viewShown(this.host.tabId).then(() => {
        this.zoomHolds--;
        this.syncZoom();
      });
      return;
    }
    const z = this.host.viewer.zoom(this.host.tabId);
    if (!z) return;
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    // (against the zoom sent, not the one the editor last reported: that
    // one lags behind a zoom on its way)
    if (Math.abs(zoom - this.sentZoom) <= 0.001) return;
    this.sentZoom = zoom;
    this.post({ type: 'pw-edit:zoom', zoom });
  }

  private syncPage(page: number) {
    if (!this.opened || !this.state || page === this.state.page) return;
    if (page < 1 || page > this.state.pages) return;
    this.wantPage = page;
    this.wantPageAt = performance.now();
    this.post({ type: 'pw-edit:page', page });
  }

  /** Ctrl + wheel in the editor: Paperwing's zoom */
  private zoomBy(factor: number) {
    const v = this.host.viewer;
    const z = v.zoom(this.host.tabId) ?? this.state?.zoom ?? 1;
    v.setZoom(
      this.host.tabId,
      Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * factor))
    );
  }

  /* From the editor -------------------------------------------------- */

  private async onMessage(d: Record<string, unknown>) {
    switch (d.type) {
      case 'acro:ready':
        this.post({ type: 'acro:theme', pref: getThemePref() });
        await this.sendDocument();
        break;
      case 'acro:download':
        if (d.blob instanceof Blob) this.flushBlob = d.blob;
        break;
      case 'pw-edit:flushed': {
        const id = Number(d.id);
        const wait = this.flushWaits.get(id);
        this.flushWaits.delete(id);
        wait?.({ ok: !!d.ok, none: !!d.none });
        break;
      }
      case 'pw-edit:alt': {
        const id = Number(d.id);
        this.altWaits.get(id)?.(String(d.text ?? ''));
        this.altWaits.delete(id);
        break;
      }
      case 'pw-edit:state':
        this.onState(d.state as EditorState);
        break;
      case 'pw-edit:toast': {
        const t = toastFor(String(d.text ?? ''));
        if (t) t.error ? this.host.error(t.text) : this.host.toast(t.text);
        break;
      }
      case 'pw-edit:alert': {
        const t = alertFor(String(d.title ?? ''), String(d.text ?? ''));
        if (t) t.error ? this.host.error(t.text) : this.host.toast(t.text);
        break;
      }
      case 'pw-edit:busy': {
        const text = String(d.text ?? '');
        this.status.textContent = /Loading fonts/i.test(text)
          ? 'Loading fonts…'
          : '';
        break;
      }
      case 'pw-edit:key':
        await this.onKeyAction(String(d.action));
        break;
      case 'pw-edit:zoom-by':
        this.zoomBy(Number(d.factor) || 1);
        break;
      case 'acro:key':
        this.replayFrameKey(d);
        break;
    }
  }

  private onState(s: EditorState) {
    const before = this.state;
    this.state = s;
    if (s.ready && !this.opened && s.opens >= this.needOpens) {
      this.opened = true;
      this.wrap.classList.remove('is-loading');
      // (it opened at a zoom of its own)
      this.sentZoom = 0;
      this.syncZoom();
      const page = this.host.currentPage();
      if (page !== s.page) this.syncPage(page);
      refreshSidePanel(this.host.tabId);
    } else if (this.opened && before) {
      // The editor went to another page itself (Find, Undo): the page box
      // follows; pages it's passing on the way to one asked for don't
      if (this.wantPage !== null) {
        if (
          s.page === this.wantPage ||
          performance.now() - this.wantPageAt > 5000
        )
          this.wantPage = null;
      } else if (s.page !== before.page && s.page !== this.host.currentPage())
        this.host.goToPage(s.page);
    }
    if (before?.tool !== s.tool || before?.scope !== s.scope) {
      setQuickMode(this.host.tabId, this.quickMode());
      this.drawLeft();
    }
    this.drawPanels();
    this.drawSelMenu();
    this.scheduleFlush();
  }

  private drawPanels() {
    const tabId = this.host.tabId;
    const open = openSidePanelId(tabId);
    if (open === FORMAT) {
      const key = formatShape(this.state);
      if (key !== this.formatKey || !this.formatEl?.isConnected)
        refreshSidePanel(tabId, FORMAT);
      else if (this.state) updateFormat(this.formatEl, this.state);
    } else if (open === FIND && this.findEl?.isConnected && this.state)
      updateFind(this.findEl, this.state);
  }

  renderFormat(): HTMLElement {
    this.formatKey = formatShape(this.state);
    this.formatEl = renderFormat(this.panelHost, this.state);
    return this.formatEl;
  }

  renderFind(): HTMLElement {
    this.findEl = renderFind(this.panelHost, this.state, this.findMemory);
    this.post({ type: 'pw-edit:find', open: true });
    queueMicrotask(() =>
      this.findEl?.querySelector<HTMLInputElement>('input')?.focus()
    );
    return this.findEl;
  }

  findClosed() {
    this.post({ type: 'pw-edit:find', open: false });
  }

  /** Paperwing's shortcuts, pressed in the editor */
  private async onKeyAction(action: string) {
    if (action === 'find') {
      if (openSidePanelId(this.host.tabId) === FIND)
        this.findEl?.querySelector<HTMLInputElement>('input')?.focus();
      else openSidePanel(this.host.tabId, FIND);
      return;
    }
    if (!(await this.flush(action === 'save'))) return;
    // (Redo as Shift+Ctrl+Z: Ctrl+Y is Zoom to in the workspace)
    const key = action === 'save' ? 's' : 'z';
    replayKey({ key, shiftKey: action === 'redo' });
  }

  /** Other app shortcuts pressed in the editor (Ctrl+W, Ctrl+Tab, F-keys,
   *  zoom): the workspace's, as from any tool frame */
  private replayFrameKey(d: Record<string, unknown>) {
    const k = d.key as Record<string, unknown> | undefined;
    if (typeof k?.key !== 'string') return;
    if (/^[zysf]$/i.test(k.key) && (k.ctrlKey || k.metaKey)) return;
    if (d.editing && /^[zyxcva]$/i.test(k.key)) return;
    replayKey({
      key: k.key,
      code: String(k.code ?? ''),
      ctrlKey: !!k.ctrlKey,
      metaKey: !!k.metaKey,
      shiftKey: !!k.shiftKey,
      altKey: !!k.altKey,
      raw: true,
    });
  }

  /* The floating toolbar --------------------------------------------- */

  private quickMode(): QuickMode {
    const scope = this.state?.scope ?? 'all';
    return {
      id: 'edit-pdf-text',
      label: 'Edit text & images',
      tools: [
        { id: 'scope', label: scopeLabel(scope), icon: 'pencil' },
        { id: 'addText', label: 'Add text', icon: 'text', primary: true },
        {
          id: 'addImage',
          label: 'Add image',
          icon: 'imagePlus',
          primary: true,
        },
      ],
      active: () => (this.state?.tool === 'addText' ? 'addText' : null),
      pick: (id) => void this.pick(id),
      // (the edit being made goes into the document first)
      close: () =>
        void this.canClose().then((ok) => {
          if (ok) this.host.close();
        }),
    };
  }

  private async pick(id: string | null) {
    if (id === null) return this.post({ type: 'pw-edit:tool', tool: 'edit' });
    if (id === 'addText')
      return this.post({ type: 'pw-edit:tool', tool: 'addText' });
    if (id === 'addImage') {
      const file = await pickImage();
      if (file && !this.disposed)
        this.post({ type: 'pw-edit:image', file, replace: false });
      return;
    }
    if (id === 'scope') this.scopeMenu();
  }

  /** The left panel: the toolbar's choices, where they can be read */
  private drawLeft() {
    if (this.disposed) return;
    const scope = this.state?.scope ?? 'all';
    const on = new Set(scope === 'all' ? [] : scope.split(','));
    const adding = this.state?.tool === 'addText';
    // (the tiles Annotate & draw picks its tools with)
    const btn = (
      label: string,
      name: IconName,
      onClick: () => void,
      pressed?: boolean
    ) => {
      const b = el(
        'button',
        { type: 'button', class: 'tp-tool-btn' },
        icon(name, 16),
        el('span', {}, label)
      );
      if (pressed !== undefined)
        b.setAttribute('aria-pressed', String(pressed));
      b.addEventListener('click', onClick);
      return b;
    };
    // Text, Images, Shapes: all three ticked is everything; the last one
    // ticked stays ticked (clicking must pick something)
    const check = (key: string, label: string) => {
      const box = el('input', { type: 'checkbox' });
      box.checked = on.size === 0 || on.has(key);
      box.addEventListener('change', () => {
        const next = new Set(on.size === 0 ? SCOPES.map(([k]) => k) : on);
        if (box.checked) next.add(key);
        else if (next.size > 1) next.delete(key);
        else box.checked = true;
        const value =
          next.size === 3
            ? 'all'
            : SCOPES.map(([k]) => k)
                .filter((k) => next.has(k))
                .join(',');
        this.post({ type: 'pw-edit:scope', value });
      });
      return el('label', { class: 'tp-check' }, box, el('span', {}, label));
    };
    const focused = this.left.contains(document.activeElement)
      ? document.activeElement?.closest('label, button')?.textContent
      : null;
    this.left.replaceChildren(
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Tools'),
        el(
          'div',
          { class: 'tp-tool-grid' },
          btn(
            'Edit',
            'select',
            () => this.post({ type: 'pw-edit:tool', tool: 'edit' }),
            !adding
          ),
          btn(
            'Add text',
            'text',
            () =>
              this.post({
                type: 'pw-edit:tool',
                tool: adding ? 'edit' : 'addText',
              }),
            adding
          ),
          btn('Add image\u2026', 'imagePlus', () => void this.pick('addImage'))
        ),
        el(
          'small',
          { class: 'tp-hint' },
          adding
            ? 'Click the page where the text goes, then type.'
            : 'Add text: pick it, then click the page where it goes.'
        )
      ),
      el(
        'div',
        { class: 'tp-field', role: 'group', 'aria-label': 'What Edit changes' },
        el('span', { class: 'tp-label' }, 'Clicking picks'),
        ...SCOPES.map(([k, name]) => check(k, name)),
        el(
          'small',
          { class: 'tp-hint' },
          'Untick what you don\u2019t want to pick by accident, such as a background image under the text.'
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Tips'),
        el(
          'ul',
          { class: 'ept-left-tips' },
          ...[
            'Click into a paragraph to type; the text reflows as you edit.',
            'Drag a selected item to move it; its handles resize it.',
            'The menu beside a selected item rotates, arranges, duplicates or deletes it.',
            'Ctrl+C and Ctrl+V copy and paste it, into another document too; Ctrl+D duplicates it.',
            'Format and Find and replace are in the panel on the right.',
            'Each edit goes into the document when you finish it; Ctrl+Z undoes it.',
          ].map((t) => el('li', {}, t))
        )
      )
    );
    if (focused)
      [...this.left.querySelectorAll<HTMLElement>('label, button')]
        .find((b) => b.textContent === focused)
        ?.querySelector<HTMLElement>('input')
        ?.focus();
  }

  /** All, or any of Text, Images, Shapes (none or all three: All) */
  private scopeMenu() {
    const current = this.state?.scope ?? 'all';
    let on = new Set(current === 'all' ? [] : current.split(','));
    const label = scopeLabel(current);
    const anchor = quickButton(label);
    const apply = () => {
      const value =
        on.size === 0 || on.size === 3
          ? 'all'
          : SCOPES.map(([k]) => k)
              .filter((k) => on.has(k))
              .join(',');
      if (value === 'all') on = new Set();
      this.post({ type: 'pw-edit:scope', value });
    };
    const choices = [
      {
        label: 'All',
        icon: 'select' as IconName,
        get checked() {
          return on.size === 0;
        },
        keepOpen: true,
        onPick: () => {
          on = new Set();
          apply();
        },
      },
      ...SCOPES.map(([k, name, ic]) => ({
        label: name,
        icon: ic,
        get checked() {
          return on.has(k);
        },
        keepOpen: true,
        onPick: () => {
          if (on.has(k)) on.delete(k);
          else on.add(k);
          apply();
        },
      })),
    ];
    const menu = menuList('What Edit changes', choices);
    if (anchor) {
      this.host.popover(anchor, menu);
      menu.querySelector<HTMLElement>('.menu-item')?.focus();
    }
  }

  /* The selection menu, on the page ---------------------------------- */

  private drawSelMenu() {
    const s = this.state;
    const a = s?.actions ?? {};
    const r = s?.selRect;
    const items: [string, string, IconName][] = [
      ['rotL', 'Rotate left', 'rotateCcw'],
      ['rotR', 'Rotate right', 'rotate'],
      ['flipH', 'Flip horizontally', 'flipH'],
      ['flipV', 'Flip vertically', 'flipV'],
      ['replImg', 'Replace image', 'image'],
      ['front', 'Bring to front', 'bringFront'],
      ['back', 'Send to back', 'sendBack'],
      ['dupe', 'Duplicate', 'duplicate'],
      ['del', 'Delete', 'trash'],
    ];
    const shown = items.filter(([id]) => a[id]);
    const aligns: [string, string, IconName][] = s?.align
      ? [
          ['left', 'Align left edges', 'objLeft'],
          ['hcenter', 'Align horizontal centres', 'objHCentre'],
          ['right', 'Align right edges', 'objRight'],
          ['top', 'Align tops', 'objTop'],
          ['vcenter', 'Align vertical centres', 'objVCentre'],
          ['bottom', 'Align bottoms', 'objBottom'],
          ['disth', 'Distribute horizontally', 'distH'],
          ['distv', 'Distribute vertically', 'distV'],
        ]
      : [];
    if (!this.opened || !r || (!shown.length && !aligns.length)) {
      this.selMenu.hidden = true;
      return;
    }
    const key = JSON.stringify([shown.map((x) => x[0]), aligns.length]);
    if (this.selMenu.dataset.key !== key) {
      this.selMenu.dataset.key = key;
      const btn = (label: string, ic: IconName, run: () => void) => {
        const b = el(
          'button',
          {
            type: 'button',
            class: 'ept-sel-btn',
            'aria-label': label,
            title: label,
          },
          icon(ic, 17)
        );
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', run);
        return b;
      };
      this.selMenu.replaceChildren(
        ...shown.map(([id, label, ic]) =>
          btn(label, ic, () => {
            if (id === 'replImg')
              void pickImage().then((file) => {
                if (file && !this.disposed)
                  this.post({ type: 'pw-edit:image', file, replace: true });
              });
            else this.panelHost.click(`#${id}`);
          })
        ),
        ...(aligns.length
          ? [
              el('span', { class: 'ept-sel-div' }),
              ...aligns.map(([al, label, ic]) =>
                btn(label, ic, () =>
                  this.panelHost.click(`#alignTools [data-al="${al}"]`)
                )
              ),
            ]
          : [])
      );
    }
    this.selMenu.hidden = false;
    // Above the selection, else under it; inside the document area
    const area = this.wrap.getBoundingClientRect();
    const fr = this.frame.getBoundingClientRect();
    const w = this.selMenu.offsetWidth || 300;
    const h = this.selMenu.offsetHeight || 40;
    const left = fr.left - area.left + r.left;
    let top = fr.top - area.top + r.top - h - 10;
    if (top < 4) top = fr.top - area.top + r.bottom + 10;
    this.selMenu.style.left = `${Math.max(4, Math.min(left, area.width - w - 4))}px`;
    this.selMenu.style.top = `${Math.max(4, Math.min(top, area.height - h - 4))}px`;
  }

  /* Keys in the workspace while it's open ---------------------------- */

  onKey(e: KeyboardEvent) {
    if (replaying || e.defaultPrevented || !this.opened) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    const typing =
      !!t &&
      (t.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ''));
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.altKey && k === 'f') {
      e.preventDefault();
      e.stopImmediatePropagation();
      void this.onKeyAction('find');
      return;
    }
    // Save, Undo and Redo once the edits so far are in the document
    const undoish = !typing && (k === 'z' || k === 'y');
    if (mod && !e.altKey && (k === 's' || undoish)) {
      if (!this.state?.dirty && !this.flushing) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const again = { key: e.key, shiftKey: e.shiftKey };
      void this.flush(k === 's').then((ok) => {
        if (ok) replayKey(again);
      });
      return;
    }
    if (typing || document.querySelector('.popover, .dlg-backdrop')) return;
    // Duplicate, copy and cut: the editor's (the workspace had the focus:
    // its selection menu, the toolbar). With nothing selected, Ctrl+D is
    // Document properties. (Paste: onPaste)
    if (mod && !e.altKey && !e.shiftKey && /^[dcx]$/.test(k)) {
      if (!this.state?.actions.dupe) return;
      if (k !== 'd' && String(window.getSelection() ?? '')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === 'd') this.panelHost.click('#dupe');
      else this.post({ type: 'pw-edit:clip', op: k === 'c' ? 'copy' : 'cut' });
      return;
    }
    if (e.key === 'Escape' && this.state?.tool === 'addText') {
      this.post({ type: 'pw-edit:tool', tool: 'edit' });
    } else if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      this.state?.actions.del &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.panelHost.click('#del');
    }
  }

  /** Paste with the workspace focused: what the clipboard has for the
   *  editor goes to it (shapes, images and text blocks copied there, a
   *  picture, formatted text) */
  onPaste(e: ClipboardEvent) {
    if (e.defaultPrevented || !this.opened || !e.clipboardData) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    if (
      t &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ''))
    )
      return;
    if (document.querySelector('.popover, .dlg-backdrop')) return;
    const dt = e.clipboardData;
    const data: Record<string, string> = {};
    for (const type of [
      'application/x-paperwing-objects+json',
      'application/x-ecpara+json',
      'text/html',
    ]) {
      const v = dt.getData(type);
      if (v) data[type] = v;
    }
    const files = [...dt.files].filter((f) => f.type.startsWith('image/'));
    if (!Object.keys(data).length && !files.length) return;
    e.preventDefault();
    this.post({ type: 'pw-edit:paste', data, files });
  }

  async canClose(): Promise<boolean> {
    if (!this.opened) return true;
    if (!this.state?.dirty && !this.state?.editing && !this.flushing)
      return true;
    if (await this.flush(true)) return true;
    return this.host.ask(
      'Discard the edit?',
      "The last edit couldn't go into the document.",
      [
        { label: 'Keep editing', value: false, kind: 'secondary' },
        { label: 'Discard', value: true },
      ],
      false
    );
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.flushTimer);
    for (const off of this.offs) off();
    for (const wait of this.flushWaits.values()) wait({ ok: false });
    this.flushWaits.clear();
    setQuickMode(this.host.tabId, null);
    closeSidePanel(this.host.tabId, FORMAT);
    closeSidePanel(this.host.tabId, FIND);
    // (the document area goes with the tool; this is in case it doesn't)
    this.frame.src = 'about:blank';
    this.wrap.remove();
  }

  /** Opens the Format panel beside the document */
  showFormat() {
    openSidePanel(this.host.tabId, FORMAT);
    refreshQuickMode(this.host.tabId);
  }
}

/* Replaying a shortcut to the workspace (the shell has no call for Save,
   Undo or Redo: see custom-notes-editors.md) */
let replaying = false;
function replayKey(k: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  /** As pressed (else the platform's Ctrl or Cmd) */
  raw?: boolean;
}) {
  replaying = true;
  try {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: k.key,
        code: k.code ?? `Key${k.key.toUpperCase()}`,
        ctrlKey: k.raw ? !!k.ctrlKey : !isMac,
        metaKey: k.raw ? !!k.metaKey : isMac,
        shiftKey: !!k.shiftKey,
        altKey: !!k.altKey,
        bubbles: true,
        cancelable: true,
      })
    );
  } finally {
    replaying = false;
  }
}

const instances = new Map<string, TextEditor>();

registerSidePanel({
  id: FORMAT,
  label: 'Format',
  icon: 'style',
  available: (tabId) => instances.has(tabId),
  render: (tabId) => instances.get(tabId)?.renderFormat() ?? el('div', {}),
});

registerSidePanel({
  id: FIND,
  label: 'Find and replace',
  icon: 'search',
  available: (tabId) => instances.has(tabId),
  render: (tabId) => instances.get(tabId)?.renderFind() ?? el('div', {}),
  onClose: (tabId) => instances.get(tabId)?.findClosed(),
});

// Before the app's own keys (this module loads before app.ts runs)
window.addEventListener(
  'keydown',
  (e) => {
    for (const inst of instances.values()) if (inst.isFront()) inst.onKey(e);
  },
  true
);
window.addEventListener(
  'paste',
  (e) => {
    for (const inst of instances.values()) if (inst.isFront()) inst.onPaste(e);
  },
  true
);

const tool: CustomTool = {
  id: 'edit-pdf-text',
  mount(host: CustomToolHost): MountedTool {
    instances.get(host.tabId)?.dispose();
    const inst = new TextEditor(host);
    instances.set(host.tabId, inst);
    inst.showFormat();
    return {
      el: inst.el,
      canClose: () => inst.canClose(),
      dispose: () => {
        if (instances.get(host.tabId) === inst) instances.delete(host.tabId);
        inst.dispose();
      },
    };
  },
};

export default tool;
