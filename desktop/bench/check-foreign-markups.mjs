/**
 * Markups made in other PDF apps (issue #82): drawings, comments and
 * measurements, as drawing review tools write them, on pages whose boxes
 * don't start at 0 0, cropped, turned, at drawing sizes
 * (foreign-markups.mjs). The window at 150 % (device scale 1.5).
 * - as the file opens (looked at again and again for 4 s): each markup
 *   on the screen is where PDFium draws it, never somewhere else first
 *   and then gone
 * - a page's pictures asked for before its markups are read: each still
 *   goes to its markup
 * - opened with the markups' pictures slow to load: the viewer's own
 *   drawing of each stays until its picture is there, also while zooming
 * - every page: each markup where PDFium draws it, as its appearance
 *   stream draws it; Hidden and NoView ones not at all
 * - saved: every markup still there, its /Rect and its picture untouched
 * - printed ("Document and markups"): each markup prints in its place
 * - saved and opened again: each markup still in its place
 *
 * "Where PDFium draws it": the page drawn by PDFium with its annotations
 * (what thumbnails and Organize pages show) against the page without
 * them gives each markup's pixels; on the screen those pixels must match.
 *   node bench/check-foreign-markups.mjs   (SHOTS=folder: screenshots)
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { makeForeignMarkups } from './foreign-markups.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFRawStream,
  decodePDFRawStream,
} = require('../../node_modules/pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};
const until = async (page, fn, arg, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await page.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    await sleep(100);
  }
  return null;
};
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const { bytes, markups, pages } = await makeForeignMarkups();
const dir = mkdtempSync(
  join(process.env.BENCH_TMP || process.env.TEMP || tmpdir(), 'pw-foreign-')
);
const file = join(dir, 'drawing markups.pdf');
writeFileSync(file, bytes);

/** Where a markup is on its page as shown (turned), as fractions of the
 *  page's width and height from its top left */
function region(m) {
  const { box, rotate } = pages[m.page];
  const [L, B, R, T] = box;
  const W = R - L;
  const H = T - B;
  const pad = 2;
  const pts = [
    [m.rect[0] - pad, m.rect[1] - pad],
    [m.rect[2] + pad, m.rect[3] + pad],
  ].map(([x, y]) => {
    const u = x - L; // unturned, from the top left
    const v = T - y;
    if (rotate === 90) return [(H - v) / H, u / W];
    if (rotate === 180) return [(W - u) / W, (H - v) / H];
    if (rotate === 270) return [v / H, (W - u) / W];
    return [u / W, v / H];
  });
  return [
    Math.min(pts[0][0], pts[1][0]),
    Math.min(pts[0][1], pts[1][1]),
    Math.max(pts[0][0], pts[1][0]),
    Math.max(pts[0][1], pts[1][1]),
  ];
}
/** Markups the viewer draws itself, from what they are rather than from
 *  their picture (measurements, which it keeps live, and callouts): their
 *  colour must be in their place, the rest of the drawing may differ */
const ownDrawing = (m) => /dimension|callout/i.test(m.label);

const app = await launch({ args: [file] });
const { page } = app;
await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1.5 });
const opened = await until(
  page,
  () => !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
);
check(!!opened, 'the file opens');

