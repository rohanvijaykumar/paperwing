/** A signature request (request.ts) written into a PDF, and read from one */
import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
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
