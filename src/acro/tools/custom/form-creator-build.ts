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
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRadioGroup,
  PDFRef,
  PDFString,
  StandardFonts,
  TextAlignment,
  rgb,
  type PDFField,
  type PDFPage,
} from 'pdf-lib';
import type { FormField } from '@/types';
import { hexToRgb } from './form-creator-model';

export type BuildField = FormField & {
  /** Widgets of one field: written as one field with several widgets */
  linkId?: string;
};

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

const hasTransparentBackground = (field: FormField) =>
  Boolean(field.transparentBackground);

function background(field: FormField, r: number, g: number, b: number) {
  return hasTransparentBackground(field)
    ? {}
    : { backgroundColor: rgb(r, g, b) };
}

function clearTransparentWidgetBackground(
  field: FormField,
  widgetDict: PDFDict,
  pdfDoc: PDFDocument
): void {
  if (!hasTransparentBackground(field)) return;
  widgetDict.delete(PDFName.of('BG'));
  const mk = widgetDict.get(PDFName.of('MK'));
  const mkDict = mk ? pdfDoc.context.lookupMaybe(mk, PDFDict) : undefined;
  mkDict?.delete(PDFName.of('BG'));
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
      JS: PDFString.of('print();'),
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
      JS: PDFString.of(field.jsScript),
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
      JS: PDFString.of(script),
    });
  }
  return undefined;
}

/**
 * Writes `fields` into the PDF, after taking away the fields named in
 * `replace` (the ones read from it to be edited). Returns the new PDF.
 */
