/**
 * Duplicate & organize (BentoPDF's organize-pdf: src/pages/organize-pdf.html,
 * logic/organize-pdf-page.ts) on Paperwing's page grid. Where things go:
 * review/tool-audit/PLACEMENT.md, "Duplicate & organize (`organize-pdf`)".
 *
 * - The pages are the page grid over the document area (organize-pdf-grid,
 *   shared with Organize pages): drag to reorder, duplicate, delete, and
 *   everything else the grid does. Each change applies at once, with Undo
 *   (BentoPDF built a new PDF on "Save Changes").
 * - Left panel: the typed Page order and Apply order.
 *
 * Fixed: Apply order uses the current page numbers (BentoPDF expected the
 * original ones after a delete, and couldn't work at all after a
 * duplicate); errors show under the field instead of alerts.
 */
import './organize-pdf.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { selectionOf } from '../page-select';
import { PageGrid } from './organize-pdf-grid';
import { reorderPages } from './organize-pdf-ops';
import {
  GridView,
  RunButton,
  errorLine,
  field,
  hint,
  panelFrame,
  textInput,
} from './organize-pdf-ui';

/** What's wrong with a typed order, or the 0-based order */
export function readOrder(
  text: string,
  total: number
): { ok: boolean; order: number[]; error: string } {
  const parts = text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const example = total >= 3 ? '3,1,2' : total === 2 ? '2,1' : '1';
  const fail = (error: string) => ({ ok: false, order: [] as number[], error });
  const bad = fail(`Enter every page once, e.g. ${example}`);
  if (!parts.length) return bad;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return bad;
    const n = parseInt(p, 10);
    if (n < 1) return bad;
    if (n > total)
      return fail(
        `Page ${n} is past the end (${total} ${total === 1 ? 'page' : 'pages'})`
      );
    if (nums.includes(n - 1)) return fail(`Page ${n} is in the list twice`);
    nums.push(n - 1);
  }
  if (nums.length !== total)
    return fail(
      `There ${total === 1 ? 'is 1 page' : `are ${total} pages`}; you entered ${nums.length}`
    );
  return { ok: true, order: nums, error: '' };
}

class OrganizeSession implements MountedTool {
  readonly el: HTMLElement;
  private grid: PageGrid;
  private view: GridView;
  private run: RunButton;
  private input: HTMLInputElement;
  private err = errorLine();

  constructor(private host: CustomToolHost) {
    this.grid = new PageGrid(host, {
      selection: selectionOf(host),
      openPage: (p) => this.view.openPage(p),
    });
    this.view = new GridView(host, this.grid);
    this.input = textInput('', 'e.g. 3,1,4,2', () => this.update(false));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.apply();
      }
    });
    this.run = new RunButton('Apply order', () => void this.apply());
    const orderField = field('Page order', this.input);
    orderField.append(
      el(
        'small',
        { class: 'tp-hint' },
        'Current page numbers, each page once.'
      ),
      this.err
    );
    this.el = panelFrame(
      [
        field('View', this.view.toggle),
        hint(
          'Drag pages to reorder them, or duplicate or delete them, in the page grid. Right-click a page for more.'
        ),
        orderField,
      ],
      [this.run.el]
    ).root;
    this.update(false);
  }

  private update(showError: boolean) {
    const text = this.input.value.trim();
    this.run.setDisabled(!text, 'Enter a page order first');
    if (!text) return this.err.say(null);
    const r = readOrder(text, this.host.pageCount());
    // (while typing, only once the list is long enough to judge)
    const typedAll =
      text.split(',').filter((s) => s.trim()).length >= this.host.pageCount();
    this.err.say(!r.ok && (showError || typedAll) ? r.error : null);
  }

  private async apply() {
    const r = readOrder(this.input.value, this.host.pageCount());
    if (!r.ok) {
      this.err.say(r.error);
      this.input.focus();
      return;
    }
    this.run.progress('Applying…');
    try {
      const ok = await this.grid.change(
        (b) => reorderPages(b, r.order),
        '',
        undefined,
        1
      );
      if (ok) {
        this.input.value = '';
        this.update(false);
      }
    } finally {
      this.run.idle();
    }
  }

  dispose() {
    this.grid.dispose();
  }
}

const tool: CustomTool = {
  id: 'organize-pdf',
  mount: (host) => new OrganizeSession(host),
};
export default tool;
