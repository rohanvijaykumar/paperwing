/**
 * Prepare a form (form-creator): the fields being prepared, and what
 * BentoPDF's tool says about each type (src/js/logic/form-creator.ts):
 * defaults, date formats, barcode formats and their hints.
 *
 * Fields are kept in PDF points on their page, from the page's top left
 * (BentoPDF kept canvas pixels at a fixed 1.333 zoom): that's what the
 * page overlay draws at Paperwing's zoom and what buildForm writes.
 */
import type { FormCreatorFieldType, FormField } from '@/types';
import type { IconName } from '../../icons';
import type { KeptActions } from './form-creator-actions';
import type {
  FieldCalculate,
  FieldFormat,
  FieldValidate,
} from './form-creator-scripts';

export type FieldType = FormCreatorFieldType;

/** Acrobat's General ▸ Form field: shown and printed, hidden, shown but
 *  not printed, or printed but not shown (the widget's flags) */
export type Display = 'visible' | 'hidden' | 'noprint' | 'hiddenprint';
export const DISPLAYS: { value: Display; label: string }[] = [
  { value: 'visible', label: 'Visible' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'noprint', label: "Visible but doesn't print" },
  { value: 'hiddenprint', label: 'Hidden but printable' },
];

/** Acrobat's Appearance ▸ Line style (the widget's /BS /S) */
export type BorderStyle =
  | 'solid'
  | 'dashed'
  | 'beveled'
  | 'inset'
  | 'underline';
export const BORDER_STYLES: { value: BorderStyle; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'beveled', label: 'Beveled' },
  { value: 'inset', label: 'Inset' },
  { value: 'underline', label: 'Underline' },
];
/** Line thickness: Acrobat's Thin, Medium, Thick (points) */
export const BORDER_WIDTHS: { value: number; label: string }[] = [
  { value: 1, label: 'Thin' },
  { value: 2, label: 'Medium' },
  { value: 3, label: 'Thick' },
];

/** A checkbox's or radio button's mark (Acrobat's Options ▸ Check box
 *  style / Button style), and its ZapfDingbats character (/MK /CA) */
export type CheckStyle =
  | 'check'
  | 'circle'
  | 'cross'
  | 'diamond'
  | 'square'
  | 'star';
export const CHECK_STYLES: { value: CheckStyle; label: string; ch: string }[] =
  [
    { value: 'check', label: 'Check', ch: '4' },
    { value: 'circle', label: 'Circle', ch: 'l' },
    { value: 'cross', label: 'Cross', ch: '8' },
    { value: 'diamond', label: 'Diamond', ch: 'u' },
    { value: 'square', label: 'Square', ch: 'n' },
    { value: 'star', label: 'Star', ch: 'H' },
  ];
export const checkStyleOf = (f: Pick<PrepField, 'type' | 'checkStyle'>) =>
  f.checkStyle ?? (f.type === 'radio' ? 'circle' : 'check');

/** The fonts a field's text can be in: the standard 14's text fonts,
 *  under the names Acrobat gives them in a form's resources */
export type FontKey =
  | 'Helv'
  | 'HeBo'
  | 'HeOb'
  | 'HeBO'
  | 'TiRo'
  | 'TiBo'
  | 'TiIt'
  | 'TiBI'
  | 'Cour'
  | 'CoBo'
  | 'CoOb'
  | 'CoBO';
export const FONTS: { value: FontKey; label: string; base: string }[] = [
  { value: 'Helv', label: 'Helvetica', base: 'Helvetica' },
  { value: 'HeBo', label: 'Helvetica Bold', base: 'Helvetica-Bold' },
  { value: 'HeOb', label: 'Helvetica Oblique', base: 'Helvetica-Oblique' },
  {
    value: 'HeBO',
    label: 'Helvetica Bold Oblique',
    base: 'Helvetica-BoldOblique',
  },
  { value: 'TiRo', label: 'Times Roman', base: 'Times-Roman' },
  { value: 'TiBo', label: 'Times Bold', base: 'Times-Bold' },
  { value: 'TiIt', label: 'Times Italic', base: 'Times-Italic' },
  { value: 'TiBI', label: 'Times Bold Italic', base: 'Times-BoldItalic' },
  { value: 'Cour', label: 'Courier', base: 'Courier' },
  { value: 'CoBo', label: 'Courier Bold', base: 'Courier-Bold' },
  { value: 'CoOb', label: 'Courier Oblique', base: 'Courier-Oblique' },
  {
    value: 'CoBO',
    label: 'Courier Bold Oblique',
    base: 'Courier-BoldOblique',
  },
];

