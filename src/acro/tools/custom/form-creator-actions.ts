/**
 * Prepare a form: a field's actions. Acrobat's Field Properties ▸ Actions:
 * on each trigger (Mouse Up, Mouse Down, Mouse Enter, Mouse Exit, On
 * Focus, On Blur: the widget's /A and /AA U D E X Fo Bl) a list of
 * actions, run in order (chained by /Next): run a JavaScript, go to a
 * page view, open a web link, submit or reset the form, show or hide
 * fields, execute a menu item, import form data. Actions Paperwing can't
 * edit (play a sound or media, open a file…) are kept as they are, in
 * their place in the list.
 *
 * Apply writes every field again: each trigger left alone, and the
 * field's other actions (its Format, Validate and Calculate scripts while
 * they're left alone, page events, a list box's scripts…), are copied
 * back exactly as they were in the file.
 *
 * Everything is kept as plain data (a field's settings are copied and
 * undone as JSON, and can be pasted into another document), so each PDF
 * object is written down with what it holds, not where it was.
 */
import {
  PDFArray,
  PDFBool,
  PDFContext,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';
import type { PrepField } from './form-creator-model';
import {
  calculateScript,
  formatScripts,
  validateScript,
} from './form-creator-scripts';

/* The model --------------------------------------------------------------- */

/** The events a field's actions run on (Acrobat's Select Trigger) */
export type Trigger = 'U' | 'D' | 'E' | 'X' | 'Fo' | 'Bl';
export const TRIGGERS: { value: Trigger; label: string }[] = [
  { value: 'U', label: 'Mouse Up' },
  { value: 'D', label: 'Mouse Down' },
  { value: 'E', label: 'Mouse Enter' },
  { value: 'X', label: 'Mouse Exit' },
  { value: 'Fo', label: 'On Focus' },
  { value: 'Bl', label: 'On Blur' },
];
const TRIGGER_KEYS = TRIGGERS.map((t) => t.value);
const IS_TRIGGER = new Set<string>(TRIGGER_KEYS);

/** Go to a page view: how the page is shown (the destination's fit) */
export type ViewFit = 'Fit' | 'FitH' | 'FitV' | 'FitB' | 'XYZ';
/** Which fields a Submit or Reset takes: all, only these, all but these */
export type FieldSet = 'all' | 'only' | 'except';
export type SubmitFormat = 'FDF' | 'XFDF' | 'HTML' | 'PDF';

export type ActionBody =
  | { kind: 'js'; script: string }
  | {
      kind: 'goto';
      /** Page index, from 0 */
      page: number;
      view: ViewFit;
      /** XYZ: the zoom in percent (null: as it is) */
      zoom?: number | null;
      left?: number | null;
      top?: number | null;
    }
  | { kind: 'uri'; url: string }
  | {
      kind: 'submit';
      url: string;
      format: SubmitFormat;
      fieldSet: FieldSet;
      fields: string[];
      /** Include fields with no value */
      empty: boolean;
      /** The flags as they were (the ones not set here are kept) */
      flags?: number;
    }
  | { kind: 'reset'; fieldSet: FieldSet; fields: string[]; flags?: number }
  | { kind: 'hide'; fields: string[]; hide: boolean }
  | { kind: 'named'; name: string }
  | { kind: 'import'; file: string }
  /** One Paperwing can't edit: kept as it is */
  | { kind: 'raw'; raw: RawPdf };

export type ActionKind = ActionBody['kind'];

/** An action of a trigger's list. One read from the file keeps what it
 *  was (`orig`): written back as it was while it's what it was. */
export type FieldAction = ActionBody & {
  orig?: { raw: RawPdf; was: string };
};

export type FieldActions = Partial<Record<Trigger, FieldAction[]>>;

/** The actions that can be added (Acrobat's Select Action) */
export const ACTION_KINDS: {
  value: Exclude<ActionKind, 'raw'>;
  label: string;
}[] = [
  { value: 'js', label: 'Run a JavaScript' },
  { value: 'goto', label: 'Go to a page view' },
  { value: 'uri', label: 'Open a web link' },
  { value: 'submit', label: 'Submit a form' },
  { value: 'reset', label: 'Reset a form' },
  { value: 'hide', label: 'Show/hide a field' },
  { value: 'named', label: 'Execute a menu item' },
  { value: 'import', label: 'Import form data' },
];

export const VIEW_FITS: { value: string; label: string }[] = [
  { value: 'Fit', label: 'Fit page' },
  { value: 'FitH', label: 'Fit width' },
  { value: 'FitV', label: 'Fit height' },
  { value: 'FitB', label: 'Fit visible' },
  { value: 'XYZ', label: 'Inherit zoom' },
  { value: 'zoom', label: 'Zoom' },
];

export const SUBMIT_FORMATS: { value: SubmitFormat; label: string }[] = [
  { value: 'FDF', label: 'FDF' },
  { value: 'XFDF', label: 'XFDF' },
  { value: 'HTML', label: 'HTML' },
  { value: 'PDF', label: 'PDF, the complete document' },
];

/** The menu items a form can run (the PDF standard's named actions, and
 *  Acrobat's most used) */
export const MENU_ITEMS: { value: string; label: string }[] = [
  { value: 'NextPage', label: 'Next page' },
  { value: 'PrevPage', label: 'Previous page' },
  { value: 'FirstPage', label: 'First page' },
  { value: 'LastPage', label: 'Last page' },
  { value: 'GoBack', label: 'Previous view' },
  { value: 'GoForward', label: 'Next view' },
  { value: 'Print', label: 'Print' },
  { value: 'SaveAs', label: 'Save as' },
  { value: 'Close', label: 'Close' },
  { value: 'FullScreen', label: 'Full screen mode' },
  { value: 'Find', label: 'Find' },
];

/** A new action of a kind, as Acrobat starts it */
export function newAction(
  kind: Exclude<ActionKind, 'raw'>,
  page = 0
): FieldAction {
  switch (kind) {
    case 'js':
      return { kind, script: '' };
    case 'goto':
      return { kind, page, view: 'Fit' };
    case 'uri':
      return { kind, url: '' };
    case 'submit':
      return {
        kind,
        url: '',
        format: 'FDF',
        fieldSet: 'all',
        fields: [],
        empty: false,
      };
    case 'reset':
      return { kind, fieldSet: 'all', fields: [] };
    case 'hide':
      return { kind, fields: [], hide: true };
    case 'named':
      return { kind, name: 'NextPage' };
    case 'import':
      return { kind, file: '' };
  }
}

/** What a field's actions are written from */
export type ActionField = Pick<
  PrepField,
  | 'type'
  | 'dateFormat'
  | 'format'
  | 'validate'
  | 'calculate'
  | 'actions'
  | 'keptActions'
>;

/** A PDF object as plain data */
export type RawPdf =
  | null
  | boolean
  | number
  | RawPdf[]
  | { n: string } // name
  | { s: string } // literal string, as written (escapes and all)
  | { h: string } // hex string
  | { d: Record<string, RawPdf> }
  | { st: Record<string, RawPdf>; b: string } // stream: its dictionary, bytes as Latin-1
  | { p: number }; // a page, by index

export interface KeptActions {
  /** The field's additional actions (/AA: keystroke, format, validate,
   *  calculate) */
  field: Record<string, RawPdf>;
  /** Its widget's (/AA: mouse, focus and page events), and its own
   *  action (/A: a mouse up) */
  widget: Record<string, RawPdf>;
  a?: RawPdf;
  /** What the settings read from them were: one changed since is
   *  written anew, the rest copied */
  seen: ActionKeys;
}

/** A widget's events (the rest are the field's: K F V C) */
const WIDGET_EVENTS = new Set([
  'E',
  'X',
  'D',
  'U',
  'Fo',
  'Bl',
  'PO',
  'PC',
  'PV',
  'PI',
]);

/** (a crafted file can chain actions without end) */
const MAX_NODES = 20_000;
const MAX_CHAIN = 500;

/* Plain data ---------------------------------------------------------------- */

/** A PDF object as plain data (pages by index, other objects copied in;
 *  a loop of references ends in null) */
export function rawOf(pdfDoc: PDFDocument, obj: PDFObject | undefined): RawPdf {
  const pages = pdfDoc.getPages().map((p) => p.ref);
  let nodes = 0;
  const walk = (o: PDFObject | undefined, path: Set<PDFRef>): RawPdf => {
    if (++nodes > MAX_NODES || o === undefined) return null;
    if (o instanceof PDFRef) {
      const page = pages.findIndex((r) => r === o);
      if (page >= 0) return { p: page };
      if (path.has(o)) return null;
      const target = pdfDoc.context.lookup(o);
      // (another part of the document: not an action's to copy)
      if (target instanceof PDFDict) {
        const type = target.get(PDFName.of('Type'));
        if (
          type instanceof PDFName &&
          ['Page', 'Pages', 'Catalog'].includes(type.decodeText())
        )
          return null;
      }
      return walk(target, new Set(path).add(o));
    }
    if (o instanceof PDFName) return { n: o.decodeText() };
    if (o instanceof PDFString) return { s: o.asString() };
    if (o instanceof PDFHexString) return { h: o.asString() };
    if (o instanceof PDFNumber) return o.asNumber();
    if (o instanceof PDFBool) return o.asBoolean();
    if (o instanceof PDFArray) return o.asArray().map((x) => walk(x, path));
    const dictOf = (d: PDFDict) => {
      const out: Record<string, RawPdf> = {};
      for (const [k, v] of d.entries()) out[k.decodeText()] = walk(v, path);
      return out;
    };
    if (o instanceof PDFRawStream) {
      const st = dictOf(o.dict);
      delete st.Length;
      let b = '';
      for (const byte of o.asUint8Array()) b += String.fromCharCode(byte);
      return { st, b };
    }
    if (o instanceof PDFDict) return { d: dictOf(o) };
    return null;
  };
  return walk(obj, new Set());
}

/** Plain data back as a PDF object, in `pdfDoc` */
export function pdfOf(pdfDoc: PDFDocument, raw: RawPdf): PDFObject {
  const { context } = pdfDoc;
  if (raw === null) return PDFNull;
  if (typeof raw === 'boolean') return raw ? PDFBool.True : PDFBool.False;
  if (typeof raw === 'number') return PDFNumber.of(raw);
  if (Array.isArray(raw)) {
    const arr = PDFArray.withContext(context);
    for (const x of raw) arr.push(pdfOf(pdfDoc, x));
    return arr;
  }
  if ('n' in raw) return PDFName.of(raw.n);
  if ('s' in raw) return PDFString.of(raw.s);
  if ('h' in raw) return PDFHexString.of(raw.h);
  if ('p' in raw) return pdfDoc.getPages()[raw.p]?.ref ?? PDFNull;
  const dictOf = (entries: Record<string, RawPdf>) => {
    const d = PDFDict.withContext(context);
    for (const [k, v] of Object.entries(entries))
      d.set(PDFName.of(k), pdfOf(pdfDoc, v));
    return d;
  };
  if ('st' in raw) {
    const bytes = Uint8Array.from(raw.b, (c) => c.charCodeAt(0));
    // (a stream is always its own object)
    return context.register(PDFRawStream.of(dictOf(raw.st), bytes));
  }
  return dictOf(raw.d);
}

/** Text as a PDF string: literal (escaped) when it's plain ASCII, as
 *  Acrobat writes it, else UTF-16 (pdf-lib writes literals unescaped) */
export function pdfText(text: string): PDFString | PDFHexString {
  return /^[\x20-\x7e\t\r\n]*$/.test(text)
    ? PDFString.of(
        text
          .replace(/\\/g, '\\\\')
          .replace(/\(/g, '\\(')
          .replace(/\)/g, '\\)')
          .replace(/\r/g, '\\r')
      )
    : PDFHexString.fromText(text);
}

const nameOf = (x: RawPdf | undefined): string | undefined =>
  x && typeof x === 'object' && 'n' in x ? x.n : undefined;
const numOf = (x: RawPdf | undefined): number | undefined =>
  typeof x === 'number' && Number.isFinite(x) ? x : undefined;
const dictOfRaw = (x: RawPdf | undefined): Record<string, RawPdf> | null =>
  x && typeof x === 'object' && 'd' in x ? x.d : null;

/** A stream's dictionary as a PDF dictionary (its filters, to decode it) */
function streamDict(ctx: PDFContext, st: Record<string, RawPdf>): PDFDict {
  const conv = (r: RawPdf): PDFObject => {
    if (r === null) return PDFNull;
    if (typeof r === 'number') return PDFNumber.of(r);
    if (typeof r === 'boolean') return r ? PDFBool.True : PDFBool.False;
    if (Array.isArray(r)) {
      const a = PDFArray.withContext(ctx);
      for (const x of r) a.push(conv(x));
      return a;
    }
    if ('n' in r) return PDFName.of(r.n);
    if ('d' in r) {
      const d = PDFDict.withContext(ctx);
      for (const [k, v] of Object.entries(r.d)) d.set(PDFName.of(k), conv(v));
      return d;
    }
    return PDFNull;
  };
  return conv({ d: st }) as PDFDict;
}

/** The text a string, a name or a stream holds (undefined: none) */
export function textOfRaw(x: RawPdf | undefined): string | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  try {
    if ('s' in x) return PDFString.of(x.s).decodeText();
    if ('h' in x) return PDFHexString.of(x.h).decodeText();
    // (BentoPDF wrote its button scripts as names)
    if ('n' in x) return x.n;
    if ('st' in x) {
      const ctx = PDFContext.create();
      const bytes = Uint8Array.from(x.b, (c) => c.charCodeAt(0));
      const data = decodePDFRawStream(
        PDFRawStream.of(streamDict(ctx, x.st), bytes)
      ).decode();
      if (data[0] === 0xfe && data[1] === 0xff)
        return new TextDecoder('utf-16be').decode(data.subarray(2));
      return new TextDecoder('latin1').decode(data);
    }
  } catch {
    /* unreadable */
  }
  return undefined;
}

