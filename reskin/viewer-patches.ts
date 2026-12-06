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
  {
    // A page smaller than the window was centred across it but sat at the
    // top: zooming out, the page shrank towards the mouse and then jumped
    // up once the zoom was done. As in Acrobat, it now sits in the middle
    // both ways (the viewer's own scroll arithmetic already counted on it:
    // computeScrollForZoomChange). Auto margins in a column: centred while
    // it fits, at the top as soon as it's taller than the window. The scroll
    // bar's room is kept on both sides, so the page doesn't shift sideways
    // when the bar comes or goes.
    name: 'centred pages',
    edits: [
      [
        'style:{width:"100%",height:"100%",overflow:"auto",..."object"==typeof l?l:{},padding:`${o}px`}',
        'style:{width:"100%",height:"100%",overflow:"auto",display:"flex",flexDirection:"column",scrollbarGutter:"stable both-edges",..."object"==typeof l?l:{},padding:`${o}px`}',
        1,
      ],
      [
        'style:{...n,display:"inline-block",overflow:"visible",boxSizing:"border-box"}',
        'style:{...n,display:"inline-block",overflow:"visible",boxSizing:"border-box",flex:"none",alignSelf:"flex-start",marginTop:"auto",marginBottom:"auto"}',
        1,
      ],
    ],
  },
  {
    // The live preview of a wheel or pinch zoom (a CSS transform until the
    // zoom is done) kept the point under the mouse in place up and down,
    // even for a page that ends up shorter than the window, which then sits
    // in the middle ('centred pages'): the page jumped when the zoom was
    // done, at the end of a zoom out and between the notches of a zoom in.
    // The preview now moves it towards the middle as it fits, as it already
    // did across, and the zoom is done about the point the preview kept
    // still, so it lands where it was shown.
    name: 'zoom preview centre',
    edits: [
      [
        'let c=i+(r-i)*l;return n>x-2*M&&',
        'let c=i+(r-i)*l;{const pwH=x-2*M,pwC=(x-n)/2-b,pwB=pwH>0?Math.min(1,Math.max(0,n-pwH)/(.3*pwH)):1;o=pwC+(o-pwC)*pwB}return n>x-2*M&&',
        1,
      ],
      [
        'const{tx:e,finalWidth:t}=R(u),n=(u-1)*d;let o,i=S;',
        'const{tx:e,ty:pwTy,finalWidth:t}=R(u),n=(u-1)*d;let o,i=Math.abs(1-u)>.001?b+pwTy/(1-u):S;',
        1,
      ],
    ],
  },
  {
    // When a wheel or pinch zoom was done the viewer dropped its preview at
    // once, laid the pages out at the new zoom a frame or more later, and
    // scrolled to match in a frame after that (too early, it was clamped
    // to the old pages' size, and put right later still): for a few frames
    // the page sat elsewhere, a jump. Now the preview stays until the pages
    // have been laid out again (the zoom wrapper's ResizeObserver, at most
    // six frames), and is dropped in that frame with the scroll the zoom
    // asked for, so the next picture is the zoom done. The viewport's own
    // scroll waits meanwhile (__pwHold on the scroll area, which
    // wheel-zoom.ts also waits for).
    name: 'zoom lands in one frame',
    edits: [
      [
        'const D=(e,t,n)=>Math.min(Math.max(e,t),n),z=()=>{',
        'let pwWant=null,pwHeld=0,pwOff=null;const pwC=t,pwSettle=()=>{pwHeld&&(pwHeld=0,pwC.__pwHold=!1,T(),pwWant&&(pwC.scrollLeft=pwWant.x,pwC.scrollTop=pwWant.y))},D=(e,t,n)=>Math.min(Math.max(e,t),n),z=()=>{',
        1,
      ],
      [
        '$=l.onStateChange(()=>z()),j=new ResizeObserver(()=>z())',
        '$=(pwOff=o.onZoomChange(e=>{e.documentId===n&&(pwWant={x:e.desiredScrollLeft,y:e.desiredScrollTop})}),l.onStateChange(()=>z())),j=new ResizeObserver(()=>{z(),pwSettle()})',
        1,
      ],
      [
        'l.requestZoomBy(n,{vx:o,vy:i}),T(),d=0',
        'pwWant=null,pwHeld=1,pwC.__pwHold=!0,l.requestZoomBy(n,{vx:o,vy:i}),pwWant?(pwC.__pwFrames=0,requestAnimationFrame(function pwTick(){pwHeld&&++pwC.__pwFrames<6?requestAnimationFrame(pwTick):pwSettle()})):(pwHeld=0,pwC.__pwHold=!1,T()),d=0',
        1,
      ],
      [
        'N=(n,o)=>{const r=t.getBoundingClientRect(),a=e.getBoundingClientRect();',
        'N=(n,o)=>{pwSettle();const r=t.getBoundingClientRect(),a=e.getBoundingClientRect();',
        1,
      ],
      [
        's&&t.removeEventListener("wheel",F),p&&clearTimeout(p),$(),j.disconnect(),T()',
        's&&t.removeEventListener("wheel",F),p&&clearTimeout(p),$(),pwOff&&pwOff(),j.disconnect(),T()',
        1,
      ],
      [
        'requestAnimationFrame(()=>{o.scrollTo({left:e,top:t,behavior:n})})',
        'requestAnimationFrame(()=>{o.__pwHold||o.scrollTo({left:e,top:t,behavior:n})})',
        1,
      ],
    ],
  },
  {
    // Until a wheel or pinch zoom is done the preview only stretches the
    // page's picture, which blurs as it grows; the sharp one was drawn only
    // once the zoom was done, 150 ms after the last wheel event. Now a zoom
    // under way is done every 100 ms as it goes (each lands where the
    // preview showed the page: 'zoom preview centre'), so the page is drawn
    // sharp all along, and the last one is done 80 ms after the last event.
    // (wheel-zoom.ts: COMMIT_MS, and it waits for the viewer's scroll after
    // each one)
    name: 'zoom drawn as it goes',
    edits: [
      [
        'let d=0,u=1,h=!1,m=0,p=null,g=1,f=0',
        'let d=0,u=1,h=!1,m=0,p=null,g=1,pwAt=0,f=0',
        1,
      ],
      [
        'null===p?(d=c().currentZoomLevel,g=1,N(e.clientX,e.clientY)):clearTimeout(p);const t=1-.01*e.deltaY;g*=t,g=Math.max(.1,Math.min(10,g)),E(g),p=setTimeout(()=>{p=null,L(),g=1},150)',
        'null===p?(d=c().currentZoomLevel,g=1,N(e.clientX,e.clientY),pwAt=performance.now()):clearTimeout(p);const t=1-.01*e.deltaY;g*=t,g=Math.max(.1,Math.min(10,g)),E(g),p=performance.now()-pwAt>=100?(L(),g=1,null):setTimeout(()=>{p=null,L(),g=1},80)',
        1,
      ],
    ],
  },
  {
    // Each zoom done as a zoom in goes on ('zoom drawn as it goes') was
    // drawn at that zoom: until the next one, 100 ms on, the preview
    // stretched it, and stretched pixels are a blur. Those are now drawn
    // ahead, at 1.6 times the zoom (the tiles' images shown smaller, which
    // the viewer's tiles already allow: they scale by the zoom over the zoom
    // they were drawn at), so the page is drawn sharper than it's shown all
    // through a zoom in; the last one, when the zoom stops, is drawn at the
    // zoom itself, with the ones drawn ahead shown until it's ready.
    // (__pwTileAhead: the factor for each document, set as each zoom is
    // done)
    name: 'zoom drawn ahead',
    edits: [
      [
        'let d=0,u=1,h=!1,m=0,p=null,g=1,pwAt=0,f=0',
        'let d=0,u=1,h=!1,m=0,p=null,g=1,pwAt=0,pwA=e=>{(globalThis.__pwTileAhead??=new Map).set(n,e)},f=0',
        1,
      ],
      [
        'p=performance.now()-pwAt>=100?(L(),g=1,null):setTimeout(()=>{p=null,L(),g=1},80)',
        'p=performance.now()-pwAt>=100?(pwA(g>1?1.6:1),L(),g=1,null):setTimeout(()=>{p=null,pwA(1),L(),g=1},80)',
        1,
      ],
      [
        'H=e=>{h&&(e.touches.length>=2||(h=!1,L()))}',
        'H=e=>{h&&(e.touches.length>=2||(h=!1,pwA(1),L()))}',
        1,
      ],
      [
        'calculateVisibleTiles(e,t){const n=this.getCoreDocument(e);if(!n||!n.document)return;const o=n.scale,i={};',
        'calculateVisibleTiles(e,t){const n=this.getCoreDocument(e);if(!n||!n.document)return;const pwA=globalThis.__pwTileAhead?.get(e)??1,o=n.scale*pwA,i={};',
        1,
      ],
      [
        'const a=gc({page:r,metric:e,scale:o,rotation:((r.rotation??0)+n.rotation)%4,',
        'const a=gc({page:r,metric:1===pwA?e:{...e,scaled:{...e.scaled,pageX:e.scaled.pageX*pwA,pageY:e.scaled.pageY*pwA,visibleWidth:e.scaled.visibleWidth*pwA,visibleHeight:e.scaled.visibleHeight*pwA}},scale:o,rotation:((r.rotation??0)+n.rotation)%4,',
        1,
      ],
    ],
  },
  {
    // When the tiles of a new zoom came in, the old zoom's finished tiles
    // were kept on show until the new ones were drawn, but the older tiles
    // kept for the same reason were dropped: zooms done in quick succession
    // (as a zoom goes on) left the parts the last one hadn't finished
    // showing only the low-resolution picture under the tiles. Those are
    // now kept too, until every tile of a zoom is drawn.
    name: 'tiles kept until replaced',
    edits: [
      [
        'const e=r.filter(e=>!e.isFallback&&"ready"===e.status).map(e=>({...e,isFallback:!0})),n=e.length>0?[]:r.filter(e=>e.isFallback);a[t]=[...n,...e,...o]',
        'const pwR=r.filter(e=>!e.isFallback),e=pwR.filter(e=>"ready"===e.status).map(e=>({...e,isFallback:!0})),n=pwR.length>0&&e.length===pwR.length?[]:r.filter(e=>e.isFallback);a[t]=[...n,...e,...o]',
        1,
      ],
    ],
  },
  {
    // A tile counted as drawn (and the old zoom's tiles kept on show till
    // then were dropped) as soon as its picture was made, a frame or two
    // before the picture had loaded into the page: for that moment the
    // page showed what's under the tiles, the low-resolution picture, a
    // flicker after every zoom. A tile now counts as drawn once its picture
    // has loaded.
    name: 'tiles shown once loaded',
    edits: [
      [
        'return o.wait(()=>{this.dispatch(mc(n,e.pageIndex,e.tile.id,"ready"))},Un),o}};fc.id="tiling"',
        'return o.pwReady=()=>this.dispatch(mc(n,e.pageIndex,e.tile.id,"ready")),o}};fc.id="tiling"',
        1,
      ],
      [
        'return e.wait(e=>{const t=URL.createObjectURL(e);c.current=t,l(t)},Un)',
        'return c.pwReady=e.pwReady,e.wait(e=>{const t=URL.createObjectURL(e);c.current=t,l(t)},Un)',
        1,
      ],
      [
        'onLoad:()=>{c.current&&(URL.revokeObjectURL(c.current),c.current=null)}',
        'onLoad:()=>{c.current&&(URL.revokeObjectURL(c.current),c.current=null),c.pwReady&&(c.pwReady(),c.pwReady=null)},onError:()=>{c.pwReady&&(c.pwReady(),c.pwReady=null)}',
        1,
      ],
    ],
  },
  {
    // A text box typed in stayed marked as being edited until the page was
    // clicked, and that click only ended the editing: after Escape, or after
    // picking another tool, the first click with that tool (a note, a
    // shape…) did nothing. The click is now kept for ending the editing
    // only while the box still has the typing cursor.
    name: 'click after typing',
    edits: [
      [
        'p&&c.some(e=>e.object.id===p)&&t.stopImmediatePropagation()',
        'p&&c.some(e=>e.object.id===p)&&t.target?.getRootNode?.()?.activeElement?.isContentEditable&&t.stopImmediatePropagation()',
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
