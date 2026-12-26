/**
 * Prepare a form, on the page: the fields drawn on Paperwing's pages at its
 * zoom (page-overlay.ts), placed by clicking or dragging with a field type
 * picked, selected by clicking, moved by dragging and resized by their 8
 * handles. Each field shows a preview of how it will look, and its name
 * above it on hover and while selected. With the grid on, it shows while a
 * field moves (or always) and edges snap to its lines.
 *
 * Nothing here covers the page but what's drawn on it.
 */
import { icon, type IconName } from '../../icons';
import {
  PageOverlay,
  screenTurn,
  toPagePoint,
  unturnDelta,
  type OverlayPage,
} from '../page-overlay';
import type { Viewer } from '../../viewer';
import {
  FONTS,
  TYPES,
  checkStyleOf,
  fillOf,
  isSquare,
  minSize,
  type PrepField,
} from './form-creator-model';

export interface GridOptions {
  on: boolean;
  always: boolean;
  cols: number;
  rows: number;
}

/** How a click selects: this field only, or added to (taken out of) the
 *  fields selected (Ctrl or Shift held) */
export type SelectMode = 'only' | 'toggle';

/** What an empty field is for, shown in it */
export interface FieldCue {
  icon: IconName;
  text: string;
}

export interface PageControl {
  fields(): PrepField[];
  /** The field whose properties show (the last one selected) */
  selected(): string | null;
  /** Every field selected (several: Ctrl or Shift and a click) */
  isSelected(id: string): boolean;
  selectedIds(): string[];
  /** What's picked in the toolbar, by id (null: selecting) */
  picked(): string | null;
  /** What's shown in a field that's still empty (undefined: as it will
   *  look in the PDF) */
  cue(f: PrepField): FieldCue | undefined;
  /** A * by the field: it has to be filled in */
  starred(f: PrepField): boolean;
  /** Whose it is, by their colour (undefined: nobody's in particular) */
  tint(f: PrepField): string | undefined;
  select(id: string | null, mode?: SelectMode): void;
  /** Place a field: a click (no size) or a dragged box, in points */
  place(
    id: string,
    pageIndex: number,
    box: { x: number; y: number; width?: number; height?: number }
  ): void;
  /** Fields were moved or resized (the drag ended) */
  moved(f: PrepField[]): void;
  grid(): GridOptions;
  /** A barcode's picture: a data URL, null if the value doesn't fit the
   *  format, undefined while it's being made */
  barcode(format: string, value: string): string | null | undefined;
  /** The field's place in the tab order, when tab numbers are shown */
  tabNumber(id: string): number | undefined;
}