/** A push button's look when clicked (Acrobat's Options ▸ Behavior: the
 *  widget's /H) */
export type Highlight = 'none' | 'invert' | 'outline' | 'push';
export const HIGHLIGHTS: { value: Highlight; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'invert', label: 'Invert' },
  { value: 'outline', label: 'Outline' },
  { value: 'push', label: 'Push' },
];

/**
 * What Acrobat's field properties have beyond BentoPDF's: each optional,
 * undefined being Acrobat's default (visible, upright, a thin solid
 * border, the type's usual fill, Helvetica, long text scrolling, spelling
 * checked…), so fields saved before keep their look.
 */
export interface FieldExtras {
  display?: Display;
  /** Orientation: the field's text turned this far anticlockwise
   *  (/MK /R) */
  rotation?: 0 | 90 | 180 | 270;
  /** Line thickness, points */
  borderWidth?: number;
  borderStyle?: BorderStyle;
  /** Fill colour ("#rrggbb"); undefined: the type's usual one */
  fillColor?: string;
  font?: FontKey;
  /** Font size Auto: the text sized to fit (0 Tf) */
  autoSize?: boolean;
  /** Text fields */
  password?: boolean;
  noScroll?: boolean;
  noSpellCheck?: boolean;
  fileSelect?: boolean;
  /** Checkboxes and radio buttons */
  checkStyle?: CheckStyle;
  /** Dropdowns and lists: each option's export value ('' or missing: the
   *  option itself) */
  optionValues?: string[];
  sortItems?: boolean;
  /** Dropdowns: Allow user to enter custom text */
  editable?: boolean;
  /** Lists: Multiple selection, and the options selected to start with
   *  (defaultValue is the first of them) */
  multiSelect?: boolean;
  selected?: string[];
  /** Commit selected value immediately */
  commitOnChange?: boolean;
  /** Buttons */
  highlight?: Highlight;
}

export interface PrepField extends FormField, FieldExtras {
  /** Read from the document (and replaced by Apply), or added here */
  origin: 'doc' | 'new';
  /** The widgets of one field shown in several places (read from the
   *  document): they share a name and everything but where they are */
  linkId?: string;
  /** A button's Show or hide target, kept by the field (BentoPDF kept the
   *  name, which broke when the target was renamed) */
  targetFieldId?: string;
  /** Format, Validate and Calculate (text fields and dropdowns; a date
   *  field's format is its dateFormat) */
  format?: FieldFormat;
  validate?: FieldValidate;
  calculate?: FieldCalculate;
  /** Its actions as they were in the file (read from the document):
   *  written back as they were, but for settings changed since */
  keptActions?: KeptActions;
}

/** Field types with Format, Validate and Calculate (Acrobat: text fields
 *  and combo boxes) */
export const takesScripts = (type: FieldType) =>
  type === 'text' || type === 'date' || type === 'dropdown';

/** BentoPDF's canvas zoom: its sizes in px, as points */
const PX = 1 / 1.333;

export interface TypeInfo {
  /** The toolbar's and the list's name */
  label: string;
  icon: IconName;
  /** A new field's size, in points */
  width: number;
  height: number;
}

export const TYPES: Record<FieldType, TypeInfo> = {
  text: { label: 'Text field', icon: 'form', width: 150 * PX, height: 30 * PX },
  checkbox: {
    label: 'Checkbox',
    icon: 'squareCheck',
    width: 30 * PX,
    height: 30 * PX,
  },
  radio: { label: 'Radio', icon: 'circleDot', width: 30 * PX, height: 30 * PX },
  dropdown: {
    label: 'Dropdown',
    icon: 'squareChevronDown',
    width: 150 * PX,
    height: 30 * PX,
  },
  optionlist: { label: 'List', icon: 'list', width: 150 * PX, height: 30 * PX },
  button: {
    label: 'Button',
    icon: 'buttonField',
    width: 150 * PX,
    height: 30 * PX,
  },
  signature: {
    label: 'Signature',
    icon: 'sign',
    width: 150 * PX,
    height: 30 * PX,
  },
  date: { label: 'Date', icon: 'calendar', width: 150 * PX, height: 30 * PX },
  image: { label: 'Image', icon: 'image', width: 150 * PX, height: 30 * PX },
  barcode: {
    label: 'Barcode',
    icon: 'qrCode',
    width: 150 * PX,
    height: 150 * PX,
  },
};

export const TYPE_ORDER: FieldType[] = [
  'text',
  'checkbox',
  'radio',
  'dropdown',
  'optionlist',
  'button',
  'signature',
  'date',
  'image',
  'barcode',
];

