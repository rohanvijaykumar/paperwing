/**
 * Remove blank pages (BentoPDF `remove-blank-pages`:
 * pages/remove-blank-pages.html, logic/remove-blank-pages-page.ts), drawn by
 * Paperwing. It takes the place of the spec (specs/remove-blank-pages.ts),
 * whose Sensitivity it keeps (drawn by panel.ts from the spec's field).
 *
 * BentoPDF's two steps, with the review between them:
 * - Find blank pages: BentoPDF's detection (remove-blank-pages-detect.ts)
 *   on the document as it is now. "Found 3 blank pages", or "No blank
 *   pages found." (nothing is removed then).
 * - The pages found are marked on the document's pages (page-overlay.ts)
 *   and listed in "Pages to remove" (Paperwing's page-range field, linked
 *   to the page selection: Page thumbnails', once the shell shares it).
 *   Clicking a marked page keeps it (BentoPDF: click a thumbnail to
 *   deselect it); clicking it again removes it again.
 * - Remove pages: deletes them from the open document (host.apply: one
 *   Undo step), keeping bookmarks and the rest of the document, which
 *   BentoPDF's page-by-page copy lost (PLACEMENT.md bug).
 *
 * Changing Sensitivity after a search clears the result (BentoPDF kept the
 * old one: PLACEMENT.md bug).
 */
import './remove-blank-pages.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { icon } from '../../icons';
import { deletePages } from '../../pages';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import {
  formatPageRange,
  linkPageField,
  parsePageRange,
  selectionOf,
  type PageSelection,
} from '../page-select';
import { toolPanel, type ToolPanel } from '../panel';
import { defineTool, type Values } from '../spec';
import BASE from '../specs/remove-blank-pages';
import {
  DEFAULT_SENSITIVITY,
  findBlankPages,
} from './remove-blank-pages-detect';

const ID = 'remove-blank-pages';

/** The spec's Sensitivity, and Remove pages (Find blank pages and the
 *  result are drawn here, under Sensitivity) */
