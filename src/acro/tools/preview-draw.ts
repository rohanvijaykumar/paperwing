/**
 * Shared pieces of the native tools' live previews (spec.ts ToolPreview,
 * preview.ts): BentoPDF's own placement maths, ported line for line so a
 * preview lands where the engine will draw, and the small DOM helpers that
 * draw text on a page's layer.
 *
 * The maths is copied rather than imported: BentoPDF's modules that hold it
 * (js/utils/pdf-operations.ts, js/utils/helpers.ts, the tools' pages) pull in
 * i18next, qpdf and pdf.js, which the shell mustn't load for a preview.
 * src/tests/preview-draw.test.ts checks each port against BentoPDF's own
 * function where it's exported.
 *
 * Coordinates: BentoPDF works in PDF points from the page's bottom left; a
 * layer is in points × page.scale from its top left, so y_px = (H − y) × s.
 */
import { StandardFontEmbedder, StandardFonts } from 'pdf-lib';
import type { OverlayPage } from './page-overlay';
import type { Values } from './spec';
import PREVIEW_CSS from './preview.css?raw';

export { PREVIEW_CSS };

/* ------------------------------------------------------------------ */
/* Values, as BentoPDF's pages read them from their inputs             */
/* ------------------------------------------------------------------ */

/** parseInt(input.value) || fallback, as the tools' pages read numbers */
export function intOr(v: unknown, fallback: number): number {
  return parseInt(String(v ?? ''), 10) || fallback;
}

/** parseFloat, keeping 0 (readNumberInput in add-watermark-page.ts:288) */
export function floatOr(v: unknown, fallback: number): number {
  const n = parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

/** helpers.ts:54 hexToRgb: channels 0-1, black when it isn't #rrggbb */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex ?? '');
  return result
    ? {
        r: parseInt(result[1], 16) / 255,
        g: parseInt(result[2], 16) / 255,
        b: parseInt(result[3], 16) / 255,
      }
    : { r: 0, g: 0, b: 0 };
}

