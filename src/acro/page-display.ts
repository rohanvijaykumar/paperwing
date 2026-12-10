/**
 * Page display, as Acrobat's (View ▸ Page display; the right toolbar's page
 * display menu):
 * - Single page view: one page at a time, nothing of the others in view;
 *   the wheel, the arrow keys and Page Up / Down turn the page (a page
 *   taller than the window scrolls first, then turns);
 * - Enable scrolling: the pages in one continuous column;
 * - Two-page view: a spread at a time, as single page view;
 * - Two-page scrolling: spreads in a continuous column;
 * - Show cover page in two-page view: the first page alone (on the right,
 *   as a book's), then spreads 2-3, 4-5…
 * Two-up is the viewer's own spread mode (with the "cover page on the
 * right" patch, reskin/viewer-patches.ts); a page at a time is done here,
 * over the viewer's continuous layout: only the page (or spread) being read
 * shows, and the view keeps to it.
 * A document can ask for a layout (its catalog's /PageLayout): with the
 * Page layout preference on Automatic, it opens that way, as in Acrobat.
 */

export type PageLayoutMode = 'single' | 'scroll' | 'two' | 'twoScroll';

export interface PageDisplay {
  layout: PageLayoutMode;
  /** Show cover page in two-page view (a document's own setting) */
  cover: boolean;
}

export const DEFAULT_DISPLAY: PageDisplay = { layout: 'scroll', cover: false };

/** As Acrobat names them */
export const LAYOUT_NAMES: Record<PageLayoutMode, string> = {
  single: 'Single page view',
  scroll: 'Enable scrolling',
  two: 'Two-page view',
  twoScroll: 'Two-page scrolling',
};

export const LAYOUTS: PageLayoutMode[] = [
  'single',
  'scroll',
  'two',
  'twoScroll',
];

export const isLayout = (v: unknown): v is PageLayoutMode =>
  typeof v === 'string' && (LAYOUTS as string[]).includes(v);

export const twoUp = (l: PageLayoutMode) => l === 'two' || l === 'twoScroll';

/** A page (or spread) at a time, rather than a continuous column */
export const pageAtATime = (l: PageLayoutMode) => l === 'single' || l === 'two';

/** The viewer's spread mode for a display: pairs from page 1 ("odd"), or
 *  page 1 alone and pairs from page 2 ("even") */
export function spreadMode(d: PageDisplay): 'none' | 'odd' | 'even' {
  if (!twoUp(d.layout)) return 'none';
  return d.cover ? 'even' : 'odd';
}

/** How much of a file's start and end documentLayout reads */
const LAYOUT_SCAN = 4 * 1024 * 1024;

/** The layout a document asks for (its catalog's /PageLayout), if it says
 *  so where it can be read without parsing it (not in a compressed object
 *  stream); PDF 32000-1, 7.7.2. Only the file's last and first few MB are
 *  read (the catalog is near one end, an update to it at the end), so a
 *  huge file, or one made to be slow, opens without a wait. */
export function documentLayout(bytes: ArrayBuffer): PageDisplay | null {
  const all = new Uint8Array(bytes);
  const tail = all.subarray(Math.max(0, all.length - LAYOUT_SCAN));
  const found =
    lastLayoutName(tail) ??
    (all.length > LAYOUT_SCAN
      ? lastLayoutName(
          all.subarray(0, Math.min(LAYOUT_SCAN, all.length - tail.length))
        )
      : null);
  return layoutFor(found);
}

/** The name after the last /PageLayout in `data` */
function lastLayoutName(data: Uint8Array): string | null {
  const key = [47, 80, 97, 103, 101, 76, 97, 121, 111, 117, 116]; // /PageLayout
  let found: string | null = null;
  // (from slash to slash)
  outer: for (let i = data.indexOf(47); i >= 0; i = data.indexOf(47, i + 1)) {
    for (let k = 1; k < key.length; k++)
      if (data[i + k] !== key[k]) continue outer;
    // the name after it (whitespace first, maybe)
    let j = i + key.length;
    while (
      j < data.length &&
      (data[j] === 32 || data[j] === 10 || data[j] === 13 || data[j] === 9)
    )
      j++;
    if (data[j] !== 47) continue;
    let name = '';
    for (j++; j < data.length && name.length < 20; j++) {
      const c = data[j];
      if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122))) break;
      name += String.fromCharCode(c);
    }
    found = name;
    // (the last one wins: an incremental update may change it)
  }
  return found;
}

