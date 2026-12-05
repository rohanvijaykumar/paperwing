/**
 * Edit bookmarks (BentoPDF's bookmark tool, src/pages/bookmark.html,
 * logic/bookmark-pdf.ts), on Paperwing's viewer: the right Bookmarks panel
 * in edit mode, with the document's bookmarks always loaded. Every change
 * goes into the open document as it's made (one Ctrl+Z step each), so there
 * is no Save button. Where things go: review/tool-audit/PLACEMENT.md, "Edit
 * bookmarks (`bookmark`)".
 *
 * - Panel: search, a title field + Add (top level, the page shown), Expand
 *   all / Collapse all, the ⋯ menu (Import CSV / JSON, Export CSV / JSON,
 *   Delete all); the tree (click goes to the bookmark, Ctrl/Shift-click
 *   select several, drag to move or nest, keys below); the selected
 *   bookmark's properties (title, colour, style, a set spot).
 * - On the page: the spot's marker, and picking a spot by clicking.
 * - Keys in the tree: arrows move, Shift+arrows select, Alt+Up/Down move
 *   the bookmark among its siblings, Alt+Right/Left nest it under the one
 *   above / take it out a level, Enter goes to it, F2 edits it, + adds a
 *   child, Delete deletes, Ctrl+A selects all.
 */
import './bookmark.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import { colorPicker, normalizeHex } from '../../color-picker';
import { HEX_COLOR_MAP } from '../../../js/types/bookmark-pdf-type';
import {
  NAMED_COLORS,
  cleanTitle,
  cloneTree,
  countAll,
  hasSpot,
  makeBookmark,
  parseCSV,
  parseJSON,
  readOutline,
  toCSV,
  toJSON,
  walk,
  writeOutline,
  type Bookmark,
  type PageBox,
} from './bookmark-outline';

const PANEL = 'bookmarks';
const sessions = new Map<string, BookmarkSession>();

registerSidePanel({
  id: PANEL,
  label: 'Bookmarks',
  replaces: 'sidebar-panel:outline',
  icon: 'bookmark',
  width: 320,
  available: (tabId) => sessions.has(tabId),
  render: (tabId) => {
    const s = sessions.get(tabId);
    // (the left panel's "Show the Bookmarks panel" goes)
    if (s) queueMicrotask(() => s.drawLeft());
    return s?.root ?? el('div');
  },
  actions: (tabId) => sessions.get(tabId)?.headActions() ?? [],
  onClose: (tabId) => {
    const s = sessions.get(tabId);
    s?.stopPick();
    if (s) queueMicrotask(() => s.drawLeft());
  },
});

const COLOR_LABELS: Record<string, string> = {
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  yellow: 'Yellow',
  purple: 'Purple',
};
const STYLES: { value: string; label: string }[] = [
  { value: '', label: 'Normal' },
  { value: 'bold', label: 'Bold' },
  { value: 'italic', label: 'Italic' },
  { value: 'bold-italic', label: 'Bold & italic' },
];
const ZOOMS: { value: string; label: string }[] = [
  { value: '', label: 'Inherit' },
  { value: '0', label: 'Fit page' },
  ...['50', '75', '100', '125', '150', '200'].map((z) => ({
    value: z,
    label: `${z}%`,
  })),
];

/** On the pages: the spot a bookmark goes to */
const OVERLAY_CSS = `
.bm-overlay .bm-mark { position: absolute; width: 20px; height: 20px;
  margin: -10px 0 0 -10px; border: 2px solid var(--accent, #3b63fb);
  border-radius: 50%; box-sizing: border-box; pointer-events: none;
  box-shadow: 0 0 0 2px rgb(255 255 255 / 0.85); }
.bm-overlay .bm-mark::after { content: ''; position: absolute; left: 50%;
  top: 50%; width: 4px; height: 4px; margin: -2px 0 0 -2px;
  border-radius: 50%; background: var(--accent, #3b63fb); }
.bm-overlay .bm-line { position: absolute; pointer-events: none;
  border: 0 dashed var(--accent, #3b63fb); }
.bm-overlay .bm-line.is-h { left: 0; right: 0; border-top-width: 2px; }
.bm-overlay .bm-line.is-v { top: 0; bottom: 0; border-left-width: 2px; }
`;

interface Loc {
  node: Bookmark;
  parent: Bookmark | null;
  list: Bookmark[];
  index: number;
}

interface MenuItem {
  label?: string;
  icon?: IconName;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
}

/** Closes the popover the element is in (host.popover has no close) */
function closePopover(from: HTMLElement) {
  if (from.closest('.popover'))
    document.body.dispatchEvent(new PointerEvent('pointerdown'));
}

/** A menu in a popover, in the app's menu look */
function showMenu(
  host: CustomToolHost,
  anchor: HTMLElement,
  items: MenuItem[]
) {
  const list = el('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (it.divider) {
      list.append(el('div', { class: 'menu-div' }));
      continue;
    }
    const b = el(
      'button',
      {
        type: 'button',
        class: 'menu-item',
        role: 'menuitem',
        disabled: it.disabled,
      },
      el('span', { class: 'mi-icon' }, it.icon ? icon(it.icon, 16) : null),
      el('span', { class: 'mi-label' }, it.label ?? '')
    );
    b.addEventListener('click', () => {
      closePopover(b);
      it.onClick?.();
    });
    list.append(b);
  }
  const entries = () =>
    [...list.querySelectorAll<HTMLButtonElement>('.menu-item')].filter(
      (b) => !b.disabled
    );
  list.addEventListener('keydown', (e) => {
    const all = entries();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'ArrowDown'
        ? all[(i + 1) % all.length]
        : e.key === 'ArrowUp'
          ? all[(i - 1 + all.length) % all.length]
          : e.key === 'Home'
            ? all[0]
            : e.key === 'End'
              ? all[all.length - 1]
              : null;
    if (next) {
      e.preventDefault();
      next.focus();
    }
  });
  host.popover(anchor, list);
  if (anchor.matches(':focus-visible')) entries()[0]?.focus();
}

function iconButton(
  name: IconName,
  label: string,
  onClick: (e: MouseEvent) => void,
  cls = 'tb-btn'
): HTMLButtonElement {
  const b = el(
    'button',
    { type: 'button', class: cls, title: label, 'aria-label': label },
    icon(name, 16)
  );
  b.addEventListener('click', onClick);
  return b;
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || !!t.closest('input, textarea, select'));