const CSS = `
.ffc-layer.is-capture { touch-action: none; }
.ffc-field {
  position: absolute; box-sizing: border-box; cursor: move;
  touch-action: none; user-select: none;
  outline: 1px dashed color-mix(in srgb, var(--accent, #3b63fb) 45%, transparent);
}
.ffc-layer.is-capture .ffc-field { cursor: crosshair; }
.ffc-field.is-owned { outline-color: var(--own); }
.ffc-field.is-owned .ffc-name { background: var(--own); color: #fff; }
.ffc-field.is-owned .ffc-box.is-cue {
  background: color-mix(in srgb, var(--own) 16%, transparent) !important;
}
.ffc-field:hover { outline-color: var(--accent, #3b63fb); }
.ffc-field.is-selected {
  z-index: 2; outline: 2px solid var(--accent, #3b63fb); outline-offset: 1px;
}
.ffc-field:focus { outline-style: solid; }
.ffc-field:focus-visible {
  outline: 2px solid var(--accent, #3b63fb); outline-offset: 3px;
}
.ffc-box {
  position: absolute; inset: 0; box-sizing: border-box; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
  color: #000; font-family: Helvetica, Arial, sans-serif; line-height: 1.15;
}
.ffc-name {
  position: absolute; left: -2px; bottom: 100%; margin-bottom: 4px;
  display: none; max-width: max(100%, 200px); overflow: hidden;
  padding: 1px 6px; border-radius: 3px;
  background: var(--accent, #3b63fb); color: var(--on-accent, #fff);
  font: 600 11px/1.45 var(--font, sans-serif);
  white-space: nowrap; text-overflow: ellipsis; pointer-events: none;
}
.ffc-field:hover .ffc-name, .ffc-field.is-selected .ffc-name { display: block; }
.ffc-h {
  position: absolute; z-index: 3; width: 10px; height: 10px;
  margin: -5px 0 0 -5px; box-sizing: border-box;
  border: 1.5px solid #fff; border-radius: 2px;
  background: var(--accent, #3b63fb); touch-action: none;
}
.ffc-h::after { content: ''; position: absolute; inset: -7px; }
.ffc-h[data-pos='nw'] { left: 0; top: 0; cursor: nwse-resize; }
.ffc-h[data-pos='n'] { left: 50%; top: 0; cursor: ns-resize; }
.ffc-h[data-pos='ne'] { left: 100%; top: 0; cursor: nesw-resize; }
.ffc-h[data-pos='e'] { left: 100%; top: 50%; cursor: ew-resize; }
.ffc-h[data-pos='se'] { left: 100%; top: 100%; cursor: nwse-resize; }
.ffc-h[data-pos='s'] { left: 50%; top: 100%; cursor: ns-resize; }
.ffc-h[data-pos='sw'] { left: 0; top: 100%; cursor: nesw-resize; }
.ffc-h[data-pos='w'] { left: 0; top: 50%; cursor: ew-resize; }
.ffc-band {
  position: absolute; box-sizing: border-box; pointer-events: none;
  border: 1.5px dashed var(--accent, #3b63fb);
  background: color-mix(in srgb, var(--accent, #3b63fb) 12%, transparent);
}
.ffc-grid { position: absolute; inset: 0; pointer-events: none; }
.ffc-grid i {
  position: absolute;
  background: color-mix(in srgb, var(--accent, #3b63fb) 60%, transparent);
}
.ffc-text {
  display: flex; align-items: center; width: 100%; height: 100%;
  box-sizing: border-box; overflow: hidden; white-space: nowrap;
}
.ffc-text.is-multi { align-items: flex-start; white-space: pre-wrap;
  overflow-wrap: anywhere; }
.ffc-comb { display: flex; width: 100%; height: 100%; }
.ffc-comb span {
  flex: 1; display: flex; align-items: center; justify-content: center;
  overflow: hidden;
}
.ffc-comb span + span { border-left: 1px solid rgb(0 0 0 / 0.18); }
.ffc-dot { width: 50%; height: 50%; border-radius: 50%; background: #000; }
.ffc-tick { width: 80%; height: 80%; }
.ffc-choice {
  display: flex; align-items: center; justify-content: space-between;
  width: 100%; height: 100%; box-sizing: border-box; overflow: hidden;
  white-space: nowrap;
}
.ffc-choice > span { overflow: hidden; text-overflow: ellipsis; }
.ffc-list {
  align-self: stretch; display: flex; flex-direction: column;
  width: 100%; overflow: hidden;
}
.ffc-list div { flex: none; padding: 0 2px; overflow: hidden;
  white-space: nowrap; text-overflow: ellipsis; }
.ffc-list .is-on { background: #3b63fb; color: #fff; }
.ffc-cue {
  display: flex; align-items: center; justify-content: center; gap: 0.3em;
  max-width: 100%; padding: 0 2px; box-sizing: border-box; overflow: hidden;
  color: #6b7280; text-align: center;
}
.ffc-cue.is-column { flex-direction: column; gap: 0.1em; }
.ffc-cue span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 100%; }
.ffc-cue .ic { flex: none; }
.ffc-barcode { max-width: 100%; max-height: 100%; object-fit: contain; }
.ffc-tab {
  /* (left of the field, clear of its handles) */
  position: absolute; z-index: 3; left: 0; top: 50%;
  min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box;
  border-radius: 8px; background: #e8590c; color: #fff;
  font: 700 10px/16px var(--font, sans-serif); text-align: center;
  pointer-events: none; transform: translate(calc(-100% - 7px), -50%);
}
/* (a field that says what it's for: seen without hiding the page) */
.ffc-box.is-cue {
  background: color-mix(in srgb, var(--accent, #3b63fb) 10%, transparent)
    !important;
}
.ffc-star { color: #c4161c; font-weight: 700; }
.ffc-star.is-beside {
  position: absolute; left: 100%; top: -3px; margin-left: 2px;
  font: 700 13px/1 var(--font, sans-serif); pointer-events: none;
}
.ffc-muted { color: #9ca3af; font-style: italic; }
/* A field's content turned as its Orientation says (the box stays) */
.ffc-turn { position: absolute; left: 50%; top: 50%; display: flex;
  align-items: center; justify-content: center; overflow: hidden; }
.ffc-field.is-hidden .ffc-box { opacity: 0.45; }
.ffc-mark { width: 100%; height: 100%; }
/* (handles' cursors follow the page as it's turned) */
.ffc-layer[data-turn='90'] .ffc-h[data-pos='n'],
.ffc-layer[data-turn='90'] .ffc-h[data-pos='s'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='n'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='s'] { cursor: ew-resize; }
.ffc-layer[data-turn='90'] .ffc-h[data-pos='e'],
.ffc-layer[data-turn='90'] .ffc-h[data-pos='w'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='e'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='w'] { cursor: ns-resize; }
.ffc-layer[data-turn='90'] .ffc-h[data-pos='nw'],
.ffc-layer[data-turn='90'] .ffc-h[data-pos='se'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='nw'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='se'] { cursor: nesw-resize; }
.ffc-layer[data-turn='90'] .ffc-h[data-pos='ne'],
.ffc-layer[data-turn='90'] .ffc-h[data-pos='sw'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='ne'],
.ffc-layer[data-turn='270'] .ffc-h[data-pos='sw'] { cursor: nwse-resize; }
/* The document's own fields: this tool draws them while it's open */
div:has(> .ffc-layer) > .pwf-layer { visibility: hidden; }
`;

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Snap distance, in screen px */
const SNAP_PX = 8;

