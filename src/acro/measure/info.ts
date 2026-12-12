/**
 * Measurement info: a card at the bottom left of the document area with
 * the measurement being drawn (live) or the one selected: its value, how
 * far across and up (ΔX, ΔY) and at what angle for a distance, the scale
 * it's measured at and where that scale comes from, the precision; on a
 * map also where the pointer is (latitude, longitude) and the distance
 * along the earth; the pointer's position in the scale's units (if
 * chosen); a selected measurement's label and comment. With "Keep
 * measurements on the page" off, the last measurement read out stays in
 * it until the next is started. It shows while a measuring tool is
 * picked or a measurement is selected, and lets the pointer through. (It replaces
 * the viewer's own card, hidden in viewer.ts.)
 */
import './measure.css';
import type { Viewer } from '../viewer';
import {
  measureBridge,
  type MeasureKind,
  type MeasureSnapshot,
  type ScaleArea,
  type ScalePreset,
} from './bridge';
import { labelOf } from './caption';
import { geodesicOf, hasOwnScale, kindOf, type MeasureAnnot } from './collect';
import { pointerXYText } from './coords';
import { KIND_NAMES, precisionLabel, scaleText } from './format';
import { latLonAt, latLonText } from './geo';
import { mapAt } from './geo-store';
import { measurePrefs, onMeasurePrefs } from './prefs';
import { pageTurns } from './view';
import { clearReadout, lastReadout, onReadout } from './transient';

const DMS_PREF = 'paperwing:measure-dms';

/** Latitude and longitude in degrees, minutes and seconds (else decimal) */
export function dmsPref(): boolean {
  try {
    return localStorage.getItem(DMS_PREF) === '1';
  } catch {
    return false;
  }
}

export function setDmsPref(on: boolean): void {
  try {
    localStorage.setItem(DMS_PREF, on ? '1' : '0');
  } catch {
    /* for this session only */
  }
  refreshInfo();
}

const SIGNED_PREF = 'paperwing:measure-geo-signed';

/** Latitude and longitude signed (−0.9°), else with N, S, E or W */
export function signedPref(): boolean {
  try {
    return localStorage.getItem(SIGNED_PREF) === '1';
  } catch {
    return false;
  }
}

export function setSignedPref(on: boolean): void {
  try {
    localStorage.setItem(SIGNED_PREF, on ? '1' : '0');
  } catch {
    /* for this session only */
  }
  refreshInfo();
}

const HINTS: Record<MeasureKind, string> = {
  distance: 'Drag from one end to the other.',
  perimeter: 'Click each corner, then double-click the last.',
  area: 'Click each corner, then double-click the last.',
};

let refresh: (() => void) | null = null;

/** Draws the card again (a setting it shows changed) */
export function refreshInfo(): void {
  refresh?.();
}