class BookmarkSession {
  readonly tabId: string;
  readonly root: HTMLElement;
  tree: Bookmark[] = [];
  private boxes: PageBox[] = [];
  private state: 'loading' | 'ready' | 'error' | 'locked' = 'loading';
  private selected = new Set<number>();
  private anchor: number | null = null;
  private focusId: number | null = null;
  private query = '';
  private addingUnder: number | null = null;
  /** Bookmarks whose "Go to a set spot" is on without a spot yet */
  private spotOpen = new Set<number>();
  private picking: number | null = null;
  private flash: number | null = null;
  private flashTimer = 0;
  private applying = false;
  private queued: string | null = null;
  private debounce = 0;
  private loadToken = 0;
  private dragId: number | null = null;
  private propsKey = '';
  private disposed = false;
  private offs: (() => void)[] = [];
  private overlay: PageOverlay;
  private banner: HTMLElement | null = null;
  private treeEl: HTMLUListElement;
  private statusEl: HTMLElement;
  private barEl: HTMLElement;
  private propsEl: HTMLElement;
  private searchInput: HTMLInputElement;
  private addInput: HTMLInputElement;
  private addBtn: HTMLButtonElement;
  /** The left panel (drawLeft): the count, the file actions and the keys */
  readonly left: HTMLElement = el('div', { class: 'tp-body bm-left' });

