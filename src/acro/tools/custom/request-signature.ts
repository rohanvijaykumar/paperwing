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
import { defineTool } from '../spec';
import { el } from '../dom';
import { desktop, isMac, key, type ShareResult } from '../../desktop';
import { handOver } from '../../pieces';
import { requestEmail } from '../../sign-request/email';
import {
  type Calc,
  type Group,
  type Person,
  type RequestField,
  type Role,
  type SignRequest,
} from '../../sign-request/request';
import { writeRequest } from '../../sign-request/request-pdf';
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
import {
  RequestForm,
  signerColour,
  signerSettings,
  type Request,
} from './request-signature-form';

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

/** What a person can't fill in */
const NOT_FILLED: FieldType[] = ['button', 'image', 'barcode'];

export const isFilledIn = (f: PrepField) =>
  !NOT_FILLED.includes(f.type) && (!f.readOnly || !!calcOf(f));

/** A total the signing page works out (the standard kinds) */
const calcOf = (f: PrepField): Calc | undefined =>
  f.calculate?.kind === 'simple' && f.calculate.fields.length
    ? { op: f.calculate.op, fields: f.calculate.fields }
    : undefined;

/** The groups of checkboxes with a number to tick */
export function requestGroups(fields: PrepField[]): Group[] {
  const all = new Map<string, Group>();
  for (const f of fields) {
    if (!f.group || f.type !== 'checkbox' || f.readOnly) continue;
    const g = all.get(f.group.id) ?? {
      fields: [],
      min: f.group.min,
      max: f.group.max,
    };
    if (!g.fields.includes(f.name)) g.fields.push(f.name);
    all.set(f.group.id, g);
  }
  // (a checkbox may have been deleted since)
  return [...all.values()]
    .map((g) => {
      const max = Math.min(g.max, g.fields.length);
      return { ...g, min: Math.min(g.min, max), max };
    })
    .filter((g) => g.min > 0 || g.max < g.fields.length);
}

/** The fields the signers fill in, by name */
export function requestFields(fields: PrepField[]): SignRequest['fields'] {
  const names = new Set(fields.map((f) => f.name));
  // (no prototype: a field may be called "constructor")
  const out: Record<string, RequestField> = Object.create(null);
  for (const f of fields) {
    if (!isFilledIn(f)) continue;
    const calc = calcOf(f);
    const when = f.when && names.has(f.when.field) ? f.when : undefined;
    out[f.name] ??= {
      role: f.role ?? 'other',
      signer: f.signer ?? 0,
      ...(f.type === 'date' && f.dateFormat ? { format: f.dateFormat } : {}),
      ...(f.hint?.trim() ? { hint: f.hint.trim() } : {}),
      ...(when ? { when } : {}),
      ...(calc ? { calc } : {}),
    };
  }
  return out;
}

