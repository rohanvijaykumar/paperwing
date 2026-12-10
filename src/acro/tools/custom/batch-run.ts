/**
 * A batch action running (batch-actions.ts): where its files go (the
 * Saver), and the run's view in the document area, a line per file with
 * what's happening, then what each made or why it failed, as Acrobat's
 * list of files with their check marks, then its summary.
 */
import JSZip from 'jszip';
import type { CustomToolHost } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { desktop, revealLabel } from '../../desktop';
import type { Output } from '../../batch/model';
import {
  RunNames,
  folderOf,
  outputName,
  splitName,
} from '../../batch/naming';
import type {
  MadeFrom,
  Row,
  RunState,
  SavedFile,
} from '../../batch/runner';

const isPdf = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** How the files are delivered */
export type Delivery =
  /** Saved into folders (desktop) */
  | { kind: 'disk'; folder: string | null; fallback: string | null }
  /** Downloaded (a browser) */
  | { kind: 'download' }
  /** Opened in tabs at the end (Don't save) */
  | { kind: 'tabs' };

/**
 * Saves what a run makes: named as the action says (prefix, suffix, the
 * made file's type), into the folder it says, never two files of one run
 * under one name; in one ZIP when it says so.
 */
export class Saver {
  private names = new RunNames();
  private tabs: File[] = [];
  private zipped: { name: string; file: File }[] = [];
  /** The first folder saved into (where the ZIP goes) */
  private firstFolder: string | null = null;

  constructor(
    private host: CustomToolHost,
    private output: Output,
    private delivery: Delivery,
    private actionName: string
  ) {}

  /** The folder a file from `from` is saved in (disk) */
  private folderFor(from: MadeFrom): string {
    const d = this.delivery;
    if (d.kind !== 'disk') return '';
    const folder =
      this.output.saveTo === 'same'
        ? from.path
          ? folderOf(from.path)
          : d.fallback
        : d.folder;
    if (!folder)
      throw new Error('There’s no folder to save it in. Choose one and run it again.');
    return folder;
  }

  async save(file: File, from: MadeFrom): Promise<SavedFile> {
    const name = outputName(from.original, file.name, this.output, from.several);
    if (this.output.zip) {
      const unique = this.names.claim('zip', name);
      this.zipped.push({ name: unique, file });
      if (this.delivery.kind === 'disk' && !this.firstFolder)
        this.firstFolder = this.folderFor(from);
      return { name: unique, where: 'zip' };
    }
    const d = this.delivery;
    if (d.kind === 'tabs' && isPdf(file)) {
      const unique = this.names.claim('tabs', name);
      this.tabs.push(new File([file], unique, { type: 'application/pdf' }));
      return { name: unique, where: 'tab' };
    }
    if (d.kind === 'disk') return this.write(this.folderFor(from), name, file);
    // (a browser, or a file that isn't a PDF when they open in tabs)
    const unique = this.names.claim('download', name);
    this.host.saveFile(file, unique);
    return { name: unique, where: 'download' };
  }

  private async write(folder: string, name: string, blob: Blob): Promise<SavedFile> {
    const unique = this.names.claim(folder, name);
    const res = await desktop!.batch!.write(
      folder,
      unique,
      new Uint8Array(await blob.arrayBuffer()),
      this.output.overwrite
    );
    if (!res.ok)
      throw new Error(
        res.error === 'not-allowed'
          ? `Paperwing may not save in ${folder}. Choose the folder again (Save to) and run it again.`
          : res.error === 'missing'
            ? `The folder ${folder} isn't there any more.`
            : `Couldn't save ${unique}${res.message ? `: ${res.message}` : ''}.`
      );
    this.firstFolder ??= folder;
    return { name: res.name ?? unique, path: res.path, where: 'disk' };
  }

  /** The run is over: the ZIP written, the tabs opened */
  async finish(): Promise<SavedFile[]> {
    const out: SavedFile[] = [];
    if (this.zipped.length) {
      const zip = new JSZip();
      for (const z of this.zipped) zip.file(z.name, z.file);
      const blob = await zip.generateAsync({ type: 'blob' });
      const name = `${splitName(this.actionName.replace(/[\\/:*?"<>|]/g, '_')).base || 'Files'}.zip`;
      if (this.delivery.kind === 'disk' && this.firstFolder)
        out.push(await this.write(this.firstFolder, name, blob));
      else {
        this.host.saveFile(blob, name);
        out.push({ name, where: 'download' });
      }
    }
    if (this.tabs.length) await this.host.openMany(this.tabs);
    this.tabs = [];
    this.zipped = [];
    return out;
  }
}

const STATUS: Record<Row['status'], { label: string; icon: 'check' | 'alert' | 'close' | 'clock' | 'stop' | 'refresh' }> = {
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
  private drawn = new Map<number, HTMLElement>();

  constructor(
    actionName: string,
    private onStop: () => void,
    private actions: {
      again: () => void;
      done: () => void;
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
      { type: 'button', class: 'pill-btn ba-stop', onClick: () => this.onStop() },
      icon('stop', 14),
      'Stop'
    );
    this.notes = el('div', { class: 'ba-run-notes' });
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
    const doneCount = rows.filter((r) => r.status !== 'waiting' && r.status !== 'running').length;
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
    for (const r of rows.slice(0, MAX_ROWS)) this.drawRow(r);
    if (n > MAX_ROWS && !this.list.querySelector('.ba-more'))
      this.list.append(
        el('li', { class: 'ba-more' }, `And ${n - MAX_ROWS} more files`)
      );
    if (!state.running) this.summary(state);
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
    const count = (s: Row['status']) => files.filter((r) => r.status === s).length;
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
          { type: 'button', class: 'pill-btn', onClick: () => this.actions.again() },
          'Run again'
        ),
        el(
          'button',
          { type: 'button', class: 'accent-btn', onClick: () => this.actions.done() },
          'Done'
        )
      )
    );
    this.foot.hidden = false;
    this.foot.querySelector<HTMLButtonElement>('.accent-btn')?.focus();
  }
}
