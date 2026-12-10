/**
 * scanned/: image-only pages (no text layer) for OCR, in many conditions,
 * plus mixed and already-OCR'd files.
 */
import { deflateSync } from 'node:zlib';
import { PDFLib, PNG, SIZES, newDoc } from '../lib/common.mjs';
import { scan } from '../lib/electron.mjs';
import { prose } from '../lib/text.mjs';
import { wrap } from './basic.mjs';

const {
  StandardFonts,
  pushGraphicsState,
  popGraphicsState,
  concatTransformationMatrix,
  drawObject,
  setTextRenderingMode,
  TextRenderingMode,
} = PDFLib;

/** Puts a scan result on its own page (page size from pixels and dpi) */
async function addScanPage(d, res) {
  const w = (res.width * 72) / res.dpi;
  const h = (res.height * 72) / res.dpi;
  const img = res.dataUrl.startsWith('data:image/png')
    ? await d.embedPng(res.bytes)
    : await d.embedJpg(res.bytes);
  const page = d.addPage([w, h]);
  page.drawImage(img, { x: 0, y: 0, width: w, height: h });
  return page;
}

const letterBlocks = (seed, title = 'Bluepine Logistics LLC') => {
  const p = prose(seed);
  return [
    { type: 'h1', text: title },
    {
      type: 'p',
      text: '88 Old Mill Road, Suite 300 · Riverton, WY 82501 · (555) 014-2290',
      size: 9,
    },
    { type: 'rule' },
    { type: 'p', text: 'January 5, 2026', align: 'right' },
    {
      type: 'p',
      text: 'Ms. Avery Lindqvist, Harborview Analytics Inc., 1420 Larkspur Avenue, Springfield, IL 62704',
    },
    { type: 'space', size: 8 },
    {
      type: 'p',
      text: 'Re: Invoice INV-2026-00417 and delivery schedule',
      bold: true,
    },
    { type: 'p', text: 'Dear Ms. Lindqvist,' },
    { type: 'p', text: p.paragraph(4, 5) },
    { type: 'p', text: p.paragraph(4, 6) },
    {
      type: 'p',
      text: `The total due is $5,412.50, payable by February 4, 2026. Please contact jordan.okafor@example.com with questions. ${p.sentence()}`,
    },
    { type: 'p', text: p.paragraph(3, 4) },
    { type: 'p', text: 'Sincerely,' },
    { type: 'space', size: 20 },
    { type: 'p', text: 'Jordan Okafor, Managing Director' },
  ];
};

const reportBlocks = (seed, n) => {
  const p = prose(seed);
  const blocks = [
    { type: 'h1', text: `Field Report — Section ${n}` },
    {
      type: 'p',
      text: `Prepared January ${n + 4}, 2026 · Page ${n}`,
      size: 9,
      italic: true,
    },
  ];
  for (let i = 0; i < 3; i++) {
    blocks.push({ type: 'h2', text: `${n}.${i + 1} ${p.title()}` });
    blocks.push({ type: 'p', text: p.paragraph(4, 6) });
  }
  if (n % 3 === 0)
    blocks.push({
      type: 'table',
      rows: [
        ['Site', 'Visits', 'Issues', 'Status'],
        ['Riverton', '14', '2', 'Open'],
        ['Fairview', '9', '0', 'Closed'],
        ['Salem', '21', '5', 'Open'],
      ],
    });
  blocks.push({ type: 'p', text: p.paragraph(3, 5) });
  return blocks;
};

