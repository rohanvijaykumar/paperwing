/**
 * Fixes for the EmbedPDF viewer (bentopdf-viewer), applied to its bundle at
 * build time by vite-plugin-reskin.ts. Each patch checks that the code it
 * replaces is there exactly as expected (and how many times). A viewer
 * update that moves that code fails the build (vite-plugin-reskin.ts) and
 * the unit tests (src/tests/paperwing-viewer-patches.test.ts), so a fix
 * can't quietly stop working; bench/check-viewer.mjs checks what each one
 * fixes. docs/BUILDING.md, "Updating BentoPDF": how to update the viewer.
 */
import type { CodePatch } from './signer-patches';

export const VIEWER_PATCHES: CodePatch[] = [
  {
    // Its store copied the whole state on every getState() call, and plugins
    // call it constantly (once per listener on every change): while scrolling
    // that used half of the main thread. Now one snapshot is built per state
    // change and shared until the next.
    name: 'state snapshot',
    edits: [
      [
        'return{core:{...this.state.core},plugins:{...this.state.plugins}}}',
        'return this.__pwSnap??={core:{...this.state.core},plugins:{...this.state.plugins}}}',
        1,
      ],
      // The state changes only in these places
      [
        'finally{this.isDispatching=!1}',
        'finally{this.isDispatching=!1,this.__pwSnap=null}',
        3,
      ],
      [
        'addPluginReducer(e,t,n){',
        'addPluginReducer(e,t,n){this.__pwSnap=null,',
        1,
      ],
      [
        'this.state.plugins={},this.state.core={...this.initialCoreState}',
        'this.state.plugins={},this.state.core={...this.initialCoreState},this.__pwSnap=null',
        1,
      ],
    ],
  },
  {
    // A font a PDF uses without embedding it is drawn with a fallback, and
    // the viewer picked the fallback by script only: Times, Helvetica,
    // Courier (PDF's built-in fonts), Arial, Calibri… all came out in one
    // sans-serif face, letters squeezed or spread to the widths the PDF
    // expects. Latin text now gets a font chosen by name, with the same
    // widths (Liberation Serif/Sans/Mono, Carlito, Caladea: fontConfig.faces,
    // set in src/acro/viewer.ts), and bold or italic by name too. Worker
    // engine source: no quotes, backslashes or regular expressions.
    name: 'font faces',
    edits: [
      [
        'const result = this.findBestFontMatch(charset, weight, italic);',
        'const result = this.pwFaceMatch(charset, pitchFamily, face, weight, italic) || this.findBestFontMatch(charset, weight, italic);',
        1,
      ],
      [
        '  findBestFontMatch(charset, requestedWeight, requestedItalic) {',
        '  pwFaceMatch(charset, pitchFamily, face, weight, italic) {\\n' +
          '    const faces = this.fontConfig.faces;\\n' +
          '    if (!faces || (charset !== 0 && charset !== 1)) return null;\\n' +
          '    let n = String(face || "").toLowerCase();\\n' +
          '    if (n.indexOf("+") === 6) n = n.slice(7);\\n' +
          '    for (const c of [" ", "-", ",", "_"]) n = n.split(c).join("");\\n' +
          '    const has = (words) => words.some((w) => n.indexOf(w) >= 0);\\n' +
          '    if (has(["bold", "black", "heavy", "semibold", "demi"])) weight = Math.max(weight, 700);\\n' +
          '    if (has(["italic", "oblique"])) italic = true;\\n' +
          '    let key = null;\\n' +
          '    if (has(["calibri"])) key = "calibri";\\n' +
          '    else if (has(["cambria"])) key = "cambria";\\n' +
          '    else if (has(["courier", "consolas", "lucidaconsole", "monospace", "sansmono", "menlo", "monaco"])) key = "mono";\\n' +
          '    else if (has(["sansserif", "arial", "helvetica", "verdana", "tahoma", "segoe", "trebuchet", "liberationsans", "arimo"])) key = "sans";\\n' +
          '    else if (has(["times", "georgia", "garamond", "palatino", "bookantiqua", "century", "liberationserif", "tinos", "serif", "roman"])) key = "serif";\\n' +
          '    else if (pitchFamily & 1) key = "mono";\\n' +
          '    else if ((pitchFamily & 240) === 16) key = "serif";\\n' +
          '    if (!key || !faces[key]) return null;\\n' +
          '    const best = this.selectBestVariant(faces[key], weight, italic);\\n' +
          '    return { url: best.url, matchedWeight: best.weight, matchedItalic: best.italic };\\n' +
          '  }\\n' +
          '  findBestFontMatch(charset, requestedWeight, requestedItalic) {',
        1,
      ],
    ],
  },
  {
    // Some PDFs map their space character to a tab (wkhtmltopdf does). This
    // PDFium build keeps the tab, where browsers' viewers and PDF.js read a
    // space: copied text came out full of tabs, and a search for a phrase
    // with spaces found nothing. Tabs now read as spaces (same length, so
    // character positions don't move), and a phrase search on such a page
    // also matches the words joined by tabs. Lives in the worker engine,
    // whose source is a single-quoted string: hence no quotes or
    // backslashes in the replacements, and "\\n" for newlines.
    name: 'tab spaces',
    edits: [
      [
        'return text.replace(PdfUnwantedTextRegex, "");',
        'return text.replace(PdfUnwantedTextRegex, "").split(String.fromCharCode(9)).join(" ");',
        1,
      ],
      [
        'searchAllInPage(doc, ctx, page, keywordPtr, flag) {\\n    return ctx.borrowPage(',
        'searchAllInPage(doc, ctx, page, keywordPtr, flag) {\\n' +
          '    const results = this.pwSearchPage(doc, ctx, page, keywordPtr, flag);\\n' +
          '    const keyword = this.pdfiumModule.pdfium.UTF16ToString(keywordPtr);\\n' +
          '    if (!this.pwTabbed || keyword.indexOf(" ") < 0) return results;\\n' +
          '    const alt = keyword.split(" ").join(String.fromCharCode(9));\\n' +
          '    const length = 2 * (alt.length + 1);\\n' +
          '    const altPtr = this.memoryManager.malloc(length);\\n' +
          '    this.pdfiumModule.pdfium.stringToUTF16(alt, altPtr, length);\\n' +
          '    try {\\n' +
          '      const seen = new Set(results.map((r) => r.charIndex));\\n' +
          '      for (const r of this.pwSearchPage(doc, ctx, page, altPtr, flag)) if (!seen.has(r.charIndex)) results.push(r);\\n' +
          '    } finally {\\n' +
          '      this.memoryManager.free(altPtr);\\n' +
          '    }\\n' +
          '    return results.sort((a, b) => a.charIndex - b.charIndex);\\n' +
          '  }\\n' +
          '  pwSearchPage(doc, ctx, page, keywordPtr, flag) {\\n    return ctx.borrowPage(',
        1,
      ],
      [
        'const fullText = this.pdfiumModule.pdfium.UTF16ToString(bufPtr);\\n      this.memoryManager.free(bufPtr);\\n      const pageResults = [];',
        'const fullText = this.pdfiumModule.pdfium.UTF16ToString(bufPtr);\\n      this.memoryManager.free(bufPtr);\\n' +
          '      const pwText = fullText.split(String.fromCharCode(9)).join(" ");\\n' +
          '      this.pwTabbed = pwText !== fullText;\\n      const pageResults = [];',
        1,
      ],
      [
        'const context = this.buildContext(fullText, charIndex, charCount);',
        'const context = this.buildContext(pwText, charIndex, charCount);',
        1,
      ],
    ],
  },
];

/**
 * The patches this build leaves out: all of them with
 * PAPERWING_VIEWER_PATCHES=0 (the viewer exactly as upstream ships it), or
 * those named in PAPERWING_VIEWER_SKIP="name,name"
 */
export function viewerPatchesSkipped(
  env: Record<string, string | undefined> = process.env
): string[] {
  if (env.PAPERWING_VIEWER_PATCHES === '0')
    return VIEWER_PATCHES.map((p) => p.name);
  return (env.PAPERWING_VIEWER_SKIP ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
}
