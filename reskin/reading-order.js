// The order a page's text is read in, for selecting it.
//
// PDFium numbers a page's characters in the order the file draws them, and
// the viewer selected the characters between the two ends in that order. A
// file can draw its text in any order: a page printed from a web page draws
// boxed notes, list numbers and key labels after the rest, so a drag down
// the page skipped them, and the selection jumped about as the pointer
// moved. Selection now goes by where the text is on the page: top to bottom,
// left to right, a column at a time.
//
// The characters are first put in pieces: characters drawn one after the
// other on the same line (or down the same column of upright text). Then
// the page is cut where there's an empty band across it, a row (a gap
// between lines) or a column (a gap at least about a character's height
// wide, from top to bottom), again in each part, until no cut is left; the
// pieces in a part with no cut are read line by line. Where a part can be
// cut both ways (a two-column page whose lines line up, or a table), the
// way that keeps closer to the file's own order wins, so two columns read
// one after the other and a table drawn row by row reads row by row.
//
// The functions are copied into the viewer's code as they are (see
// reskin/viewer-patches.ts: 'text selection follows the pointer'), so they
// use nothing but each other. The unit tests use them as they are too.

/** The page's reading order: rank[i] is character i's place, order[r] the
 *  character in place r (both null where it's the file's own order), and
 *  col[i] the column character i is in. Null for a page of one piece of
 *  text, or of upright text. Worked out once for each page geometry. */
export function __pwOrd(g) {
  if (!g || !g.runs || !g.runs.length) return null;
  const c = __pwOrd.c || (__pwOrd.c = new WeakMap());
  let o = c.get(g);
  if (o === undefined) {
    try {
      o = __pwReadingOrder(g);
    } catch (e) {
      o = null;
    }
    c.set(g, o);
  }
  return o;
}

/** Character i's place in the reading order */
export function __pwRank(g, i) {
  const o = __pwOrd(g);
  if (!o || !o.rank || !(i >= 0) || i >= o.rank.length) return i;
  return o.rank[i];
}

/** The character in place r of the reading order */
export function __pwAt(g, r) {
  const o = __pwOrd(g);
  if (!o || !o.order || !(r >= 0) || r >= o.order.length) return r;
  return o.order[r];
}

/** The characters from a to b (indexes; -1: the page's first or last) in
 *  reading order, as runs of consecutive indexes [from, to] */
export function __pwParts(g, a, b) {
  const last = g.runs[g.runs.length - 1];
  const n = last.charStart + last.glyphs.length;
  if (!n) return null;
  const ra = a < 0 ? 0 : __pwRank(g, a);
  const rb = b < 0 ? n - 1 : __pwRank(g, b);
  if (!(rb >= ra)) return null;
  const o = __pwOrd(g);
  if (!o || !o.order) return [[ra, rb]];
  const out = [];
  let s = o.order[ra];
  let p = s;
  for (let r = ra + 1; r <= rb; r++) {
    const i = o.order[r];
    if (i === p + 1) {
      p = i;
      continue;
    }
    out.push([s, p]);
    s = p = i;
  }
  out.push([s, p]);
  return out;
}

/** The line character i is on, as it's seen (in its column): its first
 *  and last characters in reading order, or null */
