/**
 * Redact a PDF's right panel, drawn by Paperwing (it was the viewer's own
 * "Redactions" sidebar, in its own type and buttons). It lists the marks
 * waiting to be applied, as the viewer's did: each can be shown, applied or
 * removed, and all of them applied or cleared at once.
 *
 * The marks themselves are the viewer's (its redaction plugin): marking,
 * applying and removing go through it. Applying can be undone (Ctrl+Z):
 * the viewer tells app.ts as it applies them (viewer.onRedactionApply).
 * Apply all asks first, as Acrobat's Apply does (with Sanitize and remove
 * hidden information: redact-marks.ts); a text mark can be looked for and
 * marked everywhere else it's written (Mark every instance).
 */
import './redactions-panel.css';
import type { Viewer } from '../viewer';
import { el } from './dom';
import { icon } from '../icons';
import { applyAllMarks, applying, markEveryInstance } from './redact-marks';
import {
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from './side-panels';

export const REDACTIONS_PANEL = 'redactions';

interface Pending {
  id: string;
  kind?: string;
  page: number;
  text?: string;
}

interface Scope {
  getState(): {
    pending: Record<string, Pending[]>;
    pendingCount: number;
    selected: { page: number; id: string } | null;
    isRedacting?: boolean;
  };
  commitPending(page: number, id: string): { toPromise(): Promise<unknown> };
  commitAllPending(): { toPromise(): Promise<unknown> };
  removePending(page: number, id: string): void;
  clearPending(): void;
  selectPending(page: number, id: string): void;
}

interface RedactionCap {
  forDocument(id: string): Scope;
  onPendingChange(fn: (e: { documentId: string }) => void): () => void;
  onSelectedChange?(fn: (e: { documentId: string }) => void): () => void;
}

let viewer: Viewer | null = null;
let cap: RedactionCap | null = null;
/** Tabs where Redact a PDF was opened (the panel is available there) */
const redacting = new Set<string>();
const busy = new Set<string>();

function docIdOf(tabId: string): string | null {
  return viewer?.docIdOf(tabId) ?? null;
}

function scope(tabId: string): Scope | null {
  const id = docIdOf(tabId);
  if (!id || !cap) return null;
  try {
    return cap.forDocument(id);
  } catch {
    return null;
  }
}

function pendingOf(tabId: string): Pending[] {
  const st = scope(tabId)?.getState();
  if (!st) return [];
  return Object.values(st.pending ?? {})
    .flat()
    .sort((a, b) => a.page - b.page);
}

function connect(): boolean {
  if (cap || !viewer) return !!cap;
  try {
    cap = viewer.cap('redaction') as unknown as RedactionCap;
  } catch {
    cap = null;
    return false;
  }
  if (!cap?.forDocument) {
    cap = null;
    return false;
  }
  // (once for a burst: applying or marking hundreds sends one change each,
  // and drawing the list each time made 520 marks take minutes)
  const queued = new Set<string>();
  const changed = (e: { documentId: string }) => {
    const tabId = viewer?.tabOf(e.documentId);
    if (!tabId || queued.has(tabId)) return;
    queued.add(tabId);
    queueMicrotask(() => {
      queued.delete(tabId);
      if (pendingOf(tabId).length) redacting.add(tabId);
      if (openSidePanelId(tabId) === REDACTIONS_PANEL)
        refreshSidePanel(tabId, REDACTIONS_PANEL);
    });
  };
  cap.onPendingChange(changed);
  cap.onSelectedChange?.(changed);
  return true;
}

/** app.ts, once the viewer is made */
export function installRedactionsPanel(v: Viewer): void {
  viewer = v;
}

/** Redact a PDF: its panel opens (marking is turned on by app.ts) */
export function showRedactionsPanel(tabId: string): void {
  connect();
  redacting.add(tabId);
  openSidePanel(tabId, REDACTIONS_PANEL);
}

/** The tab closed */
export function forgetRedactionsPanel(tabId: string): void {
  redacting.delete(tabId);
  busy.delete(tabId);
}

async function run(tabId: string, work: () => Promise<unknown> | void) {
  if (busy.has(tabId)) return;
  busy.add(tabId);
  refreshSidePanel(tabId, REDACTIONS_PANEL);
  try {
    await work();
  } catch (err) {
    console.error('Redactions: failed', err);
  } finally {
    busy.delete(tabId);
    refreshSidePanel(tabId, REDACTIONS_PANEL);
  }
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

function render(tabId: string): HTMLElement {
  connect();
  const s = scope(tabId);
  const list = pendingOf(tabId);
  const selected = s?.getState().selected ?? null;
  const isBusy = busy.has(tabId) || applying(tabId);
  const root = el('div', { class: 'rd' });
  root.classList.toggle('is-busy', isBusy);

  root.append(
    el(
      'p',
      { class: 'rd-hint' },
      'Drag over text, or around any area, to mark it. Marks only hide what’s under them until you apply them.'
    )
  );

  if (!list.length) {
    root.append(
      el(
        'div',
        { class: 'rd-empty' },
        icon('redact', 28),
        el('p', {}, 'No marks yet')
      )
    );
    return root;
  }

  root.append(
    el(
      'p',
      { class: 'rd-count', role: 'status' },
      `${plural(list.length, 'mark')} waiting to be applied`
    )
  );
  const ul = el('ul', { class: 'rd-list', 'aria-label': 'Marks' });
  for (const p of list) {
    const isSel = selected?.id === p.id;
    const area = p.kind === 'area' || !p.text?.trim();
    const label = area ? 'Area' : (p.text ?? '').replace(/\s+/g, ' ').trim();
    const show = el(
      'button',
      {
        type: 'button',
        class: 'rd-item',
        'aria-pressed': String(isSel),
        title: 'Show this mark',
      },
      icon(area ? 'rectangle' : 'text', 16),
      el(
        'span',
        { class: 'rd-item-text' },
        el('span', { class: 'rd-item-page' }, `Page ${p.page + 1}`),
        el('span', { class: 'rd-item-what' }, label)
      )
    );
    show.addEventListener('click', () => {
      viewer?.goToPage(tabId, p.page + 1);
      s?.selectPending(p.page, p.id);
    });
    const apply = el(
      'button',
      {
        type: 'button',
        class: 'rd-act',
        'aria-label': `Apply the mark on page ${p.page + 1}`,
        title: 'Apply this mark',
      },
      icon('check', 16)
    );
    apply.disabled = isBusy;
    apply.addEventListener(
      'click',
      () => void run(tabId, () => s?.commitPending(p.page, p.id).toPromise())
    );
    const remove = el(
      'button',
      {
        type: 'button',
        class: 'rd-act',
        'aria-label': `Remove the mark on page ${p.page + 1}`,
        title: 'Remove this mark',
      },
      icon('trash', 16)
    );
    remove.disabled = isBusy;
    remove.addEventListener('click', () => s?.removePending(p.page, p.id));
    // A text mark: the same words everywhere else, marked too
    let every: HTMLButtonElement | null = null;
    if (!area) {
      every = el(
        'button',
        {
          type: 'button',
          class: 'rd-act',
          'aria-label': `Mark every instance of “${label}”`,
          title: 'Mark every instance',
        },
        icon('search', 16)
      );
      every.disabled = isBusy;
      every.addEventListener(
        'click',
        () => void run(tabId, () => markEveryInstance(tabId, label))
      );
    }
    ul.append(
      el(
        'li',
        { class: `rd-row${isSel ? ' is-selected' : ''}` },
        show,
        every,
        apply,
        remove
      )
    );
  }
  root.append(ul);

  const clear = el(
    'button',
    { type: 'button', class: 'pill-btn rd-clear' },
    'Clear all'
  );
  clear.disabled = isBusy;
  clear.addEventListener('click', () => s?.clearPending());
  const applyAll = el(
    'button',
    { type: 'button', class: 'accent-btn rd-apply' },
    isBusy ? 'Applying…' : 'Apply all'
  );
  applyAll.disabled = isBusy;
  // (it asks first, with Sanitize and remove hidden information)
  applyAll.addEventListener(
    'click',
    () =>
      void applyAllMarks(tabId, () => refreshSidePanel(tabId, REDACTIONS_PANEL))
  );
  root.append(
    el('div', { class: 'rd-foot' }, clear, applyAll),
    el(
      'p',
      { class: 'rd-note' },
      'Applying removes the text and images under the marks for good when you save. Ctrl+Z brings them back until then.'
    )
  );
  return root;
}

registerSidePanel({
  id: REDACTIONS_PANEL,
  label: 'Redactions',
  icon: 'redact',
  available: (tabId) => redacting.has(tabId) || pendingOf(tabId).length > 0,
  render,
});
