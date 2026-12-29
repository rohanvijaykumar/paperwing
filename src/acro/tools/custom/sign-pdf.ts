/**
 * Fill & Sign (BentoPDF's sign-pdf), on Paperwing's own viewer instead of
 * the PDF.js viewer BentoPDF opens (review/tool-audit/PLACEMENT.md, "Fill &
 * Sign"):
 * - the floating toolbar switches to Text, Check, Cross, Dot, Date,
 *   Signature and Initials (quick-modes.ts);
 * - signatures and initials are made in Paperwing's dialog (Type, Draw,
 *   Image), and up to 5 of each are saved (sign-pdf-dialog.ts,
 *   sign-pdf-ink.ts);
 * - what's placed sits on the pages, where it's moved, resized, nudged and
 *   deleted (page-overlay.ts), with its style in a panel on the right
 *   (side-panels.ts);
 * - form fields are filled in on the page as always (form-layer.ts); a
 *   signature field, clicked, takes a signature;
 * - Done writes what's placed into the document as annotations, as the
 *   PDF.js viewer saves them, and flattens it all if asked
 *   (sign-pdf-write.ts): one change, one Ctrl+Z.
 */
import '../panel.css';
import './sign-pdf.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import {
  refreshQuickMode,
  setQuickMode,
  type QuickMode,
  type QuickModeTool,
} from '../quick-modes';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { colorPicker, normalizeHex } from '../../color-picker';
import { icon } from '../../icons';
import { DEFAULT_INK, signatureDialog } from './sign-pdf-dialog';
import { inkBox, inkView, MARKS, type Ink, type SigKind } from './sign-pdf-ink';
import {
  importOldSignatures,
  MAX_SAVED,
  removeSig,
  saveSig,
  savedInk,
  savedSigs,
} from './sign-pdf-saved';
import {
  BASELINE,
  flattenDoc,
  LINE,
  readDoc,
  toArrayBuffer,
  writeItems,
  type WriteItem,
} from './sign-pdf-write';

type Kind = WriteItem['kind'];
type Item = WriteItem & { id: string };

const TOOLS: (QuickModeTool & { id: Kind })[] = [
  { id: 'text', label: 'Text', icon: 'text', primary: true },
  { id: 'check', label: 'Check', icon: 'check', primary: true },
  { id: 'cross', label: 'Cross', icon: 'close' },
  { id: 'dot', label: 'Dot', icon: 'dot' },
  { id: 'date', label: 'Date', icon: 'calendar', primary: true },
  { id: 'signature', label: 'Signature', icon: 'sign', primary: true },
  { id: 'initials', label: 'Initials', icon: 'initials' },
];

/** The left panel's tool buttons: what each does */
const TOOL_TIPS: Record<Kind, string> = {
  text: 'Type text anywhere on the page',
  check: 'Put a check mark on the page',
  cross: 'Put a cross on the page',
  dot: 'Put a dot on the page',
  date: "Put today's date on the page",
  signature: 'Sign: a saved signature or a new one',
  initials: 'Initial: saved initials or new ones',
};

/** What each is called in messages ("Removed the check mark") */
const NAMES: Record<Kind, string> = {
  text: 'text',
  date: 'date',
  check: 'check mark',
  cross: 'cross',
  dot: 'dot',
  signature: 'signature',
  initials: 'initials',
};

const isText = (k: Kind | null) => k === 'text' || k === 'date';
const isSig = (k: Kind | null): k is SigKind =>
  k === 'signature' || k === 'initials';
const isMark = (k: Kind | null): k is 'check' | 'cross' | 'dot' =>
  k === 'check' || k === 'cross' || k === 'dot';

/** PDF.js's Text tool: size 5–100, 10 to start, in black */
const TEXT_MIN = 5;
const TEXT_MAX = 100;
/** A signature's height when it's placed with a click (PDF.js's 40 pt) */
const SIG_HEIGHT: Record<SigKind, number> = { signature: 40, initials: 30 };
const MARK_SIZE = 12;
const MIN_SIZE = 4;

/** The tools' styles, kept while the app runs (as PDF.js keeps them) */
const styles = {
  textColor: '#000000',
  textSize: 10,
  markColor: '#000000',
};

const PANEL = 'sign-pdf-style';
const instances = new Map<string, FillSign>();

const FONT = 'Helvetica, Arial, sans-serif';
const measurer = document.createElement('canvas').getContext('2d');

/** A text item's size, in points, for its text and font size */
function textBox(text: string, size: number): { w: number; h: number } {
  const lines = text.split('\n');
  let w = 0;
  if (measurer) {
    measurer.font = `${size}px ${FONT}`;
    for (const l of lines) w = Math.max(w, measurer.measureText(l).width);
  } else w = Math.max(...lines.map((l) => l.length)) * size * 0.5;
  return {
    w: Math.max(w, size) + 2,
    h: lines.length * LINE * size,
  };
}

const isEditable = (n: HTMLElement | null) =>
  !!n &&
  (n.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) ||
    !!n.closest?.('select, [contenteditable="true"]'));

/** How far a page is turned on the screen (its /Rotate and the view's), in
 *  degrees clockwise */
