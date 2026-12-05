/**
 * Layers (optional content groups) of a PDF, read and changed with pdf-lib.
 *
 * BentoPDF's Layers tool (logic/pdf-layers-page.ts) calls five methods of
 * its PyMuPDF wrapper (@bentopdf/pymupdf-wasm, dist/index.js):
 * getLayerConfig, setLayerVisibility, addOCG, addOCGWithParent, deleteOCG.
 * They edit the document's /OCProperties: the /OCGs list and the default
 * configuration /D (its /ON, /OFF, /Locked and /Order). This does the same
 * edits on Paperwing's side, without loading PyMuPDF into the workspace:
 * - getLayerConfig: the layers in /Order's order, nested as /Order nests
 *   them, each on or off (/D's BaseState, /ON, /OFF) and locked or not;
 * - setLayerVisibility: into /ON and out of /OFF, or the other way;
 * - addOCG: a new /OCG (intent View, usage Artwork) in /OCGs, /Order and
 *   /ON, as PyMuPDF's add_ocg;
 * - addOCGWithParent: the same, then placed under its parent in /Order
 *   (in the parent's sub-array, made if it has none);
 * - deleteOCG: out of /OCGs and /D's /ON, /OFF and /Order.
 *
 * Where the wrapper's text matching went wrong, this doesn't: deleting
 * layer 5 no longer also cuts "15 0 R" to "1"; the last layer turned off
 * leaves /ON (it stayed in both); a deleted layer's sublayers move up to
 * its place instead of hanging under the layer before it; layers missing
 * from /Order are listed too (at the end), and a sublayer whose parent
 * isn't in /Order is still placed.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  type PDFObject,
} from 'pdf-lib';

export interface Layer {
  /** The layer's object ("12 0"); a label's is "label:<n>" */
  key: string;
  name: string;
  on: boolean;
  locked: boolean;
  depth: number;
  parentKey: string | null;
  /** A heading in the list (a text label in /Order), not a layer */
  label: boolean;
}

const N = (name: string) => PDFName.of(name);
const keyOf = (ref: PDFRef) => `${ref.objectNumber} ${ref.generationNumber}`;

function text(obj: PDFObject | undefined): string | null {
  if (obj instanceof PDFString || obj instanceof PDFHexString)
    return obj.decodeText();
  return null;
}

function props(doc: PDFDocument): PDFDict | undefined {
  const p = doc.catalog.lookup(N('OCProperties'));
  return p instanceof PDFDict ? p : undefined;
}

function array(dict: PDFDict | undefined, key: string): PDFArray | undefined {
  const a = dict?.lookup(N(key));
  return a instanceof PDFArray ? a : undefined;
}

function refKeys(a: PDFArray | undefined): Set<string> {
  const out = new Set<string>();
  if (a)
    for (let i = 0; i < a.size(); i++) {
      const v = a.get(i);
      if (v instanceof PDFRef) out.add(keyOf(v));
    }
  return out;
}

