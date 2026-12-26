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
 * app.ts calls these from its Save, and for every copy that goes out
 * (Share, Save a copy, exports), so a copy holds what Save would write. It
 * keeps the text under applied marks with the Undo step they are.
 */
import type { Viewer } from '../../viewer';
import type { DialogChoice } from '../custom';
import type {
  AnnotationPluginLite,
  FreeTextSystemFontAnnotation,
} from '@/types';
import { commitMarks, pendingMarks } from '../redact-marks';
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

function scrubTerms(texts: Iterable<string>): string[] {
  const terms = new Map<string, string>();
  for (const text of texts)
    for (const line of text.split(/[\r\n]+/)) {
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

/** What the document is about to be: saved, shared, exported, or worked on
 *  by a tool that would drop its marks and leave the text under them */
export type GoingOut = 'save' | 'share' | 'export' | 'continue';
const NOT_DONE: Record<GoingOut, string> = {
  save: "the file wasn't saved",
  share: "the file wasn't shared",
  export: "the file wasn't exported",
  continue: 'nothing was changed',
};

/**
 * Step 1, before the shell exports the document (`to`): redaction marks not
 * applied yet are applied, after asking. false: don't go on (cancelled, or
 * a mark couldn't be applied: said). `name`: the document's, if it isn't
 * the one shown.
 */
export async function applyPendingRedactions(
  tabId: string,
  ask: Ask,
  error: (message: string) => void,
  to: GoingOut = 'save',
  name?: string
): Promise<boolean> {
  const count = pendingMarks(tabId).length;
  if (!count) return true;
  const what =
    count === 1
      ? "1 mark isn't applied yet, so the text under it is still in the file."
      : `${count} marks aren't applied yet, so the text under them is still in the file.`;
  const go = await ask(
    'Apply redactions?',
    name ? `In ${name}, ${what}` : what,
    [
      { label: 'Cancel', value: false, kind: 'secondary' },
      { label: `Apply and ${to}`, value: true },
    ],
    false
  );
  if (!go) return false;
  if ((await commitMarks(tabId)) !== 'applied') {
    error(`Some marks couldn't be applied, so ${NOT_DONE[to]}.`);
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
  /** The text under the marks applied since it was opened */
  redacted: readonly string[],
  ask: Ask,
  error: (message: string) => void,
  to: GoingOut = 'save'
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
  return cleanRedacted(
    out.buffer.slice(
      out.byteOffset,
      out.byteOffset + out.byteLength
    ) as ArrayBuffer,
    redacted,
    ask,
    error,
    to
  );
}

/** Step 4 alone, for a copy that isn't saved as the document is (an
 *  export, a file made by a tool) */
export async function cleanRedacted(
  bytes: ArrayBuffer,
  redacted: readonly string[],
  ask: Ask,
  error: (message: string) => void,
  to: GoingOut = 'save'
): Promise<ArrayBuffer | null> {
  const terms = scrubTerms(redacted);
  if (!terms.length) return bytes;
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(new Uint8Array(bytes), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  if (doc.isEncrypted) {
    const anyway = `${to[0].toUpperCase()}${to.slice(1)} anyway`;
    const go = await ask(
      `${anyway}?`,
      `This file is encrypted, so redacted text may stay in its properties, bookmarks and attachments. ${anyway}?`,
      [
        { label: 'Cancel', value: false, kind: 'secondary' },
        { label: anyway, value: true },
      ],
      false
    );
    return go ? bytes : null;
  }
  try {
    const { redactDocumentData } =
      await import('../../../js/utils/redact-document-data.js');
    const out = await redactDocumentData(new Uint8Array(bytes), terms);
    return out.buffer.slice(
      out.byteOffset,
      out.byteOffset + out.byteLength
    ) as ArrayBuffer;
  } catch (err) {
    console.error('Redaction cleanup failed:', err);
    error(
      `Couldn't clean the redacted text from the document data, so ${NOT_DONE[to]}.`
    );
    return null;
  }
}
