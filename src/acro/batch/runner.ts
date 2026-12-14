/**
 * Running a batch action: each file through the steps in turn, one file at
 * a time (a huge file, or 500 of them, never all in memory at once), its
 * results saved as soon as it's done. A file that fails is said in the
 * summary and the run goes on to the next (it doesn't stop at an
 * alert); Stop ends it after saving what's done.
 *
 * A step that works on all the files at once (Combine files, Bates
 * numbering) splits the action in two: the files go through the steps
 * before it one by one, then it takes them all, then what it made goes
 * through the rest. This is how a list keeps what the Workflow Builder's
 * graph does with branches: inputs joined (Merge), outputs split (Split,
 * Extract pages: each part goes on through the next steps on its own).
 *
 * The runner knows nothing of the screen or the disk: hooks (runHooks in
 * the tool) ask for passwords, show instructions and save what's made.
 */
import type { BatchAction, InstructionStep, ToolStep } from './model';
import {
  accepts,
  converterFor,
  stepDef,
  type StepContext,
  type StepDef,
} from './steps';
import type { Values } from '../tools/spec';
import { numbered, splitName } from './naming';
import { withPercent } from '../tools/progress-label';

/** A file to process, read only when its turn comes */
export interface RunInput {
  name: string;
  /** Its path on disk (desktop): "Same folder as original" saves there */
  path?: string;
  size?: number;
  load(): Promise<File>;
}

export type RowStatus =
  | 'waiting'
  | 'running'
  | 'done'
  | 'failed'
  | 'skipped'
  | 'stopped';

export interface SavedFile {
  name: string;
  /** Where it went (desktop), or how ('Opened in a tab', 'Downloaded') */
  path?: string;
  where: 'disk' | 'tab' | 'download' | 'zip';
}

/** One line of the run's list: a file, or a step on all of them */
export interface Row {
  id: number;
  name: string;
  status: RowStatus;
  /** What's happening ("Step 2 of 4: Compress a PDF") */
  doing: string;
  /** Why it failed or was skipped, or what the tools said */
  detail: string;
  outputs: SavedFile[];
}

export interface RunState {
  rows: Row[];
  /** 0–100 */
  percent: number;
  running: boolean;
  stopped: boolean;
  /** What's happening now, for the header */
  doing: string;
}

/** What a made file came from, for its name and folder */
export interface MadeFrom {
  /** The original file's name ("Report.pdf") */
  original: string;
  /** Its path (desktop), if it has one */
  path?: string;
  /** One file became several (Split): its own name is kept */
  several: boolean;
  /** It had a password, taken off to process it */
  unlocked?: boolean;
  /** It had limits on printing, copying or editing (an owner password
   *  only), taken off to process it */
  restricted?: boolean;
}

export type PasswordAnswer = string | 'skip' | 'skip-all';

/** The action ends with Protect: what it saves has a password again */
export function endsProtected(action: BatchAction): boolean {
  const last = [...action.steps]
    .reverse()
    .find((s): s is ToolStep => s.type === 'tool');
  return !!last && stepDef(last.tool)?.finish === 'protect';
}

/** The action takes passwords off (Unlock): a file saved without one is
 *  what it's for, not something to warn about */
export function removesPassword(action: BatchAction): boolean {
  return action.steps.some((s) => s.type === 'tool' && s.tool === 'unlock-pdf');
}

/** Said for a file saved without the limits its original had */
export const NO_LIMITS =
  'Saved without the limits it had on printing, copying or editing.';

/** Said for a file saved without the password its original had */
export const NO_PASSWORD =
  'Saved without its password (add Protect PDF as the last step to keep one).';

