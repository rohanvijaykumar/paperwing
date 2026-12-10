/**
 * Prepare a form: writing the fields into a PDF. Lifted from the Download
 * button of BentoPDF's tool (src/js/logic/form-creator.ts, its downloadBtn
 * handler), which is tangled with the page's DOM: the same pdf-lib calls,
 * actions and appearances, field by field. What changed:
 * - fields come in PDF points from the page's top left (not canvas pixels)
 * - the document's metadata is left alone (BentoPDF set Title "Fillable
 *   Form", Author "BentoPDF" and Language "en-US" on every save)
 * - "Selected option: None" selects nothing (BentoPDF selected the first)
 * - button scripts are written as text (BentoPDF's became PDF names, which
 *   viewers don't run)
 * - a field read from the document keeps its checkbox export value, and
 *   one shown in several places (linked widgets) is written once with all
 *   its widgets
 * - a field read from the document keeps its actions: those Paperwing
 *   has no settings for, and those it does while they're left alone, are
 *   copied back as they were (form-creator-actions.ts); BentoPDF wrote
 *   each field anew, without them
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
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFString,
  PDFTextField,
  StandardFonts,
  TextAlignment,
  defaultButtonAppearanceProvider,
  defaultDropdownAppearanceProvider,
  defaultOptionListAppearanceProvider,
  defaultTextFieldAppearanceProvider,
  rgb,
  type PDFField,
  type PDFFont,
  type PDFPage,
  type PDFWidgetAnnotation,
} from 'pdf-lib';
import type { FormField } from '@/types';
import {
  FONTS,
  fillOf,
  hexToRgb,
  type FieldExtras,
} from './form-creator-model';
import {
  addFontResources,
  borderWidthOf,
  checkAppearance,
  defaultAppearance,
  framed,
  writeWidgetLook,
} from './form-creator-look';
import {
  calculateScript,
  formatScripts,
  validateScript,
  type FieldCalculate,
  type FieldFormat,
  type FieldValidate,
} from './form-creator-scripts';
import {
  writeFieldAA,
  writeWidgetActions,
  type KeptActions,
} from './form-creator-actions';

export type BuildField = FormField &
  FieldExtras & {
    /** Widgets of one field: written as one field with several widgets */
    linkId?: string;
    format?: FieldFormat;
    validate?: FieldValidate;
    calculate?: FieldCalculate;
    keptActions?: KeptActions;
  };

/** A page's tab order (/Tabs): by row, by column, by structure, manually
 *  (the widgets' order), or '' for unspecified */
export type TabOrder = 'R' | 'C' | 'S' | 'W' | '';

export interface BuildOptions {
  /** The calculated fields' names, in the order they're worked out (the
   *  form's /CO); undefined leaves it as it was */
  calcOrder?: string[];
  /** Every page's tab order; undefined leaves each page's as it was */
  tabOrder?: TabOrder;
}

/** A script as a PDF string: literal (escaped) when it's plain ASCII, as
 *  Acrobat writes them, else UTF-16 (pdf-lib writes literals unescaped) */
export function scriptString(js: string): PDFString | PDFHexString {
  return /^[\x20-\x7e\t\r\n]*$/.test(js)
    ? PDFString.of(
        js
          .replace(/\\/g, '\\\\')
          .replace(/\(/g, '\\(')
          .replace(/\)/g, '\\)')
          .replace(/\r/g, '\\r')
      )
    : PDFHexString.fromText(js);
}

function jsAction(pdfDoc: PDFDocument, js: string): PDFDict {
  return pdfDoc.context.obj({
    Type: 'Action',
    S: 'JavaScript',
    JS: scriptString(js),
  }) as PDFDict;
}

/** The field's additional actions (/AA), as Acrobat keeps them: its
 *  Format, Validate and Calculate scripts, and the actions read from the
 *  document copied back (form-creator-actions.ts) */
function writeActions(pdfDoc: PDFDocument, dict: PDFDict, field: BuildField) {
  writeFieldAA(
    pdfDoc,
    dict,
    field,
    () => {
      const format: FieldFormat | undefined =
        field.type === 'date'
          ? { kind: 'date', pattern: field.dateFormat || 'mm/dd/yyyy' }
          : field.format;
      return {
        ...formatScripts(format ?? { kind: 'none' }),
        V: validateScript(field.validate ?? { kind: 'none' }),
        C: calculateScript(field.calculate ?? { kind: 'none' }),
      };
    },
    (js) => jsAction(pdfDoc, js)
  );
}

