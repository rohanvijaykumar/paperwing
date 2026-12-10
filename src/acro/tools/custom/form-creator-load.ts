/**
 * Prepare a form: the document's own fields, read to be edited. BentoPDF's
 * extraction (form-creator-extraction.ts) does the reading, as is; what it
 * loses is then read here too (PLACEMENT.md, Prepare a form, bugs): font
 * size and colours, borders and backgrounds, button actions, image
 * buttons, date formats, checkbox export values, which radio is on, and a
 * field's other widgets (it kept only the first and deleted the rest).
 * Signed signature fields are left alone: writing them again would drop
 * the signature.
 */
import {
  PDFArray,
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFRawStream,
  PDFSignature,
  PDFString,
  PDFTextField,
  decodePDFRawStream,
  type PDFField,
  type PDFWidgetAnnotation,
} from 'pdf-lib';
import {
  extractExistingFields,
  resolveWidgetPageIndex,
} from '../../../js/logic/form-creator-extraction';
import {
  IMAGE_PROMPT,
  colorToHex,
  defaultFill,
  type PrepField,
} from './form-creator-model';
import {
  borderStyleOf,
  checkStyleFromChar,
  displayOf,
  fontOfDA,
  highlightOf,
} from './form-creator-look';
import {
  parseCalculate,
  parseFormat,
  parseValidate,
} from './form-creator-scripts';
import type { TabOrder } from './form-creator-build';
import { actionKeys, readKept } from './form-creator-actions';

export interface LoadedForm {
  fields: PrepField[];
  /** Names of the fields read (Apply takes them away and writes the list) */
  extracted: Set<string>;
  /** Names of the document's other fields: not to be used again */
  reserved: Set<string>;
  /** The document's radio groups (a new radio may join one) */
  radioGroups: Set<string>;
  /** For new fields' names (Text_7…) */
  counter: number;
  /** The calculated fields' names, in the form's calculation order */
  calcOrder: string[];
  /** The pages' tab order, when they all have the same (null: they
   *  differ) */
  tabOrder: TabOrder | null;
}

/** Text from a PDF string or stream (a JavaScript action's) */
function textOf(obj: unknown): string {
  try {
    if (obj instanceof PDFString || obj instanceof PDFHexString)
      return obj.decodeText();
    // (BentoPDF wrote its button scripts as names)
    if (obj instanceof PDFName) return obj.decodeText();
    if (obj instanceof PDFRawStream)
      return new TextDecoder('latin1').decode(decodePDFRawStream(obj).decode());
  } catch {
    /* unreadable */
  }
  return '';
}

/** A page's top left, as the viewer shows it (its crop box) */
function placeOf(
  pdfDoc: PDFDocument,
  widget: PDFWidgetAnnotation,
  pageIndex: number,
  border: number
): { x: number; y: number; width: number; height: number } {
  const page = pdfDoc.getPage(pageIndex);
  const box = page.getCropBox();
  const r = widget.getRectangle();
  const x1 = Math.min(r.x, r.x + r.width);
  const y1 = Math.min(r.y, r.y + r.height);
  // pdf-lib grows a field's box by half its border on each side when it
  // adds it (as written here): taken off, so a field read and written
  // again stays the same size
  const grow = border / 2;
  const width = Math.max(1, Math.abs(r.width) - 2 * grow);
  const height = Math.max(1, Math.abs(r.height) - 2 * grow);
  return {
    x: x1 + grow - box.x,
    y: box.y + box.height - (y1 + grow) - height,
    width,
    height,
  };
}

/** Font, size and text colour from a default appearance ("/Helv 12 Tf
 *  0 g"; 0: Auto) */
function readDA(
  pdfDoc: PDFDocument,
  da: string | undefined,
  f: PrepField,
  font = true
) {
  if (!da) return;
  const size = /(\d+(?:\.\d+)?)\s+Tf/.exec(da);
  if (size && Number(size[1]) > 0) f.fontSize = Math.round(Number(size[1]));
  if (size && Number(size[1]) === 0) f.autoSize = true;
  if (font) {
    const key = fontOfDA(da, (name) => baseFontOf(pdfDoc, name));
    if (key && key !== 'Helv') f.font = key;
  }
  const rgbM = /(\d*\.?\d+)\s+(\d*\.?\d+)\s+(\d*\.?\d+)\s+rg/.exec(da);
  const grey = /(\d*\.?\d+)\s+g(?![a-z])/.exec(da);
  if (rgbM)
    f.textColor = colorToHex(
      [Number(rgbM[1]), Number(rgbM[2]), Number(rgbM[3])],
      f.textColor
    );
  else if (grey) f.textColor = colorToHex([Number(grey[1])], f.textColor);
}

