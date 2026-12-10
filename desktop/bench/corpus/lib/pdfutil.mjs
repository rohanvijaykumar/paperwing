/**
 * Low-level pdf-lib helpers: annotations with appearance streams, actions,
 * outlines, named destinations, page labels, file specs and incremental
 * updates (appending changed objects after %%EOF, like a real editor).
 */
import { PDFLib, latin1 } from './common.mjs';

const {
  PDFName,
  PDFArray,
  PDFDict,
  PDFNumber,
  PDFString,
  PDFHexString,
  PDFRef,
  PDFDocument,
  PDFCrossRefSection,
  PDFTrailerDict,
  PDFTrailer,
  PDFWriter,
} = PDFLib;

export const N = (n) => PDFName.of(n);
export const S = (s) => PDFString.of(s);
/** Any text as a PDF text string (UTF-16BE when it isn't plain ASCII) */
export const T = (s) =>
  /^[\x20-\x7e]*$/.test(s) && !/[()\\]/.test(s)
    ? PDFString.of(s)
    : PDFHexString.fromText(s);

/** A JavaScript action */
export const js = (doc, code) =>
  doc.context.obj({ S: 'JavaScript', JS: PDFHexString.fromText(code) });

/** Adds an annotation dict to a page, returns its ref */
export function addAnnot(doc, page, dict) {
  const ref = doc.context.register(
    dict instanceof PDFDict ? dict : doc.context.obj(dict)
  );
  const d = doc.context.lookup(ref);
  if (!d.get(N('P'))) d.set(N('P'), page.ref);
  page.node.addAnnot(ref);
  return ref;
}

/** A form XObject (appearance stream) */
export function xobject(doc, bbox, ops, resources = {}, extra = {}) {
  const stream = doc.context.flateStream(ops, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: bbox,
    Resources: resources,
    ...extra,
  });
  return doc.context.register(stream);
}

/** An embedded file stream plus its file spec, returns the spec ref */
export function fileSpec(doc, name, bytes, { mime, desc, date } = {}) {
  const ef = doc.context.flateStream(bytes, {
    Type: 'EmbeddedFile',
    ...(mime ? { Subtype: mime } : {}),
    Params: { Size: bytes.length, ...(date ? { ModDate: date } : {}) },
  });
  const efRef = doc.context.register(ef);
  const spec = doc.context.obj({
    Type: 'Filespec',
    F: T(name),
    UF: PDFHexString.fromText(name),
    EF: { F: efRef, UF: efRef },
    ...(desc ? { Desc: T(desc) } : {}),
  });
  return doc.context.register(spec);
}

/**
 * Builds the document outline.
 * item = { title, page?: index, dest?: name, url?: string, fit?: 'XYZ'|'Fit'|'FitH',
 *          top?, children?: [], open?: bool, color?: [r,g,b], bold?, italic? }
 */
export function buildOutline(doc, items) {
  const ctx = doc.context;
  const pages = doc.getPages();
  const root = ctx.obj({ Type: 'Outlines' });
  const rootRef = ctx.register(root);
  const build = (list, parentRef, parent) => {
    const refs = list.map(() => ctx.nextRef());
    let visible = 0;
    list.forEach((it, i) => {
      const d = ctx.obj({ Title: T(it.title), Parent: parentRef });
      if (i > 0) d.set(N('Prev'), refs[i - 1]);
      if (i < list.length - 1) d.set(N('Next'), refs[i + 1]);
      if (it.url) d.set(N('A'), ctx.obj({ S: 'URI', URI: S(it.url) }));
      else if (it.dest) d.set(N('Dest'), S(it.dest));
      else if (it.page != null) {
        const p = pages[it.page];
        const fit = it.fit || 'XYZ';
        const arr =
          fit === 'Fit'
            ? [p.ref, N('Fit')]
            : fit === 'FitH'
              ? [p.ref, N('FitH'), it.top ?? p.getHeight()]
              : [p.ref, N('XYZ'), null, it.top ?? p.getHeight(), null];
        d.set(N('Dest'), ctx.obj(arr));
      }
      if (it.color) d.set(N('C'), ctx.obj(it.color));
      if (it.bold || it.italic)
        d.set(N('F'), PDFNumber.of((it.italic ? 1 : 0) | (it.bold ? 2 : 0)));
      let count = 0;
      if (it.children?.length) {
        count = build(it.children, refs[i], d);
        d.set(N('Count'), PDFNumber.of(it.open === false ? -count : count));
      }
      ctx.assign(refs[i], d);
      visible += 1 + (it.open === false ? 0 : count);
    });
    if (refs.length) {
      parent.set(N('First'), refs[0]);
      parent.set(N('Last'), refs[refs.length - 1]);
    }
    return visible;
  };
  const count = build(items, rootRef, root);
  root.set(N('Count'), PDFNumber.of(count));
  doc.catalog.set(N('Outlines'), rootRef);
  return rootRef;
}

