/**
 * Words and numbers for the measuring tools: units, precisions, scales as
 * they're written ("1 in = 10 ft"), measurement rows for the CSV export.
 * No viewer here (unit-tested).
 */
import type { MeasureKind, Precision, ScalePreset, Unit } from './bridge';

export const UNITS: readonly Unit[] = [
  'in',
  'ft',
  'yd',
  'mi',
  'mm',
  'cm',
  'm',
  'km',
  'pt',
];

/** A unit in a list ("ft (feet)") */
export const UNIT_NAMES: Record<Unit, string> = {
  in: 'in (inches)',
  ft: 'ft (feet)',
  yd: 'yd (yards)',
  mi: 'mi (miles)',
  mm: 'mm (millimetres)',
  cm: 'cm (centimetres)',
  m: 'm (metres)',
  km: 'km (kilometres)',
  pt: 'pt (points)',
};

/** Inches in one of each unit */
export const TO_IN: Record<Unit, number> = {
  in: 1,
  pt: 1 / 72,
  mm: 1 / 25.4,
  cm: 1 / 2.54,
  ft: 12,
  yd: 36,
  m: 1 / 0.0254,
  km: 1 / 0.0000254,
  mi: 63360,
};

/** A length in another unit (a scale's side when its unit changes: 0.5 m
 *  is 1.64 ft), to the precision's decimal places, and to 4 figures at
 *  least (0.5 mm is 0.01969 in, not 0.02) */
export function convertLength(
  value: number,
  from: Unit,
  to: Unit,
  precision: Precision = 0.000001
): number {
  if (from === to || !Number.isFinite(value)) return value;
  const v = (value * TO_IN[from]) / TO_IN[to];
  if (!v) return 0;
  const places =
    precision < 0 ? 2 : precision >= 1 ? 0 : Math.round(-Math.log10(precision));
  const whole = Math.floor(Math.log10(Math.abs(v))) + 1;
  return Number(v.toFixed(Math.min(15, Math.max(0, places, 4 - whole))));
}

/** The precisions offered, as the viewer's own scale dialog has them */
export const PRECISIONS: readonly Precision[] = [
  1, 0.1, 0.01, 0.001, 0.0001, -2, -4, -8, -16, -32, -64,
];

/** "0.01", "1/16" */
export function precisionLabel(p: Precision): string {
  if (p < 0) return `1/${-p}`;
  if (p >= 1) return '1';
  return String(Number(p.toPrecision(6)));
}

/** A precision's name in a list */
export function precisionName(p: Precision): string {
  if (p < 0) return `Fractions to 1/${-p}`;
  if (p >= 1) return 'Whole numbers';
  const places = Math.round(-Math.log10(p));
  return `${places} decimal place${places === 1 ? '' : 's'} (${precisionLabel(p)})`;
}

/** A number as a scale has it: no trailing zeros, up to 6 places */
export function plainNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(Number(n.toFixed(6)));
}

/** Reads a number as typed: "0.25", "1/4", "1 1/2", "3,5" (decimal comma);
 *  NaN if it isn't one */
export function readNumber(text: string): number {
  const t = text.trim().replace(/,/g, '.');
  if (!t) return NaN;
  const mixed = /^(\d+(?:\.\d+)?)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (mixed) {
    const d = Number(mixed[3]);
    return d ? Number(mixed[1]) + Number(mixed[2]) / d : NaN;
  }
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (frac) {
    const d = Number(frac[2]);
    return d ? Number(frac[1]) / d : NaN;
  }
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
}

/** A scale's number as people write it: whole numbers as they are, others
 *  to 4 figures (or the whole part): "1 in = 4.000003 ft" from a file's
 *  single-precision factors reads 4 ft, a calibrated 2.83465 in 2.835 in */
export function scaleNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  const whole = Math.floor(Math.log10(Math.abs(n))) + 1;
  return String(Number(n.toPrecision(Math.min(21, Math.max(4, whole)))));
}

/** "1 in = 10 ft" (and the vertical scale, if it has one). A side in points
 *  (a calibrated scale, or one from a file) reads per inch: never
 *  "283.464569 pt = 4 in" */
