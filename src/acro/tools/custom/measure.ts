/**
 * Measure: distances, perimeters and areas on the page, at the drawing's
 * scale (src/acro/measure/). Its left panel:
 * - the tools (Select, Hand, Distance, Perimeter, Area), as on the
 *   floating toolbar while it's open;
 * - Scale: what an inch (or any length) on the page is in the world, the
 *   unit, feet and inches, the precision (decimal places or fractions);
 *   Calibrate (drag across a length you know and type it); the scale
 *   areas on the page (the file's own viewports, with their scales, and
 *   Draw a scale area); More options (named scales, a vertical scale: the
 *   viewer's dialog);
 * - Snapping and the magnifier, Lock angles;
 * - Maps (a page with a geographic viewport): how latitude and longitude
 *   are written;
 * - Export to CSV: every measurement in the document.
 * The measurement info card (measure/info.ts) shows what's measured.
 */
import './measure.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import {
  AID_LABELS,
  applyAids,
  onAidsChange,
  readAids,
  writeAids,
} from '../../measure/aids';
import {
  COMMAND_OF,
  measureBridge,
  type MeasureKind,
  type ScalePreset,
  type Unit,
} from '../../measure/bridge';
import { measurementCount, measurementRows } from '../../measure/collect';
import { lockAnglesPref, setLockAnglesPref } from '../../measure/constrain';
import {
  KIND_NAMES,
  PRECISIONS,
  UNITS,
  UNIT_NAMES,
  csvName,
  isFeetAndInches,
  measurementsCsv,
  plainNumber,
  precisionName,
  ratioText,
  readNumber,
  scaleText,
} from '../../measure/format';
import { pageMaps } from '../../measure/geo-store';
import { dmsPref, setDmsPref } from '../../measure/info';

const KINDS: { id: MeasureKind; icon: IconName }[] = [
  { id: 'distance', icon: 'distance' },
  { id: 'perimeter', icon: 'polyline' },
  { id: 'area', icon: 'area' },
];

/** Saves every measurement in the tab's document as a CSV file (the save
 *  dialog); false if there's none */
export function exportMeasurements(
  host: Pick<CustomToolHost, 'viewer' | 'tabId' | 'docName' | 'saveFile'>
): boolean {
  const rows = measurementRows(host.viewer, host.tabId);
  if (!rows.length) return false;
  host.saveFile(
    new Blob([measurementsCsv(rows)], { type: 'text/csv;charset=utf-8' }),
    csvName(host.docName())
  );
  return true;
}

class MeasurePanel {
  readonly el: HTMLElement;
  private offs: (() => void)[] = [];
  private scaleBox = el('div', { class: 'ms-scale' });
  private areasBox = el('div', { class: 'ms-areas' });
  private mapsBox = el('div', { class: 'tp-group ms-maps' });
  private countLine = el('p', { class: 'tp-hint ms-count' });
  /** A field being typed in: drawn again only once it's left */
  private typing = false;
  /** The decimal places Feet and inches replaced (by 1/16 in), for when
   *  it's turned off again */
  private decimalsBeforeFtIn: number | null = null;

  constructor(private host: CustomToolHost) {
    this.el = this.render();
    const v = host.viewer;
    const b = measureBridge();
    const doc = () => v.docIdOf(host.tabId);
    const id = doc();
    if (id) {
      applyAids(id);
      b?.areas.ensure(id);
    }
    const resub = () => {
      for (const off of this.docOffs) off();
      this.docOffs = [];
      const d = doc();
      if (!d || !b) return;
      this.docOffs.push(
        b.scale.sub(d, () => this.drawScale()),
        b.areas.sub(d, () => this.drawScale()),
        b.calibration.sub(d, () => this.drawScale())
      );
    };
    resub();
    this.offs.push(
      v.onActiveTool((tabId) => {
        if (tabId !== host.tabId) return;
        refreshQuickMode(host.tabId);
        this.syncTools();
      }),
      v.onMode((tabId) => {
        if (tabId === host.tabId) {
          refreshQuickMode(host.tabId);
          this.syncTools();
        }
      }),
      v.onAnnotations((tabId) => {
        if (tabId === host.tabId) this.drawCount();
      }),
      host.onPage(() => this.drawScale()),
      host.onDocChanged(() => {
        const d = doc();
        if (d) {
          applyAids(d);
          b?.areas.ensure(d);
        }
        resub();
        this.drawAll();
      }),
      onAidsChange(() => this.drawAids()),
      () => {
        for (const off of this.docOffs) off();
      }
    );
    setQuickMode(host.tabId, this.quickMode());
    this.drawAll();
    // Distance, ready to use (the panel's tools change it)
    if (!this.activeKind()) this.use('distance');
  }