interface LayerState {
  page: OverlayPage;
  els: Map<string, HTMLElement>;
  keys: Map<string, string>;
}

function div(cls: string, text?: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  if (text !== undefined) d.textContent = text;
  return d;
}

function span(text: string, cls?: string): HTMLSpanElement {
  const s = document.createElement('span');
  if (cls) s.className = cls;
  s.textContent = text;
  return s;
}

/** CSS for a field's font (the standard fonts, or the nearest a
 *  computer has) */
function fontCss(f: PrepField): Partial<CSSStyleDeclaration> {
  const base = FONTS.find((x) => x.value === f.font)?.base ?? 'Helvetica';
  return {
    fontFamily: base.startsWith('Times')
      ? "'Times New Roman', Times, serif"
      : base.startsWith('Courier')
        ? "'Courier New', Courier, monospace"
        : 'Helvetica, Arial, sans-serif',
    fontWeight: /Bold/.test(base) ? '700' : '400',
    fontStyle: /Oblique|Italic/.test(base) ? 'italic' : 'normal',
  };
}

/** The marks a checkbox or radio button can have, in a 24 × 24 box: an
 *  SVG element and its attributes */
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '3',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};
const MARKS: Record<string, [string, Record<string, string>]> = {
  check: ['polyline', { points: '4.5 12.5 9.5 17.5 19.5 6.5', ...STROKE }],
  circle: ['circle', { cx: '12', cy: '12', r: '6', fill: 'currentColor' }],
  cross: ['path', { d: 'M5 5 19 19M19 5 5 19', ...STROKE }],
  diamond: [
    'path',
    { d: 'M12 2.5 21.5 12 12 21.5 2.5 12Z', fill: 'currentColor' },
  ],
  square: [
    'rect',
    { x: '5', y: '5', width: '14', height: '14', fill: 'currentColor' },
  ],
  star: [
    'path',
    {
      d: 'M12 2.5l2.6 6.9 7.4.3-5.8 4.6 2 7.1L12 17.3l-6.2 4.1 2-7.1L2 9.7l7.4-.3z',
      fill: 'currentColor',
    },
  ],
};

/** A mark as an SVG, `px` across */
function markSvg(style: string, px: number, color: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ffc-mark');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, { width: `${px}px`, height: `${px}px`, color });
  const [tag, attrs] = MARKS[style] ?? MARKS.check;
  const shape = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
  svg.append(shape);
  return svg;
}

/** CSS border styles for the line styles */
function borderCss(f: PrepField, s: number): Partial<CSSStyleDeclaration> {
  if (f.hideBorder || f.type === 'barcode') return {};
  const w = `${Math.max(1, (f.borderWidth || 1) * s)}px`;
  const c = f.borderColor || '#000000';
  switch (f.borderStyle) {
    case 'dashed':
      return { border: `${w} dashed ${c}` };
    case 'beveled':
      return {
        border: `${w} solid ${c}`,
        boxShadow: `inset ${w} ${w} 0 #fff, inset -${w} -${w} 0 rgb(0 0 0 / 0.35)`,
      };
    case 'inset':
      return {
        border: `${w} solid ${c}`,
        boxShadow: `inset ${w} ${w} 0 rgb(0 0 0 / 0.5), inset -${w} -${w} 0 rgb(0 0 0 / 0.2)`,
      };
    case 'underline':
      return { borderBottom: `${w} solid ${c}` };
    default:
      return { border: `${w} solid ${c}` };
  }
}

