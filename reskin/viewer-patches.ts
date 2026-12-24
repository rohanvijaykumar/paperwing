/**
 * Fixes for the EmbedPDF viewer (bentopdf-viewer), applied to its bundle at
 * build time by vite-plugin-reskin.ts. Each patch checks that the code it
 * replaces is there exactly as expected (and how many times). A viewer
 * update that moves that code fails the build (vite-plugin-reskin.ts) and
 * the unit tests (src/tests/paperwing-viewer-patches.test.ts), so a fix
 * can't quietly stop working; bench/check-viewer.mjs checks what each one
 * fixes. docs/BUILDING.md, "Updating BentoPDF": how to update the viewer.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CodePatch } from './signer-patches';
import { MEASURE_PATCHES } from './viewer-patches-measure';

/** reading-order.js as it is, for the viewer's code (its functions only) */
const READING_ORDER = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'reading-order.js'),
  'utf8'
).replace(/^export /gm, '');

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
    // up once the zoom was done. Now it sits in the middle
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
    // Single page view and Two-page view (src/acro/page-display.ts) show the
    // page (or spread) being read over the viewer's continuous column, kept
    // in the middle while it fits the window and within its top and bottom
    // when it's taller. The live preview of a wheel or pinch zoom knew only
    // the whole column: it kept the point under the mouse still wherever
    // that took the page (off the middle, past its edge into the blank where
    // the hidden pages are), and each time the zoom was done the page was
    // put back, a leap every 100 ms. The preview now keeps to the page the
    // same way (the scroll area's __pwRow, set by the page turner, says
    // where it is; null in a continuous layout), so with the zoom done
    // about the point the preview kept still ('zoom preview centre') it
    // lands where it was shown and stays.
    name: 'zoom keeps to the page shown',
    edits: [
      [
        'let pwWant=null,pwHeld=0,pwOff=null;',
        'let pwWant=null,pwHeld=0,pwOff=null,pwRow=null;',
        1,
      ],
      [
        'N=(n,o)=>{pwSettle();const r=t.getBoundingClientRect(),a=e.getBoundingClientRect();',
        'N=(n,o)=>{pwSettle();const r=t.getBoundingClientRect(),a=e.getBoundingClientRect();{const pwR=t.__pwRow?.();pwRow=pwR?{t:pwR.top-(a.top-r.top+t.scrollTop),h:pwR.height,e:pwR.edge,v:t.clientHeight}:null}',
        1,
      ],
      [
        'o=pwC+(o-pwC)*pwB}return n>x-2*M&&',
        'o=pwC+(o-pwC)*pwB}if(pwRow){const pwT=pwRow.h*e,pwV=pwRow.v,pwE=pwRow.e;let pwY=b+o+pwRow.t*e;pwY=pwT<=pwV-2*pwE?(pwV-pwT)/2:D(pwY,pwV-pwE-pwT,pwE);o=pwY-b-pwRow.t*e}return n>x-2*M&&',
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
  {
    // Selecting text was hit and miss. While dragging, the end only moved
    // when the pointer was on (or very near) a character: past the end of a
    // line, between lines or paragraphs, in the margin or below the text it
    // stayed wherever it last touched, often mid-word. And both ends took
    // whole characters: touching the edge of one selected it, and pressing
    // on the right half of one still selected it. Now, while dragging, the
    // end goes to the nearest character on the nearest line (past a line's
    // end: the end of that line; below or above all the text: its end or
    // start), and the ends fall between characters, on whichever side of
    // the middle of one the pointer is, as a text cursor does. A drag can
    // also start just beside a line (in the margin next to it). Clicks,
    // double and triple clicks, and the cursor shape are as before. (The end
    // moves only while the button is held: a release the page missed doesn't
    // leave it following the pointer.)
    // What's selected is what's between the ends in the order the page is
    // read (reading-order.js), not in the order the file draws its text: a
    // drag down a page printed from a web page skipped its boxed notes and
    // list numbers, and jumped about as the pointer moved. The highlight,
    // the text copied, a highlight or other markup made from the selection
    // and double and triple clicks all go by that order.
    name: 'text selection follows the pointer',
    edits: [
      [
        'function Cl(e,t,n=1.5){',
        // m: 0 a press (near text only), 1 a drag (anywhere on the page)
        READING_ORDER +
          'function __pwGlyph(e,i){for(const r of e.runs)if(i>=r.charStart&&i<r.charStart+r.glyphs.length)return r.glyphs[i-r.charStart];return null}' +
          'function __pwHit(e,t,n,m){let b=-1,bs=1/0,bg=null,bdx=0,bdy=0,top=1/0,bot=-1/0,fi=-1,li=-1,fr=1/0,lr=-1,ob=-1,obx=1/0,og=null;const O=m?__pwOrd(e):null,OR=O&&O.rank,B=__pwBoxes(e);' +
          'for(let ci=0;ci<B.n;ci++){if(!B.real[ci])continue;const g={x:B.x[ci],y:B.y[ci],width:B.w[ci],height:B.h[ci]};' +
          'const dx=t.x<g.x?g.x-t.x:t.x>g.x+g.width?t.x-g.x-g.width:0,dy=t.y<g.y?g.y-t.y:t.y>g.y+g.height?t.y-g.y-g.height:0,' +
          's=8*dy+dx+.01*Math.abs(t.y-g.y-g.height/2)+.001*Math.abs(t.x-g.x-g.width/2);' +
          // (ob: the nearest character on a line the pointer is on, by its
          // height)
          'if(0===dy&&dx<obx){obx=dx;ob=ci;og=g}' +
          'if(s<bs){bs=s;b=ci;bg=g;bdx=dx;bdy=dy}if(g.y<top)top=g.y;if(g.y+g.height>bot)bot=g.y+g.height;const rk=OR?OR[ci]:ci;if(rk<fr){fr=rk;fi=ci}if(rk>lr){lr=rk;li=ci}}' +
          'if(b<0)return{i:-1,a:!1};' +
          // (while dragging, past the end of a short line is the end of that
          // line, not the line above or below that's nearer, unless that
          // line is in another column)
          'if(m&&ob>=0&&ob!==b&&(!O||O.col[ob]===O.col[b])){b=ob;bg=og;bdx=obx;bdy=0}' +
          'if(m){if(t.y>bot)return{i:li,a:!0};if(t.y<top)return{i:fi,a:!1}}' +
          'else if(bdy>.6*bg.height||bdx>2.5*bg.height){const i=Cl(e,t,n);if(-1===i)return{i:-1,a:!1};const g=__pwGlyph(e,i);return{i,a:!!g&&t.x>g.x+g.width/2}}' +
          'return{i:b,a:t.x>bg.x+bg.width/2}}' +
          'function __pwUpd(e,c,a,l,v){if(v&&0===v.buttons)return;const D=__pwHit(c,a,0,1);-1!==D.i&&e.onUpdate(D.i,l,D.a)}' +
          // (a page's share of selection s: its highlight and its pieces of
          // text, in reading order)
          'function __pwSel(s,g,p){if(!s||!g||!g.runs.length||p<s.start.page||p>s.end.page)return null;' +
          'const P=__pwParts(g,p===s.start.page?s.start.index:-1,p===s.end.page?s.end.index:-1);if(!P)return null;' +
          'const S=P.map(q=>({start:q[0],count:q[1]-q[0]+1}));return{rects:__pwRects(g,P),slices:1===S.length?S[0]:S}}' +
          'function Cl(e,t,n=1.5){',
        1,
      ],
      [
        'let o=null,i=null,r=!1,a=0;function s(){var t;o=null,i=null,r=!1,null==(t=e.setHasTextAnchor)||t.call(e,!1)}',
        'let o=null,i=null,r=!1,a=0,__pwA=!1;function s(){var t;o=null,i=null,r=!1,null==(t=e.setHasTextAnchor)||t.call(e,!1)}',
        1,
      ],
      [
        'const m=Cl(h,t,n);-1!==m&&(o=m,i=t,r=!1,',
        'const __pwM=__pwHit(h,t,n,0),m=__pwM.i;-1!==m&&(o=m,__pwA=__pwM.a,i=t,r=!1,',
        1,
      ],
      [
        'return void(Math.sqrt(n*n+s*s)>=t&&(r=!0,e.onBegin(o,l),-1!==d&&e.onUpdate(d,l)))}e.isSelecting()&&-1!==d&&e.onUpdate(d,l)}',
        'return void(Math.sqrt(n*n+s*s)>=t&&(r=!0,e.onBegin(o,l,__pwA),__pwUpd(e,c,a,l)))}e.isSelecting()&&__pwUpd(e,c,a,l,s)}',
        1,
      ],
      [
        'onBegin:(e,t)=>this.beginSelection(n,o,e,t),onUpdate:(e,t)=>this.updateSelection(n,o,e,t)',
        'onBegin:(e,t,a)=>this.beginSelection(n,o,e,t,a),onUpdate:(e,t,a)=>this.updateSelection(n,o,e,t,a)',
        1,
      ],
      [
        // (the pointer's buttons reach the handlers, for that)
        'd={clientX:e.clientX,clientY:e.clientY,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,metaKey:e.metaKey,target:e.target,',
        'd={clientX:e.clientX,clientY:e.clientY,buttons:e.buttons,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,metaKey:e.metaKey,target:e.target,',
        1,
      ],
      [
        'beginSelection(e,t,n,o){this.selecting.set(e,!0),this.anchor.set(e,{page:t,index:n})',
        'beginSelection(e,t,n,o,a){this.selecting.set(e,!0),this.anchor.set(e,{page:t,index:n,pwAfter:a})',
        1,
      ],
      // (the ends as text-cursor positions A and B: the characters between
      // them; none when they meet. Callers that don't say which side, as
      // before)
      [
        'updateSelection(e,t,n,o){if(!this.selecting.get(e)||!this.anchor.get(e))return;const i=this.anchor.get(e),r=t>i.page||t===i.page&&n>=i.index,a={start:r?i:{page:t,index:n},end:r?{page:t,index:n}:i};',
        'updateSelection(e,t,n,o,pa){if(!this.selecting.get(e)||!this.anchor.get(e))return;const i=this.anchor.get(e),g=this.getDocumentState(e).geometry,K=(p,x)=>__pwRank(g[p],x);let a;' +
          'if(void 0!==pa&&void 0!==i.pwAfter){const A=K(i.page,i.index)+(i.pwAfter?1:0),B=K(t,n)+(pa?1:0),f=t>i.page||t===i.page&&B>=A;' +
          'const N=p=>{const q=g[p];if(!q)return-1;const u=q.runs[q.runs.length-1];return u?u.charStart+u.glyphs.length:0},L=p=>{const k=N(p);return k<0?1/0:k-1},C=(p,x)=>({page:p,index:__pwAt(g[p],Math.max(0,Math.min(x,L(p))))});' +
          // (s, z: where the selection starts and the position it ends
          // before. One past a page's last character is the start of the next
          // page with text; before a page's first, the end of the page with
          // text before it: in the gap between pages, or above a page's text,
          // nothing of the page past the pointer is selected)
          'let s=f?[i.page,A]:[t,B],z=f?[t,B]:[i.page,A];' +
          'for(let k;s[0]<z[0]&&(k=N(s[0]))>=0&&s[1]>=k;)s=[s[0]+1,0];' +
          'for(let k;z[0]>s[0]&&z[1]<=0&&(k=N(z[0]-1))>=0;)z=[z[0]-1,k];' +
          'if(s[0]>z[0]||s[0]===z[0]&&s[1]>=z[1]){this.dispatch(pl(e,null)),this.dispatch(vl(e,{})),this.dispatch(yl(e,{})),this.selChange$.emit(e,null),this.notifyAllPages(e);return}' +
          'a={start:C(s[0],s[1]),end:C(z[0],z[1]-1)}}' +
          'else{const r=t>i.page||t===i.page&&K(t,n)>=K(i.page,i.index);a={start:r?i:{page:t,index:n},end:r?{page:t,index:n}:i}}',
        1,
      ],
      // (each page's highlight and text: what's between the ends in reading
      // order, as one piece or several)
      [
        'const r=n.geometry[e],a=kl(t,r,e);a&&(o[e]=Al(r,a.from,a.to),i[e]={start:a.from,count:a.to-a.from+1})',
        'const r=n.geometry[e],a=__pwSel(t,r,e);a&&(o[e]=a.rects,i[e]=a.slices)',
        1,
      ],
      [
        'const r=kl(i,e,o);if(!r)return;const a=Al(e,r.from,r.to);this.dispatch(vl(n,{...t.rects,[o]:a})),this.dispatch(yl(n,{...t.slices,[o]:{start:r.from,count:r.to-r.from+1}}))',
        'const r=__pwSel(i,e,o);if(!r)return;this.dispatch(vl(n,{...t.rects,[o]:r.rects})),this.dispatch(yl(n,{...t.slices,[o]:r.slices}))',
        1,
      ],
      // (the text copied: a page's pieces joined with a space where one goes
      // on along the line of the last, a line break where not)
      [
        'const o=n.selection,i=[];for(let e=o.start.page;e<=o.end.page;e++){const t=n.slices[e];t&&i.push({pageIndex:e,charIndex:t.start,charCount:t.count})}if(0===i.length)return un.resolve([]);const r=this.engine.getTextSlices(t.document,i);',
        'const o=n.selection,i=[],__pwJ=[];for(let e=o.start.page;e<=o.end.page;e++){const t=n.slices[e];if(!t)continue;const L=Array.isArray(t)?t:[t];' +
          'L.forEach((t,k)=>{__pwJ.push(k?__pwSep(n.geometry[e],L[k-1].start+L[k-1].count-1,t.start):null),i.push({pageIndex:e,charIndex:t.start,charCount:t.count})})}' +
          'if(0===i.length)return un.resolve([]);const __pwT=this.engine.getTextSlices(t.document,i),r=un.create();' +
          '__pwT.wait(v=>{const w=[];v.forEach((x,k)=>{if(null===__pwJ[k]||!w.length)return void w.push(x);const y=w[w.length-1],j=__pwJ[k];' +
          // (a line break the file's order put at a piece's end or start
          // goes where the piece goes on along the same line)
          'if(" "===j){const a=y.replace(/[\\r\\n]+$/,""),c=x.replace(/^[\\r\\n]+/,"");w[w.length-1]=a+(/\\s$/.test(a)||/^\\s/.test(c)?"":" ")+c}' +
          'else{const a=y.replace(/[ \\t]+$/,""),c=x.replace(/^[ \\t]+/,"");w[w.length-1]=a+(/\\n$/.test(a)||/^\\r?\\n/.test(c)?"":j)+c}}),r.resolve(w)},e=>r.reject(e));',
        1,
      ],
      // (a triple click: the line as it's seen, in its column)
      [
        'selectLine(e,t,n,o){const i=this.getDocumentState(e).geometry[t];if(!i)return;',
        'selectLine(e,t,n,o){const i=this.getDocumentState(e).geometry[t];if(!i)return;{const L=__pwLine(i,n);if(L){this.__pwL=1;try{this.applyInstantSelection(e,t,L[0],L[1],o)}finally{this.__pwL=0}return}}',
        1,
      ],
      // (a double click: the word from its first character to its last in
      // reading order; a triple click's line has its ends in that order
      // already)
      [
        'applyInstantSelection(e,t,n,o,i){',
        'applyInstantSelection(e,t,n,o,i){{const O=__pwOrd(this.getDocumentState(e).geometry[t]);if(!this.__pwL&&O&&O.rank&&n<=o){let lo=1/0,hi=-1;for(let k=n;k<=o;k++){const q=O.rank[k];q<lo&&(lo=q),q>hi&&(hi=q)}n=O.order[lo],o=O.order[hi]}}',
        1,
      ],
    ],
  },
  {
    // A picked comment or markup was outlined in the viewer's own blue
    // (#007ACC): now Paperwing's accent, as the rest of the app's
    // selections
    name: 'selection outline in the accent',
    edits: [
      [
        'xe=(null==P?void 0:P.color)??M??"#007ACC"',
        'xe=(null==P?void 0:P.color)??M??"var(--accent, #5c7cff)"',
        1,
      ],
    ],
  },
  {
    // A comment's note on the page was a hard-edged box with three black
    // lines and a black outline: now the small rounded speech bubble that
    // also marks commented text (comment-box.ts), in the note's colour,
    // 16 px at any zoom (Paperwing's own drawing). Its box
    // (and so its selection outline) is the icon's size, however large
    // the note's place in the file; new notes are made that size
    name: 'note icon',
    edits: [
      [
        'Ge("svg",{style:{position:"absolute",inset:0,pointerEvents:"none"},viewBox:"0 0 20 20",width:"100%",height:"100%",children:[Ge("path",{d:"M 0.5 15.5 L 0.5 0.5 L 19.5 0.5 L 19.5 15.5 L 8.5 15.5 L 6.5 19.5 L 4.5 15.5 Z",fill:t,opacity:n,stroke:r,strokeWidth:"1",strokeLinejoin:"miter"}),Ge("line",{x1:"2.5",y1:"4.25",x2:"17.5",y2:"4.25",stroke:r,strokeWidth:"1"}),Ge("line",{x1:"2.5",y1:"8",x2:"17.5",y2:"8",stroke:r,strokeWidth:"1"}),Ge("line",{x1:"2.5",y1:"11.75",x2:"17.5",y2:"11.75",stroke:r,strokeWidth:"1"})]',
        'Ge("svg",{style:{position:"absolute",left:0,top:0,pointerEvents:"none",filter:"drop-shadow(0 0.5px 1px rgb(0 0 0 / 0.25))"},viewBox:"0 0 20 20",width:"100%",height:"100%",children:[Ge("path",{d:"M4.5 1.25h11a3.25 3.25 0 0 1 3.25 3.25v6.25a3.25 3.25 0 0 1-3.25 3.25H9.4l-3.55 3.4c-.48.46-1.27.12-1.27-.54v-2.86H4.5a3.25 3.25 0 0 1-3.25-3.25V4.5A3.25 3.25 0 0 1 4.5 1.25z",fill:t,opacity:n,stroke:"rgb(0 0 0 / 0.45)","stroke-width":"1.25","stroke-linejoin":"round"})]',
        1,
      ],
      // Saved notes drawn this way too: a saved file carries the engine's
      // own picture of each note, which the viewer would otherwise show
      [
        'qm({id:"text",matches:e=>e.type===Ut.TEXT&&!e.inReplyToId,',
        'qm({id:"text",useAppearanceStream:!1,matches:e=>e.type===Ut.TEXT&&!e.inReplyToId,',
        1,
      ],
      // The note's box: the icon's size (older notes, and other apps',
      // have a larger place in the file: the selection outline was
      // larger than the icon)
      [
        'const Be=l&&!d,We=ne.rect.size.width*ae,qe=ne.rect.size.height*ae,Ke=_e.size.width*ae,Ye=_e.size.height*ae,',
        'const Be=l&&!d,pwN=1===ne.type&&!ne.inReplyToId,We=(pwN?Math.min(16,ne.rect.size.width):ne.rect.size.width)*ae,qe=(pwN?Math.min(16,ne.rect.size.height):ne.rect.size.height)*ae,Ke=(pwN?Math.min(16,_e.size.width):_e.size.width)*ae,Ye=(pwN?Math.min(16,_e.size.height):_e.size.height)*ae,',
        1,
      ],
      // A new note: the icon's size, its middle where it's clicked
      [
        'const a={origin:{x:i.x-12,y:i.y-12},size:{width:24,height:24}};',
        'const a={origin:{x:i.x-8,y:i.y-8},size:{width:16,height:16}};',
        1,
      ],
      // New notes in the comment lilac, as commented text (Paperwing's
      // comment colour), not the highlighter's yellow
      [
        'defaults:{type:Ut.TEXT,strokeColor:"#FFCD45",opacity:1}',
        'defaults:{type:Ut.TEXT,strokeColor:"#CBA6FF",opacity:1}',
        1,
      ],
    ],
  },
  {
    // A note's picture in the file (what thumbnails, Organize pages,
    // printing, other tools and other PDF apps draw) was the engine's
    // square with three lines: now the same small bubble the page shows
    // (16 pt at the note's top left, in its colour). A reply's picture is
    // empty: replies are part of their comment, not marks on the page.
    // (The engine runs in a worker made from a string: written as one line
    // of that string.)
    name: 'note picture in the file',
    edits: [
      [
        '  setPageAnnoAppearanceStream(annotationPtr, mode = AppearanceMode.Normal, apContent) {',
        '  paperwingNoteAppearance(doc, page, annotationPtr, annotation) { try { let ap = ""; if (!annotation.inReplyToId) { const r = annotation.rect; const a = this.convertDevicePointToPagePoint(doc, page, { x: r.origin.x, y: r.origin.y }); const b = this.convertDevicePointToPagePoint(doc, page, { x: r.origin.x + r.size.width, y: r.origin.y + r.size.height }); const left = Math.min(a.x, b.x); const top = Math.max(a.y, b.y); const hex = String(annotation.strokeColor || annotation.color || "#CBA6FF").replace("#", ""); const c = [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) || 0) / 255); const f = (n) => Number(n.toFixed(4)); ap = "q 0.8 0 0 -0.8 " + f(left) + " " + f(top) + " cm 1 j 1.25 w " + c.map(f).join(" ") + " rg " + c.map((v) => f(v * 0.55)).join(" ") + " RG" + " 4.5 1.25 m 15.5 1.25 l 17.295 1.25 18.75 2.705 18.75 4.5 c 18.75 10.75 l 18.75 12.545 17.295 14 15.5 14 c" + " 9.4 14 l 5.85 17.4 l 5.37 17.86 4.58 17.52 4.58 16.86 c 4.58 14 l 4.5 14 l" + " 2.705 14 1.25 12.545 1.25 10.75 c 1.25 4.5 l 1.25 2.705 2.705 1.25 4.5 1.25 c h B Q"; } this.setPageAnnoAppearanceStream(annotationPtr, AppearanceMode.Normal, ap); } catch (e) {} }\\n  setPageAnnoAppearanceStream(annotationPtr, mode = AppearanceMode.Normal, apContent) {',
        1,
      ],
      [
        'this.pdfiumModule.EPDFAnnot_GenerateAppearance(annotationPtr);\\n    }\\n    this.pdfiumModule.FPDFPage_GenerateContent(pageCtx.pagePtr);',
        'this.pdfiumModule.EPDFAnnot_GenerateAppearance(annotationPtr);\\n    }\\n    if (annotation.type === PdfAnnotationSubtype.TEXT) this.paperwingNoteAppearance(doc, page, annotationPtr, annotation);\\n    this.pdfiumModule.FPDFPage_GenerateContent(pageCtx.pagePtr);',
        1,
      ],
      [
        'this.pdfiumModule.EPDFAnnot_GenerateAppearance(annotPtr);\\n      }\\n      this.pdfiumModule.FPDFPage_GenerateContent(pageCtx.pagePtr);',
        'this.pdfiumModule.EPDFAnnot_GenerateAppearance(annotPtr);\\n      }\\n      if (annotation.type === PdfAnnotationSubtype.TEXT) this.paperwingNoteAppearance(doc, page, annotPtr, annotation);\\n      this.pdfiumModule.FPDFPage_GenerateContent(pageCtx.pagePtr);',
        1,
      ],
    ],
  },
  {
    // Two-page view with a cover page (spread mode "even"): the cover sits
    // alone on the right, where a book's first page is, not centred over the
    // spreads.
    // The row keeps a spread's width, and its row is drawn with the room on
    // its left (rows are centred: without it, the page would be too).
    name: 'cover page on the right',
    edits: [
      [
        'class Pi extends Mi{constructor(e){super(e)}createVirtualItems(e){let t=0;return e.map((e,n)=>{let o=0;',
        'class Pi extends Mi{constructor(e){super(e)}createVirtualItems(e){let t=0;const __pwRows=e;return e.map((e,n)=>{let o=0===n&&1===e.length&&0===e[0].index&&__pwRows.length>1&&2===__pwRows[1].length?__pwRows[1][0].rotatedSize.width+this.pageGap:0;',
        1,
      ],
      [
        ',s={id:`item-${n}`,x:0,y:t,offset:t,width:r,',
        ',s={id:`item-${n}`,x:0,y:t,offset:t,width:r+(i[0]?i[0].x:0),',
        1,
      ],
      [
        'pageLayouts:o.virtualItems[e].pageLayouts.map(e=>({...e,rotatedWidth:e.rotatedWidth*i,',
        'pageLayouts:o.virtualItems[e].pageLayouts.map(e=>({...e,__pwPad:e.x*i,rotatedWidth:e.rotatedWidth*i,',
        1,
      ],
      [
        'style:{display:"flex",justifyContent:"center",gap:a.pageGap},children:e.pageLayouts.map(',
        'style:{display:"flex",justifyContent:"center",gap:a.pageGap,paddingLeft:1===e.pageLayouts.length&&e.pageLayouts[0].__pwPad?e.pageLayouts[0].__pwPad+"px":void 0},children:e.pageLayouts.map(',
        1,
      ],
    ],
  },
  {
    // Closing a document freed it in PDFium but left it in the engine's
    // list, so a request still on its way for that document (the
    // annotations of its pages, asked for as it opened) read freed memory
    // and the engine crashed ("memory access out of bounds", "null
    // function"): every page then stopped drawing. Organize pages swaps the
    // document for a new version and closes the old one after each change,
    // which made it likely on a slow computer. A closed document now leaves
    // the list, so such a request is turned down instead ("Document is not
    // open"). The worker engine (the viewer's) and the direct one alike.
    name: 'closed document forgotten',
    edits: [
      [
        'if (!ctx) return PdfTaskHelper.resolve(true);',
        'if (!ctx) return PdfTaskHelper.resolve(true); this.cache.docs.delete(doc.id);',
        1,
      ],
    ],
  },
  {
    // (the same, in the engine that runs without a worker)
    name: 'closed document forgotten, direct engine',
    edits: [
      [
        '"CloseDocument","Begin",e.id);const n=this.cache.getContext(e.id);return n?(n.dispose(),',
        '"CloseDocument","Begin",e.id);const n=this.cache.getContext(e.id);return n?(this.cache.docs.delete(e.id),n.dispose(),',
        1,
      ],
    ],
  },
  {
    // A page's visible box needn't start at 0 0: drawings and scans often
    // have a MediaBox or CropBox like [500 500 2228 1724] or [-100 -50 …].
    // PDFium draws the page from that box's corner, but the engine turned
    // the PDF's coordinates into the viewer's (and back) as if every box
    // started at 0 0. So on such a page markups were drawn off their place
    // by the box's offset: first by the viewer itself, then, once their
    // appearance pictures arrived (drawn by PDFium in the right place),
    // only the part of each that fell inside its wrongly placed box, often
    // none: "shown displaced for a second, then gone" (issue #82). New
    // markups, highlights of selected text, search hits and redactions were
    // placed by the same sums, so saved in the wrong place. The engine now
    // takes the box's corner (FPDF_GetPageBoundingBox, the box PDFium
    // draws from) off and on in both directions. Finding the corner loads
    // the page (all its contents) when it isn't loaded already, so it's
    // remembered until the engine's current task is done: reading a page's
    // 176 links had loaded that page 176 times, which made a long document
    // full of links take seconds to open. (Worker source: written without
    // single quotes or backslashes, as part of that string.)
    name: 'page box origin',
    edits: [
      [
        '  convertDevicePointToPagePoint(doc, page, position) {\\n    const DW = page.size.width;',
        '  pwPageOrigin(doc, page) {\\n' +
          '    const ctx = this.cache.getContext(doc.id);\\n' +
          '    if (!ctx) return { x: 0, y: 0 };\\n' +
          '    const memo = (this.pwOrigins ??= new Map());\\n' +
          '    const key = doc.id + " " + page.index;\\n' +
          '    const known = memo.get(key);\\n' +
          '    if (known) return known;\\n' +
          '    if (!memo.size) queueMicrotask(() => memo.clear());\\n' +
          '    const origin = this.pwFindPageOrigin(ctx, page);\\n' +
          '    memo.set(key, origin);\\n' +
          '    return origin;\\n' +
          '  }\\n' +
          '  pwFindPageOrigin(ctx, page) {\\n' +
          '    return ctx.borrowPage(page.index, (pageCtx) => {\\n' +
          '      const ptr = this.memoryManager.malloc(16);\\n' +
          '      try {\\n' +
          '        if (!this.pdfiumModule.FPDF_GetPageBoundingBox(pageCtx.pagePtr, ptr)) return { x: 0, y: 0 };\\n' +
          '        const v = (o) => this.pdfiumModule.pdfium.getValue(ptr + o, "float");\\n' +
          '        return { x: Math.min(v(0), v(8)) || 0, y: Math.min(v(4), v(12)) || 0 };\\n' +
          '      } finally {\\n' +
          '        this.memoryManager.free(ptr);\\n' +
          '      }\\n' +
          '    });\\n' +
          '  }\\n' +
          '  convertDevicePointToPagePoint(doc, page, position) {\\n' +
          '    const pwO = this.pwPageOrigin(doc, page);\\n' +
          '    const pwP = this.pwDevicePointToBoxPoint(doc, page, position);\\n' +
          '    return { x: pwP.x + pwO.x, y: pwP.y + pwO.y };\\n' +
          '  }\\n' +
          '  pwDevicePointToBoxPoint(doc, page, position) {\\n    const DW = page.size.width;',
        1,
      ],
      [
        '  convertPagePointToDevicePoint(doc, page, position) {\\n    const DW = page.size.width;',
        '  convertPagePointToDevicePoint(doc, page, position) {\\n' +
          '    const pwO = this.pwPageOrigin(doc, page);\\n' +
          '    position = { x: position.x - pwO.x, y: position.y - pwO.y };\\n' +
          '    const DW = page.size.width;',
        1,
      ],
    ],
  },
  {
    // (the same, in the engine that runs without a worker)
    name: 'page box origin, direct engine',
    edits: [
      [
        'convertDevicePointToPagePoint(e,t,n){const r=t.size.width,',
        'pwPageOrigin(e,t){const n=this.cache.getContext(e.id);if(!n)return{x:0,y:0};const m=this.pwOrigins??=new Map,k=e.id+" "+t.index,h=m.get(k);if(h)return h;m.size||queueMicrotask(()=>m.clear());const o=this.pwFindPageOrigin(n,t);return m.set(k,o),o}' +
          'pwFindPageOrigin(n,t){return n?n.borrowPage(t.index,e=>{const t=this.memoryManager.malloc(16);try{if(!this.pdfiumModule.FPDF_GetPageBoundingBox(e.pagePtr,t))return{x:0,y:0};const n=e=>this.pdfiumModule.pdfium.getValue(t+e,"float");return{x:Math.min(n(0),n(8))||0,y:Math.min(n(4),n(12))||0}}finally{this.memoryManager.free(t)}}):{x:0,y:0}}' +
          'convertDevicePointToPagePoint(e,t,n){const pwO=this.pwPageOrigin(e,t),pwP=this.pwDevicePointToBoxPoint(e,t,n);return{x:pwP.x+pwO.x,y:pwP.y+pwO.y}}' +
          'pwDevicePointToBoxPoint(e,t,n){const r=t.size.width,',
        1,
      ],
      [
        'convertPagePointToDevicePoint(e,t,n){const r=t.size.width,',
        'convertPagePointToDevicePoint(e,t,n){const pwO=this.pwPageOrigin(e,t);n={x:n.x-pwO.x,y:n.y-pwO.y};const r=t.size.width,',
        1,
      ],
    ],
  },
  {
    // Markups a file marks Hidden or NoView (its /F flags) were drawn on
    // the page all the same: PDFium (thumbnails, printing) and other PDF
    // apps leave them out, so the viewer does too
    name: 'hidden markups',
    edits: [
      [
        'c.map(s=>{var l,c,d;const u=R(s);if(!u)return null;',
        'c.map(s=>{var l,c,d;const u=R(s);if(!u||(s.object.flags||[]).some(e=>"hidden"===e||"noView"===e))return null;',
        1,
      ],
    ],
  },
  {
    // A redaction mark pointed at shows how it will look applied, its
    // overlay text too: 10 copies of it wrapped in a span, so in a narrow
    // mark a word went down it a letter at a time, and rows didn't match
    // what applying draws. It's now laid out as applying lays it out
    // (src/acro/redact-overlay.ts: whole rows that fit, no word broken, in
    // the middle). A text mark's lines, and an area mark. (Its page goes
    // along: on a turned page the words turn back to read across it, as
    // applying draws them.)
    name: 'redaction overlay text',
    edits: [
      [
        'children:r&&p&&Ge("span",{style:{color:m,fontSize:Math.min(f*n,e.size.height*n*.8),',
        'children:r&&p&&globalThis.__pwRedactText?globalThis.__pwRedactText(Ge,{text:p,repeat:g,size:f,font:v,align:y,color:m,rect:e,scale:n,page:s.pageIndex}):r&&p&&Ge("span",{style:{color:m,fontSize:Math.min(f*n,e.size.height*n*.8),',
        1,
      ],
      [
        'children:r&&h&&Ge("span",{style:{color:u,fontSize:p*n,',
        'children:r&&h&&globalThis.__pwRedactText?globalThis.__pwRedactText(Ge,{text:h,repeat:m,size:p,font:g,align:f,color:u,rect:s.rect,scale:n,page:s.pageIndex}):r&&h&&Ge("span",{style:{color:u,fontSize:p*n,',
        1,
      ],
    ],
  },
  {
    // A tooltip of the viewer's is placed once its position is worked out,
    // a moment after it's asked for (and again as the page moves). If the
    // tooltip has gone by then (its document closed, as when a file that
    // couldn't be opened closes its tab), placing it threw "Cannot read
    // properties of null (reading 'style')", over and over (issue #94).
    // A tooltip that's gone is left alone now.
    name: 'tooltip gone',
    edits: [
      [
        '.then(function(e){var t,n=e.x,o=e.y,i=e.placement,r=e.middlewareData;Object.assign(g.current.style,',
        '.then(function(e){if(!g.current)return;var t,n=e.x,o=e.y,i=e.placement,r=e.middlewareData;Object.assign(g.current.style,',
        1,
      ],
      [
        'Object.assign(f.current.style,s({left:null!=l',
        'f.current&&Object.assign(f.current.style,s({left:null!=l',
        1,
      ],
    ],
  },
  {
    // As a document opens, the viewer reads every page's markups and links
    // in the background. It read them 500 pages per engine task, and the
    // engine does one task at a time, so pages waited, blank, until a whole
    // 500 pages were read: in a long document full of links (a manual with
    // an index of 2,500 links) that was 8 seconds or more, every time it was
    // opened. Now the pages are read a few at a time, one task after
    // another, each task sized to take about 20 ms: drawing a page (a more
    // urgent task) never waits longer than that. Only one such task waits
    // in line at a time (thousands at once made the line itself slow to
    // sort: a 5,000-page document took a minute). The page on screen (as
    // Paperwing tells it, pwReadFirst) and the few after it are read first.
    name: 'pages drawn before markups are read',
    edits: [
      [
        'getAllAnnotations(e){const t=this.chunkArray(e.pages,500);this.logger.debug(c,d,`getAllAnnotations: ${e.pages.length} pages in ${t.length} chunks`);const r=new n({aggregate:e=>Object.assign({},...e)});return t.forEach((t,o)=>{const n=this.workerQueue.enqueue({execute:()=>this.executor.getAnnotationsBatch(e,t),meta:{docId:e.id,operation:"getAnnotationsBatch",chunkSize:t.length}},{priority:u.LOW});n.onProgress(e=>{r.progress({page:e.pageIndex,result:e.result})}),r.addChild(n,o)}),r.finalize(),r}',
        'getAllAnnotations(e){const P=e.pages,N=P.length,D=new Uint8Array(N),R=new t,A={},ab=R.abort.bind(R),H=this.pwFirsts??=new Map;' +
          'let i=0,k=1,h=-1,left=N,q=null,b=0;const see=x=>{h=x},end=()=>{H.get(e.id)===see&&H.delete(e.id)};H.set(e.id,see);' +
          'R.abort=x=>{end(),q&&q.abort(x),ab(x)};' +
          'const next=()=>{if(0!==R.state.stage)return void end();if(!left)return end(),void R.resolve(A);const s=[];' +
          'if(h>=0){for(let j=Math.max(0,h-1);j<N&&j<=h+3&&s.length<k;j++)D[j]||s.push(j);s.length||(h=-1)}' +
          'if(!s.length){for(;i<N&&D[i];)i++;for(let j=i;j<N&&s.length<k;j++)D[j]||s.push(j)}' +
          'for(const j of s)D[j]=1;left-=s.length;const g=s.map(j=>P[j]);' +
          'q=this.workerQueue.enqueue({execute:()=>(b=performance.now(),this.executor.getAnnotationsBatch(e,g)),meta:{docId:e.id,operation:"getAnnotationsBatch",chunkSize:g.length}},{priority:u.LOW});' +
          'q.onProgress(p=>{0===R.state.stage&&R.progress({page:p.pageIndex,result:p.result})});' +
          'q.wait(r=>{Object.assign(A,r);const d=Math.max(1,performance.now()-b);k=Math.max(1,Math.min(2*k,256,Math.floor(20*k/d)));next()},x=>{end(),0===R.state.stage&&("abort"===(null==x?void 0:x.type)?ab(x.reason):R.reject(null==x?void 0:x.reason))})};' +
          'return next(),R}pwReadFirst(e,x){const f=this.pwFirsts&&this.pwFirsts.get(e);f&&f(x)}',
        1,
      ],
    ],
  },
  {
    // ... and each page's markups and links are shown as soon as they're
    // read (several times a second), so the page on screen has its links and
    // comments at once, not only once the whole document is read. The
    // first pages read replace whatever the document showed before (as
    // when it's read again after its pages change); those read after them
    // are added to them. A reading started again before the last one is
    // done (pages changed meanwhile) takes over from it.
    name: 'markups shown as their pages are read',
    edits: [
      [
        'case jc:{const{documentId:n,annotations:o}=t.payload,i=e.documents[n];if(!i)return e;const r={},a={};',
        'case jc:{const{documentId:n,annotations:o}=t.payload,i=e.documents[n];if(!i)return e;const r=t.payload.pwMerge?{...i.pages}:{},a=t.payload.pwMerge?{...i.byUid}:{};',
        1,
      ],
      [
        'getAllAnnotations(e,t){this.engine.getAllAnnotations(t).wait(t=>{this.dispatch(((e,t)=>({type:jc,payload:{documentId:e,annotations:t}}))(e,t)),this.isInitialLoadComplete.set(e,!0);',
        'getAllAnnotations(e,t){const pwG=this.pwReading??=new Map,pwMe={};pwG.set(e,pwMe);const pwTask=this.engine.getAllAnnotations(t);' +
          'let pwB={},pwN=0,pwS=0,pwH=0,pwFirst=!0;' +
          'const pwFlush=()=>{if(pwH=0,!pwN||pwG.get(e)!==pwMe||!this.state.documents[e])return;const b=pwB;pwB={},pwN=0,this.dispatch({type:jc,payload:{documentId:e,annotations:b,pwMerge:!pwFirst}}),pwFirst=!1};' +
          'pwTask.onProgress(p=>{p&&pwG.get(e)===pwMe&&(pwB[p.page]=p.result,pwN++,pwS++,pwH||(pwH=setTimeout(pwFlush,pwFirst?0:150)))});' +
          'pwTask.wait(t=>{if(clearTimeout(pwH),pwH=0,pwG.get(e)!==pwMe)return;' +
          'pwFirst||pwS!==Object.keys(t).length?(pwB={},pwN=0,this.dispatch(((e,t)=>({type:jc,payload:{documentId:e,annotations:t}}))(e,t))):pwFlush();' +
          'pwG.delete(e),this.isInitialLoadComplete.set(e,!0);',
        1,
      ],
    ],
  },
  {
    // The engine's memory can't grow past 2 GB, and an open document was
    // copied into it whole; saving put two more copies there (what PDFium
    // wrote, then a copy of that, read out a byte at a time). A PDF over
    // about 500 MB couldn't be saved with a change (#61), and saving any
    // large one was slow. PDFium can read a document, and write one,
    // through callbacks: the file now stays in the worker's own memory, the
    // engine asks for the pieces it needs, and what it writes goes straight
    // out. pwFiles holds each open document's bytes by the address of its
    // FPDF_FILEACCESS, which is freed when the document closes or doesn't
    // open. Worker engine source: no single quotes, backslashes or regular
    // expressions.
    name: 'files stay outside the engine',
    edits: [
      [
        '    const filePtr = this.memoryManager.malloc(length);\\n' +
          '    this.pdfiumModule.pdfium.HEAPU8.set(array, filePtr);\\n' +
          '    const docPtr = this.pdfiumModule.FPDF_LoadMemDocument(filePtr, length, (options == null ? void 0 : options.password) ?? "");',
        '    const filePtr = this.pwFile(array);\\n' +
          '    const docPtr = this.pdfiumModule.FPDF_LoadCustomDocument(filePtr, (options == null ? void 0 : options.password) ?? "");',
        1,
      ],
      [
        '  free(ptr) {\\n    const allocation = this.allocations.get(ptr);',
        '  free(ptr) {\\n' +
          '    this.pdfiumModule.pdfium.pwFiles?.delete(ptr);\\n' +
          '    const allocation = this.allocations.get(ptr);',
        1,
      ],
      [
        '  saveDocument(docPtr) {\\n' +
          '    const writerPtr = this.pdfiumModule.PDFiumExt_OpenFileWriter();\\n' +
          '    this.pdfiumModule.PDFiumExt_SaveAsCopy(docPtr, writerPtr);\\n' +
          '    const size = this.pdfiumModule.PDFiumExt_GetFileWriterSize(writerPtr);\\n' +
          '    const dataPtr = this.memoryManager.malloc(size);\\n' +
          '    this.pdfiumModule.PDFiumExt_GetFileWriterData(writerPtr, dataPtr, size);\\n' +
          '    const buffer = new ArrayBuffer(size);\\n' +
          '    const view = new DataView(buffer);\\n' +
          '    for (let i = 0; i < size; i++) {\\n' +
          '      view.setInt8(i, this.pdfiumModule.pdfium.getValue(dataPtr + i, "i8"));\\n' +
          '    }\\n' +
          '    this.memoryManager.free(dataPtr);\\n' +
          '    this.pdfiumModule.PDFiumExt_CloseFileWriter(writerPtr);\\n' +
          '    return buffer;\\n' +
          '  }',
        '  pwFile(bytes) {\\n' +
          '    const m = this.pdfiumModule.pdfium;\\n' +
          '    const files = m.pwFiles ??= new Map();\\n' +
          '    m.pwRead ??= m.addFunction((id, at, to, size) => {\\n' +
          '      const file = files.get(id);\\n' +
          '      at >>>= 0;\\n' +
          '      size >>>= 0;\\n' +
          '      if (!file || at + size > file.length) return 0;\\n' +
          '      m.HEAPU8.set(file.subarray(at, at + size), to >>> 0);\\n' +
          '      return 1;\\n' +
          '    }, "iiiii");\\n' +
          '    const ptr = this.memoryManager.malloc(12);\\n' +
          '    m.setValue(ptr, bytes.length, "i32");\\n' +
          '    m.setValue(ptr + 4, m.pwRead, "i32");\\n' +
          '    m.setValue(ptr + 8, ptr, "i32");\\n' +
          '    files.set(ptr, bytes);\\n' +
          '    return ptr;\\n' +
          '  }\\n' +
          '  saveDocument(docPtr) {\\n' +
          '    const m = this.pdfiumModule.pdfium;\\n' +
          '    const step = 8388608;\\n' +
          '    const parts = [];\\n' +
          '    let part = null, used = 0, size = 0, failed = null;\\n' +
          '    const write = m.addFunction((self2, from, count) => {\\n' +
          '      try {\\n' +
          '        from >>>= 0;\\n' +
          '        count >>>= 0;\\n' +
          '        size += count;\\n' +
          '        while (count > 0) {\\n' +
          '          if (!part || used === step) {\\n' +
          '            parts.push(part = new Uint8Array(step));\\n' +
          '            used = 0;\\n' +
          '          }\\n' +
          '          const n = Math.min(count, step - used);\\n' +
          '          part.set(m.HEAPU8.subarray(from, from + n), used);\\n' +
          '          used += n;\\n' +
          '          from += n;\\n' +
          '          count -= n;\\n' +
          '        }\\n' +
          '        return 1;\\n' +
          '      } catch (err) {\\n' +
          '        failed = err;\\n' +
          '        return 0;\\n' +
          '      }\\n' +
          '    }, "iiii");\\n' +
          '    const writer = this.memoryManager.malloc(8);\\n' +
          '    try {\\n' +
          '      m.setValue(writer, 1, "i32");\\n' +
          '      m.setValue(writer + 4, write, "i32");\\n' +
          '      const ok = this.pdfiumModule.FPDF_SaveAsCopy(docPtr, writer, 0);\\n' +
          '      if (failed) throw failed;\\n' +
          '      if (!ok) throw new Error("The document could not be written");\\n' +
          '    } finally {\\n' +
          '      this.memoryManager.free(writer);\\n' +
          '      m.removeFunction(write);\\n' +
          '    }\\n' +
          '    part = null;\\n' +
          '    const out = new Uint8Array(size);\\n' +
          '    for (let i = 0; i < parts.length; i++) {\\n' +
          '      const at = i * step;\\n' +
          '      out.set(size - at < step ? parts[i].subarray(0, size - at) : parts[i], at);\\n' +
          '      parts[i] = null;\\n' +
          '    }\\n' +
          '    return out.buffer;\\n' +
          '  }',
        1,
      ],
      // (a file it answers with is handed over to the page, not copied)
      [
        'this.logger.debug(LOG_SOURCE, LOG_CATEGORY, "Sending response:", response.type);\\n    self.postMessage(response);',
        'this.logger.debug(LOG_SOURCE, LOG_CATEGORY, "Sending response:", response.type);\\n    self.postMessage(response, response.data instanceof ArrayBuffer ? [response.data] : []);',
        1,
      ],
    ],
  },
  {
    // The viewer draws each markup itself at first, then shows the picture
    // the file has for it (its appearance, drawn by PDFium) instead. It took
    // its own drawing away as soon as it had the picture's data, but the
    // picture only appears once the browser has loaded it: on a slow or busy
    // computer every markup of the page blinked off for up to half a second
    // as a PDF opened. Its own drawing now stays until the picture can take
    // its place (and for good, if the picture can't be loaded).
    name: 'markups kept until their pictures load',
    edits: [
      [
        'function Vm({appearance:e,style:t}){const[n,o]=Pe(null),i=Ee(null);',
        'function Vm({appearance:e,style:t,pwLoaded:pwL}){const[n,o]=Pe(null),i=Ee(null);ze(()=>()=>pwL(!1),[]);',
        1,
      ],
      [
        'onLoad:()=>{i.current&&(URL.revokeObjectURL(i.current),i.current=null)},style:{position:"absolute",width:"100%",height:"100%",display:"block",pointerEvents:"none",userSelect:"none",...t}',
        'decoding:"sync",onLoad:()=>{i.current&&(URL.revokeObjectURL(i.current),i.current=null),pwL(!0)},onError:()=>pwL(!1),style:{position:"absolute",width:"100%",height:"100%",display:"block",pointerEvents:"none",userSelect:"none",...t}',
        1,
      ],
      [
        'const[_,H]=Pe(a.object)',
        'const[pwPic,pwSetPic]=Pe(!1),[_,H]=Pe(a.object)',
        1,
      ],
      ['||W||c||a.dictMode)', '||!pwPic||W||c||a.dictMode)', 1],
      [
        'Ge(Vm,{appearance:C.normal,',
        'Ge(Vm,{pwLoaded:pwSetPic,appearance:C.normal,',
        1,
      ],
    ],
  },
  {
    // Markups are matched to their pictures by name (/NM, a UUID). Files
    // from other apps have other names, or none: the engine gives each a
    // UUID as it reads the page's markups. When a page's pictures were asked
    // for before that (a busy computer), its markups without a name got no
    // picture, and the others' pictures went by their old names, matching
    // nothing: until the next zoom the viewer showed its own drawing of
    // each, for some markups unlike the file's. Whichever comes first names
    // them now. (Worker source: written without single quotes or
    // backslashes, as part of that string.)
    name: 'markup pictures found by name',
    edits: [
      [
        '  readPageAnnotation(doc, docPtr, page, annotationPtr, pageCtx) {\\n',
        '  pwNameOf(annotPtr) {\\n' +
          '    let nm = this.getAnnotString(annotPtr, "NM");\\n' +
          '    if (!nm || !isUuidV4(nm)) {\\n' +
          '      nm = uuidV4();\\n' +
          '      this.setAnnotString(annotPtr, "NM", nm);\\n' +
          '    }\\n' +
          '    return nm;\\n' +
          '  }\\n' +
          '  readPageAnnotation(doc, docPtr, page, annotationPtr, pageCtx) {\\n',
        1,
      ],
      [
        'const nm = this.getAnnotString(annotPtr, "NM");\\n        if (!nm) continue;\\n        const extRotation',
        'const nm = this.pwNameOf(annotPtr);\\n        if (!nm) continue;\\n        const extRotation',
        1,
      ],
    ],
  },
  {
    // ... and in the engine's other build (without a worker), minified
    name: 'markup pictures found by name, direct engine',
    edits: [
      [
        'readPageAnnotation(e,t,n,r,u){let s=this.getAnnotString(r,"NM");s&&o(s)||(s=a(),this.setAnnotString(r,"NM",s));',
        'pwNameOf(e){let s=this.getAnnotString(e,"NM");return s&&o(s)||(s=a(),this.setAnnotString(e,"NM",s)),s}readPageAnnotation(e,t,n,r,u){let s=this.pwNameOf(r);',
        1,
      ],
      [
        'const t=this.getAnnotString(n,"NM");if(!t)continue;if(0!==this.getAnnotExtendedRotation(n))',
        'const t=this.pwNameOf(n);if(!t)continue;if(0!==this.getAnnotExtendedRotation(n))',
        1,
      ],
    ],
  },
  ...MEASURE_PATCHES,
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