  private docOffs: (() => void)[] = [];

  private docId(): string | undefined {
    return this.host.viewer.docIdOf(this.host.tabId);
  }

  /** The measuring tool picked, if any */
  activeKind(): MeasureKind | null {
    const d = this.docId();
    const b = measureBridge();
    const v = this.host.viewer;
    if (!d || !v.annotTool(this.host.tabId)) return null;
    return b?.mode.get(d) ?? null;
  }

  private quickMode(): QuickMode {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    return {
      id: 'measure',
      label: 'Measure',
      tools: [
        { id: 'hand', label: 'Hand', icon: 'hand', key: 'H' },
        ...KINDS.map((k) => ({
          id: k.id,
          label: KIND_NAMES[k.id],
          icon: k.icon,
          primary: true,
        })),
      ],
      active: () => {
        if (v.mode(tabId) === 'hand') return 'hand';
        return this.activeKind();
      },
      pick: (id) => {
        if (id === null) return this.toSelect();
        if (id === 'hand') {
          this.toSelect();
          v.setMode(tabId, 'hand');
          return this.syncTools();
        }
        this.use(id as MeasureKind);
      },
      close: () => this.host.close(),
    };
  }

  /** Starts a measuring tool (again: back to Select) */
  use(kind: MeasureKind) {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    const now = this.activeKind();
    if (now === kind) return this.toSelect();
    if (v.mode(tabId) !== 'select') v.setMode(tabId, 'select');
    if (v.annotTool(tabId)) v.setTool(tabId, null);
    v.endTyping();
    if (v.hasSelection(tabId)) v.deselect(tabId);
    v.command(tabId, COMMAND_OF[kind]);
    refreshQuickMode(tabId);
    this.syncTools();
  }

  private toSelect() {
    const v = this.host.viewer;
    const tabId = this.host.tabId;
    v.setTool(tabId, null);
    v.setMode(tabId, 'select');
    refreshQuickMode(tabId);
    this.syncTools();
  }

  onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    if (
      t &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? ''))
    )
      return;
    if (document.querySelector('.popover, .dlg-backdrop')) return;
    const v = this.host.viewer;
    if (this.activeKind() || v.mode(this.host.tabId) !== 'select')
      this.toSelect();
  }

  isFront() {
    return this.host.viewer.isShowing(this.host.tabId);
  }

  private syncTools() {
    const v = this.host.viewer;
    const on =
      v.mode(this.host.tabId) === 'hand'
        ? 'hand'
        : (this.activeKind() ?? 'select');
    for (const btn of this.el.querySelectorAll<HTMLElement>('.tp-tool-btn')) {
      const is = btn.dataset.tool === on;
      btn.classList.toggle('is-on', is);
      btn.setAttribute('aria-pressed', String(is));
    }
  }

  private drawAll() {
    this.syncTools();
    this.drawScale();
    this.drawAids();
    this.drawCount();
  }

  private drawCount() {
    const n = measurementCount(this.host.viewer, this.host.tabId);
    this.countLine.textContent =
      n === 0
        ? 'No measurements in this document yet.'
        : `${n} measurement${n === 1 ? '' : 's'} in this document.`;
  }

  /* Scale ------------------------------------------------------------ */

  private unitSelect(value: Unit, label: string, onChange: (u: Unit) => void) {
    const s = el('select', {
      class: 'pref-select ms-unit',
      'aria-label': label,
    });
    for (const u of UNITS) s.append(el('option', { value: u }, UNIT_NAMES[u]));
    s.value = value;
    s.addEventListener('change', () => onChange(s.value as Unit));
    return s;
  }

  private numberInput(
    value: number,
    label: string,
    onChange: (n: number) => void
  ) {
    const i = el('input', {
      class: 'pref-select tp-number ms-number',
      type: 'text',
      inputmode: 'decimal',
      'aria-label': label,
      spellcheck: 'false',
    });
    i.value = plainNumber(value);
    i.addEventListener('focus', () => (this.typing = true));
    const commit = () => {
      const n = readNumber(i.value);
      if (Number.isFinite(n) && n > 0) {
        i.removeAttribute('aria-invalid');
        onChange(n);
      } else i.setAttribute('aria-invalid', 'true');
    };
    i.addEventListener('change', commit);
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commit();
    });
    i.addEventListener('blur', () => {
      this.typing = false;
      this.drawScale();
    });
    return i;
  }

  private drawScale() {
    if (this.typing) return;
    const b = measureBridge();
    const d = this.docId();
    if (!b || !d) {
      this.scaleBox.replaceChildren(
        el(
          'p',
          { class: 'tp-hint' },
          'Measurements use the scale set in the file, or 1 in = 1 in.'
        )
      );
      this.areasBox.replaceChildren();
      return;
    }
    const preset = b.scale.active(d);
    const update = (patch: Partial<ScalePreset>) =>
      b.scale.update(d, preset.id, patch);
    const state = b.scale.get(d);
    const ratio = ratioText(preset);
    const calibrating = b.calibration.get(d).phase !== 'idle';
    const parts: HTMLElement[] = [];
    // (named scales, from More options: pick the one in use)
    if (state.presets.length > 1) {
      const s = el('select', {
        class: 'pref-select tp-control',
        'aria-label': 'Scale in use',
      });
      state.presets.forEach((p, i) =>
        s.append(
          el(
            'option',
            { value: p.id },
            p.name || `Scale ${i + 1}: ${scaleText(p)}`
          )
        )
      );
      s.value = preset.id;
      s.addEventListener('change', () => b.scale.setActive(d, s.value));
      parts.push(
        el(
          'label',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Scale in use'),
          s
        )
      );
    }
    parts.push(
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label', id: 'ms-scale-label' }, 'Page scale'),
        el(
          'div',
          {
            class: 'ms-ratio',
            role: 'group',
            'aria-labelledby': 'ms-scale-label',
          },
          this.numberInput(preset.page.value, 'Length on the page', (n) =>
            update({ page: { ...preset.page, value: n } })
          ),
          this.unitSelect(preset.page.unit, 'Unit on the page', (u) =>
            update({ page: { ...preset.page, unit: u } })
          ),
          el('span', { class: 'ms-eq', 'aria-hidden': 'true' }, '='),
          this.numberInput(preset.world.value, 'Real length', (n) =>
            update({ world: { ...preset.world, value: n } })
          ),
          this.unitSelect(preset.world.unit, 'Real unit', (u) =>
            update({
              world: { ...preset.world, unit: u },
              // (feet and inches only for feet)
              ...(u !== 'ft' && isFeetAndInches(preset)
                ? { showSecondary: false, secondary: undefined }
                : {}),
            })
          )
        ),
        el(
          'span',
          { class: 'tp-hint' },
          `${scaleText(preset)}${ratio ? ` (${ratio})` : ''}. Used where no scale area applies.`
        )
      )
    );
    // Precision
    const prec = el('select', {
      class: 'pref-select tp-control',
      id: 'ms-precision',
    });
    const options = PRECISIONS.includes(preset.precision)
      ? PRECISIONS
      : [...PRECISIONS, preset.precision];
    for (const p of options)
      prec.append(el('option', { value: String(p) }, precisionName(p)));
    prec.value = String(preset.precision);
    prec.addEventListener('change', () =>
      update({
        precision: Number(prec.value),
        ...(preset.secondary
          ? { secondary: { ...preset.secondary, precision: undefined } }
          : {}),
      })
    );
    parts.push(
      el(
        'label',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Precision'),
        prec
      )
    );
    // Feet and inches
    const ftIn = el('input', { type: 'checkbox' });
    ftIn.checked = isFeetAndInches(preset);
    ftIn.disabled = preset.world.unit !== 'ft';
    ftIn.addEventListener('change', () => {
      if (ftIn.checked) {
        // (inches to a 16th unless a fraction was picked)
        this.decimalsBeforeFtIn =
          preset.precision < 0 ? null : preset.precision;
        update({
          showSecondary: true,
          secondary: { unit: 'in' },
          precision: preset.precision < 0 ? preset.precision : -16,
        });
      } else {
        // (feet alone in decimals again, as before, unless fractions
        // were picked before)
        const back = this.decimalsBeforeFtIn;
        this.decimalsBeforeFtIn = null;
        update({
          showSecondary: false,
          secondary: undefined,
          ...(back !== null && preset.precision < 0 ? { precision: back } : {}),
        });
      }
    });
    parts.push(
      el(
        'label',
        { class: 'tp-field tp-check' },
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, 'Feet and inches'),
          el(
            'span',
            { class: 'tp-hint' },
            preset.world.unit === 'ft'
              ? 'As 12 ft 6 1/2 in, inches to the precision.'
              : 'With a real unit of feet.'
          )
        ),
        ftIn
      )
    );
    const calibrate = el(
      'button',
      {
        type: 'button',
        class: `pill-btn ms-calibrate${calibrating ? ' is-on' : ''}`,
        'aria-pressed': String(calibrating),
      },
      icon('crosshair', 15),
      calibrating ? 'Calibrating…' : 'Calibrate'
    );
    calibrate.addEventListener('click', () =>
      this.host.viewer.command(this.host.tabId, 'measurement:calibrate')
    );
    const more = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'More options…'
    );
    more.addEventListener('click', () =>
      this.host.viewer.command(this.host.tabId, 'measurement:set-scale')
    );
    parts.push(
      el(
        'div',
        { class: 'tp-field' },
        el('div', { class: 'tp-btn-row' }, calibrate, more),
        el(
          'span',
          { class: 'tp-hint' },
          calibrating
            ? 'Click both ends of a length you know on the page, then type how long it is.'
            : 'Calibrate: click both ends of a length you know, then type it. More options: named scales, a different scale up and down.'
        )
      )
    );
    this.scaleBox.replaceChildren(...parts);
    this.drawAreas(d);
    this.drawMaps(d);
  }

  /** The scale areas on the page shown */
  private drawAreas(d: string) {
    const b = measureBridge();
    if (!b) return;
    const page = Math.max(0, this.host.currentPage() - 1);
    const areas = b.areas.get(d, page);
    const rows = areas.map((a) => {
      const geo = (a.preset as { geo?: boolean } | null)?.geo;
      const what =
        a.kind === 'scale' && a.preset
          ? `${geo ? 'Map: ' : ''}${scaleText(a.preset)}`
          : a.kind === 'unscaled'
            ? 'Uses the page scale'
            : 'Not used for measuring';
      const item = el(
        'li',
        { class: 'ms-area' },
        el(
          'span',
          { class: 'ms-area-text' },
          el('span', { class: 'ms-area-name' }, a.name || 'Scale area'),
          el('span', { class: 'tp-hint' }, what)
        )
      );
      if (!geo && a.kind !== 'other') {
        const edit = el(
          'button',
          {
            type: 'button',
            class: 'pill-btn ms-small',
            'aria-label': `Edit ${a.name || 'scale area'}`,
          },
          'Edit…'
        );
        edit.addEventListener('click', () =>
          b.areas.dialog(d, { kind: 'edit', area: a })
        );
        item.append(edit);
      }
      return item;
    });
    const draw = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      icon('scaleArea', 15),
      'Draw a scale area'
    );
    draw.addEventListener('click', () =>
      this.host.viewer.command(this.host.tabId, 'measurement:scale-area')
    );
    this.areasBox.replaceChildren(
      el(
        'p',
        { class: 'tp-hint' },
        areas.length
          ? `Page ${page + 1} has ${areas.length === 1 ? 'a part' : 'parts'} with ${areas.length === 1 ? 'its' : 'their'} own scale. Measurements starting inside use it.`
          : `Page ${page + 1} has no scale areas: part of a page drawn at another scale (a detail, a map).`
      ),
      ...(rows.length ? [el('ul', { class: 'ms-area-list' }, ...rows)] : []),
      el('div', { class: 'tp-btn-row' }, draw)
    );
  }

  private drawMaps(d: string) {
    const page = Math.max(0, this.host.currentPage() - 1);
    const maps = pageMaps(d, page);
    this.mapsBox.hidden = !maps.length;
    if (!maps.length) return;
    const dms = el('input', { type: 'checkbox' });
    dms.checked = dmsPref();
    dms.addEventListener('change', () => setDmsPref(dms.checked));
    const system = maps.find((m) => m.vp.system)?.vp.system;
    this.mapsBox.replaceChildren(
      el('h3', { class: 'tp-group-title' }, 'Map'),
      el(
        'p',
        { class: 'tp-hint' },
        `This page is a map${system ? ` (${system})` : ''}. The info card shows where the pointer is, and distances along the earth.`
      ),
      el(
        'label',
        { class: 'tp-field tp-check' },
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, 'Degrees, minutes and seconds'),
          el('span', { class: 'tp-hint' }, 'Else decimal degrees.')
        ),
        dms
      )
    );
  }

  /* Snapping --------------------------------------------------------- */

  private aidsBox = el('div', { class: 'ms-aids' });

  private drawAids() {
    const s = readAids();
    const items = AID_LABELS.map((a) => {
      const input = el('input', { type: 'checkbox' });
      input.checked = s[a.key];
      input.disabled = !!a.sub && !s.enabled;
      input.addEventListener('change', () => {
        writeAids({ ...readAids(), [a.key]: input.checked }, this.docId());
      });
      return el(
        'label',
        { class: `tp-field tp-check${a.sub ? ' ms-sub' : ''}` },
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, a.label),
          a.hint && el('span', { class: 'tp-hint' }, a.hint)
        ),
        input
      );
    });
    const lock = el('input', { type: 'checkbox' });
    lock.checked = lockAnglesPref();
    lock.addEventListener('change', () => setLockAnglesPref(lock.checked));
    items.push(
      el(
        'label',
        { class: 'tp-field tp-check' },
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, 'Lock angles'),
          el(
            'span',
            { class: 'tp-hint' },
            'Lines keep to 0°, 45° and 90°. Or hold Shift as you draw.'
          )
        ),
        lock
      )
    );
    this.aidsBox.replaceChildren(...items);
  }

  private render(): HTMLElement {
    const button = (
      id: string,
      label: string,
      name: IconName,
      onClick: () => void
    ) => {
      const btn = el(
        'button',
        { type: 'button', class: 'tp-tool-btn', 'aria-pressed': 'false' },
        icon(name, 16),
        el('span', {}, label)
      );
      btn.dataset.tool = id;
      btn.addEventListener('click', onClick);
      return btn;
    };
    const exportBtn = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      icon('download', 15),
      'Export to CSV…'
    );
    exportBtn.addEventListener('click', () => {
      if (!exportMeasurements(this.host))
        this.host.toast('There are no measurements in this document yet.');
    });
    const body = el(
      'div',
      { class: 'tp-body ms-body' },
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Tools'),
        el(
          'div',
          { class: 'tp-tool-grid' },
          button('select', 'Select', 'select', () => this.toSelect()),
          button('hand', 'Hand', 'hand', () => {
            this.toSelect();
            this.host.viewer.setMode(this.host.tabId, 'hand');
            this.syncTools();
          }),
          ...KINDS.map((k) =>
            button(k.id, KIND_NAMES[k.id], k.icon, () => this.use(k.id))
          )
        ),
        el(
          'span',
          { class: 'tp-hint' },
          "Distance: drag from end to end. Perimeter and area: click each corner, double-click the last. Hold Shift for 45° steps. Drag a measurement's ends to change it."
        )
      ),
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'Scale'),
        this.scaleBox
      ),
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'Scale areas'),
        this.areasBox
      ),
      this.mapsBox,
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'Snapping'),
        this.aidsBox
      ),
      el(
        'div',
        { class: 'tp-group' },
        el('h3', { class: 'tp-group-title' }, 'Measurements'),
        this.countLine,
        el('div', { class: 'tp-btn-row' }, exportBtn)
      )
    );
    return el('div', { class: 'tp ms-panel' }, body);
  }

  dispose() {
    for (const off of this.offs) off();
    setQuickMode(this.host.tabId, null);
    const v = this.host.viewer;
    v.setTool(this.host.tabId, null);
    if (v.mode(this.host.tabId) !== 'select')
      v.setMode(this.host.tabId, 'select');
  }
}

const instances = new Map<string, MeasurePanel>();

// Before the app's own keys (this module loads before app.ts runs)
window.addEventListener(
  'keydown',
  (e) => {
    for (const inst of instances.values()) if (inst.isFront()) inst.onKey(e);
  },
  true
);

/** The Measure panel open on a tab, to start a tool from elsewhere (the
 *  floating toolbar's menu, the command palette) */
export function measurePanelOn(
  tabId: string
): { use(k: MeasureKind): void } | null {
  return instances.get(tabId) ?? null;
}

const tool: CustomTool = {
  id: 'measure',
  mount(host: CustomToolHost): MountedTool {
    instances.get(host.tabId)?.dispose();
    const inst = new MeasurePanel(host);
    instances.set(host.tabId, inst);
    return {
      el: inst.el,
      dispose: () => {
        inst.dispose();
        if (instances.get(host.tabId) === inst) instances.delete(host.tabId);
      },
    };
  },
};

export default tool;
