// The order text is selected in (reskin/reading-order.js, copied into the
// viewer by reskin/viewer-patches.ts): where the text is on the page, not
// the order the file draws it in, without breaking columns or tables.
import { describe, expect, it } from 'vitest';
import {
  __pwOrd,
  __pwParts,
  __pwRank,
  __pwReadingOrder,
  __pwSep,
  __pwLine,
} from '../../reskin/reading-order.js';

type Glyph = {
  x: number;
  y: number;
  width: number;
  height: number;
  flags: number;
};
type Run = { charStart: number; glyphs: Glyph[] };

/** A page's geometry from pieces of text, each [text, x, y] in the order
 *  the file draws them (one run each; 6 wide, 10 high a character; a line
 *  break after each piece, as PDFium adds one) */
function page(pieces: [string, number, number][], breaks = true) {
  const runs: Run[] = [];
  const text: string[] = [];
  let i = 0;
  for (const [s, x, y] of pieces) {
    const glyphs: Glyph[] = [];
    for (let k = 0; k < s.length; k++) {
      glyphs.push({
        x: x + 6 * k,
        y,
        width: 6,
        height: 10,
        flags: s[k] === ' ' ? 1 : 0,
      });
      text.push(s[k]);
    }
    if (breaks) {
      glyphs.push({ x: 0, y: 0, width: 0, height: 0, flags: 2 });
      text.push('\n');
    }
    runs.push({ charStart: i, glyphs });
    i += glyphs.length;
  }
  return { geometry: { runs }, text };
}

/** The page's text in reading order (line breaks left out) */
function read(p: ReturnType<typeof page>): string {
  const o = __pwReadingOrder(p.geometry);
  const idx = o?.order ? Array.from(o.order) : p.text.map((_, i) => i);
  return idx
    .map((i) => p.text[i])
    .join('')
    .replace(/\n/g, '|');
}

/** The text selected from piece a's first character to piece b's last */
function select(p: ReturnType<typeof page>, from: number, to: number) {
  const parts = __pwParts(p.geometry, from, to) ?? [];
  return parts
    .map(([s, e]) => p.text.slice(s, e + 1).join(''))
    .join('/')
    .replace(/\n/g, '');
}

