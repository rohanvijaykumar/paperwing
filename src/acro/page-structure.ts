/**
 * What changing a document's pages does to the rest of it: page labels,
 * the form, bookmarks, links and named destinations. Used by the page
 * changes in pages.ts (Page thumbnails, Organize pages' grid, Remove blank
 * pages…) and organize-pdf-ops.ts.
 *
 * Page labels (/PageLabels) are ranges that start at a page index. A
 * page change keeps each range with its pages:
 * - deleted pages leave their range; a range whose first page went starts
 *   at its next page (with the same first number); a range with no pages
 *   left is gone;
 * - inserted pages carry on the range of the page before them (at the very
 *   start: the first range), so the pages after keep their labels;
 * - a moved page is taken out and inserted again: it joins the range of
 *   the page before it in its new place;
 * - a replaced page keeps the range of the page it replaces.
 *
 * Deleted pages (forgetPages):
 * - their form widgets leave the form: out of their field's /Kids, and a
 *   field with no widgets left out of its parent's /Kids or the form's
 *   /Fields (and the calculation order);
 * - bookmarks that went to them stay, without a destination (the
 *   bookmark is kept; it no longer goes anywhere);
 * - links on other pages that went to them are removed (they'd go
 *   nowhere), named destinations for them are removed, and an open action
 *   to one of them is dropped.
 *
 * Pages copied from another document (copyPagesFrom) come with their form
 * fields, which join this document's form (pdf-lib's copyPages leaves them
 * outside it, where they can't be filled in): a field with the same name
 * and kind as one here, and the same value, becomes another widget of it (as
 * when pages are inserted). One of another kind, or filled in differently,
 * gets a name of its own: the page keeps what was filled in on it. Their
 * layers come too, shown or hidden as they were (left out, what was hidden
 * would show). The copies
 * don't bring along the other pages of that document, their annotations
 * or its articles; their links to pages not copied are removed.
 */
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFObjectCopier,
  PDFPage,
  PDFPageLeaf,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';
import {
  FIELD_KEYS,
  copyPageInDoc,
  splitField,
} from './tools/custom/organize-pdf-duplicate';

const N = PDFName.of;

const nameOf = (o: PDFObject | undefined) =>
  o instanceof PDFName ? o.decodeText() : '';

const textOf = (o: PDFObject | undefined) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '';

const isWidget = (d: PDFDict) => nameOf(d.get(N('Subtype'))) === 'Widget';

function annotRefs(node: PDFDict): PDFRef[] {
  const annots = node.lookup(N('Annots'));
  if (!(annots instanceof PDFArray)) return [];
  return annots.asArray().filter((a): a is PDFRef => a instanceof PDFRef);
}

function removeFrom(list: PDFArray, item: PDFObject) {
  for (let i = list.size() - 1; i >= 0; i--)
    if (list.get(i) === item) list.remove(i);
}

/* Page labels ---------------------------------------------------------- */

/** Where a page of the changed document comes from, for its label: a page
 *  of the document as it was, a new page in an old page's place (Replace),
 *  or a page inserted (or moved) here */
export type Slot = { keep: number } | { like: number } | 'new';

interface LabelRule {
  at: number;
  d: PDFObject;
}

/** The label ranges, in page order (null: the document has none) */
function labelRules(doc: PDFDocument): LabelRule[] | null {
  const root = doc.catalog.lookup(N('PageLabels'));
  if (!(root instanceof PDFDict)) return null;
  const rules: LabelRule[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict) => {
    if (seen.has(node)) return;
    seen.add(node);
    const pairs = node.lookup(N('Nums'));
    if (pairs instanceof PDFArray)
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const k = pairs.lookup(i);
        if (k instanceof PDFNumber)
          rules.push({ at: k.asNumber(), d: pairs.get(i + 1) });
      }
    const kids = node.lookup(N('Kids'));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) walk(kid);
      }
  };
  walk(root);
  return rules.sort((a, b) => a.at - b.at);
}

/**
 * The page labels for the document's pages now, given where each page
 * came from (`slots`, one for each page, in order). Each range stays with
 * its pages; see the top of this file.
 */