// In the page: draws a page with PDFium (with and without its
// annotations) and compares a screenshot with it, markup by markup
await page.evaluate(() => {
  const refs = new Map();
  const bitmapOf = async (b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return createImageBitmap(new Blob([u], { type: 'image/png' }));
  };
  const pixels = (img, sx, sy, sw, sh, w, h) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  /** A page drawn by PDFium, `width` px wide, turned as it's shown */
  const render = async (engineDoc, pageIndex, width, withAnnotations) => {
    const v = window.__acro.viewer;
    const key = `${engineDoc ? engineDoc.id : v.current}:${pageIndex}:${width}:${withAnnotations}`;
    if (refs.has(key)) return refs.get(key);
    let blob;
    if (engineDoc) {
      const engine = v.pdfEngine();
      const p = engineDoc.pages[pageIndex];
      const w = p.rotation % 2 ? p.size.height : p.size.width;
      blob = await engine
        .renderPage(engineDoc, p, {
          scaleFactor: width / w,
          dpr: 1,
          rotation: p.rotation,
          withAnnotations,
          imageType: 'image/png',
        })
        .toPromise();
    } else {
      const id = v.docIds.get(v.current);
      const p = v.cap('document-manager').getDocument(id).pages[pageIndex];
      const w = p.rotation % 2 ? p.size.height : p.size.width;
      blob = await v
        .cap('render')
        .forDocument(id)
        .renderPage({
          pageIndex,
          options: {
            scaleFactor: width / w,
            dpr: 1,
            rotation: p.rotation,
            withAnnotations,
            withForms: true,
            imageType: 'image/png',
          },
        })
        .toPromise();
    }
    const img = await createImageBitmap(blob);
    refs.set(key, img);
    return img;
  };
  const near = (d, i, e, j, tol) =>
    Math.abs(d[i] - e[j]) <= tol &&
    Math.abs(d[i + 1] - e[j + 1]) <= tol &&
    Math.abs(d[i + 2] - e[j + 2]) <= tol;

  /**
   * shot: a screenshot of the window (base64 PNG), or null to compare
   * `against` (another PDFium drawing: a printed copy) instead.
   * Returns, for each region, how much of the markup is there
   */
  /** A page of the document shown, on the screen (null: not laid out) */
  window.__pwPage = (pageIndex) => {
    const v = window.__acro.viewer;
    const id = v.docIds.get(v.current);
    return (
      v
        .shadow()
        ?.querySelector(
          `[data-page-index="${pageIndex}"][data-document-id="${id}"]`
        ) ?? window.__acro.pageBox(v.current, pageIndex)
    );
  };
  window.__pwForeign = async ({ shot, pageIndex, regions, against }) => {
    const v = window.__acro.viewer;
    const dpr = devicePixelRatio;
    let box = null;
    let width = 1200;
    let height;
    if (shot) {
      // (not laid out yet: nothing of it on the screen)
      const el = window.__pwPage(pageIndex);
      if (!el) return regions.map(() => ({ offscreen: true }));
      box = el.getBoundingClientRect();
      width = Math.round(box.width * dpr);
      height = Math.round(box.height * dpr);
    } else {
      const p = v.cap('document-manager').getDocument(v.docIds.get(v.current))
        .pages[pageIndex];
      const turned = p.rotation % 2 === 1;
      height = Math.round(
        (width * (turned ? p.size.width : p.size.height)) /
          (turned ? p.size.height : p.size.width)
      );
    }
    const area = v.scrollArea().getBoundingClientRect();
    const withA = await render(null, pageIndex, width, true);
    const without = await render(null, pageIndex, width, false);
    const W = (r) => pixels(r, 0, 0, r.width, r.height, width, height);
    const A = W(withA);
    const N = W(without);
    let S;
    if (shot) {
      const img = await bitmapOf(shot);
      S = pixels(img, box.x * dpr, box.y * dpr, width, height, width, height);
    } else {
      const doc = await v
        .pdfEngine()
        .openDocumentBuffer(
          {
            id: `pw-foreign-${crypto.randomUUID()}`,
            content: new Uint8Array(against).buffer,
          },
          // (as the viewer opens documents: pages turned when drawn)
          { normalizeRotation: true }
        )
        .toPromise();
      try {
        S = W(await render(doc, pageIndex, width, false));
      } finally {
        v.pdfEngine().closeDocument(doc);
      }
    }
    const host = v.host ?? document.body;
    return regions.map(({ r, own, colour }) => {
      const x0 = Math.max(0, Math.floor(r[0] * width));
      const y0 = Math.max(0, Math.floor(r[1] * height));
      const x1 = Math.min(width, Math.ceil(r[2] * width));
      const y1 = Math.min(height, Math.ceil(r[3] * height));
      // On the screen: the whole markup in the viewer's area, not under
      // the floating toolbar or anything else
      if (shot) {
        const cx = (x) => box.x + x / dpr;
        const cy = (y) => box.y + y / dpr;
        const corners = [
          [cx(x0), cy(y0)],
          [cx(x1 - 1), cy(y0)],
          [cx(x0), cy(y1 - 1)],
          [cx(x1 - 1), cy(y1 - 1)],
          [cx((x0 + x1) / 2), cy((y0 + y1) / 2)],
        ];
        const seen = corners.every(
          ([x, y]) =>
            x >= area.left &&
            x < area.right &&
            y >= area.top &&
            y < area.bottom &&
            host.contains(document.elementFromPoint(x, y))
        );
        if (!seen) return { offscreen: true };
      }
      // Its pixels: where PDFium's page with annotations clearly differs
      // from the page without (not the soft edges); each must be on the
      // screen too, give or take 2 px (lines are smoothed differently)
      const R = 2;
      const nearby = (x, y, i) => {
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            if (near(S, (yy * width + xx) * 4, A, i, 64)) return true;
          }
        return false;
      };
      const hue = colour && colour.map((c) => Math.round(c * 255));
      const isHue = (d, i) =>
        Math.abs(d[i] - hue[0]) <= 70 &&
        Math.abs(d[i + 1] - hue[1]) <= 70 &&
        Math.abs(d[i + 2] - hue[2]) <= 70;
      let marked = 0;
      let match = 0;
      let hueA = 0;
      let hueS = 0;
      let drawn = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          if (!near(A, i, N, i, 90)) {
            marked++;
            if (nearby(x, y, i)) match++;
          }
          if (hue) {
            if (isHue(A, i)) hueA++;
            if (isHue(S, i)) hueS++;
          }
          if (!near(S, i, N, i, 64)) drawn++;
        }
      return {
        marked,
        score: marked ? match / marked : 1,
        colour: hueA ? Math.min(1, hueS / hueA) : 1,
        // (for a markup that mustn't show: how much of its place differs
        // from the page without annotations)
        drawn: drawn / Math.max(1, (x1 - x0) * (y1 - y0)),
        own,
      };
    });
  };
});

