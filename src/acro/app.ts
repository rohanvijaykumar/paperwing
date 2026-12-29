/**
 * Paperwing: a desktop PDF workspace (Home plus tabbed documents and tool
 * workspaces, each with a tools sidebar) around BentoPDF's viewer and tool
 * pages, which do the PDF work.
 */
import '@phosphor-icons/web/duotone';
// (first: its Escape handler runs before the app's own)
import './dropdowns';
import { icon, toolIcon, type IconName } from './icons';
import {
  linkPopover,
  linkTarget,
  plainAddress,
  type LinkTarget,
} from './links';
import {
  allToolGroups,
  convertTools,
  editTools,
  enableScanning,
  EXPORT_FORMATS,
  getTool,
  isExportTool,
  lastExportFormat,
  noteExportFormat,
  quickTools,
  recommendedTools,
  signTools,
  toolForFile,
  groups as catalogGroups,
  type AppTool,
  type ToolGroup,
} from './catalog';
import {
  OpenCancelled,
  PASTE_STEP,
  Viewer,
  type AnnotClip,
  type DocView,
  type PageInfo,
  type ViewMode,
} from './viewer';
import { Thumbnails, thumbUrl, loadPdfjs } from './thumbnails';
import { LAYOUTS, LAYOUT_NAMES, twoUp } from './page-display';
import { SplitView } from './split-view';
import { hasTour, launchNotice, updatedFrom } from './tour-deck';
import { ABOUT_ART, ABOUT_ART_TITLE } from './edition';
import { desktop, isLinux, isMac, key, revealLabel } from './desktop';
import {
  PageDrag,
  draggingPages,
  endDragFrom,
  installPageDrag,
  type DragSource,
  type DropPlace,
  type ReadyCopy,
} from './page-drag';
import { heldPages, holdPages } from './page-clipboard';
import * as pageMoves from './page-moves';
import {
  copyPagesTo,
  filesToInsert,
  isImageFile,
} from './tools/custom/organize-pdf-ops';
import {
  contains,
  fingerprint,
  MAX_OPEN_BYTES,
  TooLarge,
  fromDisk,
  handOver,
  LARGE_BYTES,
  saveTo,
} from './pieces';
import type {
  DesktopFile,
  ShareAbilities,
  ShareAction,
  ShareResult,
} from './desktop';
import {
  helpContext,
  markedHelpContext,
  openHelpFor,
  openManual,
  openManualPdf,
  preloadManualSearch,
  searchManual,
  type ManualEntry,
} from './help';
import type { FormInfo } from './forms';
import {
  FormLayer,
  FormSession,
  findPages,
  type FormChange,
} from './form-layer';
import { fillable, type FieldState, type LiveField } from './form-model';
import { takeFormStep } from './form-steps';
import { exportFormData, mergeFormData, pickFormData } from './form-dialogs';
import type { PrintBridge } from './print';
import type { Presentation } from './present';
import { ReadAloud } from './read-aloud';
import { Comments } from './comment-box';
import { showModal } from './modal';
import type { ScanBridge, ScanOutcome } from './scan';
import { scanName } from './scan-settings';
import {
  type AvailableUpdate,
  checkForUpdates,
  knownUpdate,
  isRemindLater,
  onUpdateAvailable,
  remindLater,
  scheduleUpdateCheck,
} from './updates';
import {
  findShortcut,
  formatCombo,
  keysFor,
  matchesCombo,
  SHORTCUTS,
  type KeyInput,
} from './keymap';
import {
  getPrefs,
  noteToolUsed,
  ranBefore,
  setPrefs,
  togglePinned,
  type Prefs,
} from './prefs';
import { keepSoon } from './keep-storage';
import {
  applyTheme,
  getThemePref,
  isDark,
  onThemeChange,
  setThemePref,
  type ThemePref,
} from '../reskin/theme';
import { toolsOrigin } from '../reskin/origins';
import { nativeSpec } from './tools/registry';
import { toolOutputs, unwrapLone } from './tools/outputs';
import {
  actionLabel,
  bentoSteps,
  doneText,
  fieldsOf,
  loadsDoc,
  optionalKeys,
  perPageSteps,
  resultOf,
  type Field,
  type ResultKind,
  type ToolSpec,
  type Values,
} from './tools/spec';
import { DOC, infoContent, toolPanel, type ToolPanel } from './tools/panel';
import {
  inMemory,
  ToolEngine,
  ToolSaid,
  ToolStopped,
  type EngineFile,
  type EngineResult,
} from './tools/engine';
import { watchStall } from './tools/stall';
import { withPercent } from './tools/progress-label';
import {
  customTool,
  type CustomTool,
  type CustomToolHost,
  type MountedTool,
  type ViewDrop,
  type ViewPages,
  type ViewZoom,
} from './tools/custom';

/** A tool view's own zoom and pages (Organize's page grid), by its
 *  document area */
const toolViews = new WeakMap<
  HTMLElement,
  { zoom?: ViewZoom; pages?: ViewPages; drop?: ViewDrop }
>();

/** The tool view over this tab's pages, while it shows */
function shownToolView(tab: Tab) {
  const area = document.querySelector<HTMLElement>(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
  return area && !area.classList.contains('og-area-off')
    ? toolViews.get(area)
    : undefined;
}

/** The zoom of the tool view over this tab's pages, while it shows */
const toolViewZoom = (tab: Tab) => shownToolView(tab)?.zoom;

/** The pages of the tool view over this tab's pages, while it shows */
const toolViewPages = (tab: Tab) => shownToolView(tab)?.pages;

/** A tool view that shows the pages its own way leaves room for the
 *  viewer's panel beside it (the panel opens in the viewer, under it) */
function fitToolViewToPanel(tab: Tab, tries = 12) {
  const area = document.querySelector<HTMLElement>(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
  if (!area || !toolViews.get(area)?.pages) return;
  const open = !!viewer.activePanel(tab.id);
  const inset = open ? viewer.panelInset() : 0;
  area.style.right = inset ? `${inset}px` : '';
  // (the panel draws a frame or two after it's opened)
  if (open && !inset && tries > 0)
    requestAnimationFrame(() => fitToolViewToPanel(tab, tries - 1));
}

/** The zoom level the rail shows: the tool view's, or the viewer's */
const zoomLabel = (tab: Tab) => {
  const vz = toolViewZoom(tab);
  const z = vz ? vz.level() : viewer.zoom(tab.id);
  return z ? `${Math.round(z * 100)}%` : '–';
};
import {
  onQuickModeChange,
  quickModeOf,
  type QuickMode,
} from './tools/quick-modes';
import {
  closeSidePanel,
  forgetSidePanel,
  onSidePanelsChange,
  openSidePanel,
  openSidePanelId,
  sidePanel,
  sidePanels,
  toggleSidePanel,
  type SidePanelDef,
} from './tools/side-panels';
import {
  applyPendingRedactions,
  cleanRedacted,
  prepareAnnotatedSave,
  type GoingOut,
} from './tools/custom/edit-pdf-save';
import { linkSpecPanel, type PageSelection } from './tools/page-select';
import {
  forgetRedactionsPanel,
  installRedactionsPanel,
  showRedactionsPanel,
} from './tools/redactions-panel';
import { installRedactMarks, pendingMarks } from './tools/redact-marks';
import {
  exportMeasurements,
  measurePanelOn,
  NO_MEASURING,
} from './tools/custom/measure';
import { installMeasuring } from './measure';
import { readAids, writeAids } from './measure/aids';
import { lockAnglesPref, setLockAnglesPref } from './measure/constrain';
import { coordinatesText } from './measure/coords';
import { parseLatLon } from './measure/geo';
import { measurePrefs, setMeasurePrefs } from './measure/prefs';
import { findLocation } from './measure/view';
import {
  COMMAND_OF,
  KIND_OF_INTENT,
  measureBridge,
  type MeasureKind,
} from './measure/bridge';
import { ToolPreviewer } from './tools/preview';
import { requestSettings } from './sign-request/sender';
import type { Verdict } from './sign-request/return-check';
import { showReturnBar } from './sign-request/return-bar';
import type { SignRequest } from './sign-request/request';
import { engineSettingsSection } from './tools/engine-settings';

// The native tools' checks (tools/qa.ts), for the benches: only on request
if (new URLSearchParams(location.search).get('qa') === 'native')
  void import('./tools/qa');
import { initTooltips } from '../reskin/tooltip';
import { initScrollbars } from '../reskin/scrollbars';
import {
  initReports,
  noteError,
  openReport,
  showMyReports,
  tickReplies,
} from './report/dialog';
import { MANAGED, anyManaged, reportsOff, updatesManaged } from './policy';
import {
  clearRecent,
  forgetRecent,
  listRecent,
  rememberFile,
  reopenRecent,
  updateRecent,
  type RecentFile,
} from './recent';

// Scanning's tools (Create a PDF ▸ Scanner, Scan & OCR…) in the desktop app
if (desktop?.scan) enableScanning();

/** Page changes, form reading and printing use pdf-lib, which loads the
 *  first time one of them is needed rather than with the app */
type Pages = typeof import('./pages');
type Forms = typeof import('./forms');
function later<M, K extends keyof M>(load: () => Promise<M>, name: K): M[K] {
  return (async (...args: unknown[]) =>
    ((await load())[name] as (...a: unknown[]) => unknown)(...args)) as M[K];
}
const pagesModule = () => import('./pages');
const formsModule = () => import('./forms');
const deletePages = later<Pages, 'deletePages'>(pagesModule, 'deletePages');
const extractPages = later<Pages, 'extractPages'>(pagesModule, 'extractPages');
const insertBlankPage = later<Pages, 'insertBlankPage'>(
  pagesModule,
  'insertBlankPage'
);
const insertPagesFrom = later<Pages, 'insertPagesFrom'>(
  pagesModule,
  'insertPagesFrom'
);
const movePage = later<Pages, 'movePage'>(pagesModule, 'movePage');
const movePages = later<Pages, 'movePages'>(pagesModule, 'movePages');
const rotatePages = later<Pages, 'rotatePages'>(pagesModule, 'rotatePages');
const inspectPdf = later<Forms, 'inspectPdf'>(formsModule, 'inspectPdf');
const unformat = later<Forms, 'unformat'>(formsModule, 'unformat');
const certsFlow = () => import('./certs/flow');
const showPrintDialog = later<typeof import('./print'), 'showPrintDialog'>(
  () => import('./print'),
  'showPrintDialog'
);

const REPO_URL = `https://github.com/${__PAPERWING_REPO__}`;
const WEBSITE_URL = 'https://paperwingapp.com';

/* ------------------------------------------------------------------ */
/* DOM helpers                                                         */
/* ------------------------------------------------------------------ */

type Child = Node | string | null | undefined | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, any> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function')
      el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) =>
  document.querySelector(sel) as T;

function hydrateIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    if (el.querySelector(':scope > .ic')) return;
    el.prepend(icon(el.dataset.icon as IconName));
  });
  root.querySelectorAll<HTMLElement>('[data-icon-after]').forEach((el) => {
    if (el.querySelector(':scope > .ic')) return;
    el.append(icon(el.dataset.iconAfter as IconName, 16));
  });
}

function iconBtn(
  name: IconName,
  title: string,
  onClick: (e: MouseEvent) => void,
  cls = 'tb-btn'
) {
  return h(
    'button',
    { type: 'button', class: cls, title, 'aria-label': title, onClick },
    icon(name)
  );
}

function formatBytes(n: number) {
  if (!n) return '0 KB';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 3);
  return `${(n / 1024 ** i).toFixed(i ? (n / 1024 ** i < 10 ? 1 : 0) : 0)} ${units[i]}`;
}

function formatOpened(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return `Today, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

const isPdf = (f: { name: string; type?: string }) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/* ------------------------------------------------------------------ */
/* Popovers & toasts                                                   */
/* ------------------------------------------------------------------ */

/** A step Ctrl+Z takes back, in the order edits were made. Named for the
 *  Undo button's tooltip and its list.
 *  - viewer: the viewer's own (comments, markups, redaction marks), which it
 *    undoes itself
 *  - form: a form field filled in
 *  - doc: one version of the document for another (a page change, applied
 *    redactions, or viewer and form steps made before one of those) */
/** The document at some point: a large one as a Blob, which needn't stay in
 *  memory */
type Version = ArrayBuffer | Blob;

interface EditStep {
  kind: 'viewer' | 'form' | 'doc';
  name: string;
  /** viewer, form: the document just after this step, copied soon after
   *  it (keepUndoCopy). If the document is replaced, it lets this step
   *  become a version of its own (freezeLiveSteps) */
  snap?: Version;
  /** doc: the document before and after it */
  before?: Version;
  after?: Version;
  /** doc: the pages are the same in both (where the document was scrolled
   *  to stays) */
  samePages?: boolean;
  /** doc: each page's place after it, by its place before (-1: gone), when
   *  the pages were moved, added or removed (page-moves.ts) */
  places?: number[];
  /** doc: the text under the redaction marks it applied */
  redacted?: string[];
}

interface MenuItem {
  label?: string;
  shortcut?: string;
  icon?: Node;
  disabled?: boolean;
  divider?: boolean;
  /** The current choice among the items (shown ticked) */
  checked?: boolean;
  /** An on/off setting (ticked when on) rather than one of the choices */
  toggle?: boolean;
  /** What it does, in a line under the label (read as its description) */
  hint?: string;
  /** Something new behind it ("2 new"), after the label */
  badge?: string;
  /** The dot on Help is about this item (a newer version) */
  dot?: boolean;
  onClick?: () => void;
}
let menuHints = 0;

let closePopover: (() => void) | null = null;
/** The button whose open popover a press just closed: its click that
 *  follows doesn't open it again (a menu button toggles its menu) */
let closedBy: { anchor: HTMLElement; at: number } | null = null;

type Placement = 'below' | 'below-end' | 'above' | 'right' | 'left';

function showPopover(
  anchor: HTMLElement,
  content: HTMLElement,
  /** below-end: below, lined up with the anchor's right edge; above:
   *  over the anchor (a bar at the bottom of the window) */
  placement: Placement = 'below',
  /** Called once it closes, however it closes */
  onClose?: () => void
) {
  closePopover?.();
  const pop = h('div', { class: 'popover' }, content);
  if (closedBy?.anchor === anchor && performance.now() - closedBy.at < 600) {
    closedBy = null;
    return pop; // (not shown)
  }
  closedBy = null;
  const layer = $('#popover-layer');
  layer.append(pop);
  const r = anchor.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  let left =
    placement === 'below' || placement === 'above'
      ? r.left
      : placement === 'below-end'
        ? r.right - pr.width
        : placement === 'left'
          ? r.left - pr.width - 6
          : r.right + 6;
  let top = placement.startsWith('below')
    ? r.bottom + 4
    : placement === 'above'
      ? r.top - pr.height - 4
      : r.top;
  left = Math.max(8, Math.min(left, innerWidth - pr.width - 8));
  top = Math.max(8, Math.min(top, innerHeight - pr.height - 8));
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
  anchor.classList.add('is-open');

  const onDown = (e: Event) => {
    if (pop.contains(e.target as Node)) return;
    // (a press on its own button closes it; that button's click is let be)
    if (anchor.contains(e.target as Node))
      closedBy = { anchor, at: performance.now() };
    close();
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  // The window resized: snapping it or Split View would leave the popover
  // floating where its button used to be, so it closes, as native menus do.
  // (Not when only the height changed and it still fits: a docked touch
  // keyboard does that while you type into Find)
  const openWidth = innerWidth;
  const onResize = () => {
    const b = pop.getBoundingClientRect();
    if (
      innerWidth !== openWidth ||
      b.bottom > innerHeight ||
      b.right > innerWidth
    )
      close();
  };
  const close = () => {
    // Keyboard users carry on from the button that opened it
    const hadFocus = pop.contains(document.activeElement);
    pop.remove();
    anchor.classList.remove('is-open');
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', close);
    window.removeEventListener('resize', onResize);
    if (closePopover === close) closePopover = null;
    if (hadFocus) anchor.focus();
    onClose?.();
  };
  // Escape works at once, even pressed right after opening; outside clicks
  // count from the next tick, so the click that opened it doesn't close it
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => {
    if (closePopover !== close) return; // already closed
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', onResize);
  });
  closePopover = close;
  return pop;
}

function showMenu(
  anchor: HTMLElement,
  items: MenuItem[],
  placement?: Placement,
  /** Shown above the items (e.g. an input) */
  header?: HTMLElement
) {
  const list = h('div', { class: 'menu', role: 'menu' }, header);
  const choice = items.some((it) => it.checked !== undefined);
  // A menu of choices without icons ticks them on the left, as menus do
  // (every item keeps the column, so the labels line up); with icons, the
  // tick goes on the right
  const hasIcons = items.some((it) => it.icon);
  const leftTick = choice && !hasIcons;
  for (const it of items) {
    if (it.divider) {
      list.append(h('div', { class: 'menu-div' }));
      continue;
    }
    const hintId = it.hint ? `mi-hint-${++menuHints}` : undefined;
    list.append(
      h(
        'button',
        {
          type: 'button',
          class: `menu-item${it.checked ? ' is-checked' : ''}${it.hint ? ' has-hint' : ''}`,
          role: !choice
            ? 'menuitem'
            : it.toggle
              ? 'menuitemcheckbox'
              : 'menuitemradio',
          'aria-checked': choice ? String(!!it.checked) : undefined,
          // (named by its label alone; the line under it describes it)
          'aria-label': it.hint ? it.label : undefined,
          'aria-describedby': hintId,
          disabled: it.disabled,
          onClick: () => {
            closePopover?.();
            it.onClick?.();
          },
        },
        leftTick
          ? h(
              'span',
              { class: 'mi-icon mi-tick' },
              it.checked && icon('check', 14)
            )
          : (hasIcons || choice) && h('span', { class: 'mi-icon' }, it.icon),
        it.hint
          ? h(
              'span',
              { class: 'mi-label' },
              h('span', { class: 'mi-name' }, it.label),
              h('span', { class: 'mi-hint', id: hintId }, it.hint)
            )
          : h('span', { class: 'mi-label' }, it.label),
        it.badge && h('span', { class: 'mi-badge' }, it.badge),
        it.dot && h('span', { class: 'mi-dot' }),
        it.shortcut && h('span', { class: 'mi-key' }, it.shortcut),
        choice &&
          !leftTick &&
          h('span', { class: 'mi-check' }, it.checked && icon('check', 14))
      )
    );
  }
  // Up/Down (and Home/End) move between items, as in any menu
  const entries = () =>
    [...list.querySelectorAll<HTMLButtonElement>('.menu-item')].filter(
      (b) => !b.disabled
    );
  list.addEventListener('keydown', (e) => {
    const all = entries();
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'ArrowDown'
        ? all[(i + 1) % all.length]
        : e.key === 'ArrowUp'
          ? all[(i - 1 + all.length) % all.length]
          : e.key === 'Home'
            ? all[0]
            : e.key === 'End'
              ? all[all.length - 1]
              : null;
    if (next) {
      e.preventDefault();
      next.focus();
    }
  });
  const pop = showPopover(anchor, list, placement);
  const focusCurrent = () => {
    const all = entries();
    (all.find((b) => b.classList.contains('is-checked')) ?? all[0])?.focus();
  };
  // Opened from the keyboard: focus the current (or first) item
  if (anchor.matches(':focus-visible')) focusCurrent();
  // Opened with the mouse, the arrow keys still reach the items
  const fromAnchor = (e: KeyboardEvent) => {
    if (!pop.isConnected)
      return anchor.removeEventListener('keydown', fromAnchor);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusCurrent();
    }
  };
  anchor.addEventListener('keydown', fromAnchor);
  return pop;
}

function toast(
  message: string,
  action?: { label: string; onClick: () => void },
  showFor = 4200
): HTMLElement {
  const el = h(
    'div',
    { class: 'toast', role: 'status' },
    h('span', {}, message),
    action &&
      h(
        'button',
        {
          type: 'button',
          onClick: () => {
            action.onClick();
            el.remove();
          },
        },
        action.label
      )
  );
  $('#toasts').append(el);
  watchToasts();
  setTimeout(() => el.classList.add('is-leaving'), showFor);
  setTimeout(() => el.remove(), showFor + 400);
  return el;
}

/** Says what's being done, once it has taken a moment; the function returned
 *  takes it away. (Out of sight while a dialog asks something: app.css) */
function sayWhile(message: string, after = 600): () => void {
  let el: HTMLElement | undefined;
  const timer = setTimeout(() => {
    el = toast(message, undefined, 10 * 60000);
    el.classList.add('is-working');
  }, after);
  return () => {
    clearTimeout(timer);
    el?.remove();
  };
}

/**
 * Toasts keep clear of open menus: under them (app.css), and at the top of
 * the window while a menu would cover them at the bottom (a small window:
 * the Welcome toast sat over the menus it opens near).
 */
let toastWatch = 0;
function watchToasts() {
  if (toastWatch) return;
  const tick = () => {
    const box = document.getElementById('toasts');
    if (!box?.childElementCount) {
      toastWatch = 0;
      box?.classList.remove('is-top');
      return;
    }
    box.classList.toggle('is-top', menuOverToasts(box));
    toastWatch = window.setTimeout(tick, 150);
  };
  tick();
}

/** Whether an open menu (Paperwing's, or the viewer's) covers where the
 *  toasts go, at the bottom of the window */
function menuOverToasts(box: HTMLElement): boolean {
  const viewerRoot = document.querySelector(
    '#viewer-host embedpdf-container'
  )?.shadowRoot;
  const menus = [
    ...document.querySelectorAll('#popover-layer .popover, [role="menu"]'),
    ...(viewerRoot?.querySelectorAll('[role="menu"], [role="listbox"]') ?? []),
  ];
  if (!menus.length) return false;
  const r = box.getBoundingClientRect();
  const bottom =
    window.innerHeight -
    (document.body.classList.contains('is-reading-aloud') ? 84 : 24);
  const top = bottom - r.height;
  return menus.some((m) => {
    const b = m.getBoundingClientRect();
    return (
      b.width > 0 &&
      b.height > 0 &&
      b.left < r.right &&
      b.right > r.left &&
      b.top < bottom &&
      b.bottom > top
    );
  });
}

/** Something failed: a toast with a Report button. The report gets
 *  `forReport`, which never names the document. */
function errorToast(message: string, forReport: string) {
  noteError(forReport);
  toast(
    message,
    reportsOff
      ? undefined
      : {
          label: 'Report',
          onClick: () => openReport({ category: 'broken', error: forReport }),
        },
    8000
  );
}

/** A downloaded update: stays until the user restarts or puts it off */
function updateReadyToast(version: string) {
  document.getElementById('update-toast')?.remove();
  const el = h(
    'div',
    { class: 'toast', role: 'status', id: 'update-toast' },
    h('span', {}, `Paperwing ${version} is ready to install`),
    h(
      'button',
      {
        type: 'button',
        onClick: async () => {
          el.remove();
          if (await prepareToQuit()) void desktop?.installUpdate?.();
        },
      },
      'Restart now'
    ),
    h('button', { type: 'button', onClick: () => el.remove() }, 'Later')
  );
  $('#toasts').append(el);
  watchToasts();
}

/** Once: this Linux system keeps the AppImage from using Chromium's
 *  sandbox (see main.cjs), so Paperwing runs without it */
function unsandboxedNotice() {
  const KEY = 'paperwing-unsandboxed-notice';
  try {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, '1');
  } catch {
    return;
  }
  toast(
    "This system doesn't let AppImages use Chromium's sandbox, a wall between the PDFs you open and the rest of your computer. Paperwing runs without it. The .deb and .rpm versions use it.",
    {
      label: 'Downloads',
      onClick: () =>
        window.open('https://paperwingapp.com/download', '_blank', 'noopener'),
    },
    20000
  );
}

/** A newer version for a build that doesn't update itself (macOS, the
 *  portable build): stays until the user downloads it or puts it off */
function updateAvailableToast(update: AvailableUpdate) {
  document.getElementById('update-toast')?.remove();
  const el = h(
    'div',
    { class: 'toast', role: 'status', id: 'update-toast' },
    h('span', {}, `Paperwing ${update.version} is available`),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          el.remove();
          getUpdate(update);
        },
      },
      update.auto ? 'Update' : 'Download'
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => {
          el.remove();
          remindLater(update.version);
        },
      },
      'Later'
    )
  );
  $('#toasts').append(el);
  watchToasts();
}

/** The user agreed to update: the self-updating build downloads it (with
 *  progress, then the restart notice); others download the file */
function getUpdate(update: AvailableUpdate) {
  if (update.auto) void startUpdate(update);
  else downloadUpdate(update);
}

/** Download progress of the update the user chose */
let updateProgress: ReturnType<typeof statusToast> | null = null;

async function startUpdate(update: AvailableUpdate) {
  if (!desktop?.downloadUpdate || updateProgress) return;
  updateProgress = statusToast(`Downloading Paperwing ${update.version}…`);
  const stop = desktop.onUpdateProgress?.(({ percent }) => {
    if (percent != null)
      updateProgress?.update(
        `Downloading Paperwing ${update.version}… ${Math.floor(percent)}%`
      );
  });
  const result = await desktop.downloadUpdate().catch((err: unknown) => ({
    ok: false,
    error: String(err),
  }));
  stop?.();
  updateProgress?.close();
  updateProgress = null;
  // (when it worked, the "ready to install" notice is showing)
  if (!result.ok)
    toast(
      "Couldn't download the update. Try again from Help ▸ Check for updates."
    );
}

/** Fetches the new version's file for this platform (the browser saves it),
 *  or opens the release page when there isn't one */
function downloadUpdate(update: AvailableUpdate) {
  window.open(update.download ?? update.page, '_blank', 'noopener');
  if (!update.download) return;
  toast(
    /\.dmg$/i.test(update.download)
      ? `Downloading Paperwing ${update.version}. Open it and drag Paperwing to Applications, replacing the old one.`
      : /\.(deb|rpm)$/i.test(update.download)
        ? `Downloading Paperwing ${update.version}. Open it to install it over this version.`
        : `Downloading Paperwing ${update.version}. Unzip it and copy your Paperwing Data folder into it.`
  );
}

/** What Help's dots stand for: a newer version (green, until this build is
 *  updated; the menu has an Update/Download entry) and the maintainer's
 *  replies (blue, until they're read in My reports) */
const helpNews = { version: '', replies: 0 };
function showHelpNews(news: Partial<typeof helpNews>) {
  Object.assign(helpNews, news);
  const { version, replies } = helpNews;
  const help = $('#help-btn');
  help.classList.toggle('has-update', !!version);
  help.classList.toggle('has-replies', replies > 0);
  const label = [
    'Help',
    version && `Paperwing ${version} is available`,
    replies && `${replies} new ${replies === 1 ? 'reply' : 'replies'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  help.setAttribute('aria-label', label);
  // (the tooltip takes its text from title, or data-tip once it has moved it)
  help.setAttribute(help.hasAttribute('title') ? 'title' : 'data-tip', label);
}

/** A toast that stays until closed, with text that can change in place */
function statusToast(message: string) {
  const text = h('span', {}, message);
  const el = h('div', { class: 'toast', role: 'status' }, text);
  $('#toasts').append(el);
  watchToasts();
  return {
    update: (m: string) => (text.textContent = m),
    close: () => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 400);
    },
  };
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

type PanelKind = 'all' | 'edit' | 'convert' | 'sign';

interface FrameTool {
  tool: AppTool;
  frame: HTMLIFrameElement;
  el: HTMLElement;
  files: File[];
  /** id of the tab the tool belongs to */
  owner: string;
  /** Shows the tool once it's ready, or after a while regardless */
  reveal: () => void;
  /** A full-page tool has work that hasn't come back as a result yet */
  dirty?: boolean;
}

/** A tool Paperwing draws itself (src/acro/tools/): its panel, with the
 *  tool's BentoPDF page hidden behind it doing the work */
interface NativeTool {
  native: true;
  tool: AppTool;
  spec: ToolSpec;
  el: HTMLElement;
  owner: string;
  panel: ToolPanel;
  /** The hidden page, loaded when the tool opens */
  engine: () => Promise<ToolEngine>;
  /** Its live preview on the pages, if it has one */
  preview: ToolPreviewer | null;
  /** A run going on */
  running?: boolean;
  /** Its rerunOn fields as they were last run (spec.rerunOn) */
  rerunKey?: string;
  dispose: () => void;
}

/** A spec's rerunOn fields' values, comparable (files by name, size and
 *  date) */
function rerunKeyOf(spec: ToolSpec, values: Values): string {
  return (spec.rerunOn ?? [])
    .map((k) => {
      const v = values[k];
      return Array.isArray(v)
        ? v
            .map((f) =>
              f instanceof File
                ? `${f.name}:${f.size}:${f.lastModified}`
                : String(f)
            )
            .join('|')
        : String(v);
    })
    .join('\u0000');
}

/** A tool Paperwing builds itself (tools/custom.ts) in the left panel */
interface CustomPanelTool {
  native: true;
  custom: true;
  tool: AppTool;
  el: HTMLElement;
  owner: string;
  mounted: MountedTool;
  dispose: () => void;
}

interface Tab {
  id: string;
  name: string;
  /** Workspace without a document yet (a tool opened from Home, Create…) */
  blank: boolean;
  /** Search text in the All tools sidebar */
  toolQuery: string;
  handle?: FileSystemFileHandle;
  /** File path on disk (desktop app) */
  path?: string;
  recentId?: string;
  starred: boolean;
  loading: boolean;
  panel: PanelKind;
  panelOpen: boolean;
  /** container inside #left-panel */
  panelEl: HTMLElement;
  panelTool?: FrameTool | NativeTool | CustomPanelTool;
  fullTool?: FrameTool;
  page: PageInfo;
  activeAnnot: string | null;
  /** Incremented on every edit; compared with savedVersion for "unsaved" */
  version: number;
  savedVersion: number;
  /** Restored from the last session: the document loads when first shown */
  pending?: RecentFile;
  /** Not saved to disk yet (a tool's result): its recovery copy, kept until
   *  it's saved or discarded (see main.cjs) */
  recoveryId?: string;
  /** Where the document is: page and zoom are remembered from here on */
  tracksView?: boolean;
  /** Workspace running a tool on several files at once: each result opens
   *  in a tab of its own and the tool stays */
  batch?: boolean;
  /** The document as last opened or replaced (by a page change, Undo…):
   *  where the first live step in `edits` starts from */
  base?: Blob | ArrayBuffer;
  /** The viewer still holds steps from before redactions were applied:
   *  only those in `edits` may be undone by it */
  viewerStale?: boolean;
  /** Redactions are being applied (their own history changes aren't steps) */
  committing?: number;
  /** Undo and redo, one at a time */
  undoQueue?: Promise<unknown>;
  /** A page change is being applied */
  pageBusy?: boolean;
  /** Pages selected in the thumbnails (0-based), when more than one */
  pageSel?: Set<number>;
  /** Where a Shift+click range starts */
  pageAnchor?: number;
  /** Fingerprint of the file on disk as this tab last read or wrote it.
   *  Opening the file again compares it with the file now (refreshIfChanged) */
  diskHash?: Promise<string | undefined>;
  /** Another app saved the file since: the fingerprint of that version (the
   *  disk bar offers it), and the version whose notice was dismissed */
  diskChanged?: string;
  diskDismissed?: string;
  /** The shown version's form fields (null: none), see inspectDoc */
  form?: FormInfo | null;
  /** Its form as the open document holds it, filled in on the page and in
   *  the panel (form-layer.ts) */
  formSession?: FormSession;
  /** Form changes to undo and redo, and every undoable step in order
   *  (EditStep) */
  formUndo?: FormChange[];
  formRedo?: FormChange[];
  edits?: EditStep[];
  editsRedo?: EditStep[];
  /** The form fields panel is open */
  formOpen?: boolean;
  /** Its scripts couldn't be run (when they run: formSession.scripts) */
  scriptsFailed?: boolean;
  /** The document has scripts Paperwing doesn't run; the notice about
   *  them was dismissed */
  scripted?: boolean;
  scriptDismissed?: boolean;
  /** Use a certificate's bar is showing (desktop app) */
  certBar?: boolean;
  /** The panel last open beside the document (the rail's Show panel opens
   *  it again): the viewer's own, a tool's, or Form fields */
  lastPanel?: {
    viewer?: { id: string; tab?: string };
    side?: string;
    form?: true;
  };
  /** Saving or signing this signed document with changes was allowed (its
   *  signatures no longer valid): not asked again */
  signaturesDropped?: boolean;
  /** A signed document that isn't on disk (Add a timestamp's result), as it
   *  came: saved and checked byte for byte while it's unchanged (`version`) */
  asOpened?: { version: number; file: File };
  /** The text under applied redactions whose Undo step is gone */
  redacted?: string[];
  /** Why the last save to disk failed (in use, read-only…), until the next */
  saveFailed?: SaveFailure;
  /** The signature request in it, as it was opened (inspectDoc) */
  request?: SignRequest | null;
  /** It was sent to be signed from here: its copy's id */
  sentRequest?: string;
  /** It came back signed: what the check found in the file (`file`), said
   *  while it's as it was opened (`version`) */
  returned?: {
    id: string;
    version: number;
    file: File;
    verdict: Verdict | 'checking' | null;
  };
}

const isDirty = (t: Tab) => t.version !== t.savedVersion;

const tabs: Tab[] = [];
let activeId = 'home';
let tabSeq = 0;

const viewer = new Viewer($('#viewer-host'));
installRedactionsPanel(viewer);
// Find text & redact and Apply's sanitizing (tools/redact-marks.ts): what
// they need of the tabs
installRedactMarks(viewer, {
  change: (tabId, change, done, failed) => {
    const tab = tabs.find((t) => t.id === tabId);
    return tab
      ? changePages(tab, change, tab.page.current || 1, done, true, failed)
      : Promise.resolve(false);
  },
  docs: () =>
    tabs
      .filter((t) => !t.blank && !t.loading && viewer.docIdOf(t.id))
      .map((t) => ({ tabId: t.id, name: t.name })),
  show: (tabId, page) => {
    if (activeId !== tabId) activate(tabId);
    viewer.goToPage(tabId, page);
  },
  toast: (message, action) => toast(message, action),
  error: (message) => errorToast(message, `redact: ${message}`),
});
/** Full screen shows one page at a time (present.ts) */
let presenting: Presentation | null = null;
/** Read aloud (#60): the computer's voices read the document */
const readAloud = new ReadAloud({
  viewer,
  turnTo: (tabId, page) => {
    if (presenting) presenting.go(page);
    else viewer.goToPage(tabId, page);
  },
  presenting: () => !!presenting,
  toast: (message, action) => toast(message, action),
  recognizeText: (tabId) => {
    const tab = tabs.find((t) => t.id === tabId);
    const ocr = getTool('ocr-pdf');
    if (tab && ocr) void openToolOnDoc(tab, ocr);
  },
  menu: (anchor, items) => showMenu(anchor, items, 'above'),
  shortcut: (id) => shortcutLabel(id),
  popover: (anchor, content) => {
    showPopover(anchor, content, 'above');
    return () => closePopover?.();
  },
});
/** Reads aloud from the page shown, or the text selected in it: 'page'
 *  reads the page (or just the selection), 'end' goes on to the end */
const readAloudFrom = (tabId: string, scope: 'page' | 'end'): void =>
  void readAloud.start(tabId, scope, viewer.textSelection(tabId));
viewer.onReadSelection = (tabId) => readAloudFrom(tabId, 'page');

/** Comments on the page: hover, the comment box, Add
 *  comment over selected text (comment-box.ts) */
const comments = new Comments({
  viewer,
  viewerHost: $('#viewer-host'),
  activeTab: () => activeTab()?.id ?? null,
  menu: (anchor, items) => showMenu(anchor, items, 'below-end'),
});
viewer.onCommentSelection = (tabId) => void comments.commentSelection(tabId);
viewer.onCommentAnnotation = (tabId) => comments.commentSelected(tabId);
/** Home's previews of recent files; made in the background only on Home */
const thumbs = new Thumbnails(
  () => activeId === 'home' && !document.hidden,
  (id, url) => {
    const cell = document.querySelector(
      `#recent-list [data-id="${CSS.escape(id)}"] .rr-file`
    );
    cell?.replaceChildren(thumbImg(url));
  }
);
const activeTab = () => tabs.find((t) => t.id === activeId);
/** The active tab if it holds a document (not an empty workspace) */
const activeDoc = () => {
  const t = activeTab();
  return t && !t.blank ? t : undefined;
};
/** Split view: the document again in a pane below (split-view.ts) */
const split = new SplitView({
  viewer,
  stage: $('#doc-stage'),
  activeTab: () => {
    const t = activeDoc();
    return t && !t.pending ? t.id : null;
  },
});

/* ------------------------------------------------------------------ */
/* Title bar & tabs                                                    */
/* ------------------------------------------------------------------ */

/**
 * Files with the same name in different folders ("Resume.pdf" from two job
 * folders) look alike. For each item, the end of its folder path that tells it
 * apart from the others with its name ("Globex", "Acme › Product Manager"),
 * leaving out folders they all share; '' for names that are unique.
 */
function folderHints(items: { name: string; path?: string }[]): string[] {
  const hints = items.map(() => '');
  const groups = new Map<string, number[]>();
  items.forEach((it, i) => {
    if (!it.path) return;
    const k = it.name.toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  for (const group of groups.values()) {
    const dirs = group.map((i) => items[i].path!.split(/[\\/]/).slice(0, -1));
    const keys = dirs.map((d) => d.map((s) => s.toLowerCase()));
    if (new Set(keys.map((k) => k.join('/'))).size < 2) continue;
    // Folders at the end of every path ("…\Product Manager") don't help
    let common = 0;
    while (
      keys.every((k) => k.length > common) &&
      keys.every(
        (k) => k[k.length - 1 - common] === keys[0][keys[0].length - 1 - common]
      )
    )
      common++;
    dirs.forEach((d, j) => {
      const own = d.slice(0, d.length - common);
      const ownKey = keys[j].slice(0, keys[j].length - common);
      // The fewest folders (from the end) that no other file shares
      let n = 1;
      while (
        n < own.length &&
        keys.some(
          (k, o) =>
            o !== j &&
            k
              .slice(0, k.length - common)
              .slice(-n)
              .join('/') === ownKey.slice(-n).join('/')
        )
      )
        n++;
      hints[group[j]] = own.slice(-n).join(' › ');
    });
  }
  return hints;
}

function renderTabs() {
  // (changed: what the banner says is no longer about what's shown)
  renderReturnBar();
  const strip = $('#tabs');
  const hints = folderHints(
    tabs.map((t) => ({ name: t.name, path: t.blank ? undefined : t.path }))
  );
  strip.replaceChildren(
    ...tabs.map((t, i) => {
      const where = t.path ?? t.name;
      const el = h(
        'div',
        {
          class: `tab${t.id === activeId ? ' is-active' : ''}${isDirty(t) ? ' is-dirty' : ''}`,
          role: 'tab',
          'aria-selected': String(t.id === activeId),
          'data-tab': t.id,
          title: !isDirty(t)
            ? where
            : t.blank || t.path || t.handle
              ? `${where} (unsaved changes)`
              : `${t.name} (not saved yet)`,
          draggable: 'true',
          onDragstart: (e: DragEvent) => {
            e.dataTransfer!.setData('application/x-paperwing-tab', t.id);
            e.dataTransfer!.effectAllowed = 'move';
          },
          onDragover: (e: DragEvent) => {
            if (e.dataTransfer?.types.includes('application/x-paperwing-tab')) {
              e.preventDefault();
            }
          },
          onDrop: (e: DragEvent) => {
            const from = e.dataTransfer?.getData('application/x-paperwing-tab');
            if (!from || from === t.id) return;
            e.preventDefault();
            e.stopPropagation();
            const fromIdx = tabs.findIndex((x) => x.id === from);
            const toIdx = tabs.findIndex((x) => x.id === t.id);
            const [item] = tabs.splice(fromIdx, 1);
            tabs.splice(toIdx, 0, item);
            renderTabs();
            persistSession();
          },
          onMousedown: (e: MouseEvent) => {
            if (e.button === 1) {
              e.preventDefault();
              void requestCloseTab(t.id);
            }
          },
          onContextmenu: (e: MouseEvent) => tabMenu(t, e),
          onClick: () => activate(t.id),
        },
        !t.blank
          ? h(
              'button',
              {
                type: 'button',
                class: `tab-star${t.starred ? ' is-on' : ''}`,
                title: t.starred ? 'Unstar' : 'Star',
                'aria-label': 'Star',
                onClick: (e: MouseEvent) => {
                  e.stopPropagation();
                  toggleStar(t);
                },
              },
              icon('star', 14)
            )
          : h(
              'span',
              { class: 'tab-glyph' },
              t.panelTool || t.fullTool
                ? toolIcon(
                    (t.panelTool ?? t.fullTool)!.tool.icon,
                    (t.panelTool ?? t.fullTool)!.tool.color,
                    14
                  )
                : icon('grid', 14)
            ),
        h('span', { class: 'tab-label' }, t.name),
        hints[i] && h('span', { class: 'tab-hint' }, hints[i]),
        iconBtn(
          'close',
          'Close tab',
          (e) => {
            e.stopPropagation();
            void requestCloseTab(t.id);
          },
          'tab-close'
        )
      );
      return el;
    })
  );
  $('#home-btn').classList.toggle('is-active', activeId === 'home');
  strip
    .querySelector('.tab.is-active')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  syncWatchedFiles();
}

function activate(id: string) {
  closePopover?.();
  // Full screen shows the document it was started on
  if (presenting && id !== activeId) setReadMode(false);
  // Read aloud reads the document it was started on
  if (readAloud.active && readAloud.tabId !== id) readAloud.stop();
  activeId = id;
  const tab = activeTab();

  document
    .querySelectorAll<HTMLElement>('.view')
    .forEach((v) => v.classList.remove('is-active'));
  const viewId = id === 'home' ? 'view-home' : 'view-doc';
  $(`#${viewId}`).classList.add('is-active');

  // Per-tab frames stay in the DOM (detaching an iframe reloads it)
  document.querySelectorAll<HTMLElement>('[data-owner]').forEach((el) => {
    el.hidden = el.dataset.owner !== id;
  });

  if (id === 'home') {
    refreshRecent();
    // (tools pinned on a document since)
    renderRecommended();
  }
  if (!tab) syncFormLayer(undefined);
  if (tab) {
    if (tab.pending) void loadPending(tab);
    else if (!tab.blank) void viewer.activate(tab.id);
    renderDocChrome(tab);
  }
  split.sync();
  renderTabs();
  document.title = tab ? `${tab.name} - Paperwing` : 'Paperwing';
}

/** Recently closed documents (recent-file ids), for Ctrl+Shift+T */
const closedDocs: string[] = [];

/** Close a tab, asking first if it has unsaved changes */
async function requestCloseTab(id: string): Promise<boolean> {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return true;
  if (!(await mayDiscardTool(tab))) return false;
  if (isDirty(tab)) {
    activate(id);
    const choice = await confirmUnsaved([tab]);
    if (choice === 'cancel') return false;
    if (choice === 'save' && !(await saveToClose(tab))) return false;
  }
  closeTab(id);
  return true;
}

function closeTab(id: string) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const tab = tabs[i];
  tabs.splice(i, 1);
  if (tab.recentId) {
    closedDocs.push(tab.recentId);
    if (closedDocs.length > 20) closedDocs.shift();
  }
  document
    .querySelectorAll(`[data-owner="${CSS.escape(id)}"]`)
    .forEach((el) => el.remove());
  void flushView(tab); // reads the viewer, so before it closes the document
  readAloud.documentChanged(tab.id);
  cancelRecoveryCopy(tab);
  if (formLayer.current?.tabId === tab.id) formLayer.show(null);
  closeForm(tab);
  forgetSidePanel(tab.id);
  forgetRedactionsPanel(tab.id);
  // (its tools' frames and their copies of the document go too)
  disposeFrameTool(tab.panelTool);
  disposeFrameTool(tab.fullTool);
  tab.panelTool = tab.fullTool = undefined;
  viewer.close(tab.id);
  split.forget(tab.id);
  if (tab.recoveryId) void desktop?.recovery?.delete(tab.recoveryId);
  if (activeId === id) {
    const next = tabs[Math.min(i, tabs.length - 1)];
    activate(next ? next.id : 'home');
  } else {
    renderTabs();
  }
  persistSession();
}

/** Right-click menu of a tab */
function tabMenu(tab: Tab, e: MouseEvent) {
  e.preventDefault();
  const others = tabs.filter((t) => t !== tab);
  const right = tabs.slice(tabs.indexOf(tab) + 1);
  const items: MenuItem[] = [
    {
      label: 'Close',
      shortcut: shortcutLabel('close'),
      onClick: () => void requestCloseTab(tab.id),
    },
    {
      label: 'Close other tabs',
      disabled: !others.length,
      onClick: () => void closeTabs(others),
    },
    {
      label: 'Close tabs to the right',
      disabled: !right.length,
      onClick: () => void closeTabs(right),
    },
  ];
  if (tab.path && desktop?.showInFolder) {
    items.push(
      { divider: true },
      {
        label: revealLabel,
        onClick: () => void desktop!.showInFolder!(tab.path!),
      },
      {
        label: 'Copy path',
        onClick: () => void navigator.clipboard.writeText(tab.path!),
      }
    );
  }
  items.push(
    { divider: true },
    {
      label: 'Reopen closed document',
      shortcut: shortcutLabel('reopen'),
      disabled: !closedDocs.length,
      onClick: () => void reopenClosedTab(),
    }
  );
  showMenu(menuPoint(e.clientX, e.clientY), items, 'below');
}

async function reopenClosedTab() {
  const recentId = closedDocs.pop();
  if (!recentId) return toast('No recently closed documents');
  const entry = (await listRecent()).find((r) => r.id === recentId);
  if (entry) await openRecent(entry);
}

async function toggleStar(tab: Tab) {
  tab.starred = !tab.starred;
  if (tab.recentId) await updateRecent(tab.recentId, { starred: tab.starred });
  renderTabs();
}

/* ------------------------------------------------------------------ */
/* Opening files                                                       */
/* ------------------------------------------------------------------ */

interface FileSource {
  handle?: FileSystemFileHandle;
  path?: string;
}

async function pickFiles(): Promise<({ file: File } & FileSource)[]> {
  if (desktop) {
    const files: ({ file: File } & FileSource)[] = [];
    for (const f of await desktop.openDialog())
      try {
        files.push({
          file: await fromDisk(desktop, f.data, f.name),
          path: f.path,
        });
      } catch (err) {
        // (the others open)
        couldntOpen(f.name, err);
      }
    return files;
  }
  const picker = (window as any).showOpenFilePicker;
  if (picker) {
    try {
      const handles: FileSystemFileHandle[] = await picker({
        multiple: true,
        types: [
          { description: 'PDF files', accept: { 'application/pdf': ['.pdf'] } },
        ],
      });
      return Promise.all(
        handles.map(async (handle) => ({
          file: await handle.getFile(),
          handle,
        }))
      );
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return [];
    }
  }
  const input = $<HTMLInputElement>('#open-input');
  input.value = '';
  return new Promise((resolve) => {
    input.onchange = () =>
      resolve(Array.from(input.files ?? []).map((file) => ({ file })));
    input.click();
  });
}

/** Says a document can't be opened, and why if there's nothing to report */
function couldntOpen(name: string, err: unknown, recovered = false) {
  if (err instanceof TooLarge) {
    toast(`Couldn't open ${name}: it's larger than 2 GB.`, undefined, 8000);
    return;
  }
  console.error(err);
  errorToast(
    recovered
      ? `Couldn't open ${name}. Its changes are kept, and Paperwing tries again the next time it starts.`
      : `Couldn't open ${name}`,
    `Couldn't open a document: ${(err as Error)?.message ?? err}`
  );
}

async function openFromDialog() {
  // The first file fills an empty workspace if that's where we are
  let into = activeTab()?.blank ? activeTab() : undefined;
  for (const { file, ...source } of await pickFiles()) {
    await openDocument(file, source, undefined, into);
    into = undefined;
  }
}

/** An already-open tab for the same file on disk, if any */
async function findOpenTab(
  source: FileSource,
  except?: Tab
): Promise<Tab | undefined> {
  for (const t of tabs) {
    if (t === except) continue;
    if (source.path && t.path === source.path) return t;
    if (
      source.handle &&
      t.handle &&
      (await t.handle.isSameEntry(source.handle))
    )
      return t;
  }
  return undefined;
}

/** A small window (snapped to half or a quarter of the screen, Split
 *  View): the tools panel floats over the page instead of beside it
 *  (app.css, "Small windows") */
const smallWindow = matchMedia('(max-width: 720px)');

/** Create a tab (document or empty workspace) and its tools panel */
function createTab(name: string, blank: boolean): Tab {
  const id = `doc-${++tabSeq}`;
  const panelEl = h('div', { class: 'lp', dataset: { owner: id } });
  $('#left-panel').append(panelEl);
  const tab: Tab = {
    id,
    name,
    blank,
    toolQuery: '',
    starred: false,
    loading: !blank,
    panel: 'all',
    // (as the panel was last left on a document; in a small window it would
    // cover the document just opened; a workspace has nothing else to show)
    panelOpen: blank || (!smallWindow.matches && getPrefs().toolsPanel),
    panelEl,
    page: { current: 1, total: 0 },
    activeAnnot: null,
    version: 0,
    savedVersion: 0,
  };
  tabs.push(tab);
  return tab;
}

/** The Tools panel closed or opened on a document: later documents open
 *  with it the same way (not in a small window, where it starts closed
 *  anyway, nor on a workspace, which always shows it) */
function rememberToolsPanel(tab: Tab) {
  if (tab.blank || smallWindow.matches) return;
  if (getPrefs().toolsPanel !== tab.panelOpen)
    setPrefs({ toolsPanel: tab.panelOpen });
}

/** An empty workspace tab with the tools sidebar */
function newWorkspace(name = 'Tools'): Tab {
  const tab = createTab(name, true);
  activate(tab.id);
  return tab;
}

async function openDocument(
  file: File,
  source: FileSource = {},
  recentId?: string,
  /** Load into this empty workspace (or restored tab) instead of a new tab */
  into?: Tab,
  /** Not on disk (a tool's result, a file dragged from a browser): it opens
   *  unsaved, stays out of Recent, and keeps a recovery copy until it's
   *  saved or discarded. recoveryId: reopening an existing copy; dropped:
   *  it came from another app */
  unsaved?: { recoveryId?: string; dropped?: boolean }
): Promise<Tab | undefined> {
  const existing = await findOpenTab(source, into);
  if (existing) {
    activate(existing.id);
    await refreshIfChanged(existing, file);
    return existing;
  }
  let tab: Tab;
  if (into && (into.blank || into.loading) && tabs.includes(into)) {
    tab = into;
    tab.blank = false;
    tab.loading = true;
    tab.name = file.name;
  } else {
    tab = createTab(file.name, false);
  }
  tab.handle = source.handle;
  tab.path = source.path;
  tab.recentId = recentId;
  // (a recovery copy becomes this tab's once it's open: until then, closing
  // the tab, quitting or failing to open it must leave the copy there)
  const id = tab.id;
  activate(id);

  try {
    performance.mark('pw:open-start');
    const view = unsaved ? undefined : await lastView(source, recentId);
    if (file.size > MAX_OPEN_BYTES) throw new TooLarge();
    await viewer.open(id, await file.arrayBuffer(), view);
    tab.base = file;
    performance.mark('pw:doc-opened');
  } catch (err) {
    if (tabs.includes(tab)) {
      if (!(err instanceof OpenCancelled))
        couldntOpen(file.name, err, !!unsaved?.recoveryId);
      closeTab(id);
    }
    return undefined;
  }
  // Closed while it was loading
  if (!tabs.includes(tab)) return undefined;
  if (!unsaved && (source.path || source.handle)) {
    tab.diskHash = fingerprint(file);
    syncWatchedFiles();
  } else if (!unsaved) {
    // No file on disk to read back (dropped in the web edition, a tool's
    // result in a new tab): a signed document keeps the bytes it came as,
    // for saving and the signature tools (docBytesAsIs)
    const version = tab.version;
    void contains(file, SIGNED).then((signed) => {
      if (tabs.includes(tab) && signed) tab.asOpened ??= { version, file };
    });
  }
  tab.loading = false;
  tab.page = viewer.pageInfo(id) ?? tab.page;
  if (activeId === id) renderDocChrome(tab);
  else renderTabs();
  // (a very large file isn't read a second time for a form)
  const inspected = inspectDoc(
    tab,
    file.size > INSPECT_MAX_BYTES ? null : file.arrayBuffer(),
    true
  );
  // From outside Paperwing: a PDF that was sent to be signed, come back?
  if (source.path || source.handle || unsaved?.dropped)
    void inspected.then(() => checkReturned(tab, file));

  if (unsaved) {
    tab.savedVersion = -1; // shows as unsaved; closing asks first
    renderTabs();
    // Unchanged, it's saved as it came: writing it anew would break any
    // signatures in it, and take long for a large scan
    tab.asOpened = { version: tab.version, file };
    tab.recoveryId = unsaved.recoveryId ?? (await keepRecoveryCopy(file));
    return tab;
  }

  tab.recentId = (await rememberFile(file, source)) ?? recentId;
  persistSession();
  // Remember the page and zoom from here on (after the view has settled, so
  // the first layout doesn't overwrite where it was left)
  setTimeout(() => (tab.tracksView = true), 1500);
  const entry = (await listRecent()).find((r) => r.id === tab.recentId);
  if (entry?.starred) {
    tab.starred = true;
    renderTabs();
  }
  return tab;
}

/**
 * A file that's already open was opened again (from Explorer or Finder, Open
 * or Recent). If it changed on disk since this tab read or saved it (another
 * app saved it again, like a resume regenerated under the same name), show
 * the new version: straight away if nothing here is unsaved, else after asking.
 */
async function refreshIfChanged(tab: Tab, file: File): Promise<void> {
  // A restored tab reads the file when it's first shown; a loading one is
  // reading it now
  if (tab.pending || tab.loading || tab.pageBusy || !tab.diskHash) return;
  const [was, now] = await Promise.all([tab.diskHash, fingerprint(file)]);
  if (!was || !now || was === now || !tabs.includes(tab)) return;

  if (isDirty(tab) || tab.fullTool?.dirty) {
    if (activeId !== tab.id) activate(tab.id);
    const reload = await askDialog(
      `${tab.name} has changed`,
      'The file was changed on disk since you opened it here. Load the new version? Your unsaved changes in Paperwing will be lost.',
      [
        { label: 'Keep my version', value: false, kind: 'secondary' },
        { label: 'Load new version', value: true, kind: 'primary' },
      ],
      false
    );
    if (!reload || !tabs.includes(tab) || tab.pageBusy) {
      // Decided: no notice about this version
      tab.diskDismissed = now;
      renderDiskBar();
      return;
    }
  }

  const panel = viewer.activePanel(tab.id);
  const zoom = viewer.zoom(tab.id) ?? 1;
  const panelTool = tab.panelTool?.tool;
  const fullTool = tab.fullTool?.tool;
  tab.pageBusy = true;
  try {
    readAloud.documentChanged(tab.id);
    await viewer.replace(tab.id, await file.arrayBuffer(), {
      page: tab.page.current || 1,
      zoom,
    });
  } catch (err) {
    console.error(err);
    errorToast(
      `Couldn't load the new version of ${tab.name}`,
      `Couldn't load the new version of a document: ${(err as Error)?.message ?? err}`
    );
    return;
  } finally {
    tab.pageBusy = false;
  }
  if (!tabs.includes(tab)) return;
  void inspectDoc(tab, file.arrayBuffer()).then(() => checkReturned(tab, file));
  if (panel) viewer.toggleSidebar(tab.id, panel.id, panel.tab);
  tab.diskHash = Promise.resolve(now);
  tab.diskChanged = tab.diskDismissed = undefined;
  renderDiskBar();
  tab.page = viewer.pageInfo(tab.id) ?? tab.page;
  // What's shown is what's on disk: nothing to save, nothing to undo
  tab.savedVersion = tab.version;
  resetUndo(tab, file);
  setPageSelection(tab, null);
  cancelRecoveryCopy(tab);
  if (tab.recoveryId) {
    void desktop?.recovery?.delete(tab.recoveryId);
    tab.recoveryId = undefined;
  }
  if (tab.recentId) void thumbs.invalidate(tab.recentId);
  renderTabs();
  if (activeId === tab.id) renderDocChrome(tab);
  toast(`Loaded the latest version of ${tab.name}`);
  // Tools took a copy of the old version when they opened: reopen them on
  // the new one
  if (fullTool) {
    disposeFrameTool(tab.fullTool);
    tab.fullTool = undefined;
  }
  if (panelTool) await openToolOnDoc(tab, panelTool);
  if (fullTool) await openToolOnDoc(tab, fullTool);
}

/* Files changed by other apps while open ------------------------------ */

/** Tell the desktop shell which files are open, so it reports changes */
let watchedKey = '';
function syncWatchedFiles() {
  if (!desktop?.watchFiles) return;
  const paths = [
    ...new Set(
      tabs.filter((t) => t.path && !t.blank && !t.pending).map((t) => t.path!)
    ),
  ];
  const key = paths.join('\n');
  if (key === watchedKey) return;
  watchedKey = key;
  void desktop.watchFiles(paths);
}

/** A watched file changed: if it's no longer what its tab shows, say so */
async function noticeDiskChange(path: string): Promise<void> {
  const open = tabs.filter(
    (t) => t.path === path && t.diskHash && !t.pending && !t.loading
  );
  if (!open.length || !desktop?.fileHash) return;
  const now = await desktop.fileHash(path).catch((): null => null);
  for (const tab of open) {
    const was = await tab.diskHash;
    if (!tabs.includes(tab)) continue;
    // Gone (deleted, or mid-save): nothing to offer
    tab.diskChanged = now && was && now !== was ? now : undefined;
  }
  renderDiskBar();
}

/* A signed PDF that came back (Request signature) ----------------------- */

/** A document opened from outside Paperwing: if it was sent to be signed from
 *  here, it's checked against what was sent, and the banner says what's in
 *  it, with nothing to press */
async function checkReturned(tab: Tab, file: File): Promise<void> {
  tab.returned = undefined;
  renderReturnBar();
  if (!desktop?.requests || !tabs.includes(tab)) return;
  // (loaded when one is opened: most never have a request in them)
  const large = file.size > INSPECT_MAX_BYTES;
  if (!tab.request && !large) return;
  const { checkOpened, requestIn } =
    await import('./sign-request/return-check');
  const request = large
    ? await requestIn(new Uint8Array(await file.arrayBuffer()))
    : tab.request;
  if (!request || !tabs.includes(tab)) return;
  const returned: Tab['returned'] = {
    id: request.id,
    version: tab.version,
    file,
    verdict: null,
  };
  tab.returned = returned;
  const waiting = setTimeout(() => {
    returned.verdict = 'checking';
    renderReturnBar();
  }, 1200);
  try {
    returned.verdict = await checkOpened(
      desktop,
      file,
      request,
      tab.path,
      () => !tabs.includes(tab) || tab.returned !== returned
    );
  } catch (err) {
    console.error(err);
    returned.verdict = {
      tone: 'unsure',
      text: 'Paperwing couldn’t check this PDF against the one you sent.',
    };
  } finally {
    clearTimeout(waiting);
    renderReturnBar();
  }
  if (!returned.verdict && tab.returned === returned) sayFields(tab);
}

function renderReturnBar(): void {
  const tab = activeTab();
  const r = tab?.returned;
  // (what it says is about the file as it came)
  const show = r?.verdict && tab!.version === r.version && !tab!.loading;
  showReturnBar(
    $('#doc-stage'),
    show ? r.verdict : null,
    show
      ? {
          compare: () => void compareReturned(r),
          saveBeside: () => void saveBeside(tab!, r),
          dismiss: () => {
            tab!.returned = undefined;
            renderReturnBar();
          },
        }
      : undefined
  );
}

/** What was sent in a tab of its own, compared with what came back */
async function compareReturned(r: NonNullable<Tab['returned']>): Promise<void> {
  const sent = r.verdict !== 'checking' && r.verdict?.sent;
  const tool = getTool('compare-pdfs');
  if (!sent || !tool) return;
  // (kept out of Recent; it's only to look at, so closing it asks nothing)
  const opened = await openDocument(sent, {}, undefined, undefined, {});
  if (!opened) return;
  opened.savedVersion = opened.version;
  cancelRecoveryCopy(opened);
  if (opened.recoveryId) void desktop?.recovery?.delete(opened.recoveryId);
  opened.recoveryId = undefined;
  renderTabs();
  const { compareWith } = await import('./tools/custom/compare-pdfs');
  compareWith(r.file);
  await openToolOnDoc(opened, tool);
}

/** The signed PDF, as it came, into the folder of the document that was
 *  sent, under a name that's free there; the tab is that file from then on */
async function saveBeside(
  tab: Tab,
  r: NonNullable<Tab['returned']>
): Promise<void> {
  const requests = desktop?.requests;
  if (!requests || tab.pageBusy) return;
  const { name } = tab;
  let saved: { path: string; name: string } | null = null;
  try {
    saved = await handOver(desktop!, r.file, (data) =>
      requests.saveBeside(r.id, { name, data })
    );
  } catch (err) {
    console.error(err);
  }
  if (!saved) {
    errorToast(`Couldn't save ${name}`, "Couldn't save a signed PDF");
    return;
  }
  if (r.verdict && r.verdict !== 'checking') r.verdict.beside = undefined;
  const { path } = saved;
  toast(`Saved ${saved.name} next to the document you sent`, {
    label: revealLabel,
    onClick: () => void desktop?.showInFolder?.(path),
  });
  if (!tabs.includes(tab) || tab.version !== r.version) return;
  tab.path = path;
  tab.handle = undefined;
  tab.name = saved.name;
  tab.diskHash = fingerprint(r.file);
  tab.diskChanged = tab.diskDismissed = undefined;
  tab.savedVersion = tab.version;
  cancelRecoveryCopy(tab);
  if (tab.recoveryId) void desktop?.recovery?.delete(tab.recoveryId);
  tab.recoveryId = undefined;
  tab.recentId =
    (await rememberFile({ name: saved.name, size: r.file.size }, { path })) ??
    tab.recentId;
  syncWatchedFiles();
  renderTabs();
  persistSession();
  if (activeId === tab.id) renderDocChrome(tab);
}

/** The notice over the active document when another app saved its file */
function renderDiskBar(): void {
  const tab = activeTab();
  const show =
    !!tab?.diskChanged && tab.diskChanged !== tab.diskDismissed && !tab.loading;
  let bar = document.getElementById('disk-bar');
  if (!show) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = h('div', { id: 'disk-bar', role: 'status' });
    $('#doc-stage').append(bar);
  }
  bar.replaceChildren(
    h('span', { class: 'db-text' }, `${tab.name} was changed by another app.`),
    h(
      'button',
      {
        type: 'button',
        class: 'accent-btn db-reload',
        onClick: (): void => void reloadFromDisk(tab),
      },
      'Reload'
    ),
    iconBtn(
      'close',
      'Dismiss',
      () => {
        tab.diskDismissed = tab.diskChanged;
        renderDiskBar();
      },
      'db-close'
    )
  );
}

/* Use a certificate (desktop app) ---------------------------------------- */

/** Digitally sign is waiting for a box to be drawn on this tab */
let drawingBox: { tabId: string; cancel: () => void } | null = null;

/** The Use a certificate tools, over the document: Digitally sign
 *  (draw the box, choose an ID, sign, save), Add a timestamp, Validate */
function renderCertBar(): void {
  const tab = activeTab();
  if (drawingBox && drawingBox.tabId !== tab?.id) drawingBox.cancel();
  let bar = document.getElementById('cert-bar');
  if (!tab?.certBar || tab.blank || tab.fullTool) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = h('div', {
      id: 'cert-bar',
      role: 'toolbar',
      'aria-label': 'Use a certificate',
    });
    $('#doc-stage').append(bar);
  }
  if (drawingBox) {
    bar.replaceChildren(
      h(
        'span',
        { class: 'db-text', role: 'status' },
        'Drag a box where the signature should go, or click to place one.'
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'pill-btn',
          onClick: (): void => drawingBox?.cancel(),
        },
        'Cancel'
      )
    );
    return;
  }
  const tool = (id: string, label: string) =>
    h(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        onClick: (): void => {
          const t = getTool(id);
          // (titled as the button and E-Sign say, not BentoPDF's name)
          if (t) void openToolOnDoc(tab, { ...t, name: label });
        },
      },
      label
    );
  bar.replaceChildren(
    h('span', { class: 'db-text cb-title' }, 'Use a certificate'),
    h(
      'button',
      {
        type: 'button',
        class: 'accent-btn',
        id: 'cb-sign',
        onClick: (): void => void startDigitalSign(tab),
      },
      'Digitally sign'
    ),
    tool('timestamp-pdf', 'Add a timestamp'),
    tool('validate-signature-pdf', 'Validate signatures'),
    iconBtn(
      'close',
      'Close',
      () => {
        tab.certBar = false;
        renderCertBar();
      },
      'db-close'
    )
  );
}

async function startDigitalSign(tab: Tab): Promise<void> {
  if (tab.loading || drawingBox) return;
  const certs = desktop?.certs;
  const flow = await certsFlow();
  if (!(await mayDropSignatures(tab, 'sign'))) return;
  const current = await docBytesAsIs(tab, 'sign');
  if (current && (await flow.lockedBySignature(new Uint8Array(current)))) {
    toast(
      `${tab.name} was locked when it was signed, so it can't be signed again.`
    );
    return;
  }
  if (!tabs.includes(tab) || drawingBox) return;
  const drawing = flow.drawSignatureBox(viewer, tab.id);
  drawingBox = { tabId: tab.id, cancel: drawing.cancel };
  renderCertBar();
  const box = await drawing.done;
  drawingBox = null;
  renderCertBar();
  if (!box || !tabs.includes(tab)) return;
  if (current)
    box.rotation = await flow.pageRotation(new Uint8Array(current), box.page);
  await flow.digitallySign({
    bridge: certs,
    mac: isMac,
    linux: isLinux,
    docName: tab.name,
    box,
    getPdf: async () => {
      // (as it is on disk if unchanged, so signatures in it stay valid)
      const bytes = await docBytesAsIs(tab, 'sign');
      return bytes ? new Uint8Array(bytes) : null;
    },
    save: async (signed, name) => {
      if (!desktop) return false;
      const saved = await saveTo(desktop, signed, { name, near: tab.path });
      if (!saved) return false;
      await showSignedVersion(tab, signed, saved);
      return true;
    },
    pickIdFile: () => flow.pickIdFile(),
    saveIdFile: async (name, data) =>
      !!(await desktop?.certs?.saveId?.(name, data)),
  });
}

/** The signed document, just saved, takes the tab's place */
async function showSignedVersion(
  tab: Tab,
  signed: Uint8Array,
  saved: { path: string; name: string }
): Promise<void> {
  const bytes = signed.slice();
  try {
    readAloud.documentChanged(tab.id);
    await viewer.replace(tab.id, bytes.buffer, {
      page: tab.page.current || 1,
      zoom: viewer.zoom(tab.id) ?? 1,
    });
  } catch (err) {
    console.error(err);
    toast(`Signed and saved as ${saved.name}, but couldn't show it`);
    return;
  }
  if (!tabs.includes(tab)) return;
  tab.path = saved.path;
  tab.handle = undefined;
  tab.name = saved.name;
  tab.diskHash = fingerprint(bytes);
  tab.diskChanged = tab.diskDismissed = undefined;
  tab.savedVersion = tab.version;
  resetUndo(tab, bytes.slice().buffer);
  // The signed bytes are the document now (signing again, Validate): not
  // what an earlier signature tool left (a timestamp added before signing)
  tab.asOpened = {
    version: tab.version,
    file: new File([bytes.slice()], saved.name, { type: 'application/pdf' }),
  };
  cancelRecoveryCopy(tab);
  if (tab.recoveryId) {
    void desktop?.recovery?.delete(tab.recoveryId);
    tab.recoveryId = undefined;
  }
  tab.recentId =
    (await rememberFile(new File([bytes], saved.name), {
      path: saved.path,
    })) ?? tab.recentId;
  void inspectDoc(tab, Promise.resolve(bytes.slice().buffer));
  tab.page = viewer.pageInfo(tab.id) ?? tab.page;
  renderTabs();
  persistSession();
  if (activeId === tab.id) {
    document.title = `${tab.name} - Paperwing`;
    renderDocChrome(tab);
  }
  toast(`Signed and saved as ${saved.name}`);
}

/* Form fields and scripts ------------------------------------------------ */

/** The latest inspection of each tab (an older one finishing late is
 *  ignored) */
const inspections = new WeakMap<Tab, number>();
/** Larger documents aren't inspected: reading one takes seconds (pdf-lib,
 *  on this thread), and big scans rarely have forms. Their saved form
 *  values still show; only the form panel and the script notice are left
 *  out. */
const INSPECT_MAX_BYTES = 40 * 1024 * 1024;
/** Files whose "has form fields" notice was shown this session */
const formToastShown = new Set<string>();

/** Reads what the shown version of a document holds beside its pages: form
 *  fields to fill in, and scripts Paperwing doesn't run */
async function inspectDoc(
  tab: Tab,
  /** (null: too large to read for its form) */
  bytes: ArrayBuffer | Promise<ArrayBuffer> | null,
  opened = false
): Promise<void> {
  const seq = (inspections.get(tab) ?? 0) + 1;
  inspections.set(tab, seq);
  let info: Awaited<ReturnType<typeof inspectPdf>>;
  let data: ArrayBuffer | null = null;
  try {
    data = await bytes;
    // Not while the document is still being opened and drawn
    await new Promise((resolve) =>
      'requestIdleCallback' in window
        ? requestIdleCallback(resolve, { timeout: 2000 })
        : setTimeout(resolve, 300)
    );
    info =
      !data || data.byteLength > INSPECT_MAX_BYTES
        ? { form: null, scripted: false, xfa: false, request: null }
        : await inspectPdf(data);
  } catch (err) {
    console.warn(`Couldn't read the form of ${tab.name}`, err);
    info = { form: null, scripted: false, xfa: false, request: null };
  }
  if (inspections.get(tab) !== seq || !tabs.includes(tab)) return;
  tab.form = info.form;
  tab.scripted = info.scripted;
  tab.request = info.request;
  // Its fields, filled in on the page (form-layer.ts), and its scripts,
  // which may be all it has (a message when it opens)
  closeForm(tab);
  const runScripts = tab.scripted && getPrefs().runScripts;
  if ((tab.form || runScripts) && data) {
    const session = new FormSession(viewer, tab.id, {
      alert: (message) => void showScriptMessage(tab, message),
      print: () => {
        if (activeId === tab.id) void printActiveDoc();
      },
      link: (url, anchor) => {
        if (activeId === tab.id) openFieldLink(tab.id, url, anchor);
      },
    });
    session.onChange((change) => onFormChange(tab, change));
    let loaded = false;
    try {
      await session.load(tab.form ?? null, data);
      loaded = true;
    } catch (err) {
      // (PDFium still draws the fields, as they are)
      console.warn(`Couldn't read the fields of ${tab.name}`, err);
    }
    if (inspections.get(tab) !== seq || !tabs.includes(tab)) {
      session.close();
      return;
    }
    if (loaded) {
      tab.formSession = session;
      if (!session.fields.length) tab.form = null;
      if (runScripts) {
        tab.scriptsFailed = false;
        try {
          await session.startScripts();
        } catch (err) {
          console.warn(`Couldn't run the scripts of ${tab.name}`, err);
          tab.scriptsFailed = true;
        }
      }
      if (inspections.get(tab) !== seq || !tabs.includes(tab)) {
        if (tab.formSession === session) tab.formSession = undefined;
        session.close();
        return;
      }
    } else {
      session.close();
      tab.form = null;
    }
  }
  if (!tab.form) tab.formOpen = false;
  if (!tab.form && !tab.formSession?.scripts) closeForm(tab);
  // The form layer shows the fields: PDFium draws the pages without them
  viewer.setFormsDrawn(tab.id, !tab.formSession?.fields.length);
  if (activeId === tab.id) {
    renderRightRail(tab);
    renderScriptBar();
    renderFormPanel();
    renderSidePanel();
    syncFormLayer(tab, true);
  }
  // Once per file a session: not again each time it's opened or restored
  const key = tab.path ?? tab.name;
  if (opened && info.xfa && !formToastShown.has(key)) {
    formToastShown.add(key);
    // (the page can't fill one in, Fill a form can: its viewer reads XFA)
    const filler = signTools()
      .flatMap((g) => g.tools)
      .find((t) => t.id === 'form-filler');
    toast(
      `${tab.name} is an XFA form: fill it in with Fill a form`,
      filler && {
        label: 'Fill a form',
        onClick: () => void openToolOnDoc(tab, filler),
      },
      8000
    );
  }
  // (one sent to be signed: once it's known whether it came back)
  if (opened && !(tab.request && desktop?.requests)) sayFields(tab);
}

/** Says, once, that the document has fields to fill in */
function sayFields(tab: Tab): void {
  const key = tab.path ?? tab.name;
  if (
    !tab.formOpen &&
    !formToastShown.has(key) &&
    tab.formSession?.allowed &&
    tab.formSession.fields.some(fillable)
  ) {
    formToastShown.add(key);
    toast(`${tab.name} has form fields: click one to fill it in`, {
      label: 'Show fields',
      onClick: () => toggleFormPanel(tab, true),
    });
  }
}

/** The form layer (fields filled in on the page) over the shown document */
const formLayer = new FormLayer(viewer, {
  onSignature: () => {
    const tab = activeTab();
    if (!tab) return;
    toast('Sign this document with Fill & Sign', {
      label: 'Fill & Sign',
      onClick: () => useQuickTool(tab, 'sign'),
    });
  },
});
formLayer.setHighlight(getPrefs().highlightFields);

/** Shows the active document's fields on its pages, ready to fill in while
 *  selecting (not while an annotation tool, the hand or zoom is in use).
 *  `rebuilt`: the document's fields were read again */
function syncFormLayer(tab: Tab | undefined, rebuilt = false) {
  const show =
    tab &&
    activeId === tab.id &&
    !tab.loading &&
    !tab.blank &&
    !tab.fullTool &&
    tab.formSession?.pdf &&
    tab.formSession.fields.length
      ? tab.formSession
      : null;
  if (rebuilt && show) formLayer.show(null);
  formLayer.show(show);
  // Fields take clicks with Select and Hand (Hand fills in forms too),
  // not while zooming to a rectangle or drawing comments
  if (show && tab)
    formLayer.setInteractive(
      !tab.activeAnnot && viewer.mode(tab.id) !== 'marquee'
    );
}

/** A field was filled in: by the person (on the page or in the panel), by
 *  undo/redo, or by the document's scripts */
function onFormChange(tab: Tab, change: FormChange) {
  // Formatting when the document opened isn't a change to it
  if (change.origin !== 'open') {
    const last = tab.formUndo?.at(-1);
    if (
      change.origin === 'user' &&
      change.merge &&
      last?.name === change.name
    ) {
      // Still typing in the same field: one change, undone at once
      last.after = change.after;
      staleUndoCopy(tab);
    } else if (change.origin === 'user') {
      const batch = formBatches.get(tab);
      if (batch) change.group = batch.id;
      const first = !batch || !batch.pushed;
      tab.formUndo = [...(tab.formUndo ?? []), change].slice(-200);
      tab.formRedo = [];
      // (an import's changes are one step)
      if (first) {
        const field = change.name.split('.').pop() || change.name;
        pushStep(tab, {
          kind: 'form',
          name: batch ? batch.name : `Fill in “${field}”`,
        });
        if (batch) batch.pushed = true;
        renderUndo();
      }
    } else {
      // (the document's scripts, or undo: what follows from the step)
      staleUndoCopy(tab);
    }
    const wasDirty = isDirty(tab);
    tab.version++;
    if (!wasDirty) renderTabs();
    scheduleRecoveryCopy(tab);
    scheduleUndoCopy(tab);
  }
  if (activeId === tab.id) renderFormPanel();
}

/** Changes being made together in each tab (Import data): one step */
const formBatches = new WeakMap<
  Tab,
  { id: number; name: string; pushed: boolean }
>();
let formBatchIds = 0;

/** Ctrl+Z / Ctrl+Shift+Z for a form change (an import's changes all at
 *  once). False if there was none. */
async function stepForm(tab: Tab, action: 'undo' | 'redo'): Promise<boolean> {
  const from = action === 'undo' ? tab.formUndo : tab.formRedo;
  const session = tab.formSession;
  if (!from || !session) return false;
  const step = takeFormStep(from, action);
  if (!step) return false;
  const to = action === 'undo' ? 'formRedo' : 'formUndo';
  let done = false;
  for (const c of step.apply) {
    const value = action === 'undo' ? c.before : c.after;
    const f = session.field(c.name);
    // A radio button or an option can't be unchosen (in the document
    // PDFium keeps): passed over
    if (!f || (value === -1 && f.kind !== 'text' && f.kind !== 'checkbox'))
      continue;
    // As if filled in again, so what the scripts work out from it follows
    // (boxes sharing a name: the one that was ticked)
    const box = c.boxes && (action === 'undo' ? c.boxes.before : c.boxes.after);
    session.fill(
      c.name,
      value,
      'undo',
      box !== undefined && box >= 0 ? box : undefined
    );
    done = true;
  }
  // (kept in the order they were made, for the other way)
  if (done) tab[to] = [...(tab[to] ?? []), ...step.keep];
  return done;
}

/** Import data (the Form fields panel's More): a data file's values
 *  filled in, as one change Ctrl+Z takes back */
async function importFormData(tab: Tab) {
  const session = tab.formSession;
  if (!session) return;
  if (!session.allowed) {
    toast("This document doesn't allow its form to be filled in.");
    return;
  }
  let picked: Awaited<ReturnType<typeof pickFormData>>;
  try {
    picked = await pickFormData();
  } catch (err) {
    toast(`Couldn't read the data file: ${(err as Error).message ?? err}`);
    return;
  }
  if (!picked || tab.formSession !== session) return;
  await settleForms([tab]);
  formBatches.set(tab, {
    id: ++formBatchIds,
    name: `Import data from ${picked.file}`,
    pushed: false,
  });
  let result: { set: number; missing: string[] };
  try {
    result = session.importData(picked.fields);
    // (what the scripts work out from it comes in after)
    await new Promise((r) => setTimeout(r, 0));
  } finally {
    formBatches.delete(tab);
  }
  const { set, missing } = result;
  toast(
    !set
      ? `None of the fields in ${picked.file} are in this form.`
      : `Imported ${set} value${set === 1 ? '' : 's'} from ${picked.file}` +
          (missing.length
            ? ` (${missing.length} field${missing.length === 1 ? '' : 's'} not in this form)`
            : '')
  );
}

/** Export data (the Form fields panel's More) */
async function exportFormDataOf(tab: Tab) {
  const session = tab.formSession;
  if (!session) return;
  await settleForms([tab]);
  const fields = session.data();
  if (!fields.length) {
    toast('This form has no fields with values to export.');
    return;
  }
  await exportFormData(fields, tab.name, saveBlob);
}

/** Merge data files into spreadsheet (the Form fields panel's More) */
async function mergeFormDataFiles() {
  try {
    const n = await mergeFormData(saveBlob);
    if (n) toast(`Merged ${n} file${n === 1 ? '' : 's'} into a spreadsheet.`);
  } catch (err) {
    toast(`Couldn't merge the files: ${(err as Error).message ?? err}`);
  }
}

/* Form scripts ----------------------------------------------------------- */

/** The document closed or is read again: its form layer and scripts go */
function closeForm(tab: Tab) {
  if (formLayer.current === tab.formSession) formLayer.show(null);
  tab.formSession?.close();
  tab.formSession = undefined;
}

/** Scripts turned on or off in Preferences: the document is read again */
async function restartScripts(tab: Tab) {
  if (!tab.scripted || tab.loading || tab.blank) return;
  const bytes = await viewer.exportBytes(tab.id).catch((): null => null);
  if (!bytes || !tabs.includes(tab)) return;
  await inspectDoc(tab, bytes);
  if (activeId === tab.id) renderScriptBar();
}

/** app.alert() in a document's script: shown as the app's own dialog */
const scriptMessages = new WeakMap<Tab, Promise<unknown>>();
/** Messages waiting or showing, per tab */
const scriptMessagesShown = new WeakMap<Tab, Set<string>>();
function showScriptMessage(tab: Tab, message: string) {
  if (!message.trim()) return;
  // The same message again while it's still showing: once is enough
  // (pdf.js runs a document's "when opened" script twice)
  const shown = scriptMessagesShown.get(tab) ?? new Set<string>();
  scriptMessagesShown.set(tab, shown);
  if (shown.has(message)) return;
  shown.add(message);
  // One after another, never several at once
  const next = (scriptMessages.get(tab) ?? Promise.resolve())
    .then(() =>
      askDialog(
        tab.name,
        message,
        [{ label: 'OK', value: true, kind: 'primary' }],
        true
      )
    )
    .finally(() => shown.delete(message));
  scriptMessages.set(
    tab,
    next.catch(() => {})
  );
  return next;
}

/** Saving a document whose scripts show fields formatted: their values as
 *  typed go in (forms.ts, unformat) */
viewer.beforeExport = async (tabId) => {
  await tabs.find((t) => t.id === tabId)?.formSession?.settled();
};
viewer.exportFilter = (tabId, bytes) => {
  const raws = tabs.find((t) => t.id === tabId)?.formSession?.formatted();
  return raws?.size ? unformat(bytes, raws) : Promise.resolve(bytes);
};

/** The notice over a document with scripts (document JavaScript, actions
 *  when it opens, field or page actions): none of them run here */
function renderScriptBar(): void {
  const tab = activeTab();
  const show =
    !!tab?.scripted &&
    !tab.formSession?.scripts &&
    !tab.scriptDismissed &&
    !tab.loading &&
    !tab.blank;
  let bar = document.getElementById('script-bar');
  if (!show) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = h('div', { id: 'script-bar', role: 'status' });
    $('#doc-stage').append(bar);
  }
  // Scripts are off in Preferences, or couldn't be run
  const off = !getPrefs().runScripts;
  bar.replaceChildren(
    h(
      'span',
      {
        class: 'db-text',
        title:
          'Calculations, checks, pop-ups or other actions its author added will not happen.',
      },
      off
        ? 'This document has scripts, and form scripts are turned off.'
        : "This document's scripts couldn't be run."
    ),
    // (replaceChildren would show a false as text)
    ...(off
      ? [
          h(
            'button',
            {
              type: 'button',
              class: 'accent-btn db-reload',
              onClick: () => {
                setPrefs({ runScripts: true });
                for (const t of tabs) void restartScripts(t);
              },
            },
            'Turn on'
          ),
        ]
      : []),
    iconBtn(
      'close',
      'Dismiss',
      () => {
        tab.scriptDismissed = true;
        renderScriptBar();
      },
      'db-close'
    )
  );
}

function toggleFormPanel(tab: Tab, open = !tab.formOpen) {
  tab.formOpen = open && !!tab.form;
  // (one panel beside the document at a time)
  if (tab.formOpen) closeSidePanel(tab.id);
  if (activeId !== tab.id) return;
  renderFormPanel();
  renderRightRail(tab);
  // The panel narrows the document: zoom out if its page no longer fits
  const zoom = viewer.zoom(tab.id);
  const pageWidth = viewer.docInfo(tab.id)?.width;
  const room = $('#viewer-host').clientWidth - 96;
  if (tab.formOpen && zoom && pageWidth && room > 0 && pageWidth * zoom > room)
    viewer.setZoom(tab.id, room / pageWidth);
}

/** A tool's panel beside the document (tools/side-panels.ts): Layers,
 *  Attachments, Compare, the form being prepared. Where Form fields is, and
 *  instead of it or the viewer's own panels. */
function renderSidePanel(): void {
  const tab = activeTab();
  const id =
    tab && !tab.loading && !tab.blank ? openSidePanelId(tab.id) : undefined;
  const def = id ? sidePanel(id) : undefined;
  const stage = $('#doc-stage');
  stage.classList.toggle('has-side-panel', !!def);
  const old = document.getElementById('side-panel');
  if (!tab || !def) {
    old?.remove();
    return;
  }
  stage.style.setProperty('--side-panel-w', `${def.width ?? 300}px`);
  // Drawn again (after each change to the document): what had the focus
  // keeps it, so the keys go on working (moving a bookmark with Alt+↑ twice)
  const focused =
    old && old.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
  const body = h('div', { class: 'fp-body sp-body' });
  body.append(def.render(tab.id));
  // Drawn again: keep where it was scrolled to
  const scroll =
    old?.dataset.panel === def.id
      ? (old.querySelector('.sp-body')?.scrollTop ?? 0)
      : 0;
  const next = h(
    'aside',
    { id: 'side-panel', 'aria-label': def.label, 'data-panel': def.id },
    h(
      'div',
      { class: 'fp-head' },
      h('h2', {}, def.label),
      h(
        'div',
        { class: 'sp-actions' },
        ...(def.actions?.(tab.id) ?? []),
        iconBtn('close', 'Close', () => closeSidePanel(tab.id, def.id))
      )
    ),
    body
  );
  if (old) old.replaceWith(next);
  else stage.append(next);
  body.scrollTop = scroll;
  if (focused?.isConnected && document.activeElement !== focused)
    focused.focus({ preventScroll: true });
}

onSidePanelsChange((tabId) => {
  const tab = activeTab();
  if (!tab || tab.id !== tabId) return;
  if (openSidePanelId(tab.id)) {
    // One panel beside the document at a time
    if (tab.formOpen) {
      tab.formOpen = false;
      renderFormPanel();
    }
    if (viewer.activePanel(tab.id)) viewer.closePanel(tab.id);
  }
  renderSidePanel();
  renderRightRail(tab);
});

/** The form fields panel beside the document: the same fields as on the
 *  page, listed (filled in the same way: PDFium holds the values) */
function renderFormPanel(): void {
  const tab = activeTab();
  const session = tab?.formSession;
  const show =
    !!session?.fields.length && !!tab?.formOpen && !tab.loading && !tab.blank;
  $('#doc-stage').classList.toggle('has-form-panel', show);
  const panel = document.getElementById('form-panel');
  if (!show) {
    panel?.remove();
    return;
  }
  const allowed = session.allowed;
  // The same fields: only update the values (rebuilding would take the
  // focus away from the field being filled in)
  const key = [
    tab.id,
    allowed,
    ...session.fields.map((f) => `${f.name}:${f.kind}:${f.options.join('|')}`),
  ].join('\n');
  if (panel?.dataset.key === key) {
    for (const f of session.fields) syncPanelField(panel, f);
    return;
  }
  const rows = session.fields
    .filter((f) => f.kind !== 'button')
    .map((f, i) => panelRow(tab, session, f, i, allowed));
  const highlight = h('input', {
    type: 'checkbox',
    id: 'fp-highlight',
    checked: getPrefs().highlightFields,
  });
  highlight.addEventListener('change', () => {
    setPrefs({ highlightFields: highlight.checked });
    formLayer.setHighlight(highlight.checked);
  });
  // The form data commands (Prepare form ▸ More)
  const more: HTMLElement = iconBtn('more', 'More', () =>
    showMenu(more, [
      {
        label: 'Import data…',
        disabled: !allowed,
        onClick: () => void importFormData(tab),
      },
      { label: 'Export data…', onClick: () => void exportFormDataOf(tab) },
      { divider: true },
      {
        label: 'Merge data files into spreadsheet…',
        onClick: () => void mergeFormDataFiles(),
      },
    ])
  );
  more.setAttribute('aria-haspopup', 'menu');
  more.classList.add('fp-more');
  const next = h(
    'aside',
    { id: 'form-panel', 'aria-label': 'Form fields' },
    h(
      'div',
      { class: 'fp-head' },
      h('h2', {}, 'Form fields'),
      h(
        'div',
        { class: 'fp-actions' },
        more,
        iconBtn('close', 'Close', () => toggleFormPanel(tab, false))
      )
    ),
    h(
      'div',
      { class: 'fp-body' },
      h(
        'div',
        { class: 'fp-field is-check fp-option' },
        highlight,
        h('label', { for: 'fp-highlight' }, 'Highlight fields on the page')
      ),
      !allowed &&
        h(
          'p',
          { class: 'muted' },
          "This document doesn't allow its form to be filled in."
        ),
      ...rows
    )
  );
  next.dataset.key = key;
  if (panel) panel.replaceWith(next);
  else $('#doc-stage').append(next);
  for (const f of session.fields) syncPanelField(next, f);
}

/** One field in the form panel */
function panelRow(
  tab: Tab,
  session: FormSession,
  f: LiveField,
  i: number,
  allowed: boolean
): HTMLElement {
  const id = `fp-field-${i}`;
  const disabled = f.readOnly || !allowed;
  const note = f.readOnly
    ? h('small', {}, ' (read-only)')
    : f.required
      ? h('small', {}, ' (required)')
      : null;
  const first = f.widgets[0];
  const page = first
    ? h(
        'button',
        {
          type: 'button',
          class: 'fp-page',
          // Tab goes from field to field
          tabindex: '-1',
          title: `Go to page ${first.pageIndex + 1}`,
          onClick: () => viewer.goToPage(tab.id, first.pageIndex + 1),
        },
        `p. ${first.pageIndex + 1}`
      )
    : null;
  // (through the document's scripts, as on the page)
  const set = (value: FieldState): void => session.fill(f.name, value);
  const label = (forId: string) => h('label', { for: forId }, f.label, note);

  if (f.kind === 'checkbox') {
    const input = h('input', {
      type: 'checkbox',
      id,
      disabled,
      'data-field': f.name,
    });
    input.addEventListener('change', () => set(input.checked));
    return h('div', { class: 'fp-field is-check' }, input, label(id), page);
  }
  if (f.kind === 'radio') {
    const group = h(
      'div',
      { class: 'fp-radios', role: 'radiogroup', 'aria-label': f.label },
      ...f.options.map((o, n) => {
        const rid = `${id}-${n}`;
        const input = h('input', {
          type: 'radio',
          id: rid,
          name: id,
          disabled,
          'data-field': f.name,
          'data-index': String(n),
        });
        input.addEventListener('change', () => {
          if (input.checked) set(n);
        });
        return h(
          'div',
          { class: 'fp-field is-check' },
          input,
          h('label', { for: rid }, o)
        );
      })
    );
    return h(
      'div',
      { class: 'fp-field' },
      h('span', { class: 'fp-label' }, f.label, note),
      page,
      group
    );
  }
  if (f.kind === 'signature') {
    return h(
      'div',
      { class: 'fp-field' },
      h('span', { class: 'fp-label' }, f.label),
      page,
      h(
        'button',
        {
          type: 'button',
          class: 'pill-btn fp-sign',
          onClick: () => useQuickTool(tab, 'sign'),
        },
        'Sign with Fill & Sign'
      )
    );
  }
  if (f.kind === 'dropdown' || f.kind === 'list') {
    const select = h(
      'select',
      { class: 'pref-select fp-select', id, disabled, 'data-field': f.name },
      h('option', { value: '-1', disabled: true }, 'Choose…'),
      ...f.options.map((o, n) => h('option', { value: String(n) }, o))
    );
    select.addEventListener('change', () => set(Number(select.value)));
    return h('div', { class: 'fp-field' }, label(id), page, select);
  }
  const input = h(f.multiline ? 'textarea' : 'input', {
    class: 'dlg-input',
    id,
    disabled,
    type: f.multiline ? undefined : f.password ? 'password' : 'text',
    maxlength: f.maxLength,
    rows: f.multiline ? 3 : undefined,
    'data-field': f.name,
  });
  input.addEventListener('change', () => set(input.value));
  return h('div', { class: 'fp-field' }, label(id), page, input);
}

/** A field's control in the panel showing its value (not while it's being
 *  filled in) */
function syncPanelField(panel: HTMLElement, f: LiveField) {
  const controls = panel.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >(`[data-field="${CSS.escape(f.name)}"]`);
  for (const c of controls) {
    if (c === document.activeElement) continue;
    if (c instanceof HTMLSelectElement)
      c.value = String(typeof f.value === 'number' ? f.value : -1);
    else if (c instanceof HTMLInputElement && c.type === 'checkbox')
      c.checked = f.value === true;
    else if (c instanceof HTMLInputElement && c.type === 'radio')
      c.checked = f.value === Number(c.dataset.index);
    else c.value = typeof f.value === 'string' ? f.value : '';
  }
}

/** Before a document is saved, printed, exported or closed: leave the field
 *  being filled in (on the page or in the panel), so what was typed goes
 *  in, and wait for it. Ctrl+S right after typing would save without it. */
async function settleForms(list: Tab[]): Promise<void> {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.closest('#form-panel'))
    field.blur();
  formLayer.commit();
  await Promise.all(list.map((t) => t.formSession?.settled()));
  // Custom tools put their work in progress into the document first
  for (const t of list)
    for (const fn of [...(beforeExportFns.get(t.id) ?? [])]) {
      try {
        await fn();
      } catch (err) {
        console.error(err);
      }
    }
}

/** Show the version of a tab's file that's on disk now (asks first if there
 *  are unsaved changes; see refreshIfChanged) */
async function reloadFromDisk(tab: Tab): Promise<void> {
  if (!tab.path || !desktop) return;
  const data = await desktop.readFile(tab.path).catch((): null => null);
  if (!data) {
    toast(`${tab.name} is no longer available`);
    tab.diskChanged = undefined;
    renderDiskBar();
    return;
  }
  await refreshIfChanged(tab, await fromDisk(desktop, data, tab.name));
}

/** Before saving over a tab's file: if another app saved it since this tab
 *  read it, saving would lose that version, so ask */
async function confirmOverwrite(tab: Tab): Promise<'save' | 'copy' | 'cancel'> {
  const was = await tab.diskHash;
  let now: string | null | undefined;
  try {
    now = tab.path
      ? await desktop?.fileHash?.(tab.path)
      : tab.handle
        ? await fingerprint(await tab.handle.getFile())
        : undefined;
  } catch {
    now = undefined;
  }
  if (!was || !now || was === now) return 'save';
  if (activeId !== tab.id) activate(tab.id);
  return askDialog<'save' | 'copy' | 'cancel'>(
    `A newer version of ${tab.name} is on disk`,
    'Another app saved this file after you opened it here. Saving now replaces that version with yours.',
    [
      { label: 'Cancel', value: 'cancel', kind: 'secondary' },
      { label: 'Save as a copy…', value: 'copy', kind: 'secondary' },
      { label: 'Replace it', value: 'save', kind: 'primary' },
    ],
    'cancel'
  );
}

/** Where a file was left last time, if that's wanted */
async function lastView(
  source: FileSource,
  recentId?: string
): Promise<DocView | undefined> {
  if (!getPrefs().restoreView || (!source.path && !recentId)) return undefined;
  const entry = (await listRecent()).find((r) =>
    source.path ? r.path === source.path : r.id === recentId
  );
  return entry?.view;
}

/** Saves where a document is (page, zoom) after it changes: at most every
 *  800 ms while scrolling, and straight away when its tab closes or the app
 *  quits (see flushView) */
const viewTimers = new Map<string, ReturnType<typeof setTimeout>>();
function noteView(tab: Tab) {
  if (!tab.tracksView || !tab.recentId || viewTimers.has(tab.id)) return;
  viewTimers.set(
    tab.id,
    setTimeout(() => {
      viewTimers.delete(tab.id);
      void saveView(tab);
    }, 800)
  );
}

function saveView(tab: Tab): Promise<void> | undefined {
  const zoom = viewer.zoom(tab.id);
  const page = viewer.pageInfo(tab.id)?.current;
  if (!tab.tracksView || !tab.recentId || !zoom || !page) return undefined;
  const { layout, cover } = viewer.pageDisplay(tab.id);
  return updateRecent(tab.recentId, { view: { page, zoom, layout, cover } });
}

/** Save a pending view change now (before the document goes away) */
function flushView(tab: Tab): Promise<void> | undefined {
  if (!viewTimers.has(tab.id)) return undefined;
  clearTimeout(viewTimers.get(tab.id));
  viewTimers.delete(tab.id);
  return saveView(tab);
}

/** Recovery copy of a document that isn't on disk yet; returns its id */
async function keepRecoveryCopy(file: File): Promise<string | undefined> {
  const recovery = desktop?.recovery;
  if (!recovery) return undefined;
  try {
    const id = crypto.randomUUID();
    const kept = await handOver(desktop!, file, (data) =>
      recovery.save(id, file.name, data)
    );
    return kept ? id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Unsaved edits (annotations, form fields, page changes…) are copied to the
 * recovery folder a few seconds after the latest change, so a crash can't
 * lose them: recoverUnsaved reopens them at the next launch. Saving or
 * discarding the document deletes its copy (saveDoc, closeTab).
 */
const RECOVERY_DELAY_MS = 4000;
/** (a large document's copy takes seconds to make: not after every change) */
const recoveryDelay = (tab: Tab) =>
  Math.min(60000, Math.max(1, baseSize(tab) / LARGE_BYTES) * RECOVERY_DELAY_MS);
const recoveryTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleRecoveryCopy(tab: Tab) {
  if (!desktop?.recovery || tab.blank || !isDirty(tab)) return;
  clearTimeout(recoveryTimers.get(tab.id));
  recoveryTimers.set(
    tab.id,
    setTimeout(() => void writeRecoveryCopy(tab), recoveryDelay(tab))
  );
}

function cancelRecoveryCopy(tab: Tab) {
  clearTimeout(recoveryTimers.get(tab.id));
  recoveryTimers.delete(tab.id);
}

/** "Report.pdf" -> "Report (Recovered).pdf" */
const recoveredName = (name: string) =>
  name.replace(/(\.pdf)?$/i, ' (Recovered)$1');

async function writeRecoveryCopy(tab: Tab) {
  recoveryTimers.delete(tab.id);
  const recovery = desktop?.recovery;
  if (!recovery || !tabs.includes(tab) || !isDirty(tab)) return;
  // Busy: try again shortly
  if (tab.loading || tab.pageBusy) return scheduleRecoveryCopy(tab);
  const bytes =
    (lastUndoCopy.get(tab)?.version === tab.version
      ? lastUndoCopy.get(tab)!.bytes
      : null) ?? (await viewer.exportBytes(tab.id).catch((): null => null));
  if (!bytes || !tabs.includes(tab) || !isDirty(tab)) return;
  const id = (tab.recoveryId ??= crypto.randomUUID());
  // A file from disk comes back beside the original, not over it
  const name = tab.path || tab.handle ? recoveredName(tab.name) : tab.name;
  await handOver(desktop!, bytes, (data) =>
    recovery.save(id, name, data)
  ).catch(() => false);
  // Saved or closed while it was being copied: the copy isn't wanted
  if (!tabs.includes(tab) || tab.recoveryId !== id || !isDirty(tab))
    void recovery.delete(id);
}

/** Unsaved documents left by a crash: reopen them, still unsaved. One that
 *  can't be read or opened now keeps its copy for the next start (the shell
 *  removes old ones). Returns how many came back. */
async function recoverUnsaved(
  found: { id: string; name: string }[]
): Promise<number> {
  const recovery = desktop?.recovery;
  if (!recovery) return 0;
  let reopened = 0;
  for (const r of found) {
    const data = await recovery.read(r.id).catch((): null => null);
    if (!data) continue;
    const file = await fromDisk(desktop!, data, r.name).catch((): null => null);
    if (!file) continue;
    const tab = await openDocument(file, {}, undefined, undefined, {
      recoveryId: r.id,
    });
    if (tab) reopened++;
  }
  if (reopened)
    toast(
      reopened === 1
        ? 'Recovered 1 document with unsaved changes'
        : `Recovered ${reopened} documents with unsaved changes`
    );
  return reopened;
}

/** The last session's tabs, then unsaved documents left by a crash. Those
 *  end up in front, so the session's own front tab doesn't load meanwhile:
 *  it's often the same file, and two of 500 MB at once can take all the
 *  memory there is. */
async function comeBack() {
  const found =
    (await desktop?.recovery
      ?.list()
      .catch((): { id: string; name: string }[] => [])) ?? [];
  const waiting = await restoreSession(found.length > 0);
  const reopened = await recoverUnsaved(found);
  if (waiting && !reopened && activeId === 'home' && tabs.includes(waiting))
    activate(waiting.id);
}

/** A file the shell sent (opened from the system, or with a second start) */
async function openReceived(f: DesktopFile) {
  let file: File;
  try {
    file = await fromDisk(desktop!, f.data, f.name);
  } catch (err) {
    couldntOpen(f.name, err);
    return;
  }
  await openDocument(file, { path: f.path });
}

async function openFiles(files: File[]) {
  const pdfs = files.filter(isPdf);
  const others = files.filter((f) => !isPdf(f));
  for (const f of pdfs) await openDocument(f);
  if (others.length) {
    const tool = toolForFile(others[0]) ?? getTool('image-to-pdf');
    if (tool) void openToolOnDoc(newWorkspace(tool.name), tool, others);
  }
}

/* ------------------------------------------------------------------ */
/* Tool frames                                                         */
/* ------------------------------------------------------------------ */

const frameTools = new Set<FrameTool>();
/** Tool pages run on their own origin in the desktop app (see origins.ts) */
const TOOLS_ORIGIN = toolsOrigin();

/** The tool frame a message came from, if it really came from one */
function frameToolFor(e: MessageEvent): FrameTool | undefined {
  if (e.origin !== TOOLS_ORIGIN || !e.source) return undefined;
  return [...frameTools].find((t) => t.frame.contentWindow === e.source);
}

function postToFrame(ft: FrameTool, message: unknown) {
  ft.frame.contentWindow?.postMessage(message, TOOLS_ORIGIN);
}

function createFrameTool(
  tool: AppTool,
  files: File[],
  owner: string
): FrameTool {
  const src = new URL(
    tool.href!,
    TOOLS_ORIGIN === location.origin ? location.href : `${TOOLS_ORIGIN}/`
  );
  // Whether it's in the side panel or the document area, the theme, and
  // whether a document is on its way (so the page lays out for it at once)
  src.searchParams.set('embed', tool.full ? 'full' : 'panel');
  src.searchParams.set('theme', getThemePref());
  if (files.length) src.searchParams.set('doc', '1');
  const frame = h('iframe', {
    class: 'tool-frame',
    src: src.href,
    title: tool.name,
    // A cross-origin frame needs these delegated: cross-origin isolation
    // (SharedArrayBuffer for the multi-threaded engines), clipboard, full
    // screen, and the installed fonts (Edit a PDF's "System fonts")
    allow:
      'cross-origin-isolated; clipboard-read; clipboard-write; fullscreen; local-fonts',
  });
  // Until the tool is ready (and has the document it was opened with), it
  // stays hidden behind a loading message: otherwise its page would show,
  // for a frame or two, before it's styled or while its upload box is
  // still empty
  const body = h(
    'div',
    { class: 'frame-body is-loading' },
    frame,
    h(
      'div',
      { class: 'frame-loading', role: 'status' },
      `Opening ${tool.name}…`
    )
  );
  const reveal = () => {
    clearTimeout(timer);
    body.classList.remove('is-loading');
  };
  const timer = setTimeout(reveal, REVEAL_TIMEOUT_MS);
  const ft: FrameTool = {
    tool,
    frame,
    files,
    owner,
    reveal,
    el: h('div', { class: 'frame-wrap' }, body),
  };
  ft.el.dataset.owner = owner;
  frameTools.add(ft);
  return ft;
}

/** Longest a tool stays hidden waiting to say it's ready */
const REVEAL_TIMEOUT_MS = 8000;

function disposeFrameTool(ft?: FrameTool | NativeTool | CustomPanelTool) {
  if (!ft) return;
  if ('native' in ft) ft.dispose();
  else frameTools.delete(ft);
  ft.el.remove();
}

/**
 * What a tool page asks the shell for because it can't reach the desktop
 * bridge itself (see origins.ts): answered for every tool page of ours, the
 * hidden pages native tools drive (tools/engine.ts) as well as frame tools.
 * Returns whether the message was one of these.
 */
async function answerToolService(e: MessageEvent): Promise<boolean> {
  const type: unknown = e.data?.type;
  if (type !== 'acro:html-to-pdf' && type !== 'acro:system-roots') return false;
  if (e.origin !== TOOLS_ORIGIN || !e.source) return true;
  const frame = [...document.querySelectorAll('iframe')].find(
    (f) => f.contentWindow === e.source
  );
  if (!frame) return true;
  const reply = (message: unknown) =>
    frame.contentWindow?.postMessage(message, TOOLS_ORIGIN);
  if (type === 'acro:html-to-pdf') {
    if (typeof e.data.html !== 'string') return true;
    // Markdown/HTML export: laid out by the desktop app's print engine
    const result = desktop?.htmlToPdf
      ? await desktop.htmlToPdf(e.data.html).catch((): null => null)
      : null;
    reply({
      type: 'acro:html-to-pdf',
      id: e.data.id,
      data: result?.ok ? result.data : null,
    });
  } else {
    // Validate signatures ▸ trust the system's root certificates
    const res = desktop?.certs
      ? await desktop.certs
          .roots()
          .catch(() => ({ ok: false, certs: [] as string[] }))
      : { ok: false, certs: [] as string[] };
    reply({
      type: 'acro:system-roots',
      id: e.data.id,
      certs: res.certs.map((c) =>
        Uint8Array.from(atob(c), (ch) => ch.charCodeAt(0))
      ),
    });
  }
  return true;
}

window.addEventListener('message', async (e: MessageEvent) => {
  if (await answerToolService(e)) return;
  const ft = frameToolFor(e);
  if (!ft) return;
  if (e.data?.type === 'acro:ready') {
    // The theme may have changed since the frame's URL was made
    postToFrame(ft, { type: 'acro:theme', pref: getThemePref() });
    // (as copies in memory: the page's process may not read a picked
    // file's path; see inMemory)
    if (ft.files.length)
      void Promise.all(ft.files.map(inMemory)).then(
        (files) => postToFrame(ft, { type: 'acro:load-files', files }),
        (err: unknown) => console.error('Tool files:', err)
      );
    else ft.reveal();
  } else if (e.data?.type === 'acro:files-loaded') {
    ft.reveal();
  } else if (e.data?.type === 'acro:dirty') {
    ft.dirty = !!e.data.dirty;
  } else if (
    e.data?.type === 'acro:script-alert' &&
    typeof e.data.message === 'string'
  ) {
    const owner = tabs.find((t) => t.id === ft.owner);
    if (owner) void showScriptMessage(owner, e.data.message);
  } else if (e.data?.type === 'acro:close-tool') {
    // The tool's own Close or Back went to BentoPDF's home page: close the
    // tool, as the shell's Close does (it has nothing left to lose)
    const tab = tabs.find((t) => t.panelTool === ft || t.fullTool === ft);
    if (!tab) return;
    disposeFrameTool(ft);
    if (tab.fullTool === ft) {
      tab.fullTool = undefined;
      renderDocChrome(tab);
    } else {
      tab.panelTool = undefined;
      renderLeftPanel(tab);
    }
  } else if (e.data?.type === 'acro:print-document') {
    if (document.querySelector('.dlg-backdrop')) return;
    // A viewer inside the tool sends the document it shows (what was filled
    // in or signed there); otherwise the workspace's open document prints
    const data = e.data.data;
    if (data instanceof Uint8Array && desktop?.printers && desktop.printPages) {
      const owner = tabs.find((t) => t.id === ft.owner);
      const name =
        typeof e.data.name === 'string' && e.data.name
          ? e.data.name
          : (owner?.name ?? 'Document.pdf');
      openPrintDialog(name, 1, data);
    } else void printActiveDoc();
  } else if (e.data?.type === 'acro:download' && e.data.blob instanceof Blob) {
    const blob = e.data.blob;
    const name = uniqueTabName(String(e.data.name || 'download'));
    if (isPdf({ name, type: blob.type })) {
      const file = new File([blob], name, { type: 'application/pdf' });
      const owner = tabs.find((t) => t.id === ft.owner);
      if (owner?.blank && !owner.batch) {
        // A workspace tool (Combine, Create PDF…) made its first document:
        // show it right there, with the tools sidebar.
        disposeFrameTool(owner.panelTool);
        disposeFrameTool(owner.fullTool);
        owner.panelTool = owner.fullTool = undefined;
        const tab = await openDocument(file, {}, undefined, owner, {});
        if (tab) savePrompt(tab, `Created ${name}. It isn't saved yet`);
        // (it couldn't be shown: it's saved instead, not lost)
        else saveBlob(blob, name);
        return;
      }
      const tab = await openDocument(file, {}, undefined, undefined, {});
      if (tab)
        savePrompt(tab, `Opened ${name} in a new tab. It isn't saved yet`);
      else saveBlob(blob, name);
    } else {
      saveBlob(blob, name);
      toast(`Saved ${name}`);
    }
  }
});

/** Toast for a new document that isn't on disk yet, with a Save button */
function savePrompt(tab: Tab, message: string) {
  toast(message, {
    label: 'Save',
    onClick: () => {
      if (tabs.includes(tab)) void saveDoc(tab);
    },
  });
}

/** "report.pdf" -> "report (1).pdf" if a tab already uses that name */
function uniqueTabName(name: string) {
  const taken = new Set(tabs.map((t) => t.name));
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [base, ext] =
    dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 1; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Files being saved through a dialog, by their address: told whether they
 *  were saved */
const savingBlobs = new Map<string, (saved: boolean) => void>();
desktop?.onDownloadDone?.((url, saved) => {
  savingBlobs.get(url)?.(saved);
  savingBlobs.delete(url);
});

/** Saves a file: the desktop app asks where. false: cancelled (a browser
 *  doesn't say) */
function saveBlob(blob: Blob, name: string): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  const done = new Promise<boolean>((resolve) => {
    if (desktop?.onDownloadDone) savingBlobs.set(url, resolve);
    else resolve(true);
  });
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return done;
}

/** "Create PDF from…" converters take other file types, never the open PDF */
const isCreateTool = (tool: AppTool) =>
  !!catalogGroups
    .find((g) => g.name === 'Create a PDF')
    ?.tools.some((t) => t.id === tool.id);

/** Tools that can start without a PDF (they pick their own files) */
const STARTS_EMPTY = new Set([
  'merge-pdf',
  'alternate-merge',
  'overlay-pdf',
  'compare-pdfs',
  'pdf-to-zip',
  'pdf-workflow',
  'form-creator',
  'pdf-multi-tool',
  'organize-pdf',
  'wasm-settings',
]);
const startsEmpty = (tool: AppTool) =>
  isCreateTool(tool) || STARTS_EMPTY.has(tool.id);

declare const __PAPERWING_MULTI_FILE_PAGES__: string[];
const MULTI_FILE_PAGES = new Set(__PAPERWING_MULTI_FILE_PAGES__);

/** A tool that works on several PDFs in one go (not the full-page editors) */
const acceptsMany = (tool: AppTool) =>
  !!tool.href &&
  !tool.full &&
  MULTI_FILE_PAGES.has(tool.href.split('/').pop() || '');

/** Ask for PDFs, open the first into the workspace, then run the tool on it.
 *  Picking several for a tool that takes many runs it on all of them. */
async function pickThenRun(tab: Tab, tool: AppTool): Promise<boolean> {
  const picked = await pickFiles();
  if (!picked.length) return false;
  // Several PDFs for a tool that takes many: run it on all of them at once
  if (picked.length > 1 && acceptsMany(tool) && tab.blank) {
    tab.batch = true;
    mountTool(
      tab,
      tool,
      picked.map((p) => p.file)
    );
    return true;
  }
  const [first, ...rest] = picked;
  await openDocument(
    first.file,
    { handle: first.handle, path: first.path },
    undefined,
    tab
  );
  for (const r of rest)
    await openDocument(r.file, { handle: r.handle, path: r.path });
  // (the picked file may not have opened: its tab is gone then)
  if (!tabs.includes(tab)) return false;
  const target = tab.blank ? activeDoc() : tab;
  if (target && !target.loading) {
    activate(target.id);
    await openToolOnDoc(target, tool);
  }
  return true;
}

/** Show a tool in a tab: options in the side panel, or the document area
 *  for tools that need a full canvas (the tools sidebar stays put). */
function mountTool(tab: Tab, tool: AppTool, files: File[]) {
  if (tool.full) {
    disposeFrameTool(tab.fullTool);
    const ft = createFrameTool(tool, files, tab.id);
    const head = h(
      'div',
      { class: 'full-head' },
      toolIcon(tool.icon, tool.color, 20),
      h('span', { class: 'fh-title' }, tool.name),
      h('span', { class: 'fh-file' }, tab.blank ? '' : tab.name),
      h(
        'button',
        {
          type: 'button',
          class: 'pill-btn',
          onClick: (): void => void closeFullTool(tab),
        },
        'Close'
      )
    );
    ft.el.prepend(head);
    // (only the active tab's tool shows)
    ft.el.hidden = tab.id !== activeId;
    $('#tool-full').append(ft.el);
    tab.fullTool = ft;
    // (a small window's panel would float over it)
    if (smallWindow.matches) tab.panelOpen = false;
  } else {
    disposeFrameTool(tab.panelTool);
    tab.panelTool = createFrameTool(tool, files, tab.id);
    tab.panelTool.el.removeAttribute('data-owner');
    tab.panelOpen = true;
  }
  if (tab.blank) tab.name = tool.name;
  renderTabs();
  renderDocChrome(tab);
}

/** Opens a native tool in the left panel (see NativeTool) */
/** Listeners of custom tools: the document was replaced, the page changed */
const docChangedFns = new Map<string, Set<(places?: number[]) => void>>();
const pageFns = new Map<string, Set<(page: number) => void>>();
const beforeExportFns = new Map<string, Set<() => Promise<void> | void>>();
/** Custom tools with work of their own to put into the document before its
 *  pages are moved, added or removed */
const beforePagesFns = new Map<string, Set<() => Promise<void> | void>>();
function listen<T>(map: Map<string, Set<T>>, tabId: string, fn: T) {
  let set = map.get(tabId);
  if (!set) map.set(tabId, (set = new Set()));
  set.add(fn);
  return (): void => void set.delete(fn);
}

/** Tabs edited with Annotate & draw (saved as BentoPDF's editor saves) */
const annotatedTabs = new Set<string>();

/** askDialog for tools (their choices' kind defaults to the accent) */
const toolAsk = <T>(
  title: string,
  message: string,
  choices: { label: string; value: T; kind?: DialogButton<T>['kind'] }[],
  cancel: T
): Promise<T> =>
  askDialog(
    title,
    message,
    choices.map((c) => ({ ...c, kind: c.kind ?? 'primary' })),
    cancel
  );

/** A custom tool with work not applied may ask before it goes */
async function mayCloseCustomTool(tab: Tab): Promise<boolean> {
  const pt = tab.panelTool;
  if (!pt || !('custom' in pt) || !pt.mounted.canClose) return true;
  return pt.mounted.canClose();
}

/* Applied redactions as an Undo step. The viewer can't take a redaction
   back once it's applied (the text under it is gone from the page, and it
   drops the marks' own steps), so the viewer hands over the document as it
   was just before (viewer.onRedactionApply), from wherever they're applied:
   the mark's own menu or the Redactions panel. Applying them is a document
   step: Ctrl+Z shows that version again, the marks pending as they were. */
viewer.onRedactionApply = (tabId, beforeP, applied, all) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;
  tab.committing = (tab.committing ?? 0) + 1;
  const marks = pendingMarks(tabId);
  // (in the undo queue from the start: Undo pressed before this step is
  // there would take back the one before it, the marks being made, and
  // leave the text with no mark on it)
  void queueUndo(tab, async () => {
    let ok = false;
    try {
      await applied;
      ok = true;
      // Marks that came in the file have no steps in the viewer's history,
      // so nothing else says the document changed: saved or shared as
      // unchanged, it would be the file as it was, the text still in it
      noteChanged(tab);
    } catch {
      /* not applied: nothing to undo */
    }
    // (the viewer's own history changes for it come just after)
    await new Promise((r) => setTimeout(r, 50));
    tab.committing = Math.max(0, (tab.committing ?? 1) - 1);
    if (!ok || !tabs.includes(tab)) return;
    const left = new Set(pendingMarks(tabId).map((m) => m.id));
    const redacted = marks
      .filter((m) => !left.has(m.id))
      .map((m) => m.text ?? '');
    const before = await beforeP;
    const after = await viewer.exportBytes(tab.id).catch((): null => null);
    if (!tabs.includes(tab)) return;
    if (!before || !after) {
      (tab.redacted ??= []).push(...redacted);
      return;
    }
    // The steps before it become versions (the viewer dropped some of
    // them), so only steps after it are the viewer's to undo
    await freezeLiveSteps(tab, before);
    tab.formUndo = [];
    tab.formRedo = [];
    pushStep(tab, {
      kind: 'doc',
      name: all ? 'Apply redactions' : 'Apply redaction',
      before,
      after,
      samePages: true,
      redacted,
    });
    tab.base = after;
    tab.viewerStale = true;
    renderUndo();
  });
};

/** The text under the marks applied since the document was opened (not
 *  those taken back) */
async function redactedText(tab: Tab): Promise<string[]> {
  // (an Apply just made is a step once the queue gets to it)
  await queueUndo(tab, () => Promise.resolve());
  return [
    ...(tab.redacted ?? []),
    ...(tab.edits ?? []).flatMap((step) => step.redacted ?? []),
  ];
}

/** Opens a tool Paperwing builds itself (tools/custom.ts) */
function mountCustomTool(
  tab: Tab,
  tool: AppTool,
  def: CustomTool,
  files: File[] = []
) {
  disposeFrameTool(tab.panelTool);
  if (def.id === 'edit-pdf') {
    annotatedTabs.add(tab.id);
  }
  const engines: Promise<ToolEngine>[] = [];
  const unsubs: (() => void)[] = [];
  let area: HTMLElement | null = null;
  let disposed = false;
  let areaWatch: MutationObserver | null = null;
  const host: CustomToolHost = {
    tabId: tab.id,
    viewer,
    docName: () => (tab.blank ? '' : tab.name),
    isBlank: () => tab.blank,
    pageCount: () => tab.page.total,
    currentPage: () => tab.page.current || 1,
    goToPage: (page) => viewer.goToPage(tab.id, page),
    pageSizes: () => viewer.pageSizes(tab.id),
    exportDoc: () => exportDoc(tab, `use ${tool.name} on`),
    exportCopy: () => exportCopy(tab, `use ${tool.name} on`, 'continue'),
    cleanToSend: () => cleanToSend(tab),
    mayExport: () => redactFirst(tab, 'export'),
    apply: async (change, done, failed, page) => {
      const ok = await changePages(
        tab,
        change,
        page ?? (tab.page.current || 1),
        done,
        true,
        failed
      );
      // (no toast: the Undo button's list names the step by the tool)
      const step = tab.edits?.at(-1);
      if (ok && !done?.trim() && step?.kind === 'doc') {
        step.name = tool.name;
        renderUndo();
      }
      return ok;
    },
    openNew: async (file, message) => {
      const name = uniqueTabName(file.name);
      const opened = await openDocument(
        new File([file], name, { type: 'application/pdf' }),
        {},
        undefined,
        undefined,
        {}
      );
      if (opened)
        savePrompt(
          opened,
          message ?? `${name} opened in a new tab. It isn't saved yet`
        );
      return !!opened;
    },
    saveFile: (blob, name) => saveBlob(blob, name),
    dragPages: (source, start, onEnd) =>
      new PageDrag({ ...source, tabId: tab.id }, start, onEnd),
    openDocuments: () =>
      tabs
        .filter((t) => !t.blank && !t.loading)
        .map((t) => ({
          id: t.id,
          name: t.name,
          path: t.path,
          bytes: async () => {
            if (!(await redactFirst(t, 'export')))
              throw new Error("It has redaction marks that aren't applied.");
            return exportCopy(t, `use ${tool.name} on`, 'export');
          },
        })),
    openMany: async (list) => {
      let opened = 0;
      for (const file of list) {
        const t = await openDocument(
          new File([file], uniqueTabName(file.name), {
            type: 'application/pdf',
          }),
          {},
          undefined,
          undefined,
          {}
        );
        if (t) opened++;
      }
      // (back to the tool, whose summary says what opened)
      if (tabs.includes(tab)) activate(tab.id);
      return opened;
    },
    toast: (message, action, showFor) => toast(message, action, showFor),
    error: (message) => errorToast(message, `${tool.id}: ${message}`),
    ask: (title, message, choices, cancel) =>
      askDialog(
        title,
        message,
        choices.map((c) => ({ ...c, kind: c.kind ?? 'primary' })),
        cancel
      ),
    popover: (anchor, content) => {
      showPopover(anchor, content);
      const mine = closePopover;
      return () => {
        if (closePopover === mine) closePopover?.();
      };
    },
    closePopover: () => closePopover?.(),
    openHere: async (file) => {
      if (!tab.blank || !tabs.includes(tab)) return false;
      const opened = await openDocument(file, {}, undefined, tab);
      return !!opened && opened === tab && tab.panelTool === ct;
    },
    openNewWithTool: async (file, message) => {
      const name = uniqueTabName(file.name);
      const opened = await openDocument(
        new File([file], name, { type: 'application/pdf' }),
        {},
        undefined,
        undefined,
        {}
      );
      if (!opened) return;
      savePrompt(
        opened,
        message ?? `${name} opened in a new tab. It isn't saved yet`
      );
      // This tool goes (and its empty workspace with it)
      if (tab.panelTool === ct) {
        disposeFrameTool(tab.panelTool);
        tab.panelTool = undefined;
      }
      if (tab.blank && tabs.includes(tab)) closeTab(tab.id);
      activate(opened.id);
      await openToolOnDoc(opened, tool);
    },
    initialFiles: () => [...files],
    pageSelection: () => tabSelection(tab).get(),
    setPageSelection: (pages) => setPageSelection(tab, pages),
    onPageSelection: (fn) => {
      const off = listen(pageSelFns, tab.id, fn);
      unsubs.push(off);
      return off;
    },
    onBeforeExport: (fn) => {
      const off = listen(beforeExportFns, tab.id, fn);
      unsubs.push(off);
      return off;
    },
    requestSent: (id) => {
      tab.sentRequest = id;
    },
    openTool: async (id) => {
      const next = getTool(id);
      if (next && tabs.includes(tab)) await openToolOnDoc(tab, next);
    },
    onBeforePages: (fn) => {
      const off = listen(beforePagesFns, tab.id, fn);
      unsubs.push(off);
      return off;
    },
    close: () => {
      if (tab.panelTool !== ct) return;
      disposeFrameTool(tab.panelTool);
      tab.panelTool = undefined;
      renderLeftPanel(tab);
    },
    onDocChanged: (fn) => {
      const off = listen(docChangedFns, tab.id, fn);
      unsubs.push(off);
      return off;
    },
    stepsChanged: () => renderUndo(),
    onPage: (fn) => {
      const off = listen(pageFns, tab.id, fn);
      unsubs.push(off);
      return off;
    },
    engine: (href) => {
      const e = ToolEngine.open(href, []);
      engines.push(e);
      return e;
    },
    documentArea: (opts) => {
      if (area?.isConnected) return area;
      // (asked after the tool closed, by work still finishing: an element
      // that's never shown)
      if (disposed) return (area ??= h('div', { class: 'tool-doc-area' }));
      area = h('div', {
        class: 'tool-doc-area',
        'data-owner': tab.id,
        'data-tool': tool.id,
        'data-viewer-controls': opts?.viewerControls ? '' : undefined,
      });
      if (opts?.zoom || opts?.pages)
        toolViews.set(area, {
          zoom: opts.zoom,
          pages: opts.pages,
          drop: opts.drop,
        });
      // (the rail's page number follows the view as it scrolls, and the
      // document's view goes along once it stops: a page then picked in
      // the viewer's panels is a change of page, which the view follows)
      const pages = opts?.pages;
      let follow = 0;
      if (pages)
        unsubs.push(
          pages.onChange(() => {
            if (activeId !== tab.id || !toolViewPages(tab)) return;
            const input = $<HTMLInputElement>('#right-rail .rr-page');
            if (input && document.activeElement !== input)
              input.value = String(pages.current());
            clearTimeout(follow);
            follow = window.setTimeout(() => {
              if (disposed || !toolViewPages(tab)) return;
              if (!pages.shows(tab.page.current || 1))
                viewer.goToPage(tab.id, pages.current());
            }, 250);
          }),
          () => clearTimeout(follow)
        );
      area.hidden = activeId !== tab.id;
      const stage = $('#doc-stage');
      stage.append(area);
      // (the rail drops the viewer's panels, which would open under it;
      // a view that shows the pages its own way has them beside it)
      if (activeId === tab.id) {
        if (!opts?.pages) viewer.closePanel(tab.id);
        else fitToolViewToPanel(tab);
        renderRightRail(tab);
        renderQuickbar(tab);
      }
      // The tool takes its view away itself (Extract images' Close, Combine
      // back to Files): the viewer's buttons come back
      const shown = area;
      areaWatch?.disconnect();
      areaWatch = new MutationObserver(() => {
        if (shown.isConnected) return;
        areaWatch?.disconnect();
        areaWatch = null;
        if (activeId === tab.id && !disposed) {
          renderRightRail(tab);
          renderQuickbar(tab);
        }
      });
      areaWatch.observe(stage, { childList: true });
      return area;
    },
    formPanel: (open) => toggleFormPanel(tab, open),
    refreshRail: () => {
      if (activeId === tab.id && !disposed) renderRightRail(tab);
    },
  };
  const mounted = def.mount(host);
  const ct: CustomPanelTool = {
    native: true,
    custom: true,
    tool,
    owner: tab.id,
    el: h('div', { class: 'native-tool' }, mounted.el),
    mounted,
    dispose: () => {
      disposed = true;
      areaWatch?.disconnect();
      for (const off of unsubs) off();
      try {
        mounted.dispose();
      } catch (err) {
        console.error(err);
      }
      for (const e of engines) void e.then((x) => x.dispose()).catch(() => {});
      if (area) {
        area.remove();
        if (activeId === tab.id) {
          renderRightRail(tab);
          renderQuickbar(tab);
        }
      }
    },
  };
  tab.panelTool = ct;
  tab.panelOpen = true;
  if (tab.blank) tab.name = tool.name;
  renderTabs();
  renderDocChrome(tab);
}

function mountNativeTool(tab: Tab, tool: AppTool, spec: ToolSpec) {
  disposeFrameTool(tab.panelTool);
  // Its live preview on the pages (watermark, page numbers, greyscale…)
  const preview =
    spec.preview && !tab.blank
      ? new ToolPreviewer(viewer, tab.id, spec, () => ({
          pageCount: tab.page.total,
          currentPage: tab.page.current || 1,
          pageSizes: viewer.pageSizes(tab.id),
          setValues: (v) => nt.panel.setValues(v),
          docName: () => tab.name,
        }))
      : null;
  const offPage = preview
    ? listen(pageFns, tab.id, () => preview.refresh())
    : null;
  let engine: Promise<ToolEngine> | null = null;
  const getEngine = (): Promise<ToolEngine> => {
    if (!engine) {
      engine = ToolEngine.open(tool.href!, []);
      // A locked file the hidden page is given asks for its password in
      // Paperwing's own dialog (Cancel skips that file, as BentoPDF's Skip)
      void engine.then(
        (e) => (e.onPassword = (name, wrong) => passwordDialog(name, wrong))
      );
    }
    // (a page that failed to load is tried again next time)
    engine.catch(() => {
      engine = null;
    });
    return engine;
  };
  // Its page loads while the options are being chosen, so the first run
  // doesn't wait for it
  if (!tab.blank)
    setTimeout(() => {
      if (tab.panelTool === made.nt) void getEngine();
    }, 300);
  // Notes whose words are read from the hidden page as the options change
  // (duplex's summary, Bates' preview): the page is given the document and
  // the values, a moment after the last change
  const liveNotes = fieldsOf(spec).flatMap((f) =>
    f.kind === 'note' && f.live ? [{ key: f.key, live: f.live }] : []
  );
  let liveTimer = 0;
  let liveDoc: { version: number; file: File } | null = null;
  // Runs again when a rerunOn field changes, after the run going on
  let rerunTimer = 0;
  const scheduleRerun = (): void => {
    clearTimeout(rerunTimer);
    rerunTimer = window.setTimeout((): void => {
      if (tab.panelTool !== nt || tab.blank) return;
      if (nt.running) return scheduleRerun();
      void runNativeTool(tab, nt, nt.panel.values());
    }, 350);
  };
  const refreshLive = async (): Promise<void> => {
    if (tab.panelTool !== nt) return;
    if (nt.running) {
      scheduleLive();
      return;
    }
    try {
      if (liveDoc?.version !== tab.version) {
        const bytes = await viewer.exportBytes(tab.id);
        if (!bytes) return;
        liveDoc = {
          version: tab.version,
          file: new File([bytes], tab.name, { type: 'application/pdf' }),
        };
      }
      const file = liveDoc.file;
      const withDoc = Object.fromEntries(
        Object.entries(nt.panel.values()).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.flatMap((x) => (x === DOC ? [file] : [x])) : v,
        ])
      );
      const texts = await (
        await getEngine()
      ).mirror(
        loadsDoc(spec) ? [file] : [],
        bentoSteps(spec, withDoc),
        liveNotes.map((n) => n.live)
      );
      if (tab.panelTool !== nt) return;
      nt.panel.live(
        Object.fromEntries(liveNotes.map((n, i) => [n.key, texts[i]]))
      );
    } catch (err) {
      if (tab.panelTool === nt && tabs.includes(tab)) console.error(err);
    }
  };
  const scheduleLive = (): void => {
    if (!liveNotes.length || tab.blank) return;
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout((): void => void refreshLive(), 350);
  };
  // Tools that need bookmarks (Table of contents) know how many there are
  let bookmarks: number | undefined;
  let marksRun = 0;
  const countMarks = () => {
    if (!spec.blocked || tab.blank) return;
    const run = ++marksRun;
    void countBookmarks(tab)
      .then((n) => {
        if (run !== marksRun) return;
        bookmarks = n;
        nt.panel.update();
      })
      .catch(() => {});
  };
  // (the panel reports its values while it's made, before `nt` exists)
  const made: { nt?: NativeTool } = {};
  const nt: NativeTool = {
    native: true,
    tool,
    spec,
    owner: tab.id,
    el: h('div', { class: 'native-tool' }),
    panel: toolPanel(
      spec,
      {
        popover: (anchor, content) => void showPopover(anchor, content),
        docName: () => tab.name,
        onChange: (v) => {
          preview?.update(v);
          scheduleLive();
          // (once it has run: the first run is runOnOpen's)
          if (spec.rerunOn && made.nt?.rerunKey !== undefined) {
            const key = rerunKeyOf(spec, v);
            if (key !== made.nt.rerunKey) {
              made.nt.rerunKey = key;
              scheduleRerun();
            }
          }
        },
        pageCount: () => (tab.blank ? 0 : tab.page.total),
        currentPage: () => tab.page.current || 1,
        bookmarkCount: () => bookmarks,
      },
      (values) => void runNativeTool(tab, nt, values),
      (index, values) => void runNativeTool(tab, nt, values, index)
    ),
    engine: getEngine,
    preview,
    dispose: () => {
      offPage?.();
      offPerPage?.();
      offDoc();
      clearTimeout(liveTimer);
      clearTimeout(rerunTimer);
      preview?.destroy();
      void engine?.then((e) => e.dispose()).catch(() => {});
    },
  };
  made.nt = nt;
  // Per-page settings follow the page shown (watermark, "Apply to all
  // pages" off); a changed document gets its notes and limits again
  const offPerPage = spec.perPage
    ? listen(pageFns, tab.id, (page) => nt.panel.showPage(page))
    : null;
  const offDoc = listen(docChangedFns, tab.id, (places) => {
    if (places) nt.panel.pagesMoved(places);
    nt.panel.update();
    scheduleLive();
    countMarks();
  });
  countMarks();
  // The password the document was opened with fills Unlock's and Remove
  // restrictions' password (PLACEMENT: the shell passes it; never stored)
  if (/^(unlock-pdf|remove-restrictions)$/.test(spec.id)) {
    const known = viewer.password(tab.id);
    const field = fieldsOf(spec).find((f) => f.kind === 'password');
    if (known && field) nt.panel.setValues({ [field.key]: known });
  }
  nt.el.append(nt.panel.el);
  // A pages field and the thumbnail selection fill each other
  const unlinkPages = tab.blank
    ? null
    : linkSpecPanel(nt.el, spec, tabSelection(tab), {
        total: () => tab.page.total,
      });
  const disposeNt = nt.dispose;
  nt.dispose = () => {
    unlinkPages?.();
    disposeNt();
  };
  tab.panelTool = nt;
  tab.panelOpen = true;
  if (tab.blank) tab.name = tool.name;
  renderTabs();
  renderDocChrome(tab);
  void startNativeTool(tab, nt);
}

/** What a native tool does as it opens: its page loads (so the first run
 *  doesn't wait), the options the document decides are read from it, and
 *  a tool that only shows something shows it */
async function startNativeTool(tab: Tab, nt: NativeTool) {
  const { spec } = nt;
  const fromPage = fieldsOf(spec).filter(
    (f) => f.fromPage && typeof f.bento === 'string'
  );
  // Rows the page builds from the document (custom metadata fields)
  const rowsFromPage = Object.fromEntries(
    fieldsOf(spec).flatMap((f) =>
      f.kind === 'repeat' && f.fromPage && f.rows ? [[f.key, f.rows]] : []
    )
  );
  try {
    const engine = await nt.engine();
    if (
      (fromPage.length || Object.keys(rowsFromPage).length) &&
      !tab.blank &&
      spec.input !== 'none'
    ) {
      // (Validate signatures checks the document as it loads: the signed
      // bytes, not an export)
      const bytes = SIGNATURE_TOOLS.has(spec.id)
        ? await docBytesAsIs(tab, `open ${nt.tool.name} on`)
        : await viewer.exportBytes(tab.id);
      if (!bytes || tab.panelTool !== nt) return;
      const file = new File([bytes], tab.name, { type: 'application/pdf' });
      const read = await engine.readWith([file], rowsFromPage);
      const controls = read.controls;
      if (tab.panelTool !== nt) return;
      const found: Values = {};
      for (const [key, rows] of Object.entries(read.rows))
        found[key] = rows.map((r) =>
          Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? '']))
        );
      for (const f of fromPage) {
        const c = controls.find((x) => x.key === f.bento);
        if (!c) continue;
        found[f.key] =
          f.kind === 'checkbox'
            ? !!c.checked
            : f.kind === 'number' || f.kind === 'range'
              ? Number(c.value) || f.default
              : c.value;
      }
      nt.panel.setValues(found);
    }
  } catch (err) {
    // (closed while its page loaded: nothing to say)
    if (tab.panelTool === nt && tabs.includes(tab)) console.error(err);
  }
  if (spec.runOnOpen && tab.panelTool === nt && !tab.blank) {
    if (spec.rerunOn) nt.rerunKey = rerunKeyOf(spec, nt.panel.values());
    void runNativeTool(tab, nt, nt.panel.values());
  }
}

/** A document's top-level bookmarks, as shown now (unsaved edits count) */
async function countBookmarks(tab: Tab): Promise<number> {
  const bytes = await viewer.exportBytes(tab.id);
  if (!bytes) return 0;
  const { lib, worker } = await loadPdfjs();
  const doc = await lib.getDocument({
    data: new Uint8Array(bytes),
    worker,
    isEvalSupported: false,
  }).promise;
  try {
    return ((await doc.getOutline()) ?? []).length;
  } finally {
    void doc.destroy();
  }
}

/** Most PDFs a run opens as tabs: more go to the folder as a ZIP would */
const MAX_TOOL_TABS = 12;

/** Pressing a native tool's button (or one of its extra buttons): the
 *  hidden page does the work on the document as it is now, and the result
 *  goes where the tool says */
/** Tools whose result has no redaction marks but still has the text (or a
 *  picture of it) under them: nothing would ask about it any more.
 *  (Remove annotations takes the marks off because it's asked to) */
const DROPS_MARKS = new Set([
  'adjust-colors',
  'background-color',
  'combine-single-page',
  'deskew-pdf',
  'fix-page-size',
  'flatten-pdf',
  'font-to-outline',
  'invert-colors',
  'n-up-pdf',
  'pdf-booklet',
  'pdf-to-pdfa',
  'posterize-pdf',
  'rasterize-pdf',
  'sanitize-pdf',
  'scanner-effect',
  'text-color',
]);
/** Tools that save files without the pages' text in them */
const NO_PAGE_TEXT = new Set(['extract-attachments', 'page-dimensions']);
/** Does this run let the text under marks not applied yet out? */
function goesOut(tool: AppTool, spec: ToolSpec, v: Values): GoingOut | null {
  if (isExportTool(tool.id)) return 'export';
  if (DROPS_MARKS.has(tool.id)) return 'continue';
  // (its parts open in tabs, and those past MAX_TOOL_TABS are saved)
  if (tool.id === 'split-pdf') return 'export';
  return resultOf(spec, v) === 'files' && !NO_PAGE_TEXT.has(tool.id)
    ? 'export'
    : null;
}

async function runNativeTool(
  tab: Tab,
  nt: NativeTool,
  values: Values,
  extraIndex?: number
) {
  if (nt.running) return;
  if (tab.loading) return toast('The document is still loading…');
  const { spec, tool } = nt;
  // Files made of the open document (not only of the files added to it), or
  // a tool that drops its redaction marks: they're applied first
  const takesDoc =
    loadsDoc(spec) ||
    Object.values(values).some((v) => Array.isArray(v) && v.includes(DOC));
  const out = tab.blank || !takesDoc ? null : goesOut(tool, spec, values);
  if (out) {
    if (!(await redactFirst(tab, out))) return;
    // (closed, or run again, meanwhile)
    if (nt.running || tab.panelTool !== nt) return;
  }
  const extra = extraIndex === undefined ? undefined : spec.extra?.[extraIndex];
  const label =
    extra?.label ??
    actionLabel(spec, values, { pageCount: tab.blank ? 0 : tab.page.total });
  const busy = extra?.busy ?? spec.action.busy;
  const result: ResultKind | 'copy' = extra
    ? extra.result
    : resultOf(spec, values);
  const failed = `Couldn't ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  /** The open document's page count before the run (done toasts) */
  const pagesBefore = tab.blank ? 0 : tab.page.total;
  /** The done toast for what the run made and said */
  const doneOf = (made: {
    messages: EngineResult['messages'];
    files: unknown[];
  }) =>
    extra?.done ??
    doneText(spec, values, {
      messages: made.messages,
      pageCount: pagesBefore,
      files: made.files.length,
    });
  let done = typeof spec.done === 'string' ? spec.done : '';
  // Each page's own settings (per-page mode), as they are now
  const pageSettings = extra ? null : nt.panel.pageSettings();
  nt.running = true;
  nt.panel.busy(busy);
  // A run that shows no change for a long while (an office file the
  // converter stalls on): said quietly, with Stop. Never stopped for you.
  let stopped = false;
  const watch = watchStall(
    () => {
      if (tab.panelTool === nt) nt.panel.slow(stop);
    },
    () => {
      if (tab.panelTool === nt) nt.panel.slow(null);
    }
  );
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    watch.end();
    // (its page goes, and the work with it: a fresh one for the next run)
    void nt
      .engine()
      .then((e) => e.stop())
      .catch(() => {});
  };
  watch.see(withPercent(busy));
  const work = async (bytes: ArrayBuffer | null) => {
    // (the app's own part first: a timestamp server's login)
    if (!extra && spec.prepare) {
      const ready = await spec.prepare(values);
      if (ready.error) throw new ToolSaid(ready.error);
      if (ready.note) toast(ready.note);
    }
    if (stopped) throw new ToolStopped();
    const explained = async () =>
      !extra && spec.explain ? await spec.explain(values) : null;
    let made: Awaited<ReturnType<typeof runPage>>;
    try {
      made = await runPage(bytes);
    } catch (err) {
      if (stopped) throw new ToolStopped();
      const better = await explained();
      if (better) throw new ToolSaid(better);
      throw err;
    }
    // (Stop pressed as it finished: nothing comes of it)
    if (stopped) throw new ToolStopped();
    // (done: the rest is quick, and can't be stopped)
    watch.end();
    nt.panel.slow(null);
    // (the page said what went wrong instead of making something)
    if (!made.files.length && made.messages.some((m) => m.kind === 'error')) {
      const better = await explained();
      if (better) throw new ToolSaid(better);
    }
    return made;
  };
  const runPage = async (bytes: ArrayBuffer | null) => {
    const engine = await nt.engine();
    const file = bytes
      ? new File([bytes], tab.name, { type: 'application/pdf' })
      : null;
    // The open document's row in a file list is the document as it is now
    const withDoc = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [
        k,
        Array.isArray(v)
          ? v.flatMap((x) => (x === DOC ? (file ? [file] : []) : [x]))
          : v,
      ])
    );
    const docs = file && loadsDoc(spec) ? [file] : [];
    // A list the page reads one file at a time, listing a row for each
    // (Bates numbering, Alternate & mix): the button waits for every row,
    // or the page works on the files it has read so far
    const listed = fieldsOf(spec).find(
      (f): f is Extract<Field, { kind: 'files' }> =>
        f.kind === 'files' && !!f.loaded
    );
    const rowCount = listed
      ? docs.length +
        (Array.isArray(withDoc[listed.key])
          ? (withDoc[listed.key] as unknown[]).length
          : 0)
      : 0;
    const made = await engine.perform(
      docs,
      pageSettings
        ? perPageSteps(spec, withDoc, pageSettings)
        : bentoSteps(spec, withDoc),
      extra?.bento ?? spec.action.bento,
      {
        info: extra ? extra.info : spec.info,
        before: extra ? undefined : spec.action.before,
        then: extra ? undefined : spec.action.then,
        status: spec.status,
        onPassword: (name, wrong) => passwordDialog(name, wrong),
        reveal: spec.reveal?.(withDoc),
        optional: optionalKeys(spec, withDoc),
        slow: spec.perPage ? [spec.perPage.nav] : undefined,
        loaded:
          listed?.loaded && rowCount > 1
            ? { selector: listed.loaded, count: rowCount }
            : undefined,
        onConfirm: (title, text) =>
          askDialog(
            sentenceCase(toolWords(title)) || tool.name,
            toolWords(text),
            [
              { label: 'Cancel', value: false, kind: 'secondary' },
              { label: 'Continue', value: true, kind: 'primary' },
            ],
            false
          ),
        onProgress: (p) => {
          watch.see(withPercent(p.text || busy, p.percent));
          if (tab.panelTool === nt) nt.panel.busy(p.text || busy, p.percent);
        },
      }
    );
    done = doneOf(made);
    // What the tool shows beside its result (deskew's angles, OCR's text)
    if (!extra && spec.info && result !== 'info' && tab.panelTool === nt)
      nt.panel.info(
        infoContent(made.info ?? null, {
          words: spec.infoWords,
          tableCards: spec.infoTableCards,
          rows: spec.infoRows,
        })
      );
    return made;
  };
  /** New PDFs open as tabs, other files are saved; false: one wasn't */
  const deliver = async (pdfs: EngineFile[], others: EngineFile[]) => {
    const saves: Promise<boolean>[] = [];
    const asTabs = result === 'tab' ? pdfs.slice(0, MAX_TOOL_TABS) : [];
    const rest = [...pdfs.filter((p) => !asTabs.includes(p)), ...others];
    for (const f of asTabs) {
      const name = uniqueTabName(f.name);
      const opened = await openDocument(
        new File([f.blob], name, { type: 'application/pdf' }),
        {},
        undefined,
        undefined,
        {}
      );
      if (opened)
        savePrompt(
          opened,
          asTabs.length > 1
            ? `${done}: ${asTabs.length} files opened in new tabs. They aren't saved yet`
            : `${done}: ${name} opened in a new tab. It isn't saved yet`
        );
      else saves.push(saveBlob(f.blob, name));
    }
    for (const f of rest) {
      saves.push(saveBlob(f.blob, f.name));
      toast(`Saved ${f.name}`);
    }
    return {
      saved: () => Promise.all(saves).then((all) => all.every(Boolean)),
    };
  };
  /** The document has other pages now: the ones picked don't mean the same */
  const forgetPages = () => {
    setPageSelection(tab, null);
    const reset: Values = {};
    for (const f of fieldsOf(spec))
      if (f.kind === 'pages') reset[f.key] = f.default;
    if (Object.keys(reset).length) nt.panel.setValues(reset);
  };
  try {
    // Protect PDF: the document opens again with the password just set
    if (spec.id === 'protect-pdf' && typeof values.userPassword === 'string')
      viewer.knowPassword(tab.id, values.userPassword);
    if (result === 'apply') {
      let more: EngineFile[] = [];
      const totalBefore = tab.page.total;
      let ownBytes: ArrayBuffer | null = null;
      const applied = await changePages(
        tab,
        async (bytes) => {
          const made = await work(bytes);
          const { pdfs, others } = await toolOutputs(made.files);
          // The document's own result (by its name, else the first); any
          // others (extra files the tool also did) open beside it
          const own =
            pdfs.find((p) => p.name === tab.name) ??
            pdfs.find((p) =>
              p.name.startsWith(tab.name.replace(/\.pdf$/i, ''))
            ) ??
            pdfs[0];
          if (!own)
            throw new Error(
              made.messages.find((m) => m.kind === 'error')?.text ||
                'the tool made nothing'
            );
          more = [...pdfs.filter((p) => p !== own), ...others];
          const out = await own.blob.arrayBuffer();
          ownBytes = out;
          return out;
        },
        tab.page.current || 1,
        undefined,
        true,
        failed,
        // (signing or timestamping a signed document again needs its
        // signed bytes: an export would break the signatures in it)
        SIGNATURE_TOOLS.has(tool.id)
      );
      // (the document shows it now, not the preview)
      if (applied) {
        nt.preview?.hide();
        // Signed (a certificate, a timestamp): saved byte for byte while
        // unchanged, as writing it anew would break the signature
        if (SIGNATURE_TOOLS.has(tool.id) && ownBytes)
          tab.asOpened = {
            version: tab.version,
            file: new File([ownBytes], tab.name, { type: 'application/pdf' }),
          };
        // Pages went or came (Delete pages): a range naming the old pages
        // no longer fits, so the page fields and selection start again
        if (tab.page.total !== totalBefore) forgetPages();
        // (its toast is worded from the run: "Posterized 3 pages into 6";
        // the Undo button's list names the step the same way)
        const step = tab.edits?.at(-1);
        if (step?.kind === 'doc') step.name = stepName(done || tool.name);
        renderUndo();
        toast(done, {
          label: 'Undo',
          onClick: () => step && void undoTo(tab, step),
        });
      }
      if (more.length) {
        const { pdfs, others } = await toolOutputs(more);
        for (const f of pdfs.slice(0, MAX_TOOL_TABS)) {
          const name = uniqueTabName(f.name);
          await openDocument(
            new File([f.blob], name, { type: 'application/pdf' }),
            {},
            undefined,
            undefined,
            {}
          );
        }
        for (const f of [...pdfs.slice(MAX_TOOL_TABS), ...others])
          saveBlob(f.blob, f.name);
      }
    } else {
      // (Validate signatures checks the signed bytes, not an export)
      const bytes =
        spec.input === 'none' || tab.blank
          ? null
          : SIGNATURE_TOOLS.has(tool.id)
            ? await docBytesAsIs(tab, `use ${tool.name} on`)
            : await exportCopy(tab, `use ${tool.name} on`, out ?? 'continue');
      if (!bytes && spec.input !== 'none' && !tab.blank) return;
      const made = await work(bytes);
      if (result === 'copy') {
        // What the page copied, put on the clipboard here (the hidden page
        // can't reach it)
        if (made.clipboard === undefined)
          throw new Error(
            made.messages.find((m) => m.kind === 'error')?.text ||
              'the tool copied nothing'
          );
        await navigator.clipboard.writeText(made.clipboard);
        toast(done);
        return;
      }
      if (result === 'info') {
        const shown = infoContent(made.info ?? null, {
          words: spec.infoWords,
          tableCards: spec.infoTableCards,
          rows: spec.infoRows,
        });
        nt.panel.info(shown);
        if (!shown) toast(made.messages.find((m) => m.text)?.text || done);
        return;
      }
      if (!made.files.length) {
        const said = made.messages.find((m) => m.text)?.text;
        toast(said || done);
        return;
      }
      const { pdfs, others } =
        result === 'tab'
          ? await toolOutputs(made.files)
          : {
              pdfs: [],
              // (a ZIP is what PDFs to ZIP is for, even of one file)
              others:
                spec.id === 'pdf-to-zip'
                  ? made.files
                  : await unwrapLone(made.files),
            };
      const leave =
        extra || tab.blank
          ? []
          : (spec.removes?.(values, { pageCount: pagesBefore }) ?? []);
      const was = tab.version;
      const { saved } = await deliver(pdfs, others);
      if (
        leave.length &&
        (await saved()) &&
        (await dropExtracted(tab, leave, was))
      )
        forgetPages();
    }
  } catch (err) {
    // (stopped: said once the panel is back, below)
    if (stopped || err instanceof ToolStopped) return;
    // (answered Cancel to the tool's question: nothing to report)
    if (err instanceof ToolSaid)
      err.message = err.message.replace(/^Worker Error:\s*/i, '');
    if (
      err instanceof ToolSaid &&
      (/\bmust be\b/i.test(err.message) ||
        !/error occurred|failed|unexpected|went wrong/i.test(err.message))
    ) {
      // Its own verdict on this document: said as it is, no report
      toast(err.message || `${failed}.`);
    } else if ((err as Error).message !== 'Cancelled') {
      console.error(err);
      errorToast(
        `${failed}: ${(err as Error).message ?? err}`,
        `${failed} (${tool.id}): ${(err as Error).message ?? err}`
      );
    }
  } finally {
    watch.end();
    nt.running = false;
    nt.panel.idle();
    if (stopped) toast(`Stopped “${tool.name}”`);
    // Passwords given to the hidden page don't stay there
    if (fieldsOf(spec).some((f) => f.kind === 'password'))
      void nt
        .engine()
        .then((e) => e.clear())
        .catch(() => {});
  }
}

/** Run a tool in a tab. With a document open it works on that document;
 *  in an empty workspace it either starts empty or asks for a PDF first. */
async function openToolOnDoc(tab: Tab, tool: AppTool, files: File[] = []) {
  // Export a PDF: the format used last (Word the first time), its panel
  // led by the format picker (exportPicker)
  if (tool.name === EXPORT_NAME) {
    const last = getTool(lastExportFormat());
    if (last && last.id !== tool.id) tool = { ...last, name: EXPORT_NAME };
  }
  noteExportFormat(tool.id);
  noteToolUsed(tool.id, tool.name);
  if (tool.paperwing) return runPaperwingTool(tool);
  if (!tool.href && !tool.action) return;

  if (tab.blank) {
    const custom = customTool(tool.id);
    if (custom?.startsEmpty) return mountCustomTool(tab, tool, custom, files);
    if (tool.href && startsEmpty(tool)) {
      const spec = nativeSpec(tool.id);
      return spec
        ? mountNativeTool(tab, tool, spec)
        : mountTool(tab, tool, files);
    }
    await pickThenRun(tab, tool);
    return;
  }
  // Converters from other formats get their own workspace, and so do
  // Batch actions (many files; open documents are added from their tabs)
  if (isCreateTool(tool) || tool.id === 'pdf-workflow') {
    return void openToolOnDoc(newWorkspace(tool.name), tool, files);
  }
  // Another tool takes the place of Use a certificate's bar (it
  // stayed over the next tools, covering the page grid's
  // buttons). Its own Add a timestamp and Validate signatures keep it.
  if (
    tab.certBar &&
    tool.action !== 'certificate' &&
    !/^(timestamp-pdf|validate-signature-pdf)$/.test(tool.id)
  ) {
    tab.certBar = false;
    renderCertBar();
  }
  if (tool.action) return runViewerAction(tab, tool);
  if (tab.loading) return toast('The document is still loading…');

  // Built by Paperwing on its own viewer
  const custom = customTool(tool.id);
  if (custom) {
    if (tab.fullTool && !(await closeFullTool(tab))) return;
    if (!(await mayCloseCustomTool(tab))) return;
    return mountCustomTool(tab, tool, custom, files);
  }

  // Paperwing's own panel, the tool's page hidden behind it
  const spec = nativeSpec(tool.id);
  if (spec) {
    if (!(await mayCloseCustomTool(tab))) return;
    if (tab.fullTool && !(await closeFullTool(tab))) return;
    return mountNativeTool(tab, tool, spec);
  }

  // Another full-page tool replaces the open one
  if (tool.full && !(await mayDiscardTool(tab))) return;
  const bytes = SIGNATURE_TOOLS.has(tool.id)
    ? await docBytesAsIs(tab, `open ${tool.name} on`)
    : await exportDoc(tab, `open ${tool.name} on`);
  // (closed meanwhile)
  if (!tabs.includes(tab)) return;
  const docFiles = bytes
    ? [new File([bytes], tab.name, { type: 'application/pdf' })]
    : [];
  mountTool(tab, tool, docFiles);
}

/** From Home, menus or the palette: use the open document, else a workspace */
async function runTool(tool: AppTool) {
  // (scanning's tools are dialogs: no workspace needed)
  if (tool.paperwing) {
    noteToolUsed(tool.id, tool.name);
    return runPaperwingTool(tool);
  }
  const current = activeTab();
  if (current) {
    await openToolOnDoc(current, tool);
    return;
  }
  const ws = newWorkspace(tool.name);
  await openToolOnDoc(ws, tool);
  // Picker cancelled: don't leave an empty tab behind
  if (ws.blank && !ws.panelTool && !ws.fullTool) closeTab(ws.id);
}

/** Open the searchable All tools sidebar (in a workspace if on Home) */
function showToolsSidebar(query = '') {
  const tab = activeTab() ?? newWorkspace('Tools');
  disposeFrameTool(tab.panelTool);
  tab.panelTool = undefined;
  tab.panel = 'all';
  tab.panelOpen = true;
  tab.toolQuery = query;
  renderDocChrome(tab);
  const input = tab.panelEl.querySelector<HTMLInputElement>('.lp-search input');
  input?.focus();
  input?.select();
}

/** A full-page tool with unsaved work: may it go? */
async function mayDiscardTool(tab: Tab): Promise<boolean> {
  if (!(await mayCloseCustomTool(tab))) return false;
  const ft = tab.fullTool;
  if (!ft?.dirty) return true;
  if (activeId !== tab.id) activate(tab.id);
  return askDialog(
    `Discard changes in ${ft.tool.name}?`,
    `${ft.tool.name} has changes that haven't been saved yet. They'll be lost if you close it.`,
    [
      { label: 'Keep working', value: false, kind: 'secondary' },
      { label: 'Discard changes', value: true, kind: 'primary' },
    ],
    false
  );
}

async function closeFullTool(tab: Tab): Promise<boolean> {
  if (!(await mayDiscardTool(tab))) return false;
  disposeFrameTool(tab.fullTool);
  tab.fullTool = undefined;
  renderDocChrome(tab);
  return true;
}

async function runViewerAction(tab: Tab, tool: AppTool) {
  // Commenting and redacting happen in the viewer: leave a full-page tool
  // first (as picking another tool would), or they'd act out of sight
  if (tab.fullTool && !(await closeFullTool(tab))) return;
  if (tool.action === 'certificate') {
    tab.certBar = true;
    renderCertBar();
    return;
  }
  if (tool.action === 'comment') {
    viewer.toggleSidebar(tab.id, 'comment-panel');
    if (tab.activeAnnot !== 'comment') useQuickTool(tab, 'comment', 'note');
  } else if (tool.action === 'redact') {
    // Its left panel (marking, Find text & redact, properties, Apply:
    // tools/custom/redact.ts) turns marking on and opens Redactions
    const custom = customTool('redact');
    if (custom && !tab.loading) {
      if (!(await mayCloseCustomTool(tab))) return;
      mountCustomTool(tab, tool, custom);
      return;
    }
    viewer.command(tab.id, 'redaction:redact');
    showRedactionsPanel(tab.id);
  } else if (tool.action === 'measure') {
    // Its left panel (tools/custom/measure.ts) starts Distance
    const custom = customTool('measure');
    if (!custom || tab.loading) return;
    if (measurePanelOn(tab.id)) return;
    if (!(await mayCloseCustomTool(tab))) return;
    mountCustomTool(tab, tool, custom);
  } else if (tool.action === 'request') {
    const custom = customTool('request-signature');
    if (!custom || tab.loading) return;
    if (!(await mayCloseCustomTool(tab))) return;
    mountCustomTool(tab, tool, custom);
  }
}

/** Measure ▸ Measure settings: the Measure panel (with the tool picked,
 *  if one is) */
function openMeasurePanel(tab: Tab) {
  const tool = getTool('measure');
  if (tool) void openToolOnDoc(tab, tool);
}

/** Starts a measuring tool: in the Measure panel if it's open, else from
 *  the floating toolbar's Measure button */
function startMeasuring(tab: Tab, kind: MeasureKind) {
  const panel = measurePanelOn(tab.id);
  if (panel) return panel.use(kind);
  useQuickTool(tab, 'measure', kind);
}

/** Every measurement in the document, as a CSV file */
function exportMeasurementsOf(tab: Tab) {
  const ok = exportMeasurements({
    viewer,
    tabId: tab.id,
    docName: () => tab.name,
    saveFile: (blob, name) => saveBlob(blob, name),
  });
  if (!ok) toast('There are no measurements in this document yet.');
}

/** Copy coordinates: a latitude and longitude on the clipboard */
function copyCoordinates(text: string) {
  void navigator.clipboard.writeText(text).then(
    () => toast(`Copied ${text}`),
    () => toast("The coordinates couldn't be copied.")
  );
}

/** Find a location: asks for a latitude and longitude, then marks it on
 *  the document's map */
function askLocation(tab: Tab) {
  void import('./tools/batch/ui').then(async ({ askText }) => {
    const typed = await askText({
      title: 'Find a location',
      label: 'Latitude and longitude (as 39.9, -104.7)',
      value: '',
      ok: 'Find',
      empty: 'Type a latitude and longitude.',
      check: (v) =>
        parseLatLon(v)
          ? null
          : 'Type a latitude and longitude, as 39.9, -104.7.',
    });
    if (typed === null) return;
    const r = findLocation(viewer, tab.id, typed);
    if ('why' in r) toast(r.why);
  });
}

/**
 * Right-click on the page while measuring: finish or cancel the perimeter
 * or area being drawn, another kind, snapping and Lock angles, the Measure
 * panel and the CSV export.
 */
function measureMenu(tab: Tab, e: MouseEvent) {
  const b = measureBridge();
  const docId = viewer.docIdOf(tab.id);
  const kind = docId ? b?.mode.get(docId) : null;
  if (!b || !docId || !kind) return;
  const drawing = b.preview.get();
  const unfinished = !!drawing && drawing.toolId !== 'distance';
  // (the page under the pointer gets the double-click that finishes it)
  const target = e.composedPath()[0];
  const at = { x: e.clientX, y: e.clientY };
  const aids = readAids();
  const items: MenuItem[] = [];
  // On a map: where the pointer is, to paste elsewhere
  const p = b.pointer.get();
  const coords =
    p && p.documentId === docId ? coordinatesText(docId, p.pageIndex, p) : null;
  if (coords)
    items.push(
      {
        label: 'Copy coordinates',
        icon: icon('copy', 16),
        hint: coords,
        onClick: () => copyCoordinates(coords),
      },
      { divider: true }
    );
  if (unfinished)
    items.push(
      {
        label: 'Finish measurement',
        icon: icon('check', 16),
        onClick: () =>
          target instanceof Element &&
          target.dispatchEvent(
            new MouseEvent('dblclick', {
              bubbles: true,
              composed: true,
              clientX: at.x,
              clientY: at.y,
            })
          ),
      },
      {
        label: 'Cancel measurement',
        icon: icon('close', 16),
        onClick: () => {
          viewer.setTool(tab.id, null);
          startMeasuring(tab, kind);
        },
      },
      { divider: true }
    );
  items.push(
    ...(['distance', 'perimeter', 'area'] as const).map((k) => ({
      label: `Measure ${k}`,
      icon: icon(
        k === 'distance' ? 'distance' : k === 'area' ? 'area' : 'polyline',
        16
      ),
      checked: k === kind,
      onClick: () => {
        if (k !== kind) startMeasuring(tab, k);
      },
    })),
    { divider: true },
    {
      label: 'Snap to the drawing',
      toggle: true,
      checked: aids.enabled,
      onClick: () => writeAids({ ...aids, enabled: !aids.enabled }, docId),
    },
    {
      label: 'Lock angles',
      toggle: true,
      checked: lockAnglesPref(),
      hint: 'Lines at 45° steps (else hold Shift)',
      onClick: () => setLockAnglesPref(!lockAnglesPref()),
    },
    { divider: true },
    {
      label: 'Measure settings…',
      icon: icon('ruler', 16),
      hint: 'Scale, calibration, snapping',
      onClick: () => openMeasurePanel(tab),
    },
    {
      label: 'Export measurements to CSV…',
      icon: icon('download', 16),
      onClick: () => exportMeasurementsOf(tab),
    }
  );
  showMenu(menuPoint(at.x, at.y), items, 'below');
}

$('#viewer-host').addEventListener(
  'contextmenu',
  (e) => {
    const tab = activeDoc();
    if (!tab || tab.activeAnnot !== 'measure') return;
    e.preventDefault();
    e.stopPropagation();
    measureMenu(tab, e);
  },
  true
);

/* ------------------------------------------------------------------ */
/* Document view                                                       */
/* ------------------------------------------------------------------ */

function panelGroups(kind: PanelKind): ToolGroup[] {
  switch (kind) {
    case 'edit':
      return editTools();
    case 'convert':
      return convertTools();
    case 'sign':
      return signTools();
    default:
      return [{ name: 'All tools', tools: quickTools() }];
  }
}

const PANEL_TITLES: Record<PanelKind, string> = {
  all: 'All tools',
  edit: 'Edit',
  convert: 'Convert',
  sign: 'E-Sign',
};

const EXPORT_NAME = 'Export a PDF';

/** Export to: every export format, at the top of each export tool's panel.
 *  A pick opens that format's tool in its place (keeping the name it was
 *  opened under, Export a PDF or the format's own). */
function exportPicker(tab: Tab, tool: AppTool): HTMLElement {
  const id = `lp-export-${tab.id}`;
  const select = h(
    'select',
    { class: 'pref-select', id },
    ...EXPORT_FORMATS.map((g) =>
      h(
        'optgroup',
        { label: g.group },
        ...g.items
          .filter(([x]) => getTool(x))
          .map(([x, label]) => h('option', { value: x }, label))
      )
    )
  ) as HTMLSelectElement;
  select.value = tool.id;
  select.addEventListener('change', async () => {
    const next = getTool(select.value);
    if (!next || next.id === tool.id) return;
    if (!(await mayCloseCustomTool(tab))) {
      select.value = tool.id;
      return;
    }
    disposeFrameTool(tab.panelTool);
    tab.panelTool = undefined;
    noteExportFormat(next.id);
    void openToolOnDoc(
      tab,
      tool.name === EXPORT_NAME ? { ...next, name: EXPORT_NAME } : next
    );
  });
  return h(
    'div',
    { class: 'lp-export' },
    h('label', { class: 'lp-export-label', for: id }, 'Export to'),
    select
  );
}

function renderLeftPanel(tab: Tab) {
  const el = tab.panelEl;
  $('#left-panel').classList.toggle('is-closed', !tab.panelOpen);
  $('#left-panel').classList.toggle('has-tool', !!tab.panelTool);

  if (tab.panelTool) {
    const t = tab.panelTool.tool;
    const head = h(
      'div',
      { class: 'lp-head lp-head-tool' },
      iconBtn('arrowLeft', 'Back to tools', async () => {
        if (!(await mayCloseCustomTool(tab))) return;
        disposeFrameTool(tab.panelTool);
        tab.panelTool = undefined;
        renderLeftPanel(tab);
      }),
      h('span', { class: 'lp-title' }, t.name),
      iconBtn(
        'help',
        'Help for this tool',
        () => void openHelpFor({ tool: t.id })
      ),
      // (a native tool is Paperwing's own: it has no page to show full)
      !('native' in tab.panelTool) &&
        iconBtn('expand', 'Open in full view', () => {
          disposeFrameTool(tab.panelTool);
          tab.panelTool = undefined;
          void openToolOnDoc(tab, { ...t, full: true });
        }),
      // (only in a small window, where the panel covers the page: the tool
      // keeps its settings, and its tab in the bar above brings it back)
      iconBtn(
        'close',
        'Close panel',
        () => {
          tab.panelOpen = false;
          rememberToolsPanel(tab);
          renderDocChrome(tab);
        },
        'tb-btn lp-close-small'
      )
    );
    const picker = isExportTool(t.id) ? exportPicker(tab, t) : null;
    if (!el.contains(tab.panelTool.el)) {
      el.replaceChildren(head, ...(picker ? [picker] : []), tab.panelTool.el);
    } else {
      el.querySelector(':scope > .lp-export')?.remove();
      el.firstElementChild?.replaceWith(head);
      if (picker) head.after(picker);
    }
    return;
  }

  const head = h(
    'div',
    { class: 'lp-head' },
    h('span', { class: 'lp-title' }, PANEL_TITLES[tab.panel]),
    iconBtn('close', 'Close panel', () => {
      tab.panelOpen = false;
      rememberToolsPanel(tab);
      renderDocChrome(tab);
    })
  );
  const body = h('div', { class: 'lp-body' });
  const list = h('div', { class: 'lp-list' });
  if (tab.panel === 'all') {
    const search = h('input', {
      type: 'search',
      placeholder: 'Find a tool',
      value: tab.toolQuery,
      'aria-label': 'Find a tool',
    });
    search.addEventListener('input', () => {
      tab.toolQuery = search.value;
      renderToolList(tab, list);
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter')
        list.querySelector<HTMLButtonElement>('.lp-tool')?.click();
      if (e.key === 'Escape' && search.value) {
        e.stopPropagation();
        search.value = '';
        tab.toolQuery = '';
        renderToolList(tab, list);
      }
    });
    body.append(h('label', { class: 'lp-search' }, icon('search', 16), search));
  }
  body.append(list);
  renderToolList(tab, list);
  el.replaceChildren(head, body);
}

/** Sidebar groups that are expanded (shared by all tabs) */
const openToolGroups = new Set<string>(['Popular']);

function toolRow(tab: Tab, tool: AppTool, redraw: () => void) {
  const isPinned = getPrefs().pinnedTools.includes(tool.id);
  const pin = h(
    'span',
    {
      class: `lp-pin${isPinned ? ' is-on' : ''}`,
      role: 'button',
      tabindex: '-1',
      title: isPinned ? 'Unpin' : 'Pin to top',
      'aria-label': isPinned ? 'Unpin' : 'Pin to top',
      onClick: (e: MouseEvent) => {
        e.stopPropagation();
        const on = togglePinned(tool.id);
        toast(on ? `Pinned ${tool.name}` : `Unpinned ${tool.name}`);
        redraw();
      },
    },
    icon('pin', 14)
  );
  return h(
    'button',
    {
      type: 'button',
      class: 'lp-tool',
      title: tool.desc,
      onClick: () => {
        void openToolOnDoc(tab, tool);
      },
    },
    toolIcon(tool.icon, tool.color, 20),
    h('span', {}, tool.name),
    pin
  );
}

function renderToolList(tab: Tab, list: HTMLElement) {
  const redraw = () => renderToolList(tab, list);
  const q = tab.toolQuery.trim();
  const out: Node[] = [];

  if (tab.panel !== 'all') {
    const lists = panelGroups(tab.panel);
    for (const g of lists) {
      if (lists.length > 1) out.push(h('div', { class: 'lp-group' }, g.name));
      g.tools.forEach((t) => out.push(toolRow(tab, t, redraw)));
    }
    list.replaceChildren(...out);
    return;
  }

  if (q) {
    const results = searchTools(q);
    results.forEach((t) => out.push(toolRow(tab, t, redraw)));
    if (!results.length)
      out.push(h('div', { class: 'lp-empty' }, `No tools match “${q}”`));
    list.replaceChildren(...out);
    return;
  }

  const prefs = getPrefs();
  const pick = (ids: string[]) =>
    ids.map((id) => getTool(id)).filter((t): t is AppTool => !!t);
  const pinned = pick(prefs.pinnedTools);
  // Under the name they were opened with
  const recentUsed = pick(prefs.recentTools)
    .filter((t) => !prefs.pinnedTools.includes(t.id))
    .slice(0, 3)
    .map((t) => {
      const name = prefs.recentToolNames[t.id];
      // (a name saved before the tool's was put in sentence case shows as
      // it is now: "Page Numbers" is "Page numbers")
      return name && name.toLowerCase() !== t.name.toLowerCase()
        ? { ...t, name }
        : t;
    });
  const flat = (name: string, tools: AppTool[]) => {
    if (!tools.length) return;
    out.push(h('div', { class: 'lp-group' }, name));
    tools.forEach((t) => out.push(toolRow(tab, t, redraw)));
  };
  flat('Pinned', pinned);
  flat('Recently used', recentUsed);

  const sections: ToolGroup[] = [
    { name: 'Popular', tools: quickTools() },
    ...catalogGroups,
    ...signTools(),
  ];
  for (const g of sections) {
    const open = openToolGroups.has(g.name);
    out.push(
      h(
        'button',
        {
          type: 'button',
          class: `lp-section${open ? ' is-open' : ''}`,
          'aria-expanded': String(open),
          onClick: () => {
            if (open) openToolGroups.delete(g.name);
            else openToolGroups.add(g.name);
            redraw();
          },
        },
        icon('chevronRight', 14),
        h('span', {}, g.name),
        h('span', { class: 'lp-count' }, String(g.tools.length))
      )
    );
    if (open) g.tools.forEach((t) => out.push(toolRow(tab, t, redraw)));
  }
  list.replaceChildren(...out);
}

function renderDocChrome(tab: Tab) {
  if (activeId !== tab.id) return;
  split.sync();
  document
    .querySelectorAll<HTMLButtonElement>('#gb-tabs button')
    .forEach((b) =>
      b.classList.toggle(
        'is-active',
        tab.panelOpen && b.dataset.panel === tab.panel
      )
    );
  renderLeftPanel(tab);
  $('#doc-stage').classList.toggle('has-full-tool', !!tab.fullTool);
  // (the rail drives the viewer, which a full-page tool covers)
  $('#view-doc').classList.toggle('has-full-tool', !!tab.fullTool);
  $('#doc-stage').classList.toggle('is-loading', tab.loading);
  renderDiskBar();
  renderScriptBar();
  renderReturnBar();
  renderCertBar();
  renderFormPanel();
  renderSidePanel();
  // A tool's own view over the document area shows with its tab only
  document
    .querySelectorAll<HTMLElement>('.tool-doc-area')
    .forEach((el) => (el.hidden = el.dataset.owner !== tab.id));
  syncFormLayer(tab);
  $('#doc-stage').classList.toggle('is-blank', tab.blank);
  // The blank tab's card names the tool open in it
  const openTool = tab.blank && tab.panelOpen ? tab.panelTool?.tool : null;
  $('#doc-empty .de-title').textContent = openTool
    ? openTool.name
    : 'Pick a tool, or open a PDF to work on';
  // (a tool that makes a PDF from other files works on no PDF: its files are
  // added in its panel, not opened here)
  const makesPdf =
    !!openTool &&
    (nativeSpec(openTool.id)?.input === 'none' ||
      openTool.id === 'markdown-to-pdf');
  $('#doc-empty .de-sub').textContent = !openTool
    ? 'Search every tool in the panel on the left, or drop files anywhere.'
    : makesPdf
      ? 'Its options and files are in the panel on the left.'
      : 'Its options are in the panel on the left. To use it on a PDF, open one or drop it anywhere.';
  $('#doc-empty-open').hidden = makesPdf;
  $('#view-doc').classList.toggle('is-workspace', tab.blank);
  for (const id of ['#save-btn', '#print-btn', '#share-btn', '#download-btn']) {
    $<HTMLButtonElement>(id).disabled = tab.blank;
  }
  renderUndo();
  renderQuickbar(tab);
  renderRightRail(tab);
}

$('#gb-tabs').addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
    'button[data-panel]'
  );
  const tab = activeTab();
  if (!btn || !tab) return;
  const kind = btn.dataset.panel as PanelKind;
  // (a tool with work not applied asks before another panel replaces it)
  const replacing = !(
    (tab.panelOpen && tab.panel === kind && !tab.panelTool) ||
    (!tab.panelOpen && tab.panel === kind && tab.panelTool)
  );
  if (replacing && !(await mayCloseCustomTool(tab))) return;
  if (tab.panelOpen && tab.panel === kind && !tab.panelTool) {
    tab.panelOpen = false;
  } else if (!tab.panelOpen && tab.panel === kind && tab.panelTool) {
    // A tool put away (Close panel, the tools pane shortcut) comes back
    // as it was
    tab.panelOpen = true;
  } else {
    tab.panel = kind;
    tab.panelOpen = true;
    disposeFrameTool(tab.panelTool);
    tab.panelTool = undefined;
  }
  rememberToolsPanel(tab);
  renderDocChrome(tab);
});

/* Quick action toolbar ------------------------------------------------ */

/** A tool on the quick toolbar */
interface QuickTool {
  id: string;
  label: string;
  icon: IconName;
  /** Viewer command that starts it */
  command?: string;
  /** Mouse mode it switches to (the Select button's tools) */
  mode?: ViewMode;
  /** Its keyboard shortcut (keymap id), shown in tooltips and menus */
  shortcut?: string;
}

/**
 * The quick toolbar's buttons. A button with several tools
 * has a small arrow: it (or a right-click, or pressing and holding the
 * button) opens the button's tools, and the one picked becomes the
 * button's tool until another is picked (remembered in prefs).
 */
const QUICK_GROUPS: { id: string; tools: QuickTool[] }[] = [
  {
    id: 'select',
    tools: [
      {
        id: 'select',
        label: 'Select',
        icon: 'select',
        mode: 'select',
        shortcut: 'toolSelect',
      },
      {
        id: 'hand',
        label: 'Hand',
        icon: 'hand',
        mode: 'hand',
        shortcut: 'toolHand',
      },
      {
        id: 'marquee',
        label: 'Marquee zoom',
        icon: 'marqueeZoom',
        mode: 'marquee',
        shortcut: 'toolZoom',
      },
    ],
  },
  {
    id: 'comment',
    tools: [
      {
        id: 'note',
        label: 'Add a comment',
        icon: 'comment',
        command: 'annotation:add-comment',
        shortcut: 'toolNote',
      },
      {
        id: 'stamp',
        label: 'Stamp',
        icon: 'stamp',
        command: 'annotation:add-stamp',
        shortcut: 'toolStamp',
      },
    ],
  },
  {
    id: 'highlight',
    tools: [
      {
        id: 'highlight',
        label: 'Highlight text',
        icon: 'highlight',
        command: 'annotation:add-highlight',
        shortcut: 'toolHighlight',
      },
      {
        id: 'underline',
        label: 'Underline text',
        icon: 'underline',
        command: 'annotation:add-underline',
      },
      {
        id: 'strikeout',
        label: 'Strikethrough text',
        icon: 'strikethrough',
        command: 'annotation:add-strikeout',
      },
      {
        id: 'squiggly',
        label: 'Squiggly underline',
        icon: 'squiggly',
        command: 'annotation:add-squiggly',
      },
      {
        id: 'marker',
        label: 'Highlighter pen',
        icon: 'marker',
        command: 'annotation:add-ink-highlighter',
      },
    ],
  },
  {
    id: 'ink',
    tools: [
      {
        id: 'ink',
        label: 'Draw freehand',
        icon: 'draw',
        command: 'annotation:add-ink',
        shortcut: 'toolDraw',
      },
      {
        id: 'line',
        label: 'Line',
        icon: 'line',
        command: 'annotation:add-line',
      },
      {
        id: 'arrow',
        label: 'Arrow',
        icon: 'arrow',
        command: 'annotation:add-arrow',
      },
      {
        id: 'rectangle',
        label: 'Rectangle',
        icon: 'rectangle',
        command: 'annotation:add-rectangle',
      },
      {
        id: 'oval',
        label: 'Oval',
        icon: 'oval',
        command: 'annotation:add-circle',
      },
      {
        id: 'polygon',
        label: 'Polygon',
        icon: 'polygon',
        command: 'annotation:add-polygon',
      },
    ],
  },
  {
    id: 'text',
    tools: [
      {
        id: 'text',
        label: 'Add text',
        icon: 'text',
        command: 'annotation:add-text',
        shortcut: 'toolText',
      },
      {
        id: 'callout',
        label: 'Text callout',
        icon: 'callout',
        command: 'annotation:add-callout',
      },
    ],
  },
  // (its menu also has Measure settings: the Measure panel)
  {
    id: 'measure',
    tools: [
      {
        id: 'distance',
        label: 'Measure distance',
        icon: 'distance',
        command: COMMAND_OF.distance,
      },
      {
        id: 'perimeter',
        label: 'Measure perimeter',
        icon: 'polyline',
        command: COMMAND_OF.perimeter,
      },
      {
        id: 'area',
        label: 'Measure area',
        icon: 'area',
        command: COMMAND_OF.area,
      },
    ],
  },
  {
    id: 'sign',
    tools: [{ id: 'sign', label: 'Fill & Sign', icon: 'sign' }],
  },
];

const quickGroup = (id: string) => QUICK_GROUPS.find((g) => g.id === id)!;

/** The tool a button stands for now (the last one picked from its menu) */
function quickTool(groupId: string): QuickTool {
  const g = quickGroup(groupId);
  const picked = getPrefs().quickbarTools[groupId];
  return g.tools.find((t) => t.id === picked) ?? g.tools[0];
}

/** viewer annotation tool id -> quick toolbar button that activated it */
const buttonForTool = new Map<string, string>();
let pendingButton: string | null = null;

function runAnnotCommand(tab: Tab, button: string, command: string) {
  pendingButton = button;
  viewer.command(tab.id, command);
}

/** Press a toolbar button (its current tool), or pick `toolId` from its
 *  menu (which also makes it the button's tool) */
function useQuickTool(tab: Tab, groupId: string, toolId?: string) {
  const g = quickGroup(groupId);
  if (toolId && g.tools.length > 1) {
    setPrefs({
      quickbarTools: { ...getPrefs().quickbarTools, [groupId]: toolId },
    });
  }
  const t = toolId
    ? (g.tools.find((x) => x.id === toolId) ?? quickTool(groupId))
    : quickTool(groupId);
  if (groupId === 'sign') {
    const tool = getTool('sign-pdf');
    if (tool) void openToolOnDoc(tab, { ...tool, name: 'Fill & Sign' });
    return;
  }
  if (t.mode) {
    // Selecting, the hand or marquee zoom: leave any annotation tool
    if (tab.activeAnnot) viewer.setTool(tab.id, null);
    viewer.setMode(tab.id, t.mode);
  } else if (tab.activeAnnot === groupId && !toolId) {
    // Pressing the active button again goes back to selecting
    viewer.setTool(tab.id, null);
  } else if (t.command) {
    // (a locked document that allows no markups: the tool did nothing)
    if (groupId === 'measure' && !viewer.canAnnotate(tab.id)) {
      toast(NO_MEASURING);
      return renderQuickbar(tab);
    }
    if (viewer.mode(tab.id) !== 'select') viewer.setMode(tab.id, 'select');
    // (a text box still being typed in, or a mark left selected, took the
    // tool's first click: a note was placed with the second)
    viewer.endTyping();
    if (viewer.hasSelection(tab.id)) viewer.deselect(tab.id);
    runAnnotCommand(tab, groupId, t.command);
  }
  renderQuickbar(tab);
}

/** Back to selecting (Escape), or press a button */
function setAnnot(tab: Tab, groupId: string) {
  if (groupId !== 'select') return useQuickTool(tab, groupId);
  if (tab.activeAnnot) viewer.setTool(tab.id, null);
  viewer.setMode(tab.id, 'select');
  renderQuickbar(tab);
}

viewer.onActiveTool((tabId, toolId) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;
  // (a measuring tool draws with the line, polyline or polygon: the
  // viewer's measuring mode tells it apart)
  const docId = viewer.docIdOf(tabId);
  const measuring = !!(toolId && docId && measureBridge()?.mode.get(docId));
  if (toolId && pendingButton && pendingButton !== 'measure')
    buttonForTool.set(toolId, pendingButton);
  pendingButton = null;
  tab.activeAnnot = toolId
    ? measuring
      ? 'measure'
      : (buttonForTool.get(toolId) ?? 'more')
    : null;
  if (activeId === tabId) {
    renderQuickbar(tab);
    syncFormLayer(tab);
  }
});

viewer.onMode((tabId) => {
  if (activeId === tabId) {
    const tab = tabs.find((t) => t.id === tabId);
    if (tab) {
      renderQuickbar(tab);
      syncFormLayer(tab);
    }
  }
});

/** "Highlight text (U)" */
const withShortcut = (t: QuickTool) =>
  t.shortcut ? `${t.label} (${shortcutLabel(t.shortcut)})` : t.label;

function quickMenu(tab: Tab, groupId: string, anchor: HTMLElement) {
  const current = quickTool(groupId).id;
  const items: MenuItem[] = quickGroup(groupId).tools.map((t) => ({
    label: t.label,
    icon: icon(t.icon, 16),
    shortcut: t.shortcut ? shortcutLabel(t.shortcut) : undefined,
    checked: t.id === current,
    onClick: () => useQuickTool(tab, groupId, t.id),
  }));
  if (groupId === 'measure')
    items.push(
      { divider: true },
      {
        label: 'Measure settings…',
        icon: icon('ruler', 16),
        hint: 'Scale, snapping, export',
        onClick: () => openMeasurePanel(tab),
      }
    );
  showMenu(anchor, items, 'right');
}

function renderQuickbar(tab: Tab) {
  const bar = $('#quickbar');
  const grip = h('div', { class: 'qb-grip', title: 'Drag to move' });
  const qm = tab.loading || tab.blank ? undefined : quickModeOf(tab.id);
  // A tool's own view covers the pages (the organize grid): the comment
  // tools have nothing to work on (a tool's own set still shows)
  bar.classList.toggle(
    'is-covered',
    !qm &&
      !!document.querySelector(
        `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
      )
  );
  if (qm) {
    bar.replaceChildren(grip, ...quickModeButtons(qm));
    bar.setAttribute('aria-label', qm.label);
    makeDraggable(bar, grip);
    placeQuickbar();
    return;
  }
  bar.removeAttribute('aria-label');
  const mode = tab.loading || tab.blank ? 'select' : viewer.mode(tab.id);
  const buttons = QUICK_GROUPS.map((g) => {
    const t = quickTool(g.id);
    const active =
      g.id === 'select' ? !tab.activeAnnot : tab.activeAnnot === g.id;
    const shown =
      g.id === 'select' && active
        ? (g.tools.find((x) => x.mode === mode) ?? t)
        : t;
    const btn = h(
      'button',
      {
        type: 'button',
        class: `qb-btn${active ? ' is-active' : ''}`,
        title: withShortcut(shown),
        'aria-label': shown.label,
        'aria-pressed': String(active),
        onClick: () => useQuickTool(tab, g.id),
      },
      icon(shown.icon, 18)
    );
    if (g.tools.length < 2) return h('div', { class: 'qb-item' }, btn);
    const more = h(
      'button',
      {
        type: 'button',
        class: 'qb-arrow',
        title: `More ${g.id === 'select' ? 'selection' : 'related'} tools`,
        'aria-label': `More tools like ${shown.label}`,
        'aria-haspopup': 'menu',
        onClick: (e: MouseEvent) => {
          e.stopPropagation();
          quickMenu(tab, g.id, btn);
        },
      },
      icon('chevronDown', 10, 2.4)
    );
    // Right-click, or press and hold, opens the menu too
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      quickMenu(tab, g.id, btn);
    });
    let hold = 0;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      hold = window.setTimeout(() => {
        hold = -1;
        quickMenu(tab, g.id, btn);
      }, 450);
    });
    const endHold = () => {
      if (hold > 0) clearTimeout(hold);
    };
    btn.addEventListener('pointerup', endHold);
    btn.addEventListener('pointerleave', endHold);
    btn.addEventListener(
      'click',
      (e) => {
        // The press that opened the menu isn't also a click on the button
        if (hold === -1) {
          hold = 0;
          e.stopImmediatePropagation();
        }
      },
      true
    );
    return h('div', { class: 'qb-item has-menu' }, btn, more);
  });
  const more = h(
    'button',
    {
      type: 'button',
      class: `qb-btn${tab.activeAnnot === 'more' ? ' is-active' : ''}`,
      title: 'More tools',
      'aria-label': 'More tools',
      'aria-haspopup': 'menu',
    },
    icon('more', 18)
  );
  more.addEventListener('click', () =>
    showMenu(
      more,
      [
        {
          label: 'Add a link',
          shortcut: shortcutLabel('toolLink'),
          icon: icon('link', 16),
          onClick: () => runAnnotCommand(tab, 'more', 'annotation:add-link'),
        },
        { divider: true },
        {
          label: 'Undo',
          shortcut: shortcutLabel('undo'),
          icon: icon('undo', 16),
          onClick: () => void stepEdit(tab, 'undo'),
        },
        {
          label: 'Redo',
          shortcut: shortcutLabel('redo'),
          icon: icon('redo', 16),
          onClick: () => void stepEdit(tab, 'redo'),
        },
        {
          label: 'Delete selected',
          shortcut: isMac ? '⌫' : 'Del',
          icon: icon('trash', 16),
          onClick: () => viewer.command(tab.id, 'annotation:delete-selected'),
        },
      ],
      'right'
    )
  );
  bar.replaceChildren(grip, ...buttons, h('div', { class: 'qb-item' }, more));
  makeDraggable(bar, grip);
  placeQuickbar();
}

/** A tool's own set in the toolbar (tools/quick-modes.ts): Select, its
 *  tools, then Close */
function quickModeButtons(qm: QuickMode): HTMLElement[] {
  const active = qm.active();
  const btn = (
    id: string | null,
    label: string,
    name: IconName,
    key?: string
  ) => {
    const on = active === id;
    return h(
      'div',
      { class: 'qb-item' },
      h(
        'button',
        {
          type: 'button',
          class: `qb-btn${on ? ' is-active' : ''}`,
          title: key ? `${label} (${key})` : label,
          'aria-label': label,
          'aria-pressed': String(on),
          onClick: () => qm.pick(on && id ? null : id),
        },
        icon(name, 18)
      )
    );
  };
  // The tool's few most used, and the picked one (review/tool-audit/
  // RULES.md): the whole set is in its left panel
  const shown = qm.tools.filter((t) => t.primary || t.id === active);
  return [
    btn(null, 'Select', 'select'),
    ...shown.map((t) => {
      const item = btn(t.id, t.label, t.icon, t.key);
      const menu = t.menu;
      if (!menu) return item;
      // Options: the small arrow, as on the main toolbar's buttons
      const main = item.querySelector<HTMLElement>('.qb-btn')!;
      item.classList.add('has-menu');
      item.append(
        h(
          'button',
          {
            type: 'button',
            class: 'qb-arrow',
            title: `${t.label} options`,
            'aria-label': `${t.label} options`,
            'aria-haspopup': 'menu',
            onClick: (e: MouseEvent) => {
              e.stopPropagation();
              menu(main);
            },
          },
          icon('chevronDown', 10, 2.4)
        )
      );
      main.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        menu(main);
      });
      return item;
    }),
    ...(qm.close
      ? [
          h('div', { class: 'qb-div' }),
          h(
            'div',
            { class: 'qb-item' },
            h(
              'button',
              {
                type: 'button',
                class: 'qb-btn',
                title: `Close ${qm.label}`,
                'aria-label': `Close ${qm.label}`,
                onClick: () => qm.close?.(),
              },
              icon('close', 18)
            )
          ),
        ]
      : []),
  ];
}

onQuickModeChange((tabId) => {
  const tab = activeTab();
  if (tab?.id === tabId) renderQuickbar(tab);
});

/** Puts the quick toolbar where it was dragged to, kept inside the page
 *  area: a smaller window (snapped, Split View) moves it in, and a bigger
 *  one lets it go back */
function placeQuickbar() {
  const pos = getPrefs().quickbarPos;
  const bar = $('#quickbar');
  const stage = $('#doc-stage');
  // (hidden: Home is showing; it's placed when the document shows again)
  if (!pos || !stage.clientWidth) return;
  const w = bar.offsetWidth || 48;
  const h = bar.offsetHeight || 60;
  bar.style.left = `${Math.max(4, Math.min(pos.x, stage.clientWidth - w - 4))}px`;
  bar.style.top = `${Math.max(4, Math.min(pos.y, stage.clientHeight - h - 4))}px`;
}
new ResizeObserver(() => placeQuickbar()).observe($('#doc-stage'));

function makeDraggable(el: HTMLElement, handle: HTMLElement) {
  handle.onpointerdown = (e) => {
    const stage = el.parentElement!.getBoundingClientRect();
    const start = el.getBoundingClientRect();
    const dx = e.clientX - start.left;
    const dy = e.clientY - start.top;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (m) => {
      const x = Math.max(
        4,
        Math.min(m.clientX - dx - stage.left, stage.width - start.width - 4)
      );
      const y = Math.max(
        4,
        Math.min(m.clientY - dy - stage.top, stage.height - start.height - 4)
      );
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    };
    handle.onpointerup = () => {
      handle.onpointermove = null;
      handle.onpointerup = null;
      setPrefs({ quickbarPos: { x: el.offsetLeft, y: el.offsetTop } });
    };
  };
  // Double-click the grip to put the toolbar back
  handle.ondblclick = () => {
    el.style.left = '';
    el.style.top = '';
    setPrefs({ quickbarPos: null });
  };
}

/* Page thumbnails: right-click for page actions, drag to reorder ------ */

/** A step's name from what its toast said ("Cropped 3 pages") */
function stepName(done?: string): string {
  const t = done?.trim().replace(/[.!]$/, '');
  return t || 'Change to the pages';
}

/**
 * Changes a document's pages (see pages.ts): its current bytes, with any
 * annotations, go through `change` and the tab reopens on the result at
 * `page` (1-based). The previous version is kept for Ctrl+Z.
 */
async function changePages(
  tab: Tab,
  change: (bytes: ArrayBuffer) => Promise<ArrayBuffer>,
  page: number,
  done?: string,
  keepSelection = false,
  /** What a failure says ("Couldn't add page numbers") */
  failed = "Couldn't change the pages",
  /** Start from the document exactly as opened or saved when it's
   *  unchanged (docBytesAsIs: signature tools) */
  asIs = false,
  /** Where its pages go (rearrange) */
  moves?: pageMoves.PageMoves
): Promise<boolean> {
  if (tab.loading || tab.blank || tab.fullTool || tab.pageBusy) return false;
  tab.pageBusy = true;
  try {
    const bytes = asIs
      ? await docBytesAsIs(tab, 'change')
      : await viewer.exportBytes(tab.id);
    if (!bytes) throw new Error('the document is still loading');
    const before = keepVersion(bytes);
    // (a copy, unless the one kept is: a tool may hand the buffer on to a
    // worker)
    const changed = await change(before === bytes ? bytes.slice(0) : bytes);
    const after = keepVersion(changed);
    // Pages that moved or went away: the selection no longer fits them
    if (!keepSelection) setPageSelection(tab, null);
    // The viewer's steps go with the document it holds: they become
    // versions, so Undo still takes them back one by one afterwards
    await freezeLiveSteps(tab, before);
    const had = tab.page.total;
    const places =
      moves && (() => pageMoves.placesOf(moves, had, tab.page.total));
    await showPageVersion(tab, after, page, undefined, places);
    const step: EditStep = {
      kind: 'doc',
      name: stepName(done),
      before,
      after,
      places: places?.(),
    };
    pushStep(tab, step);
    renderUndo();
    if (done)
      toast(done, {
        label: 'Undo',
        onClick: () => void undoTo(tab, step),
      });
    return true;
  } catch (err) {
    // (Stop pressed: the document stays as it was, and that's all)
    if (err instanceof ToolStopped) return false;
    console.error(err);
    toast(
      // (a tool's own words are said as they are: "unencrypted" isn't a
      // password-protected PDF)
      !(err instanceof ToolSaid) && /encrypt/i.test(String(err))
        ? "Pages of a password-protected PDF can't be changed here. Remove its password first (Protect ▸ Remove password)."
        : `${failed}: ${(err as Error).message ?? err}`
    );
    return false;
  } finally {
    tab.pageBusy = false;
  }
}

/** changePages for a change that moves, adds or removes pages: tools with
 *  work not in the document yet put it in first, or keep it with its page */
async function rearrange(
  tab: Tab,
  change: (bytes: ArrayBuffer) => Promise<ArrayBuffer>,
  page: number,
  moves: pageMoves.PageMoves,
  done?: string,
  failed?: string
): Promise<boolean> {
  for (const fn of [...(beforePagesFns.get(tab.id) ?? [])])
    try {
      await fn();
    } catch (err) {
      console.error(err);
    }
  return changePages(tab, change, page, done, false, failed, false, moves);
}

/** Shows another version of the document's pages, keeping the zoom and
 *  the open panel, and marks it changed */
async function showPageVersion(
  tab: Tab,
  bytes: Version,
  page: number,
  /** Keep this scroll position (the pages didn't move) */
  scroll?: DocView['scroll'],
  /** Once it's shown: each page's place, by its place before (page-moves) */
  places?: () => number[]
) {
  // (pages being dragged from it are the old version's)
  if (leaving !== tab) endDragFrom(tab.id);
  const panel = viewer.activePanel(tab.id);
  const zoom = viewer.zoom(tab.id) ?? undefined;
  // (copies: the viewer may take the buffer, and Undo keeps this one)
  const copy = () =>
    bytes instanceof Blob ? bytes.arrayBuffer() : bytes.slice(0);
  // (a very large file isn't read a second time for a form)
  const shown = versionSize(bytes) > INSPECT_MAX_BYTES ? null : await copy();
  // The fields on the page are the old version's: they go until the new
  // version's are read (inspectDoc)
  closeForm(tab);
  readAloud.documentChanged(tab.id);
  await viewer.replace(tab.id, await copy(), {
    page,
    zoom: zoom ?? 1,
    scroll,
  });
  if (!tabs.includes(tab)) return;
  // A new document underneath: the viewer's and the form's own undo start
  // over (their steps were made versions: freezeLiveSteps)
  tab.formUndo = [];
  tab.formRedo = [];
  tab.base = bytes;
  tab.viewerStale = false;
  split.pagesChanged(tab.id);
  void inspectDoc(tab, shown);
  if (panel) viewer.toggleSidebar(tab.id, panel.id, panel.tab);
  tab.page = viewer.pageInfo(tab.id) ?? tab.page;
  tab.version++;
  renderTabs();
  if (activeId === tab.id) renderDocChrome(tab);
  scheduleRecoveryCopy(tab);
  const now = places?.();
  for (const fn of [...(docChangedFns.get(tab.id) ?? [])]) fn(now);
}

/* Undo and redo ---------------------------------------------------------
   One list of steps per document (tab.edits; tab.editsRedo for redo), in
   the order they were made, whatever made them: a comment or markup (the
   viewer undoes those itself), a form field, a page change, applied
   redactions.

   The viewer's own undo only lasts as long as the document it holds: a
   page change, applied redactions or undoing one of them gives it another
   document. So a copy of the document is kept soon after each of its steps
   (keepUndoCopy), and just before the document is replaced those steps
   become versions of their own (freezeLiveSteps): Undo then takes them
   back one at a time as before, by showing the version before each. */

/** How long after an edit its copy is taken: edits in quicker succession
 *  share one (undone together once they're versions) */
const UNDO_COPY_DELAY_MS = 600;
/** Copies kept after the viewer's and the form's steps (the latest ones) */
const UNDO_COPY_LIMIT = 30;
/** Memory for all the versions kept for one document; past it, the oldest
 *  steps go */
const UNDO_MEMORY = 768 * 2 ** 20;
/** No copies after each edit for documents bigger than this (each would
 *  take long to make): their edits before a page change are undone
 *  together */
const UNDO_COPY_MAX_DOC = 160 * 2 ** 20;
/** Steps kept by name */
const UNDO_STEP_LIMIT = 400;

const undoCopyTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** The latest copy, with the version it's of (a recovery copy reuses it) */
const lastUndoCopy = new WeakMap<
  Tab,
  { version: number; bytes: ArrayBuffer }
>();

const versionSize = (v: Version) => (v instanceof Blob ? v.size : v.byteLength);
/** To be kept for undo: a large document not in memory */
const keepVersion = (bytes: ArrayBuffer): Version =>
  bytes.byteLength > LARGE_BYTES ? new Blob([bytes]) : bytes;

/** The document's size, from where its undo starts */
function baseSize(tab: Tab): number {
  return tab.base ? versionSize(tab.base) : 0;
}

/** A new step: Redo's list is over */
function pushStep(tab: Tab, step: EditStep) {
  (tab.edits ??= []).push(step);
  tab.editsRedo = [];
  trimUndo(tab);
}

/** Nothing to undo: the document is as `base` (opened, read again from
 *  disk, signed) */
function resetUndo(tab: Tab, base?: Blob | ArrayBuffer) {
  tab.edits = [];
  tab.editsRedo = [];
  tab.redacted = undefined;
  tab.formUndo = [];
  tab.formRedo = [];
  tab.base = base;
  tab.viewerStale = false;
  clearTimeout(undoCopyTimers.get(tab.id));
  lastUndoCopy.delete(tab);
  renderUndo();
}

/** The document changed with no step of its own (a form's scripts, typing
 *  on in the same field): the latest step's copy is out of date */
function staleUndoCopy(tab: Tab) {
  const top = tab.edits?.at(-1);
  if (top && top.kind !== 'doc') top.snap = undefined;
}

function scheduleUndoCopy(tab: Tab) {
  clearTimeout(undoCopyTimers.get(tab.id));
  undoCopyTimers.set(
    tab.id,
    setTimeout(() => void keepUndoCopy(tab), UNDO_COPY_DELAY_MS)
  );
}

/** Copies the document as it is now: it's what the latest step left */
async function keepUndoCopy(tab: Tab) {
  undoCopyTimers.delete(tab.id);
  const step = tab.edits?.at(-1);
  if (!tabs.includes(tab) || !step || step.kind === 'doc' || step.snap) return;
  if (baseSize(tab) > UNDO_COPY_MAX_DOC) return;
  // Busy: a little later
  if (tab.loading || tab.pageBusy || tab.committing)
    return scheduleUndoCopy(tab);
  const version = tab.version;
  const bytes = await viewer.exportBytes(tab.id).catch((): null => null);
  // Changed meanwhile: the copy isn't of this step (the next one is taken)
  if (!bytes || tab.version !== version || tab.edits?.at(-1) !== step) return;
  step.snap = bytes;
  lastUndoCopy.set(tab, { version, bytes });
  trimUndo(tab);
}

/** Keeps the versions within UNDO_COPY_LIMIT and UNDO_MEMORY */
function trimUndo(tab: Tab) {
  const log = (tab.edits ??= []);
  const redo = (tab.editsRedo ??= []);
  // (it can't be taken back any more: what it redacted stays redacted)
  const dropStep = (step: EditStep) => {
    if (step.redacted?.length) (tab.redacted ??= []).push(...step.redacted);
  };
  const size = () => {
    const seen = new Set<Version>();
    let n = 0;
    for (const st of [...log, ...redo])
      for (const b of [st.snap, st.before, st.after])
        if (b && !seen.has(b)) {
          seen.add(b);
          // (a Blob is mostly on disk)
          n += versionSize(b) / (b instanceof Blob ? 4 : 1);
        }
    return n;
  };
  // (a step without its copy is undone with the next one, once versions)
  let copies = 0;
  for (let i = log.length - 1; i >= 0; i--)
    if (log[i].snap && ++copies > UNDO_COPY_LIMIT) log[i].snap = undefined;
  if (size() > UNDO_MEMORY) {
    for (let i = 0; i < log.length - 1 && size() > UNDO_MEMORY; i++)
      log[i].snap = undefined;
    // The oldest versions, then the furthest redo steps
    while (size() > UNDO_MEMORY && log.length > 1 && log[0].kind === 'doc')
      dropStep(log.shift()!);
    while (size() > UNDO_MEMORY && redo.length) redo.shift();
  }
  if (log.length > UNDO_STEP_LIMIT)
    log.splice(0, log.length - UNDO_STEP_LIMIT).forEach(dropStep);
}

/** Its name, for several steps undone at once */
function groupName(names: string[]): string {
  return names.length === 1
    ? names[0]
    : `${names.at(-1)} + ${names.length - 1} more`;
}

/**
 * The document is about to be replaced: the steps the viewer (or the form)
 * would undo itself become versions of the document. `current` is the
 * document as it is now, if the caller has it. The undo list's live steps
 * run from `base`; Redo's (undone in the viewer) from `current`.
 */
async function freezeLiveSteps(tab: Tab, current?: Version | null) {
  const log = (tab.edits ??= []);
  const redo = (tab.editsRedo ??= []);
  let i = log.length;
  while (i > 0 && log[i - 1].kind !== 'doc') i--;
  const live = log.slice(i);
  let r = redo.length;
  while (r > 0 && redo[r - 1].kind !== 'doc') r--;
  // (the next to redo first)
  const liveRedo = redo.slice(r).reverse();
  if (!live.length && !liveRedo.length) return;
  if (!current) {
    const bytes = await viewer.exportBytes(tab.id).catch((): null => null);
    current = bytes && keepVersion(bytes);
  }
  const base = tab.base;
  log.splice(i);
  redo.splice(r);
  // Nothing to compare with: these steps can't be taken back on their own
  if (!current) return;
  if (base) {
    let prev = base;
    let names: string[] = [];
    live.forEach((st, k) => {
      names.push(st.name);
      const last = k === live.length - 1;
      if (!last && !st.snap) return;
      const next = last ? current! : st.snap!;
      log.push({
        kind: 'doc',
        name: groupName(names),
        before: prev,
        after: next,
        samePages: true,
      });
      prev = next;
      names = [];
    });
  }
  // Redo: from the document now, to each step's copy (steps undone before
  // their copy was taken can't be redone)
  let prev = current;
  let names: string[] = [];
  const frozen: EditStep[] = [];
  for (const st of liveRedo) {
    names.push(st.name);
    if (!st.snap) continue;
    frozen.push({
      kind: 'doc',
      name: groupName(names),
      before: prev,
      after: st.snap,
      samePages: true,
    });
    prev = st.snap;
    names = [];
  }
  redo.push(...frozen.reverse());
  trimUndo(tab);
}

/** Runs undo work for a document after any already under way */
function queueUndo<T>(tab: Tab, work: () => Promise<T>): Promise<T> {
  const run = (tab.undoQueue ?? Promise.resolve()).then(work);
  tab.undoQueue = run.catch((): undefined => undefined);
  return run;
}

/** Undo (or redo) a document step: the version before (after) it shows */
async function applyDocStep(
  tab: Tab,
  step: EditStep,
  action: 'undo' | 'redo'
): Promise<boolean> {
  if (tab.loading || tab.pageBusy) return false;
  tab.pageBusy = true;
  try {
    // Steps undone in the viewer, waiting in Redo's list, go with it too
    await freezeLiveSteps(tab);
    const from = action === 'undo' ? tab.edits! : tab.editsRedo!;
    const to = action === 'undo' ? 'editsRedo' : 'edits';
    // (freezing touches only the viewer's and the form's steps)
    if (from.at(-1) !== step) return false;
    const bytes = action === 'undo' ? step.before : step.after;
    if (!bytes) return false;
    const scroll = step.samePages ? viewer.scrollPos(tab.id) : undefined;
    if (!step.samePages) setPageSelection(tab, null);
    const { places } = step;
    const had = tab.page.total;
    await showPageVersion(
      tab,
      bytes,
      tab.page.current || 1,
      scroll,
      places &&
        (() => (action === 'undo' ? pageMoves.takenBack(places, had) : places))
    );
    // (taken off only once it's shown: a failure keeps the step)
    from.pop();
    (tab[to] ??= []).push(step);
    return true;
  } catch (err) {
    console.error(err);
    toast(
      `Couldn't ${action} “${step.name}”: ${(err as Error).message ?? err}`
    );
    return false;
  } finally {
    tab.pageBusy = false;
  }
}

/** Undo (or redo) the latest step, whatever made it. False: nothing was
 *  undone. One at a time: presses that come quicker wait their turn. */
let viewerStepping = false;
function stepEdit(
  tab: Tab,
  action: 'undo' | 'redo',
  withTool = true
): Promise<boolean> {
  return queueUndo(tab, () => stepEditNow(tab, action, withTool));
}
async function stepEditNow(
  tab: Tab,
  action: 'undo' | 'redo',
  withTool = true
): Promise<boolean> {
  if (!tabs.includes(tab)) return false;
  if (withTool && toolSteps(tab)?.step(action)) {
    renderUndo();
    return true;
  }
  const logOf = (a: 'undo' | 'redo') =>
    a === 'undo' ? (tab.edits ??= []) : (tab.editsRedo ??= []);
  const back = action === 'undo' ? 'redo' : 'undo';
  const log = logOf(action);
  const top = log.at(-1);
  try {
    if (top?.kind === 'doc') return await applyDocStep(tab, top, action);
    if (top?.kind === 'form') {
      log.pop();
      // A change that can't be taken back (a radio button or an option
      // can't be unchosen) is passed over: the edit before it goes back
      if (await stepForm(tab, action)) {
        logOf(back).push(top);
        return true;
      }
      return stepEditNow(tab, action, withTool);
    }
    // The viewer's own step (or, with nothing in the list, one it made
    // that the list missed: not once it holds steps from before applied
    // redactions, which aren't its to undo)
    if (top || !tab.viewerStale) {
      viewerStepping = true;
      try {
        if (viewer.history(tab.id, action)) {
          if (top?.kind === 'viewer') logOf(back).push(log.pop()!);
          // (a text box brought back opens for typing, and Ctrl+Z then went
          // to it: it's let go)
          for (const ms of [0, 80, 250, 600])
            setTimeout(() => viewer.endTyping(), ms);
          return true;
        }
      } finally {
        viewerStepping = false;
      }
    }
    // (the viewer has nothing left to step: its names in the list go)
    if (top?.kind === 'viewer') {
      while (log.at(-1)?.kind === 'viewer') log.pop();
      if (log.length) return stepEditNow(tab, action, withTool);
    }
    return false;
  } finally {
    renderUndo();
  }
}

/** The open tool's own Undo and Redo (Prepare a form's fields before
 *  they're applied), taken before the document's */
function toolSteps(tab: Tab) {
  const pt = tab.panelTool;
  return pt && 'custom' in pt ? pt.mounted.steps : undefined;
}

/** The steps Undo (or Redo) would take, latest first, by name */
function undoSteps(tab: Tab, action: 'undo' | 'redo'): string[] {
  const log = (action === 'undo' ? tab.edits : tab.editsRedo) ?? [];
  const viewerCan = viewer.canStep(tab.id, action);
  const out: string[] = [...(toolSteps(tab)?.labels(action) ?? [])];
  for (const step of [...log].reverse()) {
    if (step.kind === 'viewer' && !viewerCan) continue;
    out.push(step.name);
  }
  // (a viewer edit the list missed)
  if (viewerCan && !tab.viewerStale && !log.some((x) => x.kind === 'viewer'))
    out.unshift('Edit comments and markup');
  return out;
}

/** Undo (or redo) several steps: back to one picked from the list */
let stepping = false;
async function stepMany(
  tab: Tab,
  action: 'undo' | 'redo',
  n: number,
  withTool = true
) {
  if (stepping) return;
  stepping = true;
  try {
    for (let i = 0; i < n; i++)
      if (!(await stepEdit(tab, action, withTool))) break;
  } finally {
    stepping = false;
    renderUndo();
  }
}

/** Undo back to this step (a toast's Undo): it, and anything done since */
async function undoTo(tab: Tab, step: EditStep): Promise<void> {
  const i = tab.edits?.indexOf(step) ?? -1;
  // (the document's steps only: not a tool's own since)
  if (i >= 0) await stepMany(tab, 'undo', tab.edits!.length - i, false);
}

/** The Undo and Redo buttons beside Save: what they'd undo, in their
 *  tooltips; available while the document is shown (a full-page tool has
 *  its own) */
function renderUndo() {
  // (called as the window starts too, before everything here is set up)
  try {
    drawUndo();
  } catch {
    /* drawn with the document */
  }
}
function drawUndo() {
  const tab = activeTab();
  const usable = !!tab && !tab.blank && !tab.loading && !tab.fullTool;
  for (const action of ['undo', 'redo'] as const) {
    const btn = document.getElementById(
      `${action}-btn`
    ) as HTMLButtonElement | null;
    if (!btn) continue;
    const steps = usable && tab ? undoSteps(tab, action) : [];
    const word = action === 'undo' ? 'Undo' : 'Redo';
    const key = formatCombo(
      keysFor(SHORTCUTS.find((x) => x.id === action)!, isMac)[0],
      isMac
    );
    // (tools with steps of their own, which Ctrl+Z takes back first:
    // signatures placed before Done, Edit text's typing)
    const toolOwn =
      usable &&
      /^(sign-pdf|edit-pdf-text)$/.test(tab?.panelTool?.tool.id ?? '');
    btn.disabled = !usable || (!steps.length && !toolOwn);
    const tip = steps.length
      ? `${word}: ${steps[0]} (${key}). Right-click for every step`
      : usable
        ? `${word} (${key})`
        : word;
    // (the tooltip moves a title into data-tip once it has shown it)
    btn.setAttribute(btn.hasAttribute('data-tip') ? 'data-tip' : 'title', tip);
    btn.setAttribute(
      'aria-label',
      steps.length ? `${word}: ${steps[0]}` : word
    );
  }
}

/** The buttons do what the keys do, wherever focus is (a tool's own steps
 *  first, as Ctrl+Z there) */
function pressUndoKey(action: 'undo' | 'redo') {
  // (not while a dialog is open: as the keys, they wait)
  if (document.querySelector('.dlg-backdrop')) return;
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'z',
      code: 'KeyZ',
      ctrlKey: !isMac,
      metaKey: isMac,
      shiftKey: action === 'redo',
      bubbles: true,
      cancelable: true,
      composed: true,
    })
  );
  setTimeout(renderUndo, 50);
}

/** Right-click on Undo: every step Undo can take back, latest first, to go
 *  back to any of them; on Redo, every step it can bring back */
function showUndoList(anchor: HTMLElement, action: 'undo' | 'redo') {
  const tab = activeTab();
  if (!tab || tab.blank || tab.loading || tab.fullTool) return;
  const steps = undoSteps(tab, action).slice(0, 25);
  const items: MenuItem[] = steps.map((name, i) => ({
    label: name,
    shortcut: i ? `${i + 1} steps` : undefined,
    icon: icon(action, 16),
    onClick: () => void stepMany(tab, action, i + 1),
  }));
  if (!items.length)
    items.push({
      label: action === 'undo' ? 'Nothing to undo' : 'Nothing to redo',
      disabled: true,
    });
  helpContext('undo-history', showMenu(anchor, items));
}

for (const action of ['undo', 'redo'] as const) {
  const btn = document.getElementById(`${action}-btn`);
  btn?.addEventListener('click', () => pressUndoKey(action));
  btn?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showUndoList(btn, action);
  });
}

/** Is this one of the viewer's page thumbnails: a box holding the page
 *  image, captioned with the page's label (its number, or i, ii, A-1… in
 *  a document with page labels) */
function isThumb(n: unknown): n is HTMLElement {
  // Cheapest tests first: this runs over the viewer's elements
  return (
    n instanceof HTMLElement &&
    n.style.position === 'absolute' &&
    !!n.querySelector(':scope > div > img, :scope > div > canvas') &&
    !!n.querySelector(':scope > div > span')?.textContent?.trim()
  );
}

/** The page (0-based) a thumbnail shows: by its place in the list, as its
 *  caption is a label ("1" may be the fourth page, after i, ii, iii) */
function thumbPage(n: HTMLElement): number {
  const tab = activeDoc();
  const top = parseFloat(n.style.top);
  const page =
    tab && Number.isFinite(top) ? viewer.thumbPage(tab.id, top) : null;
  return page ?? parseInt(n.textContent!.trim(), 10) - 1;
}

/** The thumbnail an event is on, in the viewer's page thumbnails panel */
function thumbFor(e: Event): { item: HTMLElement; page: number } | null {
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement) || n.id === 'viewer-host') break;
    if (isThumb(n)) {
      thumbRoot = n.getRootNode();
      return { item: n, page: thumbPage(n) };
    }
  }
  return null;
}

/** The thumbnails list an event is over (on a thumbnail or between them) */
function thumbListFor(
  e: Event
): { list: HTMLElement; scroller: HTMLElement } | null {
  const hit = thumbFor(e);
  const parent = hit?.item.parentElement;
  if (parent?.parentElement)
    return { list: parent, scroller: parent.parentElement };
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement) || n.id === 'viewer-host') break;
    const list = n.firstElementChild;
    if (
      n.style.overflowY === 'auto' &&
      list instanceof HTMLElement &&
      [...list.children].some(isThumb)
    ) {
      thumbRoot = n.getRootNode();
      return { list, scroller: n };
    }
  }
  return null;
}

/** Where something dropped at height `y` would go in the thumbnails list:
 *  before page `before` (0-based; the page count for the end), and where to
 *  draw the line that shows it */
function dropSpot(
  list: HTMLElement,
  scroller: HTMLElement,
  y: number
): { before: number; top: number; left: number; width: number } | null {
  let best: { el: HTMLElement; page: number } | null = null;
  let dist = Infinity;
  for (const el of list.children) {
    if (!isThumb(el)) continue;
    const r = el.getBoundingClientRect();
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
    if (d < dist) {
      dist = d;
      best = { el, page: thumbPage(el) };
    }
  }
  if (!best) return null;
  const r = best.el.getBoundingClientRect();
  const after = y > r.top + r.height / 2;
  const sr = scroller.getBoundingClientRect();
  return {
    before: best.page + (after ? 1 : 0),
    top: Math.round(after ? r.bottom + 4 : r.top - 6),
    left: sr.left + 8,
    width: sr.width - 16,
  };
}

/* Several pages selected: Ctrl/Cmd+click adds or removes one, Shift+click a
   range. Page actions and dragging then apply to all of them. */

/** The thumbnails panel's root (the viewer draws it in a shadow root) */
let thumbRoot: Node | null = null;
let selectionObserver: MutationObserver | null = null;

/** The pages an action on `page` applies to: the selection if `page` is in
 *  it, otherwise just that page */
function actionPages(tab: Tab, page: number): number[] {
  return tab.pageSel?.has(page) && tab.pageSel.size > 1
    ? [...tab.pageSel].sort((a, b) => a - b)
    : [page];
}

function setPageSelection(tab: Tab, pages: Iterable<number> | null) {
  const next = new Set(pages ?? []);
  tab.pageSel = next.size ? next : undefined;
  paintPageSelection();
  const sorted = [...next].sort((a, b) => a - b);
  for (const fn of [...(pageSelFns.get(tab.id) ?? [])]) fn(sorted);
}

/** Tools following a tab's thumbnail selection */
const pageSelFns = new Map<string, Set<(pages: number[]) => void>>();

/** A tab's thumbnail selection, for page-select.ts */
function tabSelection(tab: Tab): PageSelection {
  return {
    get: () => [...(tab.pageSel ?? [])].sort((a, b) => a - b),
    set: (pages) => setPageSelection(tab, pages),
    on: (fn) => listen(pageSelFns, tab.id, fn),
  };
}

/** A page tool is open: a plain click on a thumbnail picks that page */
function pageToolOpen(tab: Tab): boolean {
  const pt = tab.panelTool;
  if (!pt || !('native' in pt)) return false;
  if ('custom' in pt)
    return /^(organize-pdf|pdf-multi-tool|remove-blank-pages)$/.test(
      pt.tool.id
    );
  return (
    pt.tool.id === 'rotate-pdf' ||
    fieldsOf(pt.spec).some((f) => f.kind === 'pages')
  );
}

/** Marks the selected thumbnails; the viewer redraws the list as it
 *  scrolls, so this runs again whenever it does */
function paintPageSelection() {
  const root = thumbRoot as (ShadowRoot | Document) | null;
  if (!root?.querySelectorAll) return;
  const sel = activeDoc()?.pageSel;
  const marked = root.querySelectorAll('[data-pw-selected]');
  if (!sel) {
    // Nothing selected: unmark, and stop following the list
    for (const el of marked) el.removeAttribute('data-pw-selected');
    selectionObserver?.disconnect();
    selectionObserver = null;
    return;
  }
  if (!root.querySelector('#pw-page-selection')) {
    const style = document.createElement('style');
    style.id = 'pw-page-selection';
    style.textContent = `
      [data-pw-selected] > div:first-child {
        outline: 3px solid var(--ep-accent-primary, #3b63fb);
        outline-offset: 2px;
      }
      [data-pw-selected] span { font-weight: 700; }`;
    (root instanceof Document ? root.head : root).append(style);
  }
  for (const el of root.querySelectorAll('div[style*="position: absolute"]')) {
    if (!isThumb(el)) continue;
    const on = sel.has(thumbPage(el));
    if (on !== el.hasAttribute('data-pw-selected'))
      el.toggleAttribute('data-pw-selected', on);
  }
  if (!selectionObserver) {
    let queued = false;
    selectionObserver = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        paintPageSelection();
      });
    });
    selectionObserver.observe(root, { childList: true, subtree: true });
  }
}

/** Ctrl/Cmd+click and Shift+click on a thumbnail */
function selectWithClick(tab: Tab, page: number, e: PointerEvent) {
  const current = (tab.page.current || 1) - 1;
  const sel = new Set(tab.pageSel ?? [current]);
  if (e.shiftKey) {
    const from = tab.pageAnchor ?? current;
    const [a, b] = from < page ? [from, page] : [page, from];
    if (!(e.ctrlKey || e.metaKey)) sel.clear();
    for (let i = a; i <= b; i++) sel.add(i);
  } else {
    if (sel.has(page) && sel.size > 1) sel.delete(page);
    else sel.add(page);
    tab.pageAnchor = page;
  }
  setPageSelection(tab, sel);
}

/** The right-click menu for a page thumbnail (or the selected pages) */
function pageMenu(tab: Tab, page: number, x: number, y: number) {
  const total = tab.page.total || viewer.pageInfo(tab.id)?.total || 1;
  const pages = actionPages(tab, page);
  if (pages.length === 1 && tab.pageSel) setPageSelection(tab, null);
  const go = (
    change: (b: ArrayBuffer) => Promise<ArrayBuffer>,
    at: number,
    done?: string,
    keepSelection = false
  ): void => void changePages(tab, change, at, done, keepSelection);
  /** …for one that moves, adds or removes pages */
  const goMoving = (
    change: (b: ArrayBuffer) => Promise<ArrayBuffer>,
    at: number,
    moves: pageMoves.PageMoves,
    done?: string
  ): void => void rearrange(tab, change, at, moves, done);
  if (pages.length > 1) {
    const count = `${pages.length} pages`;
    const first = pages[0] + 1;
    return showMenu(menuPoint(x, y), [
      {
        label: `Rotate ${count} clockwise`,
        icon: icon('rotate', 16),
        onClick: () =>
          go((b) => rotatePages(b, pages, 90), first, undefined, true),
      },
      {
        label: `Rotate ${count} counterclockwise`,
        icon: icon('rotateCcw', 16),
        onClick: () =>
          go((b) => rotatePages(b, pages, -90), first, undefined, true),
      },
      { divider: true },
      {
        label: `Extract ${count}`,
        icon: icon('fileOut', 16),
        onClick: () => void extractToTab(tab, pages),
      },
      { divider: true },
      ...clipboardItems(tab, pages, total),
      { divider: true },
      {
        label: `Delete ${count}`,
        icon: icon('trash', 16),
        disabled: pages.length >= total,
        onClick: () =>
          goMoving(
            (b) => deletePages(b, pages),
            Math.min(first, total - pages.length),
            pageMoves.removed(pages),
            `Deleted ${count}`
          ),
      },
    ]);
  }
  const n = page + 1;
  showMenu(menuPoint(x, y), [
    {
      label: 'Rotate clockwise',
      icon: icon('rotate', 16),
      onClick: () => go((b) => rotatePages(b, [page], 90), n),
    },
    {
      label: 'Rotate counterclockwise',
      icon: icon('rotateCcw', 16),
      onClick: () => go((b) => rotatePages(b, [page], -90), n),
    },
    { divider: true },
    {
      label: 'Insert blank page after',
      icon: icon('filePlus', 16),
      onClick: () =>
        goMoving(
          (b) => insertBlankPage(b, page),
          n + 1,
          pageMoves.added(page + 1)
        ),
    },
    {
      label: 'Insert pages from a file…',
      icon: icon('folder', 16),
      onClick: async () => {
        const picked = (await pickFiles()).find((p) => isPdf(p.file));
        if (!picked) return;
        const other = await picked.file.arrayBuffer();
        goMoving(
          (b) => insertPagesFrom(b, page, other),
          n + 1,
          pageMoves.added(page + 1),
          `Inserted ${picked.file.name} after page ${n}`
        );
      },
    },
    ...(desktop?.scan
      ? [
          {
            label: 'Insert pages from scanner…',
            icon: icon('scan', 16),
            onClick: (): void => void scanToPdf({ insert: { tab, page } }),
          },
        ]
      : []),
    {
      label: 'Extract page',
      icon: icon('fileOut', 16),
      onClick: () => void extractToTab(tab, [page]),
    },
    { divider: true },
    ...clipboardItems(tab, [page], total),
    { divider: true },
    {
      label: 'Move up',
      icon: icon('chevronUp', 16),
      disabled: page === 0,
      onClick: () =>
        goMoving(
          (b) => movePage(b, page, page - 1),
          n - 1,
          pageMoves.moved([page], page - 1)
        ),
    },
    {
      label: 'Move down',
      icon: icon('chevronDown', 16),
      disabled: page >= total - 1,
      onClick: () =>
        goMoving(
          (b) => movePage(b, page, page + 1),
          n + 1,
          pageMoves.moved([page], page + 2)
        ),
    },
    { divider: true },
    {
      label: 'Delete page',
      icon: icon('trash', 16),
      disabled: total <= 1,
      onClick: () =>
        goMoving(
          (b) => deletePages(b, [page]),
          Math.min(n, total - 1),
          pageMoves.removed([page]),
          `Deleted page ${n}`
        ),
    },
  ]);
}

/** "page 3", or "4 pages" */
const pagesWord = (pages: number[]) =>
  pages.length === 1 ? `page ${pages[0] + 1}` : `${pages.length} pages`;

/** The file name of a PDF of these pages: "Report (page 3).pdf" */
const pagesName = (tab: Tab, pages: number[]) =>
  `${tab.name.replace(/\.pdf$/i, '')} (${pagesWord(pages)}).pdf`;

/** A document's pages couldn't be copied: why */
function pagesNotCopied(err: unknown) {
  console.error(err);
  toast(
    /encrypt/i.test(String(err))
      ? "Pages of a password-protected PDF can't be copied here. Remove its password first (Protect ▸ Remove password)."
      : `Couldn't copy the pages: ${(err as Error).message ?? err}`
  );
}

/** A PDF of these pages as they are now; null: it couldn't be made (said) */
async function pagesOf(tab: Tab, pages: number[]): Promise<ArrayBuffer | null> {
  await settleForms([tab]);
  const bytes = await exportDoc(tab, 'copy the pages of');
  if (!bytes) return null;
  try {
    return await extractPages(bytes, pages);
  } catch (err) {
    pagesNotCopied(err);
    return null;
  }
}

/** Copies pages into a new, unsaved tab (`move`: they leave this document) */
async function extractToTab(tab: Tab, pages: number[], move = false) {
  await settleForms([tab]);
  const was = tab.version;
  const out = await pagesOf(tab, pages);
  if (!out) return;
  const what = pagesWord(pages);
  const name = uniqueTabName(pagesName(tab, pages));
  const file = new File([out], name, { type: 'application/pdf' });
  const t = await openDocument(file, {}, undefined, undefined, {});
  if (!t) return;
  const left = move && (await takeOut(tab, pages, was, `Moved ${what}`));
  savePrompt(
    t,
    `${left ? 'Moved' : 'Extracted'} ${what} to a new tab. It isn't saved yet`
  );
  if (move && !left) toast(stayed(tab, pages));
}

/** Moved to another document, the pages leave this one: its Undo step, or
 *  null when they stay (the document needs a page, or changed since) */
async function takeOut(
  tab: Tab,
  pages: number[],
  /** The version they were copied from */
  version: number,
  name: string
): Promise<EditStep | null> {
  const total = tab.page.total;
  if (
    !tabs.includes(tab) ||
    pages.length >= total ||
    tab.version !== version ||
    !(await rearrange(
      tab,
      (b) => deletePages(b, pages),
      Math.min(pages[0] + 1, total - pages.length),
      pageMoves.removed(pages)
    ))
  )
    return null;
  return nameStep(tab, name);
}

const stayed = (tab: Tab, pages: number[]) =>
  pages.length >= tab.page.total
    ? `The pages were copied and also stay in ${tab.name}: a PDF needs at least one page`
    : `The pages were copied and also stay in ${tab.name}`;

/** Names the step just made (one without a message of its own) */
function nameStep(tab: Tab, name: string): EditStep | null {
  const step = tab.edits?.at(-1);
  if (step?.kind !== 'doc') return null;
  step.name = name;
  renderUndo();
  return step;
}

/** Extract ▸ Delete the pages afterwards: they've been saved. false: they
 *  stay (said) */
async function dropExtracted(
  tab: Tab,
  pages: number[],
  version: number
): Promise<boolean> {
  const total = tab.page.total;
  if (!tabs.includes(tab)) return false;
  if (pages.length >= total || tab.version !== version) {
    toast(
      pages.length >= total
        ? `The pages also stay in ${tab.name}: a PDF needs at least one page`
        : `${tab.name} has changed since, so the pages stay in it`
    );
    return false;
  }
  return rearrange(
    tab,
    (b) => deletePages(b, pages),
    Math.min(pages[0] + 1, total - pages.length),
    pageMoves.removed(pages),
    `Deleted ${pagesWord(pages)}`
  );
}

/* Dragging pages (page-drag.ts): what they can be dropped on ------------ */

/** The page thumbnails list, where it's shown */
function thumbList(): { list: HTMLElement; scroller: HTMLElement } | null {
  const good = (n: HTMLElement | null): n is HTMLElement =>
    !!n?.isConnected &&
    n.getClientRects().length > 0 &&
    [...(n.firstElementChild?.children ?? [])].some(isThumb);
  if (!good(thumbScroller)) {
    const root = document.querySelector(
      '#viewer-host embedpdf-container'
    )?.shadowRoot;
    thumbScroller =
      [
        ...(root?.querySelectorAll<HTMLElement>(
          'div[style*="overflow-y: auto"]'
        ) ?? []),
      ].find(good) ?? null;
    if (thumbScroller) thumbRoot = thumbScroller.getRootNode();
  }
  return (
    thumbScroller && {
      list: thumbScroller.firstElementChild as HTMLElement,
      scroller: thumbScroller,
    }
  );
}
let thumbScroller: HTMLElement | null = null;

const inside = (r: DOMRect, x: number, y: number) =>
  x >= r.left && x < r.right && y >= r.top && y < r.bottom;

/** The line among the thumbnails where pages or files would go */
const pageDropLine = h('div', {
  class: 'page-drop-line',
  'aria-hidden': 'true',
});
function showDropLine(spot: { top: number; left: number; width: number }) {
  pageDropLine.style.left = `${spot.left}px`;
  pageDropLine.style.width = `${spot.width}px`;
  pageDropLine.style.top = `${spot.top}px`;
  if (!pageDropLine.isConnected) $('#popover-layer').append(pageDropLine);
}

/** The tab (or the tab bar's empty part) lit up under dragged pages */
function lightTab(tabId: string | null, fresh = false) {
  for (const el of document.querySelectorAll<HTMLElement>('#tabs .tab'))
    el.classList.toggle('is-page-target', el.dataset.tab === tabId);
  $('#titlebar').classList.toggle('is-page-target', fresh);
}

/** Dragged pages show nowhere to go; `keep`: this view's stay as they are,
 *  for its drop */
function clearPlace(keep?: ViewDrop) {
  pageDropLine.remove();
  lightTab(null);
  const tab = activeDoc();
  const view = tab && shownToolView(tab)?.drop;
  if (view && view !== keep) view.clear();
}

/** Can this document take pages now? */
const takesPages = (tab: Tab) =>
  !tab.blank && !tab.loading && !tab.fullTool && !tab.pageBusy;

/** Where dragged pages would go from this point, shown there */
function placePages(
  x: number,
  y: number,
  source: DragSource,
  copies: (tabId: string) => boolean
): DropPlace | null {
  const none = (): null => {
    clearPlace();
    return null;
  };
  if (inside($('#titlebar').getBoundingClientRect(), x, y)) {
    clearPlace();
    const el = document.elementFromPoint(x, y);
    const id = el?.closest<HTMLElement>('.tab')?.dataset.tab;
    if (id) {
      const tab = tabs.find((t) => t.id === id);
      if (!tab || tab.blank || tab.fullTool) return null;
      if (id !== source.tabId) lightTab(id);
      return { kind: 'tab', tabId: id };
    }
    if (!el?.closest('#tabs, .tb-drag, #create-btn') && el?.id !== 'titlebar')
      return null;
    lightTab(null, true);
    return { kind: 'new' };
  }
  const tab = activeDoc();
  if (!tab || !takesPages(tab)) return none();
  const own = tab.id === source.tabId;
  const copy = copies(tab.id);
  const view = shownToolView(tab)?.drop;
  const thumbs = thumbList();
  const box = thumbs?.scroller.getBoundingClientRect();
  // The thumbnails: where the pointer is over them (or beside them, where
  // no other view of the pages is)
  if (
    thumbs &&
    box &&
    (inside(box, x, y) ||
      (!view && (own || (x > box.left - 48 && x < box.right + 48))))
  ) {
    const spot = dropSpot(thumbs.list, thumbs.scroller, y);
    view?.clear();
    lightTab(null);
    if (!spot) return none();
    showDropLine(spot);
    return { kind: 'pages', tabId: tab.id, before: spot.before };
  }
  pageDropLine.remove();
  lightTab(null);
  const before = view?.at(x, y, own && !copy ? source.pages : null) ?? null;
  return before === null ? none() : { kind: 'pages', tabId: tab.id, before };
}

/** Dragged near the top or bottom of the pages, they scroll (and the tab
 *  bar near its ends) */
function scrollForDrag(x: number, y: number, source: DragSource): boolean {
  const by = (el: HTMLElement, v: number, side: 'scrollTop' | 'scrollLeft') => {
    const was = el[side];
    if (v) el[side] += v;
    return el[side] !== was;
  };
  if (inside($('#titlebar').getBoundingClientRect(), x, y)) {
    const strip = $('#tabs');
    const r = strip.getBoundingClientRect();
    if (!inside(r, x, y) || strip.scrollWidth <= strip.clientWidth)
      return false;
    return by(
      strip,
      x < r.left + 32 ? -8 : x > r.right - 32 ? 8 : 0,
      'scrollLeft'
    );
  }
  const tab = activeDoc();
  if (!tab || !takesPages(tab)) return false;
  const thumbs = thumbList();
  const view = shownToolView(tab)?.drop;
  const r = thumbs?.scroller.getBoundingClientRect();
  if (
    !thumbs ||
    !r ||
    (!inside(r, x, y) &&
      (view || (tab.id !== source.tabId && (x < r.left - 48 || x > r.right))))
  )
    return view?.scroll(x, y) ?? false;
  const edge = 48;
  return by(
    thumbs.scroller,
    y < r.top + edge
      ? -Math.ceil((r.top + edge - y) / 4)
      : y > r.bottom - edge
        ? Math.ceil((y - (r.bottom - edge)) / 4)
        : 0,
    'scrollTop'
  );
}

/** Pages held over a tab: its document comes to the front, its thumbnails
 *  open (unless Organize pages shows its pages already) */
function openForDrag(tabId: string): boolean {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab || activeId === tabId) return false;
  // (in a small window its tools would lie over its thumbnails)
  if (smallWindow.matches) tab.panelOpen = false;
  activate(tabId);
  void (async () => {
    if (!(await loaded(tab)) || activeId !== tab.id || !draggingPages()) return;
    // (Organize shows its pages; another tool's view would lie over them)
    if (tab.fullTool || pagesCovered(tab)) return;
    if (viewer.activePanel(tab.id)?.tab !== 'thumbnails')
      viewer.toggleSidebar(tab.id, 'sidebar-panel', 'thumbnails');
  })();
  return true;
}

/** Waits for a tab's document to be open (one from the last session loads
 *  when it's first shown); false if it couldn't be */
async function loaded(tab: Tab): Promise<boolean> {
  while (tabs.includes(tab) && (tab.loading || tab.pending))
    await new Promise((r) => setTimeout(r, 60));
  return tabs.includes(tab) && !tab.blank;
}

/** Dragged pages let go */
function dropPages(source: DragSource, place: DropPlace, copy: boolean): void {
  const from = tabs.find((t) => t.id === source.tabId);
  const { pages } = source;
  const same = place.kind !== 'new' && place.tabId === source.tabId;
  const view = from && same ? shownToolView(from)?.drop : undefined;
  clearPlace(place.kind === 'pages' ? view : undefined);
  if (!from) return;
  if (place.kind === 'new') return void extractToTab(from, pages, !copy);
  if (!same) {
    const to = tabs.find((t) => t.id === place.tabId);
    if (to)
      void pagesInto(
        from,
        pages,
        to,
        place.kind === 'pages' ? place.before : null,
        copy
      );
    return;
  }
  // (on its own tab: nothing to do)
  if (place.kind === 'tab') return activate(from.id);
  const { before } = place;
  if (view) return view.put(pages, before, copy);
  if (copy) {
    void rearrange(
      from,
      (b) => copyPagesTo(b, pages, before),
      before + 1,
      pageMoves.added(before),
      `Duplicated ${pagesWord(pages)}`
    );
    return;
  }
  // Where the first of them ends up, with the moved pages taken out
  const at = before - pages.filter((p) => p < before).length;
  if (pages.every((p, k) => p === at + k)) return;
  void rearrange(
    from,
    (b) =>
      pages.length === 1
        ? movePage(b, pages[0], at)
        : movePages(b, pages, before),
    at + 1,
    pageMoves.moved(pages, before)
  );
}

/** One document's pages into another, before page `before` (null: at its
 *  end): one Undo step in each, and one Undo button for both */
async function pagesInto(
  from: Tab,
  pages: number[],
  to: Tab,
  before: number | null,
  copy: boolean
): Promise<void> {
  if (to.pageBusy) {
    toast(`${to.name} is still being changed. Try again in a moment`);
    return;
  }
  await settleForms([from]);
  const was = from.version;
  const part = await pagesOf(from, pages);
  if (!part) return;
  if (activeId !== to.id) activate(to.id);
  if (!(await loaded(to)) || to.fullTool) return;
  const at = Math.min(before ?? to.page.total, to.page.total);
  const what = pagesWord(pages);
  if (
    !(await rearrange(
      to,
      (b) => insertPagesFrom(b, at - 1, part),
      at + 1,
      pageMoves.added(at),
      undefined,
      "Couldn't add the pages"
    ))
  )
    return;
  const added = nameStep(to, `Added ${what} from ${from.name}`);
  // (the grid shows what came in, as when it's pasted)
  if (shownToolView(to)?.drop)
    setPageSelection(
      to,
      pages.map((_, k) => at + k)
    );
  const taken = copy
    ? null
    : await takeOut(from, pages, was, `Moved ${what} to ${to.name}`);
  if (!copy && !taken) toast(stayed(from, pages));
  toast(`${taken ? 'Moved' : 'Copied'} ${what} from ${from.name}`, {
    label: 'Undo',
    onClick: () =>
      // (back in the first before they leave the second)
      void (async () => {
        if (taken) await undoTo(from, taken);
        if (added) await undoTo(to, added);
      })(),
  });
}

/* Out of the window: a PDF of the pages, made ready once they leave their
   list, and kept for the next try if they were let go too soon */

let dragCopy: { key: string; made?: Promise<ReadyCopy> } | null = null;
/** The document whose unfinished work goes in as its pages leave: a new
 *  version of it, with the same pages */
let leaving: Tab | null = null;

const dragKey = (tab: Tab, pages: number[]) =>
  `${tab.id}:${tab.version}:${pages.join()}`;

function copyToDrag(source: DragSource): Promise<ReadyCopy> {
  const tab = tabs.find((t) => t.id === source.tabId);
  if (!tab) return Promise.reject(new Error('the document was closed'));
  const key = dragKey(tab, source.pages);
  if (dragCopy?.made && dragCopy.key === key) return dragCopy.made;
  const mine: NonNullable<typeof dragCopy> = (dragCopy = { key });
  const made = (async () => {
    const picture = await dragPicture(source).catch((): null => null);
    leaving = tab;
    try {
      await settleForms([tab]);
    } finally {
      leaving = null;
    }
    mine.key = dragKey(tab, source.pages);
    // (as Save writes it: text typed on the page, redacted words cleaned.
    // With another document in front, only the words)
    const shown = activeId === tab.id;
    const now = shown
      ? await viewer.exportBytes(tab.id)
      : await exportCopy(tab, 'copy the pages of', 'export');
    const saved = shown && now ? await asSaved(tab, now, 'export') : now;
    if (!saved) throw new ToolStopped();
    const out = await extractPages(
      saved instanceof Blob ? await saved.arrayBuffer() : saved,
      source.pages
    );
    const ready = await handOver(desktop!, out, (data) =>
      desktop!.dragOut!.prepare(
        pagesName(tab, source.pages),
        data,
        picture,
        devicePixelRatio
      )
    );
    if (!ready) throw new ToolStopped();
    return ready;
  })();
  mine.made = made;
  // (a failed one is tried again next time)
  made.catch(() => {
    if (dragCopy === mine) dragCopy = null;
  });
  return made;
}

/** The picture under the pointer, as a PNG: a card with the first page (on
 *  others, if there are more), the document's name and which pages. Windows
 *  and Linux put the file's whole path beside a picture, both within 150
 *  pixels, margins included: as wide as this, it leaves the path no room */
async function dragPicture(source: DragSource): Promise<Uint8Array | null> {
  const W = 138;
  const H = 50;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(W * devicePixelRatio);
  canvas.height = Math.ceil(H * devicePixelRatio);
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.scale(devicePixelRatio, devicePixelRatio);
  // (white in both themes: it's on other apps' windows)
  g.fillStyle = '#fff';
  g.strokeStyle = '#8f8f8f';
  g.beginPath();
  g.roundRect(0.5, 0.5, W - 1, H - 1, 7);
  g.fill();
  g.stroke();
  let x = 10;
  const page = source.picture?.();
  const [w, high] =
    page instanceof HTMLImageElement
      ? [page.naturalWidth, page.naturalHeight]
      : [page?.width ?? 0, page?.height ?? 0];
  if (page && w && high) {
    const fit = Math.min(36 / w, 36 / high);
    const [pw, ph] = [w * fit, high * fit];
    const y = (H - ph) / 2;
    const under = Math.min(2, source.pages.length - 1) * 2;
    for (let d = under; d >= 0; d -= 2) {
      g.fillRect(6.5 + d, y - 0.5 + d, pw + 1, ph + 1);
      g.strokeRect(6.5 + d, y - 0.5 + d, pw + 1, ph + 1);
    }
    g.drawImage(page, 7, y, pw, ph);
    x = 7 + pw + under + 8;
  }
  const tab = tabs.find((t) => t.id === source.tabId);
  const font = getComputedStyle(document.body).fontFamily;
  const room = W - x - 8;
  /** Text cut to the room there is */
  const cut = (text: string) => {
    if (g.measureText(text).width <= room) return text;
    let n = text.length;
    while (n > 1 && g.measureText(`${text.slice(0, n)}…`).width > room) n--;
    return `${text.slice(0, n).trimEnd()}…`;
  };
  g.fillStyle = '#1f1f1f';
  g.font = `600 13px ${font}`;
  g.fillText(cut((tab?.name ?? '').replace(/\.pdf$/i, '')), x, 22);
  g.fillStyle = '#555';
  g.font = `400 12px ${font}`;
  g.fillText(cut(source.label), x, 38);
  const png = await new Promise<Blob | null>((r) => canvas.toBlob(r));
  return png && new Uint8Array(await png.arrayBuffer());
}

installPageDrag({
  mac: isMac,
  place: placePages,
  unplace: () => clearPlace(),
  scroll: scrollForDrag,
  open: openForDrag,
  drop: dropPages,
  back: (source) => {
    if (activeId !== source.tabId && tabs.some((t) => t.id === source.tabId))
      activate(source.tabId);
  },
  out: desktop?.dragOut
    ? {
        // The text under marks not applied yet would go with the pages
        blocked: (source) => {
          const tab = tabs.find((t) => t.id === source.tabId);
          if (!tab) return null;
          const on = new Set(source.pages);
          if (!pendingMarks(tab.id).some((m) => on.has(m.page))) return null;
          return () =>
            void redactFirst(tab, 'export').then((ok) => {
              if (ok) toast('Redactions applied. Drag the pages out again');
            });
        },
        // (Fill & Sign adds what's placed to the document first)
        later: (source) => !!beforeExportFns.get(source.tabId)?.size,
        prepare: copyToDrag,
        start: async (copy) => {
          const { ok, ended } = await desktop!.dragOut!.start(copy.id);
          if (!ok) toast("Couldn't drag the pages out of the window");
          return { ended };
        },
        discard: () => {
          const old = dragCopy;
          dragCopy = null;
          void old?.made
            ?.then((copy) => desktop!.dragOut!.discard(copy.id))
            .catch(() => {});
        },
        tooSoon: () =>
          toast("The pages weren't ready yet. Drag them out again"),
        failed: (_source, err) => {
          // (stopped: said already)
          if (!(err instanceof ToolStopped)) pagesNotCopied(err);
        },
        pathOf: (file) => desktop!.pathForFile?.(file) ?? '',
      }
    : null,
});

/* Cut, copy and paste in the thumbnails' menu (page-clipboard.ts, shared
   with Organize pages' grid) */

async function copyThePages(
  tab: Tab,
  pages: number[],
  cut = false
): Promise<void> {
  const out = await pagesOf(tab, pages);
  if (!out) return;
  holdPages(out, pages.length);
  const count = pages.length === 1 ? '1 page' : `${pages.length} pages`;
  if (!cut) {
    toast(`Copied ${count}`);
    return;
  }
  await rearrange(
    tab,
    (b) => deletePages(b, pages),
    Math.min(pages[0] + 1, tab.page.total - pages.length),
    pageMoves.removed(pages),
    `Cut ${count}`
  );
}

/** Pastes them after page `after` (0-based) */
async function pasteThePages(tab: Tab, after: number) {
  const held = heldPages();
  if (!held) return;
  await rearrange(
    tab,
    (b) => insertPagesFrom(b, after, held.bytes),
    after + 2,
    pageMoves.added(after + 1),
    held.count === 1 ? 'Pasted 1 page' : `Pasted ${held.count} pages`,
    "Couldn't paste the pages"
  );
}

/** Their items in the thumbnails' menu, for these pages */
function clipboardItems(tab: Tab, pages: number[], total: number): MenuItem[] {
  const held = heldPages();
  const many = pages.length > 1 ? `${pages.length} pages` : '';
  return [
    {
      label: many ? `Cut ${many}` : 'Cut',
      icon: icon('cut', 16),
      disabled: pages.length >= total,
      onClick: () => void copyThePages(tab, pages, true),
    },
    {
      label: many ? `Copy ${many}` : 'Copy',
      icon: icon('copy', 16),
      onClick: () => void copyThePages(tab, pages),
    },
    {
      label: held
        ? `Paste ${held.count === 1 ? '1 page' : `${held.count} pages`} after`
        : 'Paste after',
      icon: icon('paste', 16),
      disabled: !held,
      onClick: () => void pasteThePages(tab, pages[pages.length - 1]),
    },
  ];
}

/** A press on a thumbnail: dragged, its page goes along, or all the selected
 *  pages if it's one of them (page-drag.ts: within the document, to another,
 *  out of the window). Without a drag it's a click: with Ctrl/Cmd or Shift
 *  it selects; on one of several selected pages it selects just that one. */
function pressThumb(
  tab: Tab,
  start: PointerEvent,
  from: { item: HTMLElement; page: number },
  /** Ctrl/Cmd or Shift is held */
  picks: boolean
) {
  const pages = actionPages(tab, from.page);
  let drag: PageDrag | null = null;
  const move = (e: PointerEvent) => {
    if (!drag) {
      if (
        Math.abs(e.clientY - start.clientY) +
          Math.abs(e.clientX - start.clientX) <
        6
      )
        return;
      const img = from.item.querySelector('img, canvas');
      drag = new PageDrag(
        {
          tabId: tab.id,
          pages,
          label:
            pages.length > 1
              ? `${pages.length} pages`
              : `Page ${from.page + 1}`,
          picture: () =>
            img instanceof HTMLImageElement || img instanceof HTMLCanvasElement
              ? img
              : null,
        },
        e,
        stop
      );
    }
    drag.move(e);
  };
  const stop = () => {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cancel, true);
  };
  const up = (e: PointerEvent) => {
    stop();
    if (drag) return drag.drop(e);
    if (picks) return selectWithClick(tab, from.page, start);
    // A plain click: the viewer goes to the page, which is now the only one
    // selected (a page tool open: it picks that page, which stays)
    if (pageToolOpen(tab)) setPageSelection(tab, [from.page]);
    else if (tab.pageSel) setPageSelection(tab, null);
    tab.pageAnchor = from.page;
  };
  // Interrupted: nothing moves
  const cancel = () => {
    stop();
    drag?.cancel();
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', cancel, true);
}

$('#viewer-host').addEventListener('contextmenu', (e) => {
  const tab = activeDoc();
  const hit = tab && thumbFor(e);
  if (!tab || !hit) return;
  e.preventDefault();
  pageMenu(tab, hit.page, e.clientX, e.clientY);
});

// A thumbnail's image would start the browser's own drag, which cancels
// the pointer events the page drag follows
$('#viewer-host').addEventListener(
  'dragstart',
  (e) => {
    if (thumbFor(e)) e.preventDefault();
  },
  true
);

// A Ctrl/Cmd or Shift click selects instead of going to the page
let swallowClick = false;
$('#viewer-host').addEventListener(
  'click',
  (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  },
  true
);

// (capture: the thumbnails handle the press themselves)
$('#viewer-host').addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0) return;
    swallowClick = false;
    const tab = activeDoc();
    const hit = tab && thumbFor(e);
    if (!tab || !hit) return;
    // (on a Mac, Control+click is a right-click: its menu)
    if (isMac && e.ctrlKey) return;
    const picks = e.shiftKey || e.ctrlKey || e.metaKey;
    if (picks) {
      e.preventDefault();
      e.stopPropagation();
      swallowClick = true;
    }
    pressThumb(tab, e, hit, picks);
  },
  true
);

window.addEventListener(
  'keydown',
  (e) => {
    const tab = activeDoc();
    // (Escape that closes a menu, say the pages' own right-click menu, or a
    // dialog leaves the pages selected)
    if (
      e.key === 'Escape' &&
      tab?.pageSel &&
      !closePopover &&
      !document.querySelector('dialog[open], .dlg')
    )
      setPageSelection(tab, null);
  },
  // (before the menu closes)
  true
);

/* Dropping PDFs and images onto the thumbnails inserts their pages there */

/** Drops the window's handler leaves to the thumbnails */
const droppedOnPages = new WeakSet<Event>();

function endPageDrop() {
  pageDropLine.remove();
  document.body.classList.remove('is-dropping-pages');
}

$('#viewer-host').addEventListener('dragover', (e) => {
  const tab = activeDoc();
  const at = tab && e.dataTransfer?.types.includes('Files') && thumbListFor(e);
  const spot = at && dropSpot(at.list, at.scroller, e.clientY);
  if (!tab || !spot || tab.loading || tab.fullTool) return endPageDrop();
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'copy';
  showDropLine(spot);
  document.body.classList.add('is-dropping-pages');
});
$('#viewer-host').addEventListener('dragleave', (e) => {
  if (!thumbListFor(e)) endPageDrop();
});
window.addEventListener('dragend', endPageDrop);

$('#viewer-host').addEventListener('drop', (e) => {
  const tab = activeDoc();
  const at = tab && thumbListFor(e);
  const spot = at && dropSpot(at.list, at.scroller, e.clientY);
  endPageDrop();
  if (!tab || !spot || tab.loading || tab.fullTool) return;
  const files = Array.from(e.dataTransfer?.files ?? []);
  const usable = files.filter((f) => isPdf(f) || isImageFile(f));
  // (nothing to insert: the window opens them, as dropped anywhere else)
  if (!usable.length) return;
  e.preventDefault();
  droppedOnPages.add(e);
  const others = files.filter((f) => !usable.includes(f));
  if (others.length)
    toast(
      `Only PDFs and images can be added. Skipped: ${others.map((f) => f.name).join(', ')}.`
    );
  void (async () => {
    const { parts, failed } = await filesToInsert(usable);
    if (failed.length) toast(`Couldn't add ${failed.join(', ')}.`);
    if (!parts.length) return;
    const names = parts.length === 1 ? parts[0].name : `${parts.length} files`;
    const where =
      spot.before === 0 ? 'at the start' : `after page ${spot.before}`;
    await rearrange(
      tab,
      async (b) => {
        // In the order dropped, each after the last
        let out = b;
        let after = spot.before - 1;
        for (const part of parts) {
          out = await insertPagesFrom(out, after, part.bytes);
          after += part.count;
        }
        return out;
      },
      spot.before + 1,
      pageMoves.added(spot.before),
      `Inserted ${names} ${where}`
    );
  })();
});

/* Right rail ----------------------------------------------------------- */

function renderRightRail(tab: Tab) {
  const rail = $('#right-rail');
  /** A rail button that opens a panel ("panel" or "panel:tab") */
  const panelBtn = (
    name: IconName,
    label: string,
    panel: string,
    open: () => void
  ) => {
    const btn = iconBtn(name, label, open, 'rr-btn');
    btn.dataset.panel = panel;
    return btn;
  };
  /** A tool's panel's rail button */
  const sideBtn = (p: SidePanelDef) => {
    const on = openSidePanelId(tab.id) === p.id;
    return h(
      'button',
      {
        type: 'button',
        class: `rr-btn${on ? ' is-on' : ''}`,
        title: p.label,
        'aria-label': p.label,
        'aria-pressed': String(on),
        onClick: () => toggleSidePanel(tab.id, p.id),
      },
      icon(p.icon)
    );
  };
  const available = sidePanels().filter((p) => p.available(tab.id));
  // A tool's own view covers the pages (Edit text, an XFA form, Organize):
  // the viewer's panels would open under it, so their buttons go
  const covered = !!document.querySelector(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
  const pagesView = toolViewPages(tab);
  const viewerBtn = (b: HTMLElement) => (covered && !pagesView ? false : b);
  /** A rail button, or the tool panel's that takes its place (Edit
   *  bookmarks' own Bookmarks, Fill & Sign's Annotation style) */
  const slot = (
    key: NonNullable<SidePanelDef['replaces']>,
    builtIn: HTMLElement | false | undefined
  ) => {
    const p = available.find((x) => x.replaces === key);
    return p ? sideBtn(p) : builtIn;
  };
  const top = h(
    'div',
    { class: 'rr-top' },
    iconBtn(
      'panelClose',
      'Hide panel',
      () => toggleRightPanel(tab),
      'rr-btn rr-collapse'
    ),
    viewerBtn(
      panelBtn('comments', 'Comments', 'comment-panel', () =>
        viewer.toggleSidebar(tab.id, 'comment-panel')
      )
    ),
    slot(
      'sidebar-panel:outline',
      viewerBtn(
        panelBtn('bookmark', 'Bookmarks', 'sidebar-panel:outline', () =>
          viewer.toggleSidebar(tab.id, 'sidebar-panel', 'outline')
        )
      )
    ),
    viewerBtn(
      panelBtn(
        'thumbnails',
        'Page thumbnails',
        'sidebar-panel:thumbnails',
        () => viewer.toggleSidebar(tab.id, 'sidebar-panel', 'thumbnails')
      )
    ),
    slot(
      'annotation-panel',
      viewerBtn(
        panelBtn('style', 'Annotation style', 'annotation-panel', () =>
          viewer.toggleStyles(tab.id)
        )
      )
    ),
    viewerBtn(
      panelBtn('search', 'Find text', 'search-panel', () =>
        viewer.command(tab.id, 'panel:toggle-search')
      )
    ),
    slot(
      'form',
      tab.form &&
        h(
          'button',
          {
            type: 'button',
            class: `rr-btn${tab.formOpen ? ' is-on' : ''}`,
            title: 'Form fields',
            'aria-label': 'Form fields',
            'aria-pressed': String(!!tab.formOpen),
            onClick: () => toggleFormPanel(tab),
          },
          icon('form')
        )
    ),
    ...available.filter((p) => !p.replaces).map(sideBtn)
  );
  const pageInput = h('input', {
    class: 'rr-page',
    value: String(pagesView?.current() ?? (tab.page.current || 1)),
    'aria-label': 'Page number',
    inputmode: 'numeric',
  });
  pageInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const n = parseInt(pageInput.value, 10);
    if (n >= 1 && n <= tab.page.total) {
      // (over a tool's view of the pages: that page there, and the
      // document's view goes along)
      pagesView?.goTo(n);
      viewer.goToPage(tab.id, n);
    }
    pageInput.blur();
  });
  const zoomBtn = h(
    'button',
    {
      type: 'button',
      class: 'rr-zoom',
      title: `Zoom level (${key('Ctrl+Y')})`,
      'aria-label': 'Zoom level',
      onClick: (e: MouseEvent) =>
        showZoomMenu(tab, e.currentTarget as HTMLElement),
    },
    zoomLabel(tab)
  );
  const bottom = h(
    'div',
    { class: 'rr-bottom' },
    pageInput,
    h('div', { class: 'rr-total' }, String(tab.page.total || '–')),
    iconBtn(
      'chevronUp',
      pagesView ? 'Previous pages' : 'Previous page',
      () => (pagesView ? pagesView.step(-1) : viewer.stepPage(tab.id, -1)),
      'rr-btn'
    ),
    iconBtn(
      'chevronDown',
      pagesView ? 'Next pages' : 'Next page',
      () => (pagesView ? pagesView.step(1) : viewer.stepPage(tab.id, 1)),
      'rr-btn'
    ),
    h('div', { class: 'rr-div' }),
    // (over Organize's grid, none: turning pages changes the document,
    // and the grid's own bar has both ways; the rail only views)
    !pagesView &&
      iconBtn(
        'rotate',
        'Rotate view',
        () => viewer.command(tab.id, 'rotate:clockwise'),
        'rr-btn'
      ),
    !pagesView &&
      iconBtn(
        'pageDisplay',
        'Page display',
        (e) => showPageDisplayMenu(tab, e.currentTarget as HTMLElement),
        'rr-btn rr-display'
      ),
    iconBtn('zoomIn', 'Zoom in', () => zoomStep(tab, 1), 'rr-btn'),
    zoomBtn,
    iconBtn('zoomOut', 'Zoom out', () => zoomStep(tab, -1), 'rr-btn')
  );
  // (a tool's own view over the pages: the viewer's page and zoom
  // controls would move pages no one can see, unless the view follows
  // them, as Edit text's does)
  const follows = !!document.querySelector(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"][data-viewer-controls]`
  );
  // (a tool view with its own pages and zoom, as Organize's page grid,
  // works them. A tool view switched off, as the grid in Organize's
  // Document view, leaves the viewer's controls)
  const area = document.querySelector<HTMLElement>(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
  const off = !!area?.classList.contains('og-area-off');
  if (covered && !follows && !off && !pagesView) bottom.style.display = 'none';
  rail.replaceChildren(top, bottom);
  updateRailPanels(tab);
}

/** Is a tool's own view over the pages (Edit text, an XFA form,
 *  Organize): the viewer's panels would open under it */
function pagesCovered(tab: Tab): boolean {
  return !!document.querySelector(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
}

/** The panel beside the document that's open now, if any */
function rightPanelOpen(tab: Tab): boolean {
  return (
    !!viewer.activePanel(tab.id) || !!openSidePanelId(tab.id) || !!tab.formOpen
  );
}

/** What Show panel would open: the panel last open, if it can be now (the
 *  page thumbnails otherwise) */
function panelToShow(tab: Tab): NonNullable<Tab['lastPanel']> | null {
  const last = tab.lastPanel;
  if (last?.side && sidePanel(last.side)?.available(tab.id)) return last;
  if (last?.form && tab.form) return last;
  if (pagesCovered(tab) && !toolViewPages(tab)) return null;
  return last?.viewer
    ? last
    : { viewer: { id: 'sidebar-panel', tab: 'thumbnails' } };
}

/** The rail's top button: hides the open panel, or shows the last one */
function toggleRightPanel(tab: Tab) {
  if (viewer.activePanel(tab.id)) return viewer.closePanel(tab.id);
  if (openSidePanelId(tab.id)) return closeSidePanel(tab.id);
  if (tab.formOpen) return toggleFormPanel(tab, false);
  const show = panelToShow(tab);
  if (show?.side) openSidePanel(tab.id, show.side);
  else if (show?.form) toggleFormPanel(tab, true);
  else if (show?.viewer)
    viewer.toggleSidebar(tab.id, show.viewer.id, show.viewer.tab);
}

/** Highlight the rail button of the open panel (pressing it again closes
 *  the panel), and set the top button: Hide panel while one is open, Show
 *  panel when none is */
function updateRailPanels(tab: Tab) {
  const open = viewer.activePanel(tab.id);
  const keyOf = open && (open.tab ? `${open.id}:${open.tab}` : open.id);
  document
    .querySelectorAll<HTMLElement>('#right-rail [data-panel]')
    .forEach((b) => {
      const on =
        !!open && (b.dataset.panel === keyOf || b.dataset.panel === open.id);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  // The panel open now is the one Show panel brings back
  const side = openSidePanelId(tab.id);
  if (open) tab.lastPanel = { viewer: { id: open.id, tab: open.tab } };
  else if (side) tab.lastPanel = { side };
  else if (tab.formOpen) tab.lastPanel = { form: true };
  const collapse = document.querySelector<HTMLElement>(
    '#right-rail .rr-collapse'
  );
  if (!collapse) return;
  const shown = rightPanelOpen(tab);
  const label = shown ? 'Hide panel' : 'Show panel';
  // (kept in its place when off, as when there's no panel to show: the
  // buttons under it mustn't move. See .rr-collapse.is-off)
  collapse.classList.toggle('is-off', !shown && !panelToShow(tab));
  if (collapse.getAttribute('aria-label') !== label) {
    collapse.setAttribute('aria-label', label);
    // (the tooltip moves a title into data-tip once it has shown it)
    collapse.setAttribute(
      collapse.hasAttribute('data-tip') ? 'data-tip' : 'title',
      label
    );
    collapse.replaceChildren(icon(shown ? 'panelClose' : 'panelOpen'));
  }
}

viewer.onZoom((tabId) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (tab) noteView(tab);
});

viewer.onPageDisplay((tabId) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (tab) noteView(tab);
});

viewer.onPanel((tabId) => {
  const tab = activeTab();
  if (tab?.id !== tabId) return;
  // The viewer's own panel opened: a tool's panel beside it closes
  if (viewer.activePanel(tabId) && openSidePanelId(tabId))
    closeSidePanel(tabId);
  updateRailPanels(tab);
  fitToolViewToPanel(tab);
});

viewer.onZoom((tabId) => {
  const tab = activeTab();
  const label = document.querySelector('#right-rail .rr-zoom');
  if (tab?.id === tabId && label) label.textContent = zoomLabel(tab);
});

viewer.onPage((tabId, info) => {
  for (const fn of [...(pageFns.get(tabId) ?? [])]) fn(info.current);
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;
  tab.page = info;
  noteView(tab);
  // (a bookmark, comment or search result picked beside Organize's grid:
  // the grid shows that page)
  const pagesView = toolViewPages(tab);
  pagesView?.reveal(info.current);
  if (activeId === tabId) {
    const input = $<HTMLInputElement>('#right-rail .rr-page');
    if (input && document.activeElement !== input)
      input.value = String(pagesView?.current() ?? info.current);
    const total = $('#right-rail .rr-total');
    if (total) total.textContent = String(info.total);
  }
});

/* Save / print / download / find -------------------------------------- */

/** Redaction marks not applied yet, before a copy of the document goes out:
 *  the text under them would go with it, so it asks, as Save does. false:
 *  nothing goes out */
async function redactFirst(tab: Tab, to: GoingOut): Promise<boolean> {
  await settleForms([tab]);
  return applyPendingRedactions(
    tab.id,
    toolAsk,
    (m) => errorToast(m, `${to}: ${m}`),
    to,
    tab.id === activeId ? undefined : tab.name
  );
}

/** The document as Save writes it. Edited with Annotate & draw, that's as
 *  BentoPDF's editor saves: free text becomes page text, its fonts
 *  embedded, and redacted text is cleaned from the document's data. null:
 *  cancelled, or it couldn't be done (said) */
async function asSaved(
  tab: Tab,
  contents: Version,
  to: GoingOut
): Promise<Version | null> {
  if (!annotatedTabs.has(tab.id) || tab.id !== activeId) return contents;
  const out = await prepareAnnotatedSave(
    viewer,
    contents instanceof Blob ? await contents.arrayBuffer() : contents,
    await redactedText(tab),
    toolAsk,
    (m) => errorToast(m, `${to}: ${m}`),
    to
  );
  return out && new Blob([out], { type: 'application/pdf' });
}

/** The document for a copy that goes out (Share, Save a copy): its file's
 *  bytes while nothing has changed, so its signatures stay valid, else what
 *  Save would write. null: nothing goes out (said) */
async function docToGo(
  tab: Tab,
  to: 'save' | 'share'
): Promise<Version | null> {
  const now = await docAsIs(tab, to);
  return now instanceof Blob || !now ? now : asSaved(tab, now, to);
}

/** The document as shown, for a tool that makes files of it: redacted text
 *  is cleaned from its data where Save would do it */
async function exportCopy(
  tab: Tab,
  doing: string,
  to: GoingOut
): Promise<ArrayBuffer | null> {
  const now = await exportDoc(tab, doing);
  if (!now || !annotatedTabs.has(tab.id)) return now;
  return cleanRedacted(
    now,
    await redactedText(tab),
    toolAsk,
    (m) => errorToast(m, `${to}: ${m}`),
    to
  );
}

/** Cleans the document as exportCopy does, for a tool that changes it and
 *  sends that. (what was redacted is read first: not while it's changed) */
async function cleanToSend(
  tab: Tab
): Promise<(bytes: ArrayBuffer) => Promise<ArrayBuffer>> {
  if (!annotatedTabs.has(tab.id)) return (bytes) => Promise.resolve(bytes);
  const redacted = await redactedText(tab);
  return async (bytes) => {
    let why = 'cancelled';
    const out = await cleanRedacted(
      bytes,
      redacted,
      toolAsk,
      (m) => (why = m),
      'share'
    );
    if (!out) throw new ToolSaid(why);
    return out;
  };
}

/** For Save a copy. null: not saved (said, or cancelled) */
async function docBlob(tab: Tab): Promise<Blob | null> {
  if (!(await redactFirst(tab, 'save'))) return null;
  const now = await docToGo(tab, 'save');
  if (!now) return null;
  return now instanceof Blob
    ? now
    : new Blob([now], { type: 'application/pdf' });
}

/** Tools that check or add to a document's signatures: they need its
 *  bytes exactly as signed */
const SIGNATURE_TOOLS = new Set([
  'validate-signature-pdf',
  'timestamp-pdf',
  'digital-sign-pdf',
]);

/**
 * The document exactly as it is on disk when nothing has changed since it
 * was opened or saved, else as shown (exportDoc). Exporting writes the
 * whole file anew, which breaks the signatures in it: validating them, or
 * signing again, needs the very bytes that were signed.
 */
async function docAsIs(tab: Tab, doing: string): Promise<Version | null> {
  await settleForms([tab]);
  if (tab.asOpened?.version === tab.version) return tab.asOpened.file;
  // (gone or unreadable: what's shown)
  return (await unchangedOnDisk(tab)) ?? exportDoc(tab, doing);
}

async function docBytesAsIs(
  tab: Tab,
  doing: string
): Promise<ArrayBuffer | null> {
  const now = await docAsIs(tab, doing);
  return now instanceof Blob ? now.arrayBuffer() : now;
}

/** The document's file, if what's on disk is what's shown (else null) */
async function unchangedOnDisk(tab: Tab): Promise<File | null> {
  if (isDirty(tab) || !tab.diskHash) return null;
  const file = await fileOnDisk(tab);
  if (!file) return null;
  const [was, now] = await Promise.all([tab.diskHash, fingerprint(file)]);
  return was && was === now ? file : null;
}

/** The document as shown (with its edits), or null, saying why, if it
 *  can't be made (`doing`: "save", "print"…) */
async function exportDoc(tab: Tab, doing: string): Promise<ArrayBuffer | null> {
  try {
    return await viewer.exportBytes(tab.id);
  } catch (err) {
    console.error(err);
    errorToast(
      `Couldn't ${doing} ${tab.name}: ${(err as Error).message ?? err}`,
      `Couldn't ${doing} a document: ${(err as Error).message ?? err}`
    );
    return null;
  }
}

/** The file as it is on disk (or null) */
async function fileOnDisk(tab: Tab): Promise<File | null> {
  try {
    if (tab.path) {
      const data = await desktop?.readFile(tab.path);
      return data ? await fromDisk(desktop!, data, tab.name) : null;
    }
    if (tab.handle) return await tab.handle.getFile();
  } catch {
    // (gone or unreadable)
  }
  return null;
}

/** In a file with signatures: a signature dictionary's byte range */
const SIGNED = '/ByteRange';

/**
 * Changes to a signed document are saved by writing it anew, which leaves
 * its signatures invalid (they aren't added after the signed version as
 * an incremental update), so ask first: before saving (`save`, `save-as`) or
 * signing (`sign`) a signed document that has changes. True to go ahead
 * (`copy`: save as a copy instead).
 */
async function mayDropSignatures(
  tab: Tab,
  doing: 'save' | 'save-as' | 'sign'
): Promise<boolean | 'copy'> {
  if (!isDirty(tab) || tab.signaturesDropped) return true;
  if (tab.asOpened?.version === tab.version) return true; // (saved as it came)
  const original = tab.asOpened?.file ?? (await fileOnDisk(tab));
  if (!original || !(await contains(original, SIGNED))) return true;
  if (activeId !== tab.id) activate(tab.id);
  const choice = await askDialog<'go' | 'copy' | 'cancel'>(
    doing === 'sign'
      ? 'Sign a changed document?'
      : 'Save changes to a signed document?',
    doing === 'sign'
      ? `${tab.name} is digitally signed, and it has changes that aren't saved. Signing includes your changes, so the signatures already in it will no longer be valid. To keep them valid, undo your changes first.`
      : doing === 'save'
        ? `${tab.name} is digitally signed. Saving your changes writes the document anew, so its signatures will no longer be valid. To keep the signed version as it is, save your changes as a copy.`
        : `${tab.name} is digitally signed. The copy you save will have your changes, so its signatures will no longer be valid. The signed original stays as it is.`,
    doing === 'save'
      ? [
          { label: 'Cancel', value: 'cancel', kind: 'secondary' },
          { label: 'Save anyway', value: 'go', kind: 'secondary' },
          { label: 'Save as a copy…', value: 'copy', kind: 'primary' },
        ]
      : [
          { label: 'Cancel', value: 'cancel', kind: 'secondary' },
          {
            label: doing === 'sign' ? 'Sign anyway' : 'Save',
            value: 'go',
            kind: 'primary',
          },
        ],
    'cancel'
  );
  if (choice === 'cancel') return false;
  tab.signaturesDropped = true;
  return choice === 'copy' ? 'copy' : true;
}

/** Why a save to disk failed (desktop/save-file.cjs), from its error */
type SaveFailure =
  | 'in-use'
  | 'read-only'
  | 'no-access'
  | 'disk-full'
  | 'missing'
  | 'failed';
const SAVE_FAILURES: Record<Exclude<SaveFailure, 'failed'>, string> = {
  'in-use': 'another app is using it',
  'read-only': "it's read-only",
  'no-access': "its folder can't be written to",
  'disk-full': 'the disk is full',
  missing: "its folder isn't there anymore",
};
function saveFailure(e: unknown): SaveFailure {
  const m = /\[save:([a-z-]+)\]/.exec(String((e as Error)?.message ?? e));
  return m && m[1] in SAVE_FAILURES ? (m[1] as SaveFailure) : 'failed';
}

/** Save a document; resolves true only when a file write has completed.
 *  `quiet`: a file that can't be written (in use, read-only…) isn't
 *  toasted (the caller asks what to do) */
async function saveDoc(
  tab: Tab,
  saveAs = false,
  quiet = false
): Promise<boolean> {
  // One save of a document at a time, in the order they were asked for: a
  // large one takes a while, and an older version mustn't be written last
  const before = saving.get(tab);
  const save = (async () => {
    if (before) {
      const saved = await before.catch(() => false);
      if (!tabs.includes(tab)) return saved;
      // (Save pressed twice: the first did it)
      if (saved && !saveAs && !isDirty(tab)) return true;
    }
    // (a large file is looked through for signatures and for changes by
    // other apps first, which takes a while too)
    const hush = saveAs ? () => {} : sayWhile(`Saving ${tab.name}…`);
    try {
      return await saveDocNow(tab, saveAs, quiet, hush);
    } finally {
      hush();
    }
  })();
  saving.set(tab, save);
  try {
    return await save;
  } finally {
    if (saving.get(tab) === save) saving.delete(tab);
  }
}
const saving = new Map<Tab, Promise<boolean>>();

async function saveDocNow(
  tab: Tab,
  saveAs: boolean,
  quiet: boolean,
  hush: () => void
): Promise<boolean> {
  tab.saveFailed = undefined;
  await settleForms([tab]);
  const signed = await mayDropSignatures(tab, saveAs ? 'save-as' : 'save');
  if (!signed) return false;
  if (signed === 'copy') saveAs = true;
  if (saveAs) hush();
  // Saving over a file another app has saved since: ask first
  if (!saveAs && (tab.path || tab.handle)) {
    const choice = await confirmOverwrite(tab);
    if (choice === 'cancel') return false;
    if (choice === 'copy') {
      hush();
      return saveDocNow(tab, true, false, hush);
    }
  }
  // Redaction marks not applied yet: the text under them would still be in
  // the file (BentoPDF's editor asks, then applies them)
  if (
    tab.id === activeId &&
    !(await applyPendingRedactions(tab.id, toolAsk, (m) =>
      errorToast(m, `save: ${m}`)
    ))
  )
    return false;
  const version = tab.version;
  let contents = await docAsIs(tab, 'save');
  if (!contents) return false;
  contents = await asSaved(tab, contents, 'save');
  if (!contents) return false;
  const done = (name: string) => {
    tab.savedVersion = version;
    tab.name = name;
    tab.asOpened = undefined;
    // What's on disk is what's shown now
    tab.diskChanged = tab.diskDismissed = undefined;
    renderDiskBar();
    renderTabs();
    persistSession();
    toast(`Saved ${name}`);
    // (the sender's own document: not one that came back)
    if (tab.sentRequest && tab.path)
      void desktop?.requests?.savedAs(tab.sentRequest, tab.path);
    // The first page may have changed: Home makes a new preview
    if (tab.recentId) void thumbs.invalidate(tab.recentId);
    // It's on disk now
    cancelRecoveryCopy(tab);
    if (tab.recoveryId) {
      void desktop?.recovery?.delete(tab.recoveryId);
      tab.recoveryId = undefined;
    }
    return true;
  };

  if (desktop && !tab.handle) {
    const size = versionSize(contents);
    let saying: HTMLElement | undefined;
    try {
      const saved = await saveTo(desktop, contents, {
        path: saveAs ? undefined : tab.path,
        name: tab.name,
        near: tab.path,
        writing: (name) => {
          hush();
          saying = toast(`Saving ${name}…`, undefined, 10 * 60000);
        },
      }).finally(() => saying?.remove());
      if (!saved) return false;
      tab.diskHash = saved.hash;
      if (!saved.picked) return done(tab.name);
      tab.path = saved.path;
      tab.recentId =
        (await rememberFile(
          { name: saved.name, size },
          { path: saved.path }
        )) ?? tab.recentId;
      return done(saved.name);
    } catch (e) {
      console.error(e);
      // (the reason only: the error's message never names the file)
      const why = (tab.saveFailed = saveFailure(e));
      if (why === 'failed')
        errorToast(
          `Couldn't save ${tab.name}`,
          `Couldn't save a document: ${(e as Error)?.message ?? e}`
        );
      else if (!quiet) {
        noteError(`Couldn't save a document: ${why}`);
        // The changes stay open, unsaved; they can go into a copy
        toast(
          `Couldn't save ${tab.name}: ${SAVE_FAILURES[why]}.`,
          {
            label: 'Save a copy…',
            onClick: () => {
              if (tabs.includes(tab)) void saveDoc(tab, true);
            },
          },
          10000
        );
      }
      return false;
    }
  }

  const blob =
    contents instanceof Blob
      ? contents
      : new Blob([contents], { type: 'application/pdf' });
  let handle = saveAs ? undefined : tab.handle;
  const savePicker = (window as any).showSaveFilePicker;
  try {
    if (!handle && savePicker) {
      handle = await savePicker({
        suggestedName: tab.name,
        types: [
          { description: 'PDF file', accept: { 'application/pdf': ['.pdf'] } },
        ],
      });
    }
    if (handle) {
      const h2 = handle as any;
      if ((await h2.queryPermission?.({ mode: 'readwrite' })) !== 'granted') {
        await h2.requestPermission?.({ mode: 'readwrite' });
      }
      const w = await h2.createWritable();
      await w.write(blob);
      await w.close();
      tab.handle = handle;
      tab.diskHash = fingerprint(blob);
      return done(handle.name);
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return false;
    console.error(e);
    errorToast(
      `Couldn't save ${tab.name}. Your changes are still open.`,
      `Couldn't save a document: ${(e as Error)?.message ?? e}`
    );
    return false;
  }
  // A download cannot confirm that the file reached disk; keep unsaved state.
  saveBlob(blob, tab.name);
  toast('Downloaded a copy. Verify it before closing this tab.');
  return false;
}

$('#save-btn').addEventListener('click', () => {
  const t = activeDoc();
  if (t) void saveDoc(t);
});
/** Desktop app: Paperwing's print dialog (print.ts), for `pdf` as it is
 *  now (comments and form values included); prints through the desktop
 *  shell (the viewer's own way prints nothing there) */
const canPrint = !!(desktop?.printers && desktop.printPages);
function openPrintDialog(
  name: string,
  current: number,
  pdf: ArrayBuffer | Uint8Array,
  /** The document's tab, if it's one */
  tab?: Tab
) {
  if (printing || document.querySelector('.dlg-backdrop')) return;
  printing = true;
  // (the pages a summary shows: as they print, note icons too)
  let printed: Promise<Uint8Array> | null = null;
  void showPrintDialog(
    desktop as PrintBridge,
    {
      name,
      current,
      source: (what) => viewer.printReady(pdf, what),
      summarize: async (options, pages, paper) => {
        const [{ summarizeComments }, fonts] = await Promise.all([
          import('./comment-summary'),
          summaryFonts(),
        ]);
        if (options.layout !== 'comments')
          printed ??= viewer.printReady(pdf, {
            comments: 'markups',
            noteIcons: true,
          });
        return summarizeComments(
          {
            original: new Uint8Array(pdf),
            printed: printed ? await printed : undefined,
            name,
            pages,
            paper,
            fonts,
          },
          options
        );
      },
      beforeSaving:
        tab &&
        (async () => {
          const { version } = tab;
          if (!(await redactFirst(tab, 'save'))) return 'cancelled';
          if (tab.version === version) return 'same';
          const now = await exportDoc(tab, 'save');
          if (!now) return 'cancelled';
          pdf = now;
          printed = null;
          return 'changed';
        }),
    },
    toast
  ).finally(() => (printing = false));
}
/** The comment summary's type (comment-summary.ts), loaded once */
let summaryFontsLoaded: Promise<{
  regular: Uint8Array;
  bold: Uint8Array;
}> | null = null;
const summaryFonts = () =>
  (summaryFontsLoaded ??= (async () => {
    const [regular, bold] = await Promise.all(
      [
        import('./fonts/fallback/LiberationSans-Regular.ttf?url'),
        import('./fonts/fallback/LiberationSans-Bold.ttf?url'),
      ].map(async (m) => {
        const res = await fetch((await m).default);
        if (!res.ok)
          throw new Error(`The summary's font didn't load (${res.status})`);
        return new Uint8Array(await res.arrayBuffer());
      })
    );
    return { regular: regular!, bold: bold! };
  })().catch((err) => {
    summaryFontsLoaded = null;
    throw err;
  }));
/** From Ctrl+P until its dialog closes (a second Ctrl+P meanwhile, while
 *  a large document is prepared, doesn't open another) */
let printing = false;
// (The viewer's own print, if anything starts it, comes here too)
if (canPrint)
  viewer.printTo = (tabId, pdf) => {
    const tab = tabs.find((t) => t.id === tabId);
    openPrintDialog(tab?.name ?? 'Document.pdf', 1, pdf, tab);
  };
async function printActiveDoc(): Promise<void> {
  const t = activeDoc();
  if (!t || printing) return;
  await settleForms([t]);
  if (!canPrint) {
    // In a browser: the viewer's print, with the browser's print dialog
    viewer.command(t.id, 'document:print');
    return;
  }
  printing = true;
  const pdf = await exportDoc(t, 'print');
  printing = false;
  if (pdf) openPrintDialog(t.name, t.page.current || 1, pdf, t);
}
$('#print-btn').addEventListener('click', printActiveDoc);
$('#download-btn').addEventListener('click', async () => {
  const t = activeDoc();
  const blob = t && (await docBlob(t));
  if (t && blob) saveBlob(blob, t.name);
});
// In the desktop app the copy goes through a save dialog: nothing is
// downloaded, and "Download" made people think files went to a server
if (desktop) {
  $('#download-btn .gb-label').textContent = 'Save a copy';
  $('#download-btn').title = 'Save a copy';
}

/* Share --------------------------------------------------------------- */

/** Share works here: the desktop app, or a browser that shares files */
const canShare =
  !!desktop?.share ||
  (!desktop &&
    typeof navigator.canShare === 'function' &&
    (() => {
      try {
        return navigator.canShare({
          files: [new File([], 'a.pdf', { type: 'application/pdf' })],
        });
      } catch {
        return false;
      }
    })());
if (!canShare) $('#share-btn').hidden = true;
let shareAbilities: ShareAbilities | null = null;
/** A share is being got ready (a second click meanwhile does nothing) */
let sharing = false;

/** What's shared: the file on disk when the document is saved and
 *  unchanged (with its name, its signatures intact), else a copy of it as
 *  it is now, edits and form values included. null: nothing (said, or
 *  cancelled) */
async function shareSource(
  tab: Tab
): Promise<{ path: string } | { name: string; data: Version } | null> {
  if (!(await redactFirst(tab, 'share'))) return null;
  if (tab.path && (await unchangedOnDisk(tab))) return { path: tab.path };
  const data = await docToGo(tab, 'share');
  return data ? { name: tab.name, data } : null;
}

/** The Share menu, under `anchor` */
async function showShareMenu(anchor: HTMLElement): Promise<void> {
  const t = activeDoc();
  if (!t) return;
  if (!desktop?.share) {
    void webShare(t);
    return;
  }
  shareAbilities ??= await desktop.share.abilities();
  const can = shareAbilities ?? { sheet: false, copy: false, email: true };
  const paste = isMac ? '⌘V' : 'Ctrl+V';
  const menu = showMenu(
    anchor,
    [
      {
        label: 'Email as attachment',
        icon: icon('mail', 16),
        hint: 'A new email with the PDF attached',
        onClick: () => void shareDoc(t, 'email', anchor),
      },
      {
        label: 'Request signature…',
        icon: icon('sign', 16),
        hint: 'Mark where someone signs, and email it to them',
        onClick: () => {
          const tool = getTool('request-signature');
          if (tool) void openToolOnDoc(t, tool);
        },
      },
      ...(can.sheet
        ? [
            {
              label: isMac
                ? 'AirDrop, Messages and more…'
                : 'Share with an app…',
              icon: icon('share', 16),
              hint: isMac
                ? 'Share with macOS: AirDrop, Mail, Messages, Notes'
                : 'Share with Windows: Outlook, WhatsApp, Phone Link, Nearby sharing',
              onClick: (): void => void shareDoc(t, 'sheet', anchor),
            },
          ]
        : []),
      ...(can.copy
        ? [
            {
              label: 'Copy the file',
              icon: icon('copy', 16),
              hint: `Paste it (${paste}) into an email, a chat or a folder`,
              onClick: (): void => void shareDoc(t, 'copy', anchor),
            },
          ]
        : []),
      { divider: true },
      {
        label: revealLabel,
        icon: icon('folder', 16),
        disabled: !t.path,
        onClick: () => void shareDoc(t, 'reveal', anchor),
      },
    ],
    'below-end'
  );
  helpContext('share', menu);
}

/** Shares the document (desktop app) */
async function shareDoc(
  tab: Tab,
  action: ShareAction,
  anchor: HTMLElement
): Promise<void> {
  if (!desktop?.share || sharing) return;
  sharing = true;
  try {
    const source =
      action === 'reveal'
        ? tab.path
          ? { path: tab.path }
          : null
        : await shareSource(tab);
    if (!source) return;
    const r = anchor.getBoundingClientRect();
    const at = { x: r.left, y: r.bottom + 4 };
    if (action === 'email')
      toast(`Opening an email with ${tab.name} attached…`);
    const share = desktop.share;
    const send = (data: Version) =>
      handOver(desktop!, data, (d) =>
        share.run(action, { name: tab.name, data: d }, at)
      );
    let res =
      'path' in source
        ? await share.run(action, source, at)
        : await send(source.data);
    // (a file Paperwing can't vouch for any more: its bytes instead)
    if (
      !res.ok &&
      res.code === 'bad-request' &&
      'path' in source &&
      action !== 'reveal'
    ) {
      const data = await docToGo(tab, 'share');
      if (data) res = await send(data);
    }
    shareFeedback(tab, action, res);
  } catch (err) {
    console.error(err);
    shareFeedback(tab, action, { ok: false, code: 'failed' });
  } finally {
    sharing = false;
  }
}

function shareFeedback(tab: Tab, action: ShareAction, res: ShareResult): void {
  const paste = isMac ? '⌘V' : 'Ctrl+V';
  if (res.ok) {
    if (action === 'copy')
      toast(
        `${tab.name} is copied: paste it (${paste}) into an email, a chat or a folder`
      );
    else if (action === 'email' && res.via === 'mailto')
      toast(
        res.copied
          ? `${tab.name} is copied: paste it (${paste}) into the email to attach it`
          : `Attach ${tab.name} to the email (it couldn't be copied)`,
        undefined,
        9000
      );
    return;
  }
  const copyInstead = {
    label: 'Copy the file',
    onClick: () => {
      const btn = $('#share-btn');
      void shareDoc(tab, 'copy', btn.offsetParent ? btn : $('#menu-btn'));
    },
  };
  switch (action) {
    case 'email':
      toast(`Couldn't open an email app for ${tab.name}`, copyInstead, 8000);
      return;
    case 'sheet':
      toast(
        isMac
          ? `Couldn't open sharing for ${tab.name}`
          : `Couldn't open Windows' sharing for ${tab.name}`,
        copyInstead,
        8000
      );
      return;
    case 'copy':
      toast(
        res.code === 'clipboard-busy'
          ? `Couldn't copy ${tab.name}: another app is using the clipboard. Try again`
          : `Couldn't copy ${tab.name}`
      );
      return;
    case 'reveal':
      toast(`${tab.name} isn't on this computer any more`);
      return;
  }
}

/** In a browser: its own sharing, with the PDF as a file */
async function webShare(tab: Tab): Promise<void> {
  if (sharing) return;
  sharing = true;
  try {
    if (!(await redactFirst(tab, 'share'))) return;
    const data = await docToGo(tab, 'share');
    if (!data) return;
    const name = /\.pdf$/i.test(tab.name) ? tab.name : `${tab.name}.pdf`;
    const file = new File([data], name, { type: 'application/pdf' });
    await navigator.share({ files: [file], title: tab.name });
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError')
      toast(`Couldn't share ${tab.name}`);
  } finally {
    sharing = false;
  }
}

$('#share-btn').addEventListener(
  'click',
  (e) => void showShareMenu(e.currentTarget as HTMLElement)
);

/** Words people use for the same thing ("remove pages" finds Delete pages) */
const SEARCH_ALIASES: Record<string, string[]> = {
  remove: ['delete'],
  delete: ['remove'],
  merge: ['combine'],
  combine: ['merge'],
  join: ['combine', 'merge'],
  picture: ['image'],
  photo: ['image'],
  jpg: ['jpeg'],
  jpeg: ['jpg'],
  signature: ['sign'],
  password: ['protect', 'unlock'],
  shrink: ['compress'],
  smaller: ['compress'],
  measurement: ['measure'],
  measurements: ['measure'],
  measuring: ['measure'],
  length: ['measure'],
  ruler: ['measure'],
  calibrate: ['measure'],
  calibration: ['measure'],
  dimension: ['measure'],
  dimensions: ['measure'],
  perimeter: ['measure'],
};

function searchTools(q: string): AppTool[] {
  const query = q.trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const found: { t: AppTool; rank: number; i: number }[] = [];
  for (const g of allToolGroups()) {
    for (const t of g.tools) {
      if (!query) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        found.push({ t, rank: 0, i: found.length });
        continue;
      }
      const name = t.name.toLowerCase();
      const hay = `${name} ${t.desc.toLowerCase()}`;
      const has = (text: string, w: string) =>
        [w, ...(SEARCH_ALIASES[w] ?? [])].some((v) => text.includes(v));
      // Every word somewhere, in any order
      if (!words.every((w) => has(hay, w))) continue;
      // Name matches first: exact, then starting with it, then containing
      // it, then all the words in the name; a match in the description last
      const rank =
        name === query
          ? 0
          : name.startsWith(query)
            ? 1
            : name.includes(query)
              ? 2
              : words.every((w) => has(name, w))
                ? 3
                : 4;
      found.push({ t, rank, i: found.length });
    }
  }
  // (a tool listed twice, under another name too: its best match)
  const best = new Set<string>();
  return found
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .filter((f) => !best.has(f.t.id) && !!best.add(f.t.id))
    .map((f) => f.t);
}

$('#find-btn').addEventListener('click', (e) =>
  openPalette(e.currentTarget as HTMLElement)
);

/* ------------------------------------------------------------------ */
/* Home view                                                           */
/* ------------------------------------------------------------------ */

let homeTab: 'recent' | 'starred' = 'recent';
let homeLayout: 'list' | 'grid' = 'list';

/** The home page's tools: the user's pinned tools (four at most), the
 *  common ones filling the rest of the row */
function homeTools(): AppTool[] {
  const seen = new Set<string>();
  const out: AppTool[] = [];
  const add = (t: AppTool | undefined) => {
    if (!t || seen.has(t.id) || out.length >= 4) return;
    seen.add(t.id);
    out.push(t);
  };
  const common = recommendedTools();
  // (a common tool keeps its home name once pinned: "Edit a PDF")
  getPrefs().pinnedTools.forEach((id) =>
    add(common.find((t) => t.id === id) ?? getTool(id))
  );
  common.forEach(add);
  return out;
}

function renderRecommended() {
  const pinned = getPrefs().pinnedTools;
  $('#rec-title').textContent = pinned.some((id) => getTool(id))
    ? 'Your tools'
    : 'Recommended tools for you';
  $('#rec-tools').replaceChildren(
    ...homeTools().map((t) => {
      const isPinned = pinned.includes(t.id);
      return h(
        'button',
        {
          type: 'button',
          class: 'rec-card',
          onClick: (): void => void runTool(t),
        },
        h(
          'span',
          { class: 'rec-ic', style: `--c:${t.color}` },
          toolIcon(t.icon, t.color, 26)
        ),
        h('span', { class: 'rec-name' }, t.name),
        h('span', { class: 'rec-desc' }, t.desc),
        h('span', { class: 'rec-use' }, 'Use now'),
        // Pinned tools show their pin; the others offer one on hover, as
        // in the Tools panel
        h(
          'span',
          {
            class: `rec-pin${isPinned ? ' is-on' : ''}`,
            role: 'button',
            tabindex: '-1',
            title: isPinned ? 'Unpin' : 'Pin',
            'aria-label': isPinned ? `Unpin ${t.name}` : `Pin ${t.name}`,
            onClick: (e: MouseEvent) => {
              e.stopPropagation();
              const on = togglePinned(t.id);
              toast(on ? `Pinned ${t.name}` : `Unpinned ${t.name}`);
              renderRecommended();
            },
          },
          icon('pin', 16)
        )
      );
    })
  );
}

async function openRecent(entry: RecentFile): Promise<Tab | undefined> {
  const got = await reopenRecent(entry);
  if (!got) {
    toast(`${entry.name} is no longer available`, {
      label: 'Remove',
      onClick: async () => {
        await forgetRecent(entry.id);
        void refreshRecent();
      },
    });
    return undefined;
  }
  return openDocument(
    got.file,
    { handle: got.handle, path: got.path },
    entry.id
  );
}

async function setStarred(entry: RecentFile, starred: boolean) {
  await updateRecent(entry.id, { starred });
  tabs.forEach((t) => {
    if (t.recentId === entry.id) t.starred = starred;
  });
  renderTabs();
  void refreshRecent();
}

/** Right-click menu of a recent file (also the Menu key / Shift+F10) */
function recentMenu(entry: RecentFile, e: MouseEvent) {
  e.preventDefault();
  // From the keyboard the event has no position: open it under the row
  const row = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const fromKeyboard = e.clientX === 0 && e.clientY === 0;
  const x = fromKeyboard ? row.left + 48 : e.clientX;
  const y = fromKeyboard ? row.bottom : e.clientY;
  const onDisk = !!(desktop?.showInFolder && entry.path);
  const items: MenuItem[] = [
    { label: 'Open', onClick: () => void openRecent(entry) },
  ];
  if (onDisk) {
    items.push(
      {
        label: revealLabel,
        onClick: () => void desktop!.showInFolder!(entry.path!),
      },
      {
        label: 'Copy path',
        onClick: () => void navigator.clipboard.writeText(entry.path!),
      }
    );
  }
  items.push(
    { divider: true },
    {
      label: 'Compress…',
      onClick: () => void recentWithTool(entry, 'compress-pdf'),
    },
    {
      label: 'Combine with other files…',
      onClick: () => void combineRecent(entry),
    },
    { divider: true },
    {
      label: entry.starred ? 'Unstar' : 'Star',
      onClick: () => void setStarred(entry, !entry.starred),
    },
    {
      label: 'Remove from recent',
      onClick: async () => {
        await forgetRecent(entry.id);
        void refreshRecent();
      },
    }
  );
  showMenu(menuPoint(x, y), items, 'below');
}

/** Open a recent file and run a tool on it */
async function recentWithTool(entry: RecentFile, toolId: string) {
  const tool = getTool(toolId);
  const tab = await openRecent(entry);
  if (!tab || !tool) return;
  // Already open but still loading (e.g. restored from the last session)
  for (let i = 0; i < 200 && tab.loading && tabs.includes(tab); i++)
    await new Promise((r) => setTimeout(r, 50));
  if (tabs.includes(tab) && !tab.loading) await openToolOnDoc(tab, tool);
}

/** Combine: a workspace with the file already added; add the others there */
async function combineRecent(entry: RecentFile) {
  const tool = getTool('merge-pdf');
  const got = await reopenRecent(entry);
  if (!tool || !got) {
    if (!got) toast(`${entry.name} is no longer available`);
    return;
  }
  await openToolOnDoc(newWorkspace(tool.name), tool, [got.file]);
}

/** A point on screen to anchor a menu at (right-click menus) */
function menuPoint(x: number, y: number): HTMLElement {
  let el = document.getElementById('menu-point');
  if (!el) {
    el = h('div', { id: 'menu-point', 'aria-hidden': 'true' });
    document.body.append(el);
  }
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  return el;
}

/** A recent file's first-page preview, or the PDF glyph until there is one */
function fileThumb(entry: RecentFile): HTMLElement {
  const url = thumbUrl(entry);
  return url ? thumbImg(url) : h('span', { class: 'pdf-glyph' }, 'PDF');
}

function thumbImg(url: string): HTMLElement {
  return h('img', { class: 'rr-thumb', src: url, alt: '', draggable: 'false' });
}

async function refreshRecent() {
  const q = $<HTMLInputElement>('#home-search').value.trim().toLowerCase();
  let items = await listRecent();
  if (homeTab === 'starred') items = items.filter((r) => r.starred);
  if (q) items = items.filter((r) => r.name.toLowerCase().includes(q));

  const list = $('#recent-list');
  list.classList.toggle('is-grid', homeLayout === 'grid');
  // Starred files are kept, so there's only something to clear on Recent
  $('#clear-recent').hidden =
    homeTab !== 'recent' || !items.some((r) => !r.starred) || !!q;
  if (!items.length) {
    list.replaceChildren(
      h(
        'div',
        { class: 'recent-empty' },
        homeTab === 'starred'
          ? 'Star a file from its tab to see it here.'
          : q
            ? 'No files match your search.'
            : 'Files you open will show up here.'
      )
    );
    return;
  }

  const hints = folderHints(items);
  const rows = items.map((r, i) => {
    const star = iconBtn(
      'star',
      r.starred ? 'Unstar' : 'Star',
      (e) => {
        e.stopPropagation();
        void setStarred(r, !r.starred);
      },
      `row-star${r.starred ? ' is-on' : ''}`
    );
    const remove = iconBtn(
      'close',
      'Remove from recent',
      async (e) => {
        e.stopPropagation();
        await forgetRecent(r.id);
        void refreshRecent();
      },
      'row-remove'
    );
    return h(
      'div',
      {
        class: 'recent-row',
        role: 'button',
        tabindex: '0',
        title: r.path,
        dataset: { id: r.id },
        onClick: () => openRecent(r),
        onKeydown: (e: KeyboardEvent) => e.key === 'Enter' && openRecent(r),
        onContextmenu: (e: MouseEvent) => recentMenu(r, e),
      },
      h('span', { class: 'rr-file' }, fileThumb(r)),
      h(
        'span',
        { class: 'rr-name' },
        h('span', { class: 'rr-title' }, r.name),
        h('span', { class: 'rr-kind' }, hints[i] ? `PDF · ${hints[i]}` : 'PDF')
      ),
      h('span', { class: 'rr-opened' }, formatOpened(r.openedAt)),
      h('span', { class: 'rr-size' }, formatBytes(r.size)),
      h('span', { class: 'rr-acts' }, star, remove)
    );
  });

  thumbs.fill(items);
  list.replaceChildren(
    h(
      'div',
      { class: 'recent-row recent-header' },
      h('span', {}),
      h('span', {}, 'NAME'),
      h('span', {}, 'OPENED'),
      h('span', {}, 'SIZE'),
      h('span', {})
    ),
    ...rows
  );
}

document.querySelectorAll<HTMLButtonElement>('[data-home-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    homeTab = b.dataset.homeTab as typeof homeTab;
    document.querySelectorAll('[data-home-tab]').forEach((x) => {
      x.classList.toggle('is-active', x === b);
      x.setAttribute('aria-selected', String(x === b));
    });
    void refreshRecent();
  })
);
document.querySelectorAll<HTMLButtonElement>('[data-layout]').forEach((b) =>
  b.addEventListener('click', () => {
    homeLayout = b.dataset.layout as typeof homeLayout;
    document
      .querySelectorAll('[data-layout]')
      .forEach((x) => x.classList.toggle('is-active', x === b));
    void refreshRecent();
  })
);
$('#home-search').addEventListener('input', () => void refreshRecent());
// The sheen softens as the page scrolls, so the Recent list scrolling over
// it stays readable
{
  const home = $('#view-home');
  const main = home.querySelector<HTMLElement>('.home-main')!;
  let frame = 0;
  main.addEventListener(
    'scroll',
    () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        home.style.setProperty(
          '--home-scrolled',
          String(Math.min(1, main.scrollTop / 360))
        );
      });
    },
    { passive: true }
  );
}
$('#clear-recent').addEventListener('click', async () => {
  const choice = await askDialog(
    'Clear recent files?',
    "They're removed from this list only, not from your computer. Starred files stay.",
    [
      { label: 'Cancel', value: false, kind: 'secondary' },
      { label: 'Clear', value: true, kind: 'primary' },
    ],
    false
  );
  if (!choice) return;
  const n = await clearRecent();
  void desktop?.clearRecentDocuments?.();
  void refreshRecent();
  toast(n === 1 ? 'Cleared 1 recent file' : `Cleared ${n} recent files`);
});
$('#home-select').addEventListener('click', openFromDialog);
$('#doc-empty-open').addEventListener('click', openFromDialog);
$('#see-all-tools').addEventListener('click', () => showToolsSidebar());

/* ------------------------------------------------------------------ */
/* Title bar menus                                                     */
/* ------------------------------------------------------------------ */

function createMenuItems(): MenuItem[] {
  const ids = [
    'image-to-pdf',
    'word-to-pdf',
    'excel-to-pdf',
    'powerpoint-to-pdf',
    'txt-to-pdf',
    'markdown-to-pdf',
    'email-to-pdf',
  ];
  const labels: Record<string, string> = {
    'image-to-pdf': 'From images',
    'word-to-pdf': 'From Word',
    'excel-to-pdf': 'From Excel',
    'powerpoint-to-pdf': 'From PowerPoint',
    'txt-to-pdf': 'From text',
    'markdown-to-pdf': 'From Markdown',
    'email-to-pdf': 'From email',
  };
  return [
    // (desktop app only: the shell talks to the scanner)
    ...(desktop?.scan
      ? [
          {
            label: 'From scanner',
            icon: icon('scan', 18),
            onClick: (): void => void scanToPdf(),
          },
        ]
      : []),
    ...ids.map((id) => {
      const t = getTool(id)!;
      return {
        label: labels[id],
        icon: toolIcon(t.icon, t.color, 18),
        onClick: (): void => void runTool(t),
      };
    }),
    { divider: true },
    {
      label: 'More formats…',
      onClick: () => showToolsSidebar('to PDF'),
    },
  ];
}

$('#create-btn').addEventListener('click', (e) =>
  showMenu(e.currentTarget as HTMLElement, createMenuItems())
);
/** Where Create's choices open: its button, or the Menu button in a
 *  window too narrow to show it (app.css, "Small windows") */
const createAnchor = () =>
  $('#create-btn').getClientRects().length ? $('#create-btn') : $('#menu-btn');

/** First combo of a shortcut, formatted for this platform */
const shortcutLabel = (id: string) =>
  formatCombo(keysFor(SHORTCUTS.find((x) => x.id === id)!, isMac)[0], isMac);

$('#menu-btn').addEventListener('click', (e) => {
  const doc = activeDoc();
  const sc = shortcutLabel;
  /** Text selected in the document: read aloud reads it */
  const selected = !!doc && !!viewer.textSelection(doc.id);
  showMenu(e.currentTarget as HTMLElement, [
    {
      label: 'Open…',
      shortcut: sc('open'),
      icon: icon('folder', 16),
      onClick: openFromDialog,
    },
    {
      label: 'Create PDF',
      shortcut: sc('create'),
      icon: icon('plus', 16),
      onClick: () => showMenu(createAnchor(), createMenuItems()),
    },
    ...(desktop?.scan
      ? [
          {
            label: 'Create PDF from scanner',
            icon: icon('scan', 16),
            onClick: (): void => showScanPresetMenu($('#menu-btn')),
          },
        ]
      : []),
    {
      label: 'Reopen closed document',
      shortcut: sc('reopen'),
      disabled: !closedDocs.length,
      onClick: () => void reopenClosedTab(),
    },
    { divider: true },
    {
      label: 'Save',
      shortcut: sc('save'),
      icon: icon('save', 16),
      disabled: !doc,
      onClick: () => doc && void saveDoc(doc),
    },
    {
      label: 'Save as…',
      shortcut: sc('saveAs'),
      disabled: !doc,
      onClick: () => doc && void saveDoc(doc, true),
    },
    {
      label: desktop ? 'Save a copy…' : 'Download a copy',
      icon: icon('download', 16),
      disabled: !doc,
      onClick: () => $('#download-btn').click(),
    },
    {
      label: 'Print…',
      shortcut: sc('print'),
      icon: icon('print', 16),
      disabled: !doc,
      onClick: () => void printActiveDoc(),
    },
    ...(canShare
      ? [
          {
            label: 'Share…',
            icon: icon('share', 16),
            disabled: !doc,
            onClick: (): void => {
              const btn = $('#share-btn');
              void showShareMenu(btn.offsetParent ? btn : $('#menu-btn'));
            },
          },
        ]
      : []),
    {
      label: 'Document properties',
      shortcut: sc('properties'),
      disabled: !doc,
      onClick: () => doc && showProperties(doc),
    },
    { divider: true },
    {
      label: 'Read mode',
      shortcut: sc('readMode'),
      disabled: !doc,
      onClick: () => setReadMode(true),
    },
    {
      label: 'Full screen',
      shortcut: sc('fullScreen'),
      disabled: !doc,
      onClick: () => void toggleFullScreen(),
    },
    {
      label: 'Page display…',
      disabled: !doc,
      onClick: () => doc && showPageDisplayMenu(doc),
    },
    {
      label: 'Rulers',
      toggle: true,
      checked: measurePrefs().rulers,
      onClick: () => setMeasurePrefs({ rulers: !measurePrefs().rulers }),
    },
    { divider: true },
    ...(readAloud.active && doc && readAloud.tabId === doc.id
      ? [
          {
            label: readAloud.paused
              ? 'Go on reading aloud'
              : 'Pause reading aloud',
            shortcut: sc('readPause'),
            onClick: () => readAloud.togglePause(),
          },
          {
            label: 'Stop reading aloud',
            shortcut: sc('readStop'),
            onClick: () => readAloud.stop(),
          },
        ]
      : [
          {
            label: selected
              ? 'Read the selection aloud'
              : 'Read this page aloud',
            shortcut: sc('readPage'),
            disabled: !doc,
            onClick: (): void => {
              if (doc) readAloudFrom(doc.id, 'page');
            },
          },
          {
            label: selected
              ? 'Read aloud from the selection to the end'
              : 'Read aloud to the end',
            shortcut: sc('readToEnd'),
            disabled: !doc,
            onClick: (): void => {
              if (doc) readAloudFrom(doc.id, 'end');
            },
          },
        ]),
    { divider: true },
    {
      label: 'Close tab',
      shortcut: sc('close'),
      disabled: activeId === 'home',
      onClick: () => void requestCloseTab(activeId),
    },
    {
      label: 'Close all tabs',
      disabled: !tabs.length,
      onClick: () => void closeAllTabs(),
    },
    { divider: true },
    {
      label: 'Preferences…',
      shortcut: sc('prefs'),
      icon: icon('settings', 16),
      onClick: showPreferences,
    },
    {
      label: 'Appearance',
      icon: icon('theme', 16),
      onClick: () => showThemeMenu($('#menu-btn')),
    },
    {
      label: 'All tools',
      icon: icon('grid', 16),
      onClick: () => showToolsSidebar(),
    },
    { label: 'About Paperwing', onClick: showAbout },
  ]);
});

$('#help-btn').addEventListener('click', (e) => {
  const update = knownUpdate();
  showMenu(e.currentTarget as HTMLElement, [
    ...(update
      ? [
          {
            label: update.auto
              ? `Update to Paperwing ${update.version}`
              : `Download Paperwing ${update.version}`,
            icon: icon('download', 16),
            dot: true,
            onClick: () => getUpdate(update),
          },
          { divider: true },
        ]
      : []),
    {
      label: 'Paperwing manual',
      icon: icon('manual', 16),
      shortcut: shortcutLabel('help'),
      onClick: () => openManual(),
    },
    { label: 'Manual as a PDF…', onClick: openManualPdf },
    { divider: true },
    // (an organization may have turned reports off)
    ...(reportsOff
      ? []
      : [
          {
            label: 'Report a problem…',
            icon: icon('bug', 16),
            onClick: () => openReport(),
          },
          {
            label: 'Suggest a feature…',
            icon: icon('idea', 16),
            onClick: () => openReport({ category: 'feature' }),
          },
          ...(desktop?.report
            ? [
                {
                  label: 'My reports',
                  badge: helpNews.replies
                    ? `${helpNews.replies} new`
                    : undefined,
                  onClick: (): void => void showMyReports(),
                },
              ]
            : []),
          { divider: true },
        ]),
    { label: "What's new", onClick: () => void showWhatsNew() },
    { label: 'Keyboard shortcuts', onClick: showShortcuts },
    {
      label: 'Search tools & commands',
      shortcut: shortcutLabel('palette'),
      onClick: () => openPalette(),
    },
    {
      label: 'Paperwing website',
      onClick: () => window.open(WEBSITE_URL, '_blank', 'noopener'),
    },
    {
      label: 'Paperwing on GitHub',
      onClick: () => window.open(REPO_URL, '_blank', 'noopener'),
    },
    {
      label: 'Check for updates…',
      onClick: () => void checkForUpdates(toast, true),
    },
    { divider: true },
    { label: 'About Paperwing', onClick: showAbout },
  ]);
});

function showThemeMenu(anchor: HTMLElement) {
  const current = getThemePref();
  const opt = (pref: ThemePref, label: string): MenuItem => ({
    label,
    // (a choice, ticked as the other menus' choices are)
    checked: pref === current,
    onClick: () => setThemePref(pref),
  });
  showMenu(anchor, [
    opt('system', 'Use system setting'),
    opt('light', 'Light'),
    opt('dark', 'Dark'),
  ]);
}

/** Modal with a close button; Escape or a click outside closes it too */
function dialog(
  title: string,
  body: Node,
  /** Extra class for the dialog box (its own look, like About) */
  className?: string,
  /** Decoration behind the head and body (About's artwork) */
  decor?: Node
): () => void {
  const backdrop = h('div', { class: 'dlg-backdrop' });
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && isTopDialog(backdrop)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  document.addEventListener('keydown', onKey, true);
  backdrop.append(
    h(
      'div',
      {
        class: className ? `dlg ${className}` : 'dlg',
        role: 'dialog',
        'aria-label': title,
      },
      decor,
      h(
        'div',
        { class: 'dlg-head' },
        h('h2', {}, title),
        iconBtn('close', 'Close', close)
      ),
      body
    )
  );
  backdrop.addEventListener(
    'pointerdown',
    (e) => e.target === backdrop && close()
  );
  showModal(backdrop);
  return close;
}

function showAbout() {
  const link = (href: string, text: string) =>
    h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const chip = (href: string, text: string) =>
    h(
      'a',
      { class: 'about-chip', href, target: '_blank', rel: 'noopener' },
      text
    );
  // The edition's artwork (edition/), on the left, over soft colours that
  // drift (as in What's new). Decorative, so hidden from screen readers
  const art = h(
    'div',
    { class: 'about-art', 'aria-hidden': 'true' },
    ...[1, 2, 3, 4].map((n) => h('div', { class: `about-blob b${n}` })),
    h(
      'div',
      { class: 'about-frame' },
      h('img', { class: 'about-pic', src: ABOUT_ART, alt: '' })
    )
  );
  const closeAbout = dialog(
    'About Paperwing',
    h(
      'div',
      { class: 'dlg-body about' },
      h('span', { class: 'app-logo about-logo' }),
      h('div', { class: 'about-version' }, `Version ${__PAPERWING_VERSION__}`),
      h('div', { class: 'about-name' }, 'Paperwing'),
      h(
        'p',
        {},
        'A free, open-source PDF editor. Everything runs locally on this computer — your files are never uploaded.'
      ),
      h(
        'p',
        {},
        'Built on ',
        link('https://github.com/alam00000/bentopdf', 'BentoPDF'),
        ` ${__APP_VERSION__}: every tool and all PDF processing come from BentoPDF, using the EmbedPDF viewer, PDFium, pdf-lib, PDF.js, qpdf, LibreOffice and other open-source projects. Paperwing adds this interface and the desktop app.`
      ),
      h(
        'div',
        { class: 'about-chips' },
        chip(WEBSITE_URL, 'paperwingapp.com'),
        chip(REPO_URL, 'Source code'),
        chip(`${REPO_URL}/blob/main/NOTICE.md`, 'Third-party notices'),
        !reportsOff &&
          h(
            'a',
            {
              class: 'about-chip',
              href: '#',
              onClick: (e: MouseEvent) => {
                e.preventDefault();
                closeAbout();
                openReport();
              },
            },
            'Report a problem'
          )
      ),
      h(
        'p',
        { class: 'about-legal' },
        `Licensed under the GNU AGPL-3.0. Artwork: ${ABOUT_ART_TITLE}.`
      ),
      // (what's missing, such as Report a problem, was turned off on purpose)
      anyManaged &&
        h(
          'p',
          { class: 'about-legal about-managed' },
          'Some features are managed by your organization.'
        )
    ),
    'dlg-about',
    art
  );
}

/* Scanning ------------------------------------------------------------ */

let scanningNow = false;

/** File ▸ Create PDF from scanner ▸ a preset scans at once
 *  (your own presets too) */
function showScanPresetMenu(anchor: HTMLElement) {
  void Promise.all([import('./scan-settings'), import('./scan')]).then(
    ([{ BUILTIN_PRESETS }, { customPresets }]) =>
      showMenu(anchor, [
        {
          label: 'Scan…',
          icon: icon('scan', 16),
          onClick: (): void => void scanToPdf(),
        },
        { divider: true },
        ...[...BUILTIN_PRESETS, ...customPresets()].map((p) => ({
          label: p.label,
          onClick: (): void =>
            void scanToPdf({ preset: p.id, autoStart: true }),
        })),
      ])
  );
}

/** Scanning's own tools (catalog.ts): the scan dialog, Scan & OCR's start
 *  page, Enhance scanned pages */
function runPaperwingTool(tool: AppTool): Promise<void> {
  if (tool.paperwing === 'scan') return scanToPdf();
  if (tool.paperwing === 'scan-ocr') return showScanOcrStart();
  return enhanceScanned();
}

/**
 * Scans (scan.ts). The pages become a new unsaved document (recovered
 * after a crash like a tool's result), go at the end of an open document or
 * of a PDF on disk (opened with them added: saving is up to the person,
 * and Ctrl+Z takes them out), are inserted where asked, or are saved as
 * several files.
 */
async function scanToPdf(
  opts: {
    preset?: string;
    autoStart?: boolean;
    ocr?: boolean;
    insert?: { tab: Tab; page: number };
  } = {}
): Promise<void> {
  if (!desktop?.scan || scanningNow || document.querySelector('.dlg-backdrop'))
    return;
  scanningNow = true;
  try {
    const [{ showScanDialog }, { tesseractLanguages }] = await Promise.all([
      import('./scan'),
      import('../js/config/tesseract-languages'),
    ]);
    const docs = tabs.filter((t) => !t.blank && !t.loading && !t.fullTool);
    const active = activeDoc();
    const into = opts.insert?.tab;
    const result = await showScanDialog(desktop as ScanBridge, {
      isMac,
      mode: into ? 'insert' : 'create',
      documents: docs.map((t) => ({ id: t.id, name: t.name })),
      activeDocument: active && docs.includes(active) ? active.id : null,
      insert: into
        ? {
            name: into.name,
            total: into.page.total || viewer.pageInfo(into.id)?.total || 1,
            page: (opts.insert?.page ?? 0) + 1,
          }
        : undefined,
      preset: opts.preset,
      autoStart: opts.autoStart,
      ocr: opts.ocr,
      browse: async () => {
        const p = (await pickFiles()).find((x) => isPdf(x.file));
        return p ? { name: p.file.name, path: p.path, file: p.file } : null;
      },
      recognize: async (pdf, language, progress, signal) =>
        (await import('./scan-finish')).recognizeText(
          pdf,
          language,
          progress,
          signal
        ),
      detectOrientation: async (image) =>
        (await import('./scan-finish')).detectOrientation(image),
      languages: tesseractLanguages,
      menu: (anchor, items) => void showMenu(anchor, items, 'below-end'),
    });
    if (result) await placeScan(result, into);
  } finally {
    scanningNow = false;
  }
}

/** Waits for a document that's opening to be shown */
async function whenLoaded(tab: Tab | undefined): Promise<Tab | undefined> {
  for (let k = 0; tab && tab.loading && k < 300; k++)
    await new Promise((r) => setTimeout(r, 100));
  return tab && tabs.includes(tab) && !tab.loading ? tab : undefined;
}

async function placeScan(result: ScanOutcome, into?: Tab) {
  const pageWord = result.pages === 1 ? 'page' : 'pages';
  if (result.unread)
    toast(
      `The text of ${result.unread} scanned ${result.unread === 1 ? 'page' : 'pages'} couldn’t be recognized. To try again, use Scan & OCR.`,
      undefined,
      10000
    );
  if (result.output === 'multiple') {
    const n = result.saved.length;
    toast(
      `Saved ${n} file${n === 1 ? '' : 's'} (${result.pages} ${pageWord}) in ${result.folder}`,
      desktop?.showInFolder
        ? {
            label: 'Show',
            onClick: () => void desktop!.showInFolder!(result.saved[0].path),
          }
        : undefined
    );
    return;
  }
  const pages = result.pdf;
  const add = async (tab: Tab, after: number, done: string) => {
    activate(tab.id);
    await rearrange(
      tab,
      (b) => insertPagesFrom(b, after, pages.slice().buffer),
      after + 2,
      pageMoves.added(after + 1),
      done
    );
  };
  const lastOf = (tab: Tab) =>
    Math.max(0, (tab.page.total || viewer.pageInfo(tab.id)?.total || 1) - 1);
  if (result.output === 'insert') {
    if (into && tabs.includes(into))
      await add(
        into,
        result.after,
        `Inserted ${result.pages} scanned ${pageWord} into ${into.name}`
      );
    return;
  }
  if (result.output === 'append') {
    const to = result.to;
    const tab =
      to.kind === 'open'
        ? tabs.find((t) => t.id === to.id)
        : await whenLoaded(
            await openDocument(to.file.file, { path: to.file.path })
          );
    if (tab && tabs.includes(tab))
      await add(
        tab,
        lastOf(tab),
        `Added ${result.pages} scanned ${pageWord} to ${tab.name}`
      );
    return;
  }
  let pdf = result.pdf;
  if (result.pdfa) {
    const busy = statusToast('Making the scan PDF/A compliant…');
    try {
      pdf = await (await import('./scan-finish')).makePdfA(pdf, () => {});
    } catch (err) {
      console.error(err);
      toast(
        "The scan couldn't be made PDF/A compliant here. It opens as it is: use Convert ▸ PDF to PDF/A on it."
      );
    } finally {
      busy.close();
    }
  }
  const name = uniqueTabName(scanName(new Date()));
  const file = new File([pdf as BlobPart], name, { type: 'application/pdf' });
  const target = await openDocument(file, {}, undefined, undefined, {});
  if (!target) {
    saveBlob(file, name);
    return;
  }
  savePrompt(
    target,
    `Scanned ${result.pages} ${pageWord} into ${name}. It isn't saved yet`
  );
  // One tool at a time: the metadata first (it's asked for right
  // away), else Compress a PDF (text recognized already: it comes first)
  const next = result.metadata
    ? getTool('edit-metadata')
    : result.compress
      ? getTool('compress-pdf')
      : undefined;
  if (next) await openToolOnDoc(target, next);
  if (result.metadata && result.compress)
    toast('To make the file smaller afterwards: Compress a PDF');
}

/** All tools ▸ Scan & OCR: its start page */
function showScanOcrStart(): Promise<void> {
  if (document.querySelector('.dlg-backdrop')) return Promise.resolve();
  const ocrTool = getTool('ocr-pdf');
  let close = () => {};
  const tile = (
    iconName: string,
    color: string,
    title: string,
    desc: string,
    run: () => void
  ) =>
    h(
      'button',
      {
        type: 'button',
        class: 'so-tile',
        onClick: (): void => {
          close();
          run();
        },
      },
      toolIcon(iconName, color, 28),
      h('span', { class: 'so-title' }, title),
      h('span', { class: 'so-desc' }, desc)
    );
  close = dialog(
    'Scan & OCR',
    h(
      'div',
      { class: 'dlg-body so-start' },
      h('p', {}, 'Select a file or scan a document to recognize text.'),
      h(
        'div',
        { class: 'so-tiles' },
        tile(
          'file-magnifying-glass',
          '#e5322d',
          'Select a file',
          'Make a PDF that’s already scanned searchable and copyable.',
          () => {
            if (ocrTool) void runTool(ocrTool);
          }
        ),
        tile(
          'scan',
          '#e5322d',
          'Scan a document',
          'Scan paper with your scanner and recognize its text.',
          () => void scanToPdf({ ocr: true })
        ),
        tile(
          'magic-wand',
          '#e34850',
          'Enhance scanned pages',
          'Straighten, clean up and sharpen the pages of a scanned PDF.',
          () => void enhanceScanned()
        )
      )
    ),
    'dlg-scan-ocr'
  );
  helpContext('tool:scan-ocr', topDialog());
  return Promise.resolve();
}

/** Enhance scanned pages: the scan clean-up, on an existing PDF's pages.
 *  The open document changes (unsaved; Ctrl+Z undoes it); with none open,
 *  a PDF is picked and opened first */
async function enhanceScanned(): Promise<void> {
  if (document.querySelector('.dlg-backdrop')) return;
  let tab = activeDoc();
  // A full-page tool open on it (Crop, Edit a PDF…) closes first, asking
  // if it has changes, as for the viewer's own tools: Enhance works on the
  // document, not on a file asked for instead
  if (tab?.fullTool && !(await closeFullTool(tab))) return;
  if (!tab || tab.loading) {
    const p = (await pickFiles()).find((x) => isPdf(x.file));
    if (!p) return;
    tab = await whenLoaded(
      await openDocument(p.file, { handle: p.handle, path: p.path })
    );
    if (!tab) return;
  }
  const target = tab;
  const { showEnhanceDialog } = await import('./scan-enhance');
  const choice = await showEnhanceDialog(target.name);
  if (!choice || !tabs.includes(target)) return;
  const busy = statusToast(`Enhancing the pages of ${target.name}…`);
  let done: boolean;
  try {
    done = await changePages(
      target,
      (b) => choice.run(b),
      target.page.current || 1,
      `Enhanced the scanned pages of ${target.name}`
    );
  } finally {
    busy.close();
  }
  // The pages' text (typed, or recognized before) is part of the picture
  // now: searching, copying and reading aloud need it recognized again
  const ocr = getTool('ocr-pdf');
  if (done && choice.hadText() && ocr)
    toast(
      'The text on the pages is now part of the picture. Recognize text to search and copy it again.',
      {
        label: 'Recognize text',
        onClick: () => {
          if (tabs.includes(target)) void openToolOnDoc(target, ocr);
        },
      },
      9000
    );
}

/* What's new ---------------------------------------------------------- */

/** The tour of what's new (tour.ts): tour-deck.ts says which version it's
 *  about (2.2: What's new shows it in any 2.2.x) and when it opens by
 *  itself; later versions get their release notes until it's replaced */

async function openTour(welcome = false) {
  const tour = await import('./tour');
  tour.showTour({
    welcome,
    from: getPrefs().tourFrom || undefined,
    readAloud: () => {
      const doc = activeDoc();
      if (!doc) return false;
      readAloudFrom(doc.id, 'page');
      return true;
    },
    report: () => openReport(),
    myReports: () => void showMyReports(),
    tool: (id) => {
      const tool = getTool(id);
      // (Batch actions opens a workspace of its own; the others work on
      // the open document)
      if (!tool || (id !== 'pdf-workflow' && !activeDoc())) return false;
      void runTool(tool);
      return true;
    },
    manual: () => openManual(),
    preferences: () => showPreferences(),
    notes: () => void showReleaseNotes(),
    say: (message) => toast(message, undefined, 6000),
    shortcut: (id) => shortcutLabel(id),
  });
}

async function showWhatsNew() {
  return hasTour(__PAPERWING_VERSION__) ? openTour() : showReleaseNotes();
}

/** `tour`: offers the cards too (from the notice after an update, which
 *  shows the version's own list first) */
async function showReleaseNotes(tour = false) {
  const { releaseNotes } = await import('./whats-new');
  const notes = releaseNotes(__PAPERWING_VERSION__);
  const changes = h(
    'a',
    {
      href: `${REPO_URL}/blob/main/CHANGELOG.md`,
      target: '_blank',
      rel: 'noopener',
    },
    'Every change, version by version'
  );
  const cards =
    tour &&
    h(
      'button',
      {
        type: 'button',
        class: 'pill-btn whats-new-tour',
        onClick: () => {
          close();
          void openTour();
        },
      },
      'Take the tour'
    );
  const close = dialog(
    `What's new in Paperwing ${__PAPERWING_VERSION__}`,
    h(
      'div',
      { class: 'dlg-body whats-new' },
      ...(notes
        ? [h('p', { class: 'whats-new-lead' }, notes.lead), cards, notes.body]
        : [h('p', {}, "This version's notes are on GitHub."), cards]),
      h('p', { class: 'whats-new-more' }, changes)
    ),
    'dlg-whats-new'
  );
}

/** Once after an update: a notice offering what's new */
function noteUpdated() {
  const seen = getPrefs().seenVersion;
  const now = __PAPERWING_VERSION__;
  const notice = launchNotice(now, seen, ranBefore);
  if (seen === now) return;
  setPrefs({ seenVersion: now });
  // A first launch: a welcome that offers the tour. (A toast, not the tour
  // itself: someone opening a PDF with Paperwing for the first time wants
  // the PDF.)
  if (notice === 'welcome') {
    toast(
      'Welcome to Paperwing',
      { label: 'Take the tour', onClick: () => void openTour(true) },
      12000
    );
    return;
  }
  if (notice === 'nothing') return;
  // Updated into the tour's version from an older one: where from is
  // kept (an earlier version's cards are for those it may not have
  // reached), and the tour opens, once (unless a dialog is up already)
  if (notice === 'tour') {
    setPrefs({ tourFrom: updatedFrom(seen) });
    if (!document.querySelector('.dlg-backdrop')) {
      void openTour();
      return;
    }
  }
  toast(
    `Paperwing was updated to ${now}`,
    {
      label: "What's new",
      onClick: () => void showReleaseNotes(hasTour(now)),
    },
    12000
  );
}

function showShortcuts() {
  const groups = new Map<string, typeof SHORTCUTS>();
  for (const sc of SHORTCUTS) {
    if (!groups.has(sc.group)) groups.set(sc.group, []);
    groups.get(sc.group)!.push(sc);
  }
  const body = h('div', { class: 'dlg-body shortcuts' });
  // Search: by what a shortcut does, its group, or its keys ("ctrl+z")
  const search = h('input', {
    type: 'search',
    placeholder: 'Search shortcuts',
    'aria-label': 'Search shortcuts',
    spellcheck: 'false',
    autocomplete: 'off',
  }) as HTMLInputElement;
  const none = h('p', { class: 'muted kbd-none', role: 'status' });
  none.hidden = true;
  body.append(
    h('label', { class: 'lp-search kbd-search' }, icon('search', 16), search)
  );
  const sections: {
    head: HTMLElement;
    table: HTMLElement;
    rows: { el: HTMLElement; text: string }[];
  }[] = [];
  for (const [group, list] of groups) {
    const rows = list.map((sc) => {
      const keys = keysFor(sc, isMac).map((k) => formatCombo(k, isMac));
      const el = h(
        'tr',
        {},
        h('td', {}, sc.label),
        h('td', {}, ...keys.flatMap((k, i) => [i ? ' ' : '', h('kbd', {}, k)]))
      );
      const text = [group, sc.label, ...keys, ...keysFor(sc, isMac)]
        .join(' ')
        .toLowerCase();
      return { el, text };
    });
    const head = h('div', { class: 'pref-group' }, group);
    const table = h('table', { class: 'kbd-table' }, ...rows.map((r) => r.el));
    sections.push({ head, table, rows });
    body.append(head, table);
  }
  body.append(none);
  const filter = () => {
    const words = search.value
      .toLowerCase()
      .replace(/\s*\+\s*/g, '+')
      .split(/\s+/)
      .filter(Boolean);
    let shown = 0;
    for (const sec of sections) {
      let any = false;
      for (const r of sec.rows) {
        const hit = words.every(
          (w) =>
            r.text.includes(w) || r.text.replace(/\s*\+\s*/g, '+').includes(w)
        );
        r.el.hidden = !hit;
        if (hit) any = true;
        if (hit) shown++;
      }
      sec.head.hidden = !any;
      sec.table.hidden = !any;
    }
    none.hidden = shown > 0;
    none.textContent = shown
      ? ''
      : `No shortcuts match “${search.value.trim()}”.`;
  };
  search.addEventListener('input', filter);
  // Escape clears the search first (before the dialog takes it to close)
  const onEsc = (e: KeyboardEvent) => {
    if (!search.isConnected) {
      window.removeEventListener('keydown', onEsc, true);
      return;
    }
    if (
      e.key === 'Escape' &&
      document.activeElement === search &&
      search.value
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      search.value = '';
      filter();
    }
  };
  window.addEventListener('keydown', onEsc, true);
  if (!getPrefs().singleKey) {
    body.append(
      h(
        'p',
        { class: 'muted' },
        'Single-key tool accelerators are turned off in Preferences.'
      )
    );
  }
  dialog('Keyboard shortcuts', body);
  helpContext('shortcuts', topDialog());
  requestAnimationFrame(() => search.focus());
}

/* ------------------------------------------------------------------ */
/* Keyboard, drag & drop, startup                                      */
/* ------------------------------------------------------------------ */

/** The dialog on top (dialogs can stack: a document's message over "Save
 *  changes?"): only it answers Escape and Enter */
/** The dialog on top (the last opened) */
const topDialog = () =>
  [...document.querySelectorAll<HTMLElement>('.dlg-backdrop')].at(-1);

function isTopDialog(backdrop: HTMLElement): boolean {
  const all = document.querySelectorAll('.dlg-backdrop');
  return all[all.length - 1] === backdrop;
}

/* ------------------------------------------------------------------ */
/* Dialogs, preferences, session, view modes                           */
/* ------------------------------------------------------------------ */

interface DialogButton<T> {
  label: string;
  value: T;
  kind?: 'primary' | 'secondary' | 'quiet';
}

/** Modal with buttons; resolves with the clicked button's value */
/** A tool page's words in Paperwing's: "2 page(s)" counted out, its
 *  line breaks as spaces (a dialog's text is one paragraph) */
function toolWords(text: string): string {
  return text
    .replace(/(\d+) ([a-z]+)\(s\)/gi, (_, n: string, w: string) =>
      n === '1' ? `${n} ${w}` : `${n} ${w}s`
    )
    .replace(/\s*\n+\s*/g, ' ')
    .trim();
}

/** "Uneven Blocks" -> "Uneven blocks" (names in capitals stay: PDF) */
function sentenceCase(text: string): string {
  return text.replace(
    /(?<=\s)([A-Z])([a-z]+)/g,
    (_, a: string, b: string) => a.toLowerCase() + b
  );
}

/** The order of a dialog's buttons, left to right */
const RANK = { quiet: 0, secondary: 1, primary: 2 } as const;

function askDialog<T>(
  title: string,
  message: string,
  buttons: DialogButton<T>[],
  cancelValue: T
): Promise<T> {
  return new Promise((resolve) => {
    const backdrop = h('div', { class: 'dlg-backdrop' });
    const finish = (v: T) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopDialog(backdrop)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(cancelValue);
      }
    };
    document.addEventListener('keydown', onKey, true);
    const actions = h(
      'div',
      { class: 'dlg-actions' },
      // Every dialog's buttons in one order (review/tool-audit/RULES.md):
      // a quiet one (Don't save, Discard) on the left, then Cancel, then the
      // main one on the right
      ...[...buttons]
        .sort(
          (x, y) => RANK[x.kind ?? 'secondary'] - RANK[y.kind ?? 'secondary']
        )
        .map((b) =>
          h(
            'button',
            {
              type: 'button',
              class:
                b.kind === 'primary'
                  ? 'accent-btn'
                  : b.kind === 'quiet'
                    ? 'quiet-btn'
                    : 'pill-btn',
              onClick: () => finish(b.value),
            },
            b.label
          )
        )
    );
    backdrop.append(
      h(
        'div',
        { class: 'dlg', role: 'alertdialog', 'aria-label': title },
        h('div', { class: 'dlg-head' }, h('h2', {}, title)),
        h('div', { class: 'dlg-body' }, h('p', {}, message), actions)
      )
    );
    showModal(backdrop);
    actions.querySelector<HTMLButtonElement>('.accent-btn')?.focus();
  });
}

/** Password prompt for protected PDFs; resolves null if cancelled */
function passwordDialog(name: string, wrong: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    const backdrop = h('div', { class: 'dlg-backdrop' });
    const input = h('input', {
      type: 'password',
      class: 'dlg-input',
      autocomplete: 'off',
      'aria-label': 'Password',
    }) as HTMLInputElement;
    const finish = (v: string | null) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopDialog(backdrop)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(null);
      } else if (e.key === 'Enter' && input.value) {
        e.preventDefault();
        finish(input.value);
      }
    };
    document.addEventListener('keydown', onKey, true);
    backdrop.append(
      h(
        'div',
        { class: 'dlg', role: 'dialog', 'aria-label': 'Password' },
        h('div', { class: 'dlg-head' }, h('h2', {}, 'Password')),
        h(
          'div',
          { class: 'dlg-body' },
          h(
            'p',
            {},
            wrong
              ? 'That password is incorrect. Try again.'
              : `“${name}” is protected. Enter the password to open it.`
          ),
          input,
          h(
            'div',
            { class: 'dlg-actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'pill-btn',
                onClick: () => finish(null),
              },
              'Cancel'
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'accent-btn',
                onClick: () => input.value && finish(input.value),
              },
              'Open'
            )
          )
        )
      )
    );
    showModal(backdrop);
    input.focus();
  });
}

viewer.onTextCopied = (tabId) => {
  if (tabId === activeId) toast('Copied the highlighted text');
};

// A link clicked on a page: a page in this document is shown at once; for
// any other link, where it goes before anything opens (links.ts)
viewer.onLinkClick((tabId, link) => {
  const t = linkTarget(link.target);
  if (t.kind === 'page') {
    viewer.deselect(tabId);
    viewer.goToPage(tabId, t.pageIndex + 1);
    return;
  }
  if (t.kind === 'none') return;
  // (an anchor over the link itself, which is inside the viewer)
  const r =
    link.anchor ??
    (() => {
      const v = $('#viewer-host').getBoundingClientRect();
      return new DOMRect(
        v.left + v.width / 2 - 100,
        v.top + v.height / 3,
        200,
        0
      );
    })();
  showLinkPopover(tabId, t, r, true);
});

/** A form field's Open a web link (form-layer.ts): where it goes, with
 *  Open and Copy, as for a link in the page */
function openFieldLink(tabId: string, url: string, r: DOMRect) {
  const t = linkTarget({ type: 'action', action: { type: 3, uri: url } });
  if (t.kind === 'page' || t.kind === 'none') return;
  showLinkPopover(tabId, t, r, false);
}

/** Where a link goes, under (or over) it: Open, Copy, and Remove for a
 *  link annotation */
function showLinkPopover(
  tabId: string,
  t: Exclude<LinkTarget, { kind: 'page' | 'none' }>,
  r: DOMRect,
  removable: boolean
) {
  const anchor = h('div', { class: 'lk-anchor', 'aria-hidden': 'true' });
  Object.assign(anchor.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  });
  document.body.append(anchor);
  const plain = t.kind === 'email' || t.kind === 'phone';
  const text =
    t.kind === 'other' ? t.text : plain ? plainAddress(t.url) : t.url;
  const done = () => closePopover?.();
  const pop = showPopover(
    anchor,
    linkPopover(
      t,
      {
        open: () => {
          done();
          if (t.kind !== 'other') window.open(t.url, '_blank', 'noopener');
        },
        copy: () => {
          done();
          void navigator.clipboard.writeText(text);
          toast(
            t.kind === 'email'
              ? 'Copied the email address'
              : t.kind === 'phone'
                ? 'Copied the number'
                : 'Copied the link'
          );
        },
        remove: removable
          ? () => {
              // (while it's still selected: closing deselects it)
              viewer.command(tabId, 'annotation:delete-selected');
              done();
            }
          : undefined,
      },
      h,
      icon
    ),
    // (above the link when there's no room under it)
    r.bottom + 60 > innerHeight ? 'above' : 'below',
    () => {
      anchor.remove();
      area?.removeEventListener('scroll', onScroll);
      viewer.deselect(tabId);
    }
  );
  pop.classList.add('lk-popover');
  // Enter opens it; Escape closes it. (Again once the click is over: the
  // viewer takes the focus as it handles the click)
  const focusFirst = () =>
    pop.isConnected && pop.querySelector<HTMLElement>('.lk-pop')?.focus();
  focusFirst();
  document.addEventListener('pointerup', () => setTimeout(focusFirst), {
    once: true,
    capture: true,
  });
  // (the link moves away from it as the page scrolls)
  const area = viewer.scrollArea();
  const onScroll = () => {
    if (pop.isConnected) done();
  };
  area?.addEventListener('scroll', onScroll, { passive: true });
}

/* Copy, paste and duplicate comments, shapes, stamps, drawings (#96) --- */

// Ctrl+C copies the selected ones to the clipboard (Ctrl+V pastes them on
// the page shown, in this document or another); Ctrl+D, or Duplicate in
// their menu, copies them a step off on their page. Each is one Undo step.
// (Ctrl+D is Document properties with nothing of the kind selected.)
const ANNOT_MIME = 'application/x-paperwing-annotations+json';
/** Pastes made of each copy, by where (the next lands a step further) */
const annotPastes = new Map<string, number>();

/** The tab whose viewer the keys act on now: its pages show, no field,
 *  menu or dialog has the keys, and it may be annotated */
function annotKeysTab(e: Event): Tab | null {
  if (
    isEditable(deepTarget(e)) ||
    isEditable(deepFocus(document.activeElement))
  )
    return null;
  if (document.querySelector('.popover, .dlg-backdrop, dialog[open]'))
    return null;
  const tab = activeDoc();
  if (!tab || tab.fullTool || !viewer.isShowing(tab.id)) return null;
  const area = document.querySelector(
    `.tool-doc-area[data-owner="${CSS.escape(tab.id)}"]`
  );
  if (area && !area.classList.contains('og-area-off')) return null;
  return viewer.canAnnotate(tab.id) ? tab : null;
}

async function pasteAnnots(tab: Tab, clip: AnnotClip, page?: number) {
  const at = page ?? (viewer.pageInfo(tab.id)?.current ?? 1) - 1;
  const where = `${clip.key}|${tab.id}|${at}`;
  const n =
    annotPastes.get(where) ?? (clip.tab === tab.id && clip.page === at ? 1 : 0);
  annotPastes.set(where, n + 1);
  const placed = await viewer.pasteAnnots(tab.id, clip, n * PASTE_STEP, at);
  if (!placed) toast("Couldn't paste.");
}

/** The selected annotations, copied; says so if some of them can't be
 *  (markups of text, links…) */
async function copySelectedAnnots(tab: Tab): Promise<AnnotClip | null> {
  const all = viewer.selectedCount(tab.id);
  const clip = await viewer.copyAnnots(tab.id);
  if (clip && clip.items.length < all)
    toast("Some of the selection can't be copied.");
  return clip;
}

async function duplicateAnnots(tab: Tab) {
  const clip = await copySelectedAnnots(tab);
  if (clip) await pasteAnnots(tab, clip, clip.page);
  else toast("This can't be duplicated.");
}
viewer.onDuplicate = (tabId) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (tab) void duplicateAnnots(tab);
};

window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || e.repeat || e.defaultPrevented) return;
    const copy = matchesCombo(e, 'Ctrl+C', isMac);
    if (!copy && !matchesCombo(e, 'Ctrl+D', isMac)) return;
    const tab = annotKeysTab(e);
    if (!tab || !viewer.canCopyAnnots(tab.id)) return;
    if (copy && viewer.textSelection(tab.id)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!copy) return void duplicateAnnots(tab);
    void copySelectedAnnots(tab).then((clip) => {
      if (!clip) return toast("This can't be copied.");
      // (the system clipboard: other windows' pastes, the Edit text
      // tool's frame, see it too)
      const json = JSON.stringify(clip);
      const notes = clip.items
        .map((it) => it.a.contents)
        .filter((t) => typeof t === 'string' && t.trim())
        .join('\n');
      const put = (ev: ClipboardEvent) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        ev.clipboardData?.setData(ANNOT_MIME, json);
        if (notes) ev.clipboardData?.setData('text/plain', notes);
      };
      document.addEventListener('copy', put, { capture: true, once: true });
      const ok = document.execCommand('copy');
      document.removeEventListener('copy', put, { capture: true });
      toast(ok ? 'Copied' : "Couldn't copy.");
    });
  },
  true
);

window.addEventListener(
  'paste',
  (e) => {
    if (e.defaultPrevented) return;
    const json = e.clipboardData?.getData(ANNOT_MIME);
    if (!json) return;
    const tab = annotKeysTab(e);
    if (!tab) return;
    let clip: AnnotClip;
    try {
      clip = JSON.parse(json);
      if (!Array.isArray(clip?.items)) return;
    } catch {
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    void pasteAnnots(tab, clip);
  },
  true
);

// Ctrl+C with a highlight (underline, strikethrough, squiggly) selected and
// no text selected copies the text it marks (#38); a text selection is the
// viewer's to copy. (Capture: the viewer takes Ctrl+C for itself, copying
// nothing for a highlight)
window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing || e.repeat) return;
    if (!matchesCombo(e, 'Ctrl+C', isMac) || isEditable(deepTarget(e))) return;
    const tab = activeDoc();
    if (!tab || !viewer.canCopyMarkupText(tab.id)) return;
    e.preventDefault();
    e.stopPropagation();
    void viewer.copyMarkupText(tab.id);
  },
  true
);

// Delete or Backspace takes away the markup selected (comment, drawing,
// measurement…), one Undo step, as the More menu's Delete selected (whose
// Del it shows): it did nothing. Not while typing in a field, a form field
// or a text box, nor with a menu or dialog open.
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (
    isEditable(deepTarget(e)) ||
    isEditable(deepFocus(document.activeElement))
  )
    return;
  if (document.querySelector('.popover, .dlg-backdrop, dialog[open]')) return;
  const tab = activeDoc();
  if (!tab || tab.fullTool || !viewer.isShowing(tab.id)) return;
  if (!viewer.hasSelection(tab.id) || !viewer.canAnnotate(tab.id)) return;
  e.preventDefault();
  viewer.command(tab.id, 'annotation:delete-selected');
});

viewer.passwordPrompt = (tabId, wrong) =>
  passwordDialog(
    tabs.find((t) => t.id === tabId)?.name ?? 'This document',
    wrong
  );

type UnsavedChoice = 'save' | 'discard' | 'cancel';

function confirmUnsaved(docs: Tab[]): Promise<UnsavedChoice> {
  const many = docs.length > 1;
  return askDialog<UnsavedChoice>(
    many ? 'Save changes?' : `Save changes to “${docs[0].name}”?`,
    many
      ? `${docs.length} documents have unsaved changes. Your changes will be lost if you don't save them.`
      : "Your changes will be lost if you don't save them.",
    [
      { label: "Don't save", value: 'discard', kind: 'quiet' },
      { label: 'Cancel', value: 'cancel', kind: 'secondary' },
      { label: many ? 'Save all' : 'Save', value: 'save', kind: 'primary' },
    ],
    'cancel'
  );
}

/** Saving a document to close it: when its file can't be written (another
 *  app is using it, it's read-only…), the changes can go into a copy, or be
 *  left. false: it stays open */
async function saveToClose(tab: Tab): Promise<boolean> {
  if (await saveDoc(tab, false, true)) return true;
  const why = tab.saveFailed;
  if (!why || why === 'failed') return false;
  const reason = SAVE_FAILURES[why];
  const choice = await askDialog<'copy' | 'discard' | 'cancel'>(
    `Couldn't save “${tab.name}”`,
    `${reason[0].toUpperCase()}${reason.slice(1)}. Save your changes as a copy, or close without saving.`,
    [
      { label: "Don't save", value: 'discard', kind: 'quiet' },
      { label: 'Cancel', value: 'cancel', kind: 'secondary' },
      { label: 'Save a copy…', value: 'copy', kind: 'primary' },
    ],
    'cancel'
  );
  if (choice === 'discard') return true;
  return choice === 'copy' && (await saveDoc(tab, true));
}

/** Ask about unsaved documents (saving them if wanted); false = cancelled */
/** Unsaved work in `list` (all tabs by default): ask once, and save if asked */
async function settleUnsaved(list: Tab[] = tabs): Promise<boolean> {
  for (const t of list) {
    if (!t.panelTool || !('custom' in t.panelTool)) continue;
    activate(t.id);
    if (!(await mayCloseCustomTool(t))) return false;
  }
  await settleForms(list);
  for (const t of list.filter((t) => t.fullTool?.dirty))
    if (!(await mayDiscardTool(t))) return false;
  const dirty = list.filter(isDirty);
  if (!dirty.length) return true;
  const choice = await confirmUnsaved(dirty);
  if (choice === 'cancel') return false;
  if (choice === 'save') {
    for (const d of dirty) {
      activate(d.id);
      if (!(await saveToClose(d))) return false;
    }
  }
  return true;
}

async function closeAllTabs(): Promise<boolean> {
  return closeTabs([...tabs]);
}

/** Close several tabs, asking once about unsaved work among them */
async function closeTabs(list: Tab[]): Promise<boolean> {
  if (!(await settleUnsaved(list))) return false;
  list.forEach((t) => tabs.includes(t) && closeTab(t.id));
  return true;
}

/* The viewer's edits by name ("Add highlight"), from its annotation events
   just before each history change */
const ANNOT_NAMES: Record<number, string> = {
  1: 'note',
  2: 'link',
  3: 'text box',
  4: 'line',
  5: 'rectangle',
  6: 'oval',
  7: 'polygon',
  8: 'polyline',
  9: 'highlight',
  10: 'underline',
  11: 'squiggly underline',
  12: 'strikethrough',
  13: 'stamp',
  14: 'insert text mark',
  15: 'drawing',
  17: 'attached file',
  28: 'redaction mark',
};
let lastAnnot: { name: string; at: number } | null = null;
let watchingAnnots = false;
function watchAnnotNames() {
  if (watchingAnnots) return;
  let cap: {
    onAnnotationEvent?(
      fn: (e: {
        type: string;
        documentId?: string;
        annotation?: { type?: number; intent?: string };
      }) => void
    ): unknown;
  };
  try {
    cap = viewer.cap('annotation') as unknown as typeof cap;
  } catch {
    return;
  }
  if (!cap?.onAnnotationEvent) return;
  watchingAnnots = true;
  cap.onAnnotationEvent((e) => {
    const verb =
      e.type === 'create'
        ? 'Add'
        : e.type === 'delete'
          ? 'Delete'
          : e.type === 'update'
            ? 'Change'
            : null;
    if (!verb) return;
    // (a measurement is made, then given its value at once: still "Add")
    if (
      verb === 'Change' &&
      lastAnnot?.name.startsWith('Add ') &&
      performance.now() - lastAnnot.at < 600
    )
      return;
    // A measurement: by its kind (it's made as a plain line, polyline or
    // polygon, while the viewer measures)
    const kind =
      KIND_OF_INTENT[e.annotation?.intent ?? ''] ??
      (e.type === 'create' && e.documentId
        ? measureBridge()?.mode.get(e.documentId)
        : null);
    const what = kind
      ? `${kind} measurement`
      : (ANNOT_NAMES[e.annotation?.type ?? -1] ?? 'comment');
    lastAnnot = { name: `${verb} ${what}`, at: performance.now() };
  });
}
{
  // (once the viewer has started)
  let tries = 0;
  const t = setInterval(() => {
    watchAnnotNames();
    if (watchingAnnots || ++tries > 120) clearInterval(t);
  }, 500);
}
function viewerStepName(): string {
  watchAnnotNames();
  const a = lastAnnot;
  lastAnnot = null;
  return a && performance.now() - a.at < 2000
    ? a.name
    : 'Edit comments and markup';
}

viewer.onChange((tabId, amended) => {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;
  // (applying redactions changes the viewer's history too: one step for it
  // all, see viewer.onRedactionApply. A change that went into the step
  // before is no step of its own: a measurement's value, just after it's
  // drawn)
  if (!viewerStepping && !tab.committing && !amended)
    pushStep(tab, { kind: 'viewer', name: viewerStepName() });
  renderUndo();
  noteChanged(tab);
  scheduleUndoCopy(tab);
});

/** The document isn't what was opened or saved any more */
function noteChanged(tab: Tab): void {
  if (!tabs.includes(tab)) return;
  const wasDirty = isDirty(tab);
  tab.version++;
  if (!wasDirty) renderTabs();
  scheduleRecoveryCopy(tab);
}

// Closing the app window with unsaved work
window.addEventListener('beforeunload', (e) => {
  if (!desktop && tabs.some(isDirty)) e.preventDefault();
});
/** Before quitting (closing the window, or restarting for an update): deal
 *  with unsaved documents, then save the session and where each document
 *  is. False if the user cancelled. The tabs stay open so the saved session
 *  can reopen them. */
async function prepareToQuit(): Promise<boolean> {
  if (!(await settleUnsaved())) return false;
  // No background copy may land after the cleanup below
  tabs.forEach(cancelRecoveryCopy);
  // (housekeeping: if any of it fails, the app still closes)
  try {
    persistSession();
    await Promise.all(tabs.map(flushView));
    // Saved documents dropped their recovery copies already; any left
    // belong to documents the user chose not to save
    await Promise.all(
      tabs
        .filter((t) => t.recoveryId)
        .map((t) => desktop!.recovery?.delete(t.recoveryId!))
    );
  } catch (err) {
    console.warn('Tidying up before closing failed', err);
  }
  return true;
}

let askingToClose = false;
desktop?.onCloseRequested?.(async () => {
  // (asked again while its question is up: that one stands)
  if (askingToClose && document.querySelector('.dlg-backdrop')) return;
  askingToClose = true;
  try {
    if (await prepareToQuit()) void desktop!.confirmClose();
    else void desktop!.cancelClose();
  } finally {
    askingToClose = false;
  }
});

/* Session restore ------------------------------------------------------ */

const SESSION_KEY = 'paperwing:session';
let restoring = false;
/** A file the OS asked us to open during the restore; it stays in front */
let launchPath: string | undefined;

function persistSession() {
  if (restoring) return;
  const docs = tabs.filter((t) => !!t.recentId).map((t) => t.recentId!);
  const active = activeDoc()?.recentId ?? null;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ docs, active }));
    keepSoon();
  } catch {
    /* storage unavailable */
  }
}

/** `hold`: the tab to show in front isn't loaded yet but returned */
async function restoreSession(hold = false): Promise<Tab | undefined> {
  if (!getPrefs().restoreSession) return undefined;
  let saved: { docs: string[]; active: string | null } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    saved = null;
  }
  if (!saved?.docs?.length) return undefined;
  // Tabs come back at once; only the one in front loads its document now,
  // the rest when they're first shown (see loadPending)
  restoring = true;
  const restored: Tab[] = [];
  try {
    const recent = await listRecent();
    for (const id of saved.docs) {
      const entry = recent.find((r) => r.id === id);
      // Files remembered only by browser handle need a click to re-grant access
      if (!entry || (!entry.path && !entry.data)) continue;
      // Already opened meanwhile (the file the OS launched us with)
      if (entry.path && tabs.some((t) => t.path === entry.path)) continue;
      const tab = createTab(entry.name, false);
      tab.pending = entry;
      tab.path = entry.path;
      tab.recentId = entry.id;
      tab.starred = entry.starred;
      restored.push(tab);
    }
  } finally {
    restoring = false;
  }
  // The file the OS asked for stays in front; otherwise the last active one
  const front = launchPath
    ? tabs.find((t) => t.path === launchPath)
    : (restored.find((t) => t.recentId === saved!.active) ?? restored.at(-1));
  launchPath = undefined;
  if (hold && front?.pending) {
    renderTabs(); // (the saved session stays as it is)
    return front;
  }
  if (front && (activeId === 'home' || front.id !== activeId))
    activate(front.id);
  else renderTabs();
  persistSession();
  return undefined;
}

/** A tab restored from the last session loads its document on first view */
async function loadPending(tab: Tab) {
  const entry = tab.pending;
  if (!entry) return;
  tab.pending = undefined;
  const got = await reopenRecent(entry).catch((): null => null);
  if (!tabs.includes(tab)) return;
  if (!got) {
    toast(`${entry.name} is no longer available`);
    closeTab(tab.id);
    return;
  }
  await openDocument(
    got.file,
    { handle: got.handle, path: got.path },
    entry.id,
    tab
  );
}

/* Read mode & full screen -------------------------------------------- */

function setReadMode(on: boolean, announce = on) {
  document.body.classList.toggle('is-reading', on);
  if (announce)
    toast(`Read mode — press Esc or ${shortcutLabel('readMode')} to exit`);
  if (on) return;
  presenting?.stop();
  presenting = null;
  if (document.fullscreenElement) void document.exitFullscreen();
}

async function toggleFullScreen() {
  if (document.fullscreenElement || presenting) {
    setReadMode(false);
    return;
  }
  const doc = activeDoc();
  if (!doc) return;
  setReadMode(true, false);
  const [{ Presentation }] = await Promise.all([
    import('./present'),
    document.documentElement.requestFullscreen().catch(() => {}),
  ]);
  if (!document.body.classList.contains('is-reading')) return;
  presenting = new Presentation(viewer, doc.id);
  toast(`Full screen — press Esc or ${shortcutLabel('fullScreen')} to exit`);
}
document.addEventListener('fullscreenchange', () => {
  if (
    !document.fullscreenElement &&
    document.body.classList.contains('is-reading')
  ) {
    setReadMode(false);
  }
});

/* Zoom to (Ctrl+Y) --------------------------------------------------- */

/** Zoom in or out: the tool view's own zoom while it shows, or the viewer's */
function zoomStep(tab: Tab, dir: 1 | -1) {
  const vz = toolViewZoom(tab);
  if (vz) vz.step(dir);
  else viewer.command(tab.id, dir > 0 ? 'zoom:in' : 'zoom:out');
}

/** Page display (View ▸ Page display): the layouts, and the
 *  cover page on its own in two-page view */
function showPageDisplayMenu(
  doc: Tab,
  anchor: HTMLElement = $('#right-rail .rr-display') ?? $('#menu-btn')
) {
  const now = viewer.pageDisplay(doc.id);
  const menu = showMenu(
    anchor,
    [
      ...LAYOUTS.map(
        (layout): MenuItem => ({
          label: LAYOUT_NAMES[layout],
          checked: now.layout === layout,
          onClick: () => viewer.setPageDisplay(doc.id, { layout }),
        })
      ),
      { divider: true },
      {
        label: 'Show cover page in two-page view',
        checked: now.cover,
        toggle: true,
        hint: twoUp(now.layout)
          ? undefined
          : 'Applies in two-page view and two-page scrolling.',
        onClick: () => viewer.setPageDisplay(doc.id, { cover: !now.cover }),
      },
      { divider: true },
      {
        label: 'Split view',
        checked: split.isOn(doc.id),
        toggle: true,
        hint: 'The document again below, to read one part while working on another.',
        onClick: () => split.toggle(doc.id),
      },
      {
        label: 'Rulers',
        checked: measurePrefs().rulers,
        toggle: true,
        hint: "Along the page, in the measuring scale's units.",
        onClick: () => setMeasurePrefs({ rulers: !measurePrefs().rulers }),
      },
    ],
    anchor.closest('#right-rail') ? 'left' : 'below'
  );
  helpContext('page-display', menu);
}

function showZoomMenu(
  doc: Tab,
  anchor: HTMLElement = $('#right-rail .rr-zoom') ?? $('#find-btn')
) {
  const vz = toolViewZoom(doc);
  const now = vz ? vz.level() : viewer.zoom(doc.id);
  const level = (label: string, zoom: number | string): MenuItem => ({
    label,
    // (the level it's at, ticked; a fit isn't a level it stays at)
    checked: typeof zoom === 'number' && !!now && Math.abs(now - zoom) < 0.005,
    onClick: () =>
      vz && typeof zoom === 'number'
        ? vz.set(zoom)
        : viewer.setZoom(doc.id, zoom),
  });
  // Or type any percentage
  const current = vz ? vz.level() : viewer.zoom(doc.id);
  const input = h('input', {
    type: 'text',
    inputmode: 'numeric',
    value: current ? String(Math.round(current * 100)) : '',
    'aria-label': 'Zoom percentage',
    spellcheck: 'false',
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const pct = parseFloat(input.value.replace('%', ''));
    if (!Number.isFinite(pct)) return;
    closePopover?.();
    if (vz) vz.set(pct / 100);
    else viewer.setZoom(doc.id, Math.min(6000, Math.max(20, pct)) / 100);
  });
  showMenu(
    anchor,
    vz
      ? vz.levels.map((z) =>
          level(z === 1 ? '100% (actual size)' : `${Math.round(z * 100)}%`, z)
        )
      : [
          level('Fit page', 'fit-page'),
          level('Fit width', 'fit-width'),
          { divider: true },
          level('50%', 0.5),
          level('75%', 0.75),
          level('100% (actual size)', 1),
          level('125%', 1.25),
          level('150%', 1.5),
          level('200%', 2),
          level('300%', 3),
          level('400%', 4),
        ],
    anchor.closest('#right-rail') ? 'left' : 'below',
    h(
      'label',
      { class: 'zoom-custom' },
      h('span', {}, 'Zoom'),
      input,
      h('span', {}, '%')
    )
  );
  input.focus();
  input.select();
}

/* Document properties (Ctrl+D) ----------------------------------------- */

function showProperties(doc: Tab) {
  const info = viewer.docInfo(doc.id);
  const inches = (pt: number) => (pt / 72).toFixed(2);
  const mm = (pt: number) => Math.round((pt / 72) * 25.4);
  const rows: [string, string][] = [
    ['File name', doc.name],
    [
      'Location',
      doc.path ?? (doc.handle ? 'On this computer' : 'Not saved yet'),
    ],
    ['Pages', info ? String(info.pages) : '—'],
    [
      'Page size',
      info && info.width
        ? `${inches(info.width)} × ${inches(info.height)} in (${mm(info.width)} × ${mm(info.height)} mm)`
        : '—',
    ],
    ['Unsaved changes', isDirty(doc) ? 'Yes' : 'No'],
  ];
  const editMeta = getTool('edit-metadata');
  const close = dialog(
    'Document properties',
    h(
      'div',
      { class: 'dlg-body' },
      h(
        'table',
        { class: 'props-table' },
        ...rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))
      ),
      editMeta &&
        h(
          'div',
          { class: 'dlg-actions' },
          h(
            'button',
            {
              type: 'button',
              class: 'pill-btn',
              onClick: () => {
                close();
                void openToolOnDoc(doc, editMeta);
              },
            },
            'Edit metadata…'
          )
        )
    )
  );
  helpContext('properties', topDialog());
}

/* Preferences (Ctrl+K) --------------------------------------------------- */

type PrefsTab = 'general' | 'documents' | 'signatures' | 'advanced';
/** The tab Preferences opens at: the one shown last */
let lastPrefsTab: PrefsTab = 'general';

/** Default PDF app: a button, and what to do next once it's pressed */
function defaultAppRow(): HTMLElement[] {
  const make = desktop?.makeDefaultApp;
  if (!make) return [];
  const linux = desktop?.platform === 'linux';
  const hint = h(
    'small',
    { role: 'status' },
    linux
      ? 'PDFs you double-click open in Paperwing.'
      : 'Opens Windows Settings, where you choose Paperwing for PDFs.'
  );
  const button = h(
    'button',
    {
      type: 'button',
      class: 'pill-btn',
      'aria-label': 'Make Paperwing the default PDF app',
    },
    'Make default'
  ) as HTMLButtonElement;
  button.addEventListener('click', () => {
    button.disabled = true;
    void make()
      .catch((): Awaited<ReturnType<typeof make>> => ({ ok: false }))
      .then((r) => {
        button.disabled = false;
        hint.textContent = !r.ok
          ? linux
            ? "That didn't work. Right-click a PDF, open its Properties and choose Paperwing under Open With."
            : "That didn't work. Right-click a PDF and choose Open with ▸ Choose another app."
          : r.next === 'windows-11'
            ? 'In Windows Settings, click the app next to .pdf and choose Paperwing.'
            : r.next === 'windows-10'
              ? 'In Windows Settings, click Set defaults by app ▸ Paperwing ▸ Manage, then choose Paperwing for .pdf.'
              : 'Done: PDFs now open in Paperwing.';
      });
  });
  return [
    h('div', { class: 'pref-group' }, 'PDF files'),
    h(
      'div',
      { class: 'pref-row pref-default-app' },
      h('span', {}, h('b', {}, 'Default PDF app'), hint),
      button
    ),
  ];
}

function showPreferences() {
  const prefs = getPrefs();
  const toggle = (
    label: string,
    hint: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    // (locked by an organization's policy)
    managed = false
  ) => {
    const input = h('input', { type: 'checkbox', checked });
    input.disabled = managed;
    input.addEventListener('change', () => onChange(input.checked));
    return h(
      'label',
      { class: managed ? 'pref-row is-managed' : 'pref-row' },
      input,
      h('span', {}, h('b', {}, label), h('small', {}, hint))
    );
  };
  const themeSelect = h(
    'select',
    { class: 'pref-select', 'aria-label': 'Appearance' },
    h('option', { value: 'system' }, 'Use system setting'),
    h('option', { value: 'light' }, 'Light'),
    h('option', { value: 'dark' }, 'Dark')
  );
  themeSelect.value = getThemePref();
  themeSelect.addEventListener('change', () =>
    setThemePref(themeSelect.value as ThemePref)
  );
  // Tabs, so no page of settings has to scroll: General (how Paperwing
  // looks, starts and is driven), Documents (how documents open),
  // Signatures (requests for them) and Advanced (the engines). The tabs are
  // the segmented switch the Print and Scan dialogs use. Every tab is drawn
  // and the others hidden, so each keeps its state as the tabs change.
  const panes: {
    id: PrefsTab;
    label: string;
    body: (Node | false)[];
  }[] = [
    {
      id: 'general',
      label: 'General',
      body: [
        h('div', { class: 'pref-group' }, 'Appearance'),
        h(
          'label',
          { class: 'pref-row' },
          h('span', {}, h('b', {}, 'Theme')),
          themeSelect
        ),
        h('div', { class: 'pref-group' }, 'Keyboard'),
        toggle(
          'Single-key accelerators',
          'Press H, V, S, U, D, X… to pick tools.',
          prefs.singleKey,
          (v) => setPrefs({ singleKey: v })
        ),
        ...defaultAppRow(),
        h('div', { class: 'pref-group' }, 'Startup'),
        toggle(
          'Reopen documents from last session',
          'Restores your open tabs when Paperwing starts.',
          prefs.restoreSession,
          (v) => setPrefs({ restoreSession: v })
        ),
        toggle(
          'Reopen documents where I left off',
          'Each document opens at the page and zoom it was last viewed at.',
          prefs.restoreView,
          (v) => setPrefs({ restoreView: v })
        ),
        toggle(
          'Check for updates',
          updatesManaged
            ? MANAGED
            : 'Looks for new versions on GitHub when Paperwing starts and every two hours, and for replies to problems you reported. Nothing else is sent.',
          prefs.checkUpdates && !updatesManaged,
          (v) => setPrefs({ checkUpdates: v }),
          updatesManaged
        ),
      ],
    },
    {
      id: 'documents',
      label: 'Documents',
      body: [
        h('div', { class: 'pref-group' }, 'Opening documents'),
        (() => {
          const sel = h(
            'select',
            { class: 'pref-select', 'aria-label': 'Default zoom' },
            h('option', { value: 'automatic' }, 'Automatic'),
            h('option', { value: 'fit-width' }, 'Fit width'),
            h('option', { value: 'fit-page' }, 'Fit page'),
            h('option', { value: '100' }, '100%')
          );
          sel.value = getPrefs().defaultZoom;
          sel.addEventListener('change', () =>
            setPrefs({ defaultZoom: sel.value as Prefs['defaultZoom'] })
          );
          return h(
            'label',
            { class: 'pref-row' },
            h(
              'span',
              {},
              h('b', {}, 'Default zoom'),
              h('small', {}, 'How new documents open.')
            ),
            sel
          );
        })(),
        (() => {
          const sel = h(
            'select',
            { class: 'pref-select', 'aria-label': 'Page layout' },
            h('option', { value: 'automatic' }, 'Automatic'),
            ...LAYOUTS.map((l) => h('option', { value: l }, LAYOUT_NAMES[l]))
          );
          sel.value = getPrefs().pageLayout;
          sel.addEventListener('change', () =>
            setPrefs({ pageLayout: sel.value as Prefs['pageLayout'] })
          );
          return h(
            'label',
            { class: 'pref-row' },
            h(
              'span',
              {},
              h('b', {}, 'Page layout'),
              h(
                'small',
                {},
                'How new documents show their pages. Automatic: as the document asks, or scrolling.'
              )
            ),
            sel
          );
        })(),
        toggle(
          'Show the Tools panel when a document opens',
          'Closing the panel on a document turns this off; opening it turns it back on.',
          prefs.toolsPanel,
          (v) => setPrefs({ toolsPanel: v })
        ),
        h('div', { class: 'pref-group' }, 'Forms'),
        toggle(
          'Run form scripts',
          "Totals, formatting, checks and messages a form's author added. They run sandboxed: they can't reach your files or the internet.",
          prefs.runScripts,
          (v) => {
            setPrefs({ runScripts: v });
            for (const t of tabs) void restartScripts(t);
          }
        ),
      ],
    },
    {
      id: 'signatures',
      label: 'Signatures',
      body: requestSettings({
        toast: (m) => toast(m),
        ask: (title, message, choices, cancel) =>
          askDialog(title, message, choices, cancel),
      }),
    },
    {
      id: 'advanced',
      label: 'Advanced',
      body: [
        // Where PyMuPDF, Ghostscript and CoherentPDF load from (BentoPDF's
        // settings page, drawn by Paperwing)
        engineSettingsSection({
          toast: (m, a) => toast(m, a),
          ask: (title, message, choices, cancel) =>
            askDialog(title, message, choices, cancel),
        }),
      ],
    },
  ];
  const tabBtns: HTMLElement[] = [];
  const panels: HTMLElement[] = [];
  const show = (id: PrefsTab, focus = false): void => {
    lastPrefsTab = id;
    panes.forEach((p, k) => {
      const on = p.id === id;
      tabBtns[k].classList.toggle('is-on', on);
      tabBtns[k].setAttribute('aria-selected', String(on));
      tabBtns[k].tabIndex = on ? 0 : -1;
      // (kept in the layout, unseen and out of reach: see .prefs-pane)
      panels[k].classList.toggle('is-off', !on);
      panels[k].inert = !on;
      if (on && focus) tabBtns[k].focus();
    });
  };
  for (const p of panes) {
    tabBtns.push(
      h(
        'button',
        {
          type: 'button',
          class: 'pd-seg-btn',
          role: 'tab',
          id: `prefs-tab-${p.id}`,
          'aria-controls': `prefs-pane-${p.id}`,
          onClick: () => show(p.id),
        },
        p.label
      )
    );
    panels.push(
      h(
        'div',
        {
          class: 'prefs-pane',
          role: 'tabpanel',
          id: `prefs-pane-${p.id}`,
          'aria-labelledby': `prefs-tab-${p.id}`,
        },
        ...p.body
      )
    );
  }
  const tabList = h(
    'div',
    {
      class: 'pd-seg prefs-tabs',
      role: 'tablist',
      'aria-label': 'Preferences',
    },
    ...tabBtns
  );
  // Arrow keys move between the tabs
  tabList.addEventListener('keydown', (e) => {
    const k = panes.findIndex((p) => p.id === lastPrefsTab);
    const step =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? -1
          : 0;
    let to = step ? (k + step + panes.length) % panes.length : -1;
    if (e.key === 'Home') to = 0;
    if (e.key === 'End') to = panes.length - 1;
    if (to < 0) return;
    e.preventDefault();
    show(panes[to].id, true);
  });
  show(lastPrefsTab);
  dialog(
    'Preferences',
    h(
      'div',
      { class: 'dlg-body prefs' },
      tabList,
      h('div', { class: 'prefs-panes' }, ...panels)
    ),
    'dlg-prefs'
  );
  helpContext('prefs', topDialog());
}

/* Command palette (Shift+Ctrl+P) ----------------------------------------- */

interface PaletteItem {
  label: string;
  hint?: string;
  icon: Node;
  run: () => void;
  /** Other words it's found by */
  keywords?: string;
}

function paletteCommands(): PaletteItem[] {
  const doc = activeDoc();
  const items: PaletteItem[] = [];
  for (const s of SHORTCUTS) {
    if (s.singleKey) continue;
    if (
      !doc &&
      ![
        'open',
        'create',
        'prefs',
        'reopen',
        'closeAll',
        'nextTab',
        'prevTab',
        'help',
      ].includes(s.id)
    ) {
      continue;
    }
    items.push({
      label: s.label,
      hint: formatCombo(keysFor(s, isMac)[0], isMac),
      icon: icon('chevronRight', 16),
      run: () => runShortcut(s.id),
    });
  }
  items.push(
    {
      label: 'Appearance: Light',
      icon: icon('theme', 16),
      run: () => setThemePref('light'),
    },
    {
      label: 'Appearance: Dark',
      icon: icon('theme', 16),
      run: () => setThemePref('dark'),
    },
    {
      label: 'Appearance: Use system setting',
      icon: icon('theme', 16),
      run: () => setThemePref('system'),
    },
    // Page display (as View ▸ Page display)
    ...(doc
      ? [
          ...LAYOUTS.map((layout) => ({
            label: `Page display: ${LAYOUT_NAMES[layout]}`,
            icon: icon('pageDisplay', 16),
            run: (): void => viewer.setPageDisplay(doc.id, { layout }),
          })),
          {
            label: viewer.pageDisplay(doc.id).cover
              ? 'Page display: Hide cover page in two-page view'
              : 'Page display: Show cover page in two-page view',
            icon: icon('pageDisplay', 16),
            run: (): void =>
              viewer.setPageDisplay(doc.id, {
                cover: !viewer.pageDisplay(doc.id).cover,
              }),
          },
          {
            label: split.isOn(doc.id) ? 'Close split view' : 'Split view',
            icon: icon('pageDisplay', 16),
            run: (): void => split.toggle(doc.id),
          },
          {
            label: measurePrefs().rulers ? 'Hide rulers' : 'Show rulers',
            icon: icon('ruler', 16),
            run: (): void =>
              void setMeasurePrefs({ rulers: !measurePrefs().rulers }),
            keywords: 'ruler guides scale measure view',
          },
          // Measure (as the floating toolbar's Measure button)
          ...(['distance', 'perimeter', 'area'] as const).map((kind) => ({
            label: `Measure ${kind}`,
            icon: icon(
              kind === 'distance'
                ? 'distance'
                : kind === 'area'
                  ? 'area'
                  : 'polyline',
              16
            ),
            run: (): void => startMeasuring(doc, kind),
            keywords: 'ruler length scale dimension measurement',
          })),
          {
            label: 'Measure settings',
            icon: icon('ruler', 16),
            run: (): void => openMeasurePanel(doc),
            keywords: 'scale calibrate snap units precision measurement',
          },
          {
            label: 'Export measurements to CSV',
            icon: icon('download', 16),
            run: (): void => exportMeasurementsOf(doc),
            keywords: 'excel spreadsheet measure measurement',
          },
          {
            label: 'Find a location on the map',
            icon: icon('crosshair', 16),
            run: (): void => askLocation(doc),
            keywords: 'latitude longitude coordinates geo map gps place',
          },
        ]
      : []),
    ...(desktop?.scan
      ? [
          {
            label: 'Create PDF from scanner',
            icon: icon('scan', 16),
            run: (): void => void scanToPdf(),
          },
          ...(activeDoc()
            ? [
                {
                  label: 'Insert pages from scanner',
                  icon: icon('scan', 16),
                  run: (): void => {
                    const doc = activeDoc();
                    if (doc)
                      void scanToPdf({
                        insert: {
                          tab: doc,
                          page: Math.max(0, doc.page.current - 1),
                        },
                      });
                  },
                },
              ]
            : []),
          // (Scan & OCR and Enhance scanned pages are tools, listed with them)
        ]
      : []),
    ...(reportsOff
      ? []
      : [
          {
            label: 'Report a problem',
            icon: icon('bug', 16),
            run: () => openReport(),
            keywords: 'bug issue feedback crash broken error support contact',
          },
          {
            label: 'Suggest a feature',
            icon: icon('idea', 16),
            run: () => openReport({ category: 'feature' }),
            keywords: 'idea request feedback wish enhancement',
          },
        ]),
    ...(desktop?.report && !reportsOff
      ? [
          {
            label: 'My reports',
            icon: icon('report', 16),
            run: (): void => void showMyReports(),
            keywords: 'bug feedback issues sent status',
          },
        ]
      : []),
    {
      label: 'Paperwing manual',
      icon: icon('manual', 16),
      run: () => openManual(),
      keywords: 'help guide documentation how instructions',
    },
    {
      label: 'Manual as a PDF',
      icon: icon('manual', 16),
      run: openManualPdf,
      keywords: 'help guide documentation download print',
    },
    { label: 'Keyboard shortcuts', icon: icon('help', 16), run: showShortcuts },
    {
      label: "What's new in Paperwing",
      icon: icon('help', 16),
      run: () => void showWhatsNew(),
    },
    ...(knownUpdate()
      ? [
          {
            label: knownUpdate()!.auto
              ? `Update to Paperwing ${knownUpdate()!.version}`
              : `Download Paperwing ${knownUpdate()!.version}`,
            icon: icon('download', 16),
            run: () => getUpdate(knownUpdate()!),
          },
        ]
      : []),
    {
      label: 'Check for updates',
      icon: icon('download', 16),
      run: () => void checkForUpdates(toast, true),
    }
  );
  return items;
}

function openPalette(anchor?: HTMLElement) {
  const doc = activeDoc();
  const input = h('input', {
    type: 'search',
    class: 'find-input',
    placeholder: doc
      ? 'Find text, tools or commands'
      : 'Find tools or commands',
  });
  const results = h('div', { class: 'find-results' });
  // The manual's pages are found too (its index loads as the search opens)
  let manual: ManualEntry[] = [];
  void preloadManualSearch().then((loaded) => {
    manual = loaded;
    if (input.value.trim() && input.isConnected) render();
  });
  const row = (label: string, iconNode: Node, run: () => void, hint?: string) =>
    h(
      'button',
      {
        type: 'button',
        class: 'menu-item',
        onClick: () => {
          closePopover?.();
          run();
        },
      },
      h('span', { class: 'mi-icon' }, iconNode),
      h('span', { class: 'mi-label' }, label),
      hint && h('span', { class: 'mi-key' }, hint)
    );
  const render = () => {
    const q = input.value.trim().toLowerCase();
    const out: HTMLElement[] = [];
    if (doc && q) {
      out.push(
        row(
          `Find “${input.value.trim()}” in document`,
          icon('search', 16),
          () => viewer.findText(doc.id, input.value.trim())
        )
      );
    }
    const tools = searchTools(q).slice(0, q ? 8 : 5);
    if (tools.length) {
      out.push(h('div', { class: 'find-head' }, 'Tools'));
      tools.forEach((t) =>
        out.push(
          row(
            t.name,
            toolIcon(t.icon, t.color, 18),
            (): void => void runTool(t)
          )
        )
      );
    }
    const cmds = paletteCommands().filter(
      (c) =>
        !q ||
        c.label.toLowerCase().includes(q) ||
        !!c.keywords?.split(' ').some((w) => w.startsWith(q))
    );
    if (cmds.length) {
      out.push(h('div', { class: 'find-head' }, 'Commands'));
      cmds
        .slice(0, q ? 8 : 6)
        .forEach((c) => out.push(row(c.label, c.icon, c.run, c.hint)));
    }
    // (a tool's own page isn't listed under its row again: the same name
    // twice reads as a duplicate, and the tool's panel links its page)
    const listed = new Set([
      ...tools.slice(0, q ? 8 : 5).map((t) => t.name),
      ...cmds.slice(0, q ? 8 : 6).map((c) => c.label),
    ]);
    const pages =
      q.length > 1
        ? searchManual(q, manual, 12)
            .filter((p) => !listed.has(p.t))
            .slice(0, 4)
        : [];
    if (pages.length) {
      out.push(h('div', { class: 'find-head' }, 'Manual'));
      pages.forEach((p) =>
        out.push(
          row(
            p.t,
            icon('manual', 16),
            () => openManual(p.id),
            p.id.includes('#') ? p.c : undefined
          )
        )
      );
    }
    if (!out.length) out.push(h('div', { class: 'find-empty' }, 'No matches'));
    results.replaceChildren(...out);
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    const items = [
      ...results.querySelectorAll<HTMLButtonElement>('.menu-item'),
    ];
    if (e.key === 'Enter') {
      // (or the Enter goes on to Find text or tools, focused again as the
      // popover closes, which opens it again)
      e.preventDefault();
      items[0]?.click();
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[0]?.focus();
    }
  });
  results.addEventListener('keydown', (e) => {
    const items = [
      ...results.querySelectorAll<HTMLButtonElement>('.menu-item'),
    ];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[Math.min(i + 1, items.length - 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (i <= 0) input.focus();
      else items[i - 1].focus();
    }
  });
  render();
  const target = anchor ?? (doc ? $('#find-btn') : $('#tabs'));
  helpContext(
    'palette',
    showPopover(target, h('div', { class: 'find-pop' }, input, results))
  );
  input.focus();
}

/* ------------------------------------------------------------------ */
/* Keyboard shortcuts (see keymap.ts)                                  */
/* ------------------------------------------------------------------ */

// Shift+D and Shift+U step through these (quick toolbar tool ids)
const SHAPES = ['rectangle', 'oval', 'line', 'arrow', 'polygon'];
const MARKUPS = ['underline', 'strikeout', 'squiggly'];
let shapeIdx = -1;
let markupIdx = -1;

function goPage(doc: Tab, which: 'first' | 'last') {
  const info = viewer.pageInfo(doc.id);
  if (info) viewer.goToPage(doc.id, which === 'first' ? 1 : info.total);
}

function switchTab(dir: 1 | -1) {
  const ids = ['home', ...tabs.map((t) => t.id)];
  const i = ids.indexOf(activeId);
  activate(ids[(i + dir + ids.length) % ids.length]);
}

/** Returns false if the action doesn't apply right now (key passes through) */
function runShortcut(id: string): boolean {
  const doc = activeDoc();
  const needDoc = (fn: (d: Tab) => void) => {
    if (!doc) return false;
    fn(doc);
    return true;
  };
  // Actions on the document viewer. A full-page tool (Organize pages, Edit
  // a PDF…) covers the viewer and has its own controls: acting on the
  // hidden viewer then would only change things out of sight.
  const onViewer = (fn: (d: Tab) => void) =>
    !!doc && !doc.fullTool && needDoc(fn);
  const cmd = (command: string) =>
    onViewer((d) => viewer.command(d.id, command));
  // A tool view with its own zoom (Organize's page grid) takes the zoom keys
  const viewZoom = (fn: (z: ViewZoom) => void) => {
    const z = doc && toolViewZoom(doc);
    if (!z) return false;
    fn(z);
    return true;
  };
  // …and the page keys
  const viewPages = (fn: (p: ViewPages) => void) => {
    const p = doc && toolViewPages(doc);
    if (!p) return false;
    fn(p);
    return true;
  };
  const annot = (button: string, command: string) =>
    onViewer((d) => runAnnotCommand(d, button, command));
  // A tool from the quick toolbar (which then shows it on its button)
  const quick = (group: string, toolId: string) =>
    onViewer((d) => useQuickTool(d, group, toolId));
  const tool = (toolId: string, name?: string) =>
    needDoc((d) => {
      const t = getTool(toolId);
      if (t) void openToolOnDoc(d, name ? { ...t, name } : t);
    });

  switch (id) {
    case 'open':
      void openFromDialog();
      return true;
    case 'create':
      showMenu(createAnchor(), createMenuItems());
      return true;
    case 'save':
      return needDoc((d) => void saveDoc(d));
    case 'saveAs':
      return needDoc((d) => void saveDoc(d, true));
    case 'print':
      return needDoc(() => void printActiveDoc());
    case 'close':
      if (activeId === 'home') return false;
      void requestCloseTab(activeId);
      return true;
    case 'closeAll':
      void closeAllTabs();
      return true;
    case 'reopen':
      void reopenClosedTab();
      return true;
    case 'properties':
      return needDoc(showProperties);
    case 'prefs':
      showPreferences();
      return true;
    case 'quit':
      if (desktop) void desktop.requestQuit();
      else window.close();
      return true;
    case 'undo':
      return onViewer((d) => void stepEdit(d, 'undo'));
    case 'redo':
      return onViewer((d) => void stepEdit(d, 'redo'));
    case 'find':
    case 'findAdvanced':
      return cmd('panel:toggle-search');
    case 'findNext':
      return onViewer((d) => viewer.searchStep(d.id, 1));
    case 'findPrev':
      return onViewer((d) => viewer.searchStep(d.id, -1));
    case 'palette':
      openPalette();
      return true;
    case 'nextPage':
      return viewPages((p) => p.step(1)) || cmd('scroll:next-page');
    case 'prevPage':
      return viewPages((p) => p.step(-1)) || cmd('scroll:previous-page');
    case 'firstPage':
      return viewPages((p) => p.goTo(1)) || onViewer((d) => goPage(d, 'first'));
    case 'lastPage':
      return (
        viewPages((p) => p.goTo(doc?.page.total || 1)) ||
        onViewer((d) => goPage(d, 'last'))
      );
    case 'goToPage':
      return (doc && toolViewPages(doc) ? needDoc : onViewer)(() => {
        const input = $<HTMLInputElement>('#right-rail .rr-page');
        input?.focus();
        input?.select();
      });
    case 'nextTab':
      switchTab(1);
      return true;
    case 'prevTab':
      switchTab(-1);
      return true;
    case 'zoomIn':
      return viewZoom((z) => z.step(1)) || cmd('zoom:in');
    case 'zoomOut':
      return viewZoom((z) => z.step(-1)) || cmd('zoom:out');
    case 'zoomTo':
      return (
        viewZoom(() => doc && showZoomMenu(doc)) ||
        onViewer((d) => showZoomMenu(d))
      );
    case 'actualSize':
      return viewZoom((z) => z.set(1)) || cmd('zoom:100');
    case 'fitPage':
      return cmd('zoom:fit-page');
    case 'fitWidth':
    case 'fitVisible':
      return cmd('zoom:fit-width');
    case 'rotateCw':
      return cmd('rotate:clockwise');
    case 'rotateCcw':
      return cmd('rotate:counter-clockwise');
    case 'fullScreen':
      return needDoc(() => void toggleFullScreen());
    case 'readPage':
      return onViewer((d) => readAloudFrom(d.id, 'page'));
    case 'readToEnd':
      return onViewer((d) => readAloudFrom(d.id, 'end'));
    case 'readPause':
      if (!readAloud.active) return false;
      readAloud.togglePause();
      return true;
    case 'readStop':
      if (!readAloud.active) return false;
      readAloud.stop();
      return true;
    case 'readMode':
      return needDoc(() =>
        setReadMode(!document.body.classList.contains('is-reading'))
      );
    case 'navPane':
      return onViewer((d) =>
        viewer.toggleSidebar(d.id, 'sidebar-panel', 'thumbnails')
      );
    case 'toolsPane':
      return needDoc((d) => {
        d.panelOpen = !d.panelOpen;
        rememberToolsPanel(d);
        renderDocChrome(d);
      });
    case 'toolHand':
      return quick('select', 'hand');
    case 'toolSelect':
      return quick('select', 'select');
    case 'toolZoom':
      return quick('select', 'marquee');
    case 'toolNote':
      return quick('comment', 'note');
    case 'toolHighlight':
      return quick('highlight', 'highlight');
    case 'toolMarkup':
      markupIdx = (markupIdx + 1) % MARKUPS.length;
      return quick('highlight', MARKUPS[markupIdx]);
    case 'toolText':
      return quick('text', 'text');
    case 'toolDraw':
      return quick('ink', 'ink');
    case 'toolShapes':
      shapeIdx = (shapeIdx + 1) % SHAPES.length;
      return quick('ink', SHAPES[shapeIdx]);
    case 'toolStamp':
      return quick('comment', 'stamp');
    case 'toolLink':
      return annot('more', 'annotation:add-link');
    case 'toolRedact':
      return onViewer((d) => runViewerAction(d, getTool('redact')!));
    case 'toolEditText':
      return tool('edit-pdf-text', 'Edit text & images');
    case 'toolCrop':
      return tool('crop-pdf');
    case 'help':
      openContextHelp();
      return true;
  }
  return false;
}

/**
 * F1: the manual's page for what's in front of you. The open dialog or
 * menu, if it has a page; else the tool in the panel (or covering the
 * page), read mode, the open side panel, read aloud, the document, Home.
 */
function openContextHelp(): void {
  const marked = markedHelpContext();
  if (marked)
    return void openHelpFor(
      marked.startsWith('tool:')
        ? { tool: marked.slice(5) }
        : { context: marked }
    );
  const doc = activeDoc();
  if (!doc) return void openHelpFor({ context: helpContext('home') });
  if (document.body.classList.contains('is-reading'))
    return void openHelpFor({ context: helpContext('read-mode') });
  if (doc.fullTool) return void openHelpFor({ tool: doc.fullTool.tool.id });
  if (doc.panelTool && doc.panelOpen)
    return void openHelpFor({ tool: doc.panelTool.tool.id });
  const panel = doc.blank ? null : viewer.activePanel(doc.id);
  if (panel?.id === 'search-panel')
    return void openHelpFor({ context: helpContext('find') });
  if (panel?.id === 'comment-panel')
    return void openHelpFor({ context: helpContext('comments') });
  if (panel?.id === 'sidebar-panel' && panel.tab === 'thumbnails')
    return void openHelpFor({ context: helpContext('thumbnails') });
  if (readAloud.active && readAloud.tabId === doc.id)
    return void openHelpFor({ context: helpContext('read-aloud') });
  void openHelpFor({ context: helpContext('document') });
}

/** The element that really has focus, looking inside shadow roots */
function deepTarget(e: Event): HTMLElement | null {
  return (e.composedPath()[0] as HTMLElement) ?? null;
}

const isEditable = (el: HTMLElement | null) =>
  !!el &&
  (el.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ||
    // (an option in a dropdown's open list: typing picks an option)
    !!el.closest?.('select, [contenteditable="true"]'));

/** The element with focus, inside shadow roots too (the viewer's form
 *  fields) */
function deepFocus(el: Element | null): HTMLElement | null {
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el as HTMLElement | null;
}

/** A dropdown, list, checkbox or radio button (a PDF form's too): it has no
 *  undo of its own, as a text box has for typing, so Undo and Redo there
 *  are the document's */
const noOwnUndo = (el: HTMLElement | null) =>
  !!el &&
  (!!el.closest?.('select') ||
    (el.tagName === 'INPUT' &&
      /^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(
        (el as HTMLInputElement).type
      )));

/** Shared by the shell and by keys forwarded from tool frames */
function handleKey(
  e: KeyInput,
  editing: boolean,
  fromFrame = false,
  /** Focus is in a tool's own view over the pages (the organize grid):
   *  its keys are its own, but Undo, Redo, Save, Print and Find stay the
   *  app's */
  inToolView = false
): boolean {
  // An input method (Japanese, Chinese, Korean...) is still composing
  if (e.key === 'Process' || e.key === 'Unidentified') return false;
  const hasMod = e.ctrlKey || e.metaKey || e.altKey;
  // F1 is help wherever you are, typing in a field too
  if (e.key === 'F1' && !hasMod && !e.shiftKey) return runShortcut('help');
  // Leave typing alone: plain keys and text-editing combos in fields
  if (editing && (!hasMod || /^[zyxcva]$/i.test(e.key))) return false;
  // Arrow/Home/End navigate menus while one is open
  if (!hasMod && closePopover && /^(Arrow|Home|End)/.test(e.key)) return false;
  const shortcut = findShortcut(e, isMac, getPrefs().singleKey);
  if (!shortcut) return false;
  // Inside a tool, undo/find/tool keys belong to the tool, not the document
  if (
    fromFrame &&
    (shortcut.singleKey ||
      /^(undo|redo|find|findAdvanced|findNext|findPrev|nextPage|prevPage|firstPage|lastPage)$/.test(
        shortcut.id
      ))
  ) {
    return false;
  }
  if (
    inToolView &&
    (shortcut.singleKey ||
      /^(nextPage|prevPage|firstPage|lastPage)$/.test(shortcut.id))
  )
    return false;
  return runShortcut(shortcut.id);
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing) return;
    // F1: the manual's page for what's open, a dialog included
    if (e.key === 'F1' && !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      openContextHelp();
      return;
    }
    if (e.key === 'Escape') {
      if (document.body.classList.contains('is-reading')) {
        setReadMode(false);
        e.preventDefault();
        return;
      }
      const doc = activeDoc();
      if (doc?.activeAnnot && !closePopover && !isEditable(deepTarget(e))) {
        setAnnot(doc, 'select');
        return;
      }
      // Typing in a text box on the page ends; then the box is let go
      if (doc && !closePopover && viewer.endTyping()) {
        e.preventDefault();
        return;
      }
      if (
        doc &&
        !closePopover &&
        !isEditable(deepTarget(e)) &&
        viewer.hasSelection(doc.id)
      )
        viewer.deselect(doc.id);
    }
    if (document.querySelector('.dlg-backdrop')) {
      // Undo and Redo wait too: let through, the viewer took them as its
      // own (its undo, behind the dialog, past the app's steps). Typing in
      // the dialog's fields keeps its own undo
      const t = deepTarget(e);
      if (
        (e.ctrlKey || e.metaKey) &&
        /^[zy]$/i.test(e.key) &&
        !(isEditable(t) && !noOwnUndo(t))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (presenting?.key(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const target = deepTarget(e);
    const undoKey = (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key);
    if (
      handleKey(
        e,
        isEditable(target) && !(undoKey && noOwnUndo(target)),
        false,
        !!target?.closest?.('.tool-doc-area')
      )
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true
);

// Tool frames forward shortcut keys they don't use (see reskin.ts)
window.addEventListener('message', (e: MessageEvent) => {
  if (e.data?.type !== 'acro:key' || !frameToolFor(e)) return;
  if (document.querySelector('.dlg-backdrop')) return;
  const k = e.data.key;
  if (typeof k?.key !== 'string') return;
  const input: KeyInput = {
    key: k.key,
    code: String(k.code ?? ''),
    ctrlKey: !!k.ctrlKey,
    metaKey: !!k.metaKey,
    shiftKey: !!k.shiftKey,
    altKey: !!k.altKey,
  };
  handleKey(input, !!e.data.editing, true);
});

let dragDepth = 0;
const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  dragDepth++;
  document.body.classList.add('is-dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) {
    dragDepth = 0;
    document.body.classList.remove('is-dragging');
  }
});
window.addEventListener('dragover', (e) => {
  if (hasFiles(e)) e.preventDefault();
});
window.addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('is-dragging');
  // Dropped onto the page thumbnails: inserted there instead
  if (droppedOnPages.has(e)) return;
  // A tool's own view took it (the organize grid adds the pages)
  if ((e.target as Element | null)?.closest?.('.tool-doc-area')) return;
  // Everything is read before the first await: once the drop event is over,
  // the browser empties what was dropped (a real drop from Explorer arrives
  // with no files after it)
  const files = Array.from(e.dataTransfer!.files);
  const pdfs = files.filter(isPdf);
  const items = Array.from(e.dataTransfer!.items);
  const getHandle = (
    it: DataTransferItem
  ): Promise<FileSystemHandle | null> | undefined =>
    (it as any).getAsFileSystemHandle?.();
  const handles = desktop
    ? []
    : await Promise.all(
        items.map(
          (it): Promise<FileSystemHandle | null> | null =>
            getHandle(it)?.catch((): null => null) ?? null
        )
      );
  let into = activeTab()?.blank ? activeTab() : undefined;
  for (const f of pdfs) {
    if (desktop) {
      // A file on disk opens like one from the dialog; one dragged from a
      // browser or an email has no path, so it opens unsaved
      const path = desktop.pathForFile?.(f) || undefined;
      if (path && !(await desktop.allowPath?.(path))) continue;
      await openDocument(
        f,
        { path },
        undefined,
        into,
        path ? undefined : { dropped: true }
      );
    } else {
      const handle = handles.find(
        (hd): hd is FileSystemFileHandle =>
          hd?.kind === 'file' && hd.name === f.name
      );
      await openDocument(f, { handle }, undefined, into);
    }
    into = undefined;
  }
  const others = files.filter((f) => !isPdf(f));
  if (others.length) await openFiles(others);
});

$('#home-btn').addEventListener('click', () => activate('home'));

// Theme the page, and tell the Electron shell so native chrome matches and
// the tool frames (which can't see this page's storage) follow along
applyTheme();
onThemeChange(() => {
  const pref = getThemePref();
  void desktop?.setTheme(pref);
  frameTools.forEach((ft) => postToFrame(ft, { type: 'acro:theme', pref }));
});
void desktop?.setTheme(getThemePref());

// Desktop app (Electron): native title bar buttons are drawn by the OS over
// the right (Windows) or left (macOS) end of our title bar.
if (desktop) {
  document.body.classList.add('is-desktop', isMac ? 'is-mac' : 'is-win');
  if (isLinux) document.body.classList.add('is-linux');
  if (desktop.unsandboxed) unsandboxedNotice();
  // (a Mac in full screen hides its window buttons: no room kept for them)
  desktop.onFullScreen?.((on) =>
    document.body.classList.toggle('is-full-screen', on)
  );
  desktop.onFileChanged?.((path) => void noticeDiskChange(path));
  desktop.onOpenFile((f) => {
    performance.mark('pw:file-received');
    if (restoring) launchPath = f.path;
    void openReceived(f);
  });
  desktop.onMenuCommand?.((command) => {
    // (help explains the open dialog too)
    if (command === 'help') return openContextHelp();
    // Like shortcut keys, menu commands wait while a dialog is open
    if (document.querySelector('.dlg-backdrop')) return;
    if (command === 'about') return showAbout();
    if (command === 'shortcuts') return showShortcuts();
    if (command === 'whatsNew') return void showWhatsNew();
    if (command === 'reportProblem') return openReport();
    if (command === 'suggestFeature')
      return openReport({ category: 'feature' });
    if (command === 'myReports') return void showMyReports();
    if (command === 'scan') return void scanToPdf();
    if (command.startsWith('scan:'))
      return void scanToPdf({ preset: command.slice(5), autoStart: true });
    if (command === 'undo' || command === 'redo') {
      // Inside a tool, undo belongs to the tool (as with forwarded keys):
      // it undoes typing in the focused field
      const focused = document.activeElement as HTMLElement | null;
      const ft = [...frameTools].find((t) => t.frame === focused);
      if (ft) {
        postToFrame(ft, { type: 'acro:edit', command });
        return;
      }
      // Text fields get normal text undo (a dropdown or checkbox has none:
      // the document's)
      if (isEditable(focused) && !noOwnUndo(deepFocus(focused))) {
        document.execCommand(command);
        return;
      }
    }
    runShortcut(command);
  });
  // First Office → PDF conversion downloads LibreOffice; main reports errors
  let engineStatus: ReturnType<typeof statusToast> | null = null;
  desktop.onEngineProgress?.(({ percent, error }) => {
    if (error || (percent ?? 0) >= 100) {
      engineStatus?.close();
      engineStatus = null;
      return;
    }
    const pct = percent == null ? '' : ` ${Math.floor(percent)}%`;
    const msg = `Downloading the Office conversion engine (one time)…${pct}`;
    if (engineStatus) engineStatus.update(msg);
    else engineStatus = statusToast(msg);
  });
  // A newer version: a notice when it's found (until "Later"), and the
  // Help marker until this build is updated
  onUpdateAvailable((update, fresh) => {
    showHelpNews({ version: update.version });
    if (fresh && !isRemindLater(update.version) && !updateProgress)
      updateAvailableToast(update);
  });
  if (getPrefs().checkUpdates) scheduleUpdateCheck(toast);
  // The Windows installer downloaded an update: offer to restart into it
  // (it also installs on the next quit)
  desktop.onUpdateReady?.(({ version }) => updateReadyToast(version));
}

declare const __APP_VERSION__: string;
declare const __PAPERWING_VERSION__: string;
declare const __PAPERWING_REPO__: string;

// Inspection hook for the end-to-end tests (desktop/tests)
(window as any).__acro = {
  viewer,
  readAloud,
  comments,
  /** The undo and redo lists of a tab, by kind and name (tests check them) */
  undoState: (tabId: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    const list = (l?: EditStep[]) =>
      (l ?? []).map((s) => `${s.kind}:${s.name}${s.snap ? '*' : ''}`);
    return tab
      ? {
          undo: list(tab.edits),
          redo: list(tab.editsRedo),
          stale: !!tab.viewerStale,
        }
      : null;
  },
  /** A form field's widgets being filled in, by pdf.js's ids (tests click
   *  them on the page) */
  fieldIds: (name: string) =>
    activeTab()?.formSession?.objects?.[name]?.map((o) => o.id) ?? [],
  /** A page's box on the screen (tests measure against it) */
  pageBox: (tabId: string, index: number) => {
    const root = viewer.shadow();
    const layout = viewer.pageLayout(tabId);
    return root && layout
      ? (findPages(root, layout).find((p) => p.index === index)?.page ?? null)
      : null;
  },
  /** Looks whether it's time to ask about replies (tests set the clock) */
  tickReplies,
};

setTimeout(noteUpdated, 1500);

// Report a problem: recent errors, the crash prompt, reports waiting to be
// sent and "it's fixed" (report/dialog.ts)
initReports({
  toast,
  openTool: () => {
    const t = activeTab();
    return (t?.fullTool ?? t?.panelTool)?.tool.name ?? null;
  },
  documentCount: () => tabs.filter((t) => !t.blank).length,
  theme: () => (isDark() ? 'Dark' : 'Light'),
  version: __PAPERWING_VERSION__,
  repo: __PAPERWING_REPO__,
  mayCheckOnline: () => getPrefs().checkUpdates && !updatesManaged,
  presenting: () => !!presenting,
  unreadReplies: (replies) => showHelpNews({ replies }),
});

hydrateIcons();
initTooltips();
initScrollbars();
renderRecommended();
activate('home');
document.documentElement.dataset.ready = '';
// The first screen is drawn: the desktop shell can show the window now, and
// hands over any file the OS asked it to open
void desktop?.ready();
void comeBack();
// Start the PDF engine straight away (it compiles in a worker), so the first
// document doesn't wait for it
void viewer.warmUp().then(() =>
  installMeasuring(viewer, $('#doc-stage'), () => {
    const t = activeTab();
    return t && !t.blank && !t.loading && activeId === t.id ? t.id : null;
  })
);