export function relabel(doc: PDFDocument, slots: Slot[]): void {
  const rules = labelRules(doc);
  if (!rules?.length) return;
  /** The range an old page is in (-1: before the first, plain 1, 2, 3) */
  const rangeOf = (i: number) => {
    let r = -1;
    while (r + 1 < rules.length && rules[r + 1].at <= i) r++;
    return r;
  };
  const range = slots.map((s) =>
    s === 'new' ? NaN : rangeOf('keep' in s ? s.keep : s.like)
  );
  // New pages carry on the range before them; at the start, the one after
  for (let i = 1; i < range.length; i++)
    if (Number.isNaN(range[i])) range[i] = range[i - 1];
  const first = rules[0].at === 0 ? 0 : -1;
  for (let i = range.length - 1; i >= 0; i--)
    if (Number.isNaN(range[i]))
      range[i] = i + 1 < range.length ? range[i + 1] : first;
  const ctx = doc.context;
  const nums: PDFObject[] = [];
  range.forEach((r, i) => {
    if (i === 0 ? r === -1 : r === range[i - 1]) return;
    nums.push(ctx.obj(i), r >= 0 ? rules[r].d : ctx.obj({ S: N('D') }));
  });
  // (one range of plain 1, 2, 3 from the first page: no labels needed)
  const from = nums[0];
  const only =
    nums.length === 2 && from instanceof PDFNumber && from.asNumber() === 0
      ? ctx.lookup(nums[1])
      : undefined;
  const st = only instanceof PDFDict ? only.lookup(N('St')) : undefined;
  const plain =
    only instanceof PDFDict &&
    nameOf(only.lookup(N('S'))) === 'D' &&
    !textOf(only.lookup(N('P'))) &&
    (st === undefined || (st instanceof PDFNumber && st.asNumber() === 1));
  if (nums.length && !plain)
    doc.catalog.set(N('PageLabels'), ctx.obj({ Nums: nums }));
  else doc.catalog.delete(N('PageLabels'));
}

/** Slots for `n` pages inserted before page `at` of `count` */
export function insertSlots(count: number, at: number, n: number): Slot[] {
  const out: Slot[] = [];
  for (let i = 0; i < at; i++) out.push({ keep: i });
  for (let k = 0; k < n; k++) out.push('new');
  for (let i = at; i < count; i++) out.push({ keep: i });
  return out;
}

/* Destinations to pages ------------------------------------------------ */

/** A destination's page reference ([page /Fit…], or a dictionary's /D) */
function destArray(dest: PDFObject | undefined): PDFArray | undefined {
  if (dest instanceof PDFArray) return dest;
  if (dest instanceof PDFDict) {
    const d = dest.lookup(N('D'));
    if (d instanceof PDFArray) return d;
  }
  return undefined;
}

/** A bookmark's or link's explicit destination (its /Dest, or a GoTo's /D) */
function targetOf(holder: PDFDict): PDFArray | undefined {
  const dest = destArray(holder.lookup(N('Dest')));
  if (dest) return dest;
  const a = holder.lookup(N('A'));
  if (a instanceof PDFDict && nameOf(a.get(N('S'))) === 'GoTo')
    return destArray(a.lookup(N('D')));
  return undefined;
}

/**
 * Each explicit destination in the document (bookmarks, links on pages,
 * named destinations, the open action): `fix` may change the array (go
 * somewhere else) and returns false when it goes nowhere now, which drops
 * it (a bookmark keeps its title).
 */
