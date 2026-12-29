/**
 * Fields put on the open document's pages before they're written into it:
 * what Prepare a form (form-creator.ts) and Request signature
 * (request-signature.ts) share. Each has its own left panel and its own
 * things to place; from here come
 * - the floating toolbar with them; pick one, then click or drag on the page
 * - the fields on the page (form-creator-page.ts): select, move, resize,
 *   line up, copy, paste, delete, by mouse and keys, with Undo and Redo
 * - the right panel "Form fields": the list and the selected field's
 *   properties (form-creator-props.ts)
 * - reading the document's own fields to be edited (form-creator-load.ts),
 *   and writing them all into it (buildForm), as one Undo step
 */
import './form-creator.css';
import type { CustomToolHost, MountedTool } from '../custom';
import type { ToolPanel } from '../panel';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import {
  TYPES,
  isSquare,
  minSize,
  newField,
  syncLinked,
  takesScripts,
  type FieldType,
  type PrepField,
} from './form-creator-model';
import {
  buildForm,
  chosenOf,
  exportOf,
  drawBarcode,
  loadBwip,
  type BuildField,
  type BuildOptions,
  type TabOrder,
} from './form-creator-build';
import { calculateScript } from './form-creator-scripts';
import { actionKeys, renameInActions } from './form-creator-actions';
import { tabSort } from '../../tab-order';
import { checkedBoxes, type DataField } from '../../form-data';
import {
  exportFormData,
  mergeFormData,
  orderDialog,
  pickFormData,
} from '../../form-dialogs';
import { loadForm, type LoadedForm } from './form-creator-load';
import {
  FieldLayer,
  type FieldCue,
  type GridOptions,
  type SelectMode,
} from './form-creator-page';
import { unturnDelta } from '../page-overlay';
import { PropsPanel } from './form-creator-props';

const PANEL_ID = 'form-prepare';

/** What the shell may offer beyond CustomToolHost (see the notes file):
 *  open a PDF in a new tab and carry on with this tool there */
export type HostExtras = CustomToolHost & {
  openNewWithTool?: (file: File, message?: string) => Promise<void>;
};

/** Something that can be placed: a field type, or a use of one */
export interface FieldPick {
  id: string;
  type: FieldType;
  label: string;
  icon: IconName;
  /** Always on the toolbar (the rest are under More) */
  primary?: boolean;
  /** A row of its own in the panel */
  wide?: boolean;
  /** A new one's size, in points (else its type's) */
  size?: { width: number; height: number };
}

/** Where the page was clicked (no size), or the box dragged out */
export interface PlacedBox {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export type { FieldCue };

let uid = 0;
export const nextId = () => `ffc${++uid}`;

/** Fields copied (Ctrl+C), to paste in this document or another */
let clipboard: PrepField[] = [];

/** Fields on their way from one tool to another in the same tab (Prepare a
 *  form to Request signature), not in the document yet: what was being
 *  prepared (JSON), by tab */
const handedOver = new Map<string, { state: string; dirty: boolean }>();

/** One step of the tool's own Undo: what's being prepared, as it was
 *  (JSON), and what was selected */
interface PrepStep {
  state: string;
  selection: string[];
  primary: string | null;
  label: string;
}

/** Typing in a box: keys are the box's */
function isEditable(t: Element | null): boolean {
  return (
    !!t &&
    ((t as HTMLElement).isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) ||
      !!t.closest?.('select, [contenteditable="true"]'))
  );
}

/** A number for each box typed in (to tell one box's typing from
 *  another's) */
const boxIds = new WeakMap<Element, number>();
let boxCount = 0;
function boxId(el: Element): number {
  let n = boxIds.get(el);
  if (n === undefined) boxIds.set(el, (n = ++boxCount));
  return n;
}

/** How the fields are written, when there's more to it than that */
interface ApplyHow {
  /** Even with nothing changed */
  always?: boolean;
  /** The panel's button meanwhile, what's said when it's done ('': nothing)
   *  and when it fails */
  busy?: string;
  done?: string;
  failed?: string;
  /** The first thing done to the document */
  start?: (bytes: ArrayBuffer) => Promise<ArrayBuffer>;
  /** The last thing done to the document before it's saved */
  finish?: BuildOptions['finish'];
  /** What was made, before it's shown; throwing leaves the document as it
   *  was */
  made?: (bytes: ArrayBuffer) => Promise<void>;
}

/** A field's settings for whoever signs it (its widgets share them) */
const SIGNER_KEYS = ['role', 'signer', 'hint', 'when', 'group'] as const;

/**
 * The fields as they are here, with the document's that aren't: `read` from
 * it, on added pages or under names not known before. One more place of a
 * field that's here (its page was copied) is linked to it.
 */
export function withAdded(
  here: PrepField[],
  read: PrepField[],
  known: ReadonlySet<string>,
  added: (page: number) => boolean
): PrepField[] {
  const all = [...here];
  for (const f of read) {
    if (known.has(f.name) && !added(f.pageIndex)) continue;
    // (links are numbered anew each time the document is read)
    if (f.linkId) f.linkId = `added:${f.name}`;
    const same = here.filter((o) => o.name === f.name && o.type === f.type);
    if (same.length) {
      for (const k of SIGNER_KEYS)
        if (same[0][k] !== undefined) Object.assign(f, { [k]: same[0][k] });
      if (f.type !== 'radio') {
        const linkId = same[0].linkId ?? `added:${f.name}`;
        for (const o of [...same, f]) o.linkId = linkId;
      }
    }
    all.push(f);
  }
  return all;
}

export abstract class FieldEditor {
  readonly el = document.createElement('div');
  protected fields: PrepField[] = [];
  protected selectedId: string | null = null;
  /** Every field selected (the one whose properties show among them) */
  protected selection = new Set<string>();
  /** Undo and Redo of what's done here before Apply (Apply itself, and
   *  what's done after it, is the document's own Undo) */
  protected undoSteps: PrepStep[] = [];
  protected redoSteps: PrepStep[] = [];
  /** What's being prepared now (JSON), and as it was read from the
   *  document (nothing to apply when it's that again) */
  protected current = '';
  protected baseline = '';
  /** The last step's kind and when, so typing in one box (or a run of
   *  nudges) is one step */
  protected lastKey = '';
  protected recordQueued: { key: string; label: string } | null = null;
  protected picked: string | null = null;
  protected dirty = false;
  protected busy = false;
  protected applying = false;
  protected disposed = false;
  protected loadGen = 0;
  /** What another tool handed over, until the document has been read */
  private given: { state: string; dirty: boolean } | null = null;
  /** Its fields went to another tool: nothing to discard */
  private gone = false;
  /** Names of the document's fields read into the list */
  protected extracted = new Set<string>();
  /** What was read from the document (null: it couldn't be) */
  protected loaded: LoadedForm | null = null;
  /** It couldn't be, as it's password-protected */
  protected locked = false;
  /** The document's other fields' names */
  protected reserved = new Set<string>();
  protected docRadioGroups = new Set<string>();
  protected counter = 0;
  protected layer: FieldLayer | null = null;
  protected props: PropsPanel | null = null;
  protected panel: ToolPanel | null = null;
  protected clearBtn: HTMLButtonElement | null = null;
  protected barcodes = new Map<string, string | null>();
  /** The calculated fields' names, in the order they're worked out (the
   *  form's /CO), and whether it was changed here */
  protected calcOrderNames: string[] = [];
  protected calcOrderChanged = false;
  /** The pages' tab order (null: they differ), and whether it was set
   *  here (Apply writes it only then) */
  protected tabOrderValue: TabOrder | null = '';
  protected tabOrderChanged = false;
  protected showTabNumbers = false;
  protected bwip: Awaited<ReturnType<typeof loadBwip>> | null = null;
  protected offDoc: () => void;

