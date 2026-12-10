/**
 * batch/: a nested folder of small mixed PDFs for batch tools and folder
 * pickers: awkward file names, one locked file, one damaged file, one already
 * compressed file and a few non-PDF files mixed in.
 */
import { writeFileSync } from 'node:fs';
import { PDFLib, SIZES, newDoc, rng } from '../lib/common.mjs';
import { photo } from '../lib/electron.mjs';
import { prose } from '../lib/text.mjs';
import { ghostscriptCompress, qpdf } from '../lib/wasm.mjs';
import { wrap } from './basic.mjs';

const { StandardFonts, rgb } = PDFLib;

async function small(
  title,
  { pages = 1, size = SIZES.Letter, seed = 1, metaTitle } = {}
) {
  const d = await newDoc({
    title: metaTitle || title,
    author: 'Paperwing test corpus',
  });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  const p = prose(seed);
  const r = rng(seed);
  for (let i = 0; i < pages; i++) {
    const page = d.addPage(size);
    const { width: W, height: H } = page.getSize();
    page.drawRectangle({
      x: 0,
      y: H - 8,
      width: W,
      height: 8,
      color: rgb(r(), r(), r()),
    });
    page.drawText(title, { x: 40, y: H - 60, size: 18, font: bold });
    page.drawText(`Page ${i + 1} of ${pages}`, {
      x: 40,
      y: H - 80,
      size: 10,
      font,
    });
    let y = H - 110;
    for (const l of wrap(p.paragraph(4, 7), font, 11, W - 80)) {
      if (y < 50) break;
      page.drawText(l, { x: 40, y, size: 11, font });
      y -= 15;
    }
  }
  return d.save({ useObjectStreams: false });
}