describe('reading order', () => {
  it('reads a page drawn out of order top to bottom', () => {
    // A web page printed: the heading, the second paragraph, then the boxed
    // note and the first list line drawn last
    const p = page([
      ['Heading', 50, 50],
      ['Second para', 50, 110],
      ['Last para', 50, 170],
      ['Boxed note', 60, 140],
      ['1 First item', 50, 80],
    ]);
    expect(read(p)).toBe(
      'Heading|1 First item|Second para|Boxed note|Last para|'
    );
  });

  it('selects what is between the ends on the page', () => {
    const p = page([
      ['Heading', 50, 50],
      ['Second para', 50, 110],
      ['Last para', 50, 170],
      ['Boxed note', 60, 140],
      ['1 First item', 50, 80],
    ]);
    // From the heading's first character to the last paragraph's last
    const start = 0;
    const end = 8 + 12 + 10 - 2; // "Last para"'s 'a'
    expect(select(p, start, end).replace(/\//g, '')).toBe(
      'Heading1 First itemSecond paraBoxed noteLast para'
    );
    // From the heading to the second paragraph: the list line too, not the
    // note under it
    expect(select(p, 0, 8 + 10).replace(/\//g, '')).toBe(
      'Heading1 First itemSecond para'
    );
  });

  it('puts key labels drawn after their line in their place on it', () => {
    const p = page(
      [
        ['Choose Menu ', 50, 50],
        [' or ', 158, 50],
        ['Next line', 50, 70],
        ['Ctrl', 122, 50],
        ['K', 182, 50],
      ],
      false
    );
    expect(read(p)).toBe('Choose Menu Ctrl or KNext line');
  });

  it('keeps two columns one after the other, as the file draws them', () => {
    const left: [string, number, number][] = [];
    const right: [string, number, number][] = [];
    for (let k = 0; k < 6; k++) {
      left.push([`left line ${k}`, 40, 100 + 14 * k]);
      right.push([`right line ${k}`, 300, 100 + 14 * k]);
    }
    const p = page([['Title across', 40, 60], ...left, ...right]);
    expect(__pwReadingOrder(p.geometry)?.order ?? null).toBeNull();
    expect(read(p).startsWith('Title across|left line 0|left line 1|')).toBe(
      true
    );
  });

  it('keeps a table drawn row by row in rows', () => {
    const rows: [string, number, number][] = [];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 3; c++)
        rows.push([`r${r}c${c}`, 40 + 120 * c, 100 + 20 * r]);
    const p = page(rows);
    expect(__pwReadingOrder(p.geometry)?.order ?? null).toBeNull();
  });

  it('keeps a table drawn column by column in columns', () => {
    const cells: [string, number, number][] = [];
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 4; r++)
        cells.push([`r${r}c${c}`, 40 + 120 * c, 100 + 20 * r]);
    const p = page(cells);
    expect(__pwReadingOrder(p.geometry)?.order ?? null).toBeNull();
  });

  it('reads two columns drawn out of order column by column', () => {
    const p = page([
      ['right line 0', 300, 100],
      ['left line 0', 40, 100],
      ['left line 1', 40, 114],
      ['right line 1', 300, 114],
      ['left line 2', 40, 128],
      ['right line 2', 300, 128],
    ]);
    // No order to go by: rows (left, right, left, right…) or columns, as
    // long as each line stays whole
    const t = read(p);
    for (const l of ['left line 0', 'right line 2'])
      expect(t).toContain(l + '|');
  });

  it('leaves text set up and down the page as the file has it', () => {
    const runs: Run[] = [];
    const glyphs: Glyph[] = [];
    for (let k = 0; k < 20; k++)
      glyphs.push({ x: 100, y: 300 - 8 * k, width: 10, height: 8, flags: 0 });
    runs.push({ charStart: 0, glyphs });
    const g2: Glyph[] = [];
    for (let k = 0; k < 20; k++)
      g2.push({ x: 120, y: 300 - 8 * k, width: 10, height: 8, flags: 0 });
    runs.push({ charStart: 20, glyphs: g2 });
    expect(__pwReadingOrder({ runs })?.order ?? null).toBeNull();
  });

  it('keeps right-to-left text in the file order along its line', () => {
    const glyphs: Glyph[] = [];
    for (let k = 0; k < 10; k++)
      glyphs.push({ x: 300 - 7 * k, y: 50, width: 6, height: 10, flags: 0 });
    for (let k = 0; k < 10; k++)
      glyphs.push({ x: 300 - 7 * k, y: 70, width: 6, height: 10, flags: 0 });
    expect(
      __pwReadingOrder({ runs: [{ charStart: 0, glyphs }] })?.order ?? null
    ).toBeNull();
  });

  it('copes with empty and odd pages', () => {
    expect(__pwOrd({ runs: [] })).toBeNull();
    expect(__pwOrd(null)).toBeNull();
    const one = page([['A', 10, 10]]);
    expect(__pwReadingOrder(one.geometry)?.order ?? null).toBeNull();
    const blanks = {
      runs: [
        {
          charStart: 0,
          glyphs: [
            { x: 0, y: 0, width: 0, height: 0, flags: 2 },
            { x: 0, y: 0, width: 0, height: 0, flags: 2 },
          ],
        },
      ],
    };
    expect(__pwReadingOrder(blanks)?.order ?? null).toBeNull();
    expect(__pwParts(blanks, -1, -1)).toEqual([[0, 1]]);
    expect(__pwRank(blanks, 5)).toBe(5);
  });

  it('puts every character in the order exactly once', () => {
    // Random pieces all over the page
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pieces: [string, number, number][] = [];
    for (let k = 0; k < 300; k++)
      pieces.push([
        'w'.repeat(1 + Math.floor(rnd() * 12)),
        Math.floor(rnd() * 500),
        Math.floor(rnd() * 700),
      ]);
    const p = page(pieces);
    const o = __pwReadingOrder(p.geometry);
    expect(o).not.toBeNull();
    const seen = new Set(Array.from(o!.order));
    expect(seen.size).toBe(p.text.length);
    for (let i = 0; i < p.text.length; i++)
      expect(o!.order[o!.rank[i]]).toBe(i);
  });

  it('is quick on a crowded page', () => {
    const pieces: [string, number, number][] = [];
    for (let l = 0; l < 120; l++)
      for (let c = 0; c < 2; c++)
        pieces.push(['x'.repeat(60), 30 + 330 * c, 20 + 6.5 * l]);
    // drawn in a shuffled order
    pieces.sort(
      (a, b) => ((a[1] * 7 + a[2] * 13) % 17) - ((b[1] * 7 + b[2] * 13) % 17)
    );
    const p = page(pieces);
    const t = performance.now();
    __pwReadingOrder(p.geometry);
    expect(performance.now() - t).toBeLessThan(500);
  });

  it('keeps table rows whose cells run over lines, drawn cell by cell', () => {
    // Name over two lines, phone on one, address over three, the date in
    // the middle of the row, hardly a gap between address and date
    const cells: [string, number, number][] = [];
    for (let r = 0; r < 4; r++) {
      const y = 100 + 44 * r;
      cells.push([`Name${r}`, 40, y], ['Surname', 40, y + 12]);
      cells.push([`555-010${r}`, 100, y]);
      cells.push(
        ['1 Main Street,', 170, y],
        ['Floor 4, Greenville', 170, y + 12],
        ['SC 29601', 170, y + 24]
      );
      cells.push([`0${r}/01/1970`, 285, y + 12]);
    }
    const p = page(cells);
    expect(__pwReadingOrder(p.geometry)?.order ?? null).toBeNull();
  });

  it('reads a table caption right on top of the first row first', () => {
    const p = page([
      ['A table', 40, 60],
      ['Table 1. Results', 200, 90],
      ['Region', 40, 101],
      ['Q1', 200, 101],
      ['Q2', 300, 101],
      ['North', 40, 116],
      ['420', 200, 116],
      ['510', 300, 116],
    ]);
    expect(read(p)).toBe(
      'A table|Table 1. Results|Region|Q1|Q2|North|420|510|'
    );
  });

  it('keeps a right-to-left line with a number in it in the file order', () => {
    const glyphs: Glyph[] = [];
    // a word written leftward, a space, a number written rightward to the
    // left of it, a space, another word leftward
    for (let k = 0; k < 6; k++)
      glyphs.push({ x: 300 - 7 * k, y: 50, width: 6, height: 10, flags: 0 });
    glyphs.push({ x: 258 - 7, y: 50, width: 6, height: 10, flags: 1 });
    for (let k = 0; k < 4; k++)
      glyphs.push({ x: 216 + 6 * k, y: 50, width: 6, height: 10, flags: 0 });
    glyphs.push({ x: 209, y: 50, width: 6, height: 10, flags: 1 });
    for (let k = 0; k < 6; k++)
      glyphs.push({ x: 202 - 7 * k, y: 50, width: 6, height: 10, flags: 0 });
    // the next line, the same way
    for (let k = 0; k < 12; k++)
      glyphs.push({ x: 300 - 7 * k, y: 66, width: 6, height: 10, flags: 0 });
    expect(
      __pwReadingOrder({ runs: [{ charStart: 0, glyphs }] })?.order ?? null
    ).toBeNull();
  });

  it("reads a slide's text before the chart beside it", () => {
    const body: [string, number, number][] = [];
    for (let k = 0; k < 6; k++) body.push([`body line ${k}`, 40, 100 + 15 * k]);
    const p = page([
      ['Title', 40, 40],
      ...body,
      // the chart's scale, drawn from the bottom up, its top above the text
      ['0', 400, 300],
      ['7', 400, 250],
      ['14', 400, 200],
      ['21', 400, 150],
      ['28', 400, 95],
      ['Q1', 420, 320],
      ['Q2', 460, 320],
    ]);
    const t = read(p);
    expect(t.startsWith('Title|body line 0|body line 1|')).toBe(true);
    expect(t).toContain('body line 5|28|21|14|7|0|');
  });

  it("reads a page header's two ends first, and a footer's last", () => {
    const body: [string, number, number][] = [];
    for (let k = 0; k < 8; k++) body.push([`body line ${k}`, 40, 100 + 15 * k]);
    const p = page([
      ...body,
      ['Annual report', 40, 10],
      ['Internal', 400, 10],
      ['Footer', 40, 680],
      ['Page 1', 400, 680],
    ]);
    const t = read(p);
    expect(t.startsWith('Annual report|Internal|body line 0|')).toBe(true);
    expect(t.endsWith('body line 7|Footer|Page 1|')).toBe(true);
  });

  it('joins pieces on one line with a space, others with a line break', () => {
    const p = page(
      [
        ['Choose Menu ', 50, 50],
        ['Next line', 50, 70],
        ['Ctrl', 122, 50],
      ],
      false
    );
    // "Choose Menu " ends at 11, "Ctrl" starts at 21, "Next line" at 12
    expect(__pwSep(p.geometry, 11, 21)).toBe(' ');
    expect(__pwSep(p.geometry, 24, 12)).toBe('\r\n');
  });
});

describe('the line a triple click takes', () => {
  it('is the whole line as seen, list number and labels too', () => {
    const p = page(
      [
        ['Heading', 40, 30],
        ['Choose Menu ', 80, 50],
        ['Next line', 80, 70],
        ['Ctrl', 152, 50],
        ['1', 62, 50],
      ],
      false
    );
    // 'M' of "Menu" is character 7 + 7
    const l = __pwLine(p.geometry, 14);
    expect(l).not.toBeNull();
    const parts = __pwParts(p.geometry, l![0], l![1])!;
    expect(
      parts.map(([a, b]) => p.text.slice(a, b + 1).join('')).join('|')
    ).toBe('1|Choose Menu |Ctrl');
  });
});