export class FieldLayer {
  private overlay: PageOverlay;
  private states = new WeakMap<HTMLElement, LayerState>();
  private dragging = false;
  private root: ShadowRoot | null = null;
  private onRootDown = (e: Event) => {
    // A click on the page, not on a field: nothing selected. (The path as
    // it was: selecting a field draws it again, so what was clicked may
    // be gone by now.)
    const onField = e
      .composedPath()
      .some((n) => n instanceof HTMLElement && n.classList.contains('po-hit'));
    if (onField) return;
    if (this.ctl.selected() && !this.ctl.picked()) this.ctl.select(null);
  };

  constructor(
    viewer: Viewer,
    tabId: string,
    private ctl: PageControl
  ) {
    this.overlay = new PageOverlay(viewer, tabId, {
      className: 'ffc-layer',
      css: CSS,
      draw: (page) => this.draw(page),
    });
  }

  refresh(): void {
    this.overlay.refresh();
  }

  refreshPage(index: number): void {
    this.overlay.refreshPage(index);
  }

  setCapture(on: boolean): void {
    this.overlay.setCapture(on);
  }

  /** How a page is turned on the screen (degrees clockwise; 0 when it
   *  isn't shown) */
  turnOf(index: number): number {
    const p = this.overlay.pages().find((x) => x.index === index);
    return p ? screenTurn(p.layer) : 0;
  }

  /** The selected field's box on the page, to give it the focus */
  focus(id: string): void {
    for (const p of this.overlay.pages()) {
      const el = this.states.get(p.layer)?.els.get(id);
      if (el) {
        el.focus({ preventScroll: true });
        return;
      }
    }
  }

  /** Is this element one of the fields drawn (keys on it are the tool's) */
  owns(target: EventTarget | null): boolean {
    return (
      target instanceof Element && !!target.closest?.('.ffc-field, .ffc-layer')
    );
  }

  destroy(): void {
    this.root?.removeEventListener('pointerdown', this.onRootDown);
    this.overlay.destroy();
  }

  private draw(page: OverlayPage) {
    const layer = page.layer;
    let st = this.states.get(layer);
    if (!st) {
      st = { page, els: new Map(), keys: new Map() };
      this.states.set(layer, st);
      this.initLayer(layer);
    }
    st.page = page;
    layer.dataset.turn = String(screenTurn(layer));
    if (!this.root) {
      const root = layer.getRootNode();
      if (root instanceof ShadowRoot) {
        this.root = root;
        root.addEventListener('pointerdown', this.onRootDown);
      }
    }
    const keep = new Set<string>();
    for (const f of this.ctl.fields()) {
      if (f.pageIndex !== page.index) continue;
      keep.add(f.id);
      let el = st.els.get(f.id);
      if (!el) {
        el = this.makeField(f.id);
        st.els.set(f.id, el);
        layer.append(el);
      }
      this.paint(el, f, page, st);
    }
    for (const [id, el] of st.els)
      if (!keep.has(id)) {
        el.remove();
        st.els.delete(id);
        st.keys.delete(id);
      }
    this.paintGrid(layer, page);
  }

  private paintGrid(layer: HTMLElement, page: OverlayPage) {
    const g = this.ctl.grid();
    const show = g.on && (g.always || this.dragging);
    let grid = layer.querySelector<HTMLElement>(':scope > .ffc-grid');
    const key = `${g.cols}x${g.rows}`;
    if (!show) {
      grid?.remove();
      return;
    }
    if (grid?.dataset.key === key) return;
    grid?.remove();
    grid = div('ffc-grid');
    grid.dataset.key = key;
    for (let i = 0; i <= g.cols; i++) {
      const line = document.createElement('i');
      Object.assign(line.style, {
        left: `calc(${(i / g.cols) * 100}% - 0.5px)`,
        top: '0',
        bottom: '0',
        width: '1px',
      });
      grid.append(line);
    }
    for (let i = 0; i <= g.rows; i++) {
      const line = document.createElement('i');
      Object.assign(line.style, {
        top: `calc(${(i / g.rows) * 100}% - 0.5px)`,
        left: '0',
        right: '0',
        height: '1px',
      });
      grid.append(line);
    }
    layer.prepend(grid);
    void page;
  }

