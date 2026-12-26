/**
 * Request signature: marks where someone signs, and emails them the PDF.
 * They sign it on Paperwing's signing page (src/sign/) and email it back.
 * - left panel: who signs, what they sign and fill in, Email request
 * - on the page, the toolbar and Form fields: field-editor.ts, as in
 *   Prepare a form
 * The fields are ordinary form fields; what each is for travels beside them
 * (src/acro/sign-request/).
 */
import type { CustomTool } from '../custom';
import { toolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import { el } from '../dom';
import { key } from '../../desktop';
import type { Role, SignRequest } from '../../sign-request/request';
import {
  TYPES,
  isSquare,
  takesRequired,
  type FieldType,
  type PrepField,
} from './form-creator-model';
import {
  FieldEditor,
  mounted,
  type FieldCue,
  type FieldPick,
  type PlacedBox,
} from './field-editor';
import { blockRows } from './request-signature-block';

interface RequestPick extends FieldPick {
  role: Role;
}

const LINE = { width: 170, height: 22 };
const SIGNATURE = { width: 170, height: 40 };

const BLOCK = 'block';

const SIGNING: RequestPick[] = [
  {
    id: BLOCK,
    type: 'signature',
    role: 'signature',
    label: 'Signature block',
    icon: 'signatureBlock',
    primary: true,
    wide: true,
  },
  {
    id: 'signature',
    type: 'signature',
    role: 'signature',
    label: 'Signature',
    icon: 'sign',
    primary: true,
    size: SIGNATURE,
  },
  {
    id: 'initials',
    type: 'signature',
    role: 'initials',
    label: 'Initials',
    icon: 'initials',
    primary: true,
    size: { width: 64, height: 30 },
  },
  {
    id: 'name',
    type: 'text',
    role: 'name',
    label: 'Name',
    icon: 'person',
    size: LINE,
  },
  {
    id: 'signed',
    type: 'date',
    role: 'date',
    label: 'Date signed',
    icon: 'dateSigned',
    primary: true,
    size: { width: 110, height: 22 },
  },
  {
    id: 'text',
    type: 'text',
    role: 'other',
    label: 'Text field',
    icon: 'form',
    size: LINE,
  },
  {
    id: 'checkbox',
    type: 'checkbox',
    role: 'other',
    label: 'Checkbox',
    icon: 'squareCheck',
  },
];

/** Prepare a form's other types, as they are there */
const OTHER_TYPES: FieldType[] = [
  'date',
  'radio',
  'dropdown',
  'optionlist',
  'button',
  'image',
  'barcode',
];

const MORE: RequestPick[] = [
  {
    id: 'email',
    type: 'text',
    role: 'email',
    label: 'Email',
    icon: 'mail',
    size: LINE,
  },
  {
    id: 'company',
    type: 'text',
    role: 'company',
    label: 'Company',
    icon: 'company',
    size: LINE,
  },
  {
    id: 'title',
    type: 'text',
    role: 'title',
    label: 'Title',
    icon: 'jobTitle',
    size: LINE,
  },
  ...OTHER_TYPES.map(
    (type): RequestPick => ({
      id: type,
      type,
      role: 'other',
      label: TYPES[type].label,
      icon: TYPES[type].icon,
    })
  ),
];

const PICKS = [...SIGNING, ...MORE];
const pickOf = (id: string) => PICKS.find((p) => p.id === id)!;

/** What the signature block places, from the top */
const BLOCK_PICKS = ['signature', 'name', 'title', 'signed'].map(pickOf);

const SPEC = defineTool({
  id: 'request-signature',
  groups: [
    {
      title: 'Who signs',
      fields: [
        {
          key: 'name',
          kind: 'text',
          label: 'Name',
          default: '',
          placeholder: 'Optional',
          remember: false,
        },
        {
          key: 'email',
          kind: 'text',
          label: 'Email',
          default: '',
          placeholder: 'Optional',
          remember: false,
        },
      ],
    },
    {
      title: 'For signing',
      fields: [
        {
          key: 'hint',
          kind: 'note',
          label: 'Pick a field, then click or drag on the page.',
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
  action: { label: 'Email request', busy: 'Preparing the PDF…', bento: '' },
  result: 'apply',
  done: '',
  ignore: {},
});

class RequestEditor extends FieldEditor {
  protected readonly toolId = 'request-signature';
  protected readonly toolName = 'Request signature';

  protected picks(): FieldPick[] {
    return PICKS;
  }

  // ---- the left panel ----

  protected drawEditPanel() {
    this.panel = toolPanel(
      SPEC,
      { popover: (a, c) => this.host.popover(a, c), docName: () => '' },
      (values) => void this.request(values)
    );
    this.el.replaceChildren(this.panel.el);
    this.wirePanel();
  }

  private wirePanel() {
    const signing = this.panel?.el.querySelectorAll('.tp-group')[1];
    signing?.append(this.pickGrid(null, SIGNING));
    signing?.after(
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'More fields'),
        this.pickGrid(null, MORE),
        this.countLine(),
        this.clearButton(),
        this.tips(
          'Fields marked * have to be filled in. Change that, or a field’s name and look, in Form fields on the right.',
          'Shift+click fields to select several: line them up or make them the same size in Form fields.',
          `${key('Ctrl+C')}, ${key('Ctrl+V')} and ${key('Ctrl+D')} copy, paste and duplicate fields; ${key('Ctrl+Z')} undoes each step.`
        )
      )
    );
    this.followPanel(() => this.wirePanel());
  }

  /** (a request can be sent again with nothing changed) */
  protected runState() {
    return { disabled: this.busy, title: '' };
  }

  /** The person last asked to sign this document */
  protected loadedRequest(request: SignRequest | null) {
    const who = request?.signers[0];
    const now = this.panel?.values();
    if (!who || !now || now.name || now.email) return;
    this.panel?.setValues({ name: who.name, email: who.email });
    this.wirePanel();
  }

  // ---- fields ----

  /** A field for a person to fill in: nothing hides the page behind it, it
   *  has to be filled in (a title doesn't), and other PDF apps say what
   *  it's for */
  protected prepare(f: PrepField, pick: FieldPick) {
    const { role, type, label } = pick as RequestPick;
    f.role = role;
    f.required =
      role !== 'title' && (takesRequired(type) || type === 'signature');
    if (pick.size) {
      f.name = this.freeName(label);
      f.tooltip = label;
      f.transparentBackground = true;
      f.hideBorder = true;
    }
    // (the month as a word: read the same way everywhere)
    if (role === 'date') f.dateFormat = 'mmm d, yyyy';
  }

  /** "Name", then "Name_2"… */
  private freeName(base: string): string {
    const used = new Set([...this.reserved, ...this.fields.map((f) => f.name)]);
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    return name;
  }

  protected cue(f: PrepField): FieldCue | undefined {
    if (!f.role || isSquare(f.type)) return undefined;
    const pick =
      f.role === 'other'
        ? f.type === 'text'
          ? pickOf('text')
          : undefined
        : PICKS.find((p) => p.role === f.role && p.id !== BLOCK);
    return pick && { icon: pick.icon, text: pick.label };
  }

  protected starred(f: PrepField): boolean {
    return f.required;
  }

  protected place(id: string, pageIndex: number, box: PlacedBox) {
    if (id !== BLOCK) return super.place(id, pageIndex, box);
    // Signature, name, title and date signed, one under the other
    const { rows, size, least } = blockRows(
      BLOCK_PICKS.map((p) => p.size!.height)
    );
    const turned = this.turnOf(pageIndex) % 180 !== 0;
    const [w, h] = turned
      ? [least.height, least.width]
      : [least.width, least.height];
    const at = this.placeBox('signature', size, pageIndex, {
      ...box,
      ...(box.width !== undefined && box.height !== undefined
        ? { width: Math.max(w, box.width), height: Math.max(h, box.height) }
        : {}),
    });
    const placed = rows(at).map((r, i) =>
      this.addField(BLOCK_PICKS[i], pageIndex, { ...r, turn: at.turn })
    );
    this.placed('Add signature block', placed);
  }

  // ---- the request ----

  private async request(values: Values) {
    if (this.busy) return;
    const who = String(values.name ?? '').trim();
    if (!this.fields.some((f) => f.type === 'signature' && !f.readOnly)) {
      await this.host.ask(
        'Add a signature field',
        `There’s nowhere to sign yet. Pick Signature block or Signature, then click where ${who || 'they'} should sign.`,
        [{ label: 'OK', value: true }],
        true
      );
      return;
    }
    await this.apply();
  }
}

const tool: CustomTool = {
  id: 'request-signature',
  mount: (host) => mounted(new RequestEditor(host).start()),
};

export default tool;