type Bwip = typeof import('bwip-js/browser');
let bwipLoad: Promise<Bwip> | null = null;

/** bwip-js, loaded when first needed (it's large) */
export function loadBwip(): Promise<Bwip> {
  bwipLoad ??= import('bwip-js/browser');
  bwipLoad.catch((): void => {
    bwipLoad = null;
  });
  return bwipLoad;
}

/** A barcode as a canvas (null: the value doesn't fit the format) */
export function drawBarcode(
  bwip: Bwip,
  format: string,
  value: string,
  scale: number
): HTMLCanvasElement | null {
  try {
    const canvas = document.createElement('canvas');
    bwip.toCanvas(canvas, {
      bcid: format || 'qrcode',
      text: value,
      scale,
      includetext: format !== 'qrcode' && format !== 'datamatrix',
    });
    return canvas;
  } catch {
    return null;
  }
}

/** pdf-lib's fill option for a field's fill colour (none: no fill) */
function background(field: BuildField) {
  const hex = fillOf(field);
  if (!hex) return { backgroundColor: undefined };
  const c = hexToRgb(hex);
  return { backgroundColor: rgb(c.r, c.g, c.b) };
}

/** A field with no fill: no /MK /BG (pdf-lib's addToPage puts one in) */
function clearBackground(
  field: BuildField,
  widgetDict: PDFDict,
  pdfDoc: PDFDocument
) {
  const mk = pdfDoc.context.lookupMaybe(
    widgetDict.get(PDFName.of('MK')),
    PDFDict
  );
  widgetDict.delete(PDFName.of('BG'));
  if (!fillOf(field)) mk?.delete(PDFName.of('BG'));
}

/** A checkbox's "on" state under another name than pdf-lib's "Yes" */
function renameOnState(widgetDict: PDFDict, pdfDoc: PDFDocument, to: string) {
  const ap = pdfDoc.context.lookupMaybe(
    widgetDict.get(PDFName.of('AP')),
    PDFDict
  );
  if (!ap) return;
  for (const kind of ['N', 'D']) {
    const states = pdfDoc.context.lookupMaybe(
      ap.get(PDFName.of(kind)),
      PDFDict
    );
    const on = states?.get(PDFName.of('Yes'));
    if (!states || !on) continue;
    states.delete(PDFName.of('Yes'));
    states.set(PDFName.of(to), on);
  }
}

/**
 * Takes a field and its widgets out of the document. pdf-lib's removeField
 * needs each widget to have an appearance, which the signature fields
 * BentoPDF writes don't: those are taken out by hand (BentoPDF failed
 * there, and then had two fields of the same name).
 */
function removeField(pdfDoc: PDFDocument, field: PDFField) {
  try {
    pdfDoc.getForm().removeField(field);
    return;
  } catch {
    /* by hand, below */
  }
  const { context } = pdfDoc;
  const refs = field.acroField
    .getWidgets()
    .map((w) => context.getObjectRef(w.dict))
    .filter((r): r is PDFRef => !!r);
  refs.push(field.ref);
  for (const page of pdfDoc.getPages())
    for (const ref of refs) page.node.removeAnnot(ref);
  try {
    pdfDoc.getForm().acroForm.removeField(field.acroField);
  } catch {
    /* not listed */
  }
  for (const ref of refs) context.delete(ref);
}

/** The button action BentoPDF writes for each choice */
function buttonAction(
  field: FormField,
  pdfDoc: PDFDocument
): PDFDict | undefined {
  if (field.action === 'reset')
    return pdfDoc.context.obj({ Type: 'Action', S: 'ResetForm' });
  if (field.action === 'print')
    return pdfDoc.context.obj({
      Type: 'Action',
      S: 'JavaScript',
      JS: scriptString('print();'),
    });
  if (field.action === 'url' && field.actionUrl) {
    let url = field.actionUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://'))
      url = 'https://' + url;
    try {
      url = encodeURI(url);
    } catch (e) {
      console.warn('Failed to encode URL:', e);
    }
    return pdfDoc.context.obj({
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(url),
    });
  }
  if (field.action === 'js' && field.jsScript)
    return pdfDoc.context.obj({
      Type: 'Action',
      S: 'JavaScript',
      JS: scriptString(field.jsScript),
    });
  if (field.action === 'showHide' && field.targetFieldName) {
    const target = field.targetFieldName
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\0/g, '\\0');
    let script: string;
    if (field.visibilityAction === 'show')
      script = `var f = this.getField("${target}"); if(f) f.display = display.visible;`;
    else if (field.visibilityAction === 'hide')
      script = `var f = this.getField("${target}"); if(f) f.display = display.hidden;`;
    else
      script = `var f = this.getField("${target}"); if(f) f.display = (f.display === display.visible) ? display.hidden : display.visible;`;
    return pdfDoc.context.obj({
      Type: 'Action',
      S: 'JavaScript',
      JS: scriptString(script),
    });
  }
  return undefined;
}