/** A font's /BaseFont, by the name it has in the form's resources */
function baseFontOf(pdfDoc: PDFDocument, name: string): string | undefined {
  const { context } = pdfDoc;
  const dr = context.lookupMaybe(
    pdfDoc.getForm().acroForm.dict.get(PDFName.of('DR')),
    PDFDict
  );
  const fonts = dr && context.lookupMaybe(dr.get(PDFName.of('Font')), PDFDict);
  const font =
    fonts && context.lookupMaybe(fonts.get(PDFName.of(name)), PDFDict);
  const base = font?.get(PDFName.of('BaseFont'));
  return base instanceof PDFName ? base.decodeText() : undefined;
}

/** What each widget has of its own (a field's other widgets can differ) */
const LOOK_KEYS = [
  'display',
  'rotation',
  'borderWidth',
  'borderStyle',
  'fillColor',
  'checkStyle',
  'highlight',
] as const;

/** A widget's line, flags, orientation and mark (Acrobat's General and
 *  Appearance, a checkbox's style, a button's behaviour) */
function readLook(widget: PDFWidgetAnnotation, f: PrepField) {
  for (const k of LOOK_KEYS) delete f[k];
  const mk = widget.getAppearanceCharacteristics();
  const flags = widget.dict.get(PDFName.of('F'));
  const display = displayOf(flags instanceof PDFNumber ? flags.asNumber() : 0);
  if (display !== 'visible') f.display = display;
  const r = (((mk?.getRotation() ?? 0) % 360) + 360) % 360;
  if (r === 90 || r === 180 || r === 270) f.rotation = r;
  const bs = widget.getBorderStyle();
  const w = bs?.getWidth();
  if (w !== undefined && w > 0 && w !== 1) f.borderWidth = w;
  const s = bs?.dict.get(PDFName.of('S'));
  const style = borderStyleOf(
    s instanceof PDFName ? s.decodeText() : undefined
  );
  if (style !== 'solid') f.borderStyle = style;
  const bg = mk?.getBackgroundColor();
  if (bg?.length) {
    const hex = colorToHex(bg, defaultFill(f.type));
    if (hex !== defaultFill(f.type)) f.fillColor = hex;
  }
  if (f.type === 'checkbox' || f.type === 'radio') {
    const ca = mk?.dict.get(PDFName.of('CA'));
    const ch =
      ca instanceof PDFString || ca instanceof PDFHexString
        ? ca.decodeText()
        : undefined;
    const style = checkStyleFromChar(ch);
    // (a radio button's usual mark is the circle, a checkbox's the check)
    if (style && style !== (f.type === 'radio' ? 'circle' : 'check'))
      f.checkStyle = style;
  }
  if (f.type === 'button') {
    const h = widget.dict.get(PDFName.of('H'));
    const hl = highlightOf(h instanceof PDFName ? h.decodeText() : undefined);
    if (hl !== 'invert') f.highlight = hl;
  }
}

/** A text field's and a choice's options (Acrobat's Options tab), and a
 *  choice's export values and what's selected */
function readOptions(pdfDoc: PDFDocument, field: PDFField, f: PrepField) {
  if (field instanceof PDFTextField) {
    if (field.isPassword()) f.password = true;
    if (!field.isScrollable()) f.noScroll = true;
    if (!field.isSpellChecked()) f.noSpellCheck = true;
    if (field.isFileSelector()) f.fileSelect = true;
    return;
  }
  if (!(field instanceof PDFDropdown) && !(field instanceof PDFOptionList))
    return;
  if (field.isSorted()) f.sortItems = true;
  if (field.isSelectOnClick()) f.commitOnChange = true;
  if (field instanceof PDFDropdown) {
    if (field.isEditable()) f.editable = true;
    if (!field.isSpellChecked()) f.noSpellCheck = true;
  } else if (field.isMultiselect()) f.multiSelect = true;
  // /Opt: each an option, or [export value, option shown]
  const { context } = pdfDoc;
  const opt = context.lookupMaybe(
    field.acroField.dict.get(PDFName.of('Opt')),
    PDFArray
  );
  const text = (o: unknown) =>
    o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';
  const options: string[] = [];
  const values: string[] = [];
  for (const item of opt?.asArray() ?? []) {
    const it = context.lookup(item);
    if (it instanceof PDFArray) {
      const v = text(context.lookup(it.get(0)));
      const shown = text(context.lookup(it.get(1))) || v;
      options.push(shown);
      values.push(v === shown ? '' : v);
    } else {
      options.push(text(it));
      values.push('');
    }
  }
  if (options.length) {
    f.options = options;
    f.optionValues = values.some(Boolean) ? values : undefined;
  }
  // What's selected: export values, as the options they stand for
  const shownOf = (v: string) => {
    const i = values.indexOf(v);
    return i >= 0 && values[i] ? options[i] : v;
  };
  const chosen = field.getSelected().map(shownOf);
  f.defaultValue = chosen[0] ?? '';
  if (f.multiSelect && chosen.length) f.selected = chosen;
}