/** The layers, in the order a PDF reader lists them */
export function readLayers(doc: PDFDocument): Layer[] {
  const p = props(doc);
  const ocgs = array(p, 'OCGs');
  if (!p || !ocgs) return [];
  const d = p.lookup(N('D'));
  const config = d instanceof PDFDict ? d : undefined;
  const base = config?.lookup(N('BaseState'));
  const baseOff = base instanceof PDFName && base.decodeText() === 'OFF';
  const on = refKeys(array(config, 'ON'));
  const off = refKeys(array(config, 'OFF'));
  const locked = refKeys(array(config, 'Locked'));
  const known = refKeys(ocgs);
  const out: Layer[] = [];
  const seen = new Set<string>();
  let labels = 0;

  const layer = (ref: PDFRef, depth: number, parentKey: string | null) => {
    const key = keyOf(ref);
    if (seen.has(key) || !known.has(key)) return null;
    seen.add(key);
    const dict = doc.context.lookup(ref);
    const name = dict instanceof PDFDict ? text(dict.lookup(N('Name'))) : null;
    out.push({
      key,
      name: name ?? '',
      // (the base state, then /ON, then /OFF: as MuPDF reads it)
      on: off.has(key) ? false : on.has(key) ? true : !baseOff,
      locked: locked.has(key),
      depth,
      parentKey,
      label: false,
    });
    return key;
  };

  const walk = (
    list: PDFArray,
    depth: number,
    parentKey: string | null,
    seenLists: Set<PDFArray>
  ) => {
    if (seenLists.has(list)) return;
    seenLists.add(list);
    let last: string | null = null;
    for (let i = 0; i < list.size(); i++) {
      const raw = list.get(i);
      if (raw instanceof PDFRef) {
        const target = doc.context.lookup(raw);
        if (target instanceof PDFArray) {
          walk(target, depth + 1, last ?? parentKey, seenLists);
          continue;
        }
        last = layer(raw, depth, parentKey) ?? last;
      } else if (raw instanceof PDFArray) {
        const head = text(raw.get(0));
        if (head !== null) {
          // A labelled group: its label, then its layers under it
          const key = `label:${++labels}`;
          out.push({
            key,
            name: head,
            on: true,
            locked: true,
            depth: depth + (last ? 1 : 0),
            parentKey: last ?? parentKey,
            label: true,
          });
          const rest = PDFArray.withContext(doc.context);
          for (let k = 1; k < raw.size(); k++) rest.push(raw.get(k));
          walk(rest, depth + (last ? 2 : 1), key, seenLists);
        } else walk(raw, depth + 1, last ?? parentKey, seenLists);
      }
    }
  };

  const order = array(config, 'Order');
  if (order) walk(order, 0, null, new Set());
  // Layers /Order leaves out still exist: listed at the end
  for (let i = 0; i < ocgs.size(); i++) {
    const v = ocgs.get(i);
    if (v instanceof PDFRef) layer(v, 0, null);
  }
  return out;
}

/** The layer's object in this document (found by its key) */
function refFor(doc: PDFDocument, key: string): PDFRef | null {
  const ocgs = array(props(doc), 'OCGs');
  if (!ocgs) return null;
  for (let i = 0; i < ocgs.size(); i++) {
    const v = ocgs.get(i);
    if (v instanceof PDFRef && keyOf(v) === key) return v;
  }
  return null;
}

/** The default configuration, made if it's missing */
function defaultConfig(doc: PDFDocument): PDFDict {
  let p = props(doc);
  if (!p) {
    p = doc.context.obj({});
    doc.catalog.set(N('OCProperties'), p);
  }
  if (!array(p, 'OCGs')) p.set(N('OCGs'), doc.context.obj([]));
  let d = p.lookup(N('D'));
  if (!(d instanceof PDFDict)) {
    d = doc.context.obj({});
    p.set(N('D'), d);
  }
  return d as PDFDict;
}

function listIn(doc: PDFDocument, dict: PDFDict, key: string): PDFArray {
  let a = array(dict, key);
  if (!a) {
    a = doc.context.obj([]);
    dict.set(N(key), a);
  }
  return a;
}

function without(list: PDFArray | undefined, key: string): void {
  if (!list) return;
  for (let i = list.size() - 1; i >= 0; i--) {
    const v = list.get(i);
    if (v instanceof PDFRef && keyOf(v) === key) list.remove(i);
  }
}

function has(list: PDFArray, key: string): boolean {
  return refKeys(list).has(key);
}

/** Shows or hides a layer (setLayerVisibility) */
export function setVisibility(
  doc: PDFDocument,
  key: string,
  on: boolean
): void {
  const ref = refFor(doc, key);
  if (!ref) throw new Error('the layer is no longer in the document');
  const d = defaultConfig(doc);
  const into = listIn(doc, d, on ? 'ON' : 'OFF');
  without(array(d, on ? 'OFF' : 'ON'), key);
  if (!has(into, key)) into.push(ref);
}

