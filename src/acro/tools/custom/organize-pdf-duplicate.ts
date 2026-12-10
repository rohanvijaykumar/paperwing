/**
 * A page copied within its own document: Duplicate in Organize pages and
 * Duplicate & organize (the grid's button, Ctrl+D, the page menu).
 *
 * pdf-lib's copyPages is made for copying between documents: within one
 * it follows every reference, so the copy's link targets and its
 * annotations' /P were orphan copies of other pages (its links went
 * nowhere), and its form fields were orphan copies outside the form (they
 * couldn't be filled in). Here the copy:
 * - has its own content streams, annotations (with their appearances) and
 *   resource dictionaries, sharing the fonts and images in them;
 * - keeps references to the document's pages (link targets), outline,
 *   optional content, structure, signatures and other pages' annotations;
 * - its annotations' /P is the copy; a popup and its note, or a reply and
 *   its comment, on the page are copied together; each copy gets a new
 *   /NM (annotation names are ids);
 * - form fields: each widget's copy is another widget of the same field
 *   (same name and value, as when Acrobat duplicates a page). A field that
 *   is its own widget is first split into a field with that widget;
 * - is left out of the structure tree (no /StructParents) and of articles.
 */
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFPage,
  PDFPageLeaf,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';

const N = PDFName.of;

/** A field's own entries, moved off a widget when it's split from its field */
export const FIELD_KEYS = [
  'FT',
  'T',
  'TU',
  'TM',
  'Ff',
  'V',
  'DV',
  'Opt',
  'TI',
  'I',
  'MaxLen',
  'DS',
  'RV',
  'Lock',
  'SV',
];
/** Inheritable field entries a widget may also carry: copied to the field */
const SHARED_KEYS = ['DA', 'Q'];
/** The field's triggers in a merged /AA (the rest are the widget's) */
const FIELD_TRIGGERS = ['K', 'F', 'V', 'C'];
/** Kinds of object every page refers to, never copied */
const SHARED_TYPES = new Set([
  'Page',
  'Pages',
  'Catalog',
  'Outlines',
  'OCG',
  'OCMD',
  'StructElem',
  'StructTreeRoot',
  'Sig',
  'Thread',
  'Bead',
]);

const nameOf = (o: PDFObject | undefined) =>
  o instanceof PDFName ? o.decodeText() : '';

const isAnnot = (d: PDFDict) =>
  !(d instanceof PDFStream) &&
  (nameOf(d.get(N('Type'))) === 'Annot' ||
    (d.has(N('Subtype')) && d.has(N('Rect'))));

/** A form field (or a non-terminal field): no /Subtype, a name or kids */
const isField = (d: PDFDict) =>
  !(d instanceof PDFStream) &&
  !d.has(N('Subtype')) &&
  !d.has(N('Type')) &&
  (d.has(N('FT')) || d.has(N('T')) || d.has(N('Kids')));

