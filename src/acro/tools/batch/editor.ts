/**
 * A batch action's editor, in the document area (actions.ts):
 * Acrobat's Create New Action / Edit Action as one page. Its name and
 * description, the files to process, the steps in order (each with the
 * tool's own options, drawn by panel.ts, and Prompt user), instructions,
 * and Save to with the file names. A list, as Acrobat's, not a graph:
 * steps.ts and runner.ts say how a list keeps what the Workflow Builder's
 * branches did.
 */
import type { CustomToolHost } from '../custom';
import { el } from '../dom';
import { icon, toolIcon } from '../../icons';
import { desktop } from '../../desktop';
import { toolPanel } from '../panel';
import { defaults, type Values } from '../spec';
import {
  MAX_DESCRIPTION,
  MAX_NAME,
  MAX_STEPS,
  check,
  instructionStep,
  moveStep,
  toolStep,
  type BatchAction,
  type SaveTo,
  type Step,
} from '../../batch/model';
import {
  STEP_GROUPS,
  allSteps,
  askedFields,
  catalog,
  editSpec,
  stepDef,
  summary,
  type StepDef,
} from '../../batch/steps';
import { outputName } from '../../batch/naming';
import { checkRow, dialog } from './ui';

let uid = 0;
/** Two sets of values alike, whatever order their keys are in */
const sameValues = (a: Values, b: Values): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
};
const nextId = (p: string) => `${p}-${++uid}`;

export interface EditorDone {
  /** Saved (the action as it is now), or null for Cancel */
  action: BatchAction | null;
}

/** Saying what Save to does, by where */
const SAVE_TO: { value: SaveTo; label: string; web?: string }[] = [
  {
    value: 'same',
    label: 'The same folder as the original files',
    web: 'Downloaded (a browser saves files to your downloads)',
  },
  { value: 'ask', label: 'A folder I choose when it starts' },
  { value: 'folder', label: 'A specific folder' },
  { value: 'tabs', label: "Open them in Paperwing (don't save)" },
];

export class ActionEditor {
  readonly el: HTMLElement;
  private a: BatchAction;
  private stepsEl: HTMLElement;
  private problemsEl: HTMLElement;
  private sourcesEl: HTMLElement;
  private saveToEl: HTMLElement;
  /** Steps whose options are open */
  private open = new Set<string>();
  private dirty = false;

