/**
 * Runs inside the generator's hidden painter window (Chromium canvas).
 * Draws procedural "photos", logos, textures and scanned pages, and hands
 * them back as data URLs. Everything is seeded so reruns match.
 */
(() => {
  function rng(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
    return next;
  }

  const canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

  /** Adds per-pixel noise (amount 0..255) */
  function noise(ctx, w, h, amount, r, mono = true) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (r() - 0.5) * amount;
      if (mono) {
        d[i] += n;
        d[i + 1] += n;
        d[i + 2] += n;
      } else {
        d[i] += (r() - 0.5) * amount;
        d[i + 1] += (r() - 0.5) * amount;
        d[i + 2] += (r() - 0.5) * amount;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** A landscape "photo": sky, sun, layered hills, trees, water, grain */
  function photo({ w, h, seed, quality = 0.9, grain = 18, type = 'jpeg' }) {
    const r = rng(seed);
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    const hue = r.int(0, 360);
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
    sky.addColorStop(0, hsl(hue, 60, 35 + r() * 20));
    sky.addColorStop(1, hsl((hue + 40) % 360, 70, 70 + r() * 15));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // sun
    const sx = w * (0.15 + r() * 0.7);
    const sy = h * (0.15 + r() * 0.3);
    const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, w * 0.25);
    sun.addColorStop(0, 'rgba(255,250,220,0.95)');
    sun.addColorStop(0.1, 'rgba(255,230,160,0.8)');
    sun.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    // clouds
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.08 + r() * 0.15})`;
      ctx.beginPath();
      ctx.ellipse(
        r() * w,
        r() * h * 0.4,
        w * (0.05 + r() * 0.15),
        h * (0.01 + r() * 0.04),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    // hills
    const layers = 4 + r.int(0, 2);
    for (let l = 0; l < layers; l++) {
      const base = h * (0.45 + (l / layers) * 0.45);
      ctx.fillStyle = hsl(
        (hue + 90 + l * 12) % 360,
        30 + l * 8,
        45 - l * 7 + r() * 5
      );
      ctx.beginPath();
      ctx.moveTo(0, h);
      let y = base;
      for (let x = 0; x <= w; x += w / 60) {
        y += (r() - 0.5) * h * 0.04;
        y = Math.min(Math.max(y, base - h * 0.15), base + h * 0.1);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    // trees
    const trees = 20 + r.int(0, 40);
    for (let i = 0; i < trees; i++) {
      const tx = r() * w;
      const ty = h * (0.65 + r() * 0.35);
      const th = h * (0.04 + r() * 0.1);
      ctx.fillStyle = hsl(110 + r.int(0, 40), 40, 15 + r() * 15);
      ctx.beginPath();
      ctx.moveTo(tx, ty - th);
      ctx.lineTo(tx - th * 0.3, ty);
      ctx.lineTo(tx + th * 0.3, ty);
      ctx.closePath();
      ctx.fill();
    }
    // lake reflection
    if (r() < 0.5) {
      ctx.fillStyle = 'rgba(120,170,220,0.35)';
      ctx.fillRect(0, h * 0.85, w, h * 0.15);
    }
    if (grain) noise(ctx, w, h, grain, r, false);
    return c.toDataURL(`image/${type}`, quality);
  }

  /** A logo mark with transparent background (PNG) */
  function logo({ w, h, seed, text = 'ACME' }) {
    const r = rng(seed);
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    const hue = r.int(0, 360);
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, hsl(hue, 70, 45, 0.95));
    g.addColorStop(1, hsl((hue + 60) % 360, 70, 55, 0.6));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h / 2, h / 2, h * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(h * 0.3, h * 0.65);
    ctx.lineTo(h * 0.5, h * 0.28);
    ctx.lineTo(h * 0.7, h * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hsl(hue, 50, 25, 1);
    ctx.font = `bold ${Math.round(h * 0.42)}px Segoe UI, Arial`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, h * 1.05, h / 2);
    // soft shadow ring with partial alpha
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = h * 0.03;
    ctx.beginPath();
    ctx.arc(h / 2, h / 2, h * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    return c.toDataURL('image/png');
  }

  /** Abstract pattern (PNG or JPEG), useful for many distinct images */
  function pattern({ w, h, seed, type = 'png', quality = 0.85 }) {
    const r = rng(seed);
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = hsl(r.int(0, 360), 30, 92);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = hsl(r.int(0, 360), 60, 50, 0.3 + r() * 0.5);
      const s = r() * w * 0.3;
      if (r() < 0.5) ctx.fillRect(r() * w, r() * h, s, s * (0.3 + r()));
      else {
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, s / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return c.toDataURL(`image/${type}`, quality);
  }

  /** Lays out blocks of text like a printed page; returns the lines drawn */
  function layoutPage(ctx, W, H, dpi, blocks) {
    const px = (pt) => (pt * dpi) / 72;
    const margin = dpi * 0.9;
    let y = margin;
    const lines = [];
    const wrap = (text, font, maxW) => {
      ctx.font = font;
      const words = text.split(/\s+/);
      const out = [];
      let line = '';
      for (const word of words) {
        const t = line ? line + ' ' + word : word;
        if (ctx.measureText(t).width > maxW && line) {
          out.push(line);
          line = word;
        } else line = t;
      }
      if (line) out.push(line);
      return out;
    };
    for (const b of blocks) {
      const family = b.font || 'Times New Roman';
      const size = px(
        b.size || (b.type === 'h1' ? 20 : b.type === 'h2' ? 14 : 11)
      );
      const weight =
        b.type === 'h1' || b.type === 'h2' || b.bold ? 'bold ' : '';
      const font = `${b.italic ? 'italic ' : ''}${weight}${size}px ${family}`;
      ctx.fillStyle = b.color || '#111';
      if (b.type === 'space') {
        y += px(b.size || 12);
        continue;
      }
      if (b.type === 'rule') {
        ctx.fillRect(margin, y, W - 2 * margin, Math.max(1, dpi / 100));
        y += px(8);
        continue;
      }
      if (b.type === 'table') {
        const cols = b.rows[0].length;
        const colW = (W - 2 * margin) / cols;
        const rowH = px(18);
        ctx.strokeStyle = '#222';
        ctx.lineWidth = Math.max(1, dpi / 110);
        b.rows.forEach((row, ri) => {
          row.forEach((cell, ci) => {
            const x = margin + ci * colW;
            ctx.strokeRect(x, y, colW, rowH);
            ctx.font = `${ri === 0 ? 'bold ' : ''}${px(10)}px ${family}`;
            ctx.fillText(String(cell), x + px(4), y + rowH * 0.7);
            lines.push({
              text: String(cell),
              x: x + px(4),
              y: y + rowH * 0.7,
              size: px(10),
              font: ctx.font,
            });
          });
          y += rowH;
        });
        y += px(10);
        continue;
      }
      if (b.type === 'field') {
        // "Label: ______" with optional handwriting on the line
        ctx.font = `${px(11)}px ${family}`;
        ctx.fillText(b.label, margin, y + px(12));
        lines.push({
          text: b.label,
          x: margin,
          y: y + px(12),
          size: px(11),
          font: ctx.font,
        });
        const lx = margin + ctx.measureText(b.label).width + px(6);
        ctx.fillRect(lx, y + px(14), W - margin - lx, Math.max(1, dpi / 120));
        if (b.value) {
          ctx.save();
          ctx.fillStyle = '#1a2a8a';
          ctx.font = `${px(15)}px ${b.hand || 'Ink Free'}, Segoe Print, cursive`;
          ctx.translate(lx + px(10), y + px(11));
          ctx.rotate(-0.01);
          ctx.fillText(b.value, 0, 0);
          ctx.restore();
        }
        y += px(26);
        continue;
      }
      if (b.type === 'checkbox') {
        const s = px(10);
        ctx.strokeStyle = '#111';
        ctx.lineWidth = Math.max(1, dpi / 110);
        ctx.strokeRect(margin, y, s, s);
        if (b.checked) {
          ctx.save();
          ctx.strokeStyle = '#1a2a8a';
          ctx.lineWidth = px(1.6);
          ctx.beginPath();
          ctx.moveTo(margin + s * 0.15, y + s * 0.5);
          ctx.lineTo(margin + s * 0.4, y + s * 0.85);
          ctx.lineTo(margin + s * 1.1, y - s * 0.2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.font = `${px(11)}px ${family}`;
        ctx.fillText(b.label, margin + s * 1.8, y + s * 0.9);
        lines.push({
          text: b.label,
          x: margin + s * 1.8,
          y: y + s * 0.9,
          size: px(11),
          font: ctx.font,
        });
        y += px(18);
        continue;
      }
      const maxW = W - 2 * margin - (b.indent ? px(b.indent) : 0);
      const lh = size * (b.leading || 1.32);
      const x0 = margin + (b.indent ? px(b.indent) : 0);
      for (const line of wrap(b.text, font, maxW)) {
        y += lh;
        if (y > H - margin * 0.6) break;
        ctx.font = font;
        let x = x0;
        if (b.align === 'center') x = (W - ctx.measureText(line).width) / 2;
        if (b.align === 'right') x = W - margin - ctx.measureText(line).width;
        ctx.fillText(line, x, y);
        lines.push({ text: line, x, y, size, font });
      }
      y += lh * (b.after ?? 0.5);
    }
    return lines;
  }

  /**
   * A scanned page: the text drawn at dpi, then paper tone, skew, blur,
   * contrast, noise, stains, punch holes and a scanner edge shadow.
   * rotate: 0 | 90 | 180 | 270 turns the whole sheet (90/270 give a
   * landscape image of a portrait page).
   */
  function scan(o) {
    const r = rng(o.seed || 1);
    const dpi = o.dpi || 200;
    const W = Math.round((o.widthIn || 8.5) * dpi);
    const H = Math.round((o.heightIn || 11) * dpi);
    const page = canvas(W, H);
    const pctx = page.getContext('2d');
    pctx.fillStyle = '#fff';
    pctx.fillRect(0, 0, W, H);
    const lines = layoutPage(pctx, W, H, dpi, o.blocks || []);

    const rot = o.rotate || 0;
    const outW = rot === 90 || rot === 270 ? H : W;
    const outH = rot === 90 || rot === 270 ? W : H;
    const out = canvas(outW, outH);
    const ctx = out.getContext('2d');
    ctx.fillStyle = o.paper || '#f7f5ef';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate(((rot + (o.skew || 0)) * Math.PI) / 180);
    const filters = [];
    if (o.blur) filters.push(`blur(${o.blur}px)`);
    if (o.contrast) filters.push(`contrast(${o.contrast})`);
    if (o.brightness) filters.push(`brightness(${o.brightness})`);
    if (filters.length) ctx.filter = filters.join(' ');
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(page, -W / 2, -H / 2);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';

    if (o.stains) {
      for (let i = 0; i < o.stains; i++) {
        const sx = r() * outW;
        const sy = r() * outH;
        const rad = dpi * (0.3 + r() * 0.8);
        const g = ctx.createRadialGradient(sx, sy, rad * 0.6, sx, sy, rad);
        g.addColorStop(0, 'rgba(150,110,60,0.05)');
        g.addColorStop(0.9, 'rgba(140,100,50,0.22)');
        g.addColorStop(1, 'rgba(140,100,50,0)');
        ctx.fillStyle = g;
        ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
      }
    }
    if (o.holes) {
      ctx.fillStyle = '#222';
      for (const f of [0.2, 0.5, 0.8]) {
        ctx.beginPath();
        ctx.arc(dpi * 0.35, outH * f, dpi * 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (o.edge) {
      const g = ctx.createLinearGradient(0, 0, dpi * 0.4, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, dpi * 0.4, outH);
    }
    const img = ctx.getImageData(0, 0, outW, outH);
    const d = img.data;
    const lo = o.low ?? 0;
    const hi = o.high ?? 255;
    for (let i = 0; i < d.length; i += 4) {
      let rr = d[i];
      let gg = d[i + 1];
      let bb = d[i + 2];
      if (o.grey) rr = gg = bb = 0.299 * rr + 0.587 * gg + 0.114 * bb;
      if (lo || hi !== 255) {
        rr = lo + (rr / 255) * (hi - lo);
        gg = lo + (gg / 255) * (hi - lo);
        bb = lo + (bb / 255) * (hi - lo);
      }
      if (o.noise) {
        const n = (r() - 0.5) * o.noise;
        rr += n;
        gg += n;
        bb += n;
      }
      if (o.speckle && r() < o.speckle) {
        const v = r() < 0.6 ? 20 : 250;
        rr = gg = bb = v;
      }
      d[i] = rr;
      d[i + 1] = gg;
      d[i + 2] = bb;
    }
    ctx.putImageData(img, 0, 0);
    const type = o.type || 'jpeg';
    return {
      dataUrl: out.toDataURL(`image/${type}`, o.quality ?? 0.82),
      width: outW,
      height: outH,
      dpi,
      lines,
    };
  }

  /** Converts any image data URL to another format via canvas */
  async function convert(dataUrl, type, quality) {
    const im = new Image();
    im.src = dataUrl;
    await im.decode();
    const c = canvas(im.naturalWidth, im.naturalHeight);
    c.getContext('2d').drawImage(im, 0, 0);
    return c.toDataURL(type, quality);
  }

  /** A handwritten-looking signature on a transparent background (PNG) */
  function signature({ w, h, name, note = '' }) {
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1a2a8a';
    ctx.font = `${Math.round(h * 0.5)}px 'Segoe Script', 'Ink Free', cursive`;
    ctx.textBaseline = 'middle';
    ctx.fillText(name, w * 0.04, h * 0.42);
    ctx.strokeStyle = 'rgba(26,42,138,0.8)';
    ctx.lineWidth = Math.max(1, h / 40);
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.72);
    ctx.bezierCurveTo(w * 0.3, h * 0.62, w * 0.5, h * 0.85, w * 0.8, h * 0.68);
    ctx.stroke();
    if (note) {
      ctx.fillStyle = '#444';
      ctx.font = `${Math.round(h * 0.13)}px Segoe UI, Arial`;
      ctx.fillText(note, w * 0.04, h * 0.9);
    }
    return c.toDataURL('image/png');
  }

  window.__paint = { photo, logo, pattern, scan, convert, signature };
})();
