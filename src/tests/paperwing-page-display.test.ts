// Page display (src/acro/page-display.ts): the layout a document asks for,
// the viewer's spreads for each display, and the page turner that shows a
// page (or spread) at a time over the viewer's continuous layout.
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  PageTurner,
  documentLayout,
  isLayout,
  pageAtATime,
  readRow,
  rowAt,
  rowFits,
  rowRange,
  rowScroll,
  spreadMode,
  twoUp,
  type Row,
} from '../acro/page-display';

async function pdf(layout?: string, objectStreams = false) {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (layout) doc.catalog.set(PDFName.of('PageLayout'), PDFName.of(layout));
  const bytes = await doc.save({ useObjectStreams: objectStreams });
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

describe('the layout a document asks for', () => {
  it.each([
    ['SinglePage', { layout: 'single', cover: false }],
    ['OneColumn', { layout: 'scroll', cover: false }],
    ['TwoColumnLeft', { layout: 'twoScroll', cover: false }],
    ['TwoColumnRight', { layout: 'twoScroll', cover: true }],
    ['TwoPageLeft', { layout: 'two', cover: false }],
    ['TwoPageRight', { layout: 'two', cover: true }],
  ])('/PageLayout /%s', async (name, want) => {
    expect(documentLayout(await pdf(name))).toEqual(want);
  });

  it('none, or one it does not know: nothing asked', async () => {
    expect(documentLayout(await pdf())).toBeNull();
    expect(documentLayout(await pdf('Sideways'))).toBeNull();
    expect(documentLayout(new ArrayBuffer(0))).toBeNull();
  });

  it('the last one wins (an incremental update changes it)', () => {
    const text =
      '%PDF-1.7\n1 0 obj <</Type/Catalog/PageLayout /SinglePage>> endobj\n' +
      'trailer\n1 0 obj <</Type/Catalog/PageLayout/TwoPageRight>> endobj\n';
    expect(
      documentLayout(new TextEncoder().encode(text).buffer as ArrayBuffer)
    ).toEqual({
      layout: 'two',
      cover: true,
    });
  });

  it('whitespace between the key and its name', () => {
    const text = '<</PageLayout\r\n\t/OneColumn>>';
    expect(
      documentLayout(new TextEncoder().encode(text).buffer as ArrayBuffer)
        ?.layout
    ).toBe('scroll');
  });

  it('a name that only starts the same is not it', () => {
    const text = '<</PageLayoutX /SinglePage>>';
    // (the scan reads /PageLayout then wants a name: "X" isn't one)
    expect(
      documentLayout(new TextEncoder().encode(text).buffer as ArrayBuffer)
    ).toBeNull();
  });

  it('a big file is read quickly', () => {
    const big = new Uint8Array(40 * 1024 * 1024);
    for (let i = 0; i < big.length; i += 97) big[i] = 47; // slashes all over
    const tail = new TextEncoder().encode('/PageLayout/TwoColumnLeft');
    big.set(tail, big.length - tail.length - 10);
    const t = performance.now();
    expect(documentLayout(big.buffer)?.layout).toBe('twoScroll');
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('displays', () => {
  it('spread modes: none, pairs from page 1, or page 1 alone', () => {
    expect(spreadMode({ layout: 'single', cover: true })).toBe('none');
    expect(spreadMode({ layout: 'scroll', cover: true })).toBe('none');
    expect(spreadMode({ layout: 'two', cover: false })).toBe('odd');
    expect(spreadMode({ layout: 'twoScroll', cover: true })).toBe('even');
  });
  it('kinds', () => {
    expect(['single', 'scroll', 'two', 'twoScroll'].every(isLayout)).toBe(true);
    expect(isLayout('automatic')).toBe(false);
    expect(isLayout(undefined)).toBe(false);
    expect(twoUp('two') && twoUp('twoScroll') && !twoUp('single')).toBe(true);
    expect(
      pageAtATime('single') && pageAtATime('two') && !pageAtATime('scroll')
    ).toBe(true);
  });
});

const ROWS: Row[] = [
  { top: 10, height: 800, pages: [0] },
  { top: 820, height: 800, pages: [1, 2] },
  { top: 1630, height: 800, pages: [3, 4] },
];

describe('rows', () => {
  it('the row at a point, or the nearest', () => {
    expect(rowAt(ROWS, 0)).toBe(0);
    expect(rowAt(ROWS, 400)).toBe(0);
    expect(rowAt(ROWS, 815)).toBe(0);
    expect(rowAt(ROWS, 819)).toBe(1);
    expect(rowAt(ROWS, 2000)).toBe(2);
    expect(rowAt(ROWS, 99999)).toBe(2);
  });
  it('a row that fits is centred; a taller one shows its top, or its bottom', () => {
    expect(rowScroll(ROWS[1], 1000, 'top')).toBe(720);
    expect(rowRange(ROWS[1], 1000)).toEqual([720, 720]);
    expect(rowScroll(ROWS[1], 500, 'top')).toBe(810);
    expect(rowScroll(ROWS[1], 500, 'bottom')).toBe(820 + 800 - 500 + 10);
    expect(rowRange(ROWS[1], 500)).toEqual([810, 1130]);
  });
  it('a row as tall as the window less its edges: where both ways meet', () => {
    const r = { top: 100, height: 980, pages: [0] };
    expect(rowFits(r, 1000)).toBe(true);
    expect(rowRange(r, 1000)).toEqual([90, 90]);
    expect(rowFits({ ...r, height: 981 }, 1000)).toBe(false);
    expect(rowRange({ ...r, height: 981 }, 1000)).toEqual([90, 91]);
  });
});

/** A scroll area and a viewer page list, as the turner sees them */
function host(view = 1000, rows = ROWS) {
  const area = document.createElement('div');
  let top = 0;
  Object.defineProperties(area, {
    clientHeight: { get: () => view },
    scrollHeight: { get: () => 3000 },
    clientWidth: { get: () => 800 },
    scrollWidth: { get: () => 800 },
    scrollTop: {
      get: () => top,
      set: (v: number) => {
        top = v;
      },
    },
  });
  const shadowHost = document.createElement('div');
  const root = shadowHost.attachShadow({ mode: 'open' });
  const turned = vi.fn();
  const turner = new PageTurner({
    area: () => area,
    root: () => root,
    rows: () => rows,
    currentPage: () => 1,
    turned,
  });
  return { area, root, turned, turner, top: () => top };
}
const press = (key: string, more: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key, ...more });

describe('a page at a time', () => {
  it('shows only the row being read, and turns a row at a time', () => {
    const h = host();
    h.turner.enable();
    expect(h.turner.page()).toBe(1);
    const css = () =>
      h.root.querySelector('style[data-pw="page-turner"]')?.textContent ?? '';
    expect(css()).toContain('[data-page-index="0"]');
    expect(css()).not.toContain('[data-page-index="1"]');
    expect(h.turner.turn(1)).toBe(true);
    expect(h.turner.page()).toBe(2);
    expect(css()).toContain('[data-page-index="1"]');
    expect(css()).toContain('[data-page-index="2"]');
    expect(h.top()).toBe(720);
    expect(h.turned).toHaveBeenLastCalledWith(2);
    h.turner.turn(1);
    expect(h.turner.turn(1)).toBe(false); // (the last row)
    h.turner.first();
    expect(h.turner.page()).toBe(1);
    h.turner.last();
    expect(h.turner.page()).toBe(4);
  });

  it('keys: Page Down / Up, arrows, space, Home / End; not with Ctrl', () => {
    const h = host();
    h.turner.enable();
    expect(h.turner.key(press('PageDown'))).toBe(true);
    expect(h.turner.page()).toBe(2);
    expect(h.turner.key(press('ArrowRight'))).toBe(true);
    expect(h.turner.page()).toBe(4);
    expect(h.turner.key(press(' ', { shiftKey: true }))).toBe(true);
    expect(h.turner.page()).toBe(2);
    expect(h.turner.key(press('Home'))).toBe(true);
    expect(h.turner.page()).toBe(1);
    expect(h.turner.key(press('End'))).toBe(true);
    expect(h.turner.page()).toBe(4);
    expect(h.turner.key(press('PageUp', { ctrlKey: true }))).toBe(false);
    expect(h.turner.key(press('a'))).toBe(false);
  });

  it('a page taller than the window: Page Down goes a window, then turns', () => {
    const h = host(500);
    h.turner.enable();
    expect(h.top()).toBe(0); // (row 0's top less the edge, kept in bounds)
    h.turner.key(press('ArrowDown'));
    expect(h.turner.page()).toBe(1); // (the arrow scrolls it: not handled)
    h.turner.key(press('PageDown'));
    expect(h.turner.page()).toBe(1);
    expect(h.top()).toBe(320); // (a window down, no further than its bottom edge: 10+800-500+10)
    h.turner.key(press('PageDown'));
    expect(h.turner.page()).toBe(2);
    expect(h.top()).toBe(810);
    h.turner.key(press('ArrowUp'));
    expect(h.turner.page()).toBe(1);
    expect(h.top()).toBe(320); // (back at the bottom of the page before)
  });

  it('a jump elsewhere (a link, Find) is followed', () => {
    const h = host();
    h.turner.enable();
    h.turner.sync('top', 5);
    expect(h.turner.page()).toBe(5); // (in the spread 4-5)
    h.turner.sync('top', 2);
    expect(h.turner.page()).toBe(2);
  });

  it('off: no page, no style, keys left alone', () => {
    const h = host();
    h.turner.enable();
    h.turner.disable();
    expect(h.turner.page()).toBeNull();
    expect(h.root.querySelector('style[data-pw="page-turner"]')).toBeNull();
    expect(h.turner.key(press('PageDown'))).toBe(false);
    expect(h.turner.turn(1)).toBe(false);
  });
});

describe('the page being read, as the rows change', () => {
  const single: Row[] = [0, 1, 2, 3, 4, 5].map((p) => ({
    top: 10 + p * 520,
    height: 500,
    pages: [p],
  }));
  const pairs: Row[] = [
    [0, 1],
    [2, 3],
    [4, 5],
  ].map((pages, i) => ({ top: 10 + i * 520, height: 500, pages }));
  const cover: Row[] = [[0], [1, 2], [3, 4], [5]].map((pages, i) => ({
    top: 10 + i * 520,
    height: 500,
    pages,
  }));

  function changing(first: Row[]) {
    let rows = first;
    const h = host(1000, rows);
    const turner = new PageTurner({
      area: () => h.area,
      root: () => h.root,
      rows: () => rows,
      currentPage: () => 1,
      turned: h.turned,
    });
    return { turner, set: (r: Row[]) => (rows = r), h };
  }

  it('Single page view on page 4, then Two-page view: the spread with page 4', () => {
    const t = changing(single);
    t.turner.enable();
    t.turner.sync('top', 4);
    expect(t.turner.page()).toBe(4);
    t.set(pairs);
    // (what the viewer does when the rows change: back to the page read)
    t.turner.sync('top', t.turner.page() ?? undefined);
    expect(t.turner.page()).toBe(4); // (in the spread 3-4)
  });

  it('Two-page view on 5-6, then Single page view: page 5, not page 3', () => {
    const t = changing(pairs);
    t.turner.enable();
    t.turner.sync('top', 5);
    expect(t.turner.page()).toBe(5);
    t.set(single);
    t.turner.sync('top', t.turner.page() ?? undefined);
    expect(t.turner.page()).toBe(5);
  });

  it('the cover turned on, then the next spread: from the page read', () => {
    const t = changing(pairs);
    t.turner.enable();
    t.turner.sync('top', 3); // (3-4)
    t.set(cover); // (now 2-3, 4-5)
    expect(t.turner.turn(1)).toBe(true);
    expect(t.turner.page()).toBe(4); // (the spread after the one with page 3)
  });

  it('a scroll while the rows changed finds the page again by its number', async () => {
    const t = changing(single);
    t.turner.enable();
    t.turner.sync('top', 6);
    t.set(pairs);
    t.h.area.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(t.turner.page()).toBe(6); // (in the spread 5-6)
  });

  it('zoomed (the same rows, bigger): the view stays where the zoom put it, the page read stays', () => {
    const t = changing(single);
    t.turner.enable();
    t.turner.sync('top', 3);
    // Twice the size: page 3 is taller than the window now, and the viewer
    // scrolled to keep the point under the mouse still, partway down it
    const big = single.map((r, i) => ({
      ...r,
      top: 10 + i * 1040,
      height: 1000 + 20,
    }));
    t.set(big);
    t.h.area.scrollTop = big[2].top + 300;
    t.turner.relayout();
    expect(t.turner.page()).toBe(3);
    expect(t.h.top()).toBe(big[2].top + 300); // (not back to the page's top)
    expect(t.turner.shownRow()).toEqual(big[2]);
  });

  it('zoomed out past the window: put back within the page once it settles', async () => {
    vi.useFakeTimers();
    try {
      const t = changing(single);
      t.turner.enable();
      t.turner.sync('top', 3);
      t.h.area.scrollTop = 99; // (somewhere off the page)
      t.turner.relayout();
      expect(t.turner.page()).toBe(3);
      vi.advanceTimersByTime(200);
      // (page 3 fits: in the middle)
      expect(t.h.top()).toBe(single[2].top - (1000 - 500) / 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('other rows (the spreads): back to the page read, at its top', () => {
    const t = changing(single);
    t.turner.enable();
    t.turner.sync('top', 4);
    t.set(pairs);
    t.turner.relayout();
    expect(t.turner.page()).toBe(4);
    expect(t.turner.shownRow()?.pages).toEqual([2, 3]);
  });

  it('off: no row for the zoom preview to keep to', () => {
    const t = changing(single);
    expect(t.turner.shownRow()).toBeNull();
    t.turner.enable();
    const keep = (
      t.h.area as unknown as {
        __pwRow: () => { top: number; height: number; edge: number } | null;
      }
    ).__pwRow;
    expect(keep()).toEqual({ top: 10, height: 500, edge: 10 });
    t.turner.disable();
    expect(keep()).toBeNull();
  });

  it('Shift with an arrow, Home or End is left for selecting text', () => {
    const t = changing(single);
    t.turner.enable();
    expect(t.turner.key(press('End', { shiftKey: true }))).toBe(false);
    expect(t.turner.key(press('ArrowDown', { shiftKey: true }))).toBe(false);
    expect(t.turner.page()).toBe(1);
  });
});

describe('the row read after a jump', () => {
  // (zoomed out: three short pages fit the window)
  const small: Row[] = [0, 1, 2, 3, 4, 5].map((p) => ({
    top: 10 + p * 260,
    height: 250,
    pages: [p],
  }));
  it('a jump puts the page at the top: that page, not the one in the middle', () => {
    expect(readRow(small, 10 + 2 * 260, 1000)).toBe(2);
    expect(rowAt(small, 10 + 2 * 260 + 500)).toBe(3); // (the old way)
  });
  it('a row the turner centred is still the one read', () => {
    const r = small[3];
    expect(readRow(small, r.top - (1000 - r.height) / 2, 1000)).toBe(3);
  });
  it('a tall page scrolled to its bottom: still that page', () => {
    const tall: Row[] = [
      { top: 10, height: 2400, pages: [0] },
      { top: 2420, height: 2400, pages: [1] },
    ];
    expect(readRow(tall, 2400 - 1000 + 20, 1000)).toBe(0);
  });
});

describe('the layout a document asks for, in a huge or hostile file', () => {
  it('a file of slashes is read at once (only its ends)', () => {
    const data = new Uint8Array(64 * 1024 * 1024).fill(47);
    const t = performance.now();
    expect(documentLayout(data.buffer)).toBeNull();
    expect(performance.now() - t).toBeLessThan(1500);
  });
  it('the catalog at the end of a big file, or at its start', () => {
    const enc = new TextEncoder();
    const big = new Uint8Array(20 * 1024 * 1024);
    const at = (s: string, i: number) => big.set(enc.encode(s), i);
    at('<< /Type /Catalog /PageLayout /TwoPageLeft >>', 100);
    expect(documentLayout(big.buffer)).toEqual({ layout: 'two', cover: false });
    at('<< /Type /Catalog /PageLayout /SinglePage >>', big.length - 2000);
    expect(documentLayout(big.buffer)).toEqual({
      layout: 'single',
      cover: false,
    });
  });
});