/** The colour the engine will draw with, for CSS */
export function cssColor(hex: unknown): string {
  const { r, g, b } = hexToRgb(String(hex ?? ''));
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

/* ------------------------------------------------------------------ */
/* Page ranges: BentoPDF has two parsers, and each tool uses its own   */
/* ------------------------------------------------------------------ */

/** pdf-operations.ts:146 parsePageRange (add-watermark): open ends and
 *  out-of-range numbers are clamped; 0-based, sorted */
export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const indices: Set<number> = new Set();
  const parts = rangeStr.split(',').map((s) => s.trim());
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Math.max(1, parseInt(startStr, 10) || 1);
      const end = Math.min(totalPages, parseInt(endStr, 10) || totalPages);
      for (let i = start; i <= end; i++) indices.add(i - 1);
    } else {
      const page = parseInt(part, 10);
      if (page >= 1 && page <= totalPages) indices.add(page - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

/** helpers.ts:96 parsePageRanges (header-footer, posterize): blank is
 *  every page; a bad part is skipped; 0-based, sorted */
export function parsePageRanges(
  rangeString: string,
  totalPages: number
): number[] {
  if (!rangeString || rangeString.trim() === '')
    return Array.from({ length: totalPages }, (_, i) => i);
  const indices = new Set<number>();
  for (const part of rangeString.split(',')) {
    const trimmedPart = part.trim();
    if (!trimmedPart) continue;
    if (trimmedPart.includes('-')) {
      const [start, end] = trimmedPart.split('-').map(Number);
      if (
        isNaN(start) ||
        isNaN(end) ||
        start < 1 ||
        end > totalPages ||
        start > end
      )
        continue;
      for (let i = start; i <= end; i++) indices.add(i - 1);
    } else {
      const pageNum = Number(trimmedPart);
      if (isNaN(pageNum) || pageNum < 1 || pageNum > totalPages) continue;
      indices.add(pageNum - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

/* ------------------------------------------------------------------ */
/* The standard fonts' widths (pdf-lib's own tables)                   */
/* ------------------------------------------------------------------ */

export type StandardFontName = 'Helvetica' | 'TimesRoman' | 'Courier';

const PDF_FONT: Record<StandardFontName, StandardFonts> = {
  Helvetica: StandardFonts.Helvetica,
  TimesRoman: StandardFonts.TimesRoman,
  Courier: StandardFonts.Courier,
};

/** The closest screen fonts (same letter widths: Arial and Liberation Sans
 *  for Helvetica, and so on) */
export const SCREEN_FONT: Record<StandardFontName, string> = {
  Helvetica: "Helvetica, Arial, 'Liberation Sans', sans-serif",
  TimesRoman: "'Times New Roman', Times, 'Liberation Serif', serif",
  Courier: "'Courier New', Courier, 'Liberation Mono', monospace",
};

const embedders = new Map<StandardFontName, StandardFontEmbedder>();
function embedder(font: StandardFontName): StandardFontEmbedder {
  let e = embedders.get(font);
  if (!e) {
    e = StandardFontEmbedder.for(PDF_FONT[font] as never);
    embedders.set(font, e);
  }
  return e;
}

/** font.widthOfTextAtSize, as BentoPDF measures to place text (pdf-lib
 *  counts kerning here); null when the font can't draw the text (pdf-lib
 *  throws, and so does the tool) */
export function textWidth(
  text: string,
  size: number,
  font: StandardFontName = 'Helvetica'
): number | null {
  try {
    return embedder(font).widthOfTextAtSize(text, size);
  } catch {
    return null;
  }
}

/** How wide the text is as drawn: pdf-lib's drawText shows the glyphs
 *  without kerning, so the drawn run is the sum of the glyphs' widths */
export function drawnWidth(
  text: string,
  size: number,
  font: StandardFontName = 'Helvetica'
): number | null {
  try {
    let w = 0;
    for (const ch of Array.from(text))
      w += embedder(font).widthOfTextAtSize(ch, size);
    return w;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Page numbers and Bates numbers                                      */
/* ------------------------------------------------------------------ */

export type CornerPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'top-left'
  | 'top-right';

/**
 * Where page numbers (pdf-operations.ts:438 addPageNumbers) and Bates
 * numbers (bates-numbering-page.ts calculatePosition) put their text: the
 * same code in both. A 4% margin clamped to 8-40 pt, pushed in for wide or
 * tall text, inside the CropBox. Returns the text's baseline start, in
 * points from the CropBox's bottom left (the engine adds the CropBox's
 * offset; a layer starts at the CropBox, so it's left out here).
 */
export function cornerTextPosition(
  pageWidth: number,
  pageHeight: number,
  textWidth: number,
  fontSize: number,
  position: string
): { x: number; y: number } {
  const minMargin = 8;
  const maxMargin = 40;
  const marginPct = 0.04;
  const hMargin = Math.max(
    minMargin,
    Math.min(maxMargin, pageWidth * marginPct)
  );
  const vMargin = Math.max(
    minMargin,
    Math.min(maxMargin, pageHeight * marginPct)
  );
  const safeH = Math.max(hMargin, textWidth / 2 + 3);
  const safeV = Math.max(vMargin, fontSize + 3);
  let x = 0;
  let y = 0;
  switch (position) {
    case 'bottom-center':
      x = Math.max(
        safeH,
        Math.min(pageWidth - safeH - textWidth, (pageWidth - textWidth) / 2)
      );
      y = safeV;
      break;
    case 'bottom-left':
      x = safeH;
      y = safeV;
      break;
    case 'bottom-right':
      x = Math.max(safeH, pageWidth - safeH - textWidth);
      y = safeV;
      break;
    case 'top-center':
      x = Math.max(
        safeH,
        Math.min(pageWidth - safeH - textWidth, (pageWidth - textWidth) / 2)
      );
      y = pageHeight - safeV - fontSize;
      break;
    case 'top-left':
      x = safeH;
      y = pageHeight - safeV - fontSize;
      break;
    case 'top-right':
      x = Math.max(safeH, pageWidth - safeH - textWidth);
      y = pageHeight - safeV - fontSize;
      break;
  }
  x = Math.max(3, Math.min(pageWidth - textWidth - 3, x));
  y = Math.max(3, Math.min(pageHeight - fontSize - 3, y));
  return { x, y };
}

/** addPageNumbers' text for page `index` (0-based) */
export function pageNumberText(
  index: number,
  total: number,
  format: string
): string {
  // (page-numbers-page.ts: anything but page_x_of_y is 'simple')
  return format === 'page_x_of_y' ? `${index + 1} / ${total}` : `${index + 1}`;
}

/** bates-numbering-page.ts STYLE_PRESETS */
export const BATES_PRESETS: Record<
  string,
  { template: string; padding: number }
> = (() => {
  const out: Record<string, { template: string; padding: number }> = {};
  const templates: Record<string, string> = {
    full: 'Exhibit [FILE] Case XYZ [BATES] Page [PAGE]',
    'no-page': 'Exhibit [FILE] Case XYZ [BATES]',
    case: 'Case XYZ [BATES]',
    bates: '[BATES]',
  };
  for (const [k, template] of Object.entries(templates))
    for (const padding of [6, 5, 4, 3, 0])
      out[`${k}-${padding}`] = { template, padding };
  return out;
})();

/** bates-numbering-page.ts formatBatesText */
export function formatBatesText(
  template: string,
  batesNum: number,
  pageNum: number,
  fileNum: number,
  fileName: string,
  padding: number
): string {
  const batesStr =
    padding > 0 ? String(batesNum).padStart(padding, '0') : String(batesNum);
  return template
    .replace(/\[BATES\]/g, batesStr)
    .replace(/\[PAGE\]/g, String(pageNum))
    .replace(/\[FILE\]/g, String(fileNum))
    .replace(/\[FILENAME\]/g, fileName);
}

/** The Bates number the open document's page `index` gets: it's the first
 *  file, so its pages are numbered from Start at, and its file number is
 *  "File counter starts at" (applyBatesNumbers) */
export function batesTextFor(
  v: Values,
  index: number,
  fileName: string
): string {
  const preset = BATES_PRESETS[String(v.style ?? '')];
  // (getActivePadding: a preset's padding, or the Padding field for Custom;
  // a preset fills the page's template itself)
  const template = preset ? preset.template : String(v.template ?? '');
  const padding = preset ? preset.padding : intOr(v.padding, 0);
  // (parseInt(...) || 1: Start at 0 counts as 1, as in BentoPDF)
  const batesStart = intOr(v.start, 1);
  const fileStart = intOr(v.fileStart, 1);
  return formatBatesText(
    template,
    batesStart + index,
    index + 1,
    fileStart,
    fileName,
    padding
  );
}

/* ------------------------------------------------------------------ */
/* Header & footer                                                     */
/* ------------------------------------------------------------------ */

export interface PlacedText {
  text: string;
  /** Baseline start, PDF points from the page's bottom left */
  x: number;
  y: number;
  size: number;
  color: string;
  font: StandardFontName;
}

/** header-footer-page.ts addHeaderFooter: the six texts, 40 pt from the
 *  edges ({page} and {total} filled in), Helvetica */
export function headerFooterTexts(
  v: Values,
  index: number,
  total: number,
  width: number,
  height: number
): PlacedText[] {
  const margin = 40;
  const size = intOr(v.size, 10);
  const color = cssColor(v.color || '#000000');
  const fill = (key: string) =>
    String(v[key] ?? '')
      .replace(/{page}/g, String(index + 1))
      .replace(/{total}/g, String(total));
  const out: PlacedText[] = [];
  const add = (key: string, y: number, align: 'l' | 'c' | 'r') => {
    const text = fill(key);
    if (!text) return;
    const w = textWidth(text, size) ?? 0;
    const x =
      align === 'l'
        ? margin
        : align === 'c'
          ? width / 2 - w / 2
          : width - margin - w;
    out.push({ text, x, y, size, color, font: 'Helvetica' });
  };
  add('headerLeft', height - margin, 'l');
  add('headerCenter', height - margin, 'c');
  add('headerRight', height - margin, 'r');
  add('footerLeft', margin, 'l');
  add('footerCenter', margin, 'c');
  add('footerRight', margin, 'r');
  return out;
}

/* ------------------------------------------------------------------ */
/* Watermark tiles                                                     */
/* ------------------------------------------------------------------ */

export interface TileLayoutOptions {
  pageWidth: number;
  pageHeight: number;
  itemWidth: number;
  itemHeight: number;
  angle: number;
  gapX: number;
  gapY: number;
}

const MAX_TILES = 1500;

/** pdf-operations.ts:202 computeTileCenters: tile centres in PDF points
 *  (bottom-left origin), on a grid turned by `angle` (PDF degrees) */
export function computeTileCenters(
  options: TileLayoutOptions
): { x: number; y: number }[] {
  const { pageWidth, pageHeight, itemWidth, itemHeight } = options;
  if (
    !(pageWidth > 0) ||
    !(pageHeight > 0) ||
    !(itemWidth > 0) ||
    !(itemHeight > 0) ||
    !Number.isFinite(options.angle)
  )
    return [];
  const rad = (options.angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -Math.sin(rad);
  const vy = Math.cos(rad);
  let stepX = Math.max(itemWidth * (1 + Math.max(0, options.gapX)), 1);
  let stepY = Math.max(itemHeight * (1 + Math.max(0, options.gapY)), 1);
  const density = (pageWidth * pageHeight) / (stepX * stepY);
  if (density > MAX_TILES) {
    const factor = Math.sqrt(density / MAX_TILES);
    stepX *= factor;
    stepY *= factor;
  }
  const centerX = pageWidth / 2;
  const centerY = pageHeight / 2;
  const reach = Math.hypot(pageWidth, pageHeight) / 2;
  const radius = Math.hypot(itemWidth, itemHeight) / 2;
  const halfExtentX =
    (Math.abs(ux) * itemWidth + Math.abs(vx) * itemHeight) / 2;
  const halfExtentY =
    (Math.abs(uy) * itemWidth + Math.abs(vy) * itemHeight) / 2;
  const iMax = Math.ceil((reach + radius) / stepX);
  const jMax = Math.ceil((reach + radius) / stepY);
  const centers: { x: number; y: number }[] = [];
  for (let j = -jMax; j <= jMax; j++) {
    for (let i = -iMax; i <= iMax; i++) {
      const x = centerX + i * stepX * ux + j * stepY * vx;
      const y = centerY + i * stepX * uy + j * stepY * vy;
      if (
        x + halfExtentX < 0 ||
        x - halfExtentX > pageWidth ||
        y + halfExtentY < 0 ||
        y - halfExtentY > pageHeight
      )
        continue;
      centers.push({ x, y });
      if (centers.length >= MAX_TILES * 2) return centers;
    }
  }
  return centers;
}

/** The nine places the watermark's Position buttons offer (the page's
 *  data-pos values, x and y from the top left) */
export const WATERMARK_PRESETS: [number, number][] = [0.15, 0.5, 0.85].flatMap(
  (y) => [0.15, 0.5, 0.85].map((x): [number, number] => [x, y])
);

/** The preset nearest a point (fractions of the page, from the top left) */
export function nearestPreset(x: number, y: number): [number, number] {
  let best = WATERMARK_PRESETS[4];
  let bestD = Infinity;
  for (const p of WATERMARK_PRESETS) {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** A position value ("0.5,0.15") as numbers */
export function parsePosition(v: unknown): [number, number] {
  const [x, y] = String(v ?? '0.5,0.5')
    .split(',')
    .map(Number);
  return [Number.isFinite(x) ? x : 0.5, Number.isFinite(y) ? y : 0.5];
}

/** A resize by dragging a corner (add-watermark-page.ts onPointerMove):
 *  the size times how much farther the pointer is from the centre, a whole
 *  number from 10 to 200 */
export function resizedValue(start: number, ratio: number): number {
  return Math.max(10, Math.min(200, Math.round(start * ratio)));
}

/** What the page's Scale slider (a range from 10, step 5) makes of a value
 *  written to it: the browser rounds it to the nearest step */
export function snapScale(v: number): number {
  return Math.max(10, Math.min(200, 10 + Math.round((v - 10) / 5) * 5));
}

/* ------------------------------------------------------------------ */
/* Posterize                                                            */
/* ------------------------------------------------------------------ */

/** posterize-page.ts posterize(): the cut lines and overlap bands on a
 *  page, in PDF points from the top left. The page is rendered at 2× and
 *  the overlap is taken in canvas pixels, so N "pt" of overlap is N/2 pt on
 *  the page on each side of a cut. */
export function posterizeGrid(
  width: number,
  height: number,
  v: Values
): {
  xs: number[];
  ys: number[];
  /** Each band shared by two tiles: [start, end] across a cut */
  bandsX: [number, number][];
  bandsY: [number, number][];
} {
  const rows = intOr(v.rows, 1);
  const cols = intOr(v.cols, 1);
  const overlap = floatOr(v.overlap, 0) || 0;
  let o = overlap;
  if (v.overlapUnits === 'in') o = overlap * 72;
  else if (v.overlapUnits === 'mm') o = overlap * (72 / 25.4);
  // (canvas pixels at the 2× render: half as many points)
  const half = o / 2;
  const xs: number[] = [];
  const ys: number[] = [];
  const bandsX: [number, number][] = [];
  const bandsY: [number, number][] = [];
  const clampX = (n: number) => Math.max(0, Math.min(width, n));
  const clampY = (n: number) => Math.max(0, Math.min(height, n));
  for (let c = 1; c < cols; c++) {
    const x = (c * width) / cols;
    xs.push(x);
    if (half > 0) bandsX.push([clampX(x - half), clampX(x + half)]);
  }
  for (let r = 1; r < rows; r++) {
    const y = (r * height) / rows;
    ys.push(y);
    if (half > 0) bandsY.push([clampY(y - half), clampY(y + half)]);
  }
  return { xs, ys, bandsX, bandsY };
}

/* ------------------------------------------------------------------ */
/* Drawing                                                              */
/* ------------------------------------------------------------------ */

const SVG = 'http://www.w3.org/2000/svg';

/** An SVG over the whole page, in PDF points (top-left origin) */
export function pageSvg(page: OverlayPage, cls: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', `pv-svg ${cls}`);
  svg.setAttribute('viewBox', `0 0 ${page.width} ${page.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  page.layer.append(svg);
  return svg;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  parent: Element,
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent.append(el);
  return el;
}

/** Text drawn where pdf-lib's drawText puts it: the baseline at (x, y) in
 *  PDF points, the glyphs stretched to the standard font's exact widths
 *  (the screen font only stands in for its shapes) */
export function drawTexts(page: OverlayPage, texts: PlacedText[]): void {
  if (!texts.length) return;
  const svg = pageSvg(page, 'pv-texts');
  for (const t of texts) {
    const el = svgEl(svg, 'text', {
      x: t.x,
      y: page.height - t.y,
      'font-size': t.size,
      fill: t.color,
    });
    el.style.fontFamily = SCREEN_FONT[t.font];
    el.textContent = t.text;
    const w = drawnWidth(t.text, t.size, t.font);
    if (w && w > 0) {
      el.setAttribute('textLength', String(w));
      el.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
  }
}