/** JSON with its keys in order: the same for the same content */
function stableKey(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, (x as Record<string, unknown>)[k]])
        )
      : x
  );
}

/** What an action does, without what it was (to tell it was changed) */
export function bodyKey(a: FieldAction): string {
  const { orig: _orig, ...body } = a;
  return stableKey(body);
}

/* Reading ------------------------------------------------------------------ */

/** The actions of a chain (an action, its /Next, theirs…), in the order
 *  they run, each without its /Next */
export function chainOf(raw: RawPdf | undefined): RawPdf[] {
  const out: RawPdf[] = [];
  const walk = (r: RawPdf | undefined) => {
    if (out.length >= MAX_CHAIN || r === undefined || r === null) return;
    if (Array.isArray(r)) {
      for (const x of r) walk(x);
      return;
    }
    const d = dictOfRaw(r);
    if (!d) return;
    const { Next, ...rest } = d;
    out.push({ d: rest });
    walk(Next);
  };
  walk(raw);
  return out;
}

/** A field's full name, from its dictionary as plain data (its /T and its
 *  parents') */
function fullNameOf(d: Record<string, RawPdf>): string | null {
  const parts: string[] = [];
  let cur: Record<string, RawPdf> | null = d;
  for (let i = 0; cur && i < 50; i++) {
    const t = textOfRaw(cur.T);
    if (t !== undefined) parts.unshift(t);
    cur = dictOfRaw(cur.Parent);
  }
  return parts.length ? parts.join('.') : null;
}

