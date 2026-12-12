/**
 * compare/: pairs of documents with known, listed differences.
 */
import { writeFileSync } from 'node:fs';
import { PDFLib, SIZES, newDoc } from '../lib/common.mjs';
import { htmlToPdf } from '../lib/electron.mjs';
import { footerPageNum } from '../lib/html.mjs';
import { contractHtml } from './documents.mjs';

const { StandardFonts, rgb, degrees } = PDFLib;

/** A simple architectural floor plan; v2 has the listed differences */
async function floorPlan(v2) {
  const d = await newDoc({
    title: `Floor plan, unit 4B, revision ${v2 ? 'B' : 'A'}`,
  });
  const page = d.addPage(SIZES.Tabloid.slice().reverse());
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  const { width: W, height: H } = page.getSize();
  const s = 18; // points per foot
  const ox = 120;
  const oy = 140;
  const wall = (x1, y1, x2, y2, color = rgb(0.1, 0.1, 0.1)) =>
    page.drawLine({
      start: { x: ox + x1 * s, y: oy + y1 * s },
      end: { x: ox + x2 * s, y: oy + y2 * s },
      thickness: 6,
      color,
    });
  // Outer walls (40 x 26 ft)
  wall(0, 0, 40, 0);
  wall(40, 0, 40, 26);
  wall(40, 26, 0, 26);
  wall(0, 26, 0, 0);
  // Interior walls
  wall(16, 0, 16, 14);
  wall(16, 14, 0, 14, v2 ? rgb(0.75, 0.1, 0.1) : rgb(0.1, 0.1, 0.1)); // v2: wall marked red (to be demolished)
  wall(26, 14, 40, 14);
  wall(26, 14, 26, 26);
  if (v2) wall(32, 0, 32, 14); // v2: new wall splits the living room (adds a study)
  // Doors (arcs approximated by quarter circles drawn with SVG paths)
  const door = (x, y, r, rot) =>
    page.drawSvgPath(
      `M 0 0 L ${r * s} 0 A ${r * s} ${r * s} 0 0 0 0 ${-r * s} Z`,
      {
        x: ox + x * s,
        y: oy + y * s,
        borderColor: rgb(0.2, 0.3, 0.7),
        borderWidth: 1.2,
        rotate: degrees(rot),
      }
    );
  door(v2 ? 9 : 5, 14, 3, 0); // v2: bedroom door moved 4 ft east
  door(26, v2 ? 20 : 18, 3, 90);
  door(20, 0, 3.5, 180);
  // Windows
  for (const [x, y, w] of [
    [4, 26, 6],
    [30, 26, 7],
    [40, 4, 0],
  ]) {
    if (w)
      page.drawRectangle({
        x: ox + x * s,
        y: oy + y * s - 4,
        width: w * s,
        height: 8,
        color: rgb(0.8, 0.9, 1),
        borderColor: rgb(0.2, 0.4, 0.8),
        borderWidth: 1,
      });
  }
  page.drawRectangle({
    x: ox + 40 * s - 4,
    y: oy + 4 * s,
    width: 8,
    height: 6 * s,
    color: rgb(0.8, 0.9, 1),
    borderColor: rgb(0.2, 0.4, 0.8),
    borderWidth: 1,
  });
  // Room labels
  const label = (t, x, y, sub) => {
    page.drawText(t, {
      x: ox + x * s - bold.widthOfTextAtSize(t, 14) / 2,
      y: oy + y * s,
      size: 14,
      font: bold,
    });
    page.drawText(sub, {
      x: ox + x * s - font.widthOfTextAtSize(sub, 10) / 2,
      y: oy + y * s - 14,
      size: 10,
      font,
    });
  };
  label('BEDROOM', 8, 20, "16' x 12'");
  label('KITCHEN', 33, 20, "14' x 12'");
  label('BATH', 21, 20, "10' x 12'");
  label('LIVING', v2 ? 24 : 28, 7, v2 ? "16' x 14'" : "24' x 14'"); // v2: living room smaller
  if (v2) label('STUDY', 36, 7, "8' x 14'");
  label('ENTRY / CLOSET', 8, 7, "16' x 14'");
  // Dimension line
  const dim = (x1, x2, y, t) => {
    page.drawLine({
      start: { x: ox + x1 * s, y: oy + y * s },
      end: { x: ox + x2 * s, y: oy + y * s },
      thickness: 0.8,
      color: rgb(0.4, 0.4, 0.4),
    });
    for (const x of [x1, x2])
      page.drawLine({
        start: { x: ox + x * s, y: oy + y * s - 5 },
        end: { x: ox + x * s, y: oy + y * s + 5 },
        thickness: 0.8,
        color: rgb(0.4, 0.4, 0.4),
      });
    page.drawText(t, {
      x: ox + ((x1 + x2) / 2) * s - font.widthOfTextAtSize(t, 10) / 2,
      y: oy + y * s + 4,
      size: 10,
      font,
    });
  };
  dim(0, 40, -2.5, '40\'-0"');
  dim(0, 16, 28, '16\'-0"');
  dim(16, 40, 28, v2 ? '24\'-6"' : '24\'-0"'); // v2: dimension text changed (drawing inconsistency on purpose)
  // Title block
  const tb = { x: W - 300, y: 30, w: 270, h: 90 };
  page.drawRectangle({
    x: tb.x,
    y: tb.y,
    width: tb.w,
    height: tb.h,
    borderColor: rgb(0, 0, 0),
    borderWidth: 1.2,
  });
  page.drawText('UNIT 4B — FLOOR PLAN', {
    x: tb.x + 10,
    y: tb.y + 66,
    size: 13,
    font: bold,
  });
  page.drawText(`Revision ${v2 ? 'B — 2026-01-19' : 'A — 2026-01-05'}`, {
    x: tb.x + 10,
    y: tb.y + 48,
    size: 10,
    font,
  });
  page.drawText('Scale 1:48 (1/4" = 1\'-0")', {
    x: tb.x + 10,
    y: tb.y + 34,
    size: 10,
    font,
  });
  page.drawText(`Drawn by: ${v2 ? 'M. Castellanos' : 'T. Nakamura'}`, {
    x: tb.x + 10,
    y: tb.y + 20,
    size: 10,
    font,
  });
  page.drawText('Fictional drawing for testing', {
    x: tb.x + 10,
    y: tb.y + 6,
    size: 8,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });
  // North arrow
  page.drawSvgPath('M 0 0 L 12 -40 L 24 0 L 12 -10 Z', {
    x: W - 80,
    y: H - 60,
    color: rgb(0.1, 0.1, 0.1),
  });
  page.drawText('N', { x: W - 73, y: H - 54, size: 12, font: bold });
  if (v2) {
    // v2: revision cloud note
    page.drawEllipse({
      x: ox + 32 * s,
      y: oy + 3 * s,
      xScale: 60,
      yScale: 22,
      borderColor: rgb(0.85, 0.1, 0.1),
      borderWidth: 1.5,
      borderDashArray: [4, 3],
    });
    page.drawText('REV B: new wall', {
      x: ox + 32 * s - 40,
      y: oy + 3 * s - 4,
      size: 9,
      font: bold,
      color: rgb(0.85, 0.1, 0.1),
    });
  }
  return d.save({ useObjectStreams: false });
}