export async function build(c) {
  const noText = { noTextPages: 'all' };
  const ocrTools = [
    'OCR (make searchable)',
    'OCR language choice',
    'deskew',
    'find (nothing until OCR)',
    'compress scans',
    'PDF to Word via OCR',
  ];

  const one = async (file, opts, desc, extraTools = []) => {
    const d = await newDoc({ title: file.replace(/\.pdf$/, '') });
    const pages = Array.isArray(opts) ? opts : [opts];
    for (const o of pages) await addScanPage(d, await scan(o));
    c.write(`scanned/${file}`, await d.save({ useObjectStreams: false }), {
      desc,
      tools: [...ocrTools, ...extraTools],
      expect: { pages: pages.length, ...noText },
    });
  };

  await one(
    'scan-clean-letter.pdf',
    { seed: 1, dpi: 200, blocks: letterBlocks(1), blur: 0.4, noise: 8 },
    'A clean 200 dpi scan of a one-page business letter (JPEG, no text layer).'
  );
  await one(
    'scan-skewed.pdf',
    [
      {
        seed: 2,
        dpi: 200,
        blocks: letterBlocks(2),
        skew: 3,
        blur: 0.5,
        noise: 10,
      },
      {
        seed: 3,
        dpi: 200,
        blocks: reportBlocks(3, 2),
        skew: -2.5,
        blur: 0.5,
        noise: 10,
        edge: true,
      },
    ],
    'Two pages scanned crooked: page 1 turned +3 degrees, page 2 -2.5 degrees with a dark scanner edge.',
    ['deskew / straighten']
  );
  await one(
    'scan-rotated-90.pdf',
    {
      seed: 4,
      dpi: 150,
      blocks: letterBlocks(4),
      rotate: 90,
      blur: 0.4,
      noise: 8,
    },
    'A portrait letter scanned sideways: the page is landscape and the text runs bottom-to-top (90 degrees).',
    ['rotate', 'auto-rotate / orientation detection']
  );
  await one(
    'scan-upside-down-180.pdf',
    {
      seed: 5,
      dpi: 150,
      blocks: reportBlocks(5, 1),
      rotate: 180,
      blur: 0.4,
      noise: 8,
    },
    'A page scanned upside down (180 degrees).',
    ['rotate', 'auto-rotate / orientation detection']
  );
  await one(
    'scan-low-contrast-grey.pdf',
    {
      seed: 6,
      dpi: 200,
      blocks: letterBlocks(6),
      grey: true,
      low: 105,
      high: 190,
      blur: 0.7,
      noise: 6,
      paper: '#e8e6e0',
    },
    'A faded greyscale scan: text and paper squeezed into a narrow grey range (low contrast).',
    ['enhance / contrast', 'grayscale']
  );
  await one(
    'scan-noisy-speckled.pdf',
    {
      seed: 7,
      dpi: 200,
      blocks: reportBlocks(7, 3),
      noise: 45,
      speckle: 0.004,
      stains: 3,
      holes: true,
      edge: true,
      skew: 1.2,
      blur: 0.6,
    },
    'A dirty scan: heavy grain, salt-and-pepper speckles, coffee stains, three punch holes, a dark edge and a slight tilt.',
    ['despeckle / clean up', 'compress']
  );
  {
    const pages = Array.from({ length: 10 }, (_, i) => ({
      seed: 20 + i,
      dpi: 150,
      blocks: reportBlocks(20 + i, i + 1),
      skew: ((i % 5) - 2) * 0.4,
      noise: 12,
      blur: 0.5,
      quality: 0.75,
    }));
    await one(
      'scan-multipage-10.pdf',
      pages,
      'A 10-page scanned field report at 150 dpi with small tilts that vary page to page and a table on pages 3, 6 and 9.',
      ['split', 'OCR all pages / page range']
    );
  }
  await one(
    'scan-high-dpi-300.pdf',
    {
      seed: 8,
      dpi: 300,
      blocks: letterBlocks(8),
      blur: 0.3,
      noise: 6,
      quality: 0.9,
    },
    'A 300 dpi scan (2550 x 3300 px): sharper but bigger.',
    ['compress / downsample']
  );
  await one(
    'scan-lossless-png-grey.pdf',
    {
      seed: 9,
      dpi: 150,
      blocks: reportBlocks(9, 4),
      grey: true,
      type: 'png',
      noise: 4,
    },
    'A greyscale scan stored as a lossless PNG (Flate) instead of JPEG.',
    ['compress (JPEG conversion)']
  );
  {
    const form = [
      { type: 'h1', text: 'Vehicle Service Request' },
      {
        type: 'p',
        text: 'Fill in by hand. Use block capitals.',
        size: 9,
        italic: true,
      },
      { type: 'field', label: 'Customer name:', value: 'Mateo Alvarez' },
      { type: 'field', label: 'Phone:', value: '(212) 555-0147' },
      { type: 'field', label: 'Email:', value: 'mateo.alvarez@example.com' },
      {
        type: 'field',
        label: 'Vehicle / plate:',
        value: 'Blue hatchback · 7ABC123',
      },
      { type: 'field', label: 'Date dropped off:', value: '01/05/2026' },
      { type: 'space', size: 6 },
      { type: 'p', text: 'Services requested:', bold: true },
      { type: 'checkbox', label: 'Oil change', checked: true },
      { type: 'checkbox', label: 'Tyre rotation', checked: false },
      { type: 'checkbox', label: 'Brake inspection', checked: true },
      { type: 'checkbox', label: 'Air conditioning', checked: false },
      { type: 'field', label: 'Notes:', value: 'Squeak from front left wheel' },
      { type: 'field', label: 'Signature:', value: 'M. Alvarez' },
    ];
    await one(
      'scan-handwritten-form.pdf',
      { seed: 10, dpi: 200, blocks: form, skew: -1, noise: 12, blur: 0.5 },
      'A scanned paper form filled in by hand (handwriting font), with ticked and empty checkboxes.',
      ['form detection on scans', 'OCR handwriting (hard)', 'redact on scans']
    );
  }
  {
    const inv = [
      { type: 'h1', text: 'INVOICE 2026-117' },
      {
        type: 'p',
        text: 'Northgate Engineering GmbH · Musterstraße 12, 10115 Berlin',
      },
      { type: 'p', text: 'Date: 5 January 2026     Due: 4 February 2026' },
      { type: 'space', size: 6 },
      {
        type: 'table',
        rows: [
          ['Item', 'Qty', 'Unit (EUR)', 'Total (EUR)'],
          ['Calibration service', '2', '450,00', '900,00'],
          ['Sensor kit', '5', '120,00', '600,00'],
          ['Travel', '1', '85,50', '85,50'],
          ['', '', 'Net', '1.585,50'],
          ['', '', 'VAT 19%', '301,25'],
          ['', '', 'TOTAL', '1.886,75'],
        ],
      },
      { type: 'p', text: 'IBAN DE89 3704 0044 0532 0130 00 · VAT DE123456789' },
    ];
    await one(
      'scan-table-invoice.pdf',
      { seed: 11, dpi: 200, blocks: inv, noise: 10, blur: 0.5, skew: 0.6 },
      'A scanned German invoice with a ruled table and European number formats.',
      ['OCR tables / PDF to Excel', 'redact on scans']
    );
  }
  await one(
    'scan-multilingual.pdf',
    [
      {
        seed: 12,
        dpi: 200,
        blocks: [
          { type: 'h1', text: 'Avis aux clients' },
          {
            type: 'p',
            text: 'Ce document est destiné uniquement aux tests. La réunion aura lieu le 5 janvier 2026 à 10 h. Les élèves étudient à l’école ; où êtes-vous ? Ça va très bien, merci.',
          },
          { type: 'h1', text: 'Kundenhinweis' },
          {
            type: 'p',
            text: 'Dieses Dokument dient nur zu Testzwecken. Die Besprechung findet am 5. Januar 2026 statt. Größe, Straße, übermäßig, Äpfel und Öl.',
          },
          { type: 'h1', text: 'Aviso a los clientes' },
          {
            type: 'p',
            text: 'Este documento es solo para pruebas. La reunión será el 5 de enero de 2026. ¿Dónde está el niño? ¡Señor Muñoz, mañana!',
          },
        ],
        noise: 8,
        blur: 0.4,
      },
      {
        seed: 13,
        dpi: 200,
        blocks: [
          { type: 'h1', text: 'सूचना', font: 'Nirmala UI' },
          {
            type: 'p',
            text: 'यह दस्तावेज़ केवल परीक्षण के लिए बनाया गया है। बैठक 5 जनवरी 2026 को सुबह 10 बजे होगी। चालान संख्या 4417 है।',
            font: 'Nirmala UI',
            size: 14,
          },
          { type: 'h1', text: 'Объявление', font: 'Arial' },
          {
            type: 'p',
            text: 'Этот документ предназначен только для тестирования. Встреча состоится 5 января 2026 года.',
            font: 'Arial',
            size: 13,
          },
        ],
        noise: 8,
        blur: 0.4,
      },
    ],
    'Two scanned pages: French, German and Spanish on page 1; Hindi (Devanagari) and Russian on page 2. For choosing OCR languages.'
  );
  await one(
    'scan-receipt-narrow.pdf',
    {
      seed: 14,
      dpi: 200,
      widthIn: 3.15,
      heightIn: 7,
      grey: true,
      low: 40,
      high: 225,
      noise: 18,
      blur: 0.8,
      skew: 2,
      blocks: [
        {
          type: 'p',
          text: 'SAFFRON & SAGE MARKET',
          bold: true,
          align: 'center',
          font: 'Consolas',
          size: 10,
        },
        {
          type: 'p',
          text: '5 Kestrel Lane, Fairview OR',
          align: 'center',
          font: 'Consolas',
          size: 8,
        },
        { type: 'rule' },
        ...[
          'Oat milk 1L      3.49',
          'Sourdough        5.25',
          'Bananas 1kg      1.89',
          'Coffee 250g     11.99',
          'Eggs x12         4.75',
        ].map((t) => ({
          type: 'p',
          text: t,
          font: 'Consolas',
          size: 9,
          after: 0,
        })),
        { type: 'rule' },
        {
          type: 'p',
          text: 'TOTAL           27.37',
          font: 'Consolas',
          bold: true,
          size: 10,
        },
        { type: 'p', text: 'VISA ************1111', font: 'Consolas', size: 8 },
        { type: 'p', text: '01/05/2026 09:41', font: 'Consolas', size: 8 },
      ],
    },
    'A narrow, crumpled-looking till receipt scan in greyscale.',
    ['OCR receipts', 'resize']
  );

  // 1-bit (fax / bilevel) scan
  {
    const res = await scan({
      seed: 15,
      dpi: 200,
      blocks: letterBlocks(15, 'FAX TRANSMISSION'),
      grey: true,
      type: 'png',
      blur: 0.3,
      noise: 30,
      speckle: 0.002,
    });
    const png = PNG.sync.read(res.bytes);
    const rowBytes = Math.ceil(png.width / 8);
    const bits = Buffer.alloc(rowBytes * png.height, 0);
    for (let y = 0; y < png.height; y++)
      for (let x = 0; x < png.width; x++)
        if (png.data[(y * png.width + x) * 4] > 150)
          bits[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
    const d = await newDoc({ title: '1-bit fax scan' });
    const w = (png.width * 72) / 200;
    const h = (png.height * 72) / 200;
    const page = d.addPage([w, h]);
    const img = d.context.register(
      d.context.stream(deflateSync(bits), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: png.width,
        Height: png.height,
        ColorSpace: 'DeviceGray',
        BitsPerComponent: 1,
        Filter: 'FlateDecode',
      })
    );
    const name = page.node.newXObject('Fax', img);
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(w, 0, 0, h, 0, 0),
      drawObject(name),
      popGraphicsState()
    );
    c.write(
      'scanned/scan-1bit-fax.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'A black-and-white 1-bit (bilevel) scan like a fax: one bit per pixel, Flate compressed, with speckle noise.',
        tools: [...ocrTools, '1-bit image handling (compress, extract images)'],
        expect: { pages: 1, ...noText },
      }
    );
  }

  // Mixed text and scans
  {
    const d = await newDoc({ title: 'Mixed text and scanned pages' });
    const font = await d.embedFont(StandardFonts.TimesRoman);
    const bold = await d.embedFont(StandardFonts.TimesRomanBold);
    const p = prose(16);
    const textPage = (n) => {
      const page = d.addPage(SIZES.Letter);
      page.drawText(`Page ${n}: born-digital text`, {
        x: 72,
        y: 720,
        size: 18,
        font: bold,
      });
      let y = 690;
      for (const ln of wrap(
        `${p.paragraph(5, 7)} ${p.paragraph(5, 7)}`,
        font,
        12,
        468
      )) {
        page.drawText(ln, { x: 72, y, size: 12, font });
        y -= 16;
      }
    };
    textPage(1);
    await addScanPage(
      d,
      await scan({
        seed: 17,
        dpi: 150,
        blocks: [
          { type: 'h1', text: 'Page 2: scanned (image only)' },
          ...reportBlocks(17, 2).slice(1),
        ],
        noise: 10,
        blur: 0.5,
      })
    );
    textPage(3);
    await addScanPage(
      d,
      await scan({
        seed: 18,
        dpi: 150,
        blocks: [
          { type: 'h1', text: 'Page 4: scanned (image only)' },
          ...reportBlocks(18, 4).slice(1),
        ],
        noise: 10,
        blur: 0.5,
        skew: 1.5,
      })
    );
    textPage(5);
    c.write(
      'scanned/mixed-text-and-scanned.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Five pages: 1, 3 and 5 have real text; 2 and 4 are scanned images with no text. OCR should only need pages 2 and 4.',
        tools: [
          'OCR (skip pages that have text)',
          'find (misses pages 2 and 4)',
          'compress',
          'remove blank pages',
        ],
        expect: { pages: 5, textPages: [0, 2, 4], noTextPages: [1, 3] },
      }
    );
  }

  // Already OCR'd: image with an invisible text layer
  {
    const res = await scan({
      seed: 19,
      dpi: 150,
      blocks: letterBlocks(19),
      noise: 8,
      blur: 0.4,
    });
    const d = await newDoc({ title: 'Searchable scan (already OCRed)' });
    const page = await addScanPage(d, res);
    const font = await d.embedFont(StandardFonts.Helvetica);
    const k = 72 / res.dpi;
    const H = page.getHeight();
    page.pushOperators(
      pushGraphicsState(),
      setTextRenderingMode(TextRenderingMode.Invisible)
    );
    for (const ln of res.lines) {
      const size = ln.size * k * 0.92;
      page.drawText(ln.text.replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '?'), {
        x: ln.x * k,
        y: H - ln.y * k,
        size,
        font,
      });
    }
    page.pushOperators(popGraphicsState());
    c.write(
      'scanned/scan-already-ocrd.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'A scanned letter that already has an invisible OCR text layer (text render mode 3) under the image, like the output of an OCR tool: searchable and selectable.',
        tools: [
          'OCR (should detect existing text / skip or redo)',
          'find',
          'copy text',
          'redact on OCRd scans (must remove text and image area)',
        ],
        expect: { pages: 1, textPages: [0], textIncludes: ['INV-2026-00417'] },
      }
    );
  }
}