/** Field names, from a list of names or fields (null: one can't be read) */
function namesOf(x: RawPdf | undefined): string[] | null {
  if (x === undefined || x === null) return [];
  const items = Array.isArray(x) ? x : [x];
  const out: string[] = [];
  for (const it of items) {
    const d = dictOfRaw(it);
    const name = d ? fullNameOf(d) : (textOfRaw(it) ?? null);
    if (name === null) return null;
    out.push(name);
  }
  return out;
}

/** A file specification's file name or address */
function fileOf(x: RawPdf | undefined): string | undefined {
  const d = dictOfRaw(x);
  if (d) return textOfRaw(d.UF) ?? textOfRaw(d.F);
  return textOfRaw(x);
}

const SUBMIT_BITS = 1 | 2 | 4 | 32 | 256;

/** One action (as plain data, without its /Next) in the model's terms */
export function parseAction(raw: RawPdf): FieldAction {
  const keep: FieldAction = { kind: 'raw', raw };
  const d = dictOfRaw(raw);
  if (!d) return keep;
  const body = ((): ActionBody | null => {
    switch (nameOf(d.S)) {
      case 'JavaScript': {
        const script = textOfRaw(d.JS);
        return script === undefined ? null : { kind: 'js', script };
      }
      case 'URI': {
        const url = textOfRaw(d.URI);
        return url === undefined ? null : { kind: 'uri', url };
      }
      case 'Named': {
        const name = nameOf(d.N);
        return name ? { kind: 'named', name } : null;
      }
      case 'ImportData': {
        const file = fileOf(d.F);
        return file === undefined ? null : { kind: 'import', file };
      }
      case 'Hide': {
        const fields = namesOf(d.T);
        if (!fields?.length) return null;
        return { kind: 'hide', fields, hide: d.H !== false };
      }
      case 'ResetForm': {
        const fields = namesOf(d.Fields);
        if (!fields) return null;
        const flags = numOf(d.Flags) ?? 0;
        return {
          kind: 'reset',
          fieldSet: !fields.length ? 'all' : flags & 1 ? 'except' : 'only',
          fields,
          ...(flags ? { flags } : {}),
        };
      }
      case 'SubmitForm': {
        const url = fileOf(d.F);
        const fields = namesOf(d.Fields);
        if (url === undefined || !fields) return null;
        const flags = numOf(d.Flags) ?? 0;
        return {
          kind: 'submit',
          url,
          format:
            flags & 256
              ? 'PDF'
              : flags & 32
                ? 'XFDF'
                : flags & 4
                  ? 'HTML'
                  : 'FDF',
          fieldSet: !fields.length ? 'all' : flags & 1 ? 'except' : 'only',
          fields,
          empty: !!(flags & 2),
          ...(flags ? { flags } : {}),
        };
      }
      case 'GoTo': {
        const dest = d.D;
        if (!Array.isArray(dest)) return null;
        const pageRef = dest[0];
        if (!pageRef || typeof pageRef !== 'object' || !('p' in pageRef))
          return null;
        const page = pageRef.p;
        const fit = nameOf(dest[1]);
        const n = (i: number) => (dest[i] === null ? null : numOf(dest[i]));
        if (fit === 'Fit' || fit === 'FitB')
          return { kind: 'goto', page, view: fit };
        if (fit === 'FitH')
          return { kind: 'goto', page, view: fit, top: n(2) ?? null };
        if (fit === 'FitV')
          return { kind: 'goto', page, view: fit, left: n(2) ?? null };
        if (fit === 'XYZ') {
          const z = n(4);
          return {
            kind: 'goto',
            page,
            view: fit,
            left: n(2) ?? null,
            top: n(3) ?? null,
            zoom: z ? Math.round(z * 10000) / 100 : null,
          };
        }
        return null;
      }
    }
    return null;
  })();
  if (!body) return keep;
  const a: FieldAction = body;
  a.orig = { raw, was: bodyKey(body) };
  return a;
}

