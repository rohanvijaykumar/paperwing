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
  'pageMeta:fS};';

/** The hook src/acro/measure/constrain.ts sets */
const HOOK = 'globalThis.__pwMeasureConstrain';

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
    // written and read back too, and a measurement's label goes in its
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
        '...o&&{captionOffset:o},...this.pwLeaderParts(e)}}pwLeaderParts(e){const t={};for(const[n,r]of[["LLE","leaderExtension"],["LLO","leaderOffset"]]){const o=this.memoryManager.malloc(4);try{if(this.pdfiumModule.FPDFAnnot_GetNumberValue(e,n,o)){const v=this.pdfiumModule.pdfium.getValue(o,"float");Number.isFinite(v)&&(t[r]=v)}}finally{this.memoryManager.free(o)}}return t}readLeaderLength(e){',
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
];
