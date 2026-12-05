/**
 * Annotate & draw (BentoPDF's PDF Editor, `edit-pdf`) on Paperwing's own
 * viewer. BentoPDF's page mounts a second EmbedPDF viewer with its own
 * toolbars; Paperwing's viewer is the same EmbedPDF, so every tool is
 * already there as a viewer command (review/tool-audit/PLACEMENT.md,
 * "Annotate & draw"):
 * - the floating toolbar switches to the full set: Select, Hand, then a
 *   menu per group (Markup, Draw, Text, Comment, More, Measure);
 * - the style of the selected annotation or the tool picked is the right
 *   panel's Annotation style (opened with the tool), with Find text,
 *   Comments, Page thumbnails, Bookmarks and the Redactions panel beside
 *   it, as today;
 * - the left panel has the hint and the measuring aids (snap, magnifier).
 * Annotations go into the open document as they're added (unsaved, Undo);
 * Paperwing's Save saves them (see edit-pdf-save.ts for what BentoPDF does
 * to the file as it saves).
 */
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import type { IconName } from '../../icons';
import { el } from '../dom';
import { menuList, quickButton } from './edit-menu';
import { installRedactionTracking } from './edit-pdf-save';

interface Tool {
  id: string;
  label: string;
  icon: IconName;
  /** The viewer command that starts it */
  command: string;
  /** It stays picked until Select (a mode); else it's done at once (a
   *  dialog, a link on the selected text) */
  sticky?: boolean;
}

interface Group {
  id: string;
  /** The toolbar button's name */
  label: string;
  tools: Tool[];
}

const GROUPS: Group[] = [
  {
    id: 'markup',
    label: 'Markup',
    tools: [
      {
        id: 'highlight',
        label: 'Highlight',
        icon: 'highlight',
        command: 'annotation:add-highlight',
        sticky: true,
      },
      {
        id: 'strikeout',
        label: 'Strikethrough',
        icon: 'strikethrough',
        command: 'annotation:add-strikeout',
        sticky: true,
      },
      {
        id: 'underline',
        label: 'Underline',
        icon: 'underline',
        command: 'annotation:add-underline',
        sticky: true,
      },
      {
        id: 'squiggly',
        label: 'Squiggly',
        icon: 'squiggly',
        command: 'annotation:add-squiggly',
        sticky: true,
      },
    ],
  },
  {
    id: 'draw',
    label: 'Draw',
    tools: [
      {
        id: 'ink',
        label: 'Freehand',
        icon: 'draw',
        command: 'annotation:add-ink',
        sticky: true,
      },
      {
        id: 'marker',
        label: 'Highlighter pen',
        icon: 'marker',
        command: 'annotation:add-ink-highlighter',
        sticky: true,
      },
      {
        id: 'rectangle',
        label: 'Rectangle',
        icon: 'rectangle',
        command: 'annotation:add-rectangle',
        sticky: true,
      },
      {
        id: 'oval',
        label: 'Oval',
        icon: 'oval',
        command: 'annotation:add-circle',
        sticky: true,
      },
      {
        id: 'line',
        label: 'Line',
        icon: 'line',
        command: 'annotation:add-line',
        sticky: true,
      },
      {
        id: 'arrow',
        label: 'Arrow',
        icon: 'arrow',
        command: 'annotation:add-arrow',
        sticky: true,
      },
      {
        id: 'polygon',
        label: 'Polygon',
        icon: 'polygon',
        command: 'annotation:add-polygon',
        sticky: true,
      },
      {
        id: 'polyline',
        label: 'Polyline',
        icon: 'polyline',
        command: 'annotation:add-polyline',
        sticky: true,
      },
    ],
  },
  {
    id: 'text',
    label: 'Text',
    tools: [
      {
        id: 'text',
        label: 'Add text',
        icon: 'text',
        command: 'annotation:add-text',
        sticky: true,
      },
      {
        id: 'callout',
        label: 'Callout',
        icon: 'callout',
        command: 'annotation:add-callout',
        sticky: true,
      },
    ],
  },
  {
    id: 'comment',
    label: 'Comment',
    tools: [
      {
        id: 'note',
        label: 'Note',
        icon: 'comment',
        command: 'annotation:add-comment',
        sticky: true,
      },
      {
        id: 'stamp',
        label: 'Stamp',
        icon: 'stamp',
        command: 'annotation:add-stamp',
        sticky: true,
      },
    ],
  },
  {
    id: 'more',
    label: 'More',
    tools: [
      {
        id: 'insert',
        label: 'Insert text',
        icon: 'caret',
        command: 'annotation:add-insert-text',
        sticky: true,
      },
      {
        id: 'replace',
        label: 'Replace text',
        icon: 'replaceText',
        command: 'annotation:add-replace-text',
        sticky: true,
      },
      {
        id: 'link',
        label: 'Link',
        icon: 'link',
        command: 'annotation:add-link',
      },
      {
        id: 'redact',
        label: 'Redact',
        icon: 'redact',
        command: 'redaction:redact',
        sticky: true,
      },
    ],
  },
  {
    id: 'measure',
    label: 'Measure',
    tools: [
      {
        id: 'calibrate',
        label: 'Calibrate',
        icon: 'crosshair',
        command: 'measurement:calibrate',
        sticky: true,
      },
      {
        id: 'set-scale',
        label: 'Set scale',
        icon: 'ruler',
        command: 'measurement:set-scale',
      },
      {
        id: 'scale-area',
        label: 'Scale area',
        icon: 'scaleArea',
        command: 'measurement:scale-area',
        sticky: true,
      },
      {
        id: 'distance',
        label: 'Distance',
        icon: 'distance',
        command: 'annotation:add-distance',
        sticky: true,
      },
      {
        id: 'perimeter',
        label: 'Perimeter',
        icon: 'polygon',
        command: 'annotation:add-perimeter',
        sticky: true,
      },
      {
        id: 'area',
        label: 'Area',
        icon: 'area',
        command: 'annotation:add-area',
        sticky: true,
      },
    ],
  },
];