export async function buildForm(
  pdfBytes: ArrayBuffer,
  fields: BuildField[],
  replace: Iterable<string> = []
): Promise<ArrayBuffer> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const form = pdfDoc.getForm();

  for (const fieldName of replace) {
    try {
      const existing = form.getFieldMaybe(fieldName);
      if (existing) removeField(pdfDoc, existing);
    } catch (e) {
      console.warn(`Failed to remove existing field "${fieldName}":`, e);
    }
  }

  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const radioGroups = new Map<string, PDFRadioGroup>();
  /** Linked widgets: their field, made by the first of them */
  const linked = new Map<string, PDFField | PDFDict>();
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
      borderWidth: field.hideBorder ? 0 : 1,
      borderColor: rgb(borderRgb.r, borderRgb.g, borderRgb.b),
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
      if (field.tooltip)
        w.dict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
      clearTransparentWidgetBackground(field, w.dict, pdfDoc);
    };

    if (field.type === 'text') {
      const rgbColor = hexToRgb(field.textColor);
      const textField = earlier
        ? form.getTextField(field.name)
        : form.createTextField(field.name);
      textField.addToPage(pdfPage, {
        ...look,
        ...background(field, 1, 1, 1),
        textColor: rgb(rgbColor.r, rgbColor.g, rgbColor.b),
      });
      if (!earlier) {
        textField.setText(field.defaultValue);
        textField.setFontSize(field.fontSize);
        if (field.alignment === 'center')
          textField.setAlignment(TextAlignment.Center);
        else if (field.alignment === 'right')
          textField.setAlignment(TextAlignment.Right);
        else textField.setAlignment(TextAlignment.Left);
        if (field.combCells > 0) {
          textField.setMaxLength(field.combCells);
          textField.enableCombing();
        } else if (field.maxLength > 0) {
          textField.setMaxLength(field.maxLength);
        }
        if (!field.multiline) textField.disableMultiline();
        else textField.enableMultiline();
        if (field.required) textField.enableRequired();
        if (field.readOnly) textField.enableReadOnly();
      }
      tooltip(textField);
      if (linkKey) linked.set(linkKey, textField);
    } else if (field.type === 'checkbox') {
      const checkBox = earlier
        ? form.getCheckBox(field.name)
        : form.createCheckBox(field.name);
      checkBox.addToPage(pdfPage, { ...look, ...background(field, 1, 1, 1) });
      const exportValue = field.exportValue || 'Yes';
      if (exportValue !== 'Yes')
        renameOnState(lastWidget(checkBox).dict, pdfDoc, exportValue);
      if (!earlier) {
        if (field.checked) checkBox.check();
        if (field.required) checkBox.enableRequired();
        if (field.readOnly) checkBox.enableReadOnly();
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
      }
      radioGroup.addOptionToPage(field.exportValue || 'Yes', pdfPage, {
        ...look,
        ...background(field, 1, 1, 1),
      });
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
      choice.addToPage(pdfPage, { ...look, ...background(field, 1, 1, 1) });
      if (!earlier) {
        if (field.options) choice.setOptions(field.options);
        if (field.defaultValue && field.options?.includes(field.defaultValue))
          choice.select(field.defaultValue);
        choice.acroField.setFontSize(field.fontSize);
        choice.acroField.setDefaultAppearance(
          `0 0 0 rg /Helv ${field.fontSize} Tf`
        );
        if (field.required) choice.enableRequired();
        if (field.readOnly) choice.enableReadOnly();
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
        {
          ...look,
          ...(isImage
            ? background(field, 0.9, 0.9, 0.9)
            : background(field, 0.8, 0.8, 0.8)),
        }
      );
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
        if (!hasTransparentBackground(field))
          mkDict.set(PDFName.of('BG'), pdfDoc.context.obj([0.9, 0.9, 0.9]));
        widget.dict.set(PDFName.of('MK'), mkDict);
      } else if (field.action && field.action !== 'none') {
        const action = buttonAction(field, pdfDoc);
        if (action) widget.dict.set(PDFName.of('A'), action);
      }
      tooltip(button);
      if (linkKey) linked.set(linkKey, button);
    } else if (field.type === 'date') {
      const dateField = earlier
        ? form.getTextField(field.name)
        : form.createTextField(field.name);
      dateField.addToPage(pdfPage, { ...look, ...background(field, 1, 1, 1) });
      if (!earlier) {
        // Its format and keystroke actions, on the field
        const dateFormat = (field.dateFormat || 'mm/dd/yyyy').replace(
          /[^a-zA-Z0-9/:.,\- ]/g,
          ''
        );
        const formatAction = pdfDoc.context.obj({
          Type: 'Action',
          S: 'JavaScript',
          JS: PDFString.of(`AFDate_FormatEx("${dateFormat}");`),
        });
        const keystrokeAction = pdfDoc.context.obj({
          Type: 'Action',
          S: 'JavaScript',
          JS: PDFString.of(`AFDate_KeystrokeEx("${dateFormat}");`),
        });
        dateField.acroField.dict.set(
          PDFName.of('AA'),
          pdfDoc.context.obj({ F: formatAction, K: keystrokeAction })
        );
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
        if (linkKey) linked.set(linkKey, sigDict);
      }
      const widgetDict = context.obj({
        Type: PDFName.of('Annot'),
        Subtype: PDFName.of('Widget'),
        Rect: [x, y, x + width, y + height],
        F: 4,
        P: pdfPage.ref,
        Parent: sigRef,
      }) as PDFDict;
      widgetDict.set(
        PDFName.of('BS'),
        context.obj({ W: field.hideBorder ? 0 : 1, S: PDFName.of('S') })
      );
      widgetDict.set(
        PDFName.of('BC'),
        context.obj([borderRgb.r, borderRgb.g, borderRgb.b])
      );
      if (!hasTransparentBackground(field))
        widgetDict.set(PDFName.of('BG'), context.obj([0.95, 0.95, 0.95]));
      const widgetRef = context.register(widgetDict);
      (sigDict.get(PDFName.of('Kids')) as PDFArray).push(widgetRef);
      pdfPage.node.addAnnot(widgetRef);
      if (field.tooltip)
        widgetDict.set(PDFName.of('TU'), PDFString.of(field.tooltip));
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

  form.updateFieldAppearances(helveticaFont);
  const out = await pdfDoc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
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
