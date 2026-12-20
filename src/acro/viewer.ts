/**
 * Wrapper around BentoPDF's bundled EmbedPDF viewer. One viewer instance hosts
 * every open document; its own toolbars are hidden so the shell's
 * chrome (quick toolbar, right rail) drives it via commands.
 */
import type { EmbedPdfContainer, PluginRegistry } from 'bentopdf-viewer';
import { editorFontFallback } from '../js/config/editor-fonts.js';
import { installWheelZoom } from './wheel-zoom';
import { installDragScroll } from './drag-scroll';
import { ZoomReserve } from './zoom-reserve';
import { drawOverlayOnApply, installOverlayPreview } from './redact-overlay';
import { VIEWER_PANELS_SKIN } from './viewer-panels-skin';
import { VIEWER_POPUPS_SKIN } from './viewer-popups-skin';
import { measureBridge, type Pos } from './measure/bridge';
import { isMac } from './desktop';
import notoSansUrl from './fonts/NotoSans-Regular.ttf?url';

// Same letter widths as the fonts PDFs most often name without embedding

// (see fontFallback)

import serifR from './fonts/fallback/LiberationSerif-Regular.ttf?url';

import serifB from './fonts/fallback/LiberationSerif-Bold.ttf?url';

import serifI from './fonts/fallback/LiberationSerif-Italic.ttf?url';

import serifBI from './fonts/fallback/LiberationSerif-BoldItalic.ttf?url';

import sansR from './fonts/fallback/LiberationSans-Regular.ttf?url';

import sansB from './fonts/fallback/LiberationSans-Bold.ttf?url';

import sansI from './fonts/fallback/LiberationSans-Italic.ttf?url';

import sansBI from './fonts/fallback/LiberationSans-BoldItalic.ttf?url';

import monoR from './fonts/fallback/LiberationMono-Regular.ttf?url';

import monoB from './fonts/fallback/LiberationMono-Bold.ttf?url';

import monoI from './fonts/fallback/LiberationMono-Italic.ttf?url';

import monoBI from './fonts/fallback/LiberationMono-BoldItalic.ttf?url';

import calibriR from './fonts/fallback/Carlito-Regular.ttf?url';

import calibriB from './fonts/fallback/Carlito-Bold.ttf?url';

import calibriI from './fonts/fallback/Carlito-Italic.ttf?url';

import calibriBI from './fonts/fallback/Carlito-BoldItalic.ttf?url';

import cambriaR from './fonts/fallback/Caladea-Regular.ttf?url';

import cambriaB from './fonts/fallback/Caladea-Bold.ttf?url';

import cambriaI from './fonts/fallback/Caladea-Italic.ttf?url';

import cambriaBI from './fonts/fallback/Caladea-BoldItalic.ttf?url';
import { getThemePref, onThemeChange } from '../reskin/theme';
import { initScrollbars } from '../reskin/scrollbars';
import { getPrefs } from './prefs';
// (the order a page's text is read in: selection goes by it too)
import { __pwBoxes, __pwOrd, __pwRank } from '../../reskin/reading-order.js';
import { allows, PERMISSION } from './permissions';
import {
  DEFAULT_DISPLAY,
  PageTurner,
  documentLayout,
  isLayout,
  pageAtATime,
  spreadMode,
  twoUp,
  type PageDisplay,
  type PageLayoutMode,
  type Row,
} from './page-display';

/** Zoom level for the viewer from the "Default zoom" preference */
const zoomLevel = () => {
  const z = getPrefs().defaultZoom;
  return z === '100' ? 1 : z;
};

/** Neutral greys for both themes */
function viewerTheme() {
  return {
    preference: getThemePref(),
    light: {
      background: {
        app: '#f8f8f8',
        surface: '#ffffff',
        surfaceAlt: '#f5f5f5',
        elevated: '#ffffff',
        input: '#ffffff',
      },
      accent: {
        primary: '#3b63fb',
        primaryHover: '#274dea',
        primaryActive: '#1d3ecf',
        primaryLight: '#edf1ff',
        primaryForeground: '#ffffff',
      },
    },
    dark: {
      background: {
        app: '#141414',
        surface: '#222222',
        surfaceAlt: '#1c1c1c',
        elevated: '#2a2a2a',
        overlay: 'rgba(0,0,0,0.6)',
        input: '#1c1c1c',
      },
      foreground: {
        primary: '#ededed',
        secondary: '#c9c9c9',
        muted: '#9c9c9c',
        disabled: '#666666',
        onAccent: '#ffffff',
      },
      border: { default: '#333333', subtle: '#2a2a2a', strong: '#4a4a4a' },
      accent: {
        primary: '#5c7cff',
        primaryHover: '#7590ff',
        primaryActive: '#4a69ef',
        primaryLight: '#242a3d',
        primaryForeground: '#ffffff',
      },
      interactive: {
        hover: '#2f2f2f',
        active: '#3a3a3a',
        selected: '#2c3350',
        focus: '#5c7cff',
        focusRing: 'rgba(92,124,255,0.4)',
      },
      scrollbar: {
        track: 'transparent',
        thumb: '#4a4a4a',
        thumbHover: '#5e5e5e',
      },
    },
  };
}

const wasmUrl = new URL('bentopdf-pdfium/editcore.wasm', import.meta.url).href;

/**
 * Fallback fonts for text in fonts a PDF doesn't embed (which is most PDFs).
 * The Latin font ships with the app, so opening a document never needs the
 * network; other scripts still come from the CDN the first time they're needed.
 *
 * Every URL is absolute: the engine fetches fonts from a worker started from
 * a blob: URL, where a path like /assets/... can't be resolved (the font then
 * fails to load and PDFium crashes on the text that needed it). With no
 * baseUrl the engine uses the URLs exactly as given.
 */
const fontFallback = (() => {
  const { baseUrl, fonts, defaultFont } = editorFontFallback;
  const latin = new URL(notoSansUrl, location.href).href;
  const absolute = (font: string) =>
    font === defaultFont ? latin : `${baseUrl}/${font}`;
  const variants = (r: string, b: string, i: string, bi: string) =>
    [
      [r, 400, false],
      [b, 700, false],
      [i, 400, true],
      [bi, 700, true],
    ].map(([url, weight, italic]) => ({
      url: new URL(url as string, location.href).href,
      weight,
      italic,
    }));
  return {
    baseUrl: '',
    fonts: Object.fromEntries(
      Object.entries(fonts).map(([charset, font]) => [charset, absolute(font)])
    ),
    defaultFont: latin,
    // Latin text in a font the PDF doesn't embed: chosen by the font's name
    // (Times, Arial, Courier, Calibri, Cambria and their kin) so the letters
    // fit the widths the PDF was laid out with (a viewer patch, see
    // reskin/vite-plugin-reskin.ts, "font faces")
    faces: {
      serif: variants(serifR, serifB, serifI, serifBI),
      sans: variants(sansR, sansB, sansI, sansBI),
      mono: variants(monoR, monoB, monoI, monoBI),
      calibri: variants(calibriR, calibriB, calibriI, calibriBI),
      cambria: variants(cambriaR, cambriaB, cambriaI, cambriaBI),
    },
  };
})();

type Unsub = () => void;

/** The viewer's PdfAnnotationSubtype.LINK */
const LINK = 2;

export interface LinkClick {
  /** Where it goes (the viewer's PdfLinkTarget) */
  target: unknown;
  /** Where it is on the screen, if it was clicked with the mouse */
  anchor: DOMRect | null;
}
// The plugin capabilities are loosely typed in the published d.ts; keep the
// surface we use small and explicit.
type Cap = Record<string, any>;

/** What the mouse does on the page (see Viewer.mode) */
export type ViewMode = 'select' | 'hand' | 'marquee';

export interface PageInfo {
  current: number;
  total: number;
}

/** Where a document opens: a page and a zoom (1 = 100%) */
export interface DocView {
  page: number;
  zoom: number;
  /** Where it was scrolled to at that zoom (see scrollPos), rather than the
   *  top of the page */
  scroll?: { x: number; y: number };
  /** Its page display (page-display.ts) */
  layout?: PageLayoutMode;
  cover?: boolean;
}

/** PDFium's error code for a document that needs a password */
const PASSWORD_REQUIRED = 4;
/** PDFium's annotation subtype for form widgets */
const WIDGET = 20;
/** Annotations that mark text: highlight, underline, squiggly, strikethrough */
const TEXT_MARKUP = new Set([9, 10, 11, 12]);
/** Annotations the Comments panel lists: notes, text
 *  boxes, shapes, lines, markups, stamps, carets, drawings (PDFium's
 *  subtypes; replies and a group's members are part of another's) */
const COMMENTED = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
/** What Copy, Paste and Duplicate take: notes, text boxes, lines, shapes,
 *  stamps and drawings (PDFium's subtypes). Not markups of text (they mark
 *  the text where they are; Ctrl+C copies that text), carets, links,
 *  redaction marks or form fields. */
const COPYABLE = new Set([1, 3, 4, 5, 6, 7, 8, 13, 15]);
const STAMP = 13;
/** How far each paste of the same copy lands from the last (points) */
export const PASTE_STEP = 12;

/** Annotations copied (Ctrl+C), as they go on the clipboard: what each is
 *  made of, without its id, page, author or dates, and a stamp's picture */
export interface AnnotClip {
  /** This copy (pastes of it step away from each other) */
  key: string;
  /** Where it came from: the document's tab and the page (0-based) */
  tab: string;
  page: number;
  items: { a: Record<string, any>; image?: string }[];
}

/** The PNG data URL of a picture (Blob) */
function blobUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

/** A picture's pixels from its data URL */
/** A data: URL's bytes, read here rather than fetched (it never leaves the
 *  page); null if it isn't one */
function dataUrlBlob(url: string): Blob | null {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: m[1] });
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

async function urlPixels(url: string): Promise<ImageData | null> {
  try {
    const blob = dataUrlBlob(url);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(bmp, 0, 0);
    bmp.close();
    return g.getImageData(0, 0, c.width, c.height);
  } catch {
    return null;
  }
}

/** What "Add comment" marks selected text with (the comment lilac) */
export const COMMENT_COLOR = '#CBA6FF';

/** An annotation as the viewer holds it (the fields comments use) */
export interface Annot {
  id: string;
  type: number;
  pageIndex: number;
  rect: {
    origin: { x: number; y: number };
    size: { width: number; height: number };
  };
  segmentRects?: Annot['rect'][];
  contents?: string;
  /** What it's for (/IT): "LineDimension" for a distance measurement… */
  intent?: string;
  author?: string;
  created?: Date | string;
  modified?: Date | string;
  inReplyToId?: string;
  replyType?: number;
  opacity?: number;
  strokeColor?: string;
  color?: string;
  custom?: { text?: string; [key: string]: unknown };
}

/** A picture resampled to width × height pixels (null: no canvas) */
function scaledImage(
  image: ImageData,
  width: number,
  height: number
): ImageData | null {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const from = document.createElement('canvas');
  from.width = image.width;
  from.height = image.height;
  const to = document.createElement('canvas');
  to.width = w;
  to.height = h;
  const a = from.getContext('2d');
  const b = to.getContext('2d');
  if (!a || !b) return null;
  a.putImageData(image, 0, 0);
  b.imageSmoothingQuality = 'high';
  b.drawImage(from, 0, 0, w, h);
  return b.getImageData(0, 0, w, h);
}

/** A form field's widget on a page, as PDFium reads it */
export interface PageWidget {
  /** PDFium's name for the widget (its /NM, assigned if missing) */
  id: string;
  pageIndex: number;
  /** PDF points from the page's top left, before zooming */
  rect: {
    origin: { x: number; y: number };
    size: { width: number; height: number };
  };
  field: {
    /** Field flags (/Ff): read-only 1, required 2, multi-line 4096... */
    flag: number;
    /** PDFium's field type: 1 push button, 2 checkbox, 3 radio button,
     *  4 dropdown, 5 list, 6 text, 7 signature */
    type: number;
    name: string;
    /** Its tooltip (/TU) */
    alternateName: string;
    value: string;
    isChecked: boolean | number;
    options: { label: string; isSelected: boolean | number }[];
  };
}

/** What PDFium is told to do to a field */
export type FormValue =
  | { kind: 'text'; text: string }
  | { kind: 'selection'; index: number; isSelected: boolean }
  /** Presses Enter on it: a checkbox toggles, a radio button is chosen */
  | { kind: 'checked' };

/** The viewer's annotation styles sidebar */
const STYLES_PANEL = 'annotation-panel';

/** open() was cancelled by the user (for example at the password prompt) */
export class OpenCancelled extends Error {
  constructor() {
    super('Opening cancelled');
    this.name = 'OpenCancelled';
  }
}

export class Viewer {
  private container?: EmbedPdfContainer;
  private registry?: PluginRegistry;
  private ready?: Promise<void>;
  /** our tab id -> viewer document id */
  private docIds = new Map<string, string>();
  /** Documents still loading, by tab id */
  private opening = new Map<
    string,
    {
      docId: string;
      resolve: () => void;
      reject: (err: Error) => void;
      /** the password prompt is showing */
      prompting?: boolean;
    }
  >();
  /** Asks for the password of a protected document; null cancels opening */
  passwordPrompt?: (tabId: string, wrong: boolean) => Promise<string | null>;
  /** Takes the document the print dialog prepared (its page range and
   *  annotation choice applied) instead of the viewer's own print frame */
  printTo?: (tabId: string, pdf: Uint8Array) => void;
  /** A highlight's text was copied (its menu, or Ctrl+C) */
  onTextCopied?: (tabId: string) => void;
  /** Tabs closed while their document was loading */
  private cancelled = new Set<string>();
  /** The tab last shown, so it can get the viewer back after a discard */
  private current?: string;
  private seq = 0;
  private pageListeners = new Set<(tabId: string, info: PageInfo) => void>();
  private toolListeners = new Set<
    (tabId: string, toolId: string | null) => void
  >();
  private changeListeners = new Set<
    (tabId: string, amended: boolean) => void
  >();
  private modeListeners = new Set<(tabId: string, mode: ViewMode) => void>();
  private swapListeners = new Set<(tabId: string, closed: boolean) => void>();
  /** The right-hand panel (comments, thumbnails, find…) opened or closed */
  private sidebarListeners = new Set<(tabId: string) => void>();
  private zoomListeners = new Set<(tabId: string) => void>();
  private linkListeners = new Set<(tabId: string, link: LinkClick) => void>();
  /** The link last pressed on a page (the element it's drawn as), to place
   *  the popover next to it */
  private pressedLink: { el: HTMLElement; at: number } | null = null;
  private selectedLink: string | null = null;
  /** Sharp from the first moment of a zoom (zoom-reserve.ts) */
  private reserve: ZoomReserve | null = null;
  /** Each document's tiles, as the tiling plugin last reported them */
  private tilesNow = new Map<
    string,
    Record<number, { srcScale: number; status: string; isFallback: boolean }[]>
  >();
  /** Opened documents waiting for their first layout to get their zoom (and
   *  page): the view they were left at, or null for the preferred zoom */
  private pendingView = new Map<string, DocView | null>();
  /** Documents whose pages have been laid out once (a page can be gone to) */
  private laidOut = new Set<string>();
  /** A page asked for before its document was laid out, by tab: gone to
   *  once it is (it was lost: a jump right as a document opened did
   *  nothing) */
  private pendingPage = new Map<string, number>();
  /** The view each document being opened should start at */
  private startViews = new Map<string, DocView>();
  /** Waiting for a tab's document to show at its view (viewShown) */
  private viewWaits = new Map<string, Set<() => void>>();
  /** Each tab's page display (page-display.ts) */
  private displays = new Map<string, PageDisplay>();
  private displayListeners = new Set<(tabId: string) => void>();
  /** A page (or spread) at a time, in the document shown */
  private turner = new PageTurner({
    area: () => this.scrollArea(),
    root: () => this.shadow(),
    rows: () => (this.current ? this.rowsOf(this.current) : null),
    currentPage: () => {
      const id = this.current && this.docIds.get(this.current);
      try {
        return id ? this.cap('scroll').forDocument(id).getCurrentPage() : 1;
      } catch {
        return 1;
      }
    },
    turned: () => {
      if (this.current) this.emitPage(this.current);
    },
    zooming: () => this.zoomPreviewing(),
  });
  /** The document the turner works in, and its layout as last seen (a
   *  zoom or a rotation lays the pages out again) */
  private turnerDoc: string | null = null;
  private turnerShape = '';
  private turnerFrame = 0;
  /** The Automatic zoom each tab was given, while it still has it (it
   *  follows the layout: two pages side by side fit the width too) */
  private autoLevels = new Map<string, number>();

  constructor(private host: HTMLElement) {}