function screenTurn(layer: HTMLElement): number {
  let m = new DOMMatrix();
  let n: Node | null = layer;
  while (n instanceof Element) {
    const t = getComputedStyle(n).transform;
    if (t && t !== 'none') m = new DOMMatrix(t).multiply(m);
    n = n.parentNode;
  }
  const deg = (Math.atan2(m.b, m.a) * 180) / Math.PI;
  return (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
}

const sideways = (rot: number) => rot === 90 || rot === 270;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** A movement on the screen as one on the page turned `turn` degrees */
function unturn(dx: number, dy: number, turn: number): [number, number] {
  const a = rad(turn);
  return [
    dx * Math.cos(a) + dy * Math.sin(a),
    -dx * Math.sin(a) + dy * Math.cos(a),
  ];
}

const OVERLAY_CSS = `
.fs-layer.is-capture[data-tool="text"], .fs-layer.is-capture[data-tool="date"] { cursor: text; }
.fs-item { position: absolute; box-sizing: border-box; transform-origin: 50% 50%;
  outline: none; cursor: move; touch-action: none; user-select: none; }
.fs-item svg { display: block; width: 100%; height: 100%; overflow: visible;
  pointer-events: none; }
.fs-item.is-selected { box-shadow: 0 0 0 1px var(--accent); }
.fs-item:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
.fs-text { margin: 0; padding: 0 1px; white-space: pre; line-height: ${LINE};
  font-family: ${FONT}; pointer-events: none; }
.fs-input { display: block; box-sizing: border-box; width: 100%; height: 100%;
  margin: 0; padding: 0 1px; border: 0; outline: 1px dashed var(--accent);
  background: rgb(255 255 255 / 0.6); resize: none; overflow: hidden;
  white-space: pre; line-height: ${LINE}; font-family: ${FONT}; cursor: text; }
.fs-handle { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px;
  box-sizing: border-box; border: 1px solid var(--accent); border-radius: 2px;
  background: var(--surface, #fff); }
.fs-bar { position: absolute; left: 50%; bottom: 100%; display: flex; gap: 2px;
  padding: 2px; transform: translate(-50%, -8px); border-radius: 6px;
  background: var(--surface, #fff); box-shadow: var(--float-shadow); cursor: default; }
.fs-bar button { display: grid; place-items: center; width: 28px; height: 28px;
  border: 0; border-radius: 4px; background: none; color: var(--text-2);
  cursor: pointer; }
.fs-bar button:hover { background: var(--hover-soft); color: var(--text); }
.fs-bar button:focus-visible { outline: 2px solid var(--accent); }
.fs-ghost { position: absolute; box-sizing: border-box; transform-origin: 50% 50%;
  pointer-events: none; opacity: 0.55; }
.fs-band { position: absolute; box-sizing: border-box; pointer-events: none;
  border: 1px dashed var(--accent); background: rgb(59 99 251 / 0.06); }
`;

/** The handles round a selected signature or mark: x and y from -1 to 1 */
const HANDLES: [number, number, string][] = [
  [-1, -1, 'nwse-resize'],
  [0, -1, 'ns-resize'],
  [1, -1, 'nesw-resize'],
  [1, 0, 'ew-resize'],
  [1, 1, 'nwse-resize'],
  [0, 1, 'ns-resize'],
  [-1, 1, 'nesw-resize'],
  [-1, 0, 'ew-resize'],
];
const HANDLE_NAMES: Record<string, string> = {
  '-1,-1': 'Top left corner',
  '0,-1': 'Top edge',
  '1,-1': 'Top right corner',
  '1,0': 'Right edge',
  '1,1': 'Bottom right corner',
  '0,1': 'Bottom edge',
  '-1,1': 'Bottom left corner',
  '-1,0': 'Left edge',
};

/** A signature or initials chosen, waiting to be put on the page */
interface Pending {
  kind: SigKind;
  ink: Ink;
  description: string;
  color: string;
}

/** Where a signature field is on its page (points) */
interface Spot {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far its page is turned on the screen */
  turn: number;
}

class FillSign {
  readonly el: HTMLElement;
  private overlay: PageOverlay;
  private items: Item[] = [];
  private els = new Map<string, HTMLElement>();
  private picked: Kind | null = null;
  private pending: Pending | null = null;
  private selected: string | null = null;
  private editing: string | null = null;
  /** The text being edited when it started (to tell if it changed) */
  private editStart: { text: string; fresh: boolean } | null = null;
  private undoStack: Item[][] = [];
  private redoStack: Item[][] = [];
  private lastNudge = 0;
  private sizes: { width: number; height: number }[] = [];
  private flatten = false;
  private busy = false;
  private dialogOpen = false;
  private styleShown = false;
  private wired = new WeakSet<HTMLElement>();
  private drag: { cancel(): void } | null = null;
  private ghost: HTMLElement | null = null;
  /** The saved signatures' list, while it's open */
  private flyout: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private offs: (() => void)[] = [];
  private live: HTMLElement;
  private pendingNote: HTMLElement;
  /** The left panel's tool buttons, by kind */
  private toolBtns = new Map<Kind, HTMLButtonElement>();
  /** The left panel's saved signatures and initials */
  private savedBoxes: Record<SigKind, HTMLElement>;
  private run: HTMLButtonElement;
  private runLabel: HTMLElement;
  private runBar: HTMLElement;
  private disposed = false;
  private sayTimer?: ReturnType<typeof setTimeout>;

  constructor(private host: CustomToolHost) {
    this.sizes = host.pageSizes();
    this.overlay = new PageOverlay(host.viewer, host.tabId, {
      className: 'fs-layer',
      css: OVERLAY_CSS,
      draw: (p) => this.drawPage(p),
    });

    // The left panel: what to do, Flatten, and Done
    const box = el('input', {
      type: 'checkbox',
      id: `fs-flatten-${host.tabId}`,
    });
    box.addEventListener('change', () => (this.flatten = box.checked));
    this.pendingNote = el(
      'p',
      { class: 'tp-hint fs-pending' },
      'What you place is added to the document when you press Done.'
    );
    this.pendingNote.hidden = true;
    this.live = el('div', { class: 'fs-sr', 'aria-live': 'polite' });
    this.runBar = el('span', { class: 'tp-run-bar' });
    this.runLabel = el('span', { class: 'tp-run-label' }, 'Done');
    this.run = el(
      'button',
      { type: 'button', class: 'accent-btn tp-run' },
      this.runBar,
      this.runLabel
    );
    this.run.addEventListener('click', () => void this.done());
    // The tools, as in the floating toolbar
    const tools = el(
      'div',
      {
        class: 'tp-tool-grid fs-tools',
        role: 'group',
        'aria-label': 'Add to the page',
      },
      ...TOOLS.map((t) => {
        const b = el(
          'button',
          {
            type: 'button',
            class: 'tp-tool-btn fs-tool',
            'aria-pressed': 'false',
            title: TOOL_TIPS[t.id],
          },
          icon(t.icon as Parameters<typeof icon>[0], 16),
          el('span', {}, t.label)
        );
        b.addEventListener('click', () =>
          this.pick(this.picked === t.id && !isSig(t.id) ? null : t.id)
        );
        this.toolBtns.set(t.id, b);
        return b;
      })
    );
    this.savedBoxes = {
      signature: el('div', { class: 'fs-saved-panel' }),
      initials: el('div', { class: 'fs-saved-panel' }),
    };
    this.el = el(
      'div',
      { class: 'tp fs-left' },
      el(
        'div',
        { class: 'tp-body' },
        el(
          'section',
          { class: 'tp-group' },
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'Add to the page'),
            tools,
            el(
              'small',
              { class: 'tp-hint' },
              'Pick one, then click the page where it goes. Fill in form fields by clicking them.'
            )
          )
        ),
        this.pendingNote,
        el(
          'section',
          { class: 'tp-group' },
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'Your signatures'),
            this.savedBoxes.signature
          ),
          el(
            'div',
            { class: 'tp-field' },
            el('span', { class: 'tp-label' }, 'Your initials'),
            this.savedBoxes.initials
          )
        ),
        el(
          'section',
          { class: 'tp-group' },
          el(
            'label',
            { class: 'tp-field tp-check', for: box.id },
            box,
            el(
              'span',
              {},
              el('span', { class: 'tp-label' }, 'Flatten when done'),
              el(
                'small',
                { class: 'tp-hint' },
                "Makes signatures and filled fields part of the page, so they can't be changed."
              )
            )
          )
        ),
        this.live
      ),
      el('div', { class: 'tp-foot' }, this.run)
    );

    this.refreshSaved();
    setQuickMode(host.tabId, this.quickMode());
    this.offs.push(
      host.onDocChanged((places) => {
        this.sizes = host.pageSizes();
        // (its pages moved: what's placed stays on the page it was put on)
        if (places) {
          const follow = (list: Item[]) =>
            list.flatMap((i) => {
              const page = places[i.page] ?? -1;
              return page < 0 ? [] : [{ ...i, page }];
            });
          this.items = follow(this.items);
          this.undoStack = this.undoStack.map(follow);
          this.redoStack = this.redoStack.map(follow);
          if (this.selected && !this.find(this.selected)) this.selected = null;
          this.changed();
        }
        const before = this.items.length;
        this.items = this.items.filter((i) => i.page < this.sizes.length);
        if (this.items.length !== before) this.changed();
        this.overlay.refresh();
      })
    );
    // The Form fields panel's "Sign with Fill & Sign": the tool is open
    // already, so it picks Signature
    const fromPanel = (e: MouseEvent) => {
      if (!this.isActive()) return;
      const b = (e.target as Element)?.closest?.('#form-panel .fp-sign');
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void this.chooseSig('signature', b as HTMLElement);
    };
    document.addEventListener('click', fromPanel, true);
    this.offs.push(() =>
      document.removeEventListener('click', fromPanel, true)
    );
    this.watchShadow();
  }

  /* The floating toolbar ---------------------------------------------- */

  private quickMode(): QuickMode {
    return {
      id: 'sign-pdf',
      label: 'Fill & Sign',
      tools: TOOLS.map((t) =>
        isSig(t.id)
          ? {
              ...t,
              menu: (anchor: HTMLElement) =>
                void this.chooseSig(t.id as SigKind, anchor),
            }
          : t
      ),
      active: () => this.picked,
      pick: (id) => this.pick(id as Kind | null),
      close: () => void this.closeTool(),
    };
  }

  private toolbarButton(kind: Kind): HTMLElement | null {
    const label = TOOLS.find((t) => t.id === kind)?.label;
    // (the toolbar shows a tool only while it's picked: else the left
    // panel's button)
    return (
      document.querySelector<HTMLElement>(
        `#quickbar .qb-btn[aria-label="${label}"]`
      ) ??
      this.toolBtns.get(kind) ??
      null
    );
  }

  private pick(id: Kind | null) {
    this.commitEdit();
    this.cancelDrag();
    if (isSig(id)) {
      void this.chooseSig(id, this.toolbarButton(id));
      return;
    }
    this.setPicked(id);
    if (id) this.showStyle();
  }

  private setPicked(id: Kind | null, pending: Pending | null = null) {
    if (this.flyout && id !== this.picked) closePopover(this.flyout);
    this.flyout = null;
    this.picked = id;
    this.pending = pending;
    this.hideGhost();
    this.overlay.setCapture(!!id && (!isSig(id) || !!pending));
    refreshQuickMode(this.host.tabId);
    for (const [kind, b] of this.toolBtns)
      b.setAttribute('aria-pressed', String(kind === id));
    this.overlay.refresh();
    this.refreshStyle();
  }

  /** The left panel's saved signatures and initials: click one to place
   *  it, remove it, or make a new one */
  refreshSaved() {
    if (this.disposed) return;
    for (const kind of ['signature', 'initials'] as const) {
      const box = this.savedBoxes[kind];
      const saved = savedSigs(kind);
      const what = kind === 'signature' ? 'signature' : 'initials';
      const rows = saved.map((s) => {
        const name =
          s.description || (kind === 'signature' ? 'Signature' : 'Initials');
        const preview = el('span', { class: 'fs-card-preview' });
        void savedInk(s).then((ink) => {
          if (ink)
            preview.replaceChildren(inkView(ink, s.color ?? DEFAULT_INK));
        });
        const use = el(
          'button',
          {
            type: 'button',
            class: 'fs-card-use',
            title: `Place this ${what}`,
            'aria-label': `Place ${what}: ${name}`,
          },
          preview,
          el('span', { class: 'fs-card-name' }, name)
        );
        use.addEventListener('click', async (e) => {
          const keyboard = e.detail === 0;
          this.commitEdit();
          this.cancelDrag();
          const ink = await savedInk(s);
          if (this.disposed) return;
          if (!ink) {
            this.host.toast(`Couldn't use this ${NAMES[kind]}.`);
            return;
          }
          this.setPicked(kind);
          this.usePending(
            {
              kind,
              ink,
              description: s.description,
              color: s.color ?? DEFAULT_INK,
            },
            undefined,
            keyboard
          );
          if (!keyboard)
            this.say(`Click the page to place the ${NAMES[kind]}.`);
        });
        const remove = el(
          'button',
          {
            type: 'button',
            class: 'fs-card-remove',
            title: 'Remove',
            'aria-label': `Remove ${what}: ${name}`,
          },
          icon('trash', 14)
        );
        remove.addEventListener('click', () => {
          removeSig(kind, s.id);
          this.refreshSaved();
          this.say(`Removed the saved ${NAMES[kind]}.`);
        });
        return el('div', { class: 'fs-card' }, use, remove);
      });
      const add = el(
        'button',
        { type: 'button', class: 'pill-btn tp-add' },
        icon('plus', 14),
        kind === 'signature' ? 'New signature' : 'New initials'
      );
      add.addEventListener('click', () => {
        this.commitEdit();
        this.cancelDrag();
        this.setPicked(kind);
        void this.newSig(kind);
      });
      box.replaceChildren(
        ...(rows.length
          ? [el('div', { class: 'fs-cards' }, ...rows)]
          : [
              el(
                'small',
                { class: 'tp-hint' },
                kind === 'signature'
                  ? 'None saved yet. Signatures you save (up to 5) are kept here to use again.'
                  : 'None saved yet. Initials you save (up to 5) are kept here to use again.'
              ),
            ]),
        add,
        ...(saved.length >= MAX_SAVED
          ? [
              el(
                'small',
                { class: 'tp-hint' },
                kind === 'signature'
                  ? '5 saved, the most there can be: remove one to save another.'
                  : '5 saved, the most there can be: remove one to save another.'
              ),
            ]
          : [])
      );
    }
  }

  /* Signatures and initials ------------------------------------------- */

  /** Signature or Initials picked: a saved one, or a new one (its dialog).
   *  `spot`: a signature field it goes into */
  private async chooseSig(
    kind: SigKind,
    anchor: HTMLElement | null,
    spot?: Spot
  ) {
    this.commitEdit();
    this.setPicked(kind);
    const saved = savedSigs(kind);
    const at = anchor?.isConnected ? anchor : this.toolbarButton(kind);
    if (saved.length && at) this.showSaved(kind, at, spot);
    else await this.newSig(kind, spot);
  }

  /** The saved ones, each with Remove, and "Add signature…" */
  private showSaved(kind: SigKind, anchor: HTMLElement, spot?: Spot) {
    let chosen = false;
    const list = el('div', {
      class: 'fs-saved',
      role: 'group',
      'aria-label':
        kind === 'signature' ? 'Saved signatures' : 'Saved initials',
    });
    const close = () => closePopover(list);
    const draw = () => {
      const saved = savedSigs(kind);
      list.replaceChildren(
        ...saved.map((s) => {
          const name = s.description || NAMES[kind];
          const preview = el('span', { class: 'fs-saved-preview' });
          void savedInk(s).then((ink) => {
            if (ink) preview.append(inkView(ink, 'currentColor'));
          });
          const use = el(
            'button',
            {
              type: 'button',
              class: 'menu-item fs-saved-use',
              title: name,
              'aria-label': `Use ${NAMES[kind]}: ${name}`,
            },
            preview,
            el('span', { class: 'fs-saved-name' }, name)
          );
          use.addEventListener('click', async (e) => {
            chosen = true;
            const keyboard = e.detail === 0;
            close();
            const ink = await savedInk(s);
            if (!ink) {
              this.host.toast(`Couldn't use this ${NAMES[kind]}.`);
              this.setPicked(null);
              return;
            }
            this.usePending(
              {
                kind,
                ink,
                description: s.description,
                color: s.color ?? DEFAULT_INK,
              },
              spot,
              keyboard
            );
          });
          const remove = el(
            'button',
            {
              type: 'button',
              class: 'fs-saved-remove',
              title: 'Remove',
              'aria-label': `Remove ${NAMES[kind]}: ${name}`,
            },
            icon('trash', 14)
          );
          remove.addEventListener('click', () => {
            removeSig(kind, s.id);
            this.refreshSaved();
            draw();
            list.querySelector<HTMLElement>('button')?.focus();
          });
          return el('div', { class: 'fs-saved-row' }, use, remove);
        }),
        (() => {
          const add = el(
            'button',
            { type: 'button', class: 'menu-item fs-saved-add' },
            el('span', { class: 'mi-icon' }, icon('plus', 16)),
            el(
              'span',
              { class: 'mi-label' },
              kind === 'signature' ? 'Add signature…' : 'Add initials…'
            )
          );
          add.addEventListener('click', () => {
            chosen = true;
            close();
            void this.newSig(kind, spot);
          });
          return add;
        })()
      );
    };
    draw();
    this.host.popover(anchor, list);
    this.flyout = list;
    list.querySelector<HTMLElement>('button')?.focus();
    // Closed without a choice: back to selecting
    const watch = new MutationObserver(() => {
      if (list.isConnected) return;
      watch.disconnect();
      // (another list took its place: that one's in charge)
      if (this.flyout && this.flyout !== list) return;
      this.flyout = null;
      if (!chosen && this.picked === kind && !this.pending && !this.dialogOpen)
        this.setPicked(null);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    this.offs.push(() => watch.disconnect());
  }

  private async newSig(kind: SigKind, spot?: Spot) {
    this.dialogOpen = true;
    const choice = await signatureDialog(
      kind,
      (a, c) => this.host.popover(a, c),
      { canSave: savedSigs(kind).length < MAX_SAVED }
    );
    this.dialogOpen = false;
    if (this.disposed) return;
    if (!choice) {
      if (this.picked === kind && !this.pending) this.setPicked(null);
      return;
    }
    if (choice.save) {
      await saveSig(kind, choice.ink, choice.description, choice.color).catch(
        (err) => {
          // (the app's storage is full: a big picture)
          console.warn('Fill & Sign: saving the signature', err);
          this.host.toast(
            `Couldn't save ${kind === 'signature' ? 'this signature' : 'these initials'}. Remove a saved one and try again.`
          );
        }
      );
      this.refreshSaved();
    }
    this.usePending(
      {
        kind,
        ink: choice.ink,
        description: choice.description,
        color: choice.color,
      },
      spot
    );
  }

  /** A signature chosen: into the field, or onto the page where it's
   *  clicked (chosen with the keyboard: the middle of the page shown) */
  private usePending(p: Pending, spot?: Spot, keyboard = false) {
    if (spot) {
      this.placeSig(p, spot.page, spot, 0, 0, spot.turn);
      this.setPicked(null);
      return;
    }
    if (keyboard) {
      this.placeCentre(p);
      return;
    }
    this.setPicked(p.kind, p);
    this.say('Click or drag on the page to place it');
  }

  /** At the middle of the page shown */
  private placeCentre(p: Pending) {
    const page = Math.max(
      0,
      Math.min(this.sizes.length - 1, this.host.currentPage() - 1)
    );
    const size = this.sizes[page];
    if (!size) return;
    const shown = this.overlay.pages().find((x) => x.index === page);
    const turn = shown ? screenTurn(shown.layer) : 0;
    this.placeSig(p, page, null, size.width / 2, size.height / 2, turn);
    this.setPicked(null);
  }

  /** Puts a signature on a page: fitted into `box`, or at a point */
  private placeSig(
    p: Pending,
    page: number,
    box: { x: number; y: number; w: number; h: number } | null,
    x = 0,
    y = 0,
    turn = 0
  ) {
    const b = inkBox(p.ink);
    const aspect = b.w / b.h;
    const size = this.sizes[page] ?? { width: 612, height: 792 };
    const rot = (360 - turn) % 360;
    let w: number;
    let h: number;
    let cx: number;
    let cy: number;
    if (box && box.w > 2 && box.h > 2) {
      // (the box as seen upright)
      const bw = sideways(rot) ? box.h : box.w;
      const bh = sideways(rot) ? box.w : box.h;
      w = Math.min(bw, bh * aspect);
      h = w / aspect;
      cx = box.x + box.w / 2;
      cy = box.y + box.h / 2;
    } else {
      h = SIG_HEIGHT[p.kind];
      w = h * aspect;
      const room = 0.9 * (sideways(rot) ? size.height : size.width);
      if (w > room) {
        w = room;
        h = w / aspect;
      }
      cx = x;
      cy = y;
    }
    this.add({
      id: crypto.randomUUID(),
      kind: p.kind,
      page,
      cx,
      cy,
      w,
      h,
      rot,
      color: p.color,
      ink: p.ink,
      description: p.description,
    });
  }

  /* Items --------------------------------------------------------------- */

  private snapshot(): Item[] {
    return this.items.map((i) => ({ ...i }));
  }

  private remember() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  private restore(to: Item[]) {
    this.editing = null;
    this.editStart = null;
    this.items = to;
    if (this.selected && !this.find(this.selected)) this.selected = null;
    this.changed();
    this.refreshStyle();
  }

  private undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.snapshot());
    this.restore(prev);
    return true;
  }

  private redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.snapshot());
    this.restore(next);
    return true;
  }

  private find(id: string | null): Item | undefined {
    return id ? this.items.find((i) => i.id === id) : undefined;
  }

  /** Something placed, removed or changed: the pages and the panel */
  private changed() {
    for (const [id, node] of this.els)
      if (!this.find(id)) {
        node.remove();
        this.els.delete(id);
      }
    this.pendingNote.hidden = !this.items.length;
    this.overlay.refresh();
  }

  private add(item: Item, edit = false) {
    this.remember();
    this.clamp(item);
    this.items.push(item);
    this.selected = item.id;
    this.changed();
    this.say(`${cap(NAMES[item.kind])} added`);
    if (edit) this.edit(item.id, true);
    else this.focusItem(item.id);
    this.showStyle();
    this.refreshStyle();
  }

  private remove(id: string) {
    const item = this.find(id);
    if (!item) return;
    if (this.editing === id) {
      this.editing = null;
      this.editStart = null;
    }
    this.remember();
    const at = this.items.indexOf(item);
    this.items.splice(at, 1);
    if (this.selected === id) this.selected = null;
    this.changed();
    this.refreshStyle();
    this.host.toast(`Removed the ${NAMES[item.kind]}`, {
      label: 'Undo',
      onClick: () => {
        if (this.disposed || this.find(id)) return;
        this.remember();
        this.items.splice(Math.min(at, this.items.length), 0, item);
        this.selected = id;
        this.changed();
        this.refreshStyle();
      },
    });
  }

  private select(id: string | null) {
    if (this.selected === id) return;
    if (this.editing && this.editing !== id) this.commitEdit();
    this.selected = id;
    this.overlay.refresh();
    if (id) this.showStyle();
    this.refreshStyle();
  }

  /** Keeps it on its page */
  private clamp(it: Item) {
    const size = this.sizes[it.page];
    if (!size) return;
    const fw = sideways(it.rot) ? it.h : it.w;
    const fh = sideways(it.rot) ? it.w : it.h;
    it.cx =
      fw >= size.width
        ? size.width / 2
        : Math.min(Math.max(it.cx, fw / 2), size.width - fw / 2);
    it.cy =
      fh >= size.height
        ? size.height / 2
        : Math.min(Math.max(it.cy, fh / 2), size.height - fh / 2);
  }

  /** A text item sized to its text, its top left corner kept */
  private refit(it: Item) {
    const { w, h } = textBox(it.text ?? '', it.size ?? styles.textSize);
    // (the corner's offset from the centre, turned as the item is)
    const a = rad(it.rot);
    const corner = (cw: number, ch: number): [number, number] => [
      (-cw / 2) * Math.cos(a) + (ch / 2) * Math.sin(a),
      (-cw / 2) * Math.sin(a) - (ch / 2) * Math.cos(a),
    ];
    const [ox, oy] = corner(it.w, it.h);
    const [nx, ny] = corner(w, h);
    it.cx += ox - nx;
    it.cy += oy - ny;
    it.w = w;
    it.h = h;
  }

  /* On the pages -------------------------------------------------------- */

  private pageOf(index: number): OverlayPage | undefined {
    return this.overlay.pages().find((p) => p.index === index);
  }

  /** A point on the screen as one on this page (points from its top left,
   *  the page unturned) */
  private toPage(page: OverlayPage, clientX: number, clientY: number) {
    const r = page.layer.getBoundingClientRect();
    const [lx, ly] = unturn(
      clientX - (r.left + r.width / 2),
      clientY - (r.top + r.height / 2),
      screenTurn(page.layer)
    );
    return {
      x: lx / page.scale + page.width / 2,
      y: ly / page.scale + page.height / 2,
    };
  }

  private drawPage(page: OverlayPage) {
    const layer = page.layer;
    layer.dataset.tool = this.picked ?? '';
    if (!this.wired.has(layer)) {
      this.wired.add(layer);
      layer.addEventListener('pointerdown', (e) => this.onPageDown(e, layer));
      layer.addEventListener('pointermove', (e) => this.onPageHover(e, layer));
      layer.addEventListener('pointerleave', () => this.hideGhost());
    }
    this.watchShadow();
    for (const it of this.items) {
      if (it.page !== page.index) continue;
      let node = this.els.get(it.id);
      if (!node) {
        node = this.itemEl(it.id);
        this.els.set(it.id, node);
      }
      if (node.parentElement !== layer) layer.append(node);
      this.paint(node, it, page.scale);
    }
    // (what moved to another page, or went)
    for (const node of layer.querySelectorAll<HTMLElement>(
      ':scope > .fs-item'
    )) {
      const it = this.find(node.dataset.id ?? null);
      if (!it || it.page !== page.index) node.remove();
    }
  }

  private itemEl(id: string): HTMLElement {
    const node = el('div', { class: 'fs-item po-hit', tabindex: '0' });
    node.dataset.id = id;
    node.addEventListener('pointerdown', (e) => this.onItemDown(e, id));
    node.addEventListener('dblclick', () => {
      if (isText(this.find(id)?.kind ?? null)) this.edit(id);
    });
    node.addEventListener('focus', () => {
      if (this.selected !== id) this.select(id);
    });
    return node;
  }

  /** Draws an item: where it is, and what it shows */
  private paint(node: HTMLElement, it: Item, scale: number) {
    Object.assign(node.style, {
      left: `${(it.cx - it.w / 2) * scale}px`,
      top: `${(it.cy - it.h / 2) * scale}px`,
      width: `${it.w * scale}px`,
      height: `${it.h * scale}px`,
      transform: it.rot ? `rotate(${it.rot}deg)` : '',
    });
    const selected = this.selected === it.id;
    const editing = this.editing === it.id;
    node.classList.toggle('is-selected', selected);
    const name = it.description || NAMES[it.kind];
    node.setAttribute('role', isText(it.kind) ? 'group' : 'img');
    node.setAttribute(
      'aria-label',
      isText(it.kind) ? `${cap(NAMES[it.kind])}: ${it.text ?? ''}` : cap(name)
    );
    const key = JSON.stringify([
      it.kind,
      it.color,
      // (not the text being typed: the box typed in stays)
      editing
        ? ''
        : isText(it.kind)
          ? it.text
          : (it.ink?.image?.src.length ?? it.ink?.curves.length),
      selected,
      editing,
    ]);
    if (node.dataset.key !== key) {
      node.dataset.key = key;
      node.replaceChildren(...this.content(it, selected, editing));
    }
    // Text follows the zoom
    const text = node.querySelector<HTMLElement>('.fs-text, .fs-input');
    if (text) {
      text.style.fontSize = `${(it.size ?? styles.textSize) * scale}px`;
      text.style.color = it.color;
    }
  }

  private content(it: Item, selected: boolean, editing: boolean): Node[] {
    const out: Node[] = [];
    if (isText(it.kind)) {
      if (editing) out.push(this.textInput(it));
      else out.push(el('div', { class: 'fs-text' }, it.text ?? ''));
    } else {
      const ink = it.ink ?? (isMark(it.kind) ? MARKS[it.kind] : null);
      if (ink) out.push(inkView(ink, it.color));
    }
    if (selected && !editing) {
      if (!isText(it.kind))
        for (const [hx, hy, cursor] of HANDLES) {
          const h = el('div', {
            class: 'fs-handle',
            'aria-hidden': 'true',
            title: `${HANDLE_NAMES[`${hx},${hy}`]}: resize`,
          });
          h.style.left = `${((hx + 1) / 2) * 100}%`;
          h.style.top = `${((hy + 1) / 2) * 100}%`;
          h.style.cursor = cursor;
          h.addEventListener('pointerdown', (e) =>
            this.onResizeDown(e, it.id, hx, hy)
          );
          out.push(h);
        }
      const del = el(
        'button',
        {
          type: 'button',
          title: 'Delete',
          'aria-label': `Delete the ${NAMES[it.kind]}`,
        },
        icon('trash', 16)
      );
      del.addEventListener('pointerdown', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.remove(it.id);
      });
      out.push(el('div', { class: 'fs-bar' }, del));
    }
    return out;
  }

  private focusItem(id: string) {
    requestAnimationFrame(() =>
      this.els.get(id)?.focus({ preventScroll: true })
    );
  }

  /* Typing ---------------------------------------------------------------- */

  private textInput(it: Item): HTMLTextAreaElement {
    const area = el('textarea', {
      class: 'fs-input',
      'aria-label': cap(NAMES[it.kind]),
      spellcheck: 'false',
      wrap: 'off',
    });
    area.value = it.text ?? '';
    area.addEventListener('pointerdown', (e) => e.stopPropagation());
    area.addEventListener('input', () => {
      it.text = area.value;
      this.refit(it);
      const page = this.pageOf(it.page);
      const node = this.els.get(it.id);
      if (page && node)
        Object.assign(node.style, {
          left: `${(it.cx - it.w / 2) * page.scale}px`,
          top: `${(it.cy - it.h / 2) * page.scale}px`,
          width: `${it.w * page.scale}px`,
          height: `${it.h * page.scale}px`,
        });
    });
    area.addEventListener('keydown', (e) => {
      // (the page's own keys don't see typing)
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.commitEdit();
        this.focusItem(it.id);
      }
    });
    area.addEventListener('blur', () => {
      if (this.editing === it.id) this.commitEdit();
    });
    return area;
  }

  private edit(id: string, fresh = false) {
    const it = this.find(id);
    if (!it || !isText(it.kind)) return;
    if (!fresh) this.remember();
    this.editStart = { text: it.text ?? '', fresh };
    this.editing = id;
    this.selected = id;
    this.overlay.refresh();
    requestAnimationFrame(() => {
      const area = this.els.get(id)?.querySelector('textarea');
      if (!area) return;
      area.focus({ preventScroll: true });
      area.setSelectionRange(area.value.length, area.value.length);
    });
  }

  /** Typing finished: an empty text box goes */
  private commitEdit() {
    const id = this.editing;
    if (!id) return;
    const it = this.find(id);
    const start = this.editStart;
    this.editing = null;
    this.editStart = null;
    if (it && !(it.text ?? '').trim()) {
      // (nothing typed: as if it was never placed, or removed)
      if (start?.fresh) {
        this.undoStack.pop();
        this.items = this.items.filter((i) => i !== it);
      } else this.items = this.items.filter((i) => i !== it);
      if (this.selected === id) this.selected = null;
      this.changed();
      this.refreshStyle();
      return;
    }
    // (unchanged: no step to undo)
    if (it && start && !start.fresh && start.text === it.text)
      this.undoStack.pop();
    this.overlay.refresh();
  }

  /* Pointer --------------------------------------------------------------- */

  private onItemDown(e: PointerEvent, id: string) {
    if (e.button !== 0) return;
    const it = this.find(id);
    const node = this.els.get(id);
    if (!it || !node) return;
    if (this.editing === id) return;
    e.preventDefault();
    this.select(id);
    node.focus({ preventScroll: true });
    const page = this.pageOf(it.page);
    if (!page) return;
    const turn = screenTurn(page.layer);
    const start = { x: e.clientX, y: e.clientY, cx: it.cx, cy: it.cy };
    let moved = false;
    node.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - start.x;
      const dy = m.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) {
        moved = true;
        this.remember();
      }
      const [lx, ly] = unturn(dx, dy, turn);
      it.cx = start.cx + lx / page.scale;
      it.cy = start.cy + ly / page.scale;
      this.clamp(it);
      this.paint(node, it, page.scale);
    };
    const end = () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', end);
      node.removeEventListener('pointercancel', end);
      this.drag = null;
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    this.drag = {
      cancel: () => {
        end();
        if (moved) this.undo();
      },
    };
  }

  private onResizeDown(e: PointerEvent, id: string, hx: number, hy: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const it = this.find(id);
    const page = it && this.pageOf(it.page);
    const handle = e.currentTarget as HTMLElement;
    if (!it || !page) return;
    const turn = screenTurn(page.layer);
    const start = { x: e.clientX, y: e.clientY, ...it };
    let moved = false;
    handle.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = m.clientX - start.x;
      const dy = m.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 2) return;
      if (!moved) {
        moved = true;
        this.remember();
      }
      // The movement on the page, then along the item's own sides
      const [px, py] = unturn(dx, dy, turn);
      const [lx, ly] = unturn(px / page.scale, py / page.scale, it.rot);
      const sw = hx ? Math.max(MIN_SIZE, start.w + hx * lx) / start.w : 0;
      const sh = hy ? Math.max(MIN_SIZE, start.h + hy * ly) / start.h : 0;
      // (its shape kept, as PDF.js keeps a signature's)
      const s = Math.max(sw, sh, MIN_SIZE / Math.min(start.w, start.h));
      it.w = start.w * s;
      it.h = start.h * s;
      // The opposite side stays put
      const ox = (hx * (it.w - start.w)) / 2;
      const oy = (hy * (it.h - start.h)) / 2;
      const a = rad(it.rot);
      it.cx = start.cx + ox * Math.cos(a) - oy * Math.sin(a);
      it.cy = start.cy + ox * Math.sin(a) + oy * Math.cos(a);
      this.clamp(it);
      const node = this.els.get(id);
      if (node) this.paint(node, it, page.scale);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      this.drag = null;
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    this.drag = {
      cancel: () => {
        end();
        if (moved) this.undo();
      },
    };
  }

  /** A press on a page while a tool is picked: a click places, a drag
   *  places it in the box drawn (signatures and marks) */
  private onPageDown(e: PointerEvent, layer: HTMLElement) {
    if (e.button !== 0 || !this.picked) return;
    if ((e.target as Element).closest?.('.fs-item')) return;
    // (finishing typing isn't placing another)
    if (this.editing) {
      this.commitEdit();
      return;
    }
    const kind = this.picked;
    if (isSig(kind) && !this.pending) return;
    const page = this.overlay.pages().find((p) => p.layer === layer);
    if (!page) return;
    e.preventDefault();
    this.hideGhost();
    const turn = screenTurn(layer);
    const a = this.toPage(page, e.clientX, e.clientY);
    const sx = e.clientX;
    const sy = e.clientY;
    let band: HTMLElement | null = null;
    let b = a;
    const sized = !isText(kind);
    layer.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!sized) return;
      if (!band && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return;
      b = this.toPage(page, m.clientX, m.clientY);
      if (!band) {
        band = el('div', { class: 'fs-band' });
        layer.append(band);
      }
      Object.assign(band.style, {
        left: `${Math.min(a.x, b.x) * page.scale}px`,
        top: `${Math.min(a.y, b.y) * page.scale}px`,
        width: `${Math.abs(b.x - a.x) * page.scale}px`,
        height: `${Math.abs(b.y - a.y) * page.scale}px`,
      });
    };
    const stop = () => {
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', up);
      layer.removeEventListener('pointercancel', cancel);
      band?.remove();
      this.drag = null;
    };
    const up = () => {
      stop();
      const box = band
        ? {
            x: Math.min(a.x, b.x),
            y: Math.min(a.y, b.y),
            w: Math.abs(b.x - a.x),
            h: Math.abs(b.y - a.y),
          }
        : null;
      this.place(kind, page.index, a.x, a.y, box, turn);
    };
    const cancel = () => stop();
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', cancel);
    this.drag = { cancel };
  }

  private place(
    kind: Kind,
    page: number,
    x: number,
    y: number,
    box: { x: number; y: number; w: number; h: number } | null,
    turn: number
  ) {
    const rot = (360 - turn) % 360;
    if (isSig(kind)) {
      if (!this.pending) return;
      this.placeSig(this.pending, page, box, x, y, turn);
      // (one signature per pick, as PDF.js's)
      this.setPicked(null);
      return;
    }
    if (isText(kind)) {
      const size = styles.textSize;
      const text = kind === 'date' ? new Date().toLocaleDateString() : '';
      const { w, h } = textBox(text, size);
      // Its first line's middle at the click, its left edge too
      const [ox, oy] = unturn(w / 2, h / 2 - (LINE * size) / 2, -rot);
      this.add(
        {
          id: crypto.randomUUID(),
          kind,
          page,
          cx: x + ox,
          cy: y + oy,
          w,
          h,
          rot,
          color: styles.textColor,
          size,
          text,
        },
        kind === 'text'
      );
      return;
    }
    let side = MARK_SIZE;
    let cx = x;
    let cy = y;
    if (box && box.w > 2 && box.h > 2) {
      side = Math.max(box.w, box.h);
      cx = box.x + box.w / 2;
      cy = box.y + box.h / 2;
    }
    this.add({
      id: crypto.randomUUID(),
      kind,
      page,
      cx,
      cy,
      w: side,
      h: side,
      rot,
      color: styles.markColor,
    });
  }

  /** While a signature (or a mark) is picked: where it would go */
  private onPageHover(e: PointerEvent, layer: HTMLElement) {
    const kind = this.picked;
    if (!kind || this.drag || isText(kind) || e.buttons) return;
    if ((e.target as Element).closest?.('.fs-item')) return this.hideGhost();
    const ink = isSig(kind)
      ? this.pending?.ink
      : isMark(kind)
        ? MARKS[kind]
        : null;
    const page = this.overlay.pages().find((p) => p.layer === layer);
    if (!ink || !page) return;
    const color = isSig(kind)
      ? (this.pending?.color ?? DEFAULT_INK)
      : styles.markColor;
    let h = isSig(kind) ? SIG_HEIGHT[kind] : MARK_SIZE;
    const b = inkBox(ink);
    let w = (h * b.w) / b.h;
    if (w > page.width * 0.9) {
      w = page.width * 0.9;
      h = (w * b.h) / b.w;
    }
    if (!this.ghost || this.ghost.parentElement !== layer) {
      this.hideGhost();
      this.ghost = el('div', { class: 'fs-ghost', 'aria-hidden': 'true' });
      this.ghost.append(inkView(ink, color));
      layer.append(this.ghost);
    }
    const p = this.toPage(page, e.clientX, e.clientY);
    const rot = (360 - screenTurn(layer)) % 360;
    Object.assign(this.ghost.style, {
      left: `${(p.x - w / 2) * page.scale}px`,
      top: `${(p.y - h / 2) * page.scale}px`,
      width: `${w * page.scale}px`,
      height: `${h * page.scale}px`,
      transform: rot ? `rotate(${rot}deg)` : '',
    });
  }

  private hideGhost() {
    this.ghost?.remove();
    this.ghost = null;
  }

  private cancelDrag() {
    this.drag?.cancel();
    this.drag = null;
  }

  /* Signature fields ------------------------------------------------------ */

  /** A signature field clicked on the page takes a signature, instead of
   *  pointing to Fill & Sign (the form layer's onSignature) */
  private watchShadow() {
    const root = this.host.viewer.shadow();
    if (!root || root === this.shadow) return;
    const onClick = (e: Event) => {
      if (!this.isActive() || this.disposed) return;
      const btn = (e.composedPath()[0] as Element)?.closest?.('.pwf-sign');
      if (!(btn instanceof HTMLElement)) return;
      e.preventDefault();
      e.stopPropagation();
      void this.chooseSig('signature', btn, this.fieldSpot(btn) ?? undefined);
    };
    // A press on the page away from what's selected leaves it
    const onDown = (e: Event) => {
      if (!this.isActive() || !this.selected) return;
      const inside = e
        .composedPath()
        .some(
          (n) => n instanceof HTMLElement && n.classList.contains('fs-item')
        );
      if (!inside) this.select(null);
    };
    root.addEventListener('click', onClick, true);
    root.addEventListener('pointerdown', onDown, true);
    this.shadow = root;
    this.offs.push(() => {
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('pointerdown', onDown, true);
    });
  }

  private fieldSpot(btn: HTMLElement): Spot | null {
    const wrap = btn.closest<HTMLElement>('.pwf-sig') ?? btn;
    const box = wrap.closest('.pwf-layer')?.parentElement;
    const layer = box?.querySelector<HTMLElement>(':scope > .fs-layer');
    const page = this.overlay.pages().find((p) => p.layer === layer);
    if (!page) return null;
    const r = wrap.getBoundingClientRect();
    const a = this.toPage(page, r.left, r.top);
    const b = this.toPage(page, r.right, r.bottom);
    const inset = 1;
    return {
      turn: screenTurn(page.layer),
      page: page.index,
      x: Math.min(a.x, b.x) + inset,
      y: Math.min(a.y, b.y) + inset,
      w: Math.abs(b.x - a.x) - 2 * inset,
      h: Math.abs(b.y - a.y) - 2 * inset,
    };
  }

  /* Keys ------------------------------------------------------------------ */

  isActive(): boolean {
    return !this.disposed && this.host.viewer.isShowing(this.host.tabId);
  }

  /** Escape leaves the tool picked; Delete, the arrows and Enter act on
   *  what's selected; Ctrl+Z undoes what was placed (before Done) */
  onKey(e: KeyboardEvent) {
    if (e.isComposing || this.busy) return;
    if (document.querySelector('.dlg-backdrop')) return;
    const target = (e.composedPath()[0] as HTMLElement) ?? null;
    if (isEditable(target)) return;
    const handled = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && e.key.toLowerCase() === 'z') {
      if (e.shiftKey ? this.redo() : this.undo()) handled();
      return;
    }
    if (mod || e.altKey) return;
    const popover = !!document.querySelector('#popover-layer .popover');
    if (e.key === 'Escape') {
      if (popover) return;
      if (this.drag) {
        this.cancelDrag();
        handled();
      } else if (this.picked) {
        this.setPicked(null);
        handled();
      } else if (this.selected) {
        const id = this.selected;
        this.select(null);
        this.els.get(id)?.blur();
        handled();
      }
      return;
    }
    if (popover) return;
    if (this.pending && e.key === 'Enter') {
      this.placeCentre(this.pending);
      handled();
      return;
    }
    const it = this.find(this.selected);
    const node = it && this.els.get(it.id);
    if (!it || !node || !e.composedPath().includes(node)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.remove(it.id);
      handled();
      return;
    }
    if (e.key === 'Enter' && isText(it.kind)) {
      this.edit(it.id);
      handled();
      return;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = arrows[e.key];
    if (!dir) return;
    const page = this.pageOf(it.page);
    // (one step to undo for a run of nudges)
    if (Date.now() - this.lastNudge > 800) this.remember();
    this.lastNudge = Date.now();
    const step = e.shiftKey ? 10 : 1;
    const [lx, ly] = unturn(
      dir[0] * step,
      dir[1] * step,
      page ? screenTurn(page.layer) : 0
    );
    it.cx += lx;
    it.cy += ly;
    this.clamp(it);
    if (page) this.paint(node, it, page.scale);
    handled();
  }

  /* The style panel ------------------------------------------------------- */

  /** Opens the style panel the first time there's something to style
   *  (unless another panel is open beside the document) */
  private showStyle() {
    if (this.styleShown) return;
    this.styleShown = true;
    const tabId = this.host.tabId;
    if (
      openSidePanelId(tabId) ||
      this.host.viewer.activePanel(tabId) ||
      document.getElementById('form-panel')
    )
      return;
    openSidePanel(tabId, PANEL);
  }

  private refreshStyle() {
    refreshSidePanel(this.host.tabId, PANEL);
  }

  renderStyle(): HTMLElement {
    const it = this.find(this.selected);
    const kind = it?.kind ?? this.picked;
    const root = el('div', { class: 'fs-style' });
    if (!kind) {
      root.append(
        el(
          'p',
          { class: 'tp-field tp-note' },
          'Select something you placed, or pick a tool in the toolbar, to change its style.'
        )
      );
      return root;
    }
    root.append(
      el(
        'h3',
        { class: 'tp-group-title' },
        it ? cap(NAMES[kind]) : `New ${NAMES[kind]}`
      )
    );
    if (isSig(kind) && !it) {
      root.append(
        el(
          'p',
          { class: 'tp-field tp-note' },
          'Its colour is chosen as you add it. Select it on the page to change it.'
        )
      );
      return root;
    }

    // Colour (a picture in more than one colour keeps its own)
    if (it?.ink?.image && !it.ink.image.tint)
      root.append(
        el(
          'p',
          { class: 'tp-field tp-note' },
          'This image has more than one colour, so it keeps its own colours.'
        )
      );
    else this.colourField(root, it, kind);

    // Text size
    if (isText(kind)) {
      const sid = `fs-size-${this.host.tabId}`;
      const range = el('input', {
        type: 'range',
        class: 'tp-range',
        id: sid,
        min: String(TEXT_MIN),
        max: String(TEXT_MAX),
        step: '1',
      });
      range.value = String(it?.size ?? styles.textSize);
      const out = el('output', { class: 'tp-range-value', for: sid });
      const show = () => (out.textContent = `${range.value} pt`);
      let first = true;
      range.addEventListener('input', () => {
        const size = Number(range.value);
        show();
        if (!it) {
          styles.textSize = size;
          return;
        }
        if (first) this.remember();
        first = false;
        it.size = size;
        this.refit(it);
        this.clamp(it);
        this.overlay.refreshPage(it.page);
      });
      range.addEventListener('change', () => (first = true));
      show();
      root.append(
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: sid }, 'Size'),
          el('span', { class: 'tp-range-row' }, range, out)
        )
      );
    }

    // A signature's description (its alternate text)
    if (it && isSig(kind)) {
      const did = `fs-desc-${this.host.tabId}`;
      const input = el('input', {
        type: 'text',
        class: 'pref-select tp-control tp-text',
        id: did,
        autocomplete: 'off',
      });
      input.value = it.description ?? '';
      const clear = el(
        'button',
        {
          type: 'button',
          class: 'fs-clear-desc',
          title: 'Clear description',
          'aria-label': 'Clear description',
        },
        icon('close', 14)
      );
      const update = el(
        'button',
        { type: 'button', class: 'pill-btn fs-update' },
        'Update'
      );
      const sync = () => {
        update.disabled = input.value === (it.description ?? '');
        clear.disabled = !input.value;
      };
      input.addEventListener('input', sync);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !update.disabled) update.click();
      });
      clear.addEventListener('click', () => {
        input.value = '';
        sync();
        input.focus();
      });
      update.addEventListener('click', () => {
        this.remember();
        it.description = input.value.trim();
        this.overlay.refreshPage(it.page);
        sync();
        this.say('Description updated');
      });
      sync();
      root.append(
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: did }, 'Description'),
          el('div', { class: 'fs-desc' }, input, clear),
          el('div', { class: 'fs-update-row' }, update)
        )
      );
    }
    return root;
  }

  /** The style panel's Colour: the selected item's, or the tool's */
  private colourField(root: HTMLElement, it: Item | undefined, kind: Kind) {
    const colour = () =>
      it ? it.color : isText(kind) ? styles.textColor : styles.markColor;
    const swatch = el('span', { class: 'tp-swatch' });
    const hex = el('span', { class: 'tp-color-hex' });
    const id = `fs-colour-${this.host.tabId}`;
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'pref-select tp-control tp-color',
        id,
        'aria-haspopup': 'dialog',
      },
      swatch,
      hex
    );
    const showColour = () => {
      swatch.style.background = colour();
      hex.textContent = colour().toUpperCase();
    };
    btn.addEventListener('click', () => {
      let first = true;
      const picker = colorPicker(colour(), (c) => {
        const value = normalizeHex(c) ?? c;
        if (it) {
          if (first) this.remember();
          first = false;
          it.color = value;
          this.overlay.refreshPage(it.page);
        } else if (isText(kind)) styles.textColor = value;
        else styles.markColor = value;
        showColour();
      });
      this.host.popover(btn, picker);
      picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
    });
    showColour();
    root.append(
      el(
        'div',
        { class: 'tp-field' },
        el('label', { class: 'tp-label', for: id }, 'Colour'),
        btn
      )
    );
  }

  /* Done ------------------------------------------------------------------ */

  private busyState(text: string | null) {
    this.busy = !!text;
    this.run.classList.toggle('is-busy', !!text);
    if (text) this.run.setAttribute('aria-busy', 'true');
    else this.run.removeAttribute('aria-busy');
    this.runLabel.textContent = text ?? 'Done';
    this.runBar.classList.toggle('is-indeterminate', !!text);
  }

  /** What's placed goes into the document (and it's flattened, if asked):
   *  one change, undone with Ctrl+Z. Then the tool closes, unless `stay`
   *  (saving while it's open: what's placed is added, not flattened, and
   *  the tool carries on) or `leaving` (the caller closes it). */
  private async done(
    how: { stay?: boolean; leaving?: boolean } = {}
  ): Promise<boolean> {
    if (this.busy) return false;
    this.commitEdit();
    this.cancelDrag();
    const items = this.items.filter(
      (i) => !isText(i.kind) || (i.text ?? '').trim()
    );
    const flatten = this.flatten && !how.stay;
    if (!items.length && !flatten) {
      if (!how.stay && !how.leaving) this.host.close();
      return true;
    }
    this.busyState(flatten ? 'Flattening…' : 'Adding…');
    const marks = items.map((i) =>
      isMark(i.kind) ? { ...i, ink: MARKS[i.kind] } : i
    );
    const sizes = this.host.pageSizes();
    const doneText = flatten
      ? 'Flattened signatures and fields'
      : items.length === 1
        ? `Added the ${NAMES[items[0].kind]}`
        : `Added ${items.length} items`;
    const ok = await this.host.apply(
      async (bytes) => {
        const doc = await readDoc(bytes, flatten);
        await writeItems(doc, marks, sizes);
        return toArrayBuffer(
          flatten ? await flattenDoc(doc) : await doc.save()
        );
      },
      doneText,
      flatten ? "Couldn't flatten the document" : "Couldn't add what you placed"
    );
    if (this.disposed) return ok;
    this.busyState(null);
    if (!ok) return false;
    this.items = [];
    this.undoStack = [];
    this.redoStack = [];
    this.selected = null;
    this.changed();
    if (!how.stay && !how.leaving) this.host.close();
    return true;
  }

  /** Closing with what's placed not added yet */
  async canClose(): Promise<boolean> {
    if (this.busy) return false;
    this.commitEdit();
    if (!this.items.length) return true;
    const answer = await this.host.ask(
      'Add what you placed?',
      "What you placed on the pages isn't in the document yet.",
      [
        { label: 'Discard', value: 'discard', kind: 'quiet' },
        { label: 'Keep editing', value: 'keep', kind: 'secondary' },
        { label: 'Add', value: 'add', kind: 'primary' },
      ],
      'keep'
    );
    if (answer === 'discard') {
      this.items = [];
      return true;
    }
    if (answer === 'add') return this.done({ leaving: true });
    return false;
  }

  /** Saving, printing or exporting while it's open: what's placed goes
   *  into the document first (added, not flattened), and the tool carries
   *  on */
  async beforeExport(): Promise<void> {
    if (this.disposed || this.busy) return;
    this.commitEdit();
    if (this.items.length) await this.done({ stay: true });
  }

  private async closeTool() {
    if (await this.canClose()) if (!this.disposed) this.host.close();
  }

  private say(text: string) {
    this.live.textContent = '';
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => (this.live.textContent = text), 50);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.sayTimer);
    if (this.flyout) closePopover(this.flyout);
    this.cancelDrag();
    this.hideGhost();
    for (const off of this.offs) off();
    this.offs = [];
    this.overlay.destroy();
    this.els.clear();
    if (instances.get(this.host.tabId) === this)
      instances.delete(this.host.tabId);
    setQuickMode(this.host.tabId, null);
    closeSidePanel(this.host.tabId, PANEL);
    // (its rail button goes)
    refreshSidePanel(this.host.tabId);
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Closes the app's popover holding this (host.popover has no close: a
 *  press outside it closes it) */
