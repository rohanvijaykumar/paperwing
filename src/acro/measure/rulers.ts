/**
 * Rulers along the top and left of the document, in the page scale's
 * units (1 in = 10 ft: the ruler reads feet), counted from the top left
 * corner of the page shown, as the page is shown (zoomed, turned). Drag
 * from a ruler to place a guide line over the document; drag it back
 * onto its ruler, or double-click it, to take it away. Turned on from the
 * Measure panel and Page display (rulers toggle, prefs.ts).
 */
import { measureBridge, type ScalePreset } from './bridge';
import type { PageFrame } from './coords';
import { measurePrefs, onMeasurePrefs, setMeasurePrefs } from './prefs';

export const RULER_PX = 20;

export interface RulerHost {
  stage: HTMLElement;
  /** The tab shown, if it holds a document */
  shownTab(): string | null;
  docIdOf(tabId: string): string | undefined;
  /** 0-based page shown now */
  currentPage(tabId: string): number;
  /** A page's place on the screen now */
  frame(tabId: string, page: number): PageFrame | null;
  /** The document's scrolling area (rulers follow it) */
  scroller(): HTMLElement | null;
  /** Something that moves the pages happened (zoom, page, display) */
  onViewChange(fn: () => void): () => void;
}

/** World units per PDF point at a scale ("1 in = 10 ft": 10/72 ft) */
export function worldPerPoint(p: ScalePreset, toIn: Record<string, number>) {
  const pageIn = p.page.value * (toIn[p.page.unit] ?? 1);
  return pageIn > 0 ? p.world.value / (pageIn * 72) : 1 / 72;
}

/** A step between labelled ticks (1, 2 or 5 × 10ⁿ world units) at least
 *  `minPx` apart, and how many smaller ticks between */
export function rulerStep(
  worldPerPx: number,
  minPx = 56
): { major: number; minor: number } {
  const want = Math.max(worldPerPx * minPx, 1e-9);
  const p = Math.pow(10, Math.floor(Math.log10(want)));
  const major = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= want)!;
  const px = major / worldPerPx;
  const minor = px >= 80 ? 10 : px >= 40 ? 5 : 2;
  return { major, minor };
}

/** A tick's label: no more decimals than the step needs */
export function tickLabel(value: number, step: number): string {
  const places = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const v = Number(value.toFixed(places));
  return (Object.is(v, -0) ? 0 : v).toString();
}

interface Guide {
  axis: 'x' | 'y';
  /** Points from the page's shown top left */
  at: number;
  page: number;
}

export class Rulers {
  private top = document.createElement('canvas');
  private left = document.createElement('canvas');
  private corner = document.createElement('div');
  private layer = document.createElement('div');
  private guides = new Map<string, Guide[]>();
  private frameReq = 0;
  private offs: (() => void)[] = [];
  private shown = false;

  constructor(private host: RulerHost) {
    this.top.className = 'ms-ruler ms-ruler-top';
    this.left.className = 'ms-ruler ms-ruler-left';
    this.corner.className = 'ms-ruler-corner';
    this.layer.className = 'ms-guides';
    for (const c of [this.top, this.left]) {
      c.setAttribute('aria-hidden', 'true');
      c.addEventListener('pointerdown', (e) => this.dragNew(e, c));
    }
    this.top.title = 'Drag down to place a guide';
    this.left.title = 'Drag right to place a guide';
    this.set(measurePrefs().rulers);
    onMeasurePrefs((p) => this.set(p.rulers));
  }

  isOn(): boolean {
    return this.shown;
  }

  toggle(on = !this.shown): void {
    setMeasurePrefs({ rulers: on });
  }

  private set(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    const st = this.host.stage;
    st.classList.toggle('has-rulers', on);
    if (!on) {
      for (const off of this.offs) off();
      this.offs = [];
      this.top.remove();
      this.left.remove();
      this.corner.remove();
      this.layer.remove();
      return;
    }
    st.append(this.layer, this.top, this.left, this.corner);
    const later = () => this.schedule();
    let scroller: HTMLElement | null = null;
    const watch = () => {
      const s = this.host.scroller();
      if (s === scroller) return;
      scroller?.removeEventListener('scroll', later);
      scroller = s;
      scroller?.addEventListener('scroll', later, { passive: true });
    };
    watch();
    const ro = new ResizeObserver(later);
    ro.observe(st);
    // (a page turned or a layout change moves pages without scrolling:
    // checked now and then while the rulers show)
    const tick = window.setInterval(() => {
      watch();
      later();
    }, 400);
    this.offs.push(this.host.onViewChange(later), () => {
      scroller?.removeEventListener('scroll', later);
      ro.disconnect();
      clearInterval(tick);
    });
    this.schedule();
  }

