/**
 * A batch action running (actions.ts): where its files go (the
 * Saver), and the run's view in the document area, a line per file with
 * what's happening, then what each made or why it failed (a
 * list of files with their check marks), then its summary.
 */
import type { CustomToolHost } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { desktop, revealLabel } from '../../desktop';
import type { Output } from '../../batch/model';
import {
  RunNames,
  cleanName,
  folderOf,
  outputName,
  pathKey,
  splitName,
  wholeBuffer,
} from '../../batch/naming';
import { ZipWriter } from '../../batch/zip';
import type { MadeFrom, Row, RunState, SavedFile } from '../../batch/runner';
import { STALL_TEXT, watchStall, type StallWatch } from '../stall';

const isPdf = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** How the files are delivered */
export type Delivery =
  /** Saved into folders (desktop): `folder` for all of them, or each beside
   *  its original when that's in `beside`, else in `fallback` */
  | {
      kind: 'disk';
      folder: string | null;
      fallback: string | null;
      beside: Set<string>;
    }
  /** Downloaded (a browser) */
  | { kind: 'download' }
  /** Opened in tabs at the end (Don't save) */
  | { kind: 'tabs' };

export interface SaverRun {
  /** The app said files may be replaced this run (desktop) */
  replace: boolean;
  token: string | null;
  /** The paths of the run's files: none of them is saved over, but a
   *  file's own original when replacing */
  inputs: string[];
  /** The action ends with Protect: a file that had a password gets one */
  keepsPassword: boolean;
}

/**
 * Saves what a run makes: named as the action says (prefix, suffix, the
 * made file's type), into the folder it says, never two files of one run
 * under one name, never over a file the run hasn't processed; in one ZIP
 * when it says so, written as the files come.
 */
export class Saver {
  private names: RunNames;
  private tabs: File[] = [];
  private zip: ZipWriter | null = null;
  /** Desktop: the ZIP being written (its id), and where */
  private zipId: string | null = null;
  private zipFolder: string | null = null;
  /** Browser: the ZIP's parts */
  private zipParts: Blob[] = [];
  private zipName: string;

  constructor(
    private host: CustomToolHost,
    private output: Output,
    private delivery: Delivery,
    actionName: string,
    private run: SaverRun = {
      replace: false,
      token: null,
      inputs: [],
      keepsPassword: false,
    }
  ) {
    this.names = new RunNames(run.inputs);
    this.zipName = `${splitName(cleanName(actionName)).base || 'Files'}.zip`;
  }

  /** The folder a file from `from` is saved in (disk) */
  private folderFor(from: MadeFrom): string {
    const d = this.delivery;
    if (d.kind !== 'disk') return '';
    const folder =
      this.output.saveTo === 'same'
        ? from.path && d.beside.has(pathKey(from.path))
          ? folderOf(from.path)
          : d.fallback
        : d.folder;
    if (!folder)
      throw new Error(
        'There’s no folder to save it in. Choose one and run it again.'
      );
    return folder;
  }

  async save(file: File, from: MadeFrom): Promise<SavedFile> {
    const name = outputName(
      from.original,
      file.name,
      this.output,
      from.several
    );
    if (this.output.zip) return this.addToZip(file, from, name);
    const d = this.delivery;
    if (d.kind === 'tabs' && isPdf(file)) {
      const unique = this.names.claim('tabs', name);
      this.tabs.push(new File([file], unique, { type: 'application/pdf' }));
      return { name: unique, where: 'tab' };
    }
    if (d.kind === 'disk')
      return this.write(this.folderFor(from), name, file, from);
    // (a browser, or a file that isn't a PDF when they open in tabs)
    const unique = this.names.claim('download', name);
    this.host.saveFile(file, unique);
    return { name: unique, where: 'download' };
  }

