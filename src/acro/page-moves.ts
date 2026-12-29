/**
 * Where each page goes when a document's pages are moved, added or removed:
 * for tools that keep something by page number before it's in the document
 * (what Fill & Sign has placed, a watermark's settings for each page), so it
 * stays with its page. Page numbers are 0-based.
 */

/** A page's new place, or -1 when it's gone. `grew`: how many pages more the
 *  document has (only known once it has them) */
export type PageMoves = (page: number, grew: number) => number;

/** Pages added before page `at` (the page count: at the end) */
export const added =
  (at: number): PageMoves =>
  (page, grew) =>
    page >= at ? page + grew : page;

/** These pages removed */
export const removed =
  (pages: number[]): PageMoves =>
  (page) =>
    pages.includes(page) ? -1 : page - pages.filter((p) => p < page).length;

/** These pages (sorted) moved to just before the page now at `before` */
export const moved =
  (pages: number[], before: number): PageMoves =>
  (page) => {
    const at = before - pages.filter((p) => p < before).length;
    const k = pages.indexOf(page);
    if (k >= 0) return at + k;
    const rest = page - pages.filter((p) => p < page).length;
    return rest < at ? rest : rest + pages.length;
  };

/** Every page's new place, for a document that had `had` pages and now has
 *  `has` */
export const placesOf = (
  moves: PageMoves,
  had: number,
  has: number
): number[] => Array.from({ length: had }, (_, p) => moves(p, has - had));

/** The same change taken back: every page's place before it (`has`: the
 *  page count after it). A page it added is gone */
export function takenBack(places: number[], has: number): number[] {
  const back = new Array<number>(has).fill(-1);
  places.forEach((to, from) => {
    if (to >= 0 && to < has) back[to] = from;
  });
  return back;
}