function eachDestination(
  doc: PDFDocument,
  fix: (dest: PDFArray) => boolean,
  pages = doc.getPages()
) {
  const ok = (holder: PDFDict) => {
    const t = targetOf(holder);
    return !t || fix(t);
  };
  // Bookmarks
  const outlines = doc.catalog.lookup(N('Outlines'));
  const seen = new Set<PDFDict>();
  const walk = (first: PDFObject | undefined) => {
    let item = first;
    while (item instanceof PDFDict && !seen.has(item)) {
      seen.add(item);
      if (!ok(item)) {
        item.delete(N('Dest'));
        item.delete(N('A'));
      }
      walk(item.lookup(N('First')));
      item = item.lookup(N('Next'));
    }
  };
  if (outlines instanceof PDFDict) walk(outlines.lookup(N('First')));
  // Links
  for (const p of pages) {
    const annots = p.node.lookup(N('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookup(i);
      if (a instanceof PDFDict && nameOf(a.get(N('Subtype'))) === 'Link')
        if (!ok(a)) annots.remove(i);
    }
  }
  // The open action
  const open = doc.catalog.lookup(N('OpenAction'));
  const openDest =
    open instanceof PDFArray
      ? open
      : open instanceof PDFDict && nameOf(open.get(N('S'))) === 'GoTo'
        ? destArray(open.lookup(N('D')))
        : undefined;
  if (openDest && !fix(openDest)) doc.catalog.delete(N('OpenAction'));
  // Named destinations: the old /Dests dictionary and the /Names tree
  const dests = doc.catalog.lookup(N('Dests'));
  if (dests instanceof PDFDict)
    for (const [k, v] of dests.entries()) {
      const d = destArray(doc.context.lookup(v));
      if (d && !fix(d)) dests.delete(k);
    }
  const names = doc.catalog.lookup(N('Names'));
  const tree = names instanceof PDFDict ? names.lookup(N('Dests')) : undefined;
  const seenNodes = new Set<PDFDict>();
  const walkTree = (node: PDFObject | undefined) => {
    if (!(node instanceof PDFDict) || seenNodes.has(node)) return;
    seenNodes.add(node);
    const pairs = node.lookup(N('Names'));
    if (pairs instanceof PDFArray)
      for (let i = pairs.size() - 2; i >= 0; i -= 2) {
        const d = destArray(pairs.lookup(i + 1));
        if (d && !fix(d)) {
          pairs.remove(i + 1);
          pairs.remove(i);
        }
      }
    const kids = node.lookup(N('Kids'));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) walkTree(kids.lookup(i));
  };
  walkTree(tree);
}

/* Form fields ---------------------------------------------------------- */

/** A widget leaves the form: out of its field, and each field left with
 *  no widgets out of its parent (or the form) */
function detachWidget(doc: PDFDocument, ref: PDFRef, widget: PDFDict) {
  const form = doc.catalog.lookup(N('AcroForm'));
  const fields = form instanceof PDFDict ? form.lookup(N('Fields')) : undefined;
  const co = form instanceof PDFDict ? form.lookup(N('CO')) : undefined;
  let child: PDFRef = ref;
  let node: PDFDict = widget;
  for (let depth = 0; depth < 64; depth++) {
    const parentRef = node.get(N('Parent'));
    const parent = node.lookup(N('Parent'));
    const list = parent instanceof PDFDict ? parent.lookup(N('Kids')) : fields;
    if (list instanceof PDFArray) removeFrom(list, child);
    if (co instanceof PDFArray) removeFrom(co, child);
    if (!(parent instanceof PDFDict) || !(parentRef instanceof PDFRef)) return;
    const kids = parent.lookup(N('Kids'));
    if (kids instanceof PDFArray && kids.size() > 0) return;
    child = parentRef;
    node = parent;
  }
}

/* Deleted pages -------------------------------------------------------- */

/**
 * Before pages are removed: their widgets leave the form, and bookmarks,
 * links, named destinations and the open action that went to them are
 * dropped (see the top of this file).
 */
export function forgetPages(doc: PDFDocument, gone: PDFRef[]): void {
  if (!gone.length) return;
  const goneSet = new Set(gone);
  const pages = doc.getPages();
  const kept = pages.filter((p) => !goneSet.has(p.ref));
  const keptAnnots = new Set<PDFRef>();
  for (const p of kept) for (const a of annotRefs(p.node)) keptAnnots.add(a);
  for (const p of pages) {
    if (!goneSet.has(p.ref)) continue;
    for (const a of annotRefs(p.node)) {
      if (keptAnnots.has(a)) continue;
      const w = doc.context.lookup(a);
      if (w instanceof PDFDict && isWidget(w)) detachWidget(doc, a, w);
    }
  }
  eachDestination(
    doc,
    (dest) => {
      const p = dest.get(0);
      return !(p instanceof PDFRef && goneSet.has(p));
    },
    kept
  );
}

/** References to pages that were replaced go to their replacements */
export function retargetPages(
  doc: PDFDocument,
  map: Map<PDFRef, PDFRef>
): void {
  if (!map.size) return;
  eachDestination(doc, (dest) => {
    const p = dest.get(0);
    const to = p instanceof PDFRef ? map.get(p) : undefined;
    if (to) dest.set(0, to);
    return true;
  });
}