export function __pwLine(g, i) {
  const b = __pwBoxes(g);
  if (!b.n) return null;
  let k = i;
  while (k > 0 && !b.real[k]) k--;
  if (!b.real[k]) return null;
  const o = __pwOrd(g);
  const y0 = b.y[k];
  const y1 = y0 + b.h[k];
  let lo = Infinity;
  let hi = -1;
  for (let j = 0; j < b.n; j++) {
    if (!b.real[j]) continue;
    if (o && o.col[j] !== o.col[k]) continue;
    const ov = Math.min(y1, b.y[j] + b.h[j]) - Math.max(y0, b.y[j]);
    if (ov < 0.5 * Math.min(b.h[k], b.h[j])) continue;
    const r = o && o.rank ? o.rank[j] : j;
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  if (hi < 0) return null;
  return o && o.order ? [o.order[lo], o.order[hi]] : [lo, hi];
}

/** What goes between two pieces of selected text: a space when the second
 *  goes on along the same line as the first (i: the first's last
 *  character, j: the second's first), a line break otherwise */
export function __pwSep(g, i, j) {
  const b = __pwBoxes(g);
  while (i > 0 && !b.real[i]) i--;
  while (j < b.real.length - 1 && !b.real[j]) j++;
  if (!b.real[i] || !b.real[j]) return '\r\n';
  const ov =
    Math.min(b.y[i] + b.h[i], b.y[j] + b.h[j]) - Math.max(b.y[i], b.y[j]);
  return ov >= 0.5 * Math.min(b.h[i], b.h[j]) ? ' ' : '\r\n';
}

/** Each character's box (real: it has one; run: the piece of the file
 *  that draws it), worked out once for each page geometry */
export function __pwBoxes(g) {
  const c = __pwBoxes.c || (__pwBoxes.c = new WeakMap());
  let b = c.get(g);
  if (b) return b;
  const runs = g.runs;
  const lastRun = runs[runs.length - 1];
  const n = lastRun ? lastRun.charStart + lastRun.glyphs.length : 0;
  b = {
    n,
    x: new Float64Array(n),
    y: new Float64Array(n),
    w: new Float64Array(n),
    h: new Float64Array(n),
    real: new Uint8Array(n),
    run: new Int32Array(n),
  };
  for (let k0 = 0; k0 < runs.length; k0++) {
    const r = runs[k0];
    for (let k = 0; k < r.glyphs.length; k++) {
      const q = r.glyphs[k];
      const i = r.charStart + k;
      if (i >= n) continue;
      b.run[i] = k0;
      if (q.flags !== 2 && q.width > 0 && q.height > 0) {
        b.x[i] = q.x;
        b.y[i] = q.y;
        b.w[i] = q.width;
        b.h[i] = q.height;
        b.real[i] = 1;
        // A symbol from a stand-in font can have a box several lines high
        // (its font's ascent and descent): the font size's height, around
        // where it's drawn
        const fs = r.fontSize;
        if (fs > 0 && q.height > 2 * fs) {
          const mid =
            q.tightHeight > 0
              ? q.tightY + q.tightHeight / 2
              : q.y + q.height / 2;
          b.y[i] = mid - fs / 2;
          b.h[i] = fs;
        }
      }
    }
  }
  c.set(g, b);
  return b;
}

/** The highlight of the characters in parts (runs of indexes [from, to],
 *  in reading order): a box for each stretch of a line, as a text editor
 *  shows a selection */
export function __pwRects(g, parts) {
  const b = __pwBoxes(g);
  const out = [];
  let x0 = 0;
  let y0 = 0;
  let x1 = 0;
  let y1 = 0;
  let on = false;
  const push = () => {
    if (on)
      out.push({
        origin: { x: x0, y: y0 },
        size: { width: x1 - x0, height: y1 - y0 },
      });
    on = false;
  };
  for (const [a, z] of parts)
    for (let i = a; i <= z; i++) {
      if (!b.real[i]) continue;
      const gx0 = b.x[i];
      const gy0 = b.y[i];
      const gx1 = gx0 + b.w[i];
      const gy1 = gy0 + b.h[i];
      if (on) {
        const ov = Math.min(y1, gy1) - Math.max(y0, gy0);
        const h = Math.min(y1 - y0, gy1 - gy0);
        const gap = gx0 >= x1 ? gx0 - x1 : x0 >= gx1 ? x0 - gx1 : 0;
        if (ov >= 0.5 * h && gap <= 1.5 * Math.max(y1 - y0, gy1 - gy0)) {
          if (gx0 < x0) x0 = gx0;
          if (gy0 < y0) y0 = gy0;
          if (gx1 > x1) x1 = gx1;
          if (gy1 > y1) y1 = gy1;
          continue;
        }
        push();
      }
      x0 = gx0;
      y0 = gy0;
      x1 = gx1;
      y1 = gy1;
      on = true;
    }
  push();
  return out;
}

export function __pwReadingOrder(g) {
  const B = __pwBoxes(g);
  const n = B.n;
  if (n < 2) return null;
  const X = B.x;
  const Y = B.y;
  const W = B.w;
  const H = B.h;
  const real = B.real;

  // Pieces: characters drawn one after the other along a line
  const segs = [];
  let cur = null;
  let prev = -1;
  let pending = [];
  let across = 0;
  let down = 0;
  for (let i = 0; i < n; i++) {
    if (!real[i]) {
      if (cur) cur.c.push(i);
      else pending.push(i);
      continue;
    }
    let join = false;
    if (cur && prev >= 0) {
      const ly0 = Y[prev];
      const ly1 = ly0 + H[prev];
      const lx0 = X[prev];
      const lx1 = lx0 + W[prev];
      const y0 = Y[i];
      const y1 = y0 + H[i];
      const x0 = X[i];
      const x1 = x0 + W[i];
      const hm = Math.max(H[prev], H[i]);
      const vo = Math.min(ly1, y1) - Math.max(ly0, y0);
      const ho = Math.min(lx1, x1) - Math.max(lx0, x0);
      if (vo >= 0.5 * Math.min(H[prev], H[i])) {
        // along a line: on to the right, or a touch to the left (text
        // written right to left, or drawn over itself)
        const on = x0 >= lx1 - 0.25 * hm;
        if (on) join = x0 - lx1 <= 3 * hm;
        else join = lx0 - x1 <= 0.6 * hm;
        if (join) {
          across++;
          if (on) cur.fwd++;
          else cur.back++;
        }
      } else if (
        B.run[prev] === B.run[i] &&
        ho >= 0.5 * Math.min(W[prev], W[i])
      ) {
        // down (or up) a column of upright text, or an accent drawn apart
        // (in one piece of the file: list numbers drawn one under the
        // other are on lines of their own)
        const gap = y0 >= ly1 ? y0 - ly1 : ly0 >= y1 ? ly0 - y1 : 0;
        join = gap <= 0.6 * hm;
        if (join) down++;
      }
    }
    if (join) {
      cur.c.push(i);
      if (X[i] < cur.x0) cur.x0 = X[i];
      if (Y[i] < cur.y0) cur.y0 = Y[i];
      if (X[i] + W[i] > cur.x1) cur.x1 = X[i] + W[i];
      if (Y[i] + H[i] > cur.y1) cur.y1 = Y[i] + H[i];
    } else {
      cur = {
        x0: X[i],
        y0: Y[i],
        x1: X[i] + W[i],
        y1: Y[i] + H[i],
        c: pending.length ? pending.concat([i]) : [i],
        f: i,
        fwd: 0,
        back: 0,
      };
      pending = [];
      segs.push(cur);
    }
    prev = i;
  }
  if (segs.length < 2) return null;
  // Text set mostly up and down the page: the file's order
  if (down > across) return null;

  const hs = [];
  for (let i = 0; i < n; i++) if (real[i]) hs.push(H[i]);
  hs.sort((a, b) => a - b);
  const med = hs[hs.length >> 1] || 1;
  const gapX = 0.8 * med;
  const gapY = 0.1 * med;

  // Where a part is cut: at its widest empty bands across it (and any
  // nearly as wide), so a page's heading is cut from two columns below it
  // before its lines are, which would cut across both columns
  const bands = (list, lo, hi, min) => {
    const s = list.slice().sort((a, b) => a[lo] - b[lo]);
    const parts = [];
    const gaps = [];
    let part = [s[0]];
    let end = s[0][hi];
    for (let k = 1; k < s.length; k++) {
      const q = s[k];
      if (q[lo] - end > min) {
        parts.push(part);
        gaps.push(q[lo] - end);
        part = [q];
      } else part.push(q);
      if (q[hi] > end) end = q[hi];
    }
    parts.push(part);
    if (parts.length < 3) return parts;
    let widest = 0;
    for (const w of gaps) if (w > widest) widest = w;
    const at = Math.max(min, 0.75 * widest - 0.5);
    const out = [parts[0]];
    for (let k = 1; k < parts.length; k++) {
      if (gaps[k - 1] >= at) out.push(parts[k]);
      else out[out.length - 1] = out[out.length - 1].concat(parts[k]);
    }
    return out;
  };
  // How far the pieces in that order are from the file's own order
  const turns = (parts) => {
    let t = 0;
    let last = -1;
    for (const p of parts) {
      const fs = p.map((q) => q.f).sort((a, b) => a - b);
      for (const f of fs) {
        if (f < last) t++;
        last = f;
      }
    }
    return t;
  };
  // Columns with a line across the page right on top of them (or right
  // under them), with no gap to cut it off by: the lines across, the
  // columns, then any lines across under them
  const peel = (list) => {
    let L = Infinity;
    let R = -Infinity;
    for (const q of list) {
      if (q.x0 < L) L = q.x0;
      if (q.x1 > R) R = q.x1;
    }
    const width = Math.ceil(R - L);
    if (!(width > 0) || width > 20000) return null;
    const narrow = list.filter((q) => q.x1 - q.x0 < 0.6 * (R - L));
    if (narrow.length < 4) return null;
    // how many of the narrow pieces cover each point across
    const occ = new Int32Array(width + 1);
    for (const q of narrow) {
      const a = Math.max(0, Math.floor(q.x0 - L));
      const b = Math.min(width, Math.ceil(q.x1 - L));
      for (let x = a; x < b; x++) occ[x]++;
    }
    let most = 0;
    for (let x = 0; x <= width; x++) if (occ[x] > most) most = occ[x];
    // gutters: stretches inside the part that hardly any piece covers
    const low = Math.floor(0.1 * most);
    const gutters = [];
    let run = -1;
    for (let x = 0; x <= width; x++) {
      if (occ[x] <= low && x < width) {
        if (run < 0) run = x;
      } else if (run >= 0) {
        if (run > 0 && x < width && x - run >= gapX)
          gutters.push([L + run, L + x]);
        run = -1;
      }
    }
    if (!gutters.length) return null;
    const across = (q) =>
      gutters.some(([a, b]) => q.x0 < b - 0.5 && q.x1 > a + 0.5);
    const cr = list.filter(across);
    if (!cr.length || list.length - cr.length < 4) return null;
    // the bands down the part the lines across take up, and the band
    // between them with the most of the rest: the columns
    const spans = cr.map((q) => [q.y0, q.y1]).sort((a, b) => a[0] - b[0]);
    const merged = [spans[0].slice()];
    for (const [a, b] of spans.slice(1)) {
      const m = merged[merged.length - 1];
      if (a <= m[1]) m[1] = Math.max(m[1], b);
      else merged.push([a, b]);
    }
    const zones = [];
    for (let k = 0; k <= merged.length; k++)
      zones.push([
        k ? merged[k - 1][1] : -Infinity,
        k < merged.length ? merged[k][0] : Infinity,
      ]);
    const mid = (q) => (q.y0 + q.y1) / 2;
    let best = null;
    let most2 = 0;
    for (const z of zones) {
      let c = 0;
      for (const q of list)
        if (!across(q) && mid(q) > z[0] && mid(q) < z[1]) c++;
      if (c > most2) {
        most2 = c;
        best = z;
      }
    }
    if (!best || most2 < 4) return null;
    const above = list.filter((q) => mid(q) <= best[0]);
    const inside = list.filter((q) => mid(q) > best[0] && mid(q) < best[1]);
    const below = list.filter((q) => mid(q) >= best[1]);
    if (!above.length && !below.length) return null;
    return [above, inside, below].filter((p) => p.length);
  };
  // A part with no cut, read line by line
  const lines = (list) => {
    const s = list.slice().sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const ls = [];
    for (const q of s) {
      let line = null;
      for (let k = ls.length - 1; k >= 0 && k >= ls.length - 4; k--) {
        const l = ls[k];
        const ov = Math.min(l.y1, q.y1) - Math.max(l.y0, q.y0);
        if (ov >= 0.5 * Math.min(l.y1 - l.y0, q.y1 - q.y0)) {
          line = l;
          break;
        }
      }
      if (line) {
        line.s.push(q);
        if (q.y0 < line.y0) line.y0 = q.y0;
        if (q.y1 > line.y1) line.y1 = q.y1;
      } else ls.push({ y0: q.y0, y1: q.y1, s: [q] });
    }
    const out = [];
    for (const l of ls) {
      // (a line written right to left: the file's own order along it)
      let fwd = 0;
      let back = 0;
      for (const q of l.s) {
        fwd += q.fwd;
        back += q.back;
      }
      if (back > fwd) l.s.sort((a, b) => a.f - b.f);
      else l.s.sort((a, b) => a.x0 - b.x0 || a.f - b.f);
      for (const q of l.s) out.push(q);
    }
    return out;
  };
  // Whether every strip has more than one line in it
  const tallOne = (p) => {
    let a = Infinity;
    let b = -Infinity;
    let h = 0;
    for (const q of p) {
      if (q.y0 < a) a = q.y0;
      if (q.y1 > b) b = q.y1;
      if (q.y1 - q.y0 > h) h = q.y1 - q.y0;
    }
    return b - a > 1.6 * h;
  };
  const tallAll = (parts) => parts.every(tallOne);
  const order = [];
  let ncol = 0;
  const put = (q, col) => {
    q.col = col;
    order.push(q);
  };
  const cut = (list, depth, col) => {
    if (list.length === 1) {
      put(list[0], col);
      return;
    }
    if (depth > 400) {
      for (const q of lines(list)) put(q, col);
      return;
    }
    const rows = bands(list, 'y0', 'y1', gapY);
    const cols = bands(list, 'x0', 'x1', gapX);
    let parts = null;
    // (rows that are already the file's order, such as a table's rows,
    // stay rows)
    const tr0 = rows.length > 1 ? turns(rows) : -1;
    let tight = null;
    if (tr0 === 0) parts = rows;
    else if (
      // (strips side by side with hardly a gap, each one, and one after
      // the other, just as the file draws them, such as a table row's
      // cells over more than one line: the strips)
      (tight = bands(list, 'x0', 'x1', 0)).length > 1 &&
      turns(tight) === 0 &&
      tight.every((p) => turns(lines(p).map((q) => [q])) === 0)
    )
      parts = tight;
    else if (cols.length === 1) parts = peel(list);
    if (parts) {
      // (cut already)
    } else if (rows.length > 1 && cols.length > 1) {
      // Columns only where each has more than one line (a line's two ends,
      // such as a page header's, aren't columns); then whichever keeps
      // closer to the file's order (a table drawn row by row: rows)
      const tall = tallAll(cols);
      const tc = turns(cols);
      const tr = turns(rows);
      // (and two columns or more with labels beside them, such as a
      // slide's text beside a chart, when that's no further from it)
      // (three lines at least: not a page's header and footer ends)
      const many = cols.filter((p) => p.length > 2 && tallOne(p)).length >= 2;
      parts = (tall && tc < tr) || (many && tc <= tr) ? cols : rows;
    } else if (rows.length > 1) parts = rows;
    // (strips of single lines: columns or lines across, whichever keeps
    // closer to the file's order: a table row whose cells run over more
    // than one line, columns; a caption on top of a table's first row,
    // lines)
    else if (cols.length > 1)
      parts =
        tallAll(cols) || turns(cols) < turns(lines(list).map((q) => [q]))
          ? cols
          : null;
    if (!parts) {
      // (table cells with hardly a gap between them: still cells, where
      // that keeps to the file's order)
      const ls = lines(list);
      const tight = bands(list, 'x0', 'x1', 0);
      if (tight.length > 1 && turns(tight) < turns(ls.map((q) => [q]))) {
        for (const p of tight) cut(p, depth + 1, col);
        return;
      }
      for (const q of ls) put(q, col);
      return;
    }
    // (strips of a single line are places along it, not columns)
    let tall = false;
    if (parts === cols || parts === tight) {
      let top = Infinity;
      let bot = -Infinity;
      let hmax = 0;
      for (const q of list) {
        if (q.y0 < top) top = q.y0;
        if (q.y1 > bot) bot = q.y1;
        if (q.y1 - q.y0 > hmax) hmax = q.y1 - q.y0;
      }
      tall = bot - top > 1.6 * hmax;
    }
    for (const p of parts) cut(p, depth + 1, tall ? ++ncol : col);
  };
  cut(segs, 0, 0);

  const ord = new Int32Array(n);
  const rank = new Int32Array(n);
  const col = new Int32Array(n);
  let r = 0;
  let same = true;
  for (const q of order)
    for (const i of q.c) {
      if (i !== r) same = false;
      ord[r] = i;
      rank[i] = r;
      col[i] = q.col;
      r++;
    }
  if (r !== n) return null;
  return same ? { rank: null, order: null, col } : { rank, order: ord, col };
}
