/**
 * The viewer (bentopdf-viewer) as Paperwing relies on it, so a viewer update
 * that changes something Paperwing uses fails here instead of quietly
 * breaking a feature:
 *  - its parts Paperwing reaches into: the plugins and every method of
 *    theirs that src/acro calls (read from the source, so a new use is
 *    checked too), the engine's, the store, the zoom limits, the scroll
 *    area and its live zoom preview
 *  - what each build-time viewer patch (reskin/viewer-patches.ts) fixes:
 *     state snapshot: the store hands out one state per change
 *     tab spaces: a PDF whose spaces are tabs copies and searches as spaces
 *     font faces: fonts a PDF doesn't embed are drawn in a matching face
 *       (Times in Liberation Serif, Arial in Liberation Sans, Courier in
 *       Liberation Mono, Calibri in Carlito)
 *     text selection follows the pointer: a drag's ends fall between
 *       characters (whichever side of a character's middle), past a line's
 *       end it takes the line to its end, below all the text to the end;
 *       back where it started it selects nothing; once let go, moving the
 *       pointer changes nothing
 *     tooltip gone: a file that can't be opened (its tab closes) leaves
 *       no errors behind from the viewer's tooltips
 *     pages drawn before markups are read (and page box origin's
 *       remembered corner): a long document full of links shows its first
 *       page at once, the page jumped to has its links first, and every
 *       page's links are still read
 * Zoom has its own check (check-zoom.mjs). docs/BUILDING.md, "Updating
 * BentoPDF".
 *   node bench/check-viewer.mjs
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { PDFDocument, PDFName, StandardFonts } = require('pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

// What src/acro uses of the viewer, read from its source:
// cap('plugin').method, cap('plugin').forDocument(id).method, engine.method
const acro = fileURLToPath(new URL('../../src/acro/', import.meta.url));
const source = readdirSync(acro, { recursive: true })
  .filter((f) => f.endsWith('.ts'))
  .map((f) => readFileSync(join(acro, f), 'utf8'))
  .join('\n');
const used = { plugins: new Set(), methods: new Set(), engine: new Set() };
for (const m of source.matchAll(/\b(cap|getPlugin)(\?\.)?\('([a-z-]+)'\)/g)) {
  used.plugins.add(m[3]);
  if (m[1] !== 'cap') continue;
  // what's called on it (prettier may split the chain over lines)
  let rest = source.slice(m.index + m[0].length, m.index + m[0].length + 200);
  rest = rest.replace(/\s+/g, '');
  const doc = /^(\?\.|\.)forDocument\(/.test(rest);
  if (doc) rest = rest.slice(rest.indexOf(')') + 1);
  const call = /^(\?\.|\.)(\w+)/.exec(rest);
  if (call) used.methods.add(`${m[3]}${doc ? ' doc' : ''}.${call[2]}`);
}
// The viewer's PDFium engine is held in viewer.ts, and redact-overlay.ts
// (which draws redactions' overlay text) works on it (elsewhere, `engine`
// is a native tool's BentoPDF page: tools/engine.ts)
const viewerSource = ['viewer.ts', 'redact-overlay.ts']
  .map((f) => readFileSync(join(acro, f), 'utf8'))
  .join('\n');
for (const m of viewerSource.matchAll(/\bengine\s*\.(\w+)\(/g))
  used.engine.add(m[1]);
// Called on a capability held in a variable (viewer.ts)
for (const m of [
  'document-manager.onDocumentOpened',
  'document-manager.onDocumentError',
  'ui.getSchema',
  'ui.mergeSchema',
  'ui.onSidebarChanged',
  'ui.onToolbarChanged',
  'ui doc.closeSidebarSlot',
  'commands.registerCommand',
  'commands.execute',
  'scroll doc.getCurrentPage',
  'scroll doc.getTotalPages',
  'scroll doc.scrollToPage',
  'search doc.searchAllPages',
  'search doc.nextResult',
  'search doc.previousResult',
  'history doc.canUndo',
  'history doc.canRedo',
  'history doc.undo',
  'history doc.redo',
  'selection doc.getFormattedSelection',
  'selection doc.getState',
  'annotation doc.getActiveTool',
  'annotation doc.getSelectedAnnotation',
])
  used.methods.add(m);
used.plugins.add('print');
// On a plugin itself, not what it provides
const pluginMethods = ['print.onPrintRequest'];
// (forDocument itself, and the plugin objects' own fields, are checked below)
for (const m of [...used.methods])
  if (m.endsWith('.forDocument')) used.methods.delete(m);

const viewerState = (page) =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const reg = v.registry;
    return { v: !!v, reg: !!reg, id: v.docIds.get(v.current) };
  });

/** Waits until the shown document is open in the viewer */
async function opened(page) {
  await page.waitForFunction(
    () =>
      document.querySelector('#view-doc.is-active') &&
      !document.querySelector('#doc-stage.is-loading') &&
      window.__acro?.viewer?.docIds?.get(window.__acro.viewer.current),
    { timeout: 30000 }
  );
  await sleep(1500);
}

