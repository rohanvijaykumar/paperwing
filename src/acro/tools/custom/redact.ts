/**
 * Redact a PDF, its left panel: what the tool does
 * and its options, beside the pages; the marks waiting to be applied are
 * the Redactions panel on the right (redactions-panel.ts), as before.
 * - Redact text & images: drag over text or around an area (the viewer's
 *   redaction mode, on while the tool is open), or with Area picked, a
 *   box dragged over anything (text, pictures and drawings alike);
 * - Mark pages: whole pages (Redact pages);
 * - Find text & redact: a word or phrase, a list of them (typed or
 *   imported from a text file), or patterns (phone numbers, credit card
 *   numbers, social security numbers, email addresses, dates, or a regular
 *   expression); whole words only, case sensitive, ignore accents; this
 *   document or every open one; the whole find or part of it. The results
 *   are listed by page with checkboxes, and the checked ones become marks
 *   (one step: Ctrl+Z takes them back). While they're listed, the checked
 *   ones are highlighted on the pages, and clicking one shows it there.
 *   The search itself is
 *   redact-find.ts, run page by page (redact-find-run.ts) with a progress
 *   bar and Stop;
 * - Redaction properties: the fill, the overlay text (custom text or a
 *   redaction code; font, size or auto-size, colour, repeat, alignment)
 *   and the outline of marks waiting to be applied (redact-props.ts). They
 *   go on every new mark, hand-drawn ones too (the viewer's tool
 *   defaults), and Use for all marks puts them on those already made;
 * - Apply: every mark, after asking (with Sanitize and remove hidden
 *   information: redact-marks.ts).
 */
import './redact.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { colorPicker, normalizeHex } from '../../color-picker';
import { showRedactionsPanel } from '../redactions-panel';
import { installRedactionTracking } from './edit-pdf-save';
import { parsePageRange } from '../page-select';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import {
  PAGE_LIMIT,
  PATTERNS,
  checkRegex,
  compileSpec,
  parseWordList,
  type FindSpec,
  type PatternId,
} from '../../redact-find';
import {
  NoWorker,
  PageFinder,
  TooSlow,
  searchDocument,
  type Found,
} from '../../redact-find-run';
import {
  CODE_SETS,
  loadProps,
  markFields,
  saveProps,
  toolDefaults,
  type RedactProps,
} from '../../redact-props';
import {
  NO_CHANGES,
  canMark,
  engineMarkList,
  markedTest,
  applyAllMarks,
  markFound,
  markPages,
  pendingMarks,
  redactHooks,
  type PendingMark,
} from '../redact-marks';
import { unreadScansIn } from '../../unread-scans';

type Mode = 'phrase' | 'list' | 'patterns';
/** What dragging on the page marks: text (or an area, where there's no
 *  text), or always an area */
type Drag = 'text' | 'area';

/** The results' highlights on the pages (in the viewer's shadow root) */
const HIGHLIGHT_CSS = `
.rf-hl-layer .rf-hl { position: absolute; border-radius: 2px;
  background: color-mix(in srgb, var(--accent, #4f6bed) 30%, transparent);
  mix-blend-mode: multiply; }
.rf-hl-layer .rf-hl.is-active {
  background: color-mix(in srgb, var(--accent, #4f6bed) 45%, transparent);
  outline: 2px solid var(--accent, #4f6bed); outline-offset: 1px; }
`;

/** What Find text & redact was last set to (kept between uses) */
interface FindPrefs {
  mode: Mode;
  phrase: string;
  list: string;
  patterns: PatternId[];
  regexOn: boolean;
  regex: string;
  wholeWords: boolean;
  caseSensitive: boolean;
  ignoreAccents: boolean;
  scope: 'this' | 'all';
  partial: boolean;
  partCount: number;
  partFrom: 'start' | 'end';
}

const FIND_KEY = 'paperwing:redact-find';
const FIND_DEFAULT: FindPrefs = {
  mode: 'phrase',
  phrase: '',
  list: '',
  patterns: [],
  regexOn: false,
  regex: '',
  wholeWords: false,
  caseSensitive: false,
  ignoreAccents: false,
  scope: 'this',
  partial: false,
  partCount: 4,
  partFrom: 'end',
};

function loadFind(): FindPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(FIND_KEY) ?? 'null') ?? {};
    const p = { ...FIND_DEFAULT, ...v } as FindPrefs;
    if (!['phrase', 'list', 'patterns'].includes(p.mode)) p.mode = 'phrase';
    p.patterns = (Array.isArray(p.patterns) ? p.patterns : []).filter((x) =>
      PATTERNS.some((d) => d.id === x)
    );
    p.partCount = Math.min(99, Math.max(1, Number(p.partCount) || 4));
    // (Part of it starts off each time: kept, it would quietly cut every
    // later search's marks short)
    p.partial = false;
    if (p.partFrom !== 'start') p.partFrom = 'end';
    if (p.scope !== 'all') p.scope = 'this';
    // (what was searched for isn't kept: it may be private)
    p.phrase = '';
    p.list = '';
    p.regex = typeof p.regex === 'string' ? p.regex : '';
    return p;
  } catch {
    return { ...FIND_DEFAULT };
  }
}

function saveFind(p: FindPrefs) {
  try {
    const { phrase: _p, list: _l, ...keep } = p;
    localStorage.setItem(FIND_KEY, JSON.stringify(keep));
  } catch {
    /* storage full or off */
  }
}

/** A result in the list */
interface Row {
  tabId: string;
  /** The viewer's document it was found in (a new version is another:
   *  its pages may have moved) */
  docId: string;
  docName: string;
  f: Found;
  checked: boolean;
  /** Its mark's id, once marked (or 'before': marks made otherwise cover
   *  all of it) */
  mark: string | null;
  /** The mark it had before Undo took it away (Redo brings it back) */
  undone?: string;
  /** Applied since (the text is gone) */
  applied?: boolean;
}

/** Rows drawn at once (more on asking: a list of thousands is no use to
 *  scroll, and slow to draw) */
const SHOW_STEP = 500;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

let uid = 0;

class RedactTool {
  readonly el: HTMLElement;
  private find = loadFind();
  private props: RedactProps = loadProps();
  private offs: (() => void)[] = [];
  private rows: Row[] = [];
  private shown = SHOW_STEP;
  private running = false;
  private stopAsked = false;
  private status = '';
  private notes: string[] = [];
  private error = '';

