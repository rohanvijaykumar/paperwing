/**
 * Small, dependency-free writers for image formats the corpus needs and the
 * installed libraries do not write: GIF (incl. animation), BMP, multi-page
 * TIFF, flat PSD, and an EXIF Orientation tag for JPEGs.
 */

/** 6x6x6 colour cube + 40 greys: a fixed 256-entry palette */
function palette() {
  const p = [];
  for (let r = 0; r < 6; r++)
    for (let g = 0; g < 6; g++)
      for (let b = 0; b < 6; b++) p.push([r * 51, g * 51, b * 51]);
  for (let i = 0; i < 40; i++)
    p.push([
      Math.round((i + 1) * 6.2),
      Math.round((i + 1) * 6.2),
      Math.round((i + 1) * 6.2),
    ]);
  return p;
}
const PAL = palette();
const cube = (v) => Math.round(v / 51);
function index(r, g, b, a = 255) {
  if (a < 128) return 255; // last grey doubles as the transparent index
  return cube(r) * 36 + cube(g) * 6 + cube(b);
}

/** LZW data for 8-bit indices, with a clear code every 250 codes so the code size stays 9 bits */
function lzw(indices) {
  const out = [];
  let acc = 0;
  let bits = 0;
  const put = (code) => {
    acc |= code << bits;
    bits += 9;
    while (bits >= 8) {
      out.push(acc & 0xff);
      acc >>>= 8;
      bits -= 8;
    }
  };
  for (let i = 0; i < indices.length; i++) {
    if (i % 250 === 0) put(256);
    put(indices[i]);
  }
  put(257);
  if (bits > 0) out.push(acc & 0xff);
  const parts = [Buffer.from([8])];
  for (let i = 0; i < out.length; i += 255) {
    const chunk = out.slice(i, i + 255);
    parts.push(Buffer.from([chunk.length]), Buffer.from(chunk));
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

/** GIF89a from one or more RGBA frames ({ data, width, height }), optional loop/delay/transparency */
export function gif(frames, { delay = 60, transparent = false } = {}) {
  const { width: w, height: h } = frames[0];
  const b = [
    ...Buffer.from('GIF89a', 'latin1'),
    w & 255,
    w >> 8,
    h & 255,
    h >> 8,
    0xf7,
    0,
    0,
  ];
  for (const c of PAL) b.push(...c);
  if (frames.length > 1)
    b.push(
      0x21,
      0xff,
      11,
      ...Buffer.from('NETSCAPE2.0', 'latin1'),
      3,
      1,
      0,
      0,
      0
    );
  for (const f of frames) {
    b.push(
      0x21,
      0xf9,
      4,
      transparent ? 0x09 : 0x08,
      delay & 255,
      delay >> 8,
      255,
      0
    );
    b.push(0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0);
    const idx = new Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const [r, g, bl, a] = f.data.subarray(i * 4, i * 4 + 4);
      idx[i] = transparent ? index(r, g, bl, a) : index(r, g, bl);
    }
    b.push(lzw(idx));
  }
  b.push(0x3b);
  return Buffer.concat(
    b.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from([x])))
  );
}

/** 24-bit bottom-up BMP */
export function bmp({ data, width: w, height: h }) {
  const row = Math.ceil((w * 3) / 4) * 4;
  const buf = Buffer.alloc(54 + row * h);
  buf.write('BM', 0, 'latin1');
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(row * h, 34);
  buf.writeInt32LE(3780, 38);
  buf.writeInt32LE(3780, 42);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4;
      const d = 54 + y * row + x * 3;
      buf[d] = data[s + 2];
      buf[d + 1] = data[s + 1];
      buf[d + 2] = data[s];
    }
  return buf;
}

