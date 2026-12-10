/**
 * Prepare a form (BentoPDF's form-creator), built on Paperwing's viewer
 * (review/tool-audit/PLACEMENT.md, "Prepare a form"):
 * - left panel: the blank form's page size when nothing is open; then a
 *   hint, Clear all fields, the grid (More options) and Apply fields
 * - floating toolbar: the ten field types; pick one, then click or drag
 *   on the page
 * - on the page: the fields (form-creator-page.ts)
 * - right panel "Form fields": the list and the selected field's
 *   properties (form-creator-props.ts)
 * Apply writes the fields into the open document (buildForm, lifted from
 * BentoPDF's Download), as one Undo step. The document's own fields are
 * read to be edited with BentoPDF's extraction (form-creator-load.ts).
 */
import './form-creator.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import { el } from '../dom';
import { icon } from '../../icons';
import {
  BLANK_SIZES,
  TYPES,
  TYPE_ORDER,
  isSquare,
  minSize,
  newField,
  syncLinked,
  takesScripts,
  type FieldType,
  type PrepField,
} from './form-creator-model';
import {
  blankPdf,
  buildForm,
  drawBarcode,
  loadBwip,
  type BuildField,
  type TabOrder,
} from './form-creator-build';
import { calculateScript } from './form-creator-scripts';
import { actionKeys } from './form-creator-actions';
import { tabSort } from '../../tab-order';
import { checkedBoxes, type DataField } from '../../form-data';
import {
  exportFormData,
  mergeFormData,
  orderDialog,
  pickFormData,
} from '../../form-dialogs';
import { loadForm } from './form-creator-load';
import { FieldLayer, type GridOptions } from './form-creator-page';
import { PropsPanel } from './form-creator-props';

const PANEL_ID = 'form-prepare';

/** The blank form's options (BentoPDF's Create Blank PDF) */
const BLANK_SPEC = defineTool({
  id: 'form-creator-blank',
  input: 'none',
  groups: [
    {
      title: 'Blank form',
      fields: [
        {
          key: 'size',
          kind: 'select',
          label: 'Page size',
          default: 'letter',
          options: [
            { value: 'letter', label: 'Letter (8.5 × 11 in)' },
            { value: 'a4', label: 'A4 (210 × 297 mm)' },
            { value: 'a5', label: 'A5 (148 × 210 mm)' },
            { value: 'legal', label: 'Legal (8.5 × 14 in)' },
            { value: 'tabloid', label: 'Tabloid (11 × 17 in)' },
            { value: 'a3', label: 'A3 (297 × 420 mm)' },
            { value: 'custom', label: 'Custom' },
          ],
        },
        {
          key: 'width',
          kind: 'number',
          label: 'Width (pt)',
          default: 612,
          min: 72,
          max: 14400,
          when: (v) => v.size === 'custom',
        },
        {
          key: 'height',
          kind: 'number',
          label: 'Height (pt)',
          default: 792,
          min: 72,
          max: 14400,
          when: (v) => v.size === 'custom',
        },
        {
          key: 'inch',
          kind: 'note',
          label: '1 inch = 72 points.',
          default: '',
          when: (v) => v.size === 'custom',
        },
      ],
    },
  ],
  action: { label: 'Create blank page', busy: 'Creating…', bento: '' },
  result: 'tab',
  done: '',
  ignore: {},
});

/** The field types always on the toolbar */
const PRIMARY_TYPES = new Set<FieldType>([
  'text',
  'checkbox',
  'dropdown',
  'signature',
]);

/** While preparing: the hint, the grid, and Apply */
const EDIT_SPEC = defineTool({
  id: 'form-creator',
  groups: [
    {
      fields: [
        {
          key: 'hint',
          kind: 'note',
          label: 'Pick a field type, then click or drag on the page.',
          default: '',
        },
      ],
    },
    {
      title: 'Grid',
      more: true,
      fields: [
        {
          key: 'grid',
          kind: 'checkbox',
          label: 'Grid',
          hint: 'Shows while you move a field. Edges snap to its lines.',
          default: true,
        },
        {
          key: 'gridAlways',
          kind: 'checkbox',
          label: 'Always show the grid',
          default: false,
          when: (v) => !!v.grid,
        },
        {
          key: 'gridCols',
          kind: 'number',
          label: 'Columns',
          default: 2,
          min: 2,
          max: 14,
          when: (v) => !!v.grid,
        },
        {
          key: 'gridRows',
          kind: 'number',
          label: 'Rows',
          default: 2,
          min: 2,
          max: 14,
          when: (v) => !!v.grid,
        },
      ],
    },
  ],
  action: { label: 'Apply fields', busy: 'Adding fields…', bento: '' },
  result: 'apply',
  done: '',
  ignore: {},
});

