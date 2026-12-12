/**
 * The viewer patches the measuring tools need (src/acro/measure/), kept
 * apart from the others in viewer-patches.ts (which lists them last). Each
 * is self-contained; Paperwing's measuring code checks that what a patch
 * adds is there, so a build without one (PAPERWING_VIEWER_SKIP) still
 * measures, with less.
 */
import type { CodePatch } from './signer-patches';

/** The measuring code's names this build reaches (each found once, so a
 *  viewer update that renames one stops the build) */
const BRIDGE_NAMES: string[] = [
  'function xC(e){return bC(e).state}',
  'function wC(e,t){var n=bC(e);n.state=t,',
  'function CC(e){var t,n=xC(e);return null!==(t=n.presets.find(',
  'function IC(e,t){var n=xC(e);n.presets.some(',
  'function kC(e,t){var n=xC(e),o=h(h(h({},Wx()),t)',
  'function AC(e,t,n){var o=xC(e),i=o.presets.map(',
  'function SC(e,t){var n=xC(e);if(!(n.presets.length<=1))',
  'function bC(e){var t=fC.get(e);',
  'function Jx(e){return Qx(e).mode}',
  'function mC(e,t){var n=Qx(e);n.mode!==t&&',
  'function pC(e,t){var n=Qx(e);return n.listeners.add(t)',
  'function cC(e){return sC(e).state}',
  'function dC(e){var t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{kind:"page"}',
  'function uC(e){var t=arguments.length>1&&void 0!==arguments[1]&&arguments[1],n=sC(e);',
  'function hC(e,t){var n=sC(e);return n.listeners.add(t)',
  'function iA(e,t){var n,o;return null!==(n=null===(o=Gk.get(e))||void 0===o?void 0:o.pages.get(t))',
  'function nA(e){"idle"===Xk(e).state&&eA(e)}',
  'function eA(e){return tA.apply(this,arguments)}',
  'function sA(e,t){var n=Xk(e);return n.listeners.add(t)',
  'function aA(e,t){var n,o;return null!==(n=null===(o=Gk.get(e))||void 0===o?void 0:o.userUnits.get(t))',
  'function bS(e,t,n){if(!n)return null;var o=iA(e,t);',
  'function qk(e){if("scale"===e.kind&&e.preset)',
  'function Sk(e,t){',
  'function Mk(e){var t;return null!==(t=kk.get(e))',
  'function Pk(e){return Mk(e).armed}',
  'function Dk(e){Sk(e,',
  'function Rk(e,t){Sk(e,',
  'function wS(e,t,n){var o=aA(e,t),i=bS(e,t,n);',
  'function IS(e,t){var n,o=null!==(n=t.pageIndex)',
  'function kS(e,t){for(var n=Hx(t.preset)',
  'function AS(e,t){if(e.length<3)return 0;',
  'function SS(e,t,n){var o=h({preset:n.preset}',
  'function Zk(e){var t,n=arguments.length>1',
  'function Px(e,t){return 0===t.length?String(e):Dx(e,t,0).trim()}',
  'function Nx(e){var t,n=e.world.unit,o=Zx(e,n);',
  'function Ox(e){var t=e.world.unit,n=Zx(e,t),o=n*n',
  'function _x(e){var t=jx(e.page.value)',
  'function Vx(e){var t=arguments.length>1',
  'var Ix=["in","mm","cm","pt","ft","m","yd","km","mi"],kx=Ix.filter(function(e){return"pt"!==e}),Ax={in:1,',
  'var ZP=null,UP=new Set;',
  'var NP=null,OP=new Set;',
  'function ND(){return ED}function OD(e){return TD.add(e)',
  'function GM(e){return WM.add(e)',
  'function $M(e){return HM(e)}',
  'function HM(e){var t=OM.get(e);',
  'function NM(e,t){',
  'function FM(e){var t=_M.get(e);',
  'function UM(e,t){var n=_M.get(e);',
  'function fS(e,t){var n;return null!==(n=pS.get(gS(e,t)))',
  'function oA(e){var t,n=null===(t=Gk.get(e))',
  'var bM=null,wM={kind:"path"',
  'function dA(e,t,n,o,i,r){return uA.apply(this,arguments)}',
  'function hA(e,t,n){return mA.apply(this,arguments)}',
  'function pA(e,t,n,o){return gA.apply(this,arguments)}',
  'function $x(e,t){if(e.world.unit!==t.world.unit)return!1;',
];

/** What src/acro/measure/bridge.ts reads (MeasureBridge there) */
const BRIDGE =
  ';globalThis.__pwMeasure={' +
  'scale:{get:xC,set:wC,active:CC,setActive:IC,add:kC,update:AC,remove:SC,' +
  'sub:function(d,f){var s=bC(d);s.listeners.add(f);return function(){s.listeners.delete(f)}}},' +
  'mode:{get:Jx,set:mC,sub:pC},' +
  'calibration:{get:cC,start:dC,reset:uC,sub:hC},' +
  'areas:{get:iA,ensure:nA,reload:eA,sub:sA,ready:oA,userUnit:aA,at:bS,label:qk,' +
  'arm:function(d){Sk(d,Object.assign({},Mk(d),{armed:!0}))},armed:Pk,disarm:Dk,dialog:Rk},' +
  'scaleAt:wS,annotationScale:IS,length:kS,areaOf:AS,snapshot:SS,parsePreset:Zk,' +
  'format:{value:Px,distance:Nx,area:Ox,ratio:_x,dict:Vx,units:Ix,toIn:Ax},' +
  'preview:{get:function(){return ZP},sub:function(f){UP.add(f);return function(){UP.delete(f)}}},' +
  'selected:{get:function(){return NP},sub:function(f){OP.add(f);return function(){OP.delete(f)}}},' +
  'pointer:{get:ND,sub:OD},loupe:{sub:GM},' +
  'snap:{get:$M,set:function(d,p){var o=Object.assign({},HM(d),p);OM.set(d,o),NM(d,o),FM(d)},sub:UM,' +
  'lines:function(){return bM&&{documentId:bM.documentId,pageIndex:bM.pageIndex,count:bM.segs.count,enabled:bM.settings.enabled}}},' +
  'vp:{set:dA,remove:hA,move:pA,same:$x},' +
  'pageMeta:fS};';

