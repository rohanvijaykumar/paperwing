/**
 * Prepare a form: a field's actions as they were in the file, kept so
 * Apply writes them back unchanged. Apply writes every field again, and
 * Paperwing reads only some actions into settings (Format, Validate,
 * Calculate, a button's action): the rest (Submit form, menu items,
 * chains of actions, mouse and focus events…), and those settings while
 * they're left alone, are copied back as they were.
 *
 * They're kept as plain data (a field's settings are copied and undone as
 * JSON, and can be pasted into another document), so each PDF object is
 * written down with what it holds, not where it was.
 */
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  type PDFDocument,
  type PDFObject,
} from 'pdf-lib';
import type { PrepField } from './form-creator-model';
import {
  calculateScript,
  formatScripts,
  validateScript,
} from './form-creator-scripts';

/** What a field's actions are written from */
export type ActionField = Pick<
  PrepField,
  | 'type'
  | 'dateFormat'
  | 'format'
  | 'validate'
  | 'calculate'
  | 'action'
  | 'actionUrl'
  | 'jsScript'
  | 'targetFieldName'
  | 'visibilityAction'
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

/** What each part of a field's actions was read as (Format, Validate and
 *  Calculate by the scripts they make, so a setting changed and changed
 *  back, or filled in with its defaults, still counts as untouched; a
 *  button's action by its settings), to tell whether it's been changed */
export interface ActionKeys {
  format: string;
  validate: string;
  calculate: string;
  button: string;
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
    button: JSON.stringify([
      f.type,
      f.action ?? null,
      f.actionUrl ?? null,
      f.jsScript ?? null,
      f.targetFieldName ?? null,
      f.visibilityAction ?? null,
    ]),
  };
}

/** The keys each part writes in the field's /AA */
export const PART_KEYS: Record<
  Exclude<keyof ActionKeys, 'button'>,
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

/** The widget's kept events, and its own action unless it's a button
 *  whose action was changed (that's written from its settings) */
export function writeWidgetActions(
  pdfDoc: PDFDocument,
  widgetDict: PDFDict,
  field: ActionField
): { keptA: boolean } {
  const kept = field.keptActions;
  if (!kept) return { keptA: false };
  const entries = new Map<string, PDFObject>();
  for (const [k, raw] of Object.entries(kept.widget))
    entries.set(k, pdfOf(pdfDoc, raw));
  setAA(pdfDoc, widgetDict, entries);
  const isButton = field.type === 'button' || field.type === 'image';
  if (
    kept.a !== undefined &&
    (!isButton || kept.seen.button === actionKeys(field).button)
  ) {
    widgetDict.set(PDFName.of('A'), pdfOf(pdfDoc, kept.a));
    return { keptA: true };
  }
  return { keptA: false };
}

/** Whether an action is one plain script (no actions chained after it) */
export function isPlainScript(raw: RawPdf | undefined): boolean {
  if (!raw || typeof raw !== 'object' || !('d' in raw)) return false;
  const s = raw.d.S;
  return (
    !!s &&
    typeof s === 'object' &&
    'n' in s &&
    s.n === 'JavaScript' &&
    raw.d.Next === undefined
  );
}

/* What's kept, in words -------------------------------------------------- */

const EVENTS: Record<string, string> = {
  A: 'Mouse up',
  U: 'Mouse up',
  D: 'Mouse down',
  E: 'Mouse enter',
  X: 'Mouse exit',
  Fo: 'On focus',
  Bl: 'On blur',
  PO: 'Page open',
  PC: 'Page close',
  PV: 'Page visible',
  PI: 'Page invisible',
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
  Launch: 'Open a file',
  Hide: 'Show/hide a field',
  Sound: 'Play a sound',
  Movie: 'Play media',
  Rendition: 'Play media',
};

function describe(raw: RawPdf): string {
  if (!raw || typeof raw !== 'object' || !('d' in raw)) return 'Action';
  const s = raw.d.S;
  const name = s && typeof s === 'object' && 'n' in s ? s.n : '';
  const words = ACTIONS[name] ?? (name || 'Action');
  return raw.d.Next !== undefined ? `${words}, and more` : words;
}

/**
 * The kept actions Paperwing doesn't show as settings, as "Mouse up:
 * Submit a form" (they're written back as they are).
 */
export function keptList(f: ActionField): string[] {
  const kept = f.keptActions;
  if (!kept) return [];
  const out: string[] = [];
  const scripted =
    f.type === 'text' || f.type === 'date' || f.type === 'dropdown';
  for (const [k, raw] of Object.entries(kept.field))
    // (Format, Validate and Calculate show what plain scripts do)
    if (!scripted || !['K', 'F', 'V', 'C'].includes(k) || !isPlainScript(raw))
      out.push(`${EVENTS[k] ?? k}: ${describe(raw)}`);
  for (const [k, raw] of Object.entries(kept.widget))
    out.push(`${EVENTS[k] ?? k}: ${describe(raw)}`);
  const isButton = f.type === 'button' || f.type === 'image';
  if (kept.a !== undefined && (!isButton || f.action === 'none'))
    out.push(`${EVENTS.A}: ${describe(kept.a)}`);
  return out;
}
