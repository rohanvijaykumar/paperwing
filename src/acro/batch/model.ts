/**
 * Batch actions (Acrobat's Action Wizard, "Use guided actions"): a named
 * list of steps run on many files, saved for next time.
 *
 * This is the model only: what an action is, how it's kept (localStorage,
 * as Paperwing's other presets), checked, exported and imported. What each
 * step does is the step registry's (steps.ts); running one is runner.ts's.
 */
import type { Values } from '../tools/spec';

/** The file format's name and version (exported actions, storage) */
export const FORMAT = 'paperwing-batch-action';
export const VERSION = 1;
/** Exported actions' file extension (Acrobat's are .sequ) */
export const FILE_EXT = '.pwaction';
const STORE_KEY = 'paperwing:batch-actions';

/** Longest name and description kept */
export const MAX_NAME = 80;
export const MAX_DESCRIPTION = 500;
/** Most steps in one action, and most saved actions (a bad file can't fill
 *  the storage) */
export const MAX_STEPS = 60;
export const MAX_ACTIONS = 200;
const MAX_INSTRUCTION = 1000;
/** A file bigger than this isn't an action (import) */
export const MAX_FILE_BYTES = 1024 * 1024;

export interface ToolStep {
  id: string;
  type: 'tool';
  /** The step's registry id (a tool's id: 'compress-pdf') */
  tool: string;
  /** Its options (what the tool's panel gathers; never passwords or files) */
  values: Values;
  /** Acrobat's "Prompt user": its options are shown when the action
   *  starts, to change for that run */
  prompt: boolean;
}

export interface InstructionStep {
  id: string;
  type: 'instruction';
  /** What the person running it reads (Acrobat's "Add instruction") */
  text: string;
  /** The run waits for Continue (else it's only shown as it passes) */
  pause: boolean;
}

export type Step = ToolStep | InstructionStep;

export interface FolderSource {
  path: string;
  /** Files in its subfolders too (Acrobat goes through them all) */
  subfolders: boolean;
}

/** Acrobat's "Files to be processed" */
export interface Sources {
  /** The documents open in Paperwing when it starts */
  open: boolean;
  /** Asked for when it starts (Acrobat's "Ask when action is started") */
  ask: boolean;
  /** Files always processed (desktop: their paths) */
  files: string[];
  folders: FolderSource[];
}

/** Acrobat's "Save to" */
export type SaveTo =
  /** Beside each file it came from */
  | 'same'
  /** A folder asked for when it starts */
  | 'ask'
  /** The folder in `folder` */
  | 'folder'
  /** Opened in Paperwing, not saved (Acrobat's "Don't save changes") */
  | 'tabs';

export interface Output {
  saveTo: SaveTo;
  /** For 'folder' (desktop) */
  folder: string;
  /** Acrobat's "Add to original file names": before and after the name
   *  (blank keeps the original names) */
  prefix: string;
  suffix: string;
  /** Replace files that have the same name (asked before the run starts;
   *  never silently). Off: a number is added ("Report (2).pdf"). */
  overwrite: boolean;
  /** Every file it makes in one ZIP (the Workflow Builder's Download ZIP) */
  zip: boolean;
}

export interface BatchAction {
  id: string;
  name: string;
  description: string;
  sources: Sources;
  steps: Step[];
  output: Output;
  /** One of Paperwing's own: it can be copied and exported, not changed */
  builtIn?: boolean;
  created: number;
  modified: number;
}

/** What the model needs to know of steps (the registry, or a test's) */
export interface StepCatalog {
  /** It's a step this version has */
  has(tool: string): boolean;
  /** Its name, for messages */
  label(tool: string): string;
  /** Where it may stand: a step that finishes the files (see FINISH_NEXT) */
  finish(tool: string): Finish | undefined;
  /** It works on all the files at once (Combine files) */
  all?(tool: string): boolean;
  /** Its values, as the tool's panel would keep them: unknown keys,
   *  wrong types, choices no longer offered, passwords and files dropped */
  clean(tool: string, values: unknown): Values;
}

/**
 * Steps that finish a file: what may follow them. Protecting a file
 * (encrypting it) has to come last, as the Workflow Builder insists
 * (validateEncryptOrdering); a signature is broken by any change after it
 * but a timestamp; an export makes something that isn't a PDF.
 */
export type Finish = 'protect' | 'sign' | 'timestamp' | 'export';
const FINISH_NEXT: Record<Finish, Finish[]> = {
  protect: [],
  sign: ['timestamp'],
  timestamp: [],
  export: [],
};

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function defaultOutput(): Output {
  return {
    saveTo: 'same',
    folder: '',
    prefix: '',
    suffix: '',
    overwrite: false,
    zip: false,
  };
}

export function defaultSources(): Sources {
  return { open: false, ask: true, files: [], folders: [] };
}

export function newAction(name = 'New action'): BatchAction {
  const now = Date.now();
  return {
    id: newId(),
    name,
    description: '',
    sources: defaultSources(),
    steps: [],
    output: { ...defaultOutput(), suffix: '' },
    created: now,
    modified: now,
  };
}