/** What BentoPDF writes for a show or hide button */
const SHOW_HIDE =
  /^var f = this\.getField\("((?:[^"\\]|\\.)*)"\); if\(f\) f\.display = (display\.visible|display\.hidden|\(f\.display === display\.visible\) \? display\.hidden : display\.visible);$/;

function unescapeJs(s: string): string {
  return s.replace(/\\(.)/g, (_, c: string) =>
    c === 'r' ? '\r' : c === 'n' ? '\n' : c === '0' ? '\0' : c
  );
}

/** A button's action, as one of BentoPDF's choices */
function readButton(
  pdfDoc: PDFDocument,
  field: PDFField,
  widget: PDFWidgetAnnotation,
  f: PrepField
) {
  const mk = widget.getAppearanceCharacteristics();
  const caption = mk?.getCaptions().normal;
  const action =
    pdfDoc.context.lookupMaybe(widget.dict.get(PDFName.of('A')), PDFDict) ??
    pdfDoc.context.lookupMaybe(
      field.acroField.dict.get(PDFName.of('A')),
      PDFDict
    );
  f.label = caption || 'Button';
  f.action = 'none';
  // (a chain of actions isn't one of the choices: it's kept as it is)
  if (!action || action.get(PDFName.of('Next'))) return;
  const kind = action.get(PDFName.of('S'));
  const s = kind instanceof PDFName ? kind.decodeText() : '';
  if (s === 'ResetForm') f.action = 'reset';
  else if (s === 'URI') {
    f.action = 'url';
    f.actionUrl = textOf(action.lookup(PDFName.of('URI')));
  } else if (s === 'JavaScript') {
    const js = textOf(action.lookup(PDFName.of('JS'))).trim();
    const showHide = SHOW_HIDE.exec(js);
    if (/^print\(\);?$/.test(js)) f.action = 'print';
    else if (js.includes('buttonImportIcon')) {
      f.type = 'image';
      f.label = caption || IMAGE_PROMPT;
      f.action = undefined;
    } else if (showHide) {
      f.action = 'showHide';
      f.targetFieldName = unescapeJs(showHide[1]);
      f.visibilityAction =
        showHide[2] === 'display.visible'
          ? 'show'
          : showHide[2] === 'display.hidden'
            ? 'hide'
            : 'toggle';
    } else {
      f.action = 'js';
      f.jsScript = js;
    }
  }
  if (f.type === 'button') {
    f.jsScript ??= 'app.alert("Hello World!");';
    f.visibilityAction ??= 'toggle';
  }
}

/** The scripts a field's additional actions (/AA) run, by event */
function scriptsOf(
  pdfDoc: PDFDocument,
  field: PDFField
): Record<string, string> {
  const aa = pdfDoc.context.lookupMaybe(
    field.acroField.dict.get(PDFName.of('AA')),
    PDFDict
  );
  const out: Record<string, string> = {};
  for (const [key, value] of aa?.entries() ?? []) {
    const action = pdfDoc.context.lookupMaybe(value, PDFDict);
    const kind = action?.get(PDFName.of('S'));
    if (
      !action ||
      !(kind instanceof PDFName) ||
      kind.decodeText() !== 'JavaScript'
    )
      continue;
    out[key.decodeText()] = textOf(action.lookup(PDFName.of('JS')));
  }
  return out;
}

/** A field's Format, Validate and Calculate, from its scripts (a text
 *  field formatted as a date is a date field) */
