/**
 * Prepare a form: how a field looks in the PDF, beyond what pdf-lib's own
 * appearances do. Acrobat's Appearance tab (line thickness and style,
 * fill colour, font, font size Auto, text colour), General's Form field
 * (visible, hidden…) and Orientation, a checkbox's or radio button's
 * style, and a button's behaviour, written where Acrobat keeps them:
 * - the widget: /F (flags), /MK /R (orientation), /MK /CA (the mark),
 *   /BS /W /S /D (line), /H (highlight)
 * - the field: /DA ("/Helv 12 Tf 0 g", the font by the name it has in
 *   the form's /DR, 0 for Auto)
 * - the appearance streams: pdf-lib draws the text; the frame (fill and
 *   line in each style) and the checkbox marks are drawn here
 */
import {
  PDFDict,
  PDFName,
  PDFNumber,
  PDFString,
  appendBezierCurve,
  closePath,
  fill,
  fillAndStroke,
  grayscale,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setDashPattern,
  setFillingColor,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  stroke,
  type Color,
  type PDFDocument,
  type PDFOperator,
  type PDFWidgetAnnotation,
  LineCapStyle,
  LineJoinStyle,
  reduceRotation,
  adjustDimsForRotation,
  rotateInPlace,
} from 'pdf-lib';
import {
  CHECK_STYLES,
  FONTS,
  checkStyleOf,
  fillOf,
  hexToRgb,
  type BorderStyle,
  type CheckStyle,
  type Display,
  type FieldExtras,
  type FontKey,
  type Highlight,
  type PrepField,
} from './form-creator-model';

/** What a widget's look is written from */
export type LookField = Pick<
  PrepField,
  | 'type'
  | 'hideBorder'
  | 'borderColor'
  | 'transparentBackground'
  | 'textColor'
  | 'fontSize'
> &
  FieldExtras;

/** Annotation flags (PDF 32000 12.5.3) */
const F_HIDDEN = 2;
const F_PRINT = 4;
const F_NOVIEW = 32;

export function displayFlags(d: Display | undefined): number {
  switch (d) {
    case 'hidden':
      return F_HIDDEN;
    case 'noprint':
      return 0;
    case 'hiddenprint':
      return F_PRINT | F_NOVIEW;
    default:
      return F_PRINT;
  }
}

export function displayOf(flags: number): Display {
  if (flags & F_HIDDEN) return 'hidden';
  if (flags & F_NOVIEW) return flags & F_PRINT ? 'hiddenprint' : 'hidden';
  return flags & F_PRINT ? 'visible' : 'noprint';
}

const STYLE_NAMES: Record<BorderStyle, string> = {
  solid: 'S',
  dashed: 'D',
  beveled: 'B',
  inset: 'I',
  underline: 'U',
};

export function borderStyleOf(name: string | undefined): BorderStyle {
  const hit = Object.entries(STYLE_NAMES).find(([, n]) => n === name);
  return (hit?.[0] as BorderStyle | undefined) ?? 'solid';
}

const HIGHLIGHT_NAMES: Record<Highlight, string> = {
  none: 'N',
  invert: 'I',
  outline: 'O',
  push: 'P',
};

export function highlightOf(name: string | undefined): Highlight {
  const hit = Object.entries(HIGHLIGHT_NAMES).find(([, n]) => n === name);
  return (hit?.[0] as Highlight | undefined) ?? 'invert';
}

export function checkStyleFromChar(
  ch: string | undefined
): CheckStyle | undefined {
  return CHECK_STYLES.find((c) => c.ch === ch)?.value;
}

/** The border width written (0: no border) */
export const borderWidthOf = (f: LookField) =>
  f.hideBorder ? 0 : f.borderWidth && f.borderWidth > 0 ? f.borderWidth : 1;

const colorOf = (hex: string): Color => {
  const c = hexToRgb(hex);
  return rgb(c.r, c.g, c.b);
};

/** "0 g" / "1 0 0 rg", as Acrobat writes a default appearance's colour */
function daColor(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const n = (v: number) => String(Math.round(v * 1000) / 1000);
  return r === g && g === b ? `${n(r)} g` : `${n(r)} ${n(g)} ${n(b)} rg`;
}

/** The field's default appearance, as Acrobat writes it */
export function defaultAppearance(f: LookField): string {
  const font =
    f.type === 'checkbox' || f.type === 'radio' ? 'ZaDb' : (f.font ?? 'Helv');
  const size = f.autoSize ? 0 : f.fontSize > 0 ? f.fontSize : 12;
  return `/${font} ${size} Tf ${daColor(f.textColor || '#000000')}`;
}