  // Parts drawn again as things change
  private modeBody = el('div', { class: 'rf-mode' });
  private regexNote = el('small', { class: 'tp-hint rf-regex-note' });
  private resultsEl = el('div', { class: 'rf-results' });
  private searchBtn!: HTMLButtonElement;
  private stopBtn!: HTMLButtonElement;
  private progressBar = el('span', { class: 'tp-run-bar' });
  private progressLabel = el('span', { class: 'tp-run-label' }, 'Search');
  private scopeRow!: HTMLElement;
  private marksQueued = false;
  /** Tabs whose Apply is being checked against the engine (their rows
   *  wait: the list is empty by then either way) */
  private checking = new Set<string>();
  /** Marks an Apply left in the engine (it failed there), by tab: off the
   *  list, still on the pages, so their rows stay marked */
  private leftover = new Map<string, PendingMark[]>();
  private partRow!: HTMLElement;
  private propsBody!: HTMLElement;
  private overlayBody!: HTMLElement;
  private applyBtn!: HTMLButtonElement;
  /** Said when the document's permissions rule out redacting it */
  private lockedNote = el(
    'p',
    { class: 'tp-field tp-note rf-locked', role: 'status' },
    NO_CHANGES
  );
  private redactBtn!: HTMLButtonElement;
  private pagesRow!: HTMLElement;
  /** (Text each time the tool opens: boxes where a drag over text was
   *  meant would be a surprise) */
  private dragMode: Drag = 'text';
  private dragRow!: HTMLElement;
  /** The checked results' highlights, one layer set per document shown */
  private overlays = new Map<string, PageOverlay>();
  /** The highlighted results by document and page */
  private lit = new Map<string, Map<number, Row[]>>();
  /** The result last clicked (shown on its page, highlighted more) */
  private active: Row | null = null;
  /** The rows drawn, by result */
  private rowEls = new WeakMap<Row, HTMLElement>();

  constructor(private host: CustomToolHost) {
    const v = host.viewer;
    installRedactionTracking(v);
    this.el = this.render();
    this.applyDefaults();
    this.redactMode(true);
    showRedactionsPanel(host.tabId);
    const cap = this.cap();
    if (cap) {
      this.offs.push(
        cap.onPendingChange?.(() => {
          // (once for a burst of changes: see the Redactions panel)
          if (this.marksQueued) return;
          this.marksQueued = true;
          queueMicrotask(() => {
            this.marksQueued = false;
            this.marksChanged();
          });
        }) ?? (() => {}),
        cap.onStateChange?.(() => this.syncRedactBtn()) ?? (() => {}),
        cap.onRedactionEvent?.(
          (e: { type: string; documentId: string; success?: boolean }) => {
            if (e.type !== 'commit' || e.success === false) return;
            const tabId = v.tabOf(e.documentId);
            if (tabId && this.rows.some((r) => r.tabId === tabId))
              void this.checkApplied(tabId);
          }
        ) ?? (() => {})
      );
    }
    this.offs.push(
      // Another version of a searched document, or it was closed: its
      // results no longer fit it (any of them, not just this tab's)
      v.onDocSwap((tabId, closed) => this.docGone(tabId, closed)),
      host.onDocChanged(() => {
        this.applyDefaults();
        this.redactMode(true);
        this.syncApply();
        this.syncLocked();
      }),
      v.onMode((tabId) => {
        if (tabId === host.tabId) this.syncRedactBtn();
      })
    );
    this.syncApply();
    this.syncLocked();
  }

  /** The document's permissions don't allow changes: said up front (the
   *  viewer won't mark it, and Mark would only say so then) */
  private syncLocked() {
    this.lockedNote.hidden = this.host.isBlank() || canMark(this.host.tabId);
  }

  /* -- the viewer ------------------------------------------------- */

  private cap(): any {
    try {
      return this.host.viewer.cap('redaction');
    } catch {
      return null;
    }
  }

  private scope(tabId = this.host.tabId): any {
    const id = this.host.viewer.docIdOf(tabId);
    if (!id) return null;
    try {
      return this.cap()?.forDocument(id);
    } catch {
      return null;
    }
  }

  /** Is the viewer marking (text and areas, or areas only)? */
  private marking(s = this.scope()): Drag | null {
    try {
      if (s?.isRedactActive?.()) return 'text';
      // (true in either mode: the text one is ruled out above)
      if (s?.isMarqueeRedactActive?.()) return 'area';
    } catch {
      /* not ready */
    }
    return null;
  }

  /** Redact text & images on (dragging marks text, or areas: dragMode) or
   *  off */
  private redactMode(on: boolean) {
    const s = this.scope();
    if (!s) return;
    try {
      const now = this.marking(s);
      if (on && now !== this.dragMode) {
        if (this.dragMode === 'area') s.enableMarqueeRedact();
        else s.enableRedact();
      } else if (!on && now) s.endRedact();
    } catch {
      /* the document isn't ready yet: Redact text & images stays off */
    }
    this.syncRedactBtn();
  }

  private syncRedactBtn() {
    if (!this.redactBtn) return;
    const on = !!this.marking();
    this.redactBtn.classList.toggle('is-on', on);
    this.redactBtn.setAttribute('aria-pressed', String(on));
  }

  /** New marks (hand-drawn ones too) get the properties */
  private applyDefaults() {
    try {
      this.host.viewer
        .cap('annotation')
        .setToolDefaults?.('redact', toolDefaults(this.props));
    } catch {
      /* the viewer isn't ready: marks found and made here still get them */
    }
  }

  /** The marks on a tab's pages: the list's, and any an Apply left */
  private marksOf(tabId: string): PendingMark[] {
    return [...pendingMarks(tabId), ...(this.leftover.get(tabId) ?? [])];
  }

  /**
   * After an Apply: a row is Applied only if its mark really went (the
   * engine no longer has it, or for a row covered by other marks, nothing
   * left covers it). An Apply that failed in the engine still takes every
   * mark off the list, so the list alone can't say; rows whose marks are
   * still on the pages stay as they were (the error is Apply's to tell).
   */
  private async checkApplied(tabId: string) {
    this.checking.add(tabId);
    const docId = this.host.viewer.docIdOf(tabId);
    const pages = new Set(
      this.rows.filter((r) => r.tabId === tabId).map((r) => r.f.page)
    );
    let still: PendingMark[] | null = null;
    try {
      still = await engineMarkList(tabId, pages);
    } catch (err) {
      console.error('Find text & redact: reading the marks failed', err);
    }
    this.checking.delete(tabId);
    // (replaced meanwhile: its rows went with it)
    if (this.host.viewer.docIdOf(tabId) !== docId) return;
    const listed = pendingMarks(tabId);
    const ids = new Set(listed.map((m) => m.id));
    const left = (still ?? []).filter((m) => !ids.has(m.id));
    if (left.length) this.leftover.set(tabId, left);
    else this.leftover.delete(tabId);
    const there = new Set(left.map((m) => m.id));
    const marked = markedTest(tabId, [...listed, ...left]);
    for (const r of this.rows)
      if (
        r.tabId === tabId &&
        !r.applied &&
        (r.mark === 'before'
          ? !marked(r.f)
          : r.mark && !ids.has(r.mark) && !there.has(r.mark))
      )
        r.applied = true;
    this.drawResults();
    this.marksChanged();
  }

  private marksChanged() {
    // A result's mark taken back (Undo, Remove, Clear all): it can be
    // marked again; and back again (Redo): marked, not marked twice
    let changed = false;
    // (a set per document: hundreds of results against hundreds of marks)
    const sets = new Map<string, Set<string>>();
    const pending = (r: Row, id: string) => {
      let ids = sets.get(r.tabId);
      if (!ids) {
        ids = new Set(this.marksOf(r.tabId).map((m) => m.id));
        sets.set(r.tabId, ids);
      }
      return ids.has(id);
    };
    // Covered by marks made otherwise (by hand, another search): Marked
    // while every bit of it is, and open to marking again once not
    const tests = new Map<string, (f: Found) => boolean>();
    const covered = (r: Row) => {
      let t = tests.get(r.tabId);
      if (!t)
        tests.set(r.tabId, (t = markedTest(r.tabId, this.marksOf(r.tabId))));
      return t(r.f);
    };
    for (const r of this.rows) {
      // (an Apply being checked: its rows are settled by checkApplied)
      if (r.applied || this.checking.has(r.tabId)) continue;
      if (r.mark && r.mark !== 'before' && !pending(r, r.mark)) {
        r.undone = r.mark;
        r.mark = null;
        changed = true;
      } else if (!r.mark && r.undone && pending(r, r.undone)) {
        r.mark = r.undone;
        r.undone = undefined;
        changed = true;
      }
      if (r.mark === 'before' && !covered(r)) {
        r.mark = null;
        r.checked = true;
        changed = true;
      } else if (r.mark === null && covered(r)) {
        r.mark = 'before';
        changed = true;
      }
    }
    if (changed) this.drawResults();
    this.syncApply();
  }

