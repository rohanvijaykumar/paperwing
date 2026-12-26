/**
 * What BentoPDF's PDF Editor does to a document as it saves it
 * (src/js/logic/edit-pdf-page.ts, "Download Edited PDF"), for Paperwing's
 * own Save now that Annotate & draw works on Paperwing's viewer:
 *  1. redaction marks not applied yet: ask, then apply them all;
 *  2. free text annotations become real page text
 *     (flattenFreeTextToPageText);
 *  3. free text that couldn't be, in a custom font or a script the
 *     standard fonts lack, gets its system fonts embedded
 *     (embedFreeTextSystemFonts);
 *  4. text under applied redactions is also removed from the document's
 *     properties, bookmarks and attachments (redactDocumentData), unless
 *     the file is encrypted (then: ask).
 *
 * app.ts isn't this tool's to change: the shell is asked to call
 * prepareAnnotatedSave from its Save (see
 * review/tool-audit/settings/custom-notes-editors.md). Redactions are
 * tracked from installRedactionTracking on (Annotate & draw installs it
 * when it first opens; the shell should install it when the viewer starts).
 */
import type { Viewer } from '../../viewer';
import type { DialogChoice } from '../custom';
import type {
  AnnotationPluginLite,
  FreeTextSystemFontAnnotation,
  RedactionPluginLite,
} from '@/types';
import { needsFontEmbedding } from '../../../js/utils/freetext-script.js';

const FREETEXT_SUBTYPE = 3;

type Ask = <T>(
  title: string,
  message: string,
  choices: DialogChoice<T>[],
  cancel: T
) => Promise<T>;

/** What happened, for the shell to say (null: saved as it should be) */
export type SaveProblem =
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string };

/* Applied redactions, by viewer document (as trackAppliedRedactions in
   edit-pdf-page.ts: the text under each mark that left the pending list) */
const pendingByDoc = new Map<string, Map<string, string | undefined>>();
const appliedByDoc = new Map<string, Map<string, string | undefined>>();
const lastLeftByDoc = new Map<string, string[]>();
let tracking: Viewer | null = null;

export function installRedactionTracking(viewer: Viewer): void {
  if (tracking === viewer) return;
  let redaction: RedactionPluginLite;
  try {
    redaction = viewer.cap('redaction') as unknown as RedactionPluginLite;
  } catch {
    // (the viewer hasn't started yet: tried again next time)
    return;
  }
  if (!redaction?.onPendingChange) return;
  tracking = viewer;
  const applied = (docId: string) => {
    let m = appliedByDoc.get(docId);
    if (!m) appliedByDoc.set(docId, (m = new Map()));
    return m;
  };
  redaction.onPendingChange(({ documentId, pending }) => {
    const previous = pendingByDoc.get(documentId) ?? new Map();
    const next = new Map<string, string | undefined>();
    for (const items of Object.values(pending))
      for (const item of items)
        next.set(item.id, item.text ?? previous.get(item.id));
    const done = applied(documentId);
    const left: string[] = [];
    for (const [id, text] of previous)
      if (!next.has(id)) {
        done.set(id, text);
        left.push(id);
      }
    for (const id of next.keys()) done.delete(id);
    pendingByDoc.set(documentId, next);
    lastLeftByDoc.set(documentId, left);
  });
  redaction.onRedactionEvent((event) => {
    const done = appliedByDoc.get(event.documentId);
    if (event.type === 'remove' && event.id) done?.delete(event.id);
    else if (event.type === 'clear')
      for (const id of lastLeftByDoc.get(event.documentId) ?? [])
        done?.delete(id);
  });
}

function scrubTerms(texts: Iterable<string | undefined>): string[] {
  const terms = new Map<string, string>();
  for (const text of texts)
    for (const line of text?.split(/[\r\n]+/) ?? []) {
      const term = line.trim();
      const key = term.toLowerCase();
      if (term && !terms.has(key)) terms.set(key, term);
    }
  return [...terms.values()].sort((a, b) => b.length - a.length);
}

