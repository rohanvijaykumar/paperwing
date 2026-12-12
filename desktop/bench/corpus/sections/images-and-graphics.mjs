/**
 * images-and-graphics/: every kind of image, vector art, transparency,
 * shadings, patterns and colour spaces. Graphics pages are written as raw
 * content streams so each feature is exactly what it says.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { PDFLib, PNG, SIZES, newDoc, repoRoot, rng } from '../lib/common.mjs';
import { htmlToPdf, logo, pattern, photo } from '../lib/electron.mjs';
import { doc as htmlDoc } from '../lib/html.mjs';
import { N } from '../lib/pdfutil.mjs';

const esc = (s) => s.replace(/[()\\]/g, '\\$&');
const label = (x, y, t, size = 9) =>
  `BT /F1 ${size} Tf 0 0 0 rg ${x} ${y} Td (${esc(t)}) Tj ET\n`;

/** A page whose content and resources are exactly what we pass */
function rawPage(d, size, ops, resources = {}) {
  const page = d.addPage(size);
  const helv = d.context.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: 'Helvetica',
    Encoding: 'WinAnsiEncoding',
  });
  const res = d.context.obj({
    ...resources,
    Font: { F1: helv, ...(resources.Font || {}) },
  });
  page.node.set(N('Resources'), res);
  page.node.set(N('Contents'), d.context.register(d.context.flateStream(ops)));
  return page;
}

const imgStream = (d, data, dict) =>
  d.context.register(
    d.context.stream(deflateSync(data), {
      Type: 'XObject',
      Subtype: 'Image',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
      ...dict,
    })
  );

const grid = (n, i, cols = 3) => ({
  x: 50 + (i % cols) * 175,
  y: 600 - Math.floor(i / cols) * 190,
});