function layoutFor(found: string | null): PageDisplay | null {
  switch (found) {
    case 'SinglePage':
      return { layout: 'single', cover: false };
    case 'OneColumn':
      return { layout: 'scroll', cover: false };
    case 'TwoColumnLeft':
      return { layout: 'twoScroll', cover: false };
    case 'TwoColumnRight':
      return { layout: 'twoScroll', cover: true };
    case 'TwoPageLeft':
      return { layout: 'two', cover: false };
    case 'TwoPageRight':
      return { layout: 'two', cover: true };
    default:
      return null;
  }
}

/* A page at a time ------------------------------------------------------ */

/** A row of the layout (a page, or a spread), in the scroll area's pixels */
export interface Row {
  top: number;
  height: number;
  /** Its pages, 0-based */
  pages: number[];
}

export interface TurnerHost {
  /** The element that scrolls */
  area(): HTMLElement | null;
  /** Where the page elements are (the viewer's shadow root) */
  root(): ShadowRoot | null;
  /** The rows as laid out now */
  rows(): Row[] | null;
  /** The viewer's current page (1-based) */
  currentPage(): number;
  /** The page being read changed (the rail shows it) */
  turned(page: number): void;
  /** A wheel or pinch zoom's live preview is showing (the pages are
   *  stretched by a transform, so where they are can't be measured), or
   *  the viewer is still scrolling to match the zoom it just did */
  zooming?(): boolean;
}

/** Room kept above and below a page taller than the window (the viewer's
 *  zoom preview keeps to it too: 'zoom keeps to the page shown' in
 *  reskin/viewer-patches.ts) */
export const EDGE = 10;
/** How long after the rows change a scroll isn't taken for a move */
const HOLD_MS = 500;
/** A wheel gesture turns one page: further events of the same gesture
 *  (a trackpad's momentum) are let go until it pauses this long… */
const GESTURE_GAP = 140;
/** …or for this long at most */
const GESTURE_MAX = 900;

/** Which row the viewport's middle is in (or the nearest) */
export function rowAt(rows: Row[], y: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (y >= r.top && y <= r.top + r.height) return i;
    const d = y < r.top ? r.top - y : y - (r.top + r.height);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/**
 * The row being read at a scroll position: one whose top is at the top of
 * the view (a jump to a page, a link or a bookmark, puts it there: with
 * small pages the middle of the view is already a later one), else the one
 * at the middle of the view (dragged with the scrollbar, a tall page)
 */
export function readRow(rows: Row[], top: number, view: number): number {
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].top;
    if (t >= top - 2 && t <= top + 2 * EDGE + 4) return i;
    if (t > top + 2 * EDGE + 4) break;
  }
  return rowAt(rows, top + view / 2);
}

/** Which pages make up each row (a zoom or a rotation doesn't change it;
 *  the spreads, the cover page and another document do) */
function pagesKey(rows: Row[]): string {
  return rows.map((r) => r.pages.join('.')).join(',');
}

/** Which pages make up each row and how big they are (not where the
 *  layout starts: that's measured, a pixel either way) */
function rowsKey(rows: Row[]): string {
  const t0 = rows[0]?.top ?? 0;
  return rows
    .map(
      (r) =>
        `${r.pages.join('.')}:${Math.round(r.height / 4)}:${Math.round((r.top - t0) / 4)}`
    )
    .join(',');
}

/** A row that fits in the window with room above and below: it sits in
 *  the middle. A taller one scrolls, between its top and its bottom with
 *  that room kept (where both meet, the two agree: no jump as a zoom takes
 *  a page past the window's height) */
export const rowFits = (row: Pick<Row, 'height'>, view: number) =>
  row.height <= view - 2 * EDGE;

/** Where the view goes to show a row: a row that fits is centred, a taller
 *  one shows its top (or its bottom, coming back to it from below) */
export function rowScroll(
  row: Row,
  view: number,
  at: 'top' | 'bottom'
): number {
  if (rowFits(row, view)) return row.top - (view - row.height) / 2;
  return at === 'bottom' ? row.top + row.height - view + EDGE : row.top - EDGE;
}

