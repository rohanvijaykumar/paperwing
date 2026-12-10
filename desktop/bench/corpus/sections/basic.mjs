/**
 * basic/: small, simple files and page-geometry edge cases.
 */
import { readFileSync } from 'node:fs';
import { PDFLib, SIZES, fontkit, newDoc } from '../lib/common.mjs';
import { prose } from '../lib/text.mjs';
import { N, pageLabels, rawPdf, rawStream } from '../lib/pdfutil.mjs';

const { StandardFonts, rgb, degrees, PDFNumber } = PDFLib;

const save = (doc) => doc.save({ useObjectStreams: false });

/** Centred label lines on a page */
function label(
  page,
  font,
  lines,
  { size = 22, color = rgb(0.1, 0.15, 0.3) } = {}
) {
  const { width, height } = page.getSize();
  const s = Math.min(size, width / 18, height / 8);
  lines.forEach((t, i) => {
    const fs = i === 0 ? s : s * 0.6;
    const w = font.widthOfTextAtSize(t, fs);
    page.drawText(t, {
      x: (width - w) / 2,
      y: height / 2 + s * 1.2 - i * s * 1.25,
      size: fs,
      font,
      color,
    });
  });
}

function frame(page) {
  const { width, height } = page.getSize();
  const m = Math.min(width, height) * 0.04;
  page.drawRectangle({
    x: m,
    y: m,
    width: width - 2 * m,
    height: height - 2 * m,
    borderColor: rgb(0.2, 0.4, 0.8),
    borderWidth: Math.max(1, m / 8),
  });
  // corner markers: TL red, TR green, BR blue, BL black
  const c = m * 1.5;
  const corners = [
    [m, height - m - c, rgb(0.85, 0.1, 0.1)],
    [width - m - c, height - m - c, rgb(0.1, 0.65, 0.2)],
    [width - m - c, m, rgb(0.1, 0.3, 0.9)],
    [m, m, rgb(0, 0, 0)],
  ];
  for (const [x, y, color] of corners)
    page.drawRectangle({ x, y, width: c, height: c, color });
}

/** An "up" arrow at the top of the unrotated page */
function upArrow(page, font) {
  const { width, height } = page.getSize();
  const cx = width / 2;
  page.drawSvgPath(`M ${cx} 40 l -40 60 h 25 v 50 h 30 v -50 h 25 z`, {
    x: 0,
    y: height,
    color: rgb(0.85, 0.2, 0.2),
  });
  const t = 'TOP OF PAGE CONTENT';
  page.drawText(t, {
    x: cx - font.widthOfTextAtSize(t, 14) / 2,
    y: height - 165,
    size: 14,
    font,
  });
}

