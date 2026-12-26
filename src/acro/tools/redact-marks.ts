/**
 * Redaction marks made by Paperwing (Find text & redact, Mark pages, Mark
 * every instance) and applying them, for the Redact tool's left panel
 * (custom/redact.ts) and the Redactions panel on the right
 * (redactions-panel.ts).
 *
 * A mark is the viewer's: a Redact annotation, listed by its redaction
 * plugin as pending until it's applied. Marks made together are one step
 * (Ctrl+Z takes them all back). Applying them all asks first,
 * with its "Sanitize and remove hidden information" option.
 */
import type { Viewer } from '../viewer';
import { allows, PERMISSION } from '../permissions';
import { el } from './dom';
import { showModal } from '../modal';
import { compileSpec, coveredBy, type Rect } from '../redact-find';
import { searchDocument, type Found } from '../redact-find-run';
import {
  fitDrawnMark,
  loadProps,
  markFields,
  toolDefaults,
  type RedactProps,
} from '../redact-props';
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
  // A mark drawn by hand: its overlay text fitted to it (Auto-size text)
  v.redactMarkFilter = (a) => fitDrawnMark(a);
  // Marks made in the viewer (right-clicked text, the viewer's own
  // redaction tools) get the redaction properties from the start, not
  // only once Redact a PDF has been opened (which sets them as they change)
  v.redactDefaults = () => toolDefaults(loadProps());
  v.applyRedactDefaults?.();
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
  /** A text mark's boxes, one per line */
  rects?: Rect[];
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

/** Said when a document's permissions rule out redacting it */
export const NO_CHANGES =
  "This document's permissions don't allow changes, so it can't be redacted.";