/** The scroll positions that keep to a row */
export function rowRange(row: Row, view: number): [number, number] {
  if (rowFits(row, view)) {
    const y = row.top - (view - row.height) / 2;
    return [y, y];
  }
  return [row.top - EDGE, row.top + row.height - view + EDGE];
}

export class PageTurner {
  private on = false;
  private row = -1;
  /** The page being read (1-based), and the rows it was found in: when
   *  the rows change (Single ⇄ Two-page view, the cover page), it's found
   *  again by its number, not by the old row's place */
  private pageNo = 0;
  private shownKey = '';
  /** …and which pages made up the rows then */
  private shownPages = '';
  /** Until then, after the rows changed, a scroll is the viewer putting
   *  back where it was in the old rows: the page read stays */
  private holdUntil = 0;
  private style: HTMLStyleElement | null = null;
  private styleRoot: ShadowRoot | null = null;
  private boundArea: HTMLElement | null = null;
  private snapTimer = 0;
  private scrollFrame = 0;
  private gestureUntil = 0;
  private lastWheel = 0;
  private settingScroll = false;
  private resizes: ResizeObserver | null = null;

  constructor(private host: TurnerHost) {}

  get active() {
    return this.on;
  }

  /** The page being read (1-based): the row's first page */
  page(): number | null {
    return this.on && this.pageNo ? this.pageNo : null;
  }

  enable() {
    this.on = true;
    this.bind();
    this.sync('top');
  }

  disable() {
    if (!this.on) return;
    this.on = false;
    this.row = -1;
    this.pageNo = 0;
    this.shownKey = '';
    this.shownPages = '';
    clearTimeout(this.snapTimer);
    cancelAnimationFrame(this.scrollFrame);
    this.style?.remove();
    this.style = null;
    this.styleRoot = null;
  }

  /** The layout changed (zoom, spreads, another document): back to the
   *  row of the current page */
  sync(at: 'top' | 'bottom' = 'top', page = this.host.currentPage()) {
    if (!this.on) return;
    this.bind();
    const rows = this.host.rows();
    const area = this.host.area();
    if (!rows?.length || !area) return;
    if (this.shownKey && rowsKey(rows) !== this.shownKey)
      this.holdUntil = performance.now() + HOLD_MS;
    const i = Math.max(
      0,
      rows.findIndex((r) => r.pages.includes(page - 1))
    );
    this.show(i, at, page);
  }

  /**
   * The pages were laid out again at another size: a zoom, a rotation, the
   * Automatic zoom fitting a resized window. The rows are the same, so the
   * view stays where the viewer put it: about the mouse for the wheel or a
   * pinch (whose preview already kept to the page: 'zoom keeps to the page
   * shown', reskin/viewer-patches.ts), about the window's middle for the
   * zoom buttons, as in Enable scrolling; then kept to the page being read
   * (in the middle if it fits, else within its top and bottom). It used to
   * go back to the page's top (or middle) after every step of a zoom: the
   * page leapt about while zooming. Rows made of other pages (the spreads,
   * the cover page): back to the page being read, at its top.
   */
  relayout(page = this.pageNo || this.host.currentPage()) {
    if (!this.on) return;
    this.bind();
    const rows = this.host.rows();
    if (!rows?.length || !this.host.area()) return;
    const i = rows.findIndex((r) => r.pages.includes(page - 1));
    if (i < 0 || !this.shownPages || pagesKey(rows) !== this.shownPages) {
      this.sync('top', page);
      return;
    }
    const changed = i !== this.row || page !== this.pageNo;
    this.row = i;
    this.pageNo = page;
    this.shownKey = rowsKey(rows);
    this.paint();
    if (changed) this.host.turned(page);
    // (once the viewer has scrolled to match the zoom)
    this.queueSnap();
  }

  /** The row being read as laid out now, while a page at a time shows (the
   *  viewer's zoom preview keeps to it) */
  shownRow(): Row | null {
    if (!this.on) return null;
    return this.host.rows()?.[this.row] ?? null;
  }