function freeTexts(viewer: Viewer): FreeTextSystemFontAnnotation[] {
  try {
    const plugin = viewer.cap('annotation') as unknown as AnnotationPluginLite;
    const out: FreeTextSystemFontAnnotation[] = [];
    for (const tracked of Object.values(plugin.getState().byUid)) {
      const obj = tracked.object;
      if (obj.type !== FREETEXT_SUBTYPE) continue;
      if (obj.intent === 'FreeTextCallout') continue;
      if (!obj.id || obj.pageIndex == null || !obj.rect) continue;
      out.push({
        id: obj.id,
        pageIndex: obj.pageIndex,
        contents: obj.contents ?? '',
        fontSize: obj.fontSize ?? 12,
        fontColor: obj.fontColor ?? '#000000',
        textAlign: obj.textAlign ?? 0,
        verticalAlign: obj.verticalAlign ?? 0,
        opacity: obj.opacity ?? 1,
        backgroundColor: obj.color ?? obj.backgroundColor,
        rect: obj.rect,
        fontPostScriptName: obj.fontPostScriptName ?? '',
        rotation: obj.rotation ?? 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** What the document is about to be, with marks not applied yet */
export type RedactBefore = 'save' | 'share' | 'export';
const DONE = { save: 'saved', share: 'shared', export: 'exported' } as const;

type Redactions = Pick<RedactionPluginLite, 'getState' | 'commitAllPending'>;

/** The redactions of a tab's document (null: it has none to apply) */
function redactionsOf(viewer: Viewer, tabId: string): Redactions | null {
  const docId = viewer.docIdOf(tabId);
  if (!docId) return null;
  try {
    const cap = viewer.cap('redaction') as unknown as {
      forDocument(id: string): Redactions;
    };
    return cap.forDocument(docId);
  } catch {
    return null;
  }
}

/**
 * Step 1, before the shell exports the document to save, share or export it
 * (`to`): pending redaction marks are applied (after asking). false: don't
 * (cancelled, or a mark couldn't be applied: said).
 */
export async function applyPendingRedactions(
  viewer: Viewer,
  tabId: string,
  ask: Ask,
  error: (message: string) => void,
  to: RedactBefore = 'save'
): Promise<boolean> {
  const redaction = redactionsOf(viewer, tabId);
  const count = redaction?.getState().pendingCount ?? 0;
  if (!redaction || !count) return true;
  const go = await ask(
    'Apply redactions?',
    count === 1
      ? "1 mark isn't applied yet, so the text under it is still in the file."
      : `${count} marks aren't applied yet, so the text under them is still in the file.`,
    [
      { label: 'Cancel', value: false, kind: 'secondary' },
      { label: `Apply and ${to}`, value: true },
    ],
    false
  );
  if (!go) return false;
  try {
    await redaction.commitAllPending().toPromise();
  } catch (err) {
    console.error('Applying redactions failed:', err);
  }
  if (redaction.getState().pendingCount > 0) {
    error(`Some marks couldn't be applied, so the file wasn't ${DONE[to]}.`);
    return false;
  }
  return true;
}

/**
 * Steps 2-4, on the bytes the shell exported for saving (the viewer showing
 * this document). Returns the bytes to write, or null: don't save
 * (cancelled, or failed: said).
 */
export async function prepareAnnotatedSave(
  viewer: Viewer,
  bytes: ArrayBuffer,
  ask: Ask,
  error: (message: string) => void
): Promise<ArrayBuffer | null> {
  let out: Uint8Array = new Uint8Array(bytes);
  let pending = freeTexts(viewer);
  if (pending.length) {
    try {
      const { flattenFreeTextToPageText } =
        await import('../../../js/utils/freetext-flatten.js');
      const res = await flattenFreeTextToPageText(out, pending);
      if (res.flattened > 0) {
        out = res.bytes;
        pending = [];
      }
    } catch (err) {
      console.error('Flatten pass failed:', err);
    }
  }
  const custom = pending.filter(
    (a) => a.fontPostScriptName.trim() !== '' || needsFontEmbedding(a.contents)
  );
  if (custom.length) {
    try {
      const { embedFreeTextSystemFonts } =
        await import('../../../js/utils/freetext-font-embed.js');
      out = await embedFreeTextSystemFonts(out, custom);
    } catch (err) {
      console.error('Font embed pass failed:', err);
    }
  }
  let docId: string | undefined;
  try {
    docId = viewer.cap('document-manager').getActiveDocumentId?.();
  } catch {
    docId = undefined;
  }
  const texts = docId ? [...(appliedByDoc.get(docId)?.values() ?? [])] : [];
  if (texts.length) {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(out, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    if (doc.isEncrypted) {
      const go = await ask(
        'Save anyway?',
        'This file is encrypted, so redacted text may stay in its properties, bookmarks and attachments. Save anyway?',
        [
          { label: 'Cancel', value: false, kind: 'secondary' },
          { label: 'Save anyway', value: true },
        ],
        false
      );
      if (!go) return null;
    } else {
      try {
        const { redactDocumentData } =
          await import('../../../js/utils/redact-document-data.js');
        out = await redactDocumentData(out, scrubTerms(texts));
      } catch (err) {
        console.error('Redaction cleanup failed:', err);
        error(
          "Couldn't clean the redacted text from the document data, so the file wasn't saved."
        );
        return null;
      }
    }
  }
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/** The viewer document closed: forget its redactions */
export function forgetRedactions(docId: string): void {
  pendingByDoc.delete(docId);
  appliedByDoc.delete(docId);
  lastLeftByDoc.delete(docId);
}