/** The script that makes an image field ask for its picture */
const IMPORT_ICON = 'event.target.buttonImportIcon();';
const isImportIcon = (a: FieldAction | undefined) =>
  a?.kind === 'js' && a.script.includes('buttonImportIcon');

/** Each trigger's actions, from the widget's actions as they are in the
 *  file (a Mouse Up is the widget's /A, then its /AA /U); an image
 *  field's picture prompt isn't one of them (it's what the field is) */
export function triggersOf(
  kept: Pick<KeptActions, 'widget' | 'a'>,
  isImage = false
): FieldActions {
  const out: FieldActions = {};
  for (const t of TRIGGER_KEYS) {
    const raws =
      t === 'U'
        ? [...chainOf(kept.a), ...chainOf(kept.widget.U)]
        : chainOf(kept.widget[t]);
    const list = raws.map(parseAction);
    if (t === 'U' && isImage && isImportIcon(list[0])) list.shift();
    if (list.length) out[t] = list;
  }
  return out;
}

/* Keys: what's been changed ------------------------------------------------ */

/** What each part of a field's actions was read as (Format, Validate and
 *  Calculate by the scripts they make, so a setting changed and changed
 *  back, or filled in with its defaults, still counts as untouched; each
 *  trigger by its list), to tell whether it's been changed */