/** The options a dropdown or list starts with selected (as shown) */
export function chosenOf(f: BuildField): string[] {
  const options = f.options ?? [];
  if (f.type === 'optionlist' && f.multiSelect && f.selected?.length)
    return f.selected.filter((o) => options.includes(o));
  return f.defaultValue && options.includes(f.defaultValue)
    ? [f.defaultValue]
    : [];
}

/** An option's export value (the option itself unless one was given) */
export const exportOf = (f: BuildField, i: number): string =>
  f.optionValues?.[i] || (f.options ?? [])[i] || '';

/** A dropdown's or list's options (/Opt): plain, or [export, shown]
 *  pairs when they have export values, as Acrobat writes them */
function writeOptions(pdfDoc: PDFDocument, dict: PDFDict, f: BuildField) {
  const options = f.options ?? [];
  const items = options.map((o, i) => {
    const value = exportOf(f, i);
    return value !== o
      ? pdfDoc.context.obj([
          PDFHexString.fromText(value),
          PDFHexString.fromText(o),
        ])
      : PDFHexString.fromText(o);
  });
  if (items.length) dict.set(PDFName.of('Opt'), pdfDoc.context.obj(items));
  else dict.delete(PDFName.of('Opt'));
}

/**
 * Each field's look, once they're all written: its default appearance
 * (font, size, colour) and the fonts in the form's resources, and every
 * widget's appearance drawn again with its line style, fill, orientation
 * and mark. A value a standard font can't show (Devanagari, Chinese…)
 * is left for the viewer to draw (/NeedAppearances).
 */
async function writeLooks(
  pdfDoc: PDFDocument,
  made: Map<PDFField, BuildField>,
  looks: Map<PDFDict, BuildField>,
  fontFor: (key: string | undefined) => Promise<PDFFont>
) {
  const used = new Set<string>();
  let needAppearances = false;
  const lookOf = (w: PDFWidgetAnnotation, f: BuildField) =>
    looks.get(w.dict) ?? f;
  for (const [pdf, f] of made) {
    const da = defaultAppearance(f);
    const setDA = () => {
      pdf.acroField.setDefaultAppearance(da);
      for (const w of pdf.acroField.getWidgets())
        w.dict.delete(PDFName.of('DA'));
    };
    used.add(/^\/(\S+)/.exec(da)?.[1] ?? 'Helv');
    setDA();
    try {
      if (pdf instanceof PDFCheckBox || pdf instanceof PDFRadioGroup) {
        const provider = (_: unknown, w: PDFWidgetAnnotation) =>
          checkAppearance(w, lookOf(w, f));
        if (pdf instanceof PDFCheckBox) pdf.updateAppearances(provider);
        else pdf.updateAppearances(provider);
      } else {
        const font = await fontFor(f.font);
        if (pdf instanceof PDFTextField) {
          try {
            pdf.updateAppearances(font, (field, w, ft) =>
              framed(w, lookOf(w, f), () =>
                defaultTextFieldAppearanceProvider(field, w, ft)
              )
            );
          } catch {
            // A value the font can't show: drawn without it, the viewer
            // draws it
            const text = pdf.acroField.dict.get(PDFName.of('V'));
            pdf.acroField.dict.delete(PDFName.of('V'));
            pdf.updateAppearances(font, (field, w, ft) =>
              framed(w, lookOf(w, f), () =>
                defaultTextFieldAppearanceProvider(field, w, ft)
              )
            );
            if (text) pdf.acroField.dict.set(PDFName.of('V'), text);
            needAppearances = true;
          }
        } else if (pdf instanceof PDFDropdown) {
          pdf.updateAppearances(font, (field, w, ft) =>
            framed(w, lookOf(w, f), () =>
              defaultDropdownAppearanceProvider(field, w, ft)
            )
          );
        } else if (pdf instanceof PDFOptionList) {
          pdf.updateAppearances(font, (field, w, ft) =>
            framed(w, lookOf(w, f), () =>
              defaultOptionListAppearanceProvider(field, w, ft)
            )
          );
        } else if (pdf instanceof PDFButton) {
          pdf.updateAppearances(font, (field, w, ft) =>
            framed(w, lookOf(w, f), () =>
              defaultButtonAppearanceProvider(field, w, ft)
            )
          );
        }
      }
    } catch (err) {
      console.warn(`Couldn't draw the field "${f.name}":`, err);
      needAppearances = true;
    }
    // (pdf-lib's drawing writes its own default appearance: Acrobat's put
    // back, Auto staying Auto)
    setDA();
    // A dropdown's or list's value is its export value
    if (
      (pdf instanceof PDFDropdown || pdf instanceof PDFOptionList) &&
      f.optionValues?.some(Boolean)
    ) {
      const chosen = chosenOf(f);
      const values = chosen.map((c) =>
        PDFHexString.fromText(exportOf(f, (f.options ?? []).indexOf(c)))
      );
      if (values.length)
        pdf.acroField.dict.set(
          PDFName.of('V'),
          values.length === 1 ? values[0] : pdfDoc.context.obj(values)
        );
    }
  }
  addFontResources(pdfDoc, used);
  if (needAppearances)
    pdfDoc
      .getForm()
      .acroForm.dict.set(
        PDFName.of('NeedAppearances'),
        pdfDoc.context.obj(true)
      );
}