/** A page shown: given up to 8 s more to finish drawing (a slow
 *  computer), then checked */
async function checkShown(pageIndex, when) {
  for (let i = 0; i < 4; i++) {
    const { bad, seen } = await checkPage(pageIndex, when, {
      assert: false,
      quiet: true,
    });
    if (seen && !bad.length) break;
    await sleep(2000);
  }
  return checkPage(pageIndex, when);
}

/** Checks each markup of a page; `when` names the moment */
async function checkPage(
  pageIndex,
  when,
  { assert = true, against = null, only = null, quiet = false } = {}
) {
  const list = markups.filter(
    (m) => m.page === pageIndex && m.visible !== null && (!only || only(m))
  );
  let shot = null;
  if (!against) {
    shot = await page.screenshot({ encoding: 'base64' });
    if (SHOTS)
      writeFileSync(
        join(
          SHOTS,
          `${when.replace(/[^a-z0-9]+/gi, '-')}-page${pageIndex + 1}.png`
        ),
        Buffer.from(shot, 'base64')
      );
  }
  const res = await page.evaluate((arg) => window.__pwForeign(arg), {
    shot,
    pageIndex,
    against: against ? [...against] : null,
    regions: list.map((m) => ({
      r: region(m),
      own: ownDrawing(m),
      colour: m.color,
    })),
  });
  const bad = [];
  const states = new Map();
  let seen = 0;
  list.forEach((m, i) => {
    const r = res[i];
    if (r.offscreen) return states.set(m.label, 'off');
    seen++;
    // (NoView: not on the screen, but printed, as its Print flag says)
    const shows = against ? m.visible || /NoView/.test(m.label) : m.visible;
    let ok;
    if (!shows) ok = r.drawn < 0.05;
    else if (r.own) ok = r.colour >= 0.3;
    else ok = r.marked < 12 || r.score >= 0.75;
    states.set(m.label, ok ? 'ok' : 'bad');
    if (!ok)
      bad.push(
        `${m.label}: ${shows ? `${Math.round(r.score * 100)}% of its pixels, ${Math.round(r.colour * 100)}% of its colour` : `${Math.round(r.drawn * 100)}% drawn`}`
      );
  });
  if (assert)
    check(
      bad.length === 0 && seen > 0,
      `${when}, page ${pageIndex + 1} (${pages[pageIndex].tag}): ${seen} markups in their place${list.some((m) => !m.visible) ? ', hidden ones not drawn' : ''}`,
      bad.length ? bad.join('; ') : ''
    );
  else if (!quiet)
    console.log(
      `     ${when}, page ${pageIndex + 1}: ${seen - bad.length}/${seen} in place${bad.length ? ` (${bad.join('; ')})` : ''}`
    );
  return { bad, seen, states };
}