const tmp = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-viewer-'));

// --- Its parts Paperwing reaches into (the sample PDF) ---
{
  const file = fileURLToPath(
    new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
  );
  const app = await launch({ args: [file] });
  const { page } = app;
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await opened(page);
  const s = await viewerState(page);
  check(s.reg && !!s.id, 'the viewer opens the document');

  const parts = await page.evaluate(
    (plugins, methods, engineMethods, pluginMethods) => {
      const v = window.__acro.viewer;
      const reg = v.registry;
      const id = v.docIds.get(v.current);
      const missing = [];
      for (const name of plugins) {
        const p = reg.getPlugin(name);
        if (!p || typeof p.provides !== 'function' || !p.provides())
          missing.push(`plugin ${name}`);
      }
      for (const m of methods) {
        const [, name, doc, method] = /^([a-z-]+)( doc)?\.(\w+)$/.exec(m);
        try {
          let cap = reg.getPlugin(name)?.provides();
          if (doc) {
            if (typeof cap?.forDocument !== 'function') {
              missing.push(`${name}.forDocument`);
              continue;
            }
            cap = cap.forDocument(id);
          }
          if (typeof cap?.[method] !== 'function') missing.push(m);
        } catch (e) {
          missing.push(`${m} (${e.message})`);
        }
      }
      for (const m of pluginMethods) {
        const [name, method] = m.split('.');
        if (typeof reg.getPlugin(name)?.[method] !== 'function')
          missing.push(m);
      }
      const engine = reg.getEngine?.();
      for (const m of engineMethods)
        if (typeof engine?.[m] !== 'function') missing.push(`engine.${m}`);
      for (const m of ['dispatch', 'getState'])
        if (typeof reg.store?.[m] !== 'function') missing.push(`store.${m}`);
      const zoom = reg.getPlugin('zoom');
      const limits = [zoom?.minZoom, zoom?.maxZoom];
      const level = reg
        .getPlugin('zoom')
        .provides()
        .forDocument(id)
        .getState()?.currentZoomLevel;
      return { missing, limits, level };
    },
    [...used.plugins],
    [...used.methods],
    [...used.engine],
    pluginMethods
  );
  check(
    !parts.missing.length,
    `every plugin and method Paperwing calls is there (${used.plugins.size} plugins, ${used.methods.size + pluginMethods.length} methods, ${used.engine.size} engine methods)`,
    parts.missing.join(', ')
  );
  check(
    parts.limits.every((n) => typeof n === 'number' && n > 0) &&
      parts.limits[0] < 1 &&
      parts.limits[1] > 1,
    "the zoom plugin's limits",
    JSON.stringify(parts.limits)
  );
  check(
    typeof parts.level === 'number' && parts.level > 0,
    "a document's zoom level",
    String(parts.level)
  );

  // The scroll area (wheel zoom, read aloud and presenting use it): it
  // holds the pages and scrolls
  const area = await page.evaluate(() => {
    const host = document.querySelector('embedpdf-container');
    const a = window.__acro.viewer.scrollArea();
    return {
      host: !!host?.shadowRoot,
      area: !!a && host.shadowRoot.contains(a),
      scrolls: !!a && getComputedStyle(a).overflowY !== 'visible',
      pages: !!a && a.getBoundingClientRect().height > 100,
    };
  });
  check(
    area.host && area.area && area.scrolls && area.pages,
    'the viewer scroll area (.bg-bg-app in its shadow root)',
    JSON.stringify(area)
  );

  // Its live zoom preview: a CSS scale on the pages while a Ctrl+wheel
  // gesture runs (the wheel zoom keeps it inside the zoom limits)
  const box = await page.evaluate(() => {
    const r = window.__acro.viewer.scrollArea().getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const cdp = await page.target().createCDPSession();
  await page.evaluate(() => {
    window.__pwScales = [];
    const area = window.__acro.viewer.scrollArea();
    const look = () => {
      for (const el of area.querySelectorAll(':scope > *, :scope > * > *')) {
        const m = /scale\(([\d.]+)\)/.exec(el.style.transform);
        if (m) window.__pwScales.push(Number(m[1]));
      }
      if (window.__pwScales.length < 400) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  // (pinch-sized steps: the wheel zoom passes them on as they are)
  for (let i = 0; i < 6; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: box.x,
      y: box.y,
      deltaX: 0,
      deltaY: -3,
      modifiers: 2,
    });
    await sleep(16);
  }
  await sleep(100);
  const scales = await page.evaluate(() => window.__pwScales);
  check(
    scales.some((n) => n > 1.01),
    'its live zoom preview (a CSS scale() on the pages)',
    `${scales.length} frames, largest ${Math.max(0, ...scales).toFixed(3)}`
  );
  await sleep(800);

  // state snapshot: one state per change, shared until the next
  const snap = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const store = v.registry.store;
    const id = v.docIds.get(v.current);
    const a = store.getState();
    const same = a === store.getState();
    const zoom = v.registry.getPlugin('zoom').provides().forDocument(id);
    const before = zoom.getState().currentZoomLevel;
    zoom.requestZoom(before * 1.25);
    await new Promise((r) => setTimeout(r, 400));
    const b = store.getState();
    return {
      same,
      changed: a !== b,
      sameAfter: b === store.getState(),
      fresh: b.plugins !== a.plugins || b.core !== a.core,
    };
  });
  check(
    snap.same && snap.changed && snap.sameAfter && snap.fresh,
    'state snapshot: the store hands out one state per change',
    JSON.stringify(snap)
  );
  await app.close();
}

// --- tab spaces: a PDF whose space character reads as a tab ---
{
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 200]);
  const cmap = doc.context.stream(
    [
      '/CIDInit /ProcSet findresource begin',
      '12 dict begin begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /PW-Tab def /CMapType 2 def',
      '1 begincodespacerange <00> <FF> endcodespacerange',
      '1 beginbfrange <21> <7E> <0021> endbfrange',
      '1 beginbfchar <20> <0009> endbfchar',
      'endcmap CMapName currentdict /CMap defineresource pop end end',
    ].join('\n')
  );
  const font = doc.context.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: 'Helvetica',
    Encoding: 'WinAnsiEncoding',
    ToUnicode: doc.context.register(cmap),
  });
  const name = page.node.newFontDictionary('PwTab', doc.context.register(font));
  const hex = Buffer.from('Quarterly revenue grew').toString('hex');
  const ops = doc.context.stream(
    `BT /${name.asString().slice(1)} 20 Tf 30 120 Td <${hex}> Tj ET`
  );
  page.node.set(PDFName.of('Contents'), doc.context.register(ops));
  const file = join(tmp, 'tab-spaces.pdf');
  writeFileSync(file, await doc.save());

  const app = await launch({ args: [file] });
  const p = app.page;
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await opened(p);
  const r = await p.evaluate(async () => {
    const v = window.__acro.viewer;
    const reg = v.registry;
    const id = v.docIds.get(v.current);
    const docObj = reg.store.getState().core.documents[id].document;
    const [text] = await reg
      .getEngine()
      .getTextSlices(docObj, [{ pageIndex: 0, charIndex: 0, charCount: 22 }])
      .toPromise();
    const found = await reg
      .getPlugin('search')
      .provides()
      .forDocument(id)
      .searchAllPages('revenue grew')
      .toPromise();
    return {
      text,
      hits: (found?.results ?? found ?? []).length,
    };
  });
  check(
    r.text === 'Quarterly revenue grew',
    'tab spaces: its text reads with spaces',
    JSON.stringify(r.text)
  );
  check(
    r.hits === 1,
    'tab spaces: a phrase search finds it',
    `${r.hits} result(s)`
  );

  // "closed document forgotten": a request for a document already closed
  // (one on its way as Organize pages swaps in a new version) is turned
  // down; it used to read freed memory and crash the engine
  const closed = await p.evaluate(
    async (bytes) => {
      const engine = window.__acro.viewer.registry.getEngine();
      const doc = await engine
        .openDocumentBuffer({
          id: `closed-${Date.now()}`,
          content: new Uint8Array(bytes).buffer,
        })
        .toPromise();
      await engine.closeDocument(doc).toPromise();
      try {
        await engine.getPageAnnotations(doc, doc.pages[0]).toPromise();
        return 'answered';
      } catch (e) {
        return String(e?.reason?.message ?? e?.message ?? JSON.stringify(e));
      }
    },
    [...(await doc.save())]
  );
  check(
    /not open/i.test(closed),
    'a closed document: a request for it is turned down (not read from freed memory)',
    closed
  );
  const stillDraws = await p.evaluate(async () => {
    const v = window.__acro.viewer;
    const blob = await v.pageImage(v.current, 0, 0.5);
    return blob?.size ?? 0;
  });
  check(
    stillDraws > 0,
    'a closed document: the open one still draws',
    `${stillDraws} bytes`
  );
  await app.close();
}