export interface RunHooks {
  /** A tool's hidden page, kept for the run (disposed when it ends) */
  engine: StepContext['engine'];
  /** Whether a PDF opens, needs a password, or can't be read */
  probe(
    file: File
  ): Promise<
    { kind: 'ok' } | { kind: 'locked' } | { kind: 'broken'; reason: string }
  >;
  /** The PDF without its password (null: the password is wrong) */
  unlock(file: File, password: string): Promise<File | null>;
  /** A PDF that opens but is encrypted (limits on printing or copying,
   *  which stop the tools changing it): without them; null when it isn't */
  unrestrict?(file: File): Promise<File | null>;
  /** A locked file's password (or skip it, or every locked file) */
  askPassword(name: string, wrong: boolean): Promise<PasswordAnswer>;
  /** An instruction step reached; false stops the run */
  instruction(step: InstructionStep): Promise<boolean>;
  /** Saves a made file where the action says */
  save(file: File, from: MadeFrom): Promise<SavedFile>;
  /** The run is over (a ZIP is written now) */
  finish?(): Promise<SavedFile[]>;
  onUpdate(state: RunState): void;
}

/** Stopped by the person (not a failure) */
export class Stopped extends Error {
  override name = 'Stopped';
}

class Skip extends Error {
  override name = 'Skip';
}

/** The step going on was stopped (stopStep): its file fails, the run goes
 *  on */
export const STEP_STOPPED = 'Stopped: it was taking longer than usual.';

interface Item {
  file: File;
  from: MadeFrom;
  /** A step made it (not a file every step passed by: a PDF through
   *  Convert to PDF) */
  made?: boolean;
}

