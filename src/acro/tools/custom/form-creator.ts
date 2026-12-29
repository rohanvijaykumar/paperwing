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
 * All but the left panel is field-editor.ts, shared with Request signature.
 */
import type { CustomTool } from '../custom';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import { el } from '../dom';
import { key } from '../../desktop';
import {
  BLANK_SIZES,
  TYPES,
  TYPE_ORDER,
  type FieldType,
} from './form-creator-model';
import { blankPdf } from './form-creator-build';
import { FieldEditor, mounted, type FieldPick } from './field-editor';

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

const PICKS: FieldPick[] = TYPE_ORDER.map((type) => ({
  id: type,
  type,
  label: TYPES[type].label,
  icon: TYPES[type].icon,
  primary: PRIMARY_TYPES.has(type),
}));

class FormPrep extends FieldEditor {
  protected readonly toolId = 'form-creator';
  protected readonly toolName = 'Prepare a form';

  protected picks(): FieldPick[] {
    return PICKS;
  }

  /** (fields added or changed and not applied yet: in the document, they go
   *  where their page goes) */
  protected beforePages(): Promise<unknown> | void {
    if (this.dirty && !this.nameProblems().length) return this.apply();
  }

  // ---- starting empty: a blank page in a new tab ----

  protected showBlank() {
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

  // ---- the left panel ----

  protected drawEditPanel() {
    this.panel = toolPanel(
      EDIT_SPEC,
      { popover: (a, c) => this.host.popover(a, c), docName: () => '' },
      () => void this.apply()
    );
    this.el.replaceChildren(this.panel.el);
    this.wirePanel();
  }

  /** Under the hint: Clear all fields, the field types (as the toolbar has
   *  them, with their names), what the document has, and tips */
  private wirePanel() {
    const first = this.panel?.el.querySelector('.tp-group');
    first?.append(this.clearButton());
    first?.after(
      el(
        'div',
        { class: 'tp-group ffc-left' },
        this.pickGrid('Field types', this.picks()),
        this.countLine(),
        el(
          'div',
          { class: 'tp-field ffc-form-actions' },
          el('span', { class: 'tp-label' }, 'Form'),
          ...(
            [
              [
                'Request signature…',
                (): void => void this.handOver('request-signature'),
              ],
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
        this.tips(
          'Drag on the page to draw a field at the size you want; a click places it at its usual size.',
          'Select a field to set its name, value and look in Form fields on the right.',
          'Arrow keys move the selected field (Shift for bigger steps); Delete removes it.',
          'Shift+click fields to select several: line them up or make them the same size in Form fields.',
          `${key('Ctrl+C')}, ${key('Ctrl+V')} and ${key('Ctrl+D')} copy, paste and duplicate fields; ${key('Ctrl+Z')} undoes each step.`,
          `Apply fields puts them into the document; ${key('Ctrl+Z')} undoes that.`
        )
      )
    );
    this.followPanel(() => this.wirePanel());
  }
}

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
  mount: (host) => mounted(new FormPrep(host).start()),
};

export default tool;