  /** The grid's lines near a value, on one axis (points) */
  private snap(value: number, size: number, count: number, scale: number) {
    const g = this.ctl.grid();
    if (!g.on) return value;
    const step = size / count;
    const near = Math.round(value / step) * step;
    return Math.abs(near - value) * scale <= SNAP_PX ? near : value;
  }

  /** Moves a box so its nearer edge sits on a grid line */
  private snapBox(
    start: number,
    length: number,
    size: number,
    count: number,
    scale: number
  ): number {
    const a = this.snap(start, size, count, scale);
    if (a !== start) return a;
    const b = this.snap(start + length, size, count, scale);
    return b !== start + length ? b - length : start;
  }

  private stateOf(el: HTMLElement): LayerState | undefined {
    const layer = el.closest<HTMLElement>('.ffc-layer');
    return layer ? this.states.get(layer) : undefined;
  }

  private field(id: string): PrepField | undefined {
    return this.ctl.fields().find((f) => f.id === id);
  }

  /** Placing a field: a click, or a box dragged out (on a turned page
   *  too: the points are the page's own, from its unturned top left) */
  private initLayer(layer: HTMLElement) {
    layer.addEventListener('pointerdown', (e) => {
      const picked = this.ctl.picked();
      if (!picked || e.button !== 0) return;
      const st = this.states.get(layer);
      if (!st) return;
      e.preventDefault();
      const { scale, width, height, index } = st.page;
      const turn = screenTurn(layer);
      const at = (ev: PointerEvent) => {
        const p = toPagePoint(st.page, ev.clientX, ev.clientY, turn);
        return {
          x: Math.min(width, Math.max(0, p.x)),
          y: Math.min(height, Math.max(0, p.y)),
        };
      };
      const from = at(e);
      let to = from;
      let band: HTMLElement | null = null;
      layer.setPointerCapture(e.pointerId);
      this.dragging = true;
      this.paintGrid(layer, st.page);
      const box = () => {
        const g = this.ctl.grid();
        let x1 = Math.min(from.x, to.x);
        let y1 = Math.min(from.y, to.y);
        let x2 = Math.max(from.x, to.x);
        let y2 = Math.max(from.y, to.y);
        x1 = this.snap(x1, width, g.cols, scale);
        y1 = this.snap(y1, height, g.rows, scale);
        x2 = this.snap(x2, width, g.cols, scale);
        y2 = this.snap(y2, height, g.rows, scale);
        return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
      };
      const move = (ev: PointerEvent) => {
        to = at(ev);
        const moved =
          Math.abs(to.x - from.x) * scale > 4 ||
          Math.abs(to.y - from.y) * scale > 4;
        if (!moved && !band) return;
        if (!band) {
          band = div('ffc-band');
          layer.append(band);
        }
        const b = box();
        Object.assign(band.style, {
          left: `${b.x * scale}px`,
          top: `${b.y * scale}px`,
          width: `${b.width * scale}px`,
          height: `${b.height * scale}px`,
        });
      };
      const end = (ev: PointerEvent) => {
        layer.removeEventListener('pointermove', move);
        layer.removeEventListener('pointerup', end);
        layer.removeEventListener('pointercancel', end);
        this.dragging = false;
        const placed = !!band;
        band?.remove();
        this.paintGrid(layer, st.page);
        if (ev.type === 'pointercancel') return;
        if (placed) this.ctl.place(picked, index, box());
        else this.ctl.place(picked, index, from);
      };
      layer.addEventListener('pointermove', move);
      layer.addEventListener('pointerup', end);
      layer.addEventListener('pointercancel', end);
    });
  }

  private makeField(id: string): HTMLElement {
    const el = div('ffc-field po-hit');
    el.tabIndex = -1;
    el.setAttribute('role', 'button');
    el.dataset.id = id;
    el.addEventListener('pointerdown', (e) => {
      // (with a type picked, a click places a field, even over another)
      if (this.ctl.picked() || e.button !== 0) return;
      const f = this.field(id);
      const st = this.stateOf(el);
      if (!f || !st) return;
      e.preventDefault();
      const handle = (e.target as Element).closest<HTMLElement>('.ffc-h');
      // Ctrl (Cmd) or Shift and a click: added to the selection, or taken
      // out of it
      if (!handle && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        this.ctl.select(id, 'toggle');
        return;
      }
      if (!this.ctl.isSelected(id)) this.ctl.select(id);
      el.focus({ preventScroll: true });
      this.track(el, e, f, st, handle?.dataset.pos ?? null);
    });
    el.addEventListener('click', (e) => e.stopPropagation());
    return el;
  }

