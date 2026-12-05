// A QA fixture: 3 pages, bookmarks (outline) and one attachment
import { PDFDocument, StandardFonts, PDFName, PDFString, PDFNumber } from 'pdf-lib';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const pages = [];
for (let i = 1; i <= 3; i++) {
  const p = doc.addPage([612, 792]);
  p.drawText(`Chapter ${i}`, { x: 72, y: 700, size: 28, font });
  p.drawText(`Text on page ${i} for QA.`, { x: 72, y: 660, size: 12, font });
  pages.push(p);
}
await doc.attach(new TextEncoder().encode('Hello from an attachment.\n'), 'notes.txt', {
  mimeType: 'text/plain',
  description: 'QA attachment',
});

// Outline: one item per page
const ctx = doc.context;
const outlineRef = ctx.nextRef();
const itemRefs = pages.map(() => ctx.nextRef());
pages.forEach((p, i) => {
  const item = ctx.obj({
    Title: PDFString.of(`Chapter ${i + 1}`),
    Parent: outlineRef,
    Dest: ctx.obj([p.ref, PDFName.of('XYZ'), null, null, null]),
  });
  if (i > 0) item.set(PDFName.of('Prev'), itemRefs[i - 1]);
  if (i < pages.length - 1) item.set(PDFName.of('Next'), itemRefs[i + 1]);
  ctx.assign(itemRefs[i], item);
});
ctx.assign(
  outlineRef,
  ctx.obj({
    Type: 'Outlines',
    First: itemRefs[0],
    Last: itemRefs[itemRefs.length - 1],
    Count: PDFNumber.of(pages.length),
  })
);
doc.catalog.set(PDFName.of('Outlines'), outlineRef);
writeFileSync(out, await doc.save());
console.log('wrote', out);