export async function build(c) {
  const tools = [
    'batch processing',
    'folder / multi-file picker',
    'merge many',
    'batch rename',
  ];
  const add = async (rel, title, opts = {}, extra = {}) => {
    const bytes = await small(title, opts);
    c.write(`batch/${rel}`, bytes, {
      desc: extra.desc || `${opts.pages || 1}-page "${title}".`,
      tools: extra.tools || tools,
      expect: {
        pages: opts.pages || 1,
        textPages: [0],
        ...(extra.expect || {}),
      },
    });
    return bytes;
  };

  // Plain nested folders
  for (let i = 1; i <= 5; i++)
    await add(
      `invoices/2026-01/INV-2026-01-${String(i).padStart(3, '0')}.pdf`,
      `Invoice INV-2026-01-${String(i).padStart(3, '0')}`,
      { seed: 3000 + i, pages: (i % 3) + 1 }
    );
  for (let i = 1; i <= 3; i++)
    await add(
      `invoices/2026-02/INV-2026-02-${String(i).padStart(3, '0')}.pdf`,
      `Invoice INV-2026-02-${String(i).padStart(3, '0')}`,
      { seed: 3100 + i, size: SIZES.A4 }
    );
  await add('receipts/receipt 2026-01-14.pdf', 'Receipt 2026-01-14', {
    seed: 3201,
    size: [226, 600],
  });
  await add('receipts/receipt (copy).pdf', 'Receipt (copy)', {
    seed: 3202,
    size: [226, 600],
  });
  await add(
    'receipts/receipt 2 - final FINAL v3.pdf',
    'Receipt 2 - final FINAL v3',
    { seed: 3203, size: [226, 600] }
  );
  await add(
    'receipts/[2026] Q1 #receipt & refund; 100% done!.pdf',
    'Receipt with symbols in the file name',
    { seed: 3204 },
    {
      desc: 'File name with brackets, #, &, ;, % and ! (shell and URL special characters).',
    }
  );

  // Awkward names
  await add(
    'Résumé – Zoë Ångström.pdf',
    'Resume - Zoe Angstrom',
    { seed: 3301, metaTitle: 'Résumé – Zoë Ångström' },
    { desc: 'Accented letters and an en dash in the file name and title.' }
  );
  await add(
    '報告書 2026年1月.pdf',
    'Japanese file name',
    { seed: 3302, metaTitle: '報告書 2026年1月' },
    { desc: 'Japanese file name.' }
  );
  await add(
    'отчёт о продажах.pdf',
    'Cyrillic file name',
    { seed: 3303, metaTitle: 'отчёт о продажах' },
    { desc: 'Cyrillic file name.' }
  );
  await add(
    'تقرير المبيعات.pdf',
    'Arabic file name',
    { seed: 3304, metaTitle: 'تقرير المبيعات' },
    { desc: 'Arabic (right-to-left) file name.' }
  );
  await add(
    'launch plan 🚀 final.pdf',
    'Emoji file name',
    { seed: 3305 },
    { desc: 'File name with an emoji (a surrogate pair in UTF-16).' }
  );
  await add(
    'UPPERCASE-EXTENSION.PDF',
    'Upper-case extension',
    { seed: 3306 },
    {
      desc: 'Extension in capitals (.PDF): file filters must be case-insensitive.',
    }
  );
  await add(
    'with spaces and (parentheses) and [brackets].pdf',
    'Spaces and brackets',
    { seed: 3307 }
  );
  await add(
    'no-extension-but-a-pdf',
    'No extension',
    { seed: 3308 },
    {
      desc: 'A valid PDF with no file extension at all (content sniffing).',
      expect: { notPdf: true, magic: '255044462d' },
    }
  );
  {
    const long =
      'a-very-long-file-name-that-keeps-going-' +
      'and-going-'.repeat(13) +
      'end.pdf';
    await add(
      long,
      'Very long file name',
      { seed: 3309 },
      {
        desc: `File name ${long.length} characters long (near the Windows 260-character path limit when nested).`,
      }
    );
  }
  await add(
    '.hidden-dotfile.pdf',
    'Hidden dot-file',
    { seed: 3310 },
    {
      desc: 'Starts with a dot: hidden on macOS/Linux. Does the folder picker include it?',
    }
  );
  await add(
    'deep/level-2/level-3/level-4/level-5/deeply-nested.pdf',
    'Deeply nested file',
    { seed: 3311, pages: 2 },
    { desc: 'Five folders deep.' }
  );
  await add('mixed-sizes/a5-portrait.pdf', 'A5 portrait', {
    seed: 3312,
    size: SIZES.A5,
  });
  await add('mixed-sizes/tabloid-landscape.pdf', 'Tabloid landscape', {
    seed: 3313,
    size: SIZES.Tabloid.slice().reverse(),
  });
  await add('mixed-sizes/twenty-pages.pdf', 'Twenty pages', {
    seed: 3314,
    pages: 20,
  });

  // Locked, damaged and already-compressed files
  {
    const plain = await small('Password-protected (open123)', { seed: 3401 });
    const enc = (
      await qpdf(
        ['--encrypt', 'open123', 'owner123', '256', '--', '{in}', '{out}'],
        plain
      )
    ).bytes;
    c.write('batch/problem-files/locked-password-open123.pdf', enc, {
      desc: 'AES-256 encrypted. Batch tools should ask for the password or skip it with a clear message, not stop the whole batch.',
      tools: [...tools, 'batch error handling'],
      expect: { pages: 1, encrypted: true },
      password: 'open123',
      ownerPassword: 'owner123',
    });
    const good = await small('Damaged file', { seed: 3402, pages: 3 });
    c.write(
      'batch/problem-files/damaged-truncated.pdf',
      good.subarray(0, Math.floor(good.length * 0.6)),
      {
        desc: 'Truncated at 60%: one bad file in the batch. The batch should report it and carry on.',
        tools: [...tools, 'batch error handling'],
        expect: { opens: 'maybe' },
      }
    );
    const d = await newDoc({ title: 'Already compressed' });
    for (let i = 0; i < 3; i++) {
      const img = await d.embedJpg(
        (await photo({ w: 1800, h: 1200, seed: 3500 + i, quality: 0.95 })).bytes
      );
      d.addPage(SIZES.Letter).drawImage(img, {
        x: 36,
        y: 200,
        width: 540,
        height: 360,
      });
    }
    const big = await d.save();
    const comp = await ghostscriptCompress(big, '/ebook');
    c.write('batch/problem-files/already-compressed-ghostscript.pdf', comp, {
      desc: `Three photos already compressed by Ghostscript /ebook (${Math.round(big.length / 1024)} KB -> ${Math.round(comp.length / 1024)} KB). Compressing again should gain little, and must not make it bigger or uglier.`,
      tools: [...tools, 'compress (no gain expected)'],
      expect: { pages: 3 },
    });
  }

  // Non-PDF files mixed in
  writeFileSync(
    c.path('batch/notes.txt'),
    'Notes for the batch folder.\nThis is not a PDF; batch tools should skip it.\n'
  );
  c.add('batch/notes.txt', {
    desc: 'A text file among the PDFs: should be skipped (or offered for text-to-PDF).',
    tools,
    expect: {},
  });
  {
    const { bytes } = await photo({ w: 400, h: 300, seed: 3600, type: 'png' });
    c.write('batch/mixed-sizes/photo-not-a-pdf.png', bytes, {
      desc: 'A PNG among the PDFs: skipped by PDF batch tools, accepted by image-to-PDF.',
      tools: [...tools, 'image to PDF'],
      expect: { magic: '89504e47' },
    });
  }
  writeFileSync(
    c.path('batch/deep/level-2/empty-folder-marker.txt'),
    'The folder level-2/empty-subfolder next to this file is intentionally empty.\n'
  );
  c.path('batch/deep/level-2/empty-subfolder/.keep');
  c.add('batch/deep/level-2/empty-folder-marker.txt', {
    desc: 'Explains the empty folder next to it (folder walkers must cope with empty folders).',
    tools,
    expect: {},
  });
}