const CHANGES = `# Compare: known differences

Every pair in this folder differs in exactly the ways listed here, so a compare
tool can be checked against an answer key.

## contract-v1.pdf vs contract-v2.pdf (text)

| # | Where | v1 | v2 |
|---|-------|----|----|
| 1 | Header line | Version 1 (January 5, 2026) | Version 2 (revised January 19, 2026) |
| 2 | Opening paragraph, client name | Harborveiw Analytics Inc. (typo) | Harborview Analytics Inc. |
| 3 | Clause 3.1 Monthly Fee | $12,500.00 | $13,750.00 |
| 4 | Clause 3.2 payment terms | thirty (30) days | forty-five (45) days |
| 5 | Clause 5.2 Confidentiality | one sentence | adds: "Confidential Information that is a trade secret remains protected for as long as it remains a trade secret." |
| 6 | Clause 7 Warranties and Liability | consequential-damages sentence is 7.4 | moved up to 7.2 (7.2 and 7.3 renumber to 7.3 and 7.4) |
| 7 | Clause 9 Non-Solicitation | present | removed (General becomes clause 9 instead of 10) |
| 8 | Schedule B — Service Levels | absent | new final page with a table and a paragraph |
| 9 | Logo above the title | Bluepine Logistics logo | removed (visual-only change) |

Everything else (all other clauses, Schedule A, signature blocks) is identical
text. v2 has one more page than v1.

## contract-v1.pdf vs contract-v1-resaved.pdf

Identical content. The second file was loaded and saved again with object
streams, so the bytes and object numbers differ but every page looks and reads
the same. A compare tool should report **no differences**.

## contract-v1.pdf vs contract-v1-a4-reflowed.pdf

Same text, printed on A4 instead of Letter, so line breaks and page breaks move.
A text compare should report **no wording changes**; a visual compare will show
every page as different.

## floor-plan-rev-a.pdf vs floor-plan-rev-b.pdf (visual)

| # | Change in rev B |
|---|-----------------|
| 1 | New wall at 32 ft splits the living room; new STUDY label (8' x 14') |
| 2 | LIVING label moves and its size changes from 24' x 14' to 16' x 14' |
| 3 | Bedroom door moved 4 ft east |
| 4 | Bathroom door moved 2 ft north |
| 5 | Wall between bedroom and entry drawn in red (to be demolished) |
| 6 | Top dimension 24'-0" changed to 24'-6" |
| 7 | Red dashed revision cloud with "REV B: new wall" |
| 8 | Title block: revision letter/date and "Drawn by" name |

Page size, outer walls, windows, north arrow and the other labels are unchanged.
`;