/* Pages from another document ------------------------------------------ */

/** A field (or a widget that is its own field) with widgets of its own */
const isTerminal = (doc: PDFDocument, d: PDFDict) => {
  if (isWidget(d)) return true;
  const kids = d.lookup(N('Kids'));
  if (!(kids instanceof PDFArray)) return true;
  return kids.asArray().every((k) => {
    const kd = doc.context.lookup(k);
    return kd instanceof PDFDict && !kd.has(N('T'));
  });
};

/** A field's kind (/FT), inherited from its parents */
function fieldType(d: PDFDict): string {
  let node: PDFDict | undefined = d;
  for (let depth = 0; node && depth < 64; depth++) {
    const ft = nameOf(node.get(N('FT')));
    if (ft) return ft;
    const p = node.lookup(N('Parent'));
    node = p instanceof PDFDict ? p : undefined;
  }
  return '';
}

/** Drops kids without widgets on the copied pages; false: none left */
function prune(
  doc: PDFDocument,
  ref: PDFRef,
  d: PDFDict,
  widgets: Set<PDFRef>,
  seen: Set<PDFDict>
): boolean {
  if (isWidget(d)) return widgets.has(ref);
  if (seen.has(d)) return false;
  seen.add(d);
  const kids = d.lookup(N('Kids'));
  if (!(kids instanceof PDFArray)) return false;
  for (let i = kids.size() - 1; i >= 0; i--) {
    const k = kids.get(i);
    const kd = kids.lookup(i);
    if (
      !(k instanceof PDFRef) ||
      !(kd instanceof PDFDict) ||
      !prune(doc, k, kd, widgets, seen)
    )
      kids.remove(i);
  }
  return kids.size() > 0;
}

/* Layers (optional content): listed in the document's /OCProperties, whose
   default configuration /D says which are hidden. A layer it doesn't list
   shows. */

interface CopiedLayers {
  list: { ref: PDFRef; name: string; on: boolean; locked: boolean }[];
  /** /D's /AS: when printing or viewing turns some on or off by itself */
  events: PDFDict[];
}

const listIn = (d: PDFDict | undefined, key: string): PDFObject[] => {
  const a = d?.lookup(N(key));
  return a instanceof PDFArray ? a.asArray() : [];
};

function layersOf(doc: PDFDocument): CopiedLayers {
  const props = doc.catalog.lookup(N('OCProperties'));
  if (!(props instanceof PDFDict)) return { list: [], events: [] };
  const d = props.lookup(N('D'));
  const config = d instanceof PDFDict ? d : undefined;
  const off = new Set(listIn(config, 'OFF'));
  const on = new Set(listIn(config, 'ON'));
  const locked = new Set(listIn(config, 'Locked'));
  const hidden = nameOf(config?.lookup(N('BaseState'))) === 'OFF';
  const list = listIn(props, 'OCGs').flatMap((ref) => {
    if (!(ref instanceof PDFRef)) return [];
    const dict = doc.context.lookup(ref);
    return [
      {
        ref,
        name: dict instanceof PDFDict ? textOf(dict.lookup(N('Name'))) : '',
        on: off.has(ref) ? false : on.has(ref) || !hidden,
        locked: locked.has(ref),
      },
    ];
  });
  const events = listIn(config, 'AS')
    .map((e) => (e instanceof PDFRef ? doc.context.lookup(e) : e))
    .filter((e): e is PDFDict => e instanceof PDFDict);
  return { list, events };
}

/** A layer with the name and state of one here is that one (the pages come
 *  back to the document they're from, or it's made the same way) */
function shareLayers(
  dest: PDFDocument,
  { list }: CopiedLayers,
  memo: Map<PDFObject, PDFObject>
) {
  if (!list.length) return;
  const here = layersOf(dest).list;
  for (const l of list) {
    const same = here.find((h) => l.name && h.name === l.name && h.on === l.on);
    if (same) memo.set(l.ref, same.ref);
  }
}