const groupOf = (toolId: string) =>
  GROUPS.find((g) => g.tools.some((t) => t.id === toolId));
const toolById = (toolId: string) =>
  GROUPS.flatMap((g) => g.tools).find((t) => t.id === toolId);

/** The tool each group's button stands for (the last one picked) */
const lastInGroup = new Map<string, string>();
const shownTool = (g: Group) =>
  g.tools.find((t) => t.id === lastInGroup.get(g.id)) ?? g.tools[0];

/* The measuring aids (BentoPDF's Snap menu and Magnifier toggle). The
   viewer keeps them per document in localStorage under
   "measurement:snap:<document id>" and reads them when measuring starts
   on that document (its toolbar's own buttons, which Paperwing doesn't
   show, are the only other way in). */
type Snap = {
  enabled: boolean;
  loupe: boolean;
  path: boolean;
  endpoint: boolean;
  midpoint: boolean;
  intersection: boolean;
};
const SNAP_DEFAULT: Snap = {
  enabled: true,
  loupe: true,
  path: true,
  endpoint: true,
  midpoint: true,
  intersection: true,
};
const SNAP_PREF = 'paperwing:measure-aids';

function readSnap(): Snap {
  try {
    return { ...SNAP_DEFAULT, ...JSON.parse(localStorage.getItem(SNAP_PREF)!) };
  } catch {
    return { ...SNAP_DEFAULT };
  }
}

class AnnotateDraw {
  readonly el: HTMLElement;
  /** The picked tool (null: selecting, or the hand) */
  private active: string | null = null;
  /** A command was run for this tool: the viewer's next tool is it */
  private pending: string | null = null;
  private offs: (() => void)[] = [];
  private snap = readSnap();

  constructor(private host: CustomToolHost) {
    const v = host.viewer;
    installRedactionTracking(v);
    this.el = this.render();
    this.offs.push(
      v.onActiveTool((tabId, toolId) => {
        if (tabId !== host.tabId) return;
        if (toolId) {
          this.active = this.pending ?? this.active ?? toolId;
        } else if (
          this.active &&
          toolById(this.active)?.command.startsWith('annotation:')
        ) {
          this.active = null;
        }
        this.pending = null;
        refreshQuickMode(host.tabId);
      }),
      v.onMode((tabId) => {
        if (tabId === host.tabId) refreshQuickMode(host.tabId);
      }),
      host.onDocChanged(() => {
        // A new viewer document: its measuring aids start from ours
        this.active = null;
        this.writeSnap();
        refreshQuickMode(host.tabId);
      })
    );
    this.writeSnap();
    setQuickMode(host.tabId, this.quickMode());
    // The style of what's picked or selected, beside the document
    if (!v.activePanel(host.tabId)) v.toggleStyles(host.tabId);
  }

  private quickMode(): QuickMode {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    return {
      id: 'edit-pdf',
      label: 'Annotate & draw',
      tools: [
        { id: 'hand', label: 'Hand', icon: 'hand', key: 'H' },
        ...GROUPS.map((g) => {
          const t = shownTool(g);
          return { id: g.id, label: g.label, icon: t.icon };
        }),
      ],
      active: () => {
        if (v.mode(tabId) === 'hand') return 'hand';
        return this.active ? (groupOf(this.active)?.id ?? null) : null;
      },
      pick: (id) => this.pick(id),
      close: () => this.host.close(),
    };
  }