function closePopover(content: HTMLElement) {
  if (!content.isConnected) return;
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, composed: true })
  );
}

// The style of what's selected (or of the tool picked), beside the
// document, while Fill & Sign is open in the tab
registerSidePanel({
  id: PANEL,
  label: 'Annotation style',
  replaces: 'annotation-panel',
  icon: 'style',
  available: (tabId) => instances.has(tabId),
  render: (tabId) => instances.get(tabId)?.renderStyle() ?? el('div', {}),
});

// Before the app's own keys (this module is loaded before app.ts runs):
// Escape, Delete, the arrows and Ctrl+Z are Fill & Sign's while it's open
window.addEventListener(
  'keydown',
  (e) => {
    for (const inst of instances.values())
      if (inst.isActive()) return inst.onKey(e);
  },
  true
);

const tool: CustomTool = {
  id: 'sign-pdf',
  mount(host: CustomToolHost): MountedTool {
    instances.get(host.tabId)?.dispose();
    const inst = new FillSign(host);
    void importOldSignatures().then(() => inst.refreshSaved());
    instances.set(host.tabId, inst);
    refreshSidePanel(host.tabId);
    host.onBeforeExport(() => inst.beforeExport());
    return {
      el: inst.el,
      dispose: () => inst.dispose(),
      canClose: () => inst.canClose(),
    };
  },
};

export default tool;