export interface ActionKeys {
  format: string;
  validate: string;
  calculate: string;
  triggers: Partial<Record<Trigger, string>>;
}

export function triggerKeys(f: Pick<ActionField, 'actions'>) {
  const out: Partial<Record<Trigger, string>> = {};
  for (const t of TRIGGER_KEYS)
    out[t] = stableKey(f.actions?.[t]?.length ? f.actions[t] : []);
  return out;
}

export function actionKeys(f: ActionField): ActionKeys {
  return {
    format: JSON.stringify(
      formatScripts(
        f.type === 'date'
          ? { kind: 'date', pattern: f.dateFormat || 'mm/dd/yyyy' }
          : (f.format ?? { kind: 'none' })
      )
    ),
    validate: validateScript(f.validate ?? { kind: 'none' }),
    calculate: calculateScript(f.calculate ?? { kind: 'none' }),
    triggers: triggerKeys(f),
  };
}

/** The keys each part writes in the field's /AA */
export const PART_KEYS: Record<
  Exclude<keyof ActionKeys, 'triggers'>,
  string[]
> = {
  format: ['F', 'K'],
  validate: ['V'],
  calculate: ['C'],
};

/**
 * The actions of a field and one of its widgets, as they are in the file.
 * A widget's events go on the widget, as Acrobat keeps them: when the
 * field and its widget are one dictionary they're split by event, and a
 * widget's event found on a separate field dictionary (as older Paperwing
 * wrote them) is moved to the widget.
 */
export function readKept(
  pdfDoc: PDFDocument,
  fieldDict: PDFDict,
  widgetDict: PDFDict
): Omit<KeptActions, 'seen'> {
  const field: Record<string, RawPdf> = {};
  const widget: Record<string, RawPdf> = {};
  const aaOf = (d: PDFDict) =>
    pdfDoc.context.lookupMaybe(d.get(PDFName.of('AA')), PDFDict);
  for (const [k, v] of aaOf(fieldDict)?.entries() ?? []) {
    const key = k.decodeText();
    (WIDGET_EVENTS.has(key) ? widget : field)[key] = rawOf(pdfDoc, v);
  }
  if (widgetDict !== fieldDict)
    for (const [k, v] of aaOf(widgetDict)?.entries() ?? [])
      widget[k.decodeText()] = rawOf(pdfDoc, v);
  const a = widgetDict.get(PDFName.of('A')) ?? fieldDict.get(PDFName.of('A'));
  return { field, widget, ...(a ? { a: rawOf(pdfDoc, a) } : {}) };
}