  /** The next row (1) or the previous (-1) */
  turn(dir: 1 | -1): boolean {
    const rows = this.host.rows();
    if (!this.on || !rows?.length) return false;
    // (the rows changed and the turner hasn't caught up: from the page
    // being read, found in the new rows)
    if (rowsKey(rows) !== this.shownKey && this.pageNo) {
      const at = rows.findIndex((r) => r.pages.includes(this.pageNo - 1));
      if (at >= 0) this.row = at;
    }
    const i = Math.min(rows.length - 1, Math.max(0, this.row + dir));
    if (i === this.row) return false;
    this.show(i, dir > 0 ? 'top' : 'bottom');
    return true;
  }

  first() {
    if (this.on) this.show(0, 'top');
  }

  last() {
    const rows = this.host.rows();
    if (this.on && rows?.length) this.show(rows.length - 1, 'top');
  }

  /** A key that pages: turned here when the page fits, or at its edge */
  key(e: KeyboardEvent): boolean {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return false;
    // (Shift with an arrow, Home or End selects text; Shift+Space pages up)
    if (e.shiftKey && e.key !== ' ') return false;
    const area = this.host.area();
    const rows = this.host.rows();
    const r = rows?.[this.row];
    if (!area || !r) return false;
    const [min, max] = rowRange(r, area.clientHeight);
    const top = area.scrollTop;
    const wide = area.scrollWidth > area.clientWidth + 1;
    const down =
      e.key === 'PageDown' ||
      e.key === 'ArrowDown' ||
      (e.key === ' ' && !e.shiftKey) ||
      (e.key === 'ArrowRight' && !wide);
    const up =
      e.key === 'PageUp' ||
      e.key === 'ArrowUp' ||
      (e.key === ' ' && e.shiftKey) ||
      (e.key === 'ArrowLeft' && !wide);
    if (e.key === 'Home') {
      this.first();
      return true;
    }
    if (e.key === 'End') {
      this.last();
      return true;
    }
    if (!down && !up) return false;
    const fits = rowFits(r, area.clientHeight);
    if (down && (fits || top >= max - 1 || e.key === 'PageDown')) {
      if (!fits && e.key === 'PageDown' && top < max - 1) {
        // (Page Down in a tall page: a window's worth, then the next page)
        this.scrollTo(Math.min(max, top + area.clientHeight - 2 * EDGE));
        return true;
      }
      this.turn(1);
      return true;
    }
    if (up && (fits || top <= min + 1 || e.key === 'PageUp')) {
      if (!fits && e.key === 'PageUp' && top > min + 1) {
        this.scrollTo(Math.max(min, top - area.clientHeight + 2 * EDGE));
        return true;
      }
      this.turn(-1);
      return true;
    }
    return false;
  }

  private bind() {
    const area = this.host.area();
    if (area && area !== this.boundArea) {
      this.boundArea = area;
      area.addEventListener('wheel', this.onWheel, {
        capture: true,
        passive: false,
      });
      area.addEventListener('scroll', this.onScroll, { passive: true });
      // (the window resized, a panel or Split view opened: a page that fits
      // goes back to the middle, a taller one keeps within its edges)
      this.resizes?.disconnect();
      try {
        this.resizes = new ResizeObserver(() => {
          if (this.on) this.queueSnap();
        });
        this.resizes.observe(area);
      } catch {
        // (none here: the unit tests' stand-in)
        this.resizes = null;
      }
      // The row the viewer's wheel and pinch zoom keeps to, in the scroll
      // area's pixels (null in a continuous layout): 'zoom keeps to the page
      // shown', reskin/viewer-patches.ts
      (
        area as HTMLElement & {
          __pwRow?: () => { top: number; height: number; edge: number } | null;
        }
      ).__pwRow = () => {
        const r = this.shownRow();
        return r ? { top: r.top, height: r.height, edge: EDGE } : null;
      };
    }
    const root = this.host.root();
    if (
      this.on &&
      root &&
      (this.styleRoot !== root || !this.style?.isConnected)
    ) {
      this.style?.remove();
      this.style = document.createElement('style');
      this.style.dataset.pw = 'page-turner';
      root.append(this.style);
      this.styleRoot = root;
      this.paint();
    }
  }