  /** The viewer's own words that read oddly beside Paperwing's: the style
   *  panel's title ("Square Styles" -> "Rectangle style"), shape names */
  private paperwingWords() {
    try {
      const en = (this.cap('i18n') as any).getLocaleInfo?.('en');
      // Every word the viewer shows as Paperwing writes it: sentence case,
      // British spelling ("Fill Color" -> "Fill colour")
      if (en?.translations) paperwingWording(en.translations);
      // (the measuring words, and the hints shown when a box is to be
      // dragged, kept short)
      const t = en?.translations;
      if (t?.measurement)
        Object.assign(t.measurement, {
          aids: 'Snapping',
          scaleAreaDragTip: 'Drag a scale area',
        });
      if (t?.zoom?.dragTip) t.zoom.dragTip = 'Drag to zoom';
      if (t?.capture?.dragTip) t.capture.dragTip = 'Drag to capture';
      const words = en?.translations?.annotation;
      if (!words) return;
      Object.assign(words, {
        style: 'Annotation style',
        styles: '{type} style',
        defaults: '{type} defaults',
        square: 'Rectangle',
        circle: 'Oval',
        ink: 'Freehand',
        inkHighlighter: 'Highlighter pen',
        freeText: 'Text box',
        insertText: 'Insert text',
        replaceText: 'Replace text',
      });
    } catch {
      /* (a viewer without them: its own words stay) */
    }
  }

  cap(name: string): Cap {
    return (this.registry as any).getPlugin(name).provides();
  }

  private init(): Promise<void> {
    this.ready ??= (async () => {
      performance.mark('pw:engine-start');
      const { default: EmbedPDF } = await import('bentopdf-viewer');
      this.container = EmbedPDF.init({
        type: 'container',
        target: this.host,
        worker: true,
        wasmUrl,
        fontFallback,
        tabBar: 'never',
        // A touchscreen does not mean the desktop Select tool should pan.
        pan: { defaultMode: 'never' },
        // Form widgets carry saved field values and checkbox appearances.
        render: { withForms: true },
        documentManager: { maxDocuments: 50 },
        theme: viewerTheme(),
        zoom: {
          defaultZoomLevel:
            zoomLevel() === 'automatic' ? 'fit-width' : zoomLevel(),
        },
      } as any) as EmbedPdfContainer;
      this.registry = await (this.container as any).registry;
      this.paperwingWords();
      this.hookFormDrawing();
      this.addCopyText();
      this.addReadAloud();
      this.addComments();
      this.addDuplicate();
      this.noLinksOnMeasurements();
      installWheelZoom(
        this.host,
        () => this.scrollArea(),
        () => this.wheelZoomState(),
        isMac
      );
      this.installReserve();
      installDragScroll(
        () => this.scrollArea(),
        () => this.dragSelecting()
      );
      skinViewerDialogs(this.host);
      requestAnimationFrame(() => skinViewerDialogs(this.host));
      const root = this.shadow();
      if (root) initScrollbars(root);
      performance.mark('pw:engine-ready');
      onThemeChange(() => (this.container as any)?.setTheme?.(viewerTheme()));

      const dm = this.cap('document-manager');
      dm.onDocumentOpened((doc: { id: string; name?: string }) => {
        const tabId = doc.name ?? '';
        if (!this.opening.has(tabId)) return;
        if (this.cancelled.has(tabId)) {
          this.discard(doc.id);
        } else {
          this.docIds.set(tabId, doc.id);
          this.stripChrome(doc.id);
          // (its notes' pictures, once its annotations are read: no change
          // is announced for a file's own)
          for (const ms of [400, 1500, 4000])
            setTimeout(() => this.redrawNotes(tabId), ms);
          // The view is applied once the first layout is ready (the viewer
          // ignores zoom requests before it can measure pages)
          this.pendingView.set(tabId, this.startViews.get(tabId) ?? null);
          this.startViews.delete(tabId);
        }
        this.settle(tabId);
      });
      // Password-protected: ask, then retry. Corrupt or unreadable file:
      // drop it and fail open()
      dm.onDocumentError(
        (e: { documentId: string; message?: string; code?: number }) => {
          for (const [tabId, o] of this.opening) {
            if (o.docId !== e.documentId) continue;
            if (
              e.code === PASSWORD_REQUIRED &&
              this.passwordPrompt &&
              !this.cancelled.has(tabId)
            ) {
              void this.askPassword(tabId, o.docId, false);
              continue;
            }
            this.discard(e.documentId);
            this.settle(
              tabId,
              new Error(e.message || 'Failed to load document')
            );
          }
        }
      );

      // Thumbnails/bookmarks and annotation styles live on the right, beside
      // the rail, clear of the floating annotation toolbar
      const ui = this.cap('ui');
      const sidebars = ui.getSchema().sidebars ?? {};
      const moved = Object.fromEntries(
        ['sidebar-panel', STYLES_PANEL]
          .filter((id) => sidebars[id])
          .map((id) => [
            id,
            {
              ...sidebars[id],
              position: { placement: 'right', slot: 'main', order: 0 },
            },
          ])
      );
      if (Object.keys(moved).length) ui.mergeSchema({ sidebars: moved });

      // The viewer's own "Annotation style" buttons always open the styles
      // on the left, whatever the schema says: move them to the right
      ui.onSidebarChanged?.((e: { documentId?: string }) => {
        const ids = e?.documentId ? [e.documentId] : [...this.docIds.values()];
        ids.forEach((id) => {
          this.keepStylesRight(id);
          const tabId = this.tabFor(id);
          if (tabId) this.sidebarListeners.forEach((fn) => fn(tabId));
        });
      });

      this.cap('zoom').onZoomChange?.((e: { documentId?: string }) => {
        const tabId = e?.documentId && this.tabFor(e.documentId);
        if (tabId) this.zoomListeners.forEach((fn) => fn(tabId));
      });

      // Keep the viewer's own toolbars closed whenever it tries to show them
      ui.onToolbarChanged?.((e: { documentId?: string }) => {
        if (e?.documentId) this.stripChrome(e.documentId);
      });

      // Applying redactions: the document as it was just before, for Undo
      this.hookRedactionApply();
      this.hookRedactCreate();
      applyRedactionsOneByOne(this.pdfEngine());
      // Overlay text on redactions: laid out and drawn by Paperwing, on the
      // page and once applied (redact-overlay.ts)
      drawOverlayOnApply(this.pdfEngine());
      installOverlayPreview((page) =>
        this.current ? (this.pageRotations(this.current)[page] ?? 0) : 0
      );
      // New marks (right-clicked text too) get the redaction properties,
      // whether or not Redact a PDF has been opened
      this.applyRedactDefaults();

      // Any undoable edit (annotations, redactions...) marks the doc changed.
      // `amended`: the change went into the step before it, no new step
      // (the "amended history steps" patch: a measurement's value written
      // just after it's drawn)
      this.cap('history').onHistoryChange((e: any) => {
        this.reserve?.reset();
        const tabId = this.tabFor(e.documentId);
        if (tabId) this.changeListeners.forEach((fn) => fn(tabId, !!e.amended));
      });

      // The viewer prints by loading the document into a hidden frame and
      // calling its print(), which in Electron reports success without
      // printing anything. With printTo set, that frame is stopped before
      // its document loads (listeners run synchronously, the load later).
      (this.registry as any)
        .getPlugin('print')
        ?.onPrintRequest?.(
          (e: { documentId: string; buffer: ArrayBuffer; task: any }) => {
            const tabId = this.tabFor(e.documentId);
            if (!this.printTo || !tabId) return;
            queueMicrotask(() => {
              const frame = this.printFrame();
              if (frame) frame.onload = null;
            });
            e.task.resolve(e.buffer);
            this.printTo(tabId, new Uint8Array(e.buffer));
          }
        );

      // A link clicked: it's selected (the viewer's own menu for links is
      // hidden: skinViewerDialogs); the app shows where it goes
      this.shadow()?.addEventListener(
        'pointerdown',
        (e) => {
          const t = e.target as Element | null;
          const svg = t?.closest?.('svg');
          if (
            t instanceof SVGRectElement &&
            svg?.parentElement &&
            getComputedStyle(t).cursor === 'pointer'
          )
            this.pressedLink = { el: svg.parentElement, at: Date.now() };
        },
        true
      );
      this.cap('annotation').onStateChange?.(() => this.checkLinkSelection());

      // Every page's markups read: notes are given Paperwing's picture
      this.cap('annotation').onAnnotationEvent?.((e: any) => {
        if (e?.type !== 'loaded' || !e.documentId) return;
        this.markupsRead.add(e.documentId);
        const tabId = this.tabFor(e.documentId);
        if (tabId) this.redrawNotes(tabId);
      });

      // A note placed with Add a comment: its words are written in the
      // Comments panel, opened on it with its field ready, as the note's
      // own Comment button does (typing went to the one-key shortcuts)
      const noted = new Set<string>();
      this.cap('annotation').onAnnotationEvent?.((e: any) => {
        const a = e?.annotation;
        if (e?.type !== 'create' || a?.type !== 1 || noted.has(a.id)) return;
        const tool = this.cap('annotation')
          .forDocument(e.documentId)
          ?.getActiveTool?.()?.id;
        if (tool !== 'textComment') return;
        noted.add(a.id);
        const tabId = this.tabFor(e.documentId);
        if (tabId) this.openNoteComment(tabId);
      });

      this.cap('annotation').onActiveToolChange((e: any) => {
        const tabId = this.tabFor(e.documentId);
        if (tabId)
          this.toolListeners.forEach((fn) => fn(tabId, e.tool?.id ?? null));
      });

      this.cap('interaction-manager').onModeChange?.((e: any) => {
        const tabId = this.tabFor(e?.documentId);
        if (!tabId) return;
        const mode = this.mode(tabId);
        this.modeListeners.forEach((fn) => fn(tabId, mode));
      });

      this.cap('scroll').onPageChange((e: any) => {
        const tabId = this.tabFor(e.documentId);
        if (tabId) this.emitPage(tabId);
      });
      this.cap('scroll').onLayoutReady?.((e: any) => {
        if (e?.documentId) this.laidOut.add(e.documentId);
        const tabId = this.tabFor(e.documentId);
        if (!tabId) return;
        // (after the view it reopens at, which goes to its page in a moment)
        if (this.pendingPage.has(tabId))
          setTimeout(() => this.flushPendingPage(tabId));
        this.applyDisplay(tabId);
        if (this.pendingView.has(tabId)) {
          const view = this.pendingView.get(tabId);
          this.pendingView.delete(tabId);
          if (view) this.applyView(tabId, view);
          else this.applyDefaultZoom(tabId);
        }
        this.emitPage(tabId);
        this.viewIsShown(tabId);
      });
      this.cap('scroll').onLayoutChange?.((e: any) => {
        if (this.tabFor(e?.documentId) === this.current) this.layoutMoved();
      });
      // Page Up / Down, the arrows, Home / End: a page at a time when the
      // display shows one
      this.host.addEventListener(
        'keydown',
        (e) => {
          if (!this.turner.active || e.defaultPrevented) return;
          const t = e.composedPath()[0] as HTMLElement | undefined;
          // (typing, or a control of the viewer's own that uses these
          // keys: its tabs, lists, menus, buttons)
          if (
            t?.closest?.(
              'input, textarea, select, [contenteditable=""], [contenteditable="true"], button, a[href], summary, [role="tab"], [role="tablist"], [role="option"], [role="listbox"], [role="menu"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="slider"], [role="spinbutton"], [role="tree"], [role="treeitem"], [role="grid"], [role="gridcell"], [role="radio"], [role="radiogroup"], [role="checkbox"], [role="switch"], [role="combobox"], [role="button"]'
            )
          )
            return;
          if (this.turner.key(e)) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );
      // (nothing has the focus, after a menu or a dialog closed: the keys
      // still turn the pages, as they would scroll a document)
      document.addEventListener('keydown', (e) => {
        if (!this.turner.active || e.defaultPrevented) return;
        const f = document.activeElement;
        if (f && f !== document.body && f !== document.documentElement) return;
        if (!document.querySelector('#view-doc.is-active')) return;
        if (document.querySelector('.menu, dialog[open], .dlg-backdrop'))
          return;
        if (this.turner.key(e)) e.preventDefault();
      });
    })();
    return this.ready;
  }

  private stripChrome(docId: string) {
    const d = this.cap('ui').forDocument(docId);
    for (const slot of ['main', 'secondary']) {
      if (d.isToolbarOpen?.('top', slot)) d.closeToolbarSlot('top', slot);
    }
    if (d.isOverlayEnabled?.('page-controls'))
      d.disableOverlay('page-controls');
  }

  /** Moves the styles panel from the left to the right sidebar. Pressing
   *  "Annotation style" while it's already open on the right closes it. */
  private keepStylesRight(docId: string) {
    const d = this.cap('ui').forDocument(docId);
    if (d.getActiveSidebar('left', 'main') !== STYLES_PANEL) return;
    d.closeSidebarSlot('left', 'main');
    if (d.getActiveSidebar('right', 'main') === STYLES_PANEL)
      d.closeSidebarSlot('right', 'main');
    else d.toggleSidebar('right', 'main', STYLES_PANEL);
  }

  /** The viewer's hidden print frame (in its shadow root) */
  private printFrame(): HTMLIFrameElement | null {
    const root = (this.container as any)?.shadowRoot ?? this.host;
    return root.querySelector('iframe[title="Print Document"]');
  }

  /** The PDF engine (PDFium) and this tab's document in it, for work
   *  on the open document's pages (Find text & redact); null before it's
   *  loaded */
  engineDoc(tabId: string): { engine: any; doc: any } | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const doc = this.cap('document-manager').getDocument(id);
    const engine = (this.registry as any).getEngine?.();
    return doc?.pages && engine ? { engine, doc } : null;
  }

  /** The PDF engine, to open a copy of a document of its own */
  pdfEngine(): any {
    return (this.registry as any)?.getEngine?.() ?? null;
  }

  /** The viewer's document in this tab */
  docIdOf(tabId: string): string | undefined {
    return this.docIds.get(tabId);
  }

  /** The tab whose document the viewer shows */
  shownTab(): string | undefined {
    return this.current;
  }

  /** The tab showing this viewer document */
  tabOf(docId: string): string | undefined {
    return this.tabFor(docId);
  }

  private tabFor(docId: string): string | undefined {
    for (const [tab, id] of this.docIds) if (id === docId) return tab;
    return undefined;
  }

  private emitPage(tabId: string) {
    const info = this.pageInfo(tabId);
    if (!info) return;
    this.readMarkupsFirst(tabId, info.current);
    this.pageListeners.forEach((fn) => fn(tabId, info));
  }

  /** The page on screen has its markups and links read first, while a
   *  document's are still being read (the "pages drawn before markups are
   *  read" patch) */
  private readMarkupsFirst(tabId: string, page: number) {
    const docId = this.docIds.get(tabId);
    if (!docId || this.markupsRead.has(docId)) return;
    try {
      (this.registry as any)?.getEngine?.()?.pwReadFirst?.(docId, page - 1);
    } catch {
      /* (read in page order, as they are anyway) */
    }
  }

  onPage(fn: (tabId: string, info: PageInfo) => void): Unsub {
    this.pageListeners.add(fn);
    return () => this.pageListeners.delete(fn);
  }

  /** Start the PDF engine early (idle time after launch) so the first
   *  document opens without waiting for WebAssembly to compile. */
  warmUp(): Promise<void> {
    return this.init();
  }

  /** "Automatic" = fit the page width, but never above 150% (big screens) */
  applyDefaultZoom(tabId: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    performance.mark('pw:zoom');
    let level: number | string = zoomLevel();
    if (level === 'automatic') level = this.automaticZoom(tabId);
    else this.autoLevels.delete(tabId);
    this.cap('zoom').forDocument(id).requestZoom(level);
    // Zooming keeps the centre in place, which can leave a document zoomed in
    // past its first page; new documents start at the top. (Only when needed:
    // a scroll restarts the viewer's layout debounce and delays the first page.)
    setTimeout(() => {
      try {
        const scroll = this.cap('scroll').forDocument(id);
        if (scroll.getCurrentPage() !== 1)
          scroll.scrollToPage({ pageNumber: 1, behavior: 'instant' });
      } catch {
        /* document closed meanwhile */
      }
    });
  }

  /** The Automatic zoom: the first page fits the width (two pages side
   *  by side: the widest spread), but never above 150% */
  private automaticZoom(tabId: string): number | string {
    const info = this.docInfo(tabId);
    const width = this.host.clientWidth - 96; // breathing room either side
    let content = info?.width ?? 0;
    const id = this.docIds.get(tabId);
    if (twoUp(this.pageDisplay(tabId).layout))
      try {
        const items: any[] =
          (id &&
            this.cap('scroll').forDocument(id).getLayout()?.virtualItems) ||
          [];
        for (const it of items) content = Math.max(content, it.width ?? 0);
      } catch {
        /* not laid out yet: the first page */
      }
    if (!content || width <= 0) {
      this.autoLevels.delete(tabId);
      return 'fit-width';
    }
    const level = Math.min(width / content, 1.5);
    this.autoLevels.set(tabId, level);
    return level;
  }