/** Can marks be made here (the document's permissions allow changes)? */
export function canMark(tabId: string): boolean {
  const id = viewer?.docIdOf(tabId);
  if (!id) return false;
  try {
    const doc = viewer!.cap('document-manager').getDocument(id);
    // (modify contents and modify annotations, both)
    return allows(
      doc,
      PERMISSION.modifyContents | PERMISSION.modifyAnnotations,
      true
    );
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
    hooks?.toast(NO_CHANGES);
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

/** Whole pages as marks (Redact pages) */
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

/** What a mark covers: a text mark's line boxes (its rect spans every line
 *  it's on, and what's between), an area's rect */
const markRects = (m: PendingMark): Rect[] =>
  m.rects?.length ? m.rects : m.rect ? [m.rect] : [];

type Findish = Pick<Found, 'page' | 'rect'> & { rects?: Rect[] };

/**
 * Is a find already under marks (marking it again would do nothing)? Every
 * line of it covered end to end: partly covered ("John" marked, "John
 * Smith" found) isn't, as the rest would stay in. A test for many finds
 * (the marks sorted by page once).
 */
export function markedTest(
  tabId: string,
  marks = pendingMarks(tabId)
): (f: Findish) => boolean {
  const byPage = new Map<number, Rect[]>();
  for (const m of marks) {
    const list = byPage.get(m.page) ?? [];
    list.push(...markRects(m));
    byPage.set(m.page, list);
  }
  return (f) => {
    const on = byPage.get(f.page);
    return !!on?.length && coveredBy(f.rects?.length ? f.rects : [f.rect], on);
  };
}

/** A find already under marks (see markedTest) */
export function alreadyMarked(
  tabId: string,
  f: Findish,
  marks = pendingMarks(tabId)
): boolean {
  return markedTest(tabId, marks)(f);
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
  const marked = markedTest(tabId);
  const fresh = res.found.filter((f) => !marked(f));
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
 *  while a batch is under way, so it's asked, then watched). False if
 *  they weren't all written (it failed, or a minute went by) */
async function flushMarks(tabId: string): Promise<boolean> {
  const id = viewer?.docIdOf(tabId);
  if (!viewer || !id) return false;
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
    return !waiting();
  } catch (err) {
    console.error('Redactions: writing the marks failed', err);
    return false;
  }
}

/**
 * The marks (Redact annotations) the engine has on these pages: what's
 * really still waiting there, whatever the list says (an Apply that failed
 * in the engine takes them off the list all the same). Null if the engine
 * can't say.
 */
export async function engineMarkList(
  tabId: string,
  pages: Iterable<number>
): Promise<PendingMark[] | null> {
  const ed = viewer?.engineDoc(tabId);
  if (!ed?.engine?.getPageAnnotations) return null;
  const out: PendingMark[] = [];
  for (const p of new Set(pages)) {
    const page = ed.doc.pages[p];
    if (!page) continue;
    const list = (await ed.engine
      .getPageAnnotations(ed.doc, page)
      .toPromise()) as {
      type?: number;
      id?: string;
      rect?: Rect;
      segmentRects?: Rect[];
    }[];
    for (const a of list)
      if (a?.type === REDACT)
        out.push({
          id: a.id ?? '',
          page: p,
          kind: 'text',
          rect: a.rect,
          rects: a.segmentRects ?? [],
        });
  }
  return out;
}

/** Redact annotations the engine has on these pages, by page */
async function engineMarks(
  tabId: string,
  pages: Iterable<number>
): Promise<Map<number, number> | null> {
  const list = await engineMarkList(tabId, pages);
  if (!list) return null;
  const out = new Map<number, number>();
  for (const p of new Set(pages)) out.set(p, 0);
  for (const m of list) out.set(m.page, (out.get(m.page) ?? 0) + 1);
  return out;
}

/** Has the engine every mark the list shows (what Apply works from)? */
async function marksWritten(
  tabId: string,
  marks: PendingMark[]
): Promise<boolean> {
  const want = new Map<number, number>();
  for (const m of marks) want.set(m.page, (want.get(m.page) ?? 0) + 1);
  try {
    const have = await engineMarks(tabId, want.keys());
    // (an engine that can't list them: Apply's own check after is all)
    if (!have) return true;
    return [...want].every(([p, n]) => (have.get(p) ?? 0) >= n);
  } catch (err) {
    console.error('Redactions: reading the marks failed', err);
    return false;
  }
}

/** Marks still in the engine on these pages, after applying (none, if
 *  it worked: an applied mark goes) */
async function marksLeft(tabId: string, pages: number[]): Promise<number> {
  try {
    const have = await engineMarks(tabId, pages);
    return have ? [...have.values()].reduce((a, b) => a + b, 0) : 0;
  } catch (err) {
    console.error('Redactions: reading the marks failed', err);
    return 1;
  }
}

/** Is a tab's Apply under way? */
export function applying(tabId: string): boolean {
  return busy.has(tabId);
}

/**
 * Applies every mark, by the viewer's own Apply (its Undo step is app.ts's),
 * once each is in the engine: one that isn't would leave the list on Apply
 * with its text still there. 'left': some of them are still in the document.
 */
export async function commitMarks(
  tabId: string
): Promise<'applied' | 'not-ready' | 'left'> {
  try {
    const now = pendingMarks(tabId);
    if (!(await flushMarks(tabId)) || !(await marksWritten(tabId, now)))
      return 'not-ready';
    const pages = [...new Set(now.map((m) => m.page))];
    await scope(tabId)?.commitAllPending().toPromise();
    return pendingMarks(tabId).length || (await marksLeft(tabId, pages))
      ? 'left'
      : 'applied';
  } catch (err) {
    console.error('Redactions: applying failed', err);
    return 'left';
  }
}

/**
 * Apply all: asks first (with Sanitize and remove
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
    const notReady =
      "Some marks weren't ready to apply, so nothing was changed. Try Apply again.";
    if (!choice.sanitize) {
      const done = await commitMarks(tabId);
      if (done === 'applied') return true;
      hooks?.error(
        done === 'left'
          ? "Some marks couldn't be applied: what's under them is still in the document."
          : notReady
      );
      return false;
    }
    // Every mark in the engine first (as commitMarks)
    const now = pendingMarks(tabId);
    if (!(await flushMarks(tabId)) || !(await marksWritten(tabId, now))) {
      hooks?.error(notReady);
      return false;
    }
    const engine = viewer.pdfEngine() as RedactEngine | null;
    if (!engine || !hooks) return false;
    const texts = now.map((m) => m.text ?? '');
    let skipped = false;
    const ok = await hooks.change(
      tabId,
      async (bytes) => {
        // (it fails, so nothing is sanitized or replaced, if a mark is
        // missing from the bytes or one is still there after applying)
        const applied = await applyMarks(engine, bytes, password, now.length);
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
