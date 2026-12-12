/**
 * PDFs with markups as other PDF apps write them (drawing review and
 * comment tools): every common type with its own appearance stream, on
 * pages whose boxes aren't at the origin, cropped, turned, with a user
 * unit, at drawing sizes. Used by check-foreign-markups.mjs (and the unit
 * test of the overlay's coordinates).
 *
 * Each markup is drawn in a colour of its own, so a picture of the page
 * shows where each one is. `makeForeignMarkups()` returns the file and,
 * for each markup, its page, its /Rect and whether it should be seen.
 *
 *   node bench/foreign-markups.mjs <out.pdf>   (writes the file)
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  PDFName,
  PDFString,
  PDFHexString,
  PDFNumber,
  StandardFonts,
} = require('../../node_modules/pdf-lib');

const N = (n) => PDFName.of(n);
const S = (s) => PDFString.of(s);
const T = (s) =>
  /^[\x20-\x7e]*$/.test(s) && !/[()\\]/.test(s)
    ? PDFString.of(s)
    : PDFHexString.fromText(s);
const DATE = "D:20260412101500-04'00'";
const DATE2 = "D:20260413083000-04'00'";

/** Colours far apart, one per markup on a page */
export const PALETTE = [
  [0.9, 0.1, 0.1],
  [0.1, 0.6, 0.1],
  [0.1, 0.2, 0.9],
  [0.9, 0.5, 0],
  [0.6, 0, 0.7],
  [0, 0.6, 0.6],
  [0.85, 0.75, 0],
  [0.95, 0.2, 0.6],
  [0.4, 0.25, 0.1],
  [0.3, 0.8, 0.3],
  [0.2, 0.5, 1],
  [0.55, 0.55, 0],
  [1, 0.45, 0.4],
  [0, 0.35, 0.3],
  [0.5, 0.3, 0.9],
  [0.7, 0.2, 0.2],
];
const col = (c) => c.map((v) => +v.toFixed(3)).join(' ');
const r1 = (v) => +v.toFixed(2);

/**
 * One page's markups. `at(x, y)` places things relative to the page's
 * visible box (so the same layout works on any box); sizes are in points
 * scaled by `k` (big drawing pages get big markups, as on a real drawing)
 */