  /** Reopen a document where it was left: its zoom, then its page */
  private applyView(tabId: string, view: DocView) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    performance.mark('pw:zoom');
    this.cap('zoom').forDocument(id).requestZoom(view.zoom);
    // After the zoom has laid the pages out again
    setTimeout(() => {
      try {
        if (view.scroll) {
          this.cap('viewport')
            .forDocument(id)
            .scrollTo({ ...view.scroll, behavior: 'instant' });
          return;
        }
        const scroll = this.cap('scroll').forDocument(id);
        const page = Math.min(Math.max(1, view.page), scroll.getTotalPages());
        if (page > 1)
          scroll.scrollToPage({ pageNumber: page, behavior: 'instant' });
      } catch {
        /* document closed meanwhile */
      }
    });
  }

  /** Fires after every undoable edit in a document (`amended`: it went
   *  into the edit before, as one undo step) */
  onChange(fn: (tabId: string, amended: boolean) => void): Unsub {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  /** A change written straight into a document, with no Undo step of
   *  its own (the page scale, measure/page-scale.ts): it's unsaved */
  markChanged(tabId: string) {
    this.changeListeners.forEach((fn) => fn(tabId, true));
  }

  /** The Comments panel, open, with the selected note's field focused */
  private openNoteComment(tabId: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    const d = this.cap('ui').forDocument(id);
    if (d.getActiveSidebar('right', 'main') !== 'comment-panel')
      d.toggleSidebar('right', 'main', 'comment-panel');
    let tries = 0;
    const focus = () => {
      const root = this.shadow();
      const field = [
        ...(root?.querySelectorAll<HTMLElement>(
          'input[placeholder^="Add comment"], textarea[placeholder^="Add comment"]'
        ) ?? []),
      ].find((f) => f.getClientRects().length);
      if (field) {
        if (root?.activeElement !== field) field.focus();
        return;
      }
      if (++tries < 40) requestAnimationFrame(focus);
    };
    requestAnimationFrame(focus);
  }

  /** Opens the Find text panel (left open if it is) searching for this */
  findText(tabId: string, text: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    const d = this.cap('ui').forDocument(id);
    const sidebar = d.getSchema().sidebars?.['search-panel'];
    if (!sidebar) return;
    const { placement, slot } = sidebar.position;
    if (d.getActiveSidebar(placement, slot) !== 'search-panel')
      d.toggleSidebar(placement, slot, 'search-panel');
    // (the panel's field shows the search's words)
    this.cap('search').forDocument(id).searchAllPages(text);
  }

  /** Move between search results in the find panel */
  searchStep(tabId: string, dir: 1 | -1) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    const s = this.cap('search').forDocument(id);
    if (dir > 0) s.nextResult();
    else s.previousResult();
  }

  /** Called as redactions are applied (one mark, or all of them, from
   *  anywhere: the mark's own menu, the Redactions panel): the document as
   *  it was just before, and the applying itself (rejects if it failed) */
  onRedactionApply?: (
    tabId: string,
    before: Promise<ArrayBuffer | null>,
    applied: Promise<unknown>,
    all: boolean
  ) => void;

  private hookRedactionApply() {
    const plugin = (this.registry as any)?.getPlugin?.('redaction');
    if (!plugin) return;
    // (commitPendingOne(page, id, documentId), commitAllPending(documentId))
    for (const [method, docArg] of [
      ['commitPendingOne', 2],
      ['commitAllPending', 0],
    ] as const) {
      const original = plugin[method]?.bind(plugin);
      if (!original) continue;
      plugin[method] = (...args: any[]) => {
        const docId: string | undefined =
          args[docArg] ?? plugin.getActiveDocumentId?.();
        const tabId = docId ? this.tabFor(docId) : null;
        let before: Promise<ArrayBuffer | null> = Promise.resolve(null);
        if (tabId && docId) {
          // Asked of the engine before the redaction is: it works through
          // its tasks in order, so this is the document as it was
          before = this.cap('export')
            .forDocument(docId)
            .saveAsCopy()
            .toPromise()
            .then((b: ArrayBuffer) =>
              this.exportFilter ? this.exportFilter(tabId, b) : b
            )
            .catch((): null => null);
        }
        const task = original(...args);
        if (tabId)
          this.onRedactionApply?.(
            tabId,
            before,
            task?.toPromise ? task.toPromise() : Promise.resolve(task),
            method === 'commitAllPending'
          );
        return task;
      };
    }
  }

  /** Changes a Redact annotation as it's made, by hand or otherwise
   *  (Redact a PDF sizes a hand-drawn mark's overlay text to fit it) */
  redactMarkFilter?: (annotation: any) => any;

  /** The viewer's defaults for new redaction marks (the redaction
   *  properties: tools/redact-marks.ts), set once it's ready */
  redactDefaults?: () => Record<string, unknown>;

  /** Sets the redaction marks' defaults (redactDefaults), if it's ready */
  applyRedactDefaults(): void {
    if (!this.redactDefaults || !this.registry) return;
    try {
      this.cap('annotation').setToolDefaults?.('redact', this.redactDefaults());
    } catch {
      /* not ready: set as it starts */
    }
  }

  private hookRedactCreate() {
    const plugin = (this.registry as any)?.getPlugin?.('annotation');
    const original = plugin?.createAnnotation?.bind(plugin);
    if (!original) return;
    // (createAnnotation(pageIndex, annotation, ctx, documentId, options))
    plugin.createAnnotation = (page: number, a: any, ...rest: any[]) =>
      original(
        page,
        a?.type === 28 && this.redactMarkFilter ? this.redactMarkFilter(a) : a,
        ...rest
      );
  }

  /** Has the viewer an edit to undo (or redo) */
  canStep(tabId: string, action: 'undo' | 'redo'): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    try {
      const h = this.cap('history').forDocument(id);
      return action === 'undo' ? h.canUndo() : h.canRedo();
    } catch {
      return false;
    }
  }

  history(tabId: string, action: 'undo' | 'redo'): boolean {
    const id = this.docIds.get(tabId);
    if (!id) return false;
    const h = this.cap('history').forDocument(id);
    if (!(action === 'undo' ? h.canUndo() : h.canRedo())) return false;
    h[action]();
    return true;
  }

  /** The document's form fields (PDFium's widgets), page by page, as the
   *  open document holds them now. Null if the document isn't open. */
  async formWidgets(tabId: string): Promise<PageWidget[][] | null> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const doc = this.cap('document-manager').getDocument(id);
    if (!doc) return null;
    const engine = (this.registry as any).getEngine();
    const pages: PageWidget[][] = [];
    for (const page of doc.pages) {
      const annotations: any[] = await engine
        .getPageAnnotations(doc, page)
        .toPromise();
      pages.push(
        annotations
          .filter((a) => a.type === WIDGET && a.field)
          .map((a) => ({ ...a, pageIndex: page.index }))
      );
    }
    return pages;
  }

  /** The widgets on one page, as the document holds them now */
  async pageWidgets(tabId: string, pageIndex: number): Promise<PageWidget[]> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return [];
    const doc = this.cap('document-manager').getDocument(id);
    const page = doc?.pages?.[pageIndex];
    if (!page) return [];
    const annotations: any[] = await (this.registry as any)
      .getEngine()
      .getPageAnnotations(doc, page)
      .toPromise();
    return annotations
      .filter((a) => a.type === WIDGET && a.field)
      .map((a) => ({ ...a, pageIndex }));
  }

  /**
   * Fills in a field in the open document: PDFium sets the value and makes
   * the field's drawing, which saving and printing use. Redraws the pages
   * given (none when the form layer shows the fields).
   */
  async setFormValue(
    tabId: string,
    widget: PageWidget,
    value: FormValue,
    redraw: number[] = []
  ): Promise<boolean> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    const doc = this.cap('document-manager').getDocument(id);
    const page = doc?.pages?.[widget.pageIndex];
    if (!page) return false;
    const ok = await (this.registry as any)
      .getEngine()
      .setFormFieldValue(doc, page, widget, value)
      .toPromise()
      .catch(() => false);
    if (ok) this.refreshPages(tabId, redraw);
    return !!ok;
  }

  /** The page a thumbnail of the viewer's page thumbnails panel shows,
   *  from its place in the list (`top`, its CSS top): its caption is the
   *  page's label, which isn't its number in a document with page labels
   *  (i, ii, 1, 2, A-1…). Null if no thumbnail is there */
  thumbPage(tabId: string, top: number): number | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const thumbs = (this.registry as any)
      .getPlugin?.('thumbnail')
      ?.getDocumentState?.(id)?.thumbs as
      | { pageIndex: number; top: number }[]
      | undefined;
    const t = thumbs?.find((x) => Math.abs(x.top - top) < 0.5);
    return t ? t.pageIndex : null;
  }

  /** Documents whose form fields the form layer shows (form-layer.ts):
   *  PDFium draws their pages without the fields, as Firefox draws its
   *  pages under its HTML fields */
  private formsShownElsewhere = new Set<string>();

  /** Every page drawn for a document in the list leaves out its fields;
   *  the viewer's own page thumbnails keep them (they ask with the page's
   *  rotation, which page and tile drawings don't) */
  /** A highlight (underline, strikethrough, squiggly) selected in the tab,
   *  with no text selected: Ctrl+C copies the text it marks */
  canCopyMarkupText(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    const selected = this.cap('selection')
      .forDocument(id)
      ?.getFormattedSelection?.();
    return !selected?.length && !!this.selectedMarkup(id);
  }

  /** The text selected in the tab, first character to last, as places in
   *  each page's reading order (as pageText gives the text); null if none */
  textSelection(tabId: string): {
    from: { page: number; index: number };
    to: { page: number; index: number };
  } | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      const sel = this.cap('selection')
        .forDocument(id)
        ?.getState?.()?.selection;
      if (!sel?.start || !sel?.end) return null;
      const geometry =
        this.cap('selection').forDocument(id)?.getState?.()?.geometry ?? {};
      const a = {
        page: sel.start.page,
        index: __pwRank(geometry[sel.start.page], sel.start.index),
      };
      const b = {
        page: sel.end.page,
        index: __pwRank(geometry[sel.end.page], sel.end.index),
      };
      const before =
        a.page < b.page || (a.page === b.page && a.index <= b.index);
      return before ? { from: a, to: b } : { from: b, to: a };
    } catch {
      return null;
    }
  }

  /** A click in the pages that did something of its own: picked a comment
   *  or link, made a selection, or used a drawing or comment tool */
  clickTaken(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    try {
      const annotations = this.cap('annotation').forDocument(id);
      if (annotations?.getActiveTool?.()) return true;
      if (annotations?.getSelectedAnnotation?.()) return true;
    } catch {
      /* no annotation plugin */
    }
    return !!this.textSelection(tabId);
  }

  /** Ends typing in a text box on the page (what's typed is kept); true if
   *  there was some */
  endTyping(): boolean {
    const a = this.shadow()?.activeElement as HTMLElement | null;
    if (!a?.isContentEditable) return false;
    a.blur();
    return true;
  }

  /** Is a comment, drawing or other annotation selected */
  hasSelection(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    try {
      return !!this.cap('annotation')
        .forDocument(id)
        ?.getSelectedAnnotation?.();
    } catch {
      return false;
    }
  }

  /** "Add comment" chosen on selected text */
  onCommentSelection?: (tabId: string) => void;
  /** The Comment button over a selected annotation */
  onCommentAnnotation?: (tabId: string) => void;

  /** Called with the tab when "Read aloud" is chosen on selected text */
  onReadSelection?: (tabId: string) => void;

  /** Copies the text the selected highlight marks; false if there's none */
  async copyMarkupText(tabId: string): Promise<boolean> {
    const id = this.docIds.get(tabId);
    const text = id ? await this.markupText(id) : null;
    if (!text) return false;
    await navigator.clipboard.writeText(text);
    this.onTextCopied?.(tabId);
    return true;
  }

  private selectedMarkup(docId: string): any | null {
    const selected = this.cap('annotation')
      .forDocument(docId)
      ?.getSelectedAnnotation?.();
    return selected && TEXT_MARKUP.has(selected.object?.type)
      ? selected.object
      : null;
  }

  /** The text a highlight marks: what the viewer noted when it was made from
   *  a selection, else the characters under it (one made in another app) */
  private async markupText(
    docId: string,
    markup: any = this.selectedMarkup(docId)
  ): Promise<string | null> {
    if (!markup || !TEXT_MARKUP.has(markup.type)) return null;
    const noted = markup.custom?.text;
    if (typeof noted === 'string' && noted.trim()) return noted.trim();
    const doc = this.cap('document-manager').getDocument(docId);
    const page = doc?.pages?.[markup.pageIndex];
    if (!page) return null;
    const engine = (this.registry as any).getEngine();
    const glyphs: {
      origin: { x: number; y: number };
      size: { width: number; height: number };
      tightOrigin?: { x: number; y: number };
      tightSize?: { width: number; height: number };
    }[] = await engine.getPageGlyphs(doc, page).toPromise();
    const areas: {
      origin: { x: number; y: number };
      size: { width: number; height: number };
    }[] = markup.segmentRects?.length ? markup.segmentRects : [markup.rect];
    // The characters whose middle is in one of the marked areas
    const inside = (x: number, y: number) =>
      areas.some(
        (r) =>
          x >= r.origin.x - 1 &&
          x <= r.origin.x + r.size.width + 1 &&
          y >= r.origin.y - 1 &&
          y <= r.origin.y + r.size.height + 1
      );
    let first = -1;
    let last = -1;
    glyphs.forEach((g, i) => {
      const o = g.tightOrigin ?? g.origin;
      const z = g.tightSize ?? g.size;
      if (!z.width && !z.height) return;
      if (!inside(o.x + z.width / 2, o.y + z.height / 2)) return;
      if (first < 0) first = i;
      last = i;
    });
    if (first < 0) return null;
    const [text]: string[] = await engine
      .getTextSlices(doc, [
        {
          pageIndex: page.index,
          charIndex: first,
          charCount: last - first + 1,
        },
      ])
      .toPromise();
    return text?.trim() || null;
  }

  /**
   * A page's text with where each character sits (PDF points from the
   * page's top left, unrotated; spaces and line ends PDFium adds have no
   * size). `text[i]` is the character drawn in `boxes[i]`. Read aloud
   * speaks the text and highlights words by these boxes. The text is in
   * the order the page is read (reading-order.js), not the order the file
   * draws it: a page printed from a web page draws boxed notes and list
   * numbers after the rest.
   */
  async pageText(
    tabId: string,
    pageIndex: number
  ): Promise<{
    text: string;
    boxes: { x: number; y: number; w: number; h: number }[];
  } | null> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const doc = this.cap('document-manager').getDocument(id);
    const page = doc?.pages?.[pageIndex];
    if (!page) return null;
    const engine = (this.registry as any).getEngine();
    const glyphs: {
      origin: { x: number; y: number };
      size: { width: number; height: number };
      tightOrigin?: { x: number; y: number };
      tightSize?: { width: number; height: number };
    }[] = await engine.getPageGlyphs(doc, page).toPromise();
    if (!glyphs.length) return { text: '', boxes: [] };
    let [text = '']: string[] = await engine
      .getTextSlices(doc, [
        { pageIndex: page.index, charIndex: 0, charCount: glyphs.length },
      ])
      .toPromise();
    // The viewer leaves out soft hyphens, zero-width spaces and the like
    // (Word puts them in its PDFs): the text is then shorter than its
    // boxes, and every word after one would be highlighted a character
    // early. Then each character is fetched on its own, and one left out
    // is kept as a soft hyphen (not spoken, and not a space between words).
    if (text.length !== glyphs.length) {
      const parts: string[] = await engine
        .getTextSlices(
          doc,
          glyphs.map((_, i) => ({
            pageIndex: page.index,
            charIndex: i,
            charCount: 1,
          }))
        )
        .toPromise();
      text = parts.map((c) => (c ? c[0] : '­')).join('');
    }
    const boxes = glyphs.map((g) => {
      const o = g.tightOrigin ?? g.origin;
      const z = g.tightSize ?? g.size;
      return { x: o.x, y: o.y, w: z.width, h: z.height };
    });
    const geometry = await engine
      .getPageGeometry(doc, page)
      .toPromise()
      .catch((): null => null);
    const order = geometry ? __pwOrd(geometry) : null;
    if (!order?.order || order.order.length !== text.length)
      return { text, boxes };
    const b = __pwBoxes(geometry);
    const ord: Int32Array = order.order;
    const chars: string[] = [];
    const placed: typeof boxes = [];
    for (let r = 0; r < ord.length; r++) {
      chars.push(text[ord[r]]);
      placed.push(boxes[ord[r]]);
    }
    // The spaces and line ends PDFium adds went with the file's order: a
    // line end where the text goes on to another line, a space where it
    // goes on along the same one
    const sameLine = (i: number, j: number) =>
      Math.min(b.y[i] + b.h[i], b.y[j] + b.h[j]) - Math.max(b.y[i], b.y[j]) >=
      0.5 * Math.min(b.h[i], b.h[j]);
    for (let r = 0; r < ord.length; ) {
      if (b.real[ord[r]]) {
        r++;
        continue;
      }
      let z = r;
      while (z < ord.length && !b.real[ord[z]]) z++;
      let prev = r - 1;
      while (prev >= 0 && !b.real[ord[prev]]) prev--;
      const next = z < ord.length ? ord[z] : -1;
      const newLine = prev < 0 || next < 0 ? true : !sameLine(ord[prev], next);
      for (let k = r; k < z; k++)
        chars[k] = k === z - 1 ? (newLine ? '\n' : ' ') : newLine ? '\r' : ' ';
      r = z;
    }
    return { text: chars.join(''), boxes: placed };
  }

  /** "Copy text" in a highlight's menu (Comment, Link, Style, Delete): the
   *  viewer has no way to copy a highlight's text (#38) */
  private addCopyText() {
    const commands = this.cap('commands');
    const ui = this.cap('ui');
    if (!commands?.registerCommand || !ui?.mergeSchema) return;
    commands.registerCommand({
      id: 'paperwing:copy-markup-text',
      label: 'Copy text',
      icon: 'copy',
      categories: ['annotation', 'annotation-copy-text'],
      visible: ({ documentId }: { documentId: string }) =>
        !!this.selectedMarkup(documentId),
      action: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        if (tabId) void this.copyMarkupText(tabId);
      },
    });
    const schema = ui.getSchema();
    const menu = schema?.selectionMenus?.annotation;
    if (!menu) return;
    ui.mergeSchema({
      selectionMenus: {
        ...schema.selectionMenus,
        annotation: {
          ...menu,
          items: [
            {
              type: 'command-button',
              id: 'copy-markup-text',
              commandId: 'paperwing:copy-markup-text',
              variant: 'icon',
              categories: ['annotation', 'annotation-copy-text'],
            },
            ...menu.items,
          ],
        },
      },
    });
  }

  /** "Read aloud" in the menu over selected text (next to Copy) */
  private addReadAloud() {
    const commands = this.cap('commands');
    const ui = this.cap('ui');
    if (!commands?.registerCommand || !ui?.mergeSchema) return;
    // (Lucide's volume-2, as the app's own icons)
    (this.container as any)?.registerIcon?.('paperwing-read-aloud', {
      paths: [
        {
          d: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
          stroke: 'primary',
          fill: 'none',
        },
        { d: 'M16 9a5 5 0 0 1 0 6', stroke: 'primary', fill: 'none' },
        {
          d: 'M19.364 18.364a9 9 0 0 0 0-12.728',
          stroke: 'primary',
          fill: 'none',
        },
      ],
    });
    commands.registerCommand({
      id: 'paperwing:read-selection',
      label: 'Read aloud',
      icon: 'paperwing-read-aloud',
      categories: ['selection', 'selection-read-aloud'],
      action: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        if (tabId) this.onReadSelection?.(tabId);
      },
    });
    const schema = ui.getSchema();
    const menu = schema?.selectionMenus?.selection;
    if (!menu) return;
    const items = [...menu.items];
    const copy = items.findIndex((it: any) => it.id === 'copy-selection');
    items.splice(copy + 1, 0, {
      type: 'command-button',
      id: 'read-selection',
      commandId: 'paperwing:read-selection',
      variant: 'icon',
      categories: ['selection', 'selection-read-aloud'],
    });
    ui.mergeSchema({
      selectionMenus: {
        ...schema.selectionMenus,
        selection: {
          ...menu,
          ...(menu.visibilityDependsOn && {
            visibilityDependsOn: {
              ...menu.visibilityDependsOn,
              itemIds: [
                ...(menu.visibilityDependsOn.itemIds ?? []),
                'read-selection',
              ],
            },
          }),
          items,
        },
      },
    });
  }

  /**
   * Comments: "Add comment" in the menu over selected text
   * (next to Copy), and the Comment button over a selected annotation
   * opens its comment box (comment-box.ts) rather than only the panel
   */
  private addComments() {
    this.onAnnotations((tabId) => this.redrawNotes(tabId));
    const commands = this.cap('commands');
    const ui = this.cap('ui');
    if (!commands?.registerCommand || !ui?.mergeSchema) return;
    // (Lucide's message-square-plus, as the app's own icons)
    (this.container as any)?.registerIcon?.('paperwing-comment-add', {
      paths: [
        {
          d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
          stroke: 'primary',
          fill: 'none',
        },
        { d: 'M12 7v6', stroke: 'primary', fill: 'none' },
        { d: 'M9 10h6', stroke: 'primary', fill: 'none' },
      ],
    });
    commands.registerCommand({
      id: 'paperwing:comment-selection',
      label: 'Add comment',
      icon: 'paperwing-comment-add',
      categories: ['selection', 'selection-comment'],
      action: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        if (tabId) this.onCommentSelection?.(tabId);
      },
    });
    commands.registerCommand({
      id: 'paperwing:comment-annotation',
      label: 'Comment',
      icon: 'comment',
      categories: ['annotation', 'annotation-comment'],
      visible: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        const a = tabId ? this.selectedAnnot(tabId) : null;
        return !a || a.type !== LINK;
      },
      action: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        if (tabId) this.onCommentAnnotation?.(tabId);
      },
    });
    const schema = ui.getSchema();
    const menus = { ...schema?.selectionMenus };
    const sel = menus.selection;
    if (sel) {
      const items = [...sel.items];
      const copy = items.findIndex((it: any) => it.id === 'copy-selection');
      items.splice(copy + 1, 0, {
        type: 'command-button',
        id: 'comment-selection',
        commandId: 'paperwing:comment-selection',
        variant: 'icon',
        categories: ['selection', 'selection-comment'],
      });
      menus.selection = {
        ...sel,
        ...(sel.visibilityDependsOn && {
          visibilityDependsOn: {
            ...sel.visibilityDependsOn,
            itemIds: [
              ...(sel.visibilityDependsOn.itemIds ?? []),
              'comment-selection',
            ],
          },
        }),
        items,
      };
    }
    const ann = menus.annotation;
    if (ann)
      menus.annotation = {
        ...ann,
        items: ann.items.map((it: any) =>
          it.commandId === 'annotation:toggle-comment'
            ? { ...it, commandId: 'paperwing:comment-annotation' }
            : it
        ),
      };
    ui.mergeSchema({ selectionMenus: menus });
  }

  /** A measurement's menu had Add link (a measurement is not a link's
   *  place): the button stays for other markups only */
  private noLinksOnMeasurements() {
    const plugin = (this.registry as any)?.getPlugin?.('commands');
    const orig = plugin?.commands?.get?.('annotation:toggle-link');
    if (!orig || !plugin?.registerCommand) return;
    plugin.registerCommand({
      ...orig,
      visible: (ctx: { documentId: string }) => {
        const tabId = this.tabFor(ctx.documentId);
        const a = tabId ? this.selectedAnnot(tabId) : null;
        if (/Dimension$/.test(String((a as any)?.intent ?? ''))) return false;
        return typeof orig.visible === 'function' ? orig.visible(ctx) : true;
      },
    });
  }

  private hookFormDrawing() {
    const render = (this.registry as any)?.getPlugin?.('render');
    if (!render) return;
    for (const method of [
      'renderPage',
      'renderPageRect',
      'renderPageRaw',
      'renderPageRectRaw',
    ] as const) {
      const original = render[method]?.bind(render);
      if (!original) continue;
      render[method] = (request: any, documentId?: string) => {
        const id = documentId ?? render.getActiveDocumentId?.();
        const options = request?.options ?? {};
        const thumbnail =
          method.startsWith('renderPageRect') && 'rotation' in options;
        if (
          id &&
          this.formsShownElsewhere.has(id) &&
          options.withForms === undefined &&
          !thumbnail
        )
          request = { ...request, options: { ...options, withForms: false } };
        return original(request, documentId);
      };
    }
  }

  /** Whether PDFium draws this document's fields on its pages (false: the
   *  form layer shows them). Draws the pages again when it changes. */
  setFormsDrawn(tabId: string, drawn: boolean) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    if (this.formsShownElsewhere.has(id) === !drawn) return;
    if (drawn) this.formsShownElsewhere.delete(id);
    else this.formsShownElsewhere.add(id);
    this.refreshPages(
      tabId,
      this.pageSizes(tabId).map((_, i) => i)
    );
  }

  /** PDFium's drawing of a part of a page with its fields (the fields the
   *  form layer can't show itself: signatures, buttons) */
  async drawFields(
    tabId: string,
    pageIndex: number,
    rect: PageWidget['rect'],
    scale: number
  ): Promise<Blob | null> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      return await this.cap('render')
        .forDocument(id)
        .renderPageRect({
          pageIndex,
          rect,
          options: {
            scaleFactor: scale,
            dpr: window.devicePixelRatio || 1,
            withForms: true,
          },
        })
        .toPromise();
    } catch {
      return null;
    }
  }

  /** Organize pages (tools/custom/organize-pdf-grid.ts): a page drawn as an
   *  image, at `scale` of its size in points, turned as it's shown, with its
   *  comments and fields. Null if it couldn't be drawn. */
  async pageImage(
    tabId: string,
    pageIndex: number,
    scale: number,
    imageType: 'image/png' | 'image/webp' = 'image/webp'
  ): Promise<Blob | null> {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      const doc = this.cap('document-manager').getDocument(id);
      const page = doc?.pages?.[pageIndex];
      if (!page) return null;
      return await this.cap('render')
        .forDocument(id)
        .renderPage({
          pageIndex,
          options: {
            scaleFactor: scale,
            dpr: 1,
            rotation: page.rotation ?? 0,
            withAnnotations: true,
            withForms: true,
            imageType,
          },
        })
        .toPromise();
    } catch {
      return null;
    }
  }

  /** Organize pages: each page's rotation as shown, in quarter turns (0-3) */
  pageRotations(tabId: string): number[] {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return [];
    const doc = this.cap('document-manager').getDocument(id);
    return (doc?.pages ?? []).map((p: any) => Number(p.rotation) || 0);
  }

  /** Draws the pages again (after the document changed underneath) */
  refreshPages(tabId: string, pageIndexes: number[]) {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry || !pageIndexes.length) return;
    this.reserve?.reset();
    (this.registry as any).store.dispatch({
      type: 'REFRESH_PAGES',
      payload: { documentId: id, pageIndexes: [...new Set(pageIndexes)] },
    });
  }

  /** Where each page sits (PDF points, before zooming) and the zoom: the
   *  form layer lines its fields up with the pages by these */
  pageLayout(tabId: string): {
    scale: number;
    pages: Map<number, { x: number; y: number }>;
  } | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      const layout = this.cap('scroll').forDocument(id).getLayout();
      const pages = new Map<number, { x: number; y: number }>();
      for (const item of layout.virtualItems ?? [])
        for (const p of item.pageLayouts ?? [])
          pages.set(p.pageIndex, { x: item.x + p.x, y: item.y + p.y });
      const scale =
        this.cap('document-manager').getDocumentState?.(id)?.scale ??
        this.zoom(tabId) ??
        1;
      return { scale, pages };
    } catch {
      return null;
    }
  }

  /** Is this tab's document the one the viewer shows now */
  isShowing(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    return this.cap('document-manager').getActiveDocumentId() === id;
  }

  /** Each page's size (PDF points, unrotated) */
  pageSizes(tabId: string): { width: number; height: number }[] {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return [];
    const doc = this.cap('document-manager').getDocument(id);
    return (doc?.pages ?? []).map((p: any) => p.size);
  }

  /** May its form be filled in (an encrypted document can forbid it) */
  canFillForms(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    const doc = this.cap('document-manager').getDocument(id);
    if (!doc) return false;
    // Bit 9 ("fill in forms") of the permissions; bit 6 (modify annotations)
    // also allows it. Unencrypted documents allow everything.
    return allows(doc, PERMISSION.fillForms | PERMISSION.modifyAnnotations);
  }

  /** May markups be added to it (an encrypted document can forbid it:
   *  bit 6 of its permissions, modify annotations) */
  canAnnotate(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    const doc = this.cap('document-manager').getDocument(id);
    if (!doc) return false;
    return allows(doc, PERMISSION.modifyAnnotations);
  }

  /** The viewer's shadow root (its pages live in it) */
  shadow(): ShadowRoot | null {
    return (this.container as any)?.shadowRoot ?? null;
  }

  /**
   * Resolves once the document being opened in the tab (a new version of
   * it too: replace) shows at its view, the zoom it was given or the
   * preferred one; at once if none is on its way. On the way it opens at
   * the viewer's own zoom first, so whatever follows the zoom sees a zoom
   * change or two that are only that (a tool that put a new version in
   * waits for this before following the zoom again: issue #95).
   */
  viewShown(tabId: string, timeoutMs = 3000): Promise<void> {
    if (!this.viewPending(tabId)) return Promise.resolve();
    return new Promise((resolve) => {
      const waits = this.viewWaits.get(tabId) ?? new Set<() => void>();
      this.viewWaits.set(tabId, waits);
      const done = () => {
        clearTimeout(timer);
        waits.delete(done);
        resolve();
      };
      // (a document that never lays out, closed or failed: not for ever)
      const timer = setTimeout(done, timeoutMs);
      waits.add(done);
    });
  }

  /** A document (or a new version of one: Undo, Redo, an edit) is on its
   *  way into the tab, not yet shown at its view: zoom changes meanwhile
   *  are its opening's (see viewShown) */
  viewPending(tabId: string): boolean {
    return (
      this.opening.has(tabId) ||
      this.startViews.has(tabId) ||
      this.pendingView.has(tabId)
    );
  }

  private viewIsShown(tabId: string) {
    if (this.opening.has(tabId) || this.pendingView.has(tabId)) return;
    const waits = this.viewWaits.get(tabId);
    if (!waits) return;
    this.viewWaits.delete(tabId);
    // (the zoom it was given is applied by now: requestZoom lays out in the
    // same turn; a frame later, so is anything that answers it)
    requestAnimationFrame(() => waits.forEach((fn) => fn()));
  }

  /** Fires when the pages move: scrolling, zooming, rotating, relayout */
  onPagesMoved(fn: (tabId: string) => void): Unsub {
    const subs: Array<() => void> = [];
    const on = (e: { documentId?: string }) => {
      const tabId = e?.documentId && this.tabFor(e.documentId);
      if (tabId) fn(tabId);
    };
    const scroll = this.cap('scroll');
    subs.push(scroll.onLayoutChange?.(on) ?? (() => {}));
    subs.push(scroll.onScroll?.(on) ?? (() => {}));
    subs.push(this.cap('zoom').onZoomChange?.(on) ?? (() => {}));
    return () => subs.forEach((u) => typeof u === 'function' && u());
  }

  /** Page count and size of the first page (PDF points) */
  docInfo(
    tabId: string
  ): { pages: number; width: number; height: number } | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const doc = this.cap('document-manager').getDocument(id);
    if (!doc) return null;
    const size = doc.pages?.[0]?.size ?? { width: 0, height: 0 };
    return { pages: doc.pageCount, width: size.width, height: size.height };
  }

  /** Fires when the active annotation tool changes (null = select) */
  onActiveTool(fn: (tabId: string, toolId: string | null) => void): Unsub {
    this.toolListeners.add(fn);
    return () => this.toolListeners.delete(fn);
  }

  /** Resolves once the document is shown (or its tab was closed meanwhile);
   *  rejects if the file can't be opened. */
  async open(
    tabId: string,
    buffer: ArrayBuffer,
    view?: DocView,
    /** Shown at once (a new version of a tab in the background stays
     *  there: its pages changed while another tab was picked) */
    show = true
  ): Promise<void> {
    await this.init();
    if (!this.displays.has(tabId))
      this.displays.set(tabId, this.startDisplay(buffer, view));
    if (view) this.startViews.set(tabId, view);
    const docId = `pw-${++this.seq}`;
    await new Promise<void>((resolve, reject) => {
      this.opening.set(tabId, { docId, resolve, reject });
      this.cap('document-manager')
        .openDocumentBuffer({
          buffer,
          name: tabId,
          documentId: docId,
          autoActivate: show,
        })
        // Refused before loading starts (e.g. too many documents open)
        .wait(
          () => {},
          (e: { reason?: { message?: string } }) =>
            this.settle(tabId, new Error(e.reason?.message ?? 'Open failed'))
        );
    });
  }

  /** The password a protected document was opened with (kept in memory
   *  only: the form layer opens its own copy of the document with it) */
  private passwords = new Map<string, string>();

  password(tabId: string): string | undefined {
    return this.passwords.get(tabId);
  }

  /** A password the document will open with (Protect PDF just set it):
   *  tried before asking */
  knowPassword(tabId: string, password: string): void {
    this.passwords.set(tabId, password);
  }

  private async askPassword(tabId: string, docId: string, wrong: boolean) {
    const o = this.opening.get(tabId);
    if (!o || o.prompting) return;
    o.prompting = true;
    // The password it opened with before (an undo or redo of Protect PDF,
    // or the one Protect PDF just set): tried once before asking
    const known = wrong ? undefined : this.passwords.get(tabId);
    const password = known ?? (await this.passwordPrompt!(tabId, wrong));
    o.prompting = false;
    if (this.opening.get(tabId) !== o) return;
    if (password === null || this.cancelled.has(tabId)) {
      this.discard(docId);
      this.settle(tabId, new OpenCancelled());
      return;
    }
    this.passwords.set(tabId, password);
    type LoadFailure = { reason?: { code?: number; message?: string } };
    const failed = (e: LoadFailure) => {
      if (this.opening.get(tabId) !== o) return;
      // Wrong password: ask again
      if (e.reason?.code === PASSWORD_REQUIRED) {
        void this.askPassword(tabId, docId, true);
        return;
      }
      this.discard(docId);
      this.settle(
        tabId,
        new Error(e.reason?.message ?? 'Failed to load document')
      );
    };
    // The retry is accepted at once; its load task says whether it worked
    this.cap('document-manager')
      .retryDocument(docId, { password })
      .wait(
        (r: { task?: { wait(ok: () => void, fail: typeof failed): void } }) =>
          r.task?.wait(() => {}, failed),
        failed
      );
  }

  private settle(tabId: string, err?: Error) {
    const o = this.opening.get(tabId);
    if (!o) return;
    this.opening.delete(tabId);
    // A closed tab doesn't care whether its document failed
    if (this.cancelled.delete(tabId) || !err) o.resolve();
    else o.reject(err);
  }

  /** Close a document no tab shows, handing the viewer back to the current tab */
  private discard(docId: string) {
    // Not from inside the document manager's own event
    setTimeout(() =>
      this.cap('document-manager')
        .closeDocument(docId)
        .wait(
          () => {
            if (this.current) void this.activate(this.current);
          },
          () => {}
        )
    );
  }

  async activate(tabId: string) {
    this.current = tabId;
    await this.init();
    const id = this.docIds.get(tabId);
    if (id) this.cap('document-manager').setActiveDocument(id);
    this.layoutMoved();
  }

  /** Swaps a tab's document for a new version of it (after its pages
   *  changed), at `view`. The new one opens before the old one closes, so
   *  no other document shows in between. */
  async replace(tabId: string, buffer: ArrayBuffer, view?: DocView) {
    const old = this.docIds.get(tabId);
    await this.open(tabId, buffer, view, tabId === this.current);
    // (unless the tab was closed meanwhile: close() closed it then)
    const now = this.docIds.get(tabId);
    if (old && now && old !== now) {
      this.cap('document-manager').closeDocument(old);
      this.formsShownElsewhere.delete(old);
      this.laidOut.delete(old);
      this.swapListeners.forEach((fn) => fn(tabId, false));
    }
  }

  close(tabId: string) {
    if (this.opening.has(tabId)) {
      // Still loading: close it once it has opened (see onDocumentOpened),
      // and the version it replaces now
      this.cancelled.add(tabId);
      this.startViews.delete(tabId);
      const old = this.docIds.get(tabId);
      if (old && this.registry) this.cap('document-manager').closeDocument(old);
      if (old) this.formsShownElsewhere.delete(old);
      if (old) this.laidOut.delete(old);
      this.pendingPage.delete(tabId);
      this.docIds.delete(tabId);
      this.passwords.delete(tabId);
      this.displays.delete(tabId);
      this.autoLevels.delete(tabId);
      this.swapListeners.forEach((fn) => fn(tabId, true));
      return;
    }
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return;
    this.cap('document-manager').closeDocument(id);
    this.formsShownElsewhere.delete(id);
    this.laidOut.delete(id);
    this.pendingPage.delete(tabId);
    this.docIds.delete(tabId);
    this.passwords.delete(tabId);
    this.displays.delete(tabId);
    this.autoLevels.delete(tabId);
    this.swapListeners.forEach((fn) => fn(tabId, true));
  }

  command(tabId: string, commandId: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    if (commandId === 'zoom:in') this.reserve?.zoomingIn();
    if (commandId === 'measurement:calibrate')
      this.noteCalibrateLine(tabId, id);
    this.cap('commands').execute(commandId, id);
  }

  /** The line of the distance measurement selected as Calibrate started,
   *  by document: its box offers it ("Use selected line") */
  private calibrateLines = new Map<
    string,
    { page: number; start: Pos; end: Pos }
  >();

  /**
   * Calibrate starting with a distance measurement selected: its line is
   * kept, and Calibrate's box offers it (the patch "calibrate with a
   * line"), so the length it measures needn't be clicked again. Picked,
   * Calibrate goes straight to how long it really is, the measurement let
   * go (its menu off the page meanwhile).
   */
  private noteCalibrateLine(tabId: string, docId: string) {
    const g = globalThis as {
      __pwCalibrateWith?: (d: string, page: number, a: Pos, b: Pos) => void;
      __pwCalibrateLine?: (d: string) => boolean;
      __pwCalibrateUseLine?: (d: string) => void;
    };
    if (!g.__pwCalibrateLine) {
      g.__pwCalibrateLine = (d) => this.calibrateLines.has(d);
      g.__pwCalibrateUseLine = (d) => {
        const l = this.calibrateLines.get(d);
        if (!l || !g.__pwCalibrateWith) return;
        this.calibrateLines.delete(d);
        try {
          this.cap('annotation').forDocument(d)?.deselectAnnotation?.();
        } catch {
          /* (still selected: Calibrate goes on all the same) */
        }
        g.__pwCalibrateWith(d, l.page, l.start, l.end);
      };
    }
    this.calibrateLines.delete(docId);
    if (measureBridge()?.calibration.get(docId).phase !== 'idle') return;
    const a = this.selectedAnnot(tabId) as
      | (Annot & { linePoints?: { start: Pos; end: Pos } })
      | null;
    const line = a?.intent === 'LineDimension' ? a.linePoints : undefined;
    if (a && line)
      this.calibrateLines.set(docId, {
        page: a.pageIndex,
        start: line.start,
        end: line.end,
      });
  }

  /** Toggle one of the viewer's sidebars, e.g. thumbnails or comments */
  toggleSidebar(tabId: string, sidebarId: string, tab?: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    const d = this.cap('ui').forDocument(id);
    const sidebar = d.getSchema().sidebars?.[sidebarId];
    if (!sidebar) return;
    const { placement, slot } = sidebar.position;
    if (tab && d.getActiveSidebar(placement, slot) === sidebarId) {
      if (d.getSidebarTab?.(sidebarId) !== tab) {
        d.setSidebarTab(sidebarId, tab);
        this.showSidebarTab(sidebar, tab);
        // (a new tab isn't a new panel to the viewer: the rail is told)
        this.sidebarListeners.forEach((fn) => fn(tabId));
        return;
      }
    }
    d.toggleSidebar(placement, slot, sidebarId, tab);
    if (tab) this.showSidebarTab(sidebar, tab);
  }

  /**
   * The panel's own tab strip keeps its own choice and starts on its first
   * tab, whatever the viewer was told (Bookmarks opened on the
   * thumbnails). The strip is hidden (viewer-panels-skin: the rail has a
   * button for each), so the tab asked for is picked in it here.
   */
  private showSidebarTab(
    sidebar: { content?: { tabs?: { id: string }[] } },
    tab: string
  ) {
    const index = sidebar.content?.tabs?.findIndex((t) => t.id === tab) ?? -1;
    if (index < 0) return;
    let tries = 0;
    const pick = () => {
      const strip = this.shadow()?.querySelector('[role="tablist"]');
      const button =
        strip?.querySelectorAll<HTMLElement>('[role="tab"]')[index];
      if (!button) {
        if (++tries < 30) requestAnimationFrame(pick);
        return;
      }
      if (!button.classList.contains('bg-accent')) button.click();
    };
    requestAnimationFrame(pick);
  }

  /** The open right-hand panel: its id and, for thumbnails/bookmarks, tab */
  activePanel(tabId: string): { id: string; tab?: string } | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    const d = this.cap('ui').forDocument(id);
    const panel = d.getActiveSidebar('right', 'main');
    if (!panel) return null;
    return { id: panel, tab: d.getSidebarTab?.(panel) ?? undefined };
  }

  /** How far the open right-hand panel reaches in from the viewer's right
   *  edge, in CSS pixels (0: none open) */
  panelInset(): number {
    const root = this.shadow();
    const host = root?.host as HTMLElement | undefined;
    if (!root || !host) return 0;
    const edge = host.getBoundingClientRect().right;
    let inset = 0;
    root
      .querySelectorAll<HTMLElement>('.border-l.flex.flex-col')
      .forEach((p) => {
        const r = p.getBoundingClientRect();
        if (r.width > 40 && r.height > 100 && r.right >= edge - 2)
          inset = Math.max(inset, edge - r.left);
      });
    return Math.round(inset);
  }

  /* Comments (comment-box.ts) -------------------------------------------- */

  /** An annotation by its id */
  annotation(tabId: string, id: string): Annot | null {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return null;
    try {
      return (
        this.cap('annotation').forDocument(docId)?.getAnnotationById?.(id)
          ?.object ?? null
      );
    } catch {
      return null;
    }
  }

  /** A page's annotations, top one last */
  pageAnnotations(tabId: string, pageIndex: number): Annot[] {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return [];
    try {
      const st = this.cap('annotation').forDocument(docId)?.getState?.();
      return (st?.pages?.[pageIndex] ?? [])
        .map((uid: string) => st.byUid[uid]?.object)
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  /** An annotation the Comments panel lists (not a reply, a group's
   *  member, or a link's highlight) */
  isCommentable(a: Annot | null | undefined): a is Annot {
    if (!a || !COMMENTED.has(a.type)) return false;
    if (a.inReplyToId) return false;
    // (the viewer's links over text are see-through highlights)
    return !(a.type === 9 && a.opacity === 0);
  }

  /** The replies to an annotation, oldest first */
  replies(tabId: string, id: string): Annot[] {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return [];
    try {
      const st = this.cap('annotation').forDocument(docId)?.getState?.();
      const out: Annot[] = [];
      for (const uid of Object.keys(st?.byUid ?? {})) {
        const o = st.byUid[uid]?.object;
        if (o?.type === 1 && o.inReplyToId === id && o.replyType !== 2)
          out.push(o);
      }
      const t = (a: Annot) => new Date(a.created ?? a.modified ?? 0).getTime();
      return out.sort((a, b) => t(a) - t(b));
    } catch {
      return [];
    }
  }

  /** The text a markup marks (what was selected when it was made, else
   *  the characters under it) */
  markedText(tabId: string, a: Annot): Promise<string | null> {
    const docId = this.docIds.get(tabId);
    return docId ? this.markupText(docId, a) : Promise.resolve(null);
  }

  /** Who's commenting: the Comments panel's "Commenting as" */
  commentAuthor(): string {
    try {
      return this.cap('annotation').getAnnotationAuthor?.() || 'Guest';
    } catch {
      return 'Guest';
    }
  }

  /** The annotation selected in the tab (one), if any */
  selectedAnnot(tabId: string): Annot | null {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return null;
    try {
      return (
        this.cap('annotation').forDocument(docId)?.getSelectedAnnotation?.()
          ?.object ?? null
      );
    } catch {
      return null;
    }
  }

  selectAnnot(tabId: string, a: Annot) {
    const docId = this.docIds.get(tabId);
    if (docId)
      this.cap('annotation')
        .forDocument(docId)
        ?.selectAnnotation?.(a.pageIndex, a.id);
  }

  /** A comment's text, or a reply's, changed */
  setComment(tabId: string, a: Annot, text: string) {
    const docId = this.docIds.get(tabId);
    if (!docId) return;
    this.cap('annotation')
      .forDocument(docId)
      ?.updateAnnotation?.(a.pageIndex, a.id, {
        contents: text,
        modified: new Date(),
      });
  }

  /** Changes an annotation's properties (one Undo step) */
  updateAnnot(tabId: string, a: Annot, patch: Record<string, unknown>) {
    const docId = this.docIds.get(tabId);
    if (!docId) return;
    this.cap('annotation')
      .forDocument(docId)
      ?.updateAnnotation?.(a.pageIndex, a.id, {
        ...patch,
        modified: new Date(),
      });
  }

  /** A reply to an annotation, as the Comments panel adds them (a note
   *  in reply to it, not drawn on the page) */
  addReply(tabId: string, to: Annot, text: string) {
    const docId = this.docIds.get(tabId);
    if (!docId) return;
    const now = new Date();
    this.cap('annotation')
      .forDocument(docId)
      ?.createAnnotation?.(to.pageIndex, {
        id: crypto.randomUUID(),
        type: 1, // TEXT
        rect: {
          origin: { x: to.rect.origin.x, y: to.rect.origin.y },
          size: { width: 24, height: 24 },
        },
        pageIndex: to.pageIndex,
        created: now,
        modified: now,
        author: this.commentAuthor(),
        contents: text,
        inReplyToId: to.id,
        flags: ['noRotate', 'noZoom', 'print'],
        icon: 0, // Comment
      });
  }

  /** Deletes an annotation (a comment's replies go with it) */
  removeAnnot(tabId: string, a: Annot) {
    const docId = this.docIds.get(tabId);
    if (!docId) return;
    const d = this.cap('annotation').forDocument(docId);
    if (!a.inReplyToId)
      for (const r of this.replies(tabId, a.id))
        d?.deleteAnnotation?.(r.pageIndex, r.id);
    d?.deleteAnnotation?.(a.pageIndex, a.id);
  }

  /* Copy, Paste and Duplicate (#96) -------------------------------------- */

  /** The annotations selected that Copy takes (see COPYABLE; not replies or
   *  a group's members) */
  private copyable(docId: string): any[] {
    try {
      const d = this.cap('annotation').forDocument(docId);
      const sel: any[] = d?.getSelectedAnnotations?.() ?? [];
      return sel
        .map((t) => t?.object)
        .filter((a) => a && COPYABLE.has(a.type) && !a.inReplyToId);
    } catch {
      return [];
    }
  }

  /** Is something selected that Copy and Duplicate take */
  canCopyAnnots(tabId: string): boolean {
    const docId = this.docIds.get(tabId);
    return !!docId && !!this.registry && this.copyable(docId).length > 0;
  }

  /** How many annotations are selected (of any kind) */
  selectedCount(tabId: string): number {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return 0;
    try {
      return (
        this.cap('annotation').forDocument(docId)?.getSelectedAnnotations?.()
          ?.length ?? 0
      );
    } catch {
      return 0;
    }
  }

  /** A stamp's picture as it shows (its own appearance: it's made again
   *  from this), sharp at up to 4 pixels a point */
  private async stampPicture(docId: string, a: any): Promise<string | null> {
    const { width, height } = a.rect.size;
    const scaleFactor = Math.max(
      1,
      Math.min(4, 2048 / Math.max(1, width, height))
    );
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        this.cap('annotation')
          .forDocument(docId)
          .renderAnnotation({
            pageIndex: a.pageIndex,
            annotation: a,
            options: { scaleFactor, dpr: 1 },
          })
          .wait(
            (b: Blob) => resolve(b ?? null),
            () => resolve(null)
          );
      } catch {
        resolve(null);
      }
    });
    return blob ? blobUrl(blob) : null;
  }

  /** The selected annotations Copy takes, ready for the clipboard; null if
   *  there are none */
  async copyAnnots(tabId: string): Promise<AnnotClip | null> {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return null;
    const list = this.copyable(docId);
    const items: AnnotClip['items'] = [];
    for (const a of list) {
      // (made new: its own id, page, author and dates; the appearance is
      // made again from what it is)
      const {
        id,
        pageIndex,
        author,
        created,
        modified,
        inReplyToId,
        replyType,
        appearanceModes,
        ...rest
      } = a;
      void [id, pageIndex, author, created, modified, inReplyToId, replyType];
      void appearanceModes;
      const item: AnnotClip['items'][number] = {
        a: JSON.parse(JSON.stringify(rest)),
      };
      if (a.type === STAMP) {
        const image = await this.stampPicture(docId, a);
        if (!image) continue;
        item.image = image;
      }
      items.push(item);
    }
    if (!items.length) return null;
    return {
      key: crypto.randomUUID(),
      tab: tabId,
      page: list[0].pageIndex,
      items,
    };
  }

  /**
   * Puts copied annotations on a page of the tab (the page shown if none
   * is given), `step` points right of and below where they were (kept on
   * the page), as one Undo step, and selects them. How many were placed.
   */
  async pasteAnnots(
    tabId: string,
    clip: AnnotClip,
    step: number,
    pageIndex = (this.pageInfo(tabId)?.current ?? 1) - 1
  ): Promise<number> {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry || !clip.items.length) return 0;
    const size = this.pageSizes(tabId)[pageIndex];
    if (!size) return 0;
    const cap = this.cap('annotation');
    const d = cap.forDocument(docId);
    // All of it moves alike, and stays on the page
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const { a } of clip.items) {
      x0 = Math.min(x0, a.rect.origin.x);
      y0 = Math.min(y0, a.rect.origin.y);
      x1 = Math.max(x1, a.rect.origin.x + a.rect.size.width);
      y1 = Math.max(y1, a.rect.origin.y + a.rect.size.height);
    }
    const keep = (v: number, lo: number, hi: number) =>
      hi < lo ? lo : Math.min(Math.max(v, lo), hi);
    const dx = keep(step, -x0, size.width - x1);
    const dy = keep(step, -y0, size.height - y1);
    const author = this.commentAuthor();
    const history = this.cap('history')?.forDocument?.(docId);
    history?.beginTransaction?.();
    const placed: string[] = [];
    try {
      for (const { a, image } of clip.items) {
        const rect = {
          origin: { x: a.rect.origin.x + dx, y: a.rect.origin.y + dy },
          size: { ...a.rect.size },
        };
        const now = new Date();
        if (a.type === STAMP) {
          const pixels = image ? await urlPixels(image) : null;
          if (!pixels) continue;
          // (the picture is it as it showed, turned or not)
          const { rect: was, rotation, unrotatedRect, ...props } = a;
          void [was, rotation, unrotatedRect];
          const id = await this.placeStamp(
            docId,
            pageIndex,
            pixels,
            {
              x: rect.origin.x,
              y: rect.origin.y,
              width: rect.size.width,
              height: rect.size.height,
            },
            { ...props, author, modified: now }
          );
          if (id) placed.push(id);
          continue;
        }
        // Its points move with it, as the viewer moves it
        let moved: Record<string, any> = { ...a, rect };
        try {
          moved = {
            ...a,
            ...cap.transformAnnotation(
              { ...a, pageIndex },
              { type: 'move', changes: { rect } }
            ),
          };
        } catch {
          /* only its rect */
        }
        if (a.unrotatedRect && moved.unrotatedRect === a.unrotatedRect)
          moved.unrotatedRect = {
            origin: {
              x: a.unrotatedRect.origin.x + dx,
              y: a.unrotatedRect.origin.y + dy,
            },
            size: { ...a.unrotatedRect.size },
          };
        const id = crypto.randomUUID();
        d.createAnnotation(pageIndex, {
          ...moved,
          id,
          pageIndex,
          author,
          created: now,
          modified: now,
        });
        placed.push(id);
      }
    } finally {
      history?.endTransaction?.();
    }
    if (placed.length && this.docIds.get(tabId) === docId) {
      d.selectAnnotation?.(pageIndex, placed[0]);
      for (const id of placed.slice(1)) d.addToSelection?.(pageIndex, id);
    }
    return placed.length;
  }

  /** Ctrl+D or Duplicate on the selection (the app's onDuplicate) */
  onDuplicate?: (tabId: string) => void;

  /** Duplicate in the menu over a selected shape, note, stamp or drawing */
  private addDuplicate() {
    const commands = this.cap('commands');
    const ui = this.cap('ui');
    if (!commands?.registerCommand || !ui?.mergeSchema) return;
    // (Lucide's copy-plus, as the app's own icons)
    (this.container as any)?.registerIcon?.('paperwing-duplicate', {
      paths: [
        {
          d: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z',
          stroke: 'primary',
          fill: 'none',
        },
        {
          d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
          stroke: 'primary',
          fill: 'none',
        },
        { d: 'M15 12v6', stroke: 'primary', fill: 'none' },
        { d: 'M12 15h6', stroke: 'primary', fill: 'none' },
      ],
    });
    commands.registerCommand({
      id: 'paperwing:duplicate-annotation',
      label: 'Duplicate',
      icon: 'paperwing-duplicate',
      categories: ['annotation', 'annotation-duplicate'],
      visible: ({ documentId }: { documentId: string }) =>
        this.copyable(documentId).length > 0,
      action: ({ documentId }: { documentId: string }) => {
        const tabId = this.tabFor(documentId);
        if (tabId) this.onDuplicate?.(tabId);
      },
    });
    const schema = ui.getSchema();
    const menu = schema?.selectionMenus?.annotation;
    if (!menu) return;
    const items = [...menu.items];
    // (before Delete, at the end)
    const del = items.findIndex((it: any) =>
      /delete/i.test(`${it.id} ${it.commandId ?? ''}`)
    );
    items.splice(del < 0 ? items.length : del, 0, {
      type: 'command-button',
      id: 'duplicate-annotation',
      commandId: 'paperwing:duplicate-annotation',
      variant: 'icon',
      categories: ['annotation', 'annotation-duplicate'],
    });
    ui.mergeSchema({
      selectionMenus: {
        ...schema.selectionMenus,
        annotation: { ...menu, items },
      },
    });
  }

  /**
   * "Add comment" on selected text: a highlight on exactly that text (one
   * a page), selected. Its comment is written next.
   */
  async commentSelection(tabId: string): Promise<Annot | null> {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return null;
    const sel = this.cap('selection').forDocument(docId);
    const annotations = this.cap('annotation');
    const d = annotations.forDocument(docId);
    const parts: {
      pageIndex: number;
      rect: Annot['rect'];
      segmentRects: Annot['rect'][];
    }[] = sel?.getFormattedSelection?.() ?? [];
    if (!parts.length || !d) return null;
    const lines = await new Promise<string[]>((resolve) => {
      try {
        sel.getSelectedText().wait(
          (l: string[]) => resolve(l ?? []),
          () => resolve([])
        );
      } catch {
        resolve([]);
      }
    });
    const text = lines.join('\n').trim();
    const author = this.commentAuthor();
    let first: string | null = null;
    let firstPage = 0;
    for (const p of parts) {
      const id = crypto.randomUUID();
      const now = new Date();
      d.createAnnotation(p.pageIndex, {
        id,
        created: now,
        modified: now,
        author,
        flags: ['print'],
        type: 9, // HIGHLIGHT
        blendMode: 1, // Multiply
        // (commented text is marked in the comment colour, not
        // the highlighter's yellow)
        strokeColor: COMMENT_COLOR,
        color: COMMENT_COLOR,
        opacity: 1,
        pageIndex: p.pageIndex,
        rect: p.rect,
        segmentRects: p.segmentRects,
        ...(text && { custom: { text } }),
      });
      if (!first) {
        first = id;
        firstPage = p.pageIndex;
      }
    }
    sel.clear?.();
    if (!first) return null;
    d.selectAnnotation?.(firstPage, first);
    return this.annotation(tabId, first);
  }

  /** Is the Comments panel open in the tab */
  commentPanelOpen(tabId: string): boolean {
    return this.activePanel(tabId)?.id === 'comment-panel';
  }

  /** The Comments panel, open on an annotation's card (its field focused) */
  openCommentCard(tabId: string, a: Annot) {
    this.selectAnnot(tabId, a);
    this.openNoteComment(tabId);
  }

  /** Fires when a tab's annotations change (made, changed, deleted,
   *  selected) */
  onAnnotations(fn: (tabId: string) => void): Unsub {
    let off: (() => void) | undefined;
    const hook = () => {
      const cap = this.registry && this.cap('annotation');
      if (!cap?.onStateChange) return false;
      off = cap.onStateChange((e: any) => {
        const tabId = this.tabFor(e?.documentId ?? '') ?? this.current;
        if (tabId) fn(tabId);
      });
      return true;
    };
    if (!hook()) {
      const t = setInterval(() => hook() && clearInterval(t), 300);
      return () => {
        clearInterval(t);
        off?.();
      };
    }
    return () => off?.();
  }

  /** Notes given Paperwing's picture, as `docId:id` */
  private notesRedrawn = new Set<string>();

  /**
   * Notes already in a file carry the picture their app drew (an older
   * Paperwing's: the engine's square with three lines), which thumbnails,
   * Organize pages and printing show. Each is given Paperwing's bubble once
   * (the engine draws it whenever a note is made or changed: the "note
   * picture in the file" patch), quietly: no undo step, the document isn't
   * marked changed; a save keeps it
   */
  private redrawNotes(tabId: string) {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return;
    // (once all its markups are read: a long document's are read a few
    // pages at a time, after its pages are drawn)
    if (!this.markupsRead.has(docId)) return;
    try {
      const state = this.cap('annotation').forDocument(docId)?.getState?.();
      if (!state?.byUid) return;
      for (const t of Object.values<any>(state.byUid)) {
        const a = t?.object;
        if (!a || a.type !== 1) continue;
        const key = `${docId}:${a.id}`;
        if (this.notesRedrawn.has(key)) continue;
        // (one being made or changed: the engine draws it as it's saved)
        if (t.commitState && t.commitState !== 'synced') continue;
        this.notesRedrawn.add(key);
        this.notesToRedraw.push({ docId, id: a.id });
      }
    } catch {
      /* (the picture stays as the file has it) */
    }
    this.redrawNextNote();
  }

  /** Documents whose markups have all been read */
  private markupsRead = new Set<string>();
  /** Notes waiting for Paperwing's picture. They're drawn one at a time:
   *  thousands of engine tasks at once (a document full of notes) kept
   *  pages waiting to be drawn while the engine sorted them */
  private notesToRedraw: { docId: string; id: string }[] = [];
  private redrawingNote = false;

  private redrawNextNote() {
    while (!this.redrawingNote && this.notesToRedraw.length) {
      const { docId, id } = this.notesToRedraw.shift()!;
      try {
        // (as it is now: deleted or being changed meanwhile, it's left)
        const t = this.cap('annotation').forDocument(docId)?.getState?.()
          ?.byUid?.[id];
        const a = t?.object;
        if (!a || (t.commitState && t.commitState !== 'synced')) continue;
        const doc = this.cap('document-manager')?.getDocument?.(docId);
        const engine = (this.registry as any)?.getEngine?.();
        const page = doc?.pages?.find((p: any) => p.index === a.pageIndex);
        if (!page || !engine?.updatePageAnnotation) continue;
        const task = engine.updatePageAnnotation(doc, page, a);
        if (!task?.wait) continue;
        this.redrawingNote = true;
        const next = () => {
          this.redrawingNote = false;
          this.redrawNextNote();
        };
        task.wait(next, next);
      } catch {
        this.redrawingNote = false;
      }
    }
  }

  /** The annotation tool in use in the tab, if any */
  annotTool(tabId: string): string | null {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return null;
    try {
      return (
        this.cap('annotation').forDocument(docId)?.getActiveTool?.()?.id ?? null
      );
    } catch {
      return null;
    }
  }

  /** Close the right-hand panel */
  closePanel(tabId: string) {
    const id = this.docIds.get(tabId);
    if (id) this.cap('ui').forDocument(id).closeSidebarSlot('right', 'main');
  }

  onPanel(fn: (tabId: string) => void): Unsub {
    this.sidebarListeners.add(fn);
    return () => this.sidebarListeners.delete(fn);
  }

  /* Page display (page-display.ts) --------------------------------- */

  /** How a document opens: as it was left, or as the Page layout
   *  preference says (Automatic: as the document asks, if it does) */
  private startDisplay(buffer: ArrayBuffer, view?: DocView): PageDisplay {
    if (view && isLayout(view.layout))
      return { layout: view.layout, cover: !!view.cover };
    const pref = getPrefs().pageLayout;
    if (isLayout(pref)) return { layout: pref, cover: false };
    try {
      return documentLayout(buffer) ?? { ...DEFAULT_DISPLAY };
    } catch {
      return { ...DEFAULT_DISPLAY };
    }
  }

  pageDisplay(tabId: string): PageDisplay {
    return this.displays.get(tabId) ?? { ...DEFAULT_DISPLAY };
  }

  setPageDisplay(tabId: string, d: Partial<PageDisplay>) {
    const next = { ...this.pageDisplay(tabId), ...d };
    this.displays.set(tabId, next);
    this.applyDisplay(tabId);
    this.displayListeners.forEach((fn) => fn(tabId));
  }

  /** Fires when a document's page display changes */
  onPageDisplay(fn: (tabId: string) => void): Unsub {
    this.displayListeners.add(fn);
    return () => this.displayListeners.delete(fn);
  }

  /** The viewer's spreads for a document's display, and a page at a time
   *  if it shows one */
  private applyDisplay(tabId: string) {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return;
    const d = this.pageDisplay(tabId);
    try {
      const spread = this.cap('spread').forDocument(id);
      const mode = spreadMode(d);
      if (spread.getSpreadMode() !== mode) {
        // (the page being read stays in view: the spreads move it)
        const page = this.pageInfo(tabId)?.current ?? 1;
        const auto = this.autoLevels.get(tabId);
        const was = this.zoom(tabId);
        spread.setSpreadMode(mode);
        // (still at the Automatic zoom: it fits the new rows)
        if (auto !== undefined && was !== null && Math.abs(was - auto) < 0.005)
          setTimeout(() => {
            if (this.docIds.get(tabId) !== id) return;
            const level = this.automaticZoom(tabId);
            try {
              this.cap('zoom').forDocument(id).requestZoom(level);
            } catch {
              /* closed meanwhile */
            }
          });
        if (!(this.turner.active && this.turnerDoc === id) && page > 1)
          setTimeout(() => {
            try {
              this.cap('scroll')
                .forDocument(id)
                .scrollToPage({ pageNumber: page, behavior: 'instant' });
            } catch {
              /* closed meanwhile */
            }
          });
      }
    } catch {
      /* not loaded yet: done when its layout is ready */
    }
    this.layoutMoved();
  }

  /** The pages were laid out again, or another document shows: the
   *  turner follows (once a frame) */
  private layoutMoved() {
    if (this.turnerFrame) return;
    this.turnerFrame = requestAnimationFrame(() => {
      this.turnerFrame = 0;
      this.updateTurner();
    });
  }

  /** A wheel or pinch zoom under way: its live preview stretches the pages
   *  with a transform (they can't be measured meanwhile), or the viewer is
   *  still scrolling to match the zoom it has just done ('zoom lands in one
   *  frame', reskin/viewer-patches.ts) */
  private zoomPreviewing(): boolean {
    const area = this.scrollArea();
    if (!area) return false;
    if ((area as { __pwHold?: boolean }).__pwHold) return true;
    for (const el of area.querySelectorAll<HTMLElement>(
      ':scope > *, :scope > * > *'
    ))
      if (/scale\(/.test(el.style.transform)) return true;
    return false;
  }

  private updateTurner() {
    const tabId = this.current;
    const id = tabId && this.docIds.get(tabId);
    let shown: string | null = null;
    try {
      shown = this.cap('document-manager').getActiveDocumentId?.() ?? null;
    } catch {
      /* not started */
    }
    const d = tabId ? this.displays.get(tabId) : undefined;
    if (!tabId || !id || id !== shown || !d || !pageAtATime(d.layout)) {
      this.turner.disable();
      this.turnerDoc = null;
      return;
    }
    // (measured once the zoom's preview is gone)
    if (this.turner.active && this.turnerDoc === id && this.zoomPreviewing()) {
      this.layoutMoved();
      return;
    }
    const rows = this.rowsOf(tabId);
    if (!rows?.length) return;
    const shape = rows
      .map(
        (r) =>
          `${Math.round(r.top)}:${Math.round(r.height)}:${r.pages.join('.')}`
      )
      .join(',');
    if (!this.turner.active || this.turnerDoc !== id) {
      this.turnerDoc = id;
      this.turnerShape = shape;
      this.turner.disable();
      this.turner.enable();
      this.emitPage(tabId);
    } else if (shape !== this.turnerShape) {
      // (zoomed or rotated: the view stays on the page being read, where
      // the zoom put it; spreads changed: back to the page being read)
      const page = this.turner.page() ?? undefined;
      this.turnerShape = shape;
      this.turner.relayout(page);
      this.emitPage(tabId);
    }
  }

  /** The layout's rows (a page, or a spread) in the scroll area's pixels */
  private rowsOf(tabId: string): Row[] | null {
    const id = this.docIds.get(tabId);
    const area = this.scrollArea();
    if (!id || !area || !this.registry) return null;
    try {
      const layout = this.cap('scroll').forDocument(id).getLayout();
      const items: any[] = layout?.virtualItems ?? [];
      if (!items.length) return null;
      const scale =
        this.cap('document-manager').getDocumentState?.(id)?.scale ??
        this.zoom(tabId) ??
        1;
      // Where the layout starts in the scroll area: measured on a page
      // that's drawn
      let offset = 0;
      const el = this.shadow()?.querySelector<HTMLElement>(
        `[data-document-id="${CSS.escape(id)}"][data-page-index]`
      );
      if (el) {
        const index = Number(el.dataset.pageIndex);
        for (const it of items)
          for (const p of it.pageLayouts ?? [])
            if (p.pageIndex === index) {
              const top =
                el.getBoundingClientRect().top -
                area.getBoundingClientRect().top +
                area.scrollTop;
              offset = top - (it.y + p.y) * scale;
            }
      }
      return items.map((it) => ({
        top: it.y * scale + offset,
        height: it.height * scale,
        pages: (it.pageLayouts ?? []).map((p: any) => p.pageIndex as number),
      }));
    } catch {
      return null;
    }
  }

  /** Text is being selected with the pointer in the shown document
   *  (drag-scroll.ts) */
  private dragSelecting(): boolean {
    const id = this.current && this.docIds.get(this.current);
    const plugin = (this.registry as any)?.getPlugin?.('selection');
    return !!(id && plugin?.selecting?.get?.(id));
  }

  /** The viewer's scroll area: where its wheel handler listens */
  scrollArea(): HTMLElement | null {
    return this.shadow()?.querySelector<HTMLElement>('.bg-bg-app') ?? null;
  }

  /** The shown document's zoom, and the zoom plugin's limits (wheel-zoom.ts) */
  /** Draws ahead, while the view stands still, what a zoom will show
   *  (zoom-reserve.ts) */
  private installReserve() {
    const reserve = new ZoomReserve({
      root: () => this.shadow(),
      area: () => this.scrollArea(),
      state: () => {
        const z = this.wheelZoomState();
        const dm = this.cap('document-manager');
        const id = dm.getActiveDocumentId?.();
        const doc = id && dm.getDocument(id);
        if (!z || !doc) return null;
        const turn = Number(dm.getDocumentState?.(id)?.rotation ?? 0);
        return {
          docId: id,
          zoom: z.level,
          preview: z.preview ?? 1,
          pages: (doc.pages ?? []).map((p: any) => ({
            width: p.size.width,
            height: p.size.height,
            turned: (Number(p.rotation ?? 0) + turn) % 4 !== 0,
          })),
        };
      },
      render: (docId, page, rect, scale) =>
        this.cap('render')
          .forDocument(docId)
          .renderPageRect({
            pageIndex: page,
            rect: {
              origin: { x: rect.x, y: rect.y },
              size: { width: rect.w, height: rect.h },
            },
            options: { scaleFactor: scale, dpr: devicePixelRatio || 1 },
          }),
      tiles: () => {
        const id = this.cap('document-manager').getActiveDocumentId?.();
        const pages = id ? this.tilesNow.get(id) : undefined;
        if (!pages) return null;
        let ready = true;
        let scale = Infinity;
        for (const tiles of Object.values(pages))
          for (const t of tiles) {
            if (t.isFallback) continue;
            if (t.status !== 'ready') ready = false;
            scale = Math.min(scale, t.srcScale);
          }
        return scale === Infinity ? null : { ready, scale };
      },
    });
    reserve.install(this.host);
    this.reserve = reserve;
    this.cap('tiling').onTileRendering?.(
      (e: { documentId: string; tiles: Record<number, any[]> }) => {
        this.tilesNow.set(e.documentId, e.tiles);
        reserve.moved();
      }
    );
    this.onPagesMoved(() => reserve.moved());
  }

  private wheelZoomState() {
    try {
      const dm = this.cap('document-manager');
      const id = dm.getActiveDocumentId();
      if (!id) return null;
      const level = this.cap('zoom')
        .forDocument(id)
        .getState()?.currentZoomLevel;
      if (typeof level !== 'number') return null;
      // The live preview of a wheel or pinch zoom: the viewer scales the
      // pages with a CSS transform until it commits the new zoom
      let preview: number | null = null;
      const area = this.scrollArea();
      if (area) {
        preview = 1;
        for (const el of area.querySelectorAll<HTMLElement>(
          ':scope > *, :scope > * > *'
        )) {
          const m = /scale\(([\d.]+)\)/.exec(el.style.transform);
          if (m) preview = Number(m[1]);
        }
      }
      const plugin = (this.registry as any).getPlugin('zoom');
      const min = Number(plugin?.minZoom);
      const max = Number(plugin?.maxZoom);
      return {
        level,
        preview,
        limits: {
          min: min > 0 ? min : 0.2,
          max: max > 0 ? max : 60,
        },
      };
    } catch {
      return null;
    }
  }

  /** Current zoom as a scale (1 = 100%) */
  zoom(tabId: string): number | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      const level = this.cap('zoom')
        .forDocument(id)
        .getState()?.currentZoomLevel;
      return typeof level === 'number' ? level : null;
    } catch {
      return null;
    }
  }

  /** Where the document is scrolled to (for DocView.scroll) */
  scrollPos(tabId: string): { x: number; y: number } | undefined {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return undefined;
    try {
      const m = this.cap('viewport').forDocument(id).getMetrics();
      return { x: m.scrollLeft, y: m.scrollTop };
    } catch {
      return undefined;
    }
  }

  /** Zoom to a scale (1 = 100%) or a mode such as 'fit-page' */
  setZoom(tabId: string, level: number | string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    if (typeof level === 'number' && level > (this.zoom(tabId) ?? Infinity))
      this.reserve?.zoomingIn();
    this.cap('zoom').forDocument(id).requestZoom(level);
  }

  /** A link on a page was clicked */
  onLinkClick(fn: (tabId: string, link: LinkClick) => void): Unsub {
    this.linkListeners.add(fn);
    return () => this.linkListeners.delete(fn);
  }

  private checkLinkSelection() {
    const id = this.cap('document-manager').getActiveDocumentId?.();
    const tabId = id && this.tabFor(id);
    const selected = tabId
      ? this.cap('annotation').forDocument(id)?.getSelectedAnnotation?.()
      : null;
    const link =
      selected?.object?.type === LINK && !selected.object.inReplyToId
        ? selected.object
        : null;
    if (!link || !tabId) {
      this.selectedLink = null;
      return;
    }
    if (this.selectedLink === link.id) return;
    this.selectedLink = link.id;
    const pressed =
      this.pressedLink && Date.now() - this.pressedLink.at < 1500
        ? this.pressedLink.el
        : null;
    this.pressedLink = null;
    const anchor = pressed?.isConnected
      ? pressed.getBoundingClientRect()
      : null;
    this.linkListeners.forEach((fn) =>
      fn(tabId, { target: link.target, anchor })
    );
  }

  /** Clears the annotation selection (a link the app has handled). Not
   *  while the viewer is still selecting it (a link's click is handled as
   *  it's selected): its menu would be left on the page, and a click
   *  elsewhere, with nothing selected, wouldn't take it away. */
  deselect(tabId: string) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    setTimeout(() =>
      this.cap('annotation').forDocument(id)?.deselectAnnotation?.()
    );
  }

  onZoom(fn: (tabId: string) => void): Unsub {
    this.zoomListeners.add(fn);
    return () => this.zoomListeners.delete(fn);
  }

  /** Toggle the annotation styles panel (right sidebar) */
  toggleStyles(tabId: string) {
    this.toggleSidebar(tabId, STYLES_PANEL);
  }

  setTool(tabId: string, toolId: string | null) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    this.cap('annotation').forDocument?.(id)?.setActiveTool?.(toolId) ??
      this.cap('annotation').setActiveTool(toolId);
  }

  /**
   * A Stamp annotation showing `image`, at `rect` (PDF points from the
   * unrotated page's top left), for Add stamps. The engine draws a new
   * stamp's image at its pixel size whatever the annotation's size, so it's
   * made that size, centred on the rect, then resized to the rect in the
   * same undo step: the picture keeps all its pixels (sharp when zoomed).
   * Redo makes it again at the rect's size in one go, so from then on it
   * has the picture at one pixel per point. True once it's in place.
   */
  async addStamp(
    tabId: string,
    pageIndex: number,
    image: ImageData,
    rect: { x: number; y: number; width: number; height: number }
  ): Promise<boolean> {
    const docId = this.docIds.get(tabId);
    if (!docId || !this.registry) return false;
    return !!(await this.placeStamp(docId, pageIndex, image, rect));
  }

  /** addStamp, with other properties of its own (a copy's); its id once
   *  it's in place */
  private async placeStamp(
    docId: string,
    pageIndex: number,
    image: ImageData,
    rect: { x: number; y: number; width: number; height: number },
    props: Record<string, unknown> = {}
  ): Promise<string | null> {
    const annotations = this.cap('annotation');
    const doc = annotations.forDocument(docId);
    const id = crypto.randomUUID();
    const committed = new Promise<boolean>((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer);
        off?.();
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), 5000);
      const off = annotations.onAnnotationEvent((e: any) => {
        if (e?.type === 'create' && e.committed && e.annotation?.id === id)
          done(true);
      });
    });
    // (as the viewer's own Stamp tool makes them: its icon, subject, flags)
    const { imageSrc, imageSize, ...defaults } =
      annotations.getTool?.('stamp')?.defaults ?? {};
    void imageSrc;
    void imageSize;
    const ctx = { imageData: image };
    const redoImage = scaledImage(image, rect.width, rect.height);
    doc.createAnnotation(
      pageIndex,
      {
        flags: ['print'],
        subject: 'Stamp',
        ...defaults,
        ...props,
        type: 13, // PdfAnnotationSubtype.STAMP
        rect: {
          origin: {
            x: rect.x + rect.width / 2 - image.width / 2,
            y: rect.y + rect.height / 2 - image.height / 2,
          },
          size: { width: image.width, height: image.height },
        },
        pageIndex,
        id,
        created: new Date(),
      },
      ctx
    );
    // (in a paste's Undo step, nothing goes into the document until the
    // step is over: this must now)
    doc.commit?.();
    if (!(await committed) || !this.tabFor(docId)) return null;
    // Redo makes it from this (the engine reads it again then, and draws it
    // at its pixel size: it must be the rect's size)
    if (redoImage) ctx.imageData = redoImage;
    doc.updateAnnotation(
      pageIndex,
      id,
      {
        rect: {
          origin: { x: rect.x, y: rect.y },
          size: { width: rect.width, height: rect.height },
        },
      },
      { amendPrevious: true }
    );
    return id;
  }

  /** How the mouse acts on the page: selecting (or an annotation tool),
   *  dragging it around, or zooming into a dragged rectangle */
  mode(tabId: string): ViewMode {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return 'select';
    const m = this.cap('interaction-manager').forDocument(id).getActiveMode();
    return m === 'panMode'
      ? 'hand'
      : m === 'marqueeZoom'
        ? 'marquee'
        : 'select';
  }

  /** Clicks on the page place points for something other than a tool
   *  (calibrating a scale, drawing a scale area): another plugin's mode */
  placing(tabId: string): boolean {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return false;
    const m = this.cap('interaction-manager').forDocument(id).getActiveMode();
    return (
      !!m &&
      !['pointerMode', 'panMode', 'marqueeZoom', 'default'].includes(m) &&
      !this.annotTool(tabId)
    );
  }

  setMode(tabId: string, mode: ViewMode) {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return;
    const im = this.cap('interaction-manager').forDocument(id);
    // The viewer's default can be changed by other plugins (e.g. touch pan).
    // Select must always enable text selection, regardless of that default.
    if (mode === 'select') im.activate('pointerMode');
    else im.activate(mode === 'hand' ? 'panMode' : 'marqueeZoom');
  }

  /** Fires when a tab's document is swapped for another version of it
   *  (replace) or closed: what was read from the old one no longer fits */
  onDocSwap(fn: (tabId: string, closed: boolean) => void): Unsub {
    this.swapListeners.add(fn);
    return () => this.swapListeners.delete(fn);
  }

  /** Fires when the mode changes (an annotation tool counts as select) */
  onMode(fn: (tabId: string, mode: ViewMode) => void): Unsub {
    this.modeListeners.add(fn);
    return () => this.modeListeners.delete(fn);
  }

  pageInfo(tabId: string): PageInfo | null {
    const id = this.docIds.get(tabId);
    if (!id || !this.registry) return null;
    try {
      const s = this.cap('scroll').forDocument(id);
      const turned =
        tabId === this.current && this.turnerDoc === id
          ? this.turner.page()
          : null;
      return {
        current: turned ?? s.getCurrentPage(),
        total: s.getTotalPages(),
      };
    } catch {
      return null;
    }
  }

  /** Jump straight to a page (scrolling there would render every page on
   *  the way) */
  goToPage(tabId: string, page: number) {
    const id = this.docIds.get(tabId);
    if (!id) return;
    if (!this.laidOut.has(id)) {
      // Not laid out yet: once it is (or in a moment regardless, should
      // that never be said)
      this.pendingPage.set(tabId, page);
      setTimeout(() => this.flushPendingPage(tabId), 1500);
      return;
    }
    this.pendingPage.delete(tabId);
    if (this.turner.active && this.turnerDoc === id && tabId === this.current)
      return this.turner.sync('top', page);
    this.cap('scroll')
      .forDocument(id)
      .scrollToPage({ pageNumber: page, behavior: 'instant' });
  }

  private flushPendingPage(tabId: string) {
    const page = this.pendingPage.get(tabId);
    if (page === undefined) return;
    this.pendingPage.delete(tabId);
    const id = this.docIds.get(tabId);
    if (!id) return;
    this.laidOut.add(id);
    this.goToPage(tabId, page);
  }

  /** The next page (1) or the previous (-1): the next spread in two-page
   *  view, the next page shown on its own in single page view */
  stepPage(tabId: string, dir: 1 | -1) {
    const id = this.docIds.get(tabId);
    if (this.turner.active && this.turnerDoc === id && tabId === this.current) {
      this.turner.turn(dir);
      return;
    }
    this.command(tabId, dir > 0 ? 'scroll:next-page' : 'scroll:previous-page');
  }

  /** Current document bytes, including annotations made in the viewer */
  async exportBytes(tabId: string): Promise<ArrayBuffer | null> {
    // (what was just typed into a field goes in first)
    await this.beforeExport?.(tabId);
    const id = this.docIds.get(tabId);
    if (!id) return null;
    const bytes: ArrayBuffer = await this.cap('export')
      .forDocument(id)
      .saveAsCopy()
      .toPromise();
    return this.exportFilter ? this.exportFilter(tabId, bytes) : bytes;
  }

  /** Last touches to a document before it's saved, printed or handed to a
   *  tool (form fields shown formatted keep their typed values) */
  exportFilter?: (tabId: string, bytes: ArrayBuffer) => Promise<ArrayBuffer>;

  /** Waits for changes still on their way into the document (form fields) */
  beforeExport?: (tabId: string) => Promise<void>;

  /**
   * `pdf` ready to be laid out for printing (print-layout.ts): comments,
   * stamps and form fields become part of the pages, as they print (PDFium
   * flattens them, on a copy of its own; the open document isn't touched).
   * What's kept follows Print's Comments & Forms (forPrint); `true` is
   * "Document and markups", `false` "Document".
   */
  async printReady(
    pdf: ArrayBuffer | Uint8Array,
    what: boolean | import('./print-layout').PrintComments
  ): Promise<Uint8Array> {
    const choice =
      typeof what === 'boolean'
        ? { comments: what ? ('markups' as const) : ('document' as const) }
        : what;
    const unpictured = new Map<number, Set<string>>();
    const input = await (
      await import('./print-layout')
    ).forPrint(new Uint8Array(pdf).slice(), choice, unpictured);
    // (the engine may take over the buffer it's given)
    const content = input.slice().buffer;
    const engine = (this.registry as any)?.getEngine?.();
    if (!engine) throw new Error('The PDF engine is not ready');
    const doc = await engine
      .openDocumentBuffer({
        id: `print-${crypto.randomUUID()}`,
        content,
      })
      .toPromise();
    try {
      // FPDFPage_Flatten's FLAT_PRINT: what prints, not what shows
      for (const page of doc.pages) {
        // (a markup with no picture of its own, a freehand drawing written
        // as its strokes only: the engine draws it one from what it is,
        // as the viewer draws it on the screen; flattening keeps only
        // pictures, so it wouldn't print)
        const names = unpictured.get(page.index);
        if (names) {
          const annots: any[] = await engine
            .getPageAnnotations(doc, page)
            .toPromise()
            .catch((): any[] => []);
          for (const a of annots.filter((a) => names.has(a.id)))
            await engine
              .updatePageAnnotation(doc, page, a)
              .toPromise()
              .catch(() => {});
        }
        await engine.flattenPage(doc, page, { flag: 1 }).toPromise();
      }
      return new Uint8Array(await engine.saveAsCopy(doc).toPromise());
    } finally {
      engine.closeDocument(doc);
    }
  }
}