/** Smallest size while resizing, in points (BentoPDF: 50 × 20 px; a
 *  checkbox or radio 12 px, kept square); a field turned a quarter
 *  (on a turned page) lies the other way */
export function minSize(
  type: FieldType,
  rotation = 0
): { width: number; height: number } {
  if (type === 'checkbox' || type === 'radio')
    return { width: 12 * PX, height: 12 * PX };
  return rotation === 90 || rotation === 270
    ? { width: 20 * PX, height: 50 * PX }
    : { width: 50 * PX, height: 20 * PX };
}

export const isSquare = (type: FieldType) =>
  type === 'checkbox' || type === 'radio';

/** Required and Read only are written for these types only */
export const takesRequired = (type: FieldType) =>
  ['text', 'checkbox', 'radio', 'dropdown', 'optionlist', 'date'].includes(
    type
  );

/** A barcode is drawn into the page, not a field: no tooltip, border or
 *  background */
export const takesLook = (type: FieldType) => type !== 'barcode';

export const IMAGE_PROMPT = 'Click to Upload Image';

/** A new field of this type, as BentoPDF's createField makes it */
export function newField(
  id: string,
  type: FieldType,
  counter: number,
  pageIndex: number,
  x: number,
  y: number,
  width = TYPES[type].width,
  height = TYPES[type].height
): PrepField {
  return {
    id,
    origin: 'new',
    type,
    x,
    y,
    width,
    height,
    name: `${type.charAt(0).toUpperCase() + type.slice(1)}_${counter}`,
    defaultValue: '',
    fontSize: 12,
    alignment: 'left',
    textColor: '#000000',
    required: false,
    readOnly: false,
    tooltip: '',
    combCells: 0,
    maxLength: 0,
    options:
      type === 'dropdown' || type === 'optionlist'
        ? ['Option 1', 'Option 2', 'Option 3']
        : undefined,
    checked: type === 'radio' || type === 'checkbox' ? false : undefined,
    exportValue: type === 'radio' || type === 'checkbox' ? 'Yes' : undefined,
    label:
      type === 'button'
        ? 'Button'
        : type === 'image'
          ? IMAGE_PROMPT
          : undefined,
    action: type === 'button' ? 'none' : undefined,
    jsScript: type === 'button' ? 'app.alert("Hello World!");' : undefined,
    visibilityAction: type === 'button' ? 'toggle' : undefined,
    dateFormat: type === 'date' ? 'mm/dd/yyyy' : undefined,
    pageIndex,
    multiline: type === 'text' ? false : undefined,
    borderColor: '#000000',
    hideBorder: false,
    transparentBackground: false,
    barcodeFormat: type === 'barcode' ? 'qrcode' : undefined,
    barcodeValue: type === 'barcode' ? 'https://example.com' : undefined,
  };
}

/** What a linked widget doesn't share with the others */
const OWN_KEYS = new Set<keyof PrepField>([
  'id',
  'x',
  'y',
  'width',
  'height',
  'pageIndex',
  'origin',
  'linkId',
]);

/** A linked widget's field-wide settings, copied to the others */
export function syncLinked(fields: PrepField[], from: PrepField): void {
  if (!from.linkId) return;
  for (const f of fields) {
    if (f === from || f.linkId !== from.linkId) continue;
    for (const [k, v] of Object.entries(from))
      if (!OWN_KEYS.has(k as keyof PrepField))
        (f as unknown as Record<string, unknown>)[k] = Array.isArray(v)
          ? [...v]
          : v && typeof v === 'object'
            ? structuredClone(v)
            : v;
  }
}

export const DATE_FORMATS = [
  'm/d',
  'm/d/yy',
  'm/d/yyyy',
  'mm/dd/yy',
  'mm/dd/yyyy',
  'mm/yy',
  'mm/yyyy',
  'd-mmm',
  'd-mmm-yy',
  'd-mmm-yyyy',
  'dd-mmm-yy',
  'dd-mmm-yyyy',
  'yy-mm-dd',
  'yyyy-mm-dd',
  'mmm-yy',
  'mmm-yyyy',
  'mmm d, yyyy',
  'mmmm-yy',
  'mmmm-yyyy',
  'mmmm d, yyyy',
  'dd/mm/yy',
  'dd/mm/yyyy',
  'yyyy/mm/dd',
  'dd.mm.yy',
  'dd.mm.yyyy',
  'm/d/yy h:MM tt',
  'm/d/yyyy h:MM tt',
  'm/d/yy HH:MM',
  'm/d/yyyy HH:MM',
  'yyyy-mm',
  'yyyy',
];