/* As the file opens: never shown somewhere else, then gone ----------- */
// Looked at as often as it can be: a markup may take a moment to
// be drawn, but once it's in its place it stays there, and it's never
// drawn anywhere else meanwhile (issue #82: displaced, then gone)
const laidOut = await until(page, () => !!window.__pwPage(0));
const t0 = Date.now();
check(!!laidOut, 'its first page is laid out');
const placed = new Map();
const lost = new Set();
let firstSeen = null;
let allPlaced = null;
// (for 4 s from the first markup on the screen; a slow computer may take
// a while to draw the first)
const watching = () => {
  const ms = Date.now() - t0;
  return firstSeen === null
    ? ms < 20000
    : ms < firstSeen + 4000 || (allPlaced === null && ms < 30000);
};
while (watching()) {
  const ms = Date.now() - t0;
  const { states, seen, bad } = await checkPage(
    0,
    `${(ms / 1000).toFixed(1)} s after opening`,
    {
      assert: false,
    }
  );
  if (seen && firstSeen === null) firstSeen = ms;
  if (seen && !bad.length && allPlaced === null) allPlaced = ms;
  for (const [label, s] of states) {
    if (s === 'ok') placed.set(label, placed.get(label) ?? ms);
    else if (placed.has(label))
      lost.add(`${label} (${s} at ${(ms / 1000).toFixed(1)} s)`);
  }
}
check(
  firstSeen !== null,
  'as it opens: markups on the screen',
  `from ${firstSeen} ms`
);
check(
  !lost.size,
  'as it opens: no markup leaves its place once drawn',
  [...lost].join('; ')
);
console.log(`     (all on screen in their place from ${allPlaced ?? '-'} ms)`);
await checkShown(0, 'as it opens, then');

/* Every page, whole ------------------------------------------------- */
const tab = await page.evaluate(() => window.__acro.viewer.current);
await page.evaluate(() =>
  window.__acro.viewer.setZoom(window.__acro.viewer.current, 'fit-page')
);
await sleep(800);
for (let i = 0; i < pages.length; i++) {
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    i + 1
  );
  await sleep(2500);
  await checkShown(i, 'shown');
}

