/**
 * Organize pages (BentoPDF's PDF Multi Tool: pages/pdf-multi-tool.html,
 * logic/pdf-multi-tool.ts, and the bentopdf-viewer package's organize
 * mode) on Paperwing's page grid. Where things go:
 * review/tool-audit/PLACEMENT.md, "Organize pages (`pdf-multi-tool`)".
 *
 * - The pages: the page grid over the document area (organize-pdf-grid.ts)
 *   with organize's page actions, linked to Page thumbnails' selection.
 * - Left panel: the mixed-size notice, then the tasks BentoPDF opens as
 *   dialogs (Extract pages, Split, Page size, Page labels, Alternate
 *   merge), Duplicate & organize's typed Page order, and Reverse page
 *   order. Each task's options open in the panel; the back arrow returns
 *   to the list.
 * Duplicate & organize (organize-pdf.ts) is this, opened at Page order.
 * Changes apply to the open document (one Ctrl+Z step each); Extract and
 * Split make new tabs or files.
 */
import './organize-pdf.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import {
  formatPageRange,
  selectionOf,
  type PageSelection,
} from '../page-select';
import { PageGrid } from './organize-pdf-grid';
import {
  PAPER_SIZES,
  bookmarkEntries,
  formatLabel,
  filesToPdf,
  interleave,
  isImageFile,
  isPdfFile,
  load,
  paperOf,
  readOrder,
  reorderPages,
  reversePages,
  safeName,
  setPageLabels,
  setPageSize,
  sizeLabel,
  splitCount,
  splitError,
  splitPdf,
  zipFiles,
  LABEL_STYLES,
  type LabelStyle,
  type SplitConfig,
  type SplitMode,
} from './organize-pdf-ops';
import { extractPages } from '../../pages';
import {
  GridView,
  PagesField,
  RunButton,
  checkbox,
  errorLine,
  field,
  numberInput,
  hint,
  pagesText,
  panelFrame,
  segmented,
  select,
  textInput,
} from './organize-pdf-ui';

/** A task's options in the left panel */
interface Task {
  body: HTMLElement[];
  run: RunButton;
  dispose(): void;
  /** The document changed (pages, sizes) */
  refresh?(): void;
}

export type TaskId =
  | 'extract'
  | 'split'
  | 'size'
  | 'labels'
  | 'merge'
  | 'order';

const TASKS: {
  id: TaskId | 'reverse';
  label: string;
  icon: IconName;
  hint: string;
}[] = [
  {
    id: 'extract',
    label: 'Extract pages',
    icon: 'fileOut',
    hint: 'As a PDF or as images',
  },
  { id: 'split', label: 'Split', icon: 'layers', hint: 'Into several PDFs' },
  {
    id: 'size',
    label: 'Page size',
    icon: 'expand',
    hint: 'Resize pages to a paper size',
  },
  {
    id: 'labels',
    label: 'Page labels',
    icon: 'bookmark',
    hint: 'The page numbers readers see',
  },
  {
    id: 'merge',
    label: 'Alternate merge',
    icon: 'reorder',
    hint: "Another PDF's pages between these",
  },
  {
    id: 'order',
    label: 'Page order',
    icon: 'listOrdered',
    hint: 'Type the new order, e.g. 3, 1, 2',
  },
  {
    id: 'reverse',
    label: 'Reverse page order',
    icon: 'refresh',
    hint: 'Last page first',
  },
];

const UNITS = [
  { value: 'mm', label: 'mm', pt: 72 / 25.4 },
  { value: 'in', label: 'in', pt: 72 },
  { value: 'cm', label: 'cm', pt: 72 / 2.54 },
  { value: 'pt', label: 'pt', pt: 1 },
  { value: 'pc', label: 'picas', pt: 12 },
] as const;
type Unit = (typeof UNITS)[number]['value'];

const SPLIT_KEY = 'paperwing:tool-options:pdf-multi-tool:split';
const SIZE_KEY = 'paperwing:tool-options:pdf-multi-tool:size';

function remembered<T extends object>(key: string, base: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    for (const k of Object.keys(base) as (keyof T)[])
      if (typeof saved[k] === typeof base[k]) base[k] = saved[k];
  } catch {
    /* the defaults */
  }
  return base;
}

const MAC = /Mac/.test(navigator.platform);

export interface SessionOptions {
  /** The task open at first (Duplicate & organize: Page order) */
  start?: TaskId;
}

export class MultiToolSession implements MountedTool {
  readonly el: HTMLElement;
  private grid: PageGrid;
  private view: GridView;
  private sel: PageSelection;
  private body: HTMLElement;
  private foot: HTMLElement;
  private notice: HTMLElement;
  private task: Task | null = null;
  private taskId: TaskId | null = null;
  private offs: (() => void)[] = [];