/* Writing ------------------------------------------------------------------ */

/** Sets or takes away a dictionary's /AA from its entries */
function setAA(
  pdfDoc: PDFDocument,
  dict: PDFDict,
  entries: Map<string, PDFObject>
) {
  if (!entries.size) {
    dict.delete(PDFName.of('AA'));
    return;
  }
  const aa = PDFDict.withContext(pdfDoc.context);
  for (const [k, v] of entries) aa.set(PDFName.of(k), v);
  dict.set(PDFName.of('AA'), aa);
}

/** A web address as a link takes it: https:// in front of one typed
 *  without a scheme ("example.com"), and 7-bit (as /URI must be) */
export function linkAddress(url: string): string {
  let u = url.trim();
  if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
  // (spaces and other letters encoded; what's encoded already stays)
  return u.replace(/[^\x21-\x7e]+/g, (m) => encodeURIComponent(m));
}

/** One action as a PDF dictionary (as it was in the file, while it's
 *  what it was) */
export function actionDict(pdfDoc: PDFDocument, a: FieldAction): PDFDict {
  if (a.kind === 'raw') return pdfOf(pdfDoc, a.raw) as PDFDict;
  if (a.orig && a.orig.was === bodyKey(a))
    return pdfOf(pdfDoc, a.orig.raw) as PDFDict;
  const ctx = pdfDoc.context;
  const d = ctx.obj({ Type: 'Action' }) as PDFDict;
  const set = (k: string, v: PDFObject) => d.set(PDFName.of(k), v);
  const names = (list: string[]) =>
    list.length === 1 ? pdfText(list[0]) : ctx.obj(list.map((n) => pdfText(n)));
  switch (a.kind) {
    case 'js':
      set('S', PDFName.of('JavaScript'));
      set('JS', pdfText(a.script));
      break;
    case 'uri':
      set('S', PDFName.of('URI'));
      set('URI', pdfText(linkAddress(a.url)));
      break;
    case 'named':
      set('S', PDFName.of('Named'));
      set('N', PDFName.of(a.name || 'NextPage'));
      break;
    case 'import':
      set('S', PDFName.of('ImportData'));
      set('F', pdfText(a.file));
      break;
    case 'hide':
      set('S', PDFName.of('Hide'));
      set('T', names(a.fields));
      if (!a.hide) set('H', PDFBool.False);
      break;
    case 'reset': {
      set('S', PDFName.of('ResetForm'));
      const some = a.fieldSet !== 'all' && a.fields.length > 0;
      if (some) set('Fields', ctx.obj(a.fields.map((n) => pdfText(n))));
      const flags =
        ((a.flags ?? 0) & ~1) | (some && a.fieldSet === 'except' ? 1 : 0);
      if (flags) set('Flags', PDFNumber.of(flags));
      break;
    }
    case 'submit': {
      set('S', PDFName.of('SubmitForm'));
      const spec = ctx.obj({ FS: 'URL' }) as PDFDict;
      spec.set(PDFName.of('F'), pdfText(linkAddress(a.url)));
      set('F', spec);
      const some =
        a.format !== 'PDF' && a.fieldSet !== 'all' && a.fields.length > 0;
      if (some) set('Fields', ctx.obj(a.fields.map((n) => pdfText(n))));
      const flags =
        ((a.flags ?? 0) & ~SUBMIT_BITS) |
        (some && a.fieldSet === 'except' ? 1 : 0) |
        (a.empty ? 2 : 0) |
        (a.format === 'HTML' ? 4 : 0) |
        (a.format === 'XFDF' ? 32 : 0) |
        (a.format === 'PDF' ? 256 : 0);
      if (flags) set('Flags', PDFNumber.of(flags));
      break;
    }
    case 'goto': {
      set('S', PDFName.of('GoTo'));
      const pages = pdfDoc.getPages();
      const page =
        pages[Math.max(0, Math.min(pages.length - 1, a.page))]?.ref ?? PDFNull;
      const num = (v: number | null | undefined) =>
        v === null || v === undefined ? PDFNull : PDFNumber.of(v);
      const dest: PDFObject[] = [page, PDFName.of(a.view)];
      if (a.view === 'FitH') dest.push(num(a.top));
      if (a.view === 'FitV') dest.push(num(a.left));
      if (a.view === 'XYZ')
        dest.push(
          num(a.left),
          num(a.top),
          a.zoom ? PDFNumber.of(a.zoom / 100) : PDFNull
        );
      set('D', ctx.obj(dest));
      break;
    }
  }
  return d;
}