/* Saved: untouched ---------------------------------------------------- */
const saved = new Uint8Array(
  await page.evaluate(async () => {
    const v = window.__acro.viewer;
    return [...new Uint8Array(await v.exportBytes(v.current))];
  })
);
/** Each markup of a file: its page, kind, subject, /Rect and picture */
async function annotsOf(data) {
  const d = await PDFDocument.load(data);
  const out = [];
  d.getPages().forEach((p, pageIndex) => {
    const annots = p.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    for (const ref of annots?.asArray() ?? []) {
      const a = d.context.lookup(ref);
      if (!(a instanceof PDFDict)) {
        out.push({
          key: `${pageIndex}/(${ref} is no annotation)`,
          rect: [],
          ap: null,
        });
        continue;
      }
      const sub = a.get(PDFName.of('Subtype'))?.toString().slice(1);
      if (sub === 'Popup' || sub === 'Text') continue;
      const subj = a.lookup(PDFName.of('Subj'))?.decodeText?.() ?? '';
      const rect = a
        .lookupMaybe(PDFName.of('Rect'), PDFArray)
        ?.asArray()
        .map((x) => x.asNumber());
      const n = a
        .lookupMaybe(PDFName.of('AP'), PDFDict)
        ?.lookup(PDFName.of('N'));
      const ap =
        n instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(n).decode()).toString('latin1')
          : null;
      const bbox = n?.dict
        ?.lookupMaybe(PDFName.of('BBox'), PDFArray)
        ?.asArray()
        .map((x) => x.asNumber());
      out.push({ key: `${pageIndex}/${sub}/${subj}`, rect, ap, bbox });
    }
  });
  return out;
}
const savedFile = join(dir, 'drawing markups (saved).pdf');
writeFileSync(savedFile, saved);
const before = await annotsOf(bytes);
const after = await annotsOf(saved);
const missing = [];
const moved = [];
const redrawn = [];
for (const a of before) {
  const b = after.find(
    (x) =>
      x.key === a.key && x.rect.every((v, i) => Math.abs(v - a.rect[i]) < 0.01)
  );
  if (!b) {
    (after.some((x) => x.key === a.key) ? moved : missing).push(a.key);
    continue;
  }
  // (numbers come back as PDFium writes them: 787.42 as 787.41998)
  const sameBox = (a.bbox ?? []).every(
    (v, i) => Math.abs(v - b.bbox[i]) < 0.01
  );
  if (a.ap !== b.ap || !sameBox) redrawn.push(a.key);
}
check(
  !missing.length && !moved.length && after.length === before.length,
  `saved: all ${before.length} markups kept, none moved`,
  [
    missing.length && `missing ${missing.join(', ')}`,
    moved.length && `moved ${moved.join(', ')}`,
    after.length !== before.length && `${after.length} after`,
  ]
    .filter(Boolean)
    .join('; ')
);
check(
  !redrawn.length,
  'saved: their pictures (appearance streams) untouched',
  redrawn.join(', ')
);

/* Printed: each markup in its place --------------------------------- */
const printed = new Uint8Array(
  await page.evaluate(
    async (data) => {
      const v = window.__acro.viewer;
      return [...(await v.printReady(new Uint8Array(data), true))];
    },
    [...saved]
  )
);
if (SHOTS) writeFileSync(join(SHOTS, 'printed.pdf'), printed);
for (let i = 0; i < pages.length; i++)
  await checkPage(i, 'printed', { against: printed });

/* Saved and opened again --------------------------------------------- */
await app.openFile(savedFile);
const reopened = await until(
  page,
  (old) => {
    const v = window.__acro.viewer;
    return v.current !== old && !!v.pageInfo(v.current)?.total;
  },
  tab
);
check(!!reopened, 'the saved file opens');
await sleep(3000);
await page.evaluate(() =>
  window.__acro.viewer.setZoom(window.__acro.viewer.current, 'fit-page')
);
await sleep(800);
for (let i = 0; i < pages.length; i++) {
  await page.evaluate(
    (n) => window.__acro.viewer.goToPage(window.__acro.viewer.current, n),
    i + 1
  );
  await sleep(2500);
  await checkShown(i, 'reopened');
}

