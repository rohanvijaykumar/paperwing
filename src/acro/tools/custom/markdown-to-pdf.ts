/**
 * Markdown to PDF (BentoPDF `markdown-to-pdf`), drawn by Paperwing.
 *
 * Placement (review/tool-audit/PLACEMENT.md, Decided 5): the editor and its
 * live preview side by side in the document area (host.documentArea()),
 * with Sync scroll in the editor's header; Open file…, the preset, the four
 * options and Export PDF in the left panel. It starts in an empty workspace.
 *
 * Everything BentoPDF's tool does stays (markdown-it presets and plugins,
 * code highlighting, KaTeX, Mermaid, table of contents, task lists, emoji,
 * footnotes; Tab inserts two spaces; Ctrl+S exports), run by BentoPDF's own
 * code (markdown-to-pdf-render.ts). The preview is the exported page: A4
 * paper, 16 mm margins, BentoPDF's export styles. The PDF opens in a new tab.
 *
 * Bugs fixed (PLACEMENT.md): the four options show only under the Default
 * preset (the others ignore them); a file that can't be read says so; the
 * text is kept between uses (BentoPDF lost it and always started with its
 * demo, which now shows only the first time).
 */
import './markdown-to-pdf.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import {
  createRenderer,
  demoText,
  makePdf,
  presetOptions,
  printCss,
  type MarkdownRenderer,
  type MdOptions,
  type Preset,
} from './markdown-to-pdf-render';

const ID = 'markdown-to-pdf';
/** The text, kept between uses */
const DRAFT_KEY = 'paperwing:markdown-to-pdf:text';
/** BentoPDF's file input (mdFileInput) */
const ACCEPT = '.md,.markdown,.txt';
/** BentoPDF's name for the export */
const PDF_NAME = 'Markdown.pdf';
/** A4's width in CSS pixels (the preview's paper) */
const PAPER_W = (210 / 25.4) * 96;
/** Room around the paper in the preview */
const PAPER_GAP = 24;
/** Typing pause before the preview follows (Mermaid is slow to redraw) */
const RENDER_DELAY = 120;

const isPreset = (v: unknown): v is Preset =>
  v === 'default' || v === 'commonmark' || v === 'zero';

/** The left panel's options (drawn by panel.ts, as every tool's; a batch
 *  action's Markdown to PDF step has the same) */
export const MARKDOWN_SPEC = defineTool({
  id: ID,
  input: 'none',
  groups: [
    {
      title: 'Markdown',
      fields: [
        {
          key: 'preset',
          kind: 'select',
          label: 'Preset',
          default: 'default',
          bento: '#mdPreset',
          options: [
            { value: 'default', label: 'Default (GitHub style)' },
            { value: 'commonmark', label: 'CommonMark (strict)' },
            { value: 'zero', label: 'Minimal' },
          ],
        },
      ],
    },
    {
      title: 'Options',
      fields: [
        {
          key: 'html',
          kind: 'checkbox',
          label: 'Allow HTML tags',
          default: true,
          bento: '#mdOptHtml',
          when: (v) => v.preset === 'default',
        },
        {
          key: 'breaks',
          kind: 'checkbox',
          label: 'Line breaks become new lines',
          default: false,
          bento: '#mdOptBreaks',
          when: (v) => v.preset === 'default',
        },
        {
          key: 'linkify',
          kind: 'checkbox',
          label: 'Turn URLs into links',
          default: true,
          bento: '#mdOptLinkify',
          when: (v) => v.preset === 'default',
        },
        {
          key: 'typographer',
          kind: 'checkbox',
          label: 'Smart quotes and dashes',
          default: true,
          bento: '#mdOptTypographer',
          when: (v) => v.preset === 'default',
        },
      ],
    },
  ],
  action: { label: 'Export PDF', busy: 'Making the PDF…', bento: '#mdExport' },
  result: 'tab',
  done: '',
  ignore: {
    '#mdUpload': 'Open file… in the left panel (drawn by the tool)',
    '#mdFileInput': 'Open file… in the left panel (drawn by the tool)',
    '#mdTextarea': 'The editor, in the document area',
    '#mdPreview': 'The preview, in the document area',
    '#mdSyncScroll': "Sync scroll, in the editor's header",
    '#themeToggle': "Follows Paperwing's theme",
    '#mdSettings': 'The options sit in the left panel',
    '#mdSettingsModal': 'The options sit in the left panel',
    '#mdCloseSettings': 'The options sit in the left panel',
  },
});