/** Today in a date format (BentoPDF's formatDateExample) */
export function formatDateExample(format: string, now = new Date()): string {
  const d = now.getDate();
  const dd = d.toString().padStart(2, '0');
  const m = now.getMonth() + 1;
  const mm = m.toString().padStart(2, '0');
  const yy = now.getFullYear().toString().slice(-2);
  const yyyy = now.getFullYear().toString();
  const h = now.getHours() % 12 || 12;
  const HH = now.getHours().toString().padStart(2, '0');
  const MM = now.getMinutes().toString().padStart(2, '0');
  const tt = now.getHours() >= 12 ? 'PM' : 'AM';
  const short = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const full = [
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
  return format
    .replace(/mmmm/g, full[now.getMonth()])
    .replace(/mmm/g, short[now.getMonth()])
    .replace(/mm/g, mm)
    .replace(/m/g, m.toString())
    .replace(/dddd/g, dd)
    .replace(/dd/g, dd)
    .replace(/d/g, d.toString())
    .replace(/yyyy/g, yyyy)
    .replace(/yy/g, yy)
    .replace(/HH/g, HH)
    .replace(/h/g, h.toString())
    .replace(/MM/g, MM)
    .replace(/tt/g, tt);
}

export const BARCODE_FORMATS: { value: string; label: string }[] = [
  { value: 'qrcode', label: 'QR Code' },
  { value: 'code128', label: 'Code 128' },
  { value: 'code39', label: 'Code 39' },
  { value: 'ean13', label: 'EAN-13' },
  { value: 'upca', label: 'UPC-A' },
  { value: 'datamatrix', label: 'DataMatrix' },
  { value: 'pdf417', label: 'PDF417' },
];

/** A value each format takes, put in when the format changes and the
 *  value was empty or the previous format's sample */
export const BARCODE_SAMPLES: Record<string, string> = {
  qrcode: 'https://example.com',
  code128: 'ABC-123',
  code39: 'ABC123',
  ean13: '590123412345',
  upca: '01234567890',
  datamatrix: 'https://example.com',
  pdf417: 'https://example.com',
};

export const BARCODE_HINTS: Record<string, string> = {
  qrcode: 'Any text, web address or data.',
  code128: 'ASCII characters (letters, numbers, symbols).',
  code39: 'Capital letters A–Z, digits 0–9, and - . $ / + % and space.',
  ean13: 'Exactly 12 or 13 digits.',
  upca: 'Exactly 11 or 12 digits.',
  datamatrix: 'Any text, web address or data.',
  pdf417: 'Any text, web address or data.',
};

/** Page sizes for a blank form, in points (pdf-lib's PageSizes) */
export const BLANK_SIZES: Record<string, [number, number]> = {
  letter: [612, 792],
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
  legal: [612, 1008],
  tabloid: [792, 1224],
  a3: [841.89, 1190.55],
};

/** A field type's usual fill colour (BentoPDF's export) */
export function defaultFill(type: FieldType): string {
  switch (type) {
    case 'button':
      return '#cccccc';
    case 'image':
      return '#e6e6e6';
    case 'signature':
      return '#f2f2f2';
    default:
      return '#ffffff';
  }
}

/** The fill a field is written with ('' for none) */
export const fillOf = (
  f: Pick<PrepField, 'type' | 'fillColor' | 'transparentBackground'>
): string =>
  f.transparentBackground ? '' : f.fillColor || defaultFill(f.type);

/** The field types whose text has a font, size and colour (Acrobat's
 *  Appearance ▸ Text) */
export const takesFont = (type: FieldType) =>
  [
    'text',
    'date',
    'dropdown',
    'optionlist',
    'button',
    'checkbox',
    'radio',
  ].includes(type);

/** "#rrggbb" → 0–1 channels (helpers.ts hexToRgb, which pulls in the
 *  tool page's UI with it) */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m
    ? {
        r: parseInt(m[1], 16) / 255,
        g: parseInt(m[2], 16) / 255,
        b: parseInt(m[3], 16) / 255,
      }
    : { r: 0, g: 0, b: 0 };
}

/** 0–1 channels (grey, RGB or CMYK, as PDFs give colours) → "#rrggbb" */
export function colorToHex(c: number[] | undefined, fallback: string): string {
  if (!c?.length) return fallback;
  let rgb: number[];
  if (c.length === 1) rgb = [c[0], c[0], c[0]];
  else if (c.length === 3) rgb = c;
  else if (c.length === 4) rgb = [0, 1, 2].map((i) => (1 - c[i]) * (1 - c[3]));
  else return fallback;
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}