export async function build(c) {
  // 1. Tiny one-pagers
  for (const [name, size] of [
    ['letter', SIZES.Letter],
    ['a4', SIZES.A4],
  ]) {
    const doc = await newDoc({ title: `One page ${name}` });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage(size);
    page.drawText('Hello, Paperwing!', {
      x: 72,
      y: size[1] - 100,
      size: 28,
      font: bold,
    });
    page.drawText(
      `This is a one-page ${name === 'a4' ? 'A4 (210 x 297 mm)' : 'US Letter (8.5 x 11 in)'} document with a single line of text.`,
      { x: 72, y: size[1] - 130, size: 11, font }
    );
    c.write(`basic/one-page-${name}.pdf`, await save(doc), {
      desc: `Smallest realistic file: one ${name === 'a4' ? 'A4' : 'Letter'} page, two lines of Helvetica text.`,
      tools: [
        'open/view',
        'every tool smoke test',
        'print',
        'page size detection',
      ],
      expect: { pages: 1, textPages: [0] },
    });
  }

  {
    const doc = await newDoc({ title: 'Blank page' });
    doc.addPage(SIZES.Letter);
    c.write('basic/blank-page.pdf', await save(doc), {
      desc: 'A single blank Letter page with no content stream at all.',
      tools: [
        'remove blank pages',
        'OCR (nothing to find)',
        'add text/watermark',
        'edge case: empty page',
      ],
      expect: { pages: 1, noTextPages: [0] },
    });
  }
  {
    const doc = await newDoc({ title: 'Three blank A4 pages' });
    for (let i = 0; i < 3; i++) doc.addPage(SIZES.A4);
    c.write('basic/blank-3-pages-a4.pdf', await save(doc), {
      desc: 'Three blank A4 pages.',
      tools: ['remove blank pages (all blank)', 'add page numbers', 'n-up'],
      expect: { pages: 3, noTextPages: [0, 1, 2] },
    });
  }

  // 2. Text-only multi-page
  {
    const doc = await newDoc({
      title: 'Text only, 12 pages',
      author: 'Avery Lindqvist',
    });
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
    const p = prose(11);
    for (let i = 0; i < 12; i++) {
      const page = doc.addPage(SIZES.Letter);
      page.drawText(`Section ${i + 1}: ${p.title()}`, {
        x: 72,
        y: 720,
        size: 16,
        font: bold,
      });
      let y = 690;
      const words = Array.from({ length: 5 }, () => p.paragraph(4, 6));
      for (const para of words) {
        const lines = wrap(para, font, 11, 468);
        for (const line of lines) {
          if (y < 90) break;
          page.drawText(line, { x: 72, y, size: 11, font });
          y -= 14;
        }
        y -= 8;
      }
      const footer = `Page ${i + 1} of 12`;
      page.drawText(footer, {
        x: 306 - font.widthOfTextAtSize(footer, 9) / 2,
        y: 40,
        size: 9,
        font,
      });
    }
    c.write('basic/text-only-12-pages.pdf', await save(doc), {
      desc: 'Twelve Letter pages of plain Times prose (standard font, WinAnsi encoding), "Page N of 12" footers.',
      tools: [
        'find text',
        'copy text',
        'split',
        'extract pages',
        'add page numbers',
        'text to speech/read aloud',
        'PDF to text/Word',
      ],
      expect: { pages: 12, textPages: [0, 11] },
    });
  }

  // 3. Landscape
  for (const [name, size] of [
    ['letter', SIZES.Letter],
    ['a4', SIZES.A4],
  ]) {
    const doc = await newDoc({ title: `Landscape ${name}` });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([size[1], size[0]]);
    frame(page);
    label(page, font, [
      `Landscape ${name === 'a4' ? 'A4' : 'Letter'}`,
      `${Math.round(size[1])} x ${Math.round(size[0])} pt, MediaBox is wider than tall, /Rotate 0`,
    ]);
    c.write(`basic/landscape-${name}.pdf`, await save(doc), {
      desc: `One landscape ${name === 'a4' ? 'A4' : 'Letter'} page made with a wide MediaBox (no /Rotate). Coloured corner squares: red top-left, green top-right, blue bottom-right, black bottom-left.`,
      tools: ['rotate', 'print orientation', 'n-up', 'page size detection'],
      expect: { pages: 1 },
    });
  }

  // 4. Mixed sizes and orientations
  {
    const doc = await newDoc({ title: 'Mixed page sizes and orientations' });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const list = [
      ['US Letter portrait', SIZES.Letter],
      ['US Letter landscape', [792, 612]],
      ['A4 portrait', SIZES.A4],
      ['A4 landscape', [SIZES.A4[1], SIZES.A4[0]]],
      ['A3 portrait', SIZES.A3],
      ['A5 portrait', SIZES.A5],
      ['A5 landscape', [SIZES.A5[1], SIZES.A5[0]]],
      ['US Legal portrait', SIZES.Legal],
      ['Tabloid / Ledger 11x17 landscape', [1224, 792]],
      ['B5 (ISO) portrait', SIZES.B5],
      ['Executive portrait', SIZES.Executive],
      ['Tiny square 3 x 3 in', [216, 216]],
      ['Business card 3.5 x 2 in', [252, 144]],
      ['Huge poster 48 x 36 in', [3456, 2592]],
      ['Long receipt strip 80 x 400 mm', [226.77, 1133.86]],
    ];
    for (const [name, size] of list) {
      const page = doc.addPage(size);
      frame(page);
      const mm = size.map((v) => ((v / 72) * 25.4).toFixed(0));
      const inch = size.map((v) => (v / 72).toFixed(2));
      label(page, font, [
        name,
        `${size[0].toFixed(0)} x ${size[1].toFixed(0)} pt`,
        `${inch[0]} x ${inch[1]} in  |  ${mm[0]} x ${mm[1]} mm`,
      ]);
    }
    c.write('basic/mixed-page-sizes.pdf', await save(doc), {
      desc: `${list.length} pages, each a different size or orientation: Letter, A4, A3, A5, Legal, Tabloid, B5, Executive, 3x3 in, business card, 48x36 in poster, 80 mm receipt strip. Each page states its size.`,
      tools: [
        'resize/scale pages',
        'fit to paper',
        'n-up',
        'print',
        'merge',
        'page size detection',
        'thumbnails',
      ],
      expect: { pages: list.length },
    });
  }

  // 5. /Rotate
  {
    const doc = await newDoc({ title: 'Page rotation' });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const rot of [0, 90, 180, 270, -90]) {
      const page = doc.addPage(SIZES.Letter);
      frame(page);
      upArrow(page, font);
      label(page, font, [
        `/Rotate ${rot}`,
        'The red arrow marks the top of the unrotated content.',
        'Portrait MediaBox 612 x 792',
      ]);
      if (rot) page.setRotation(degrees(rot === -90 ? 270 : rot));
      if (rot === -90) page.node.set(N('Rotate'), PDFNumber.of(-90));
    }
    c.write('basic/rotate-0-90-180-270.pdf', await save(doc), {
      desc: "Five portrait pages with /Rotate 0, 90, 180, 270 and -90 (legal but unusual). An arrow shows where the content's top is.",
      tools: [
        'rotate',
        'organise thumbnails',
        'print',
        'add text/stamp placement on rotated pages',
        'crop',
        'signature placement',
      ],
      expect: { pages: 5 },
    });
  }
  {
    // Landscape content on a portrait MediaBox turned with /Rotate 90
    const doc = await newDoc({ title: 'Landscape via /Rotate' });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage(SIZES.Letter);
    page.setRotation(degrees(90));
    // draw text rotated so it reads correctly once the page is shown turned
    page.drawText('Landscape page made with /Rotate 90', {
      x: 300,
      y: 80,
      size: 24,
      font,
      rotate: degrees(90),
    });
    page.drawText(
      'Text runs up the MediaBox so it reads left-to-right on screen.',
      { x: 340, y: 80, size: 12, font, rotate: degrees(90) }
    );
    c.write('basic/landscape-via-rotate-90.pdf', await save(doc), {
      desc: 'Reads as landscape on screen, but the MediaBox is portrait with /Rotate 90 and the text is drawn rotated (how many scanners and Word exports do it).',
      tools: [
        'rotate',
        'add text/watermark placement',
        'crop',
        'redact coordinates',
        'n-up',
      ],
      expect: { pages: 1, textPages: [0] },
    });
  }

  // 6. Boxes
  {
    const doc = await newDoc({ title: 'CropBox and friends' });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    let page = doc.addPage(SIZES.Letter);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: 612,
      height: 792,
      color: rgb(1, 0.85, 0.85),
    });
    page.drawText('OUTSIDE THE CROPBOX - you should not see this', {
      x: 20,
      y: 40,
      size: 12,
      font: bold,
      color: rgb(0.8, 0, 0),
    });
    page.drawText('OUTSIDE THE CROPBOX', {
      x: 20,
      y: 760,
      size: 12,
      font: bold,
      color: rgb(0.8, 0, 0),
    });
    page.drawRectangle({
      x: 72,
      y: 72,
      width: 468,
      height: 648,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0.5, 0),
      borderWidth: 2,
    });
    label(page, bold, [
      'CropBox [72 72 540 720]',
      'MediaBox is full Letter; viewers show only the white area',
    ]);
    page.setCropBox(72, 72, 468, 648);
    page = doc.addPage([684, 864]);
    // bleed/trim/art layout: 0.5in bleed around Letter
    page.drawRectangle({
      x: 0,
      y: 0,
      width: 684,
      height: 864,
      color: rgb(0.85, 0.9, 1),
    });
    page.drawRectangle({
      x: 27,
      y: 27,
      width: 630,
      height: 810,
      color: rgb(0.95, 0.97, 1),
    });
    page.drawRectangle({
      x: 36,
      y: 36,
      width: 612,
      height: 792,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.5,
    });
    for (const [x, y] of [
      [36, 36],
      [648, 36],
      [36, 828],
      [648, 828],
    ]) {
      page.drawLine({
        start: { x: x - 30, y },
        end: { x: x - 8, y },
        thickness: 0.5,
      });
      page.drawLine({
        start: { x: x + 8, y },
        end: { x: x + 30, y },
        thickness: 0.5,
      });
      page.drawLine({
        start: { x, y: y - 30 },
        end: { x, y: y - 8 },
        thickness: 0.5,
      });
      page.drawLine({
        start: { x, y: y + 8 },
        end: { x, y: y + 30 },
        thickness: 0.5,
      });
    }
    label(page, bold, [
      'Media / Bleed / Trim / Art boxes',
      'MediaBox 684x864, BleedBox 9pt outside trim',
      'TrimBox = Letter, ArtBox 1in inside trim, crop marks',
    ]);
    page.setBleedBox(27, 27, 630, 810);
    page.setTrimBox(36, 36, 612, 792);
    page.setArtBox(108, 108, 468, 648);
    page.drawText('ArtBox', { x: 112, y: 112, size: 9, font });
    page = doc.addPage(SIZES.A4);
    label(page, bold, [
      'CropBox larger than MediaBox',
      'Must be clipped to the MediaBox (A4)',
    ]);
    page.setCropBox(-50, -50, 700, 950);
    page = doc.addPage(SIZES.Letter);
    page.setMediaBox(-306, -396, 612, 792);
    page.drawText('Origin (0,0) is the page centre here', {
      x: -110,
      y: 0,
      size: 14,
      font: bold,
    });
    page.drawCircle({ x: 0, y: 0, size: 4, color: rgb(1, 0, 0) });
    page.drawText('MediaBox [-306 -396 306 396]', {
      x: -290,
      y: 370,
      size: 10,
      font,
    });
    c.write('basic/page-boxes-crop-trim-bleed.pdf', await save(doc), {
      desc: 'Page 1: CropBox smaller than MediaBox (red text outside the crop must stay hidden). Page 2: Bleed/Trim/Art boxes with crop marks. Page 3: CropBox bigger than MediaBox. Page 4: MediaBox with a negative origin.',
      tools: [
        'crop',
        'resize',
        'print (which box)',
        'redact/add text coordinates',
        'compare',
        'flatten',
        'PDF to image',
      ],
      expect: { pages: 4 },
    });
  }

  // 7. Page labels
  {
    const doc = await newDoc({ title: 'Page labels' });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const labels = [
      'i',
      'ii',
      'iii',
      'iv',
      '1',
      '2',
      '3',
      '4',
      '5',
      'A-1',
      'A-2',
      'A-3',
    ];
    labels.forEach((l, i) => {
      const page = doc.addPage(SIZES.Letter);
      label(page, font, [
        `Label "${l}"`,
        `Physical page ${i + 1} of ${labels.length}`,
        i < 4
          ? 'Front matter (lower roman)'
          : i < 9
            ? 'Body (decimal)'
            : 'Appendix (prefix "A-")',
      ]);
    });
    pageLabels(doc, [
      { start: 0, style: 'r' },
      { start: 4, style: 'D' },
      { start: 9, style: 'D', prefix: 'A-' },
    ]);
    c.write('basic/page-labels-roman-decimal-prefix.pdf', await save(doc), {
      desc: '12 pages with /PageLabels: i-iv, then 1-5, then A-1..A-3. Each page prints its expected label.',
      tools: [
        'page navigation / go to page',
        'organise (labels in thumbnails)',
        'split/extract ranges',
        'add page numbers',
        'print ranges',
      ],
      expect: { pages: 12, pageLabels: labels },
    });
  }

  // 8. Standard 14 fonts
  {
    const doc = await newDoc({ title: 'The standard 14 fonts' });
    const page = doc.addPage(SIZES.Letter);
    let y = 740;
    for (const name of Object.values(StandardFonts)) {
      const font = await doc.embedFont(name);
      const sample =
        name === 'Symbol'
          ? 'αβγδεπθσω ∑∏∫√∞≈ '
          : name === 'ZapfDingbats'
            ? '✓✔✗✘✈✉✍✎❤➔ '
            : 'The quick brown fox jumps over the lazy dog 0123456789 ';
      const labelFont = await doc.embedFont(StandardFonts.Helvetica);
      page.drawText(name, {
        x: 50,
        y: y + 14,
        size: 8,
        font: labelFont,
        color: rgb(0.4, 0.4, 0.4),
      });
      page.drawText(sample, { x: 50, y, size: 13, font });
      y -= 48;
    }
    c.write('basic/standard-14-fonts.pdf', await save(doc), {
      desc: 'Samples of all 14 standard (non-embedded) PDF fonts, including Symbol and ZapfDingbats.',
      tools: [
        'edit text',
        'find/copy text',
        'font substitution',
        'PDF/A (non-embedded fonts)',
        'flatten',
      ],
      expect: { pages: 1, textPages: [0] },
    });
  }

  // 9. Embedded TrueType with Unicode text
  {
    const doc = await newDoc({ title: 'Embedded TrueType font' });
    doc.registerFontkit(fontkit);
    const arial = await doc.embedFont(
      readFileSync('C:/Windows/Fonts/arial.ttf'),
      { subset: true }
    );
    const page = doc.addPage(SIZES.A4);
    const lines = [
      'Embedded, subset Arial (Identity-H, ToUnicode):',
      'Français: àâçéèêëîïôûùüÿ œ æ — « guillemets »',
      'Deutsch: Größe, Straße, Äpfel, Öl, Übung',
      'Polski: zażółć gęślą jaźń   Čeština: příliš žluťoučký kůň',
      'Türkçe: İstanbul, ığdır, şeker   Română: țară, șoc',
      'Ελληνικά: Γειά σου Κόσμε — αβγδεζηθ',
      'Русский: Съешь же ещё этих мягких французских булок',
      'Symbols: € £ ¥ ₹ © ® ™ ° ± × ÷ ≤ ≥ ≠ ∞ µ ½ ¼ ¾ †‡ •',
    ];
    lines.forEach((t, i) =>
      page.drawText(t, {
        x: 50,
        y: 780 - i * 26,
        size: i ? 13 : 15,
        font: arial,
      })
    );
    c.write('basic/embedded-truetype-unicode.pdf', await save(doc), {
      desc: 'Accented Latin, Greek, Cyrillic and symbols in an embedded subset TrueType font (pdf-lib + fontkit).',
      tools: [
        'find/copy text',
        'edit text (missing glyphs in subset)',
        'redact',
        'PDF to Word/text',
      ],
      expect: { pages: 1, textPages: [0], textCounts: { Straße: 1 } },
    });
  }

  // 10. Hand-written minimal / version files
  {
    const content = 'BT /F1 24 Tf 72 700 Td (Minimal hand-written PDF) Tj ET';
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      rawStream(content),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    c.write('basic/minimal-handwritten.pdf', rawPdf(objs, { version: '1.4' }), {
      desc: 'A ~600-byte PDF written by hand: one page, one line, no Info dictionary, uncompressed.',
      tools: [
        'every tool smoke test',
        'metadata (none present)',
        'repair (nothing to fix)',
      ],
      expect: { pages: 1, textPages: [0] },
    });
    c.write(
      'basic/pdf-1.3-header.pdf',
      rawPdf(
        objs.map((o) =>
          o.replace('Minimal hand-written PDF', 'PDF 1.3 header')
        ),
        { version: '1.3' }
      ),
      {
        desc: 'Old PDF 1.3 header (pre-transparency), hand-written.',
        tools: [
          'version handling',
          'PDF/A',
          'compress',
          'merge (mixed versions)',
        ],
        expect: { pages: 1 },
      }
    );
    c.write(
      'basic/pdf-2.0-header.pdf',
      rawPdf(
        objs.map((o) =>
          o.replace('Minimal hand-written PDF', 'PDF 2.0 header')
        ),
        { version: '2.0' }
      ),
      {
        desc: 'PDF 2.0 header, hand-written (no Info dictionary, as 2.0 prefers).',
        tools: ['version handling', 'merge (mixed versions)', 'metadata'],
        expect: { pages: 1 },
      }
    );
  }

  // 11. Nested page tree with inherited attributes
  {
    const font = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
    const objs = [];
    const add = (b) => (objs.push(b), objs.length);
    add('<< /Type /Catalog /Pages 2 0 R >>'); // 1
    add('PLACEHOLDER_ROOT'); // 2: root Pages
    add(font); // 3
    const pageObjs = [];
    const makePage = (parent, text, extra = '') => {
      const s = add(rawStream(`BT /F1 20 Tf 60 600 Td (${text}) Tj ET`));
      const p = add(
        `<< /Type /Page /Parent ${parent} 0 R /Contents ${s} 0 R ${extra} >>`
      );
      pageObjs.push(p);
      return p;
    };
    // branch A (inherits MediaBox Letter from root, Rotate 0)
    const branchA = add('PLACEHOLDER_A');
    const a1 = makePage(
      branchA,
      'Page 1: inherits MediaBox + Resources from root'
    );
    const a2 = makePage(branchA, 'Page 2: inherits from root');
    // branch B inherits A4 MediaBox and Rotate 90 from its own node, with sub-branch
    const branchB = add('PLACEHOLDER_B');
    const b1 = makePage(
      branchB,
      'Page 3: inherits A4 + /Rotate 90 from branch B'
    );
    const branchC = add('PLACEHOLDER_C');
    const c1 = makePage(
      branchC,
      'Page 4: deeper branch C, /Rotate 0 overrides'
    );
    const c2 = makePage(
      branchC,
      'Page 5: own MediaBox (Legal)',
      '/MediaBox [0 0 612 1008]'
    );
    const b2 = makePage(branchB, 'Page 6: back in branch B');
    objs[1] = `<< /Type /Pages /Kids [${branchA} 0 R ${branchB} 0 R] /Count 6 /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> >>`;
    objs[branchA - 1] =
      `<< /Type /Pages /Parent 2 0 R /Kids [${a1} 0 R ${a2} 0 R] /Count 2 >>`;
    objs[branchB - 1] =
      `<< /Type /Pages /Parent 2 0 R /Kids [${b1} 0 R ${branchC} 0 R ${b2} 0 R] /Count 4 /MediaBox [0 0 595 842] /Rotate 90 >>`;
    objs[branchC - 1] =
      `<< /Type /Pages /Parent ${branchB} 0 R /Kids [${c1} 0 R ${c2} 0 R] /Count 2 /Rotate 0 >>`;
    c.write('basic/nested-page-tree-inherited.pdf', rawPdf(objs), {
      desc: '6 pages in a 3-level page tree; MediaBox, /Rotate and Resources are inherited from parent nodes (and overridden in places), as many older producers write them.',
      tools: [
        'split/extract (inheritance must be copied)',
        'rotate',
        'merge',
        'organise/reorder',
        'delete pages',
      ],
      expect: { pages: 6, textPages: [0, 5] },
    });
  }

  // 12. UserUnit
  {
    const doc = await newDoc({ title: 'UserUnit' });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([720, 360]);
    page.node.set(N('UserUnit'), PDFNumber.of(10));
    frame(page);
    label(page, font, [
      '/UserUnit 10',
      'MediaBox 720 x 360 units = 100 x 50 inches (a banner)',
    ]);
    c.write('basic/userunit-banner.pdf', await save(doc), {
      desc: 'A page with /UserUnit 10: 720x360 units means 100x50 inches. Few tools honour it.',
      tools: ['page size readout', 'print/fit', 'resize', 'edge case'],
      expect: { pages: 1 },
    });
  }
}

export function wrap(text, font, size, maxW) {
  const out = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) > maxW && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}
