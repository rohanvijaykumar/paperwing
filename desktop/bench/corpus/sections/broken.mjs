/**
 * broken/: damaged, malformed and fake PDFs. The app must not hang or crash;
 * good outcomes are "repaired", "opened with what could be read" or a clear
 * error message. pdf.js's verdict on each is recorded by verify-corpus.
 */
import { deflateSync } from 'node:zlib';
import { PNG, latin1, rng } from '../lib/common.mjs';
import { rawPdf, rawStream } from '../lib/pdfutil.mjs';

const pageText = (n, lines) =>
  `BT /F1 28 Tf 72 700 Td (Page ${n}) Tj ET\n` +
  lines
    .map((l, i) => `BT /F1 12 Tf 72 ${660 - i * 18} Td (${l}) Tj ET`)
    .join('\n');

/** A valid 3-page file whose page 2 content is Flate-compressed */
function base({
  page3Contents = '7 0 R',
  kids = '[3 0 R 4 0 R 5 0 R]',
  count = 3,
} = {}) {
  const p2 = deflateSync(
    Buffer.from(
      pageText(
        2,
        Array.from(
          { length: 30 },
          (_, i) =>
            `Compressed line ${i + 1}: if you can read this, the Flate stream decoded.`
        )
      ),
      'latin1'
    )
  ).toString('latin1');
  return rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids ${kids} /Count ${count} >>`,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 9 0 R >> >> >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 8 0 R /Resources << /Font << /F1 9 0 R >> >> >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${page3Contents} /Resources << /Font << /F1 9 0 R >> >> >>`,
      rawStream(
        pageText(1, [
          'This is a damaged test file from the Paperwing corpus.',
          'Page 1 content is uncompressed.',
        ])
      ),
      rawStream(pageText(3, ['Page 3 content is uncompressed.', 'The end.'])),
      `<< /Length ${p2.length} /Filter /FlateDecode >>\nstream\n${p2}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Title (Damaged test file) /Producer (Paperwing test corpus) >>',
    ],
    { info: 10 }
  );
}

const tools = [
  'open (error handling)',
  'repair',
  'any tool (must not hang or crash)',
];

export async function build(c) {
  const good = base();
  const s = good.toString('latin1');
  const r = rng(404);

  c.write('broken/control-valid-3-pages.pdf', good, {
    desc: 'The valid original that every damaged file here was made from (3 pages; page 2 is Flate-compressed). Use it to see what a repair should recover.',
    tools: ['repair (control)', 'open'],
    expect: { pages: 3, textPages: [0, 1, 2] },
  });
  c.write(
    'broken/truncated-half.pdf',
    good.subarray(0, Math.floor(good.length / 2)),
    {
      desc: 'Cut off at 50% (as from an interrupted download): no xref, no trailer, page 3 missing. Repair can recover page 1 and maybe 2.',
      tools,
      expect: { opens: 'maybe' },
    }
  );
  c.write(
    'broken/truncated-no-eof.pdf',
    good.subarray(0, s.lastIndexOf('xref')),
    {
      desc: 'Every object is present but the xref table, trailer, startxref and %%EOF are missing. A repair that scans for objects recovers all 3 pages.',
      tools,
      expect: { opens: 'maybe' },
    }
  );
  {
    const xi = s.lastIndexOf('xref\n');
    const head = s.slice(0, xi);
    const tail = s
      .slice(xi)
      .replace(
        /(\d{10}) 00000 n/g,
        (_, o) => `${String(Number(o) + 7).padStart(10, '0')} 00000 n`
      );
    c.write('broken/xref-offsets-wrong.pdf', latin1(head + tail), {
      desc: 'Every xref offset is 7 bytes too large. Most readers silently rebuild the table.',
      tools,
      expect: { opens: 'maybe' },
    });
  }
  {
    const xi = s.lastIndexOf('xref\n');
    const sx = s.lastIndexOf('startxref');
    c.write(
      'broken/xref-table-missing.pdf',
      latin1(
        s.slice(0, xi) +
          'trailer\n<< /Size 11 /Root 1 0 R /Info 10 0 R >>\n' +
          s.slice(sx)
      ),
      {
        desc: 'The xref table is deleted; trailer and startxref remain (startxref points at the trailer).',
        tools,
        expect: { opens: 'maybe' },
      }
    );
  }
  c.write(
    'broken/startxref-wrong.pdf',
    latin1(s.replace(/startxref\n\d+/, 'startxref\n123')),
    {
      desc: 'startxref points to byte 123 (inside object 1) instead of the xref table.',
      tools,
      expect: { opens: 'maybe' },
    }
  );
  {
    const junk = Buffer.from(Array.from({ length: 6000 }, () => r.int(0, 255)));
    c.write(
      'broken/garbage-after-eof.pdf',
      Buffer.concat([good, Buffer.from('\n% trailing junk follows\n'), junk]),
      {
        desc: '6 KB of random bytes after %%EOF (as some mail gateways and uploaders append). Readers that find startxref by scanning back from the end must look past the junk.',
        tools: [...tools, 'save (should drop the junk)'],
        expect: { opens: 'maybe' },
      }
    );
    const pre = Buffer.from(
      'HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: 9999\r\n\r\n' +
        'x'.repeat(200)
    );
    c.write('broken/garbage-before-header.pdf', Buffer.concat([pre, good]), {
      desc: 'An HTTP response header and padding (about 280 bytes) before %PDF-, so every offset is shifted.',
      tools,
      expect: { opens: 'maybe' },
    });
  }
  c.write(
    'broken/stream-length-wrong.pdf',
    latin1(
      s.replace(
        /<< \/Length (\d+) {2}>>\nstream\nBT \/F1 28 Tf 72 700 Td \(Page 1\)/,
        (m, n) => m.replace(`/Length ${n}`, `/Length ${Number(n) + 400}`)
      )
    ),
    {
      desc: "Page 1's content stream /Length is 400 bytes too long (it runs past endstream into the next object).",
      tools,
      expect: { opens: 'maybe' },
    }
  );
  {
    const i = s.indexOf('/Filter /FlateDecode >>\nstream\n') + 40;
    const b = Buffer.from(good);
    for (let k = 0; k < 60; k++) b[i + 30 + k] = r.int(0, 255);
    c.write('broken/flate-stream-corrupt.pdf', b, {
      desc: "Page 2's compressed content stream has 60 random bytes in the middle: page 2 renders partly or blank; pages 1 and 3 are fine.",
      tools: [...tools, 'render (partial page)', 'compress', 'merge'],
      expect: { opens: 'maybe' },
    });
  }
  c.write('broken/missing-object.pdf', base({ page3Contents: '99 0 R' }), {
    desc: "Page 3's /Contents points to object 99, which does not exist: page 3 should show blank, not fail the file.",
    tools: [...tools, 'render', 'merge', 'split'],
    expect: { opens: 'maybe' },
  });
  c.write(
    'broken/page-tree-loop.pdf',
    base({ kids: '[3 0 R 4 0 R 2 0 R 5 0 R]', count: 4 }),
    {
      desc: 'The page tree lists itself as a child (an infinite loop) and claims 4 pages. Must not hang.',
      tools: [...tools, 'page count'],
      expect: { opens: 'maybe' },
    }
  );
  c.write('broken/page-count-wrong.pdf', base({ count: 12 }), {
    desc: 'The page tree says /Count 12 but has 3 pages.',
    tools: [...tools, 'page count', 'thumbnails'],
    expect: { opens: 'maybe' },
  });
  c.write('broken/header-only.pdf', latin1('%PDF-1.7\n%%EOF\n'), {
    desc: 'Just "%PDF-1.7" and "%%EOF": a PDF header with nothing inside.',
    tools,
    expect: { opens: false },
  });
  c.write('broken/zero-bytes.pdf', Buffer.alloc(0), {
    desc: 'An empty file (0 bytes) with a .pdf name.',
    tools,
    expect: { opens: false, empty: true },
  });
  c.write(
    'broken/text-file-renamed.pdf',
    latin1(
      'This is a plain text file that was renamed to .pdf.\nIt has no PDF header at all.\n'.repeat(
        20
      )
    ),
    {
      desc: 'A plain text file with a .pdf extension.',
      tools,
      expect: { opens: false },
    }
  );
  {
    const png = new PNG({ width: 64, height: 64 });
    for (let i = 0; i < png.data.length; i += 4)
      png.data.set([40, 120, 200, 255], i);
    c.write('broken/png-image-renamed.pdf', PNG.sync.write(png), {
      desc: 'A PNG image with a .pdf extension (a smart app could offer image-to-PDF).',
      tools: [...tools, 'image to PDF (sniffing)'],
      expect: { opens: false, magic: '89504e47' },
    });
  }
  c.write(
    'broken/html-error-page-renamed.pdf',
    latin1(
      '<!DOCTYPE html>\n<html><head><title>403 Forbidden</title></head><body><h1>403 Forbidden</h1><p>You do not have permission to download this document.</p></body></html>\n'
    ),
    {
      desc: 'An HTML "403 Forbidden" page saved as .pdf (a classic failed download).',
      tools,
      expect: { opens: false },
    }
  );
  {
    const zipLike = Buffer.concat([
      Buffer.from('PK\x03\x04', 'latin1'),
      Buffer.alloc(100, 0),
    ]);
    c.write('broken/zip-header-renamed.pdf', zipLike, {
      desc: 'Starts with a ZIP signature (like a .docx renamed to .pdf) and is otherwise empty.',
      tools,
      expect: { opens: false, magic: '504b0304' },
    });
  }
}