  /** A searched document was replaced by another version, or closed: its
   *  results go (marking them would land on the old pages) */
  private docGone(tabId: string, closed: boolean) {
    this.leftover.delete(tabId);
    const gone = this.rows.filter((r) => r.tabId === tabId);
    if (!gone.length) return;
    const many = new Set(this.rows.map((r) => r.tabId)).size > 1;
    this.rows = this.rows.filter((r) => r.tabId !== tabId);
    const what = many ? gone[0].docName : 'The document';
    this.notes = [
      closed
        ? `${what} was closed, so its results were cleared.`
        : `${what} changed, so its results were cleared. Search again to find them in this version.`,
    ];
    this.status = this.rows.length
      ? `${plural(this.rows.length, 'result')} on ${plural(
          new Set(this.rows.map((r) => `${r.tabId}:${r.f.page}`)).size,
          'page'
        )}`
      : '';
    this.drawResults();
  }

  private syncApply() {
    if (!this.applyBtn) return;
    const n = pendingMarks(this.host.tabId).length;
    this.applyBtn.disabled = n === 0;
    this.applyBtn.textContent = n ? `Apply ${plural(n, 'mark')}` : 'Apply';
  }

  /* -- drawing ---------------------------------------------------- */

  private check(
    label: string,
    get: () => boolean,
    set: (on: boolean) => void,
    hint?: string
  ): HTMLElement {
    const id = `rf-${++uid}`;
    const box = el('input', { type: 'checkbox', id });
    box.checked = get();
    box.addEventListener('change', () => set(box.checked));
    return el(
      'label',
      { class: 'tp-field tp-check', for: id },
      box,
      el(
        'span',
        {},
        el('span', { class: 'tp-label' }, label),
        hint && el('small', { class: 'tp-hint' }, hint)
      )
    );
  }