/** A trigger's actions as one chain (each the next's /Next); undefined
 *  for none */
export function writeChain(
  pdfDoc: PDFDocument,
  list: FieldAction[]
): PDFDict | undefined {
  let next: PDFDict | undefined;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = actionDict(pdfDoc, list[i]);
    if (next) d.set(PDFName.of('Next'), next);
    else d.delete(PDFName.of('Next'));
    next = d;
  }
  return next;
}

/**
 * The field's own additional actions: the kept ones copied, and each part
 * the user changed (or every part, for a field that has none kept)
 * written from `scripts` (an empty script takes the action away).
 */
export function writeFieldAA(
  pdfDoc: PDFDocument,
  dict: PDFDict,
  field: ActionField,
  scripts: () => Record<string, string>,
  jsAction: (js: string) => PDFObject
) {
  const kept = field.keptActions;
  const now = actionKeys(field);
  const entries = new Map<string, PDFObject>();
  for (const [k, raw] of Object.entries(kept?.field ?? {}))
    entries.set(k, pdfOf(pdfDoc, raw));
  let made: Record<string, string> | undefined;
  for (const part of ['format', 'validate', 'calculate'] as const) {
    if (kept && kept.seen[part] === now[part]) continue;
    made ??= scripts();
    for (const key of PART_KEYS[part]) {
      const js = made[key] ?? '';
      if (js.trim()) entries.set(key, jsAction(js));
      else entries.delete(key);
    }
  }
  setAA(pdfDoc, dict, entries);
}

/**
 * A widget's actions: each trigger left alone copied as it was in the
 * file, each one changed (or every one, for a new field) written from its
 * list: a Mouse Up as the widget's /A, as Acrobat writes it (an image
 * field's picture prompt first), the others in its /AA. Its other events
 * (page open and close…) are copied as they were.
 */
export function writeWidgetActions(
  pdfDoc: PDFDocument,
  widgetDict: PDFDict,
  field: ActionField
): void {
  const kept = field.keptActions;
  const now = triggerKeys(field);
  const untouched = (t: Trigger) =>
    !!kept?.seen.triggers && kept.seen.triggers[t] === now[t];
  let a: PDFObject | undefined;
  const fresh = new Map<string, PDFDict>();
  for (const t of TRIGGER_KEYS) {
    if (untouched(t)) {
      if (t === 'U' && kept?.a !== undefined) a = pdfOf(pdfDoc, kept.a);
      continue;
    }
    const list = [...(field.actions?.[t] ?? [])];
    if (t === 'U' && field.type === 'image')
      list.unshift({ kind: 'js', script: IMPORT_ICON });
    const chain = writeChain(pdfDoc, list);
    if (!chain) continue;
    if (t === 'U') a = chain;
    else fresh.set(t, chain);
  }
  // (in the order they were in: what's left alone as it was)
  const entries = new Map<string, PDFObject>();
  for (const [k, raw] of Object.entries(kept?.widget ?? {})) {
    if (!IS_TRIGGER.has(k) || untouched(k as Trigger))
      entries.set(k, pdfOf(pdfDoc, raw));
    else if (fresh.has(k)) entries.set(k, fresh.get(k)!);
  }
  for (const [k, chain] of fresh) if (!entries.has(k)) entries.set(k, chain);
  setAA(pdfDoc, widgetDict, entries);
  if (a) widgetDict.set(PDFName.of('A'), a);
  else widgetDict.delete(PDFName.of('A'));
}

/** Whether an action is one plain script (no actions chained after it) */
export function isPlainScript(raw: RawPdf | undefined): boolean {
  const d = dictOfRaw(raw);
  return !!d && nameOf(d.S) === 'JavaScript' && d.Next === undefined;
}

/** Fields renamed: the actions that name them follow */
export function renameInActions(
  fields: Pick<PrepField, 'actions'>[],
  from: string,
  to: string
): void {
  if (from === to) return;
  for (const f of fields)
    for (const list of Object.values(f.actions ?? {}))
      for (const a of list ?? [])
        if (
          (a.kind === 'hide' || a.kind === 'reset' || a.kind === 'submit') &&
          a.fields.includes(from)
        )
          a.fields = a.fields.map((n) => (n === from ? to : n));
}

