/**
 * convert-inputs/: non-PDF files for the "X to PDF" tools: images, text and
 * markup, data files, office documents (where they can be written validly
 * without an office suite), e-mail, e-books and comic archives.
 */
import { writeFileSync } from 'node:fs';
import { PNG, require } from '../lib/common.mjs';
import { logo, photo, scan } from '../lib/electron.mjs';
import { bmp, gif, jpegWithOrientation, psd, tiff } from '../lib/formats.mjs';
import { contact, esc, prose } from '../lib/text.mjs';

const JSZip = require('jszip');
const XLSX = require('xlsx');

const rgba = (pngBytes) => PNG.sync.read(Buffer.from(pngBytes));
const zip = async (files, { mimetypeFirst } = {}) => {
  const z = new JSZip();
  if (mimetypeFirst)
    z.file('mimetype', mimetypeFirst, {
      compression: 'STORE',
      createFolders: false,
    });
  for (const [name, data] of Object.entries(files))
    z.file(name, data, { createFolders: false });
  return z.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    mimeType: mimetypeFirst,
  });
};

/** Simple table of sample rows used by several data formats */
function rows(n = 40) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = contact(i);
    out.push({
      id: 1000 + i,
      name: p.name,
      email: p.email,
      city: p.city,
      amount: Math.round(((i * 7919) % 100000) / 3) / 10,
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      paid: i % 3 !== 0,
    });
  }
  return out;
}