const SPEC = defineTool({
  ...BASE,
  action: {
    label: 'Remove pages',
    busy: 'Removing pages…',
    bento: '#process-btn',
  },
});

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Styles for the marks (the pages are in the viewer's shadow root; the
 *  app's tokens reach it) */
const OVERLAY_CSS = `
.rbp-layer .rbp-mark {
  position: absolute; inset: 0; margin: 0; padding: 0;
  display: block; width: 100%; height: 100%;
  border: 0; border-radius: 0; background: transparent;
  font: inherit; cursor: pointer; text-align: left;
  box-shadow: inset 0 0 0 2px var(--accent);
  outline: 2px dashed var(--accent); outline-offset: -2px;
}
.rbp-layer .rbp-mark.is-remove {
  outline: none;
  box-shadow: inset 0 0 0 3px var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}
.rbp-layer .rbp-mark:not(.is-remove) {
  box-shadow: none;
}
.rbp-layer .rbp-mark:hover {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
.rbp-layer .rbp-mark.is-remove:hover {
  background: color-mix(in srgb, var(--accent) 24%, transparent);
}
.rbp-layer .rbp-mark:focus-visible {
  outline: 3px solid var(--accent); outline-offset: 2px;
}
.rbp-layer .rbp-badge {
  position: absolute; top: 8px; right: 8px;
  display: inline-flex; align-items: center; gap: 5px;
  max-width: calc(100% - 16px); box-sizing: border-box;
  padding: 4px 10px; border-radius: 12px;
  background: var(--surface); color: var(--text);
  border: 1px solid var(--accent);
  font-size: 12px; font-weight: 700; line-height: 1.2;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  box-shadow: var(--shadow-pop);
}
.rbp-layer .rbp-mark.is-remove .rbp-badge {
  background: var(--accent); color: var(--on-accent);
}
.rbp-layer .rbp-badge svg { flex: none; }
`;

class BlankSession {
  readonly leftEl = el('div', { class: 'rbp-left' });
  private readonly panel: ToolPanel;
  private readonly section: HTMLElement;
  private readonly findBtn: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly pagesRow: HTMLElement;
  private readonly field: HTMLInputElement;
  private readonly fieldNote: HTMLElement;
  private readonly overlay: PageOverlay;
  private readonly sel: PageSelection;
  /** Pages found by the last search (null: none made since the options or
   *  the document changed) */
  private found: number[] | null = null;
  /** The pages "Pages to remove" says (0-based, sorted) */
  private chosen: number[] = [];
  private sensitivity: number;
  private busy = false;
  private disposed = false;
  private offs: (() => void)[] = [];

  constructor(private readonly host: CustomToolHost) {
    const n = Math.random().toString(36).slice(2);
    this.sel = selectionOf(host);

    // Find blank pages and what it found, under Sensitivity
    this.findBtn = el(
      'button',
      { type: 'button', class: 'pill-btn rbp-find' },
      icon('search', 14),
      'Find blank pages'
    );
    this.findBtn.addEventListener('click', () => void this.find());
    this.status = el('p', {
      class: 'tp-note rbp-status',
      role: 'status',
      'aria-live': 'polite',
    });
    this.status.hidden = true;
    const fieldId = `rbp-pages-${n}`;
    this.field = el('input', {
      id: fieldId,
      type: 'text',
      class: 'pref-select tp-control tp-text',
      placeholder: 'For example 2, 5-6',
      spellcheck: 'false',
      autocomplete: 'off',
      'aria-describedby': `${fieldId}-note`,
    });
    this.fieldNote = el('small', { class: 'tp-hint', id: `${fieldId}-note` });
    this.pagesRow = el(
      'div',
      { class: 'tp-field rbp-pages' },
      el('label', { class: 'tp-label', for: fieldId }, 'Pages to remove'),
      this.field,
      this.fieldNote
    );
    this.pagesRow.hidden = true;
    this.section = el(
      'section',
      { class: 'tp-group rbp' },
      el('div', { class: 'tp-field' }, this.findBtn),
      this.status,
      this.pagesRow
    );

    this.panel = toolPanel(
      SPEC,
      {
        popover: (anchor, content) => void host.popover(anchor, content),
        docName: () => host.docName(),
        onChange: (v) => this.optionsChanged(v),
      },
      () => void this.remove()
    );
    this.sensitivity = this.sensitivityOf(this.panel.values());
    this.leftEl.append(this.panel.el);
    this.inject();
    // Reset to defaults draws the panel again
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset')) return;
      queueMicrotask(() => {
        this.inject();
        this.syncRun();
      });
    });

    // "Pages to remove" and the page selection, both ways
    this.offs.push(
      linkPageField(this.field, this.sel, { total: () => host.pageCount() })
    );
    this.field.addEventListener('input', () => this.fieldChanged());

    // The marks on the pages
    this.overlay = new PageOverlay(host.viewer, host.tabId, {
      className: 'rbp-layer',
      css: OVERLAY_CSS,
      draw: (page) => this.drawPage(page),
    });

    // The document changed (removed, Undo, another tool): search again
    this.offs.push(host.onDocChanged(() => this.clear()));
    this.syncRun();
  }

  /** The search sits under Sensitivity (drawn again by Reset) */
  private inject() {
    const first = this.panel.el.querySelector('.tp-body > .tp-group');
    if (first && this.section.previousElementSibling !== first)
      first.after(this.section);
  }

  private sensitivityOf(v: Values): number {
    const s = Number(v.sensitivity);
    return Number.isFinite(s) ? s : DEFAULT_SENSITIVITY;
  }

  private optionsChanged(v: Values) {
    const s = this.sensitivityOf(v);
    if (this.sensitivity !== undefined && s !== this.sensitivity) {
      this.sensitivity = s;
      if (this.found) this.clear();
    }
    queueMicrotask(() => this.syncRun());
  }

  /* Finding ------------------------------------------------------------ */

  private async find() {
    if (this.busy || this.disposed) return;
    this.busy = true;
    this.findBtn.disabled = true;
    this.panel.busy('Finding blank pages…', 0);
    try {
      const bytes = await this.host.exportDoc();
      // (couldn't be read: the shell said so)
      if (!bytes || this.disposed) return;
      const found = await findBlankPages(bytes, this.sensitivity, {
        onProgress: (done, total) => {
          if (!this.disposed)
            this.panel.busy('Finding blank pages…', (done / total) * 100);
        },
        cancelled: () => this.disposed,
      });
      if (this.disposed) return;
      this.show(found);
    } catch (err) {
      if (this.disposed) return;
      console.error('Remove blank pages: detection failed', err);
      this.host.error("Couldn't check the pages.");
    } finally {
      this.busy = false;
      if (!this.disposed) {
        this.findBtn.disabled = false;
        this.panel.idle();
        this.syncRun();
      }
    }
  }

  /** What the search found: marked on the pages, and chosen to go */
  private show(found: number[]) {
    this.found = found;
    this.status.hidden = false;
    if (!found.length) {
      this.status.textContent = 'No blank pages found.';
      this.setChosen([]);
      this.pagesRow.hidden = true;
      return;
    }
    const shared =
      typeof (this.host as { pageSelection?: unknown }).pageSelection ===
      'function';
    this.status.textContent = `Found ${plural(found.length, 'blank page')}. ${
      shared
        ? "They're marked on the pages and selected in Page thumbnails"
        : "They're marked on the pages"
    }: click one to keep it.`;
    this.pagesRow.hidden = false;
    this.setChosen(found);
    // (the first one in view)
    if (!found.includes(this.host.currentPage() - 1))
      this.host.goToPage(found[0] + 1);
  }

  /** Back to before a search */
  private clear() {
    if (this.disposed) return;
    this.found = null;
    this.status.hidden = true;
    this.status.textContent = '';
    this.pagesRow.hidden = true;
    this.setChosen([]);
  }

  /* Choosing ----------------------------------------------------------- */

  /** Writes the pages into "Pages to remove" (the selection follows) */
  private setChosen(pages: number[]) {
    const text = formatPageRange(pages);
    if (this.field.value !== text) {
      this.field.value = text;
      this.field.dispatchEvent(new Event('input', { bubbles: true }));
    } else this.fieldChanged();
  }

  /** "Pages to remove" changed: typed, or from the selection or a click */
  private fieldChanged() {
    const text = this.field.value.trim();
    const total = this.host.pageCount();
    let error: string | null = null;
    if (!text) this.chosen = [];
    else {
      const r = parsePageRange(text, total);
      if (r.ok) this.chosen = [...new Set(r.pages)].sort((a, b) => a - b);
      else {
        this.chosen = [];
        error = r.error;
      }
    }
    this.fieldNote.textContent = error ?? `of ${plural(total, 'page')}`;
    this.fieldNote.classList.toggle('rbp-error', !!error);
    this.field.setAttribute('aria-invalid', String(!!error));
    this.overlay.refresh();
    this.syncRun();
  }

  /** A marked page clicked: kept, or chosen again */
  private toggle(index: number) {
    const next = new Set(this.chosen);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    this.setChosen([...next]);
  }

  private drawPage(page: OverlayPage) {
    page.layer.replaceChildren();
    // (nothing is marked before a search)
    if (this.found === null) return;
    const found = this.found;
    const chosen = this.chosen.includes(page.index);
    if (!chosen && !found.includes(page.index)) return;
    const blank = found.includes(page.index);
    const n = page.index + 1;
    const mark = el(
      'button',
      {
        type: 'button',
        class: `po-hit rbp-mark${chosen ? ' is-remove' : ''}`,
        'aria-pressed': String(chosen),
        'aria-label': chosen
          ? `Page ${n}${blank ? ', blank' : ''}: will be removed. Click to keep it`
          : `Page ${n}, blank: kept. Click to remove it`,
        title: chosen ? 'Click to keep this page' : 'Click to remove this page',
      },
      el(
        'span',
        { class: 'rbp-badge' },
        icon(chosen ? 'trash' : 'check', 13),
        chosen ? 'Will be removed' : 'Kept'
      )
    );
    mark.addEventListener('click', (e) => {
      e.preventDefault();
      this.toggle(page.index);
      // (focus stays on the page's mark, drawn again)
      requestAnimationFrame(() =>
        page.layer.querySelector<HTMLElement>('.rbp-mark')?.focus()
      );
    });
    page.layer.append(mark);
  }

  /* Removing ----------------------------------------------------------- */

  private blocker(): string | null {
    if (this.busy) return null;
    if (this.found === null) return 'Find the blank pages first';
    if (!this.chosen.length)
      return this.field.value.trim()
        ? 'Fix the pages to remove first'
        : 'Choose the pages to remove first';
    return null;
  }

  private syncRun() {
    const run = this.panel.el.querySelector<HTMLButtonElement>('.tp-run');
    if (!run || run.classList.contains('is-busy')) return;
    const why = this.blocker();
    run.disabled = !!why;
    run.title = why ?? '';
    const n = this.chosen.length;
    const label = run.querySelector('.tp-run-label');
    if (label)
      label.textContent = n ? `Remove ${plural(n, 'page')}` : 'Remove pages';
  }

  private async remove() {
    if (this.busy || this.disposed || this.blocker()) return;
    const pages = [...this.chosen];
    const n = pages.length;
    if (n >= this.host.pageCount()) {
      this.host.toast('A document needs at least one page');
      return;
    }
    const allBlank = pages.every((p) => this.found?.includes(p));
    this.busy = true;
    this.findBtn.disabled = true;
    this.panel.busy(`Removing ${plural(n, 'page')}…`);
    try {
      await this.host.apply(
        (bytes) => deletePages(bytes, pages),
        `Removed ${plural(n, allBlank ? 'blank page' : 'page')}`,
        "Couldn't remove the pages",
        Math.max(
          1,
          Math.min(this.host.currentPage(), this.host.pageCount() - n)
        )
      );
    } finally {
      this.busy = false;
      if (!this.disposed) {
        this.findBtn.disabled = false;
        this.panel.idle();
        this.syncRun();
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.offs) off();
    this.overlay.destroy();
    // (the pages it chose aren't left selected)
    const now = this.sel.get();
    if (
      this.chosen.length &&
      now.length === this.chosen.length &&
      now.every((p, i) => p === this.chosen[i])
    )
      this.sel.set([]);
  }
}

const tool: CustomTool = {
  id: ID,
  mount(host): MountedTool {
    const s = new BlankSession(host);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