  constructor(private host: CustomToolHost) {
    this.tabId = host.tabId;
    this.searchInput = el('input', {
      type: 'search',
      class: 'dlg-input bm-search',
      placeholder: 'Search bookmarks',
      'aria-label': 'Search bookmarks',
      autocomplete: 'off',
    });
    this.searchInput.addEventListener('input', () => {
      this.query = this.searchInput.value.trim().toLowerCase();
      this.drawTree();
    });
    this.addInput = el('input', {
      type: 'text',
      class: 'dlg-input',
      placeholder: 'Bookmark title',
      'aria-label': 'New bookmark title',
      autocomplete: 'off',
    });
    this.addBtn = el(
      'button',
      { type: 'button', class: 'pill-btn bm-add-btn', disabled: true },
      'Add'
    );
    this.addInput.addEventListener('input', () => {
      this.addBtn.disabled = !this.addInput.value.trim();
    });
    this.addInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.addTop();
      }
    });
    this.addBtn.addEventListener('click', () => this.addTop());
    this.statusEl = el('p', { class: 'bm-status', role: 'status' });
    this.barEl = el('div', { class: 'bm-bar', hidden: true });
    this.treeEl = el('ul', {
      class: 'bm-tree',
      role: 'tree',
      'aria-label': 'Bookmarks',
      'aria-multiselectable': 'true',
    });
    this.propsEl = el('section', {
      class: 'bm-props',
      'aria-label': 'Selected bookmark',
      hidden: true,
    });
    this.root = el(
      'div',
      { class: 'bm' },
      el(
        'div',
        { class: 'bm-tools' },
        this.searchInput,
        el('div', { class: 'bm-add' }, this.addInput, this.addBtn)
      ),
      this.barEl,
      this.statusEl,
      this.treeEl,
      this.propsEl
    );
    this.treeEl.addEventListener('keydown', (e) => this.onTreeKey(e));
    this.wireDrag();
    this.overlay = new PageOverlay(host.viewer, this.tabId, {
      className: 'bm-overlay',
      css: OVERLAY_CSS,
      draw: (p) => this.drawPage(p),
    });
    this.offs.push(
      host.onDocChanged(() => {
        // (our own change is already what the panel shows)
        if (!this.applying) void this.load();
      }),
      host.onPage((page) => {
        this.addBtn.title = `Add to page ${page}`;
      })
    );
    this.addBtn.title = `Add to page ${host.currentPage()}`;
    this.drawAll();
  }

  /* The document --------------------------------------------------------- */

  async load(): Promise<void> {
    const token = ++this.loadToken;
    const selPaths = [...this.selected]
      .map((id) => this.pathOf(id))
      .filter((p): p is number[] => !!p);
    const focusPath = this.focusId !== null ? this.pathOf(this.focusId) : null;
    if (this.state !== 'ready') {
      this.state = 'loading';
      this.drawAll();
    }
    const bytes = await this.host.exportDoc();
    if (token !== this.loadToken || this.disposed) return;
    if (!bytes) {
      this.state = 'error';
      this.drawAll(true);
      return;
    }
    try {
      const { tree, boxes } = await readOutline(bytes);
      if (token !== this.loadToken || this.disposed) return;
      this.tree = tree;
      this.boxes = boxes;
      this.state = 'ready';
      // The same places stay selected (Undo gives back the same tree)
      this.selected = new Set(
        selPaths
          .map((p) => this.nodeAt(p)?.id)
          .filter((id): id is number => id !== undefined)
      );
      this.focusId = (focusPath && this.nodeAt(focusPath)?.id) ?? null;
      this.spotOpen.clear();
    } catch (err) {
      if (token !== this.loadToken || this.disposed) return;
      console.error(err);
      this.state = /encrypt/i.test(String(err)) ? 'locked' : 'error';
      if (this.state === 'error')
        this.host.error("Couldn't read the bookmarks.");
    }
    this.drawAll(true);
  }

  /**
   * Puts the tree into the document: one Undo step. Changes made while one
   * is going in follow in the next.
   */
  commit(done = ''): void {
    clearTimeout(this.debounce);
    this.debounce = 0;
    if (this.state !== 'ready') return;
    if (this.applying) {
      this.queued = done || this.queued || '';
      return;
    }
    void this.run(done);
  }

  /** A change that comes in many small steps (the colour picker) */
  private commitSoon(): void {
    clearTimeout(this.debounce);
    this.debounce = window.setTimeout(() => this.commit(), 600);
  }

  private async run(done: string): Promise<void> {
    this.applying = true;
    const tree = cloneTree(this.tree);
    let ok = false;
    try {
      ok = await this.host.apply(
        (bytes) => writeOutline(bytes, tree),
        done,
        "Couldn't change the bookmarks"
      );
    } catch (err) {
      console.error(err);
    } finally {
      this.applying = false;
    }
    if (!ok) {
      // Back in step with the document
      this.queued = null;
      if (!this.disposed) await this.load();
      return;
    }
    if (this.queued !== null) {
      const next = this.queued;
      this.queued = null;
      void this.run(next);
    }
  }

  /* The tree --------------------------------------------------------------- */

  private locate(
    id: number,
    list: Bookmark[] = this.tree,
    parent: Bookmark | null = null
  ): Loc | null {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      if (node.id === id) return { node, parent, list, index: i };
      const hit = this.locate(id, node.children, node);
      if (hit) return hit;
    }
    return null;
  }

  private pathOf(id: number): number[] | null {
    const find = (list: Bookmark[], path: number[]): number[] | null => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return [...path, i];
        const hit = find(list[i].children, [...path, i]);
        if (hit) return hit;
      }
      return null;
    };
    return find(this.tree, []);
  }

  private nodeAt(path: number[]): Bookmark | undefined {
    let list = this.tree;
    let node: Bookmark | undefined;
    for (const i of path) {
      node = list[i];
      if (!node) return undefined;
      list = node.children;
    }
    return node;
  }

  /** `inner` is `outer` or inside it */
  private within(outer: number, inner: number): boolean {
    const loc = this.locate(outer);
    if (!loc) return false;
    if (outer === inner) return true;
    let found = false;
    walk(loc.node.children, (b) => {
      if (b.id === inner) found = true;
    });
    return found;
  }

  private matches(b: Bookmark): boolean {
    return !this.query || b.title.toLowerCase().includes(this.query);
  }

  private subtreeMatches(b: Bookmark): boolean {
    return this.matches(b) || b.children.some((c) => this.subtreeMatches(c));
  }

  /** Listed open: as the document has it, or to show a match inside */
  private isOpen(b: Bookmark): boolean {
    if (!b.children.length) return false;
    if (this.query && b.children.some((c) => this.subtreeMatches(c)))
      return true;
    return b.open !== false;
  }

  /** As BentoPDF's search: the top-level bookmarks with a match in them */
  private shownTop(): Bookmark[] {
    return this.query
      ? this.tree.filter((b) => this.subtreeMatches(b))
      : this.tree;
  }

  /** The rows listed, in order */
  private visibleIds(): number[] {
    const out: number[] = [];
    const add = (list: Bookmark[]) => {
      for (const b of list) {
        out.push(b.id);
        if (this.isOpen(b)) add(b.children);
      }
    };
    add(this.shownTop());
    return out;
  }

  /* Drawing --------------------------------------------------------------- */

  private drawAll(forceProps = false): void {
    if (this.disposed) return;
    this.drawTree();
    this.drawBar();
    this.drawProps(forceProps);
    this.overlay.refresh();
    this.drawLeft();
  }

  /** The left panel: what the document has, what can be done with all of
   *  it (the ⋯ menu's actions, shown), and how the tree is worked */
  drawLeft(): void {
    if (this.disposed) return;
    const ready = this.state === 'ready';
    const n = countAll(this.tree);
    const status =
      this.state === 'loading'
        ? 'Reading the bookmarks\u2026'
        : this.state === 'locked'
          ? 'This PDF is locked. Unlock it to edit its bookmarks.'
          : this.state === 'error'
            ? "Couldn't read the bookmarks."
            : n
              ? `This document has ${n} ${n === 1 ? 'bookmark' : 'bookmarks'}.`
              : 'This document has no bookmarks yet.';
    const btn = (
      label: string,
      name: IconName,
      onClick: () => void,
      disabled = false
    ) => {
      const b = el(
        'button',
        { type: 'button', class: 'pill-btn tp-add' },
        icon(name, 14),
        label
      );
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };
    const showPanel = btn('Show the Bookmarks panel', 'bookmark', () =>
      openSidePanel(this.tabId, PANEL)
    );
    const focused = this.left.contains(document.activeElement)
      ? document.activeElement?.textContent
      : null;
    this.left.replaceChildren(
      el('p', { class: 'tp-field tp-note' }, status),
      el(
        'small',
        { class: 'tp-hint bm-left-hint' },
        'Add, rename and arrange bookmarks in the Bookmarks panel on the right. Each change goes into the document as you make it; Ctrl+Z undoes it.'
      ),
      ...(openSidePanelId(this.tabId) === PANEL ? [] : [showPanel]),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Import'),
        el(
          'div',
          { class: 'bm-left-row' },
          btn('CSV\u2026', 'filePlus', () => this.importFile('csv'), !ready),
          btn('JSON\u2026', 'filePlus', () => this.importFile('json'), !ready)
        ),
        el(
          'small',
          { class: 'tp-hint' },
          'Imported bookmarks replace the ones the document has.'
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Export'),
        el(
          'div',
          { class: 'bm-left-row' },
          btn(
            'CSV\u2026',
            'download',
            () => this.exportFile('csv'),
            !ready || !n
          ),
          btn(
            'JSON\u2026',
            'download',
            () => this.exportFile('json'),
            !ready || !n
          )
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'All bookmarks'),
        el(
          'div',
          { class: 'bm-left-row' },
          btn('Expand all', 'expandAll', () => this.setOpen(true), !n),
          btn('Collapse all', 'collapseAll', () => this.setOpen(false), !n),
          btn(
            'Delete all\u2026',
            'trash',
            () => void this.deleteAll(),
            !ready || !n
          )
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Tips'),
        el(
          'ul',
          { class: 'bm-left-tips' },
          ...[
            'Drag a bookmark to move it, or onto another to nest it.',
            'Click a bookmark to go to its page; Ctrl or Shift selects several.',
            'Alt+\u2191/\u2193 moves it; Alt+\u2192/\u2190 nests it or takes it out.',
            'F2 renames, + adds a bookmark inside it, Delete deletes.',
            'Set a spot in its properties to open it at a place on the page.',
          ].map((t) => el('li', {}, t))
        )
      )
    );
    if (focused)
      [...this.left.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent === focused && !b.disabled)
        ?.focus();
  }

  private drawTree(): void {
    const ready = this.state === 'ready';
    this.searchInput.disabled = !ready;
    this.addInput.disabled = !ready;
    this.addBtn.disabled = !ready || !this.addInput.value.trim();
    const status =
      this.state === 'loading'
        ? 'Reading bookmarks…'
        : this.state === 'error'
          ? "Couldn't read the bookmarks."
          : this.state === 'locked'
            ? "Bookmarks of a password-protected PDF can't be changed here. Remove its password first (Protect ▸ Remove password)."
            : !this.tree.length
              ? 'No bookmarks yet.'
              : this.query && !this.shownTop().length
                ? 'No bookmarks match.'
                : '';
    this.statusEl.textContent = status;
    this.statusEl.hidden = !status;

    const hadFocus = this.treeEl.contains(document.activeElement);
    const rows = ready ? this.shownTop().map((b) => this.item(b, 1)) : [];
    this.treeEl.replaceChildren(...rows);
    const ids = this.visibleIds();
    if (this.focusId === null || !ids.includes(this.focusId))
      this.focusId =
        ids.find((id) => this.selected.has(id)) ?? (ids[0] as number) ?? null;
    this.rove(hadFocus);
  }

  /** The focused row is the one Tab reaches (and its buttons) */
  private rove(focus: boolean): void {
    for (const li of this.treeEl.querySelectorAll<HTMLElement>('li[data-id]')) {
      const on = Number(li.dataset.id) === this.focusId;
      li.tabIndex = on ? 0 : -1;
      for (const b of li.querySelectorAll<HTMLElement>(
        ':scope > .bm-row .bm-act'
      ))
        b.tabIndex = on ? 0 : -1;
      if (on && focus) li.focus({ preventScroll: false });
    }
  }

  private rowOf(id: number): HTMLElement | null {
    return this.treeEl.querySelector<HTMLElement>(`li[data-id="${id}"]`);
  }

  private item(b: Bookmark, level: number): HTMLElement {
    const sel = this.selected.has(b.id);
    const open = this.isOpen(b);
    const li = el('li', {
      class: 'bm-item',
      role: 'treeitem',
      'aria-level': String(level),
      'aria-selected': String(sel),
      'aria-label': b.title || 'Untitled',
      tabindex: '-1',
    });
    li.dataset.id = String(b.id);
    if (b.children.length) li.setAttribute('aria-expanded', String(open));

    const chev = b.children.length
      ? iconButton(
          'chevronRight',
          open ? 'Collapse' : 'Expand',
          (e) => {
            e.stopPropagation();
            b.open = !open;
            this.drawTree();
          },
          'bm-chev'
        )
      : el('span', { class: 'bm-chev is-none' });
    chev.tabIndex = -1;

    const title = el(
      'span',
      { class: 'bm-title' },
      b.title || el('em', { class: 'bm-untitled' }, 'Untitled')
    );
    this.styleTitle(title, b);

    const meta = b.action
      ? el(
          'span',
          {
            class: 'bm-meta',
            title:
              b.action.type === 'uri'
                ? b.action.uri
                : b.action.type === 'named'
                  ? b.action.name
                  : 'JavaScript',
          },
          icon('link', 13)
        )
      : el(
          'span',
          { class: 'bm-meta' },
          hasSpot(b) &&
            el(
              'span',
              { class: 'bm-spot', title: 'Goes to a set spot' },
              icon('crosshair', 13)
            ),
          `p. ${b.page}`
        );

    const act = (name: IconName, label: string, fn: () => void) => {
      const btn = iconButton(
        name,
        label,
        (e) => {
          e.stopPropagation();
          fn();
        },
        'bm-act'
      );
      btn.tabIndex = -1;
      return btn;
    };
    const acts = el(
      'span',
      { class: 'bm-acts' },
      act('plus', 'Add child', () => this.startChild(b.id)),
      act('pencil', 'Edit', () => this.edit(b.id)),
      act('trash', 'Delete', () => this.deleteIds([b.id]))
    );

    const row = el(
      'div',
      {
        class: `bm-row${sel ? ' is-selected' : ''}${
          this.query && this.matches(b) ? ' is-match' : ''
        }`,
        draggable: 'true',
      },
      chev,
      title,
      meta,
      acts
    );
    row.style.setProperty('--depth', String(level - 1));
    row.addEventListener('click', (e) => this.onRowClick(e, b.id));
    row.addEventListener('dblclick', (e) => {
      if ((e.target as Element).closest('button')) return;
      this.edit(b.id);
    });
    li.append(row);

    if (open || this.addingUnder === b.id) {
      const group = el('ul', { class: 'bm-group', role: 'group' });
      if (open)
        for (const c of b.children) group.append(this.item(c, level + 1));
      if (this.addingUnder === b.id) group.append(this.childField(b, level));
      li.append(group);
    }
    return li;
  }

  private styleTitle(title: HTMLElement, b: Bookmark): void {
    const c = b.color ? String(b.color) : '';
    const hex = c.startsWith('#') ? c : HEX_COLOR_MAP[c];
    title.style.color = hex ?? '';
    title.style.fontWeight = b.style?.includes('bold') ? '700' : '';
    title.style.fontStyle = b.style?.includes('italic') ? 'italic' : '';
    title.parentElement?.style.setProperty('--tint', hex ?? 'transparent');
  }

  /** "Add child": a title field under the bookmark */
  private childField(parent: Bookmark, level: number): HTMLElement {
    const input = el('input', {
      type: 'text',
      class: 'dlg-input bm-inline',
      placeholder: 'Bookmark title',
      'aria-label': `New bookmark under ${parent.title || 'Untitled'}`,
      autocomplete: 'off',
    });
    let done = false;
    const finish = (add: boolean) => {
      if (done) return;
      done = true;
      const title = cleanTitle(input.value);
      this.addingUnder = null;
      if (add && title) {
        const child = makeBookmark(title, this.host.currentPage());
        parent.children.push(child);
        parent.open = true;
        this.selected = new Set([child.id]);
        this.anchor = this.focusId = child.id;
        this.commit();
      } else this.focusId = parent.id;
      this.drawAll();
      this.rowOf(this.focusId ?? -1)?.focus();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => setTimeout(() => finish(false)));
    const row = el(
      'li',
      { class: 'bm-item is-new', role: 'none' },
      el(
        'div',
        { class: 'bm-row' },
        el('span', { class: 'bm-chev is-none' }),
        input
      )
    );
    (row.firstChild as HTMLElement).style.setProperty('--depth', String(level));
    requestAnimationFrame(() => input.focus());
    return row;
  }

  private drawBar(): void {
    const n = this.selected.size;
    this.barEl.hidden = n < 2 || this.state !== 'ready';
    if (this.barEl.hidden) return;
    const btn = (label: string, fn: (e: MouseEvent) => void, more = false) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'bm-bar-btn',
          'aria-haspopup': more ? 'menu' : undefined,
        },
        label,
        more && icon('chevronDown', 14)
      );
      b.addEventListener('click', fn);
      return b;
    };
    const ids = () => [...this.selected];
    this.barEl.replaceChildren(
      el('span', { class: 'bm-bar-count' }, `${n} selected`),
      btn('Select all', () => this.selectAll()),
      btn('Deselect all', () => {
        this.selected.clear();
        this.drawAll();
      }),
      btn(
        'Colour',
        (e) =>
          showMenu(
            this.host,
            e.currentTarget as HTMLElement,
            [null, ...NAMED_COLORS].map((c) => ({
              label: c ? COLOR_LABELS[c] : 'None',
              onClick: () => this.setMany(ids(), (b) => (b.color = c)),
            }))
          ),
        true
      ),
      btn(
        'Style',
        (e) =>
          showMenu(
            this.host,
            e.currentTarget as HTMLElement,
            STYLES.map((s) => ({
              label: s.label,
              onClick: () =>
                this.setMany(
                  ids(),
                  (b) => (b.style = (s.value || null) as Bookmark['style'])
                ),
            }))
          ),
        true
      ),
      btn('Delete', () => this.deleteIds(ids()))
    );
  }

  private setMany(ids: number[], fn: (b: Bookmark) => void): void {
    for (const id of ids) {
      const b = this.locate(id)?.node;
      if (b) fn(b);
    }
    this.commit();
    this.drawAll();
  }

  /* The selected bookmark's properties ------------------------------------ */

  private spotOn(b: Bookmark): boolean {
    return hasSpot(b) || !!b.fit || this.spotOpen.has(b.id);
  }

  private colorChoice(b: Bookmark): string {
    const c = b.color ? String(b.color) : '';
    return c.startsWith('#') ? 'custom' : NAMED_COLORS.includes(c) ? c : '';
  }

  private drawProps(force = false): void {
    const id = this.selected.size === 1 ? [...this.selected][0] : null;
    const b =
      id !== null && this.state === 'ready' ? this.locate(id)?.node : null;
    const key = b
      ? `${b.id}|${this.spotOn(b)}|${this.colorChoice(b)}|${!!b.action}`
      : '';
    if (!force && key === this.propsKey) return;
    this.propsKey = key;
    this.propsEl.hidden = !b;
    if (!b) {
      this.propsEl.replaceChildren();
      return;
    }
    const uid = `bm-${this.tabId}-${b.id}`;
    const field = (label: string, control: HTMLElement, forId?: string) =>
      el(
        'div',
        { class: 'bm-field' },
        el('label', { class: 'bm-label', for: forId }, label),
        control
      );
    const changed = () => {
      const li = this.rowOf(b.id);
      const title = li?.querySelector<HTMLElement>(
        ':scope > .bm-row .bm-title'
      );
      if (title) {
        title.textContent = b.title || 'Untitled';
        this.styleTitle(title, b);
      }
    };

    // Title
    const titleInput = el('input', {
      type: 'text',
      class: 'dlg-input',
      id: `${uid}-title`,
      autocomplete: 'off',
    });
    titleInput.value = b.title;
    titleInput.addEventListener('input', () => {
      b.title = cleanTitle(titleInput.value);
      changed();
    });
    titleInput.addEventListener('change', () => {
      b.title = cleanTitle(titleInput.value);
      titleInput.value = b.title;
      this.commit();
      this.drawTree();
    });
    titleInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      // Done renaming (F2): back to the bookmark, so the keys that move,
      // nest and delete it work again (focus was left on the page)
      e.preventDefault();
      titleInput.blur();
      this.rowOf(b.id)?.focus();
    });

    // Colour
    const colorSel = el(
      'select',
      { class: 'pref-select bm-select', id: `${uid}-color` },
      el('option', { value: '' }, 'None'),
      ...NAMED_COLORS.map((c) => el('option', { value: c }, COLOR_LABELS[c])),
      el('option', { value: 'custom' }, 'Custom…')
    );
    colorSel.value = this.colorChoice(b);
    const swatch = el('span', { class: 'bm-swatch' });
    const hexLabel = el('span', { class: 'bm-hex' });
    const custom = el(
      'button',
      {
        type: 'button',
        class: 'pref-select bm-custom',
        'aria-label': 'Custom colour',
        'aria-haspopup': 'dialog',
      },
      swatch,
      hexLabel
    );
    const showHex = () => {
      const c = String(b.color ?? '#000000');
      swatch.style.background = c;
      hexLabel.textContent = c.toUpperCase();
    };
    const openPicker = () => {
      const picker = colorPicker(String(b.color ?? '#000000'), (hex) => {
        b.color = normalizeHex(hex) ?? hex;
        showHex();
        changed();
        this.commitSoon();
      });
      this.host.popover(custom, picker);
      picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
    };
    custom.addEventListener('click', openPicker);
    colorSel.addEventListener('change', () => {
      if (colorSel.value === 'custom') {
        const c = String(b.color ?? '');
        b.color = c.startsWith('#') ? c : (HEX_COLOR_MAP[c] ?? '#000000');
      } else b.color = colorSel.value || null;
      changed();
      this.commit();
      this.drawProps();
      if (colorSel.value === 'custom') {
        // (as BentoPDF, the picker opens straight away)
        this.propsEl.querySelector<HTMLElement>('.bm-custom')?.click();
      }
    });
    let colorRow: HTMLElement = colorSel;
    if (this.colorChoice(b) === 'custom') {
      showHex();
      colorRow = el('div', { class: 'bm-pair' }, colorSel, custom);
    }

    // Style
    const styleSel = el(
      'select',
      { class: 'pref-select bm-select', id: `${uid}-style` },
      ...STYLES.map((s) => el('option', { value: s.value }, s.label))
    );
    styleSel.value = b.style ?? '';
    styleSel.addEventListener('change', () => {
      b.style = (styleSel.value || null) as Bookmark['style'];
      changed();
      this.commit();
    });

    const parts: HTMLElement[] = [
      field('Title', titleInput, `${uid}-title`),
      field('Colour', colorRow, `${uid}-color`),
      field('Style', styleSel, `${uid}-style`),
    ];

    if (b.action) {
      parts.push(
        el(
          'p',
          { class: 'bm-hint' },
          b.action.type === 'uri'
            ? `Opens a link: ${b.action.uri}`
            : b.action.type === 'named'
              ? `Runs the viewer command ${b.action.name}.`
              : 'Runs a script.'
        )
      );
    } else {
      // Go to a set spot
      const on = this.spotOn(b);
      const box = el('input', { type: 'checkbox', id: `${uid}-spot` });
      box.checked = on;
      box.addEventListener('change', () => {
        if (box.checked) this.spotOpen.add(b.id);
        else {
          this.spotOpen.delete(b.id);
          // (BentoPDF kept the spot when this was turned off)
          if (hasSpot(b) || b.fit) {
            b.destX = b.destY = b.zoom = null;
            b.fit = undefined;
            this.commit();
          }
        }
        this.drawAll(true);
      });
      parts.push(
        el(
          'label',
          { class: 'bm-check', for: `${uid}-spot` },
          el('span', {}, 'Go to a set spot'),
          box
        )
      );
      if (on) parts.push(...this.spotFields(b, uid, field));
    }
    this.propsEl.replaceChildren(...parts);
  }

  private spotFields(
    b: Bookmark,
    uid: string,
    field: (label: string, control: HTMLElement, forId?: string) => HTMLElement
  ): HTMLElement[] {
    const total = Math.max(1, this.host.pageCount());
    const page = el('input', {
      type: 'number',
      class: 'dlg-input bm-num',
      id: `${uid}-page`,
      min: '1',
      max: String(total),
      step: '1',
    });
    page.value = String(b.page);
    page.addEventListener('change', () => {
      let n = Math.round(Number(page.value));
      if (!Number.isFinite(n)) n = b.page;
      n = Math.max(1, Math.min(total, n));
      page.value = String(n);
      if (n === b.page) return;
      b.page = n;
      b.fit = undefined;
      this.commit();
      this.drawTree();
      this.overlay.refresh();
    });

    const zoom = el(
      'select',
      { class: 'pref-select bm-select', id: `${uid}-zoom` },
      ...ZOOMS.map((z) => el('option', { value: z.value }, z.label))
    );
    if (b.zoom && !ZOOMS.some((z) => z.value === b.zoom))
      zoom.append(el('option', { value: b.zoom }, `${b.zoom}%`));
    zoom.value = b.zoom ?? '';
    zoom.addEventListener('change', () => {
      b.zoom = zoom.value || null;
      b.fit = undefined;
      this.commit();
      this.drawTree();
    });

    const coord = (axis: 'X' | 'Y', v: number | null) => {
      const input = el('input', {
        type: 'number',
        class: 'dlg-input bm-num',
        id: `${uid}-${axis}`,
        step: '10',
        placeholder: 'Keep',
        'aria-label': axis,
      });
      input.value = v === null ? '' : String(Math.round(v));
      input.addEventListener('change', () => {
        const n = input.value.trim() === '' ? null : Number(input.value);
        const value = n === null || !Number.isFinite(n) ? null : n;
        if (axis === 'X') b.destX = value;
        else b.destY = value;
        b.fit = undefined;
        this.commit();
        this.drawTree();
        this.overlay.refresh();
      });
      return input;
    };

    const pick = el(
      'button',
      { type: 'button', class: 'pill-btn bm-pick' },
      icon('crosshair', 15),
      'Pick on page'
    );
    pick.addEventListener('click', () => this.startPick(b.id));

    return [
      field('Page', page, `${uid}-page`),
      field('Zoom', zoom, `${uid}-zoom`),
      el(
        'div',
        { class: 'bm-field' },
        el('label', { class: 'bm-label', for: `${uid}-X` }, 'X / Y'),
        el(
          'div',
          { class: 'bm-pair' },
          coord('X', b.destX),
          coord('Y', b.destY)
        ),
        el(
          'small',
          { class: 'bm-hint' },
          'Points from the bottom left of the page. Empty keeps the view where it is.'
        )
      ),
      pick,
    ];
  }

  /* Actions --------------------------------------------------------------- */

  headActions(): HTMLElement[] {
    const more = iconButton('more', 'More', () =>
      showMenu(this.host, more, [
        {
          label: 'Import CSV…',
          icon: 'filePlus',
          disabled: this.state !== 'ready',
          onClick: () => this.importFile('csv'),
        },
        {
          label: 'Import JSON…',
          icon: 'filePlus',
          disabled: this.state !== 'ready',
          onClick: () => this.importFile('json'),
        },
        { divider: true },
        {
          label: 'Export CSV…',
          icon: 'download',
          disabled: !this.tree.length || this.state !== 'ready',
          onClick: () => this.exportFile('csv'),
        },
        {
          label: 'Export JSON…',
          icon: 'download',
          disabled: !this.tree.length || this.state !== 'ready',
          onClick: () => this.exportFile('json'),
        },
        { divider: true },
        {
          label: 'Delete all…',
          icon: 'trash',
          disabled: !this.tree.length || this.state !== 'ready',
          onClick: () => void this.deleteAll(),
        },
      ])
    );
    more.setAttribute('aria-haspopup', 'menu');
    return [
      iconButton('expandAll', 'Expand all', () => this.setOpen(true)),
      iconButton('collapseAll', 'Collapse all', () => this.setOpen(false)),
      more,
    ];
  }

  /** Expand / Collapse all (kept in the document with the next change) */
  private setOpen(open: boolean): void {
    walk(this.tree, (b) => {
      if (b.children.length) b.open = open;
    });
    this.drawTree();
  }

  private addTop(): void {
    const title = cleanTitle(this.addInput.value);
    if (!title || this.state !== 'ready') return;
    const b = makeBookmark(title, this.host.currentPage());
    this.tree.push(b);
    this.addInput.value = '';
    this.addBtn.disabled = true;
    this.selected = new Set([b.id]);
    this.anchor = this.focusId = b.id;
    this.commit();
    this.drawAll();
    this.rowOf(b.id)?.scrollIntoView({ block: 'nearest' });
  }

  private startChild(id: number): void {
    const loc = this.locate(id);
    if (!loc) return;
    this.addingUnder = id;
    this.drawTree();
  }

  /** Edit: its properties, title first */
  private edit(id: number): void {
    this.selected = new Set([id]);
    this.anchor = this.focusId = id;
    this.drawAll();
    const input = this.propsEl.querySelector<HTMLInputElement>('input');
    input?.scrollIntoView({ block: 'nearest' });
    input?.focus();
    input?.select();
  }

  private selectAll(): void {
    walk(this.tree, (b) => this.selected.add(b.id));
    this.drawAll();
  }

  /** Deletes them with their children (Undo brings them back) */
  private deleteIds(ids: number[]): void {
    const top = ids.filter(
      (id) => !ids.some((o) => o !== id && this.within(o, id))
    );
    if (!top.length) return;
    const ordered = this.visibleIds();
    const after = ordered.filter((id) => !top.some((t) => this.within(t, id)));
    const firstGone = ordered.findIndex((id) => top.includes(id));
    for (const id of top) {
      const loc = this.locate(id);
      if (loc) loc.list.splice(loc.index, 1);
    }
    this.selected.clear();
    const next =
      after.find((id) => ordered.indexOf(id) > firstGone) ?? after.at(-1);
    this.focusId = next ?? null;
    if (next !== undefined) this.selected.add(next);
    this.anchor = next ?? null;
    this.commit(
      top.length === 1 ? 'Bookmark deleted' : `${top.length} bookmarks deleted`
    );
    const hadFocus = this.root.contains(document.activeElement);
    this.drawAll();
    if (hadFocus) this.rowOf(this.focusId ?? -1)?.focus();
  }

  private async deleteAll(): Promise<void> {
    if (!this.tree.length) return;
    const yes = await this.host.ask(
      'Delete all bookmarks?',
      'Undo brings them back.',
      [
        { label: 'Delete', value: true },
        { label: 'Cancel', value: false, kind: 'secondary' },
      ],
      false
    );
    if (!yes || this.disposed) return;
    this.tree = [];
    this.selected.clear();
    this.commit('Bookmarks deleted');
    this.drawAll();
  }

  private importFile(kind: 'csv' | 'json'): void {
    const input = el('input', {
      type: 'file',
      accept: kind === 'csv' ? '.csv,text/csv' : '.json,application/json',
      hidden: true,
    });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file || this.disposed) return;
      const text = await file.text();
      const imported = kind === 'csv' ? parseCSV(text) : parseJSON(text);
      if (!imported) {
        this.host.error("That isn't a bookmarks JSON file.");
        return;
      }
      const n = countAll(imported);
      if (!n) {
        this.host.toast('No bookmarks found in that file.');
        return;
      }
      if (this.tree.length) {
        const yes = await this.host.ask(
          'Import bookmarks',
          `Replace the current bookmarks with the ${n} in this file?`,
          [
            { label: 'Replace', value: true },
            { label: 'Cancel', value: false, kind: 'secondary' },
          ],
          false
        );
        if (!yes || this.disposed) return;
      }
      this.tree = imported;
      this.selected.clear();
      this.focusId = null;
      this.commit(`Imported ${n} bookmark${n === 1 ? '' : 's'}.`);
      this.drawAll(true);
    });
    // (cancelled: nothing more happens)
    input.addEventListener('cancel', () => input.remove());
    document.body.append(input);
    input.click();
  }

  private exportFile(kind: 'csv' | 'json'): void {
    if (!this.tree.length) return;
    const base = this.host.docName().replace(/\.pdf$/i, '') || 'document';
    this.host.saveFile(
      new Blob([kind === 'csv' ? toCSV(this.tree) : toJSON(this.tree)], {
        type: kind === 'csv' ? 'text/csv' : 'application/json',
      }),
      `${base}-bookmarks.${kind}`
    );
  }

  /* Moving ---------------------------------------------------------------- */

  private moveTo(
    id: number,
    targetId: number | null,
    pos: 'before' | 'after' | 'inside'
  ): void {
    if (targetId !== null && this.within(id, targetId)) return;
    const loc = this.locate(id);
    if (!loc) return;
    loc.list.splice(loc.index, 1);
    if (targetId === null) this.tree.push(loc.node);
    else {
      const target = this.locate(targetId);
      if (!target) {
        loc.list.splice(loc.index, 0, loc.node);
        return;
      }
      if (pos === 'inside') {
        target.node.children.push(loc.node);
        target.node.open = true;
      } else
        target.list.splice(
          target.index + (pos === 'after' ? 1 : 0),
          0,
          loc.node
        );
    }
    this.focusId = id;
    this.commit();
    this.drawAll();
  }

  private moveBy(id: number, how: 'up' | 'down' | 'in' | 'out'): boolean {
    const loc = this.locate(id);
    if (!loc) return false;
    const { list, index, node, parent } = loc;
    if (how === 'up' || how === 'down') {
      const to = index + (how === 'up' ? -1 : 1);
      if (to < 0 || to >= list.length) return false;
      list.splice(index, 1);
      list.splice(to, 0, node);
    } else if (how === 'in') {
      if (index === 0) return false;
      const prev = list[index - 1];
      list.splice(index, 1);
      prev.children.push(node);
      prev.open = true;
    } else {
      if (!parent) return false;
      const up = this.locate(parent.id);
      if (!up) return false;
      list.splice(index, 1);
      up.list.splice(up.index + 1, 0, node);
    }
    this.commit();
    return true;
  }

  private wireDrag(): void {
    const tree = this.treeEl;
    const clear = () => {
      for (const r of tree.querySelectorAll(
        '.is-drop-before, .is-drop-after, .is-drop-inside'
      ))
        r.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-inside');
      tree.classList.remove('is-drop-end');
    };
    const spot = (e: DragEvent) => {
      const li = (e.target as Element).closest?.(
        'li[data-id]'
      ) as HTMLElement | null;
      if (!li || !tree.contains(li))
        return { id: null, pos: 'after' as const, row: null };
      const row = li.querySelector<HTMLElement>(':scope > .bm-row')!;
      const r = row.getBoundingClientRect();
      const f = (e.clientY - r.top) / r.height;
      const pos = f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'inside';
      return {
        id: Number(li.dataset.id),
        pos: pos as 'before' | 'after' | 'inside',
        row,
      };
    };
    tree.addEventListener('dragstart', (e) => {
      const li = (e.target as Element).closest?.(
        'li[data-id]'
      ) as HTMLElement | null;
      if (!li || this.state !== 'ready') return;
      this.dragId = Number(li.dataset.id);
      e.dataTransfer?.setData(
        'application/x-paperwing-bookmark',
        String(this.dragId)
      );
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      li.classList.add('is-dragging');
    });
    tree.addEventListener('dragover', (e) => {
      if (this.dragId === null) return;
      const s = spot(e);
      clear();
      if (s.id !== null && this.within(this.dragId, s.id)) {
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      if (s.row) s.row.classList.add(`is-drop-${s.pos}`);
      else tree.classList.add('is-drop-end');
    });
    tree.addEventListener('dragleave', (e) => {
      if (!tree.contains(e.relatedTarget as Node)) clear();
    });
    tree.addEventListener('drop', (e) => {
      if (this.dragId === null) return;
      e.preventDefault();
      e.stopPropagation();
      const s = spot(e);
      const id = this.dragId;
      this.dragId = null;
      clear();
      if (s.id === id) return;
      this.moveTo(id, s.id, s.pos);
    });
    tree.addEventListener('dragend', () => {
      this.dragId = null;
      clear();
      tree.querySelector('.is-dragging')?.classList.remove('is-dragging');
    });
  }

  /* Pointer and keys -------------------------------------------------------- */

  private onRowClick(e: MouseEvent, id: number): void {
    if (this.state !== 'ready') return;
    if (e.shiftKey && this.anchor !== null) {
      const ids = this.visibleIds();
      const a = ids.indexOf(this.anchor);
      const b = ids.indexOf(id);
      if (a >= 0 && b >= 0)
        this.selected = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
    } else if (e.ctrlKey || e.metaKey) {
      if (this.selected.has(id)) this.selected.delete(id);
      else this.selected.add(id);
      this.anchor = id;
    } else {
      this.selected = new Set([id]);
      this.anchor = id;
      const b = this.locate(id)?.node;
      if (b) this.goTo(b);
    }
    this.focusId = id;
    this.drawAll();
    this.rowOf(id)?.focus();
  }

  private onTreeKey(e: KeyboardEvent): void {
    if (isTyping(e.target) || this.state !== 'ready') return;
    const ids = this.visibleIds();
    if (!ids.length) return;
    const id = this.focusId ?? ids[0];
    const i = ids.indexOf(id);
    const loc = this.locate(id);
    const mod = e.ctrlKey || e.metaKey;
    const focus = (to: number | undefined, extend = e.shiftKey) => {
      if (to === undefined) return;
      if (extend && this.anchor !== null) {
        const a = ids.indexOf(this.anchor);
        const b = ids.indexOf(to);
        this.selected = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      } else {
        this.selected = new Set([to]);
        this.anchor = to;
      }
      this.focusId = to;
      this.drawAll();
      this.rowOf(to)?.focus();
      this.rowOf(to)?.scrollIntoView({ block: 'nearest' });
    };
    const moved = (how: 'up' | 'down' | 'in' | 'out') => {
      if (this.moveBy(id, how)) {
        this.focusId = id;
        this.drawAll();
        this.rowOf(id)?.focus();
      }
    };
    switch (e.key) {
      case 'ArrowDown':
        if (e.altKey) moved('down');
        else focus(ids[Math.min(ids.length - 1, i + 1)]);
        break;
      case 'ArrowUp':
        if (e.altKey) moved('up');
        else focus(ids[Math.max(0, i - 1)]);
        break;
      case 'ArrowRight':
        if (e.altKey) moved('in');
        else if (loc?.node.children.length && !this.isOpen(loc.node)) {
          loc.node.open = true;
          this.drawTree();
        } else if (loc?.node.children.length)
          focus(loc.node.children[0].id, false);
        break;
      case 'ArrowLeft':
        if (e.altKey) moved('out');
        else if (loc?.node.children.length && this.isOpen(loc.node)) {
          loc.node.open = false;
          this.drawTree();
        } else if (loc?.parent) focus(loc.parent.id, false);
        break;
      case 'Home':
        focus(ids[0]);
        break;
      case 'End':
        focus(ids[ids.length - 1]);
        break;
      case 'Enter':
        if (loc) this.goTo(loc.node);
        break;
      case 'F2':
        this.edit(id);
        break;
      case 'Delete':
      case 'Backspace':
        this.deleteIds(this.selected.size ? [...this.selected] : [id]);
        break;
      case '+':
      case 'Insert':
        this.startChild(id);
        break;
      case 'a':
      case 'A':
        if (!mod) return;
        this.selectAll();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  /* The viewer -------------------------------------------------------------- */

  /** Goes to the bookmark's page, and its spot (with a brief marker) */
  private goTo(b: Bookmark): void {
    if (b.action) return;
    const total = this.host.pageCount();
    const page = Math.max(1, Math.min(total || 1, b.page));
    this.host.goToPage(page);
    if (b.zoom === '0') this.host.viewer.setZoom(this.tabId, 'fit-page');
    else if (b.zoom)
      this.host.viewer.setZoom(this.tabId, parseFloat(b.zoom) / 100);
    if (b.destX === null && b.destY === null) return;
    requestAnimationFrame(() => this.scrollToSpot(b, page));
    this.flash = b.id;
    this.overlay.refresh();
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(
      () => {
        this.flash = null;
        this.overlay.refresh();
      },
      b.zoom ? 3000 : 2000
    );
  }

  /** The viewer has goToPage only: its scroll plugin goes to a spot */
  private scrollToSpot(b: Bookmark, page: number): void {
    const box = this.boxes[page - 1];
    const v = this.host.viewer;
    if (!box || !v.isShowing(this.tabId)) return;
    try {
      const docId = v.cap('document-manager').getActiveDocumentId();
      v.cap('scroll')
        .forDocument(docId)
        .scrollToPage({
          pageNumber: page,
          pageCoordinates: {
            x: b.destX !== null ? b.destX - box.x : box.width / 2,
            y: b.destY !== null ? box.y + box.height - b.destY : 0,
          },
          alignX: b.destX !== null ? 5 : 50,
          alignY: 5,
          behavior: 'instant',
        });
    } catch {
      // (the page is shown, and the spot marked)
    }
  }

  /** The spot's marker; while picking, the click */
  private drawPage(p: OverlayPage): void {
    p.layer.onclick =
      this.picking !== null ? (e: MouseEvent) => this.picked(p, e) : null;
    const marks: HTMLElement[] = [];
    const shown = new Set<number>();
    if (this.flash !== null) shown.add(this.flash);
    if (this.selected.size === 1) {
      const id = [...this.selected][0];
      const b = this.locate(id)?.node;
      if (b && this.spotOn(b)) shown.add(id);
    }
    const box = this.boxes[p.index];
    for (const id of shown) {
      const b = this.locate(id)?.node;
      if (!b || !box || b.action || b.page - 1 !== p.index) continue;
      if (b.destX === null && b.destY === null) continue;
      const k = (p.layer.clientWidth || p.width * p.scale) / box.width;
      const left = b.destX !== null ? (b.destX - box.x) * k : null;
      const top = b.destY !== null ? (box.y + box.height - b.destY) * k : null;
      if (left !== null && top !== null) {
        const m = el('div', { class: 'bm-mark' });
        m.style.left = `${left}px`;
        m.style.top = `${top}px`;
        marks.push(m);
      } else if (top !== null) {
        const m = el('div', { class: 'bm-line is-h' });
        m.style.top = `${top}px`;
        marks.push(m);
      } else if (left !== null) {
        const m = el('div', { class: 'bm-line is-v' });
        m.style.left = `${left}px`;
        marks.push(m);
      }
    }
    p.layer.replaceChildren(...marks);
  }

  private startPick(id: number): void {
    this.stopPick();
    this.picking = id;
    this.overlay.setCapture(true);
    this.overlay.refresh();
    const host = document.getElementById('viewer-host');
    const r = host?.getBoundingClientRect();
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Cancel'
    );
    cancel.addEventListener('click', () => this.stopPick());
    this.banner = el(
      'div',
      { class: 'bm-banner', role: 'status' },
      el('span', {}, 'Click where the bookmark should go.'),
      cancel
    );
    if (r) {
      this.banner.style.top = `${r.top + 12}px`;
      this.banner.style.left = `${r.left + r.width / 2}px`;
    }
    document.body.append(this.banner);
    document.addEventListener('keydown', this.onPickKey, true);
  }

  private onPickKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.stopPick();
  };

  stopPick(): void {
    document.removeEventListener('keydown', this.onPickKey, true);
    this.banner?.remove();
    this.banner = null;
    if (this.picking === null) return;
    this.picking = null;
    this.overlay.setCapture(false);
    this.overlay.refresh();
  }

  /**
   * A click on a page while picking: the page and the spot, in PDF points
   * from the crop box's bottom left. offsetX/Y are in the page's own,
   * unrotated, space (BentoPDF ignored rotation and the box's origin).
   */
  private picked(p: OverlayPage, e: MouseEvent): void {
    const id = this.picking;
    const box = this.boxes[p.index];
    this.stopPick();
    const b = id !== null ? this.locate(id)?.node : null;
    if (!b || !box) return;
    const w = p.layer.clientWidth || p.width * p.scale;
    const h = p.layer.clientHeight || p.height * p.scale;
    b.page = p.index + 1;
    b.destX = Math.round(box.x + (e.offsetX / w) * box.width);
    b.destY = Math.round(box.y + box.height - (e.offsetY / h) * box.height);
    b.fit = undefined;
    this.spotOpen.add(b.id);
    this.commit();
    this.drawAll(true);
  }

  dispose(): void {
    if (this.debounce) this.commit();
    this.stopPick();
    this.disposed = true;
    clearTimeout(this.flashTimer);
    this.overlay.destroy();
    for (const off of this.offs) off();
  }
}

const tool: CustomTool = {
  id: 'bookmark',
  mount(host: CustomToolHost): MountedTool {
    const session = new BookmarkSession(host);
    sessions.set(host.tabId, session);
    openSidePanel(host.tabId, PANEL);
    void session.load();
    const left = el('div', { class: 'tp' }, session.left);
    return {
      el: left,
      dispose() {
        const wasOpen = openSidePanelId(host.tabId) === PANEL;
        session.dispose();
        sessions.delete(host.tabId);
        if (wasOpen) closeSidePanel(host.tabId, PANEL);
        else refreshSidePanel(host.tabId);
      },
    };
  },
};

export default tool;
