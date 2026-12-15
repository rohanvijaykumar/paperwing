/**
 * Fill a form (BentoPDF's form filler, src/pages/form-filler.html,
 * logic/form-filler-page.ts), on Paperwing's viewer. Where things go:
 * review/tool-audit/PLACEMENT.md, "Fill a form (`form-filler`)", and its
 * Decided item 10.
 *
 * - A regular (AcroForm) form is filled in Paperwing's own viewer: the tool
 *   opens the Form fields panel, and its left panel only says how. Saving
 *   is Paperwing's Save, as for any form.
 * - An XFA form (with no regular fields beside it), which Paperwing's
 *   viewer can't draw, is drawn by PDF.js in the document area, as
 *   BentoPDF's tool does, but without any of PDF.js's own interface: no
 *   toolbar, sidebar, find or Download. Paperwing's zoom and page box drive
 *   it. What's entered goes into the open document (PDF.js's
 *   saveDocument(), which writes the XFA data), as a change Ctrl+Z undoes,
 *   so Paperwing's Save, Save as and Print have it.
 */
import '../panel.css';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { isPinch, zoomFactor } from '../../wheel-zoom';
import { loadPdfjs } from '../../thumbnails';

const HINT =
  'Click a field on the page to fill it in, or use Form fields on the right.';
const NO_FORM = 'This document has no form fields to fill in.';
const FAILED = "Couldn't keep what you entered in the form";

const BASE = import.meta.env.BASE_URL;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const XFA_HINT = `This is an XFA form. Fill it in on the page; Save (${MAC ? '⌘S' : 'Ctrl+S'}) keeps what you enter.`;

/** Paperwing's viewer allows zooms between these (as its wheel zoom) */
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 60;

type Pdfjs = typeof import('pdfjs-dist');
type PdfjsViewer = typeof import('pdfjs-dist/web/pdf_viewer.mjs');

/** PDF.js's viewer parts and their styles, loaded once, the first time an
 *  XFA form is opened. (The library first: the viewer parts read it from
 *  globalThis.pdfjsLib, which it sets.) */
let parts: Promise<{
  lib: Pdfjs;
  worker: InstanceType<Pdfjs['PDFWorker']>;
  viewer: PdfjsViewer;
  css: string;
}> | null = null;
function loadParts() {
  parts ??= (async () => {
    const { lib, worker } = await loadPdfjs();
    const viewer = await import('pdfjs-dist/web/pdf_viewer.mjs');
    const css = (await import('pdfjs-dist/web/pdf_viewer.css?inline')).default;
    return { lib, worker, viewer, css };
  })();
  parts.catch((): void => {
    parts = null;
  });
  return parts;
}

/** The document as PDF.js reads it, with its XFA form */
async function openPdf(
  host: CustomToolHost,
  bytes: ArrayBuffer
): Promise<PDFDocumentProxy> {
  const { lib, worker } = await loadPdfjs();
  return lib.getDocument({
    data: new Uint8Array(bytes.slice(0)),
    worker,
    enableXfa: true,
    password: host.viewer.password(host.tabId),
    wasmUrl: BASE + 'pdfjs-viewer/wasm/',
    standardFontDataUrl: BASE + 'pdfjs-viewer/standard_fonts/',
    cMapUrl: BASE + 'pdfjs-viewer/cmaps/',
    cMapPacked: true,
    isEvalSupported: false,
  }).promise;
}

const reason = (err: unknown) =>
  String((err as Error)?.message ?? err ?? 'unknown error');

/**
 * The XFA form, drawn by PDF.js over the document area. The pages live in
 * a shadow root of their own, so PDF.js's styles stay with them.
 */
class XfaView {
  private frame: HTMLElement;
  private scroller: HTMLDivElement;
  private pages: HTMLDivElement;
  private viewer?: InstanceType<PdfjsViewer['PDFViewer']>;
  private links?: InstanceType<PdfjsViewer['PDFLinkService']>;
  private pdf: PDFDocumentProxy | null = null;
  /** CSS px per PDF point at PDF.js's 100% (96/72) */
  private cssUnits = 96 / 72;
  /** What's entered and not yet in the open document */
  private dirty = false;
  private timer?: ReturnType<typeof setTimeout>;
  private queue: Promise<void> = Promise.resolve();
  /** The document is being replaced by this view (not by Undo) */
  private applying = false;
  /** Our own versions going in, each until the viewer shows it at the
   *  zoom kept: the viewer's zoom meanwhile is its reopening's (it opens at
   *  its own zoom first), not to follow (issue #95) */
  private zoomHolds = 0;
  /** A wheel zoom under way: its level, ahead of the viewer's */
  private wheelZoom: number | null = null;
  private wheelTimer?: ReturnType<typeof setTimeout>;
  private ctrlHeld = false;
  /** Its pages are laid out: from then on, the page box follows it */
  private ready = false;
  private unsubs: (() => void)[] = [];
  private disposed = false;

