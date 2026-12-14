/**
 * Batch actions ("Use guided actions"): BentoPDF's Workflow Builder made
 * native (its page id, pdf-workflow, is the tool's). A saved list of
 * steps, each one of Paperwing's tools with its options, run on many
 * files.
 *
 * Placement: the left panel lists the actions (the person's own, then the
 * built-in ones), with New action and Import, then the files to process and
 * Start. The document area shows the action picked (its steps), its editor
 * (New, Edit), or its run (a line per file, then the summary).
 *
 * The model (saving, checking, export and import) is src/acro/batch/
 * model.ts; the steps, steps.ts; running them, runner.ts. Loaded when the
 * tool is first opened (tools/custom/batch-actions.ts).
 */
import './batch.css';
import type { CustomToolHost, MountedTool } from '../custom';
import type { ToolEngine } from '../engine';
import { el } from '../dom';
import { icon, toolIcon } from '../../icons';
import { desktop } from '../../desktop';
import { probePdf, unlockPdf } from '../custom/merge-pdf-unlock';
import {
  ActionFileError,
  FILE_EXT,
  MAX_FILE_BYTES,
  copyAction,
  check,
  exportAction,
  exportFileName,
  freeActionName,
  importAction,
  loadActions,
  newAction,
  saveActions,
  type BatchAction,
  type InstructionStep,
} from '../../batch/model';
import { builtInActions } from '../../batch/builtins';
import {
  acceptedTypes,
  askedFields,
  catalog,
  isEncrypted,
  runSpec,
  stepDef,
  summary,
} from '../../batch/steps';
import { BatchRun, endsProtected, type RunInput } from '../../batch/runner';
import {
  overwriteRisk,
  baseName,
  pathKey,
  wholeBuffer,
} from '../../batch/naming';
import { defaults, type Values } from '../spec';
import { ActionEditor } from './editor';
import { RunView, Saver, type Delivery } from './run';
import {
  askPassword,
  askStepOptions,
  askText,
  closeDialogs,
  dialog,
} from './ui';

/** The action picked last, picked again next time */
const LAST_KEY = 'paperwing:batch-actions:last';
/** The groups of the list folded away ('mine', 'builtin') */
const FOLDED_KEY = 'paperwing:batch-actions:folded';
/** Most files open in tabs before it asks first */
const MANY_TABS = 20;

/** A file waiting in Files to process */
interface Entry {
  key: string;
  name: string;
  /** "Open in Paperwing", "In Scans", the size */
  meta: string;
  path?: string;
  size?: number;
  load(): Promise<File>;
}

const sizeText = (n?: number) =>
  n === undefined
    ? ''
    : n < 1024 * 1024
      ? `${Math.max(1, Math.round(n / 1024))} KB`
      : `${(n / (1024 * 1024)).toFixed(1)} MB`;

/** Most rows Files to process draws (the count says the rest) */
const MAX_LISTED = 300;

class BatchTool implements MountedTool {
  readonly el: HTMLElement;
  private actions: BatchAction[] = [];
  private selected: BatchAction | null = null;
  private listEl: HTMLElement;
  private filesEl: HTMLElement;
  private filesNote: HTMLElement;
  private startBtn: HTMLButtonElement;
  private area: HTMLElement;
  private entries: Entry[] = [];
  private editor: ActionEditor | null = null;
  private run: BatchRun | null = null;
  private view: RunView | null = null;
  private engines = new Map<string, Promise<ToolEngine>>();
  private disposed = false;
  /** Web: the hidden file inputs */
  private fileInput: HTMLInputElement;
  private folderInput: HTMLInputElement;
  private importInput: HTMLInputElement;

