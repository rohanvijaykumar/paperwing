/**
 * Redaction marks made by Paperwing (Find text & redact, Mark pages, Mark
 * every instance) and applying them, for the Redact tool's left panel
 * (custom/redact.ts) and the Redactions panel on the right
 * (redactions-panel.ts).
 *
 * A mark is the viewer's: a Redact annotation, listed by its redaction
 * plugin as pending until it's applied. Marks made together are one step
 * (Ctrl+Z takes them all back). Applying them all asks first, as Acrobat's
 * Apply does, with its "Sanitize and remove hidden information" option.
 */
import type { Viewer } from '../viewer';
import { el } from './dom';
import { showModal } from '../modal';
import { compileSpec, type Rect } from '../redact-find';
import { searchDocument, type Found } from '../redact-find-run';
import { loadProps, markFields, type RedactProps } from '../redact-props';
import {
  applyMarks,
  finishRedacted,
  REDACT,
  type RedactEngine,
} from '../redact-bytes';

export interface RedactHooks {
  /** Replaces a tab's document with what `change` makes of it: one step
   *  Ctrl+Z undoes (a page tool's) */
  change(
    tabId: string,
    change: (bytes: ArrayBuffer) => Promise<ArrayBuffer>,
    done: string,
    failed: string
  ): Promise<boolean>;
  /** The documents open in tabs */
  docs(): { tabId: string; name: string }[];
  /** Brings a tab to the front, at a page (1-based) */
  show(tabId: string, page: number): void;
  toast(message: string, action?: { label: string; onClick: () => void }): void;
  error(message: string): void;
}

let viewer: Viewer | null = null;
let hooks: RedactHooks | null = null;

/** app.ts, once the viewer is made */
export function installRedactMarks(v: Viewer, h: RedactHooks): void {
  viewer = v;
  hooks = h;
}

export function redactHooks(): RedactHooks | null {
  return hooks;
}

export interface PendingMark {
  id: string;
  page: number;
  kind?: string;
  text?: string;
  rect?: Rect;
}

function scope(tabId: string): any {
  const id = viewer?.docIdOf(tabId);
  if (!id) return null;
  try {
    return viewer!.cap('redaction').forDocument(id);
  } catch {
    return null;
  }
}

/** The marks waiting to be applied in a tab, by page */
export function pendingMarks(tabId: string): PendingMark[] {
  const st = scope(tabId)?.getState?.();
  if (!st) return [];
  return (Object.values(st.pending ?? {}) as PendingMark[][])
    .flat()
    .sort((a, b) => a.page - b.page);
}

/** Can marks be made here (the document's permissions allow changes)? */
function canMark(tabId: string): boolean {
  const id = viewer?.docIdOf(tabId);
  if (!id) return false;
  try {
    const doc = viewer!.cap('document-manager').getDocument(id);
    // (PdfPermissionFlag.ModifyContents and ModifyAnnotations; no
    // permissions read means none are restricted)
    const p = doc?.permissions;
    if (typeof p !== 'number') return true;
    return (p & 8) !== 0 && (p & 32) !== 0;
  } catch {
    return true;
  }
}

/**
 * Marks these finds for redaction, with these properties, as one step.
 * Returns the new marks' ids (empty: the document doesn't allow it).
 */
export function markFound(
  tabId: string,
  found: Pick<Found, 'page' | 'rect' | 'rects' | 'text'>[],
  props: RedactProps = loadProps()
): string[] {
  const id = viewer?.docIdOf(tabId);
  if (!viewer || !id || !found.length) return [];
  if (!canMark(tabId)) {
    hooks?.toast(
      "This document's permissions don't allow changes, so it can't be redacted."
    );
    return [];
  }
  const annots = viewer.cap('annotation').forDocument(id);
  const history = viewer.cap('history').forDocument(id);
  const ids: string[] = [];
  history.beginTransaction?.();
  try {
    for (const f of found) {
      const mark = crypto.randomUUID();
      annots.createAnnotation(f.page, {
        ...markFields(props, f.rect, f.rects),
        id: mark,
        type: REDACT,
        pageIndex: f.page,
        rect: f.rect,
        segmentRects: f.rects,
        // (the text it covers: listed in the Redactions panel, and taken
        // out of the document's properties too when it's saved)
        ...(f.text ? { custom: { text: f.text } } : {}),
        created: new Date(),
      });
      ids.push(mark);
    }
  } finally {
    history.endTransaction?.('annotations');
  }
  return ids;
}