// --- font faces: fonts the PDF doesn't embed ---
{
  const doc = await PDFDocument.create();
  const page = doc.addPage([500, 300]);
  let y = 250;
  for (const f of [
    StandardFonts.TimesRoman,
    StandardFonts.Helvetica,
    StandardFonts.Courier,
  ]) {
    page.drawText(`The quick brown fox in ${f}`, {
      x: 30,
      y,
      size: 16,
      font: await doc.embedFont(f),
    });
    y -= 40;
  }
  // Calibri, named but not embedded
  const calibri = doc.context.obj({
    Type: 'Font',
    Subtype: 'TrueType',
    BaseFont: 'Calibri',
    Encoding: 'WinAnsiEncoding',
  });
  const cname = page.node.newFontDictionary(
    'PwCalibri',
    doc.context.register(calibri)
  );
  const extra = doc.context.stream(
    `BT /${cname.asString().slice(1)} 16 Tf 30 ${y} Td (The quick brown fox in Calibri) Tj ET`
  );
  const contents = page.node.Contents();
  const ref = doc.context.register(extra);
  if (contents && contents.push) contents.push(ref);
  else
    page.node.set(
      PDFName.of('Contents'),
      doc.context.obj([page.node.get(PDFName.of('Contents')), ref])
    );
  const file = join(tmp, 'font-faces.pdf');
  writeFileSync(file, await doc.save());

  // The engine runs in a worker (started with the app): the fonts it
  // fetches while the PDF opens
  const app = await launch({});
  const p = app.page;
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await sleep(3000);
  const fetched = [];
  const watch = async (t) => {
    if (!t.url().startsWith('blob:')) return;
    const session = await t.createCDPSession().catch(() => null);
    session?.on('Network.requestWillBeSent', (e) =>
      fetched.push(e.request.url)
    );
    await session?.send('Network.enable').catch(() => {});
  };
  for (const t of app.browser.targets()) await watch(t);
  app.browser.on('targetcreated', watch);
  await app.openFile(file);
  await opened(p);
  await sleep(1500);
  const short = fetched.map((u) => decodeURIComponent(u.split('/').pop()));
  for (const [face, what] of [
    [/LiberationSerif-Regular/, 'Times in Liberation Serif'],
    [/LiberationSans-Regular/, 'Helvetica in Liberation Sans'],
    [/LiberationMono-Regular/, 'Courier in Liberation Mono'],
    [/Carlito-Regular/, 'Calibri in Carlito'],
  ])
    check(
      short.some((n) => face.test(n)),
      `font faces: ${what}`,
      short.join(', ') || 'no fonts fetched'
    );
  await app.close();
}