  constructor(protected host: HostExtras) {
    this.el.className = 'ffc-left';
    const offs = [
      host.onDocChanged((places) => this.docChanged(places)),
      host.onBeforePages(async () => void (await this.beforePages())),
    ];
    this.offDoc = () => offs.forEach((off) => off());
  }

  /** Starts: on the open document, or with what the tool shows when there's
   *  none (once the tool is made: it draws its own panel) */
  start(): this {
    if (this.host.isBlank()) this.showBlank();
    else this.startEditing();
    return this;
  }

  // ---- what each tool has of its own ----

  /** The tool's id and name (its toolbar, its questions) */
  protected abstract readonly toolId: string;
  protected abstract readonly toolName: string;
  /** What can be placed, in order: the toolbar's (a few `primary`) */
  protected abstract picks(): FieldPick[];
  /** The left panel, drawn into `el`: `panel` is its options and button */
  protected abstract drawEditPanel(): void;
  /** Nothing is open */
  protected showBlank(): void {}
  /** A new field, as its pick has it */
  protected prepare(_f: PrepField, _pick: FieldPick): void {}
  /** What's shown in a field that's still empty (undefined: as it will
   *  look in the PDF) */
  protected cue(_f: PrepField): FieldCue | undefined {
    return undefined;
  }
  /** A * by the field: it has to be filled in */
  protected starred(_f: PrepField): boolean {
    return false;
  }
  /** Whose it is, by their colour */
  protected tint(_f: PrepField): string | undefined {
    return undefined;
  }
  /** What the tool sets for the fields selected, over their properties */
  protected lead(_fields: PrepField[]): HTMLElement[] {
    return [];
  }
  /** A field has another name now */
  protected fieldRenamed(_from: string, _to: string): void {}
  /** Whether the panel's button works, and why not */
  protected runState(): { disabled: boolean; title: string } {
    return {
      disabled: !this.dirty || this.busy,
      title: this.dirty
        ? ''
        : this.fields.length
          ? 'Nothing to apply yet'
          : 'Add a field first',
    };
  }
  /** The document's pages are about to be moved, added or removed: what
   *  isn't applied yet can go into it first. What doesn't stays here, on its
   *  page (docChanged) */
  protected beforePages(): Promise<unknown> | void {}
  /** The document was read (`loaded`, `locked`) */
  protected wasLoaded(): void {}

  get tabId(): string {
    return this.host.tabId;
  }

  editing(): boolean {
    return !!this.layer;
  }

  /** The fields and what's selected, as data (for the tests) */
  inspect() {
    return JSON.parse(
      JSON.stringify({
        fields: this.fields,
        selected: this.selectedId,
        selection: [...this.selection],
        dirty: this.dirty,
        undo: this.undoSteps.map((x) => x.label),
        redo: this.redoSteps.map((x) => x.label),
      })
    ) as {
      fields: PrepField[];
      selected: string | null;
      selection: string[];
      dirty: boolean;
      undo: string[];
      redo: string[];
    };
  }

  panelEl(): HTMLElement {
    return this.props?.el ?? document.createElement('div');
  }

  // ---- preparing the form on the open document ----

  protected startEditing() {
    this.given = handedOver.get(this.tabId) ?? null;
    handedOver.delete(this.tabId);
    if (this.given) this.restore(this.given.state);
    this.drawEditPanel();
    this.props = new PropsPanel({
      fields: () => this.fields,
      selected: () => this.selected(),
      choose: (id, toggle) => {
        const f = this.fields.find((x) => x.id === id);
        this.select(id, toggle ? 'toggle' : 'only');
        if (f && !toggle) this.host.goToPage(f.pageIndex + 1);
      },
      changed: (f, redraw, label) => this.changed(f, redraw, label),
      remove: (f) => this.remove(f),
      selectedFields: () => this.selectedFields(),
      arrange: (how) => this.arrange(how),
      removeSelected: () => this.removeSelected(),
      pageSize: (i) => this.host.pageSizes()[i] ?? { width: 612, height: 792 },
      pageCount: () =>
        this.host.pageCount() || this.host.pageSizes().length || 1,
      currentPage: () => Math.max(0, this.host.currentPage() - 1),
      nameError: (f, name) => this.nameError(f, name),
      radioGroups: (f) => this.radioGroupsFor(f),
      popover: (a, c) => this.host.popover(a, c),
      ordered: () => this.ordered(),
      tabOrder: () => this.tabOrderValue,
      setTabOrder: (o) => this.setTabOrder(o),
      tabNumbers: () => this.showTabNumbers,
      setTabNumbers: (on) => {
        this.showTabNumbers = on;
        this.layer?.refresh();
      },
      move: (f, dir) => this.move(f, dir),
      renamed: (from, to) => {
        this.calcOrderNames = this.calcOrderNames.map((n) =>
          n === from ? to : n
        );
        // (actions that show, hide, reset or submit it follow)
        renameInActions(this.fields, from, to);
        this.fieldRenamed(from, to);
      },
      fieldNames: (f) => this.fieldNames(f),
      allFieldNames: () => this.allFieldNames(),
      calcOrder: () => void this.openCalcOrder(),
      starred: (f) => this.starred(f),
      tint: (f) => this.tint(f),
      lead: (fields) => this.lead(fields),
    });
    this.layer = new FieldLayer(this.host.viewer, this.tabId, {
      fields: () => this.fields,
      selected: () => this.selectedId,
      isSelected: (id) => this.selection.has(id),
      selectedIds: () => [...this.selection],
      picked: () => this.picked,
      cue: (f) => this.cue(f),
      starred: (f) => this.starred(f),
      tint: (f) => this.tint(f),
      select: (id, mode) => this.select(id, mode),
      place: (id, page, box) => this.place(id, page, box),
      moved: (group) => {
        this.dirty = true;
        this.record(group.length > 1 ? 'Move fields' : 'Move field');
        this.props?.syncPosition();
        this.syncButtons();
      },
      grid: () => this.grid(),
      barcode: (format, value) => this.barcode(format, value),
      tabNumber: (id) =>
        this.showTabNumbers ? this.tabNumbers().get(id) : undefined,
    });
    instances.set(this.tabId, this);
    setQuickMode(this.tabId, this.quickMode());
    this.props.update();
    openSidePanel(this.tabId, PANEL_ID);
    void this.load();
    void loadBwip()
      .then((b) => {
        this.bwip = b;
        if (!this.disposed) this.layer?.refresh();
      })
      .catch(() => {});
  }

