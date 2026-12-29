/**
 * Tools Paperwing builds itself, beyond a spec's panel (spec.ts): Prepare a
 * form, Fill & Sign, Compare, the Markdown editor, Organize, Bookmarks,
 * Layers, Attachments… They still do what BentoPDF does, often with its
 * code (or its hidden page, through `engine`), but work on Paperwing's
 * viewer: its pages (page-overlay.ts), its floating toolbar
 * (quick-modes.ts) and its right panels (side-panels.ts).
 *
 * A tool registers once (registerCustomTool). Opening it calls mount() with
 * a host for the tab; its left-panel content is `el`, and dispose() is
 * called when it closes (Back, another tool, the tab closing).
 */
import type { Viewer } from '../viewer';
import type { ToolEngine } from './engine';
import type { DragSource, PageDrag } from '../page-drag';

export interface DialogChoice<T> {
  label: string;
  value: T;
  /** The accent button (default), an outlined one, or a plain one */
  kind?: 'primary' | 'secondary' | 'quiet';
}

export interface CustomToolHost {
  readonly tabId: string;
  readonly viewer: Viewer;
  /** The open document's name ("Report.pdf"); '' in an empty workspace */
  docName(): string;
  /** Nothing is open: the tool started in an empty workspace */
  isBlank(): boolean;
  pageCount(): number;
  /** 1-based */
  currentPage(): number;
  goToPage(page: number): void;
  /** Each page's size in PDF points, unrotated */
  pageSizes(): { width: number; height: number }[];
  /** The document's bytes as they are now (unsaved changes, filled
   *  fields, comments included); null if it couldn't be read (said) */
  exportDoc(): Promise<ArrayBuffer | null>;
  /**
   * Replaces the open document with what `change` makes of it, as a page
   * tool does: one step Ctrl+Z undoes, the tab gets unsaved changes and the
   * viewer stays on `page`. Toasts `done` (with Undo), or `failed: reason`.
   */
  apply(
    change: (bytes: ArrayBuffer) => Promise<ArrayBuffer>,
    done: string,
    failed: string,
    page?: number
  ): Promise<boolean>;
  /** Opens a new tab with this PDF (not saved yet); false if it couldn't */
  openNew(file: File, message?: string): Promise<boolean>;
  /** Opens this PDF in the tool's own tab (an empty workspace), keeping
   *  the tool open; false if it couldn't be opened */
  openHere(file: File): Promise<boolean>;
  /** Opens this PDF in a new tab (not saved yet) with the same tool open
   *  on it, then closes this tool (and this tab, if it's an empty
   *  workspace): a blank form, made here, prepared there */
  openNewWithTool(file: File, message?: string): Promise<void>;
  /** The files the tool was opened with (dropped on the window, picked
   *  from Create): may be empty */
  initialFiles(): File[];
  /** Pages selected in Page thumbnails, 0-based and sorted; [] for none */
  pageSelection(): number[];
  /** Selects these pages in Page thumbnails ([] clears) */
  setPageSelection(pages: number[]): void;
  /** The thumbnail selection changed (any cause) */
  onPageSelection(fn: (pages: number[]) => void): () => void;
  /** Starts dragging these pages of the document (page-drag.ts), from
   *  where the pointer is: pass it the pointer until `onEnd` */
  dragPages(
    source: Omit<DragSource, 'tabId'>,
    start: PointerEvent,
    onEnd: () => void
  ): PageDrag;
  /** Called before the document is saved, printed or exported (Save,
   *  Download, closing with unsaved changes), to put work in progress into
   *  it first */
  onBeforeExport(fn: () => Promise<void> | void): () => void;
  /** The same, to go into a file of its own: redacted words are cleaned
   *  from its data as Save does. Null: cancelled, or it couldn't be */
  exportCopy(): Promise<ArrayBuffer | null>;
  /** For a tool that sends the document it changed: cleans redacted words
   *  from its data as Save does. Throws when it couldn't be */
  cleanToSend(): Promise<(bytes: ArrayBuffer) => Promise<ArrayBuffer>>;
  /** Before the document goes into files: asks about redaction marks not
   *  applied yet. false: don't export it */
  mayExport(): Promise<boolean>;
  /** The documents open in Paperwing's tabs (a batch action's "Files open
   *  in Paperwing"), each read as it is now when it's used */
  openDocuments(): OpenDocument[];
  /** Opens these PDFs in new tabs (not saved yet), then brings this tab
   *  back to the front; how many opened */
  openMany(files: File[]): Promise<number>;
  /** Save as… for a file the tool made; false: cancelled */
  saveFile(blob: Blob, name: string): Promise<boolean>;
  /** (`showFor`: ms, for one that takes longer to read) */
  toast(
    message: string,
    action?: { label: string; onClick: () => void },
    showFor?: number
  ): void;
  /** A failure, with Report */
  error(message: string): void;
  /** A Paperwing dialog with these buttons; Escape gives `cancel` */
  ask<T>(
    title: string,
    message: string,
    choices: DialogChoice<T>[],
    cancel: T
  ): Promise<T>;
  /** Content in a popover by the anchor (the colour picker…); gives a
   *  function that closes it */
  popover(anchor: HTMLElement, content: HTMLElement): () => void;
  /** Closes any open popover */
  closePopover(): void;
  /** Opens another tool on the document, in this one's place */
  openTool(id: string): Promise<void>;
  /** The document was sent to be signed: the copy kept has this id */
  requestSent(id: string): void;
  /** Closes the tool (as its Back button) */
  close(): void;
  /** Called before the document's pages are moved, added or removed from
   *  Page thumbnails (dragged, dropped, its menu), to put work in progress
   *  into it first */
  onBeforePages(fn: () => Promise<void> | void): () => void;
  /** The document was replaced (apply, Undo, Redo, reopened). `places`: each
   *  page's place now, by its place before (0-based; -1: it's gone), when
   *  its pages were moved, added or removed */
  onDocChanged(fn: (places?: number[]) => void): () => void;
  /** The tool's own Undo steps changed (the Undo button shows them) */
  stepsChanged?(): void;
  /** The page shown changed */
  onPage(fn: (page: number) => void): () => void;
  /** A tool's BentoPDF page, hidden, to run its own code (see engine.ts) */
  engine(href: string): Promise<ToolEngine>;
  /**
   * An element covering the document area (where the pages are, beside
   * any right panel), for a tool that shows its own view there: the
   * Markdown editor and preview, the organize grid, an XFA form. Shown only
   * while this tab is in front; removed when the tool closes. The same
   * element each call.
   */
  documentArea(opts?: {
    /** The tool's view follows the viewer's page and zoom (Edit text):
     *  the rail keeps its page and zoom controls */
    viewerControls?: boolean;
    /** The tool's view has its own zoom (Organize's page grid): the rail's
     *  zoom controls, Ctrl+Y and the zoom shortcuts work it */
    zoom?: ViewZoom;
    /** The tool's view shows the pages its own way (Organize's page
     *  grid): the rail's page controls work it, and the viewer's panels
     *  open beside it */
    pages?: ViewPages;
    /** Pages can be dragged into the tool's view (Organize's page grid) */
    drop?: ViewDrop;
  }): HTMLElement;
  /** The tool's view changed what the rail shows (its zoom, or it was
   *  hidden or shown again) */
  refreshRail(): void;
  /** Opens or closes the Form fields panel (a document with a form) */
  formPanel(open: boolean): void;
}

