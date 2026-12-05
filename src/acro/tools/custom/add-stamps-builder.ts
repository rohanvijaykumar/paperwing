/**
 * Add stamps' "Create stamp": a port of the stamp builder in BentoPDF's
 * pdfjs-annotation-extension (public/pdfjs-annotation-viewer/web/
 * pdfjs-annotation-extension, its stamp popover's Konva stage), so a stamp
 * made in Paperwing is the same picture, pixel for pixel in layout:
 *
 * - a 470 × 120 stage; the stamp is a rounded rectangle (corner radius 8,
 *   border 3, dashed 5/5) centred on it, as wide as the longer of its two
 *   lines plus 60 (at least 180) and 81 high;
 * - the stamp text at 30 px (36 px when there's no second line), centred
 *   on the stage and wrapped at its width as Konva wraps text; underline and
 *   strikethrough are lines across the whole rectangle;
 * - the second line, at 16 px: the name, the date and the extra text,
 *   joined by " · ";
 * - the PNG is that rectangle cut out of the stage at 1 pixel per unit
 *   (Konva's toDataURL), and it's placed at most 120 points on its longer
 *   side (stampSize), as the extension places it.
 *
 * The date formats are the extension's (dayjs, English).
 */

export const STAGE_W = 470;
export const STAGE_H = 120;
/** The longest side a stamp is placed at, in points (the extension's 120) */
export const PLACE_MAX = 120;
/** Uploaded images: their longer side at most this, in pixels */
export const UPLOAD_MAX_SIDE = 800;
/** Uploaded images: at most 5 MB */
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const UPLOAD_ACCEPT = '.png,.jpg,.jpeg,.bmp';

/** What the extension shows its user as when no name is given (its
 *  English "normal.unknownUser") */
export const UNKNOWN_USER = 'Unknown User';

export type FontStyle = 'bold' | 'italic' | 'underline' | 'strikeout';

export interface StampOptions {
  text: string;
  textColor: string;
  fontStyle: FontStyle[];
  /** A CSS font family list */
  fontFamily: string;
  /** null: no fill */
  backgroundColor: string | null;
  /** null: no border */
  borderColor: string | null;
  borderStyle: 'solid' | 'dashed';
  /** On the second line */
  showName: boolean;
  showDate: boolean;
  /** The name shown; empty is UNKNOWN_USER */
  userName: string;
  dateFormat: string;
  /** Extra text, after the name and date */
  extraText: string;
}