  constructor(
    private host: CustomToolHost,
    private options: SessionOptions = {}
  ) {
    this.sel = selectionOf(host);
    this.notice = el('div', { class: 'og-notice', role: 'status' });
    this.notice.hidden = true;
    const frame = panelFrame([], []);
    this.body = frame.body;
    this.foot = frame.foot;
    this.el = frame.root;
    if (host.isBlank()) this.empty();
    else this.begin();
  }

  /** The grid and the tasks, once there's a document */
  private begin() {
    this.grid = new PageGrid(this.host, {
      selection: this.sel,
      openPage: (p) => this.view.openPage(p),
      extractImages: (pages) => this.open('extract', { images: true, pages }),
      onState: () => this.state(),
    });
    this.view = new GridView(this.host, this.grid);
    this.offs.push(
      this.host.onDocChanged(() => {
        this.changes++;
        this.task?.refresh?.();
      })
    );
    this.list();
    // (opened at a task: the focus stays where it was)
    if (this.options.start) this.open(this.options.start, { focus: false });
  }

  /* Started in an empty workspace: BentoPDF's upload area ---------------- */

  private empty() {
    const input = el('input', {
      type: 'file',
      accept: 'application/pdf,.pdf,image/*,.heic,.heif',
      multiple: true,
      hidden: true,
    });
    const pick = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      'Choose files'
    );
    const box = el(
      'div',
      { class: 'tp-files-box og-empty' },
      el(
        'p',
        { class: 'tp-hint' },
        'PDFs or images. Several files are combined into one document, in the order chosen. Or drop them here.'
      ),
      pick,
      input
    );
    pick.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      input.value = '';
      void this.start(files);
    });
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
      void this.start([...e.dataTransfer.files]);
    });
    this.body.replaceChildren(field('Files to organize', box));
    this.foot.hidden = true;
    const first = this.host.initialFiles();
    if (first.length) void this.start(first);
  }

  /** Opens the chosen files here as one document, then organizes it */
  private async start(files: File[]) {
    if (!files.length || this.starting) return;
    const usable = files.filter((f) => isPdfFile(f) || isImageFile(f));
    const skipped = files.filter((f) => !usable.includes(f));
    if (skipped.length)
      this.host.toast(
        `Only PDFs and images can be added. Skipped: ${skipped.map((f) => f.name).join(', ')}.`
      );
    if (!usable.length) return;
    this.starting = true;
    try {
      let file: File;
      // (one PDF opens as it is: the shell asks for its password)
      if (usable.length === 1 && isPdfFile(usable[0])) file = usable[0];
      else {
        const made = await filesToPdf(usable);
        if (made.failed.length)
          this.host.toast(`Couldn't add ${made.failed.join(', ')}.`);
        if (!made.bytes) return;
        const name =
          usable.length === 1
            ? usable[0].name.replace(/.[^.]+$/, '.pdf')
            : 'all-pages.pdf';
        file = new File([made.bytes], name, { type: 'application/pdf' });
      }
      if (this.disposed) return;
      const ok = await this.host.openHere(file);
      if (ok && !this.disposed && !this.grid) this.begin();
    } catch (err) {
      console.error(err);
      this.host.toast(`Couldn't add ${files.map((f) => f.name).join(', ')}.`);
    } finally {
      this.starting = false;
    }
  }

  /** How often the document's pages have changed */
  private changes = 0;
  private starting = false;
  private disposed = false;

  /* The task list ----------------------------------------------------- */

  private list() {
    this.closeTask();
    const buttons = TASKS.map((t) => {
      const b = el(
        'button',
        { type: 'button', class: 'og-task' },
        el('span', { class: 'og-task-icon' }, icon(t.icon, 18)),
        el(
          'span',
          { class: 'og-task-text' },
          el('span', { class: 'og-task-name' }, t.label),
          el('span', { class: 'og-task-hint' }, t.hint)
        ),
        t.id === 'reverse'
          ? null
          : el('span', { class: 'og-task-go' }, icon('chevronRight', 16))
      );
      b.dataset.task = t.id;
      b.addEventListener('click', () =>
        t.id === 'reverse' ? void this.reverse() : this.open(t.id)
      );
      return b;
    });
    this.body.replaceChildren(
      field('View', this.view.toggle),
      this.notice,
      el('h3', { class: 'tp-group-title' }, 'Tasks'),
      el('div', { class: 'og-tasks' }, ...buttons),
      el(
        'p',
        { class: 'tp-hint og-hint' },
        'Select pages in the grid, then right-click for page actions: rotate, insert, duplicate, cut, copy, paste, delete.'
      )
    );
    this.foot.replaceChildren();
    this.foot.hidden = true;
    this.state();
  }

  private closeTask() {
    this.task?.dispose();
    this.task = null;
    this.taskId = null;
    this.grid?.setPreview(null);
  }

  private open(
    id: TaskId,
    opts: { images?: boolean; pages?: number[]; focus?: boolean } = {}
  ) {
    const from = this.taskId;
    this.closeTask();
    this.taskId = id;
    const t = TASKS.find((x) => x.id === id)!;
    const task =
      id === 'extract'
        ? this.extractTask(opts.images ?? false)
        : id === 'split'
          ? this.splitTask()
          : id === 'size'
            ? this.sizeTask()
            : id === 'labels'
              ? this.labelsTask()
              : id === 'order'
                ? this.orderTask()
                : this.mergeTask();
    this.task = task;
    const back = el(
      'button',
      {
        type: 'button',
        class: 'tb-btn og-back',
        title: 'Back to tasks',
        'aria-label': 'Back to tasks',
      },
      icon('arrowLeft', 18)
    );
    back.addEventListener('click', () => {
      this.list();
      this.body.querySelector<HTMLElement>(`[data-task="${id}"]`)?.focus();
    });
    this.body.replaceChildren(
      el(
        'div',
        { class: 'og-task-head' },
        back,
        el('h3', { class: 'og-task-title' }, t.label)
      ),
      ...task.body
    );
    this.foot.replaceChildren(task.run.el);
    this.foot.hidden = false;
    // (Page size previews the new size in the grid)
    if (id === 'size') this.view.show('grid');
    if (opts.pages) this.sel.set(opts.pages);
    if (from !== id && opts.focus !== false) back.focus();
  }

  /** Pages changed: the notice and the open task follow */
  private state() {
    // (the grid reports as it's made, before this session has it)
    if (!this.grid || !this.notice) return;
    this.mixedNotice();
  }

  private baseName() {
    return this.host.docName().replace(/\.pdf$/i, '') || 'Document';
  }

  /* Mixed page sizes ---------------------------------------------------- */

  private dismissKey() {
    return `paperwing:organize-mixed:${this.host.tabId}:${this.host.docName()}`;
  }

  private mixedNotice() {
    const sizes = this.grid.shownSizes();
    const key = (s: { width: number; height: number }) =>
      `${Math.round(s.width)}x${Math.round(s.height)}`;
    const counts = new Map<string, number>();
    for (const s of sizes) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1);
    if (counts.size < 2 || sessionStorage.getItem(this.dismissKey())) {
      this.notice.hidden = true;
      return;
    }
    const [common] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const target = sizes.find((s) => key(s) === common)!;
    const odd = sizes
      .map((s, i) => (key(s) === common ? -1 : i))
      .filter((i) => i >= 0);
    const name =
      paperOf(target.width, target.height)?.label ??
      sizeLabel(target.width, target.height);
    const resize = el(
      'button',
      { type: 'button', class: 'pill-btn og-notice-btn' },
      'Resize'
    );
    resize.addEventListener('click', () => {
      void this.grid.change(
        (b) => setPageSize(b, odd, target.width, target.height),
        odd.length === 1 ? 'Resized 1 page' : `Resized ${odd.length} pages`,
        odd,
        odd[0] + 1,
        "Couldn't resize the pages"
      );
    });
    const close = el(
      'button',
      {
        type: 'button',
        class: 'tb-btn og-notice-x',
        title: 'Dismiss',
        'aria-label': 'Dismiss',
      },
      icon('close', 16)
    );
    close.addEventListener('click', () => {
      sessionStorage.setItem(this.dismissKey(), '1');
      this.notice.hidden = true;
    });
    this.notice.replaceChildren(
      el(
        'p',
        {},
        odd.length === 1
          ? `1 page is a different size. Resize it to ${name}?`
          : `${odd.length} pages are a different size. Resize them to ${name}?`
      ),
      el('div', { class: 'og-notice-row' }, resize, close)
    );
    this.notice.hidden = false;
  }

  /* Reverse ------------------------------------------------------------- */

  private async reverse() {
    const n = this.host.pageCount();
    if (n <= 1) {
      this.host.toast('There is only one page.');
      return;
    }
    await this.grid.change(
      reversePages,
      `Reversed ${n} pages`,
      [],
      1,
      "Couldn't reverse the pages"
    );
  }

  /* Page order (Duplicate & organize) ---------------------------------- */

  private orderTask(): Task {
    const err = errorLine();
    const input = textInput('', 'e.g. 3,1,4,2', () => update(false));
    const run: RunButton = new RunButton('Apply order', () => void go());
    const update = (showError: boolean) => {
      const text = input.value.trim();
      run.setDisabled(!text, 'Enter a page order first');
      if (!text) return err.say(null);
      const total = this.host.pageCount();
      const r = readOrder(text, total);
      // (while typing, only once the list is long enough to judge)
      const typedAll = text.split(',').filter((x) => x.trim()).length >= total;
      err.say(!r.ok && (showError || typedAll) ? r.error : null);
    };
    const go = async () => {
      const r = readOrder(input.value, this.host.pageCount());
      if (!r.ok) {
        err.say(r.error);
        input.focus();
        return;
      }
      run.progress('Applying…');
      try {
        const ok = await this.grid.change(
          (b) => reorderPages(b, r.order),
          '',
          undefined,
          1
        );
        if (ok) {
          input.value = '';
          update(false);
        }
      } finally {
        run.idle();
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void go();
      }
    });
    const orderField = field('Page order', input);
    orderField.append(
      el(
        'small',
        { class: 'tp-hint' },
        'Current page numbers, each page once.'
      ),
      err
    );
    update(false);
    return {
      body: [
        hint(
          `To copy pages, select them in the grid and choose Duplicate (${MAC ? '⌘D' : 'Ctrl+D'}) on its bar or in the page menu. Drag pages to move them.`
        ),
        orderField,
      ],
      run,
      dispose() {},
      refresh: () => update(false),
    };
  }

  /* Extract pages ------------------------------------------------------- */

  private extractTask(images: boolean): Task {
    let format: 'pdf' | 'img' = images ? 'img' : 'pdf';
    let output: 'one' | 'each' = 'one';
    let deleteAfter = false;
    const total = () => this.host.pageCount();
    const summary = el('p', {
      class: 'tp-hint og-summary',
      'aria-live': 'polite',
    });
    const update = () => {
      const pages = pagesF.pages();
      const n = pages?.length ?? 0;
      outSeg.setDisabled(format === 'img');
      run.setDisabled(!n, 'Select at least one page');
      // (every page: the document would have none left)
      const all = n >= total();
      after.classList.toggle('is-disabled', all);
      const box = after.querySelector('input')!;
      box.disabled = all;
      box.checked = deleteAfter && !all;
      summary.textContent = !n
        ? 'Select at least one page.'
        : format === 'img'
          ? n === 1
            ? 'Makes 1 image.'
            : `Makes ${n} images.`
          : output === 'one'
            ? `Makes 1 PDF with ${pagesText(n)}.`
            : n === 1
              ? 'Makes 1 PDF.'
              : `Makes ${n} PDFs.`;
    };
    const pagesF = new PagesField('Pages', this.sel, total, update);
    const fmtSeg = segmented(
      'Format',
      [
        { value: 'pdf', label: 'PDF' },
        { value: 'img', label: 'Images' },
      ],
      format,
      (v) => {
        format = v;
        update();
      }
    );
    const outSeg = segmented(
      'Output',
      [
        { value: 'one', label: 'One PDF' },
        { value: 'each', label: 'One PDF per page' },
      ],
      output,
      (v) => {
        output = v;
        update();
      }
    );
    const after = checkbox(
      'Delete the pages afterwards',
      false,
      (v) => (deleteAfter = v),
      "They leave this document once they're open or saved. Undo brings them back."
    );
    const run: RunButton = new RunButton('Extract', () => void go());
    const go = async () => {
      const pages = pagesF.pages();
      if (!pages?.length) return;
      const leave = deleteAfter && pages.length < total();
      const was = this.changes;
      if (!(await extract(pages)) || !leave || this.disposed) return;
      // (changed while its dialog was open: those numbers may be other pages)
      if (this.changes !== was)
        this.host.toast(
          `${this.host.docName()} has changed since, so the pages stay in it`
        );
      else this.grid.remove(pages);
    };
    /** false: nothing was made, or its dialog was cancelled */
    const extract = async (pages: number[]): Promise<boolean> => {
      // (one PDF opens in a tab, its redaction marks with it)
      const oneTab =
        format !== 'img' && (output === 'one' || pages.length === 1);
      if (!oneTab && !(await this.host.mayExport())) return false;
      run.progress('Extracting…');
      try {
        const base = this.baseName();
        if (format === 'img') {
          const files: { name: string; data: Uint8Array }[] = [];
          const width = String(pages[pages.length - 1] + 1).length;
          const zipBase = `Extract-${pages.length}-pages`;
          for (const [k, p] of pages.entries()) {
            run.progress(
              `Extracting… ${k + 1} of ${pages.length}`,
              (k / pages.length) * 100
            );
            const blob = await this.host.viewer.pageImage(
              this.host.tabId,
              p,
              2,
              'image/png'
            );
            if (!blob) throw new Error(`page ${p + 1} couldn't be drawn`);
            files.push({
              name:
                pages.length === 1
                  ? `Page-${p + 1}.png`
                  : `${zipBase}-${String(p + 1).padStart(width, '0')}.png`,
              data: new Uint8Array(await blob.arrayBuffer()),
            });
          }
          const blob =
            files.length === 1
              ? new Blob([files[0].data as BlobPart], { type: 'image/png' })
              : await zipFiles(files);
          const saved = this.host.saveFile(
            blob,
            files.length === 1 ? files[0].name : `${zipBase}.zip`
          );
          run.idle();
          return await saved;
        }
        const bytes = await this.host.exportDoc();
        if (!bytes) return false;
        if (output === 'one' || pages.length === 1) {
          const out = await extractPages(bytes, pages);
          const what =
            pages.length === 1
              ? `page ${pages[0] + 1}`
              : `${pages.length} pages`;
          return await this.host.openNew(
            new File([out], `${base} (${what}).pdf`, {
              type: 'application/pdf',
            }),
            `Extracted ${what} to a new tab. It isn't saved yet`
          );
        }
        const width = String(pages[pages.length - 1] + 1).length;
        const files = [];
        for (const [k, p] of pages.entries()) {
          run.progress(
            `Extracting… ${k + 1} of ${pages.length}`,
            (k / pages.length) * 100
          );
          files.push({
            name: `${safeName(base)}_page_${String(p + 1).padStart(width, '0')}.pdf`,
            data: await extractPages(bytes, [p]),
          });
        }
        const zip = await zipFiles(files);
        // (the button is free while its dialog asks where)
        run.idle();
        return await this.host.saveFile(
          zip,
          `Extract-${pages.length}-pages.zip`
        );
      } catch (err) {
        console.error(err);
        this.host.toast("Couldn't extract the pages.");
        return false;
      } finally {
        run.idle();
      }
    };
    update();
    return {
      body: [
        field('Format', fmtSeg),
        pagesF.row,
        field('Output', outSeg),
        after,
        summary,
      ],
      run,
      refresh: update,
      dispose: () => pagesF.dispose(),
    };
  }

  /* Split ----------------------------------------------------------------- */

  private splitTask(): Task {
    const total = () => this.host.pageCount();
    const c: SplitConfig = remembered(SPLIT_KEY, {
      mode: 'page-range' as SplitMode,
      rangeText: '',
      rangeOutput: 'separate' as 'separate' | 'combined',
      nChunk: 5,
      includeUnbookmarked: true,
      bookmarkDepth: 0,
      sizeValue: 5,
      sizeUnit: 'MB' as 'KB' | 'MB',
    });
    // (the range is about this document: it starts at every page)
    c.rangeText = total() === 1 ? '1' : `1-${total()}`;
    const save = () => {
      // (not the range: it's about this document)
      localStorage.setItem(SPLIT_KEY, JSON.stringify({ ...c, rangeText: '' }));
    };
    const err = errorLine();
    const nErr = errorLine();
    const sizeErr = errorLine();
    const summary = el('p', {
      class: 'tp-hint og-summary',
      'aria-live': 'polite',
    });
    const rows: Partial<Record<SplitMode | 'output', HTMLElement[]>> = {};
    const update = () => {
      save();
      for (const [m, els] of Object.entries(rows))
        for (const e of els!)
          e.hidden = m === 'output' ? c.mode !== 'page-range' : m !== c.mode;
      const problem = splitError(c, total());
      err.say(c.mode === 'page-range' ? problem : null);
      nErr.say(c.mode === 'by-n' ? problem : null);
      sizeErr.say(c.mode === 'by-size' ? problem : null);
      const n = splitCount(c, total());
      summary.textContent = problem
        ? ''
        : c.mode === 'even-odd'
          ? 'Makes 2 PDFs (odd and even pages).'
          : c.mode === 'bookmarks'
            ? 'Makes one PDF for each bookmark.'
            : c.mode === 'by-size'
              ? `Makes PDFs no larger than ${c.sizeValue} ${c.sizeUnit} each.`
              : n === 1
                ? 'Makes 1 PDF.'
                : `Makes ${n} PDFs.`;
      run.setDisabled(!!problem, problem ?? '');
    };
    const mode = select<SplitMode>(
      [
        { value: 'page-range', label: 'Page ranges' },
        { value: 'even-odd', label: 'Odd and even pages' },
        { value: 'each-page', label: 'Every page' },
        { value: 'bookmarks', label: 'Bookmarks' },
        { value: 'by-n', label: 'Every N pages' },
        { value: 'by-size', label: 'File size' },
      ],
      c.mode,
      (v) => {
        c.mode = v;
        update();
      }
    );
    const range = textInput(c.rangeText, 'e.g. 1-3, 5, 9-12', (v) => {
      c.rangeText = v;
      update();
    });
    // A selection in the grid fills the ranges, as runs
    const offSel = this.sel.on((pages) => {
      if (!pages.length || c.mode !== 'page-range') return;
      range.value = formatPageRange(pages);
      c.rangeText = range.value;
      update();
    });
    const rangeRow = field(
      'Page ranges',
      range,
      'Separate the parts with commas.'
    );
    rangeRow.append(err);
    const output = select<'separate' | 'combined'>(
      [
        { value: 'separate', label: 'One PDF per range' },
        { value: 'combined', label: 'All in one PDF' },
      ],
      c.rangeOutput,
      (v) => {
        c.rangeOutput = v;
        update();
      }
    );
    const nInput = numberInput(
      c.nChunk,
      { min: 1, max: total(), step: 1 },
      (v) => {
        c.nChunk = v;
        update();
      }
    );
    const depth = select(
      [
        { value: '0', label: 'Top level' },
        { value: '1', label: '2 levels' },
        { value: '2', label: '3 levels' },
        { value: '-1', label: 'All levels' },
      ],
      String(c.bookmarkDepth),
      (v) => {
        c.bookmarkDepth = Number(v);
        update();
      }
    );
    const sizeIn = numberInput(c.sizeValue, { min: 0, step: 0.5 }, (v) => {
      c.sizeValue = v;
      update();
    });
    const unit = select<'KB' | 'MB'>(
      [
        { value: 'KB', label: 'KB' },
        { value: 'MB', label: 'MB' },
      ],
      c.sizeUnit,
      (v) => {
        c.sizeUnit = v;
        update();
      }
    );
    const sizeRow = field(
      'Maximum size',
      el('span', { class: 'tp-unit-row og-size-row' }, sizeIn, unit),
      'If one page is bigger than this, nothing is split.'
    );
    // (the label names the number; the unit has its own name)
    sizeIn.id = (sizeRow.querySelector('label') as HTMLLabelElement).htmlFor;
    sizeRow.querySelector('.og-size-row')!.removeAttribute('id');
    unit.setAttribute('aria-label', 'Unit');
    sizeRow.append(sizeErr);
    const nRow = field('Pages per file', nInput);
    nRow.append(nErr);
    rows['page-range'] = [rangeRow];
    rows.output = [field('Output', output)];
    rows['by-n'] = [nRow];
    rows.bookmarks = [
      field('Bookmark depth', depth),
      checkbox(
        'Include pages before the first bookmark',
        c.includeUnbookmarked,
        (v) => {
          c.includeUnbookmarked = v;
          update();
        }
      ),
    ];
    rows['by-size'] = [sizeRow];
    const run: RunButton = new RunButton('Split', () => void go());
    const go = async () => {
      if (splitError(c, total()) || !(await this.host.mayExport())) return;
      run.progress('Splitting…');
      try {
        const bytes = await this.host.exportDoc();
        if (!bytes) return;
        const files = await splitPdf(
          bytes,
          c,
          this.host.docName() || 'document.pdf',
          () => bookmarkEntries(bytes),
          (d, t) => run.progress(`Splitting… ${d} of ${t}`, (d / t) * 100)
        );
        if (files.length === 1)
          await this.host.openNew(
            new File([files[0].data], files[0].name, {
              type: 'application/pdf',
            })
          );
        else
          this.host.saveFile(
            await zipFiles(files),
            `${safeName(this.baseName())}_split.zip`
          );
      } catch (e) {
        console.error(e);
        const m = (e as Error).message ?? String(e);
        this.host.toast(
          /Nothing to split|bookmark|larger than the maximum/i.test(m)
            ? m
            : `Couldn't split: ${m}`
        );
      } finally {
        run.idle();
      }
    };
    update();
    return {
      body: [field('Split by', mode), ...Object.values(rows).flat(), summary],
      run,
      refresh: () => {
        nInput.max = String(total());
        update();
      },
      dispose: offSel,
    };
  }

  /* Page size ------------------------------------------------------------- */

  private sizeTask(): Task {
    const total = () => this.host.pageCount();
    const saved = remembered(SIZE_KEY, { unit: 'mm' as Unit });
    let unit: Unit = saved.unit;
    const shown = () => this.grid.shownSizes()[this.host.currentPage() - 1];
    const startSize = shown() ?? { width: 595, height: 842 };
    let w = startSize.width;
    let h = startSize.height;
    let filter: 'all' | 'odd' | 'even' = 'all';
    const factor = () => UNITS.find((u) => u.value === unit)!.pt;
    const fmt = (pt: number) => {
      const v = pt / factor();
      return unit === 'mm' || unit === 'pt'
        ? String(Math.round(v))
        : v.toFixed(2);
    };
    const current = el('p', { class: 'og-readout', 'aria-live': 'polite' });
    const showCurrent = () => {
      const s = shown();
      current.textContent = s
        ? `${fmt(s.width)} × ${fmt(s.height)} ${UNITS.find((u) => u.value === unit)!.label}`
        : '';
    };
    const presetOf = () => {
      const p = paperOf(w, h);
      return p ? p.id : 'custom';
    };
    const paper = select(
      [
        ...PAPER_SIZES.map((p) => ({ value: p.id, label: p.label })),
        { value: 'custom', label: 'Custom' },
      ],
      presetOf(),
      (v) => {
        const p = PAPER_SIZES.find((x) => x.id === v);
        if (!p) return;
        const landscape = w > h;
        [w, h] = landscape ? [p.h, p.w] : [p.w, p.h];
        sync();
      }
    );
    const wIn = numberInput(0, { min: 0, step: 1 }, (v) => {
      if (v > 0) w = v * factor();
      paper.value = presetOf();
      orient.set(w > h ? 'land' : 'port');
      update();
    });
    const hIn = numberInput(0, { min: 0, step: 1 }, (v) => {
      if (v > 0) h = v * factor();
      paper.value = presetOf();
      orient.set(w > h ? 'land' : 'port');
      update();
    });
    const unitSel = select<Unit>(
      UNITS.map((u) => ({ value: u.value, label: u.label })),
      unit,
      (v) => {
        unit = v;
        localStorage.setItem(SIZE_KEY, JSON.stringify({ unit }));
        sync();
      }
    );
    const orient = segmented<'port' | 'land'>(
      'Orientation',
      [
        { value: 'port', label: 'Portrait' },
        { value: 'land', label: 'Landscape' },
      ],
      w > h ? 'land' : 'port',
      (v) => {
        if ((v === 'land') !== w > h) [w, h] = [h, w];
        sync();
      }
    );
    const filterSeg = segmented<'all' | 'odd' | 'even'>(
      'Which pages',
      [
        { value: 'all', label: 'All' },
        { value: 'odd', label: 'Odd' },
        { value: 'even', label: 'Even' },
      ],
      'all',
      (v) => {
        filter = v;
        update();
      }
    );
    const chosen = (): number[] | null => {
      const p = pagesF.pages();
      if (!p) return null;
      return p.filter(
        (i) => filter === 'all' || (i % 2 === 0) === (filter === 'odd')
      );
    };
    const sync = () => {
      const step = unit === 'mm' || unit === 'pt' ? '1' : '0.01';
      wIn.step = hIn.step = step;
      wIn.value = fmt(w);
      hIn.value = fmt(h);
      paper.value = presetOf();
      orient.set(w > h ? 'land' : 'port');
      showCurrent();
      update();
    };
    const update = () => {
      const pages = chosen();
      const ok = !!pages?.length && w > 0 && h > 0;
      run.setDisabled(!ok, 'Choose pages and a size');
      run.setText(
        pages?.length ? `Apply to ${pagesText(pages.length)}` : 'Apply'
      );
      this.grid.setPreview(ok ? pages : null, w, h);
    };
    const pagesF = new PagesField('Pages', this.sel, total, update);
    const run: RunButton = new RunButton('Apply', () => void go());
    const go = async () => {
      const pages = chosen();
      if (!pages?.length) return;
      run.progress('Resizing…');
      try {
        await this.grid.change(
          (b) =>
            setPageSize(b, pages, w, h, (d, t) =>
              run.progress(`Resizing… ${d} of ${t}`, (d / t) * 100)
            ),
          pages.length === 1
            ? 'Resized 1 page'
            : `Resized ${pages.length} pages`,
          pages,
          pages[0] + 1,
          "Couldn't resize the pages"
        );
      } finally {
        run.idle();
        update();
      }
    };
    const offPage = this.host.onPage(() => showCurrent());
    const dims = el(
      'div',
      { class: 'og-dims' },
      field('Width', wIn),
      el('span', { class: 'og-times', 'aria-hidden': 'true' }, '×'),
      field('Height', hIn),
      field('Unit', unitSel)
    );
    sync();
    return {
      body: [
        field('Current size', current, 'Of the page shown in the document.'),
        field('Paper size', paper),
        dims,
        field('Orientation', orient),
        pagesF.row,
        field('Which pages', filterSeg),
        el(
          'p',
          { class: 'tp-hint og-hint' },
          'The chosen pages show at the new size in the page grid.'
        ),
      ],
      run,
      refresh: () => {
        showCurrent();
        update();
      },
      dispose: () => {
        offPage();
        pagesF.dispose();
        this.grid.setPreview(null);
      },
    };
  }

  /* Page labels ----------------------------------------------------------- */

  private labelsTask(): Task {
    const total = () => this.host.pageCount();
    let style: LabelStyle = 'D';
    let prefix = '';
    let start = 1;
    const sample = el('p', { class: 'og-readout', 'aria-live': 'polite' });
    const startHint = el('small', { class: 'tp-hint' });
    const update = () => {
      const pages = pagesF.pages();
      startRow.hidden = style === '';
      run.setDisabled(!pages?.length, 'Choose the pages first');
      const first = pages?.[0] ?? 0;
      // (the rule covers the first to the last chosen page)
      const span = pages?.length ? pages[pages.length - 1] - first + 1 : 1;
      const s = Math.max(1, Math.floor(start || 1));
      const label = (k: number) =>
        (style ? formatLabel(style, prefix, s + k) : prefix) || '(blank)';
      startHint.textContent =
        span > 1
          ? `Page ${first + 1} will be labelled “${label(0)}”, page ${first + 2} “${label(1)}”, and so on.`
          : `Page ${first + 1} will be labelled “${label(0)}”.`;
      const shown = [...Array(Math.min(span, 4)).keys()].map(label);
      sample.textContent = shown.join(', ') + (span > 4 ? ', …' : '');
    };
    const styleSel = select<LabelStyle>(LABEL_STYLES, style, (v) => {
      style = v;
      update();
    });
    const prefixIn = textInput('', 'Ch-', (v) => {
      prefix = v;
      update();
    });
    const startIn = numberInput(1, { min: 1, step: 1 }, (v) => {
      start = v;
      update();
    });
    const startRow = field('Start at', startIn, startHint);
    const pagesF = new PagesField(
      'Pages',
      this.sel,
      total,
      update,
      'From the first to the last chosen page. Blank for all pages. Other pages keep their labels.'
    );
    const run: RunButton = new RunButton('Apply', () => void go());
    const go = async () => {
      const pages = pagesF.pages();
      if (!pages?.length) return;
      run.progress('Applying…');
      try {
        await this.grid.change(
          (b) =>
            setPageLabels(b, {
              style,
              prefix,
              start,
              rangeStart: pages[0],
              rangeEnd: pages[pages.length - 1],
            }),
          'Updated page labels',
          this.grid.selection(),
          pages[0] + 1,
          "Couldn't change the page labels"
        );
      } finally {
        run.idle();
      }
    };
    update();
    return {
      body: [
        field('Style', styleSel),
        field('Prefix', prefixIn, 'Optional'),
        startRow,
        pagesF.row,
        field('Sample', sample),
      ],
      run,
      refresh: update,
      dispose: () => pagesF.dispose(),
    };
  }

  /* Alternate merge ------------------------------------------------------- */

  private mergeTask(): Task {
    let file: File | null = null;
    let side: 'after' | 'before' = 'after';
    const name = el('span', { class: 'tp-file-name' }, 'None chosen');
    const input = el('input', {
      type: 'file',
      accept: 'application/pdf,.pdf',
      hidden: true,
    });
    const choose = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      'Choose PDF'
    );
    choose.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f) return;
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        this.host.toast(`Only PDF files can be added. Skipped: ${f.name}.`);
        return;
      }
      file = f;
      name.textContent = f.name;
      name.title = f.name;
      choose.lastChild!.textContent = 'Choose another PDF';
      update();
    });
    const sideSeg = segmented<'after' | 'before'>(
      'Insert its pages',
      [
        { value: 'after', label: 'After each page' },
        { value: 'before', label: 'Before each page' },
      ],
      side,
      (v) => (side = v)
    );
    const update = () => run.setDisabled(!file, 'Choose a PDF first');
    const run: RunButton = new RunButton('Merge', () => void go());
    const go = async () => {
      if (!file) return;
      let other: ArrayBuffer;
      try {
        other = await file.arrayBuffer();
      } catch {
        this.host.toast(`Couldn't add ${file.name}.`);
        return;
      }
      run.progress('Merging…');
      try {
        let count: number;
        try {
          count = (await load(other)).getPageCount();
        } catch (e) {
          this.host.toast(
            /encrypt/i.test(String(e))
              ? `${file.name} is password-protected. Remove its password first.`
              : `Couldn't add ${file.name}.`
          );
          return;
        }
        await this.grid.change(
          async (b) => (await interleave(b, other, side)).bytes,
          `Merged ${pagesText(count)} in`,
          [],
          1,
          "Couldn't merge the pages"
        );
      } finally {
        run.idle();
      }
    };
    update();
    return {
      body: [
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'PDF to merge in'),
          el(
            'div',
            { class: 'tp-files-box' },
            el('div', { class: 'tp-file og-file' }, name),
            choose,
            input
          )
        ),
        field('Insert its pages', sideSeg),
        el(
          'p',
          { class: 'tp-hint og-hint' },
          'One page of that PDF goes after (or before) each page here. Pages left over go at the end.'
        ),
      ],
      run,
      dispose: () => {},
    };
  }

  dispose() {
    this.disposed = true;
    for (const off of this.offs) off();
    this.closeTask();
    this.grid?.dispose();
  }
}

const tool: CustomTool = {
  id: 'pdf-multi-tool',
  // (BentoPDF's starts with an upload area: in an empty workspace the files
  // chosen open here)
  startsEmpty: true,
  mount: (host) => new MultiToolSession(host),
};
export default tool;