export function toolStep(
  tool: string,
  values: Values = {},
  prompt = false
): ToolStep {
  return { id: newId(), type: 'tool', tool, values, prompt };
}

export function instructionStep(text = '', pause = true): InstructionStep {
  return { id: newId(), type: 'instruction', text, pause };
}

/** A copy that's the person's own ("Copy of …"), with new ids */
export function copyAction(a: BatchAction, name?: string): BatchAction {
  const now = Date.now();
  const copy = structuredClone(a);
  delete copy.builtIn;
  return {
    ...copy,
    id: newId(),
    name: (name ?? `Copy of ${a.name}`).slice(0, MAX_NAME),
    steps: copy.steps.map((s) => ({ ...s, id: newId() })),
    created: now,
    modified: now,
  };
}

/* ------------------------------------------------------------------ */
/* Checking                                                            */
/* ------------------------------------------------------------------ */

export interface Problem {
  /** The step it's about (index), or none for the action */
  step?: number;
  message: string;
}

/**
 * What's wrong with an action before it can run or be saved: a name, at
 * least one step, steps this version has, finishing steps last, a folder
 * for "A specific folder".
 */
export function check(a: BatchAction, steps: StepCatalog): Problem[] {
  const out: Problem[] = [];
  if (!a.name.trim()) out.push({ message: 'Give the action a name.' });
  const tools = a.steps
    .map((s, i) => ({ s, i }))
    .filter((x): x is { s: ToolStep; i: number } => x.s.type === 'tool');
  if (!tools.length) out.push({ message: 'Add at least one step.' });
  let last: { finish: Finish; label: string } | null = null;
  for (const { s, i } of tools) {
    if (!steps.has(s.tool)) {
      out.push({
        step: i,
        message: `Step ${i + 1} isn't available in this version of Paperwing.`,
      });
      continue;
    }
    const finish = steps.finish(s.tool);
    if (last && !(finish && FINISH_NEXT[last.finish].includes(finish)))
      out.push({
        step: i,
        message: `${steps.label(s.tool)} can't come after ${last.label}: ${
          last.finish === 'export'
            ? "that step's files aren't PDFs"
            : last.finish === 'protect'
              ? 'protecting the files has to be the last step'
              : last.finish === 'sign'
                ? 'a change after signing breaks the signature'
                : 'a change after the timestamp breaks it'
        }. Move it up.`,
      });
    if (finish) last = { finish, label: steps.label(s.tool) };
  }
  if (a.output.saveTo === 'folder' && !a.output.folder)
    out.push({ message: 'Choose the folder to save the files in.' });
  return out;
}

/* ------------------------------------------------------------------ */
/* Reading what's stored or imported                                   */
/* ------------------------------------------------------------------ */

const str = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' ? v.slice(0, max) : fallback;
const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : fallback;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const time = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : Date.now();
/** A path as the desktop app gives it (no control characters) */
const path = (v: unknown): string | null =>
  typeof v === 'string' &&
  v.length > 0 &&
  v.length < 4096 &&
  // eslint-disable-next-line no-control-regex
  !/[\u0000-\u001f]/.test(v)
    ? v
    : null;

export class ActionFileError extends Error {
  override name = 'ActionFileError';
}

/**
 * An action read back from storage or a file, every part checked: what's
 * missing gets its default, what's wrong is dropped. Steps this version
 * doesn't have stay (check() says so), unless `strict`, where they make it
 * fail (an import says which).
 */