/** What the shell may offer beyond CustomToolHost (see the notes file):
 *  open a PDF in a new tab and carry on with this tool there */
type HostExtras = CustomToolHost & {
  openNewWithTool?: (file: File, message?: string) => Promise<void>;
};

let uid = 0;
const nextId = () => `ffc${++uid}`;

/** Typing in a box: keys are the box's */
function isEditable(t: Element | null): boolean {
  return (
    !!t &&
    ((t as HTMLElement).isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) ||
      !!t.closest?.('select, [contenteditable="true"]'))
  );
}

class FormPrep {
  readonly el = document.createElement('div');
  private fields: PrepField[] = [];
  private selectedId: string | null = null;
  private pickedType: FieldType | null = null;
  private dirty = false;
  private busy = false;
  private applying = false;
  private disposed = false;
  private loadGen = 0;
  /** Names of the document's fields read into the list */
  private extracted = new Set<string>();
  /** The document's other fields' names */
  private reserved = new Set<string>();
  private docRadioGroups = new Set<string>();
  private counter = 0;
  private layer: FieldLayer | null = null;
  private props: PropsPanel | null = null;
  private panel: ToolPanel | null = null;
  private clearBtn: HTMLButtonElement | null = null;
  private barcodes = new Map<string, string | null>();
  /** The calculated fields' names, in the order they're worked out (the
   *  form's /CO), and whether it was changed here */
  private calcOrderNames: string[] = [];
  private calcOrderChanged = false;
  /** The pages' tab order (null: they differ), and whether it was set
   *  here (Apply writes it only then) */
  private tabOrderValue: TabOrder | null = '';
  private tabOrderChanged = false;
  private showTabNumbers = false;
  private bwip: Awaited<ReturnType<typeof loadBwip>> | null = null;
  private offDoc: () => void;

  constructor(private host: HostExtras) {
    this.el.className = 'ffc-left';
    this.offDoc = host.onDocChanged(() => this.docChanged());
    if (host.isBlank()) this.showBlank();
    else this.startEditing();
  }

  get tabId(): string {
    return this.host.tabId;
  }

  editing(): boolean {
    return !!this.layer;
  }

  panelEl(): HTMLElement {
    return this.props?.el ?? document.createElement('div');
  }

  // ---- starting empty: a blank page in a new tab ----

  private showBlank() {
    const panel = toolPanel(
      BLANK_SPEC,
      { popover: (a, c) => this.host.popover(a, c), docName: () => '' },
      (values) => void this.createBlank(panel, values)
    );
    this.el.replaceChildren(panel.el);
  }

  private async createBlank(panel: ToolPanel, values: Values) {
    const size =
      values.size === 'custom'
        ? [Number(values.width) || 612, Number(values.height) || 792]
        : (BLANK_SIZES[String(values.size)] ?? BLANK_SIZES.letter);
    panel.busy('Creating…');
    try {
      const bytes = await blankPdf(size[0], size[1]);
      const file = new File([bytes], 'Blank form.pdf', {
        type: 'application/pdf',
      });
      if (this.host.openNewWithTool) {
        await this.host.openNewWithTool(file);
      } else {
        await this.host.openNew(
          file,
          'Blank form opened in a new tab. Open Prepare a form on it to add fields.'
        );
        this.host.close();
      }
    } catch (err) {
      this.host.error(
        `Couldn't create the blank page: ${(err as Error).message ?? err}`
      );
    } finally {
      if (!this.disposed) panel.idle();
    }
  }

  // ---- preparing the form on the open document ----