/* In words ----------------------------------------------------------------- */

const EVENTS: Record<string, string> = {
  A: 'Mouse Up',
  U: 'Mouse Up',
  D: 'Mouse Down',
  E: 'Mouse Enter',
  X: 'Mouse Exit',
  Fo: 'On Focus',
  Bl: 'On Blur',
  PO: 'Page Open',
  PC: 'Page Close',
  PV: 'Page Visible',
  PI: 'Page Invisible',
  K: 'Keystroke',
  F: 'Format',
  V: 'Validate',
  C: 'Calculate',
};

const ACTIONS: Record<string, string> = {
  JavaScript: 'Run a JavaScript',
  SubmitForm: 'Submit a form',
  ResetForm: 'Reset a form',
  ImportData: 'Import form data',
  Named: 'Execute a menu item',
  URI: 'Open a web link',
  GoTo: 'Go to a page view',
  GoToR: 'Go to a page view in another document',
  GoToE: 'Go to an attached document',
  Launch: 'Open a file',
  Hide: 'Show/hide a field',
  Sound: 'Play a sound',
  Movie: 'Play media',
  Rendition: 'Play media',
  GoTo3DView: 'Set a 3D view',
  SetOCGState: 'Set layer visibility',
  Thread: 'Read an article',
  Trans: 'Page transition',
};

/** An action kept as it is, by what it does */
function rawLabel(raw: RawPdf): string {
  const s = nameOf(dictOfRaw(raw)?.S) ?? '';
  return ACTIONS[s] ?? (s || 'Action');
}

function describeRaw(raw: RawPdf): string {
  const d = dictOfRaw(raw);
  if (!d) return 'Action';
  const words = rawLabel(raw);
  return d.Next !== undefined ? `${words}, and more` : words;
}

const listed = (names: string[]) => names.join(', ');

/** What an action is and does, in a few words: "Open a web link",
 *  "https://example.com" */
export function describeAction(a: FieldAction): {
  title: string;
  detail: string;
} {
  const title =
    a.kind === 'raw'
      ? rawLabel(a.raw)
      : (ACTION_KINDS.find((k) => k.value === a.kind)?.label ?? 'Action');
  switch (a.kind) {
    case 'js': {
      const line = a.script
        .split(/\r\n|\r|\n/)
        .map((l) => l.trim())
        .find(Boolean);
      return { title, detail: line ?? '(empty)' };
    }
    case 'goto': {
      const view =
        a.view === 'XYZ'
          ? a.zoom
            ? `${a.zoom}%`
            : 'Inherit zoom'
          : (VIEW_FITS.find((v) => v.value === a.view)?.label ?? a.view);
      return { title, detail: `Page ${a.page + 1}, ${view}` };
    }
    case 'uri':
      return { title, detail: a.url || '(no address)' };
    case 'submit':
      return {
        title,
        detail: `${a.url || '(no address)'} (${a.format})`,
      };
    case 'reset':
      return {
        title,
        detail:
          a.fieldSet === 'all' || !a.fields.length
            ? 'All fields'
            : a.fieldSet === 'except'
              ? `All but ${listed(a.fields)}`
              : listed(a.fields),
      };
    case 'hide':
      return {
        title,
        detail: `${a.hide ? 'Hide' : 'Show'} ${listed(a.fields) || '(no field)'}`,
      };
    case 'named':
      return {
        title,
        detail: MENU_ITEMS.find((m) => m.value === a.name)?.label ?? a.name,
      };
    case 'import':
      return { title, detail: a.file || '(no file)' };
    case 'raw':
      return { title, detail: "Kept as it is: Paperwing can't edit it" };
  }
}

/**
 * The field's actions the Actions tab doesn't list (they're written back
 * as they are), as "Keystroke: Run a JavaScript": a list box's or
 * checkbox's scripts, a text field's format that chains more, page
 * events.
 */
export function otherActions(f: ActionField): string[] {
  const kept = f.keptActions;
  if (!kept) return [];
  const out: string[] = [];
  const scripted =
    f.type === 'text' || f.type === 'date' || f.type === 'dropdown';
  for (const [k, raw] of Object.entries(kept.field))
    // (Format, Validate and Calculate show what plain scripts do)
    if (!scripted || !['K', 'F', 'V', 'C'].includes(k) || !isPlainScript(raw))
      out.push(`${EVENTS[k] ?? k}: ${describeRaw(raw)}`);
  for (const [k, raw] of Object.entries(kept.widget))
    if (!IS_TRIGGER.has(k)) out.push(`${EVENTS[k] ?? k}: ${describeRaw(raw)}`);
  return out;
}