function markups(doc, page, box, { k = 1, all = true, list, tag }) {
  const ctx = doc.context;
  const helv = doc.__helv;
  let n = 0;
  const colour = () => PALETTE[n++ % PALETTE.length];
  const [bx, by, bx2, by2] = box;
  const W = bx2 - bx;
  const H = by2 - by;
  const at = (fx, fy) => [bx + fx * W, by + fy * H];
  const sz = (v) => v * k;
  const add = (dict, info) => {
    const ref = ctx.register(ctx.obj(dict));
    page.node.addAnnot(ref);
    list.push({
      page: doc.getPageCount() - 1,
      nm: dict.NM?.decodeText?.() ?? null,
      sub: dict.Subtype,
      rect: dict.Rect,
      visible: info.visible ?? true,
      color: info.color ?? null,
      opacity: info.opacity ?? 1,
      label: `${tag}: ${info.label}`,
    });
    return ref;
  };
  let nm = 0;
  const base = (sub, rect, color, o = {}) => ({
    Type: 'Annot',
    Subtype: sub,
    Rect: rect.map(r1),
    P: page.ref,
    F: o.F ?? 4,
    NM: S(`${tag}-${sub.toLowerCase()}-${++nm}`),
    M: S(DATE2),
    CreationDate: S(DATE),
    T: T(o.author ?? 'J. Okafor'),
    Subj: T(o.subj ?? sub),
    Contents: T(o.contents ?? `${sub} markup`),
    C: color,
    ...(o.ca != null ? { CA: o.ca } : {}),
  });
  /** An appearance stream whose /BBox is `bbox` (in form space) */
  const form = (bbox, ops, extra = {}, res = {}) =>
    ctx.register(
      ctx.flateStream(ops, {
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: bbox.map(r1),
        Resources: res,
        ...extra,
      })
    );
  /** The usual way: /BBox in page space, the same as /Rect (no /Matrix) */
  const apPage = (rect, ops, res) => ({ N: form(rect, ops, {}, res) });
  /** Or /BBox at the origin, drawn relative to the Rect's corner */
  const apLocal = (rect, ops, res) => ({
    N: form([0, 0, rect[2] - rect[0], rect[3] - rect[1]], ops, {}, res),
  });
  const bs = (w, extra = {}) =>
    ctx.obj({ Type: 'Border', W: w, S: 'S', ...extra });
  const pts = (arr) => arr.map((v) => r1(v)).join(' ');
  const pathOps = (p, close) => {
    let s = `${pts(p.slice(0, 2))} m `;
    for (let i = 2; i < p.length; i += 2) s += `${pts(p.slice(i, i + 2))} l `;
    return s + (close ? 'h ' : '');
  };
  const bounds = (p, pad) => {
    const xs = p.filter((_, i) => i % 2 === 0);
    const ys = p.filter((_, i) => i % 2 === 1);
    return [
      Math.min(...xs) - pad,
      Math.min(...ys) - pad,
      Math.max(...xs) + pad,
      Math.max(...ys) + pad,
    ];
  };
  const measure = (unit) =>
    ctx.obj({
      Type: 'Measure',
      Subtype: 'RL',
      R: T(`1 in = 10 ${unit}`),
      X: [
        ctx.obj({
          Type: 'NumberFormat',
          U: T(unit),
          C: 10 / 72,
          D: 100,
          F: N('D'),
        }),
      ],
      D: [
        ctx.obj({ Type: 'NumberFormat', U: T(unit), C: 1, D: 100, F: N('D') }),
      ],
      A: [
        ctx.obj({
          Type: 'NumberFormat',
          U: T(`sq ${unit}`),
          C: 1,
          D: 100,
          F: N('D'),
        }),
      ],
    });

  /* Ink: a freehand cloud-ish scribble, thick ------------------------ */
  {
    const c = colour();
    const [x, y] = at(0.08, 0.72);
    const stroke = [];
    for (let i = 0; i <= 24; i++)
      stroke.push(x + sz(i * 6), y + sz(18 * Math.sin(i / 2.5)));
    const w = sz(4);
    const rect = bounds(stroke, w);
    add(
      {
        ...base('Ink', rect, c, { subj: 'Pen' }),
        InkList: [stroke.map(r1)],
        BS: bs(w),
        AP: apPage(rect, `${col(c)} RG ${r1(w)} w 1 J 1 j ${pathOps(stroke)}S`),
      },
      { color: c, label: 'Ink (freehand)' }
    );
  }
  /* Square, filled ------------------------------------------------------ */
  {
    const c = colour();
    const [x, y] = at(0.36, 0.7);
    const w = sz(3);
    const rect = [x, y, x + sz(110), y + sz(60)];
    const i = w / 2;
    add(
      {
        ...base('Square', rect, c, { subj: 'Rectangle' }),
        IC: c,
        BS: bs(w),
        AP: apPage(
          rect,
          `${col(c)} RG ${col(c)} rg ${r1(w)} w ${r1(rect[0] + i)} ${r1(rect[1] + i)} ${r1(rect[2] - rect[0] - w)} ${r1(rect[3] - rect[1] - w)} re B`
        ),
      },
      { color: c, label: 'Square' }
    );
  }
  /* Circle, filled ------------------------------------------------------ */
  {
    const c = colour();
    const [x, y] = at(0.62, 0.7);
    const rect = [x, y, x + sz(80), y + sz(60)];
    const cx = (rect[0] + rect[2]) / 2;
    const cy = (rect[1] + rect[3]) / 2;
    const rx = (rect[2] - rect[0]) / 2 - 1;
    const ry = (rect[3] - rect[1]) / 2 - 1;
    const kx = rx * 0.5523;
    const ky = ry * 0.5523;
    const e = `${r1(cx + rx)} ${r1(cy)} m ${r1(cx + rx)} ${r1(cy + ky)} ${r1(cx + kx)} ${r1(cy + ry)} ${r1(cx)} ${r1(cy + ry)} c ${r1(cx - kx)} ${r1(cy + ry)} ${r1(cx - rx)} ${r1(cy + ky)} ${r1(cx - rx)} ${r1(cy)} c ${r1(cx - rx)} ${r1(cy - ky)} ${r1(cx - kx)} ${r1(cy - ry)} ${r1(cx)} ${r1(cy - ry)} c ${r1(cx + kx)} ${r1(cy - ry)} ${r1(cx + rx)} ${r1(cy - ky)} ${r1(cx + rx)} ${r1(cy)} c h`;
    add(
      {
        ...base('Circle', rect, c, { subj: 'Ellipse' }),
        IC: c,
        BS: bs(2),
        AP: apPage(rect, `${col(c)} RG ${col(c)} rg 2 w ${e} B`),
      },
      { color: c, label: 'Circle' }
    );
  }
  /* Line with arrow heads ---------------------------------------------- */
  {
    const c = colour();
    const [x, y] = at(0.08, 0.55);
    const L = [x, y, x + sz(160), y + sz(30)];
    const w = sz(4);
    const rect = bounds(L, sz(12));
    add(
      {
        ...base('Line', rect, c, { subj: 'Arrow' }),
        L: L.map(r1),
        LE: [N('None'), N('OpenArrow')],
        BS: bs(w),
        AP: apPage(rect, `${col(c)} RG ${r1(w)} w 1 J ${pathOps(L)}S`),
      },
      { color: c, label: 'Line (arrow)' }
    );
  }
  if (all) {
    /* Line dimension with a scale (a measurement) ---------------------- */
    const c = colour();
    const [x, y] = at(0.45, 0.55);
    const L = [x, y, x + sz(150), y];
    const w = sz(3);
    const rect = [x - sz(4), y - sz(4), x + sz(154), y + sz(24)];
    add(
      {
        ...base('Line', rect, c, {
          subj: 'Length Measurement',
          contents: '20.83 ft',
        }),
        L: L.map(r1),
        LE: [N('ClosedArrow'), N('ClosedArrow')],
        IT: N('LineDimension'),
        LL: sz(10),
        Cap: true,
        CP: N('Top'),
        Measure: measure('ft'),
        BS: bs(w),
        AP: apPage(
          rect,
          `${col(c)} RG ${col(c)} rg ${r1(w)} w ${r1(x)} ${r1(y + sz(10))} m ${r1(x + sz(150))} ${r1(y + sz(10))} l S ${r1(x)} ${r1(y)} m ${r1(x)} ${r1(y + sz(16))} l S ${r1(x + sz(150))} ${r1(y)} m ${r1(x + sz(150))} ${r1(y + sz(16))} l S`
        ),
      },
      { color: c, label: 'Line dimension (measure)' }
    );
  }
  /* PolyLine ------------------------------------------------------------ */
  {
    const c = colour();
    const [x, y] = at(0.08, 0.38);
    const V = [
      x,
      y,
      x + sz(40),
      y + sz(50),
      x + sz(80),
      y,
      x + sz(120),
      y + sz(50),
    ];
    const w = sz(4);
    const rect = bounds(V, w);
    add(
      {
        ...base('PolyLine', rect, c, { subj: 'Polyline' }),
        Vertices: V.map(r1),
        BS: bs(w),
        AP: apPage(rect, `${col(c)} RG ${r1(w)} w 1 j ${pathOps(V)}S`),
      },
      { color: c, label: 'PolyLine' }
    );
  }
  /* Polygon (a revision cloud: /BE /S /C), filled ----------------------- */
  {
    const c = colour();
    const [x, y] = at(0.4, 0.36);
    const V = [
      x,
      y,
      x + sz(100),
      y,
      x + sz(120),
      y + sz(60),
      x + sz(20),
      y + sz(70),
    ];
    const rect = bounds(V, sz(6));
    add(
      {
        ...base('Polygon', rect, c, { subj: 'Cloud' }),
        Vertices: V.map(r1),
        IC: c,
        BE: ctx.obj({ S: N('C'), I: 1 }),
        BS: bs(2),
        AP: apPage(rect, `${col(c)} RG ${col(c)} rg 2 w ${pathOps(V, true)}B`),
      },
      { color: c, label: 'Polygon (cloud)' }
    );
  }
  if (all) {
    /* Area measurement: PolygonDimension ------------------------------ */
    const c = colour();
    const [x, y] = at(0.68, 0.36);
    const V = [x, y, x + sz(70), y, x + sz(70), y + sz(55), x, y + sz(55)];
    const rect = bounds(V, sz(5));
    add(
      {
        ...base('Polygon', rect, c, {
          subj: 'Area Measurement',
          contents: '32.1 sq ft',
        }),
        Vertices: V.map(r1),
        IT: N('PolygonDimension'),
        Measure: measure('ft'),
        IC: c,
        CA: 1,
        BS: bs(2),
        AP: apPage(rect, `${col(c)} RG ${col(c)} rg 2 w ${pathOps(V, true)}B`),
      },
      { color: c, label: 'Polygon dimension (area)' }
    );
    /* Perimeter measurement: PolyLineDimension ------------------------ */
    const c2 = colour();
    const [px, py] = at(0.08, 0.22);
    const P = [px, py, px + sz(60), py + sz(30), px + sz(130), py + sz(5)];
    const w = sz(4);
    const r2 = bounds(P, w);
    add(
      {
        ...base('PolyLine', r2, c2, {
          subj: 'Perimeter Measurement',
          contents: '19.2 ft',
        }),
        Vertices: P.map(r1),
        IT: N('PolyLineDimension'),
        Measure: measure('ft'),
        BS: bs(w),
        AP: apPage(r2, `${col(c2)} RG ${r1(w)} w ${pathOps(P)}S`),
      },
      { color: c2, label: 'PolyLine dimension (perimeter)' }
    );
  }
  /* FreeText, boxed, filled ---------------------------------------------- */
  {
    const c = colour();
    const [x, y] = at(0.4, 0.2);
    const rect = [x, y, x + sz(150), y + sz(36)];
    const fs = sz(14);
    add(
      {
        ...base('FreeText', rect, c, {
          subj: 'Text Box',
          contents: 'Check this detail',
        }),
        DA: S(`0 0 0 rg /Helv ${r1(fs)} Tf`),
        DS: S(`font: Helvetica ${r1(fs)}pt; color: #000000`),
        RC: T(
          `<?xml version="1.0"?><body xmlns="http://www.w3.org/1999/xhtml" xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/" xfa:APIVersion="Paper:1.0" xfa:spec="2.0.2"><p>Check this detail</p></body>`
        ),
        Q: 0,
        BS: bs(1),
        AP: apPage(
          rect,
          `${col(c)} rg ${pts(rect.slice(0, 2))} ${r1(rect[2] - rect[0])} ${r1(rect[3] - rect[1])} re f 0 0 0 rg BT /Helv ${r1(fs)} Tf ${r1(rect[0] + 4)} ${r1(rect[1] + sz(12))} Td (Check this detail) Tj ET`,
          { Font: { Helv: helv } }
        ),
      },
      { color: c, label: 'FreeText' }
    );
  }
  if (all) {
    /* FreeTextCallout with /CL ---------------------------------------- */
    const c = colour();
    const [x, y] = at(0.66, 0.16);
    const box = [x + sz(40), y + sz(40), x + sz(170), y + sz(70)];
    const CL = [x, y, x + sz(20), y + sz(55), box[0], y + sz(55)];
    const rect = [x - sz(8), y - sz(8), box[2], box[3]];
    const w = sz(2);
    add(
      {
        ...base('FreeText', rect, c, { subj: 'Callout', contents: 'Revise' }),
        IT: N('FreeTextCallout'),
        CL: CL.map(r1),
        LE: N('OpenArrow'),
        RD: [box[0] - rect[0], box[1] - rect[1], 0, 0].map(r1),
        DA: S(`0 0 0 rg /Helv ${r1(sz(14))} Tf`),
        BS: bs(w),
        AP: apPage(
          rect,
          `${col(c)} rg ${pts(box.slice(0, 2))} ${r1(box[2] - box[0])} ${r1(box[3] - box[1])} re f ${col(c)} RG ${r1(w * 2)} w ${pathOps(CL)}S 0 0 0 rg BT /Helv ${r1(sz(14))} Tf ${r1(box[0] + 4)} ${r1(box[1] + sz(9))} Td (Revise) Tj ET`,
          { Font: { Helv: helv } }
        ),
      },
      { color: c, label: 'FreeText callout' }
    );
    /* FreeTextTypewriter: text only, no box --------------------------- */
    const c2 = colour();
    const [tx, ty] = at(0.08, 0.1);
    const fs = sz(20);
    const r2 = [tx, ty, tx + sz(150), ty + sz(26)];
    add(
      {
        ...base('FreeText', r2, c2, { subj: 'Typewriter', contents: 'WWWWWW' }),
        IT: N('FreeTextTypewriter'),
        DA: S(`${col(c2)} rg /Helv ${r1(fs)} Tf`),
        BS: bs(0),
        AP: apPage(
          r2,
          `${col(c2)} rg BT /Helv ${r1(fs)} Tf ${r1(tx + 2)} ${r1(ty + sz(6))} Td (WWWWWW) Tj ET`,
          { Font: { HelvB: doc.__helvB, Helv: doc.__helvB } }
        ),
      },
      { color: c2, label: 'FreeText typewriter' }
    );
  }
  /* Stamp with a custom appearance (BBox at the origin, scaled to Rect) - */
  {
    const c = colour();
    const [x, y] = at(0.08, 0.86);
    const rect = [x, y, x + sz(120), y + sz(40)];
    // (drawn at 240 × 80 and scaled into the Rect, as stamps are)
    const N_ = form(
      [0, 0, 240, 80],
      `${col(c)} RG ${col(c)} rg 8 w 4 4 232 72 re S 20 20 200 40 re f`
    );
    add(
      {
        ...base('Stamp', rect, c, { subj: 'Approved', contents: 'Approved' }),
        Name: N('Approved'),
        AP: { N: N_ },
      },
      { color: c, label: 'Stamp (custom picture)' }
    );
  }
  if (all) {
    /* An appearance whose /BBox and /Matrix don't match /Rect --------- */
    const c = colour();
    const [x, y] = at(0.4, 0.86);
    const rect = [x, y, x + sz(100), y + sz(40)];
    // (BBox 0..50 × 0..20 drawn turned upside down by its Matrix: PDF's
    // algorithm maps the transformed box onto Rect)
    const N_ = form(
      [0, 0, 50, 20],
      `${col(c)} rg 0 0 50 20 re f 1 1 1 rg 0 0 10 20 re f`,
      {
        Matrix: [-1, 0, 0, -1, 50, 20],
      }
    );
    add(
      {
        ...base('Square', rect, c, { subj: 'Rectangle (mapped)' }),
        IC: c,
        BS: bs(0),
        AP: { N: N_ },
      },
      { color: c, label: 'Square, /BBox + /Matrix ≠ /Rect' }
    );
    /* Caret ------------------------------------------------------------ */
    const c2 = colour();
    const [cx, cy] = at(0.66, 0.86);
    const r2 = [cx, cy, cx + sz(24), cy + sz(24)];
    add(
      {
        ...base('Caret', r2, c2, {
          subj: 'Inserted Text',
          contents: 'insert "the"',
        }),
        Sy: N('P'),
        AP: apLocal(
          r2,
          `${col(c2)} rg 0 0 m ${r1(sz(12))} ${r1(sz(24))} l ${r1(sz(24))} 0 l h f`
        ),
      },
      { color: c2, label: 'Caret' }
    );
    /* Highlight with a comment, and a reply to it, and a grouped one - */
    const c3 = colour();
    const [hx, hy] = at(0.4, 0.06);
    const hw = sz(120);
    const hh = sz(16);
    const hr = [hx, hy, hx + hw, hy + hh];
    const gs = ctx.obj({
      GS0: ctx.obj({ Type: 'ExtGState', BM: N('Multiply') }),
    });
    const hl = add(
      {
        ...base('Highlight', hr, c3, {
          subj: 'Highlight',
          contents: 'Is this right?',
        }),
        QuadPoints: [hx, hy + hh, hx + hw, hy + hh, hx, hy, hx + hw, hy].map(
          r1
        ),
        AP: apPage(
          hr,
          `/GS0 gs ${col(c3)} rg ${pts(hr.slice(0, 2))} ${r1(hw)} ${r1(hh)} re f`,
          {
            ExtGState: gs,
          }
        ),
      },
      { color: c3, label: 'Highlight' }
    );
    const popup = ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Popup',
        Rect: [hr[2], hr[1], hr[2] + 180, hr[1] + 100].map(r1),
        Parent: hl,
        Open: false,
        F: 28,
      })
    );
    ctx.lookup(hl).set(N('Popup'), popup);
    page.node.addAnnot(popup);
    const reply = ctx.register(
      ctx.obj({
        ...base('Text', hr, [1, 1, 0], {
          contents: 'Yes, see sheet A-201.',
          author: 'M. Ruiz',
        }),
        Name: N('Comment'),
        IRT: hl,
        RT: N('R'),
        F: 28,
      })
    );
    page.node.addAnnot(reply);
    // (a member of a group: /RT /Group, drawn by itself)
    const c4 = colour();
    const ux = hx + hw + sz(10);
    const ur = [ux, hy, ux + sz(60), hy + sz(16)];
    add(
      {
        ...base('Underline', ur, c4, { subj: 'Underline' }),
        QuadPoints: [
          ux,
          hy + sz(16),
          ux + sz(60),
          hy + sz(16),
          ux,
          hy,
          ux + sz(60),
          hy,
        ].map(r1),
        IRT: hl,
        RT: N('Group'),
        AP: apPage(
          ur,
          `${col(c4)} RG ${r1(sz(3))} w ${r1(ux)} ${r1(hy + sz(2))} m ${r1(ux + sz(60))} ${r1(hy + sz(2))} l S`
        ),
      },
      { color: c4, label: 'Underline (grouped)' }
    );
    /* A note with its popup ------------------------------------------- */
    const [nx, ny] = at(0.9, 0.9);
    const nr = [nx, ny, nx + 20, ny + 20];
    const note = ctx.register(
      ctx.obj({
        ...base('Text', nr, [1, 0.85, 0.2], { contents: 'General note' }),
        Name: N('Comment'),
        F: 28,
        AP: { N: form([0, 0, 20, 20], '1 0.85 0.2 rg 0 0 20 20 re f') },
      })
    );
    const np = ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Popup',
        Rect: [nx - 200, ny - 120, nx, ny].map(r1),
        Parent: note,
        Open: false,
        F: 28,
      })
    );
    ctx.lookup(note).set(N('Popup'), np);
    page.node.addAnnot(note);
    page.node.addAnnot(np);
    /* Hidden and NoView markups: not to be seen ----------------------- */
    for (const [F, what] of [
      [2 | 4, 'Hidden'],
      [32 | 4, 'NoView'],
    ]) {
      const ch = [0.2, 0.2, 0.2];
      const [qx, qy] = at(
        what === 'Hidden' ? 0.88 : 0.88,
        what === 'Hidden' ? 0.6 : 0.5
      );
      const qr = [qx, qy, qx + sz(40), qy + sz(30)];
      add(
        {
          ...base('Square', qr, ch, { F, subj: what }),
          IC: ch,
          AP: apPage(
            qr,
            `${col(ch)} rg ${pts(qr.slice(0, 2))} ${r1(sz(40))} ${r1(sz(30))} re f`
          ),
        },
        { color: ch, visible: false, label: `Square (${what})` }
      );
    }
    /* ReadOnly + Locked, semi-transparent (/CA) ----------------------- */
    const c5 = colour();
    const [ox, oy] = at(0.88, 0.25);
    const or = [ox, oy, ox + sz(40), oy + sz(40)];
    add(
      {
        ...base('Square', or, c5, { F: 4 | 64 | 128, ca: 0.5, subj: 'Locked' }),
        IC: c5,
        AP: apPage(
          or,
          `/G0 gs ${col(c5)} rg ${pts(or.slice(0, 2))} ${r1(sz(40))} ${r1(sz(40))} re f`,
          {
            ExtGState: { G0: ctx.obj({ Type: 'ExtGState', CA: 0.5, ca: 0.5 }) },
          }
        ),
      },
      { color: c5, opacity: 0.5, label: 'Square (read-only, locked, 50%)' }
    );
    /* Markups in a layer (optional content): one on, one off ---------- */
    for (const on of [true, false]) {
      const cl = on ? colour() : [0.2, 0.2, 0.2];
      const [lx, ly] = at(0.88, on ? 0.12 : 0.02);
      const lr = [lx, ly, lx + sz(40), ly + sz(24)];
      add(
        {
          ...base('Square', lr, cl, { subj: on ? 'Layer on' : 'Layer off' }),
          IC: cl,
          OC: on ? doc.__ocOn : doc.__ocOff,
          AP: apPage(
            lr,
            `${col(cl)} rg ${pts(lr.slice(0, 2))} ${r1(sz(40))} ${r1(sz(24))} re f`
          ),
        },
        // (a layer that's off: PDFium draws its markups all the same, as
        // the viewer does; not checked)
        {
          color: cl,
          visible: on ? true : null,
          label: `Square (layer ${on ? 'on' : 'off'})`,
        }
      );
    }
  }
  /* Ink with no appearance stream at all ------------------------------- */
  {
    const c = colour();
    const [x, y] = at(0.66, 0.55);
    const stroke = [
      x,
      y,
      x + sz(30),
      y + sz(30),
      x + sz(60),
      y,
      x + sz(90),
      y + sz(30),
    ];
    const w = sz(5);
    const rect = bounds(stroke, w);
    add(
      {
        ...base('Ink', rect, c, { subj: 'Pen (no picture)' }),
        InkList: [stroke.map(r1)],
        BS: bs(w),
      },
      { color: c, label: 'Ink without /AP' }
    );
  }
}