function readScripts(pdfDoc: PDFDocument, field: PDFField, f: PrepField) {
  if (!(field instanceof PDFTextField) && !(field instanceof PDFDropdown))
    return;
  const { F, K, V, C } = scriptsOf(pdfDoc, field);
  const format = parseFormat(F, K);
  if (format.kind === 'date' && field instanceof PDFTextField) {
    f.type = 'date';
    f.dateFormat = format.pattern;
  } else if (format.kind !== 'none') f.format = format;
  const validate = parseValidate(V);
  if (validate.kind !== 'none') f.validate = validate;
  const calculate = parseCalculate(C);
  if (calculate.kind !== 'none') f.calculate = calculate;
}

/** What BentoPDF's extraction drops, read from the field and its widget */
function enrich(
  pdfDoc: PDFDocument,
  field: PDFField,
  widget: PDFWidgetAnnotation,
  f: PrepField
) {
  const mk = widget.getAppearanceCharacteristics();
  const bc = mk?.getBorderColor();
  const bg = mk?.getBackgroundColor();
  f.borderColor = colorToHex(bc, '#000000');
  // (no border colour, or a width of 0: no border drawn)
  f.hideBorder = !bc?.length || widget.getBorderStyle()?.getWidth() === 0;
  f.transparentBackground = !bg?.length;
  if (
    field instanceof PDFTextField ||
    field instanceof PDFDropdown ||
    field instanceof PDFOptionList ||
    field instanceof PDFButton ||
    field instanceof PDFCheckBox ||
    field instanceof PDFRadioGroup
  )
    readDA(
      pdfDoc,
      widget.getDefaultAppearance() ?? field.acroField.getDefaultAppearance(),
      f,
      !(field instanceof PDFCheckBox || field instanceof PDFRadioGroup)
    );
  readOptions(pdfDoc, field, f);
  readScripts(pdfDoc, field, f);
  if (field instanceof PDFButton) readButton(pdfDoc, field, widget, f);
  if (field instanceof PDFCheckBox)
    f.exportValue = widget.getOnValue()?.decodeText() || 'Yes';
  // (each of a checkbox's widgets can have its own export value: it's on
  // when the field's value is that one)
  if (field instanceof PDFRadioGroup || field instanceof PDFCheckBox) {
    const on = widget.getOnValue();
    // (by its appearance state, else the field's value)
    const v = field.acroField.dict.get(PDFName.of('V'));
    const state =
      widget.getAppearanceState() ?? (v instanceof PDFName ? v : undefined);
    f.checked = !!on && !!state && on === state;
  }
  readLook(widget, f);
}

/** The field's and this widget's actions, kept to be written back */
function keep(
  pdfDoc: PDFDocument,
  field: PDFField,
  widget: PDFWidgetAnnotation,
  f: PrepField
) {
  f.keptActions = {
    ...readKept(pdfDoc, field.acroField.dict, widget.dict),
    seen: actionKeys(f),
  };
}

/** How much pdf-lib grew the box by, writing its border (a signature's
 *  widget is written by hand, as it is) */
const grows = (f: PrepField) =>
  f.hideBorder || f.type === 'signature' ? 0 : f.borderWidth || 1;

const isSignedSignature = (field: PDFField) =>
  field instanceof PDFSignature && !!field.acroField.dict.get(PDFName.of('V'));