// --- text selection follows the pointer: three lines of text, dragged ---
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pg = doc.addPage([500, 300]);
  const lines = [
    'Quarterly revenue grew across every region',
    'while costs held steady through the year',
    'and the outlook for next year is bright',
  ];
  lines.forEach((t, k) =>
    pg.drawText(t, { x: 40, y: 240 - k * 30, size: 16, font })
  );
  const file = join(tmp, 'selection.pdf');
  writeFileSync(file, await doc.save());

  const app = await launch({ args: [file] });
  const p = app.page;
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  await opened(p);
  const box = async () =>
    p.evaluate(() => {
      const v = window.__acro.viewer;
      const r = window.__acro.pageBox(v.current, 0).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
  let b = await box();
  // (the page's text boxes load once the pointer is over it)
  await p.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await p.waitForFunction(
    () => {
      const v = window.__acro.viewer;
      const pl = v.registry.getPlugin('selection');
      return !!pl.getDocumentState(v.docIds.get(v.current)).geometry[0];
    },
    { timeout: 15000 }
  );
  b = await box();
  const glyphs = await p.evaluate(() => {
    const v = window.__acro.viewer;
    const pl = v.registry.getPlugin('selection');
    const g = pl.getDocumentState(v.docIds.get(v.current)).geometry[0];
    const out = [];
    for (const r of g.runs)
      r.glyphs.forEach((x, k) =>
        out.push({
          i: r.charStart + k,
          x: x.x,
          y: x.y,
          w: x.width,
          h: x.height,
          f: x.flags,
        })
      );
    return out;
  });
  const sc = b.w / 500;
  const real = glyphs.filter((g) => g.f !== 2 && g.w > 0 && g.h > 0);
  // the first line's characters, left to right
  const top = Math.min(...real.map((g) => g.y));
  const line1 = real
    .filter((g) => Math.abs(g.y - top) < g.h / 2)
    .sort((a, c) => a.x - c.x);
  const at = (g, fx) => [
    b.x + (g.x + g.w * fx) * sc,
    b.y + (g.y + g.h / 2) * sc,
  ];
  const sel = () =>
    p.evaluate(() => {
      const v = window.__acro.viewer;
      const pl = v.registry.getPlugin('selection');
      const s = pl.getDocumentState(v.docIds.get(v.current)).selection;
      return s ? [s.start.index, s.end.index] : null;
    });
  const drag = async (from, ...to) => {
    await p.mouse.move(...from);
    await p.mouse.down();
    for (const pt of to) await p.mouse.move(...pt, { steps: 8 });
    await p.mouse.up();
    await sleep(300);
  };
  const clear = async () => {
    await p.mouse.click(b.x + 4, b.y + 4);
    await p.keyboard.press('Escape');
    await sleep(200);
  };
  const s0 = line1[2];
  const e0 = line1[14];
  const last = line1[line1.length - 1];
  const maxI = Math.max(...real.map((g) => g.i));
  const cases = [
    [
      'from the left half of one to the right half of another: both',
      [at(s0, 0.25), at(e0, 0.75)],
      [s0.i, e0.i],
    ],
    [
      'from the right half of the first: it is left out',
      [at(s0, 0.75), at(e0, 0.75)],
      [s0.i + 1, e0.i],
    ],
    [
      'to the left half of the last: it is left out',
      [at(s0, 0.25), at(e0, 0.25)],
      [s0.i, e0.i - 1],
    ],
    [
      'backwards: the same characters',
      [at(e0, 0.75), at(s0, 0.25)],
      [s0.i, e0.i],
    ],
    [
      'past the end of the line: to its end',
      [at(s0, 0.25), [b.x + (last.x + last.w + 40) * sc, at(last, 0)[1]]],
      [s0.i, last.i],
    ],
    [
      'below all the text: to its end',
      [at(s0, 0.25), [b.x + 250 * sc, b.y + 280 * sc]],
      [s0.i, maxI],
    ],
    [
      'back where it started: nothing',
      [at(s0, 0.25), at(e0, 0.75), at(s0, 0.3)],
      null,
    ],
  ];
  for (const [what, pts, want] of cases) {
    await drag(...pts);
    const got = await sel();
    check(
      JSON.stringify(got) === JSON.stringify(want),
      `text selection: ${what}`,
      `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`
    );
    await clear();
  }
  await drag(at(s0, 0.25), at(e0, 0.75));
  await p.mouse.move(b.x + 250 * sc, b.y + 280 * sc, { steps: 6 });
  await p.mouse.move(...at(line1[1], 0.5), { steps: 6 });
  await sleep(200);
  const after = await sel();
  check(
    JSON.stringify(after) === JSON.stringify([s0.i, e0.i]),
    'text selection: moving the pointer after letting go changes nothing',
    JSON.stringify(after)
  );
  await app.close();
}

// --- tooltip gone: a file that can't be opened, beside an open one ---
{
  const good = fileURLToPath(
    new URL('../../src/tests/fixtures/sample.pdf', import.meta.url)
  );
  const broken = join(tmp, 'not-a-pdf.pdf');
  writeFileSync(broken, '%PDF-1.7\nthis is not really a pdf\n');
  const app = await launch({ args: [good] });
  const p = app.page;
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e.message || e)));
  await opened(p);
  await app.openFile(broken);
  await sleep(5000);
  const tabs = await p.evaluate(
    () => document.querySelectorAll('#tabs .tab').length
  );
  const style = errors.filter((e) => /reading 'style'/.test(e));
  check(
    tabs === 1 && style.length === 0,
    "tooltip gone: a file that can't be opened leaves no tooltip errors",
    `${tabs} tab(s); ${style.length} error(s)${style[0] ? `: ${style[0]}` : ''}`
  );
  await app.close();
}

