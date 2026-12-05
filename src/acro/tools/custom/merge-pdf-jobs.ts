/**
 * Combine files: what BentoPDF's merge page sends its worker, worked out
 * from Paperwing's own lists (no DOM). See logic/merge-pdf-page.ts, merge():
 * - File mode: one job per file in the list's order, every page ('all') or
 *   the file's page range;
 * - Page mode: the grid's pages in order, runs of neighbouring pages of
 *   one file joined ('range'), the rest one by one ('single').
 * The worker (public/workers/merge.worker.js) merges them with CoherentPDF
 * (mergeSame).
 */
import type { MergeJob } from '@/types';
import { parsePageRange } from '../page-select';

/** A page of one of the files, in Page mode's grid */
export interface GridPage {
  /** The file's row (its id in the list) */
  file: number;
  /** 0-based */
  index: number;
}

/** BentoPDF's key for a file: its place in the list, then its name, so two
 *  files of the same name stay apart */
export const fileKey = (place: number, name: string): string =>
  `${place}_${name}`;

export interface RangeCheck {
  ok: boolean;
  /** 0-based pages, in the order typed, repeats kept ([] when blank) */
  pages: number[];
  error: string | null;
}

/**
 * A file's Pages box: blank is every page. Paperwing's page ranges
 * (page-select.ts: "1-3, 5, 9-", "9-end", "9-~2"), plus CoherentPDF's
 * words that BentoPDF passed through to it: "odd", "even" and "end".
 * BentoPDF quietly merged every page when a range was wrong; here it's
 * said instead.
 */
export function checkRange(text: string, total: number): RangeCheck {
  const parts = text
    .split(',')
    .map((s) => s.replace(/\s+/g, '').toLowerCase())
    .filter(Boolean);
  if (!parts.length) return { ok: true, pages: [], error: null };
  const pages: number[] = [];
  for (const part of parts) {
    if (part === 'odd' || part === 'even') {
      for (let p = part === 'odd' ? 0 : 1; p < total; p += 2) pages.push(p);
      continue;
    }
    if (part === 'end') {
      if (total > 0) pages.push(total - 1);
      continue;
    }
    const r = parsePageRange(part, total);
    if (!r.ok) return { ok: false, pages: [], error: r.error };
    pages.push(...r.pages);
  }
  if (!pages.length)
    return { ok: false, pages: [], error: 'No pages in this range' };
  return { ok: true, pages, error: null };
}

/** Pages (0-based, in order) as jobs: runs of neighbouring pages joined, as
 *  BentoPDF's Page mode does */
export function runsToJobs(
  fileName: string,
  pages: number[],
  out: MergeJob[] = []
): MergeJob[] {
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    let end = start;
    while (i + 1 < pages.length && pages[i + 1] === end + 1) {
      end++;
      i++;
    }
    out.push(
      end === start
        ? { fileName, rangeType: 'single', pageIndex: start }
        : {
            fileName,
            rangeType: 'range',
            startPage: start + 1,
            endPage: end + 1,
          }
    );
  }
  return out;
}

export interface FileRow {
  id: number;
  name: string;
  /** Its page count (null: not known yet) */
  pages: number | null;
  /** The Pages box ('' = every page) */
  range: string;
}

/** File mode: the list's order, each file's range */
export function fileModeJobs(rows: FileRow[]): {
  jobs: MergeJob[];
  /** The rows used, by key */
  keys: Map<number, string>;
} {
  const jobs: MergeJob[] = [];
  const keys = new Map<number, string>();
  rows.forEach((row, place) => {
    const key = fileKey(place, row.name);
    keys.set(row.id, key);
    const text = row.range.trim();
    if (!text) {
      jobs.push({ fileName: key, rangeType: 'all' });
      return;
    }
    const r = checkRange(text, row.pages ?? 0);
    if (!r.ok) throw new Error(`${row.name}: ${r.error}`);
    runsToJobs(key, r.pages, jobs);
  });
  return { jobs, keys };
}

/** Page mode: the grid's order, neighbouring pages of a file joined */
export function pageModeJobs(
  rows: FileRow[],
  order: GridPage[]
): { jobs: MergeJob[]; keys: Map<number, string> } {
  const keys = new Map<number, string>();
  rows.forEach((row, place) => keys.set(row.id, fileKey(place, row.name)));
  const jobs: MergeJob[] = [];
  for (let i = 0; i < order.length; i++) {
    const key = keys.get(order[i].file);
    if (key === undefined) continue;
    const run = [order[i].index];
    while (
      i + 1 < order.length &&
      order[i + 1].file === order[i].file &&
      order[i + 1].index === run[run.length - 1] + 1
    )
      run.push(order[++i].index);
    runsToJobs(key, run, jobs);
  }
  // (only the files that have pages in the grid)
  const used = new Set(jobs.map((j) => j.fileName));
  for (const [id, key] of keys) if (!used.has(key)) keys.delete(id);
  return { jobs, keys };
}

/**
 * The grid's order after the files changed: pages still there keep their
 * places, pages of files added (or pages a file gained) follow at the end,
 * in the list's order. BentoPDF drew its grid again from the start; the
 * order a person made is kept here.
 */
export function syncOrder(order: GridPage[], rows: FileRow[]): GridPage[] {
  const counts = new Map(rows.map((r) => [r.id, r.pages ?? 0]));
  const seen = new Set<string>();
  const kept = order.filter((p) => {
    const n = counts.get(p.file);
    const k = `${p.file}:${p.index}`;
    if (n === undefined || p.index >= n || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  for (const r of rows)
    for (let i = 0; i < (r.pages ?? 0); i++)
      if (!seen.has(`${r.id}:${i}`)) kept.push({ file: r.id, index: i });
  return kept;
}

/** Moves the item at `from` so that it ends up at `to` */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const clamped = Math.max(0, Math.min(next.length - 1, to));
  next.splice(clamped, 0, ...next.splice(from, 1));
  return next;
}

/** The worker's error, made readable ("Pdf.PDFError("…")" → the reason) */
export function workerReason(message: string): string {
  const m = /PDFError\("([^"]+)"\)/.exec(message);
  return (m?.[1] ?? message).trim() || 'unknown error';
}
