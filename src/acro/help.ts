/**
 * The user manual, inside the app. It's built with the app (manual/, into
 * dist/manual), so it always matches this version and works offline.
 *
 * - Help ▸ Paperwing manual opens it; on the desktop in a window of its own
 *   (main.cjs), in a browser in a new tab.
 * - F1 opens the page for what you're doing: the open dialog or menu, the
 *   tool in the panel, the open side panel, or the document or Home.
 *   Places say which page is theirs with helpContext('name', element); the
 *   pages say which names they cover (`help:` in their front matter), and
 *   manual/scripts/check.mjs keeps the two lists the same.
 * - The ? in a tool panel's header opens that tool's page.
 * - Command search finds the manual's pages.
 */
import { desktop } from './desktop';

interface HelpMap {
  /** Tool id → page ('tools/compress-pdf', or 'tools/x#tool-id') */
  tools: Record<string, string>;
  /** Help context → page */
  contexts: Record<string, string>;
}

/** One page (or one tool on a page about several) in search.json */
export interface ManualEntry {
  /** Page, maybe with '#anchor' */
  id: string;
  /** Title */
  t: string;
  /** Summary */
  s: string;
  /** Chapter */
  c: string;
  /** Keywords */
  k: string;
  /** Headings */
  h: string;
  /** Text */
  x: string;
}

const base = () => new URL('manual/', document.baseURI).href;

let helpMap: Promise<HelpMap | null> | null = null;
let entries: Promise<ManualEntry[]> | null = null;

function loadJson<T>(name: string): Promise<T | null> {
  return fetch(base() + name)
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch((): null => null);
}

/** Marks `el` (a dialog, menu or panel) as the place F1 explains with the
 *  manual's page for `context`. Returns the context. */
export function helpContext(context: string, el?: Element | null): string {
  if (el instanceof HTMLElement) el.dataset.help = context;
  return context;
}

/** The innermost marked place that's on screen, if any: the last dialog
 *  or menu opened wins over panels */
export function markedHelpContext(): string | null {
  const marked = [
    ...document.querySelectorAll<HTMLElement>('[data-help]'),
  ].filter((el) => el.isConnected && el.getClientRects().length > 0);
  const overlay = marked.filter((el) =>
    el.closest('.dlg-backdrop, #popover-layer, .popover, .menu')
  );
  return (overlay.at(-1) ?? marked.at(-1))?.dataset.help ?? null;
}

/** Opens the manual at `page` ('tools/compress-pdf', maybe with
 *  '#anchor'), or at its start */
export function openManual(page = 'index'): void {
  if (desktop?.openManual) {
    void desktop.openManual(page);
    return;
  }
  const [slug, anchor] = page.split('#');
  window.open(
    `${base()}${slug}.html${anchor ? `#${anchor}` : ''}`,
    'paperwing-manual'
  );
}

/** Opens the manual's page for a tool or a help context (its start if
 *  there's none) */
export async function openHelpFor(
  what: { tool?: string; context?: string | null } = {}
): Promise<void> {
  helpMap ??= loadJson<HelpMap>('help-map.json');
  const map = await helpMap;
  const page =
    (what.tool && map?.tools[what.tool]) ||
    (what.context && map?.contexts[what.context]) ||
    'index';
  openManual(page);
}

/** The manual as a PDF: saved and opened on the desktop, opened in a
 *  browser */
export function openManualPdf(): void {
  if (desktop?.saveManualPdf) {
    void desktop.saveManualPdf();
    return;
  }
  window.open(`${base()}paperwing-manual.pdf`, '_blank', 'noopener');
}

/** Loads the search index, for searchManual (call as the search opens) */
export function preloadManualSearch(): Promise<ManualEntry[]> {
  entries ??= loadJson<ManualEntry[]>('search.json').then((e) => e ?? []);
  return entries;
}

/** The pages that best match `query` (every word must match somewhere),
 *  best first. Empty until preloadManualSearch has loaded. */
export function searchManual(
  query: string,
  loaded: ManualEntry[],
  limit = 4
): ManualEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { e: ManualEntry; score: number }[] = [];
  for (const e of loaded) {
    if (e.id === 'index') continue;
    const title = e.t.toLowerCase();
    const keys = `${e.k} ${e.c}`.toLowerCase();
    const heads = e.h.toLowerCase();
    const text = `${e.s} ${e.x}`.toLowerCase();
    let score = 0;
    let all = true;
    for (const w of words) {
      const s =
        (title.startsWith(w) ? 12 : 0) +
        (new RegExp(`\\b${escapeRegExp(w)}`).test(title) ? 8 : 0) +
        (new RegExp(`\\b${escapeRegExp(w)}`).test(keys) ? 4 : 0) +
        (heads.includes(w) ? 2 : 0) +
        (text.includes(w) ? 1 : 0);
      if (!s) {
        all = false;
        break;
      }
      score += s;
    }
    if (all) scored.push({ e, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.e);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