/** Named destinations (name -> [pageIndex, top]) in the catalog's name tree */
export function namedDests(doc, map) {
  const pages = doc.getPages();
  const names = Object.keys(map).sort();
  const arr = [];
  for (const n of names) {
    const [pi, top] = map[n];
    arr.push(T(n));
    arr.push(
      doc.context.obj([
        pages[pi].ref,
        N('XYZ'),
        null,
        top ?? pages[pi].getHeight(),
        null,
      ])
    );
  }
  namesDict(doc).set(
    N('Dests'),
    doc.context.register(doc.context.obj({ Names: arr }))
  );
}

/** The catalog's /Names dictionary (created if missing) */
export function namesDict(doc) {
  let names = doc.catalog.lookup(N('Names'));
  if (!(names instanceof PDFDict)) {
    names = doc.context.obj({});
    doc.catalog.set(N('Names'), doc.context.register(names));
  }
  return names;
}

/** Page labels: ranges = [{ start, style: 'D'|'r'|'R'|'a'|'A'|null, prefix, first }] */
export function pageLabels(doc, ranges) {
  const nums = [];
  for (const r of ranges) {
    nums.push(r.start);
    const d = {};
    if (r.style) d.S = r.style;
    if (r.prefix) d.P = T(r.prefix);
    if (r.first) d.St = r.first;
    nums.push(doc.context.obj(d));
  }
  doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: nums }));
}

const objBytes = (obj) => {
  const buf = new Uint8Array(obj.sizeInBytes());
  obj.copyBytesInto(buf, 0);
  return Buffer.from(buf);
};

/** The byte offset in the last startxref of a file */
export function lastStartXref(bytes) {
  const s = Buffer.from(bytes).toString('latin1');
  const i = s.lastIndexOf('startxref');
  return parseInt(s.slice(i + 9).trim(), 10);
}

/**
 * Applies mutate(doc) and appends only the new or changed objects as an
 * incremental update (a new revision), so earlier bytes (and signatures)
 * stay untouched. The base must use a classic xref table.
 */
export async function incrementalUpdate(bytes, mutate) {
  const orig = await PDFDocument.load(bytes, {
    updateMetadata: false,
    ignoreEncryption: true,
  });
  const doc = await PDFDocument.load(bytes, {
    updateMetadata: false,
    ignoreEncryption: true,
  });
  await mutate(doc);
  doc.context.enumerateIndirectObjects(); // flush pending refs
  const changed = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    const before = orig.context.lookup(ref);
    if (!before || !objBytes(before).equals(objBytes(obj)))
      changed.push([ref, obj]);
  }
  const parts = [Buffer.from(bytes)];
  let offset = bytes.length;
  const push = (b) => {
    parts.push(b);
    offset += b.length;
  };
  push(latin1('\n'));
  const xref = PDFCrossRefSection.create();
  for (const [ref, obj] of changed) {
    xref.addEntry(ref, offset);
    push(latin1(`${ref.objectNumber} ${ref.generationNumber} obj\n`));
    push(objBytes(obj));
    push(latin1('\nendobj\n'));
  }
  const xrefAt = offset;
  push(objBytes(xref));
  const trailer = PDFWriter.forContext(doc.context, 0).createTrailerDict();
  trailer.set(N('Prev'), PDFNumber.of(lastStartXref(bytes)));
  push(objBytes(PDFTrailerDict.of(trailer)));
  push(latin1('\n'));
  push(objBytes(PDFTrailer.forLastCrossRefSectionOffset(xrefAt)));
  return new Uint8Array(Buffer.concat(parts));
}

export { PDFName, PDFArray, PDFDict, PDFNumber, PDFString, PDFRef };

/**
 * Writes a PDF by hand from object bodies (objs[0] is object 1), with a
 * correct xref table. root is the catalog's object number.
 */
export function rawPdf(
  objs,
  { version = '1.7', root = 1, info, binary = true } = {}
) {
  let out = `%PDF-${version}\n${binary ? '%\xe2\xe3\xcf\xd3\n' : ''}`;
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${root} 0 R${info ? ` /Info ${info} 0 R` : ''} >>\nstartxref\n${xref}\n%%EOF\n`;
  return latin1(out);
}

/** A content stream object body (uncompressed) */
export const rawStream = (content, dict = '') =>
  `<< /Length ${Buffer.byteLength(content, 'latin1')} ${dict} >>\nstream\n${content}\nendstream`;
