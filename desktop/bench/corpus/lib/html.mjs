/**
 * HTML building blocks for the printed documents: a base stylesheet, page
 * headers/footers, and SVG charts drawn from data.
 */
import { esc } from './text.mjs';

export const BASE_CSS = `
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 10.5pt; color: #1d2330; line-height: 1.45; margin: 0; }
  h1 { font-size: 22pt; margin: 0 0 8pt; color: #13213c; }
  h2 { font-size: 15pt; margin: 16pt 0 6pt; color: #1d3461; }
  h3 { font-size: 12pt; margin: 12pt 0 4pt; color: #24427a; }
  p { margin: 0 0 7pt; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 0.6pt solid #b8c0d0; padding: 3pt 5pt; text-align: left; vertical-align: top; }
  th { background: #e8edf6; }
  tr:nth-child(even) td { background: #f7f9fc; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .page { page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  .break { page-break-before: always; }
  .muted { color: #667085; }
  .small { font-size: 8.5pt; }
  figure { margin: 8pt 0; }
  figcaption { font-size: 8.5pt; color: #555; }
  a { color: #1a56db; }
`;

export const doc = (body, { css = '', title = 'Document', lang = 'en' } = {}) =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;

/** Chromium header/footer templates (they need their own font size) */
export const footerPageNum = (left = '') =>
  `<div style="font-size:8px;width:100%;padding:0 0.6in;display:flex;justify-content:space-between;color:#666;font-family:Segoe UI,Arial"><span>${esc(left)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
export const headerText = (left, right = '') =>
  `<div style="font-size:8px;width:100%;padding:0 0.6in;display:flex;justify-content:space-between;color:#666;font-family:Segoe UI,Arial;border-bottom:0.5px solid #ccc"><span>${esc(left)}</span><span>${esc(right)}</span></div>`;

const PALETTE = [
  '#2f6fdf',
  '#e8743b',
  '#19a979',
  '#945ecf',
  '#ed4a7b',
  '#13a4b4',
  '#6c8893',
  '#d9b300',
];

/** Vertical bar chart */
export function barChart({
  labels,
  series,
  names,
  width = 520,
  height = 240,
  title,
}) {
  const max = Math.max(...series.flat()) * 1.15;
  const pad = { l: 46, r: 12, t: title ? 26 : 10, b: 34 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const group = iw / labels.length;
  const bw = (group * 0.75) / series.length;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial" font-size="10">`;
  if (title)
    s += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="bold">${esc(title)}</text>`;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ih - (ih * i) / 4;
    s += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${y}" y2="${y}" stroke="#dde" />`;
    s += `<text x="${pad.l - 4}" y="${y + 3}" text-anchor="end" fill="#555">${Math.round((max * i) / 4).toLocaleString('en-US')}</text>`;
  }
  labels.forEach((lab, i) => {
    series.forEach((ser, k) => {
      const v = ser[i];
      const h = (v / max) * ih;
      const x = pad.l + i * group + group * 0.125 + k * bw;
      s += `<rect x="${x.toFixed(1)}" y="${(pad.t + ih - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${PALETTE[k % PALETTE.length]}"><title>${esc(lab)}: ${v}</title></rect>`;
    });
    s += `<text x="${pad.l + i * group + group / 2}" y="${height - pad.b + 14}" text-anchor="middle" fill="#333">${esc(lab)}</text>`;
  });
  if (names)
    names.forEach((n, k) => {
      const x = pad.l + k * 110;
      s += `<rect x="${x}" y="${height - 12}" width="9" height="9" fill="${PALETTE[k]}"/><text x="${x + 13}" y="${height - 4}">${esc(n)}</text>`;
    });
  return s + '</svg>';
}