export function markdownOptions(v: Values): { preset: Preset; options: MdOptions } {
  const preset = isPreset(v.preset) ? v.preset : 'default';
  return {
    preset,
    options:
      preset === 'default'
        ? {
            html: v.html !== false,
            breaks: v.breaks === true,
            linkify: v.linkify !== false,
            typographer: v.typographer !== false,
          }
        : presetOptions(preset),
  };
}

function readDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function saveDraft(text: string): void {
  try {
    localStorage.setItem(DRAFT_KEY, text);
  } catch {
    /* too large, or storage is off: kept for this session only */
  }
}

/** BentoPDF's export styles for the preview's shadow root: what styles the
 *  exported page's `body` styles the paper's content box instead */
function scopeToPage(css: string): string {
  return css
    .replace(/(^|[\s,{}])html\s*,\s*body(?![\w-])/g, '$1.md-page')
    .replace(/(^|[\s,{}])body(?![\w-])/g, '$1.md-page');
}

/** The paper itself (A4, 16 mm margins), around BentoPDF's page */
const PAPER_CSS = `
:host { all: initial; display: block; }
.md-paper {
  box-sizing: border-box;
  width: 210mm;
  min-height: 297mm;
  padding: 16mm;
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.18), 0 0 0 1px rgb(0 0 0 / 0.06);
}
.md-page a[href] { cursor: pointer; }
`;

let uid = 0;

class MarkdownSession {
  readonly leftEl = el('div', { class: 'mdt-left' });
  private readonly panel: ToolPanel;
  private readonly fileGroup: HTMLElement;
  private readonly fileInput: HTMLInputElement;
  private readonly area: HTMLElement;
  private readonly view: HTMLElement;
  private readonly editor: HTMLTextAreaElement;
  private readonly scroller: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly page: HTMLElement;
  private readonly syncBtn: HTMLButtonElement;
  private renderer: MarkdownRenderer | null = null;
  private ready: Promise<void>;
  private current: { preset: Preset; options: MdOptions };
  private syncScroll = false;
  private isSyncing = false;
  private escaped = false;
  private exporting = false;
  private disposed = false;
  private edited = false;
  private renderTimer = 0;
  private draftTimer = 0;
  private syncTimer = 0;
  private rendering: Promise<void> = Promise.resolve();
  private readonly resize: ResizeObserver;