  // ---- the left panel's parts ----

  /** Buttons for what can be placed, two to a row, under their title */
  protected pickGrid(title: string | null, picks: FieldPick[]): HTMLElement {
    const buttons = picks.map((p) => {
      const b = el(
        'button',
        { type: 'button', class: 'tp-tool-btn', 'aria-pressed': 'false' },
        icon(p.icon, 16),
        el('span', {}, p.label)
      );
      b.dataset.type = p.id;
      if (p.wide) b.classList.add('is-wide');
      b.addEventListener('click', () =>
        this.pick(this.picked === p.id ? null : p.id)
      );
      return b;
    });
    return el(
      'div',
      { class: 'tp-field' },
      title ? el('span', { class: 'tp-label' }, title) : null,
      el('div', { class: 'tp-tool-grid' }, ...buttons)
    );
  }

  /** Clear all fields */
  protected clearButton(): HTMLButtonElement {
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'quiet-btn ffc-clear';
    clear.textContent = 'Clear all fields';
    clear.addEventListener('click', () => void this.clearAll());
    this.clearBtn = clear;
    return clear;
  }

  /** How many fields there are */
  protected countLine(): HTMLElement {
    this.countEl = el('p', { class: 'tp-hint ffc-count' });
    return el('div', { class: 'tp-field' }, this.countEl);
  }