/** The viewer's own dialogs (Print Settings and the others built the same
 *  way) live in its shadow tree, so they miss the shell's window style.
 *  This paints that shell: the same radius, type, and pill buttons. */
function skinViewerDialogs(host: HTMLElement) {
  const root = host.querySelector('embedpdf-container')?.shadowRoot;
  if (!root || root.getElementById('pw-dialog-skin')) return;
  const style = document.createElement('style');
  style.id = 'pw-dialog-skin';
  style.textContent = `
    /* A link's menu (Go to Link, Delete): the app shows its own link
       popover in its place (links.ts) */
    [data-epdf-i='annotation']:has([data-epdf-i='goto-link']) {
      display: none !important;
    }
    .fixed.inset-0.z-50 {
      font-family: 'Source Sans 3', 'Segoe UI', system-ui, sans-serif;
      background: rgb(0 0 0 / 0.35) !important;
    }
    .fixed.inset-0.z-50 > div {
      width: min(460px, calc(100vw - 32px)) !important;
      border: 0 !important;
      border-radius: 10px !important;
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25) !important;
    }
    .fixed.inset-0.z-50 h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
    }
    .fixed.inset-0.z-50 .border-b {
      border-bottom: 0;
      padding: 14px 10px 6px 20px;
    }
    .fixed.inset-0.z-50 .border-t {
      border-top: 0;
      margin-top: 18px;
      padding-top: 0;
    }
    .fixed.inset-0.z-50 button.bg-accent {
      height: 34px;
      padding: 0 18px !important;
      border: 0 !important;
      border-radius: 17px !important;
      background: var(--accent, #3b63fb) !important;
      color: #fff !important;
      font-weight: 700;
    }
    /* (Cancel: Paperwing's outlined pill, as in every dialog) */
    .fixed.inset-0.z-50 button.border:not(.bg-accent) {
      height: 32px;
      padding: 0 16px !important;
      border: 2px solid var(--text-2) !important;
      border-radius: 16px !important;
      background: var(--surface) !important;
      color: var(--text) !important;
      font-weight: 700;
    }
    .fixed.inset-0.z-50 button.border:not(.bg-accent):hover {
      border-color: var(--text) !important;
      background: var(--hover-soft) !important;
    }

    /* The viewer's other dialogs (New scale area, Calibrate, link, stamp…):
       Paperwing's dialog, field and button look, as in app.css's .dlg */
    [data-floating].fixed.inset-0 {
      font-family: 'Source Sans 3', 'Segoe UI', system-ui, sans-serif;
      background: var(--backdrop, rgb(0 0 0 / 0.35)) !important;
    }
    [role='dialog'][aria-modal='true'] {
      border: 0 !important;
      border-radius: 10px !important;
      background: var(--surface) !important;
      box-shadow: 0 12px 40px rgb(0 0 0 / 0.25) !important;
      color: var(--text);
    }
    [role='dialog'][aria-modal='true'] > .border-b {
      border-bottom: 0 !important;
      padding: 14px 20px 6px !important;
    }
    [role='dialog'][aria-modal='true'] > .border-t {
      border-top: 0 !important;
      padding: 4px 20px 20px !important;
      gap: 8px !important;
    }
    [role='dialog'][aria-modal='true'] h2 {
      margin: 0;
      font-size: 18px !important;
      font-weight: 700 !important;
      color: var(--text) !important;
    }
    /* (labels in sentence case, as the panels have them) */
    [role='dialog'][aria-modal='true'] .uppercase {
      text-transform: none !important;
      letter-spacing: 0 !important;
      font-size: 13px !important;
      font-weight: 600 !important;
      color: var(--text) !important;
    }
    [role='dialog'][aria-modal='true'] :is(input:not([type='checkbox']):not([type='radio']), select, textarea) {
      height: 32px !important;
      border: 1px solid var(--border-strong) !important;
      border-radius: 4px !important;
      background: var(--surface) !important;
      color: var(--text) !important;
      font: inherit !important;
      font-size: 14px !important;
    }
    [role='dialog'][aria-modal='true'] textarea {
      height: auto !important;
    }
    [role='dialog'][aria-modal='true'] :is(input, select, textarea):focus {
      outline: 2px solid var(--accent) !important;
      outline-offset: -1px;
      box-shadow: none !important;
    }
    [role='dialog'][aria-modal='true'] input[type='checkbox'],
    [role='dialog'][aria-modal='true'] input[type='radio'] {
      accent-color: var(--accent);
    }
    /* The main button: Paperwing's accent pill */
    [role='dialog'][aria-modal='true'] button.bg-accent {
      height: 34px !important;
      padding: 0 18px !important;
      border: 0 !important;
      border-radius: 17px !important;
      background: var(--accent) !important;
      color: var(--on-accent, #fff) !important;
      font-size: 14px !important;
      font-weight: 700 !important;
    }
    [role='dialog'][aria-modal='true'] button.bg-accent:hover {
      background: var(--accent-hover, var(--accent)) !important;
    }
    /* The others (Cancel, Calibrate…): Paperwing's outlined pill */
    [role='dialog'][aria-modal='true'] button.border-border-default {
      height: 32px !important;
      padding: 0 16px !important;
      border: 2px solid var(--text-2) !important;
      border-radius: 16px !important;
      background: var(--surface) !important;
      color: var(--text) !important;
      font-size: 14px !important;
      font-weight: 700 !important;
    }
    [role='dialog'][aria-modal='true'] button.border-border-default:hover {
      border-color: var(--text) !important;
      background: var(--hover-soft) !important;
    }

    /* Tooltips: Paperwing's (reskin/tooltip.ts's .pw-tip), not the
       viewer's large pale bubble with an arrow */
    [role='tooltip'].bg-tooltip-bg {
      padding: 5px 9px !important;
      border-radius: 4px !important;
      background: light-dark(#323232, #ebebeb) !important;
      color: light-dark(#fff, #1b1b1b) !important;
      font: 500 12px/1.35 'Source Sans 3', 'Segoe UI', system-ui, sans-serif !important;
      letter-spacing: 0.01em;
      box-shadow: 0 2px 8px rgb(0 0 0 / 0.18) !important;
    }
    [role='tooltip'].bg-tooltip-bg > div {
      display: none !important;
    }

    /* Dropdowns: Paperwing's (app.css's select.pref-select), with the list
       drawn as the app's menus, not the system's. Not the PDF's own form
       fields (form-layer.ts): they keep the document's look, and a list
       box drawn this way put all its choices on one line */
    select:not(.pwf-layer select),
    select:not(.pwf-layer select)::picker(select) {
      appearance: base-select;
    }
    select:not(.pwf-layer select) {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 6px 0 10px !important;
      border: 1px solid var(--border-strong) !important;
      border-radius: 4px !important;
      background: var(--surface) !important;
      color: var(--text) !important;
      font: inherit;
      white-space: nowrap;
      cursor: pointer;
    }
    select:not(.pwf-layer select):not(:disabled):hover {
      border-color: var(--border-hover, var(--text-3)) !important;
    }
    select:not(.pwf-layer select)::picker-icon {
      content: '';
      flex: none;
      width: 16px;
      height: 16px;
      margin-left: auto;
      background: var(--text-2);
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 6l4 4 4-4' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
        center / 16px no-repeat;
      transition: rotate 0.15s;
    }
    select:not(.pwf-layer select):open::picker-icon {
      rotate: 180deg;
    }
    select:not(.pwf-layer select)::picker(select) {
      max-height: min(360px, 60vh);
      margin: 4px 0;
      padding: 6px;
      border: 0;
      border-radius: 8px;
      background: var(--surface);
      color: var(--text);
      box-shadow: var(--shadow-pop);
    }
    select:not(.pwf-layer select) option {
      gap: 8px;
      min-height: 32px;
      padding: 4px 10px 4px 8px;
      border-radius: 5px;
      font-size: 14px;
      white-space: nowrap;
    }
    select:not(.pwf-layer select) option:not(:disabled):hover {
      background: var(--hover-soft);
    }
    select:not(.pwf-layer select) option:focus-visible {
      outline: none;
      background: var(--hover-soft);
      box-shadow: inset 0 0 0 2px var(--accent);
    }
    select:not(.pwf-layer select) option:checked {
      font-weight: 600;
    }
    select:not(.pwf-layer select) option::checkmark {
      color: var(--accent);
    }
    select:not(.pwf-layer select) option:disabled {
      color: var(--text-3);
    }

    /* Menus (right-click, "More"…): Paperwing's (app.css's .popover and
       .menu-item), not a blue highlight on hover */
    [role='menu'][data-floating] {
      gap: 0 !important;
      padding: 6px !important;
      border: 0 !important;
      border-radius: 8px !important;
      background: var(--surface) !important;
      box-shadow: var(--shadow-pop) !important;
      font-family: 'Source Sans 3', 'Segoe UI', system-ui, sans-serif;
    }
    [role='menu'][data-floating] [role='menuitem'] {
      min-height: 32px;
      padding: 4px 10px 4px 8px !important;
      border-radius: 5px !important;
      background: transparent !important;
      color: var(--text) !important;
      font-size: 14px !important;
    }
    [role='menu'][data-floating] [role='menuitem'] .text-sm {
      font-size: 14px !important;
    }
    [role='menu'][data-floating] [role='menuitem'] svg {
      color: var(--text-2);
    }
    [role='menu'][data-floating] [role='menuitem']:not(:disabled):hover,
    [role='menu'][data-floating] [role='menuitem']:focus-visible {
      outline: none !important;
      background: var(--hover-soft) !important;
      color: var(--text) !important;
    }
    [role='menu'][data-floating] [role='menuitem']:focus-visible {
      box-shadow: inset 0 0 0 2px var(--accent) !important;
    }
    [role='menu'][data-floating] [role='menuitem']:disabled {
      color: var(--text-3) !important;
    }
    /* The viewer's own pop-up lists and panels (Border style…): Paperwing's
       popover, as its menus */
    .bg-bg-elevated.shadow-lg:not([role='menu']) {
      border: 0 !important;
      border-radius: 8px !important;
      background: var(--surface) !important;
      box-shadow: var(--shadow-pop) !important;
    }
    .relative.inline-block > .absolute.bg-bg-elevated {
      padding: 6px !important;
    }
    .relative.inline-block > .absolute.bg-bg-elevated > button {
      border-radius: 5px !important;
    }
    .relative.inline-block > .absolute.bg-bg-elevated > button:hover,
    .relative.inline-block > .absolute.bg-bg-elevated > button.bg-interactive-hover {
      background: var(--hover-soft) !important;
    }
    /* (its button: a field, as Paperwing's) */
    .relative.inline-block > button.bg-bg-input {
      border-color: var(--border-strong) !important;
      border-radius: 4px !important;
      background: var(--surface) !important;
    }
    [role='menu'][data-floating] [role='separator'] {
      margin: 4px 6px !important;
      border-color: var(--border) !important;
    }
    /* The keyboard's ring in the viewer: Paperwing's, not the system's
       (the page area, reached with Tab, had the system accent colour's) */
    :focus-visible {
      outline-color: var(--accent);
    }
    .bg-bg-app:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
  `;
  // (and its side panels: Comments, Find text)
  style.textContent += VIEWER_PANELS_SKIN;
  // (and the pop-ups that come up partway through a task: Calibrate…)
  style.textContent += VIEWER_POPUPS_SKIN;
  root.append(style);
  // A field a dialog still needs (Insert link's URL): said under it in
  // Paperwing's words and look, not in the system's bubble
  root.addEventListener(
    'invalid',
    (e) => {
      const field = e.target;
      if (
        !(
          field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement
        )
      )
        return;
      e.preventDefault();
      const note =
        field.parentElement?.querySelector<HTMLElement>(
          ':scope > .pw-invalid'
        ) ??
        Object.assign(document.createElement('p'), { className: 'pw-invalid' });
      note.setAttribute('role', 'alert');
      note.textContent =
        field.type === 'url' && field.validity.typeMismatch
          ? 'Enter a full web address, like https://example.com'
          : field.validity.valueMissing
            ? 'This needs filling in'
            : field.validationMessage;
      field.after(note);
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      field.addEventListener(
        'input',
        () => {
          note.remove();
          field.removeAttribute('aria-invalid');
        },
        { once: true }
      );
    },
    true
  );
  sentenceCaseWords(root);
  keepViewerPopupsOnTop(host, root);
}