  /** Shows row i; `page` is the page read in it (its first otherwise) */
  private show(i: number, at: 'top' | 'bottom', page?: number) {
    const rows = this.host.rows();
    const area = this.host.area();
    const r = rows?.[i];
    if (!r || !area) return;
    const read =
      page !== undefined && r.pages.includes(page - 1) ? page : r.pages[0] + 1;
    const changed = i !== this.row || read !== this.pageNo;
    this.row = i;
    this.pageNo = read;
    this.shownKey = rowsKey(rows);
    this.shownPages = pagesKey(rows);
    this.paint();
    this.scrollTo(rowScroll(r, area.clientHeight, at));
    if (changed) this.host.turned(read);
  }

  private scrollTo(y: number) {
    const area = this.host.area();
    if (!area) return;
    const max = area.scrollHeight - area.clientHeight;
    this.settingScroll = true;
    area.scrollTop = Math.max(0, Math.min(max, Math.round(y)));
    // (the scroll event comes after: it's ours)
    requestAnimationFrame(() => (this.settingScroll = false));
  }

  /** Only the row being read shows (the box a page sits in too: it's
   *  the page's white) */
  private paint() {
    if (!this.style) return;
    const rows = this.host.rows();
    const pages = rows?.[this.row]?.pages ?? [];
    const keep = pages.map((p) => `:has(> [data-page-index="${p}"])`).join(',');
    this.style.textContent =
      ':has(> [data-page-index]){visibility:hidden}' +
      (keep ? `${keep}{visibility:visible}` : '');
  }

  private onWheel = (e: WheelEvent) => {
    if (!this.on || e.ctrlKey || e.metaKey) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const area = this.host.area();
    const rows = this.host.rows();
    const r = rows?.[this.row];
    if (!area || !r || !e.deltaY) return;
    const now = performance.now();
    const sinceLast = now - this.lastWheel;
    this.lastWheel = now;
    // (the rest of a gesture that already turned a page)
    if (now < this.gestureUntil && sinceLast < GESTURE_GAP) {
      e.preventDefault();
      return;
    }
    const [min, max] = rowRange(r, area.clientHeight);
    const top = area.scrollTop;
    const fits = rowFits(r, area.clientHeight);
    const down = e.deltaY > 0;
    // (a tall page scrolls until its edge)
    if (!fits && (down ? top < max - 1 : top > min + 1)) return;
    e.preventDefault();
    if (this.turn(down ? 1 : -1)) this.gestureUntil = now + GESTURE_MAX;
  };

  private onScroll = () => {
    if (!this.on || this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      if (!this.on) return;
      // (a zoom under way: looked at once it's done)
      if (this.host.zooming?.()) {
        this.queueSnap();
        return;
      }
      const area = this.host.area();
      const rows = this.host.rows();
      if (!area || !rows?.length) return;
      // (dragged with the scrollbar, a jump to a page, Page Down past the
      // end: the page in the middle of the view is the one read now)
      // (the rows changed under it: the page being read, found again;
      // zoomed, the view stays where the zoom put it)
      if (rowsKey(rows) !== this.shownKey) {
        this.relayout();
        return;
      }
      // (the spreads just changed: the viewer putting back where it was in
      // the old rows)
      if (performance.now() < this.holdUntil) {
        this.sync('top', this.pageNo || undefined);
        return;
      }
      if (!this.settingScroll) {
        const i = readRow(rows, area.scrollTop, area.clientHeight);
        if (i !== this.row) {
          this.row = i;
          this.pageNo = rows[i].pages[0] + 1;
          this.paint();
          this.host.turned(this.pageNo);
        }
      }
      // Once it stops: back within that page
      this.queueSnap();
    });
  };

  private queueSnap() {
    clearTimeout(this.snapTimer);
    this.snapTimer = window.setTimeout(() => this.snap(), 160);
  }

  private snap() {
    if (!this.on) return;
    const area = this.host.area();
    // (a zoom under way: the pages can't be measured, and the viewer's
    // scroll for it is still to come)
    if (this.host.zooming?.()) {
      this.queueSnap();
      return;
    }
    const rows = this.host.rows();
    const r = rows?.[this.row];
    if (!area || !r) return;
    const [min, max] = rowRange(r, area.clientHeight);
    const top = area.scrollTop;
    const limit = area.scrollHeight - area.clientHeight;
    const lo = Math.max(0, Math.min(limit, min));
    const hi = Math.max(0, Math.min(limit, max));
    if (top < lo - 1) this.scrollTo(lo);
    else if (top > hi + 1) this.scrollTo(hi);
  }
}