/** The font a default appearance names, by the form's resources */
export function fontOfDA(
  da: string | undefined,
  baseOf: (name: string) => string | undefined
): FontKey | undefined {
  const m = /\/([^\s/]+)\s+[\d.]+\s+Tf/.exec(da ?? '');
  if (!m) return undefined;
  const name = m[1];
  const direct = FONTS.find((x) => x.value === name);
  const base = baseOf(name) ?? (direct ? direct.base : name);
  return fontForBase(base);
}

/** The nearest standard font to a font's name (Arial is Helvetica's
 *  look-alike, Times New Roman Times', Courier New Courier's) */
export function fontForBase(base: string): FontKey | undefined {
  const b = base.replace(/^[A-Z]{6}\+/, '').replace(/[\s_]/g, '');
  const bold = /bold|black|heavy|semibold|demi/i.test(b);
  const italic = /italic|oblique/i.test(b);
  let family: 'He' | 'Ti' | 'Co' | null = null;
  if (/^(helv|arial|helvetica|liberationsans|arimo)/i.test(b)) family = 'He';
  else if (/^(times|tiro|tinos|liberationserif)/i.test(b)) family = 'Ti';
  else if (/^(cour|liberationmono|cousine)/i.test(b)) family = 'Co';
  if (!family) return undefined;
  const key = {
    He: ['Helv', 'HeBo', 'HeOb', 'HeBO'],
    Ti: ['TiRo', 'TiBo', 'TiIt', 'TiBI'],
    Co: ['Cour', 'CoBo', 'CoOb', 'CoBO'],
  }[family][(bold ? 1 : 0) + (italic ? 2 : 0)];
  return key as FontKey;
}

/** The form's /DR /Font holds the fonts its fields name (Acrobat's
 *  standard entries: a font already there is left as it is) */
export function addFontResources(pdfDoc: PDFDocument, keys: Set<string>) {
  if (!keys.size) return;
  const { context } = pdfDoc;
  const acro = pdfDoc.getForm().acroForm.dict;
  let dr = context.lookupMaybe(acro.get(PDFName.of('DR')), PDFDict);
  if (!dr) {
    dr = context.obj({}) as PDFDict;
    acro.set(PDFName.of('DR'), dr);
  }
  let fonts = context.lookupMaybe(dr.get(PDFName.of('Font')), PDFDict);
  if (!fonts) {
    fonts = context.obj({}) as PDFDict;
    dr.set(PDFName.of('Font'), fonts);
  }
  for (const key of keys) {
    if (fonts.get(PDFName.of(key))) continue;
    const base =
      key === 'ZaDb'
        ? 'ZapfDingbats'
        : (FONTS.find((x) => x.value === key)?.base ?? 'Helvetica');
    const dict = context.obj({
      Type: 'Font',
      Subtype: 'Type1',
      BaseFont: base,
      Name: key,
      ...(key === 'ZaDb' ? {} : { Encoding: 'WinAnsiEncoding' }),
    });
    fonts.set(PDFName.of(key), context.register(dict));
  }
  if (!acro.get(PDFName.of('DA')))
    acro.set(PDFName.of('DA'), PDFString.of('/Helv 0 Tf 0 g'));
}

/** The widget's flags, orientation, line, mark and highlight */
export function writeWidgetLook(
  pdfDoc: PDFDocument,
  widget: PDFDict,
  f: LookField
) {
  const { context } = pdfDoc;
  const flags = widget.get(PDFName.of('F'));
  const old = flags instanceof PDFNumber ? flags.asNumber() : 0;
  widget.set(
    PDFName.of('F'),
    PDFNumber.of(
      (old & ~(F_HIDDEN | F_PRINT | F_NOVIEW)) | displayFlags(f.display)
    )
  );
  let mk = context.lookupMaybe(widget.get(PDFName.of('MK')), PDFDict);
  if (!mk) {
    mk = context.obj({}) as PDFDict;
    widget.set(PDFName.of('MK'), mk);
  }
  if (f.rotation) mk.set(PDFName.of('R'), PDFNumber.of(f.rotation));
  else mk.delete(PDFName.of('R'));
  if (f.type === 'checkbox' || f.type === 'radio') {
    const ch = CHECK_STYLES.find((c) => c.value === checkStyleOf(f))?.ch;
    if (ch) mk.set(PDFName.of('CA'), PDFString.of(ch));
  }
  const bw = borderWidthOf(f);
  const style = f.borderStyle ?? 'solid';
  const bs = context.obj({
    W: bw,
    S: PDFName.of(STYLE_NAMES[style]),
  }) as PDFDict;
  if (style === 'dashed') bs.set(PDFName.of('D'), context.obj([3]));
  widget.set(PDFName.of('BS'), bs);
  widget.delete(PDFName.of('Border'));
  if (f.type === 'button' && f.highlight && f.highlight !== 'invert')
    widget.set(PDFName.of('H'), PDFName.of(HIGHLIGHT_NAMES[f.highlight]));
  else widget.delete(PDFName.of('H'));
}