/**
 * The viewer's pop-ups are in its own layer, under what floats on the
 * document (the quick tools, the bars): in a small window those covered
 * part of them, even its dialogs. While one of its dialogs is open its
 * layer goes over everything, as Paperwing's dialogs do (app.css's
 * .has-viewer-dialog); Calibrate's box puts away what it would be under
 * (data-under-viewer-popup), until it goes.
 */
function keepViewerPopupsOnTop(host: HTMLElement, root: ShadowRoot) {
  let frame = 0;
  let watched: HTMLElement | null = null;
  // (the box is placed after it's added: its style changes)
  const placed = new MutationObserver(() => later());
  const sync = () => {
    frame = 0;
    host.classList.toggle(
      'has-viewer-dialog',
      !!root.querySelector("[role='dialog'][aria-modal='true']")
    );
    const pop = root.querySelector<HTMLElement>(
      "[data-floating][aria-label='Calibrate']"
    );
    if (pop !== watched) {
      placed.disconnect();
      watched = pop;
      if (pop)
        placed.observe(pop, { attributes: true, attributeFilter: ['style'] });
    }
    const box = pop?.getBoundingClientRect();
    // (the quick tools, the bars, the measurement card; not the rulers)
    for (const el of host.parentElement?.children ?? []) {
      if (!el.matches("#quickbar, [id$='-bar'], #measure-info")) continue;
      if (!box) {
        el.removeAttribute('data-under-viewer-popup');
        continue;
      }
      const r = el.getBoundingClientRect();
      el.toggleAttribute(
        'data-under-viewer-popup',
        box.width > 0 &&
          r.width > 0 &&
          box.left < r.right &&
          r.left < box.right &&
          box.top < r.bottom &&
          r.top < box.bottom
      );
    }
  };
  function later() {
    if (!frame) frame = requestAnimationFrame(sync);
  }
  new MutationObserver(later).observe(root, { childList: true, subtree: true });
  window.addEventListener('resize', later);
}