/** Whole pages as marks (Acrobat's Redact pages) */
export function markPages(
  tabId: string,
  pages: number[],
  props: RedactProps = loadProps()
): string[] {
  const sizes = viewer?.pageSizes(tabId) ?? [];
  const found = [...new Set(pages)]
    .filter((p) => sizes[p])
    .map((p) => {
      const rect: Rect = {
        origin: { x: 0, y: 0 },
        size: { width: sizes[p].width, height: sizes[p].height },
      };
      return { page: p, rect, rects: [] as Rect[], text: '' };
    });
  return markFound(tabId, found, props);
}

const overlaps = (a: Rect, b: Rect) => {
  const x = Math.max(
    0,
    Math.min(a.origin.x + a.size.width, b.origin.x + b.size.width) -
      Math.max(a.origin.x, b.origin.x)
  );
  const y = Math.max(
    0,
    Math.min(a.origin.y + a.size.height, b.origin.y + b.size.height) -
      Math.max(a.origin.y, b.origin.y)
  );
  return x * y >= 0.5 * a.size.width * a.size.height;
};

/** A find already under a mark (marking it again would do nothing) */
export function alreadyMarked(
  tabId: string,
  f: Pick<Found, 'page' | 'rect'>,
  marks = pendingMarks(tabId)
) {
  return marks.some(
    (m) => m.page === f.page && m.rect && overlaps(f.rect, m.rect)
  );
}

/**
 * Mark every instance: the document searched for a mark's text (whole
 * words, any case), and every place not marked yet marked too. Returns how
 * many were added.
 */
export async function markEveryInstance(
  tabId: string,
  text: string
): Promise<number> {
  const ed = viewer?.engineDoc(tabId);
  const words = text.replace(/\s+/g, ' ').trim();
  if (!ed || !words) return 0;
  const c = compileSpec({ terms: [words], wholeWords: true });
  if (!c.ok) return 0;
  const res = await searchDocument({
    engine: ed.engine,
    doc: ed.doc,
    compiled: c.compiled,
  });
  const marks = pendingMarks(tabId);
  const fresh = res.found.filter((f) => !alreadyMarked(tabId, f, marks));
  const ids = markFound(tabId, fresh);
  hooks?.toast(
    ids.length
      ? `Marked ${ids.length} more ${ids.length === 1 ? 'instance' : 'instances'} of “${words}”`
      : `Every instance of “${words}” is already marked`
  );
  return ids.length;
}

/* ------------------------------------------------------------------ */
/* Applying                                                            */
/* ------------------------------------------------------------------ */

const SANITIZE_KEY = 'paperwing:redact-sanitize';

function rememberSanitize(on?: boolean): boolean {
  try {
    if (on !== undefined) localStorage.setItem(SANITIZE_KEY, on ? '1' : '0');
    return localStorage.getItem(SANITIZE_KEY) === '1';
  } catch {
    return false;
  }
}

/** The dialog Apply opens: go ahead, and sanitize too? (null: cancelled) */
function applyDialog(
  count: number,
  canSanitize: boolean
): Promise<{ sanitize: boolean } | null> {
  return new Promise((resolve) => {
    const backdrop = el('div', { class: 'dlg-backdrop' });
    const box = el('input', { type: 'checkbox', id: 'rd-sanitize' });
    box.checked = canSanitize && rememberSanitize();
    box.disabled = !canSanitize;
    const finish = (v: { sanitize: boolean } | null) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      if (v && canSanitize) rememberSanitize(box.checked);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      const top = [...document.querySelectorAll('.dlg-backdrop')].at(-1);
      if (e.key === 'Escape' && top === backdrop) {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Cancel'
    );
    cancel.addEventListener('click', () => finish(null));
    const go = el('button', { type: 'button', class: 'accent-btn' }, 'Apply');
    go.addEventListener('click', () => finish({ sanitize: box.checked }));
    const what =
      count === 1
        ? 'The text and images under the mark are taken out of the document.'
        : `The text and images under the ${count} marks are taken out of the document.`;
    backdrop.append(
      el(
        'div',
        {
          class: 'dlg rd-apply-dlg',
          role: 'dialog',
          'aria-label': 'Apply redactions',
        },
        el('div', { class: 'dlg-head' }, el('h2', {}, 'Apply redactions?')),
        el(
          'div',
          { class: 'dlg-body' },
          el('p', {}, `${what} They're gone for good once you save.`),
          el(
            'label',
            { class: 'rd-apply-check', for: 'rd-sanitize' },
            box,
            el(
              'span',
              {},
              el(
                'span',
                { class: 'rd-apply-label' },
                'Sanitize and remove hidden information'
              ),
              el(
                'small',
                { class: 'rd-apply-hint' },
                canSanitize
                  ? 'Also removes metadata, comments, attachments, scripts, links, layers and form fields, as Sanitize PDF does.'
                  : "This file has a password, so it can't be sanitized here."
              )
            )
          ),
          el('div', { class: 'dlg-actions' }, cancel, go)
        )
      )
    );
    showModal(backdrop);
    go.focus();
  });
}