  /** Follows a drag: moving the field (and the others selected on its
   *  page), or resizing it from a handle */
  private track(
    el: HTMLElement,
    e: PointerEvent,
    f: PrepField,
    st: LayerState,
    pos: string | null
  ) {
    const { scale, width: pw, height: ph } = st.page;
    const turn = screenTurn(st.page.layer);
    const start = { x: f.x, y: f.y, w: f.width, h: f.height };
    // (moving: every field selected on this page goes along)
    const group = pos
      ? [f]
      : this.ctl
          .fields()
          .filter(
            (o) =>
              o.pageIndex === f.pageIndex &&
              (o === f || this.ctl.isSelected(o.id))
          );
    const starts = new Map(group.map((o) => [o, { x: o.x, y: o.y }]));
    // How far the group can go, kept on the page
    const left = Math.min(...group.map((o) => o.x));
    const top = Math.min(...group.map((o) => o.y));
    const right = Math.max(...group.map((o) => o.x + o.width));
    const bottom = Math.max(...group.map((o) => o.y + o.height));
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    el.setPointerCapture(e.pointerId);
    const g = () => this.ctl.grid();
    const move = (ev: PointerEvent) => {
      const d = unturnDelta(ev.clientX - sx, ev.clientY - sy, turn);
      const dx = d.x / scale;
      const dy = d.y / scale;
      if (!moved && Math.abs(dx * scale) < 3 && Math.abs(dy * scale) < 3)
        return;
      if (!moved) {
        moved = true;
        this.dragging = true;
        this.paintGrid(st.page.layer, st.page);
      }
      if (!pos) {
        // Kept on its page, the dragged field's edges snapping
        let x = start.x + Math.min(pw - right, Math.max(-left, dx));
        let y = start.y + Math.min(ph - bottom, Math.max(-top, dy));
        x = this.snapBox(x, f.width, pw, g().cols, scale);
        y = this.snapBox(y, f.height, ph, g().rows, scale);
        const mx = Math.min(pw - right, Math.max(-left, x - start.x));
        const my = Math.min(ph - bottom, Math.max(-top, y - start.y));
        for (const o of group) {
          const s0 = starts.get(o)!;
          o.x = s0.x + mx;
          o.y = s0.y + my;
        }
      } else {
        this.resize(f, pos, start, dx, dy, st.page);
      }
      for (const o of group) {
        const oel = st.els.get(o.id);
        if (oel) this.paint(oel, o, st.page, st);
      }
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      if (!moved) return;
      this.dragging = false;
      this.paintGrid(st.page.layer, st.page);
      this.ctl.moved(group);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** BentoPDF's resize rules (applyResizeWithConstraints), kept on the
   *  page, with edges snapping to the grid */
  private resize(
    f: PrepField,
    pos: string,
    start: { x: number; y: number; w: number; h: number },
    dx: number,
    dy: number,
    page: OverlayPage
  ) {
    const { width: pw, height: ph, scale } = page;
    const g = this.ctl.grid();
    const min = minSize(f.type, f.rotation);
    let left = start.x;
    let top = start.y;
    let right = start.x + start.w;
    let bottom = start.y + start.h;
    if (pos.includes('e'))
      right = this.snap(Math.min(pw, right + dx), pw, g.cols, scale);
    if (pos.includes('w'))
      left = this.snap(Math.max(0, left + dx), pw, g.cols, scale);
    if (pos.includes('s'))
      bottom = this.snap(Math.min(ph, bottom + dy), ph, g.rows, scale);
    if (pos.includes('n'))
      top = this.snap(Math.max(0, top + dy), ph, g.rows, scale);
    if (right - left < min.width) {
      if (pos.includes('w')) left = right - min.width;
      else right = left + min.width;
    }
    if (bottom - top < min.height) {
      if (pos.includes('n')) top = bottom - min.height;
      else bottom = top + min.height;
    }
    let w = right - left;
    let h = bottom - top;
    if (isSquare(f.type)) {
      const size = Math.max(min.width, Math.min(w, h));
      if (pos.includes('w')) left = right - size;
      if (pos.includes('n')) top = bottom - size;
      w = h = size;
    }
    f.x = Math.max(0, Math.min(pw - w, left));
    f.y = Math.max(0, Math.min(ph - h, top));
    f.width = Math.min(w, pw);
    f.height = Math.min(h, ph);
  }

  /** Puts a field where it is and draws it again if it changed */
  private paint(
    el: HTMLElement,
    f: PrepField,
    page: OverlayPage,
    st: LayerState
  ) {
    const s = page.scale;
    const selected = this.ctl.isSelected(f.id);
    // (handles on the one whose properties show, when it's the only one)
    const handles = selected && this.ctl.selectedIds().length === 1;
    Object.assign(el.style, {
      left: `${f.x * s}px`,
      top: `${f.y * s}px`,
      width: `${f.width * s}px`,
      height: `${f.height * s}px`,
    });
    el.classList.toggle('is-selected', selected);
    el.classList.toggle(
      'is-hidden',
      f.display === 'hidden' || f.display === 'hiddenprint'
    );
    el.setAttribute(
      'aria-label',
      `${f.name}, ${TYPES[f.type].label}${this.ctl.starred(f) ? ', required' : ''}`
    );
    el.setAttribute('aria-pressed', String(selected));
    const own = this.ctl.tint(f);
    el.classList.toggle('is-owned', !!own);
    if (own) el.style.setProperty('--own', own);
    else el.style.removeProperty('--own');
    const tab = this.ctl.tabNumber(f.id);
    const barcode =
      f.type === 'barcode' && f.barcodeValue
        ? this.ctl.barcode(f.barcodeFormat || 'qrcode', f.barcodeValue)
        : undefined;
    const starred = this.ctl.starred(f);
    // (its value shows once it has one)
    const cue = f.defaultValue ? undefined : this.ctl.cue(f);
    const key = JSON.stringify([
      cue,
      starred,
      f.type,
      f.width,
      f.height,
      f.name,
      f.defaultValue,
      f.fontSize,
      f.alignment,
      f.textColor,
      f.combCells,
      f.multiline,
      f.options,
      f.checked,
      f.label,
      f.dateFormat,
      f.borderColor,
      f.hideBorder,
      f.transparentBackground,
      f.barcodeFormat,
      f.barcodeValue,
      f.rotation,
      f.borderWidth,
      f.borderStyle,
      f.fillColor,
      f.font,
      f.autoSize,
      f.password,
      f.checkStyle,
      f.selected,
      barcode,
      handles,
      s,
      tab,
    ]);
    if (st.keys.get(f.id) === key) return;
    st.keys.set(f.id, key);
    const box = div('ffc-box');
    box.style.background = fillOf(f) || 'transparent';
    Object.assign(box.style, borderCss(f, s));
    if (f.type === 'radio' && checkStyleOf(f) === 'circle')
      box.style.borderRadius = '50%';
    // The content, turned as its Orientation says
    const rot = f.rotation ?? 0;
    let holder: HTMLElement = box;
    if (rot) {
      const side = rot === 90 || rot === 270;
      holder = div('ffc-turn');
      Object.assign(holder.style, {
        width: `${(side ? f.height : f.width) * s}px`,
        height: `${(side ? f.width : f.height) * s}px`,
        transform: `translate(-50%, -50%) rotate(${-rot}deg)`,
      });
      box.append(holder);
    }
    box.classList.toggle('is-cue', !!cue);
    this.content(holder, f, s, barcode, cue && { ...cue, starred });
    const kids: Node[] = [div('ffc-name', f.name), box];
    if (tab !== undefined) kids.push(div('ffc-tab', String(tab)));
    if (starred && !cue) kids.push(div('ffc-star is-beside', '*'));
    if (handles)
      for (const p of HANDLES) {
        const h = div('ffc-h');
        h.dataset.pos = p;
        kids.push(h);
      }
    el.replaceChildren(...kids);
  }

  /** The preview of each type, as it will look in the PDF */
  private content(
    box: HTMLElement,
    f: PrepField,
    s: number,
    barcode: string | null | undefined,
    empty?: FieldCue & { starred: boolean }
  ) {
    const side = f.rotation === 90 || f.rotation === 270;
    // (the content's own height: the box's width when it's turned)
    const h = (side ? f.width : f.height) * s;
    const bw = f.hideBorder ? 0 : (f.borderWidth || 1) * s;
    const iconSize = Math.round(Math.max(10, Math.min(24, h * 0.45)));
    const small = `${Math.max(8, Math.min(12, h * 0.28))}px`;
    // Font size Auto: about what fits the field's height
    const size = (multi = false) =>
      f.autoSize
        ? multi
          ? 12 * s
          : Math.max(4 * s, (h - 2 * bw - 4 * s) * 0.72)
        : f.fontSize * s;
    const textStyle = (multi = false) => ({
      ...fontCss(f),
      fontSize: `${size(multi)}px`,
      color: f.textColor || '#000000',
    });
    const cue = (
      name: Parameters<typeof icon>[0],
      text: string,
      column = false
    ) => {
      const c = div(`ffc-cue${column ? ' is-column' : ''}`);
      c.style.fontSize = column
        ? small
        : `${Math.max(8, Math.min(14, h * 0.45))}px`;
      c.append(icon(name, iconSize), span(text));
      return c;
    };
    if (empty) {
      const c = cue(empty.icon, empty.text);
      if (empty.starred) c.append(span('*', 'ffc-star'));
      box.append(c);
      return;
    }
    switch (f.type) {
      case 'text': {
        const value = f.password
          ? '•'.repeat(f.defaultValue.length)
          : f.defaultValue;
        if (f.combCells > 0) {
          const comb = div('ffc-comb');
          Object.assign(comb.style, textStyle());
          for (let i = 0; i < f.combCells; i++)
            comb.append(span(value[i] ?? ''));
          box.append(comb);
          return;
        }
        const t = div(`ffc-text${f.multiline ? ' is-multi' : ''}`, value);
        Object.assign(t.style, {
          ...textStyle(!!f.multiline),
          padding: `${2 * s}px`,
          justifyContent:
            f.alignment === 'center'
              ? 'center'
              : f.alignment === 'right'
                ? 'flex-end'
                : 'flex-start',
          textAlign: f.alignment,
        });
        box.append(t);
        return;
      }
      case 'checkbox':
      case 'radio': {
        if (!f.checked) return;
        const mark = checkStyleOf(f);
        const px = f.autoSize
          ? Math.min(f.width, f.height) * s * 0.8
          : Math.min(f.fontSize * s, Math.min(f.width, f.height) * s);
        box.append(markSvg(mark, px, f.textColor || '#000000'));
        return;
      }
      case 'dropdown': {
        const c = div('ffc-choice');
        Object.assign(c.style, { ...textStyle(), padding: `0 ${2 * s}px` });
        const chosen =
          f.defaultValue && f.options?.includes(f.defaultValue)
            ? span(f.defaultValue)
            : span('Choose…', 'ffc-muted');
        c.append(
          chosen,
          icon('chevronDown', Math.max(10, Math.min(16, h * 0.6)))
        );
        box.append(c);
        return;
      }
      case 'optionlist': {
        const list = div('ffc-list');
        Object.assign(list.style, textStyle(true));
        if (!f.autoSize) list.style.fontSize = `${f.fontSize * s}px`;
        const on = new Set(
          f.multiSelect && f.selected?.length
            ? f.selected
            : f.defaultValue
              ? [f.defaultValue]
              : []
        );
        for (const o of f.options ?? [])
          list.append(div(on.has(o) ? 'is-on' : '', o));
        box.append(list);
        return;
      }
      case 'button': {
        const t = div('ffc-cue');
        Object.assign(t.style, textStyle());
        if (f.autoSize) t.style.fontSize = `${Math.min(12 * s, h * 0.6)}px`;
        t.append(span(f.label || 'Button'));
        box.append(t);
        return;
      }
      case 'signature':
        box.append(cue('sign', 'Sign here', true));
        return;
      case 'date': {
        if (f.defaultValue) {
          const t = div('ffc-text', f.defaultValue);
          Object.assign(t.style, {
            ...textStyle(),
            padding: `${2 * s}px`,
            justifyContent:
              f.alignment === 'center'
                ? 'center'
                : f.alignment === 'right'
                  ? 'flex-end'
                  : 'flex-start',
          });
          box.append(t);
          return;
        }
        box.append(cue('calendar', f.dateFormat || 'mm/dd/yyyy'));
        return;
      }
      case 'image':
        box.append(cue('image', f.label || 'Click to Upload Image', true));
        return;
      case 'barcode': {
        if (barcode) {
          const img = document.createElement('img');
          img.className = 'ffc-barcode';
          img.alt = '';
          img.src = barcode;
          img.draggable = false;
          box.append(img);
        } else {
          box.append(
            cue('qrCode', barcode === null ? 'Invalid data' : 'Barcode', true)
          );
        }
        return;
      }
    }
  }
}