export function installMeasureInfo(
  viewer: Viewer,
  stage: HTMLElement,
  /** The tab shown, if it holds a document */
  shownTab: () => string | null
): void {
  const b = measureBridge();
  if (!b) return;
  const card = document.createElement('div');
  card.className = 'measure-info';
  card.id = 'measure-info';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Measurement info');
  card.hidden = true;
  stage.append(card);
  // (the viewer's own card, in its shadow tree, gives way to this one)
  const root = viewer.shadow();
  if (root && !root.getElementById('pw-measure-info')) {
    const style = document.createElement('style');
    style.id = 'pw-measure-info';
    style.textContent =
      "[data-floating][aria-label='Measurement']{display:none!important}";
    root.append(style);
  }

  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  refresh = schedule;

  const row = (label: string, value: string, extra = false) => {
    const r = document.createElement('div');
    r.className = `mic-row${extra ? ' mic-extra' : ''}`;
    const k = document.createElement('span');
    k.className = 'mic-key';
    k.textContent = label;
    const v = document.createElement('span');
    v.className = 'mic-value';
    v.textContent = value;
    r.append(k, v);
    return r;
  };

  function scaleRows(preset: ScalePreset, areaName?: string) {
    const geo = (preset as { geo?: boolean }).geo;
    return [
      row('Scale', scaleText(preset), true),
      row(
        'Scale from',
        geo
          ? `Map${areaName ? ` (${areaName})` : ''}`
          : areaName !== undefined
            ? `Scale area${areaName ? ` (${areaName})` : ''}`
            : preset.id === 'embedded'
              ? 'The measurement'
              : 'Page scale',
        true
      ),
      row('Precision', precisionLabel(preset.precision), true),
    ];
  }

  /** `turns`: the page's quarter turns as shown (ΔX, ΔY and the angle
   *  are as the page is seen) */
  function valueRows(s: MeasureSnapshot, turns = 0) {
    const fmt = b!.format;
    const chain =
      s.toolId === 'area' ? fmt.area(s.preset) : fmt.distance(s.preset);
    const out = [row(KIND_NAMES[s.toolId], fmt.value(s.rawPdfUnits, chain))];
    // (an outline whose sides cross: each loop counts)
    if (s.toolId === 'area')
      out[0].title = 'Where sides cross, each loop counts';
    if (s.toolId === 'distance') {
      const d = fmt.distance(s.preset);
      // (a side next to nothing beside the length is 0: small values get
      // decimals until they show, and the drawing's rounding isn't one)
      const side = (v: number) =>
        Math.abs(v) < Math.abs(s.rawPdfUnits) * 1e-6 ? 0 : v;
      // (a page turned a quarter: across is the page's up and down)
      const [dx, dy] = turns % 2 ? [s.deltaY, s.deltaX] : [s.deltaX, s.deltaY];
      if (dx !== undefined && dy !== undefined)
        out.push(
          row('ΔX', fmt.value(side(dx), d)),
          row('ΔY', fmt.value(side(dy), d))
        );
      if (s.angleDeg !== undefined) {
        // (counterclockwise from the right, as on paper: the page's y
        // runs down; each quarter turn clockwise adds 90° that way)
        let a = -(s.angleDeg + 90 * turns) % 360;
        if (a < 0) a += 360;
        if (a >= 359.95) a = 0;
        out.push(row('Angle', `${a.toFixed(1)}°`));
      }
    }
    return out;
  }

  function draw() {
    frame = 0;
    const tabId = shownTab();
    const docId = tabId ? viewer.docIdOf(tabId) : undefined;
    if (!tabId || !docId) {
      card.hidden = true;
      return;
    }
    const mode = b!.mode.get(docId);
    const preview = b!.preview.get();
    const selected = b!.selected.get();
    // (the one just drawn stays selected: its value shows until the next
    // is started)
    // (a measurement read out, not kept: until the next one starts)
    if (preview) clearReadout();
    const isSelected = !preview && !!selected && viewer.hasSelection(tabId);
    const readout = preview || isSelected ? null : lastReadout(docId);
    const snap =
      preview ?? (isSelected ? selected : (readout?.snapshot ?? null));
    if (!mode && !snap) {
      card.hidden = true;
      return;
    }
    const kind: MeasureKind = snap?.toolId ?? mode ?? 'distance';
    const rows: HTMLElement[] = [];
    const title = document.createElement('div');
    title.className = 'mic-title';
    title.textContent = readout
      ? `${KIND_NAMES[kind]} (not kept)`
      : KIND_NAMES[kind];
    const picked = isSelected
      ? (viewer.selectedAnnot(tabId) as MeasureAnnot | null)
      : null;
    // (another app's line with no scale of its own: as its text shows)
    const asShown = !!picked && !!kindOf(picked) && !hasOwnScale(picked);
    if (snap) {
      if (asShown)
        rows.push(
          row(KIND_NAMES[kind], picked!.contents?.trim() || '—'),
          row('Scale from', 'Its text (no scale saved)', true)
        );
      else {
        const page = preview
          ? b!.pointer.get()?.pageIndex
          : (picked?.pageIndex ?? readout?.pageIndex);
        rows.push(
          ...valueRows(
            snap,
            page === undefined ? 0 : pageTurns(viewer, tabId, page)
          )
        );
      }
      // Along the earth, for a measurement selected on a map; its label
      // and comment
      if (isSelected) {
        const a = picked;
        const k = kindOf(a);
        const geo = a && k ? geodesicOf(docId, a, k) : null;
        if (geo)
          rows.push(
            row(k === 'area' ? 'Geodesic area' : 'Geodesic distance', geo.text)
          );
        const label = a && k ? labelOf(a) : '';
        if (label) rows.push(row('Label', label));
        const comment =
          a && k
            ? viewer
                .replies(tabId, a.id)
                .map((r) => r.contents?.trim() ?? '')
                .filter(Boolean)
            : [];
        if (comment.length)
          rows.push(
            row(
              comment.length > 1 ? `Comments (${comment.length})` : 'Comment',
              comment[0]
            )
          );
      }
      if (!asShown) rows.push(...scaleRows(snap.preset, snap.areaName));
    } else {
      // Picked, not drawing yet: how to, and the scale under the pointer
      const hint = document.createElement('div');
      hint.className = 'mic-hint';
      hint.textContent = `${HINTS[kind]} Hold Shift for 45° steps.`;
      rows.push(hint);
      const p = b!.pointer.get();
      const page = p?.documentId === docId ? p.pageIndex : null;
      const ctx: { preset: ScalePreset | null; area: ScaleArea | null } =
        page !== null
          ? b!.scaleAt(docId, page, p)
          : { preset: b!.scale.active(docId), area: null };
      if (ctx.preset)
        rows.push(...scaleRows(ctx.preset, ctx.area?.name || undefined));
    }
    // Where the pointer is: on the page, in the scale's units (if
    // chosen), and on a map
    const p = b!.pointer.get();
    if (mode && p && p.documentId === docId && measurePrefs().pointerXY) {
      const xy = pointerXYText(docId, p.pageIndex, p);
      if (xy) rows.push(row('Position', xy));
    }
    if (mode && p && p.documentId === docId) {
      const h = b!.pageMeta(docId, p.pageIndex)?.pageHeightPdf;
      if (h !== undefined) {
        const map = mapAt(docId, p.pageIndex, p.x, h - p.y);
        if (map) {
          const [lat, lon] = latLonAt(map, p.x, h - p.y);
          rows.push(
            row('Pointer', latLonText(lat, lon, dmsPref(), signedPref()))
          );
        }
      }
    }
    card.replaceChildren(title, ...rows);
    card.dataset.kind = kind;
    card.hidden = false;
    place();
  }

  /**
   * In a small window the tools panel floats over the page, where the
   * card is: the card goes beside the panel, over the page, if there's
   * room for it there; else over the panel's foot (there's no page to
   * speak of beside the panel then).
   */
  function place() {
    const panel = document.getElementById('left-panel');
    const body = stage.parentElement;
    const floats =
      !!panel &&
      !!body &&
      panel.offsetWidth > 0 &&
      getComputedStyle(panel).position === 'absolute';
    const s = stage.getBoundingClientRect();
    const p = floats ? panel!.getBoundingClientRect() : null;
    const free = p ? s.right - p.right - 16 : 0;
    const over = !!p && p.right > s.left && free < 170;
    if (over && card.parentElement !== body) body!.append(card);
    if (!over && card.parentElement !== stage) stage.append(card);
    card.classList.toggle('is-over-panel', over);
    const beside = !!p && p.right > s.left && !over;
    card.style.left = beside ? `${Math.round(p!.right - s.left + 8)}px` : '';
    card.style.maxWidth = beside ? `${Math.round(Math.min(300, free))}px` : '';
  }
  window.addEventListener('resize', () => {
    if (!card.hidden) place();
  });

  b.preview.sub(schedule);
  b.selected.sub(schedule);
  b.pointer.sub(schedule);
  viewer.onActiveTool((tabId: string) => {
    // (measuring stopped: what was read out goes with it)
    const docId = viewer.docIdOf(tabId);
    if (docId && !b.mode.get(docId) && lastReadout(docId)) clearReadout();
    schedule();
  });
  viewer.onAnnotations?.(schedule);
  onReadout(schedule);
  onMeasurePrefs(schedule);
}