export async function build(c) {
  const icc = readFileSync(
    join(repoRoot, 'public/sRGB_IEC61966-2-1_no_black_scaling.icc')
  );

  // 1. Every image kind
  {
    const d = await newDoc({ title: 'Every image kind' });
    const items = [];
    const r = rng(12);
    for (const [q, seed] of [
      [0.95, 1],
      [0.5, 2],
      [0.08, 3],
    ]) {
      const img = await d.embedJpg(
        (await photo({ w: 600, h: 400, seed: 700 + seed, quality: q })).bytes
      );
      items.push([
        img.ref,
        `JPEG (DCT) quality ${Math.round(q * 100)}`,
        600,
        400,
      ]);
    }
    const lg = await d.embedPng(
      (await logo({ w: 480, h: 160, seed: 5, text: 'Alpha' })).bytes
    );
    items.push([lg.ref, 'PNG RGBA: transparent (SMask)', 480, 160]);
    const pj = await d.embedPng(
      (await pattern({ w: 400, h: 300, seed: 6 })).bytes
    );
    items.push([pj.ref, 'PNG RGB opaque (Flate)', 400, 300]);
    {
      const png = new PNG({
        width: 256,
        height: 128,
        colorType: 0,
        inputColorType: 0,
        inputHasAlpha: false,
      });
      const raw = Buffer.alloc(256 * 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 256; x++)
          raw[y * 256 + x] = (x + Math.sin(y / 8) * 30) & 255;
      png.data = raw;
      const bytes = PNG.sync.write(png, {
        colorType: 0,
        inputColorType: 0,
        inputHasAlpha: false,
      });
      const g = await d.embedPng(bytes);
      items.push([g.ref, 'PNG greyscale', 256, 128]);
    }
    {
      const W = 200;
      const H = 140;
      const cmyk = Buffer.alloc(W * H * 4);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const o = (y * W + x) * 4;
          cmyk[o] = (x / W) * 255;
          cmyk[o + 1] = (y / H) * 255;
          cmyk[o + 2] = ((x + y) / (W + H)) * 255;
          cmyk[o + 3] = x % 40 < 4 ? 200 : 0;
        }
      items.push([
        imgStream(d, cmyk, { Width: W, Height: H, ColorSpace: 'DeviceCMYK' }),
        'Raw DeviceCMYK image',
        W,
        H,
      ]);
    }
    {
      const W = 160;
      const H = 120;
      const pal = Buffer.from([
        255, 255, 255, 220, 40, 40, 40, 160, 60, 30, 80, 200, 250, 200, 0, 20,
        20, 20,
      ]);
      const idx = Buffer.alloc(W * H);
      for (let i = 0; i < idx.length; i++)
        idx[i] =
          Math.floor(
            ((i % W) / W) * 5 + (Math.floor(i / W) % 30 < 15 ? 0 : 1)
          ) % 6;
      const pref = d.context.obj([
        'Indexed',
        'DeviceRGB',
        5,
        PDFLib.PDFHexString.of(pal.toString('hex')),
      ]);
      items.push([
        imgStream(d, idx, { Width: W, Height: H, ColorSpace: pref }),
        'Indexed (6-colour palette)',
        W,
        H,
      ]);
    }
    {
      const W = 128;
      const H = 128;
      const row = W / 8;
      const bits = Buffer.alloc(row * H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (((x >> 4) + (y >> 4)) % 2 || Math.hypot(x - 64, y - 64) < 30)
            bits[y * row + (x >> 3)] |= 0x80 >> (x & 7);
      items.push([
        imgStream(d, bits, {
          Width: W,
          Height: H,
          ColorSpace: 'DeviceGray',
          BitsPerComponent: 1,
        }),
        '1-bit DeviceGray',
        W,
        H,
      ]);
      items.push([
        imgStream(d, bits, {
          Width: W,
          Height: H,
          ImageMask: true,
          BitsPerComponent: 1,
          Decode: [1, 0],
        }),
        'Stencil /ImageMask painted red',
        W,
        H,
        '0.85 0.1 0.1 rg',
      ]);
    }
    {
      const W = 180;
      const H = 120;
      const rgb = Buffer.alloc(W * H * 3);
      const a = Buffer.alloc(W * H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const o = y * W + x;
          rgb[o * 3] = 30;
          rgb[o * 3 + 1] = 120 + (y % 40);
          rgb[o * 3 + 2] = 220;
          a[o] = Math.max(0, 255 - Math.hypot(x - W / 2, y - H / 2) * 3);
        }
      const smask = imgStream(d, a, {
        Width: W,
        Height: H,
        ColorSpace: 'DeviceGray',
      });
      items.push([
        imgStream(d, rgb, {
          Width: W,
          Height: H,
          ColorSpace: 'DeviceRGB',
          SMask: smask,
        }),
        'RGB + soft mask (radial fade)',
        W,
        H,
      ]);
      const ck = Buffer.from(rgb);
      for (let i = 0; i < W * H; i++)
        if ((i % W) % 30 < 12) ck.set([255, 0, 255], i * 3);
      items.push([
        imgStream(d, ck, {
          Width: W,
          Height: H,
          ColorSpace: 'DeviceRGB',
          Mask: [250, 255, 0, 5, 250, 255],
        }),
        'Colour-key /Mask (magenta cut out)',
        W,
        H,
      ]);
    }
    {
      const W = 120;
      const H = 90;
      const px = Buffer.alloc(W * H * 3);
      for (let i = 0; i < W * H; i++)
        px.set([Math.floor(r() * 255), 120, 200 - (i % W)], i * 3);
      const iccRef = d.context.register(d.context.flateStream(icc, { N: 3 }));
      items.push([
        imgStream(d, px, {
          Width: W,
          Height: H,
          ColorSpace: d.context.obj(['ICCBased', iccRef]),
        }),
        'ICCBased sRGB image',
        W,
        H,
      ]);
      const px16 = Buffer.alloc(64 * 48 * 6);
      for (let i = 0; i < 64 * 48; i++) {
        px16.writeUInt16BE(i * 21, i * 6);
        px16.writeUInt16BE(65535 - i * 21, i * 6 + 2);
        px16.writeUInt16BE(32768, i * 6 + 4);
      }
      items.push([
        imgStream(d, px16, {
          Width: 64,
          Height: 48,
          ColorSpace: 'DeviceRGB',
          BitsPerComponent: 16,
        }),
        '16 bits per component',
        64,
        48,
      ]);
      items.push([
        imgStream(d, Buffer.from([240, 120, 20]), {
          Width: 1,
          Height: 1,
          ColorSpace: 'DeviceRGB',
        }),
        '1 x 1 pixel scaled up',
        1,
        1,
      ]);
    }
    const perPage = 9;
    for (let pg = 0; pg * perPage < items.length; pg++) {
      let ops = label(50, 750, `Image kinds, page ${pg + 1}`, 16);
      const res = { XObject: {} };
      items
        .slice(pg * perPage, pg * perPage + perPage)
        .forEach(([ref, text, w, h, fill], i) => {
          const { x, y } = grid(perPage, i);
          const s = Math.min(160 / w, 140 / h);
          const name = `Im${pg}_${i}`;
          res.XObject[name] = ref;
          ops += `0.92 0.92 0.92 rg ${x} ${y} 160 140 re f\n`;
          ops += `q ${fill ? fill + ' ' : ''}${(w * s).toFixed(2)} 0 0 ${(h * s).toFixed(2)} ${x} ${y} cm /${name} Do Q\n`;
          ops += label(x, y - 14, text, 8);
        });
      if (pg === Math.floor(items.length / perPage)) {
        // an inline image (BI ... ID ... EI)
        const { x, y } = grid(perPage, items.length % perPage);
        let data = '';
        for (let i = 0; i < 16 * 16; i++)
          data += String.fromCharCode(
            (i % 16) * 16,
            ((i >> 4) * 16) & 255,
            128
          );
        ops +=
          `q 140 0 0 140 ${x} ${y} cm BI /W 16 /H 16 /CS /RGB /BPC 8 ID\n${data}\nEI Q\n` +
          label(x, y - 14, 'Inline image (BI/ID/EI)', 8);
      }
      const page = d.addPage(SIZES.Letter);
      const helv = d.context.obj({
        Type: 'Font',
        Subtype: 'Type1',
        BaseFont: 'Helvetica',
        Encoding: 'WinAnsiEncoding',
      });
      page.node.set(
        N('Resources'),
        d.context.obj({ ...res, Font: { F1: helv } })
      );
      page.node.set(
        N('Contents'),
        d.context.register(d.context.stream(Buffer.from(ops, 'latin1')))
      );
    }
    c.write(
      'images-and-graphics/image-kinds.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: `${items.length + 1} images of different kinds: JPEG at quality 95/50/8, PNG with alpha (SMask), opaque PNG, greyscale PNG, raw CMYK, Indexed palette, 1-bit grey, stencil ImageMask, RGB with a soft mask, colour-key Mask, ICCBased sRGB, 16-bit, a 1x1 pixel scaled up, and an inline image. Each is labelled.`,
        tools: [
          'extract images (all kinds, alpha kept?)',
          'compress / downsample',
          'convert to greyscale',
          'PDF to image',
          'remove images',
          'replace image',
        ],
        expect: { pages: 2, textPages: [0] },
      }
    );
  }

  // 2. Photo gallery
  {
    const d = await newDoc({ title: 'Photo gallery' });
    const font = await d.embedFont(PDFLib.StandardFonts.Helvetica);
    for (let i = 0; i < 12; i++) {
      const img = await d.embedJpg(
        (await photo({ w: 1800, h: 1200, seed: 900 + i, quality: 0.86 })).bytes
      );
      const page = d.addPage(SIZES.Letter);
      page.drawImage(img, { x: 36, y: 300, width: 540, height: 360 });
      const small = await d.embedJpg(
        (await photo({ w: 600, h: 400, seed: 950 + i, quality: 0.8 })).bytes
      );
      page.drawImage(small, { x: 36, y: 90, width: 255, height: 170 });
      page.drawImage(small, { x: 321, y: 90, width: 255, height: 170 });
      page.drawText(
        `Photo ${i + 1} (1800x1200) and a smaller photo used twice on the page`,
        { x: 36, y: 680, size: 12, font }
      );
    }
    c.write(
      'images-and-graphics/photo-gallery-12-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '12 pages, each with one 1800x1200 JPEG and one 600x400 JPEG drawn twice (the same image object reused): 24 distinct images.',
        tools: [
          'extract images (24 unique, duplicates?)',
          'compress',
          'PDF to JPG/PNG',
          'n-up',
          'remove images',
        ],
        expect: { pages: 12 },
      }
    );
  }

  // 3. Vector art
  {
    const d = await newDoc({ title: 'Vector art' });
    let ops = label(
      50,
      750,
      'Vector art: curves, joins, caps, dashes, fill rules, clipping',
      16
    );
    // flower of Bezier petals
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const cs = Math.cos(a).toFixed(4);
      const sn = Math.sin(a).toFixed(4);
      ops += `q ${cs} ${sn} ${-sn} ${cs} 150 600 cm ${(k / 12).toFixed(2)} 0.4 ${(1 - k / 12).toFixed(2)} rg 0 0 m 30 40 70 40 90 0 c 70 -40 30 -40 0 0 c f Q\n`;
    }
    // joins and caps
    ['0 J 0 j', '1 J 1 j', '2 J 2 j'].forEach((s, i) => {
      ops += `q ${s} 14 w 0.2 0.3 0.7 RG ${300 + i * 90} 560 m ${330 + i * 90} 640 l ${360 + i * 90} 560 l S Q\n`;
      ops += label(
        300 + i * 90,
        540,
        ['butt/miter', 'round/round', 'square/bevel'][i],
        8
      );
    });
    // dashes
    ['[] 0', '[6 3] 0', '[12 4 2 4] 0', '[1 3] 0', '[20 10] 5'].forEach(
      (p, i) => {
        ops +=
          `q ${p} d 2 w 0 0 0 RG 60 ${480 - i * 16} m 260 ${480 - i * 16} l S Q\n` +
          label(270, 477 - i * 16, `dash ${p}`, 8);
      }
    );
    // fill rules: star with nonzero vs even-odd
    const star = (cx, cy, rr) => {
      let s = '';
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
        s += `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy - rr * Math.sin(a)).toFixed(1)} ${i ? 'l' : 'm'} `;
      }
      return s + 'h ';
    };
    ops +=
      `0.9 0.6 0.1 rg ${star(400, 420, 60)}f\n` +
      label(360, 345, 'nonzero fill (f)', 8);
    ops +=
      `0.9 0.6 0.1 rg ${star(520, 420, 60)}f*\n` +
      label(480, 345, 'even-odd fill (f*)', 8);
    // clipping: text as a clip path over stripes
    ops += 'q BT /F2 64 Tf 7 Tr 60 220 Td (CLIPPED) Tj ET\n';
    for (let i = 0; i < 40; i++)
      ops += `${(i / 40).toFixed(2)} 0.3 ${(1 - i / 40).toFixed(2)} rg ${60 + i * 8} 200 8 80 re f\n`;
    ops +=
      'Q\n' +
      label(
        60,
        190,
        'text used as a clipping path (Tr 7) over coloured stripes',
        8
      );
    ops +=
      'q 420 240 m 470 300 l 520 240 l 470 180 l h W n 0.1 0.6 0.4 rg 400 170 140 140 re f 1 1 1 RG 3 w 400 170 m 540 310 l S Q\n' +
      label(420, 160, 'diamond clip (W n)', 8);
    // spiral
    ops += '0.5 0 0.5 RG 1 w 300 90 m';
    for (let t = 0; t < 40; t += 0.2)
      ops += ` ${(300 + t * 3 * Math.cos(t)).toFixed(1)} ${(90 + t * 1.5 * Math.sin(t)).toFixed(1)} l`;
    ops += ' S\n';
    rawPage(d, SIZES.Letter, ops, {
      Font: {
        F2: d.context.obj({
          Type: 'Font',
          Subtype: 'Type1',
          BaseFont: 'Helvetica-Bold',
        }),
      },
    });
    c.write(
      'images-and-graphics/vector-art.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Pure vector drawing: Bezier flower, line joins and caps, dash patterns, nonzero vs even-odd fills, text as a clipping path, a diamond clip, a spiral.',
        tools: [
          'render accuracy',
          'PDF to SVG/image',
          'flatten',
          'print',
          'edit vector objects',
        ],
        expect: { pages: 1 },
      }
    );
  }

  // 4. Transparency and blend modes
  {
    const d = await newDoc({ title: 'Transparency and blend modes' });
    const modes = [
      'Normal',
      'Multiply',
      'Screen',
      'Overlay',
      'Darken',
      'Lighten',
      'ColorDodge',
      'ColorBurn',
      'HardLight',
      'SoftLight',
      'Difference',
      'Exclusion',
      'Hue',
      'Saturation',
      'Color',
      'Luminosity',
    ];
    const gs = {};
    let ops = label(50, 750, 'Blend modes (ExtGState /BM) and opacity', 16);
    modes.forEach((m, i) => {
      gs[`B${i}`] = d.context.obj({ Type: 'ExtGState', BM: m });
      const x = 50 + (i % 4) * 130;
      const y = 600 - Math.floor(i / 4) * 110;
      ops +=
        `0.1 0.5 0.9 rg ${x} ${y} 70 70 re f q /B${i} gs 0.95 0.5 0.1 rg ${x + 30} ${y - 20} 70 70 re f Q\n` +
        label(x, y - 32, m, 8);
    });
    [0.1, 0.25, 0.5, 0.75, 1].forEach((a, i) => {
      gs[`A${i}`] = d.context.obj({ Type: 'ExtGState', ca: a, CA: a });
      ops +=
        `q /A${i} gs 0.8 0 0.3 rg ${50 + i * 100} 110 80 50 re f 0 0 0 RG 3 w ${50 + i * 100} 100 m ${130 + i * 100} 100 l S Q\n` +
        label(50 + i * 100, 88, `opacity ${a}`, 8);
    });
    // transparency group XObject (isolated, knockout) drawn at 50% opacity
    const grp = d.context.register(
      d.context.flateStream(
        '0 0.6 0.3 rg 0 0 60 60 re f 0.9 0.8 0 rg 30 30 60 60 re f',
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 90, 90],
          Group: { S: 'Transparency', I: true, K: true },
        }
      )
    );
    gs.H = d.context.obj({ Type: 'ExtGState', ca: 0.5, CA: 0.5 });
    ops += `q /H gs 1 0 0 1 60 20 cm /G0 Do Q\n`;
    // luminosity soft mask from a gradient group
    const fn = d.context.obj({
      FunctionType: 2,
      Domain: [0, 1],
      C0: [0],
      C1: [1],
      N: 1,
    });
    const sh = d.context.obj({
      ShadingType: 2,
      ColorSpace: 'DeviceGray',
      Coords: [0, 0, 200, 0],
      Function: fn,
      Extend: [true, true],
    });
    const maskGroup = d.context.register(
      d.context.flateStream('/Sh0 sh', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 200, 60],
        Group: { S: 'Transparency', CS: 'DeviceGray' },
        Resources: { Shading: { Sh0: sh } },
      })
    );
    gs.M = d.context.obj({
      Type: 'ExtGState',
      SMask: { Type: 'Mask', S: 'Luminosity', G: maskGroup },
    });
    ops +=
      `q 1 0 0 1 330 20 cm /M gs 0.1 0.2 0.8 rg 0 0 200 60 re f Q\n` +
      label(330, 10, 'luminosity soft mask (fade left to right)', 8) +
      label(60, 10, 'isolated knockout group at 50%', 8);
    rawPage(d, SIZES.Letter, ops, { ExtGState: gs, XObject: { G0: grp } });
    c.write(
      'images-and-graphics/transparency-blend-modes.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'All 16 PDF blend modes, five opacity levels for fill and stroke, an isolated knockout transparency group drawn at 50%, and a luminosity soft mask.',
        tools: [
          'render accuracy',
          'flatten transparency',
          'PDF/A-1 (no transparency allowed)',
          'print',
          'convert to greyscale',
          'PDF to image',
        ],
        expect: { pages: 1 },
      }
    );
  }

  // 5. Shadings and patterns
  {
    const d = await newDoc({ title: 'Shadings and patterns' });
    const f2 = (a, b) =>
      d.context.obj({ FunctionType: 2, Domain: [0, 1], C0: a, C1: b, N: 1 });
    const stitch = d.context.obj({
      FunctionType: 3,
      Domain: [0, 1],
      Functions: [
        f2([1, 0, 0], [1, 1, 0]),
        f2([1, 1, 0], [0, 0.6, 0]),
        f2([0, 0.6, 0], [0, 0.2, 1]),
      ],
      Bounds: [0.33, 0.66],
      Encode: [0, 1, 0, 1, 0, 1],
    });
    const axial = d.context.obj({
      ShadingType: 2,
      ColorSpace: 'DeviceRGB',
      Coords: [50, 0, 300, 0],
      Function: stitch,
      Extend: [true, true],
    });
    const radial = d.context.obj({
      ShadingType: 3,
      ColorSpace: 'DeviceRGB',
      Coords: [430, 560, 0, 430, 560, 90],
      Function: f2([1, 1, 1], [0.2, 0.1, 0.6]),
      Extend: [false, true],
    });
    const cmykAx = d.context.obj({
      ShadingType: 2,
      ColorSpace: 'DeviceCMYK',
      Coords: [50, 0, 550, 0],
      Function: f2([1, 0, 0, 0], [0, 0, 1, 0.2]),
    });
    const shPat = d.context.obj({
      PatternType: 2,
      Shading: d.context.obj({
        ShadingType: 3,
        ColorSpace: 'DeviceRGB',
        Coords: [300, 260, 0, 300, 260, 120],
        Function: f2([1, 0.9, 0.3], [0.8, 0.1, 0.1]),
      }),
    });
    const tile = d.context.register(
      d.context.flateStream(
        '0.2 0.5 0.9 rg 0 0 10 10 re f 0.95 0.6 0.1 rg 10 10 10 10 re f 0.1 0.1 0.1 RG 0.5 w 0 0 m 20 20 l S',
        {
          Type: 'Pattern',
          PatternType: 1,
          PaintType: 1,
          TilingType: 1,
          BBox: [0, 0, 20, 20],
          XStep: 20,
          YStep: 20,
          Resources: {},
        }
      )
    );
    const unc = d.context.register(
      d.context.flateStream('2 2 m 10 18 l 18 2 l h f', {
        Type: 'Pattern',
        PatternType: 1,
        PaintType: 2,
        TilingType: 1,
        BBox: [0, 0, 20, 20],
        XStep: 22,
        YStep: 22,
        Resources: {},
      })
    );
    let ops = label(
      50,
      750,
      'Shadings (sh), shading patterns, tiling patterns',
      16
    );
    ops +=
      'q 50 500 250 120 re W n /ShA sh Q\n' +
      label(50, 488, 'axial shading, stitched function (Type 3), RGB', 8);
    ops +=
      'q 330 470 200 180 re W n /ShR sh Q\n' +
      label(330, 458, 'radial shading, extended outward', 8);
    ops +=
      'q 50 400 500 40 re W n /ShC sh Q\n' +
      label(50, 388, 'axial shading in DeviceCMYK', 8);
    ops +=
      '/Pattern cs /P0 scn 180 140 240 240 re f\n' +
      label(180, 128, 'shading pattern used as a fill colour', 8);
    ops +=
      '/Pattern cs /P1 scn 50 140 110 230 re f\n' +
      label(50, 128, 'coloured tiling pattern', 8);
    ops +=
      '/CSP cs 0.8 0.1 0.4 /P2 scn 440 140 110 230 re f\n' +
      label(440, 128, 'uncoloured tiling, tinted', 8);
    rawPage(d, SIZES.Letter, ops, {
      Shading: { ShA: axial, ShR: radial, ShC: cmykAx },
      Pattern: { P0: shPat, P1: tile, P2: unc },
      ColorSpace: { CSP: d.context.obj(['Pattern', 'DeviceRGB']) },
    });
    c.write(
      'images-and-graphics/gradients-patterns.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Axial and radial shadings (sh operator), a stitching function, a CMYK gradient, a radial shading pattern used as fill, coloured and uncoloured tiling patterns.',
        tools: [
          'render accuracy',
          'compress',
          'flatten',
          'convert to greyscale',
          'print',
          'PDF to image',
        ],
        expect: { pages: 1 },
      }
    );
  }

  // 6. Colour spaces
  {
    const d = await newDoc({ title: 'Colour spaces' });
    const iccRef = d.context.register(
      d.context.flateStream(icc, { N: 3, Alternate: 'DeviceRGB' })
    );
    const tint = d.context.obj({
      FunctionType: 2,
      Domain: [0, 1],
      C0: [0, 0, 0, 0],
      C1: [0, 0.55, 1, 0],
      N: 1,
    });
    const spot = d.context.obj([
      'Separation',
      N('Spot Orange'),
      'DeviceCMYK',
      tint,
    ]);
    const lab = d.context.obj([
      'Lab',
      d.context.obj({
        WhitePoint: [0.9505, 1, 1.089],
        Range: [-100, 100, -100, 100],
      }),
    ]);
    // (c m) -> (c m 0 0): a PostScript (Type 4) tint transform
    const psFn = d.context.register(
      d.context.stream('{ 0 0 }', {
        FunctionType: 4,
        Domain: [0, 1, 0, 1],
        Range: [0, 1, 0, 1, 0, 1, 0, 1],
      })
    );
    const devn = d.context.obj([
      'DeviceN',
      d.context.obj([N('Cyan'), N('Magenta')]),
      'DeviceCMYK',
      psFn,
    ]);
    let ops = label(50, 750, 'Colour spaces', 16);
    const row = (y, title, setters) => {
      ops += label(50, y + 60, title, 10);
      setters.forEach(
        (s, i) => (ops += `${s} ${50 + i * 85} ${y} 75 50 re f\n`)
      );
    };
    row(620, 'DeviceRGB (rg)', [
      '1 0 0 rg',
      '0 1 0 rg',
      '0 0 1 rg',
      '1 1 0 rg',
      '0.5 0.5 0.5 rg',
      '0 0 0 rg',
    ]);
    row(520, 'DeviceCMYK (k): C, M, Y, K, rich black, registration-like', [
      '1 0 0 0 k',
      '0 1 0 0 k',
      '0 0 1 0 k',
      '0 0 0 1 k',
      '0.6 0.4 0.4 1 k',
      '1 1 1 1 k',
    ]);
    row(420, 'DeviceGray (g)', [
      '0 g',
      '0.2 g',
      '0.4 g',
      '0.6 g',
      '0.8 g',
      '0.95 g',
    ]);
    row(
      320,
      'Separation "Spot Orange" (tints 100% .. 10%)',
      [1, 0.8, 0.6, 0.4, 0.2, 0.1].map((t) => `/CSS cs ${t} scn`)
    );
    row(220, 'ICCBased sRGB', [
      '/CSI cs 1 0 0 scn',
      '/CSI cs 0 1 0 scn',
      '/CSI cs 0 0 1 scn',
      '/CSI cs 1 0.5 0 scn',
      '/CSI cs 0.3 0.3 0.3 scn',
      '/CSI cs 0 0 0 scn',
    ]);
    row(120, 'CIE Lab (L*a*b*) and DeviceN (Cyan+Magenta)', [
      '/CSL cs 50 80 60 scn',
      '/CSL cs 70 -60 50 scn',
      '/CSL cs 40 20 -70 scn',
      '/CSN cs 1 0 scn',
      '/CSN cs 0 1 scn',
      '/CSN cs 0.6 0.6 scn',
    ]);
    ops +=
      '0 0 0 1 K 3 w 50 100 m 550 100 l S\n' +
      label(50, 86, 'stroke in K-only black (0 0 0 1 K)', 8);
    rawPage(d, SIZES.Letter, ops, {
      ColorSpace: {
        CSS: spot,
        CSI: d.context.obj(['ICCBased', iccRef]),
        CSL: lab,
        CSN: devn,
      },
    });
    c.write(
      'images-and-graphics/color-spaces.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Swatches in DeviceRGB, DeviceCMYK (incl. rich black), DeviceGray, a Separation spot colour "Spot Orange" in six tints, ICCBased sRGB, CIE Lab and DeviceN.',
        tools: [
          'convert to greyscale / CMYK / RGB',
          'print (spot colours)',
          'PDF/A / PDF/X checks',
          'render accuracy',
          'invert colours',
        ],
        expect: { pages: 1 },
      }
    );
  }

  // 7. Greyscale-only document
  {
    const d = await newDoc({ title: 'Greyscale only' });
    const font = await d.embedFont(PDFLib.StandardFonts.Helvetica);
    const page = d.addPage(SIZES.Letter);
    const { grayscale } = PDFLib;
    page.drawText('A document with only grey content', {
      x: 60,
      y: 720,
      size: 20,
      font,
      color: grayscale(0.1),
    });
    for (let i = 0; i < 10; i++)
      page.drawRectangle({
        x: 60 + i * 50,
        y: 600,
        width: 45,
        height: 80,
        color: grayscale(i / 10),
      });
    const png = new PNG({ width: 300, height: 200 });
    for (let i = 0; i < png.data.length; i += 4) {
      const v = ((i / 4) % 300) * 0.85;
      png.data.set([v, v, v, 255], i);
    }
    page.drawImage(await d.embedPng(PNG.sync.write(png)), {
      x: 60,
      y: 350,
      width: 300,
      height: 200,
    });
    page.drawText(
      'Already grey: "convert to greyscale" should change nothing visible.',
      { x: 60, y: 320, size: 11, font, color: grayscale(0.3) }
    );
    c.write(
      'images-and-graphics/greyscale-only.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Only grey: DeviceGray text and boxes plus a grey-valued image (stored as RGB, as many tools do).',
        tools: [
          'convert to greyscale (no-op)',
          'compress',
          'print in black and white',
        ],
        expect: { pages: 1, textPages: [0] },
      }
    );
  }

  // 8. Chromium CSS/SVG effects
  {
    const img = (await photo({ w: 900, h: 600, seed: 1234 })).dataUrl;
    const body = `<h1>CSS and SVG effects (printed by Chromium)</h1>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14pt">
        <div style="height:1.4in;border-radius:16pt;background:linear-gradient(135deg,#ff6a3d,#ffd23d 40%,#3dd5ff)"></div>
        <div style="height:1.4in;border-radius:50%;background:radial-gradient(circle at 30% 30%,#fff,#2f6fdf 60%,#0b1d4a)"></div>
        <div style="height:1.4in;background:conic-gradient(red,orange,yellow,green,blue,purple,red);border-radius:12pt"></div>
        <div style="height:1.4in;background:url(${img}) center/cover;border-radius:12pt;box-shadow:0 8pt 18pt rgba(0,0,0,0.45)"></div>
        <div style="height:1.4in;background:url(${img}) center/cover;filter:grayscale(1) contrast(1.4)"></div>
        <div style="height:1.4in;position:relative;background:#2f6fdf"><div style="position:absolute;inset:16pt;background:#ffb000;mix-blend-mode:multiply;opacity:0.85"></div></div>
      </div>
      <svg width="640" height="220" style="margin-top:16pt"><defs><filter id="blur"><feGaussianBlur stdDeviation="5"/></filter><filter id="shadow"><feDropShadow dx="4" dy="6" stdDeviation="4" flood-opacity="0.5"/></filter><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#19a979"/><stop offset="1" stop-color="#945ecf"/></linearGradient><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="3" fill="#e8743b"/></pattern><clipPath id="cp"><circle cx="560" cy="110" r="70"/></clipPath></defs>
        <circle cx="90" cy="110" r="70" fill="#ed4a7b" filter="url(#blur)"/><rect x="190" y="40" width="140" height="140" rx="20" fill="url(#g)" filter="url(#shadow)"/><rect x="360" y="40" width="120" height="140" fill="url(#dots)" stroke="#333"/><image href="${img}" x="480" y="30" width="160" height="160" clip-path="url(#cp)" preserveAspectRatio="xMidYMid slice"/></svg>
      <p style="font-size:28pt;font-weight:800;background:linear-gradient(90deg,#2f6fdf,#ed4a7b);-webkit-background-clip:text;color:transparent">Gradient-filled text</p>
      <p style="font-size:20pt;text-shadow:3px 3px 0 #ffb000, 6px 6px 8px rgba(0,0,0,0.4)">Text with shadows</p>`;
    const bytes = await htmlToPdf(
      htmlDoc(body, { title: 'CSS and SVG effects' }),
      { meta: { title: 'CSS and SVG effects' } }
    );
    c.write('images-and-graphics/chromium-css-svg-effects.pdf', bytes, {
      desc: 'What a browser prints for modern CSS/SVG: linear, radial and conic gradients, rounded photos with shadows, CSS filters, mix-blend-mode, SVG blur/drop-shadow filters, gradient and pattern fills, a clipped image, gradient-clipped text, text shadows.',
      tools: [
        'render accuracy',
        'compress',
        'extract images',
        'flatten',
        'PDF to image',
        'convert to greyscale',
      ],
      expect: { pages: null, textPages: [0] },
    });
  }
}