const isPdfFile = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** A tool's message as the person should read it */
export function plainError(err: unknown): string {
  const m = String((err as Error)?.message ?? err ?? '')
    .replace(/^Worker Error:\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
  return m || 'Something went wrong';
}

/** A stopped file's line: what it saved before Stop, if anything */
function stoppedDetail(row: Row): string {
  const n = row.outputs.length;
  return n
    ? `Stopped: ${n === 1 ? `${row.outputs[0].name} was` : `${n} files were`} saved before it stopped; the rest wasn't made.`
    : 'Not processed: the action was stopped.';
}

/** A tool's messages that only say it worked */
const DONE_WORDS =
  /success|has been sanitized|^deskewed \d+ file|^processed \d+ file/i;

/** Files with names of their own ("Report.pdf", "Report (2).pdf") */
export function uniqueNames(files: File[]): File[] {
  const taken = new Set<string>();
  return files.map((f) => {
    let k = 1;
    let name = f.name;
    while (taken.has(name.toLowerCase())) name = numbered(f.name, ++k);
    taken.add(name.toLowerCase());
    return name === f.name ? f : new File([f], name, { type: f.type });
  });
}

/** Which file sent each result is (by its name, else in order) */
export function matchNames(sent: string[], made: string[]): number[] {
  const key = (n: string) => splitName(n).base.toLowerCase();
  // (the longest name it starts with: "Report (2)_bates" is "Report (2)")
  const order = made.map((m) => {
    let best = -1;
    sent.forEach((s, i) => {
      if (
        key(m).startsWith(key(s)) &&
        (best < 0 || key(s).length > key(sent[best]).length)
      )
        best = i;
    });
    return best;
  });
  return new Set(order).size === made.length && !order.includes(-1)
    ? order
    : made.map((_, i) => i);
}

export class BatchRun {
  readonly state: RunState = {
    rows: [],
    percent: 0,
    running: false,
    stopped: false,
    doing: '',
  };
  private stopFns = new Set<() => void>();
  /** How what's being waited for fails when the step going on stops */
  private stepFns = new Set<() => void>();
  private stopping = false;
  /** Passwords that opened a file in this run, tried on the next ones */
  private passwords: string[] = [];
  private skipLocked = false;
  /** The current file's password (a tool page asking for it again) */
  private current: string | null = null;
  private shown = new Set<string>();
  /** Rows whose file had its password taken off */
  private unlockedRows = new Set<number>();
  private keepsPassword: boolean;
  private removesPassword: boolean;
  /** Every step converts files (Convert to PDF): a PDF has nothing done
   *  to it, so it isn't even opened (no password asked for) */
  private onlyConverts: boolean;
  /** Rows whose file had its limits taken off */
  private restrictedRows = new Set<number>();
  private nextRow = 1;
  private units = 0;
  private done = 0;

  constructor(
    private action: BatchAction,
    private inputs: RunInput[],
    /** Each tool step's values for this run (Prompt user's answers, the
     *  passwords and files asked for), by step id */
    private values: Map<string, Values>,
    private hooks: RunHooks
  ) {
    this.state.rows = inputs.map((f) => this.row(f.name));
    this.keepsPassword = endsProtected(action);
    this.removesPassword = removesPassword(action);
    this.onlyConverts = action.steps.every(
      (s) => s.type !== 'tool' || !!stepDef(s.tool)?.converts
    );
    // An Unlock step's password opens the locked files: asked once, when
    // it starts, not again for each file
    for (const s of action.steps)
      if (s.type === 'tool' && s.tool === 'unlock-pdf') {
        const pw = (values.get(s.id) ?? s.values).password;
        if (typeof pw === 'string' && pw && !this.passwords.includes(pw))
          this.passwords.push(pw);
      }
  }

  private row(name: string): Row {
    return {
      id: this.nextRow++,
      name,
      status: 'waiting',
      doing: '',
      detail: '',
      outputs: [],
    };
  }

  private update(): void {
    this.state.percent = this.units
      ? Math.min(100, Math.round((this.done / this.units) * 100))
      : 0;
    this.hooks.onUpdate(this.state);
  }

  /** Stops after the step going on (its result is dropped); what's saved
   *  stays saved */
  stop(): void {
    if (this.stopping || !this.state.running) return;
    this.stopping = true;
    this.state.stopped = true;
    for (const fn of this.stopFns) fn();
    this.update();
  }

  /**
   * Stops only the step going on (one that shows no change for a long
   * while): its file fails as stopped, and the run goes on with the next.
   * Its hidden page is the caller's to drop.
   */
  stopStep(): void {
    if (this.stopping || !this.state.running) return;
    for (const fn of [...this.stepFns]) fn();
  }

  /** Waits for `work`, or for Stop (or the step being stopped) */
  private guard<T>(work: Promise<T>): Promise<T> {
    if (this.stopping) return Promise.reject(new Stopped());
    return new Promise<T>((resolve, reject) => {
      const onStop = () => reject(new Stopped());
      const onStepStop = () => reject(new Error(STEP_STOPPED));
      this.stopFns.add(onStop);
      this.stepFns.add(onStepStop);
      work.then(resolve, reject).finally(() => {
        this.stopFns.delete(onStop);
        this.stepFns.delete(onStepStop);
      });
    });
  }

  /** The steps, split at each step that takes all the files */
  private stages(): {
    steps: (ToolStep | InstructionStep)[];
    all?: ToolStep;
  }[] {
    const out: { steps: (ToolStep | InstructionStep)[]; all?: ToolStep }[] = [
      { steps: [] },
    ];
    for (const s of this.action.steps) {
      if (s.type === 'tool' && stepDef(s.tool)?.all) {
        out[out.length - 1].all = s;
        out.push({ steps: [] });
      } else out[out.length - 1].steps.push(s);
    }
    return out;
  }

  async run(): Promise<RunState> {
    const stages = this.stages();
    const toolCount = (list: (ToolStep | InstructionStep)[]) =>
      list.filter((s) => s.type === 'tool').length;
    this.units =
      this.inputs.length * Math.max(1, toolCount(stages[0].steps)) +
      stages.slice(1).reduce((n, st) => n + 1 + toolCount(st.steps), 0);
    this.state.running = true;
    this.update();
    try {
      // Stage 1: each file on its own
      const carried: Item[] = [];
      const joined = stages.length > 1;
      for (let i = 0; i < this.inputs.length; i++) {
        const input = this.inputs[i];
        const row = this.state.rows[i];
        if (this.stopping) break;
        row.status = 'running';
        this.state.doing = input.name;
        this.update();
        const before = this.done;
        try {
          const file = await this.guard(input.load());
          const item = await this.open(file, input, stages[0].steps);
          if (item.from.unlocked) this.unlockedRows.add(row.id);
          if (item.from.restricted) this.restrictedRows.add(row.id);
          let items = await this.through(stages[0].steps, [item], row);
          // (a step on all the files takes PDFs: each converted here, so a
          // file that can't be is said on its own line)
          if (joined && !stepDef(stages[0].all!.tool)?.converts)
            items = await this.pdfs(items, row);
          if (joined) carried.push(...items);
          else await this.saveAll(items, row);
          row.status = 'done';
          row.doing = '';
        } catch (err) {
          this.ended(row, err);
          if (err instanceof Stopped) break;
        } finally {
          const quiet = this.keepsPassword || this.removesPassword;
          if (row.outputs.length && !quiet && this.unlockedRows.has(row.id))
            row.detail = row.detail
              ? `${row.detail} ${NO_PASSWORD}`
              : NO_PASSWORD;
          else if (
            row.outputs.length &&
            !quiet &&
            this.restrictedRows.has(row.id)
          )
            row.detail = row.detail ? `${row.detail} ${NO_LIMITS}` : NO_LIMITS;
          this.current = null;
          // (a file that failed early counts as done for the bar)
          this.done = before + Math.max(1, toolCount(stages[0].steps));
          this.update();
        }
      }
      // Then each step on all of them, and the steps after it
      let items = carried;
      for (let k = 0; k < stages.length - 1 && !this.stopping; k++) {
        const allStep = stages[k].all!;
        const def = stepDef(allStep.tool)!;
        const row = this.row(def.label);
        this.state.rows.push(row);
        if (!items.length) {
          row.status = 'skipped';
          row.detail = 'No files reached this step.';
          this.update();
          break;
        }
        row.status = 'running';
        row.doing = `${def.label}: ${items.length} ${items.length === 1 ? 'file' : 'files'}`;
        this.state.doing = def.label;
        this.update();
        try {
          const made = await this.step(def, allStep, items, row);
          this.done++;
          items = await this.through(stages[k + 1].steps, made, row);
          if (k === stages.length - 2) await this.saveAll(items, row);
          row.status = 'done';
          row.doing = '';
        } catch (err) {
          this.ended(row, err);
          break;
        }
        this.update();
      }
      if (this.stopping)
        for (const r of this.state.rows)
          if (r.status === 'waiting' || r.status === 'running') {
            r.status = 'stopped';
            r.doing = '';
            r.detail = r.detail || stoppedDetail(r);
          }
      const zipped = await this.hooks.finish?.();
      if (zipped?.length) {
        const row = this.row('ZIP file');
        row.status = 'done';
        row.outputs = zipped;
        this.state.rows.push(row);
      }
    } finally {
      // (passwords given go with the run)
      this.passwords = [];
      this.current = null;
      this.state.running = false;
      this.state.doing = '';
      this.state.percent = this.stopping ? this.state.percent : 100;
      this.update();
    }
    return this.state;
  }

  private ended(row: Row, err: unknown): void {
    row.doing = '';
    if (err instanceof Stopped) {
      row.status = 'stopped';
      row.detail = stoppedDetail(row);
    } else if (err instanceof Skip) {
      row.status = 'skipped';
      row.detail = err.message;
    } else {
      row.status = 'failed';
      row.detail = plainError(err);
    }
  }

  /** A file ready for the steps: a PDF that opens (its password asked
   *  for), or a file a step converts */
  private async open(
    file: File,
    input: RunInput,
    steps: (ToolStep | InstructionStep)[]
  ): Promise<Item> {
    const from: MadeFrom = {
      original: input.name,
      path: input.path,
      several: false,
    };
    if (!isPdfFile(file) || this.onlyConverts) return { file, from };
    const probe = await this.guard(this.hooks.probe(file));
    if (probe.kind === 'ok') {
      // (limits on printing or copying: taken off, as Remove restrictions
      // does, or the tools can't change the file)
      const open =
        this.hooks.unrestrict && !this.removesPassword
          ? await this.guard(this.hooks.unrestrict(file))
          : null;
      return open
        ? { file: open, from: { ...from, restricted: true } }
        : { file, from };
    }
    if (probe.kind === 'broken') {
      // (Repair as the first step is there for files like this)
      const first = steps.find((s): s is ToolStep => s.type === 'tool');
      if (first?.tool === 'repair-pdf') return { file, from };
      throw new Error(
        `It's damaged or isn't a PDF, so it can't be opened (${probe.reason}).`
      );
    }
    // Locked: a password from an earlier file first, then the person's
    for (const pw of this.passwords) {
      const open = await this.guard(this.hooks.unlock(file, pw));
      if (open) {
        this.current = pw;
        return { file: open, from: { ...from, unlocked: true } };
      }
    }
    if (this.skipLocked)
      throw new Skip('It needs a password (locked files were skipped).');
    let wrong = false;
    for (;;) {
      const answer = await this.guard(
        this.hooks.askPassword(input.name, wrong)
      );
      if (answer === 'skip-all') this.skipLocked = true;
      if (answer === 'skip' || answer === 'skip-all')
        throw new Skip('It needs a password, and it was skipped.');
      const open = await this.guard(this.hooks.unlock(file, answer));
      if (open) {
        this.passwords.push(answer);
        this.current = answer;
        return { file: open, from: { ...from, unlocked: true } };
      }
      wrong = true;
    }
  }

  private context(row: Row, label: string): StepContext {
    return {
      engine: (href) => this.hooks.engine(href),
      progress: (text, percent) => {
        const words = text?.replace(/\.\.\.$/, '…').trim();
        row.doing = words ? `${label}: ${withPercent(words, percent)}` : label;
        this.update();
      },
      password: () => this.current,
    };
  }

  /** Items through steps, one step at a time */
  private async through(
    steps: (ToolStep | InstructionStep)[],
    items: Item[],
    row: Row
  ): Promise<Item[]> {
    const tools = steps.filter((s) => s.type === 'tool').length;
    let n = 0;
    for (const s of steps) {
      if (this.stopping) throw new Stopped();
      if (s.type === 'instruction') {
        // (shown once a run, when the first file reaches it)
        if (this.shown.has(s.id)) continue;
        this.shown.add(s.id);
        const go = await this.guard(this.hooks.instruction(s));
        if (!go) {
          this.stop();
          throw new Stopped();
        }
        continue;
      }
      n++;
      const def = stepDef(s.tool);
      if (!def) throw new Error('This step isn’t available in this version');
      row.doing = `Step ${n} of ${tools}: ${def.label}`;
      this.update();
      const next: Item[] = [];
      for (const item of items) {
        if (
          def.converts &&
          !accepts(def.converts, item.file.name, item.file.type)
        ) {
          // (not a file this converter takes: it passes by)
          next.push(item);
          continue;
        }
        let it = item;
        if (!def.converts && !isPdfFile(it.file))
          it = await this.convert(it, row);
        next.push(...(await this.step(def, s, [it], row)));
      }
      items = next;
      this.done++;
      this.update();
    }
    // (a file no step converted still has to become a PDF to be saved as
    // one: it's saved as it is only by an action with no PDF step)
    return items;
  }

  /** A file made a PDF by its converter, with that tool's usual options
   *  (whatever it's given is converted) */
  private async convert(item: Item, row: Row): Promise<Item> {
    const def = converterFor(item.file.name);
    if (!def)
      throw new Error(
        `Paperwing can't make a PDF from ${item.file.name}. Add a step from Create a PDF that takes it.`
      );
    const res = await this.guard(
      def.run(this.context(row, def.label), [item.file], {})
    );
    if (!res.pdfs[0])
      throw new Error(`Couldn't make a PDF from ${item.file.name}`);
    // (named after its file, not the converter: "notes.pdf", not
    // "text_to_pdf.pdf", for a step that keeps the names it's given)
    const name = `${splitName(item.file.name).base}.pdf`;
    return {
      file: new File([res.pdfs[0]], name, { type: 'application/pdf' }),
      from: item.from,
    };
  }

  /** One step on some items: what goes on (PDFs) and what's saved now */
  private async step(
    def: StepDef,
    s: ToolStep,
    items: Item[],
    row: Row
  ): Promise<Item[]> {
    const values = this.values.get(s.id) ?? s.values;
    // Several files to one step (Bates numbering, Combine): each by a name
    // of its own, or the tool keeps one of two "Report.pdf" (from two
    // folders) and loses the other
    const sent = uniqueNames(items.map((i) => i.file));
    const res = await this.guard(
      def.run(this.context(row, def.label), sent, values)
    );
    // (a tool's "done" isn't news on a row that says Done)
    const said = res.messages.filter((m) => !DONE_WORDS.test(m));
    // (a file the step made nothing of is a failure, said as the tool said
    // it, not a Done with nothing saved)
    if (!res.pdfs.length && !res.files.length)
      throw new Error(said.join(' ') || 'The step made nothing of this file.');
    if (said.length && !row.detail) row.detail = said.join(' ');
    // Several items in, one or several out (Combine): named by the first
    const from = items[0].from;
    const out: Item[] = [];
    if (items.length === 1 && res.pdfs.length === 1 && !def.parts)
      out.push({ file: res.pdfs[0], from, made: true });
    else if (items.length > 1 && res.pdfs.length === items.length) {
      // (Bates numbering: each file numbered; matched by name, else in
      // order)
      const order = matchNames(
        sent.map((f) => f.name),
        res.pdfs.map((f) => f.name)
      );
      res.pdfs.forEach((file, i) =>
        out.push({ file, from: items[order[i]].from, made: true })
      );
    } else if (items.length > 1 && res.pdfs.length === 1)
      // (all of them in one: "Combined.pdf", beside the first)
      out.push({
        file: res.pdfs[0],
        from: {
          original: def.id === 'alternate-merge' ? 'Mixed.pdf' : 'Combined.pdf',
          path: from.path,
          several: false,
          unlocked: items.some((i) => i.from.unlocked),
          restricted: items.some((i) => i.from.restricted),
        },
        made: true,
      });
    else
      for (const file of res.pdfs)
        out.push({
          file,
          from: { ...from, several: res.pdfs.length > 1 || !!def.parts },
          made: true,
        });
    // (one file exported keeps the original's name, with its own type)
    const several = res.files.length > 1 || items.length > 1;
    // (a save is waited for even after Stop: what's written is said)
    for (const f of res.files)
      row.outputs.push(await this.hooks.save(f, { ...from, several }));
    if (res.files.length) this.update();
    return out;
  }

  private async saveAll(items: Item[], row: Row): Promise<void> {
    for (const item of items)
      if (item.from.restricted) this.restrictedRows.add(row.id);
    // A file every step passed by isn't saved again: a PDF through Convert
    // to PDF is one already; a file no step takes is said, not copied
    const passed = items.filter((i) => !i.made);
    if (passed.length && !row.detail)
      row.detail = passed.every((i) => isPdfFile(i.file))
        ? 'Already a PDF: left as it is.'
        : 'None of the steps takes this kind of file, so nothing was made.';
    items = items.filter((i) => i.made);
    if (
      passed.length &&
      !items.length &&
      !passed.every((i) => isPdfFile(i.file))
    )
      throw new Skip(row.detail);
    for (const item of items) {
      if (item.from.unlocked) this.unlockedRows.add(row.id);
      // (waited for even after Stop: a file written is said as saved)
      row.outputs.push(await this.hooks.save(item.file, item.from));
      this.update();
      if (this.stopping) throw new Stopped();
    }
  }

  /** Files that aren't PDFs made PDFs (before a step on all of them) */
  private async pdfs(items: Item[], row: Row): Promise<Item[]> {
    const out: Item[] = [];
    for (const it of items)
      out.push(isPdfFile(it.file) ? it : await this.convert(it, row));
    return out;
  }
}