/** The copied pages' other layers join the document's */
function joinLayers(
  dest: PDFDocument,
  { list, events }: CopiedLayers,
  memo: Map<PDFObject, PDFObject>
) {
  const ctx = dest.context;
  const known = new Set(layersOf(dest).list.map((l) => l.ref));
  const fresh = list.flatMap((l) => {
    const to = memo.get(l.ref);
    return to instanceof PDFRef && !known.has(to) ? [{ ...l, ref: to }] : [];
  });
  if (!fresh.length) return;
  const dictIn = (d: PDFDict, key: string) => {
    let v = d.lookup(N(key));
    if (!(v instanceof PDFDict)) d.set(N(key), (v = ctx.obj({})));
    return v as PDFDict;
  };
  const add = (d: PDFDict, key: string, items: PDFObject[]) => {
    if (!items.length) return;
    let a = d.lookup(N(key));
    if (!(a instanceof PDFArray)) d.set(N(key), (a = ctx.obj([])));
    items.forEach((x) => (a as PDFArray).push(x));
  };
  const refs = (of: typeof fresh) => of.map((l) => l.ref);
  const props = dictIn(dest.catalog, 'OCProperties');
  add(props, 'OCGs', refs(fresh));
  const config = dictIn(props, 'D');
  add(config, 'Order', refs(fresh));
  add(config, 'ON', refs(fresh.filter((l) => l.on)));
  add(config, 'OFF', refs(fresh.filter((l) => !l.on)));
  add(config, 'Locked', refs(fresh.filter((l) => l.locked)));
  const joined = new Set(refs(fresh));
  add(
    config,
    'AS',
    events.flatMap((e) => {
      const ocgs = listIn(e, 'OCGs')
        .map((r) => memo.get(r))
        .filter((r): r is PDFRef => r instanceof PDFRef && joined.has(r));
      if (!ocgs.length) return [];
      return [
        ctx.obj({
          Event: N(nameOf(e.lookup(N('Event'))) || 'View'),
          Category: listIn(e, 'Category').map((c) => N(nameOf(c))),
          OCGs: ocgs,
        }),
      ];
    })
  );
}

/** What a field is filled in with, to compare (nothing, an empty text and an
 *  unticked box are the same: not filled in) */
function valueOf(field: PDFDict): string {
  const say = (v: PDFObject | undefined): string => {
    if (v instanceof PDFName) {
      const name = v.decodeText();
      return name === 'Off' ? '' : name;
    }
    if (v instanceof PDFArray)
      return JSON.stringify(v.asArray().map((_, i) => say(v.lookup(i))));
    // (a signature, a long text kept as a stream: like no other)
    return v instanceof PDFDict || v instanceof PDFStream
      ? `${(unlike += 1)}:`
      : textOf(v);
  };
  return say(field.lookup(N('V')));
}
let unlike = 0;

function uniqueName(name: string, doc: PDFDocument, list: PDFArray): string {
  const used = new Set(
    list.asArray().map((r) => {
      const d = doc.context.lookup(r);
      return d instanceof PDFDict ? textOf(d.lookup(N('T'))) : '';
    })
  );
  let n = 2;
  while (used.has(`${name}_${n}`)) n++;
  return `${name}_${n}`;
}

/**
 * A copied field joins the fields in `list` (the form's /Fields, or a
 * field's /Kids under `parent`): as another widget of a field with its
 * name, kind and value, its kids joining a group with its name, or under a
 * name of its own when the one with its name is of another kind or filled in
 * differently.
 */