  schedule(): void {
    if (!this.shown || this.frameReq) return;
    this.frameReq = requestAnimationFrame(() => {
      this.frameReq = 0;
      this.draw();
    });
  }

  /** The page the rulers count from, where it is, and the scale's units */
  private basis() {
    const tabId = this.host.shownTab();
    const docId = tabId && this.host.docIdOf(tabId);
    if (!tabId || !docId) return null;
    const page = this.host.currentPage(tabId);
    const f = this.host.frame(tabId, page);
    if (!f) return null;
    const b = measureBridge();
    const preset = b?.scaleAt(docId, page, null).preset ?? null;
    const userUnit = b?.areas.userUnit(docId, page) || 1;
    const wpp = preset && b ? worldPerPoint(preset, b.format.toIn) : 1 / 72;
    const unit = preset?.world.unit ?? 'in';
    const k = f.width / (f.rot % 2 ? f.H : f.W);
    return { tabId, docId, page, f, k, unit, worldPerPx: (wpp * userUnit) / k };
  }

  private draw() {
    const st = this.host.stage.getBoundingClientRect();
    // (up to the document's own edge: a panel beside it keeps its space)
    const vh = this.host.stage
      .querySelector('#viewer-host')
      ?.getBoundingClientRect();
    const right = vh ? Math.max(0, st.right - vh.right) : 0;
    const bottom = vh ? Math.max(0, st.bottom - vh.bottom) : 0;
    this.layer.style.right = `${right}px`;
    this.layer.style.bottom = `${bottom}px`;
    const dpr = window.devicePixelRatio || 1;
    const sizes: [HTMLCanvasElement, number, number][] = [
      [this.top, st.width - right, RULER_PX],
      [this.left, RULER_PX, st.height - bottom],
    ];
    for (const [c, w, h] of sizes) {
      c.width = Math.max(1, Math.round(w * dpr));
      c.height = Math.max(1, Math.round(h * dpr));
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    const base = this.basis();
    this.corner.textContent = base?.unit ?? '';
    this.top.dataset.unit = base?.unit ?? '';
    const css = getComputedStyle(this.host.stage);
    const fg = css.getPropertyValue('--text-2').trim() || '#666';
    const line = css.getPropertyValue('--border-strong').trim() || '#bbb';
    const bg = css.getPropertyValue('--surface').trim() || '#fff';
    const hi = css.getPropertyValue('--accent').trim() || '#3b63fb';
    for (const [c, w, h] of sizes) {
      const g = c.getContext('2d');
      if (!g) continue;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = line;
      g.beginPath();
      if (c === this.top) {
        g.moveTo(0, h - 0.5);
        g.lineTo(w, h - 0.5);
      } else {
        g.moveTo(w - 0.5, 0);
        g.lineTo(w - 0.5, h);
      }
      g.stroke();
      if (!base) continue;
      const horiz = c === this.top;
      // (the page's shown top left, in this ruler's pixels)
      const zero = horiz ? base.f.left - st.left : base.f.top - st.top;
      const span = horiz ? base.f.width : base.f.height;
      const { major, minor } = rulerStep(base.worldPerPx);
      c.dataset.step = String(major);
      const len = horiz ? w : h;
      // The page's extent, lightly marked
      g.fillStyle = hi;
      g.globalAlpha = 0.12;
      if (horiz) g.fillRect(zero, 0, span, h);
      else g.fillRect(0, zero, w, span);
      g.globalAlpha = 1;
      g.fillStyle = fg;
      g.strokeStyle = fg;
      g.font = '10px system-ui, sans-serif';
      g.textBaseline = 'top';
      const first = Math.floor((-zero * base.worldPerPx) / major) * major;
      const last = (len - zero) * base.worldPerPx;
      g.beginPath();
      for (let v = first; v <= last + major; v += major) {
        for (let i = 0; i < minor; i++) {
          const val = v + (i * major) / minor;
          const at = zero + val / base.worldPerPx;
          if (at < 0 || at > len) continue;
          const size = i === 0 ? RULER_PX - 4 : i * 2 === minor ? 7 : 4;
          const p = Math.round(at) + 0.5;
          if (horiz) {
            g.moveTo(p, h);
            g.lineTo(p, h - size);
          } else {
            g.moveTo(w, p);
            g.lineTo(w - size, p);
          }
        }
        const at = zero + v / base.worldPerPx;
        if (at < -40 || at > len) continue;
        const text = tickLabel(v, major);
        if (horiz) g.fillText(text, Math.round(at) + 3, 2);
        else {
          g.save();
          g.translate(2, Math.round(at) + 3);
          g.rotate(Math.PI / 2);
          g.translate(0, -10);
          g.fillText(text, 0, 0);
          g.restore();
        }
      }
      g.stroke();
    }
    this.drawGuides(base, st);
  }

  /* Guides ------------------------------------------------------------- */

  guideList(docId: string): readonly Guide[] {
    return this.guides.get(docId) ?? [];
  }

  private guideEls = new Map<Guide, HTMLElement>();

  private drawGuides(base: ReturnType<Rulers['basis']>, st: DOMRect): void {
    const list = base ? (this.guides.get(base.docId) ?? []) : [];
    for (const [gd, d] of this.guideEls)
      if (!list.includes(gd)) {
        d.remove();
        this.guideEls.delete(gd);
      }
    for (const gd of list) {
      let d = this.guideEls.get(gd);
      if (!d) {
        const el = document.createElement('div');
        el.className = `ms-guide ms-guide-${gd.axis}`;
        el.title =
          'Drag to move; drag onto the ruler or double-click to remove';
        el.addEventListener('dblclick', () => {
          const b = this.basis();
          if (b) this.removeGuide(b.docId, gd);
        });
        el.addEventListener('pointerdown', (e) => {
          const b = this.basis();
          if (b) this.dragGuide(e, b, gd);
        });
        this.layer.append(el);
        this.guideEls.set(gd, el);
        d = el;
      }
      const f = this.host.frame(base!.tabId, gd.page);
      d.hidden = !f;
      if (!f) continue;
      const k = f.width / (f.rot % 2 ? f.H : f.W);
      if (gd.axis === 'y') d.style.top = `${f.top - st.top + gd.at * k}px`;
      else d.style.left = `${f.left - st.left + gd.at * k}px`;
    }
  }

  private removeGuide(docId: string, gd: Guide) {
    const list = this.guides.get(docId) ?? [];
    this.guides.set(
      docId,
      list.filter((g) => g !== gd)
    );
    this.schedule();
  }

  /** Points from the page's shown top left at a screen position */
  private along(axis: 'x' | 'y', f: PageFrame, e: PointerEvent) {
    const k = f.width / (f.rot % 2 ? f.H : f.W);
    return axis === 'y' ? (e.clientY - f.top) / k : (e.clientX - f.left) / k;
  }

  private overRuler(axis: 'x' | 'y', e: PointerEvent) {
    const st = this.host.stage.getBoundingClientRect();
    return axis === 'y'
      ? e.clientY < st.top + RULER_PX
      : e.clientX < st.left + RULER_PX;
  }

  private follow(
    target: HTMLElement,
    e: PointerEvent,
    move: (e: PointerEvent) => void,
    up: (e: PointerEvent) => void
  ) {
    e.preventDefault();
    e.stopPropagation();
    target.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => move(ev);
    const onUp = (ev: PointerEvent) => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      up(ev);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  }

  /** A guide dragged out of a ruler (the top ruler: a level one) */
  private dragNew(e: PointerEvent, ruler: HTMLCanvasElement) {
    if (e.button !== 0) return;
    const base = this.basis();
    if (!base) return;
    const axis: 'x' | 'y' = ruler === this.top ? 'y' : 'x';
    const gd: Guide = {
      axis,
      at: this.along(axis, base.f, e),
      page: base.page,
    };
    const list = this.guides.get(base.docId) ?? [];
    this.guides.set(base.docId, [...list, gd]);
    this.follow(
      ruler,
      e,
      (ev) => {
        gd.at = this.along(axis, base.f, ev);
        this.schedule();
      },
      (ev) => {
        if (this.overRuler(axis, ev)) this.removeGuide(base.docId, gd);
        else this.schedule();
      }
    );
  }

  private dragGuide(
    e: PointerEvent,
    base: NonNullable<ReturnType<Rulers['basis']>>,
    gd: Guide
  ) {
    if (e.button !== 0) return;
    const f = this.host.frame(base.tabId, gd.page);
    if (!f) return;
    this.follow(
      e.currentTarget as HTMLElement,
      e,
      (ev) => {
        gd.at = this.along(gd.axis, f, ev);
        this.schedule();
      },
      (ev) => {
        if (this.overRuler(gd.axis, ev)) this.removeGuide(base.docId, gd);
        else this.schedule();
      }
    );
  }
}

let rulers: Rulers | null = null;

export function installRulers(host: RulerHost): Rulers {
  rulers ??= new Rulers(host);
  return rulers;
}

export function theRulers(): Rulers | null {
  return rulers;
}