  private pick(id: string | null) {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    if (id === null) return this.toSelect();
    if (id === 'hand') {
      this.toSelect();
      v.setMode(tabId, 'hand');
      return refreshQuickMode(tabId);
    }
    const g = GROUPS.find((x) => x.id === id);
    if (!g) return;
    const anchor = quickButton(g.label);
    const menu = menuList(
      g.label,
      g.tools.map((t) => ({
        label: t.label,
        icon: t.icon,
        checked: shownTool(g).id === t.id,
        onPick: () => this.use(g, t),
      }))
    );
    if (anchor) {
      this.host.popover(anchor, menu);
      menu.querySelector<HTMLElement>('.is-checked, .menu-item')?.focus();
    } else this.use(g, shownTool(g));
  }

  private use(g: Group, t: Tool) {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    lastInGroup.set(g.id, t.id);
    if (v.mode(tabId) !== 'select') v.setMode(tabId, 'select');
    if (this.active && this.active !== t.id) v.setTool(tabId, null);
    if (t.sticky) {
      this.pending = t.id;
      this.active = t.id;
    }
    v.command(tabId, t.command);
    if (t.id === 'redact' && v.activePanel(tabId)?.id !== 'redaction-panel')
      v.toggleSidebar(tabId, 'redaction-panel');
    // (the button now shows this tool)
    setQuickMode(tabId, this.quickMode());
  }

  private toSelect() {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    this.active = null;
    this.pending = null;
    v.setTool(tabId, null);
    v.setMode(tabId, 'select');
    refreshQuickMode(tabId);
  }

  /** Escape leaves the picked tool (the shell does it for annotation
   *  tools; this covers the hand and the measuring modes) */
  onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    if (
      t &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ''))
    )
      return;
    if (document.querySelector('.popover, .dlg-backdrop')) return;
    const v = this.host.viewer;
    if (this.active || v.mode(this.host.tabId) !== 'select') this.toSelect();
  }

  isFront() {
    return this.host.viewer.isShowing(this.host.tabId);
  }

  private writeSnap() {
    try {
      localStorage.setItem(SNAP_PREF, JSON.stringify(this.snap));
      const id = this.host.viewer
        .cap('document-manager')
        .getActiveDocumentId?.();
      if (id && this.isFront())
        localStorage.setItem(
          `measurement:snap:${id}`,
          JSON.stringify(this.snap)
        );
    } catch {
      /* storage full or off: the viewer's defaults (all on) stay */
    }
  }

  private render(): HTMLElement {
    const check = (
      key: keyof Snap,
      label: string,
      hint?: string,
      dependsOnSnap = false
    ) => {
      const input = el('input', { type: 'checkbox' });
      input.checked = this.snap[key];
      const sync = () => (input.disabled = dependsOnSnap && !this.snap.enabled);
      input.addEventListener('change', () => {
        this.snap[key] = input.checked;
        this.writeSnap();
        for (const fn of syncs) fn();
      });
      syncs.push(sync);
      return el(
        'label',
        { class: 'tp-field tp-check' },
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, label),
          hint && el('span', { class: 'tp-hint' }, hint)
        ),
        input
      );
    };
    const syncs: (() => void)[] = [];
    const body = el(
      'div',
      { class: 'tp-body' },
      el(
        'p',
        { class: 'tp-field tp-note' },
        'Pick a tool in the toolbar, then use it on the page.'
      ),
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'Measuring'),
        check('enabled', 'Snap', 'Measurements snap to the drawing.'),
        check('path', 'Snap to paths', undefined, true),
        check('endpoint', 'Snap to endpoints', undefined, true),
        check('midpoint', 'Snap to midpoints', undefined, true),
        check('intersection', 'Snap to intersections', undefined, true),
        check(
          'loupe',
          'Magnifier',
          'A close-up beside the pointer as you measure.'
        )
      )
    );
    for (const fn of syncs) fn();
    return el('div', { class: 'tp' }, body);
  }

  dispose() {
    for (const off of this.offs) off();
    setQuickMode(this.host.tabId, null);
    const v = this.host.viewer;
    v.setTool(this.host.tabId, null);
    if (v.mode(this.host.tabId) !== 'select')
      v.setMode(this.host.tabId, 'select');
  }
}

const instances = new Map<string, AnnotateDraw>();

// Before the app's own keys (this module loads before app.ts runs)
window.addEventListener(
  'keydown',
  (e) => {
    for (const inst of instances.values()) if (inst.isFront()) inst.onKey(e);
  },
  true
);

const tool: CustomTool = {
  id: 'edit-pdf',
  mount(host: CustomToolHost): MountedTool {
    instances.get(host.tabId)?.dispose();
    const inst = new AnnotateDraw(host);
    instances.set(host.tabId, inst);
    return {
      el: inst.el,
      dispose: () => {
        inst.dispose();
        if (instances.get(host.tabId) === inst) instances.delete(host.tabId);
      },
    };
  },
};

export default tool;
