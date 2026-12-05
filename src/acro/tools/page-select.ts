/**
 * The page selection shared by page tools and Page thumbnails
 * (review/tool-audit/RULES.md): "Selected thumbnails fill the tool's page
 * range in the left panel, and the other way round." This links one
 * page-range field to the selection, both ways, and holds the page-range
 * parsing and formatting the tools share.
 *
 * - `PageSelection` is the selection itself: the shell's (Page thumbnails,
 *   through `selectionOf(host)`), or Organize's grid, which also follows the
 *   shell's.
 * - `linkPageField(input, …)` links an <input> the tool owns.
 * - `linkSpecPanel(container, spec, …)` links a spec panel's `pages` field
 *   (panel.ts). It listens on a container that outlives the panel's own
 *   element, because the panel draws itself again (setValues, Reset).
 *
 * Page numbers in a field are 1-based; selections are 0-based.
 */
import type { CustomToolHost } from './custom';
import type { ToolSpec } from './spec';

export interface PageSelection {
  /** The selected pages, 0-based and sorted; [] when none */
  get(): number[];
  /** Selects these pages ([] clears) */
  set(pages: number[]): void;
  /** The selection changed (from anywhere but this call's own set) */
  on(fn: (pages: number[]) => void): () => void;
}

/** What the shell gives once it has the requests in
 *  custom-notes-organize.md; until then a selection local to the tab */
interface SelectionHost {
  pageSelection?(): number[];
  setPageSelection?(pages: number[]): void;
  onPageSelection?(fn: (pages: number[]) => void): () => void;
}

/** A selection kept here, per tab, while the shell has none to share */
const local = new Map<string, { pages: number[]; fns: Set<() => void> }>();

/** The tab's page selection: Page thumbnails' once the shell offers it */
export function selectionOf(
  host: Pick<CustomToolHost, 'tabId'> & SelectionHost
): PageSelection {
  if (host.pageSelection && host.setPageSelection && host.onPageSelection) {
    const h = host as Required<SelectionHost>;
    return {
      get: () => normalize(h.pageSelection()),
      set: (pages) => h.setPageSelection(normalize(pages)),
      on: (fn) => h.onPageSelection((p) => fn(normalize(p))),
    };
  }
  let entry = local.get(host.tabId);
  if (!entry) local.set(host.tabId, (entry = { pages: [], fns: new Set() }));
  const e = entry;
  return {
    get: () => [...e.pages],
    set: (pages) => {
      const next = normalize(pages);
      if (same(next, e.pages)) return;
      e.pages = next;
      for (const fn of [...e.fns]) fn();
    },
    on: (fn) => {
      const wrapped = () => fn([...e.pages]);
      e.fns.add(wrapped);
      return () => {
        e.fns.delete(wrapped);
        if (!e.fns.size && !e.pages.length) local.delete(host.tabId);
      };
    },
  };
}

function normalize(pages: Iterable<number>): number[] {
  return [...new Set(pages)]
    .filter((p) => Number.isInteger(p) && p >= 0)
    .sort((a, b) => a - b);
}

function same(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/* Page ranges --------------------------------------------------------- */

export interface RangeResult {
  ok: boolean;
  /** 0-based, in the order typed (empty when not ok) */
  pages: number[];
  /** The comma sections, 1-based */
  parts: { start: number; end: number }[];
  /** What's wrong (null when ok) */
  error: string | null;
}

const fail = (error: string): RangeResult => ({
  ok: false,
  pages: [],
  parts: [],
  error,
});

/**
 * Reads "1-3, 5, 9-12" (also "9-" and "9-end": to the last page, and
 * "9-~2": to the second from last, as BentoPDF's split). Pages are
 * 0-based in the result, in the order typed, repeats kept; `parts` are the
 * comma sections, 1-based. Blank is an error here: callers that take blank
 * as "all pages" check first.
 */
export function parsePageRange(text: string, total: number): RangeResult {
  const parts = text
    .split(',')
    .map((s) => s.replace(/\s+/g, ''))
    .filter(Boolean);
  if (!parts.length) return fail('Enter a page range, like 1-3, 5, 9-12');
  const pages: number[] = [];
  const out: { start: number; end: number }[] = [];
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+|end|~\d+)?)?$/i.exec(part);
    if (!m) return fail(`"${part}" isn't a page or range`);
    const start = parseInt(m[1], 10);
    const open = part.includes('-');
    const end = !open
      ? start
      : !m[2] || /^end$/i.test(m[2])
        ? total
        : m[2].startsWith('~')
          ? total - parseInt(m[2].slice(1), 10) + 1
          : parseInt(m[2], 10);
    if (start < 1) return fail('Pages start at 1');
    if (end < 1) return fail(`"${part}" is past the start of the document`);
    for (const p of [start, end])
      if (p > total)
        return fail(
          `Page ${p} is past the end (${total} ${total === 1 ? 'page' : 'pages'})`
        );
    if (end < start) return fail(`Range "${part}" goes backwards`);
    out.push({ start, end });
    for (let p = start; p <= end; p++) pages.push(p - 1);
  }
  return { ok: true, pages, parts: out, error: null };
}