/** A document open in a tab */
export interface OpenDocument {
  id: string;
  name: string;
  /** Its file on disk (desktop), if it's saved */
  path?: string;
  /** Its bytes as they are now (unsaved changes included); null if it
   *  couldn't be read (said) */
  bytes(): Promise<ArrayBuffer | null>;
}

/** A tool view's own zoom, worked by the viewer's zoom controls */
export interface ViewZoom {
  /** The level, 1 = actual size */
  level(): number;
  /** The levels Zoom to (Ctrl+Y) offers */
  levels: readonly number[];
  set(level: number): void;
  step(dir: 1 | -1): void;
}

/** A tool view's own pages, worked by the rail's page controls */
export interface ViewPages {
  /** The first page shown (1-based) */
  current(): number;
  /** Shows a page at the top */
  goTo(page: number): void;
  /** Brings a page into view, if it isn't (a bookmark, comment or search
   *  result picked in the viewer's panels) */
  reveal(page: number): void;
  /** The page is in view */
  shows(page: number): boolean;
  /** The next or previous pages (a row of the grid) */
  step(dir: 1 | -1): void;
  /** The first page shown changed */
  onChange(fn: () => void): () => void;
}

/** A tool view that pages are dragged within, and into from other documents
 *  (page-drag.ts) */
export interface ViewDrop {
  /** The page they'd go before (0-based; the page count: the end) from this
   *  point, shown there; null: nowhere from here. `own`: this document's
   *  pages, being moved (null: copies, or another document's) */
  at(x: number, y: number, own: number[] | null): number | null;
  /** Nothing is shown any more */
  clear(): void;
  /** Near its top or bottom edge, it scrolls; true if it did */
  scroll(x: number, y: number): boolean;
  /** This document's pages are let go before page `before` */
  put(pages: number[], before: number, copy: boolean): void;
}

export interface MountedTool {
  /** Its left-panel content (under the tool's name) */
  el: HTMLElement;
  dispose(): void;
  /** Answer before it closes with work not applied ("Discard the fields
   *  you've added?"); false keeps it open */
  canClose?(): Promise<boolean>;
  /** Its own Undo and Redo, for what it does before applying it (Prepare
   *  a form's fields): taken before the document's steps, by Ctrl+Z and
   *  the Undo button */
  steps?: {
    /** Undo (redo) its latest step; false when it has none */
    step(action: 'undo' | 'redo'): boolean;
    /** Its steps, latest first */
    labels(action: 'undo' | 'redo'): string[];
  };
}

export interface CustomTool {
  id: string;
  /** It can start without a document (Markdown to PDF, a blank form) */
  startsEmpty?: boolean;
  mount(host: CustomToolHost): MountedTool;
}

const tools = new Map<string, CustomTool>();

export function registerCustomTool(tool: CustomTool): void {
  tools.set(tool.id, tool);
}

export function customTool(id: string): CustomTool | undefined {
  return tools.get(id);
}

// Each tool in tools/custom/ registers itself by its default export
const modules = import.meta.glob<{ default: CustomTool }>('./custom/*.ts', {
  eager: true,
});
for (const m of Object.values(modules))
  if (m.default?.id) registerCustomTool(m.default);
