/**
 * Compare files (BentoPDF's compare-pdfs), on Paperwing's viewer.
 *
 * - Left panel: the file to compare with (or, started empty, Original and
 *   Changed), "Use OCR on scanned pages", and Export with its five layouts.
 * - Right panel "Compare": the progress line, the page pair, View (Side by
 *   side / Overlay) and its options, the search, the change type and content
 *   filters, Previous / Next change and the change list.
 * - The open document is the original, in Paperwing's viewer, its
 *   differences highlighted on its pages (page-overlay; click one to select
 *   it). Side by side: the Compare panel widens, and the changed file's
 *   pages show left of its controls, at the viewer's zoom, scrolled with it.
 *   Overlay: the changed file's page is laid over each page at the panel's
 *   opacity, with both sides' highlights.
 *
 * The diffing is BentoPDF's (compare-pdfs-engine.ts). Layout and choices:
 * review/tool-audit/settings/custom-notes-compare.md.
 */
import './compare-pdfs.css';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  CompareCategoryFilterState,
  CompareFilterType,
  ComparePagePair,
  ComparePageResult,
  ComparePdfExportMode,
  CompareRectangle,
  CompareTextChange,
} from '../../../js/compare/types';
import { COMPARE_COLORS, HIGHLIGHT_OPACITY } from '../../../js/compare/config';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import { icon, type IconName } from '../../icons';
import {
  LockedError,
  drawPage,
  exportComparison,
  loadLib,
  newCaches,
  openPdf,
  pageGeometry,
  pairDocuments,
  comparePair,
  toShown,
  toUnrotated,
  unlockPdf,
  type CompareContext,
  type Lib,
  type PageGeometry,
  type PageRender,
} from './compare-pdfs-engine';
import { ChangedPane, type PaneMark, type PaneSlot } from './compare-pdfs-pane';

const PANEL = 'compare';
/** The Compare panel's controls column */
const COLUMN_W = 300;
/** Narrowest the changed file's pane gets beside the viewer */
const MIN_PANE_W = 220;
/** The export's name: "a vs b.pdf" */
const exportName = (a: string, b: string) =>
  `${a.replace(/\.pdf$/i, '')} vs ${b.replace(/\.pdf$/i, '')}.pdf`;
const OCR_LANGUAGE = 'eng';

/* Wording ----------------------------------------------------------------- */

const FAILED = "Couldn't compare. One of the files may be damaged.";
const EXPORT_FAILED = "Couldn't export the comparison.";
const NOT_PDF = "That isn't a PDF.";

type Rgb = { r: number; g: number; b: number };
const TYPE_COLOUR: Record<string, Rgb> = {
  added: COMPARE_COLORS.added,
  'page-added': COMPARE_COLORS.added,
  removed: COMPARE_COLORS.removed,
  'page-removed': COMPARE_COLORS.removed,
  modified: COMPARE_COLORS.modified,
  moved: COMPARE_COLORS.moved,
  'style-changed': COMPARE_COLORS['style-changed'],
};
const solid = (c: Rgb) => `rgb(${c.r} ${c.g} ${c.b})`;
const tint = (c: Rgb) => `rgb(${c.r} ${c.g} ${c.b} / ${HIGHLIGHT_OPACITY})`;

const GROUP_LABEL: Record<string, string> = {
  added: 'Added',
  removed: 'Deleted',
  modified: 'Modified',
  moved: 'Moved',
  'style-changed': 'Style changed',
  'page-added': 'Page added',
  'page-removed': 'Page removed',
};

const TYPE_PILLS: {
  filter: Exclude<CompareFilterType, 'all'>;
  label: string;
  sum: keyof ReturnType<typeof emptySummary>;
}[] = [
  { filter: 'removed', label: 'Deleted', sum: 'removed' },
  { filter: 'added', label: 'Added', sum: 'added' },
  { filter: 'modified', label: 'Modified', sum: 'modified' },
  { filter: 'moved', label: 'Moved', sum: 'moved' },
  { filter: 'style-changed', label: 'Style', sum: 'styleChanged' },
];

const CATEGORY_PILLS: {
  key: keyof CompareCategoryFilterState;
  label: string;
}[] = [
  { key: 'text', label: 'Text' },
  { key: 'image', label: 'Images' },
  { key: 'header-footer', label: 'Headers' },
  { key: 'annotation', label: 'Annotations' },
  { key: 'formatting', label: 'Formatting' },
  { key: 'background', label: 'Backgrounds' },
];

function emptySummary() {
  return { added: 0, removed: 0, modified: 0, moved: 0, styleChanged: 0 };
}

/* The left panel's plain options, drawn by panel.ts ---------------------- */

const SPEC = defineTool({
  id: 'compare-pdfs',
  groups: [
    {
      title: 'Options',
      fields: [
        {
          kind: 'checkbox',
          key: 'ocr',
          label: 'Use OCR on scanned pages',
          hint: 'Reads scanned pages, also ones with only a stamp or page number typed on them. English only.',
          default: true,
        },
      ],
    },
    {
      title: 'Export',
      fields: [
        {
          kind: 'select',
          key: 'exportMode',
          label: 'Export as',
          hint: 'A new PDF with the differences highlighted, using the filters in the Compare panel.',
          options: [
            { value: 'overlay', label: 'Overlay' },
            { value: 'split', label: 'Side by side' },
            { value: 'alternating', label: 'Alternating pages' },
            { value: 'left', label: 'Original only' },
            { value: 'right', label: 'Changed only' },
          ],
          default: 'split',
        },
      ],
    },
  ],
  action: {
    label: 'Export',
    busy: 'Exporting…',
    bento: '#export-dropdown-btn',
  },
  result: 'tab',
  done: 'Comparison exported',
  ignore: {},
});

/* Small DOM helpers ------------------------------------------------------ */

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

function iconButton(
  name: IconName,
  label: string,
  onClick: () => void,
  cls = 'cmp-icon-btn'
): HTMLButtonElement {
  const b = el(
    'button',
    { type: 'button', class: cls, title: label, 'aria-label': label },
    icon(name, 16)
  );
  b.addEventListener('click', onClick);
  return b;
}

const isPdf = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

const sizeText = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** A change's description, with "→" as an arrow and line breaks kept */
/** The engine's wording in Paperwing's: the original and the changed file
 *  (not "first" and "second PDF"), and "1 region" */
function wording(text: string): string {
  return text
    .replace(/exists only in the first PDF/g, 'is only in the original')
    .replace(/exists only in the second PDF/g, 'is only in the changed file')
    .replace(/\((\d+) regions\)/g, (_, n) =>
      n === '1' ? '(1 region)' : `(${n} regions)`
    );
}

function describe(text: string): Node[] {
  const out: Node[] = [];
  wording(text)
    .split('\n')
    .forEach((line, i) => {
      if (i) out.push(el('br'));
      line.split('→').forEach((part, j) => {
        if (j) out.push(el('span', { class: 'cmp-arrow' }, '→'));
        if (part) out.push(document.createTextNode(part));
      });
    });
  return out;
}

/* Shell extras this tool would use if the host had them ------------------ */

type HostExtras = CustomToolHost & {
  /** Opens this PDF in the tool's own (empty) tab, keeping the tool open.
   *  Requested in custom-notes-compare.md. */
  openHere?: (file: File) => Promise<boolean>;
};

/** Started empty without openHere: the original opened in a new tab, and
 *  the changed file waits there for Compare to be opened on it */
let waiting: { name: string; file: File; at: number } | null = null;
/** Compare, opened next, compares its document with this one */
export function compareWith(file: File): void {
  waiting = { name: file.name, file, at: Date.now() };
}

/* One tab's comparison ----------------------------------------------------- */

interface Side {
  name: string;
  size: number;
  doc: PDFDocumentProxy;
  bytes: ArrayBuffer;
}

interface Geo {
  /** On the original's unrotated page box (the viewer) */
  before: CompareRectangle[];
  /** On the changed page, unrotated (laid over the original's page) */
  afterFlat: CompareRectangle[];
  /** On the changed page as shown (its pane) */
  after: CompareRectangle[];
}

interface Entry {
  result: ComparePageResult;
  geo: Map<CompareTextChange, Geo>;
}

const sessions = new Map<string, CompareSession>();

class CompareSession {
  readonly tabId: string;
  private L?: Lib;
  private docMode = false;
  private left?: { doc: PDFDocumentProxy; bytes: ArrayBuffer };
  private right?: Side;
  private locked?: {
    name: string;
    size: number;
    bytes: ArrayBuffer;
    wrong: boolean;
    busy: boolean;
  };
  /** Started empty: the files picked before the original opens */
  private blankOriginal?: File;
  private blankChanged?: File;
  private opening = false;