/* Their pictures asked for before the markups are read ---------------- */
// (a busy computer.) Markups without a UUID for a name got no picture, or
// one under another name, until the next zoom
const named = await page.evaluate(
  async (data) => {
    const engine = window.__acro.viewer.pdfEngine();
    const doc = await engine
      .openDocumentBuffer(
        {
          id: `pw-named-${crypto.randomUUID()}`,
          content: new Uint8Array(data).buffer,
        },
        { normalizeRotation: true }
      )
      .toPromise();
    try {
      const p = doc.pages[0];
      const pictures = await engine
        .renderPageAnnotations(doc, p, { scaleFactor: 1, dpr: 1 })
        .toPromise();
      const ids = (await engine.getPageAnnotations(doc, p).toPromise()).map(
        (m) => m.id
      );
      const names = Object.keys(pictures);
      return {
        pictures: names.length,
        lost: names.filter((n) => !ids.includes(n)).length,
      };
    } finally {
      engine.closeDocument(doc);
    }
  },
  [...bytes]
);
check(
  named.pictures >= 20 && !named.lost,
  "pictures asked for before the markups are read are the markups' own",
  `${named.pictures} pictures, ${named.lost} of no markup`
);

/* Opened with their pictures slow to load ----------------------------- */
// The viewer draws a markup itself until it has the file's picture of it.
// It took its own drawing away before the picture had loaded, so on a slow
// computer every markup blinked off. Here each picture takes 1.5 s
await page.evaluate((hold) => {
  const src = Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    'src'
  );
  window.__pwHeld = { waiting: 0, loaded: 0 };
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(url) {
      // (once its styles are set: a markup's picture, not a page's)
      queueMicrotask(() => {
        const { userSelect, pointerEvents, position } = this.style;
        if (
          !String(url).startsWith('blob:') ||
          userSelect !== 'none' ||
          pointerEvents !== 'none' ||
          position !== 'absolute'
        )
          return src.set.call(this, url);
        window.__pwHeld.waiting++;
        setTimeout(() => {
          window.__pwHeld.waiting--;
          window.__pwHeld.loaded++;
          src.set.call(this, url);
        }, hold);
      });
    },
  });
}, 1500);
const slowFile = join(dir, 'drawing markups (slow pictures).pdf');
writeFileSync(slowFile, bytes);
const last = await page.evaluate(() => window.__acro.viewer.current);
await app.openFile(slowFile);
check(
  !!(await until(
    page,
    (old) => window.__acro.viewer.current !== old && !!window.__pwPage(0),
    last
  )),
  'the file opens, its pictures slow to load'
);
/** Page 1 looked at until its pictures have loaded: the markups in their
 *  place while they're awaited, and those that left it */
async function watchHeld(what) {
  const start = Date.now();
  const held = () => page.evaluate(() => ({ ...window.__pwHeld }));
  const were = new Set();
  const left = new Map();
  let most = 0;
  let looks = 0;
  let done = 0;
  while (Date.now() - start < 30000 && done < 2) {
    const a = await held();
    const { states, seen, bad } = await checkPage(0, what, {
      assert: false,
      quiet: true,
    });
    const b = await held();
    const ms = Date.now() - start;
    if (a.waiting && b.waiting) {
      looks++;
      most = Math.max(most, seen - bad.length);
    }
    for (const [label, s] of states) {
      if (s === 'ok') were.add(label);
      else if (were.has(label) && !left.has(label))
        left.set(label, `${label} (${s} at ${(ms / 1000).toFixed(1)} s)`);
    }
    if (a.loaded && !a.waiting) done++;
  }
  check(looks > 0, `${what}: looked at while pictures load`, `${looks} times`);
  // (the viewer draws a few of them a little differently)
  check(
    most >= 18,
    `${what}: markups on the screen meanwhile`,
    `${most} in place`
  );
  check(
    !left.size,
    `${what}: no markup blinks off`,
    [...left.values()].join('; ')
  );
}
await watchHeld('slow pictures, as it opens');
await checkShown(0, 'slow pictures, then');
// (drawn anew for the new size: the pictures shown stay until then)
await page.evaluate(() => {
  const v = window.__acro.viewer;
  window.__pwHeld.loaded = 0;
  v.setZoom(v.current, v.zoom(v.current) * 0.8);
});
await until(page, () => window.__pwHeld.waiting > 0);
await watchHeld('slow pictures, zoomed out');
await checkShown(0, 'slow pictures, zoomed out, then');

console.log(`\n(${Math.round((Date.now() - t0) / 1000)} s)`);
await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
