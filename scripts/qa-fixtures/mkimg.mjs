// A QA fixture: 2 pages with 3 embedded PNG images (2 on page 1, 1 on page 2)
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, fn) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = process.argv[2];
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const a = await doc.embedPng(png(120, 80, (x, y) => [x * 2, y * 3, 200]));
const b = await doc.embedPng(png(64, 64, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [240, 60, 60] : [255, 255, 255]));
const c = await doc.embedPng(png(200, 50, (x) => [30, 150, Math.min(255, x)]));
const p1 = doc.addPage([612, 792]);
p1.drawText('Images page 1', { x: 72, y: 720, size: 24, font });
p1.drawImage(a, { x: 72, y: 500, width: 240, height: 160 });
p1.drawImage(b, { x: 360, y: 500, width: 128, height: 128 });
const p2 = doc.addPage([612, 792]);
p2.drawText('Images page 2', { x: 72, y: 720, size: 24, font });
p2.drawImage(c, { x: 72, y: 500, width: 400, height: 100 });
writeFileSync(out, await doc.save());
console.log('wrote', out);