  constructor(private host: CustomToolHost) {
    this.frame = el('div', { class: 'xf-frame' });
    const shadow = this.frame.attachShadow({ mode: 'open' });
    this.pages = el('div', { class: 'pdfViewer' });
    this.scroller = el(
      'div',
      {
        class: 'xf-scroll',
        tabindex: '0',
        role: 'region',
        'aria-label': 'XFA form',
      },
      this.pages
    );
    shadow.append(el('style', {}, FRAME_CSS), this.scroller);
    host.documentArea().append(this.frame);

    // What's entered goes into the document: a choice or a box at once,
    // typing once it pauses, and anything left when the field is left
    const sc = this.scroller;
    sc.addEventListener('input', () => this.changed(700));
    sc.addEventListener('change', () => this.changed(0));
    sc.addEventListener('focusout', () => {
      if (this.dirty) void this.settle();
    });
    sc.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Control') this.ctrlHeld = e.type === 'keydown';
    };
    const onBlur = () => (this.ctrlHeld = false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
    this.unsubs.push(() => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
    });

    // Paperwing's zoom and page box drive the form: they act on the viewer
    // underneath, whose zoom and page this view follows
    this.unsubs.push(
      host.viewer.onZoom((tabId) => {
        if (tabId === host.tabId) this.zoomChanged();
      }),
      host.onPage((page) => this.followPage(page)),
      // Undo, Redo, the document reopened: show it as it is now
      host.onDocChanged(() => {
        if (!this.applying) void this.reload();
      })
    );
  }

  /** Shows `pdf` (already read, an XFA form) */
  async show(pdf: PDFDocumentProxy): Promise<void> {
    const { lib, viewer: V, css } = await loadParts();
    if (this.disposed) {
      void pdf.destroy();
      return;
    }
    this.cssUnits = lib.PixelsPerInch.PDF_TO_CSS_UNITS;
    // PDF.js's styles for its pages, inside this view only (`:root` is the
    // shadow root's host here)
    this.frame.shadowRoot!.prepend(
      el('style', {}, css.replace(/:root\b/g, ':host'))
    );
    const eventBus = new V.EventBus();
    this.links = new V.PDFLinkService({ eventBus });
    this.viewer = new V.PDFViewer({
      container: this.scroller,
      viewer: this.pages,
      eventBus,
      linkService: this.links,
      textLayerMode: 0,
      annotationMode: lib.AnnotationMode.ENABLE_FORMS,
      removePageBorders: true,
    });
    this.links.setViewer(this.viewer);
    eventBus.on('pagesinit', () => {
      this.followZoom();
      this.followPage(this.host.currentPage());
      this.ready = true;
    });
    eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => {
      // The page box follows the form (the viewer underneath goes there)
      if (
        this.ready &&
        pageNumber !== this.host.currentPage() &&
        pageNumber <= this.host.pageCount()
      )
        this.host.goToPage(pageNumber);
    });
    this.setDocument(pdf);
  }

  private setDocument(pdf: PDFDocumentProxy) {
    const old = this.pdf;
    this.pdf = pdf;
    this.dirty = false;
    this.ready = false;
    this.viewer!.setDocument(pdf);
    this.links!.setDocument(pdf);
    if (old && old !== pdf) void old.destroy();
  }

  /** The document changed outside this view: read it again */
  private async reload(): Promise<void> {
    clearTimeout(this.timer);
    this.dirty = false;
    const bytes = await this.host.exportDoc();
    if (!bytes || this.disposed) return;
    try {
      const pdf = await openPdf(this.host, bytes);
      if (this.disposed) return void pdf.destroy();
      if (this.viewer) this.setDocument(pdf);
      else await this.show(pdf);
    } catch (err) {
      console.error(err);
      this.host.error(`Couldn't read the XFA form again: ${reason(err)}`);
    }
  }

  /** The viewer's zoom changed: followed, unless it's a new version's
   *  opening (ours or Undo's), then once that shows at its zoom */
  private zoomChanged() {
    if (this.disposed || this.zoomHolds > 0 || this.wheelZoom !== null) return;
    if (this.host.viewer.viewPending(this.host.tabId)) {
      this.zoomHolds++;
      void this.host.viewer.viewShown(this.host.tabId).then(() => {
        this.zoomHolds--;
        this.zoomChanged();
      });
      return;
    }
    this.followZoom();
  }

  private followZoom() {
    const z = this.host.viewer.zoom(this.host.tabId);
    if (!this.viewer || !z || !this.viewer.pagesCount) return;
    // (the viewer's 100% is a CSS pixel per point; PDF.js's is 96/72)
    const scale = z / this.cssUnits;
    if (Math.abs(this.viewer.currentScale - scale) > 1e-4)
      this.viewer.currentScale = scale;
  }

  private followPage(page: number) {
    const v = this.viewer;
    if (!v?.pagesCount || page < 1 || page > v.pagesCount) return;
    if (v.currentPageNumber !== page) v.currentPageNumber = page;
  }

  /** Ctrl (⌘) + wheel or a pinch over the form zooms, as on the pages:
   *  the form at once, Paperwing's viewer (and its zoom box) after */
  private onWheel(e: WheelEvent) {
    if (!(e.ctrlKey || e.metaKey) || !this.viewer) return;
    e.preventDefault();
    const pinch = isPinch(e, this.ctrlHeld, MAC);
    const start = this.wheelZoom ?? this.host.viewer.zoom(this.host.tabId) ?? 1;
    const z = Math.max(
      ZOOM_MIN,
      Math.min(ZOOM_MAX, start * zoomFactor(e, pinch, MAC))
    );
    this.wheelZoom = z;
    this.viewer.currentScale = z / this.cssUnits;
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => {
      this.wheelZoom = null;
      this.host.viewer.setZoom(this.host.tabId, z);
    }, 150);
  }

  private changed(delay: number) {
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.settle(), delay);
  }

  /** Everything entered so far, in the open document */
  settle(): Promise<void> {
    clearTimeout(this.timer);
    this.queue = this.queue.then(() => this.commit()).catch(console.error);
    return this.queue;
  }

  private async commit() {
    const pdf = this.pdf;
    if (!this.dirty || !pdf || this.disposed) return;
    this.dirty = false;
    let data: Uint8Array;
    try {
      // The document as read, with every value entered (PDF.js keeps them
      // all, and writes them into the XFA data and the fields)
      data = await pdf.saveDocument();
    } catch (err) {
      console.error(err);
      this.dirty = true;
      this.host.error(`${FAILED}: ${reason(err)}`);
      return;
    }
    if (this.disposed || pdf !== this.pdf) return;
    const bytes = data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength
    ) as ArrayBuffer;
    this.applying = true;
    this.zoomHolds++;
    try {
      // (no toast: it happens as the form is filled in; Ctrl+Z undoes it)
      const ok = await this.host.apply(async () => bytes, '', FAILED);
      if (!ok) this.dirty = true;
    } finally {
      this.applying = false;
      void this.host.viewer.viewShown(this.host.tabId).then(() => {
        this.zoomHolds--;
        this.zoomChanged();
      });
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    clearTimeout(this.wheelTimer);
    for (const off of this.unsubs) off();
    this.unsubs = [];
    try {
      this.viewer?.setDocument(null as unknown as PDFDocumentProxy);
    } catch {
      // (nothing shown yet)
    }
    void this.pdf?.destroy();
    this.pdf = null;
    this.frame.remove();
  }
}

