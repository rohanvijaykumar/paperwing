/**
 * The order Tab goes through a page's fields, as a page's tab order
 * (/Tabs) asks: by row (left to right, then down), by column (top to
 * bottom, then right), or in the order the fields are in the document
 * (manually ordered, by structure, or unspecified). Used by Prepare a form
 * (its list and tab numbers) and by filling in (form-layer.ts).
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Items in reading order: by row (`'R'`), by column (`'C'`), or as given.
 * Boxes whose middles are within half a box of each other count as one
 * row (or column), so fields a little out of line still read across.
 */
export function tabSort<T>(
  items: T[],
  box: (item: T) => Box,
  order: string | null | undefined
): T[] {
  if (order !== 'R' && order !== 'C') return [...items];
  const across = order === 'R';
  const main = (b: Box) => (across ? b.y : b.x);
  const size = (b: Box) => (across ? b.height : b.width);
  const cross = (b: Box) => (across ? b.x : b.y);
  const sorted = items
    .map((item, i) => ({ item, b: box(item), i }))
    .sort(
      (a, b) => main(a.b) - main(b.b) || cross(a.b) - cross(b.b) || a.i - b.i
    );
  const lines: (typeof sorted)[] = [];
  for (const s of sorted) {
    const line = lines.at(-1);
    const first = line?.[0];
    const mid = (b: Box) => main(b) + size(b) / 2;
    if (
      line &&
      first &&
      Math.abs(mid(s.b) - mid(first.b)) < Math.max(size(s.b), size(first.b)) / 2
    )
      line.push(s);
    else lines.push([s]);
  }
  return lines.flatMap((line) =>
    line.sort((a, b) => cross(a.b) - cross(b.b) || a.i - b.i).map((s) => s.item)
  );
}