/** The extension's fonts (its defaultFontList) */
export const STAMP_FONTS: { label: string; value: string }[] = [
  { label: 'Arial', value: 'Arial' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Verdana', value: 'Verdana' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
  { label: 'Lucida Console', value: '"Lucida Console", Monaco, monospace' },
  {
    label: '宋体',
    value: 'SimSun, Songti SC, STSong, 宋体, "Noto Serif SC", serif',
  },
  {
    label: '黑体',
    value: 'Microsoft YaHei, PingFang SC, Heiti SC, SimHei, 黑体, sans-serif',
  },
  {
    label: '楷体',
    value: 'KaiTi, KaiTi_GB2312, STFangsong, 楷体, "AR PL UKai CN", serif',
  },
];

/** The extension's date formats, in its three groups */
export const DATE_FORMATS: { label: string; formats: string[] }[] = [
  {
    label: 'Date',
    formats: [
      'YYYY-MM-DD',
      'YYYY/MM/DD',
      'YYYY年MM月DD日',
      'DD-MM-YYYY',
      'DD/MM/YYYY',
      'MM/DD/YYYY',
      'dddd, MMMM D, YYYY',
      'MMM D, YYYY',
      'D MMMM YYYY',
    ],
  },
  {
    label: 'Time',
    formats: ['HH:mm:ss', 'HH:mm', 'hh:mm A', 'h:mm A', 'HH:mm:ss.SSS'],
  },
  {
    label: 'Date and time',
    formats: [
      'YYYY-MM-DD HH:mm:ss',
      'YYYY-MM-DD HH:mm',
      'DD/MM/YYYY HH:mm',
      'MM/DD/YYYY hh:mm A',
      'YYYY年MM月DD日 HH:mm',
      'dddd, MMMM D, YYYY HH:mm',
      'D MMMM YYYY HH:mm',
    ],
  },
];

/** The extension's colour presets (its `colors`); text colour adds white
 *  and black in front */
export const STAMP_COLOURS = [
  '#ff0000',
  '#ffbe00',
  '#ffff00',
  '#83d33c',
  '#00b445',
  '#00b2f4',
  '#1677ff',
  '#001f63',
  '#7828a4',
  '#ff00ff',
];

/** The dialog's starting values (the extension's) */
export function defaultStampOptions(): StampOptions {
  return {
    text: 'Draft',
    textColor: '#ffffff',
    fontStyle: [],
    fontFamily: STAMP_FONTS[0].value,
    backgroundColor: '#00b445',
    borderColor: null,
    borderStyle: 'solid',
    showName: true,
    showDate: true,
    userName: '',
    dateFormat: 'YYYY-MM-DD',
    extraText: '',
  };
}

/* Dates (dayjs's format(), English) ------------------------------------- */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const TOKENS =
  /\[([^\]]+)]|Y{1,4}|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g;

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** `date` in a dayjs format ("YYYY-MM-DD", "dddd, MMMM D, YYYY"…) */
export function formatStampDate(date: Date, format: string): string {
  const y = date.getFullYear();
  const mo = date.getMonth();
  const d = date.getDate();
  const wd = date.getDay();
  const h = date.getHours();
  const mi = date.getMinutes();
  const s = date.getSeconds();
  const off = -date.getTimezoneOffset();
  const zone = `${off < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
  const tokens: Record<string, string> = {
    YY: String(y).slice(-2),
    YYYY: pad(y, 4),
    M: String(mo + 1),
    MM: pad(mo + 1),
    MMM: MONTHS[mo].slice(0, 3),
    MMMM: MONTHS[mo],
    D: String(d),
    DD: pad(d),
    d: String(wd),
    dd: WEEKDAYS[wd].slice(0, 2),
    ddd: WEEKDAYS[wd].slice(0, 3),
    dddd: WEEKDAYS[wd],
    H: String(h),
    HH: pad(h),
    h: String(h % 12 || 12),
    hh: pad(h % 12 || 12),
    a: h < 12 ? 'am' : 'pm',
    A: h < 12 ? 'AM' : 'PM',
    m: String(mi),
    mm: pad(mi),
    s: String(s),
    ss: pad(s),
    SSS: pad(date.getMilliseconds(), 3),
    Z: zone,
    ZZ: zone.replace(':', ''),
  };
  return format.replace(
    TOKENS,
    (match, literal: string | undefined) =>
      literal ?? tokens[match] ?? zone.replace(':', '')
  );
}

/* Layout ------------------------------------------------------------------ */

/** How wide `text` is in a CSS `font` */
export type Measure = (text: string, font: string) => number;

/** A canvas font for Konva's style, size and family (its _getContextFont:
 *  families with spaces are quoted) */
export function konvaFont(style: string, size: number, family: string) {
  const families = family
    .split(',')
    .map((f) => {
      const name = f.trim();
      const quoted = name.includes('"') || name.includes("'");
      return name.includes(' ') && !quoted ? `"${name}"` : name;
    })
    .join(', ');
  return `${style} normal ${size}px ${families}`;
}

export interface TextLine {
  text: string;
  width: number;
}

/** Konva's word wrap for a text box `maxWidth` wide (its _setTextData) */
export function wrapLines(
  text: string,
  maxWidth: number,
  font: string,
  measure: Measure
): TextLine[] {
  const out: TextLine[] = [];
  const width = (t: string) => measure(t, font);
  const add = (t: string) => out.push({ text: t, width: width(t) });
  for (const paragraph of text.split('\n')) {
    let line = paragraph;
    let lineWidth = width(line);
    if (lineWidth <= maxWidth) {
      add(line);
      continue;
    }
    while (line.length > 0) {
      const chars = Array.from(line);
      let low = 0;
      let high = chars.length;
      let match = '';
      let matchWidth = 0;
      while (low < high) {
        const mid = (low + high) >>> 1;
        const sub = chars.slice(0, mid + 1).join('');
        const w = width(sub);
        if (w <= maxWidth) {
          low = mid + 1;
          match = sub;
          matchWidth = w;
        } else high = mid;
      }
      if (!match) break;
      // At a word: the space or dash after the fit, else the last one in it
      const fit = Array.from(match);
      const next = chars[fit.length];
      let at: number;
      if ((next === ' ' || next === '-') && matchWidth <= maxWidth)
        at = fit.length;
      else at = Math.max(fit.lastIndexOf(' '), fit.lastIndexOf('-')) + 1;
      if (at > 0) {
        low = at;
        match = chars.slice(0, at).join('');
      }
      add(match.trimEnd());
      line = chars.slice(low).join('').trimStart();
      if (line.length > 0) {
        lineWidth = width(line);
        if (lineWidth <= maxWidth) {
          add(line);
          break;
        }
      }
    }
  }
  return out;
}

export interface StampLayout {
  /** The stamp's rectangle on the stage */
  rect: { x: number; y: number; width: number; height: number };
  main: { font: string; size: number; y: number; lines: TextLine[] };
  /** The second line (name · date · extra), or null */
  sub: { text: string; font: string; y: number; lines: TextLine[] } | null;
  underlineY: number | null;
  strikeY: number | null;
}

/** The second line: the name, the date and the extra text, joined by " · " */
export function stampSubText(o: StampOptions, now: Date): string {
  const date = o.dateFormat ? formatStampDate(now, o.dateFormat) : '';
  return [
    o.showName ? o.userName.trim() || UNKNOWN_USER : null,
    o.showDate ? date : null,
    o.extraText.trim() || null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Where everything goes on the stage, as the extension lays it out */
export function stampLayout(
  o: StampOptions,
  now: Date,
  measure: Measure
): StampLayout {
  const styles: string[] = [];
  if (o.fontStyle.includes('italic')) styles.push('italic');
  if (o.fontStyle.includes('bold')) styles.push('bold');
  const style = styles.join(' ') || 'normal';
  const sub = stampSubText(o, now);
  let size = 30;
  // (measured as Konva's auto-width text: its widest line, unwrapped)
  const mainFont30 = konvaFont(style, size, o.fontFamily);
  const mainWidth = Math.max(
    0,
    ...o.text.split('\n').map((l) => measure(l, mainFont30))
  );
  const subFont = konvaFont('normal', 16, o.fontFamily);
  const subWidth = Math.max(
    0,
    ...sub.split('\n').map((l) => measure(l, subFont))
  );
  const width = Math.max(Math.max(mainWidth, subWidth) + 60, 180);
  const height = Math.max(size + 10 + 16 + 25, 60);
  const x = (STAGE_W - width) / 2;
  const y = (STAGE_H - height) / 2;
  if (!sub) size *= 1.2;
  const top = sub ? y + 15 : y + height / 2 - size / 2;
  const mainFont = konvaFont(style, size, o.fontFamily);
  return {
    rect: { x, y, width, height },
    main: {
      font: mainFont,
      size,
      y: top,
      lines: o.text ? wrapLines(o.text, STAGE_W, mainFont, measure) : [],
    },
    sub: sub
      ? {
          text: sub,
          font: subFont,
          y: top + size + 10,
          lines: wrapLines(sub, STAGE_W, subFont, measure),
        }
      : null,
    underlineY: o.fontStyle.includes('underline') ? top + size + 4 : null,
    strikeY: o.fontStyle.includes('strikeout') ? top + size / 2 : null,
  };
}

/* Drawing ----------------------------------------------------------------- */

/** Konva's rounded rectangle path (Util.drawRoundedRectPath) */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.arc(w - r, r, r, (Math.PI * 3) / 2, 0, false);
  ctx.lineTo(w, h - r);
  ctx.arc(w - r, h - r, r, 0, Math.PI / 2, false);
  ctx.lineTo(r, h);
  ctx.arc(r, h - r, r, Math.PI / 2, Math.PI, false);
  ctx.lineTo(0, r);
  ctx.arc(r, r, r, Math.PI, (Math.PI * 3) / 2, false);
}

/** Draws the stamp in stage units (the caller sets the transform) */
export function drawStamp(
  ctx: CanvasRenderingContext2D,
  o: StampOptions,
  layout: StampLayout
) {
  const { rect } = layout;
  ctx.save();
  ctx.translate(rect.x, rect.y);
  ctx.beginPath();
  roundedRect(ctx, rect.width, rect.height, 8);
  ctx.closePath();
  if (o.backgroundColor) {
    ctx.fillStyle = o.backgroundColor;
    ctx.fill();
  }
  if (o.borderColor) {
    ctx.lineWidth = 3;
    ctx.setLineDash(o.borderStyle === 'dashed' ? [5, 5] : []);
    ctx.strokeStyle = o.borderColor;
    ctx.stroke();
  }
  ctx.restore();

  const text = (lines: TextLine[], font: string, size: number, top: number) => {
    ctx.save();
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = o.textColor;
    lines.forEach((l, i) =>
      ctx.fillText(l.text, (STAGE_W - l.width) / 2, top + size / 2 + i * size)
    );
    ctx.restore();
  };
  text(layout.main.lines, layout.main.font, layout.main.size, layout.main.y);

  const across = (y: number | null) => {
    if (y === null) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rect.x, y);
    ctx.lineTo(rect.x + rect.width, y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = o.textColor;
    ctx.stroke();
    ctx.restore();
  };
  across(layout.underlineY);
  across(layout.strikeY);

  if (layout.sub) text(layout.sub.lines, layout.sub.font, 16, layout.sub.y);
}

let measurer: CanvasRenderingContext2D | null | undefined;

/** Measures with a canvas, as Konva does */
export const canvasMeasure: Measure = (text, font) => {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return text.length * 10;
  measurer.font = font;
  return measurer.measureText(text).width;
};

/** The stamp as a PNG data URL, at 1 pixel per stage unit (the extension's
 *  stage.toDataURL of the rectangle); null if there's no canvas */
export function renderStampPng(
  o: StampOptions,
  now: Date,
  measure: Measure = canvasMeasure
): { url: string; width: number; height: number } | null {
  const layout = stampLayout(o, now, measure);
  const canvas = document.createElement('canvas');
  // (a canvas takes whole pixels, as Konva's did)
  canvas.width = Math.max(1, Math.floor(layout.rect.width));
  canvas.height = Math.max(1, Math.floor(layout.rect.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(-layout.rect.x, -layout.rect.y);
  drawStamp(ctx, o, layout);
  return {
    url: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

/** Draws the whole stage into a preview canvas, sharp on this screen */
export function drawStampPreview(
  canvas: HTMLCanvasElement,
  o: StampOptions,
  now: Date,
  measure: Measure = canvasMeasure
) {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(STAGE_W * ratio);
  canvas.height = Math.round(STAGE_H * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, STAGE_W, STAGE_H);
  drawStamp(ctx, o, stampLayout(o, now, measure));
}

/** The size a picture is placed at: its pixels as points, its longer side
 *  at most PLACE_MAX (the extension's qN(w, h, 120)) */
export function stampSize(
  width: number,
  height: number,
  max = PLACE_MAX
): { width: number; height: number } {
  if (width <= max && height <= max) return { width, height };
  const k = Math.min(max / width, max / height);
  return { width: width * k, height: height * k };
}

/** An uploaded picture's size once scaled for a stamp (the extension's
 *  MAX_UPLOAD_IMAGE_SIZE rule: by width when it's wider, else by height) */
export function uploadSize(
  width: number,
  height: number,
  max = UPLOAD_MAX_SIDE
): { width: number; height: number } {
  if (width > height && width > max)
    return { width: max, height: Math.round((height * max) / width) };
  if (height > max)
    return { width: Math.round((width * max) / height), height: max };
  return { width, height };
}