  private pairs: ComparePagePair[] = [];
  private leftPair = new Map<number, number>();
  private leftGeo = new Map<number, PageGeometry>();
  private rightGeo = new Map<number, PageGeometry>();
  private results = new Map<number, Entry>();
  private queue: number[] = [];
  private queued = new Set<number>();
  private failed = new Set<number>();
  private running = false;
  private pairing = false;
  private caches?: ReturnType<typeof newCaches>;
  private gen = 0;
  private ocrWarned = false;

  // What's shown (BentoPDF's defaults)
  private current = 0;
  private active = 0;
  private view: 'side-by-side' | 'overlay' = 'side-by-side';
  private sync = true;
  private scope: 'all' | 'content-only' = 'all';
  private opacity = 0.5;
  private docVisible = true;
  private filter: CompareFilterType = 'all';
  private categories: CompareCategoryFilterState = {
    text: true,
    image: true,
    'header-footer': true,
    annotation: true,
    formatting: true,
    background: true,
  };
  private search = '';
  private ocr = true;
  private status: { text: string; percent?: number } | null = null;
  private exporting = false;

  // On the page and beside it
  private overlay?: PageOverlay;
  private ghosts = new Map<
    number,
    {
      pair: number;
      scale: number;
      render: PageRender;
      ready: boolean;
      old?: PageRender;
    }
  >();
  private pane: ChangedPane;
  private preview?: { pair: number; render: PageRender };
  private navUntil = 0;
  private driving: 'viewer' | 'pane' | null = null;
  private drivingTimer?: ReturnType<typeof setTimeout>;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private unsubs: (() => void)[] = [];

  // Left panel
  readonly leftEl: HTMLElement;
  private panel!: ToolPanel;
  private filesEl: HTMLElement;
  private fileInput: HTMLInputElement;
  private pickFor: 'changed' | 'original' = 'changed';

  // Right panel
  private side?: ReturnType<CompareSession['buildSide']>;