  protected tips(...tips: string[]): HTMLElement {
    return el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, 'Tips'),
      el('ul', { class: 'tp-tips' }, ...tips.map((t) => el('li', {}, t)))
    );
  }

  /** The panel's changes followed (the grid drawn again, its button kept
   *  in step), and its parts put back by `wire` when Reset draws it again */
  protected followPanel(wire: () => void) {
    const root = this.panel?.el;
    if (!root) return;
    const follow = (e: Event) => {
      if ((e.target as Element).closest?.('.tp-reset')) {
        // (the panel is drawn again with the defaults)
        setTimeout(() => {
          wire();
          this.layer?.refresh();
        });
        return;
      }
      this.syncButtons();
      this.layer?.refresh();
    };
    for (const type of ['input', 'change', 'click', 'keydown'])
      root.addEventListener(type, follow);
    this.syncButtons();
  }

  /** The left panel's count of fields */
  protected countEl: HTMLElement | null = null;

  /** The left panel: the picked type, and the count of fields */
  protected syncLeft() {
    for (const b of this.panel?.el.querySelectorAll<HTMLElement>(
      '.tp-tool-btn'
    ) ?? []) {
      const on = b.dataset.type === this.picked;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (!this.countEl) return;
    const all = this.fields.length;
    const fresh = this.fields.filter((f) => f.origin === 'new').length;
    this.countEl.textContent = !all
      ? 'No fields yet.'
      : `${all} ${all === 1 ? 'field' : 'fields'}` +
        (fresh && fresh < all
          ? ` (${fresh} new, not applied yet)`
          : fresh
            ? ', not applied yet'
            : '') +
        '.';
  }

  protected syncButtons() {
    this.syncLeft();
    const run = this.panel?.el.querySelector<HTMLButtonElement>('.tp-run');
    if (run) Object.assign(run, this.runState());
    if (this.clearBtn) this.clearBtn.disabled = !this.dirty || this.busy;
  }

  protected grid(): GridOptions {
    const v = this.panel?.values() ?? {};
    return {
      on: v.grid !== false,
      always: !!v.gridAlways,
      cols: Math.min(14, Math.max(2, Number(v.gridCols) || 2)),
      rows: Math.min(14, Math.max(2, Number(v.gridRows) || 2)),
    };
  }

  protected quickMode(): QuickMode {
    // (the toolbar's few; all of them are in the left panel)
    return {
      id: this.toolId,
      label: this.toolName,
      tools: this.picks().map(({ id, label, icon, primary }) => ({
        id,
        label,
        icon,
        primary: !!primary,
      })),
      active: () => this.picked,
      pick: (id) => this.pick(id),
      close: () => void this.closeTool(),
    };
  }

  protected pick(id: string | null) {
    this.picked = id;
    this.layer?.setCapture(!!id);
    refreshQuickMode(this.tabId);
    this.syncLeft();
  }

  protected async closeTool() {
    if (await this.canClose()) this.host.close();
  }

  async canClose(): Promise<boolean> {
    if (!this.dirty || this.gone) return true;
    return this.host.ask(
      this.toolName,
      "Discard the fields you've added?",
      [
        { label: 'Discard', value: true },
        { label: 'Keep editing', value: false, kind: 'secondary' },
      ],
      false
    );
  }

  protected selected(): PrepField | null {
    return this.fields.find((f) => f.id === this.selectedId) ?? null;
  }

  protected select(id: string | null, mode: SelectMode = 'only') {
    if (id === null) {
      this.selection.clear();
      this.selectedId = null;
    } else if (mode === 'toggle' && this.selection.has(id)) {
      this.selection.delete(id);
      this.selectedId =
        this.selectedId === id
          ? ([...this.selection].at(-1) ?? null)
          : this.selectedId;
    } else if (mode === 'toggle') {
      this.selection.add(id);
      this.selectedId = id;
    } else {
      this.selection = new Set([id]);
      this.selectedId = id;
    }
    this.props?.update();
    this.layer?.refresh();
    // The properties show beside the document
    if (id && openSidePanelId(this.tabId) !== PANEL_ID)
      openSidePanel(this.tabId, PANEL_ID);
  }

  protected redrawAll() {
    this.props?.update();
    this.layer?.refresh();
    this.syncButtons();
  }

  protected changed(f: PrepField, redraw = false, label = 'Change a property') {
    this.dirty = true;
    syncLinked(this.fields, f);
    if (f.linkId) this.layer?.refresh();
    else this.layer?.refreshPage(f.pageIndex);
    if (redraw) this.props?.update();
    // (typing in one box is one step)
    const active = document.activeElement;
    const typing =
      active instanceof HTMLTextAreaElement ||
      (active instanceof HTMLInputElement &&
        /^(text|number|search)$/.test(active.type));
    this.record(label, typing ? `${f.id}:${boxId(active!)}` : '');
    this.syncButtons();
  }

  protected remove(f: PrepField) {
    this.fields = this.fields.filter((x) => x !== f);
    this.selection.delete(f.id);
    if (this.selectedId === f.id)
      this.selectedId = [...this.selection].at(-1) ?? null;
    this.dirty = true;
    this.record('Delete field');
    this.redrawAll();
  }

  protected selectedFields(): PrepField[] {
    return this.fields.filter((f) => this.selection.has(f.id));
  }

  protected removeSelected() {
    const gone = this.selectedFields();
    if (!gone.length) return;
    this.fields = this.fields.filter((f) => !this.selection.has(f.id));
    this.selection.clear();
    this.selectedId = null;
    this.dirty = true;
    this.record(gone.length > 1 ? 'Delete fields' : 'Delete field');
    this.props?.redrawProps();
    this.redrawAll();
  }

  /** Opens another of these tools on the document, the fields as they are
   *  now going along */
  protected async handOver(toolId: string) {
    if (this.busy) return;
    handedOver.set(this.tabId, { state: this.snapshot(), dirty: this.dirty });
    this.gone = true;
    await this.host.openTool(toolId);
    // (it didn't open: everything stays here)
    handedOver.delete(this.tabId);
    this.gone = false;
  }

  // ---- Undo and Redo here ----

  /** What's being prepared, as JSON (the fields, the orders) */
  protected snapshot(): string {
    return JSON.stringify({
      fields: this.fields,
      calcOrderNames: this.calcOrderNames,
      calcOrderChanged: this.calcOrderChanged,
      tabOrderValue: this.tabOrderValue,
      tabOrderChanged: this.tabOrderChanged,
    });
  }

  /** Puts back what `snapshot` gave */
  private restore(state: string) {
    const s = JSON.parse(state) as {
      fields: PrepField[];
      calcOrderNames: string[];
      calcOrderChanged: boolean;
      tabOrderValue: TabOrder | null;
      tabOrderChanged: boolean;
    };
    this.fields = s.fields;
    this.calcOrderNames = s.calcOrderNames;
    this.calcOrderChanged = s.calcOrderChanged;
    this.tabOrderValue = s.tabOrderValue;
    this.tabOrderChanged = s.tabOrderChanged;
  }

  /**
   * A step for Undo, once whatever's being done now is done (so a change
   * that touches several fields, as a radio button ticked, is one step).
   * `key`: changes with the same key one after another (typing in one
   * box, nudging with the arrow keys) are one step.
   */
  protected record(label: string, key = '') {
    if (this.recordQueued) {
      this.recordQueued.key = key || this.recordQueued.key;
      return;
    }
    this.recordQueued = { key, label };
    queueMicrotask(() => {
      const q = this.recordQueued;
      this.recordQueued = null;
      if (!q || this.disposed) return;
      const now = this.snapshot();
      if (now === this.current) return;
      const merge = !!q.key && q.key === this.lastKey && this.undoSteps.length;
      if (!merge) {
        this.undoSteps.push({
          state: this.current,
          selection: this.stepSelection?.selection ?? [...this.selection],
          primary: this.stepSelection?.primary ?? this.selectedId,
          label: q.label,
        });
        if (this.undoSteps.length > 200) this.undoSteps.shift();
      }
      this.stepSelection = {
        selection: [...this.selection],
        primary: this.selectedId,
      };
      this.redoSteps = [];
      this.current = now;
      this.lastKey = q.key;
      this.dirty = now !== this.baseline;
      this.syncButtons();
      this.host.stepsChanged?.();
    });
  }
  /** What was selected when the current state was reached (put back by
   *  Undo) */
  protected stepSelection: {
    selection: string[];
    primary: string | null;
  } | null = null;

  /** Starts Undo afresh from what's there now (read from the document) */
  protected resetSteps() {
    this.undoSteps = [];
    this.redoSteps = [];
    this.current = this.baseline = this.snapshot();
    this.lastKey = '';
    this.stepSelection = null;
    this.host.stepsChanged?.();
  }

  /** Undo (or Redo) a step done here; false when there's none */
  step(action: 'undo' | 'redo'): boolean {
    if (this.disposed || this.busy || !this.layer) return false;
    const from = action === 'undo' ? this.undoSteps : this.redoSteps;
    const to = action === 'undo' ? this.redoSteps : this.undoSteps;
    const step = from.pop();
    if (!step) return false;
    to.push({
      state: this.current,
      selection: [...this.selection],
      primary: this.selectedId,
      label: step.label,
    });
    this.restore(step.state);
    this.current = step.state;
    this.lastKey = '';
    const ids = new Set(this.fields.map((f) => f.id));
    this.selection = new Set(step.selection.filter((id) => ids.has(id)));
    this.selectedId =
      step.primary && ids.has(step.primary)
        ? step.primary
        : ([...this.selection].at(-1) ?? null);
    this.stepSelection = {
      selection: [...this.selection],
      primary: this.selectedId,
    };
    this.dirty = this.current !== this.baseline;
    this.props?.redrawProps();
    this.redrawAll();
    this.host.stepsChanged?.();
    return true;
  }

  /** The steps Undo (Redo) would take, latest first (the Undo button's
   *  list) */
  stepLabels(action: 'undo' | 'redo'): string[] {
    return (action === 'undo' ? this.undoSteps : this.redoSteps)
      .map((x) => x.label)
      .reverse();
  }

  // ---- copy, paste, duplicate ----

  protected copy(): boolean {
    const picked = this.selectedFields();
    if (!picked.length) return false;
    clipboard = structuredClone(picked);
    return true;
  }

  /** Pastes the fields copied: on the page shown (a little lower and to
   *  the right when that's where they came from), each a new field of
   *  its own with a name of its own */
  protected paste(offset = true): boolean {
    if (!clipboard.length || !this.layer) return false;
    const pages = this.host.pageSizes();
    const shown = Math.max(0, this.host.currentPage() - 1);
    const sameDoc = clipboard.every((c) =>
      this.fields.some((f) => f.id === c.id)
    );
    const fresh: PrepField[] = [];
    const names = new Set(this.fields.map((f) => f.name));
    for (const r of this.reserved) names.add(r);
    for (const c of clipboard) {
      const page = sameDoc && c.pageIndex < pages.length ? c.pageIndex : shown;
      const size = pages[page] ?? { width: 612, height: 792 };
      const dx = offset ? 12 : 0;
      const copy: PrepField = {
        ...structuredClone(c),
        id: nextId(),
        origin: 'new',
        linkId: undefined,
        pageIndex: page,
        x: Math.max(0, Math.min(size.width - c.width, c.x + dx)),
        y: Math.max(0, Math.min(size.height - c.height, c.y + dx)),
      };
      if (copy.type === 'radio') {
        // (another button of the same group, with a value of its own)
        const used = new Set(
          [...this.fields, ...fresh]
            .filter((o) => o.type === 'radio' && o.name === copy.name)
            .map((o) => o.exportValue)
        );
        let n = 2;
        const base = (copy.exportValue || 'Choice').replace(/\d+$/, '');
        while (used.has(`${base}${n}`)) n++;
        copy.exportValue = `${base}${n}`;
        copy.checked = false;
      } else {
        const base = copy.name.replace(/_\d+$/, '');
        let n = 2;
        while (names.has(`${base}_${n}`)) n++;
        copy.name = `${base}_${n}`;
      }
      names.add(copy.name);
      fresh.push(copy);
    }
    this.fields.push(...fresh);
    this.selection = new Set(fresh.map((f) => f.id));
    this.selectedId = fresh.at(-1)?.id ?? null;
    this.dirty = true;
    this.record(fresh.length > 1 ? 'Paste fields' : 'Paste field');
    // The copies are what's copied now (pasting again goes further on)
    clipboard = structuredClone(fresh);
    this.props?.redrawProps();
    this.redrawAll();
    if (fresh[0] && fresh[0].pageIndex !== shown)
      this.host.goToPage(fresh[0].pageIndex + 1);
    return true;
  }

  // ---- align, distribute, size ----

  /**
   * Lines up the fields selected (Align, Distribute, Center and Set
   * Fields to Same Size): to the field whose properties show, page by
   * page; distributed evenly between the outermost ones on each page.
   */
  protected arrange(how: string) {
    const anchor = this.selected();
    const picked = this.selectedFields();
    if (!anchor || picked.length < 2) return;
    const byPage = new Map<number, PrepField[]>();
    for (const f of picked)
      byPage.set(f.pageIndex, [...(byPage.get(f.pageIndex) ?? []), f]);
    for (const [page, group] of byPage) {
      const size = this.host.pageSizes()[page] ?? { width: 612, height: 792 };
      const clamp = (f: PrepField) => {
        f.width = Math.min(f.width, size.width);
        f.height = Math.min(f.height, size.height);
        f.x = Math.max(0, Math.min(size.width - f.width, f.x));
        f.y = Math.max(0, Math.min(size.height - f.height, f.y));
      };
      for (const f of group) {
        if (f === anchor) continue;
        switch (how) {
          case 'left':
            f.x = anchor.x;
            break;
          case 'right':
            f.x = anchor.x + anchor.width - f.width;
            break;
          case 'top':
            f.y = anchor.y;
            break;
          case 'bottom':
            f.y = anchor.y + anchor.height - f.height;
            break;
          case 'hcenter':
            f.x = anchor.x + anchor.width / 2 - f.width / 2;
            break;
          case 'vcenter':
            f.y = anchor.y + anchor.height / 2 - f.height / 2;
            break;
          case 'width':
            f.width = isSquare(f.type) ? f.width : anchor.width;
            break;
          case 'height':
            f.height = isSquare(f.type) ? f.height : anchor.height;
            break;
          case 'both':
            if (isSquare(f.type) !== isSquare(anchor.type)) break;
            f.width = anchor.width;
            f.height = anchor.height;
            break;
        }
        clamp(f);
      }
      if ((how === 'hspread' || how === 'vspread') && group.length > 2) {
        const across = how === 'hspread';
        const sorted = [...group].sort((a, b) =>
          across ? a.x - b.x : a.y - b.y
        );
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        const total = sorted.reduce(
          (n, f) => n + (across ? f.width : f.height),
          0
        );
        const span = across
          ? last.x + last.width - first.x
          : last.y + last.height - first.y;
        const gap = (span - total) / (sorted.length - 1);
        let at = across ? first.x : first.y;
        for (const f of sorted) {
          if (across) f.x = at;
          else f.y = at;
          at += (across ? f.width : f.height) + gap;
          clamp(f);
        }
      }
    }
    this.dirty = true;
    this.record(
      how.endsWith('spread')
        ? 'Distribute fields'
        : ['width', 'height', 'both'].includes(how)
          ? 'Match size'
          : 'Align fields'
    );
    this.redrawAll();
  }

  /** How a page is turned, in degrees clockwise */
  protected turnOf(pageIndex: number): number {
    return (
      ((this.host.viewer.pageRotations(this.tabId)[pageIndex] ?? 0) * 90) % 360
    );
  }

  /** Where a field goes: its size and place on the page, for a click (no
   *  size) or a dragged box */
  protected placeBox(
    type: FieldType,
    size: { width: number; height: number },
    pageIndex: number,
    box: PlacedBox
  ): { x: number; y: number; width: number; height: number; turn: number } {
    const page = this.host.pageSizes()[pageIndex] ?? {
      width: 612,
      height: 792,
    };
    let { width, height } = size;
    // On a turned page its text reads the right way up
    const turn = this.turnOf(pageIndex);
    const min = minSize(type, type === 'barcode' ? 0 : turn);
    let x: number;
    let y: number;
    if (box.width === undefined || box.height === undefined) {
      // A click: the field centred on it, lying along the page as it's
      // shown
      if (turn === 90 || turn === 270) [width, height] = [height, width];
      x = box.x - width / 2;
      y = box.y - height / 2;
    } else {
      width = Math.max(min.width, box.width);
      height = Math.max(min.height, box.height);
      if (isSquare(type))
        width = height = Math.max(min.width, Math.min(box.width, box.height));
      x = box.x;
      y = box.y;
    }
    // Kept on the page, whatever its size
    width = Math.min(width, page.width);
    height = Math.min(height, page.height);
    x = Math.max(0, Math.min(page.width - width, x));
    y = Math.max(0, Math.min(page.height - height, y));
    return { x, y, width, height, turn };
  }

  /** Places a field: what's picked, where the page was clicked or a box
   *  dragged */
  protected place(id: string, pageIndex: number, box: PlacedBox) {
    const pick = this.picks().find((p) => p.id === id);
    if (!pick) return;
    const { type } = pick;
    const at = this.placeBox(type, pick.size ?? TYPES[type], pageIndex, box);
    this.placed(`Add ${pick.label.toLowerCase()}`, [
      this.addField(pick, pageIndex, at),
    ]);
  }

  /** A new field in the list */
  protected addField(
    pick: FieldPick,
    pageIndex: number,
    at: { x: number; y: number; width: number; height: number; turn: number }
  ): PrepField {
    const { type } = pick;
    this.counter++;
    const f = newField(
      nextId(),
      type,
      this.counter,
      pageIndex,
      at.x,
      at.y,
      at.width,
      at.height
    );
    if (at.turn && type !== 'barcode')
      f.rotation = at.turn as PrepField['rotation'];
    this.prepare(f, pick);
    this.fields.push(f);
    return f;
  }

  /** Fields were placed: one Undo step, and they're selected */
  protected placed(label: string, fields: PrepField[]) {
    this.dirty = true;
    this.record(label);
    this.pick(null);
    this.select(fields[0].id);
    for (const f of fields.slice(1)) this.selection.add(f.id);
    if (fields.length > 1) this.redrawAll();
    this.layer?.focus(fields[0].id);
    this.syncButtons();
  }

  /** What's wrong with a field's name (BentoPDF's rules, radios too) */
  protected nameError(f: PrepField, name: string): string | null {
    if (!name) return "Name can't be empty";
    const clash = this.fields.some(
      (o) =>
        o !== f &&
        o.name === name &&
        !(f.type === 'radio' && o.type === 'radio') &&
        !(f.linkId && o.linkId === f.linkId)
    );
    const inDoc =
      this.reserved.has(name) &&
      !(f.type === 'radio' && this.docRadioGroups.has(name));
    return clash || inDoc
      ? `There's already a field called ${name}. Use another name.`
      : null;
  }

  protected radioGroupsFor(f: PrepField): string[] {
    const names = new Set<string>(this.docRadioGroups);
    for (const o of this.fields)
      if (o.type === 'radio' && o !== f) names.add(o.name);
    names.delete(f.name);
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  /** Names used twice, or by the document's other fields */
  protected nameProblems(): PrepField[] {
    const out: PrepField[] = [];
    for (const f of this.fields)
      if (this.nameError(f, f.name) && !out.some((o) => o.name === f.name))
        out.push(f);
    return out;
  }

  protected barcode(format: string, value: string): string | null | undefined {
    const key = `${format}\n${value}`;
    if (this.barcodes.has(key)) return this.barcodes.get(key);
    if (!this.bwip) return undefined;
    const canvas = drawBarcode(this.bwip, format, value, 2);
    const url = canvas ? canvas.toDataURL('image/png') : null;
    if (this.barcodes.size > 60) this.barcodes.clear();
    this.barcodes.set(key, url);
    return url;
  }

  // ---- the document ----

  /**
   * Reads the document's fields into the list. Fields added here and not
   * applied yet stay (a page inserted, an Undo); the document's own fields
   * are read again. `moved`: the document's pages were, and this was changed
   * and isn't applied yet: its own fields stay as they are here (their pages
   * are up to date: docChanged), and only those on added pages are read.
   */
  protected async load(moved?: { added: (page: number) => boolean }) {
    const gen = ++this.loadGen;
    const bytes = await this.host.exportDoc();
    if (this.disposed || gen !== this.loadGen || !bytes) return;
    let loaded: LoadedForm | null = null;
    let locked = false;
    try {
      loaded = await loadForm(bytes, nextId);
    } catch (err) {
      console.error(err);
      locked = /encrypt/i.test(String(err));
      this.host.toast(
        locked
          ? "This PDF is password-protected, so its form can't be changed here. Remove its password first (Protect ▸ Remove password)."
          : "Couldn't read this PDF's form."
      );
    }
    if (this.disposed || gen !== this.loadGen) return;
    const pages = this.host.pageCount() || this.host.pageSizes().length;
    const kept = this.fields.filter(
      (f) => f.origin === 'new' && (!pages || f.pageIndex < pages)
    );
    const before = this.selected();
    const read = loaded?.fields ?? [];
    this.fields =
      moved && loaded
        ? withAdded(this.fields, read, this.extracted, moved.added)
        : [...read, ...kept];
    this.loaded = loaded;
    this.locked = locked;
    this.extracted = loaded?.extracted ?? new Set();
    this.reserved = loaded?.reserved ?? new Set();
    this.docRadioGroups = loaded?.radioGroups ?? new Set();
    this.counter = Math.max(this.counter, loaded?.counter ?? 0);
    // (an order set here and not applied yet stays)
    if (!this.calcOrderChanged) this.calcOrderNames = loaded?.calcOrder ?? [];
    if (!this.tabOrderChanged) this.tabOrderValue = loaded?.tabOrder ?? '';
    this.dirty =
      !!moved ||
      kept.length > 0 ||
      this.calcOrderChanged ||
      this.tabOrderChanged;
    // (handed over: the document's own fields too, as they'd been changed)
    const given = this.given;
    this.given = null;
    if (given) {
      this.restore(given.state);
      this.dirty = given.dirty;
    }
    // The same field selected, if it's still there
    this.selectedId =
      (before &&
        (
          this.fields.find((f) => f.id === before.id) ??
          this.fields.find(
            (f) => f.name === before.name && f.pageIndex === before.pageIndex
          )
        )?.id) ||
      null;
    const ids = new Set(this.fields.map((f) => f.id));
    this.selection = new Set(
      [...this.selection, ...(this.selectedId ? [this.selectedId] : [])].filter(
        (id) => ids.has(id)
      )
    );
    if (!this.selectedId) this.selection.clear();
    // (Undo here starts again from the document as it is now; new fields
    // kept make it differ)
    this.resetSteps();
    if (given ? given.dirty : moved || kept.length) this.baseline = '';
    // (the panel drawn again only for another field: not while typing in
    // a new field's box)
    if (this.selected() !== before) this.props?.redrawProps();
    this.redrawAll();
    this.wasLoaded();
  }

  protected docChanged(places?: number[]) {
    if (this.disposed) return;
    if (!this.layer) {
      // A document was opened in this empty workspace
      if (!this.host.isBlank()) this.startEditing();
      return;
    }
    // (its pages moved: each field stays on its own)
    if (places)
      this.fields = this.fields.flatMap((f) => {
        const pageIndex = places[f.pageIndex] ?? -1;
        return pageIndex < 0 ? [] : [{ ...f, pageIndex }];
      });
    // (Apply reads the document itself once it's done)
    if (this.applying) return;
    const there = new Set(places);
    void this.load(
      places && this.dirty ? { added: (page) => !there.has(page) } : undefined
    );
  }

  protected async clearAll() {
    if (!this.dirty) return;
    const ok = await this.host.ask(
      'Clear all fields',
      "Remove all the fields you've added?",
      [
        { label: 'Cancel', value: false, kind: 'secondary' },
        { label: 'Clear', value: true, kind: 'primary' },
      ],
      false
    );
    if (!ok || this.disposed) return;
    const before = this.snapshot();
    const steps = [...this.undoSteps];
    const selection = [...this.selection];
    const primary = this.selectedId;
    this.fields = this.fields.filter((f) => f.origin === 'doc');
    this.selectedId = null;
    this.selection.clear();
    await this.load();
    // (Undo puts them back: the steps before stay)
    if (this.disposed) return;
    this.undoSteps = [
      ...steps,
      { state: before, selection, primary, label: 'Clear all fields' },
    ];
    this.host.stepsChanged?.();
    this.host.toast('Cleared the fields', {
      label: 'Undo',
      onClick: () => {
        if (this.disposed) return;
        if (this.undoSteps.at(-1)?.label === 'Clear all fields')
          this.step('undo');
      },
    });
  }

  /** Writes the fields into the document (one Undo step); false if it
   *  didn't. `how`: what a request does besides */
  protected async apply(how: ApplyHow = {}): Promise<boolean> {
    if (this.busy || !(this.dirty || how.always)) return false;
    const problems = this.nameProblems();
    if (problems.length) {
      await this.host.ask(
        'Rename fields',
        `Some names are already used: ${problems.map((f) => f.name).join(', ')}. Rename them first.`,
        [{ label: 'OK', value: true }],
        true
      );
      if (!this.disposed) this.select(problems[0].id);
      return false;
    }
    const written = [...this.fields];
    const fields: BuildField[] = written.map((f) => ({ ...f }));
    const replace = [...this.extracted];
    const n = fields.length;
    this.busy = true;
    this.applying = true;
    this.syncButtons();
    this.panel?.busy(how.busy ?? 'Adding fields…');
    let ok: boolean;
    try {
      const options = {
        calcOrder: this.calcNames(),
        tabOrder:
          this.tabOrderChanged && this.tabOrderValue !== null
            ? this.tabOrderValue
            : undefined,
        finish: how.finish,
      };
      ok = await this.host.apply(
        async (bytes) => {
          const from = how.start ? await how.start(bytes) : bytes;
          const made = await buildForm(from, fields, replace, options);
          await how.made?.(made);
          return made;
        },
        how.done ??
          (n ? `Added ${n} field${n === 1 ? '' : 's'}` : 'Removed the fields'),
        how.failed ?? "Couldn't add the fields"
      );
    } finally {
      this.busy = false;
      this.applying = false;
      if (!this.disposed) this.panel?.idle();
    }
    if (this.disposed) return ok;
    if (ok) {
      // They're the document's now: read back from it
      for (const f of written) f.origin = 'doc';
      this.calcOrderChanged = this.tabOrderChanged = false;
      await this.load();
    }
    this.syncButtons();
    return ok;
  }

  // ---- tab order and calculation order ----

  /** The fields in tab order, page by page (by row or column, or in the
   *  list's own order: the order they're written in, which is the tab
   *  order when it's manual) */
  protected ordered(): PrepField[] {
    const pages = [...new Set(this.fields.map((f) => f.pageIndex))].sort(
      (a, b) => a - b
    );
    return pages.flatMap((p) =>
      tabSort(
        this.fields.filter((f) => f.pageIndex === p),
        (f) => f,
        this.tabOrderValue
      )
    );
  }

  /** Each field's place in its page's tab order, from 1 */
  protected tabNumbers(): Map<string, number> {
    const out = new Map<string, number>();
    let page = -1;
    let n = 0;
    for (const f of this.ordered()) {
      if (f.pageIndex !== page) {
        page = f.pageIndex;
        n = 0;
      }
      out.set(f.id, ++n);
    }
    return out;
  }

  protected setTabOrder(order: TabOrder) {
    // (ordering by hand starts from the order shown)
    if (order === 'W') this.fields = this.ordered();
    this.tabOrderValue = order;
    this.tabOrderChanged = true;
    this.dirty = true;
    this.record('Tab order');
    this.redrawAll();
  }

  /** Moves a field before or after its neighbour on the page: the tab
   *  order becomes manual (as dragging in the Fields panel does) */
  protected move(f: PrepField, dir: -1 | 1) {
    const order = this.ordered();
    const at = order.indexOf(f);
    const other = order[at + dir];
    if (at < 0 || !other || other.pageIndex !== f.pageIndex) return;
    order[at] = other;
    order[at + dir] = f;
    this.fields = order;
    this.tabOrderValue = 'W';
    this.tabOrderChanged = true;
    this.dirty = true;
    this.record('Tab order', `move:${f.id}`);
    this.redrawAll();
  }

  /** The other fields that hold a value, by name (once each), for a
   *  calculation */
  protected fieldNames(f: PrepField): string[] {
    const out: string[] = [];
    for (const o of this.ordered())
      if (
        o.name !== f.name &&
        !['button', 'signature', 'image', 'barcode'].includes(o.type) &&
        !out.includes(o.name)
      )
        out.push(o.name);
    return out;
  }

  /** Every field's name, once each, in tab order (for the actions that
   *  show, hide, reset or submit fields) */
  protected allFieldNames(): string[] {
    const out: string[] = [];
    for (const o of this.ordered())
      if (o.type !== 'barcode' && !out.includes(o.name)) out.push(o.name);
    return out;
  }

  /** The calculated fields' names, in calculation order (new ones last) */
  protected calcNames(): string[] {
    const calc: string[] = [];
    // (a calculation kept from the document as it was counts too)
    const kept = (f: PrepField) =>
      !!f.keptActions?.field.C &&
      f.keptActions.seen.calculate === actionKeys(f).calculate;
    for (const f of this.fields)
      if (
        ((takesScripts(f.type) &&
          f.calculate &&
          calculateScript(f.calculate)) ||
          kept(f)) &&
        !calc.includes(f.name)
      )
        calc.push(f.name);
    return [
      ...this.calcOrderNames.filter((n) => calc.includes(n)),
      ...calc.filter((n) => !this.calcOrderNames.includes(n)),
    ];
  }

  /** Set field calculation order (Prepare form ▸ More) */
  protected async openCalcOrder() {
    const order = await orderDialog(
      'Calculation order',
      'Fields are worked out in this order. Put a field after the fields it uses.',
      this.calcNames()
    );
    if (!order || this.disposed) return;
    this.calcOrderNames = order;
    this.calcOrderChanged = true;
    this.dirty = true;
    this.record('Calculation order');
    this.syncButtons();
  }

  // ---- form data ----

  /** The values the fields will have once applied, by name */
  protected data(): DataField[] {
    const out: DataField[] = [];
    const seen = new Set<string>();
    for (const f of this.ordered()) {
      if (seen.has(f.name)) continue;
      const same = this.fields.filter((o) => o.name === f.name);
      switch (f.type) {
        case 'text':
        case 'date':
          out.push({ name: f.name, value: f.defaultValue });
          break;
        case 'dropdown':
        case 'optionlist': {
          // (the export values of what's selected)
          const values = chosenOf(f).map((c) =>
            exportOf(f, (f.options ?? []).indexOf(c))
          );
          out.push({
            name: f.name,
            value:
              f.type === 'optionlist' && f.multiSelect
                ? values
                : (values[0] ?? ''),
          });
          break;
        }
        case 'checkbox':
        case 'radio': {
          const on = same.find((o) => o.checked);
          out.push({
            name: f.name,
            value: on ? on.exportValue || 'Yes' : 'Off',
            isName: true,
          });
          break;
        }
        default:
          continue;
      }
      seen.add(f.name);
    }
    return out;
  }

  protected async exportData() {
    const fields = this.data();
    if (!fields.length) {
      this.host.toast('There are no fields with values to export yet.');
      return;
    }
    await exportFormData(fields, this.host.docName(), (b, n) =>
      this.host.saveFile(b, n)
    );
  }

  /** Import data: the file's values go into the fields (Apply puts them
   *  in the document) */
  protected async importData() {
    let picked: Awaited<ReturnType<typeof pickFormData>>;
    try {
      picked = await pickFormData();
    } catch (err) {
      this.host.toast(
        `Couldn't read the data file: ${(err as Error).message ?? err}`
      );
      return;
    }
    if (!picked || this.disposed) return;
    const before = structuredClone(this.fields);
    let set = 0;
    for (const d of picked.fields) {
      const same = this.fields.filter((f) => f.name === d.name);
      if (!same.length) continue;
      const value = Array.isArray(d.value) ? (d.value[0] ?? '') : d.value;
      let used = false;
      for (const f of same) {
        if (f.type === 'text' || f.type === 'date') {
          f.defaultValue = value;
          used = true;
        } else if (f.type === 'dropdown' || f.type === 'optionlist') {
          // (a data file has export values: the options they stand for)
          const shown = (v: string) => {
            const i = (f.optionValues ?? []).indexOf(v);
            return i >= 0 && f.optionValues?.[i]
              ? (f.options?.[i] ?? v)
              : f.options?.includes(v)
                ? v
                : null;
          };
          const all = (Array.isArray(d.value) ? d.value : [d.value])
            .map(shown)
            .filter((v): v is string => v !== null);
          if (!value || all.length) {
            f.defaultValue = all[0] ?? '';
            if (f.type === 'optionlist' && f.multiSelect) f.selected = all;
            used = true;
          }
        } else if (f.type === 'checkbox' || f.type === 'radio') {
          // (ticked by its own export value only: "No" or "0" leave it off)
          f.checked = checkedBoxes(
            value,
            same.map((o) => o.exportValue)
          )[same.indexOf(f)];
          used = true;
        }
      }
      if (used) set++;
    }
    if (!set) {
      this.fields = before;
      this.host.toast(`None of the fields in ${picked.file} are in this form.`);
      return;
    }
    this.dirty = true;
    this.record('Import data');
    this.props?.redrawProps();
    this.redrawAll();
    // (Undo only while the fields are as the import left them: not after
    // other changes, or Apply fields)
    const after = JSON.stringify(this.fields);
    this.host.toast(
      `Imported ${set} value${set === 1 ? '' : 's'} from ${picked.file}. Apply fields to keep them.`,
      {
        label: 'Undo',
        onClick: () => {
          if (this.disposed) return;
          if (JSON.stringify(this.fields) !== after) {
            this.host.toast(
              "The fields have changed since the import, so it can't be undone here."
            );
            return;
          }
          if (this.undoSteps.at(-1)?.label === 'Import data') this.step('undo');
        },
      }
    );
  }

  protected async mergeData() {
    try {
      const n = await mergeFormData((b, name) => this.host.saveFile(b, name));
      if (n)
        this.host.toast(
          `Merged ${n} file${n === 1 ? '' : 's'} into a spreadsheet.`
        );
    } catch (err) {
      this.host.toast(
        `Couldn't merge the files: ${(err as Error).message ?? err}`
      );
    }
  }

  // ---- keys: Escape, Delete, arrows ----

  /** A key for the tool (true: it's been used) */
  onKey(e: KeyboardEvent): boolean {
    if (!this.layer || this.disposed) return false;
    if (!this.host.viewer.isShowing(this.tabId)) return false;
    if (document.querySelector('.dlg-backdrop')) return false;
    if (e.altKey) return false;
    const path = e.composedPath();
    const target = (path[0] as Element | undefined) ?? null;
    if (isEditable(target)) return false;
    // Only from the page, the toolbar, the list of fields, or nowhere
    const viewerHost = this.host.viewer.shadow()?.host;
    const fromHere =
      target === document.body ||
      target === document.documentElement ||
      (!!viewerHost && path.includes(viewerHost)) ||
      !!target?.closest?.('#quickbar, .ffp-list');
    if (!fromHere) return false;
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      const k = e.key.toLowerCase();
      if (e.shiftKey) return false;
      // Copy, cut, paste, duplicate, select all
      if (k === 'c') return this.copy();
      if (k === 'x') {
        if (!this.copy()) return false;
        this.removeSelected();
        return true;
      }
      if (k === 'v') return this.paste();
      if (k === 'd') return this.copy() && this.paste();
      if (k === 'a' && this.fields.length) {
        const page = this.host.currentPage() - 1;
        const onPage = this.fields.filter((f) => f.pageIndex === page);
        const all = onPage.length ? onPage : this.fields;
        this.selection = new Set(all.map((f) => f.id));
        this.selectedId = all.at(-1)?.id ?? null;
        this.props?.update();
        this.layer.refresh();
        return true;
      }
      return false;
    }
    if (e.key === 'Escape') {
      if (this.picked) {
        this.pick(null);
        return true;
      }
      if (this.selectedId) {
        this.select(null);
        return true;
      }
      return false;
    }
    const picked = this.selectedFields();
    if (!picked.length) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.removeSelected();
      return true;
    }
    const step = e.shiftKey ? 10 : 1;
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = d[e.key];
    if (!m) return false;
    // (as the page shows: on a turned page, Right moves it right on the
    // screen)
    for (const f of picked) {
      const turn = this.layer.turnOf(f.pageIndex);
      const { x: mx, y: my } = unturnDelta(m[0], m[1], turn);
      const page = this.host.pageSizes()[f.pageIndex];
      f.x = Math.max(
        0,
        Math.min((page?.width ?? Infinity) - f.width, f.x + mx)
      );
      f.y = Math.max(
        0,
        Math.min((page?.height ?? Infinity) - f.height, f.y + my)
      );
      this.layer.refreshPage(f.pageIndex);
    }
    this.dirty = true;
    this.record(picked.length > 1 ? 'Move fields' : 'Move field', 'nudge');
    this.props?.syncPosition();
    this.syncButtons();
    return true;
  }

  dispose() {
    this.disposed = true;
    this.offDoc();
    this.layer?.destroy();
    this.layer = null;
    if (instances.get(this.tabId) === this) {
      instances.delete(this.tabId);
      setQuickMode(this.tabId, null);
      if (openSidePanelId(this.tabId) === PANEL_ID)
        closeSidePanel(this.tabId, PANEL_ID);
      else refreshSidePanel(this.tabId);
    }
  }
}