function joinForm(
  doc: PDFDocument,
  list: PDFArray,
  ref: PDFRef,
  parent: PDFRef | undefined
) {
  const f = doc.context.lookup(ref);
  if (!(f instanceof PDFDict)) return;
  const add = () => {
    list.push(ref);
    if (parent) f.set(N('Parent'), parent);
    else f.delete(N('Parent'));
  };
  const name = textOf(f.lookup(N('T')));
  const otherRef = name
    ? list.asArray().find((r) => {
        const d = doc.context.lookup(r);
        return d instanceof PDFDict && textOf(d.lookup(N('T'))) === name;
      })
    : undefined;
  const other = otherRef ? doc.context.lookup(otherRef) : undefined;
  if (!(otherRef instanceof PDFRef) || !(other instanceof PDFDict))
    return add();
  if (otherRef === ref) return;
  const terminal = isTerminal(doc, f);
  const otherTerminal = isTerminal(doc, other);
  if (
    terminal &&
    otherTerminal &&
    fieldType(f) === fieldType(other) &&
    valueOf(f) === valueOf(other)
  ) {
    // Another widget of that field (its value is the field's)
    let target = other;
    let targetRef: PDFRef = otherRef;
    if (isWidget(other) && splitField(doc, otherRef, other)) {
      const p = other.get(N('Parent'));
      const pd = other.lookup(N('Parent'));
      if (p instanceof PDFRef && pd instanceof PDFDict) {
        targetRef = p;
        target = pd;
      }
    }
    let kids = target.lookup(N('Kids'));
    if (!(kids instanceof PDFArray)) {
      kids = doc.context.obj([]);
      target.set(N('Kids'), kids);
    }
    const into = kids as PDFArray;
    const widgets: PDFRef[] = [];
    if (isWidget(f)) {
      for (const k of [...FIELD_KEYS, 'Kids']) f.delete(N(k));
      widgets.push(ref);
    } else {
      const own = f.lookup(N('Kids'));
      if (own instanceof PDFArray)
        for (const k of own.asArray()) if (k instanceof PDFRef) widgets.push(k);
    }
    for (const w of widgets) {
      const wd = doc.context.lookup(w);
      if (!(wd instanceof PDFDict)) continue;
      wd.set(N('Parent'), targetRef);
      if (!into.asArray().includes(w)) into.push(w);
    }
    return;
  }
  if (!terminal && !otherTerminal) {
    let kids = other.lookup(N('Kids'));
    if (!(kids instanceof PDFArray)) {
      kids = doc.context.obj([]);
      other.set(N('Kids'), kids);
    }
    const own = f.lookup(N('Kids'));
    if (own instanceof PDFArray)
      for (const k of own.asArray())
        if (k instanceof PDFRef) joinForm(doc, kids as PDFArray, k, otherRef);
    return;
  }
  f.set(N('T'), PDFHexString.fromText(uniqueName(name, doc, list)));
  add();
}

/** The source form's resources (fonts for the fields' text), default
 *  appearance and NeedAppearances, where this form has none of its own */
function bringFormResources(
  dest: PDFDocument,
  src: PDFDocument,
  copier: PDFObjectCopier,
  form: PDFDict
) {
  const srcForm = src.catalog.lookup(N('AcroForm'));
  if (!(srcForm instanceof PDFDict)) return;
  const dr = srcForm.get(N('DR'));
  if (dr) {
    const copied = copier.copy(dr);
    const copiedDict =
      copied instanceof PDFRef ? dest.context.lookup(copied) : copied;
    const own = form.lookup(N('DR'));
    if (!(own instanceof PDFDict)) form.set(N('DR'), copied);
    else if (copiedDict instanceof PDFDict)
      for (const [cat, sub] of copiedDict.entries()) {
        const from = dest.context.lookup(sub);
        const to = own.lookup(cat);
        if (!(to instanceof PDFDict) || !(from instanceof PDFDict)) {
          if (!own.has(cat)) own.set(cat, sub);
          continue;
        }
        for (const [k, v] of from.entries()) if (!to.has(k)) to.set(k, v);
      }
  }
  const da = srcForm.lookup(N('DA'));
  if (da && !form.has(N('DA'))) form.set(N('DA'), da);
  if (srcForm.lookup(N('NeedAppearances'))?.toString() === 'true')
    form.set(N('NeedAppearances'), dest.context.obj(true));
}

/** A link (or popup) that went to something not copied goes */
function pointsNowhere(a: PDFDict): boolean {
  const t = targetOf(a);
  return !!t && t.get(0) === PDFNull;
}

/**
 * Copies of pages of another document, not yet in this one's page tree
 * (insert them with doc.insertPage or addPage), in the order asked (a page
 * asked for twice is copied twice). Their form fields are in this
 * document's form; see the top of this file.
 */