  private async addToZip(
    file: File,
    from: MadeFrom,
    name: string
  ): Promise<SavedFile> {
    if (!this.zip) {
      const d = this.delivery;
      if (d.kind === 'disk') {
        const folder = this.folderFor(from);
        const res = await desktop!.batch!.zipOpen(folder, this.zipName);
        if (!res.ok || !res.id)
          throw new Error(this.why(res, folder, this.zipName));
        this.zipId = res.id;
        this.zipFolder = folder;
        const id = res.id;
        this.zip = new ZipWriter(async (chunk) => {
          if (!(await desktop!.batch!.zipAdd(id, chunk)))
            throw new Error(`Couldn't write ${this.zipName}.`);
        });
      } else
        // (a Blob of parts: kept by the browser, not in the page's memory)
        this.zip = new ZipWriter(async (chunk) => {
          this.zipParts.push(new Blob([wholeBuffer(chunk)]));
        });
    }
    const unique = this.names.claim('zip', name);
    await this.zip.add(unique, new Uint8Array(await file.arrayBuffer()));
    return { name: unique, where: 'zip' };
  }

  private why(
    res: { error?: string; message?: string },
    folder: string,
    name: string
  ): string {
    return res.error === 'not-allowed'
      ? `Paperwing may not save in ${folder}. Choose the folder again (Save to) and run it again.`
      : res.error === 'missing'
        ? `The folder ${folder} isn't there any more.`
        : `Couldn't save ${name}${res.message ? `: ${res.message}` : ''}.`;
  }

  private async write(
    folder: string,
    name: string,
    blob: Blob,
    from: MadeFrom
  ): Promise<SavedFile> {
    // A file's own original may be saved over when the app said so, but
    // not by a copy without the password (or the limits) it had
    const keep =
      this.run.replace &&
      from.path &&
      !((from.unlocked || from.restricted) && !this.run.keepsPassword)
        ? from.path
        : undefined;
    const unique = this.names.claim(folder, name, keep);
    const res = await desktop!.batch!.write(
      folder,
      unique,
      new Uint8Array(await blob.arrayBuffer()),
      this.run.replace,
      this.run.token
    );
    if (!res.ok) throw new Error(this.why(res, folder, unique));
    return { name: res.name ?? unique, path: res.path, where: 'disk' };
  }

  /** The run is over: the ZIP finished, the tabs opened */
  async finish(): Promise<SavedFile[]> {
    const out: SavedFile[] = [];
    const zip = this.zip;
    this.zip = null;
    if (zip?.files) {
      await zip.finish();
      if (this.zipId) {
        const id = this.zipId;
        this.zipId = null;
        const res = await desktop!.batch!.zipClose(
          id,
          true,
          this.run.replace,
          this.run.token
        );
        if (!res.ok)
          throw new Error(this.why(res, this.zipFolder ?? '', this.zipName));
        out.push({
          name: res.name ?? this.zipName,
          path: res.path,
          where: 'disk',
        });
      } else {
        this.host.saveFile(
          new Blob(this.zipParts, { type: 'application/zip' }),
          this.zipName
        );
        out.push({ name: this.zipName, where: 'download' });
      }
    }
    await this.abort();
    if (this.tabs.length) await this.host.openMany(this.tabs);
    this.tabs = [];
    return out;
  }

  /** A ZIP left unfinished (the run failed) is thrown away */
  async abort(): Promise<void> {
    this.zip = null;
    this.zipParts = [];
    if (this.zipId) {
      const id = this.zipId;
      this.zipId = null;
      await desktop?.batch?.zipClose(id, false, false, null).catch(() => {});
    }
  }
}

const STATUS: Record<
  Row['status'],
  {
    label: string;
    icon: 'check' | 'alert' | 'close' | 'clock' | 'stop' | 'refresh';
  }
> = {
  waiting: { label: 'Waiting', icon: 'clock' },
  running: { label: 'Working', icon: 'refresh' },
  done: { label: 'Done', icon: 'check' },
  failed: { label: 'Failed', icon: 'alert' },
  skipped: { label: 'Skipped', icon: 'close' },
  stopped: { label: 'Not processed', icon: 'stop' },
};