/** The form's surroundings in its shadow root (PDF.js's own page styles go
 *  in beside it). Tokens reach in from the app. */
const FRAME_CSS = `
:host { position: absolute; inset: 0; display: block; }
.xf-scroll {
  position: absolute;
  inset: 0;
  overflow: auto;
  background: var(--canvas, var(--bg));
  outline: none;
}
.xf-scroll:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.pdfViewer { padding: 24px 0; }
.pdfViewer.removePageBorders .page {
  margin: 0 auto 16px;
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.25);
  background: #fff;
}
.xfaLayer :is(input, textarea, select):focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 0;
}
`;

/** PDF.js's field kinds, in Paperwing's words */
const KINDS: Record<string, [string, string]> = {
  text: ['text field', 'text fields'],
  checkbox: ['checkbox', 'checkboxes'],
  radiobutton: ['choice button', 'choice buttons'],
  combobox: ['drop-down list', 'drop-down lists'],
  listbox: ['list', 'lists'],
  signature: ['signature field', 'signature fields'],
  button: ['button', 'buttons'],
};

type FieldObjects = Record<
  string,
  { type?: string; page?: number; editable?: boolean }[]
>;

/** The left panel for a regular form: what it has, and where */
function formSummary(host: CustomToolHost, fields: FieldObjects): HTMLElement {
  const counts = new Map<string, number>();
  const pages = new Map<number, number>();
  for (const widgets of Object.values(fields)) {
    // (the first entry can be the parent field, with no type)
    const w = widgets.find((x) => x.type);
    if (!w?.type) continue;
    counts.set(w.type, (counts.get(w.type) ?? 0) + 1);
    for (const x of widgets)
      if (typeof x.page === 'number' && x.page >= 0)
        pages.set(x.page, (pages.get(x.page) ?? 0) + 1);
  }
  const parts = [...counts.entries()]
    .filter(([k]) => KINDS[k])
    .map(([k, n]) => `${n} ${KINDS[k][n === 1 ? 0 : 1]}`);
  const jump = [...pages.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, n]) => {
      const b = el(
        'button',
        { type: 'button', class: 'pill-btn tp-add' },
        `Page ${page + 1} \u00b7 ${n} ${n === 1 ? 'field' : 'fields'}`
      );
      b.addEventListener('click', () => host.goToPage(page + 1));
      return b;
    });
  const show = el(
    'button',
    { type: 'button', class: 'pill-btn tp-add' },
    'Show Form fields'
  );
  show.addEventListener('click', () => host.formPanel(true));
  return el(
    'div',
    { class: 'ff-left' },
    ...(parts.length
      ? [
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'This form has'),
            el('p', { class: 'tp-hint' }, parts.join(', '))
          ),
        ]
      : []),
    ...(jump.length > 1
      ? [
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'Go to'),
            el('div', { class: 'tp-btn-row' }, ...jump)
          ),
        ]
      : []),
    el('div', { class: 'tp-field' }, show),
    el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, 'Tips'),
      el(
        'ul',
        { class: 'tp-tips' },
        ...[
          'Form fields on the right lists every field, with what it holds.',
          'Save keeps what you entered; the fields stay fillable.',
          'To make the answers part of the page for good, use Flatten PDF after filling in.',
        ].map((t) => el('li', {}, t))
      )
    )
  );
}