export async function build(c) {
  const opts = (pageSize) => ({
    pageSize,
    footer: footerPageNum('MSA-2026-0193 · Confidential'),
    margins: { top: 0.8, bottom: 0.8, left: 0.9, right: 0.9 },
    meta: {
      title: 'Master Services Agreement',
      author: 'Bluepine Logistics LLC',
      subject: 'MSA-2026-0193',
    },
  });
  const v1 = await htmlToPdf(contractHtml({ variant: 1 }), opts('Letter'));
  const v2 = await htmlToPdf(contractHtml({ variant: 2 }), opts('Letter'));
  const tools = [
    'compare (text)',
    'compare (visual / overlay)',
    'compare (side by side)',
  ];
  c.write('compare/contract-v1.pdf', v1, {
    desc: 'Services agreement, version 1. Compare with contract-v2.pdf (nine listed differences in CHANGES.md).',
    tools,
    expect: {
      textPages: [0],
      textIncludes: ['Harborveiw', '$12,500.00', 'Non-Solicitation'],
    },
  });
  c.write('compare/contract-v2.pdf', v2, {
    desc: 'Services agreement, version 2: typo fixed, fee and payment terms changed, sentence added, clause moved, clause removed, Schedule B added, logo removed.',
    tools,
    expect: {
      textPages: [0],
      textIncludes: ['Harborview Analytics', '$13,750.00', 'Schedule B'],
    },
  });
  const d = await PDFLib.PDFDocument.load(v1, { updateMetadata: false });
  c.write(
    'compare/contract-v1-resaved.pdf',
    await d.save({ useObjectStreams: true }),
    {
      desc: 'contract-v1.pdf re-saved with object streams: different bytes, identical content. Compare should find nothing.',
      tools: [...tools, 'false-positive check'],
      expect: { textPages: [0] },
    }
  );
  c.write(
    'compare/contract-v1-a4-reflowed.pdf',
    await htmlToPdf(contractHtml({ variant: 1 }), opts('A4')),
    {
      desc: 'contract-v1 text on A4 paper: same words, different line and page breaks. Text compare should find no wording changes.',
      tools: [...tools, 'reflow tolerance'],
      expect: { textPages: [0] },
    }
  );
  c.write('compare/floor-plan-rev-a.pdf', await floorPlan(false), {
    desc: 'Vector floor plan (Tabloid landscape), revision A.',
    tools: ['compare (visual / overlay)', 'measure', 'zoom on vector'],
    expect: { pages: 1, textPages: [0] },
  });
  c.write('compare/floor-plan-rev-b.pdf', await floorPlan(true), {
    desc: 'Floor plan revision B: new wall and room, moved doors, a red wall, a changed dimension, a revision cloud, new title block (eight listed changes).',
    tools: ['compare (visual / overlay)', 'measure'],
    expect: { pages: 1, textPages: [0], textIncludes: ['STUDY'] },
  });
  writeFileSync(c.path('compare/CHANGES.md'), CHANGES);
  c.add('compare/CHANGES.md', {
    desc: 'Answer key: every difference between each pair in this folder.',
    tools: ['compare (expected results)'],
    expect: {},
  });
}
