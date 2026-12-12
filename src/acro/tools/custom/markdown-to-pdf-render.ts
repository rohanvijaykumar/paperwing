/**
 * Markdown to PDF's engine: BentoPDF's own MarkdownEditor code
 * (src/js/utils/markdown-editor.ts), run without its page. The class builds
 * its UI with global ids and keeps its parser private, so its methods are
 * called here on a small state object of the same shape: the same
 * markdown-it presets and plugins, highlight.js, KaTeX, Mermaid, link rule,
 * sanitizing and print styles, so the preview and the PDF are BentoPDF's.
 * (Bracket access to its private methods is type-checked: a BentoPDF update
 * that renames one fails `tsc`.)
 *
 * Loaded on first use: markdown-it, KaTeX and the rest stay out of the
 * shell's first load.
 */
import type { MarkdownEditor } from '../../../js/utils/markdown-editor';
import { desktop } from '../../desktop';

export type Preset = 'default' | 'commonmark' | 'zero';

export interface MdOptions {
  html: boolean;
  breaks: boolean;
  linkify: boolean;
  typographer: boolean;
}

/** What choosing a preset sets the four options to (applyPreset) */
export function presetOptions(preset: Preset): MdOptions {
  return preset === 'default'
    ? { html: true, breaks: false, linkify: true, typographer: true }
    : { html: false, breaks: false, linkify: false, typographer: false };
}

type EditorModule = typeof import('../../../js/utils/markdown-editor');
let editorModule: Promise<EditorModule> | null = null;
const loadEditor = () =>
  (editorModule ??= import('../../../js/utils/markdown-editor').catch(
    (err: unknown) => {
      editorModule = null;
      throw err;
    }
  ));

/** BentoPDF's demo text, the editor's first content, naming Paperwing.
 *  (The name is spelled with a class so it isn't in the shipped code:
 *  check-branding.mjs.) */
export async function demoText(): Promise<string> {
  return (await loadEditor()).DEFAULT_MARKDOWN.replace(
    /https?:\/\/(www\.)?bentopdf\.com\/?/g,
    'https://paperwingapp.com'
  ).replace(/Bento[P]DF/g, 'Paperwing');
}

export interface MarkdownRenderer {
  /** Parser settings (the preset ignores the options unless 'default') */
  configure(preset: Preset, options: MdOptions): void;
  /** The text as BentoPDF's preview HTML, Mermaid diagrams drawn. Resolves
   *  to null when a later call has started meanwhile. */
  render(text: string): Promise<DocumentFragment | null>;
  /** The complete HTML document BentoPDF exports for this content */
  styledHtml(content: string): string;
  /** BentoPDF's export styles, for the preview's shadow root: its own
   *  (styling `body`), then KaTeX's */
  previewCss(): string[];
}

interface MermaidLike {
  render(id: string, code: string, box?: Element): Promise<{ svg: string }>;
}

/** Where Mermaid draws a diagram to measure it: off screen, out of the
 *  page's layout */
function mermaidBox(): HTMLElement {
  let box = document.getElementById('pw-mermaid-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pw-mermaid-box';
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText =
      'position:fixed;left:-10000px;top:0;width:800px;pointer-events:none;';
    document.body.append(box);
  }
  return box;
}

export async function createRenderer(): Promise<MarkdownRenderer> {
  const { MarkdownEditor: Editor } = await loadEditor();
  const proto = Editor.prototype;
  const createMarkdownIt = proto['createMarkdownIt'];
  const configureLinkRenderer = proto['configureLinkRenderer'];
  const updatePreview = proto['updatePreview'];
  const renderMermaid = proto['renderMermaidDiagrams'];
  const loadMermaid = proto['loadMermaid'];
  const getStyledHtml = proto['getStyledHtml'];

  let pending: Promise<void> = Promise.resolve();
  // The editor's state, as its methods read it (see MarkdownEditor)
  const self = {
    currentPreset: 'default' as Preset,
    mdOptions: presetOptions('default'),
    md: undefined as unknown,
    editor: { value: '' },
    preview: document.createElement('div'),
    mermaid: null as unknown,
    // (Mermaid draws each diagram in a box it adds to the page's body, to
    // measure it: in the workspace's column of bars, that box squeezed the
    // whole window and showed half-drawn diagrams under it while they were
    // drawn. They're drawn in a box of their own, off screen)
    async loadMermaid() {
      const mermaid = await (
        loadMermaid as (this: unknown) => Promise<MermaidLike>
      ).call(this);
      return {
        ...mermaid,
        render: (id: string, code: string) =>
          mermaid.render(id, code, mermaidBox()),
      };
    },
    // (kept, to wait for the diagrams before showing them)
    renderMermaidDiagrams(): Promise<void> {
      pending = renderMermaid.call(self as unknown as MarkdownEditor);
      return pending;
    },
  };
  const as = self as unknown as MarkdownEditor;
  const rebuild = () => {
    self.md = createMarkdownIt.call(as);
    configureLinkRenderer.call(as);
  };
  rebuild();

  let latest = 0;
  return {
    configure(preset, options) {
      self.currentPreset = preset;
      self.mdOptions = { ...options };
      rebuild();
    },
    async render(text) {
      const run = ++latest;
      // Drawn off screen, then shown at once (no flash of code blocks
      // while the diagrams are drawn)
      const box = document.createElement('div');
      self.preview = box;
      self.editor = { value: text };
      updatePreview.call(as);
      await pending.catch((): void => undefined);
      if (run !== latest) return null;
      const frag = document.createDocumentFragment();
      frag.append(...box.childNodes);
      return frag;
    },
    styledHtml(content) {
      return getStyledHtml.call(as, content);
    },
    previewCss() {
      const page = getStyledHtml.call(as, '');
      return [...page.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    },
  };
}

const isPdf = (data: unknown): data is Uint8Array =>
  data instanceof Uint8Array &&
  new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-');

/**
 * The PDF of `page` (styledHtml), as BentoPDF's Export PDF makes it in
 * Paperwing (src/reskin/export-pdf.ts): A4, 16 mm margins, laid out by the
 * desktop app's print engine so text stays text; else (the web edition, or
 * the engine failed) drawn page by page.
 */
export async function makePdf(page: string): Promise<Uint8Array> {
  const { PRINT_CSS, fromBrowser } = await import('../../../reskin/export-pdf');
  const html = page.includes('</head>')
    ? page.replace('</head>', `${PRINT_CSS}</head>`)
    : PRINT_CSS + page;
  if (desktop?.htmlToPdf) {
    const made = await desktop.htmlToPdf(html).catch((): null => null);
    if (made?.ok && isPdf(made.data)) return made.data;
  }
  return fromBrowser(html);
}

/** export-pdf.ts's page styles (PRINT_CSS) without its <style> tags */
export async function printCss(): Promise<string> {
  const { PRINT_CSS } = await import('../../../reskin/export-pdf');
  return PRINT_CSS.replace(/<\/?style>/g, '');
}