  constructor(private host: HostExtras) {
    this.tabId = host.tabId;
    this.pane = new ChangedPane({
      title: '',
      draw: (page, scale) => drawPage(this.right!.doc, page, scale),
      marks: (pair) => this.paneMarks(pair),
      onVisible: (pair) => this.ensure(pair),
      onUserScroll: () => this.onPaneScroll(),
      onZoomWheel: (e) => {
        // Passed on to the viewer, whose zoom the pane follows: the same
        // even, eased steps as over the original's pages
        const area = this.host.viewer.scrollArea();
        if (!area) return;
        const r = area.getBoundingClientRect();
        area.dispatchEvent(
          new WheelEvent('wheel', {
            deltaX: e.deltaX,
            deltaY: e.deltaY,
            deltaMode: e.deltaMode,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            clientX: r.left + r.width / 2,
            clientY: Math.min(Math.max(e.clientY, r.top), r.bottom),
            bubbles: true,
            cancelable: true,
            composed: true,
          })
        );
      },
    });
    this.fileInput = el('input', {
      type: 'file',
      accept: '.pdf,application/pdf',
      hidden: true,
    });
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      this.fileInput.value = '';
      if (f) void this.picked(f, this.pickFor);
    });
    this.filesEl = el('section', { class: 'tp-group cmp-files' });
    this.leftEl = el('div', { class: 'cmp-left' }, this.fileInput);
    this.buildLeft();
    const onResize = () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        if (this.view === 'side-by-side') refreshSidePanel(this.tabId, PANEL);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    this.unsubs.push(() => window.removeEventListener('resize', onResize));
    // (registered before the Compare panel opens: it asks if it's available)
    sessions.get(this.tabId)?.dispose();
    sessions.set(this.tabId, this);
    if (!host.isBlank()) this.startDoc();
  }

  get isDocMode() {
    return this.docMode;
  }

  /** Its tab is the one the viewer shows */
  isShowing(): boolean {
    return this.host.viewer.isShowing(this.tabId);
  }

  /* Left panel ----------------------------------------------------------- */

  private buildLeft() {
    this.panel = toolPanel(
      SPEC,
      this.host,
      (values) => void this.export(values)
    );
    this.ocr = this.panel.values().ocr !== false;
    this.leftEl.append(this.panel.el);
    this.injectFiles();
    // The OCR switch: changing it compares again (BentoPDF clears its caches)
    this.leftEl.addEventListener('change', () => {
      const ocr = this.panel.values().ocr !== false;
      if (ocr !== this.ocr) this.setOcr(ocr);
      this.runState();
    });
    // Reset to defaults draws the panel again: put the files back in it
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset')) return;
      this.injectFiles();
      const ocr = this.panel.values().ocr !== false;
      if (ocr !== this.ocr) this.setOcr(ocr);
    });
    // Files dropped on the panel's file box
    this.filesEl.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      this.filesEl.classList.add('is-over');
    });
    this.filesEl.addEventListener('dragleave', () =>
      this.filesEl.classList.remove('is-over')
    );
    this.filesEl.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files[0];
      if (!f) return;
      e.preventDefault();
      e.stopPropagation();
      this.filesEl.classList.remove('is-over');
      const target = (e.target as Element).closest<HTMLElement>('[data-slot]');
      void this.picked(
        f,
        target?.dataset.slot === 'original' ? 'original' : 'changed'
      );
    });
  }

  private injectFiles() {
    const body = this.panel.el.querySelector('.tp-body');
    if (body && this.filesEl.parentElement !== body) body.prepend(this.filesEl);
    this.drawFiles();
    this.runState();
  }

  /** Export works once the pages are paired */
  private runState() {
    const run = this.panel.el.querySelector<HTMLButtonElement>('.tp-run');
    if (!run) return;
    const ready = this.pairs.length > 0 && !!this.right;
    run.disabled = !ready && !this.exporting;
    run.title = ready ? '' : 'Choose a PDF to compare with first';
  }

  private drawFiles() {
    const rows: Node[] = [];
    if (this.docMode) {
      // Both files listed: the open document (the original, which stays)
      // and the one it's compared with
      const pages = this.host.pageCount();
      rows.push(
        el(
          'div',
          { class: 'tp-field', 'data-slot': 'original' },
          el('span', { class: 'tp-label' }, 'Original'),
          el(
            'ul',
            { class: 'tp-files', 'aria-label': 'Original' },
            el(
              'li',
              { class: 'tp-file is-doc' },
              el(
                'span',
                { class: 'tp-file-name', title: this.host.docName() },
                this.host.docName()
              ),
              el(
                'small',
                { class: 'tp-file-meta' },
                `Open document${pages ? ` · ${pages} ${pages === 1 ? 'page' : 'pages'}` : ''}`
              )
            )
          )
        ),
        this.slot(
          'changed',
          'Changed',
          this.right
            ? {
                name: this.right.name,
                meta: `${sizeText(this.right.size)} · ${this.right.doc.numPages} ${this.right.doc.numPages === 1 ? 'page' : 'pages'}`,
              }
            : null,
          this.right ? undefined : 'The PDF to compare the open document with.'
        )
      );
    } else {
      rows.push(
        this.slot(
          'original',
          'Original',
          this.blankOriginal
            ? { name: this.blankOriginal.name, meta: 'Opening…' }
            : null
        ),
        this.slot(
          'changed',
          'Changed',
          this.blankChanged
            ? {
                name: this.blankChanged.name,
                meta: sizeText(this.blankChanged.size),
              }
            : null
        )
      );
    }
    this.filesEl.replaceChildren(...rows);
  }

  private slot(
    which: 'original' | 'changed',
    label: string,
    file: { name: string; meta: string } | null,
    hint?: string
  ): HTMLElement {
    const id = `cmp-${which}-${this.tabId}`;
    const list = el('ul', { class: 'tp-files', id, 'aria-label': label });
    if (file) {
      const remove = el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn',
          title: 'Remove',
          'aria-label': `Remove ${file.name}`,
        },
        icon('close', 14)
      );
      remove.addEventListener('click', () => this.removeFile(which));
      list.append(
        el(
          'li',
          { class: 'tp-file' },
          el('span', { class: 'tp-file-name', title: file.name }, file.name),
          el('small', { class: 'tp-file-meta' }, file.meta),
          which === 'original' && this.opening ? null : remove
        )
      );
    }
    // A locked file: its password, asked here (Paperwing's own field)
    const locked = which === 'changed' ? this.locked : undefined;
    let lockBox: HTMLElement | null = null;
    if (locked) {
      const pid = `${id}-pw`;
      const input = el('input', {
        type: 'password',
        id: pid,
        class: 'dlg-input tp-control tp-text',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-invalid': locked.wrong ? 'true' : undefined,
        'aria-describedby': locked.wrong ? `${pid}-err` : undefined,
      });
      const unlock = el(
        'button',
        { type: 'button', class: 'accent-btn', disabled: locked.busy },
        locked.busy ? 'Unlocking…' : 'Unlock'
      );
      const cancel = el(
        'button',
        { type: 'button', class: 'pill-btn' },
        'Cancel'
      );
      const go = (): void => void this.unlock(input.value);
      unlock.addEventListener('click', go);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') go();
        if (e.key === 'Escape') this.cancelLocked();
      });
      cancel.addEventListener('click', () => this.cancelLocked());
      lockBox = el(
        'div',
        { class: 'cmp-locked' },
        el(
          'label',
          { class: 'tp-label', for: pid },
          `${locked.name} is protected. Password`
        ),
        input,
        locked.wrong &&
          el(
            'small',
            { class: 'cmp-error', id: `${pid}-err`, role: 'alert' },
            "That password isn't right."
          ),
        el('div', { class: 'cmp-locked-actions' }, cancel, unlock)
      );
      queueMicrotask(() => input.focus());
    }
    const pick = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      file ? 'Choose another PDF…' : 'Choose PDF…'
    );
    pick.disabled = (which === 'original' && this.opening) || !!locked?.busy;
    pick.addEventListener('click', () => {
      this.pickFor = which;
      this.fileInput.click();
    });
    return el(
      'div',
      { class: 'tp-field', 'data-slot': which },
      el('label', { class: 'tp-label', for: id }, label),
      el('div', { class: 'tp-files-box' }, list, lockBox, locked ? null : pick),
      hint && el('small', { class: 'tp-hint' }, hint)
    );
  }

  private async picked(
    file: File,
    which: 'original' | 'changed'
  ): Promise<void> {
    if (!isPdf(file)) return this.host.toast(NOT_PDF);
    if (which === 'original') return this.openOriginal(file);
    if (!this.docMode) {
      this.blankChanged = file;
      this.drawFiles();
      return;
    }
    await this.loadChanged(file);
  }

  private removeFile(which: 'original' | 'changed') {
    if (which === 'original') {
      this.blankOriginal = undefined;
    } else if (!this.docMode) {
      this.blankChanged = undefined;
    } else {
      this.gen++;
      void this.right?.doc.destroy();
      this.right = undefined;
      this.pairing = false;
      this.setStatus(null);
      this.resetComparison();
      this.search = '';
      this.refreshAll();
      refreshSidePanel(this.tabId, PANEL);
    }
    this.drawFiles();
    this.runState();
  }

  /* Started empty -------------------------------------------------------- */

  /** The original opens in this tab (Paperwing's viewer shows it), and the
   *  comparison carries on there */
  private async openOriginal(file: File): Promise<void> {
    const host = this.host;
    this.blankOriginal = file;
    if (!host.openHere) {
      // Without openHere: a new tab, where Compare picks the changed file
      // up when it's opened (see the notes' host requests)
      if (this.blankChanged)
        waiting = { name: file.name, file: this.blankChanged, at: Date.now() };
      await host.openNew(
        file,
        `${file.name} opened in a new tab. Open Compare files there to see the differences`
      );
      this.blankOriginal = undefined;
      this.drawFiles();
      return;
    }
    this.opening = true;
    this.drawFiles();
    let ok = false;
    try {
      ok = await host.openHere(file);
    } catch (err) {
      console.error(err);
    }
    this.opening = false;
    this.blankOriginal = undefined;
    if (!ok || host.isBlank()) return this.drawFiles();
    this.startDoc();
    const changed = this.blankChanged;
    this.blankChanged = undefined;
    this.drawFiles();
    if (changed) await this.loadChanged(changed);
  }

  /* With a document ---------------------------------------------------- */

  private startDoc() {
    if (this.docMode) return;
    this.docMode = true;
    const { host } = this;
    this.overlay = new PageOverlay(host.viewer, this.tabId, {
      className: 'cmp-layer',
      css: OVERLAY_CSS,
      draw: (p) => this.drawOnPage(p),
    });
    this.unsubs.push(
      host.onPage((page) => this.onViewerPage(page)),
      host.onDocChanged(() => this.onDocChanged()),
      host.viewer.onPagesMoved((id) => {
        if (id === this.tabId) this.onViewerMoved();
      })
    );
    this.drawFiles();
    openSidePanel(this.tabId, PANEL);
    // Picked in an empty workspace before Compare was opened here
    if (waiting && Date.now() - waiting.at < 10 * 60 * 1000) {
      const w = waiting;
      waiting = null;
      void this.loadChanged(w.file);
    }
  }

  private async lib(): Promise<Lib> {
    this.L ??= await loadLib();
    return this.L;
  }

  private async loadChanged(file: File): Promise<void> {
    let L: Lib;
    let bytes: ArrayBuffer;
    try {
      L = await this.lib();
      bytes = await file.arrayBuffer();
    } catch (err) {
      console.error(err);
      return this.host.error(FAILED);
    }
    try {
      const doc = await openPdf(L, bytes);
      this.locked = undefined;
      await this.setRight({ name: file.name, size: file.size, doc, bytes });
    } catch (err) {
      if (err instanceof LockedError) {
        // (the file loaded so far stays until this one is unlocked)
        this.locked = {
          name: file.name,
          size: file.size,
          bytes,
          wrong: false,
          busy: false,
        };
        this.drawFiles();
        return;
      }
      console.error(err);
      this.host.error(FAILED);
    }
  }

  private async unlock(password: string): Promise<void> {
    const lk = this.locked;
    if (!lk || lk.busy) return;
    lk.busy = true;
    // (a new try: the last one's "isn't right" goes until this one fails)
    lk.wrong = false;
    this.drawFiles();
    try {
      const L = await this.lib();
      const { doc, bytes } = await unlockPdf(L, lk.bytes, password);
      if (this.locked !== lk) return void doc.destroy();
      this.locked = undefined;
      await this.setRight({ name: lk.name, size: lk.size, doc, bytes });
    } catch (err) {
      if (this.locked !== lk) return;
      lk.busy = false;
      if (err instanceof LockedError) lk.wrong = true;
      else {
        console.error(err);
        this.locked = undefined;
        this.host.error(FAILED);
      }
      this.drawFiles();
    }
  }

  private cancelLocked() {
    this.locked = undefined;
    this.drawFiles();
  }

  private async setRight(side: Side): Promise<void> {
    const old = this.right;
    this.right = side;
    if (old && old.doc !== side.doc) void old.doc.destroy();
    this.pane.setTitle(side.name);
    // (BentoPDF clears the search when a file is loaded)
    this.search = '';
    if (this.side) this.side.searchInput.value = '';
    this.drawFiles();
    await this.start();
  }

  private resetComparison() {
    this.pairs = [];
    this.leftPair.clear();
    this.results.clear();
    this.queue = [];
    this.queued.clear();
    this.failed.clear();
    this.current = 0;
    this.active = 0;
    this.releaseGhosts();
    this.releasePreview();
    this.pane.setSlots([]);
  }

  /** Pairs the pages (BentoPDF's pairing), then compares the pair shown */
  private async start(): Promise<void> {
    const gen = ++this.gen;
    const right = this.right;
    if (!right) return;
    this.resetComparison();
    this.pairing = true;
    this.setStatus('Reading the original…');
    this.runState();
    try {
      const L = await this.lib();
      // Every cache goes: BentoPDF kept OCR results across files, which
      // could reuse another file's page
      this.caches = newCaches(L);
      if (!this.left) {
        const bytes = await this.host.exportDoc();
        if (gen !== this.gen) return;
        if (!bytes) {
          this.pairing = false;
          return this.setStatus(null);
        }
        this.left = await this.openLeft(L, bytes);
        if (gen !== this.gen) return;
      }
      const left = this.left;
      const pairs = await pairDocuments(L, left.doc, right.doc, (s, p, t) => {
        if (gen !== this.gen) return;
        const total = Math.max(t * 2, 1);
        this.setStatus(
          s === 'left'
            ? `Reading the original… page ${p} of ${t}`
            : `Reading the changed file… page ${p} of ${t}`,
          s === 'left' ? (p / total) * 100 : 50 + (p / total) * 100
        );
      });
      if (gen !== this.gen) return;
      this.setStatus('Matching pages…');
      this.leftGeo.clear();
      this.rightGeo.clear();
      for (let i = 1; i <= left.doc.numPages; i++)
        this.leftGeo.set(i, await pageGeometry(L, left.doc, i));
      for (let i = 1; i <= right.doc.numPages; i++)
        this.rightGeo.set(i, await pageGeometry(L, right.doc, i));
      if (gen !== this.gen) return;
      this.pairs = pairs;
      pairs.forEach((p, i) => {
        if (p.leftPageNumber) this.leftPair.set(p.leftPageNumber, i);
      });
      this.pane.setSlots(
        pairs.map((p, i): PaneSlot => {
          const g = p.rightPageNumber
            ? this.rightGeo.get(p.rightPageNumber)
            : p.leftPageNumber
              ? this.leftGeo.get(p.leftPageNumber)
              : undefined;
          return {
            pair: i,
            page: p.rightPageNumber,
            width: g?.shownWidth ?? 612,
            height: g?.shownHeight ?? 792,
          };
        })
      );
      this.current = this.leftPair.get(this.host.currentPage()) ?? 0;
      this.active = 0;
      this.pairing = false;
      this.setStatus(null);
      this.ensure(this.current, true);
      this.refreshAll();
      this.runState();
      refreshSidePanel(this.tabId, PANEL);
      this.fitBeside();
      requestAnimationFrame(() => this.syncPaneFromViewer());
    } catch (err) {
      if (gen !== this.gen) return;
      console.error(err);
      this.pairing = false;
      this.setStatus(null);
      this.host.error(FAILED);
      this.runState();
    }
  }

  /** The open document in pdf.js: as it is now (unsaved changes included);
   *  a protected one with the password it was opened with */
  private async openLeft(L: Lib, bytes: ArrayBuffer) {
    try {
      return { doc: await openPdf(L, bytes), bytes };
    } catch (err) {
      const pw = this.host.viewer.password(this.tabId);
      if (err instanceof LockedError && pw) return unlockPdf(L, bytes, pw);
      throw err;
    }
  }

  private onDocChanged() {
    void this.left?.doc.destroy();
    this.left = undefined;
    if (this.right) void this.start();
  }

  private setOcr(on: boolean) {
    this.ocr = on;
    if (!this.right || !this.pairs.length || !this.L) return;
    this.gen++;
    const ocrCache = this.caches?.ocrModelCache;
    this.caches = newCaches(this.L);
    // (OCR results stay: they don't depend on the switch)
    if (ocrCache) this.caches.ocrModelCache = ocrCache;
    this.results.clear();
    this.queue = [];
    this.queued.clear();
    this.failed.clear();
    this.active = 0;
    this.ensure(this.current, true);
    for (const p of this.overlay?.pages() ?? []) {
      const i = this.leftPair.get(p.index + 1);
      if (i !== undefined) this.ensure(i);
    }
    this.refreshAll();
  }

  /* Comparing, a pair at a time ---------------------------------------- */

  private context(): CompareContext {
    return {
      left: this.left?.doc ?? null,
      right: this.right?.doc ?? null,
      caches: this.caches!,
      useOcr: this.ocr,
      ocrLanguage: OCR_LANGUAGE,
      onOcr: (side, page, percent) =>
        this.setStatus(
          side === 'left'
            ? `Reading page ${page} (OCR)…`
            : `Reading changed page ${page} (OCR)…`,
          percent
        ),
      onOcrFailed: (err) => {
        console.warn('compare: OCR failed', err);
        if (this.ocrWarned) return;
        this.ocrWarned = true;
        this.host.toast(
          "OCR isn't available, so scanned pages were compared without it."
        );
      },
    };
  }

  private ensure(index: number | undefined, first = false) {
    if (index === undefined || !this.pairs[index]) return;
    if (this.results.has(index) || this.failed.has(index)) return;
    if (this.queued.has(index)) {
      if (first) {
        this.queue = [index, ...this.queue.filter((i) => i !== index)];
      }
      return;
    }
    this.queued.add(index);
    if (first) this.queue.unshift(index);
    else this.queue.push(index);
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.running || this.pairing || !this.L || !this.caches) return;
    this.running = true;
    try {
      while (this.queue.length && !this.pairing) {
        const index = this.queue.shift()!;
        const gen = this.gen;
        if (this.results.has(index)) continue;
        const pair = this.pairs[index];
        this.setStatus(`Comparing… page ${index + 1} of ${this.pairs.length}`);
        try {
          const result = await comparePair(this.L, pair, this.context());
          if (gen !== this.gen) continue;
          this.results.set(index, this.entry(result, pair));
          this.queued.delete(index);
          this.onResult(index);
        } catch (err) {
          if (gen !== this.gen) continue;
          console.error(err);
          this.queued.delete(index);
          this.failed.add(index);
          // (one message, not one per page)
          for (const i of this.queue) this.queued.delete(i);
          this.queue = [];
          this.host.error(FAILED);
        }
      }
    } finally {
      this.running = false;
      if (!this.pairing) this.setStatus(null);
    }
    if (this.queue.length && !this.pairing) void this.pump();
  }

  /** A pair's changes, with their rects where each view draws them */
  private entry(result: ComparePageResult, pair: ComparePagePair): Entry {
    const L = this.L!;
    const lg = pair.leftPageNumber
      ? this.leftGeo.get(pair.leftPageNumber)
      : undefined;
    const rg = pair.rightPageNumber
      ? this.rightGeo.get(pair.rightPageNumber)
      : undefined;
    const geo = new Map<CompareTextChange, Geo>();
    for (const c of result.changes)
      geo.set(c, {
        before: lg ? c.beforeRects.map((r) => toUnrotated(lg, r)) : [],
        afterFlat: rg ? c.afterRects.map((r) => toUnrotated(rg, r)) : [],
        after: c.afterRects.map((r) => toShown(L, r)),
      });
    return { result, geo };
  }

  private onResult(index: number) {
    const pair = this.pairs[index];
    const page = pair.leftPageNumber;
    if (page) this.overlay?.refreshPage(page - 1);
    this.pane.refreshMarks(index);
    if (index === this.current) this.refreshSide();
  }

  /* Filters (BentoPDF's rules) ---------------------------------------- */

  private effectiveCategories(): CompareCategoryFilterState {
    return this.view === 'overlay' && this.scope === 'content-only'
      ? { ...this.categories, formatting: false }
      : this.categories;
  }

  /** Shown and listed; the search applies to Export too (BentoPDF left it
   *  out there, a bug PLACEMENT.md lists) */
  private include(c: CompareTextChange): boolean {
    const f = this.filter;
    if (f !== 'all') {
      if (f === 'removed') {
        if (c.type !== 'removed' && c.type !== 'page-removed') return false;
      } else if (f === 'added') {
        if (c.type !== 'added' && c.type !== 'page-added') return false;
      } else if (c.type !== f) return false;
    }
    if (!this.effectiveCategories()[c.category]) return false;
    const q = this.search.trim().toLowerCase();
    if (!q) return true;
    return [c.description, c.beforeText, c.afterText]
      .join(' ')
      .toLowerCase()
      .includes(q);
  }

  private visible(index: number): CompareTextChange[] {
    return (
      this.results.get(index)?.result.changes.filter((c) => this.include(c)) ??
      []
    );
  }

  /* On the original's pages -------------------------------------------- */

  private drawOnPage(p: OverlayPage) {
    // (the viewer zoomed: its pages moved, so the pane follows them)
    if (this.pane.setScale(p.scale))
      requestAnimationFrame(() => this.syncPaneFromViewer());
    const index = this.leftPair.get(p.index + 1);
    if (index === undefined) {
      this.releaseGhost(p.index);
      return p.layer.replaceChildren();
    }
    this.ensure(index);
    const parts: HTMLElement[] = [];
    if (this.view === 'overlay') {
      const g = this.ghost(p, index);
      if (g) parts.push(g);
    } else this.releaseGhost(p.index);
    const entry = this.results.get(index);
    if (entry) {
      this.visible(index).forEach((c, i) => {
        const g = entry.geo.get(c);
        if (!g) return;
        const rects =
          this.view === 'overlay' ? [...g.before, ...g.afterFlat] : g.before;
        for (const r of rects)
          parts.push(
            this.mark(
              r,
              p.scale,
              c,
              index === this.current && i === this.active,
              () => this.select(index, i, false)
            )
          );
      });
    }
    p.layer.replaceChildren(...parts);
  }

  private mark(
    r: CompareRectangle,
    scale: number,
    c: CompareTextChange,
    active: boolean,
    onClick: () => void
  ): HTMLElement {
    const d = el('div', {
      class: `cmp-hl po-hit${active ? ' is-active' : ''}`,
      title: wording(c.description),
    });
    d.style.left = `${r.x * scale}px`;
    d.style.top = `${r.y * scale}px`;
    d.style.width = `${Math.max(r.width * scale, 2)}px`;
    d.style.height = `${Math.max(r.height * scale, 2)}px`;
    d.style.background = tint(TYPE_COLOUR[c.type] ?? COMPARE_COLORS.modified);
    d.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return d;
  }

  /** Overlay: the changed page laid over the original's, unrotated as its
   *  box is, at the same scale (BentoPDF's overlay, top left aligned) */
  private ghost(p: OverlayPage, index: number): HTMLElement | null {
    const pair = this.pairs[index];
    const right = this.right;
    const num = pair.rightPageNumber;
    if (!right || !num) {
      this.releaseGhost(p.index);
      return null;
    }
    let g = this.ghosts.get(p.index);
    if (!g || g.pair !== index || Math.abs(g.scale - p.scale) > 0.001) {
      const old =
        g && g.pair === index ? (g.ready ? g.render : g.old) : undefined;
      if (g && g.render !== old) g.render.cancel();
      if (g?.old && g.old !== old) g.old.cancel();
      const render = drawPage(right.doc, num, p.scale, true);
      const next = { pair: index, scale: p.scale, render, ready: false, old };
      this.ghosts.set(p.index, next);
      g = next;
      void render.done.then((ok) => {
        if (this.ghosts.get(p.index) !== next || !ok) return;
        next.ready = true;
        next.old?.cancel();
        next.old = undefined;
        this.overlay?.refreshPage(p.index);
      });
    }
    const shown = g.ready ? g.render : g.old;
    if (!shown) return null;
    const rg = this.rightGeo.get(num);
    const c = shown.canvas;
    c.className = 'cmp-ghost';
    if (rg) {
      c.style.width = `${rg.width * p.scale}px`;
      c.style.height = `${rg.height * p.scale}px`;
    }
    c.style.opacity = String(this.ghostOpacity());
    return c;
  }

  /** BentoPDF's updateOverlayPreviewState, for a pair with both pages */
  private ghostOpacity(): number {
    if (this.scope === 'content-only') return 0;
    return this.docVisible ? this.opacity : 0;
  }

  private releaseGhost(index: number) {
    const g = this.ghosts.get(index);
    if (!g) return;
    g.render.cancel();
    g.old?.cancel();
    this.ghosts.delete(index);
  }

  private releaseGhosts() {
    for (const i of [...this.ghosts.keys()]) this.releaseGhost(i);
  }

  /* The changed file's pane -------------------------------------------- */

  private paneMarks(index: number): PaneMark[] {
    const entry = this.results.get(index);
    if (!entry) return [];
    const out: PaneMark[] = [];
    this.visible(index).forEach((c, i) => {
      const g = entry.geo.get(c);
      if (!g) return;
      for (const r of g.after)
        out.push({
          ...r,
          type: c.type,
          background: tint(TYPE_COLOUR[c.type] ?? COMPARE_COLORS.modified),
          active: index === this.current && i === this.active,
          title: wording(c.description),
          onClick: () => this.select(index, i, false),
        });
    });
    return out;
  }

  private paneShown(): boolean {
    return (
      this.view === 'side-by-side' &&
      openSidePanelId(this.tabId) === PANEL &&
      !!this.side?.root.isConnected
    );
  }

  /** Viewer scrolled: the pane follows (Sync scroll) */
  private onViewerMoved() {
    const shown = new Set((this.overlay?.pages() ?? []).map((p) => p.index));
    for (const i of [...this.ghosts.keys()])
      if (!shown.has(i)) this.releaseGhost(i);
    if (this.driving === 'pane') return;
    this.syncPaneFromViewer();
  }

  /** The pane takes the viewer's spacing: its gap between pages and its
   *  margins, measured from the pages shown */
  private copySpacing() {
    const scroller = this.host.viewer.scrollArea();
    const area = scroller?.getBoundingClientRect();
    const rects = (this.overlay?.pages() ?? [])
      .map((p) => ({ index: p.index, r: p.layer.getBoundingClientRect() }))
      .sort((a, b) => a.index - b.index);
    if (!scroller || !area || !rects.length) return;
    let gap: number | null = null;
    for (let i = 1; i < rects.length; i++)
      if (rects[i].index === rects[i - 1].index + 1) {
        // (page top to page top, less the pane's whole-pixel page: no
        // drift from rounding, page after page)
        const pair = this.leftPair.get(rects[i - 1].index + 1);
        const h =
          (pair !== undefined && this.pane.slotHeight(pair)) ||
          Math.round(rects[i - 1].r.height);
        gap = rects[i].r.top - rects[i - 1].r.top - h;
        break;
      }
    const first = rects[0];
    // (the first page's offset from the top of the scrolled content)
    const g = this.leftGeo.get(first.index + 1);
    const above = rects[0].index
      ? rects[0].index * (gap ?? 0) +
        this.sumHeights(first.index) * (first.r.height / (g?.shownHeight || 1))
      : 0;
    const padTop = first.r.top - area.top + scroller.scrollTop - above;
    // (the viewer keeps the same margin all round; a page narrower than
    // the view is centred, as the pane centres it)
    this.pane.setSpacing(gap ?? 6, padTop, padTop);
  }

  /** Height (PDF points, as shown) of the original's pages before `index`
   *  (0-based) */
  private sumHeights(index: number): number {
    let h = 0;
    for (let i = 1; i <= index; i++) h += this.leftGeo.get(i)?.shownHeight ?? 0;
    return h;
  }

  private syncPaneFromViewer() {
    if (!this.sync || !this.paneShown()) return;
    const area = this.host.viewer.scrollArea()?.getBoundingClientRect();
    const pages = this.overlay?.pages() ?? [];
    if (!area || !pages.length) return;
    this.copySpacing();
    const y = area.top + 40;
    let best: { index: number; top: number; height: number } | null = null;
    let bestD = Infinity;
    for (const p of pages) {
      const r = p.layer.getBoundingClientRect();
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < bestD) {
        bestD = d;
        best = { index: p.index, top: r.top, height: r.height };
      }
    }
    if (!best) return;
    const pair = this.leftPair.get(best.index + 1);
    if (pair === undefined) return;
    const fraction = Math.min(
      1,
      Math.max(0, (y - best.top) / (best.height || 1))
    );
    this.drive('viewer');
    this.pane.alignTo(pair, fraction, 40);
  }

  /** Pane scrolled by the user: the viewer follows, and the pair at its
   *  top becomes the one listed */
  private onPaneScroll() {
    if (this.driving === 'viewer') return;
    const a = this.pane.anchor(40);
    if (!a) return;
    if (a.pair !== this.current) this.setCurrent(a.pair, false);
    if (!this.sync) return;
    const page = this.pairs[a.pair]?.leftPageNumber;
    if (!page) return;
    this.drive('pane');
    this.navUntil = performance.now() + 300;
    this.alignViewer(page, a.fraction);
  }

  /** The viewer scrolled so `fraction` down the page is 40 px below its
   *  top, as the pane is, keeping its sideways scroll */
  private alignViewer(page: number, fraction: number) {
    const v = this.host.viewer;
    const layer = this.overlay
      ?.pages()
      .find((p) => p.index === page - 1)?.layer;
    const area = v.scrollArea()?.getBoundingClientRect();
    const pos = v.scrollPos(this.tabId);
    if (layer && area && pos && v.isShowing(this.tabId)) {
      const r = layer.getBoundingClientRect();
      const by = r.top + fraction * r.height - (area.top + 40);
      try {
        const id = v.cap('document-manager').getActiveDocumentId();
        v.cap('viewport')
          .forDocument(id)
          .scrollTo({ x: pos.x, y: pos.y + by, behavior: 'instant' });
        return;
      } catch {
        /* below */
      }
    }
    // (the page isn't drawn yet: there by its own coordinates)
    const g = this.leftGeo.get(page);
    this.scrollViewer(
      page,
      { x: 0, y: fraction * (g?.height ?? 792) },
      false,
      40
    );
  }

  private drive(who: 'viewer' | 'pane') {
    this.driving = who;
    clearTimeout(this.drivingTimer);
    this.drivingTimer = setTimeout(() => (this.driving = null), 150);
  }

  /** The viewer scrolled so a point of a page (PDF points, unrotated) is
   *  `offset` px below the top. Uses the viewer's scroll plugin through
   *  Viewer.cap (see the notes' host requests) */
  private scrollViewer(
    page: number,
    point: { x: number; y: number } | null,
    smooth: boolean,
    offset = 40
  ) {
    const v = this.host.viewer;
    if (!point || !v.isShowing(this.tabId)) return this.host.goToPage(page);
    try {
      const id = v.cap('document-manager').getActiveDocumentId();
      const h = v.scrollArea()?.clientHeight || 600;
      v.cap('scroll')
        .forDocument(id)
        .scrollToPage({
          pageNumber: page,
          pageCoordinates: point,
          alignX: smooth ? 30 : undefined,
          alignY: (offset / h) * 100,
          behavior: smooth ? 'smooth' : 'instant',
        });
    } catch {
      this.host.goToPage(page);
    }
  }

  /** Side by side: both files' pages fit the width of their halves (the
   *  Changed pane follows the viewer's zoom), with no side scrolling and
   *  no wide margins. Only as it starts: zooming after is the user's. */
  private fitBeside() {
    if (this.view !== 'side-by-side' || !this.right) return;
    requestAnimationFrame(() => {
      const v = this.host.viewer;
      const zoom = v.zoom(this.tabId);
      const width = this.host.pageSizes()[this.host.currentPage() - 1]?.width;
      const host = document.getElementById('viewer-host')?.clientWidth ?? 0;
      const pane =
        document.querySelector<HTMLElement>('.cmp-pane-scroll')?.clientWidth ??
        host;
      // (a margin each side, and room for a vertical scroll bar)
      const room = Math.min(host, pane) - 40;
      if (!zoom || !width || room <= 0) return;
      const fit = Math.min(room / width, 1.5);
      if (Math.abs(fit - zoom) > 0.01) v.setZoom(this.tabId, fit);
    });
  }

  /* Selecting and stepping ------------------------------------------- */

  private onViewerPage(page: number) {
    if (performance.now() < this.navUntil) return;
    const index = this.leftPair.get(page);
    if (index === undefined || index === this.current) return;
    this.setCurrent(index, false);
  }

  /** The pair listed; `go`: bring it into view on both sides */
  private setCurrent(index: number, go: boolean) {
    if (!this.pairs[index]) return;
    this.current = index;
    this.active = 0;
    this.ensure(index, true);
    this.refreshAll();
    if (!go) return;
    const pair = this.pairs[index];
    if (pair.leftPageNumber) {
      this.navUntil = performance.now() + 800;
      this.drive('pane');
      this.host.goToPage(pair.leftPageNumber);
    }
    if (this.paneShown()) {
      this.drive('pane');
      this.pane.scrollToRect(index, null, false);
    }
  }

  private select(index: number, i: number, scroll = true) {
    if (index !== this.current) {
      this.current = index;
      this.ensure(index, true);
    }
    this.active = i;
    this.refreshAll();
    if (scroll) this.scrollToChange(index, i);
  }

  /** BentoPDF's scrollToChange: both sides to 40 px above the change */
  private scrollToChange(index: number, i: number) {
    const c = this.visible(index)[i];
    const g = c && this.results.get(index)?.geo.get(c);
    if (!g) return;
    const pair = this.pairs[index];
    this.drive('pane');
    if (pair.leftPageNumber) {
      const r =
        g.before[0] ?? (this.view === 'overlay' ? g.afterFlat[0] : undefined);
      this.navUntil = performance.now() + 900;
      this.scrollViewer(
        pair.leftPageNumber,
        r ? { x: r.x, y: r.y } : null,
        true
      );
    }
    if (this.paneShown()) this.pane.scrollToRect(index, g.after[0] ?? null);
  }

  private stepChange(by: 1 | -1) {
    const n = this.visible(this.current).length;
    if (!n) return;
    this.select(this.current, (this.active + by + n) % n);
  }

  /* Status --------------------------------------------------------------- */

  private setStatus(text: string | null, percent?: number) {
    this.status = text ? { text, percent } : null;
    const s = this.side;
    if (!s) return;
    s.status.hidden = !this.status;
    s.statusText.textContent = this.status?.text ?? '';
    const p = this.status?.percent;
    s.statusBar.classList.toggle('is-indeterminate', p === undefined);
    s.statusBar.style.width = p === undefined ? '' : `${Math.round(p)}%`;
  }

  /* Export ----------------------------------------------------------------- */

  private async export(values: Values): Promise<void> {
    if (this.exporting || !this.right || !this.left || !this.pairs.length)
      return;
    const L = this.L;
    if (!L || !this.caches) return;
    const gen = this.gen;
    const mode = String(values.exportMode ?? 'split') as ComparePdfExportMode;
    const overlay = this.view === 'overlay';
    this.exporting = true;
    this.panel.busy(SPEC.action.busy);
    try {
      const bytes = await exportComparison(
        L,
        mode,
        this.context(),
        this.left.bytes,
        this.right.bytes,
        this.pairs,
        (n, total) => {
          if (gen === this.gen)
            this.panel.busy(
              `Rendering page ${n} of ${total}…`,
              (n / total) * 100
            );
        },
        {
          // BentoPDF's values: the overlay's settings in Overlay, else its
          // defaults (the second file shown at 50%)
          showOverlayDocument: overlay
            ? this.scope === 'all' && this.docVisible
            : undefined,
          overlayOpacity: overlay ? this.opacity : undefined,
          includeChange: (c) => this.include(c),
        }
      );
      if (gen !== this.gen) return;
      this.panel.busy('Opening…');
      await this.host.openNew(
        new File(
          [bytes.slice().buffer as ArrayBuffer],
          exportName(this.host.docName(), this.right.name),
          {
            type: 'application/pdf',
          }
        )
      );
    } catch (err) {
      console.error(err);
      if (gen === this.gen) this.host.error(EXPORT_FAILED);
    } finally {
      this.exporting = false;
      this.panel.idle();
      this.runState();
      if (!this.running && !this.pairing) this.setStatus(null);
    }
  }

  /* The Compare panel ---------------------------------------------------- */

  sideWidth(): number {
    if (this.view !== 'side-by-side' || !this.right) return COLUMN_W;
    const stage =
      document.getElementById('doc-stage')?.clientWidth ?? window.innerWidth;
    const pane = Math.floor((stage - COLUMN_W) / 2);
    return pane >= MIN_PANE_W ? COLUMN_W + pane : COLUMN_W;
  }

  renderSide(): HTMLElement {
    this.side ??= this.buildSide();
    const s = this.side;
    const keep = s.root.isConnected
      ? { pane: this.pane.scrollState(), col: s.col.scrollTop }
      : null;
    const wide = this.sideWidth() > COLUMN_W;
    s.originalName.textContent = this.host.docName();
    s.originalName.title = this.host.docName();
    s.root.dataset.view = this.view;
    s.root.classList.toggle('is-wide', wide);
    s.root.classList.toggle(
      'is-stacked',
      !wide && this.view === 'side-by-side' && !!this.right
    );
    this.refreshSide();
    if (keep)
      requestAnimationFrame(() => {
        this.pane.restoreScroll(keep.pane);
        s.col.scrollTop = keep.col;
      });
    else requestAnimationFrame(() => this.syncPaneFromViewer());
    return s.root;
  }

  private buildSide() {
    const statusText = el('span', { class: 'cmp-status-text' });
    const statusBar = el('span', { class: 'cmp-status-bar' });
    const status = el(
      'div',
      { class: 'cmp-status', role: 'status', 'aria-live': 'polite' },
      statusText,
      el('span', { class: 'cmp-status-track' }, statusBar)
    );

    // The page pair (BentoPDF's page navigation, which steps pairs)
    const pairTitle = el('strong', { class: 'cmp-pair-title' });
    const pairSub = el('small', { class: 'cmp-pair-sub' });
    const prevPair = iconButton('chevronLeft', 'Previous pair', () =>
      this.setCurrent(this.current - 1, true)
    );
    const nextPair = iconButton('chevronRight', 'Next pair', () =>
      this.setCurrent(this.current + 1, true)
    );
    const pairNav = el(
      'div',
      { class: 'cmp-pairs' },
      prevPair,
      el(
        'div',
        { class: 'cmp-pair-text', 'aria-live': 'polite' },
        pairTitle,
        pairSub
      ),
      nextPair
    );

    const viewSeg = segmented(
      'View',
      [
        { value: 'side-by-side', label: 'Side by side' },
        { value: 'overlay', label: 'Overlay' },
      ],
      () => this.view,
      (v) => this.setView(v as 'side-by-side' | 'overlay')
    );

    const syncId = `cmp-sync-${this.tabId}`;
    const syncBox = el('input', { type: 'checkbox', id: syncId });
    syncBox.addEventListener('change', () => {
      this.sync = syncBox.checked;
      if (this.sync) this.syncPaneFromViewer();
    });
    const sideOpts = el(
      'label',
      { class: 'tp-field tp-check', for: syncId },
      syncBox,
      el('span', {}, el('span', { class: 'tp-label' }, 'Sync scroll'))
    );

    const scopeSeg = segmented(
      'Show',
      [
        { value: 'all', label: 'All changes' },
        { value: 'content-only', label: 'Content only' },
      ],
      () => this.scope,
      (v) => this.setScope(v as 'all' | 'content-only')
    );
    const opId = `cmp-opacity-${this.tabId}`;
    const opacity = el('input', {
      type: 'range',
      class: 'tp-range',
      id: opId,
      min: '0',
      max: '100',
      step: '5',
    });
    const opacityOut = el('output', { class: 'tp-range-value', for: opId });
    opacity.addEventListener('input', () => {
      this.opacity = Number(opacity.value) / 100;
      // (moving it shows the changed file again, as in BentoPDF)
      this.docVisible = true;
      this.overlay?.refresh();
      this.refreshSide();
    });
    const opacityField = el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: opId }, 'Opacity'),
      el('span', { class: 'tp-range-row' }, opacity, opacityOut)
    );
    const flicker = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn cmp-flicker',
        title: 'Hide or show the changed file',
      },
      'Flicker'
    );
    flicker.addEventListener('click', () => {
      this.docVisible = !this.docVisible;
      this.overlay?.refresh();
      this.refreshSide();
    });
    const overlayOpts = el(
      'div',
      { class: 'cmp-overlay-opts' },
      scopeSeg.el,
      opacityField,
      el('div', { class: 'tp-field' }, flicker)
    );

    const preview = el('figure', { class: 'cmp-preview' });

    const searchId = `cmp-search-${this.tabId}`;
    const searchInput = el('input', {
      type: 'search',
      id: searchId,
      class: 'pref-select tp-control tp-text',
      placeholder: 'Search changes',
      autocomplete: 'off',
    });
    searchInput.addEventListener('input', () => {
      this.search = searchInput.value;
      this.active = 0;
      this.refreshAll();
    });
    const searchField = el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: searchId }, 'Search changes'),
      searchInput
    );

    const typePills = TYPE_PILLS.map((t) => {
      const b = pill(t.label, TYPE_COLOUR[t.filter]);
      b.el.addEventListener('click', () => {
        if (b.el.disabled) return;
        this.filter = this.filter === t.filter ? 'all' : t.filter;
        this.active = 0;
        this.refreshAll();
      });
      return { ...t, ...b };
    });
    const catPills = CATEGORY_PILLS.map((c) => {
      const b = pill(c.label, null);
      b.el.addEventListener('click', () => {
        if (b.el.disabled) return;
        this.categories[c.key] = !this.categories[c.key];
        this.active = 0;
        this.refreshAll();
      });
      return { ...c, ...b };
    });
    const typeGroup = el(
      'div',
      { class: 'tp-field' },
      el(
        'span',
        { class: 'tp-label', id: `cmp-types-${this.tabId}` },
        'Change type'
      ),
      el(
        'div',
        {
          class: 'cmp-pills',
          role: 'group',
          'aria-labelledby': `cmp-types-${this.tabId}`,
        },
        ...typePills.map((p) => p.el)
      )
    );
    const catGroup = el(
      'div',
      { class: 'tp-field' },
      el(
        'span',
        { class: 'tp-label', id: `cmp-cats-${this.tabId}` },
        'Content'
      ),
      el(
        'div',
        {
          class: 'cmp-pills',
          role: 'group',
          'aria-labelledby': `cmp-cats-${this.tabId}`,
        },
        ...catPills.map((p) => p.el)
      )
    );

    const prevChange = iconButton('chevronUp', 'Previous change', () =>
      this.stepChange(-1)
    );
    const nextChange = iconButton('chevronDown', 'Next change', () =>
      this.stepChange(1)
    );
    const changePos = el('span', { class: 'cmp-change-pos' });
    const changeNav = el(
      'div',
      { class: 'cmp-change-nav' },
      el('span', { class: 'tp-label' }, 'Changes'),
      changePos,
      prevChange,
      nextChange
    );

    const list = el('div', { class: 'cmp-list', role: 'list' });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (!(e.target as Element).closest('.cmp-item')) return;
      e.preventDefault();
      this.stepChange(e.key === 'ArrowDown' ? 1 : -1);
      list.querySelector<HTMLElement>('.cmp-item.is-active')?.focus();
    });
    const empty = el('p', { class: 'cmp-empty' });

    const results = el(
      'div',
      { class: 'cmp-results' },
      pairNav,
      preview,
      searchField,
      typeGroup,
      catGroup,
      changeNav,
      list
    );
    const col = el(
      'div',
      { class: 'cmp-col' },
      status,
      viewSeg.el,
      sideOpts,
      overlayOpts,
      results,
      empty
    );
    // Side by side: the open document's label, floating over the viewer
    // (the changed file's is the pane's head)
    const originalName = el('span', { class: 'cmp-pane-name' });
    const originalLabel = el(
      'div',
      { class: 'cmp-side-label is-original' },
      el('span', { class: 'cmp-pane-label' }, 'Original'),
      originalName
    );
    const root = el('div', { class: 'cmp' }, originalLabel, this.pane.el, col);
    return {
      root,
      originalName,
      col,
      status,
      statusText,
      statusBar,
      pairNav,
      pairTitle,
      pairSub,
      prevPair,
      nextPair,
      viewSeg,
      syncBox,
      sideOpts,
      overlayOpts,
      scopeSeg,
      opacity,
      opacityOut,
      opacityField,
      flicker,
      preview,
      results,
      searchInput,
      typePills,
      catPills,
      changePos,
      prevChange,
      nextChange,
      list,
      empty,
    };
  }

  private setView(v: 'side-by-side' | 'overlay') {
    if (v === this.view) return;
    this.view = v;
    this.active = Math.min(
      this.active,
      Math.max(0, this.visible(this.current).length - 1)
    );
    if (v === 'overlay') this.releasePreview();
    else this.releaseGhosts();
    this.overlay?.refresh();
    refreshSidePanel(this.tabId, PANEL);
    this.refreshAll();
    this.fitBeside();
  }

  private setScope(v: 'all' | 'content-only') {
    this.scope = v;
    if (v === 'content-only') {
      if (this.filter === 'style-changed') this.filter = 'all';
      this.docVisible = false;
    } else this.docVisible = true;
    this.active = 0;
    this.refreshAll();
  }

  /** Everything that shows the comparison drawn again */
  private refreshAll() {
    this.overlay?.refresh();
    this.pane.refreshMarks();
    this.refreshSide();
  }

  private refreshSide() {
    const s = this.side;
    if (!s) return;
    const hasRight = !!this.right;
    const ready = hasRight && this.pairs.length > 0;
    const overlay = this.view === 'overlay';
    const contentOnly = overlay && this.scope === 'content-only';
    this.setStatus(this.status?.text ?? null, this.status?.percent);

    s.viewSeg.update();
    s.sideOpts.hidden = overlay;
    s.syncBox.checked = this.sync;
    s.overlayOpts.hidden = !overlay;
    s.scopeSeg.update();
    s.opacity.value = String(Math.round(this.opacity * 100));
    s.opacityOut.textContent = `${Math.round(this.opacity * 100)}%`;
    s.opacity.disabled = contentOnly;
    s.flicker.disabled = contentOnly;
    s.flicker.setAttribute('aria-pressed', String(!this.docVisible));

    s.results.hidden = !ready;
    s.empty.hidden = ready && this.visible(this.current).length > 0;

    if (!ready) {
      s.empty.textContent = !hasRight
        ? 'Choose a PDF to compare with.'
        : this.pairing
          ? 'Comparing…'
          : '';
      s.empty.hidden = !s.empty.textContent;
      this.releasePreview();
      return;
    }

    const pair = this.pairs[this.current];
    s.pairTitle.textContent = `Pair ${this.current + 1} of ${this.pairs.length}`;
    s.pairSub.textContent =
      pair.leftPageNumber && pair.rightPageNumber
        ? `Page ${pair.leftPageNumber} ↔ changed page ${pair.rightPageNumber}`
        : pair.leftPageNumber
          ? `Page ${pair.leftPageNumber}, not in the changed file`
          : `Changed page ${pair.rightPageNumber}, not in the original`;
    s.prevPair.disabled = this.current <= 0;
    s.nextPair.disabled = this.current >= this.pairs.length - 1;

    const entry = this.results.get(this.current);
    const counts = entry?.result.summary ?? emptySummary();
    const cats = entry?.result.categorySummary;
    const eff = this.effectiveCategories();
    for (const t of s.typePills) {
      t.count.textContent = String(counts[t.sum]);
      t.el.setAttribute('aria-pressed', String(this.filter === t.filter));
      t.el.disabled = t.filter === 'style-changed' && contentOnly;
    }
    for (const c of s.catPills) {
      c.count.textContent = String(cats?.[c.key] ?? 0);
      c.el.setAttribute('aria-pressed', String(eff[c.key]));
      c.el.disabled = c.key === 'formatting' && contentOnly;
    }

    const shown = this.visible(this.current);
    if (this.active >= shown.length) this.active = 0;
    s.prevChange.disabled = s.nextChange.disabled = shown.length === 0;
    s.changePos.textContent = shown.length
      ? `${this.active + 1} of ${shown.length}`
      : '';

    // The list, grouped by type (BentoPDF's order: as they come)
    const hadFocus = s.list.contains(document.activeElement);
    const groups = new Map<string, { c: CompareTextChange; i: number }[]>();
    shown.forEach((c, i) => {
      const g = groups.get(c.type) ?? [];
      g.push({ c, i });
      groups.set(c.type, g);
    });
    const nodes: Node[] = [];
    for (const [type, items] of groups) {
      const colour = TYPE_COLOUR[type];
      const dot = el('span', { class: 'cmp-dot', 'aria-hidden': 'true' });
      if (colour) dot.style.background = solid(colour);
      nodes.push(
        el(
          'div',
          { class: 'cmp-group', role: 'presentation' },
          dot,
          el('span', { class: 'cmp-group-label' }, GROUP_LABEL[type] ?? type),
          el('span', { class: 'cmp-group-count' }, String(items.length))
        )
      );
      for (const { c, i } of items) {
        const on = i === this.active;
        const item = el(
          'button',
          {
            type: 'button',
            class: `cmp-item${on ? ' is-active' : ''}`,
            role: 'listitem',
            'aria-current': on ? 'true' : undefined,
          },
          ...describe(c.description)
        );
        item.addEventListener('click', () => this.select(this.current, i));
        nodes.push(item);
      }
    }
    s.list.replaceChildren(...nodes);
    if (hadFocus)
      s.list.querySelector<HTMLElement>('.cmp-item.is-active')?.focus();
    s.list
      .querySelector('.cmp-item.is-active')
      ?.scrollIntoView({ block: 'nearest' });

    if (!shown.length)
      s.empty.textContent = !entry
        ? 'Comparing…'
        : entry.result.status === 'match'
          ? 'No differences on this page.'
          : 'No changes match the filters.';

    this.drawPreview();
  }

  /** Overlay, on a page only the changed file has: the original's viewer
   *  can't show it, so it shows here (BentoPDF shows it alone) */
  private drawPreview() {
    const s = this.side;
    if (!s) return;
    const pair = this.pairs[this.current];
    const num = pair?.rightPageNumber;
    if (this.view !== 'overlay' || !this.right || !num || pair.leftPageNumber) {
      this.releasePreview();
      return;
    }
    const g = this.rightGeo.get(num);
    const width = COLUMN_W - 34;
    const scale = width / (g?.shownWidth || 612);
    if (!this.preview || this.preview.pair !== this.current) {
      this.releasePreview();
      const render = drawPage(this.right.doc, num, scale);
      render.canvas.className = 'cmp-preview-canvas';
      this.preview = { pair: this.current, render };
    }
    const marks = el('div', { class: 'cmp-marks' });
    for (const m of this.paneMarks(this.current)) {
      const d = el('div', {
        class: `cmp-hl${m.active ? ' is-active' : ''}`,
        title: m.title,
      });
      d.style.left = `${m.x * scale}px`;
      d.style.top = `${m.y * scale}px`;
      d.style.width = `${Math.max(m.width * scale, 2)}px`;
      d.style.height = `${Math.max(m.height * scale, 2)}px`;
      d.style.background = tint(TYPE_COLOUR[m.type] ?? COMPARE_COLORS.modified);
      d.addEventListener('click', m.onClick);
      marks.append(d);
    }
    const page = el(
      'div',
      { class: 'cmp-preview-page' },
      this.preview.render.canvas,
      marks
    );
    page.style.width = `${width}px`;
    page.style.height = `${(g?.shownHeight ?? 792) * scale}px`;
    s.preview.replaceChildren(
      el('figcaption', {}, `Only in the changed file: page ${num}`),
      page
    );
    s.preview.hidden = false;
  }

  private releasePreview() {
    this.preview?.render.cancel();
    this.preview = undefined;
    if (this.side) {
      this.side.preview.replaceChildren();
      this.side.preview.hidden = true;
    }
  }

  onSideClosed() {
    this.releasePreview();
  }

  dispose() {
    this.gen++;
    this.queue = [];
    sessions.delete(this.tabId);
    for (const off of this.unsubs) off();
    this.unsubs = [];
    clearTimeout(this.drivingTimer);
    clearTimeout(this.resizeTimer);
    this.overlay?.destroy();
    this.overlay = undefined;
    this.releaseGhosts();
    this.releasePreview();
    this.pane.destroy();
    this.side?.root.remove();
    void this.left?.doc.destroy();
    void this.right?.doc.destroy();
    this.left = this.right = undefined;
    this.locked = undefined;
    closeSidePanel(this.tabId, PANEL);
    // (its rail button goes too)
    refreshSidePanel(this.tabId);
  }
}

