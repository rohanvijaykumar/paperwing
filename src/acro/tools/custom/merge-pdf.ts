/**
 * Combine files (BentoPDF `merge-pdf`: pages/merge-pdf.html,
 * logic/merge-pdf-page.ts, workers/merge.worker.js), drawn by Paperwing.
 * It takes the place of the spec (specs/merge-pdf.ts), whose options it
 * keeps: the Mode and the two More options are drawn by panel.ts from the
 * spec's own fields.
 *
 * What BentoPDF's tool does, all of it:
 * - Files: the list of PDFs, in order (drag, or Move up / down), each with
 *   its own Pages box (blank: every page). The open document is an
 *   ordinary row that can go anywhere (PLACEMENT Decided 2 and 11); in an
 *   empty workspace the list starts empty.
 * - Mode: Files (each file's pages, in the list's order) or Pages (every
 *   page of every file in a grid over the document area, put in any order:
 *   merge-pdf-grid.ts). Page mode ignores the Pages boxes, as BentoPDF's.
 * - Keep each file's page labels, Remove duplicate fonts.
 * - Combine: BentoPDF's own worker merges with CoherentPDF (mergeSame),
 *   sent the same jobs its page builds (merge-pdf-jobs.ts). The result,
 *   merged.pdf, opens in a new tab.
 *
 * Bugs fixed (PLACEMENT.md): Page mode no longer leaves out pages that
 * were never scrolled into view; a wrong page range is said, not quietly
 * read as every page; ranges typed stay when files are added or removed;
 * the worker's own reason is shown when combining fails; locked files ask
 * for their password in Paperwing (merge-pdf-unlock.ts).
 */
import './merge-pdf.css';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { MergeMessage, MergeResponse } from '@/types';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import { loadPdfjs } from '../../thumbnails';
import BASE from '../specs/merge-pdf';
import {
  checkRange,
  fileModeJobs,
  moveItem,
  pageModeJobs,
  syncOrder,
  workerReason,
  type FileRow,
  type GridPage,
} from './merge-pdf-jobs';
import { MergeGrid } from './merge-pdf-grid';
import { askToUnlock, probePdf } from './merge-pdf-unlock';

const ID = 'merge-pdf';
/** BentoPDF's name for the result */
const RESULT_NAME = 'merged.pdf';
/** The open document's row */
const DOC_ROW = 0;

/** The spec's options without its file list (drawn here, with a Pages box
 *  per file) */
const SPEC = defineTool({
  ...BASE,
  groups: BASE.groups
    .map((g) => ({ ...g, fields: g.fields.filter((f) => f.kind !== 'files') }))
    .filter((g) => g.fields.length),
});

type RowState = 'loading' | 'ok' | 'locked' | 'broken';

interface Row {
  id: number;
  /** null: the open document */
  file: File | null;
  state: RowState;
  /** Why it can't be read */
  reason?: string;
  pages: number | null;
  range: string;
  /** Its bytes (unlocked, when it had a password); the open document's are
   *  read when needed */
  bytes?: ArrayBuffer;
  /** Its pdf.js document, for the grid's thumbnails */
  pdf?: Promise<PDFDocumentProxy | null>;
}

const isPdf = (f: File) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

const sizeText = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

const pagesText = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;

let uid = 0;

class MergeSession {
  readonly leftEl = el('div', { class: 'mgf-left' });
  private panel: ToolPanel;
  private readonly filesGroup: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly hint: HTMLElement;
  private readonly input: HTMLInputElement;
  private rows: Row[] = [];
  private nextId = 1;
  private mode: 'file' | 'page' = 'file';
  private order: GridPage[] = [];
  private grid: MergeGrid | null = null;
  private area: HTMLElement | null = null;
  private worker: Worker | null = null;
  private running = false;
  private disposed = false;
  private offs: (() => void)[] = [];
  private endRowDrag: (() => void) | null = null;
  private readonly n = ++uid;