const busy = new Set<string>();

/** Marks just made reach the engine a little later (the viewer writes them
 *  in batches); applied before then, they'd leave the list unapplied. So
 *  this waits until every mark is written (its commit() returns at once
 *  while a batch is under way, so it's asked, then watched) */
async function flushMarks(tabId: string): Promise<void> {
  const id = viewer?.docIdOf(tabId);
  if (!viewer || !id) return;
  try {
    const annots = viewer.cap('annotation').forDocument(id);
    const waiting = () =>
      Object.values(
        (annots.getState?.()?.byUid ?? {}) as Record<
          string,
          { commitState?: string; object?: { type?: number } }
        >
      ).some((t) => t.object?.type === REDACT && t.commitState !== 'synced');
    const end = Date.now() + 60_000;
    while (waiting() && Date.now() < end) {
      await annots.commit?.()?.toPromise?.();
      if (waiting()) await new Promise((r) => setTimeout(r, 100));
    }
  } catch {
    /* nothing waiting */
  }
}

/** Is a tab's Apply under way? */
export function applying(tabId: string): boolean {
  return busy.has(tabId);
}

/**
 * Apply all, as Acrobat's Apply: asks first (with Sanitize and remove
 * hidden information), then applies every mark. Without sanitizing it's
 * the viewer's own Apply (its Undo step is app.ts's); with it, the marks
 * are applied on the document's bytes, the redacted text cleaned from its
 * data and the document sanitized, as one step. True if applied.
 */
export async function applyAllMarks(
  tabId: string,
  onBusy?: (on: boolean) => void
): Promise<boolean> {
  const marks = pendingMarks(tabId);
  if (!viewer || !marks.length || busy.has(tabId)) return false;
  const password = viewer.password(tabId);
  const choice = await applyDialog(marks.length, !password);
  if (!choice) return false;
  busy.add(tabId);
  onBusy?.(true);
  try {
    await flushMarks(tabId);
    if (!choice.sanitize) {
      await scope(tabId)?.commitAllPending().toPromise();
      if (pendingMarks(tabId).length) {
        hooks?.error("Some marks couldn't be applied.");
        return false;
      }
      return true;
    }
    const engine = viewer.pdfEngine() as RedactEngine | null;
    if (!engine || !hooks) return false;
    const texts = marks.map((m) => m.text ?? '');
    let skipped = false;
    const ok = await hooks.change(
      tabId,
      async (bytes) => {
        const applied = await applyMarks(engine, bytes, password);
        const done = await finishRedacted(applied, { texts, sanitize: true });
        skipped = done.skipped;
        const b = done.bytes;
        return b.buffer.slice(
          b.byteOffset,
          b.byteOffset + b.byteLength
        ) as ArrayBuffer;
      },
      'Applied redactions and sanitized the document',
      "Couldn't apply the redactions"
    );
    if (ok && skipped)
      hooks.toast(
        "Applied the redactions. The file is encrypted, so it wasn't sanitized."
      );
    return ok;
  } catch (err) {
    console.error('Redactions: applying failed', err);
    hooks?.error("Couldn't apply the redactions.");
    return false;
  } finally {
    busy.delete(tabId);
    onBusy?.(false);
  }
}