/** 0-based pages as a range, runs joined: [0,1,2,4] → "1-3, 5" */
export function formatPageRange(pages: Iterable<number>): string {
  const sorted = normalize(pages);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    runs.push(
      i === j ? `${sorted[i] + 1}` : `${sorted[i] + 1}-${sorted[j] + 1}`
    );
    i = j + 1;
  }
  return runs.join(', ');
}

/* Linking a field ------------------------------------------------------ */

export interface LinkOptions {
  /** The document's page count now */
  total(): number;
}

/**
 * Links a page-range input to the selection, both ways:
 * - typing a valid range selects those pages (an invalid one leaves the
 *   selection alone; the tool shows its own error);
 * - selecting thumbnails writes their range into the field, as typing
 *   would (an `input` event, so a spec panel keeps its value).
 * When the selection is cleared, a field it had filled is cleared too; a
 * range the user typed stays. Returns the unlink.
 */
export function linkPageField(
  input: HTMLInputElement,
  sel: PageSelection,
  opts: LinkOptions
): () => void {
  return linkWith(() => input, input, sel, opts);
}

/**
 * Links a spec panel's page-range field (panel.ts draws it as
 * `#tp-<spec id>-<key>-<n>`). `container` must outlive the panel's own
 * element (the shell's `.native-tool` holder): the panel replaces its
 * element when it draws itself again. With several `pages` fields (Page
 * labels' rules), the one last typed in or focused is linked, else the
 * first shown. Returns the unlink.
 */
export function linkSpecPanel(
  container: HTMLElement,
  spec: ToolSpec,
  sel: PageSelection,
  opts: LinkOptions
): () => void {
  // (a repeat's rows have their own: Page labels' rule cards)
  const keys = spec.groups
    .flatMap((g) => g.fields)
    .flatMap((f) => (f.kind === 'repeat' ? f.fields : [f]))
    .filter((f) => f.kind === 'pages')
    .map((f) => f.key);
  if (!keys.length) return () => {};
  const prefixes = keys.map((k) => `tp-${spec.id}-${k}-`);
  const isField = (n: EventTarget | null): n is HTMLInputElement =>
    n instanceof HTMLInputElement && prefixes.some((p) => n.id.startsWith(p));
  let lastKey: string | null = null;
  /** The field last focused (one of a repeat's rows) */
  let lastInput: HTMLInputElement | null = null;
  const keyOf = (input: HTMLInputElement) =>
    keys[prefixes.findIndex((p) => input.id.startsWith(p))] ?? null;
  const onFocus = (e: Event) => {
    if (isField(e.target)) {
      lastKey = keyOf(e.target);
      lastInput = e.target;
    }
  };
  container.addEventListener('focusin', onFocus);
  const current = (): HTMLInputElement | null => {
    const all = [
      ...container.querySelectorAll<HTMLInputElement>('input[id^="tp-"]'),
    ].filter(isField);
    const shown = all.filter((i) => !i.closest('[hidden]'));
    return (
      (lastInput && shown.includes(lastInput) ? lastInput : null) ??
      shown.find((i) => lastKey && keyOf(i) === lastKey) ??
      shown[0] ??
      null
    );
  };
  const unlink = linkWith(current, container, sel, opts, isField);
  return () => {
    container.removeEventListener('focusin', onFocus);
    unlink();
  };
}

function linkWith(
  field: () => HTMLInputElement | null,
  listenOn: HTMLElement,
  sel: PageSelection,
  opts: LinkOptions,
  accept: (t: EventTarget | null) => boolean = () => true
): () => void {
  /** What the selection last wrote into the field */
  let written: string | null = null;
  let writing = false;
  const onInput = (e: Event) => {
    if (writing || !accept(e.target)) return;
    const input = e.target as HTMLInputElement;
    if (input !== field()) return;
    written = null;
    const text = input.value.trim();
    if (!text) {
      sel.set([]);
      return;
    }
    const r = parsePageRange(text, opts.total());
    if (r.ok) sel.set(r.pages);
  };
  listenOn.addEventListener('input', onInput);
  const write = (pages: number[]) => {
    const input = field();
    if (!input) return;
    let text: string;
    if (pages.length) text = formatPageRange(pages);
    else if (written !== null && input.value === written) text = '';
    else return;
    // (the field already says these pages: leave the user's wording)
    const now = parsePageRange(input.value, opts.total());
    if (pages.length && now.ok && same(normalize(now.pages), pages)) return;
    if (input.value === text) return;
    writing = true;
    try {
      input.value = text;
      written = text || null;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      writing = false;
    }
  };
  const off = sel.on(write);
  // A selection made before the tool opened fills the field at once
  const start = sel.get();
  if (start.length) queueMicrotask(() => write(start));
  return () => {
    listenOn.removeEventListener('input', onInput);
    off();
  };
}