/* The frame: fill and line, in each style -------------------------------- */

/** A box's fill and line in a line style, in its own (unturned) w × h */
function frameOps(
  f: LookField,
  w: number,
  h: number,
  down = false
): PDFOperator[] {
  const bw = borderWidthOf(f);
  const fillHex = fillOf(f);
  const base = fillHex ? hexToRgb(fillHex) : null;
  const shade = down ? 0.8 : 1;
  const bg = base
    ? rgb(base.r * shade, base.g * shade, base.b * shade)
    : undefined;
  const border = colorOf(f.borderColor || '#000000');
  const style = f.borderStyle ?? 'solid';
  const ops: PDFOperator[] = [pushGraphicsState()];
  const rect = (x: number, y: number, rw: number, rh: number) =>
    rectangle(x, y, Math.max(0, rw), Math.max(0, rh));
  if (bg && style === 'underline') {
    ops.push(setFillingColor(bg), rect(0, 0, w, h), fill());
  }
  if (style === 'underline') {
    if (bw > 0)
      ops.push(
        setStrokingColor(border),
        setLineWidth(bw),
        moveTo(0, bw / 2),
        lineTo(w, bw / 2),
        stroke()
      );
  } else if (bw > 0) {
    if (bg) ops.push(setFillingColor(bg));
    ops.push(setStrokingColor(border), setLineWidth(bw));
    if (style === 'dashed') ops.push(setDashPattern([3], 0));
    ops.push(
      rect(bw / 2, bw / 2, w - bw, h - bw),
      bg ? fillAndStroke() : stroke()
    );
    if (style === 'dashed') ops.push(setDashPattern([], 0));
    if (style === 'beveled' || style === 'inset') {
      const light =
        style === 'beveled'
          ? down
            ? grayscale(0.5)
            : grayscale(1)
          : grayscale(0.5);
      const dark =
        style === 'beveled'
          ? down
            ? grayscale(1)
            : base
              ? rgb(base.r / 2, base.g / 2, base.b / 2)
              : grayscale(0.5)
          : grayscale(0.75);
      const a = bw;
      const b = 2 * bw;
      ops.push(
        setFillingColor(light),
        moveTo(a, a),
        lineTo(a, h - a),
        lineTo(w - a, h - a),
        lineTo(w - b, h - b),
        lineTo(b, h - b),
        lineTo(b, b),
        closePath(),
        fill(),
        setFillingColor(dark),
        moveTo(a, a),
        lineTo(w - a, a),
        lineTo(w - a, h - a),
        lineTo(w - b, h - b),
        lineTo(w - b, b),
        lineTo(b, b),
        closePath(),
        fill()
      );
    }
  } else if (bg) {
    ops.push(setFillingColor(bg), rect(0, 0, w, h), fill());
  }
  ops.push(popGraphicsState());
  return ops;
}

/** A circle's path (a radio button's frame, the circle mark) */
function circle(cx: number, cy: number, r: number): PDFOperator[] {
  const k = r * 0.5523;
  return [
    moveTo(cx + r, cy),
    appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
    appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
    appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
    appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
    closePath(),
  ];
}

/** A round frame (a radio button in the Circle style) */
function roundFrame(
  f: LookField,
  w: number,
  h: number,
  down = false
): PDFOperator[] {
  const bw = borderWidthOf(f);
  const fillHex = fillOf(f);
  const base = fillHex ? hexToRgb(fillHex) : null;
  const shade = down ? 0.8 : 1;
  const r = Math.min(w, h) / 2 - bw / 2;
  const ops: PDFOperator[] = [pushGraphicsState()];
  if (base)
    ops.push(
      setFillingColor(rgb(base.r * shade, base.g * shade, base.b * shade))
    );
  if (bw > 0)
    ops.push(
      setStrokingColor(colorOf(f.borderColor || '#000000')),
      setLineWidth(bw)
    );
  if (base || bw > 0)
    ops.push(
      ...circle(w / 2, h / 2, Math.max(0, r)),
      base && bw > 0 ? fillAndStroke() : base ? fill() : stroke()
    );
  ops.push(popGraphicsState());
  return ops;
}

