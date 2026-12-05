// QA fixtures for Compare files: compare-a.pdf (original, 3 pages) and
// compare-b.pdf (changed: words changed, a line added and one removed, a
// paragraph moved, a heading restyled, a box recoloured, a page added)
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? '.';

async function make(changed) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const lines = (p, list, y0) =>
    list.forEach((t, i) =>
      p.drawText(t, { x: 72, y: y0 - i * 18, size: 12, font })
    );

  // Page 1: a contract-like page
  let p = doc.addPage([612, 792]);
  p.drawText('Service Agreement', {
    x: 72,
    y: 720,
    size: 26,
    font: changed ? font : bold,
    color: changed ? rgb(0.1, 0.2, 0.6) : rgb(0, 0, 0),
  });
  lines(
    p,
    [
      'This agreement is made between Northbeam Ltd and the Client.',
      changed
        ? 'The term of this agreement is twenty-four months from signing.'
        : 'The term of this agreement is twelve months from signing.',
      'Payment is due within 30 days of each invoice.',
      ...(changed ? ['Late payments incur a fee of 2% per month.'] : []),
      'Either party may end the agreement with written notice.',
      ...(changed ? [] : ['Notices must be sent by registered post.']),
    ],
    660
  );
  p.drawRectangle({
    x: 72,
    y: 420,
    width: 200,
    height: 90,
    color: changed ? rgb(0.85, 0.3, 0.3) : rgb(0.2, 0.5, 0.8),
  });
  p.drawText('Signed:', { x: 72, y: 360, size: 12, font });

  // Page 2: a paragraph that moves
  p = doc.addPage([612, 792]);
  p.drawText('Schedule A', { x: 72, y: 720, size: 20, font: bold });
  const a = [
    'Deliverables are listed below.',
    'Item one: monthly report.',
    'Item two: quarterly review.',
  ];
  const b = [
    'Support is available on weekdays.',
    'Response time is one business day.',
  ];
  lines(p, changed ? [...b, '', ...a] : [...a, '', ...b], 680);

  // Page 3: unchanged
  p = doc.addPage([612, 792]);
  p.drawText('Schedule B', { x: 72, y: 720, size: 20, font: bold });
  lines(
    p,
    ['This page is the same in both files.', 'Nothing here changes.'],
    680
  );

  // Page 4: only in the changed file
  if (changed) {
    p = doc.addPage([612, 792]);
    p.drawText('Schedule C', { x: 72, y: 720, size: 20, font: bold });
    lines(p, ['A new page added in the changed file.'], 680);
  }
  return doc.save();
}

writeFileSync(join(outDir, 'compare-a.pdf'), await make(false));
writeFileSync(join(outDir, 'compare-b.pdf'), await make(true));
console.log('wrote compare-a.pdf, compare-b.pdf in', outDir);
