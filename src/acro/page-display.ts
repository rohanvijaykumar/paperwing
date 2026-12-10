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

/** The layout a document asks for (its catalog's /PageLayout), if it says
 *  so where it can be read without parsing it (not in a compressed object
 *  stream); PDF 32000-1, 7.7.2 */
export function documentLayout(bytes: ArrayBuffer): PageDisplay | null {
  const data = new Uint8Array(bytes);
  const key = [47, 80, 97, 103, 101, 76, 97, 121, 111, 117, 116]; // /PageLayout
  let found: string | null = null;
  // (from slash to slash: a big file is read in a moment)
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
}

/** Room kept above and below a page taller than the window */
const EDGE = 10;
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

/** Where the view goes to show a row: a row that fits is centred, a taller
 *  one shows its top (or its bottom, coming back to it from below) */
export function rowScroll(
  row: Row,
  view: number,
  at: 'top' | 'bottom'
): number {
  if (row.height <= view) return row.top - (view - row.height) / 2;
  return at === 'bottom' ? row.top + row.height - view + EDGE : row.top - EDGE;
}

/** The scroll positions that keep to a row */
export function rowRange(row: Row, view: number): [number, number] {
  if (row.height <= view) {
    const y = row.top - (view - row.height) / 2;
    return [y, y];
  }
  return [row.top - EDGE, row.top + row.height - view + EDGE];
}

export class PageTurner {
  private on = false;
  private row = -1;
  private style: HTMLStyleElement | null = null;
  private styleRoot: ShadowRoot | null = null;
  private boundArea: HTMLElement | null = null;
  private snapTimer = 0;
  private scrollFrame = 0;
  private gestureUntil = 0;
  private lastWheel = 0;
  private settingScroll = false;

  constructor(private host: TurnerHost) {}

  get active() {
    return this.on;
  }

  /** The page being read (1-based): the row's first page */
  page(): number | null {
    if (!this.on) return null;
    const rows = this.host.rows();
    const r = rows?.[this.row];
    return r ? r.pages[0] + 1 : null;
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
    const i = Math.max(
      0,
      rows.findIndex((r) => r.pages.includes(page - 1))
    );
    this.show(i, at);
  }

  /** The next row (1) or the previous (-1) */
  turn(dir: 1 | -1): boolean {
    const rows = this.host.rows();
    if (!this.on || !rows?.length) return false;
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
    const fits = r.height <= area.clientHeight;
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

  private show(i: number, at: 'top' | 'bottom') {
    const rows = this.host.rows();
    const area = this.host.area();
    const r = rows?.[i];
    if (!r || !area) return;
    const changed = i !== this.row;
    this.row = i;
    this.paint();
    this.scrollTo(rowScroll(r, area.clientHeight, at));
    if (changed) this.host.turned(r.pages[0] + 1);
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
    const fits = r.height <= area.clientHeight;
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
      const area = this.host.area();
      const rows = this.host.rows();
      if (!area || !rows?.length) return;
      // (dragged with the scrollbar, a jump to a page, Page Down past the
      // end: the page in the middle of the view is the one read now)
      if (!this.settingScroll) {
        const i = rowAt(rows, area.scrollTop + area.clientHeight / 2);
        if (i !== this.row) {
          this.row = i;
          this.paint();
          this.host.turned(rows[i].pages[0] + 1);
        }
      }
      // Once it stops: back within that page
      clearTimeout(this.snapTimer);
      this.snapTimer = window.setTimeout(() => this.snap(), 160);
    });
  };

  private snap() {
    if (!this.on) return;
    const area = this.host.area();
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