/** The hook src/acro/measure/constrain.ts sets */
const HOOK = 'globalThis.__pwMeasureConstrain';

/** A drawing tool's state kept by a key, past the tool being made anew */
const KEEP_JS =
  'pwKeep=(k,d)=>{const m=globalThis.__pwDrafts??=new Map;m.has(k)||m.set(k,d);return[()=>m.get(k),v=>{m.set(k,v)}]}';

export const MEASURE_PATCHES: CodePatch[] = [
  {
    // Paperwing's own measuring panel, info card and export work with the
    // viewer's measuring state (its scales, scale areas, the measurement
    // being drawn or selected, snapping), which the viewer keeps to
    // itself: it's handed to globalThis.__pwMeasure as the bundle loads.
    name: 'measuring state for Paperwing',
    edits: [
      [
        'function DC(e){fC.delete(e),Xx.delete(e),aC.delete(e)}',
        'function DC(e){fC.delete(e),Xx.delete(e),aC.delete(e)}' + BRIDGE,
        1,
      ],
      ...BRIDGE_NAMES.map((name): [string, string, number] => [name, name, 1]),
    ],
  },
  {
    // A map's area (a geographic /Measure /GEO in the page's /VP) was
    // "not used for measuring": measurements there used the page's scale.
    // Paperwing reads the map's coordinates from the file (the viewer's
    // engine doesn't pass them on) and gives the area a scale worked out
    // from them (src/acro/measure/geo.ts), so measurements on a map read
    // in kilometres or miles; null leaves the area as it was.
    name: 'measuring on maps',
    edits: [
      [
        'function Jk(e){var t,n=new Map',
        'function Jk(e,pwDoc){var t,n=new Map',
        1,
      ],
      ['s=Jk(a)', 's=Jk(a,t)', 1],
      [
        'b=g.PtData?null:Zk(JSON.stringify(g.Measure),d)',
        'b=g.PtData?null:Zk(JSON.stringify(g.Measure),d)||(globalThis.__pwGeoPreset&&globalThis.__pwGeoPreset(pwDoc,c,g)||null)',
        1,
      ],
    ],
  },
  {
    // Snapping read the page's lines only when the first measurement's
    // first point was pressed (too late for that point), and a change to
    // the snap settings (Snap off, say) reached the tool only once it was
    // started again. The lines are now read as soon as the pointer moves
    // over a page with a measuring tool (once at a time), and the settings
    // apply at once.
    name: 'snapping from the first point',
    edits: [
      [
        't=function(e){!function(e,t){var n=v.current,o=u-t,a=8/Math.max(n,.001),s=zM(i,r,e,o,a);',
        't=function(e){d>0&&u>0&&!EM(i,r)&&globalThis.__pwSnapLoad!==i+":"+r&&(globalThis.__pwSnapLoad=i+":"+r,PM({documentId:i,pageIndex:r,pageMinX:0,pageMinY:0,pageMaxX:d,pageMaxY:u,settings:$M(i)}).finally(function(){globalThis.__pwSnapLoad===i+":"+r&&(globalThis.__pwSnapLoad=null)}));!function(e,t){var n=v.current,o=u-t,a=8/Math.max(n,.001),s=zM(i,r,e,o,a);',
        1,
      ],
      [
        'g.current&&(e=$M(i),bM&&(bM.settings=e))',
        '(e=$M(i),bM&&bM.documentId===i&&(bM.settings=e))',
        1,
      ],
    ],
  },
  {
    // Stopping measuring turned snapping and the magnifier off for the
    // document (and kept them off, in its stored settings), so the next
    // measurement didn't snap although Snap was on in Paperwing's panels.
    // They now stay as they were set.
    name: 'snapping kept between measurements',
    edits: [['e&&!n&&(VM(t,!1),ZM(t,!1)),e=n', 'e=n', 1]],
  },
  {
    // On a page whose box doesn't start at 0 0 (a drawing with a MediaBox
    // like [1000 2000 1612 2792]), snapping asked the engine for the lines
    // in a box at 0 0, so found none, and the page's scale areas (/VP,
    // their /BBox in the file's coordinates) were looked for where they
    // aren't, so the page's own scales went unused. The viewer's measuring
    // works from the box's corner, as the engine now gives it the page
    // ("page box origin"); the engine now does the same for the lines it
    // finds and for scale areas, both ways. (Worker source: written
    // without single quotes or backslashes, as part of that string.)
    name: 'measuring on pages with a moved box',
    edits: [
      [
        '    const pageCtx = ctx.acquirePage(page.index);\\n    const max = Math.max(0, Math.floor(maxCount));',
        '    const pwO = this.pwPageOrigin ? this.pwPageOrigin(doc, page) : { x: 0, y: 0 };\\n' +
          '    const pageCtx = ctx.acquirePage(page.index);\\n    const max = Math.max(0, Math.floor(maxCount));',
        1,
      ],
      [
        '        query.minX,\\n        query.minY,\\n        query.maxX,\\n        query.maxY,\\n',
        '        query.minX + pwO.x,\\n        query.minY + pwO.y,\\n        query.maxX + pwO.x,\\n        query.maxY + pwO.y,\\n',
        1,
      ],
      [
        'coords[i * 4] = view.getFloat32(base, true);\\n        coords[i * 4 + 1] = view.getFloat32(base + 4, true);\\n        coords[i * 4 + 2] = view.getFloat32(base + 8, true);\\n        coords[i * 4 + 3] = view.getFloat32(base + 12, true);',
        'coords[i * 4] = view.getFloat32(base, true) - pwO.x;\\n        coords[i * 4 + 1] = view.getFloat32(base + 4, true) - pwO.y;\\n        coords[i * 4 + 2] = view.getFloat32(base + 8, true) - pwO.x;\\n        coords[i * 4 + 3] = view.getFloat32(base + 12, true) - pwO.y;',
        1,
      ],
      [
        '  getScaleAreas(doc) {\\n',
        '  pwBoxAreas(doc, json) {\\n' +
          '    if (!json || !this.pwPageOrigin) return json;\\n' +
          '    try {\\n' +
          '      const list = JSON.parse(json);\\n' +
          '      if (!Array.isArray(list)) return json;\\n' +
          '      for (const pg of list) {\\n' +
          '        if (!pg || typeof pg.p !== "number" || !Array.isArray(pg.vp)) continue;\\n' +
          '        const o = this.pwPageOrigin(doc, { index: pg.p });\\n' +
          '        if (!o.x && !o.y) continue;\\n' +
          '        for (const vp of pg.vp)\\n' +
          '          if (vp && Array.isArray(vp.BBox) && vp.BBox.length === 4)\\n' +
          '            vp.BBox = [vp.BBox[0] - o.x, vp.BBox[1] - o.y, vp.BBox[2] - o.x, vp.BBox[3] - o.y];\\n' +
          '      }\\n' +
          '      return JSON.stringify(list);\\n' +
          '    } catch (e) {\\n' +
          '      return json;\\n' +
          '    }\\n' +
          '  }\\n' +
          '  getScaleAreas(doc) {\\n',
        1,
      ],
      [
        'this.readUtf8Out(\\n        (buf, len) => this.pdfiumModule.EPDFDoc_GetViewportsJson(ctx.docPtr, buf, len)\\n      )',
        'this.pwBoxAreas(doc, this.readUtf8Out(\\n        (buf, len) => this.pdfiumModule.EPDFDoc_GetViewportsJson(ctx.docPtr, buf, len)\\n      ))',
        1,
      ],
      [
        '    const write = (namePtr) => this.withMeasureArgs(',
        '    const pwO = this.pwPageOrigin ? this.pwPageOrigin(doc, { index: pageIndex }) : { x: 0, y: 0 };\\n' +
          '    const write = (namePtr) => this.withMeasureArgs(',
        1,
      ],
      [
        '        box.left,\\n        box.bottom,\\n        box.right,\\n        box.top,\\n',
        '        box.left + pwO.x,\\n        box.bottom + pwO.y,\\n        box.right + pwO.x,\\n        box.top + pwO.y,\\n',
        1,
      ],
    ],
  },
  {
    // (the same, in the engine that runs without a worker)
    name: 'measuring on pages with a moved box, direct engine',
    edits: [
      [
        'const u=i.acquirePage(r.index),s=Math.max(0,Math.floor(a)),m=s>0?this.memoryManager.malloc(28*s):0;',
        'const pwO=this.pwPageOrigin?this.pwPageOrigin(e,r):{x:0,y:0},u=i.acquirePage(r.index),s=Math.max(0,Math.floor(a)),m=s>0?this.memoryManager.malloc(28*s):0;',
        1,
      ],
      [
        'EPDFPage_GetPathSegments(u.pagePtr,o.minX,o.minY,o.maxX,o.maxY,m,s)',
        'EPDFPage_GetPathSegments(u.pagePtr,o.minX+pwO.x,o.minY+pwO.y,o.maxX+pwO.x,o.maxY+pwO.y,m,s)',
        1,
      ],
      [
        'r[4*e]=i.getFloat32(t,!0),r[4*e+1]=i.getFloat32(t+4,!0),r[4*e+2]=i.getFloat32(t+8,!0),r[4*e+3]=i.getFloat32(t+12,!0)',
        'r[4*e]=i.getFloat32(t,!0)-pwO.x,r[4*e+1]=i.getFloat32(t+4,!0)-pwO.y,r[4*e+2]=i.getFloat32(t+8,!0)-pwO.x,r[4*e+3]=i.getFloat32(t+12,!0)-pwO.y',
        1,
      ],
      [
        'getScaleAreas(e){const r=this.cache.getContext(e.id);return r?t.resolve(this.readUtf8Out((e,t)=>this.pdfiumModule.EPDFDoc_GetViewportsJson(r.docPtr,e,t))):',
        'pwBoxAreas(e,n){if(!n||!this.pwPageOrigin)return n;try{const t=JSON.parse(n);if(!Array.isArray(t))return n;for(const r of t){if(!r||"number"!=typeof r.p||!Array.isArray(r.vp))continue;const o=this.pwPageOrigin(e,{index:r.p});if(o.x||o.y)for(const e of r.vp)e&&Array.isArray(e.BBox)&&4===e.BBox.length&&(e.BBox=[e.BBox[0]-o.x,e.BBox[1]-o.y,e.BBox[2]-o.x,e.BBox[3]-o.y])}return JSON.stringify(t)}catch(e){return n}}' +
          'getScaleAreas(e){const r=this.cache.getContext(e.id);return r?t.resolve(this.pwBoxAreas(e,this.readUtf8Out((e,t)=>this.pdfiumModule.EPDFDoc_GetViewportsJson(r.docPtr,e,t)))):',
        1,
      ],
      [
        'const m=e=>this.withMeasureArgs("keep"===u?null:u,t=>this.pdfiumModule.EPDFDoc_SetPageViewport(s.docPtr,r,o,a.left,a.bottom,a.right,a.top,',
        'const pwO=this.pwPageOrigin?this.pwPageOrigin(e,{index:r}):{x:0,y:0},m=e=>this.withMeasureArgs("keep"===u?null:u,t=>this.pdfiumModule.EPDFDoc_SetPageViewport(s.docPtr,r,o,a.left+pwO.x,a.bottom+pwO.y,a.right+pwO.x,a.top+pwO.y,',
        1,
      ],
    ],
  },
  {
    // Holding Shift while drawing a measurement keeps its line at 0°, 45°
    // or 90° (each side of a perimeter or area from the last corner): the
    // point is moved after snapping, before the viewer uses it
    // (src/acro/measure/constrain.ts).
    name: 'measuring with Shift',
    edits: [
      [
        'settings:$M(i)}),t(n),"line"===a&&zS())},onPointerMove',
        `settings:$M(i)}),t(n),${HOOK}&&${HOOK}("down",n,o,a),"line"===a&&zS())},onPointerMove`,
        1,
      ],
      [
        'onPointerMove:function(n,o,a){e(a)&&(t(n),LD({documentId:i,pageIndex:r,x:n.x,y:n.y}))}',
        `onPointerMove:function(n,o,a){e(a)&&(t(n),${HOOK}&&${HOOK}("move",n,o,a),LD({documentId:i,pageIndex:r,x:n.x,y:n.y}))}`,
        1,
      ],
      [
        'onPointerUp:function(n,o,i){e(i)&&(g.current=!1,t(n),"line"===i&&zS())}',
        `onPointerUp:function(n,o,i){e(i)&&(g.current=!1,t(n),${HOOK}&&${HOOK}("up",n,o,i),"line"===i&&zS())}`,
        1,
      ],
      [
        'onClick:function(n,o,i){e(i)&&("polyline"!==i&&"polygon"!==i||(t(n),zS()))}',
        `onClick:function(n,o,i){e(i)&&("polyline"!==i&&"polygon"!==i||(t(n),${HOOK}&&${HOOK}("click",n,o,i),zS()))}`,
        1,
      ],
    ],
  },
  {
    // A change that amends the step before it (a measurement's value and
    // scale, written just after it's drawn or moved) was announced like a
    // new step, so Paperwing's Undo list got two entries for one viewer
    // step and Undo took back one too many. The announcement now says so
    // (`amended`), and Paperwing doesn't add a step for it.
    name: 'amended history steps',
    edits: [
      [
        'const s=xg([r.command,e]);r.command=s,a.commands[a.currentIndex]=s,this.emitHistoryChange(n,t)}',
        'const s=xg([r.command,e]);r.command=s,a.commands[a.currentIndex]=s,this.__pwAmend=!0;try{this.emitHistoryChange(n,t)}finally{this.__pwAmend=!1}}',
        1,
      ],
      [
        'this.historyChange$.emit({documentId:e,topic:t,state:n})',
        'this.historyChange$.emit({documentId:e,topic:t,state:n,amended:!!this.__pwAmend})',
        1,
      ],
    ],
  },
  {
    // How near the pointer snaps (8 screen pixels) and the snap mark's
    // colour (the accent) were fixed. Both are Paperwing preferences now
    // (src/acro/measure/prefs.ts); unset, the viewer's own.
    name: 'snap sensitivity and colour',
    edits: [
      [
        'a=zM(e,t,i,r,8/Math.max(o.pageCssScale,.001))',
        'a=zM(e,t,i,r,(globalThis.__pwSnapPx||8)/Math.max(o.pageCssScale,.001))',
        1,
      ],
      [
        'var r=8/Math.max(n.pageCssScale,.001),a=n.page',
        'var r=(globalThis.__pwSnapPx||8)/Math.max(n.pageCssScale,.001),a=n.page',
        1,
      ],
      [
        'a=8/Math.max(n,.001),s=zM(i,r,e,o,a)',
        'a=(globalThis.__pwSnapPx||8)/Math.max(n,.001),s=zM(i,r,e,o,a)',
        1,
      ],
      [
        'var HD=YA;function FD(e){var t=e.kind,n=HD,o=HD;',
        'var HD=YA;function FD(e){var t=e.kind,n=globalThis.__pwSnapColor||HD,o=n;',
        1,
      ],
    ],
  },
  {
    // A distance's leader lines ran from the measured points to the
    // measuring line, with no extension past it and no gap at the points
    // (/LLE, /LLO), its caption was always in a gap on the line, never
    // above it or moved off (/CO), and every new distance had no leader.
    // A measurement's caption was its value alone. Now a new distance
    // takes Paperwing's leader settings (src/acro/measure/prefs.ts), the
    // leader lines are drawn with their extension and gap, and the
    // caption (with the measurement's label before the value) goes where
    // src/acro/measure/caption.ts says.
    name: 'measurement leaders and captions',
    edits: [
      [
        'b=h(h({},g.style),{},{intent:ES[a],measure:m,contents:y,leaderLength:0,embeddedPreset:u})',
        'b=h(h(h({},g.style),{},{intent:ES[a],measure:m,contents:y,leaderLength:0,embeddedPreset:u}),"distance"===a&&globalThis.__pwLeaderDefaults?globalThis.__pwLeaderDefaults():{})',
        1,
      ],
      [
        'H={x:R.x+N*I,y:R.y+O*I},F=uS(_,H),',
        'H={x:R.x+N*I,y:R.y+O*I},F=uS(_,H),pwS=I<0?-1:1,pwE=Math.max(0,+t.leaderExtension||0),pwO=Math.max(0,+t.leaderOffset||0),',
        1,
      ],
      [
        'j("line",{x1:z.x,y1:z.y,x2:_.x,y2:_.y,stroke:h',
        'j("line",{x1:z.x+N*pwS*pwO,y1:z.y+O*pwS*pwO,x2:_.x+N*pwS*pwE,y2:_.y+O*pwS*pwE,stroke:h',
        1,
      ],
      [
        'j("line",{x1:R.x,y1:R.y,x2:H.x,y2:H.y,stroke:h',
        'j("line",{x1:R.x+N*pwS*pwO,y1:R.y+O*pwS*pwO,x2:H.x+N*pwS*pwE,y2:H.y+O*pwS*pwE,stroke:h',
        1,
      ],
      [
        'G>90?G-=180:G<-90&&(G+=180);var K,Y=(K=$)?',
        'G>90?G-=180:G<-90&&(G+=180);var pwC=globalThis.__pwCaption?globalThis.__pwCaption(t,$,F,G):null;pwC&&($=pwC.text);var K,Y=(K=$)?',
        1,
      ],
      ['X=$.length>0&&B>2*Y+4,', 'X=$.length>0&&B>2*Y+4&&!(pwC&&pwC.off),', 1],
      [
        'j(tD,{anchor:F,text:$,rotateDeg:G,pageRotation:l})',
        'j(tD,{anchor:pwC&&pwC.anchor||F,text:$,rotateDeg:G,pageRotation:l})',
        1,
      ],
      [
        'j(tD,{anchor:b,text:XP(v,c),pageRotation:s})',
        'j(tD,{anchor:b,text:globalThis.__pwLabel?globalThis.__pwLabel(t,XP(v,c)):XP(v,c),pageRotation:s})',
        1,
      ],
      [
        'j(tD,{anchor:I,text:QP(x,c),pageRotation:s})',
        'j(tD,{anchor:I,text:globalThis.__pwLabel?globalThis.__pwLabel(t,QP(x,c)):QP(x,c),pageRotation:s})',
        1,
      ],
    ],
  },
  {
    // The engine wrote a measurement's leader length (/LL) and caption
    // offset (/CO) only: leader extension and offset (/LLE, /LLO) are
    // written and read back too, a caption above the line (/CP /Top,
    // another app's) is read, and a measurement's label goes in its
    // /Subj, where other PDF apps list it. (Worker source: written
    // without single quotes or backslashes, as part of that string.)
    name: 'measurement leaders in the file',
    edits: [
      [
        '    const co = annotation.captionOffset;\\n',
        '    for (const [pwK, pwV] of [["LLE", annotation.leaderExtension], ["LLO", annotation.leaderOffset]])\\n' +
          '      if (typeof pwV === "number" && Number.isFinite(pwV)) this.pdfiumModule.EPDFAnnot_SetNumberValue(annotationPtr, pwK, pwV);\\n' +
          '    if (annotation.custom && typeof annotation.custom.label === "string") this.setAnnotString(annotationPtr, "Subj", annotation.custom.label);\\n' +
          '    const co = annotation.captionOffset;\\n',
        1,
      ],
      [
        '      ...captionOffset && { captionOffset }\\n    };\\n',
        '      ...captionOffset && { captionOffset },\\n      ...this.pwLeaderParts(annotationPtr)\\n    };\\n',
        1,
      ],
      [
        '  readLeaderLength(annotationPtr) {\\n',
        '  pwLeaderParts(annotationPtr) {\\n' +
          '    const out = {};\\n' +
          '    for (const [key, name] of [["LLE", "leaderExtension"], ["LLO", "leaderOffset"]]) {\\n' +
          '      const ptr = this.memoryManager.malloc(4);\\n' +
          '      try {\\n' +
          '        if (this.pdfiumModule.FPDFAnnot_GetNumberValue(annotationPtr, key, ptr)) {\\n' +
          '          const v = this.pdfiumModule.pdfium.getValue(ptr, "float");\\n' +
          '          if (Number.isFinite(v)) out[name] = v;\\n' +
          '        }\\n' +
          '      } finally {\\n' +
          '        this.memoryManager.free(ptr);\\n' +
          '      }\\n' +
          '    }\\n' +
          '    const pwCP = this.getAnnotString(annotationPtr, "CP");\\n' +
          '    if (pwCP && /^top$/i.test(pwCP)) out.captionTop = true;\\n' +
          '    return out;\\n' +
          '  }\\n' +
          '  readLeaderLength(annotationPtr) {\\n',
        1,
      ],
    ],
  },
  {
    // (the same, in the engine that runs without a worker)
    name: 'measurement leaders in the file, direct engine',
    edits: [
      [
        'const n=t.captionOffset;return!(n&&',
        'for(const[pwK,pwV]of[["LLE",t.leaderExtension],["LLO",t.leaderOffset]])"number"==typeof pwV&&Number.isFinite(pwV)&&this.pdfiumModule.EPDFAnnot_SetNumberValue(e,pwK,pwV);t.custom&&"string"==typeof t.custom.label&&this.setAnnotString(e,"Subj",t.custom.label);const n=t.captionOffset;return!(n&&',
        1,
      ],
      [
        '...o&&{captionOffset:o}}}readLeaderLength(e){',
        '...o&&{captionOffset:o},...this.pwLeaderParts(e)}}pwLeaderParts(e){const t={};for(const[n,r]of[["LLE","leaderExtension"],["LLO","leaderOffset"]]){const o=this.memoryManager.malloc(4);try{if(this.pdfiumModule.FPDFAnnot_GetNumberValue(e,n,o)){const v=this.pdfiumModule.pdfium.getValue(o,"float");Number.isFinite(v)&&(t[r]=v)}}finally{this.memoryManager.free(o)}}const pwCP=this.getAnnotString(e,"CP");pwCP&&/^top$/i.test(pwCP)&&(t.captionTop=!0);return t}readLeaderLength(e){',
        1,
      ],
    ],
  },
  {
    // Measuring always left a markup. With "Keep measurements on the
    // page" off (src/acro/measure/transient.ts), a measuring tool's
    // finished measurement is handed to Paperwing to read out instead of
    // being added: nothing changes in the document, no Undo step.
    name: 'measuring without a markup',
    edits: [
      [
        'onCommit:(n,o)=>{var r,a,s;const l=',
        'onCommit:(n,o)=>{var r,a,s;if(globalThis.__pwMeasureCommit&&globalThis.__pwMeasureCommit(e,t,n))return;const l=',
        1,
      ],
    ],
  },
  {
    // Calibrate's box said "Select the first point of a segment with a
    // known distance.", then "205.3 pt detected. Enter the real-world
    // distance:" with Accept, at least 450 px wide (wider than a small
    // window). It now has a title and short labels, in Paperwing's words:
    // Calibrate, "Click one end", "Line: 205.3 pt", Real length, Set scale
    // and Cancel, and Escape in it cancels. Its look (Paperwing's popover,
    // fields and pills) is CSS (src/acro/viewer-popups-skin.ts), which
    // finds it by its pw-cal classes. The line it draws on the page gets a
    // class too, so it can be drawn apart from measurements there.
    name: 'calibrate in Paperwing words',
    edits: [
      [
        'j("div",{class:"text-fg-primary flex max-w-[710px] min-w-[450px] items-center gap-4 px-3 py-2 text-sm"}',
        'j("div",{class:"pw-cal-pop text-fg-primary flex items-center gap-3 text-sm"}',
        1,
      ],
      [
        'j("div",{class:"flex-1"},"Select the first point of a segment with a known distance.")',
        'j("div",{class:"pw-cal-head flex-1"},j("strong",{class:"pw-cal-title"},"Calibrate"),j("span",{class:"pw-cal-line"},"Click one end"))',
        1,
      ],
      [
        'j("div",{class:"flex-1"},j("div",null,"Select the second point of the segment."),j("div",{class:"text-fg-secondary mt-0.5 text-xs"},"Press ",j(tk,{keys:["Escape"]})," to cancel."))',
        'j("div",{class:"pw-cal-head flex-1"},j("strong",{class:"pw-cal-title"},"Calibrate"),j("span",{class:"pw-cal-line"},"Click the other end"))',
        1,
      ],
      [
        '"aria-label":"Cancel calibration"},j(RC',
        '"aria-label":"Cancel calibration",tooltip:"Cancel (Esc)"},j(RC',
        1,
      ],
      [
        'return j("div",{class:"flex flex-1 flex-col gap-3"},j("div",null,C?j(WI,{tone:"danger"},"The two points coincide. Cancel and draw the line across a known distance."):j(Z,null,j("strong",null,k," pt")," detected",A,". Enter the real-world distance",S,":")),j("div",{class:"flex items-center gap-3"},j("div",{class:"flex items-center gap-1.5"},j(jI,{ref:x,size:"sm",min:0,step:.01,value:g,inputWidth:104,"aria-label":"Real-world distance",',
        'return j("div",{class:"pw-cal flex flex-1 flex-col",onKeyDown:function(e){"Escape"===e.key&&(e.preventDefault(),e.stopPropagation(),a())}},j("div",{class:"pw-cal-head"},j("strong",{class:"pw-cal-title"},"Calibrate"),C?j(WI,{tone:"danger"},"Line too short"):j("span",{class:"pw-cal-line"},("x"===u?"Horizontal: ":"y"===u?"Vertical: ":"Line: ")+k+" pt")),j("div",{class:"pw-cal-field"},j("span",{class:"pw-cal-label","aria-hidden":"true"},"Real length"),j("div",{class:"pw-cal-inputs flex items-center gap-1.5"},j(jI,{ref:x,size:"sm",min:0,step:.01,value:g,"aria-label":"Real length",',
        1,
      ],
      [
        'size:"sm","aria-label":"Real-world unit"})),j("div",{class:"ml-auto flex gap-2"},j(OI,{variant:"secondary",onClick:a,class:"min-w-[84px]"},"Cancel"),j(OI,{variant:"brand",onClick:I,disabled:C,class:"min-w-[84px]"},"Accept"))))}',
        'size:"sm","aria-label":"Real unit"}))),j("div",{class:"pw-cal-actions flex justify-end gap-2"},j(OI,{variant:"secondary",onClick:a},"Cancel"),j(OI,{variant:"brand",onClick:I,disabled:C},"Set scale")))}',
        1,
      ],
      [
        'zIndex:100,overflow:"visible"},viewBox',
        'zIndex:100,overflow:"visible"},class:"pw-calibration-line",viewBox',
        2,
      ],
    ],
  },
  {
    // Calibrating always meant clicking the two ends of a length, even
    // with a distance measurement already drawn along it (its line then
    // drawn over again). With one selected as Calibrate starts, its box
    // offers "Use selected line" (Viewer.command notes the line, and says
    // whether there is one for the document), which goes straight to the
    // length with that line; clicking two ends works as before.
    name: 'calibrate with a line',
    edits: [
      [
        'j(EP,{onClose:o})),"placing-second"===n.phase',
        'globalThis.__pwCalibrateLine&&globalThis.__pwCalibrateLine(t)?j(OI,{variant:"secondary",size:"sm",onClick:function(){globalThis.__pwCalibrateUseLine(t)}},"Use selected line"):null,j(EP,{onClose:o})),"placing-second"===n.phase',
        1,
      ],
      [
        'function lC(e){e.listeners.forEach(function(e){return e()})}',
        'function lC(e){e.listeners.forEach(function(e){return e()})}' +
          'globalThis.__pwCalibrateWith=function(d,p,a,b){var n=sC(d);"idle"!==n.state.phase&&"draft"===n.state.target.kind&&n.state.target.onCancel(),' +
          'n.state={phase:"confirming",target:{kind:"page"},pageIndex:p,first:a,second:b,cursor:b},lC(n)};',
        1,
      ],
    ],
  },
  {
    // The measuring dialogs (Set scale, New and Edit scale area, Copy
    // scale area to pages) explained themselves in sentences; Paperwing's
    // pop-ups keep to short labels. (Their titles and buttons are put in
    // sentence case where the viewer's other words are, in viewer.ts.)
    name: 'measuring dialogs in Paperwing words',
    edits: [
      ['"Display secondary unit on captions"', '"Show a second unit"', 1],
      [
        '"Separate vertical scale, for drawings stretched in height"',
        '"Separate vertical scale"',
        1,
      ],
      [
        '"None. A scale area gives part of the page, such as a detail, its own scale."',
        '"None"',
        1,
      ],
      [
        '"This area has no scale of its own: measurements inside it use the page scale. Set a scale below to give it one."',
        '"Uses the page scale"',
        1,
      ],
      [
        'j(BI,{label:"Vertical scale",hint:"Measurements count lengths up the page at this scale."',
        'j(BI,{label:"Vertical scale"',
        1,
      ],
      ['"Enter distances greater than zero."', '"Enter lengths above 0"', 1],
      [
        'hint:"The area goes in the same place on each page, on top of their own."',
        'hint:"Same place on each page"',
        1,
      ],
      ['"Pick pages other than this one."', '"Pick other pages"', 1],
    ],
  },
  {
    // A perimeter or area left unfinished (Escape, another tool, Cancel
    // measurement) kept its points in the tool: the next one of that kind
    // started from them. The tool now forgets them when it's put down, as
    // it does when the pointer is cancelled.
    name: 'unfinished perimeters and areas forgotten',
    edits: [
      [
        'onPointerCancel:()=>{a([]),l(null),n(null)}}}},Wu=',
        'onPointerCancel:()=>{a([]),l(null),n(null)},onHandlerActiveEnd:()=>{a([]),l(null),n(null)}}}},Wu=',
        1,
      ],
      [
        'onPointerCancel:e=>{s([]),c(null),n(null)}}}},qu=',
        'onPointerCancel:e=>{s([]),c(null),n(null)},onHandlerActiveEnd:()=>{s([]),c(null),n(null)}}}},qu=',
        1,
      ],
    ],
  },
  {
    // Zooming while a perimeter or area was being drawn (Ctrl+wheel, the
    // zoom buttons) dropped the corners placed so far: the tool is made
    // anew for each zoom, empty. Its corners are now kept by the page and
    // tool (globalThis.__pwDrafts) and the new one carries on with them.
    name: 'perimeters and areas kept through a zoom',
    edits: [
      [
        'const c={pageIndex:t,pageSize:a.size,pageRotation:l,scale:n,',
        'const c={pwDocId:e,pageIndex:t,pageSize:a.size,pageRotation:l,scale:n,',
        1,
      ],
      [
        'create(e){const{onCommit:t,onPreview:n,getTool:o,pageSize:i}=e,[r,a]=Id([]),[s,l]=Id(null),',
        'create(e){const{onCommit:t,onPreview:n,getTool:o,pageSize:i}=e,KEEP,pwK=e.pwDocId+":"+e.pageIndex+":"+(o()?.id??"polyline"),[r,a]=pwKeep(pwK+":v",[]),[s,l]=pwKeep(pwK+":c",null),'.replace(
          'KEEP',
          KEEP_JS
        ),
        1,
      ],
      [
        'create(e){const{onCommit:t,onPreview:n,getTool:o,scale:i,pageSize:r}=e,[a,s]=Id([]),[l,c]=Id(null),',
        'create(e){const{onCommit:t,onPreview:n,getTool:o,scale:i,pageSize:r}=e,KEEP,pwK=e.pwDocId+":"+e.pageIndex+":"+(o()?.id??"polygon"),[a,s]=pwKeep(pwK+":v",[]),[l,c]=pwKeep(pwK+":c",null),'.replace(
          'KEEP',
          KEEP_JS
        ),
        1,
      ],
    ],
  },
  {
    // Feet and inches with no whole inches read "3 ft 1/64 in": the
    // inches' fraction came without its 0. It now reads "3 ft 0 1/64 in",
    // as drawings write it (3'-0 1/64").
    name: 'feet and inches keep their 0 inches',
    edits: [
      [
        'var c=Rx(r,o),d=Dx(a,t,n+1);return d?"".concat(c," ").concat(d):c',
        'var c=Rx(r,o),d=Dx(a,t,n+1);d&&/^\\d+\\/\\d+/.test(d)&&(d="0 "+d);return d?"".concat(c," ").concat(d):c',
        1,
      ],
    ],
  },
  {
    // A calibrated scale was kept as "283.464569 pt = 4 in": the length
    // clicked, in points. It's now per the page unit in use (an inch when
    // that was points), to 6 figures: "1 in = 1.016 in".
    name: 'calibrated scales per page unit',
    edits: [
      [
        'function rC(e,t){var n={page:{value:t.paperPoints,unit:"pt"},world:{value:t.world.value,unit:t.world.unit}};',
        'function rC(e,t){var pwU=e&&e.page&&"pt"!==e.page.unit?e.page.unit:"in",pwL=t.paperPoints/72/Ax[pwU],n=pwL>0?{page:{value:1,unit:pwU},world:{value:Number((t.world.value/pwL).toPrecision(6)),unit:t.world.unit}}:{page:{value:t.paperPoints,unit:"pt"},world:{value:t.world.value,unit:t.world.unit}};',
        1,
      ],
    ],
  },
  {
    // A value smaller than the precision read 0 ("0 mm" for a short line
    // at a tiny scale). A value that isn't 0 now gets more decimal places
    // until it shows.
    name: 'small values never read 0',
    edits: [
      [
        'function Px(e,t){return 0===t.length?String(e):Dx(e,t,0).trim()}',
        'function Px(e,t){if(0===t.length)return String(e);var pwS=Dx(e,t,0).trim();if(e&&Number.isFinite(e))for(var pwI=0,pwT=t;pwI<12&&!/[1-9]/.test(pwS);pwI++)pwT=pwT.map(function(f,k){return k===pwT.length-1?Object.assign({},f,"D"===f.F?{D:Math.max(10,10*f.D)}:{F:"D",D:10}):f}),pwS=Dx(e,pwT,0).trim();return pwS}',
        1,
      ],
    ],
  },
  {
    // An area whose sides cross (a bow tie) read 0, or less than it
    // encloses: the shoelace formula takes one loop from the other. It's
    // now split where the sides cross and the loops' areas added
    // (src/acro/measure/polygon-area.ts).
    name: 'areas whose sides cross',
    edits: [
      [
        'function AS(e,t){if(e.length<3)return 0;',
        'function AS(e,t){if(e.length<3)return 0;if(globalThis.__pwEnclosedArea){var pwU=t.userUnit;return globalThis.__pwEnclosedArea(e)*pwU*pwU*Hx(t.preset)}',
        1,
      ],
    ],
  },
  {
    // Another app's dimension line with no scale of its own (no /Measure)
    // got its text rewritten at the page's scale when its ends were
    // dragged. It keeps the text it shows: it isn't measured.
    name: 'lines without a scale keep their text',
    edits: [
      [
        'var w=function(e,t,n){var o=XM(',
        'var w=function(e,t,n){if(!e.embeddedPreset&&!e.measureJson&&!e.measure)return null!=e.contents?e.contents:"";var o=XM(',
        1,
      ],
      [
        'if(t.length<2)return"";var n=XM(',
        'if(t.length<2)return"";if(!e.embeddedPreset&&!e.measureJson&&!e.measure)return null!=e.contents?e.contents:"";var n=XM(',
        1,
      ],
      [
        'if(t.length<3)return"";var n=XM(',
        'if(t.length<3)return"";if(!e.embeddedPreset&&!e.measureJson&&!e.measure)return null!=e.contents?e.contents:"";var n=XM(',
        1,
      ],
    ],
  },
  {
    // On a map, a measurement's caption and text were worked out at the
    // map's scale in its middle (one scale for the whole map), the info
    // card's geodesic value along the earth: they differed. A map's scale
    // now carries where it is (pwGeo, src/acro/measure/geo-store.ts), and
    // lengths and areas measured with it are along the earth, the same
    // as the info card's; a measurement read back from the file, on a map
    // and at its scale, too.
    name: 'measurements on a map along the earth',
    edits: [
      [
        'function kS(e,t){for(var n=Hx(t.preset)',
        'function kS(e,t){if(t.preset&&t.preset.pwGeo&&globalThis.__pwGeoRaw){var pwG=globalThis.__pwGeoRaw(e,t,!1);if(null!=pwG)return pwG}for(var n=Hx(t.preset)',
        1,
      ],
      [
        'function AS(e,t){if(e.length<3)return 0;',
        'function AS(e,t){if(e.length<3)return 0;if(t.preset&&t.preset.pwGeo&&globalThis.__pwGeoRaw){var pwG=globalThis.__pwGeoRaw(e,t,!0);if(null!=pwG)return pwG}',
        1,
      ],
      [
        'rawPdfUnits:Math.sqrt(a.dx*a.dx+a.dy*a.dy)',
        'rawPdfUnits:n.preset&&n.preset.pwGeo?kS([i,r],n):Math.sqrt(a.dx*a.dx+a.dy*a.dy)',
        1,
      ],
      [
        'a=CS(t,i);return a?{preset:a',
        'a=CS(t,i);a&&!a.pwGeo&&globalThis.__pwGeoOwn&&(a=globalThis.__pwGeoOwn(e,t,a));return a?{preset:a',
        1,
      ],
    ],
  },
  {
    // The snapping magnifier kept inside the window only: near the top of
    // the page area it was drawn over Paperwing's top bar. It's kept
    // inside the page area (globalThis.__pwLoupeBounds, src/acro/measure/
    // index.ts), beside the pointer.
    name: 'magnifier inside the page area',
    edits: [
      [
        'C=window.innerWidth,I=window.innerHeight,k=y+mD+hD>C?y-mD-hD:y+mD,A=x+mD+hD>I?x-mD-hD:x+mD;',
        'pwB=globalThis.__pwLoupeBounds&&globalThis.__pwLoupeBounds()||{left:0,top:0,right:window.innerWidth,bottom:window.innerHeight},pwW=o.offsetWidth||hD,pwH=o.offsetHeight||hD,C=pwB.right,I=pwB.bottom,k=y+mD+pwW>C?y-mD-pwW:y+mD,A=x+mD+pwH>I?x-mD-pwH:x+mD;k=Math.max(pwB.left,Math.min(k,C-pwW)),A=Math.max(pwB.top,Math.min(A,I-pwH));',
        1,
      ],
    ],
  },
  {
    // The page scale, kept in the file as a viewport the size of the page
    // (src/acro/measure/page-scale.ts), isn't a scale area: the viewer
    // leaves it out of its scale areas and measures with the page scale,
    // which Calibrate and Set scale change, as before.
    name: 'the page scale in the file',
    edits: [
      [
        'var g=m.value,f=null==g?void 0:g.BBox;',
        'var g=m.value,f=null==g?void 0:g.BBox;if(g&&globalThis.__pwPageScaleVp&&globalThis.__pwPageScaleVp(pwDoc,c,g))continue;',
        1,
      ],
    ],
  },
];