/** The tool open in each tab */
const instances = new Map<string, FieldEditor>();

// Inspection hook for the end-to-end tests (desktop/bench): the fields
// being prepared in a tab, as data
if (typeof window !== 'undefined')
  (window as unknown as Record<string, unknown>).__formPrep = (tabId: string) =>
    instances.get(tabId)?.inspect() ?? null;

registerSidePanel({
  id: PANEL_ID,
  label: 'Form fields',
  replaces: 'form',
  icon: 'form',
  available: (tabId) => !!instances.get(tabId)?.editing(),
  render: (tabId) =>
    instances.get(tabId)?.panelEl() ?? document.createElement('div'),
});

// The tool's keys come first: Left and Right would turn the page, and
// Delete is the selected field's. (This module loads before the shell's
// own handlers are added, as dropdowns.ts does.)
if (typeof window !== 'undefined')
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing) return;
      for (const t of instances.values())
        if (t.onKey(e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
    },
    true
  );

/** An editor as the shell mounts it */
export function mounted(editor: FieldEditor): MountedTool {
  return {
    el: editor.el,
    dispose: () => editor.dispose(),
    canClose: () => editor.canClose(),
    steps: {
      step: (action) => editor.step(action),
      labels: (action) => editor.stepLabels(action),
    },
  };
}