/** A checkbox's or radio button's mark, centred, `size` across */
function markOps(
  style: CheckStyle,
  w: number,
  h: number,
  size: number,
  color: Color
): PDFOperator[] {
  const cx = w / 2;
  const cy = h / 2;
  const s = size / 2;
  const P = (x: number, y: number) => [cx + x * s, cy + y * s] as const;
  const poly = (pts: (readonly [number, number])[]) => [
    moveTo(...pts[0]),
    ...pts.slice(1).map((p) => lineTo(...p)),
    closePath(),
  ];
  const ops: PDFOperator[] = [pushGraphicsState(), setFillingColor(color)];
  switch (style) {
    case 'check':
      ops.push(
        setStrokingColor(color),
        setLineWidth(s * 0.25),
        setLineCap(LineCapStyle.Round),
        setLineJoin(LineJoinStyle.Round),
        moveTo(...P(-0.75, 0.05)),
        lineTo(...P(-0.25, -0.5)),
        lineTo(...P(0.75, 0.6)),
        stroke()
      );
      break;
    case 'circle':
      ops.push(...circle(cx, cy, s * 0.55), fill());
      break;
    case 'cross':
      ops.push(
        setStrokingColor(color),
        setLineWidth(s * 0.25),
        setLineCap(LineCapStyle.Round),
        moveTo(...P(-0.6, -0.6)),
        lineTo(...P(0.6, 0.6)),
        moveTo(...P(-0.6, 0.6)),
        lineTo(...P(0.6, -0.6)),
        stroke()
      );
      break;
    case 'diamond':
      ops.push(...poly([P(0, 0.8), P(0.8, 0), P(0, -0.8), P(-0.8, 0)]), fill());
      break;
    case 'square':
      ops.push(
        ...poly([P(-0.6, -0.6), P(0.6, -0.6), P(0.6, 0.6), P(-0.6, 0.6)]),
        fill()
      );
      break;
    case 'star': {
      const pts: (readonly [number, number])[] = [];
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.36 : 0.85;
        pts.push(P(r * Math.cos(a), r * Math.sin(a) - 0.05));
      }
      ops.push(...poly(pts), fill());
      break;
    }
  }
  ops.push(popGraphicsState());
  return ops;
}

/** The turn (and the content's size) of a widget, as pdf-lib's own
 *  providers do it */
function turned(widget: PDFWidgetAnnotation) {
  const rect = widget.getRectangle();
  const rotation = reduceRotation(
    widget.getAppearanceCharacteristics()?.getRotation()
  );
  const { width, height } = adjustDimsForRotation(rect, rotation);
  return { rotate: rotateInPlace({ ...rect, rotation }), width, height };
}

/** A checkbox's or radio button's appearances: on and off, normal and
 *  pressed */
export function checkAppearance(widget: PDFWidgetAnnotation, f: LookField) {
  const { rotate, width, height } = turned(widget);
  const style = checkStyleOf(f);
  const round = f.type === 'radio' && style === 'circle';
  const bw = borderWidthOf(f);
  const inner = Math.max(0, Math.min(width, height) - 2 * bw);
  const size = f.autoSize
    ? inner * 0.8
    : Math.min(inner, Math.max(1, f.fontSize || 12) * 0.9);
  const color = colorOf(f.textColor || '#000000');
  const frame = (down: boolean) =>
    round
      ? roundFrame(f, width, height, down)
      : frameOps(f, width, height, down);
  const mark = markOps(style, width, height, size, color);
  return {
    normal: {
      on: [...rotate, ...frame(false), ...mark],
      off: [...rotate, ...frame(false)],
    },
    down: {
      on: [...rotate, ...frame(true), ...mark],
      off: [...rotate, ...frame(true)],
    },
  };
}

type Ops = PDFOperator[] | { normal: PDFOperator[]; down?: PDFOperator[] };

/**
 * pdf-lib's appearance for a text field, dropdown, list or button, with
 * the frame drawn here: pdf-lib draws the text only (its border and fill
 * are taken off while it draws, so it leaves room for the line and
 * paints nothing), and the frame goes under it, in the turned box.
 */
export function framed(
  widget: PDFWidgetAnnotation,
  f: LookField,
  draw: () => Ops
): Ops {
  const mk = widget.getAppearanceCharacteristics();
  const mkDict = mk?.dict;
  const bc = mkDict?.get(PDFName.of('BC'));
  const bg = mkDict?.get(PDFName.of('BG'));
  mkDict?.delete(PDFName.of('BC'));
  mkDict?.delete(PDFName.of('BG'));
  let out: Ops;
  try {
    out = draw();
  } finally {
    if (bc) mkDict?.set(PDFName.of('BC'), bc);
    if (bg) mkDict?.set(PDFName.of('BG'), bg);
  }
  const { width, height } = turned(widget);
  // (pdf-lib's ops start with the turn: translate, rotate)
  const add = (ops: PDFOperator[], down: boolean) => [
    ...ops.slice(0, 2),
    ...frameOps(f, width, height, down),
    ...ops.slice(2),
  ];
  if (Array.isArray(out)) return add(out, false);
  return {
    normal: add(out.normal, false),
    ...(out.down ? { down: add(out.down, f.highlight === 'push') } : {}),
  };
}