const tool: CustomTool = {
  id: 'form-filler',
  mount(host: CustomToolHost): MountedTool {
    const note = el('p', { class: 'tp-field tp-note' }, 'Reading the form…');
    const body = el('div', { class: 'tp-body' }, note);
    const root = el('div', { class: 'tp' }, body);
    let view: XfaView | null = null;
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    // A regular form: its fields, in Form fields beside the document
    host.formPanel(true);

    void (async (): Promise<void> => {
      const bytes = await host.exportDoc();
      if (disposed) return;
      if (!bytes) {
        note.textContent = "Couldn't read the document.";
        return;
      }
      let pdf: PDFDocumentProxy;
      try {
        pdf = await openPdf(host, bytes);
      } catch (err) {
        console.error(err);
        if (disposed) return;
        // (Paperwing's viewer still fills in a regular form)
        note.textContent = HINT;
        return;
      }
      if (disposed) return void pdf.destroy();
      if (!pdf.isPureXfa) {
        const fields = await pdf.getFieldObjects().catch((): null => null);
        void pdf.destroy();
        if (disposed) return;
        note.textContent = fields ? HINT : NO_FORM;
        if (fields) body.append(formSummary(host, fields as FieldObjects));
        if (fields) {
          host.formPanel(true);
          // (a document opened a moment ago may not have its form read yet,
          // and Form fields opens only once it has)
          retry = setTimeout(() => host.formPanel(true), 1500);
        }
        return;
      }
      note.textContent = XFA_HINT;
      view = new XfaView(host);
      try {
        await view.show(pdf);
      } catch (err) {
        console.error(err);
        if (disposed) return;
        view.dispose();
        view = null;
        note.textContent = "Couldn't show this XFA form.";
        host.error(`Couldn't show the XFA form: ${reason(err)}`);
      }
    })();

    const settle = async () => {
      await view?.settle();
    };
    const mounted = {
      el: root,
      /** Host request (notes): awaited by settleForms before Save, Save
       *  as, Print and closing, so what was just typed goes in first */
      settle,
      async canClose() {
        await settle();
        return true;
      },
      dispose() {
        disposed = true;
        clearTimeout(retry);
        view?.dispose();
        view = null;
      },
    };
    return mounted;
  },
};

export default tool;