export function scaleText(p: ScalePreset): string {
  const pair = (
    page: { value: number; unit: Unit },
    world: { value: number; unit: Unit }
  ) => {
    if (page.unit === 'pt' && page.value > 0) {
      world = { value: (world.value * 72) / page.value, unit: world.unit };
      page = { value: 1, unit: 'in' };
    }
    return `${scaleNumber(page.value)} ${page.unit} = ${scaleNumber(world.value)} ${world.unit}`;
  };
  const across = pair(p.page, p.world);
  if (!p.vertical) return across;
  return `${across} across, ${pair(p.vertical.page, p.vertical.world)} up and down`;
}

/** The scale as a ratio, when both sides can be compared ("1:120") */
export function ratioText(p: ScalePreset): string | null {
  const page = p.page.value * TO_IN[p.page.unit];
  const world = p.world.value * TO_IN[p.world.unit];
  if (!(page > 0 && world > 0)) return null;
  const r = world / page;
  if (Math.abs(r - 1) < 1e-9) return '1:1';
  return r >= 1
    ? `1:${plainNumber(Number(r.toPrecision(6)))}`
    : `${plainNumber(Number((1 / r).toPrecision(6)))}:1`;
}

/** Feet and inches: the preset shows feet with inches after them */
export function isFeetAndInches(p: ScalePreset): boolean {
  return (
    p.world.unit === 'ft' && !!p.showSecondary && p.secondary?.unit === 'in'
  );
}

/** A measurement kind's name */
export const KIND_NAMES: Record<MeasureKind, string> = {
  distance: 'Distance',
  perimeter: 'Perimeter',
  area: 'Area',
};

/** One measurement in the document, as the CSV export lists it */
export interface MeasurementRow {
  /** 1-based */
  page: number;
  kind: MeasureKind;
  /** As shown on the page ("20 ft 6 1/2 in") */
  value: string;
  /** The value as a number in `unit` */
  number: number;
  /** "ft", "ft²" */
  unit: string;
  /** "1 in = 10 ft" */
  scale: string;
  /** The scale area it's in (the file's or one drawn), '' for the page */
  scaleArea: string;
  /** Along the earth's surface, on a map ("1.24 km"), else '' */
  geodesic: string;
  /** The text on the measurement (its caption or comment) */
  label: string;
  author: string;
  /** ISO date and time it was last changed (or made) */
  date: string;
  /** Replies to it, oldest first */
  replies: string[];
}

export const CSV_COLUMNS = [
  'Page',
  'Type',
  'Value',
  'Number',
  'Unit',
  'Scale',
  'Scale area',
  'Geodesic',
  'Label',
  'Author',
  'Date',
  'Replies',
];

/** One CSV field: quoted when it holds a comma, quote or line break;
 *  a leading =, +, - or @ is kept as text (no formula in a spreadsheet) */
export function csvField(v: string | number): string {
  let s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : v;
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The measurements as a CSV file's text (UTF-8 with a byte order mark,
 *  so a spreadsheet reads ft² and ° right), a row each, CRLF lines */
export function measurementsCsv(rows: readonly MeasurementRow[]): string {
  const lines = [CSV_COLUMNS.map(csvField).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.page,
        KIND_NAMES[r.kind],
        r.value,
        Number(r.number.toPrecision(12)),
        r.unit,
        r.scale,
        r.scaleArea,
        r.geodesic,
        r.label,
        r.author,
        r.date,
        r.replies.join(' | '),
      ]
        .map(csvField)
        .join(',')
    );
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** The CSV file's name for a document ("Plan.pdf" -> "Plan measurements.csv") */
export function csvName(docName: string): string {
  const base = docName.replace(/\.pdf$/i, '').trim() || 'Document';
  return `${base} measurements.csv`;
}

/** A PDF date ("D:20261211181224+05'30'") or ISO string as ISO, '' if
 *  it isn't one */
export function isoDate(d: unknown): string {
  if (d instanceof Date) return Number.isNaN(+d) ? '' : d.toISOString();
  if (typeof d !== 'string' || !d) return '';
  const m =
    /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/.exec(
      d
    );
  if (!m) {
    const t = new Date(d);
    return Number.isNaN(+t) ? '' : t.toISOString();
  }
  const [, y, mo = '01', da = '01', h = '00', mi = '00', s = '00', z, zh, zm] =
    m;
  const zone =
    !z || z === 'Z' || z === 'z' ? 'Z' : `${z}${zh ?? '00'}:${zm ?? '00'}`;
  const t = new Date(`${y}-${mo}-${da}T${h}:${mi}:${s}${zone}`);
  return Number.isNaN(+t) ? '' : t.toISOString();
}