export async function copyPagesFrom(
  dest: PDFDocument,
  src: PDFDocument,
  indices: number[]
): Promise<PDFPage[]> {
  await src.flush();
  const copier = PDFObjectCopier.for(src.context, dest.context);
  // (the copier's memo: references mapped in advance, to the copies of
  // the pages asked for, and to nothing for what mustn't come along)
  const memo = (
    copier as unknown as { traversedObjects: Map<PDFObject, PDFObject> }
  ).traversedObjects;
  const srcPages = src.getPages();
  const chosen = [...new Set(indices)];
  const chosenRefs = new Set(chosen.map((i) => srcPages[i].ref));
  const chosenAnnots = new Set<PDFRef>();
  for (const i of chosen)
    for (const a of annotRefs(srcPages[i].node)) chosenAnnots.add(a);
  for (const p of srcPages) {
    if (chosenRefs.has(p.ref)) continue;
    memo.set(p.ref, PDFNull);
    for (const a of annotRefs(p.node))
      if (!chosenAnnots.has(a)) memo.set(a, PDFNull);
  }
  const layers = layersOf(src);
  shareLayers(dest, layers, memo);
  for (const i of chosen) {
    // (articles' beads, which lead to every page of the article)
    const beads = srcPages[i].node.lookup(N('B'));
    if (beads instanceof PDFArray)
      for (const b of beads.asArray())
        if (b instanceof PDFRef) memo.set(b, PDFNull);
    memo.set(srcPages[i].ref, dest.context.nextRef());
  }
  const made = new Map<number, PDFPage>();
  const widgets = new Set<PDFRef>();
  for (const i of chosen) {
    const ref = memo.get(srcPages[i].ref) as PDFRef;
    const leaf = copier.copy(srcPages[i].node) as PDFPageLeaf;
    dest.context.assign(ref, leaf);
    leaf.delete(N('StructParents'));
    leaf.delete(N('B'));
    const annots = leaf.lookup(N('Annots'));
    if (annots instanceof PDFArray)
      for (let k = annots.size() - 1; k >= 0; k--) {
        const a = annots.lookup(k);
        if (!(a instanceof PDFDict)) {
          annots.remove(k);
          continue;
        }
        a.delete(N('StructParent'));
        if (a.get(N('P')) === PDFNull) a.set(N('P'), ref);
        for (const key of ['Popup', 'IRT'])
          if (a.get(N(key)) === PDFNull) a.delete(N(key));
        const kind = nameOf(a.get(N('Subtype')));
        if (
          (kind === 'Popup' && a.get(N('Parent')) === PDFNull) ||
          (kind === 'Link' && pointsNowhere(a))
        ) {
          annots.remove(k);
          continue;
        }
        const r = annots.get(k);
        if (kind === 'Widget' && r instanceof PDFRef) widgets.add(r);
      }
    made.set(i, PDFPage.of(leaf, ref, dest));
  }
  joinLayers(dest, layers, memo);
  // The copied fields, from their widgets up
  const roots: PDFRef[] = [];
  for (const w of widgets) {
    let ref: PDFRef = w;
    for (let depth = 0; depth < 64; depth++) {
      const d = dest.context.lookup(ref);
      const p = d instanceof PDFDict ? d.get(N('Parent')) : undefined;
      if (
        !(p instanceof PDFRef) ||
        !(dest.context.lookup(p) instanceof PDFDict)
      )
        break;
      ref = p;
    }
    if (!roots.includes(ref)) roots.push(ref);
  }
  const fieldRoots = roots.filter((r) => {
    const d = dest.context.lookup(r);
    if (!(d instanceof PDFDict)) return false;
    // (a widget that is no field at all stays just an annotation)
    if (isWidget(d) && !d.has(N('T')) && !d.has(N('FT'))) return false;
    return prune(dest, r, d, widgets, new Set());
  });
  if (fieldRoots.length) {
    const form = dest.catalog.getOrCreateAcroForm().dict;
    let fields = form.lookup(N('Fields'));
    if (!(fields instanceof PDFArray)) {
      fields = dest.context.obj([]);
      form.set(N('Fields'), fields);
    }
    bringFormResources(dest, src, copier, form);
    for (const r of fieldRoots)
      joinForm(dest, fields as PDFArray, r, undefined);
  }
  // A page asked for again: a copy of its copy, made within this document
  const used = new Set<number>();
  return indices.map((i) => {
    const page = made.get(i)!;
    if (!used.has(i)) {
      used.add(i);
      return page;
    }
    return copyPageInDoc(dest, page);
  });
}