/** The PDF and what's in it */
export async function makeForeignMarkups() {
  const doc = await PDFDocument.create();
  doc.setTitle('Markups from other PDF apps');
  doc.setProducer('Paperwing bench');
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const helvB = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.__helv = helv.ref;
  doc.__helvB = helvB.ref;
  const ctx = doc.context;
  // Two layers: "Markups" on, "Old markups" off
  doc.__ocOn = ctx.register(ctx.obj({ Type: 'OCG', Name: T('Markups') }));
  doc.__ocOff = ctx.register(ctx.obj({ Type: 'OCG', Name: T('Old markups') }));
  doc.catalog.set(
    N('OCProperties'),
    ctx.obj({
      OCGs: [doc.__ocOn, doc.__ocOff],
      D: ctx.obj({
        Order: [doc.__ocOn, doc.__ocOff],
        ON: [doc.__ocOn],
        OFF: [doc.__ocOff],
      }),
    })
  );
  const list = [];
  const pages = [];
  /** A page: its MediaBox, optional CropBox, Rotate and UserUnit */
  const pageWith = ({
    media,
    crop,
    rotate,
    unit,
    k = 1,
    all = false,
    tag,
    title,
  }) => {
    const p = doc.addPage([media[2] - media[0], media[3] - media[1]]);
    p.node.set(N('MediaBox'), ctx.obj(media));
    if (crop) p.node.set(N('CropBox'), ctx.obj(crop));
    if (rotate) p.node.set(N('Rotate'), PDFNumber.of(rotate));
    if (unit) p.node.set(N('UserUnit'), PDFNumber.of(unit));
    const box = crop ?? media;
    pages.push({ box, rotate: rotate ?? 0, tag });
    // A title block and a grid, as on a drawing
    const W = box[2] - box[0];
    const H = box[3] - box[1];
    let ops = `q 0.75 0.75 0.75 RG ${r1(k * 0.5)} w `;
    for (let i = 1; i < 10; i++)
      ops += `${r1(box[0] + (W * i) / 10)} ${r1(box[1])} m ${r1(box[0] + (W * i) / 10)} ${r1(box[3])} l `;
    for (let i = 1; i < 10; i++)
      ops += `${r1(box[0])} ${r1(box[1] + (H * i) / 10)} m ${r1(box[2])} ${r1(box[1] + (H * i) / 10)} l `;
    ops += `S Q BT /F1 ${r1(14 * k)} Tf ${r1(box[0] + W * 0.4)} ${r1(box[1] + H * 0.96)} Td (${title}) Tj ET`;
    const content = ctx.register(ctx.flateStream(ops));
    p.node.set(N('Contents'), content);
    p.node.set(N('Resources'), ctx.obj({ Font: { F1: helv.ref } }));
    markups(doc, p, box, { k, all, list, tag });
    return p;
  };
  // (first: the page shown as the file opens)
  pageWith({
    media: [500, 500, 2228, 1724],
    crop: [700, 650, 2028, 1574],
    k: 2,
    all: true,
    tag: 'crop',
    title: 'MediaBox at 500 500, CropBox inside it',
  });
  pageWith({
    media: [0, 0, 612, 792],
    all: true,
    tag: 'p1',
    title: 'Letter, every markup',
  });
  pageWith({
    media: [0, 0, 2384, 1684],
    k: 3,
    all: true,
    tag: 'a1',
    title: 'A1 drawing',
  });
  pageWith({
    media: [-100, -50, 1628, 1174],
    k: 2,
    tag: 'neg',
    title: 'MediaBox below the origin',
  });
  pageWith({
    media: [0, 0, 1224, 792],
    rotate: 90,
    k: 1.5,
    all: true,
    tag: 'r90',
    title: 'Turned 90',
  });
  pageWith({
    media: [0, 0, 1224, 792],
    rotate: 180,
    k: 1.5,
    tag: 'r180',
    title: 'Turned 180',
  });
  pageWith({
    media: [100, 200, 1324, 992],
    crop: [150, 230, 1274, 962],
    rotate: 270,
    k: 1.5,
    tag: 'r270',
    title: 'Turned 270, boxes offset',
  });
  pageWith({
    media: [0, 0, 1296, 864],
    unit: 2,
    k: 1.5,
    tag: 'uu',
    title: 'UserUnit 2 (36 x 24 in)',
  });
  pageWith({ media: [0, 0, 3370, 2384], k: 4, tag: 'a0', title: 'A0 drawing' });
  return { bytes: await doc.save(), markups: list, pages };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const out = process.argv[2] || 'foreign-markups.pdf';
  const { bytes, markups: m } = await makeForeignMarkups();
  writeFileSync(out, bytes);
  console.log(`${out}: ${bytes.length} bytes, ${m.length} markups`);
}