  constructor(private readonly host: CustomToolHost) {
    // Files: drawn here, first in the panel
    this.list = el('ul', {
      class: 'tp-files mgf-list',
      'aria-label': 'Files',
    });
    this.input = el('input', {
      type: 'file',
      accept: 'application/pdf,.pdf',
      multiple: true,
      hidden: true,
    });
    this.input.addEventListener('change', () => {
      const picked = [...(this.input.files ?? [])];
      this.input.value = '';
      this.add(picked);
    });
    const addBtn = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      'Add files'
    );
    addBtn.addEventListener('click', () => this.input.click());
    this.clearBtn = el(
      'button',
      { type: 'button', class: 'tp-reset mgf-clear' },
      'Clear all'
    );
    this.clearBtn.addEventListener('click', () => this.clearAll());
    this.hint = el('small', { class: 'tp-hint' });
    const box = el(
      'div',
      { class: 'tp-files-box mgf-box' },
      this.list,
      el('div', { class: 'mgf-actions' }, addBtn, this.clearBtn),
      this.input
    );
    // PDFs dropped on the list are added
    box.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.add('is-over');
    });
    box.addEventListener('dragleave', () => box.classList.remove('is-over'));
    box.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.remove('is-over');
      this.add([...e.dataTransfer.files]);
    });
    this.filesGroup = el(
      'section',
      { class: 'tp-group mgf' },
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label', id: `mgf-label-${this.n}` }, 'Files'),
        box,
        this.hint
      )
    );
    this.list.setAttribute('aria-labelledby', `mgf-label-${this.n}`);

    // The spec's options (Mode, More options) and Combine
    this.panel = toolPanel(
      SPEC,
      {
        popover: (anchor, content) => void host.popover(anchor, content),
        docName: () => host.docName(),
        onChange: (v) => this.optionsChanged(v),
      },
      () => void this.combine()
    );
    this.leftEl.append(this.panel.el);
    this.inject();
    // Reset to defaults draws the panel again
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset:not(.mgf-clear)')) return;
      queueMicrotask(() => {
        this.inject();
        this.syncRun();
      });
    });

    // The open document is the first row (it can be moved)
    if (!host.isBlank())
      this.rows.push({
        id: DOC_ROW,
        file: null,
        state: 'ok',
        pages: host.pageCount(),
        range: '',
      });
    this.offs.push(host.onDocChanged(() => this.docChanged()));
    this.add(host.initialFiles());
    this.changed();
  }

  /** The Files group sits first in the panel (drawn again by Reset) */
  private inject() {
    const body = this.panel.el.querySelector('.tp-body');
    if (body && this.filesGroup.parentElement !== body)
      body.prepend(this.filesGroup);
  }

  private optionsChanged(v: Values) {
    const mode = v.mode === 'page' ? 'page' : 'file';
    if (mode !== this.mode) {
      this.mode = mode;
      this.showMode();
      this.drawRows();
    }
    // (after the panel has set its button: it doesn't know the files)
    queueMicrotask(() => this.syncRun());
  }

  /* Files ------------------------------------------------------------- */

  private name(row: Row): string {
    return row.file ? row.file.name : this.host.docName() || 'This document';
  }

  private add(files: File[]) {
    const pdfs = files.filter(isPdf);
    if (files.length && !pdfs.length) {
      this.host.toast('Only PDFs can be combined');
      return;
    }
    for (const file of pdfs) {
      const row: Row = {
        id: this.nextId++,
        file,
        state: 'loading',
        pages: null,
        range: '',
      };
      this.rows.push(row);
      void this.load(row);
    }
    if (pdfs.length) this.changed();
  }

  /** Reads a file: its page count, or that it's locked or broken */
  private async load(row: Row) {
    try {
      const bytes = await row.file!.arrayBuffer();
      const probe = await probePdf(bytes);
      if (this.disposed || !this.rows.includes(row)) return;
      row.bytes = bytes;
      if (probe.kind === 'ok') {
        row.state = 'ok';
        row.pages = probe.pages;
      } else if (probe.kind === 'locked') row.state = 'locked';
      else {
        row.state = 'broken';
        row.reason = probe.reason;
      }
    } catch (err) {
      if (this.disposed) return;
      row.state = 'broken';
      row.reason = (err as Error)?.message ?? String(err);
    }
    this.changed();
  }

  private async unlock(row: Row, anchor: HTMLElement) {
    if (!row.bytes) return;
    const out = await askToUnlock(this.host, anchor, this.name(row), row.bytes);
    if (!out || this.disposed || !this.rows.includes(row)) return;
    row.bytes = out.bytes;
    row.pages = out.pages;
    row.state = 'ok';
    this.changed();
    this.focusRow(row.id, '.mgf-range, .tp-file-btn');
  }

  private remove(row: Row) {
    const at = this.rows.indexOf(row);
    this.rows = this.rows.filter((r) => r !== row);
    void row.pdf?.then((d) => d?.destroy()).catch(() => {});
    this.changed();
    const next = this.rows[Math.min(at, this.rows.length - 1)];
    if (next) this.focusRow(next.id, '.tp-file-btn:not(:disabled)');
  }

  private clearAll() {
    for (const r of this.rows)
      if (r.file) void r.pdf?.then((d) => d?.destroy()).catch(() => {});
    this.rows = this.rows.filter((r) => !r.file);
    this.changed();
  }

  private move(row: Row, to: number) {
    const from = this.rows.indexOf(row);
    if (from < 0 || to < 0 || to >= this.rows.length) return;
    this.rows = moveItem(this.rows, from, to);
    this.changed();
  }

  /** The open document changed (a tool applied, Undo): its pages again */
  private docChanged() {
    const row = this.rows.find((r) => r.id === DOC_ROW);
    if (!row) return;
    row.pages = this.host.pageCount();
    void row.pdf?.then((d) => d?.destroy()).catch(() => {});
    row.pdf = undefined;
    this.grid?.invalidate(DOC_ROW);
    this.changed();
  }

  /** The files changed: the list, the grid and the button follow */
  private changed() {
    if (this.disposed) return;
    this.order = syncOrder(this.order, this.fileRows(true));
    this.drawRows();
    this.grid?.setOrder(this.order);
    this.syncRun();
  }

  /** The rows as the jobs see them (only those that can be read) */
  private fileRows(readableOnly = false): FileRow[] {
    return this.rows
      .filter((r) => !readableOnly || r.state === 'ok')
      .map((r) => ({
        id: r.id,
        name: this.name(r),
        pages: r.state === 'ok' ? r.pages : null,
        range: r.range,
      }));
  }

  private focusRow(id: number, selector: string) {
    const li = this.list.querySelector<HTMLElement>(`[data-row="${id}"]`);
    (li?.querySelector<HTMLElement>(selector) ?? li)?.focus();
  }

  private drawRows() {
    const page = this.mode === 'page';
    const total = this.rows.length;
    // (a box being typed in, or a button, keeps its focus)
    const active = document.activeElement as HTMLElement | null;
    const activeRow = this.list.contains(active)
      ? active?.closest<HTMLElement>('.mgf-row')?.dataset.row
      : undefined;
    const activeClass = [...(active?.classList ?? [])].find((c) =>
      /^mgf-(range|up|down|unlock)$/.test(c)
    );
    const caret =
      active instanceof HTMLInputElement
        ? [active.selectionStart, active.selectionEnd]
        : null;
    this.list.classList.toggle('is-page-mode', page);
    this.list.replaceChildren(
      ...this.rows.map((row, i) => this.rowEl(row, i, total, page))
    );
    if (activeRow !== undefined && activeClass) {
      const again = this.list.querySelector<HTMLElement>(
        `[data-row="${activeRow}"] .${activeClass}`
      );
      if (again && !(again as HTMLButtonElement).disabled) {
        again.focus();
        if (caret && again instanceof HTMLInputElement)
          again.setSelectionRange(caret[0], caret[1]);
      }
    }
    this.clearBtn.hidden = this.rows.filter((r) => r.file).length < 2;
    this.hint.textContent = page
      ? 'Put the pages in order in the grid. Every page of every file is combined.'
      : total > 1
        ? 'Drag to change the order. Leave Pages blank to use every page.'
        : this.host.isBlank()
          ? 'Add the PDFs to combine, at least 2.'
          : 'Add the PDFs to combine with this document.';
  }

  private btn(
    label: string,
    name: IconName,
    fn: () => void,
    disabled = false,
    extra = ''
  ) {
    const b = el(
      'button',
      {
        type: 'button',
        class: `tp-file-btn ${extra}`.trim(),
        title: label,
        'aria-label': label,
        disabled,
      },
      icon(name, 14)
    );
    b.addEventListener('click', fn);
    return b;
  }

  private rowEl(row: Row, i: number, total: number, page: boolean) {
    const name = this.name(row);
    const isDoc = !row.file;
    const meta: (string | Node)[] = [];
    const size = isDoc ? 'Open document' : sizeText(row.file!.size);
    let rangeBox: HTMLElement | null = null;
    if (row.state === 'loading') meta.push(`${size} · Loading…`);
    else if (row.state === 'broken')
      meta.push(
        el('span', { class: 'mgf-bad' }, `Can't be read: ${row.reason ?? ''}`)
      );
    else if (row.state === 'locked') {
      const unlock = el(
        'button',
        { type: 'button', class: 'mgf-unlock' },
        icon('lock', 12),
        'Unlock…'
      );
      unlock.setAttribute('aria-label', `Unlock ${name}`);
      unlock.addEventListener('click', () => void this.unlock(row, unlock));
      meta.push(
        el('span', { class: 'mgf-bad' }, `${size} · Needs a password`),
        unlock
      );
    } else {
      meta.push(`${size} · ${pagesText(row.pages ?? 0)}`);
      if (!page) rangeBox = this.rangeEl(row, name);
    }
    const handle = el(
      'span',
      { class: 'mgf-handle', 'aria-hidden': 'true', title: 'Drag to move' },
      icon('reorder', 14)
    );
    handle.addEventListener('pointerdown', (e) => this.dragRow(e, row));
    const li = el(
      'li',
      { class: `tp-file mgf-row${isDoc ? ' is-doc' : ''}` },
      page ? null : handle,
      el('span', { class: 'tp-file-name mgf-name', title: name }, name),
      el('small', { class: 'tp-file-meta mgf-meta' }, ...meta),
      !page &&
        this.btn(
          `Move ${name} up`,
          'chevronUp',
          () => {
            this.move(row, i - 1);
            this.focusRow(row.id, '.mgf-up:not(:disabled), .mgf-down');
          },
          i === 0,
          'mgf-up'
        ),
      !page &&
        this.btn(
          `Move ${name} down`,
          'chevronDown',
          () => {
            this.move(row, i + 1);
            this.focusRow(row.id, '.mgf-down:not(:disabled), .mgf-up');
          },
          i === total - 1,
          'mgf-down'
        ),
      !isDoc && this.btn(`Remove ${name}`, 'close', () => this.remove(row)),
      rangeBox
    );
    li.dataset.row = String(row.id);
    return li;
  }

  /** A row's Pages box (BentoPDF's #range-<index>_<name>) */
  private rangeEl(row: Row, name: string): HTMLElement {
    const id = `mgf-range-${this.n}-${row.id}`;
    const errId = `${id}-error`;
    const input = el('input', {
      id,
      type: 'text',
      class: 'pref-select tp-control tp-text mgf-range',
      placeholder: 'All pages',
      spellcheck: 'false',
      autocomplete: 'off',
      'aria-describedby': errId,
    });
    input.value = row.range;
    const error = el('small', { class: 'mgf-error', id: errId });
    const check = () => {
      const r = checkRange(row.range, row.pages ?? 0);
      error.textContent = r.ok ? '' : (r.error ?? '');
      error.hidden = r.ok;
      input.setAttribute('aria-invalid', String(!r.ok));
    };
    input.addEventListener('input', () => {
      row.range = input.value;
      check();
      this.syncRun();
    });
    check();
    return el(
      'div',
      { class: 'mgf-pages' },
      el(
        'label',
        { class: 'mgf-pages-label', for: id },
        'Pages to use',
        el('span', { class: 'mgf-of' }, ` (${row.pages ?? 0} in the file)`)
      ),
      input,
      error
    );
  }

  /** Dragging a row by its handle: it moves as the pointer passes rows */
  private dragRow(start: PointerEvent, row: Row) {
    if (start.button !== 0 || this.running) return;
    start.preventDefault();
    this.endRowDrag?.();
    const li = (start.target as Element).closest<HTMLElement>('.mgf-row');
    if (!li) return;
    li.classList.add('is-dragged');
    const move = (e: PointerEvent) => {
      e.preventDefault();
      const others = [
        ...this.list.querySelectorAll<HTMLElement>('.mgf-row'),
      ].filter((x) => x !== li);
      const before = others.find((o) => {
        const r = o.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      });
      if (before) {
        if (li.nextElementSibling !== before)
          this.list.insertBefore(li, before);
      } else if (this.list.lastElementChild !== li) this.list.append(li);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      li.classList.remove('is-dragged');
      this.endRowDrag = null;
      if (this.disposed) return;
      const ids = [...this.list.querySelectorAll<HTMLElement>('.mgf-row')].map(
        (x) => Number(x.dataset.row)
      );
      const next = ids
        .map((id) => this.rows.find((r) => r.id === id))
        .filter((r): r is Row => !!r);
      if (next.length === this.rows.length) this.rows = next;
      this.changed();
      this.focusRow(row.id, '.tp-file-btn:not(:disabled)');
    };
    this.endRowDrag = finish;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
  }

  /* Page mode ---------------------------------------------------------- */

  private showMode() {
    if (this.mode === 'page') {
      if (!this.grid) {
        this.grid = new MergeGrid({
          source: {
            doc: (id) => this.pdfOf(id),
            name: (id) => {
              const r = this.rows.find((x) => x.id === id);
              return r ? this.name(r) : '';
            },
            fileCount: () => new Set(this.order.map((p) => p.file)).size || 0,
          },
          onOrder: (order) => (this.order = order),
        });
      }
      this.area = this.host.documentArea();
      this.area.classList.add('mg-area');
      this.area.append(this.grid.root);
      this.order = syncOrder(this.order, this.fileRows(true));
      this.grid.setOrder(this.order);
    } else {
      this.grid?.dispose();
      this.grid = null;
      // (the document shows again)
      this.area?.remove();
      this.area = null;
    }
  }

  /** A row's pdf.js document, for its thumbnails */
  private pdfOf(id: number): Promise<PDFDocumentProxy | null> {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return Promise.resolve(null);
    row.pdf ??= (async () => {
      const bytes = row.file ? row.bytes : await this.host.exportDoc();
      if (!bytes) return null;
      const { lib, worker } = await loadPdfjs();
      return lib.getDocument({
        data: new Uint8Array(bytes.slice(0)),
        worker,
        wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
        isEvalSupported: false,
      }).promise;
    })().catch((err): null => {
      console.warn('Combine files: preview failed', err);
      return null;
    });
    return row.pdf;
  }

  /* Combine ------------------------------------------------------------ */

  /** Why Combine can't run now (null: it can) */
  private blocker(): string | null {
    if (this.rows.length < 2) return 'Add at least 2 files first';
    const loading = this.rows.find((r) => r.state === 'loading');
    if (loading) return 'Wait for the files to load';
    const locked = this.rows.find((r) => r.state === 'locked');
    if (locked) return `Unlock ${this.name(locked)} first`;
    const broken = this.rows.find((r) => r.state === 'broken');
    if (broken) return `Remove ${this.name(broken)}: it can't be read`;
    if (this.mode === 'file') {
      const bad = this.rows.find((r) => !checkRange(r.range, r.pages ?? 0).ok);
      if (bad) return `Fix the pages for ${this.name(bad)} first`;
    } else if (!this.order.length) return 'No pages to combine';
    return null;
  }

  private syncRun() {
    const run = this.panel.el.querySelector<HTMLButtonElement>('.tp-run');
    if (!run || run.classList.contains('is-busy')) return;
    const why = this.blocker();
    run.disabled = !!why;
    run.title = why ?? '';
  }

  private async cpdfScript(): Promise<string> {
    const { WasmProvider } = await import('../../../js/utils/wasm-provider');
    const url = WasmProvider.isConfigured('cpdf')
      ? WasmProvider.getUrl('cpdf')
      : undefined;
    if (!url) throw new Error("CoherentPDF isn't set up (see Engine settings)");
    return (url.endsWith('/') ? url : `${url}/`) + 'coherentpdf.browser.min.js';
  }

  private runWorker(message: MergeMessage): Promise<ArrayBuffer> {
    this.worker ??= new Worker(
      import.meta.env.BASE_URL + 'workers/merge.worker.js'
    );
    const worker = this.worker;
    return new Promise((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<MergeResponse>) => {
        if (e.data.status === 'success') resolve(e.data.pdfBytes);
        else reject(new Error(workerReason(e.data.message)));
      };
      worker.onerror = (e) => {
        e.preventDefault?.();
        // (a worker that failed is started afresh next time)
        worker.terminate();
        if (this.worker === worker) this.worker = null;
        reject(new Error(e.message || 'the merge worker stopped'));
      };
      worker.postMessage(
        message,
        message.files.map((f) => f.data)
      );
    });
  }

  private async combine() {
    if (this.running || this.disposed) return;
    const why = this.blocker();
    if (why) {
      this.host.toast(why);
      return;
    }
    this.running = true;
    this.panel.busy('Loading files…');
    try {
      const cpdfUrl = await this.cpdfScript();
      const rows = this.fileRows();
      const { jobs, keys } =
        this.mode === 'file'
          ? fileModeJobs(rows)
          : pageModeJobs(rows, this.order);
      if (!jobs.length) throw new Error('no files or pages to combine');
      const files: MergeMessage['files'] = [];
      for (const [id, key] of keys) {
        if (keys.size > 1)
          this.panel.busy(
            `Reading file ${files.length + 1} of ${keys.size}…`,
            (files.length / keys.size) * 100
          );
        const row = this.rows.find((r) => r.id === id)!;
        // The open document as it is now (unsaved changes included)
        const bytes = row.file ? row.bytes : await this.host.exportCopy();
        if (this.disposed) return;
        // (couldn't be read: the shell said so)
        if (!bytes) return;
        files.push({ name: key, data: bytes.slice(0) });
      }
      this.panel.busy('Combining…');
      const v = this.panel.values();
      const out = await this.runWorker({
        command: 'merge',
        files,
        jobs,
        cpdfUrl,
        retainPageLabels: v.retainLabels === true,
        removeDuplicateFonts: v.removeDuplicateFonts === true,
      });
      if (this.disposed) return;
      await this.host.openNew(
        new File([out], RESULT_NAME, { type: 'application/pdf' })
      );
    } catch (err) {
      if (this.disposed) return;
      console.error('Combine files:', err);
      this.host.error(
        `Couldn't combine the files: ${(err as Error)?.message ?? String(err)}`
      );
    } finally {
      this.running = false;
      if (!this.disposed) {
        this.panel.idle();
        this.syncRun();
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.endRowDrag?.();
    for (const off of this.offs) off();
    this.worker?.terminate();
    this.worker = null;
    this.grid?.dispose();
    this.grid = null;
    this.area?.remove();
    for (const r of this.rows)
      void r.pdf?.then((d) => d?.destroy()).catch(() => {});
    this.rows = [];
  }
}

const tool: CustomTool = {
  id: ID,
  // (it can start in an empty workspace, its list empty)
  startsEmpty: true,
  mount(host): MountedTool {
    const s = new MergeSession(host);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