/**
 * Writes `fields` into the PDF, after taking away the fields named in
 * `replace` (the ones read from it to be edited). Returns the new PDF.
 */
export async function buildForm(
  pdfBytes: ArrayBuffer,
  fields: BuildField[],
  replace: Iterable<string> = [],
  options: BuildOptions = {}
): Promise<ArrayBuffer> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const form = pdfDoc.getForm();
  const replaced = [...replace];

  for (const fieldName of replaced) {
    try {
      const existing = form.getFieldMaybe(fieldName);
      if (existing) removeField(pdfDoc, existing);
    } catch (e) {
      console.warn(`Failed to remove existing field "${fieldName}":`, e);
    }
  }

  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  /** The standard fonts the fields use, embedded once each */
  const fonts = new Map<string, PDFFont>([['Helv', helveticaFont]]);
  const fontFor = async (key: string | undefined) => {
    const k = key && FONTS.some((x) => x.value === key) ? key : 'Helv';
    let font = fonts.get(k);
    if (!font) {
      const base = FONTS.find((x) => x.value === k)!.base;
      font = await pdfDoc.embedFont(base as StandardFonts);
      fonts.set(k, font);
    }
    return font;
  };
  const radioGroups = new Map<string, PDFRadioGroup>();
  /** Linked widgets: their field, made by the first of them */
  const linked = new Map<string, PDFField | PDFDict>();
  /** Each widget written and the field it was written from (its look) */
  const looks = new Map<PDFDict, BuildField>();
  /** Each field written, with what it was written from (its first
   *  widget's settings: the field's own) */
  const made = new Map<PDFField, BuildField>();
  const bwip = fields.some((f) => f.type === 'barcode' && f.barcodeValue)
    ? await loadBwip()
    : null;

  for (const field of fields) {
    if (field.pageIndex < 0 || field.pageIndex >= pdfDoc.getPageCount())
      continue;
    const pdfPage: PDFPage = pdfDoc.getPage(field.pageIndex);
    // (from the top left of the page as shown: its crop box)
    const box = pdfPage.getCropBox();
    const x = box.x + field.x;
    const y = box.y + box.height - field.y - field.height;
    const width = field.width;
    const height = field.height;
    const borderRgb = hexToRgb(field.borderColor || '#000000');
    const look = {
      x,
      y,
      width,
      height,
      borderWidth: borderWidthOf(field),
      borderColor: rgb(borderRgb.r, borderRgb.g, borderRgb.b),
      ...background(field),
    };
    const linkKey = field.linkId ? `${field.linkId}\n${field.name}` : '';
    const earlier = linkKey ? linked.get(linkKey) : undefined;
    // The widget this field adds, once added
    const lastWidget = (f: PDFField) => {
      const widgets = f.acroField.getWidgets();
      return widgets[widgets.length - 1];
    };
    const tooltip = (f: PDFField) => {
      const w = lastWidget(f);
      if (!w) return;
      if (field.tooltip) {
        w.dict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
        // (a field's tooltip is the field's: where Acrobat reads it)
        f.acroField.dict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
      }
      clearBackground(field, w.dict, pdfDoc);
      writeWidgetLook(pdfDoc, w.dict, field);
      looks.set(w.dict, field);
      if (!made.has(f)) made.set(f, field);
      // (a widget's own events go on it, as Acrobat keeps them)
      writeWidgetActions(pdfDoc, w.dict, field);
    };

    if (field.type === 'text') {
      const rgbColor = hexToRgb(field.textColor);
      const textField = earlier
        ? form.getTextField(field.name)
        : form.createTextField(field.name);
      textField.addToPage(pdfPage, {
        ...look,
        textColor: rgb(rgbColor.r, rgbColor.g, rgbColor.b),
      });
      if (!earlier) {
        if (field.combCells > 0) {
          textField.setMaxLength(field.combCells);
          textField.enableCombing();
        } else if (field.maxLength > 0) {
          textField.setMaxLength(field.maxLength);
        }
        textField.setText(
          field.combCells > 0 || field.maxLength > 0
            ? field.defaultValue.slice(0, field.combCells || field.maxLength)
            : field.defaultValue
        );
        if (field.alignment === 'center')
          textField.setAlignment(TextAlignment.Center);
        else if (field.alignment === 'right')
          textField.setAlignment(TextAlignment.Right);
        else textField.setAlignment(TextAlignment.Left);
        if (!field.multiline) textField.disableMultiline();
        else textField.enableMultiline();
        if (field.password) textField.enablePassword();
        if (field.noScroll) textField.disableScrolling();
        if (field.noSpellCheck) textField.disableSpellChecking();
        if (field.fileSelect) textField.enableFileSelection();
        if (field.required) textField.enableRequired();
        if (field.readOnly) textField.enableReadOnly();
        writeActions(pdfDoc, textField.acroField.dict, field);
      }
      tooltip(textField);
      if (linkKey) linked.set(linkKey, textField);
    } else if (field.type === 'checkbox') {
      const checkBox = earlier
        ? form.getCheckBox(field.name)
        : form.createCheckBox(field.name);
      checkBox.addToPage(pdfPage, look);
      const exportValue = field.exportValue || 'Yes';
      if (exportValue !== 'Yes')
        renameOnState(lastWidget(checkBox).dict, pdfDoc, exportValue);
      // (on as its own export value: boxes of one name can differ)
      if (field.checked) checkBox.acroField.setValue(PDFName.of(exportValue));
      if (!earlier) {
        if (field.required) checkBox.enableRequired();
        if (field.readOnly) checkBox.enableReadOnly();
        writeActions(pdfDoc, checkBox.acroField.dict, field);
      }
      tooltip(checkBox);
      if (linkKey) linked.set(linkKey, checkBox);
    } else if (field.type === 'radio') {
      const groupName = field.name;
      let radioGroup = radioGroups.get(groupName);
      if (!radioGroup) {
        const existing = form.getFieldMaybe(groupName);
        radioGroup =
          existing instanceof PDFRadioGroup
            ? existing
            : form.createRadioGroup(groupName);
        radioGroups.set(groupName, radioGroup);
        if (!(existing instanceof PDFRadioGroup))
          writeActions(pdfDoc, radioGroup.acroField.dict, field);
      }
      radioGroup.addOptionToPage(field.exportValue || 'Yes', pdfPage, look);
      if (field.checked) radioGroup.select(field.exportValue || 'Yes');
      if (field.required) radioGroup.enableRequired();
      if (field.readOnly) radioGroup.enableReadOnly();
      tooltip(radioGroup);
    } else if (field.type === 'dropdown' || field.type === 'optionlist') {
      const choice = earlier
        ? field.type === 'dropdown'
          ? form.getDropdown(field.name)
          : form.getOptionList(field.name)
        : field.type === 'dropdown'
          ? form.createDropdown(field.name)
          : form.createOptionList(field.name);
      choice.addToPage(pdfPage, look);
      if (!earlier) {
        if (choice instanceof PDFDropdown) {
          if (field.editable) choice.enableEditing();
          if (field.noSpellCheck) choice.disableSpellChecking();
        } else if (field.multiSelect) choice.enableMultiselect();
        if (field.sortItems) choice.enableSorting();
        if (field.commitOnChange) choice.enableSelectOnClick();
        writeOptions(pdfDoc, choice.acroField.dict, field);
        // (chosen by what's shown, for pdf-lib's drawing of it; the value
        // is the export value, put in once it's drawn)
        const chosen = chosenOf(field);
        if (chosen.length)
          choice.select(
            choice instanceof PDFOptionList ? chosen : chosen[0],
            false
          );
        if (field.required) choice.enableRequired();
        if (field.readOnly) choice.enableReadOnly();
        writeActions(pdfDoc, choice.acroField.dict, field);
      }
      tooltip(choice);
      if (linkKey) linked.set(linkKey, choice);
    } else if (field.type === 'button' || field.type === 'image') {
      const isImage = field.type === 'image';
      const button = earlier
        ? form.getButton(field.name)
        : form.createButton(field.name);
      button.addToPage(
        field.label || (isImage ? 'Click to Upload Image' : 'Button'),
        pdfPage,
        look
      );
      if (!earlier) writeActions(pdfDoc, button.acroField.dict, field);
      const widget = lastWidget(button);
      if (isImage) {
        // Clicking it picks an image, which replaces the prompt
        widget.dict.set(
          PDFName.of('A'),
          pdfDoc.context.obj({
            Type: 'Action',
            S: 'JavaScript',
            JS: PDFString.of('event.target.buttonImportIcon();'),
          })
        );
        // (its prompt kept as the caption, and its own border colour:
        // BentoPDF's black border and no caption left the field blank)
        const mkDict = pdfDoc.context.obj({
          TP: 1,
          IF: { SW: PDFName.of('A'), S: PDFName.of('A'), FB: true },
          CA: PDFString.of(field.label || 'Click to Upload Image'),
        });
        if (!field.hideBorder)
          mkDict.set(
            PDFName.of('BC'),
            pdfDoc.context.obj([borderRgb.r, borderRgb.g, borderRgb.b])
          );
        const fillHex = fillOf(field);
        if (fillHex) {
          const c = hexToRgb(fillHex);
          mkDict.set(PDFName.of('BG'), pdfDoc.context.obj([c.r, c.g, c.b]));
        }
        widget.dict.set(PDFName.of('MK'), mkDict);
      } else if (field.action && field.action !== 'none') {
        const action = buttonAction(field, pdfDoc);
        if (action) widget.dict.set(PDFName.of('A'), action);
      }
      tooltip(button);
      if (linkKey) linked.set(linkKey, button);
    } else if (field.type === 'date') {
      const rgbColor = hexToRgb(field.textColor || '#000000');
      const dateField = earlier
        ? form.getTextField(field.name)
        : form.createTextField(field.name);
      dateField.addToPage(pdfPage, {
        ...look,
        textColor: rgb(rgbColor.r, rgbColor.g, rgbColor.b),
      });
      if (!earlier) {
        if (field.defaultValue) dateField.setText(field.defaultValue);
        if (field.alignment === 'center')
          dateField.setAlignment(TextAlignment.Center);
        else if (field.alignment === 'right')
          dateField.setAlignment(TextAlignment.Right);
        // Its format and keystroke actions (and any check or
        // calculation), on the field
        writeActions(pdfDoc, dateField.acroField.dict, field);
        if (field.required) dateField.enableRequired();
        if (field.readOnly) dateField.enableReadOnly();
      }
      tooltip(dateField);
      if (linkKey) linked.set(linkKey, dateField);
    } else if (field.type === 'signature') {
      const context = pdfDoc.context;
      let sigDict = earlier instanceof PDFDict ? earlier : undefined;
      let sigRef = sigDict ? context.getObjectRef(sigDict) : undefined;
      if (!sigDict || !sigRef) {
        sigDict = context.obj({
          FT: PDFName.of('Sig'),
          T: PDFString.of(field.name),
          Kids: [],
        }) as PDFDict;
        sigRef = context.register(sigDict);
        form.acroForm.addField(sigRef);
        writeActions(pdfDoc, sigDict, field);
        if (field.tooltip)
          sigDict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
        if (field.readOnly || field.required)
          sigDict.set(
            PDFName.of('Ff'),
            context.obj((field.readOnly ? 1 : 0) | (field.required ? 2 : 0))
          );
        if (linkKey) linked.set(linkKey, sigDict);
      }
      // (its box as it is: pdf-lib doesn't write it, so doesn't grow it)
      const widgetDict = context.obj({
        Type: PDFName.of('Annot'),
        Subtype: PDFName.of('Widget'),
        Rect: [x, y, x + width, y + height],
        F: 4,
        P: pdfPage.ref,
        Parent: sigRef,
      }) as PDFDict;
      const mk = context.obj({}) as PDFDict;
      if (!field.hideBorder)
        mk.set(
          PDFName.of('BC'),
          context.obj([borderRgb.r, borderRgb.g, borderRgb.b])
        );
      const fillHex = fillOf(field);
      if (fillHex) {
        const c = hexToRgb(fillHex);
        mk.set(PDFName.of('BG'), context.obj([c.r, c.g, c.b]));
      }
      widgetDict.set(PDFName.of('MK'), mk);
      writeWidgetLook(pdfDoc, widgetDict, field);
      const widgetRef = context.register(widgetDict);
      (sigDict.get(PDFName.of('Kids')) as PDFArray).push(widgetRef);
      pdfPage.node.addAnnot(widgetRef);
      if (field.tooltip)
        widgetDict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
      writeWidgetActions(pdfDoc, widgetDict, field);
    } else if (field.type === 'barcode') {
      if (field.barcodeValue && bwip) {
        const canvas = drawBarcode(
          bwip,
          field.barcodeFormat || 'qrcode',
          field.barcodeValue,
          3
        );
        if (canvas) {
          const base64 = canvas.toDataURL('image/png').split(',')[1];
          const pngBytes = Uint8Array.from(atob(base64), (c) =>
            c.charCodeAt(0)
          );
          const pngImage = await pdfDoc.embedPng(pngBytes);
          pdfPage.drawImage(pngImage, { x, y, width, height });
        } else {
          console.warn(
            'Failed to generate barcode for field:',
            String(field.name).replace(/[\r\n]+/g, ' ')
          );
        }
      }
    }
  }

  await writeLooks(pdfDoc, made, looks, fontFor);

  if (options.calcOrder) writeCalcOrder(pdfDoc, options.calcOrder, replaced);
  if (options.tabOrder !== undefined)
    for (const page of pdfDoc.getPages())
      if (options.tabOrder)
        page.node.set(PDFName.of('Tabs'), PDFName.of(options.tabOrder));
      else page.node.delete(PDFName.of('Tabs'));

  // (the document's other fields, if any lack an appearance)
  form.updateFieldAppearances(helveticaFont);
  const out = await pdfDoc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/**
 * The form's calculation order (/CO): the fields that weren't written
 * again first, as they were, then `names` in order. Only fields with a
 * calculation are listed (Acrobat's "Set field calculation order").
 */
