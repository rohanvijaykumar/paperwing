/**
 * Filling in a form: the actions of its fields that Paperwing runs itself
 * (form-layer.ts). pdf.js, whose fields are on the page, runs a field's
 * scripts (in its sandbox, form-scripts.ts) and only the first action of
 * a button's Mouse Up; it doesn't show or hide fields, nor run actions on
 * other triggers or one after another. So the widgets with such actions
 * are read here (with Prepare a form's reader, form-creator-actions.ts),
 * and their actions run in order when they're clicked, pointed at or
 * focused: go to a page, open a web link (asking first, as links in the
 * page do), a menu item (pages, print), reset the form, show or hide
 * fields. Their scripts still run in pdf.js's sandbox. Submitting the
 * form and importing data aren't done here: they're kept for Acrobat and
 * other apps.
 */
import type { PDFDict, PDFDocument } from 'pdf-lib';
import {
  chainOf,
  parseAction,
  readKept,
  type FieldSet,
  type Trigger,
} from './tools/custom/form-creator-actions';

/** A step Paperwing runs (scripts: the sandbox's event that runs them) */
export type RunStep =
  | { kind: 'js'; event: string }
  | { kind: 'goto'; page: number }
  | { kind: 'uri'; url: string }
  | { kind: 'named'; name: string }
  | { kind: 'reset'; fieldSet: FieldSet; fields: string[] }
  | { kind: 'hide'; fields: string[]; hide: boolean };

export interface WidgetActions {
  /** pdf.js's id for the widget ("12R") */
  id: string;
  /** Its field's full name */
  field: string;
  /** A push button: pdf.js's own handling of its click is replaced */
  push: boolean;
  triggers: Partial<Record<Trigger, RunStep[]>>;
}

/** The sandbox's name for each trigger's scripts */
const EVENTS: Record<Trigger, string> = {
  U: 'Mouse Up',
  D: 'Mouse Down',
  E: 'Mouse Enter',
  X: 'Mouse Exit',
  Fo: 'Focus',
  Bl: 'Blur',
};
const TRIGGERS = Object.keys(EVENTS) as Trigger[];

/** The menu items Paperwing runs */
export const RUN_NAMED = new Set([
  'NextPage',
  'PrevPage',
  'FirstPage',
  'LastPage',
  'Print',
]);

/** A PDF reference as pdf.js names it */
const idOf = (ref: { objectNumber: number; generationNumber: number }) =>
  ref.generationNumber
    ? `${ref.objectNumber}R${ref.generationNumber}`
    : `${ref.objectNumber}R`;

/**
 * A widget's actions as Paperwing runs them, or null when pdf.js runs all
 * it has (scripts, or a button's one action).
 */
export function widgetActions(
  doc: PDFDocument,
  field: string,
  fieldDict: PDFDict,
  widgetDict: PDFDict,
  push: boolean
): WidgetActions | null {
  const ref = doc.context.getObjectRef(widgetDict);
  if (!ref) return null;
  const kept = readKept(doc, fieldDict, widgetDict);
  const triggers: Partial<Record<Trigger, RunStep[]>> = {};
  let own = false;
  for (const t of TRIGGERS) {
    // (a Mouse Up's /A runs as the sandbox's "Action", its /AA /U after)
    const parts =
      t === 'U'
        ? [
            { raws: chainOf(kept.a), event: 'Action' },
            { raws: chainOf(kept.widget.U), event: EVENTS.U },
          ]
        : [{ raws: chainOf(kept.widget[t]), event: EVENTS[t] }];
    const steps: RunStep[] = [];
    for (const { raws, event } of parts)
      for (const raw of raws) {
        const a = parseAction(raw);
        if (a.kind === 'js') {
          steps.push({ kind: 'js', event });
          // (pdf.js runs a button's scripts on click only)
          if (push && t !== 'U' && t !== 'D') own = true;
        } else if (a.kind === 'goto') {
          steps.push({ kind: 'goto', page: a.page });
          own = true;
        } else if (a.kind === 'uri') {
          steps.push({ kind: 'uri', url: a.url });
          own = true;
        } else if (a.kind === 'named' && RUN_NAMED.has(a.name)) {
          steps.push({ kind: 'named', name: a.name });
          own = true;
        } else if (a.kind === 'reset') {
          steps.push({ kind: 'reset', fieldSet: a.fieldSet, fields: a.fields });
          own = true;
        } else if (a.kind === 'hide') {
          steps.push({ kind: 'hide', fields: a.fields, hide: a.hide });
          own = true;
        }
      }
    if (steps.length) triggers[t] = steps;
  }
  return own ? { id: idOf(ref), field, push, triggers } : null;
}

/** Whether a field's full name is one of `names`, or under one (a reset
 *  of "address" resets "address.city") */
export function named(field: string, names: string[]): boolean {
  return names.some((n) => field === n || field.startsWith(`${n}.`));
}