export async function build(c) {
  const img = (rel, bytes, desc, tools, magic) =>
    c.write(`convert-inputs/images/${rel}`, bytes, {
      desc,
      tools,
      expect: magic ? { magic } : {},
    });

  // ---------- Images ----------
  const ph = await photo({ w: 1600, h: 1067, seed: 7001, quality: 0.9 });
  img(
    'photo-landscape.jpg',
    ph.bytes,
    '1600x1067 JPEG photo (landscape).',
    ['JPG to PDF', 'image to PDF'],
    'ffd8ff'
  );
  const tall = await photo({ w: 900, h: 1500, seed: 7002, quality: 0.9 });
  img(
    'photo-portrait.jpg',
    tall.bytes,
    '900x1500 JPEG photo (portrait).',
    ['JPG to PDF', 'image to PDF (orientation, fit)'],
    'ffd8ff'
  );
  img(
    'exif-orientation-6-rotate-90.jpg',
    jpegWithOrientation(ph.bytes, 6),
    'The landscape photo with an EXIF Orientation=6 tag: viewers that honour EXIF show it as portrait (rotated 90° clockwise). Does the PDF come out the same way up as the image viewer shows it?',
    ['JPG to PDF (EXIF rotation)', 'image to PDF'],
    'ffd8ff'
  );
  img(
    'exif-orientation-3-upside-down.jpg',
    jpegWithOrientation(tall.bytes, 3),
    'Portrait photo with EXIF Orientation=3 (displayed rotated 180°).',
    ['JPG to PDF (EXIF rotation)'],
    'ffd8ff'
  );
  const huge = await photo({ w: 6000, h: 4000, seed: 7003, quality: 0.92 });
  img(
    'large-24-megapixel.jpg',
    huge.bytes,
    '6000x4000 (24 MP) JPEG: memory and downscaling.',
    ['JPG to PDF (large image)', 'image to PDF', 'compress after conversion'],
    'ffd8ff'
  );
  const pngPhoto = await photo({ w: 1200, h: 800, seed: 7004, type: 'png' });
  img(
    'photo.png',
    pngPhoto.bytes,
    '1200x800 RGB PNG photo.',
    ['PNG to PDF', 'image to PDF'],
    '89504e47'
  );
  const lg = await logo({ w: 800, h: 400, seed: 7005, name: 'Northwind' });
  img(
    'logo-transparent.png',
    lg.bytes,
    'PNG logo with an alpha channel (transparent background). The PDF should not get a black background.',
    ['PNG to PDF (transparency)', 'add image / watermark'],
    '89504e47'
  );
  {
    const src = rgba(pngPhoto.bytes);
    const g = new PNG({ width: src.width, height: src.height });
    src.data.copy(g.data);
    img(
      'greyscale.png',
      PNG.sync.write(g, {
        colorType: 0,
        inputColorType: 6,
        inputHasAlpha: true,
      }),
      '8-bit greyscale PNG (colour type 0).',
      ['PNG to PDF (greyscale)'],
      '89504e47'
    );
    const tiny = new PNG({ width: 1, height: 1 });
    tiny.data.set([220, 40, 40, 255]);
    img(
      'one-pixel.png',
      PNG.sync.write(tiny),
      'A single red pixel (1x1). Edge case for scaling and page size.',
      ['PNG to PDF (tiny image)'],
      '89504e47'
    );
    const strip = new PNG({ width: 4000, height: 120 });
    for (let x = 0; x < 4000; x++)
      for (let y = 0; y < 120; y++) {
        const i = (y * 4000 + x) * 4;
        strip.data.set([(x / 16) % 256, 120, 255 - ((x / 16) % 256), 255], i);
      }
    img(
      'panorama-strip-4000x120.png',
      PNG.sync.write(strip),
      'Extreme aspect ratio (33:1) panorama strip.',
      ['PNG to PDF (aspect ratio, fit)'],
      '89504e47'
    );
  }
  const small = rgba(
    (await photo({ w: 480, h: 320, seed: 7006, type: 'png' })).bytes
  );
  img(
    'photo.bmp',
    bmp(small),
    '480x320 24-bit BMP.',
    ['BMP to PDF', 'image to PDF'],
    '424d'
  );
  img(
    'photo.gif',
    gif([small]),
    '480x320 GIF (256-colour palette).',
    ['GIF to PDF', 'image to PDF'],
    '47494638'
  );
  {
    const frames = [];
    for (let f = 0; f < 4; f++) {
      const fr = new PNG({ width: 200, height: 200 });
      for (let y = 0; y < 200; y++)
        for (let x = 0; x < 200; x++) {
          const on =
            Math.hypot(
              x - 100 - 60 * Math.cos((f * Math.PI) / 2),
              y - 100 - 60 * Math.sin((f * Math.PI) / 2)
            ) < 30;
          fr.data.set(
            on ? [230, 80, 30, 255] : [0, 0, 0, 0],
            (y * 200 + x) * 4
          );
        }
      frames.push(fr);
    }
    img(
      'animated-4-frames-transparent.gif',
      gif(frames, { transparent: true, delay: 40 }),
      'Animated GIF, 4 frames, transparent background. Usually only the first frame is converted.',
      ['GIF to PDF (animation, transparency)'],
      '47494638'
    );
  }
  img(
    'photo.webp',
    (await photo({ w: 1200, h: 800, seed: 7007, type: 'webp', quality: 0.85 }))
      .bytes,
    '1200x800 lossy WebP.',
    ['WebP to PDF', 'image to PDF'],
    '52494646'
  );
  {
    const pages = [];
    for (let i = 0; i < 3; i++) {
      const s = await scan({
        seed: 7100 + i,
        dpi: 100,
        type: 'png',
        blocks: [
          { type: 'h1', text: `Multi-page TIFF — page ${i + 1} of 3` },
          { type: 'p', text: prose(7100 + i).paragraph(5, 7) },
          { type: 'p', text: prose(7200 + i).paragraph(5, 7) },
        ],
      });
      pages.push(rgba(s.bytes));
    }
    img(
      'scan-3-pages.tif',
      tiff(pages, { dpi: 100 }),
      'Three-page uncompressed RGB TIFF (scanned letter pages at 100 dpi). Should become a 3-page PDF.',
      ['TIFF to PDF (multi-page)', 'OCR'],
      '49492a00'
    );
    img(
      'photo-single.tiff',
      tiff([small]),
      'Single-page TIFF photo (.tiff extension).',
      ['TIFF to PDF'],
      '49492a00'
    );
  }
  img(
    'photo-flat.psd',
    psd(small),
    'Flat 480x320 RGB Photoshop file (no layers).',
    ['PSD to PDF'],
    '38425053'
  );
  {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b8def"/><stop offset="1" stop-color="#cfe3ff"/></linearGradient>
    <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="3" fill="#2a6f3a" opacity="0.5"/></pattern>
    <filter id="shadow"><feDropShadow dx="4" dy="6" stdDeviation="4" flood-opacity="0.35"/></filter>
  </defs>
  <rect width="800" height="600" fill="url(#sky)"/>
  <circle cx="650" cy="110" r="60" fill="#ffd34d"/>
  <path d="M0 420 Q 200 300 400 420 T 800 420 V600 H0 Z" fill="#3f9d55"/>
  <path d="M0 470 Q 220 400 420 480 T 800 470 V600 H0 Z" fill="url(#dots)"/>
  <g filter="url(#shadow)"><rect x="90" y="330" width="160" height="110" fill="#c0503a"/><polygon points="80,335 170,270 260,335" fill="#7a2e22"/></g>
  <text x="400" y="80" font-family="Segoe UI, Arial, sans-serif" font-size="40" text-anchor="middle" fill="#0b2545">SVG to PDF test</text>
  <text x="400" y="125" font-family="Georgia, serif" font-size="20" text-anchor="middle" fill="#0b2545">gradients · patterns · filters · text · ünïcödé · 日本語</text>
</svg>
`;
    c.write('convert-inputs/images/vector-scene.svg', svg, {
      desc: 'SVG with gradients, a pattern, a drop-shadow filter, curves and Unicode text. Text should stay vector and selectable if possible.',
      tools: ['SVG to PDF', 'image to PDF'],
      expect: {},
    });
  }

  // ---------- Text and markup ----------
  const p = prose(7300);
  const longText = Array.from({ length: 120 }, (_, i) =>
    i % 15 === 0 ? `\n=== Section ${i / 15 + 1} ===\n` : p.paragraph(3, 6)
  ).join('\n\n');
  const t = (rel, data, desc, tools) =>
    c.write(`convert-inputs/text/${rel}`, data, { desc, tools, expect: {} });
  t(
    'plain-utf8.txt',
    `Plain text test file\n====================\n\n${longText}\n`,
    'About 15 pages of plain UTF-8 text with section headings and blank lines.',
    ['TXT to PDF (pagination)']
  );
  t(
    'utf8-with-bom-unicode.txt',
    '﻿UTF-8 with BOM\n\nFrançais: « Ça va très bien », Deutsch: Größe, Straße\nΕλληνικά: Καλημέρα κόσμε\nРусский: Съешь же ещё этих мягких французских булок\n日本語: いろはにほへと ちりぬるを\n中文: 我能吞下玻璃而不伤身体\n한국어: 다람쥐 헌 쳇바퀴에 타고파\nहिन्दी: नमस्ते दुनिया\nEmoji: 🚀 📄 ✅ 👍🏽\nMath: ∀x ∈ ℝ, x² ≥ 0; ∑ᵢ aᵢ ≤ ∞\n',
    'UTF-8 with a byte-order mark and text in eight scripts plus emoji: missing glyphs show up as boxes.',
    ['TXT to PDF (fonts, encoding)']
  );
  t(
    'utf16le-with-bom.txt',
    Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(
        'UTF-16 little-endian text with a BOM.\r\nWindows line endings.\r\nÜmlauts: äöü — 日本語\r\n',
        'utf16le'
      ),
    ]),
    'UTF-16LE with a BOM and CRLF line endings (as saved by Windows Notepad "Unicode").',
    ['TXT to PDF (encoding detection)']
  );
  t(
    'windows-1252-legacy.txt',
    Buffer.from(
      'Legacy Windows-1252 text: caf\xe9, na\xefve, \x93smart quotes\x94, \x80 euro, \xa3 pound.\r\n',
      'latin1'
    ),
    'Windows-1252 (not UTF-8): é, ï, curly quotes, € and £ as single bytes. Wrong decoding shows replacement characters.',
    ['TXT to PDF (legacy encoding)']
  );
  t(
    'long-lines-and-tabs.txt',
    `Tabs:\tcolumn1\tcolumn2\tcolumn3\n${'\tindented with a tab\n'.repeat(3)}One very long line without spaces: ${'ABCDEFGHIJ'.repeat(60)}\nOne very long line with spaces: ${p.paragraph(8, 8)}\n\n\n\nThree blank lines above.\n`,
    'Tabs, a 600-character unbroken word and a very long line: wrapping and tab stops.',
    ['TXT to PDF (wrapping)']
  );
  t(
    'source-code.py',
    `#!/usr/bin/env python3\n"""Example source file for text-to-PDF (monospace, indentation)."""\n\nfrom dataclasses import dataclass\n\n\n@dataclass\nclass Invoice:\n    number: str\n    amount: float\n\n    def total(self, tax: float = 0.08) -> float:\n        return round(self.amount * (1 + tax), 2)\n\n\nif __name__ == "__main__":\n    for i in range(3):\n        inv = Invoice(f"INV-{i:04d}", 100.0 * (i + 1))\n        print(inv.number, inv.total())\n`,
    'Python source: monospace font and indentation must be preserved.',
    ['TXT to PDF (code)']
  );
  const md = `# Markdown to PDF test

A paragraph with **bold**, *italic*, ***both***, ~~strikethrough~~, \`inline code\`, a [link](https://example.com/docs) and an autolink <https://example.org>.

## Lists

1. First ordered item
2. Second item
   - Nested bullet
   - Another nested bullet
     1. Third level
3. Third item

- [x] Task done
- [ ] Task not done

## Table

| Region | Q1 | Q2 | Change |
|:-------|---:|---:|:------:|
| North  | 1,204 | 1,388 | +15.3% |
| South  | 980 | 955 | −2.6% |
| East   | 1,530 | 1,610 | +5.2% |

## Code

\`\`\`javascript
// Fenced code block with a language
function total(items) {
  return items.reduce((sum, it) => sum + it.price * it.qty, 0);
}
\`\`\`

    Indented code block (four spaces)

## Quote and rule

> A block quote.
> > A nested quote.

---

## Math (if supported)

Inline $E = mc^2$ and display:

$$
\\int_0^\\infty e^{-x^2} \\, dx = \\frac{\\sqrt{\\pi}}{2}
$$

## Image

![Generated test image](../images/photo.png)

## Unicode

Français, Deutsch (Größe), Ελληνικά, Русский, 日本語, emoji 🚀.

## Footnote

Here is a footnote reference.[^1]

[^1]: And here is the footnote.

<details><summary>Raw HTML block</summary>Inline HTML inside Markdown.</details>
`;
  c.write('convert-inputs/markdown/everything.md', md, {
    desc: 'Markdown with headings, emphasis, nested and task lists, an aligned table, fenced and indented code, nested quotes, a rule, LaTeX math, a relative image (../images/photo.png), a footnote and raw HTML.',
    tools: ['Markdown to PDF'],
    expect: {},
  });
  c.write(
    'convert-inputs/markdown/long-readme.md',
    `# Project handbook\n\n${Array.from({ length: 12 }, (_, i) => `## Chapter ${i + 1}\n\n${prose(7400 + i).paragraph(5, 8)}\n\n${prose(7500 + i).paragraph(4, 6)}\n\n- ${prose(i).sentence()}\n- ${prose(i + 50).sentence()}\n`).join('\n')}`,
    {
      desc: 'Long Markdown (12 chapters) for pagination and heading bookmarks.',
      tools: ['Markdown to PDF (long)'],
      expect: {},
    }
  );
  {
    const people = rows(12);
    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>HTML to PDF test page</title>
<style>
  body { font-family: "Segoe UI", Arial, sans-serif; margin: 2rem; color: #1b1f24; }
  h1 { color: #0b5394; border-bottom: 3px solid #0b5394; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .card { border: 1px solid #ccd; border-radius: 10px; padding: 12px; background: linear-gradient(#fff, #eef3fb); }
  table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #999; padding: 4px 8px; } th { background: #dde7f3; }
  tr:nth-child(even) td { background: #f6f8fb; }
  .page-break { break-before: page; }
  @media print { .screen-only { display: none; } }
  @media screen { .print-only { display: none; } }
</style></head>
<body>
<h1>HTML to PDF test page</h1>
<p class="screen-only" style="color:#a00">This line only shows on screen (hidden by @media print).</p>
<p class="print-only" style="color:#060">This line only shows when printed (@media print).</p>
<p>Links: <a href="https://example.com/">absolute</a>, <a href="#table">in-page anchor</a>, <a href="mailto:help@example.com">mailto</a>.</p>
<div class="grid">${['Grid', 'Flexbox-free', 'Gradients'].map((h) => `<div class="card"><h3>${h}</h3><p>${esc(prose(h.length).sentence())}</p></div>`).join('')}</div>
<h2>Inline SVG</h2>
<svg width="300" height="120"><rect x="5" y="5" width="290" height="110" rx="14" fill="#ffe8a3" stroke="#c90"/><text x="150" y="70" text-anchor="middle" font-size="22">Inline SVG</text></svg>
<h2>Form controls</h2>
<form><label>Name <input value="Jordan Okafor"></label> <label><input type="checkbox" checked> Subscribe</label> <select><option>Option A</option></select> <button type="button">Button</button><br><textarea rows="2" cols="40">Text area content</textarea></form>
<h2 id="table">Table (12 rows)</h2>
<table><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>City</th><th>Amount</th></tr></thead><tbody>
${people.map((r) => `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.city)}</td><td>${r.amount.toFixed(2)}</td></tr>`).join('\n')}
</tbody></table>
<div class="page-break"></div>
<h2>After a forced page break</h2>
<p>${esc(prose(7600).paragraph(6, 8))}</p>
<p>Unicode: Français, Ελληνικά, Русский, 日本語, العربية (RTL), emoji 🚀.</p>
<p dir="rtl" lang="ar">هذه فقرة باللغة العربية لاختبار الكتابة من اليمين إلى اليسار.</p>
<img alt="missing image (broken link on purpose)" src="does-not-exist.png" width="120" height="60">
</body></html>
`;
    c.write('convert-inputs/html/styled-page.html', html, {
      desc: 'Self-contained HTML: CSS grid, gradients, print/screen media queries, inline SVG, form controls, a table, a forced page break, RTL Arabic, emoji and a deliberately broken image.',
      tools: ['HTML to PDF', 'web page to PDF'],
      expect: {},
    });
  }

  // ---------- Data ----------
  const data = rows(40);
  const d = (rel, bytes, desc, tools, magic) =>
    c.write(`convert-inputs/data/${rel}`, bytes, {
      desc,
      tools,
      expect: magic ? { magic } : {},
    });
  const csvEsc = (v) =>
    /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const keys = Object.keys(data[0]);
  const csv = [
    keys.join(','),
    ...data.map((r) => keys.map((k) => csvEsc(r[k])).join(',')),
  ];
  csv.push(
    '9999,"Doe, Jane ""JD""",jane.doe@example.com,"Multi\nline city",12.5,2026-01-31,false'
  );
  d(
    'customers.csv',
    csv.join('\r\n') + '\r\n',
    '41 rows x 7 columns, CRLF, with a quoted comma, escaped quotes and a quoted multi-line value in the last row.',
    ['CSV to PDF', 'CSV to table']
  );
  d(
    'semicolon-european.csv',
    '﻿Name;Betrag;Datum\r\nMüller;1.234,56 €;05.01.2026\r\nÇelik;99,90 €;31.12.2025\r\n',
    'European CSV: semicolon separators, decimal commas, € and a UTF-8 BOM.',
    ['CSV to PDF (delimiter detection)']
  );
  d(
    'wide-30-columns.csv',
    [
      Array.from({ length: 30 }, (_, i) => `Column ${i + 1}`).join(','),
      ...Array.from({ length: 25 }, (_, r) =>
        Array.from({ length: 30 }, (_, i) => (r + 1) * (i + 1)).join(',')
      ),
    ].join('\n') + '\n',
    '30 columns x 25 rows: too wide for a portrait page.',
    ['CSV to PDF (landscape, scaling)']
  );
  d(
    'records.json',
    JSON.stringify(
      {
        generated: '2026-01-05T09:30:00Z',
        source: 'Paperwing test corpus',
        count: data.length,
        customers: data,
        nested: { deep: { deeper: { deepest: [1, 2, { k: 'v' }] } } },
        unicode: 'Größe 日本語 🚀',
        empty: [],
        nothing: null,
      },
      null,
      2
    ),
    'Pretty-printed JSON: an array of 40 objects, deep nesting, Unicode, null and empty arrays.',
    ['JSON to PDF']
  );
  d(
    'minified.json',
    JSON.stringify({ items: data.slice(0, 10) }),
    'The same kind of data minified onto one line (wrapping).',
    ['JSON to PDF (long line)']
  );
  d(
    'catalog.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Paperwing test corpus: XML to PDF -->\n<catalog xmlns="https://paperwingapp.com/ns/catalog" version="1.0">\n${data
      .slice(0, 15)
      .map(
        (r) =>
          `  <customer id="${r.id}" paid="${r.paid}">\n    <name>${esc(r.name)}</name>\n    <email>${esc(r.email)}</email>\n    <city>${esc(r.city)}</city>\n    <amount currency="USD">${r.amount}</amount>\n    <note><![CDATA[Contains <markup> & special chars]]></note>\n  </customer>`
      )
      .join('\n')}\n</catalog>\n`,
    'XML with a namespace, attributes, a comment and CDATA sections.',
    ['XML to PDF']
  );

  // ---------- Office documents ----------
  const o = (rel, bytes, desc, tools, magic) =>
    c.write(`convert-inputs/office/${rel}`, bytes, {
      desc,
      tools,
      expect: magic ? { magic } : {},
    });
  {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 22 },
      { wch: 30 },
      { wch: 16 },
      { wch: 10 },
      { wch: 12 },
      { wch: 6 },
    ];
    XLSX.utils.sheet_add_aoa(
      ws,
      [['Total', '', '', '', { t: 'n', f: `SUM(E2:E${data.length + 1})` }]],
      { origin: -1 }
    );
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');
    const wide = XLSX.utils.aoa_to_sheet([
      Array.from({ length: 26 }, (_, i) => `Month ${i + 1}`),
      ...Array.from({ length: 60 }, (_, r) =>
        Array.from({ length: 26 }, (_, i) => ((r + 3) * (i + 7)) % 997)
      ),
    ]);
    XLSX.utils.book_append_sheet(wb, wide, 'Wide 26 cols');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Unicode'],
        ['Größe'],
        ['日本語'],
        ['العربية'],
        ['🚀'],
      ]),
      'Ünïcödé sheet'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([]),
      'Empty sheet'
    );
    o(
      'workbook-4-sheets.xlsx',
      XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
      'Excel workbook (written by SheetJS): 4 sheets — 40-row table with a SUM formula, a 26-column wide sheet, a Unicode-named sheet and an empty sheet.',
      ['Excel to PDF', 'spreadsheet to PDF'],
      '504b0304'
    );
    o(
      'workbook.ods',
      XLSX.write(wb, { type: 'buffer', bookType: 'ods' }),
      'The same workbook as OpenDocument Spreadsheet.',
      ['ODS to PDF'],
      '504b0304'
    );
    o(
      'workbook-legacy.xls',
      XLSX.write(wb, { type: 'buffer', bookType: 'biff8' }),
      'The same workbook in legacy Excel 97-2003 (.xls, BIFF8) format.',
      ['Excel to PDF (legacy .xls)'],
      'd0cf11e0'
    );
  }
  {
    const paras = Array.from({ length: 14 }, (_, i) =>
      prose(7700 + i).paragraph(4, 6)
    );
    const run = (text, props = '') =>
      `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
    const para = (inner, style) =>
      `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
    const cell = (text, shade) =>
      `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/>${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>' : ''}</w:tcPr>${para(run(text, shade ? '<w:b/>' : ''))}</w:tc>`;
    const table = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('')}</w:tblBorders></w:tblPr>${[
      ['Region', 'Q1', 'Q2', 'Change'],
      ['North', '1,204', '1,388', '+15.3%'],
      ['South', '980', '955', '-2.6%'],
    ]
      .map((r, i) => `<w:tr>${r.map((v) => cell(v, i === 0)).join('')}</w:tr>`)
      .join('')}</w:tbl>`;
    const body = [
      para(run('Word document test'), 'Title'),
      para(run('Heading 1: Introduction'), 'Heading1'),
      para(
        run('Normal text, ') +
          run('bold', '<w:b/>') +
          run(', ') +
          run('italic', '<w:i/>') +
          run(', ') +
          run('underlined', '<w:u w:val="single"/>') +
          run(', ') +
          run('red', '<w:color w:val="C00000"/>') +
          run(', ') +
          run('large', '<w:sz w:val="36"/>') +
          run('. Unicode: Größe, 日本語, Ελληνικά.')
      ),
      ...paras.slice(0, 4).map((t) => para(run(t))),
      para(run('Heading 1: Table'), 'Heading1'),
      table,
      para(run('Heading 2: More text'), 'Heading2'),
      ...paras.slice(4, 9).map((t) => para(run(t))),
      '<w:p><w:r><w:br w:type="page"/></w:r></w:p>',
      para(run('Heading 1: After a page break'), 'Heading1'),
      ...paras.slice(9).map((t) => para(run(t))),
    ].join('');
    const style = (id, name, size, extra = '') =>
      `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="120"/>${extra}</w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
    const docx = await zip({
      '[Content_Types].xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
      '_rels/.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
      'word/_rels/document.xml.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'word/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Yu Gothic" w:cs="Arial"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title', 52)}${style('Heading1', 'heading 1', 32, '<w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 26, '<w:outlineLvl w:val="1"/>')}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/></w:style></w:styles>`,
      'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      'docProps/core.xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Word document test</dc:title><dc:creator>Paperwing test corpus</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">2026-01-05T09:30:00Z</dcterms:created></cp:coreProperties>',
    });
    o(
      'document-minimal.docx',
      docx,
      'Hand-built minimal but valid Word document (WordprocessingML): title and heading styles, bold/italic/underline/colour/size runs, a bordered table with a shaded header row, Unicode and a page break (~3 pages). No images or headers/footers.',
      ['Word to PDF'],
      '504b0304'
    );

    const oNs =
      'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" office:version="1.2"';
    const manifest = (mime) =>
      `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="${mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`;
    const odtMime = 'application/vnd.oasis.opendocument.text';
    const odt = await zip(
      {
        'META-INF/manifest.xml': manifest(odtMime),
        'content.xml': `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${oNs}><office:automatic-styles><style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles><office:body><office:text><text:h text:outline-level="1">OpenDocument text test</text:h><text:p>Normal text with <text:span text:style-name="B">bold</text:span>. Unicode: Größe, 日本語.</text:p>${paras
          .slice(0, 6)
          .map((t) => `<text:p>${esc(t)}</text:p>`)
          .join(
            ''
          )}<text:h text:outline-level="2">A list</text:h><text:list><text:list-item><text:p>First</text:p></text:list-item><text:list-item><text:p>Second</text:p></text:list-item></text:list><table:table table:name="T1"><table:table-column table:number-columns-repeated="3"/>${[
          ['A', 'B', 'C'],
          ['1', '2', '3'],
        ]
          .map(
            (r) =>
              `<table:table-row>${r.map((v) => `<table:table-cell office:value-type="string"><text:p>${v}</text:p></table:table-cell>`).join('')}</table:table-row>`
          )
          .join(
            ''
          )}</table:table></office:text></office:body></office:document-content>`,
      },
      { mimetypeFirst: odtMime }
    );
    o(
      'document-minimal.odt',
      odt,
      'Hand-built minimal OpenDocument Text (mimetype, manifest, content.xml): headings, bold span, a list, a table, Unicode.',
      ['ODT to PDF'],
      '504b0304'
    );
    const odpMime = 'application/vnd.oasis.opendocument.presentation';
    const slide = (n, title, body) =>
      `<draw:page draw:name="Slide ${n}"><draw:frame svg:x="1.5cm" svg:y="1.2cm" svg:width="25cm" svg:height="3cm"><draw:text-box><text:p>${esc(title)}</text:p></draw:text-box></draw:frame><draw:frame svg:x="1.5cm" svg:y="5cm" svg:width="25cm" svg:height="12cm"><draw:text-box>${body.map((b) => `<text:p>• ${esc(b)}</text:p>`).join('')}</draw:text-box></draw:frame><draw:rect svg:x="22cm" svg:y="15cm" svg:width="4cm" svg:height="2cm"/></draw:page>`;
    const odp = await zip(
      {
        'META-INF/manifest.xml': manifest(odpMime),
        'content.xml': `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${oNs}><office:body><office:presentation>${slide(1, 'OpenDocument presentation test', ['Three slides', 'Text boxes and a rectangle', 'Unicode: Größe, 日本語'])}${slide(2, 'Second slide', ['Point one', 'Point two', 'Point three'])}${slide(3, 'Thank you', ['Questions?'])}</office:presentation></office:body></office:document-content>`,
      },
      { mimetypeFirst: odpMime }
    );
    o(
      'presentation-minimal.odp',
      odp,
      'Hand-built minimal OpenDocument Presentation: three slides with text boxes and a rectangle (no master styles, so default look).',
      ['ODP to PDF', 'PowerPoint to PDF (via ODF)'],
      '504b0304'
    );
    const rtf = `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\froman Times New Roman;}{\\f1\\fswiss Arial;}{\\f2\\fmodern Courier New;}}{\\colortbl;\\red192\\green0\\blue0;\\red0\\green96\\blue160;}
{\\info{\\title RTF test}{\\author Paperwing test corpus}}
\\paperw12240\\paperh15840\\margl1440\\margr1440
{\\pard\\qc\\f1\\fs40\\b RTF to PDF test\\b0\\par}
{\\pard\\f0\\fs24 Normal text, {\\b bold}, {\\i italic}, {\\ul underline}, {\\cf1 red}, {\\cf2 blue}, {\\f2 monospace}. Accents: caf\\'e9, na\\'efve. Unicode escapes: \\u26085?\\u26412?\\u35486? (\\u26085?\\u26412?\\u35486? = Japanese).\\par}
{\\pard\\f0\\fs24\\fi-360\\li720 \\bullet\\tab First bullet\\par \\bullet\\tab Second bullet\\par}
\\trowd\\cellx3000\\cellx6000\\cellx9000 \\intbl\\b Region\\b0\\cell \\intbl\\b Q1\\b0\\cell \\intbl\\b Q2\\b0\\cell\\row
\\trowd\\cellx3000\\cellx6000\\cellx9000 \\intbl North\\cell \\intbl 1,204\\cell \\intbl 1,388\\cell\\row
{\\pard\\f0\\fs24 ${paras[0].replace(/[\\{}]/g, '')}\\par}
\\page
{\\pard\\f0\\fs24 Second page after \\\\page. ${paras[1].replace(/[\\{}]/g, '')}\\par}
}`;
    o(
      'document.rtf',
      rtf,
      'Rich Text Format: fonts, bold/italic/underline, colours, accented and \\u Unicode escapes, bullets, a table and a page break.',
      ['RTF to PDF'],
      '7b5c727466'
    );
  }

  // ---------- E-mail ----------
  {
    const from = contact(3);
    const to = contact(8);
    const att = Buffer.from('Attached text file content.\n').toString('base64');
    const htmlPart = `<html><body><h2 style="color:#0b5394">Quarterly update</h2><p>Hi ${esc(to.name.split(' ')[0])},</p><p>${esc(prose(7800).paragraph(3, 4))}</p><table border="1" cellpadding="4"><tr><th>Item</th><th>Status</th></tr><tr><td>Budget</td><td>Approved</td></tr></table><p>Regards,<br>${esc(from.name)}</p></body></html>`;
    const eml = [
      `From: ${from.name} <${from.email}>`,
      `To: ${to.name} <${to.email}>`,
      'Cc: Records <records@example.com>',
      'Subject: =?UTF-8?B?' +
        Buffer.from('Quarterly update — Größe & 日本語').toString('base64') +
        '?=',
      'Date: Mon, 05 Jan 2026 09:30:00 +0000',
      'Message-ID: <corpus-0001@example.com>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="MIXED"',
      '',
      '--MIXED',
      'Content-Type: multipart/alternative; boundary="ALT"',
      '',
      '--ALT',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      `Hi ${to.name.split(' ')[0]},\n\n${prose(7800).paragraph(3, 4)}\n\nRegards,\n${from.name}`,
      '--ALT',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      htmlPart.replace(/=/g, '=3D'),
      '--ALT--',
      '--MIXED',
      'Content-Type: text/plain; name="notes.txt"',
      'Content-Disposition: attachment; filename="notes.txt"',
      'Content-Transfer-Encoding: base64',
      '',
      att,
      '--MIXED',
      'Content-Type: image/png; name="logo.png"',
      'Content-Disposition: attachment; filename="logo.png"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(lg.bytes).toString('base64').replace(/.{76}/g, '$&\n'),
      '--MIXED--',
      '',
    ].join('\r\n');
    c.write('convert-inputs/email/quarterly-update.eml', eml, {
      desc: 'MIME e-mail: encoded-word UTF-8 subject, From/To/Cc/Date headers, plain-text and HTML alternatives (HTML has a table), a text attachment and a PNG attachment.',
      tools: ['email to PDF (EML)'],
      expect: {},
    });
  }

  // ---------- E-books and comics ----------
  {
    const chapters = Array.from({ length: 5 }, (_, i) => ({
      id: `ch${i + 1}`,
      title: `Chapter ${i + 1}: ${prose(7900 + i).title()}`,
      paras: Array.from({ length: 10 }, (_, k) =>
        prose(8000 + i * 20 + k).paragraph(4, 7)
      ),
    }));
    const xhtml = (ch) =>
      `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>${esc(ch.title)}</title><link rel="stylesheet" href="style.css"/></head><body><h1>${esc(ch.title)}</h1>${ch.paras.map((t) => `<p>${esc(t)}</p>`).join('')}</body></html>`;
    const epubMime = 'application/epub+zip';
    const cover = (await photo({ w: 600, h: 900, seed: 7950, quality: 0.85 }))
      .bytes;
    const epub = await zip(
      {
        'META-INF/container.xml':
          '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        'OEBPS/content.opf': `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:5f1b2c9e-0000-4000-8000-000000000001</dc:identifier><dc:title>The Corpus Chronicles</dc:title><dc:creator>Paperwing test corpus</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-05T09:30:00Z</meta><meta name="cover" content="cover-image"/></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/><item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>${chapters.map((ch) => `<item id="${ch.id}" href="${ch.id}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine><itemref idref="cover"/>${chapters.map((ch) => `<itemref idref="${ch.id}"/>`).join('')}</spine></package>`,
        'OEBPS/nav.xhtml': `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>${chapters.map((ch) => `<li><a href="${ch.id}.xhtml">${esc(ch.title)}</a></li>`).join('')}</ol></nav></body></html>`,
        'OEBPS/style.css':
          'body { font-family: Georgia, serif; line-height: 1.5; } h1 { color: #0b5394; page-break-before: always; } p { text-indent: 1.5em; margin: 0; }',
        'OEBPS/cover.xhtml':
          '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Cover</title></head><body style="margin:0;text-align:center"><img src="cover.jpg" alt="Cover" style="max-width:100%;max-height:100%"/></body></html>',
        'OEBPS/cover.jpg': cover,
        ...Object.fromEntries(
          chapters.map((ch) => [`OEBPS/${ch.id}.xhtml`, xhtml(ch)])
        ),
      },
      { mimetypeFirst: epubMime }
    );
    c.write('convert-inputs/ebooks/novel-5-chapters.epub', epub, {
      desc: 'EPUB 3: cover image, navigation document (table of contents), stylesheet and five chapters (~25 pages).',
      tools: ['EPUB to PDF'],
      expect: { magic: '504b0304' },
    });
    const fb2 = `<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description><title-info><genre>prose_contemporary</genre><author><first-name>Paperwing</first-name><last-name>Corpus</last-name></author><book-title>The Corpus Chronicles</book-title><lang>en</lang></title-info><document-info><author><nickname>corpus</nickname></author><date value="2026-01-05">2026-01-05</date><id>corpus-fb2-0001</id><version>1.0</version></document-info></description>
<body><title><p>The Corpus Chronicles</p></title>
${chapters
  .map(
    (ch) =>
      `<section><title><p>${esc(ch.title)}</p></title>${ch.paras
        .slice(0, 5)
        .map((t) => `<p>${esc(t)}</p>`)
        .join(
          ''
        )}<p><emphasis>Emphasis</emphasis> and <strong>strong</strong> text.</p></section>`
  )
  .join('\n')}
</body></FictionBook>
`;
    c.write('convert-inputs/ebooks/novel.fb2', fb2, {
      desc: 'FictionBook 2 XML e-book: five sections with titles, emphasis and strong text.',
      tools: ['FB2 to PDF'],
      expect: {},
    });
    const pages = {};
    for (let i = 0; i < 6; i++)
      pages[`page-${String(i + 1).padStart(3, '0')}.jpg`] = (
        await photo({ w: 1000, h: 1500, seed: 8100 + i, quality: 0.85 })
      ).bytes;
    const cbz = await zip({
      ...pages,
      'ComicInfo.xml':
        '<?xml version="1.0"?><ComicInfo><Title>Corpus Comic</Title><Series>Test Corpus</Series><Number>1</Number><PageCount>6</PageCount></ComicInfo>',
    });
    c.write('convert-inputs/ebooks/comic-6-pages.cbz', cbz, {
      desc: 'Comic book archive: six 1000x1500 JPEG pages (page-001.jpg ... page-006.jpg) plus ComicInfo.xml. Pages must come out in name order.',
      tools: ['CBZ to PDF'],
      expect: { magic: '504b0304' },
    });
  }

  const notes = `# Inputs not included

| Format | Why |
|---|---|
| PPTX | No PowerPoint writer is installed and a valid PresentationML package needs a slide master, layout and theme; hand-building one is not "trivial and valid". Use presentation-minimal.odp, or save any deck from PowerPoint/LibreOffice. |
| DOC (Word 97-2003) | Binary OLE format; no writer available. |
| HEIC / HEIF | Needs an HEVC encoder; none installed. |
| XPS / OXPS, VSD, PUB, WPD, WPS, Pages, MOBI, ODG | No writers available; these are rare enough to test with real files. |
| MSG (Outlook) | OLE compound file; use quarterly-update.eml. |
| Progressive / CMYK JPEG, JPEG 2000 | The canvas encoder only writes baseline RGB JPEG. |

Every other file in this folder was generated by the corpus generator. The
hand-built office files (DOCX, ODT, ODP) are minimal packages written to the
specifications; they were not opened in Word or LibreOffice (neither is
installed on the build machine).
`;
  writeFileSync(c.path('convert-inputs/NOT-INCLUDED.md'), notes);
  c.add('convert-inputs/NOT-INCLUDED.md', {
    desc: 'Formats the converters accept that this corpus does not include, and why.',
    tools: [],
    expect: {},
  });
}