const SPEC = defineTool({
  id: 'request-signature',
  groups: [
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
      () => void this.request()
    );
    this.el.replaceChildren(this.panel.el);
    this.wirePanel();
  }

  /** Who signs, who asks, and what goes with it */
  private form = new RequestForm({
    changed: () => {
      this.owned();
      this.syncButtons();
    },
    removed: (i) => this.signerRemoved(i),
    moved: (a, b) => this.signersSwapped(a, b),
    fieldsOf: (i) => this.fields.filter((f) => (f.signer ?? 0) === i).length,
  });

  private wirePanel() {
    const signing = this.panel?.el.querySelector('.tp-group');
    signing?.before(this.form.people, this.form.from);
    signing?.querySelector('.tp-group-title')?.after(this.form.assign);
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
          'Fields marked * have to be filled in. Select a field to change that, or to say how to fill it in, in Form fields on the right.',
          'Shift+click fields to select several: line them up or make them the same size in Form fields.',
          `${key('Ctrl+C')}, ${key('Ctrl+V')} and ${key('Ctrl+D')} copy, paste and duplicate fields; ${key('Ctrl+Z')} undoes each step.`
        )
      ),
      this.form.more
    );
    this.followPanel(() => {
      this.form.reset();
      this.wirePanel();
    });
  }

  // ---- more than one signer ----

  /** The fields drawn again in their signers' colours */
  private owned() {
    this.layer?.refresh();
    this.props?.update();
  }

  private signerRemoved(i: number) {
    let n = 0;
    for (const f of this.fields) {
      const s = f.signer ?? 0;
      if (s === i) n++;
      if (s >= i && s > 0) f.signer = s - 1;
    }
    if (n) {
      this.dirty = true;
      this.record('Remove a signer');
      this.host.toast(
        `${n === 1 ? 'Their field is' : `Their ${n} fields are`} now ${this.form.called(Math.max(0, i - 1))}’s`
      );
    }
    this.owned();
  }

  private signersSwapped(a: number, b: number) {
    for (const f of this.fields) {
      const s = f.signer ?? 0;
      if (s === a) f.signer = b;
      else if (s === b) f.signer = a;
    }
    this.owned();
  }

  protected tint(f: PrepField): string | undefined {
    return this.form.signers.length > 1 && isFilledIn(f)
      ? signerColour(f.signer ?? 0)
      : undefined;
  }

  protected lead(fields: PrepField[]): HTMLElement[] {
    const mine = fields.filter(isFilledIn);
    if (mine.length !== fields.length) return [];
    return signerSettings({
      fields,
      all: this.fields,
      signers: this.form.signers.map((_, i) => this.form.called(i)),
      changed: (redraw, label) => {
        // (a radio button's group is one field)
        for (const f of fields)
          for (const x of this.fields)
            if (x !== f && x.name === f.name) {
              x.required = f.required;
              x.signer = f.signer;
              x.hint = f.hint;
              x.when = f.when;
            }
        this.changed(fields[0], redraw, label);
        if (redraw) this.owned();
      },
      redraw: () => this.props?.redrawProps(),
    });
  }

  protected fieldRenamed(from: string, to: string) {
    for (const f of this.fields)
      if (f.when?.field === from) f.when = { ...f.when, field: to };
  }

  /** (a request can be sent again with nothing changed) */
  protected runState() {
    return { disabled: this.busy, title: '' };
  }

  /** The people last asked to sign this document */
  protected wasLoaded() {
    if (this.loaded?.request) this.form.take(this.loaded.request);
    this.owned();
  }

  // ---- fields ----

  /** A field for a person to fill in: nothing hides the page behind it, it
   *  has to be filled in (a title doesn't), and other PDF apps say what
   *  it's for */
  protected prepare(f: PrepField, pick: FieldPick) {
    const { role, type, label } = pick as RequestPick;
    f.role = role;
    if (this.form.current) f.signer = this.form.current;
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
    // (called what the signer sees)
    return pick && { icon: pick.icon, text: f.tooltip.trim() || pick.label };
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

  private async request() {
    if (this.busy) return;
    const { signers } = this.form;
    const signer = signers[0].name.trim();
    if (this.locked)
      return this.say(
        'This PDF is password-protected',
        'Whoever signs it couldn’t open it on the signing page. Remove its password first (Protect ▸ Remove password), then email the request.'
      );
    if (!this.fields.some((f) => f.type === 'signature' && !f.readOnly))
      return this.say(
        'Add a signature field',
        `There’s nowhere to sign yet. Pick Signature block or Signature, then click where ${signer || 'they'} should sign.`
      );
    if (signers.length > 1)
      for (const i of signers.keys())
        if (!this.fields.some((f) => (f.signer ?? 0) === i && isFilledIn(f)))
          return this.say(
            `Nothing for ${this.form.called(i)} to fill in`,
            `Choose ${this.form.called(i)} under Fields for, then add a field for them. Or take them out of Who signs.`
          );
    // (said beside what has to be put right)
    const filled = this.form.check();
    if (!filled) return;
    if (!desktop?.requests) {
      this.host.toast('Requests are sent from the Paperwing desktop app.');
      return;
    }
    const marks = this.pendingRedactions();
    if (marks)
      return this.say(
        'Apply redactions first',
        `${marks === 1 ? '1 redaction mark isn’t' : `${marks} redaction marks aren’t`} applied yet, so the text under ${marks === 1 ? 'it' : 'them'} would still be in the PDF you send. Apply ${marks === 1 ? 'it' : 'them'} in Redact, then email the request.`
      );
    if (this.loaded?.signed && !(await this.mayBreakSignatures())) return;
    if (this.disposed) return;
    await this.send(filled);
  }

  /** Redaction marks in the document that aren't applied yet */
  private pendingRedactions(): number {
    try {
      const redaction = this.host.viewer.cap('redaction') as {
        getState?(): { pendingCount?: number };
      };
      return redaction.getState?.().pendingCount ?? 0;
    } catch {
      // (nothing was ever redacted here)
      return 0;
    }
  }

  private async say(title: string, message: string) {
    await this.host.ask(title, message, [{ label: 'OK', value: true }], true);
  }

  /** (asked each time: the copy sent is the one that matters) */
  private mayBreakSignatures(): Promise<boolean> {
    return this.host.ask(
      'Send a digitally signed PDF?',
      `${this.host.docName()} is digitally signed with a certificate. Adding the request changes it, so that signature will no longer be valid in the PDF you send. To keep it valid, have the others sign first, and sign with your certificate last.`,
      [
        { label: 'Cancel', value: false, kind: 'secondary' },
        { label: 'Send anyway', value: true, kind: 'primary' },
      ],
      false
    );
  }

  /** The fields go into the document with the request, a copy of just that
   *  PDF is kept, and it's attached to an email */
  private async send({ signers, from, ...more }: Request) {
    const signer = signers[0];
    const requests = desktop!.requests!;
    const name = this.host.docName();
    const { path } =
      this.host.openDocuments().find((d) => d.id === this.tabId) ?? {};
    const groups = requestGroups(this.fields);
    const request: SignRequest = {
      id: crypto.randomUUID(),
      from,
      signers,
      fields: requestFields(this.fields),
      ...(groups.length ? { groups } : {}),
      ...more,
      sent: new Date().toISOString(),
    };
    const { id } = request;
    const ok = await this.apply({
      always: true,
      busy: 'Preparing the email…',
      done: '',
      failed: 'Couldn’t prepare the request',
      // (words redacted on the page can be in its title or bookmarks too)
      start: await this.host.cleanToSend(),
      finish: (doc) => writeRequest(doc, request),
      made: async (bytes) => {
        const kept = await handOver(desktop!, bytes, (data) =>
          requests.keep(id, { name, to: signer.email, path }, data)
        ).catch(() => false);
        if (!kept) throw new Error('a copy of it couldn’t be saved');
      },
    });
    if (!ok) {
      // (it wasn't sent)
      void requests.delete(id).catch(() => {});
      return;
    }
    this.host.requestSent(id);
    this.host.toast(`Opening an email with ${name} attached…`);
    const sent = await requests
      .email(
        id,
        requestEmail(name, signer, from, {
          ...more,
          passedOn: signers.length > 1,
        })
      )
      .catch((): ShareResult => ({ ok: false }));
    this.tell(id, name, signer, sent);
  }

  /** What's left to do in the email app, if anything */
  private tell(id: string, name: string, signer: Person, res: ShareResult) {
    const paste = isMac ? '⌘V' : 'Ctrl+V';
    if (!res.ok)
      this.host.toast(
        `Couldn’t open an email app for ${name}`,
        {
          label: 'Copy the PDF',
          onClick: () =>
            void desktop!
              .requests!.copy(id)
              .then((r) =>
                this.host.toast(
                  r.ok
                    ? `${name} is copied: paste it (${paste}) into an email`
                    : `Couldn’t copy ${name}`
                )
              ),
        },
        12000
      );
    else if (res.via === 'mailto')
      this.host.toast(
        res.copied
          ? `${name} is copied: paste it (${paste}) into the email to attach it`
          : `Attach ${name} to the email (it couldn’t be copied)`,
        undefined,
        12000
      );
    else if (res.messageCopied)
      this.host.toast(
        `The message is copied: paste it (${paste}) into the email${signer.email ? `, and address it to ${signer.email}` : ''}`,
        undefined,
        12000
      );
  }
}

const tool: CustomTool = {
  id: 'request-signature',
  mount: (host) => mounted(new RequestEditor(host).start()),
};

export default tool;