  private seg<T extends string>(
    label: string,
    options: { value: T; label: string }[],
    get: () => T,
    set: (v: T) => void
  ): HTMLElement {
    const seg = el('div', {
      class: 'tp-seg',
      role: 'radiogroup',
      'aria-label': label,
    });
    const draw = () => {
      for (const b of seg.children) {
        const on = (b as HTMLElement).dataset.value === get();
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
        (b as HTMLElement).tabIndex = on ? 0 : -1;
      }
    };
    for (const o of options) {
      const b = el(
        'button',
        { type: 'button', role: 'radio', class: 'tp-seg-btn' },
        o.label
      );
      b.dataset.value = o.value;
      b.addEventListener('click', () => {
        set(o.value);
        draw();
      });
      seg.append(b);
    }
    // Arrow keys move between them, as radio buttons do
    seg.addEventListener('keydown', (e) => {
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (!step) return;
      e.preventDefault();
      const i = options.findIndex((o) => o.value === get());
      const next = options[(i + step + options.length) % options.length];
      set(next.value);
      draw();
      (seg.children[options.indexOf(next)] as HTMLElement).focus();
    });
    draw();
    return el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, label),
      seg
    );
  }

  private colorField(
    label: string,
    get: () => string,
    set: (hex: string) => void
  ): HTMLElement {
    const id = `rf-${++uid}`;
    const swatch = el('span', { class: 'tp-swatch' });
    const hex = el('span', { class: 'tp-color-hex' });
    const btn = el(
      'button',
      {
        type: 'button',
        class: 'pref-select tp-control tp-color',
        id,
        'aria-haspopup': 'dialog',
      },
      swatch,
      hex
    );
    const draw = () => {
      swatch.style.background = get() || 'transparent';
      hex.textContent = get() ? get().toUpperCase() : 'None';
    };
    btn.addEventListener('click', () => {
      const picker = colorPicker(get() || '#000000', (c) => {
        set(normalizeHex(c) ?? c);
        draw();
      });
      this.host.popover(btn, picker);
      picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
    });
    draw();
    return el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: id }, label),
      btn
    );
  }

  private select(
    label: string,
    options: { value: string; label: string }[],
    get: () => string,
    set: (v: string) => void
  ): HTMLElement {
    const id = `rf-${++uid}`;
    const s = el('select', { class: 'pref-select tp-control', id });
    for (const o of options)
      s.append(el('option', { value: o.value }, o.label));
    s.value = get();
    s.addEventListener('change', () => set(s.value));
    return el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: id }, label),
      s
    );
  }

  private render(): HTMLElement {
    // Redact text & images, and Mark pages
    this.redactBtn = el(
      'button',
      { type: 'button', class: 'tp-tool-btn', 'aria-pressed': 'false' },
      icon('redact', 16),
      el('span', {}, 'Redact text & images')
    );
    this.redactBtn.addEventListener('click', () =>
      this.redactMode(this.redactBtn.getAttribute('aria-pressed') !== 'true')
    );
    const pagesBtn = el(
      'button',
      { type: 'button', class: 'tp-tool-btn', 'aria-expanded': 'false' },
      icon('file', 16),
      el('span', {}, 'Mark pages')
    );
    this.pagesRow = this.renderPages();
    this.pagesRow.hidden = true;
    pagesBtn.addEventListener('click', () => {
      this.pagesRow.hidden = !this.pagesRow.hidden;
      pagesBtn.setAttribute('aria-expanded', String(!this.pagesRow.hidden));
      if (!this.pagesRow.hidden)
        this.pagesRow.querySelector<HTMLInputElement>('input')?.focus();
    });

    // What a drag marks: text (an area where there's none), or an area
    const dragHint = el('small', { class: 'tp-hint rf-drag-hint' });
    const drawDragHint = () => {
      dragHint.textContent =
        this.dragMode === 'area'
          ? 'Drag a box over anything on the page. Text, pictures and drawings under it are all removed.'
          : 'Drag over text to mark it, or around an empty space to mark an area.';
    };
    this.dragRow = this.seg<Drag>(
      'Drag to mark',
      [
        { value: 'text', label: 'Text' },
        { value: 'area', label: 'Area' },
      ],
      () => this.dragMode,
      (d) => {
        this.dragMode = d;
        drawDragHint();
        this.redactMode(true);
      }
    );
    this.dragRow.classList.add('rf-drag');
    this.dragRow.append(dragHint);
    drawDragHint();

    const body = el(
      'div',
      { class: 'tp-body' },
      el(
        'p',
        { class: 'tp-field tp-note' },
        'Mark what to remove: drag over text or around an area, or find it below. Nothing is removed until you apply the marks.'
      ),
      this.lockedNote,
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Mark'),
        el('div', { class: 'tp-tool-grid' }, this.redactBtn, pagesBtn)
      ),
      this.dragRow,
      this.pagesRow,
      this.renderFind(),
      this.renderProps()
    );
    this.applyBtn = el(
      'button',
      { type: 'button', class: 'accent-btn tp-run rf-apply' },
      'Apply'
    );
    this.applyBtn.addEventListener('click', () => {
      void applyAllMarks(this.host.tabId, () => this.syncApply());
    });
    return el(
      'div',
      { class: 'tp rf' },
      body,
      el('div', { class: 'tp-foot' }, this.applyBtn)
    );
  }

  private renderPages(): HTMLElement {
    const id = `rf-${++uid}`;
    const input = el('input', {
      class: 'pref-select tp-control tp-text',
      id,
      placeholder: 'e.g. 2, 5-7',
      spellcheck: 'false',
      autocomplete: 'off',
    });
    const err = el('small', { class: 'tp-hint rf-error', role: 'alert' });
    const go = el('button', { type: 'button', class: 'pill-btn' }, 'Mark');
    const mark = () => {
      const total = this.host.pageCount();
      const r = parsePageRange(input.value, total);
      err.textContent = r.ok ? '' : (r.error ?? '');
      if (!r.ok) return;
      const ids = markPages(this.host.tabId, r.pages, this.props);
      if (ids.length)
        this.host.toast(`Marked ${plural(ids.length, 'page')} for redaction`);
      input.value = '';
    };
    go.addEventListener('click', mark);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') mark();
    });
    return el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: id }, 'Pages to mark'),
      el('div', { class: 'tp-unit-row' }, input, go),
      err
    );
  }

  /* -- Find text & redact ----------------------------------------- */

  private set<K extends keyof FindPrefs>(key: K, value: FindPrefs[K]) {
    this.find[key] = value;
    saveFind(this.find);
  }

  private renderFind(): HTMLElement {
    const modes = this.seg<Mode>(
      'Search for',
      [
        { value: 'phrase', label: 'Word or phrase' },
        { value: 'list', label: 'Word list' },
        { value: 'patterns', label: 'Patterns' },
      ],
      () => this.find.mode,
      (m) => {
        this.set('mode', m);
        this.drawMode();
      }
    );
    this.drawMode();

    const docs = redactHooks()?.docs() ?? [];
    this.scopeRow = this.select(
      'Search in',
      [
        { value: 'this', label: 'This document' },
        { value: 'all', label: 'All open documents' },
      ],
      () => this.find.scope,
      (v) => this.set('scope', v === 'all' ? 'all' : 'this')
    );
    // (one document open: nothing to choose)
    this.scopeRow.hidden = docs.length < 2;

    const partNumber = el('input', {
      class: 'pref-select tp-control tp-number',
      type: 'number',
      min: '1',
      max: '99',
      'aria-label': 'Characters to mark',
    });
    partNumber.value = String(this.find.partCount);
    partNumber.addEventListener('change', () => {
      const n = Math.min(
        99,
        Math.max(1, Math.round(Number(partNumber.value) || 1))
      );
      partNumber.value = String(n);
      this.set('partCount', n);
    });
    const partFrom = el(
      'select',
      { class: 'pref-select tp-unit-select', 'aria-label': 'Counted from' },
      el('option', { value: 'start' }, 'from the start'),
      el('option', { value: 'end' }, 'from the end')
    );
    partFrom.value = this.find.partFrom;
    partFrom.addEventListener('change', () =>
      this.set('partFrom', partFrom.value === 'start' ? 'start' : 'end')
    );
    this.partRow = el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label' }, 'Letters and digits to mark'),
      el('div', { class: 'tp-unit-row' }, partNumber, partFrom),
      el(
        'small',
        { class: 'tp-hint' },
        '12 from the start of a card number leaves its last 4 showing.'
      )
    );
    this.partRow.hidden = !this.find.partial;
    const markWhat = this.seg<'whole' | 'part'>(
      'Mark',
      [
        { value: 'whole', label: 'Whole result' },
        { value: 'part', label: 'Part of it' },
      ],
      () => (this.find.partial ? 'part' : 'whole'),
      (v) => {
        this.set('partial', v === 'part');
        this.partRow.hidden = !this.find.partial;
      }
    );

    this.searchBtn = el(
      'button',
      { type: 'button', class: 'accent-btn tp-run rf-search' },
      this.progressBar,
      this.progressLabel
    );
    this.searchBtn.addEventListener('click', () => {
      if (!this.running) void this.search();
    });
    this.stopBtn = el(
      'button',
      { type: 'button', class: 'pill-btn rf-stop' },
      'Stop'
    );
    this.stopBtn.hidden = true;
    this.stopBtn.addEventListener('click', () => {
      this.stopAsked = true;
      this.stopBtn.disabled = true;
    });

    return el(
      'div',
      { class: 'tp-group rf-find' },
      el('h3', { class: 'tp-group-title' }, 'Find text & redact'),
      modes,
      this.modeBody,
      this.check(
        'Whole words only',
        () => this.find.wholeWords,
        (on) => this.set('wholeWords', on)
      ),
      this.check(
        'Case sensitive',
        () => this.find.caseSensitive,
        (on) => this.set('caseSensitive', on)
      ),
      this.check(
        'Ignore accents',
        () => this.find.ignoreAccents,
        (on) => this.set('ignoreAccents', on),
        'é finds e, and e finds é.'
      ),
      this.scopeRow,
      markWhat,
      this.partRow,
      el('div', { class: 'rf-search-row' }, this.searchBtn, this.stopBtn),
      this.resultsEl
    );
  }

  /** The search box for the mode picked */
  private drawMode() {
    const m = this.find.mode;
    const id = `rf-${++uid}`;
    if (m === 'phrase') {
      const input = el('input', {
        class: 'pref-select tp-control tp-text',
        id,
        type: 'search',
        placeholder: 'Word or phrase',
        autocomplete: 'off',
        spellcheck: 'false',
      });
      input.value = this.find.phrase;
      input.addEventListener('input', () => (this.find.phrase = input.value));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !this.running) void this.search();
      });
      this.modeBody.replaceChildren(
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: id }, 'Find'),
          input
        )
      );
      return;
    }
    if (m === 'list') {
      const area = el('textarea', {
        class: 'pref-select tp-control tp-textarea',
        id,
        rows: '5',
        placeholder: 'One word or phrase a line',
        spellcheck: 'false',
      });
      area.value = this.find.list;
      const count = el('small', { class: 'tp-hint' });
      const recount = () => {
        const n = parseWordList(area.value).length;
        count.textContent = n
          ? plural(n, 'word or phrase', 'words and phrases')
          : '';
      };
      area.addEventListener('input', () => {
        this.find.list = area.value;
        recount();
      });
      recount();
      const file = el('input', {
        type: 'file',
        accept: '.txt,.csv,.tsv,text/plain,text/csv',
        hidden: true,
      });
      file.addEventListener('change', async () => {
        const f = file.files?.[0];
        file.value = '';
        if (!f) return;
        if (f.size > 2_000_000) {
          this.host.toast('That file is too big for a word list.');
          return;
        }
        const words = parseWordList(await f.text());
        const all = parseWordList(`${area.value}\n${words.join('\n')}`);
        area.value = all.join('\n');
        this.find.list = area.value;
        recount();
        this.host.toast(
          words.length
            ? `Added ${plural(words.length, 'word or phrase', 'words and phrases')} from ${f.name}`
            : `${f.name} has no words in it`
        );
      });
      const importBtn = el(
        'button',
        { type: 'button', class: 'pill-btn' },
        'Import…'
      );
      importBtn.addEventListener('click', () => file.click());
      const clear = el(
        'button',
        { type: 'button', class: 'pill-btn' },
        'Clear'
      );
      clear.addEventListener('click', () => {
        area.value = '';
        this.find.list = '';
        recount();
        area.focus();
      });
      this.modeBody.replaceChildren(
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: id }, 'Words and phrases'),
          area,
          count,
          el('div', { class: 'rf-btns' }, importBtn, clear, file),
          el(
            'small',
            { class: 'tp-hint' },
            'Import a text file with one a line (or a spreadsheet saved as CSV).'
          )
        )
      );
      return;
    }
    // Patterns: any of them at once, and an expression of your own
    const boxes = PATTERNS.map((p) =>
      this.check(
        p.label,
        () => this.find.patterns.includes(p.id),
        (on) =>
          this.set(
            'patterns',
            on
              ? [...this.find.patterns, p.id]
              : this.find.patterns.filter((x) => x !== p.id)
          ),
        `Like ${p.example}`
      )
    );
    const regexInput = el('input', {
      class: 'pref-select tp-control tp-text rf-regex',
      id,
      placeholder: 'e.g. [A-Z]{3}\\d{6}',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': 'Custom pattern (regular expression)',
    });
    regexInput.value = this.find.regex;
    const regexRow = el(
      'div',
      { class: 'tp-field rf-regex-row' },
      regexInput,
      this.regexNote
    );
    regexRow.hidden = !this.find.regexOn;
    const validate = () => {
      this.regexNote.classList.remove('is-error');
      if (!this.find.regexOn || !this.find.regex.trim()) {
        this.regexNote.textContent =
          'A regular expression, as JavaScript writes them.';
        return;
      }
      const c = checkRegex(this.find.regex, this.find);
      if (!c.ok) {
        this.regexNote.textContent = c.message;
        this.regexNote.classList.add('is-error');
      } else
        this.regexNote.textContent = c.slow
          ? 'This pattern may be slow on long pages (it repeats inside a repeat). The search stops it if it takes too long.'
          : 'A regular expression, as JavaScript writes them.';
    };
    regexInput.addEventListener('input', () => {
      this.set('regex', regexInput.value);
      validate();
    });
    regexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !this.running) void this.search();
    });
    const regexBox = this.check(
      'Custom pattern',
      () => this.find.regexOn,
      (on) => {
        this.set('regexOn', on);
        regexRow.hidden = !on;
        validate();
        if (on) regexInput.focus();
      },
      'A regular expression of your own'
    );
    validate();
    this.modeBody.replaceChildren(
      el('div', { class: 'rf-patterns' }, ...boxes, regexBox, regexRow)
    );
  }

  /** What the panel says to look for */
  private spec(): FindSpec {
    const f = this.find;
    const base = {
      wholeWords: f.wholeWords,
      caseSensitive: f.caseSensitive,
      ignoreAccents: f.ignoreAccents,
    };
    if (f.mode === 'phrase') return { ...base, terms: [f.phrase] };
    if (f.mode === 'list') return { ...base, terms: parseWordList(f.list) };
    return {
      ...base,
      patterns: f.patterns,
      regex: f.regexOn ? f.regex : undefined,
    };
  }

  private progress(text: string, percent?: number) {
    this.progressLabel.textContent = text;
    this.progressBar.style.width = percent === undefined ? '' : `${percent}%`;
  }

  async search(): Promise<void> {
    if (this.running) return;
    const hooks = redactHooks();
    const c = compileSpec(this.spec());
    this.error = '';
    this.notes = [];
    if (!c.ok) {
      // (the last results go: they'd read as this search's)
      this.rows = [];
      this.status = '';
      this.error =
        this.find.mode === 'patterns' && c.message === 'Nothing to look for.'
          ? 'Pick a pattern to look for.'
          : c.message === 'Nothing to look for.'
            ? this.find.mode === 'list'
              ? 'Add words or phrases to look for.'
              : 'Type a word or phrase to look for.'
            : c.message;
      this.drawResults();
      return;
    }
    const all = this.find.scope === 'all' && (hooks?.docs().length ?? 0) > 1;
    const targets = all
      ? (hooks?.docs() ?? [])
      : [{ tabId: this.host.tabId, name: this.host.docName() }];
    const v = this.host.viewer;
    const work = targets
      .map((t) => ({
        ...t,
        ed: v.engineDoc(t.tabId),
        docId: v.docIdOf(t.tabId) ?? '',
      }))
      .filter((t) => t.ed && t.docId);
    const totalPages = work.reduce((n, t) => n + t.ed!.doc.pages.length, 0);
    this.running = true;
    this.stopAsked = false;
    this.rows = [];
    this.shown = SHOW_STEP;
    this.status = '';
    this.searchBtn.classList.add('is-busy');
    this.searchBtn.setAttribute('aria-busy', 'true');
    this.stopBtn.hidden = false;
    this.stopBtn.disabled = false;
    this.drawResults();
    let done = 0;
    let stopped = false;
    let over = 0;
    const textless: string[] = [];
    const stampedScans: string[] = [];
    const capped: string[] = [];
    let changed = 0;
    const finder = new PageFinder(c.compiled);
    const partial = this.find.partial
      ? { count: this.find.partCount, from: this.find.partFrom }
      : null;
    try {
      for (const t of work) {
        if (this.stopAsked) {
          stopped = true;
          break;
        }
        const base = done;
        const res = await searchDocument({
          engine: t.ed!.engine,
          doc: t.ed!.doc,
          compiled: c.compiled,
          partial,
          finder,
          stop: () => this.stopAsked,
          onPage: (n) => {
            done = base + n;
            this.progress(
              `Searching page ${done.toLocaleString()} of ${totalPages.toLocaleString()}…`,
              (done / Math.max(1, totalPages)) * 100
            );
          },
        });
        over += res.over;
        // (replaced or closed while it was searched: what was found is
        // the old version's)
        if (v.docIdOf(t.tabId) !== t.docId) {
          changed++;
          continue;
        }
        if (res.capped.length) {
          const pages = `${res.capped.length === 1 ? 'page' : 'pages'} ${res.capped.map((p) => p + 1).join(', ')}`;
          capped.push(all ? `${t.name} ${pages}` : pages);
        }
        if (res.textless.length)
          textless.push(
            all
              ? `${t.name}: ${plural(res.textless.length, 'page')}`
              : plural(res.textless.length, 'page')
          );
        // (scans with only a stamp or a page number typed on them: their
        // words can't be found either, #116)
        if (res.littleText.length && !res.stopped) {
          const scans = await unreadScansIn(
            t.ed!,
            res.littleText,
            v.password(t.tabId)
          );
          if (scans.length)
            stampedScans.push(
              all
                ? `${t.name}: ${plural(scans.length, 'page')}`
                : plural(scans.length, 'page')
            );
        }
        const marked = markedTest(t.tabId);
        for (const f of res.found) {
          const before = marked(f);
          this.rows.push({
            tabId: t.tabId,
            docId: t.docId,
            docName: t.name,
            f,
            checked: !before,
            mark: before ? 'before' : null,
          });
        }
        if (res.stopped) {
          stopped = true;
          break;
        }
      }
    } catch (err) {
      if (err instanceof TooSlow)
        this.error = `The pattern took too long on page ${err.page + 1}, so the search stopped. Try a simpler pattern.`;
      else if (err instanceof NoWorker)
        // (a pattern of the user's isn't run on this thread: one that runs
        // away would freeze Paperwing)
        this.error =
          "Custom patterns can't be searched right now. Try again, or restart Paperwing.";
      else {
        console.error('Find text & redact: search failed', err);
        this.error = "Couldn't search the document.";
      }
    } finally {
      this.el.dataset.searchIn = finder.mode;
      finder.dispose();
      this.running = false;
      this.searchBtn.classList.remove('is-busy');
      this.searchBtn.removeAttribute('aria-busy');
      this.stopBtn.hidden = true;
      this.progress('Search');
    }
    const pages = new Set(this.rows.map((r) => `${r.tabId}:${r.f.page}`)).size;
    this.status = this.rows.length
      ? `${plural(this.rows.length, 'result')} on ${plural(pages, 'page')}${stopped ? ` (stopped after ${plural(done, 'page')})` : ''}`
      : stopped
        ? `No results in the first ${plural(done, 'page')} (stopped)`
        : 'No results';
    if (this.find.partial)
      this.notes.push(
        `Marking part of each result: ${plural(this.find.partCount, 'letter or digit', 'letters and digits')} from the ${this.find.partFrom}.`
      );
    if (over)
      this.notes.push(
        `${over.toLocaleString()} more weren't listed. Search for something narrower.`
      );
    if (capped.length)
      this.notes.push(
        `Some results weren't listed: ${capped.join('; ')} had more than can be listed (${PAGE_LIMIT.toLocaleString()} a page). Search for something narrower.`
      );
    if (changed)
      this.notes.push(
        changed === 1 && !all
          ? 'The document changed while it was searched, so its results were left out. Search again.'
          : `${plural(changed, 'document')} changed while searched, so their results were left out. Search again.`
      );
    if (textless.length)
      this.notes.push(
        `No text to search on ${textless.join(', ')}: scanned pages need Recognize text (OCR) first.`
      );
    if (stampedScans.length)
      this.notes.push(
        `Only a little typed text to search on ${stampedScans.join(', ')} (a stamp or a page number on a scan): the rest of their words are in the picture, so they need Recognize text (OCR) first.`
      );
    this.drawResults();
  }

  /** The results: a count, Check all / Uncheck all, the list by page, and
   *  the button that marks the checked ones */
  private drawResults() {
    const out: Node[] = [];
    if (this.error)
      out.push(el('p', { class: 'rf-error', role: 'alert' }, this.error));
    if (this.status)
      out.push(el('p', { class: 'rf-summary', role: 'status' }, this.status));
    for (const n of this.notes)
      out.push(el('p', { class: 'tp-hint rf-note' }, n));
    const open = this.rows.filter((r) => !r.mark && !r.applied);
    if (this.rows.length) {
      const checkAll = el(
        'button',
        { type: 'button', class: 'rf-link' },
        'Check all'
      );
      checkAll.addEventListener('click', () => {
        for (const r of open) r.checked = true;
        this.drawResults();
      });
      const uncheckAll = el(
        'button',
        { type: 'button', class: 'rf-link' },
        'Uncheck all'
      );
      uncheckAll.addEventListener('click', () => {
        for (const r of open) r.checked = false;
        this.drawResults();
      });
      checkAll.disabled = !open.length;
      uncheckAll.disabled = !open.length;
      out.push(el('div', { class: 'rf-bulk' }, checkAll, uncheckAll));

      const list = el('div', {
        class: 'rf-list',
        role: 'list',
        'aria-label': 'Results',
      });
      const multi = new Set(this.rows.map((r) => r.tabId)).size > 1;
      let lastDoc = '';
      let lastPage = '';
      let group: HTMLElement | null = null;
      for (const r of this.rows.slice(0, this.shown)) {
        if (multi && r.tabId !== lastDoc) {
          list.append(el('h4', { class: 'rf-doc' }, r.docName));
          lastDoc = r.tabId;
          lastPage = '';
        }
        const key = `${r.tabId}:${r.f.page}`;
        if (key !== lastPage) {
          lastPage = key;
          const n = this.rows.filter(
            (x) => x.tabId === r.tabId && x.f.page === r.f.page
          ).length;
          group = el('div', {
            class: 'rf-page',
            role: 'group',
            'aria-label': `Page ${r.f.page + 1}`,
          });
          group.append(
            el(
              'div',
              { class: 'rf-page-head' },
              el('span', {}, `Page ${r.f.page + 1}`),
              el('span', { class: 'rf-page-count' }, String(n))
            )
          );
          list.append(group);
        }
        group!.append(this.row(r));
      }
      out.push(list);
      if (this.rows.length > this.shown) {
        const more = el(
          'button',
          { type: 'button', class: 'pill-btn rf-more' },
          `Show more (${(this.rows.length - this.shown).toLocaleString()} left)`
        );
        more.addEventListener('click', () => {
          this.shown += SHOW_STEP;
          this.drawResults();
        });
        out.push(more);
      }
      const checked = open.filter((r) => r.checked).length;
      const mark = el(
        'button',
        { type: 'button', class: 'accent-btn rf-mark' },
        checked
          ? `Mark ${plural(checked, 'result')} for redaction`
          : 'Mark checked results'
      );
      mark.disabled = !checked;
      mark.addEventListener('click', () => this.markChecked());
      out.push(mark);
    }
    this.resultsEl.replaceChildren(...out);
    this.syncHighlights();
  }

  /* -- the results on the pages ----------------------------------- */

  /** Is a result highlighted on its page (checked, and not marked yet:
   *  a mark shows it from then on)? */
  private static lit(r: Row): boolean {
    return r.checked && !r.mark && !r.applied;
  }

  /**
   * The results' highlights, as the list is now: the checked ones lightly,
   * the one last clicked more. A layer set for each document with results
   * (drawn while it's shown); none once the results are gone.
   */
  private syncHighlights() {
    const v = this.host.viewer;
    this.lit.clear();
    if (this.active && !this.rows.includes(this.active)) this.active = null;
    for (const r of this.rows) {
      if (!RedactTool.lit(r) && r !== this.active) continue;
      // (an older version's results: not on these pages)
      if (v.docIdOf(r.tabId) !== r.docId) continue;
      let pages = this.lit.get(r.tabId);
      if (!pages) this.lit.set(r.tabId, (pages = new Map()));
      const list = pages.get(r.f.page) ?? [];
      list.push(r);
      pages.set(r.f.page, list);
    }
    for (const [tabId, o] of this.overlays)
      if (!this.lit.has(tabId)) {
        o.destroy();
        this.overlays.delete(tabId);
      }
    for (const tabId of this.lit.keys()) {
      const had = this.overlays.get(tabId);
      if (had) {
        had.refresh();
        continue;
      }
      this.overlays.set(
        tabId,
        new PageOverlay(v, tabId, {
          className: 'rf-hl-layer',
          css: HIGHLIGHT_CSS,
          draw: (page) => this.drawHighlights(tabId, page),
        })
      );
    }
  }

  private drawHighlights(tabId: string, page: OverlayPage) {
    const rows = this.lit.get(tabId)?.get(page.index) ?? [];
    const k = page.scale;
    const boxes: HTMLElement[] = [];
    for (const r of rows) {
      const active = r === this.active;
      // (the one clicked is shown even unchecked, but not once marked:
      // its mark is selected instead)
      if (!RedactTool.lit(r) && !(active && !r.mark && !r.applied)) continue;
      for (const b of r.f.rects?.length ? r.f.rects : [r.f.rect]) {
        const d = document.createElement('div');
        d.className = `rf-hl${active ? ' is-active' : ''}`;
        d.style.left = `${b.origin.x * k}px`;
        d.style.top = `${b.origin.y * k}px`;
        d.style.width = `${b.size.width * k}px`;
        d.style.height = `${b.size.height * k}px`;
        boxes.push(d);
      }
    }
    page.layer.replaceChildren(...boxes);
  }

  private row(r: Row): HTMLElement {
    const id = `rf-${++uid}`;
    const box = el('input', { type: 'checkbox', id });
    box.checked = r.checked && !r.mark && !r.applied;
    box.disabled = !!r.mark || !!r.applied;
    box.addEventListener('change', () => {
      r.checked = box.checked;
      this.syncHighlights();
      const mark = this.resultsEl.querySelector<HTMLButtonElement>('.rf-mark');
      const n = this.rows.filter(
        (x) => !x.mark && !x.applied && x.checked
      ).length;
      if (mark) {
        mark.disabled = !n;
        mark.textContent = n
          ? `Mark ${plural(n, 'result')} for redaction`
          : 'Mark checked results';
      }
    });
    const show = el(
      'button',
      {
        type: 'button',
        class: 'rf-snip',
        title: 'Show it on the page',
        'aria-describedby': id,
      },
      el('span', { class: 'rf-ctx' }, r.f.before),
      el('mark', {}, r.f.text),
      el('span', { class: 'rf-ctx' }, r.f.after)
    );
    show.addEventListener('click', () => this.reveal(r));
    const tag = r.applied
      ? el('span', { class: 'rf-tag' }, 'Applied')
      : r.mark
        ? el('span', { class: 'rf-tag' }, 'Marked')
        : null;
    const rowEl = el(
      'div',
      {
        class: `rf-row${r.mark || r.applied ? ' is-marked' : ''}${r === this.active ? ' is-active' : ''}`,
        role: 'listitem',
      },
      el(
        'label',
        { class: 'rf-box', for: id, 'aria-label': `Result: ${r.f.text}` },
        box
      ),
      show,
      tag
    );
    this.rowEls.set(r, rowEl);
    return rowEl;
  }

  /** Shows a result on its page (bringing its tab to the front),
   *  scrolled into view and highlighted; a marked one's mark selected */
  private reveal(r: Row) {
    const hooks = redactHooks();
    const v = this.host.viewer;
    if (r.tabId !== this.host.tabId && hooks) hooks.show(r.tabId, r.f.page + 1);
    this.active = r;
    for (const row of this.resultsEl.querySelectorAll('.rf-row.is-active'))
      row.classList.remove('is-active');
    this.rowEls.get(r)?.classList.add('is-active');
    this.syncHighlights();
    // (the find's middle, a third of the way down the view)
    const b = r.f.rect;
    const at = {
      x: b.origin.x + b.size.width / 2,
      y: b.origin.y + b.size.height / 2,
    };
    try {
      const id = v.docIdOf(r.tabId);
      if (!id || r.docId !== id) throw new Error('replaced');
      v.cap('scroll')
        .forDocument(id)
        .scrollToPage({
          pageNumber: r.f.page + 1,
          pageCoordinates: at,
          alignX: 50,
          alignY: 33,
          behavior: 'instant',
        });
    } catch {
      if (r.tabId === this.host.tabId) this.host.goToPage(r.f.page + 1);
    }
    if (r.mark && r.mark !== 'before')
      try {
        this.scope(r.tabId)?.selectPending(r.f.page, r.mark);
      } catch {
        /* gone since */
      }
  }

  private markChecked() {
    const todo = this.rows.filter((r) => r.checked && !r.mark && !r.applied);
    if (!todo.length) return;
    const byTab = new Map<string, Row[]>();
    for (const r of todo) {
      const list = byTab.get(r.tabId) ?? [];
      list.push(r);
      byTab.set(r.tabId, list);
    }
    let marked = 0;
    for (const [tabId, list] of byTab) {
      // (results of an older version, or a closed tab: never marked on
      // pages they no longer fit)
      if (this.host.viewer.docIdOf(tabId) !== list[0].docId) {
        this.docGone(tabId, !this.host.viewer.docIdOf(tabId));
        continue;
      }
      const ids = markFound(
        tabId,
        list.map((r) => r.f),
        this.props
      );
      ids.forEach((mid, i) => {
        list[i].mark = mid;
        list[i].undone = undefined;
      });
      marked += ids.length;
      if (tabId === this.host.tabId) showRedactionsPanel(tabId);
    }
    if (marked)
      this.host.toast(
        `Marked ${plural(marked, 'result')} for redaction. Apply the marks to remove them.`
      );
    this.drawResults();
    this.syncApply();
  }

  /* -- Redaction properties --------------------------------------- */

  private setProp<K extends keyof RedactProps>(key: K, value: RedactProps[K]) {
    this.props[key] = value;
    saveProps(this.props);
    this.applyDefaults();
    this.drawOverlay();
    this.restyleSelected();
  }

  /** The mark selected on the page (one waiting to be applied), if any */
  private selectedMark(): { page: number; id: string } | null {
    try {
      const sel = this.scope()?.getState?.()?.selected;
      if (!sel?.id) return null;
      return pendingMarks(this.host.tabId).some((m) => m.id === sel.id)
        ? { page: sel.page, id: sel.id }
        : null;
    } catch {
      return null;
    }
  }

  private restyleTimer: ReturnType<typeof setTimeout> | undefined;

  /** The selected mark takes the properties too: one step Ctrl+Z
   *  undoes, once they've settled (a colour dragged about is one change,
   *  not dozens) */
  private restyleSelected() {
    clearTimeout(this.restyleTimer);
    const sel = this.selectedMark();
    if (sel) this.restyleTimer = setTimeout(() => this.restyle(sel), 250);
  }

  private restyle(sel: { page: number; id: string }) {
    this.restyleTimer = undefined;
    // (deselected, removed or applied meanwhile)
    if (!pendingMarks(this.host.tabId).some((m) => m.id === sel.id)) return;
    if (!sel) return;
    const v = this.host.viewer;
    const id = v.docIdOf(this.host.tabId);
    if (!id) return;
    try {
      const annots = v.cap('annotation').forDocument(id);
      const a = annots.getAnnotationById?.(sel.id)?.object;
      if (!a?.rect) return;
      annots.updateAnnotation(
        sel.page,
        sel.id,
        markFields(this.props, a.rect, a.segmentRects ?? [])
      );
    } catch (err) {
      console.error('Redaction properties: changing the mark failed', err);
    }
  }

  private renderProps(): HTMLElement {
    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'tp-more rf-props-toggle',
        'aria-expanded': 'false',
      },
      icon('chevronRight', 14),
      'Redaction properties'
    );
    this.overlayBody = el('div', { class: 'rf-overlay' });
    const noFill = this.check(
      'No fill colour',
      () => !this.props.fill,
      (on) => {
        this.setProp('fill', on ? '' : '#000000');
        fill.replaceWith((fill = this.fillField()));
      },
      'The area is left blank.'
    );
    let fill = this.fillField();
    const useAll = el(
      'button',
      { type: 'button', class: 'pill-btn rf-use-all' },
      'Use for all marks'
    );
    useAll.addEventListener('click', () => this.useForAll());
    this.propsBody = el(
      'div',
      { class: 'tp-more-body rf-props' },
      el('h3', { class: 'tp-group-title' }, 'Redacted area'),
      fill,
      noFill,
      this.check(
        'Use overlay text',
        () => this.props.overlay,
        (on) => this.setProp('overlay', on),
        'Words drawn on each redaction, like "Redacted" or a redaction code.'
      ),
      this.overlayBody,
      el('h3', { class: 'tp-group-title' }, 'Marks before they’re applied'),
      this.colorField(
        'Outline colour',
        () => this.props.outline,
        (c) => this.setProp('outline', c)
      ),
      el(
        'small',
        { class: 'tp-hint' },
        'New marks get these properties, and so does the mark selected on the page. Point at a mark to see how it will look once applied. Use for all marks to change every mark.'
      ),
      useAll
    );
    this.propsBody.hidden = true;
    toggle.addEventListener('click', () => {
      this.propsBody.hidden = !this.propsBody.hidden;
      toggle.setAttribute('aria-expanded', String(!this.propsBody.hidden));
    });
    this.drawOverlay();
    return el('div', { class: 'tp-group' }, toggle, this.propsBody);
  }

  private fillField() {
    const f = this.colorField(
      'Fill colour',
      () => this.props.fill,
      (c) => this.setProp('fill', c)
    );
    f.hidden = !this.props.fill;
    return f;
  }

  private drawOverlay() {
    if (!this.overlayBody) return;
    const p = this.props;
    if (!p.overlay) {
      this.overlayBody.replaceChildren();
      return;
    }
    // (drawn once per change of kind or code set; typing keeps its field)
    const key = `${p.overlayKind}:${p.codeSet}:${p.autoSize}`;
    if (
      this.overlayBody.dataset.key === key &&
      this.overlayBody.childElementCount
    )
      return;
    this.overlayBody.dataset.key = key;
    const kind = this.seg<'custom' | 'code'>(
      'Overlay text',
      [
        { value: 'custom', label: 'Custom text' },
        { value: 'code', label: 'Redaction code' },
      ],
      () => p.overlayKind,
      (k) => this.setProp('overlayKind', k)
    );
    const parts: HTMLElement[] = [kind];
    if (p.overlayKind === 'custom') {
      const id = `rf-${++uid}`;
      const input = el('input', {
        class: 'pref-select tp-control tp-text',
        id,
        placeholder: 'e.g. Redacted',
        maxlength: '200',
        'aria-label': 'Custom text',
      });
      input.value = p.text;
      input.addEventListener('input', () => {
        this.props.text = input.value;
        saveProps(this.props);
        this.applyDefaults();
      });
      // (the selected mark once typing's done: one step, not one a letter)
      input.addEventListener('change', () => this.restyleSelected());
      parts.push(el('div', { class: 'tp-field' }, input));
    } else {
      const set = CODE_SETS.find((s) => s.id === p.codeSet) ?? CODE_SETS[0];
      parts.push(
        this.select(
          'Code set',
          CODE_SETS.map((s) => ({ value: s.id, label: s.name })),
          () => p.codeSet,
          (id) => {
            const next = CODE_SETS.find((s) => s.id === id) ?? CODE_SETS[0];
            this.props.code = next.codes[0];
            this.setProp('codeSet', next.id);
          }
        ),
        this.select(
          'Code',
          set.codes.map((c) => ({ value: c, label: c })),
          () => p.code,
          (c) => this.setProp('code', c)
        )
      );
    }
    parts.push(
      this.select(
        'Font',
        [
          { value: 'helvetica', label: 'Helvetica' },
          { value: 'times', label: 'Times' },
          { value: 'courier', label: 'Courier' },
        ],
        () => p.font,
        (f) => this.setProp('font', f as RedactProps['font'])
      ),
      this.check(
        'Auto-size text',
        () => p.autoSize,
        (on) => this.setProp('autoSize', on),
        'Fits the text to each redaction.'
      )
    );
    if (!p.autoSize) {
      const id = `rf-${++uid}`;
      const size = el('input', {
        class: 'pref-select tp-control tp-number',
        type: 'number',
        id,
        min: '4',
        max: '72',
        step: '0.5',
      });
      size.value = String(p.fontSize);
      size.addEventListener('change', () => {
        const n = Math.min(72, Math.max(4, Number(size.value) || 10));
        size.value = String(n);
        this.setProp('fontSize', n);
      });
      parts.push(
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: id }, 'Font size'),
          el(
            'span',
            { class: 'tp-unit-row' },
            size,
            el('span', { class: 'tp-unit' }, 'pt')
          )
        )
      );
    }
    parts.push(
      this.colorField(
        'Font colour',
        () => p.fontColor,
        (c) => this.setProp('fontColor', c)
      ),
      this.check(
        'Repeat overlay text',
        () => p.repeat,
        (on) => this.setProp('repeat', on),
        'Fills the redaction with the text.'
      ),
      this.seg<RedactProps['align']>(
        'Alignment',
        [
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Centre' },
          { value: 'right', label: 'Right' },
        ],
        () => p.align,
        (a) => this.setProp('align', a)
      )
    );
    this.overlayBody.replaceChildren(...parts);
  }

  /** The properties put on every mark waiting to be applied */
  private useForAll() {
    const v = this.host.viewer;
    const id = v.docIdOf(this.host.tabId);
    if (!id) return;
    const marks = pendingMarks(this.host.tabId);
    if (!marks.length) {
      this.host.toast('There are no marks to change.');
      return;
    }
    const annots = v.cap('annotation').forDocument(id);
    const history = v.cap('history').forDocument(id);
    history.beginTransaction?.();
    try {
      for (const m of marks) {
        const a = annots.getAnnotationById?.(m.id)?.object;
        if (!a?.rect) continue;
        annots.updateAnnotation(
          m.page,
          m.id,
          markFields(this.props, a.rect, a.segmentRects ?? [])
        );
      }
    } finally {
      history.endTransaction?.('annotations');
    }
    this.host.toast(`Changed ${plural(marks.length, 'mark')}`);
  }

  dispose() {
    clearTimeout(this.restyleTimer);
    for (const off of this.offs) off();
    for (const o of this.overlays.values()) o.destroy();
    this.overlays.clear();
    this.stopAsked = true;
    // (marks stay, and so does the Redactions panel: they're the document's)
    this.redactMode(false);
  }
}

const tool: CustomTool = {
  id: 'redact',
  mount(host: CustomToolHost): MountedTool {
    const inst = new RedactTool(host);
    return { el: inst.el, dispose: () => inst.dispose() };
  },
};

export default tool;