/** Reads the document's fields, each given an id by `nextId` */
export async function loadForm(
  bytes: ArrayBuffer,
  nextId: () => string
): Promise<LoadedForm> {
  const pdfDoc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = pdfDoc.getForm();
  const all = form.getFields();
  const names = new Set<string>();
  const radioGroups = new Set<string>();
  let counter = 0;
  for (const field of all) {
    const name = field.getName();
    names.add(name);
    if (field instanceof PDFRadioGroup) radioGroups.add(name);
    // New names start after the document's (Text_12 → Text_13…)
    const m = name.match(/([a-zA-Z]+)_(\d+)/);
    if (m && Number(m[2]) > counter) counter = Number(m[2]);
  }

  const result = extractExistingFields({
    pdfDoc,
    fieldCounterStart: counter,
    metrics: { pdfViewerOffset: { x: 0, y: 0 }, pdfViewerScale: 1 },
  });

  const fields: PrepField[] = [];
  /** Each field's widget, to put them in page order */
  const widgetRefs = new Map<string, string>();
  const extracted = new Set<string>();
  /** A radio group's widgets taken so far (they come in order) */
  const radioCursor = new Map<string, number>();
  let link = 0;
  for (const raw of result.fields) {
    const field = form.getFieldMaybe(raw.name);
    if (!field || isSignedSignature(field)) continue;
    const widgets = field.acroField.getWidgets();
    const f: PrepField = { ...raw, id: nextId(), origin: 'doc' };
    let widget: PDFWidgetAnnotation | undefined;
    if (field instanceof PDFRadioGroup) {
      // (the extraction skips widgets it can't find a page for)
      let i = radioCursor.get(raw.name) ?? 0;
      while (
        i < widgets.length &&
        resolveWidgetPageIndex(pdfDoc, widgets[i]) === null
      )
        i++;
      widget = widgets[i];
      radioCursor.set(raw.name, i + 1);
    } else {
      widget = widgets[0];
    }
    if (!widget) continue;
    const ref = pdfDoc.context.getObjectRef(widget.dict);
    if (ref) widgetRefs.set(f.id, String(ref));
    enrich(pdfDoc, field, widget, f);
    keep(pdfDoc, field, widget, f);
    Object.assign(f, placeOf(pdfDoc, widget, f.pageIndex, grows(f)));
    fields.push(f);
    extracted.add(raw.name);

    // Its other widgets: the same field, shown elsewhere
    if (!(field instanceof PDFRadioGroup) && widgets.length > 1) {
      f.linkId = `link${++link}`;
      for (const other of widgets.slice(1)) {
        const page = resolveWidgetPageIndex(pdfDoc, other);
        if (page === null) continue;
        const copy: PrepField = {
          ...f,
          options: f.options ? [...f.options] : undefined,
          id: nextId(),
          pageIndex: page,
        };
        const look = { ...copy };
        enrich(pdfDoc, field, other, look);
        // (each widget has its own border and background)
        copy.borderColor = look.borderColor;
        copy.hideBorder = look.hideBorder;
        copy.transparentBackground = look.transparentBackground;
        copy.exportValue = look.exportValue;
        copy.checked = look.checked;
        for (const k of LOOK_KEYS)
          (copy as unknown as Record<string, unknown>)[k] = look[k];
        keep(pdfDoc, field, other, copy);
        Object.assign(copy, placeOf(pdfDoc, other, page, grows(copy)));
        const otherRef = pdfDoc.context.getObjectRef(other.dict);
        if (otherRef) widgetRefs.set(copy.id, String(otherRef));
        fields.push(copy);
      }
    }
  }

  // A button's Show or hide target, by the field it names
  for (const f of fields)
    if (f.action === 'showHide' && f.targetFieldName)
      f.targetFieldId = fields.find(
        (t) => t.name === f.targetFieldName && t !== f
      )?.id;

  // In each page's widget order (its tab order when ordered manually):
  // Apply writes them back in this order
  const annotIndex = new Map<string, number>();
  for (const page of pdfDoc.getPages())
    page.node
      .Annots()
      ?.asArray()
      .forEach((ref, i) => annotIndex.set(String(ref), i));
  const at = (f: PrepField) => {
    const ref = widgetRefs.get(f.id);
    return ref ? (annotIndex.get(ref) ?? Infinity) : Infinity;
  };
  const sorted = fields
    .map((f, i) => ({ f, i }))
    .sort(
      (a, b) => a.f.pageIndex - b.f.pageIndex || at(a.f) - at(b.f) || a.i - b.i
    )
    .map((x) => x.f);

  // The calculation order, by name
  const calcOrder: string[] = [];
  const co = pdfDoc.context.lookupMaybe(
    form.acroForm.dict.get(PDFName.of('CO')),
    PDFArray
  );
  for (const ref of co?.asArray() ?? []) {
    const field = all.find((x) => x.ref === ref);
    if (field && !calcOrder.includes(field.getName()))
      calcOrder.push(field.getName());
  }

  // The pages' tab order
  const orders = pdfDoc.getPages().map((p) => {
    const tabs = p.node.get(PDFName.of('Tabs'));
    const v = tabs instanceof PDFName ? tabs.decodeText() : '';
    return (['R', 'C', 'S', 'W'].includes(v) ? v : '') as TabOrder;
  });
  const tabOrder = orders.every((o) => o === orders[0])
    ? (orders[0] ?? '')
    : null;

  const reserved = new Set([...names].filter((n) => !extracted.has(n)));
  return {
    fields: sorted,
    extracted,
    reserved,
    radioGroups,
    counter: result.nextFieldCounter,
    calcOrder,
    tabOrder,
  };
}