/* Controls for the Compare panel, in the left panel's look -------------- */

function segmented(
  label: string,
  options: { value: string; label: string }[],
  get: () => string,
  set: (v: string) => void
) {
  const seg = el('div', {
    class: 'tp-seg',
    role: 'radiogroup',
    'aria-label': label,
  });
  const buttons = options.map((o) => {
    const b = el(
      'button',
      { type: 'button', role: 'radio', class: 'tp-seg-btn' },
      o.label
    );
    b.addEventListener('click', () => {
      set(o.value);
      update();
    });
    seg.append(b);
    return b;
  });
  const update = () =>
    buttons.forEach((b, i) => {
      const on = options[i].value === get();
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
  seg.addEventListener('keydown', (e) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === get());
    const next = (i + step + options.length) % options.length;
    set(options[next].value);
    update();
    buttons[next].focus();
  });
  update();
  return {
    el: el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, label),
      seg
    ),
    update,
  };
}

function pill(label: string, colour: Rgb | null) {
  const count = el('span', { class: 'cmp-count' }, '0');
  const dot = colour
    ? el('span', { class: 'cmp-dot', 'aria-hidden': 'true' })
    : null;
  if (dot && colour) dot.style.background = solid(colour);
  const b = el(
    'button',
    { type: 'button', class: 'cmp-pill', 'aria-pressed': 'false' },
    dot,
    el('span', {}, label),
    count
  );
  return { el: b, count };
}

