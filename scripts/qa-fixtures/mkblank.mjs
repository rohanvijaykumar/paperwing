// A QA fixture: 5 pages; pages 2 and 4 are blank (4 has a tiny speck)
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
for (let i = 1; i <= 5; i++) {
  const p = doc.addPage([612, 792]);
  if (i === 2) continue;
  if (i === 4) {
    p.drawRectangle({ x: 300, y: 400, width: 2, height: 2, color: rgb(0.6, 0.6, 0.6) });
    continue;
  }
  p.drawText(`Page ${i} has text`, { x: 72, y: 700, size: 28, font });
  p.drawRectangle({ x: 72, y: 300, width: 300, height: 200, color: rgb(0.2, 0.5, 0.8) });
}
writeFileSync(out, await doc.save());
console.log('wrote', out);