export function readAction(
  raw: unknown,
  steps: StepCatalog,
  strict = false
): BatchAction {
  const o = obj(raw);
  if (!o) throw new ActionFileError("This isn't a batch action.");
  const name = str(o.name, MAX_NAME).trim();
  if (!name) throw new ActionFileError('The action has no name.');
  const src = obj(o.sources) ?? {};
  const out = obj(o.output) ?? {};
  const saveTo = ['same', 'ask', 'folder', 'tabs'].includes(
    out.saveTo as string
  )
    ? (out.saveTo as SaveTo)
    : 'same';
  const rawSteps = Array.isArray(o.steps) ? o.steps.slice(0, MAX_STEPS) : [];
  const unknown: string[] = [];
  const list: Step[] = [];
  for (const r of rawSteps) {
    const s = obj(r);
    if (!s) continue;
    if (s.type === 'instruction') {
      list.push({
        id: newId(),
        type: 'instruction',
        text: str(s.text, MAX_INSTRUCTION),
        pause: bool(s.pause, true),
      });
      continue;
    }
    if (s.type !== 'tool' || typeof s.tool !== 'string') continue;
    const tool = s.tool.slice(0, 80);
    if (!steps.has(tool)) {
      unknown.push(tool);
      if (strict) continue;
      list.push({ id: newId(), type: 'tool', tool, values: {}, prompt: false });
      continue;
    }
    list.push({
      id: newId(),
      type: 'tool',
      tool,
      values: steps.clean(tool, s.values),
      prompt: bool(s.prompt, false),
    });
  }
  if (strict && unknown.length)
    throw new ActionFileError(
      `This action uses steps this version of Paperwing doesn't have (${[
        ...new Set(unknown),
      ].join(', ')}). Update Paperwing, then import it again.`
    );
  return {
    id: typeof o.id === 'string' && o.id.length <= 64 ? o.id : newId(),
    name,
    description: str(o.description, MAX_DESCRIPTION),
    sources: {
      open: bool(src.open, false),
      ask: bool(src.ask, true),
      files: (Array.isArray(src.files) ? src.files : [])
        .map(path)
        .filter((p): p is string => !!p)
        .slice(0, 500),
      folders: (Array.isArray(src.folders) ? src.folders : [])
        .map((f) => {
          const x = obj(f);
          const p = x && path(x.path);
          return p ? { path: p, subfolders: bool(x.subfolders, true) } : null;
        })
        .filter((f): f is FolderSource => !!f)
        .slice(0, 50),
    },
    steps: list,
    output: {
      saveTo,
      folder: path(out.folder) ?? '',
      prefix: str(out.prefix, 60),
      suffix: str(out.suffix, 60),
      overwrite: bool(out.overwrite, false),
      zip: bool(out.zip, false),
    },
    created: time(o.created),
    modified: time(o.modified),
  };
}

/** What's saved of an action (not whether it's built in) */
function plain(a: BatchAction): Omit<BatchAction, 'builtIn'> {
  const { builtIn: _b, ...rest } = a;
  return rest;
}

/**
 * An action as a file to share (Acrobat exports .sequ files): JSON with the
 * format's name and version. Paths are left out: they mean nothing on
 * another computer.
 */
export function exportAction(a: BatchAction): string {
  const action = plain(a);
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      action: {
        ...action,
        sources: { ...action.sources, files: [], folders: [] },
        output: {
          ...action.output,
          folder: '',
          saveTo: action.output.saveTo === 'folder' ? 'ask' : action.output.saveTo,
        },
      },
    },
    null,
    2
  );
}

/** An exported action read back (a new id, so it never replaces one);
 *  throws ActionFileError saying what's wrong with the file */
export function importAction(text: string, steps: StepCatalog): BatchAction {
  if (text.length > MAX_FILE_BYTES)
    throw new ActionFileError('This file is too big to be a batch action.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ActionFileError("This file isn't a batch action.");
  }
  const o = obj(data);
  if (!o || o.format !== FORMAT)
    throw new ActionFileError("This file isn't a batch action.");
  if (typeof o.version !== 'number' || o.version < 1)
    throw new ActionFileError("This file isn't a batch action.");
  if (o.version > VERSION)
    throw new ActionFileError(
      'This action was made by a newer version of Paperwing. Update Paperwing, then import it again.'
    );
  const a = readAction(migrate(o.action, o.version), steps, true);
  const now = Date.now();
  return { ...a, id: newId(), created: now, modified: now };
}

/** An older version's action brought up to this one (none yet: version 1
 *  is the first) */
function migrate(action: unknown, _version: number): unknown {
  return action;
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

/** The person's saved actions (built-in ones aren't stored) */
export function loadActions(steps: StepCatalog): BatchAction[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    const o = obj(raw);
    if (!o || !Array.isArray(o.actions)) return [];
    // (a newer version's store is read as far as this one understands it)
    const list: BatchAction[] = [];
    for (const a of o.actions.slice(0, MAX_ACTIONS)) {
      try {
        list.push(readAction(migrate(a, Number(o.version) || 1), steps));
      } catch {
        /* one unreadable action doesn't lose the others */
      }
    }
    return list;
  } catch {
    return [];
  }
}

export function saveActions(list: BatchAction[]): boolean {
  try {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        version: VERSION,
        actions: list
          .filter((a) => !a.builtIn)
          .slice(0, MAX_ACTIONS)
          .map(plain),
      })
    );
    return true;
  } catch {
    return false;
  }
}

/** A name not used by another action ("Prepare for print (2)") */
export function freeActionName(
  name: string,
  list: BatchAction[],
  except?: string
): string {
  const taken = new Set(
    list
      .filter((a) => a.id !== except)
      .map((a) => a.name.trim().toLowerCase())
  );
  const base = name.trim().slice(0, MAX_NAME - 5) || 'New action';
  if (!taken.has(base.toLowerCase())) return base;
  for (let k = 2; ; k++) {
    const next = `${base} (${k})`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** A file name for an exported action */
export function exportFileName(a: BatchAction): string {
  const base =
    a.name
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 100) || 'Action';
  return `${base}${FILE_EXT}`;
}

/** Steps moved: the one at `from` to `to` (a new list) */
export function moveStep(list: Step[], from: number, to: number): Step[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = [...list];
  const [s] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, s);
  return next;
}