/* On-page styles (the viewer's pages are in its shadow root) ------------- */

const OVERLAY_CSS = `
.cmp-layer .cmp-hl { position: absolute; border-radius: 2px; cursor: pointer; }
.cmp-layer .cmp-hl.is-active { outline: 2px solid var(--accent); outline-offset: 1px; }
.cmp-layer .cmp-ghost { position: absolute; left: 0; top: 0; pointer-events: none;
  transition: opacity 150ms ease-in-out; }
@media (prefers-reduced-motion: reduce) { .cmp-layer .cmp-ghost { transition: none; } }
`;

/* Registration -------------------------------------------------------- */

function showingSession(): CompareSession | undefined {
  for (const s of sessions.values()) if (s.isDocMode && s.isShowing()) return s;
  return undefined;
}

registerSidePanel({
  id: PANEL,
  label: 'Compare',
  icon: 'compare',
  available: (tabId) => !!sessions.get(tabId)?.isDocMode,
  render: (tabId) => sessions.get(tabId)?.renderSide() ?? el('div'),
  onClose: (tabId) => sessions.get(tabId)?.onSideClosed(),
  // Side by side widens it: the changed file's pages beside its controls
  get width() {
    return showingSession()?.sideWidth() ?? COLUMN_W;
  },
});

const tool: CustomTool = {
  id: 'compare-pdfs',
  startsEmpty: true,
  mount(host): MountedTool {
    const s = new CompareSession(host);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