  constructor(private host: CustomToolHost) {
    this.listEl = el('div', { class: 'ba-list' });
    this.filesEl = el('ul', {
      class: 'tp-files ba-files',
      'aria-label': 'Files to process',
    });
    this.filesNote = el('p', { class: 'tp-hint ba-files-note' });
    this.startBtn = el(
      'button',
      {
        type: 'button',
        class: 'accent-btn tp-run ba-start',
        onClick: () => void this.start(),
      },
      el('span', { class: 'tp-run-label' }, 'Start')
    );
    const accept = acceptedTypes();
    this.fileInput = el('input', {
      type: 'file',
      multiple: true,
      accept,
      hidden: true,
    });
    this.folderInput = el('input', {
      type: 'file',
      multiple: true,
      hidden: true,
    });
    this.folderInput.setAttribute('webkitdirectory', '');
    this.importInput = el('input', {
      type: 'file',
      accept: `${FILE_EXT},.json`,
      hidden: true,
    });
    this.importInput.addEventListener('change', () => void this.importFile());
    const addFiles = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        onClick: () => void this.addFiles(),
      },
      icon('filePlus', 14),
      'Add files…'
    );
    const addFolder = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        onClick: () => void this.addFolder(),
      },
      icon('folder', 14),
      'Add folder…'
    );
    const addOpen = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn',
        onClick: () => this.addOpenDocs(true),
      },
      icon('file', 14),
      'Add open files'
    );
    const clear = el(
      'button',
      {
        type: 'button',
        class: 'quiet-btn ba-clear',
        onClick: () => {
          this.entries = [];
          this.drawFiles();
        },
      },
      'Clear'
    );
    this.el = el(
      'div',
      { class: 'ba-left' },
      el(
        'div',
        { class: 'ba-left-body' },
        el('h3', { class: 'tp-group-title' }, 'Actions'),
        this.listEl,
        el(
          'div',
          { class: 'ba-btn-row ba-fill' },
          el(
            'button',
            {
              type: 'button',
              class: 'pill-btn ba-new',
              onClick: () => void this.edit(null),
            },
            icon('plus', 14),
            'New action'
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'pill-btn ba-import',
              onClick: () => this.importInput.click(),
            },
            icon('download', 14),
            'Import…'
          )
        ),
        el(
          'div',
          { class: 'ba-files-head' },
          el('h3', { class: 'tp-group-title' }, 'Files to process'),
          clear
        ),
        this.filesNote,
        this.filesEl,
        el(
          'div',
          { class: 'ba-btn-row ba-fill' },
          addFiles,
          addFolder,
          addOpen
        ),
        this.fileInput,
        this.folderInput,
        this.importInput
      ),
      el('div', { class: 'tp-foot' }, this.startBtn)
    );
    this.area = host.documentArea();
    this.area.classList.add('ba-area');
    this.actions = [...builtInActions(), ...loadActions(catalog)];
    // (what the saved actions use, as main keeps it: actions deleted while
    // the app was older are let go)
    this.keepGrants();
    const last = localStorage.getItem(LAST_KEY);
    this.select(this.actions.find((a) => a.id === last) ?? this.actions[0]);
    // Files dropped on the window or picked from Create, and open documents
    for (const f of host.initialFiles()) this.addEntry(this.fileEntry(f));
    this.drawFiles();
  }

  /* The list ------------------------------------------------------------ */

  private persist(): void {
    if (!saveActions(this.actions))
      this.host.error("Couldn't save the actions: the app's storage is full.");
    this.keepGrants();
  }

  /** Desktop: the files and folders the saved actions use stay allowed
   *  after a restart; the ones no action uses any more don't */
  private keepGrants(): void {
    if (!desktop?.batch) return;
    const mine = this.actions.filter((a) => !a.builtIn);
    void desktop.batch
      .keep({
        files: mine.flatMap((a) => a.sources.files),
        sources: mine.flatMap((a) => a.sources.folders.map((f) => f.path)),
        outputs: mine
          .filter((a) => a.output.saveTo === 'folder' && a.output.folder)
          .map((a) => a.output.folder),
      })
      .catch(() => {});
  }

  private drawList(): void {
    const mine = this.actions.filter((a) => !a.builtIn);
    const built = this.actions.filter((a) => a.builtIn);
    const row = (a: BatchAction) => {
      const pick = el(
        'button',
        {
          type: 'button',
          class: 'ba-action',
          'aria-pressed': String(a === this.selected),
          'data-action': a.id,
          onClick: async () => {
            // (an action being edited: its changes first)
            if (this.editor) {
              if (!(await this.editor.mayLeave())) return;
              this.editor = null;
              this.refreshStart();
            }
            this.select(a);
          },
        },
        el('span', { class: 'ba-action-name', title: a.name }, a.name),
        el(
          'span',
          { class: 'ba-action-meta' },
          `${a.steps.filter((s) => s.type === 'tool').length} ${
            a.steps.filter((s) => s.type === 'tool').length === 1
              ? 'step'
              : 'steps'
          }${a.builtIn ? ' · Built in' : ''}`
        )
      );
      const more = el(
        'button',
        {
          type: 'button',
          class: 'tp-file-btn ba-action-more',
          'aria-label': `More for ${a.name}`,
          title: 'More',
          'aria-haspopup': 'menu',
          onClick: (e: Event) => this.menu(a, e.currentTarget as HTMLElement),
        },
        icon('more', 16)
      );
      // (the row is the card: picked, its outline holds the ⋯ too)
      return el(
        'div',
        {
          class: `ba-action-row${a === this.selected ? ' is-selected' : ''}`,
          role: 'listitem',
        },
        pick,
        more
      );
    };
    // A group folds away (a long list of built-in ones keeps the files in
    // sight); the action picked stays in sight in a folded group
    const group = (
      key: 'mine' | 'builtin',
      title: string,
      list: BatchAction[]
    ) => {
      const open = !this.folded.has(key);
      const shown = open ? list : list.filter((a) => a === this.selected);
      const head = el(
        'button',
        {
          type: 'button',
          class: 'ba-list-toggle',
          'aria-expanded': String(open),
          'data-group': key,
          onClick: () => {
            if (open) this.folded.add(key);
            else this.folded.delete(key);
            try {
              localStorage.setItem(
                FOLDED_KEY,
                JSON.stringify([...this.folded])
              );
            } catch {
              /* (a full storage only loses the folding) */
            }
            this.drawList();
            this.listEl
              .querySelector<HTMLElement>(
                `.ba-list-toggle[data-group="${key}"]`
              )
              ?.focus();
          },
        },
        icon(open ? 'chevronDown' : 'chevronRight', 14),
        el('span', { class: 'ba-list-name' }, title),
        el(
          'span',
          { class: 'ba-list-count', 'aria-label': `${list.length} actions` },
          String(list.length)
        )
      );
      return [
        el('h4', { class: 'ba-list-title' }, head),
        el(
          'div',
          { class: 'ba-group', role: 'list', 'aria-label': title },
          ...shown.map(row)
        ),
      ];
    };
    this.listEl.replaceChildren(
      ...(mine.length ? group('mine', 'My actions', mine) : []),
      ...group('builtin', 'Built-in actions', built)
    );
  }

  private folded = new Set<string>(
    (() => {
      try {
        const v = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
        return Array.isArray(v)
          ? v.filter((x) => x === 'mine' || x === 'builtin')
          : [];
      } catch {
        return [];
      }
    })()
  );

  /** An action's menu: Edit, Copy, Rename, Export, Delete (Manage
   *  Actions) */
  private menu(a: BatchAction, anchor: HTMLElement): void {
    const items: {
      label: string;
      ic: Parameters<typeof icon>[0];
      run: () => void;
      off?: boolean;
    }[] = [
      {
        label: 'Edit',
        ic: 'pencil',
        run: () => void this.edit(a),
        off: a.builtIn,
      },
      { label: 'Copy', ic: 'duplicate', run: () => void this.copy(a) },
      {
        label: 'Rename…',
        ic: 'text',
        run: () => void this.rename(a),
        off: a.builtIn,
      },
      { label: 'Export…', ic: 'share', run: () => this.export(a) },
      {
        label: 'Delete',
        ic: 'trash',
        run: () => void this.remove(a),
        off: a.builtIn,
      },
    ];
    const list = el('div', {
      class: 'menu',
      role: 'menu',
      'aria-label': a.name,
    });
    let close = () => {};
    for (const it of items) {
      if (it.off) continue;
      list.append(
        el(
          'button',
          {
            type: 'button',
            class: 'menu-item',
            role: 'menuitem',
            onClick: () => {
              close();
              it.run();
            },
          },
          el('span', { class: 'mi-icon' }, icon(it.ic, 16)),
          el('span', { class: 'mi-label' }, it.label)
        )
      );
    }
    list.addEventListener('keydown', (e) => {
      const all = [...list.querySelectorAll<HTMLButtonElement>('.menu-item')];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        all[
          (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length
        ]?.focus();
      }
    });
    close = this.host.popover(anchor, list);
    list.querySelector<HTMLButtonElement>('.menu-item')?.focus();
  }

  private select(a: BatchAction | undefined): void {
    if (this.run?.state.running) return;
    this.selected = a ?? null;
    if (a) localStorage.setItem(LAST_KEY, a.id);
    this.drawList();
    void this.loadSources();
    if (!this.editor) this.showOverview();
  }

  /* Files to process ----------------------------------------------------- */

  private fileEntry(f: File, meta = ''): Entry {
    const path = desktop?.pathForFile?.(f) || undefined;
    return {
      key: path ?? `${f.name}:${f.size}:${f.lastModified}:${Math.random()}`,
      name: f.name,
      meta: meta || sizeText(f.size),
      path,
      size: f.size,
      load: async () => f,
    };
  }

  private diskEntry(
    p: { path: string; name: string; size: number },
    where = ''
  ): Entry {
    return {
      key: p.path,
      name: p.name,
      meta: [where, sizeText(p.size)].filter(Boolean).join(' · '),
      path: p.path,
      size: p.size,
      load: async () => {
        const data = await desktop!.batch!.read(p.path);
        if (!data) throw new Error('It couldn’t be read (moved or deleted?).');
        return new File([wholeBuffer(data)], p.name, {
          type: /\.pdf$/i.test(p.name) ? 'application/pdf' : '',
        });
      },
    };
  }

  private addEntry(e: Entry): void {
    // (one file once, however it was added: picked, in a folder, an
    // action's own)
    const same = (x: Entry) =>
      x.key === e.key ||
      (!!e.path && !!x.path && pathKey(x.path) === pathKey(e.path));
    if (this.entries.some(same)) return;
    this.entries.push(e);
  }

  /** The documents open in tabs (as they are now: unsaved changes too) */
  private addOpenDocs(draw: boolean): void {
    const docs = this.host.openDocuments();
    for (const d of docs)
      this.addEntry({
        key: `tab:${d.id}`,
        name: d.name,
        meta: 'Open in Paperwing',
        path: d.path,
        load: async () => {
          const bytes = await d.bytes();
          if (!bytes) throw new Error('The document couldn’t be read.');
          return new File([bytes], d.name, { type: 'application/pdf' });
        },
      });
    if (draw) {
      if (!docs.length) this.host.toast('No documents are open.');
      this.drawFiles();
    }
  }

  /** The picked action's own files: open documents, saved files and
   *  folders (desktop) */
  private async loadSources(): Promise<void> {
    const a = this.selected;
    if (!a) return;
    const kept = this.entries.filter((e) => !e.key.startsWith('src:'));
    this.entries = kept;
    if (a.sources.open) this.addOpenDocs(false);
    const notes: string[] = [];
    if (desktop?.batch) {
      if (a.sources.files.length) {
        const found = await desktop.batch.checkFiles(a.sources.files);
        const again: string[] = [];
        found.forEach((f, i) => {
          if (f.state === 'ok')
            this.addEntry({ ...this.diskEntry(f), key: `src:${f.path}` });
          else if (f.state === 'missing')
            notes.push(`Not found: ${a.sources.files[i]}`);
          else again.push(baseName(a.sources.files[i]));
        });
        // (a file Paperwing no longer knows: picked again, it's kept)
        if (again.length)
          notes.push(
            `Pick ${again.length === 1 ? again[0] : `${again.length} of its files`} again (Edit ▸ Add files…) to let Paperwing read ${again.length === 1 ? 'it' : 'them'}.`
          );
      }
      for (const folder of a.sources.folders) {
        const res = await desktop.batch.listFolder(
          folder.path,
          folder.subfolders
        );
        if (!res?.ok) {
          notes.push(
            res?.error === 'not-allowed'
              ? `Pick ${folder.path} again (Edit ▸ Add folder…) to let Paperwing read it.`
              : `Folder not found: ${folder.path}`
          );
          continue;
        }
        for (const f of res.files ?? [])
          this.addEntry({
            ...this.diskEntry(f, `In ${baseName(folder.path)}`),
            key: `src:${f.path}`,
          });
      }
    }
    if (this.selected !== a) return;
    this.sourceNotes = notes;
    this.drawFiles();
  }

  private sourceNotes: string[] = [];

  private drawFiles(): void {
    const rows = this.entries.slice(0, MAX_LISTED).map((e, i) =>
      el(
        'li',
        { class: 'tp-file' },
        el('span', { class: 'tp-file-name', title: e.path ?? e.name }, e.name),
        el('span', { class: 'tp-file-meta' }, e.meta),
        el(
          'button',
          {
            type: 'button',
            class: 'tp-file-btn',
            'aria-label': `Remove ${e.name}`,
            title: 'Remove',
            onClick: () => {
              this.entries.splice(i, 1);
              this.drawFiles();
            },
          },
          icon('close', 14)
        )
      )
    );
    if (this.entries.length > MAX_LISTED)
      rows.push(
        el(
          'li',
          { class: 'tp-hint ba-more' },
          `And ${this.entries.length - MAX_LISTED} more`
        )
      );
    this.filesEl.replaceChildren(...rows);
    const n = this.entries.length;
    this.filesNote.textContent = [
      n
        ? `${n} ${n === 1 ? 'file' : 'files'}.`
        : this.selected?.sources.ask === false
          ? 'Add the files to process.'
          : 'Add files or a folder, or press Start to pick them.',
      ...this.sourceNotes,
    ].join(' ');
    this.refreshStart();
  }

  private refreshStart(): void {
    const running = !!this.run?.state.running;
    this.startBtn.disabled = running || !!this.editor || !this.selected;
    this.el
      .querySelector('.ba-clear')
      ?.toggleAttribute('hidden', !this.entries.length);
  }

  private async addFiles(): Promise<number> {
    if (desktop?.batch) {
      const picked = await desktop.batch.pickFiles();
      for (const f of picked) this.addEntry(this.diskEntry(f));
      this.drawFiles();
      return picked.length;
    }
    return new Promise((resolve) => {
      this.fileInput.value = '';
      this.fileInput.onchange = () => {
        const list = [...(this.fileInput.files ?? [])];
        for (const f of list) this.addEntry(this.fileEntry(f));
        this.drawFiles();
        resolve(list.length);
      };
      this.fileInput.oncancel = () => resolve(0);
      this.fileInput.click();
    });
  }

  private async addFolder(): Promise<void> {
    if (desktop?.batch) {
      const dir = await desktop.batch.pickFolder('source');
      if (!dir) return;
      const subs = await dialog({
        title: 'Include subfolders?',
        body: [`Process the files in the folders inside “${dir.name}” too?`],
        buttons: [
          { label: 'Only this folder', value: false },
          { label: 'Include subfolders', value: true, kind: 'primary' },
        ],
        cancel: true,
      });
      const res = await desktop.batch.listFolder(dir.path, subs);
      const files = res?.files ?? [];
      for (const f of files) this.addEntry(this.diskEntry(f, `In ${dir.name}`));
      if (!files.length)
        this.host.toast(
          `There are no files Paperwing can process in ${dir.name}.`
        );
      this.drawFiles();
      return;
    }
    this.folderInput.value = '';
    this.folderInput.onchange = () => {
      const accept = acceptedTypes().split(',');
      for (const f of this.folderInput.files ?? [])
        if (accept.some((x) => f.name.toLowerCase().endsWith(x)))
          this.addEntry(this.fileEntry(f, f.webkitRelativePath || ''));
      this.drawFiles();
    };
    this.folderInput.click();
  }

  /* The document area ---------------------------------------------------- */

  private show(view: HTMLElement): void {
    this.area.replaceChildren(view);
  }

  /** The action picked: what it does, step by step */
  private showOverview(): void {
    const a = this.selected;
    if (!a) {
      this.show(
        el(
          'div',
          { class: 'ba-view' },
          el('div', { class: 'ba-view-inner' }, el('p', {}, 'No action.'))
        )
      );
      return;
    }
    const tools = a.steps;
    const where =
      a.output.saveTo === 'tabs'
        ? 'Opened in Paperwing, not saved'
        : !desktop?.batch
          ? 'Downloaded'
          : a.output.saveTo === 'same'
            ? 'Saved in the same folder as the original files'
            : a.output.saveTo === 'ask'
              ? 'Saved in a folder you choose when it starts'
              : `Saved in ${a.output.folder || '(no folder chosen)'}`;
    const naming = [
      a.output.prefix && `“${a.output.prefix}” before the name`,
      a.output.suffix && `“${a.output.suffix}” after it`,
    ].filter(Boolean);
    const buttons = el(
      'div',
      { class: 'ba-editor-buttons' },
      a.builtIn
        ? el(
            'button',
            {
              type: 'button',
              class: 'pill-btn',
              onClick: () => void this.copy(a),
            },
            icon('duplicate', 14),
            'Copy to change it'
          )
        : el(
            'button',
            {
              type: 'button',
              class: 'pill-btn ba-edit',
              onClick: () => void this.edit(a),
            },
            icon('pencil', 14),
            'Edit'
          )
    );
    const problems = check(a, catalog);
    this.show(
      el(
        'div',
        { class: 'ba-view ba-overview' },
        el(
          'div',
          { class: 'ba-view-inner' },
          el('div', { class: 'ba-editor-head' }, el('h2', {}, a.name), buttons),
          a.description ? el('p', { class: 'ba-desc' }, a.description) : null,
          problems.length
            ? el(
                'div',
                { class: 'ba-problems' },
                ...problems.map((p) =>
                  el('p', {}, icon('alert', 16), el('span', {}, p.message))
                )
              )
            : null,
          el('h3', { class: 'tp-group-title' }, 'Steps'),
          el(
            'ol',
            { class: 'ba-steps is-read' },
            ...tools.map((s, i) => {
              if (s.type === 'instruction')
                return el(
                  'li',
                  { class: 'ba-step is-note' },
                  el(
                    'div',
                    { class: 'ba-step-head' },
                    el('span', { class: 'ba-step-num' }, String(i + 1)),
                    el('span', { class: 'ba-step-icon' }, icon('text', 18)),
                    el(
                      'span',
                      { class: 'ba-step-text' },
                      el('span', { class: 'ba-step-name' }, 'Instruction'),
                      el('span', { class: 'ba-step-sum' }, s.text || '(empty)')
                    )
                  )
                );
              const def = stepDef(s.tool);
              const asked = def ? askedFields(def, s.values) : [];
              return el(
                'li',
                { class: 'ba-step' },
                el(
                  'div',
                  { class: 'ba-step-head' },
                  el('span', { class: 'ba-step-num' }, String(i + 1)),
                  el(
                    'span',
                    { class: 'ba-step-icon' },
                    def ? toolIcon(def.icon, def.color, 18) : icon('alert', 18)
                  ),
                  el(
                    'span',
                    { class: 'ba-step-text' },
                    el('span', { class: 'ba-step-name' }, def?.label ?? s.tool),
                    el(
                      'span',
                      { class: 'ba-step-sum' },
                      [
                        def
                          ? summary(def, s.values) || 'Usual options'
                          : 'Not available in this version',
                        s.prompt && 'Prompt user',
                        asked.length &&
                          `Asks for ${asked.map((f) => f.label.toLowerCase()).join(', ')}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    )
                  )
                )
              );
            })
          ),
          el('h3', { class: 'tp-group-title' }, 'Save to'),
          el(
            'p',
            { class: 'ba-desc' },
            [
              where,
              naming.length ? `with ${naming.join(' and ')}` : '',
              a.output.zip ? 'in one ZIP file' : '',
              a.output.overwrite && a.output.saveTo !== 'tabs'
                ? 'replacing files of the same name (asked first)'
                : '',
            ]
              .filter(Boolean)
              .join(', ') + '.'
          ),
          el(
            'p',
            { class: 'ba-hint' },
            'Add files in the left panel, then press Start.'
          )
        )
      )
    );
  }

  /* Managing actions ----------------------------------------------------- */

  private taken(name: string, except?: string): boolean {
    const n = name.trim().toLowerCase();
    return this.actions.some(
      (a) => a.id !== except && a.name.trim().toLowerCase() === n
    );
  }

  private async edit(a: BatchAction | null): Promise<void> {
    if (this.run?.state.running) return;
    if (this.editor && !(await this.editor.mayLeave())) return;
    if (a?.builtIn) return void this.copy(a);
    const action = a ?? {
      ...newAction(freeActionName('New action', this.actions)),
    };
    const editor = new ActionEditor(
      this.host,
      action,
      !a,
      (name) => this.taken(name, action.id),
      ({ action: saved }) => {
        this.editor = null;
        if (saved) {
          const i = this.actions.findIndex((x) => x.id === saved.id);
          if (i >= 0) this.actions[i] = saved;
          else this.actions.push(saved);
          this.persist();
          this.host.toast(`Saved “${saved.name}”`);
          this.select(saved);
        } else this.showOverview();
        this.refreshStart();
      }
    );
    this.editor = editor;
    this.show(editor.el);
    this.refreshStart();
  }

  private async copy(a: BatchAction): Promise<void> {
    if (this.editor && !(await this.editor.mayLeave())) return;
    this.editor = null;
    const c = copyAction(a, freeActionName(`Copy of ${a.name}`, this.actions));
    this.actions.push(c);
    this.persist();
    this.select(c);
    this.host.toast(`Copied as “${c.name}”`);
  }

  private async rename(a: BatchAction): Promise<void> {
    const name = await askText({
      title: 'Rename action',
      label: 'Name',
      value: a.name,
      ok: 'Rename',
      check: (v) =>
        this.taken(v, a.id) ? 'Another action has this name.' : null,
    });
    if (!name || name === a.name) return;
    a.name = name;
    a.modified = Date.now();
    this.persist();
    this.drawList();
    if (!this.editor && this.selected === a) this.showOverview();
  }

  private async remove(a: BatchAction): Promise<void> {
    const yes = await dialog({
      title: `Delete “${a.name}”?`,
      body: ['The action is deleted. Files it made stay as they are.'],
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Delete', value: true, kind: 'primary' },
      ],
      cancel: false,
    });
    if (!yes) return;
    this.actions = this.actions.filter((x) => x !== a);
    this.persist();
    if (this.selected === a) {
      this.editor = null;
      this.select(this.actions[0]);
    } else this.drawList();
    this.host.toast(`Deleted “${a.name}”`);
  }

  private export(a: BatchAction): void {
    const blob = new Blob([exportAction(a)], { type: 'application/json' });
    this.host.saveFile(blob, exportFileName(a));
  }

  private async importFile(): Promise<void> {
    const file = this.importInput.files?.[0];
    this.importInput.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_FILE_BYTES)
        throw new ActionFileError('This file is too big to be a batch action.');
      const a = importAction(await file.text(), catalog);
      a.name = freeActionName(a.name, this.actions);
      this.actions.push(a);
      this.persist();
      this.select(a);
      this.host.toast(`Imported “${a.name}”`);
    } catch (err) {
      await dialog({
        title: 'Couldn’t import the action',
        body: [
          err instanceof ActionFileError
            ? err.message
            : `${file.name} couldn’t be read.`,
        ],
        buttons: [{ label: 'OK', value: true, kind: 'primary' }],
        cancel: true,
      });
    }
  }

  /* Running -------------------------------------------------------------- */

  private engine(href: string): Promise<ToolEngine> {
    let e = this.engines.get(href);
    if (!e) {
      // (one hidden page at a time: two heavy tool pages alive together
      // can stall the second one's start, e.g. OCR's Tesseract after
      // Deskew's PyMuPDF)
      this.dropEngines();
      e = this.host.engine(href);
      this.engines.set(href, e);
      // (a page that failed to load is tried again next time)
      e.catch(() => this.engines.delete(href));
    }
    return e;
  }

  /** The hidden pages go (a stopped step stops working; passwords given
   *  to them go with them) */
  private dropEngines(): void {
    for (const e of this.engines.values())
      void e.then((x) => x.dispose()).catch(() => {});
    this.engines.clear();
  }

  /** What each step runs with this time: Prompt user's answers and the
   *  passwords and files asked for; null when cancelled */
  private async runValues(a: BatchAction): Promise<Map<string, Values> | null> {
    const out = new Map<string, Values>();
    // (numbered as the overview and editor number them: instructions too)
    for (const [i, s] of a.steps.entries()) {
      if (s.type !== 'tool') continue;
      const def = stepDef(s.tool);
      const spec = def && runSpec(def);
      if (!def || !spec) continue;
      const asked = askedFields(def, s.values);
      if (!s.prompt && !asked.length) continue;
      const v = await askStepOptions({
        title: `Step ${i + 1}: ${def.label}`,
        intro: s.prompt
          ? 'Check this step’s options for this run. They’re used for every file.'
          : `This step asks for ${asked
              .map((f) => `the ${f.label.toLowerCase()}`)
              .join(
                ' and '
              )} each time it runs. ${asked.length > 1 ? 'They’re' : 'It’s'} never saved.`,
        spec,
        values: { ...defaults(spec), ...s.values },
        popover: (anchor, content) => void this.host.popover(anchor, content),
      });
      if (!v) return null;
      out.set(s.id, v);
    }
    return out;
  }

  /** Where the files go, asked for now if it must be; null: cancelled */
  private async delivery(
    a: BatchAction,
    inputs: Entry[]
  ): Promise<Delivery | null> {
    if (a.output.saveTo === 'tabs') {
      if (inputs.length > MANY_TABS) {
        const yes = await dialog({
          title: `Open ${inputs.length} files in tabs?`,
          body: [
            'This action opens what it makes in Paperwing, a tab for each file.',
          ],
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Open them', value: true, kind: 'primary' },
          ],
          cancel: false,
        });
        if (!yes) return null;
      }
      return { kind: 'tabs' };
    }
    if (!desktop?.batch) return { kind: 'download' };
    if (a.output.saveTo === 'ask') {
      const dir = await desktop.batch.pickFolder('output');
      return dir
        ? { kind: 'disk', folder: dir.path, fallback: null, beside: new Set() }
        : null;
    }
    if (a.output.saveTo === 'folder') {
      // (its folder, when Paperwing may still save there: kept for the
      // action, or picked since; else asked again, e.g. an imported one)
      const own = a.output.folder;
      const dir =
        own && (await desktop.batch.canSave(own))
          ? { path: own }
          : await desktop.batch.pickFolder('output');
      return dir
        ? { kind: 'disk', folder: dir.path, fallback: null, beside: new Set() }
        : null;
    }
    // Same folder: beside each file Paperwing was given (picked, in a
    // picked folder, opened through its own dialogs); the others (not
    // saved yet, dropped in, from Recent) need a folder
    const paths = inputs.filter((e) => e.path).map((e) => e.path!);
    const ok = paths.length ? await desktop.batch.beside(paths) : [];
    const beside = new Set(paths.filter((_, i) => ok[i]).map(pathKey));
    if (inputs.some((e) => !e.path || !beside.has(pathKey(e.path)))) {
      const dir = await desktop.batch.pickFolder('output');
      if (!dir) return null;
      return { kind: 'disk', folder: null, fallback: dir.path, beside };
    }
    return { kind: 'disk', folder: null, fallback: null, beside };
  }

  private async start(): Promise<void> {
    const a = this.selected;
    if (!a || this.run?.state.running || this.editor) return;
    const problems = check(a, catalog);
    if (problems.length) {
      const edit = await dialog({
        title: `“${a.name}” can’t run yet`,
        body: problems.map((p) => p.message),
        buttons: [
          { label: 'Cancel', value: false },
          ...(a.builtIn
            ? []
            : [
                { label: 'Edit action', value: true, kind: 'primary' as const },
              ]),
        ],
        cancel: false,
      });
      if (edit) void this.edit(a);
      return;
    }
    if (!this.entries.length && (await this.addFiles()) === 0) return;
    const inputs = [...this.entries];
    if (!inputs.length) return;
    const values = await this.runValues(a);
    if (!values) return;
    const risk = overwriteRisk(a.output);
    const delivery = await this.delivery(a, inputs);
    if (!delivery) return;
    // Replacing files: asked by the app itself (its own dialog, once a
    // run), not only here; "no" adds numbers instead
    const grant =
      risk !== 'none' && desktop?.batch
        ? await desktop.batch.runStart({
            action: a.name,
            replace: true,
            originals: risk === 'originals',
          })
        : { replace: false, token: null };
    const saver = new Saver(this.host, a.output, delivery, a.name, {
      replace: grant.replace,
      token: grant.token,
      inputs: inputs.filter((e) => e.path).map((e) => e.path!),
      keepsPassword: endsProtected(a),
    });
    const runInputs: RunInput[] = inputs.map((e) => ({
      name: e.name,
      path: e.path,
      size: e.size,
      load: () => e.load(),
    }));
    const view = new RunView(a.name, () => this.stopRun(), {
      again: () => void this.start(),
      done: () => {
        this.view = null;
        this.showOverview();
      },
      stopStep: () => this.stopStep(),
    });
    this.view = view;
    this.show(view.el);
    const run = new BatchRun(a, runInputs, values, {
      engine: (href) => this.engine(href),
      probe: async (file) => probePdf(await file.arrayBuffer()),
      unlock: async (file, password) => {
        const out = await unlockPdf(await file.arrayBuffer(), password);
        return out
          ? new File([out.bytes], file.name, { type: 'application/pdf' })
          : null;
      },
      unrestrict: async (file) => {
        const bytes = await file.arrayBuffer();
        if (!isEncrypted(new Uint8Array(bytes))) return null;
        // (its open password is blank: only the owner's limits are taken off)
        const out = await unlockPdf(bytes, '').catch((): null => null);
        return out
          ? new File([out.bytes], file.name, { type: 'application/pdf' })
          : null;
      },
      askPassword: (name, wrong) => askPassword(name, wrong),
      instruction: (step) => this.instruction(step, view),
      save: (file, from) => saver.save(file, from),
      finish: () => saver.finish(),
      onUpdate: (state) => {
        if (!this.disposed) view.update(state);
      },
    });
    this.run = run;
    this.refreshStart();
    try {
      await run.run();
    } catch (err) {
      console.error(err);
      this.host.error(`The action stopped: ${(err as Error)?.message ?? err}`);
    } finally {
      await saver.abort();
      if (desktop?.batch)
        void desktop.batch.runEnd(grant.token).catch(() => {});
      // (the passwords and files asked for this run go with it)
      values.clear();
      this.dropEngines();
      this.refreshStart();
      const st = run.state;
      const failed = st.rows.filter((r) => r.status === 'failed').length;
      if (!this.disposed)
        this.host.toast(
          st.stopped
            ? `Stopped “${a.name}”`
            : failed
              ? `Finished “${a.name}”: ${failed} ${failed === 1 ? 'file' : 'files'} failed`
              : `Finished “${a.name}”`
        );
    }
  }

  private stopRun(): void {
    if (!this.run?.state.running) return;
    this.run.stop();
    // (the step going on stops with its page; a password or instruction
    // dialog of the run goes too)
    this.dropEngines();
    closeDialogs();
  }

  /** Stops the step going on (it showed no change for a long while): its
   *  page goes, with whatever it was stuck on, and the next file gets a
   *  fresh one */
  private stopStep(): void {
    if (!this.run?.state.running) return;
    this.run.stopStep();
    this.dropEngines();
  }

  private async instruction(
    step: InstructionStep,
    view: RunView
  ): Promise<boolean> {
    if (!step.pause) {
      if (step.text.trim()) view.note(step.text);
      return true;
    }
    return dialog({
      title: 'Instructions',
      body: [step.text || 'Continue when you’re ready.'],
      buttons: [
        { label: 'Stop', value: false },
        { label: 'Continue', value: true, kind: 'primary' },
      ],
      cancel: false,
    });
  }

  async canClose(): Promise<boolean> {
    if (this.run?.state.running) {
      const stop = await dialog({
        title: 'Stop the action?',
        body: ['It’s still running. Files it has saved stay saved.'],
        buttons: [
          { label: 'Keep running', value: false },
          { label: 'Stop', value: true, kind: 'primary' },
        ],
        cancel: false,
      });
      if (!stop) return false;
      this.stopRun();
      return true;
    }
    return this.editor ? this.editor.mayLeave() : true;
  }

  dispose(): void {
    this.disposed = true;
    this.run?.stop();
    this.dropEngines();
    closeDialogs();
  }
}

export function mountBatch(host: CustomToolHost): MountedTool {
  return new BatchTool(host);
}