function writeCalcOrder(
  pdfDoc: PDFDocument,
  names: string[],
  replaced: Iterable<string>
) {
  const acro = pdfDoc.getForm().acroForm.dict;
  const { context } = pdfDoc;
  const gone = new Set(replaced);
  const refs: PDFRef[] = [];
  const seen = new Set<string>();
  const old = context.lookupMaybe(acro.get(PDFName.of('CO')), PDFArray);
  for (const r of old?.asArray() ?? []) {
    if (!(r instanceof PDFRef) || !context.lookup(r)) continue;
    const field = pdfDoc
      .getForm()
      .getFields()
      .find((f) => f.ref === r);
    // (a field written again is placed by `names`)
    if (!field || gone.has(field.getName()) || names.includes(field.getName()))
      continue;
    refs.push(r);
    seen.add(r.toString());
  }
  for (const name of names) {
    const field = pdfDoc.getForm().getFieldMaybe(name);
    if (!field || seen.has(field.ref.toString())) continue;
    refs.push(field.ref);
    seen.add(field.ref.toString());
  }
  if (refs.length) acro.set(PDFName.of('CO'), context.obj(refs));
  else acro.delete(PDFName.of('CO'));
}

/** A new PDF with one blank page of this size (BentoPDF's Create Blank
 *  PDF) */
export async function blankPdf(
  width: number,
  height: number
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}