  private startEditing() {
    this.drawEditPanel();
    this.props = new PropsPanel({
      fields: () => this.fields,
      selected: () => this.selected(),
      choose: (id) => {
        const f = this.fields.find((x) => x.id === id);
        this.select(id);
        if (f) this.host.goToPage(f.pageIndex + 1);
      },
      changed: (f, redraw) => this.changed(f, redraw),
      remove: (f) => this.remove(f),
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
      },
      fieldNames: (f) => this.fieldNames(f),
      calcOrder: () => void this.openCalcOrder(),
    });
    this.layer = new FieldLayer(this.host.viewer, this.tabId, {
      fields: () => this.fields,
      selected: () => this.selectedId,
      picked: () => this.pickedType,
      select: (id) => this.select(id),
      place: (type, page, box) => this.place(type, page, box),
      moved: (f) => {
        this.dirty = true;
        this.syncButtons();
        void f;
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

  private drawEditPanel() {
    this.panel = toolPanel(
      EDIT_SPEC,
      { popover: (a, c) => this.host.popover(a, c), docName: () => '' },
      () => void this.apply()
    );
    this.el.replaceChildren(this.panel.el);
    this.wirePanel();
  }

  /** Clear all fields, under the hint; and the panel's changes followed
   *  (the grid drawn again, Apply kept disabled while there's nothing) */
  private wirePanel() {
    const panel = this.panel;
    if (!panel) return;
    const root = panel.el;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'quiet-btn ffc-clear';
    clear.textContent = 'Clear all fields';
    clear.addEventListener('click', () => void this.clearAll());
    this.clearBtn = clear;
    const first = root.querySelector('.tp-group');
    first?.append(clear);
    // The field types (as the toolbar has them, with their names), what
    // the document has, and tips
    const types = TYPE_ORDER.map((t) => {
      const b = el(
        'button',
        { type: 'button', class: 'tp-tool-btn', 'aria-pressed': 'false' },
        icon(TYPES[t].icon, 16),
        el('span', {}, TYPES[t].label)
      );
      b.dataset.type = t;
      b.addEventListener('click', () =>
        this.pick(this.pickedType === t ? null : t)
      );
      return b;
    });
    this.countEl = el('p', { class: 'tp-hint ffc-count' });
    first?.after(
      el(
        'div',
        { class: 'tp-group ffc-left' },
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Field types'),
          el('div', { class: 'tp-tool-grid' }, ...types)
        ),
        el('div', { class: 'tp-field' }, this.countEl),
        el(
          'div',
          { class: 'tp-field ffc-form-actions' },
          el('span', { class: 'tp-label' }, 'Form'),
          ...(
            [
              ['Calculation order…', (): void => void this.openCalcOrder()],
              ['Import data…', (): void => void this.importData()],
              ['Export data…', (): void => void this.exportData()],
              [
                'Merge data files into spreadsheet…',
                (): void => void this.mergeData(),
              ],
            ] as const
          ).map(([label, run]) =>
            el(
              'button',
              { type: 'button', class: 'quiet-btn ffc-action', onClick: run },
              label
            )
          )
        ),
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Tips'),
          el(
            'ul',
            { class: 'tp-tips' },
            ...[
              'Drag on the page to draw a field at the size you want; a click places it at its usual size.',
              'Select a field to set its name, value and look in Form fields on the right.',
              'Arrow keys move the selected field (Shift for bigger steps); Delete removes it.',
              'Apply fields puts them into the document; Ctrl+Z undoes that.',
            ].map((t) => el('li', {}, t))
          )
        )
      )
    );
    const follow = (e: Event) => {
      if ((e.target as Element).closest?.('.tp-reset')) {
        // (the panel is drawn again with the defaults)
        setTimeout(() => {
          this.wirePanel();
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
  private countEl: HTMLElement | null = null;

  /** The left panel: the picked type, and the count of fields */
  private syncLeft() {
    for (const b of this.panel?.el.querySelectorAll<HTMLElement>(
      '.tp-tool-btn'
    ) ?? []) {
      const on = b.dataset.type === this.pickedType;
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

  private syncButtons() {
    this.syncLeft();
    const run = this.panel?.el.querySelector<HTMLButtonElement>('.tp-run');
    if (run) {
      run.disabled = !this.dirty || this.busy;
      run.title = this.dirty
        ? ''
        : this.fields.length
          ? 'Nothing to apply yet'
          : 'Add a field first';
    }
    if (this.clearBtn) this.clearBtn.disabled = !this.dirty || this.busy;
  }

  private grid(): GridOptions {
    const v = this.panel?.values() ?? {};
    return {
      on: v.grid !== false,
      always: !!v.gridAlways,
      cols: Math.min(14, Math.max(2, Number(v.gridCols) || 2)),
      rows: Math.min(14, Math.max(2, Number(v.gridRows) || 2)),
    };
  }

  private quickMode(): QuickMode {
    // (the toolbar's few; all ten are in the left panel)
    return {
      id: 'form-creator',
      label: 'Prepare a form',
      tools: TYPE_ORDER.map((t) => ({
        id: t,
        label: TYPES[t].label,
        icon: TYPES[t].icon,
        primary: PRIMARY_TYPES.has(t),
      })),
      active: () => this.pickedType,
      pick: (id) => this.pick(id as FieldType | null),
      close: () => void this.closeTool(),
    };
  }

  private pick(type: FieldType | null) {
    this.pickedType = type;
    this.layer?.setCapture(!!type);
    refreshQuickMode(this.tabId);
    this.syncLeft();
  }

  private async closeTool() {
    if (await this.canClose()) this.host.close();
  }

  async canClose(): Promise<boolean> {
    if (!this.dirty) return true;
    return this.host.ask(
      'Prepare a form',
      "Discard the fields you've added?",
      [
        { label: 'Discard', value: true },
        { label: 'Keep editing', value: false, kind: 'secondary' },
      ],
      false
    );
  }

  private selected(): PrepField | null {
    return this.fields.find((f) => f.id === this.selectedId) ?? null;
  }

  private select(id: string | null) {
    this.selectedId = id;
    this.props?.update();
    this.layer?.refresh();
    // The properties show beside the document
    if (id && openSidePanelId(this.tabId) !== PANEL_ID)
      openSidePanel(this.tabId, PANEL_ID);
  }

  private redrawAll() {
    this.props?.update();
    this.layer?.refresh();
    this.syncButtons();
  }

  private changed(f: PrepField, redraw = false) {
    this.dirty = true;
    syncLinked(this.fields, f);
    if (f.linkId) this.layer?.refresh();
    else this.layer?.refreshPage(f.pageIndex);
    if (redraw) this.props?.update();
    this.syncButtons();
  }

  private remove(f: PrepField) {
    this.fields = this.fields.filter((x) => x !== f);
    if (this.selectedId === f.id) this.selectedId = null;
    this.dirty = true;
    this.redrawAll();
  }

  private place(
    type: FieldType,
    pageIndex: number,
    box: { x: number; y: number; width?: number; height?: number }
  ) {
    const page = this.host.pageSizes()[pageIndex] ?? {
      width: 612,
      height: 792,
    };
    const min = minSize(type);
    let { width, height } = TYPES[type];
    let x: number;
    let y: number;
    if (box.width === undefined || box.height === undefined) {
      // A click: the field centred on it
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
    this.counter++;
    const f = newField(
      nextId(),
      type,
      this.counter,
      pageIndex,
      x,
      y,
      width,
      height
    );
    this.fields.push(f);
    this.dirty = true;
    this.pick(null);
    this.select(f.id);
    this.layer?.focus(f.id);
    this.syncButtons();
  }

  /** What's wrong with a field's name (BentoPDF's rules, radios too) */
  private nameError(f: PrepField, name: string): string | null {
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

  private radioGroupsFor(f: PrepField): string[] {
    const names = new Set<string>(this.docRadioGroups);
    for (const o of this.fields)
      if (o.type === 'radio' && o !== f) names.add(o.name);
    names.delete(f.name);
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  /** Names used twice, or by the document's other fields */
  private nameProblems(): PrepField[] {
    const out: PrepField[] = [];
    for (const f of this.fields)
      if (this.nameError(f, f.name) && !out.some((o) => o.name === f.name))
        out.push(f);
    return out;
  }

  private barcode(format: string, value: string): string | null | undefined {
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
   * are read again.
   */
  private async load() {
    const gen = ++this.loadGen;
    const bytes = await this.host.exportDoc();
    if (this.disposed || gen !== this.loadGen || !bytes) return;
    let loaded: Awaited<ReturnType<typeof loadForm>> | null = null;
    try {
      loaded = await loadForm(bytes, nextId);
    } catch (err) {
      console.error(err);
      this.host.toast(
        /encrypt/i.test(String(err))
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
    this.fields = [...(loaded?.fields ?? []), ...kept];
    this.extracted = loaded?.extracted ?? new Set();
    this.reserved = loaded?.reserved ?? new Set();
    this.docRadioGroups = loaded?.radioGroups ?? new Set();
    this.counter = Math.max(this.counter, loaded?.counter ?? 0);
    // (an order set here and not applied yet stays)
    if (!this.calcOrderChanged) this.calcOrderNames = loaded?.calcOrder ?? [];
    if (!this.tabOrderChanged) this.tabOrderValue = loaded?.tabOrder ?? '';
    this.dirty =
      kept.length > 0 || this.calcOrderChanged || this.tabOrderChanged;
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
    // (the panel drawn again only for another field: not while typing in
    // a new field's box)
    if (this.selected() !== before) this.props?.redrawProps();
    this.redrawAll();
  }

  private docChanged() {
    if (this.disposed) return;
    if (!this.layer) {
      // A document was opened in this empty workspace
      if (!this.host.isBlank()) this.startEditing();
      return;
    }
    // (Apply reads the document itself once it's done)
    if (this.applying) return;
    void this.load();
  }

  private async clearAll() {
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
    const before = {
      fields: this.fields.map((f) => ({
        ...f,
        options: f.options ? [...f.options] : undefined,
      })),
      selected: this.selectedId,
    };
    this.fields = this.fields.filter((f) => f.origin === 'doc');
    this.selectedId = null;
    await this.load();
    this.host.toast('Cleared the fields', {
      label: 'Undo',
      onClick: () => {
        if (this.disposed) return;
        this.fields = before.fields;
        this.selectedId = before.selected;
        this.dirty = true;
        this.props?.redrawProps();
        this.redrawAll();
      },
    });
  }

  /** Writes the fields into the document (one Undo step) */
  private async apply() {
    if (this.busy || !this.dirty) return;
    const problems = this.nameProblems();
    if (problems.length) {
      await this.host.ask(
        'Rename fields',
        `Some names are already used: ${problems.map((f) => f.name).join(', ')}. Rename them first.`,
        [{ label: 'OK', value: true }],
        true
      );
      if (!this.disposed) this.select(problems[0].id);
      return;
    }
    const written = [...this.fields];
    const fields: BuildField[] = written.map((f) => ({
      ...f,
      targetFieldName:
        f.action === 'showHide'
          ? (written.find((t) => t.id === f.targetFieldId)?.name ??
            (f.targetFieldId ? undefined : f.targetFieldName))
          : f.targetFieldName,
    }));
    const replace = [...this.extracted];
    const n = fields.length;
    this.busy = true;
    this.applying = true;
    this.syncButtons();
    this.panel?.busy('Adding fields…');
    let ok: boolean;
    try {
      const options = {
        calcOrder: this.calcNames(),
        tabOrder:
          this.tabOrderChanged && this.tabOrderValue !== null
            ? this.tabOrderValue
            : undefined,
      };
      ok = await this.host.apply(
        (bytes) => buildForm(bytes, fields, replace, options),
        n ? `Added ${n} field${n === 1 ? '' : 's'}` : 'Removed the fields',
        "Couldn't add the fields"
      );
    } finally {
      this.busy = false;
      this.applying = false;
      if (!this.disposed) this.panel?.idle();
    }
    if (this.disposed) return;
    if (ok) {
      // They're the document's now: read back from it
      for (const f of written) f.origin = 'doc';
      this.calcOrderChanged = this.tabOrderChanged = false;
      await this.load();
    }
    this.syncButtons();
  }

  // ---- tab order and calculation order ----

  /** The fields in tab order, page by page (by row or column, or in the
   *  list's own order: the order they're written in, which is the tab
   *  order when it's manual) */
  private ordered(): PrepField[] {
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
  private tabNumbers(): Map<string, number> {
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

  private setTabOrder(order: TabOrder) {
    // (ordering by hand starts from the order shown)
    if (order === 'W') this.fields = this.ordered();
    this.tabOrderValue = order;
    this.tabOrderChanged = true;
    this.dirty = true;
    this.redrawAll();
  }

  /** Moves a field before or after its neighbour on the page: the tab
   *  order becomes manual (as dragging in Acrobat's Fields panel does) */
  private move(f: PrepField, dir: -1 | 1) {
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
    this.redrawAll();
  }

  /** The other fields that hold a value, by name (once each), for a
   *  calculation */
  private fieldNames(f: PrepField): string[] {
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

  /** The calculated fields' names, in calculation order (new ones last) */
  private calcNames(): string[] {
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

  /** Set field calculation order (Acrobat's Prepare form ▸ More) */
  private async openCalcOrder() {
    const order = await orderDialog(
      'Calculation order',
      'Fields are worked out in this order. Put a field after the fields it uses.',
      this.calcNames()
    );
    if (!order || this.disposed) return;
    this.calcOrderNames = order;
    this.calcOrderChanged = true;
    this.dirty = true;
    this.syncButtons();
  }

  // ---- form data ----

  /** The values the fields will have once applied, by name */
  private data(): DataField[] {
    const out: DataField[] = [];
    const seen = new Set<string>();
    for (const f of this.ordered()) {
      if (seen.has(f.name)) continue;
      const same = this.fields.filter((o) => o.name === f.name);
      switch (f.type) {
        case 'text':
        case 'date':
        case 'dropdown':
        case 'optionlist':
          out.push({ name: f.name, value: f.defaultValue });
          break;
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

  private async exportData() {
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
  private async importData() {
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
          if (!value || f.options?.includes(value)) {
            f.defaultValue = value;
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
      this.host.toast(`None of the fields in ${picked.file} are in this form.`);
      return;
    }
    this.dirty = true;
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
          this.fields = before;
          this.props?.redrawProps();
          this.redrawAll();
        },
      }
    );
  }

  private async mergeData() {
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
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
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
    if (e.key === 'Escape') {
      if (this.pickedType) {
        this.pick(null);
        return true;
      }
      if (this.selectedId) {
        this.select(null);
        return true;
      }
      return false;
    }
    const f = this.selected();
    if (!f) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.remove(f);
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
    const page = this.host.pageSizes()[f.pageIndex];
    f.x = Math.max(
      0,
      Math.min((page?.width ?? Infinity) - f.width, f.x + m[0])
    );
    f.y = Math.max(
      0,
      Math.min((page?.height ?? Infinity) - f.height, f.y + m[1])
    );
    this.dirty = true;
    this.layer.refreshPage(f.pageIndex);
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
const instances = new Map<string, FormPrep>();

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

/** Where each control of BentoPDF's page went (for a coverage test; its
 *  properties panel's ids, built per selection, are in the props panel) */
export const BENTO_IDS: Record<string, string> = {
  dropZone: 'the open document',
  pdfFileInput: 'the open document',
  pdfUploadInput: 'dead on its page: dropped',
  fileList: 'dead on its page: dropped',
  blankPdfBtn: 'Blank form shows by itself when nothing is open',
  pageSizeSelect: 'Blank form ▸ Page size',
  customWidth: 'Blank form ▸ Width (pt)',
  customHeight: 'Blank form ▸ Height (pt)',
  confirmBlankBtn: 'Create blank page',
  prevPageBtn: "Paperwing's viewer",
  pageIndicator: "Paperwing's page box",
  nextPageBtn: "Paperwing's viewer",
  gotoPageInput: "Paperwing's page box",
  gotoPageBtn: "Paperwing's page box",
  enableGridCheckbox: 'More options ▸ Grid',
  gridVInput: 'More options ▸ Columns',
  gridHInput: 'More options ▸ Rows',
  toggleGridBtn: 'More options ▸ Always show the grid',
  resetBtn: 'Clear all fields',
  addPageBtn: "Paperwing's page insertion (Page thumbnails, Add blank page)",
  pdfCanvas: "Paperwing's pages (form-creator-page.ts)",
  propertiesPanel: 'Form fields panel (form-creator-props.ts)',
  fieldCount: 'Form fields ▸ N fields',
  downloadBtn: 'Apply fields',
  errorModal: "Paperwing's dialogs and toasts",
};

const tool: CustomTool = {
  id: 'form-creator',
  startsEmpty: true,
  mount(host): MountedTool {
    const prep = new FormPrep(host);
    return {
      el: prep.el,
      dispose: () => prep.dispose(),
      canClose: () => prep.canClose(),
    };
  },
};

export default tool;
