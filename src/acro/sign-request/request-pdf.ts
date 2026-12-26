/** A signature request (request.ts) written into a PDF, and read from one */
import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
} from 'pdf-lib';
import {
  parseRequest,
  REQUEST_KEY,
  requestText,
  type SignRequest,
} from './request';

function info(doc: PDFDocument): PDFDict | undefined {
  const dict = doc.context.lookup(doc.context.trailerInfo.Info);
  return dict instanceof PDFDict ? dict : undefined;
}

/** A border that's 0 wide is drawn 1 wide by the signing page's PDF.js when
 *  it saves an answer: with no colour, there's none to draw */
function noHiddenBorders(doc: PDFDocument): void {
  for (const page of doc.getPages())
    for (const ref of page.node.Annots()?.asArray() ?? []) {
      const a = doc.context.lookup(ref);
      if (!(a instanceof PDFDict)) continue;
      if (a.lookup(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue;
      const style = a.lookup(PDFName.of('BS'));
      const width =
        style instanceof PDFDict ? style.lookup(PDFName.of('W')) : undefined;
      const look = a.lookup(PDFName.of('MK'));
      if (
        width instanceof PDFNumber &&
        !width.asNumber() &&
        look instanceof PDFDict
      )
        look.delete(PDFName.of('BC'));
    }
}

/** Puts the request in the document (null takes it out) */
export function writeRequest(
  doc: PDFDocument,
  request: SignRequest | null
): void {
  let dict = info(doc);
  if (!request) {
    dict?.delete(PDFName.of(REQUEST_KEY));
    return;
  }
  noHiddenBorders(doc);
  if (!dict) {
    dict = doc.context.obj({}) as PDFDict;
    doc.context.trailerInfo.Info = doc.context.register(dict);
  }
  dict.set(
    PDFName.of(REQUEST_KEY),
    PDFHexString.fromText(requestText(request))
  );
}

export function readRequest(doc: PDFDocument): SignRequest | null {
  const v = info(doc)?.lookup(PDFName.of(REQUEST_KEY));
  if (!(v instanceof PDFHexString || v instanceof PDFString)) return null;
  try {
    return parseRequest(v.decodeText());
  } catch {
    return null;
  }
}