// --- pages drawn before markups are read: a long document full of links ---
{
  // 300 pages of text, 150 links on each (an index's worth)
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const PAGES = 300;
  const LINKS = 150;
  const pages = [];
  for (let i = 0; i < PAGES; i++) {
    const pg = doc.addPage([595, 842]);
    for (let l = 0; l < 50; l++)
      pg.drawText(`Page ${i + 1}, line ${l + 1}: index entry, see page ${l}`, {
        x: 40,
        y: 800 - l * 15,
        size: 10,
        font,
      });
    pages.push(pg);
  }
  pages.forEach((pg, i) => {
    const annots = [];
    for (let k = 0; k < LINKS; k++) {
      const x = 40 + (k % 5) * 100;
      const y = 60 + Math.floor(k / 5) * 24;
      const target = pages[(i * 7 + k) % PAGES];
      annots.push(
        doc.context.register(
          doc.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: [x, y, x + 80, y + 14],
            Border: [0, 0, 0],
            Dest: [target.ref, PDFName.of('XYZ'), 0, 842, 0],
          })
        )
      );
    }
    pg.node.set(PDFName.of('Annots'), doc.context.obj(annots));
  });
  const file = join(tmp, 'many-links.pdf');
  writeFileSync(file, await doc.save());

  const app = await launch();
  const p = app.page;
  await sleep(2500);
  const t0 = Date.now();
  await app.openFile(file);
  // The first page's picture, not the links over it
  await p.waitForFunction(
    () => {
      const root = document.querySelector(
        '#viewer-host embedpdf-container'
      )?.shadowRoot;
      const first = root?.querySelector('div[data-page-index="0"]');
      return [...(first?.querySelectorAll('img') ?? [])].some(
        (i) => i.complete && i.naturalWidth
      );
    },
    { timeout: 60000, polling: 50 }
  );
  const shownMs = Date.now() - t0;
  // The page jumped to has its links read first, before the pages ahead
  // of it
  const jumpMs = await p.evaluate(async () => {
    const v = window.__acro.viewer;
    v.goToPage(v.current, 200);
    const s = performance.now();
    while (performance.now() - s < 30000) {
      if (v.pageAnnotations(v.current, 199).length >= 150)
        return Math.round(performance.now() - s);
      await new Promise((r) => setTimeout(r, 20));
    }
    return -1;
  });
  // Every page's links are read all the same
  let links = 0;
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    links = await p.evaluate(() => {
      const v = window.__acro.viewer;
      return v.pageAnnotations(v.current, 299).length;
    });
    if (links >= 150) break;
    await sleep(250);
  }
  const readMs = Date.now() - t0;
  check(
    shownMs < 3000,
    'pages drawn before markups are read: the first page of a long document full of links shows at once',
    `${shownMs} ms`
  );
  check(
    jumpMs >= 0 && jumpMs < 1500,
    'pages drawn before markups are read: the page jumped to has its links at once',
    `${jumpMs} ms`
  );
  check(
    links === 150,
    "pages drawn before markups are read: the last page's links are read too",
    `${links} links on page 300, ${readMs} ms`
  );
  await app.close();
}

rmSync(tmp, { recursive: true, force: true });
console.log(
  failures ? `${failures} check(s) failed` : 'all viewer checks passed'
);
process.exit(failures ? 1 : 0);