/** The viewer's words (its i18n tree) as Paperwing writes them, in place */
function paperwingWording(tree: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(tree)) {
    if (v && typeof v === 'object') {
      paperwingWording(v as Record<string, unknown>);
      continue;
    }
    if (typeof v !== 'string') continue;
    let t = v
      .replace(/\bColor/g, 'Colour')
      .replace(/\bcolor/g, 'colour')
      .replace(/\bGray(scale)?\b/g, (_, x: string) => `Grey${x ?? ''}`)
      .replace(/\bgray(scale)?\b/g, (_, x: string) => `grey${x ?? ''}`)
      .replace(/\bCenter\b/g, 'Centre')
      .replace(/\bcenter\b/g, 'centre');
    // (a label in Title Case: two or more capitalised words, nothing that
    // reads as a sentence)
    if (/^(\S+ )+\S+$/.test(t) && !/[.!?:]$/.test(t)) t = toSentenceCase(t);
    tree[k] = t;
  }
}

/** "New Scale Area" -> "New scale area" (names in capitals stay: PDF) */
function toSentenceCase(t: string): string {
  return t
    .split(' ')
    .map((w, i) =>
      i === 0 || /^[A-Z0-9]{2,}$/.test(w) || /[A-Z].*[A-Z]/.test(w.slice(1))
        ? w
        : w.toLowerCase()
    )
    .join(' ');
}