/** Baseline little-endian TIFF, uncompressed RGB, one IFD per page */
export function tiff(pages, { dpi = 150 } = {}) {
  const parts = [];
  let size = 8;
  const layout = pages.map((p) => {
    const dataOff = size;
    size += p.width * p.height * 3;
    if (size % 2) size++;
    const bpsOff = size;
    size += 6;
    const resOff = size;
    size += 16;
    const ifdOff = size;
    size += 2 + 13 * 12 + 4;
    return { p, dataOff, bpsOff, resOff, ifdOff };
  });
  const buf = Buffer.alloc(size);
  buf.write('II', 0, 'latin1');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(layout[0].ifdOff, 4);
  layout.forEach(({ p, dataOff, bpsOff, resOff, ifdOff }, i) => {
    for (let k = 0, d = dataOff; k < p.width * p.height; k++, d += 3) {
      buf[d] = p.data[k * 4];
      buf[d + 1] = p.data[k * 4 + 1];
      buf[d + 2] = p.data[k * 4 + 2];
    }
    for (let k = 0; k < 3; k++) buf.writeUInt16LE(8, bpsOff + k * 2);
    buf.writeUInt32LE(dpi, resOff);
    buf.writeUInt32LE(1, resOff + 4);
    buf.writeUInt32LE(dpi, resOff + 8);
    buf.writeUInt32LE(1, resOff + 12);
    const tags = [
      [254, 4, 1, i ? 2 : 0], // NewSubfileType: page
      [256, 4, 1, p.width],
      [257, 4, 1, p.height],
      [258, 3, 3, bpsOff],
      [259, 3, 1, 1],
      [262, 3, 1, 2],
      [273, 4, 1, dataOff],
      [277, 3, 1, 3],
      [278, 4, 1, p.height],
      [279, 4, 1, p.width * p.height * 3],
      [282, 5, 1, resOff],
      [283, 5, 1, resOff + 8],
      [296, 3, 1, 2],
    ];
    buf.writeUInt16LE(tags.length, ifdOff);
    tags.forEach(([tag, type, count, value], j) => {
      const o = ifdOff + 2 + j * 12;
      buf.writeUInt16LE(tag, o);
      buf.writeUInt16LE(type, o + 2);
      buf.writeUInt32LE(count, o + 4);
      if (type === 3 && count === 1) buf.writeUInt16LE(value, o + 8);
      else buf.writeUInt32LE(value, o + 8);
    });
    buf.writeUInt32LE(
      i < layout.length - 1 ? layout[i + 1].ifdOff : 0,
      ifdOff + 2 + tags.length * 12
    );
  });
  void parts;
  return buf;
}

/** Flat 8-bit RGB Photoshop file (no layers, raw image data) */
export function psd({ data, width: w, height: h }) {
  const head = Buffer.alloc(26);
  head.write('8BPS', 0, 'latin1');
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(3, 12);
  head.writeUInt32BE(h, 14);
  head.writeUInt32BE(w, 18);
  head.writeUInt16BE(8, 22);
  head.writeUInt16BE(3, 24);
  const lens = Buffer.alloc(12); // colour mode data, image resources, layer & mask info: all empty
  const img = Buffer.alloc(2 + w * h * 3);
  for (let c = 0; c < 3; c++)
    for (let k = 0; k < w * h; k++) img[2 + c * w * h + k] = data[k * 4 + c];
  return Buffer.concat([head, lens, img]);
}

/** Inserts an EXIF APP1 segment with the given Orientation (1-8) after SOI */
export function jpegWithOrientation(jpeg, orientation) {
  const tiffHdr = Buffer.alloc(8 + 2 + 12 + 4);
  tiffHdr.write('MM', 0, 'latin1');
  tiffHdr.writeUInt16BE(42, 2);
  tiffHdr.writeUInt32BE(8, 4);
  tiffHdr.writeUInt16BE(1, 8);
  tiffHdr.writeUInt16BE(0x0112, 10);
  tiffHdr.writeUInt16BE(3, 12);
  tiffHdr.writeUInt32BE(1, 14);
  tiffHdr.writeUInt16BE(orientation, 18);
  tiffHdr.writeUInt32BE(0, 22);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiffHdr]);
  const seg = Buffer.alloc(4);
  seg.writeUInt16BE(0xffe1, 0);
  seg.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), seg, payload, jpeg.subarray(2)]);
}