  constructor(
    private host: CustomToolHost,
    action: BatchAction,
    private isNew: boolean,
    /** Names other actions use (a name must be its own) */
    private takenName: (name: string) => boolean,
    private done: (result: EditorDone) => void
  ) {
    this.a = structuredClone(action);
    // A new action's first step's options are open
    this.stepsEl = el('ol', { class: 'ba-steps', 'aria-label': 'Steps' });
    this.problemsEl = el('div', { class: 'ba-problems', role: 'alert' });
    this.sourcesEl = el('div', { class: 'ba-sources' });
    this.saveToEl = el('div', { class: 'ba-saveto' });
    const nameId = nextId('ba-name');
    const descId = nextId('ba-desc');
    const name = el('input', {
      id: nameId,
      type: 'text',
      class: 'pref-select tp-control tp-text ba-name-input',
      maxlength: String(MAX_NAME),
      spellcheck: 'false',
    });
    name.value = this.a.name;
    name.addEventListener('input', () => {
      this.a.name = name.value;
      this.touch();
    });
    const desc = el('textarea', {
      id: descId,
      class: 'pref-select tp-control tp-textarea',
      rows: '2',
      maxlength: String(MAX_DESCRIPTION),
    });
    desc.value = this.a.description;
    desc.addEventListener('input', () => {
      this.a.description = desc.value;
      this.touch();
    });
    const save = el(
      'button',
      {
        type: 'button',
        class: 'accent-btn ba-save',
        onClick: () => this.save(),
      },
      'Save action'
    );
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn', onClick: () => void this.cancel() },
      'Cancel'
    );
    const addStep = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn ba-add-step',
        onClick: () => void this.pickStep(),
      },
      icon('plus', 14),
      'Add a step'
    );
    const addNote = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        onClick: () => {
          if (this.a.steps.length >= MAX_STEPS) return;
          const s = instructionStep('');
          this.a.steps.push(s);
          this.open.add(s.id);
          this.touch();
          this.drawSteps();
          this.focusStep(s.id);
        },
      },
      icon('text', 14),
      'Add an instruction'
    );
    this.el = el(
      'div',
      { class: 'ba-view ba-editor' },
      el(
        'div',
        { class: 'ba-view-inner' },
        el(
          'div',
          { class: 'ba-editor-head' },
          el('h2', {}, isNew ? 'New action' : 'Edit action'),
          el('div', { class: 'ba-editor-buttons' }, cancel, save)
        ),
        this.problemsEl,
        this.section(
          'Name and description',
          el('label', { class: 'tp-label', for: nameId }, 'Name'),
          name,
          el('label', { class: 'tp-label', for: descId }, 'Description'),
          desc
        ),
        this.section('Files to process', this.sourcesEl),
        this.section(
          'Steps',
          el(
            'p',
            { class: 'ba-hint' },
            'Each file goes through the steps in this order. Prompt user asks for the step’s options each time the action starts.'
          ),
          this.stepsEl,
          el('div', { class: 'ba-step-adds' }, addStep, addNote)
        ),
        this.section('Save to', this.saveToEl)
      )
    );
    this.drawSources();
    this.drawSteps();
    this.drawSaveTo();
    this.drawProblems(false);
    if (isNew) queueMicrotask(() => name.select());
  }

  private section(title: string, ...body: Node[]): HTMLElement {
    const id = nextId('ba-sec');
    return el(
      'section',
      { class: 'ba-section', 'aria-labelledby': id },
      el('h3', { class: 'tp-group-title', id }, title),
      ...body
    );
  }

  private touch(): void {
    this.dirty = true;
    this.drawProblems(false);
  }

  /** Unsaved changes: may they go? */
  async mayLeave(): Promise<boolean> {
    if (!this.dirty) return true;
    return dialog({
      title: 'Discard your changes?',
      body: ['The changes to this action haven’t been saved.'],
      buttons: [
        { label: 'Keep editing', value: false },
        { label: 'Discard changes', value: true, kind: 'primary' },
      ],
      cancel: false,
    });
  }

  private async cancel(): Promise<void> {
    if (await this.mayLeave()) this.done({ action: null });
  }

  private save(): void {
    if (!this.drawProblems(true)) return;
    this.a.name = this.a.name.trim();
    this.a.modified = Date.now();
    this.dirty = false;
    this.done({ action: structuredClone(this.a) });
  }

  /** Shows what stops it being saved; true when nothing does */
  private drawProblems(saving: boolean): boolean {
    const problems = check(this.a, catalog);
    if (this.a.name.trim() && this.takenName(this.a.name.trim()))
      problems.unshift({
        message: 'Another action has this name. Give it its own.',
      });
    for (const card of this.stepsEl.querySelectorAll<HTMLElement>('.ba-step'))
      card.classList.remove('has-problem');
    for (const p of problems)
      if (p.step !== undefined)
        this.stepsEl
          .querySelector<HTMLElement>(`.ba-step[data-index="${p.step}"]`)
          ?.classList.add('has-problem');
    // (shown once Save was pressed, then kept up to date)
    if (saving || !this.problemsEl.hidden) {
      this.problemsEl.replaceChildren(
        ...problems.map((p) =>
          el('p', {}, icon('alert', 16), el('span', {}, p.message))
        )
      );
      this.problemsEl.hidden = !problems.length;
      if (saving && problems.length)
        this.problemsEl.scrollIntoView({ block: 'nearest' });
    }
    return !problems.length;
  }

  /* Files to process ------------------------------------------------- */

  private drawSources(): void {
    const s = this.a.sources;
    const box = (
      label: string,
      hint: string,
      on: boolean,
      set: (v: boolean) => void
    ) =>
      checkRow(label, hint, on, (v) => {
        set(v);
        this.touch();
      });
    const rows: Node[] = [
      box(
        'Documents open in Paperwing',
        'Every document open in a tab when it starts.',
        s.open,
        (v) => (s.open = v)
      ),
      box(
        'Ask for files when it starts',
        'Add files and folders in the left panel, or pick them when you press Start.',
        s.ask,
        (v) => (s.ask = v)
      ),
    ];
    if (desktop?.batch) {
      const list = el('ul', { class: 'tp-files ba-src-list' });
      for (const [i, p] of s.files.entries())
        list.append(
          this.pathRow(p, 'File', () => {
            s.files.splice(i, 1);
            this.touch();
            this.drawSources();
          })
        );
      for (const [i, f] of s.folders.entries()) {
        const id = nextId('ba-sub');
        const sub = el('input', { id, type: 'checkbox' });
        sub.checked = f.subfolders;
        sub.addEventListener('change', () => {
          f.subfolders = sub.checked;
          this.touch();
        });
        const row = this.pathRow(f.path, 'Folder', () => {
          s.folders.splice(i, 1);
          this.touch();
          this.drawSources();
        });
        row.append(
          el('label', { class: 'ba-sub', for: id }, sub, 'Include subfolders')
        );
        list.append(row);
      }
      const addFiles = el(
        'button',
        {
          type: 'button',
          class: 'pill-btn',
          onClick: async () => {
            const picked = await desktop!.batch!.pickFiles();
            for (const f of picked)
              if (!s.files.includes(f.path)) s.files.push(f.path);
            if (picked.length) {
              this.touch();
              this.drawSources();
            }
          },
        },
        icon('filePlus', 14),
        'Add files…'
      );
      const addFolder = el(
        'button',
        {
          type: 'button',
          class: 'pill-btn',
          onClick: async () => {
            const dir = await desktop!.batch!.pickFolder('source');
            if (!dir || s.folders.some((f) => f.path === dir.path)) return;
            s.folders.push({ path: dir.path, subfolders: true });
            this.touch();
            this.drawSources();
          },
        },
        icon('folder', 14),
        'Add folder…'
      );
      rows.push(
        el(
          'p',
          { class: 'ba-hint' },
          'Files and folders processed every time:'
        ),
        list,
        el('div', { class: 'ba-btn-row' }, addFiles, addFolder)
      );
    }
    this.sourcesEl.replaceChildren(...rows);
  }

  private pathRow(path: string, kind: string, remove: () => void): HTMLElement {
    return el(
      'li',
      { class: 'tp-file ba-path' },
      el(
        'span',
        { class: 'tp-file-name', title: path },
        path.split(/[\\/]/).pop() || path
      ),
      el('span', { class: 'tp-file-meta' }, `${kind} · ${path}`),
      el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn',
          'aria-label': `Remove ${path}`,
          title: 'Remove',
          onClick: remove,
        },
        icon('close', 14)
      )
    );
  }

  /* Steps ------------------------------------------------------------- */

  private focusStep(id: string): void {
    queueMicrotask(() =>
      this.stepsEl
        .querySelector<HTMLElement>(`.ba-step[data-id="${id}"] .ba-step-focus`)
        ?.focus()
    );
  }

  private drawSteps(): void {
    const steps = this.a.steps;
    this.stepsEl.replaceChildren(
      ...steps.map((s, i) => this.stepCard(s, i, steps.length))
    );
    if (!steps.length)
      this.stepsEl.append(
        el('li', { class: 'ba-empty' }, 'No steps yet. Add a step to begin.')
      );
    this.drawProblems(false);
  }

  private stepCard(s: Step, i: number, n: number): HTMLElement {
    const move = (
      to: number,
      label: string,
      ic: 'arrowUp' | 'arrowDown',
      disabled: boolean
    ) =>
      el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn',
          'aria-label': `${label}: step ${i + 1}`,
          title: label,
          disabled,
          onClick: () => {
            this.a.steps = moveStep(this.a.steps, i, to);
            this.touch();
            this.drawSteps();
            this.stepsEl
              .querySelector<HTMLElement>(
                `.ba-step[data-id="${s.id}"] [title="${label}"]:not(:disabled)`
              )
              ?.focus();
          },
        },
        icon(ic, 14)
      );
    const remove = el(
      'button',
      {
        type: 'button',
        class: 'tp-file-btn',
        'aria-label': `Remove step ${i + 1}`,
        title: 'Remove',
        onClick: () => {
          this.a.steps.splice(i, 1);
          this.open.delete(s.id);
          this.touch();
          this.drawSteps();
          const next = this.a.steps[Math.min(i, this.a.steps.length - 1)];
          if (next) this.focusStep(next.id);
        },
      },
      icon('trash', 14)
    );
    const tools = el(
      'div',
      { class: 'ba-step-tools' },
      // (arrows: the chevron beside them opens the step's options)
      move(i - 1, 'Move up', 'arrowUp', i === 0),
      move(i + 1, 'Move down', 'arrowDown', i === n - 1),
      remove
    );
    const card = el('li', {
      class: `ba-step${s.type === 'instruction' ? ' is-note' : ''}`,
      'data-id': s.id,
      'data-index': String(i),
    });
    if (s.type === 'instruction') {
      const id = nextId('ba-note');
      const text = el('textarea', {
        id,
        class: 'pref-select tp-control tp-textarea ba-step-focus',
        rows: '2',
        maxlength: '1000',
        placeholder: 'What the person running it should know or do',
      });
      text.value = s.text;
      text.addEventListener('input', () => {
        s.text = text.value;
        this.touch();
      });
      const pid = nextId('ba-pause');
      const pause = el('input', { id: pid, type: 'checkbox' });
      pause.checked = s.pause;
      pause.addEventListener('change', () => {
        s.pause = pause.checked;
        this.touch();
      });
      card.append(
        el(
          'div',
          { class: 'ba-step-head' },
          el('span', { class: 'ba-step-num' }, String(i + 1)),
          el('span', { class: 'ba-step-icon' }, icon('text', 18)),
          el(
            'label',
            { class: 'ba-step-name ba-step-grow', for: id },
            'Instruction'
          ),
          tools
        ),
        el(
          'div',
          { class: 'ba-step-body' },
          text,
          el(
            'label',
            { class: 'ba-sub', for: pid },
            pause,
            'Wait until Continue is pressed'
          )
        )
      );
      return card;
    }
    const def = stepDef(s.tool);
    const label = def?.label ?? s.tool;
    const spec = def && editSpec(def);
    const isOpen = this.open.has(s.id);
    const sum = el('span', { class: 'ba-step-sum' });
    const refreshSum = () => {
      const asked = def ? askedFields(def, s.values) : [];
      sum.textContent = !def
        ? 'This step isn’t available in this version of Paperwing.'
        : [
            summary(def, s.values) || (spec ? 'Usual options' : 'No options'),
            asked.length &&
              `Asks for ${asked.map((f) => f.label.toLowerCase()).join(', ')} when it starts`,
          ]
            .filter(Boolean)
            .join(' · ');
    };
    refreshSum();
    const bodyId = nextId('ba-step-body');
    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'ba-step-toggle ba-step-focus',
        'aria-expanded': String(isOpen),
        'aria-controls': bodyId,
        disabled: !spec,
        onClick: () => {
          if (this.open.has(s.id)) this.open.delete(s.id);
          else this.open.add(s.id);
          this.drawSteps();
          this.focusStep(s.id);
        },
      },
      el(
        'span',
        { class: 'ba-step-words' },
        el('span', { class: 'ba-step-name' }, label),
        sum
      ),
      spec ? icon(isOpen ? 'chevronUp' : 'chevronDown', 14) : null
    );
    const pid = nextId('ba-prompt');
    const prompt = el('input', { id: pid, type: 'checkbox' });
    prompt.checked = s.prompt;
    prompt.disabled = !spec;
    prompt.addEventListener('change', () => {
      s.prompt = prompt.checked;
      this.touch();
    });
    card.append(
      el(
        'div',
        { class: 'ba-step-head' },
        el('span', { class: 'ba-step-num' }, String(i + 1)),
        el(
          'span',
          { class: 'ba-step-icon' },
          def ? toolIcon(def.icon, def.color, 18) : icon('alert', 18)
        ),
        toggle,
        tools
      ),
      el(
        'label',
        { class: 'ba-sub ba-prompt', for: pid },
        prompt,
        'Prompt user'
      )
    );
    if (isOpen && def && spec) {
      const panel = toolPanel(
        spec,
        {
          embedded: true,
          popover: (anchor, content) => void this.host.popover(anchor, content),
          docName: () => '',
          onChange: (v) => {
            // (the panel reports its values as it's drawn too: only a
            // real change counts)
            // (the saved values hold only what was set: compared with
            // the defaults filled in, as the panel reports them)
            const next = catalog.clean(s.tool, v);
            const was = catalog.clean(s.tool, {
              ...defaults(spec),
              ...s.values,
            });
            if (sameValues(next, was)) return;
            s.values = next;
            refreshSum();
            this.touch();
          },
        },
        () => {},
        undefined,
        { ...defaults(spec), ...s.values }
      );
      card.append(
        el('div', { class: 'ba-step-body native-tool', id: bodyId }, panel.el)
      );
    }
    return card;
  }

  /** Acrobat's "Choose tools to add": the steps by group, searchable */
  private async pickStep(): Promise<void> {
    if (this.a.steps.length >= MAX_STEPS) {
      this.host.toast(`An action can have up to ${MAX_STEPS} steps.`);
      return;
    }
    const searchId = nextId('ba-find');
    const search = el('input', {
      id: searchId,
      type: 'search',
      class: 'dlg-input',
      placeholder: 'Find a step',
      'aria-label': 'Find a step',
      spellcheck: 'false',
    });
    const list = el('div', { class: 'ba-picker', role: 'list' });
    let chosen: StepDef | null = null;
    let close: (() => void) | null = null;
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      list.replaceChildren();
      for (const group of STEP_GROUPS) {
        const items = allSteps()
          .filter((d) => d.group === group)
          .filter(
            (d) =>
              !q ||
              q
                .split(/\s+/)
                .every((w) =>
                  `${d.label} ${d.desc} ${group}`.toLowerCase().includes(w)
                )
          );
        if (!items.length) continue;
        list.append(el('h4', { class: 'ba-picker-group' }, group));
        for (const d of items)
          list.append(
            el(
              'button',
              {
                type: 'button',
                class: 'ba-pick',
                role: 'listitem',
                'data-step': d.id,
                onClick: () => {
                  chosen = d;
                  close?.();
                },
              },
              toolIcon(d.icon, d.color, 20),
              el(
                'span',
                { class: 'ba-pick-text' },
                el('span', { class: 'ba-pick-name' }, d.label),
                el('span', { class: 'ba-pick-desc' }, d.desc)
              )
            )
          );
      }
      if (!list.childElementCount)
        list.append(el('p', { class: 'ba-hint' }, 'No step matches.'));
    };
    search.addEventListener('input', draw);
    draw();
    const shown = dialog({
      title: 'Add a step',
      body: [search, list],
      buttons: [{ label: 'Cancel', value: false }],
      cancel: false,
      focus: search,
      wide: true,
      className: 'ba-dlg-picker',
    });
    close = () =>
      list
        .closest('.dlg')
        ?.querySelector<HTMLButtonElement>('.dlg-actions .pill-btn')
        ?.click();
    await shown;
    const def = chosen as StepDef | null;
    if (!def) return;
    const values: Values = {};
    const s = toolStep(def.id, values);
    this.a.steps.push(s);
    if (editSpec(def)) this.open.add(s.id);
    this.touch();
    this.drawSteps();
    this.focusStep(s.id);
  }

  /* Save to ------------------------------------------------------------ */

  private drawSaveTo(): void {
    const o = this.a.output;
    const web = !desktop?.batch;
    const name = `ba-saveto-${++uid}`;
    const radios = SAVE_TO.filter(
      (x) => !web || x.value === 'same' || x.value === 'tabs'
    ).map((x) => {
      const id = nextId('ba-st');
      const input = el('input', { id, type: 'radio', name, value: x.value });
      input.checked =
        o.saveTo === x.value ||
        (web && x.value === 'same' && o.saveTo !== 'tabs');
      input.addEventListener('change', () => {
        if (!input.checked) return;
        o.saveTo = x.value;
        this.touch();
        this.drawSaveTo();
      });
      const row = el(
        'div',
        { class: 'ba-radio' },
        input,
        el('label', { for: id }, web && x.web ? x.web : x.label)
      );
      if (x.value === 'folder' && o.saveTo === 'folder')
        row.append(
          el(
            'div',
            { class: 'ba-folder' },
            el(
              'span',
              { class: 'ba-folder-path', title: o.folder },
              o.folder || 'No folder chosen'
            ),
            el(
              'button',
              {
                type: 'button',
                class: 'pill-btn',
                onClick: async () => {
                  const dir = await desktop!.batch!.pickFolder('output');
                  if (!dir) return;
                  o.folder = dir.path;
                  this.touch();
                  this.drawSaveTo();
                },
              },
              'Choose…'
            )
          )
        );
      return row;
    });
    const text = (label: string, value: string, set: (v: string) => void) => {
      const id = nextId('ba-fix');
      const input = el('input', {
        id,
        type: 'text',
        class: 'pref-select tp-control tp-text',
        maxlength: '60',
        spellcheck: 'false',
      });
      input.value = value;
      input.addEventListener('input', () => {
        set(input.value);
        example.textContent = exampleText();
        this.touch();
      });
      return el(
        'div',
        { class: 'tp-field' },
        el('label', { class: 'tp-label', for: id }, label),
        input
      );
    };
    const exampleText = () =>
      `For example: ${outputName('Report.pdf', 'Report.pdf', o)}`;
    const example = el('p', { class: 'ba-hint ba-example' }, exampleText());
    const box = (
      label: string,
      hint: string,
      on: boolean,
      set: (v: boolean) => void
    ) =>
      checkRow(label, hint, on, (v) => {
        set(v);
        this.touch();
      });
    const tabs = o.saveTo === 'tabs';
    this.saveToEl.replaceChildren(
      el(
        'div',
        { class: 'ba-radios', role: 'radiogroup', 'aria-label': 'Save to' },
        ...radios
      ),
      ...(tabs
        ? [
            el(
              'p',
              { class: 'ba-hint' },
              'The files open in new tabs, not saved yet: save the ones you want to keep. Files that aren’t PDFs are saved where you choose.'
            ),
          ]
        : [
            el('h4', { class: 'ba-sub-title' }, 'File names'),
            el(
              'div',
              { class: 'ba-names' },
              text('Add before the name', o.prefix, (v) => (o.prefix = v)),
              text('Add after the name', o.suffix, (v) => (o.suffix = v))
            ),
            example,
            ...(web
              ? []
              : [
                  box(
                    'Replace files that have the same name',
                    'Paperwing asks before it starts. Off: a number is added to the new file’s name.',
                    o.overwrite,
                    (v) => (o.overwrite = v)
                  ),
                ]),
            box(
              'Put all the files in one ZIP file',
              'Named after the action.',
              o.zip,
              (v) => (o.zip = v)
            ),
          ])
    );
  }
}