/** Where a layer sits in /Order: its list and place (searching nested lists) */
function findInOrder(
  doc: PDFDocument,
  list: PDFArray,
  key: string,
  seen = new Set<PDFArray>()
): { list: PDFArray; index: number } | null {
  if (seen.has(list)) return null;
  seen.add(list);
  for (let i = 0; i < list.size(); i++) {
    const raw = list.get(i);
    if (raw instanceof PDFRef && keyOf(raw) === key) return { list, index: i };
    const inner = doc.context.lookup(raw);
    if (inner instanceof PDFArray) {
      const hit = findInOrder(doc, inner, key, seen);
      if (hit) return hit;
    }
  }
  return null;
}

/** Adds a layer, shown, at the top level or under `parentKey` (addOCG,
 *  addOCGWithParent) */
export function addLayer(
  doc: PDFDocument,
  name: string,
  parentKey: string | null = null
): string {
  const d = defaultConfig(doc);
  const ctx = doc.context;
  const ocg = ctx.obj({
    Type: 'OCG',
    Name: PDFHexString.fromText(name),
    Intent: 'View',
    Usage: {
      CreatorInfo: {
        Creator: PDFHexString.fromText('Paperwing'),
        Subtype: 'Artwork',
      },
    },
  });
  const ref = ctx.register(ocg);
  listIn(doc, props(doc)!, 'OCGs').push(ref);
  listIn(doc, d, 'ON').push(ref);
  const order = listIn(doc, d, 'Order');
  const parent = parentKey ? refFor(doc, parentKey) : null;
  if (parentKey && !parent)
    throw new Error('the parent layer is no longer in the document');
  if (!parent) {
    order.push(ref);
    return keyOf(ref);
  }
  let at = findInOrder(doc, order, parentKey!);
  if (!at) {
    order.push(parent);
    at = { list: order, index: order.size() - 1 };
  }
  const next = ctx.lookup(at.list.get(at.index + 1));
  if (next instanceof PDFArray && text(next.get(0)) === null) next.push(ref);
  else at.list.insert(at.index + 1, ctx.obj([ref]));
  return keyOf(ref);
}

/** Takes a layer out of an /Order list (and its nested lists); its
 *  sublayers move up to its place */
function outOfOrder(
  doc: PDFDocument,
  list: PDFArray,
  key: string,
  seen = new Set<PDFArray>()
): void {
  if (seen.has(list)) return;
  seen.add(list);
  for (let i = list.size() - 1; i >= 0; i--) {
    const raw = list.get(i);
    if (raw instanceof PDFRef && keyOf(raw) === key) {
      const next = doc.context.lookup(list.get(i + 1));
      list.remove(i);
      if (next instanceof PDFArray && text(next.get(0)) === null) {
        list.remove(i);
        for (let k = next.size() - 1; k >= 0; k--) list.insert(i, next.get(k));
      }
      continue;
    }
    const inner = doc.context.lookup(raw);
    if (inner instanceof PDFArray) {
      outOfOrder(doc, inner, key, seen);
      // (a list left empty goes too)
      if (inner.size() === 0) list.remove(i);
    }
  }
}

/** Deletes a layer from the document's layer lists (deleteOCG). What's
 *  drawn on it stays in the pages, as with BentoPDF. */
export function deleteLayer(doc: PDFDocument, key: string): void {
  const p = props(doc);
  if (!p || !refFor(doc, key))
    throw new Error('the layer is no longer in the document');
  without(array(p, 'OCGs'), key);
  const d = p.lookup(N('D'));
  if (d instanceof PDFDict) {
    for (const k of ['ON', 'OFF', 'Locked']) without(array(d, k), key);
    const order = array(d, 'Order');
    if (order) outOfOrder(doc, order, key);
  }
}