/** The viewer's dialog titles, tooltips and menu items in sentence case, as
 *  Paperwing's own ("Copy Selection" -> "Copy selection") */
function sentenceCaseWords(root: ShadowRoot) {
  const fix = () => {
    // (and in its dialogs their buttons and headings: "Add Scale",
    // "Secondary Units", "Draw a Scale Area")
    for (const h of root.querySelectorAll<HTMLElement>(
      "[role='dialog'][aria-modal='true'] :is(h2, strong, button), [role='tooltip'], [role='menuitem'] > span"
    )) {
      // (only the element's own text: a tooltip's arrow is a child)
      for (const n of h.childNodes) {
        if (n.nodeType !== Node.TEXT_NODE) continue;
        const t = n.nodeValue ?? '';
        const out = toSentenceCase(t);
        if (out !== t) n.nodeValue = out;
      }
    }
  };
  fix();
  new MutationObserver(fix).observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

/**
 * Applying all of a page's redaction marks in one go (PDFium's
 * EPDFPage_ApplyRedactions) goes wrong when two marks share a line of text:
 * the second takes out the letters where its own used to be before the
 * first moved them, so the wrong words go and its own stay. Applied one at
 * a time (EPDFAnnot_ApplyRedaction, the page written out after each), every
 * mark takes out exactly what's under it. The engine's apply-all is
 * replaced with that for every Apply in the viewer (redact-bytes.ts does
 * the same for the copies it opens).
 */
export function applyRedactionsOneByOne(engine: any): void {
  if (!engine?.applyRedaction || !engine.getPageAnnotations) return;
  if (engine.__applyAllAtOnce) return;
  const atOnce = engine.applyAllRedactions?.bind(engine);
  engine.__applyAllAtOnce = atOnce;
  // (28: PdfAnnotationSubtype.REDACT)
  const marksOn = async (doc: any, page: any) =>
    ((await engine.getPageAnnotations(doc, page).toPromise()) as any[]).filter(
      (x) => x?.type === 28
    );
  engine.applyAllRedactions = (doc: any, page: any) => {
    const read = engine.getPageAnnotations(doc, page);
    // (a task of the engine's own kind, which the viewer waits on)
    const task = new read.constructor();
    read
      .toPromise()
      .then(async (list: { type: number }[]) => {
        const marks = list.filter((x) => x?.type === 28);
        for (const a of marks)
          await engine.applyRedaction(doc, page, a).toPromise();
        // (any the engine wouldn't apply one at a time: all at once after all)
        if (marks.length && atOnce && (await marksOn(doc, page)).length)
          await atOnce(doc, page).toPromise();
        task.resolve(true);
      })
      .catch((err: unknown) =>
        task.reject({
          code: 0,
          message: String((err as Error)?.message ?? err),
        })
      );
    return task;
  };
}