function newName(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `pw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Where a field is listed: its parent's /Kids, or the form's /Fields */
function fieldList(doc: PDFDocument, field: PDFDict): PDFArray | undefined {
  const parent = field.lookup(N('Parent'));
  if (parent instanceof PDFDict) {
    const kids = parent.lookup(N('Kids'));
    return kids instanceof PDFArray ? kids : undefined;
  }
  const form = doc.catalog.lookup(N('AcroForm'));
  if (!(form instanceof PDFDict)) return undefined;
  const fields = form.lookup(N('Fields'));
  return fields instanceof PDFArray ? fields : undefined;
}

function replaceIn(list: PDFArray, from: PDFRef, to: PDFRef): boolean {
  for (let i = 0; i < list.size(); i++)
    if (list.get(i) === from) {
      list.set(i, to);
      return true;
    }
  return false;
}

/**
 * A field that is its own widget (one dictionary, with /T and /Rect)
 * becomes a field with that widget as its kid, so a copy of the widget can
 * join it. The widget keeps its reference (pages, the structure tree and
 * the calculation order's widgets point at it); the new field takes its
 * place in the form. Nothing changes when it isn't in the form.
 */
export function splitField(
  doc: PDFDocument,
  ref: PDFRef,
  widget: PDFDict
): boolean {
  const list = fieldList(doc, widget);
  if (!list || !list.asArray().includes(ref)) return false;
  const ctx = doc.context;
  const field = ctx.obj({}) as PDFDict;
  for (const k of FIELD_KEYS) {
    const v = widget.get(N(k));
    if (v === undefined) continue;
    field.set(N(k), v);
    widget.delete(N(k));
  }
  for (const k of SHARED_KEYS) {
    const v = widget.get(N(k));
    if (v !== undefined) field.set(N(k), v);
  }
  const aa = widget.lookup(N('AA'));
  if (aa instanceof PDFDict) {
    const fieldAA = ctx.obj({}) as PDFDict;
    for (const k of FIELD_TRIGGERS) {
      const v = aa.get(N(k));
      if (v === undefined) continue;
      fieldAA.set(N(k), v);
      aa.delete(N(k));
    }
    if (fieldAA.keys().length) field.set(N('AA'), fieldAA);
  }
  const parent = widget.get(N('Parent'));
  if (parent) field.set(N('Parent'), parent);
  field.set(N('Kids'), ctx.obj([ref]));
  const fieldRef = ctx.register(field);
  replaceIn(list, ref, fieldRef);
  widget.set(N('Parent'), fieldRef);
  // (the calculation order lists fields)
  const form = doc.catalog.lookup(N('AcroForm'));
  const co = form instanceof PDFDict ? form.lookup(N('CO')) : undefined;
  if (co instanceof PDFArray) replaceIn(co, ref, fieldRef);
  return true;
}

class PageCopier {
  private ctx;
  private memo = new Map<PDFRef, PDFRef>();
  private pageRefs: Set<PDFRef>;
  private annotRefs = new Set<PDFRef>();

  constructor(
    private doc: PDFDocument,
    private src: PDFPage,
    private copyRef: PDFRef
  ) {
    this.ctx = doc.context;
    this.pageRefs = new Set(doc.getPages().map((p) => p.ref));
    // (the page itself, as an annotation's /P or a link to this page: the copy)
    this.memo.set(src.ref, copyRef);
    const annots = src.node.lookup(N('Annots'));
    if (annots instanceof PDFArray)
      for (const a of annots.asArray())
        if (a instanceof PDFRef) this.annotRefs.add(a);
  }

  /** Referred to as it is, not copied */
  private shared(ref: PDFRef, obj: PDFObject | undefined): boolean {
    if (this.pageRefs.has(ref)) return true;
    if (!(obj instanceof PDFDict) || obj instanceof PDFStream) return false;
    if (SHARED_TYPES.has(nameOf(obj.get(N('Type'))))) return true;
    if (isAnnot(obj)) return !this.annotRefs.has(ref);
    return isField(obj);
  }

  private ref(ref: PDFRef): PDFRef {
    const done = this.memo.get(ref);
    if (done) return done;
    const obj = this.ctx.lookup(ref);
    if (obj === undefined || this.shared(ref, obj)) return ref;
    const to = this.ctx.nextRef();
    this.memo.set(ref, to);
    // (a stream: its bytes again, with what its dictionary refers to shared:
    // an appearance's fonts, a content stream's nothing)
    const copy =
      obj instanceof PDFStream
        ? (obj as PDFStream & { clone(c: unknown): PDFStream }).clone(this.ctx)
        : this.value(obj);
    this.ctx.assign(to, copy);
    return to;
  }

  private value(obj: PDFObject): PDFObject {
    if (obj instanceof PDFRef) return this.ref(obj);
    if (obj instanceof PDFStream) return obj;
    if (obj instanceof PDFDict) {
      const annot = isAnnot(obj);
      const out = this.ctx.obj({}) as PDFDict;
      for (const [k, v] of obj.entries()) {
        const key = k.decodeText();
        if (annot && key === 'StructParent') continue;
        if (annot && key === 'NM') {
          out.set(k, PDFString.of(newName()));
          continue;
        }
        out.set(k, this.value(v));
      }
      return out;
    }
    if (obj instanceof PDFArray) {
      const out = this.ctx.obj([]) as PDFArray;
      for (const v of obj.asArray()) out.push(this.value(v));
      return out;
    }
    return obj;
  }

  /** A dictionary or array of its own, with the same objects in it */
  private shallow(v: PDFObject): PDFObject {
    return v instanceof PDFDict || v instanceof PDFArray
      ? v.clone(this.ctx)
      : v;
  }

  /** The page's resources: its own dictionaries, the same fonts, images… */
  private resources(res: PDFObject | undefined): PDFDict | undefined {
    const dict = res instanceof PDFRef ? this.ctx.lookup(res) : res;
    if (!(dict instanceof PDFDict)) return undefined;
    const out = this.ctx.obj({}) as PDFDict;
    for (const [k, v] of dict.entries()) {
      const inner = v instanceof PDFRef ? this.ctx.lookup(v) : v;
      out.set(
        k,
        inner instanceof PDFDict && !(inner instanceof PDFStream)
          ? inner.clone(this.ctx)
          : v
      );
    }
    return out;
  }

  copy(): PDFPageLeaf {
    const node = this.src.node;
    const leaf = PDFPageLeaf.fromMapWithContext(new Map(), this.ctx);
    const skip = new Set([
      'Parent',
      'StructParents',
      'B',
      'Annots',
      'Contents',
      'Resources',
    ]);
    for (const [k, v] of node.entries()) {
      if (skip.has(k.decodeText())) continue;
      // (page-level entries: the same objects, Thumb, Metadata, Group…)
      leaf.set(k, this.shallow(v));
    }
    for (const k of ['MediaBox', 'CropBox', 'Rotate']) {
      if (leaf.has(N(k))) continue;
      const v = node.getInheritableAttribute(N(k));
      if (v) leaf.set(N(k), this.shallow(v));
    }
    const res = this.resources(
      node.get(N('Resources')) ?? node.getInheritableAttribute(N('Resources'))
    );
    leaf.set(N('Resources'), res ?? this.ctx.obj({}));
    const contents = node.get(N('Contents'));
    if (contents instanceof PDFRef) leaf.set(N('Contents'), this.ref(contents));
    else if (contents instanceof PDFArray)
      leaf.set(
        N('Contents'),
        this.ctx.obj(
          contents.asArray().map((c) => (c instanceof PDFRef ? this.ref(c) : c))
        )
      );
    const annots = node.lookup(N('Annots'));
    if (annots instanceof PDFArray) {
      const out = this.ctx.obj([]) as PDFArray;
      for (const a of annots.asArray()) out.push(this.value(a));
      leaf.set(N('Annots'), out);
      this.joinFields(annots, out);
    }
    return leaf;
  }

  /** Each widget's copy joins its field's kids */
  private joinFields(from: PDFArray, to: PDFArray) {
    for (let i = 0; i < from.size(); i++) {
      const orig = from.get(i);
      const copy = to.get(i);
      if (!(orig instanceof PDFRef) || !(copy instanceof PDFRef)) continue;
      const w = this.ctx.lookup(copy);
      if (!(w instanceof PDFDict) || nameOf(w.get(N('Subtype'))) !== 'Widget')
        continue;
      const field = w.lookup(N('Parent'));
      if (!(field instanceof PDFDict)) continue;
      const kids = field.lookup(N('Kids'));
      if (kids instanceof PDFArray) {
        if (kids.asArray().includes(orig) && !kids.asArray().includes(copy))
          kids.push(copy);
      }
    }
  }

  splitMergedFields() {
    for (const ref of this.annotRefs) {
      const w = this.ctx.lookup(ref);
      if (
        w instanceof PDFDict &&
        nameOf(w.get(N('Subtype'))) === 'Widget' &&
        w.has(N('T'))
      )
        splitField(this.doc, ref, w);
    }
  }
}

/**
 * A copy of the page, not yet in the page tree (insert it with
 * doc.insertPage). Changes the document only to split a field that is its
 * own widget on the page.
 */
export function copyPageInDoc(doc: PDFDocument, page: PDFPage): PDFPage {
  const ref = doc.context.nextRef();
  const copier = new PageCopier(doc, page, ref);
  copier.splitMergedFields();
  const leaf = copier.copy();
  doc.context.assign(ref, leaf);
  return PDFPage.of(leaf, ref, doc);
}