/** Most rows drawn (a run of thousands still shows its count) */
const MAX_ROWS = 400;

/** The run's view: header, bar, Stop, the list; then its summary */
export class RunView {
  readonly el: HTMLElement;
  private title: HTMLElement;
  private status: HTMLElement;
  private bar: HTMLElement;
  private barWrap: HTMLElement;
  private list: HTMLElement;
  private stopBtn: HTMLButtonElement;
  private foot: HTMLElement;
  private notes: HTMLElement;
  /** A step that shows no change for a long while: said, with a Stop for
   *  that step alone */
  private slow: HTMLElement;
  private watch: StallWatch | null = null;
  private drawn = new Map<number, HTMLElement>();

  constructor(
    actionName: string,
    private onStop: () => void,
    private actions: {
      again: () => void;
      done: () => void;
      /** Stops the step going on (its file fails; the run goes on) */
      stopStep: () => void;
    }
  ) {
    this.title = el('h2', { class: 'ba-run-title' }, actionName);
    this.status = el('p', { class: 'ba-run-status', 'aria-live': 'polite' });
    this.bar = el('span', { class: 'ba-bar-fill' });
    this.barWrap = el(
      'div',
      {
        class: 'ba-bar',
        role: 'progressbar',
        'aria-label': 'Progress',
        'aria-valuemin': '0',
        'aria-valuemax': '100',
      },
      this.bar
    );
    this.stopBtn = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn ba-stop',
        onClick: () => this.onStop(),
      },
      icon('stop', 14),
      'Stop'
    );
    this.notes = el('div', { class: 'ba-run-notes' });
    this.slow = el(
      'p',
      { class: 'ba-note ba-slow', role: 'status' },
      icon('clock', 16),
      el('span', {}, STALL_TEXT),
      el(
        'button',
        {
          type: 'button',
          class: 'pill-btn ba-stop',
          onClick: () => {
            this.slow.hidden = true;
            this.actions.stopStep();
          },
        },
        icon('stop', 14),
        'Stop this step'
      )
    );
    this.slow.hidden = true;
    this.list = el('ol', { class: 'ba-run-list', 'aria-label': 'Files' });
    this.foot = el('div', { class: 'ba-run-foot' });
    this.foot.hidden = true;
    this.el = el(
      'div',
      { class: 'ba-view ba-run' },
      el(
        'div',
        { class: 'ba-view-inner' },
        el(
          'div',
          { class: 'ba-run-head' },
          el('div', { class: 'ba-run-heading' }, this.title, this.status),
          this.stopBtn
        ),
        this.barWrap,
        this.slow,
        this.notes,
        this.foot,
        this.list
      )
    );
  }

  /** An instruction step that doesn't wait: shown above the list */
  note(text: string): void {
    this.notes.append(
      el('p', { class: 'ba-note' }, icon('idea', 16), el('span', {}, text))
    );
  }

  update(state: RunState): void {
    const rows = state.rows;
    const n = rows.length;
    const doneCount = rows.filter(
      (r) => r.status !== 'waiting' && r.status !== 'running'
    ).length;
    this.bar.style.width = `${state.percent}%`;
    this.barWrap.setAttribute('aria-valuenow', String(state.percent));
    if (state.running) {
      const current = rows.find((r) => r.status === 'running');
      const at = current ? rows.indexOf(current) + 1 : doneCount;
      this.status.textContent = state.stopped
        ? 'Stopping…'
        : current
          ? `${at} of ${n}: ${current.name}${current.doing ? ` · ${current.doing}` : ''}`
          : 'Starting…';
    }
    this.stopBtn.disabled = !state.running || state.stopped;
    this.stopBtn.hidden = !state.running;
    this.watchStall(state);
    for (const r of rows.slice(0, MAX_ROWS)) this.drawRow(r);
    if (n > MAX_ROWS && !this.list.querySelector('.ba-more'))
      this.list.append(
        el('li', { class: 'ba-more' }, `And ${n - MAX_ROWS} more files`)
      );
    if (!state.running) this.summary(state);
  }

  /** What the run shows, watched for a long while without change (each
   *  update is a change only if what it shows changed) */
  private watchStall(state: RunState): void {
    if (!state.running || state.stopped) {
      this.watch?.end();
      this.watch = null;
      this.slow.hidden = true;
      return;
    }
    this.watch ??= watchStall(
      () => (this.slow.hidden = false),
      () => (this.slow.hidden = true)
    );
    this.watch.see(`${this.status.textContent} ${state.percent}`);
  }

  private drawRow(r: Row): void {
    const st = STATUS[r.status];
    const outputs = r.outputs.map((o) => {
      const label =
        o.where === 'tab'
          ? `${o.name} (opens in a tab)`
          : o.where === 'download'
            ? `${o.name} (downloaded)`
            : o.where === 'zip'
              ? `${o.name} (in the ZIP)`
              : o.name;
      if (o.path && desktop?.batch)
        return el(
          'button',
          {
            type: 'button',
            class: 'ba-out',
            title: `${revealLabel}: ${o.path}`,
            onClick: () => void desktop!.batch!.show(o.path!),
          },
          icon('file', 14),
          label
        );
      return el('span', { class: 'ba-out' }, icon('file', 14), label);
    });
    const li = el(
      'li',
      { class: `ba-row is-${r.status}`, 'data-row': String(r.id) },
      el(
        'span',
        { class: 'ba-row-icon', title: st.label },
        icon(st.icon, 16),
        el('span', { class: 'ba-sr' }, st.label)
      ),
      el(
        'div',
        { class: 'ba-row-main' },
        el('span', { class: 'ba-row-name' }, r.name),
        r.status === 'running' && r.doing
          ? el('span', { class: 'ba-row-doing' }, r.doing)
          : null,
        r.detail ? el('span', { class: 'ba-row-detail' }, r.detail) : null,
        outputs.length ? el('div', { class: 'ba-row-outs' }, ...outputs) : null
      )
    );
    const old = this.drawn.get(r.id);
    if (old) old.replaceWith(li);
    else this.list.append(li);
    this.drawn.set(r.id, li);
  }

  private summary(state: RunState): void {
    const files = state.rows.filter((r) => r.name !== 'ZIP file');
    const count = (s: Row['status']) =>
      files.filter((r) => r.status === s).length;
    const done = count('done');
    const failed = count('failed');
    const skipped = count('skipped');
    const stopped = count('stopped');
    const parts = [
      `${done} done`,
      failed && `${failed} failed`,
      skipped && `${skipped} skipped`,
      stopped && `${stopped} not processed`,
    ].filter(Boolean);
    this.status.textContent = `${state.stopped ? 'Stopped' : 'Finished'}: ${parts.join(', ')}.`;
    const saved = state.rows.flatMap((r) => r.outputs).find((o) => o.path);
    this.foot.replaceChildren(
      ...(failed || skipped
        ? [
            el(
              'p',
              { class: 'ba-run-problems' },
              icon('alert', 16),
              el(
                'span',
                {},
                `${failed + skipped} ${failed + skipped === 1 ? 'file wasn’t' : 'files weren’t'} processed: see why below.`
              )
            ),
          ]
        : []),
      el(
        'div',
        { class: 'ba-run-buttons' },
        saved?.path && desktop?.batch
          ? el(
              'button',
              {
                type: 'button',
                class: 'pill-btn',
                onClick: () => void desktop!.batch!.show(saved.path!),
              },
              revealLabel
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            class: 'pill-btn',
            onClick: () => this.actions.again(),
          },
          'Run again'
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'accent-btn',
            onClick: () => this.actions.done(),
          },
          'Done'
        )
      )
    );
    this.foot.hidden = false;
    this.foot.querySelector<HTMLButtonElement>('.accent-btn')?.focus();
  }
}