  constructor(private readonly host: CustomToolHost) {
    const n = ++uid;

    // Left panel: Open file…, then the options and Export PDF
    this.panel = toolPanel(MARKDOWN_SPEC, host, () => void this.exportPdf());
    this.current = markdownOptions(this.panel.values());
    this.fileInput = el('input', {
      type: 'file',
      accept: ACCEPT,
      hidden: true,
    });
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = '';
      if (file) void this.loadFile(file);
    });
    const open = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('folder', 14),
      'Open file…'
    );
    open.addEventListener('click', () => this.fileInput.click());
    this.fileGroup = el(
      'section',
      { class: 'tp-group mdt-file' },
      el('h3', { class: 'tp-group-title' }, 'File'),
      el(
        'div',
        { class: 'tp-field' },
        open,
        el(
          'small',
          { class: 'tp-hint' },
          "A .md, .markdown or .txt file. Its text replaces the editor's."
        ),
        this.fileInput
      )
    );
    this.leftEl.append(this.panel.el);
    this.injectFile();
    this.leftEl.addEventListener('change', (e) => this.optionsChanged(e));
    // Reset to defaults draws the panel again
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset')) return;
      this.injectFile();
      this.optionsChanged(e);
    });

    // Document area: the editor and the preview side by side
    const hintId = `mdt-hint-${n}`;
    this.editor = el('textarea', {
      class: 'mdt-textarea',
      spellcheck: 'false',
      'aria-label': 'Markdown',
      'aria-describedby': hintId,
      placeholder: 'Type Markdown here',
    });
    this.syncBtn = el(
      'button',
      {
        type: 'button',
        class: 'mdt-toggle',
        'aria-pressed': 'false',
        title: 'Scroll the editor and the preview together',
      },
      icon('compare', 15),
      el('span', {}, 'Sync scroll')
    );
    this.syncBtn.addEventListener('click', () => {
      this.syncScroll = !this.syncScroll;
      this.syncBtn.setAttribute('aria-pressed', String(this.syncScroll));
      this.syncBtn.classList.toggle('is-on', this.syncScroll);
    });

    this.sheet = el('div', { class: 'mdt-sheet' });
    const shadow = this.sheet.attachShadow({ mode: 'open' });
    this.page = el('div', { class: 'md-page' });
    shadow.append(el('style', {}), el('div', { class: 'md-paper' }, this.page));
    shadow.addEventListener('click', (e) => this.previewClick(e));
    this.scroller = el(
      'div',
      {
        class: 'mdt-preview',
        tabindex: '0',
        role: 'region',
        'aria-label': 'Preview',
      },
      this.sheet
    );

    this.view = el(
      'div',
      { class: 'mdt' },
      el(
        'section',
        { class: 'mdt-pane', 'aria-label': 'Markdown' },
        el(
          'header',
          { class: 'mdt-head' },
          el('h2', {}, 'Markdown'),
          this.syncBtn
        ),
        this.editor,
        el(
          'span',
          { class: 'mdt-sr', id: hintId },
          'Tab inserts two spaces. Press Escape, then Tab, to move on. Ctrl+S exports.'
        )
      ),
      el(
        'section',
        { class: 'mdt-pane mdt-pane-preview', 'aria-label': 'Preview' },
        el('header', { class: 'mdt-head' }, el('h2', {}, 'Preview')),
        this.scroller
      )
    );
    this.area = host.documentArea();
    this.area.append(this.view);

    this.editor.addEventListener('input', () => {
      this.edited = true;
      this.scheduleRender();
      this.scheduleDraft();
    });
    this.editor.addEventListener('keydown', (e) => this.editorKey(e));
    this.editor.addEventListener('scroll', () =>
      this.follow(this.editor, this.scroller)
    );
    this.scroller.addEventListener('scroll', () =>
      this.follow(this.scroller, this.editor)
    );

    // The paper fits the preview's width
    this.resize = new ResizeObserver(() => this.fitPaper());
    this.resize.observe(this.scroller);

    // The text: what was there last time, else BentoPDF's demo
    const draft = readDraft();
    if (draft !== null) this.editor.value = draft;
    this.ready = this.start(draft === null, shadow);
  }

  private async start(useDemo: boolean, shadow: ShadowRoot): Promise<void> {
    try {
      const [renderer, print, demo] = await Promise.all([
        createRenderer(),
        printCss(),
        useDemo ? demoText() : Promise.resolve(''),
      ]);
      if (this.disposed) return;
      const [bento = '', ...rest] = renderer.previewCss();
      (shadow.firstChild as HTMLStyleElement).textContent = [
        scopeToPage(bento),
        ...rest,
        scopeToPage(print),
        PAPER_CSS,
      ].join('\n');
      this.renderer = renderer;
      renderer.configure(this.current.preset, this.current.options);
      if (useDemo && !this.edited) this.editor.value = demo;
      await this.renderNow();
    } catch (err) {
      if (this.disposed) return;
      console.error('Markdown to PDF:', err);
      this.host.error("Couldn't start the Markdown editor");
    }
  }

  /** Open file… sits first in the panel (drawn again by Reset) */
  private injectFile() {
    const body = this.panel.el.querySelector('.tp-body');
    if (body && this.fileGroup.parentElement !== body)
      body.prepend(this.fileGroup);
  }

  /** The preset or an option changed */
  private optionsChanged(e: Event) {
    let v = this.panel.values();
    // Choosing a preset sets the four options, as BentoPDF's applyPreset
    if (
      e.type === 'change' &&
      (e.target as Element).matches?.('select') &&
      isPreset(v.preset) &&
      v.preset !== this.current.preset
    ) {
      this.panel.setValues({ preset: v.preset, ...presetOptions(v.preset) });
      this.injectFile();
      v = this.panel.values();
    }
    const next = markdownOptions(v);
    if (JSON.stringify(next) === JSON.stringify(this.current)) return;
    this.current = next;
    if (!this.renderer) return;
    this.renderer.configure(next.preset, next.options);
    void this.renderNow();
  }

  private scheduleRender() {
    clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(
      (): void => void this.renderNow(),
      RENDER_DELAY
    );
  }

  private renderNow(): Promise<void> {
    clearTimeout(this.renderTimer);
    const renderer = this.renderer;
    if (!renderer) return this.rendering;
    this.rendering = (async () => {
      const frag = await renderer.render(this.editor.value);
      if (frag && !this.disposed) this.page.replaceChildren(frag);
    })().catch((err) => console.error('Markdown preview:', err));
    return this.rendering;
  }

  private scheduleDraft() {
    clearTimeout(this.draftTimer);
    this.draftTimer = window.setTimeout(
      () => saveDraft(this.editor.value),
      400
    );
  }

  private fitPaper() {
    const room = this.scroller.clientWidth - 2 * PAPER_GAP;
    const zoom = Math.max(0.2, Math.min(1, room / PAPER_W));
    this.sheet.style.zoom = String(zoom);
  }

  /** Sync scroll: the other side follows, in proportion (BentoPDF's) */
  private follow(from: HTMLElement, to: HTMLElement) {
    if (!this.syncScroll || this.isSyncing) return;
    this.isSyncing = true;
    const share = from.scrollTop / (from.scrollHeight - from.clientHeight || 1);
    to.scrollTop = share * (to.scrollHeight - to.clientHeight);
    clearTimeout(this.syncTimer);
    this.syncTimer = window.setTimeout(() => (this.isSyncing = false), 10);
  }

  private editorKey(e: KeyboardEvent) {
    // Ctrl/Cmd+S exports
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      this.escaped = false;
      void this.exportPdf();
      return;
    }
    if (e.key === 'Escape') {
      this.escaped = true;
      return;
    }
    // Tab inserts two spaces (after Escape it moves on, as usual)
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      if (this.escaped) {
        this.escaped = false;
        return;
      }
      e.preventDefault();
      // (insertText keeps the editor's own Undo)
      if (!document.execCommand('insertText', false, '  ')) {
        const start = this.editor.selectionStart;
        this.editor.setRangeText('  ', start, this.editor.selectionEnd, 'end');
        this.editor.dispatchEvent(new Event('input'));
      }
      return;
    }
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))
      this.escaped = false;
  }

  /** Links in the preview: the table of contents scrolls the preview; other
   *  links open in the browser, never in Paperwing's window */
  private previewClick(e: Event) {
    const a = (e.target as Element).closest?.('a[href]');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* as written */
      }
      const root = this.sheet.shadowRoot;
      const target =
        root?.getElementById(id) ??
        root?.querySelector(`[name="${CSS.escape(id)}"]`);
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    let url: URL;
    try {
      url = new URL(href, 'https://invalid.invalid/');
    } catch {
      return;
    }
    if (
      !/^(https?|mailto):$/.test(url.protocol) ||
      url.host === 'invalid.invalid'
    )
      return;
    window.open(url.href, '_blank', 'noopener,noreferrer');
  }

  async loadFile(file: File) {
    try {
      const text = await file.text();
      if (this.disposed) return;
      this.editor.value = text;
      this.edited = true;
      this.editor.scrollTop = 0;
      saveDraft(text);
      void this.renderNow();
    } catch (err) {
      console.error('Markdown to PDF: failed to load file', err);
      this.host.error(`Couldn't open ${file.name}`);
    }
  }

  private async exportPdf() {
    if (this.exporting || this.disposed) return;
    this.exporting = true;
    this.panel.busy('Making the PDF…');
    try {
      await this.ready;
      if (!this.renderer) throw new Error('The Markdown editor is not ready');
      // The preview as it is now, diagrams drawn
      await this.renderNow();
      const page = this.renderer.styledHtml(this.page.innerHTML);
      const data = await makePdf(page);
      if (this.disposed) return;
      await this.host.openNew(
        new File([data as BlobPart], PDF_NAME, { type: 'application/pdf' })
      );
    } catch (err) {
      console.error('Markdown to PDF: export failed', err);
      if (!this.disposed)
        this.host.error(
          `Couldn't make the PDF: ${(err as Error)?.message ?? String(err)}`
        );
    } finally {
      this.exporting = false;
      if (!this.disposed) this.panel.idle();
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.renderTimer);
    clearTimeout(this.syncTimer);
    if (this.draftTimer) {
      clearTimeout(this.draftTimer);
      saveDraft(this.editor.value);
    }
    this.resize.disconnect();
    this.view.remove();
  }
}

const tool: CustomTool = {
  id: ID,
  startsEmpty: true,
  mount(host): MountedTool {
    const s = new MarkdownSession(host);
    // (a Markdown file dropped on the window, or picked from Create)
    const first = host.initialFiles()[0];
    if (first) void s.loadFile(first);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