/** Line chart with a gradient area under the first series */
export function lineChart({
  labels,
  series,
  names,
  width = 520,
  height = 240,
  title,
}) {
  const max = Math.max(...series.flat()) * 1.1;
  const pad = { l: 46, r: 12, t: title ? 26 : 10, b: 34 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (i) => pad.l + (iw * i) / (labels.length - 1);
  const y = (v) => pad.t + ih - (v / max) * ih;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial" font-size="10"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PALETTE[0]}" stop-opacity="0.45"/><stop offset="1" stop-color="${PALETTE[0]}" stop-opacity="0.02"/></linearGradient></defs>`;
  if (title)
    s += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="bold">${esc(title)}</text>`;
  for (let i = 0; i <= 4; i++) {
    const yy = pad.t + ih - (ih * i) / 4;
    s += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${yy}" y2="${yy}" stroke="#dde" stroke-dasharray="3 2"/>`;
    s += `<text x="${pad.l - 4}" y="${yy + 3}" text-anchor="end" fill="#555">${Math.round((max * i) / 4)}</text>`;
  }
  series.forEach((ser, k) => {
    const pts = ser
      .map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join(' ');
    if (k === 0)
      s += `<polygon points="${x(0)},${pad.t + ih} ${pts} ${x(ser.length - 1)},${pad.t + ih}" fill="url(#lg)"/>`;
    s += `<polyline points="${pts}" fill="none" stroke="${PALETTE[k]}" stroke-width="2"/>`;
    ser.forEach(
      (v, i) =>
        (s += `<circle cx="${x(i)}" cy="${y(v)}" r="2.5" fill="${PALETTE[k]}"/>`)
    );
  });
  labels.forEach(
    (lab, i) =>
      (s += `<text x="${x(i)}" y="${height - pad.b + 14}" text-anchor="middle" fill="#333">${esc(lab)}</text>`)
  );
  if (names)
    names.forEach((n, k) => {
      const xx = pad.l + k * 110;
      s += `<rect x="${xx}" y="${height - 12}" width="9" height="9" fill="${PALETTE[k]}"/><text x="${xx + 13}" y="${height - 4}">${esc(n)}</text>`;
    });
  return s + '</svg>';
}

/** Pie / donut chart */
export function pieChart({ labels, values, size = 220, donut = true, title }) {
  const total = values.reduce((a, b) => a + b, 0);
  const cx = size / 2;
  const cy = size / 2 + (title ? 10 : 0);
  const r = size * 0.38;
  let a0 = -Math.PI / 2;
  const w = size + 170;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${size + 20}" viewBox="0 0 ${w} ${size + 20}" font-family="Segoe UI, Arial" font-size="10">`;
  if (title)
    s += `<text x="${cx}" y="12" text-anchor="middle" font-size="12" font-weight="bold">${esc(title)}</text>`;
  values.forEach((v, i) => {
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a) =>
      `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    s += `<path d="M${cx},${cy} L${p(a0)} A${r},${r} 0 ${large} 1 ${p(a1)} Z" fill="${PALETTE[i % PALETTE.length]}" stroke="#fff" stroke-width="1.5"/>`;
    s += `<rect x="${size + 10}" y="${20 + i * 18}" width="10" height="10" fill="${PALETTE[i % PALETTE.length]}"/><text x="${size + 26}" y="${29 + i * 18}">${esc(labels[i])} — ${((v / total) * 100).toFixed(1)}%</text>`;
    a0 = a1;
  });
  if (donut)
    s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.55}" fill="#fff"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="13" font-weight="bold">${total.toLocaleString('en-US')}</text>`;
  return s + '</svg>';
}

/** A simple vector logo mark */
export const logoSvg = (name, hue = 215) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${60 + name.length * 11}" height="44" viewBox="0 0 ${60 + name.length * 11} 44"><defs><linearGradient id="lgo${hue}" x1="0" x2="1"><stop offset="0" stop-color="hsl(${hue},70%,45%)"/><stop offset="1" stop-color="hsl(${hue + 50},70%,55%)"/></linearGradient></defs><circle cx="22" cy="22" r="19" fill="url(#lgo${hue})"/><path d="M12 30 L22 11 L32 30 Z" fill="#fff" opacity="0.9"/><text x="50" y="29" font-family="Segoe UI, Arial" font-size="17" font-weight="700" fill="hsl(${hue},45%,25%)">${esc(name)}</text></svg>`;
