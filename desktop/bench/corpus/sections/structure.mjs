/**
 * structure/: document-level structure: metadata (Info + XMP), JavaScript,
 * layers, PDF/A, tagging, revisions, xref forms, linearization, viewer
 * preferences, bloat.
 */
import { readFileSync } from 'node:fs';
import { PDFLib, SIZES, newDoc } from '../lib/common.mjs';
import { htmlToPdf, photo } from '../lib/electron.mjs';
import { doc as htmlDoc } from '../lib/html.mjs';
import { prose } from '../lib/text.mjs';
import {
  N,
  S,
  T,
  addAnnot,
  incrementalUpdate,
  js,
  rawPdf,
  rawStream,
  xobject,
} from '../lib/pdfutil.mjs';
import { ghostscriptPdfA, qpdf } from '../lib/wasm.mjs';
import { wrap } from './basic.mjs';

const { StandardFonts, rgb, PDFHexString } = PDFLib;

const xe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xmp({
  title,
  creator,
  description,
  subject = [],
  extra = '',
  pdfa = '',
}) {
  return `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pw="https://paperwingapp.com/ns/corpus/1.0/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xe(title)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>${xe(creator)}</rdf:li></rdf:Seq></dc:creator>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xe(description)}</rdf:li></rdf:Alt></dc:description>
   <dc:subject><rdf:Bag>${subject.map((s) => `<rdf:li>${xe(s)}</rdf:li>`).join('')}</rdf:Bag></dc:subject>
   <xmp:CreateDate>2026-01-05T09:30:00Z</xmp:CreateDate>
   <xmp:ModifyDate>2026-01-05T09:30:00Z</xmp:ModifyDate>
   <xmp:CreatorTool>Paperwing test corpus generator</xmp:CreatorTool>
   <pdf:Producer>Paperwing test corpus (pdf-lib)</pdf:Producer>
   <pdf:Keywords>${xe(subject.join(', '))}</pdf:Keywords>
   ${pdfa}${extra}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
${' '.repeat(1500)}
<?xpacket end="w"?>`;
}

function setXmp(d, xml) {
  const stream = d.context.stream(Buffer.from(xml, 'utf8'), {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  d.catalog.set(N('Metadata'), d.context.register(stream));
}

async function textDoc(title, lines, size = SIZES.Letter) {
  const d = await newDoc({ title });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  const page = d.addPage(size);
  page.drawText(title, { x: 60, y: size[1] - 80, size: 18, font: bold });
  let y = size[1] - 110;
  for (const l of lines)
    for (const w of wrap(l, font, 11, size[0] - 120)) {
      page.drawText(w, { x: 60, y, size: 11, font });
      y -= 15;
    }
  return { d, font, bold, page };
}

export async function build(c) {
  // 1. Full metadata
  {
    const { d } = await textDoc('Metadata: Info dictionary + XMP', [
      'Open File > Properties (or the metadata tool) to see: title, author, subject, keywords, creator, producer, dates, three custom Info keys (Department, DocumentID, Classification) and an XMP packet with a custom namespace (pw:ProjectCode).',
    ]);
    d.setTitle('Quarterly Operations Review', { showInWindowTitleBar: true });
    d.setAuthor('Ingrid Solberg; Ravi Deshpande');
    d.setSubject('Operations review for Q4 2025');
    d.setKeywords(['operations', 'review', 'Q4 2025', 'logistics']);
    d.setLanguage('en-US');
    const info = d.context.lookup(d.context.trailerInfo.Info);
    info.set(N('Department'), T('Operations'));
    info.set(N('DocumentID'), T('DOC-2026-000417'));
    info.set(N('Classification'), T('Internal'));
    info.set(N('Trapped'), N('False'));
    setXmp(
      d,
      xmp({
        title: 'Quarterly Operations Review',
        creator: 'Ingrid Solberg',
        description: 'Operations review for Q4 2025',
        subject: ['operations', 'review', 'Q4 2025', 'logistics'],
        extra:
          '<pw:ProjectCode>NIGHTJAR-7</pw:ProjectCode><pw:ReviewedBy>Ravi Deshpande</pw:ReviewedBy>',
      })
    );
    c.write(
      'structure/metadata-full.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Every standard Info field, document language, three custom Info keys and a matching XMP packet with a custom namespace.',
        tools: [
          'edit metadata',
          'remove metadata / sanitize',
          'document properties',
          'PDF/A (XMP sync)',
        ],
        expect: { pages: 1, textPages: [0] },
      }
    );
  }
  {
    const { d } = await textDoc('Unicode metadata', [
      'The title, author, subject and keywords use non-ASCII text (UTF-16 strings in the Info dictionary, UTF-8 in XMP).',
    ]);
    d.setTitle('年次報告書 2025 — वार्षिक रिपोर्ट 📊', {
      showInWindowTitleBar: true,
    });
    d.setAuthor('Zoë Ångström-Øberg');
    d.setSubject('Résumé des activités — Größe & Straße');
    d.setKeywords(['日本語', 'हिन्दी', 'émoji 🚀']);
    setXmp(
      d,
      xmp({
        title: '年次報告書 2025 — वार्षिक रिपोर्ट 📊',
        creator: 'Zoë Ångström-Øberg',
        description: 'Résumé des activités — Größe & Straße',
        subject: ['日本語', 'हिन्दी', 'émoji 🚀'],
      })
    );
    c.write(
      'structure/metadata-unicode.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Japanese, Hindi, emoji and accented text in every metadata field (Info as UTF-16, XMP as UTF-8).',
        tools: [
          'document properties',
          'edit metadata (encoding round-trip)',
          'window title',
          'batch rename by title',
        ],
        expect: { pages: 1 },
      }
    );
  }
  c.write(
    'structure/metadata-none.pdf',
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      rawStream(
        'BT /F1 16 Tf 72 700 Td (No Info dictionary and no XMP metadata at all.) Tj ET'
      ),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]),
    {
      desc: 'No Info dictionary and no XMP: every metadata field is empty.',
      tools: ['document properties (empty)', 'add metadata', 'PDF/A'],
      expect: { pages: 1 },
    }
  );
  {
    const { d } = await textDoc('Conflicting metadata', [
      'The Info dictionary says the title is "Title from the Info dictionary"; the XMP packet says "Title from XMP". Which one does each tool show and edit?',
    ]);
    d.setTitle('Title from the Info dictionary');
    d.setAuthor('Info Author');
    setXmp(
      d,
      xmp({
        title: 'Title from XMP',
        creator: 'XMP Author',
        description: 'XMP description',
      })
    );
    c.write(
      'structure/metadata-info-vs-xmp-conflict.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Info dictionary and XMP disagree on title and author.',
        tools: ['document properties', 'edit metadata (keeps both in sync?)'],
        expect: { pages: 1 },
      }
    );
  }

  // 2. JavaScript
  {
    const { d, page, font } = await textDoc('JavaScript in a PDF', [
      'This file runs harmless JavaScript: an alert when it opens (OpenAction), a document-level script (Names/JavaScript), a page-open action and "will print"/"will close" actions. A secure viewer may block or ask before running them.',
    ]);
    d.catalog.set(
      N('OpenAction'),
      js(
        d,
        'app.alert("Hello from the Paperwing test corpus (document OpenAction).");'
      )
    );
    d.catalog.set(
      N('Names'),
      d.context.obj({
        JavaScript: d.context.obj({
          Names: [
            S('corpus-init'),
            d.context.register(
              js(
                d,
                'var corpusLoadedAt = new Date(); console.println("Document-level script ran");'
              )
            ),
          ],
        }),
      })
    );
    d.catalog.set(
      N('AA'),
      d.context.obj({
        WP: js(d, 'app.alert("About to print (document WillPrint action)");'),
        WC: js(d, 'console.println("Closing (WillClose action)");'),
        DP: js(d, 'console.println("Printed (DidPrint)");'),
      })
    );
    page.node.set(
      N('AA'),
      d.context.obj({
        O: js(d, 'console.println("Page 1 opened (page AA /O)");'),
      })
    );
    page.drawText('Click the box below to run a link JavaScript action.', {
      x: 60,
      y: 560,
      size: 11,
      font,
    });
    page.drawRectangle({
      x: 60,
      y: 520,
      width: 220,
      height: 28,
      color: rgb(0.9, 0.93, 1),
      borderColor: rgb(0.3, 0.4, 0.8),
      borderWidth: 1,
    });
    page.drawText('Run app.alert()', { x: 70, y: 530, size: 12, font });
    addAnnot(d, page, {
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [60, 520, 280, 548],
      Border: [0, 0, 0],
      A: js(d, 'app.alert("Link action ran");'),
    });
    c.write(
      'structure/javascript-open-action.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Harmless JavaScript everywhere it can hide: OpenAction alert, document-level script, WillPrint/DidPrint/WillClose, a page-open action and a link action.',
        tools: [
          'JavaScript security prompt',
          'sanitize / remove JavaScript',
          'PDF/A (JS forbidden)',
          'print',
        ],
        expect: { pages: 1, js: true },
      }
    );
  }

  // 3. Layers (optional content)
  {
    const d = await newDoc({ title: 'Layers (optional content)' });
    const ctx = d.context;
    const ocg = (name, extra = {}) =>
      ctx.register(ctx.obj({ Type: 'OCG', Name: T(name), ...extra }));
    const L = {
      bg: ocg('Background'),
      en: ocg('English text'),
      fr: ocg('French text'),
      wm: ocg('Watermark: DRAFT'),
      pr: ocg('Print only', {
        Usage: { Print: { PrintState: 'ON' }, View: { ViewState: 'OFF' } },
      }),
      grid: ocg('Grid (locked)'),
      sub: ocg('Annotations layer (nested)'),
    };
    d.catalog.set(
      N('OCProperties'),
      ctx.obj({
        OCGs: Object.values(L),
        D: {
          Name: S('Default view'),
          BaseState: 'ON',
          OFF: [L.fr, L.pr],
          Order: [
            L.bg,
            L.grid,
            ctx.obj([S('Text'), L.en, L.fr]),
            L.wm,
            L.pr,
            ctx.obj([L.sub]),
          ],
          Locked: [L.grid],
          AS: [
            { Event: 'Print', Category: ['Print'], OCGs: [L.pr] },
            { Event: 'View', Category: ['View'], OCGs: [L.pr] },
          ],
        },
      })
    );
    const page = d.addPage(SIZES.Letter);
    const helv = ctx.obj({
      Type: 'Font',
      Subtype: 'Type1',
      BaseFont: 'Helvetica',
    });
    const helvB = ctx.obj({
      Type: 'Font',
      Subtype: 'Type1',
      BaseFont: 'Helvetica-Bold',
    });
    const p = prose(55);
    const en = wrap(
      p.paragraph(4, 5),
      { widthOfTextAtSize: (t, s) => t.length * s * 0.5 },
      11,
      480
    );
    const gs = ctx.obj({ Type: 'ExtGState', ca: 0.25 });
    let ops =
      'BT /F2 18 Tf 60 740 Td (Layers: open the layers panel and toggle them) Tj ET\n';
    ops += '/OC /bg BDC q 0.93 0.96 1 rg 40 80 532 640 re f Q EMC\n';
    ops += '/OC /grid BDC q 0.8 0.8 0.9 RG 0.5 w';
    for (let x = 40; x <= 572; x += 38) ops += ` ${x} 80 m ${x} 720 l`;
    for (let y = 80; y <= 720; y += 40) ops += ` 40 ${y} m 572 ${y} l`;
    ops += ' S Q EMC\n';
    ops +=
      '/OC /en BDC BT /F2 14 Tf 60 690 Td (English) Tj ET ' +
      en
        .map(
          (l, i) =>
            `BT /F1 11 Tf 60 ${665 - i * 15} Td (${l.replace(/[()\\]/g, '')}) Tj ET`
        )
        .join(' ') +
      ' EMC\n';
    ops +=
      '/OC /fr BDC BT /F2 14 Tf 60 520 Td (Fran\\347ais \\(hidden by default\\)) Tj ET BT /F1 11 Tf 60 500 Td (Ce paragraphe est sur un calque masqu\\351 par d\\351faut.) Tj ET EMC\n';
    ops +=
      '/OC /wm BDC q /G0 gs 0.8 0 0 rg BT /F2 110 Tf 0.7071 0.7071 -0.7071 0.7071 150 200 Tm (DRAFT) Tj ET Q EMC\n';
    ops +=
      '/OC /pr BDC BT /F2 12 Tf 60 110 Td (This line only appears when printed \\(Print usage\\).) Tj ET EMC\n';
    ops += '/OC /sub BDC 0.9 0.5 0 RG 2 w 400 600 m 520 640 l S EMC\n';
    ops += 'BT /F1 9 Tf 60 90 Td (Not on any layer: always visible.) Tj ET\n';
    page.node.set(
      N('Resources'),
      ctx.obj({
        Font: { F1: helv, F2: helvB },
        ExtGState: { G0: gs },
        Properties: L,
      })
    );
    page.node.set(N('Contents'), ctx.register(ctx.flateStream(ops)));
    d.catalog.set(N('PageMode'), N('UseOC'));
    c.write(
      'structure/layers-ocg.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Seven optional-content layers: Background, a locked Grid, a "Text" group with English (on) and French (off by default), a DRAFT watermark, a print-only layer, and a nested layer. Opens with the layers panel.',
        tools: [
          'layers panel (toggle)',
          'flatten layers',
          'print (print-only layer)',
          'remove hidden layers / sanitize',
          'find (text on hidden layers)',
        ],
        expect: { pages: 1, textPages: [0] },
      }
    );
  }

  // 4. PDF/A
  {
    const p = prose(808);
    const body = `<h1>Archived record (PDF/A-2b)</h1><p>This file was converted to PDF/A-2b by Ghostscript with the same recipe the app's PDF/A tool uses (sRGB output intent, embedded fonts). It has not been checked with a validator such as veraPDF, so treat it as "PDF/A-2b by claim and construction".</p><p>${p.paragraph(5, 7)}</p><table><tr><th>Field</th><th>Value</th></tr><tr><td>Record</td><td>REC-2026-0042</td></tr><tr><td>Retention</td><td>10 years</td></tr></table>`;
    const src = await htmlToPdf(htmlDoc(body, { title: 'Archived record' }), {
      meta: { title: 'Archived record (PDF/A-2b)', author: 'Records Office' },
    });
    try {
      const { bytes } = await ghostscriptPdfA(src, 2);
      c.write('structure/pdfa-2b-ghostscript.pdf', bytes, {
        desc: 'Converted to PDF/A-2b by Ghostscript (sRGB OutputIntent, embedded fonts, XMP pdfaid part 2 / conformance B). Not validated with veraPDF.',
        tools: [
          'PDF/A validation / detection',
          'edit a PDF/A (should warn it breaks conformance)',
          'convert to PDF/A (already is)',
          'metadata',
        ],
        expect: { pages: 1, textPages: [0], textIncludes: ['REC-2026-0042'] },
      });
    } catch (e) {
      console.warn(
        '[corpus] Ghostscript PDF/A failed:',
        e.message.slice(-1500)
      );
    }
    const { d } = await textDoc('Claims PDF/A but is not', [
      'The XMP says pdfaid:part 1, conformance B, but the file uses a non-embedded font, has no OutputIntent, runs JavaScript and uses transparency. A validator should reject it; a detector that only reads XMP will be fooled.',
    ]);
    setXmp(
      d,
      xmp({
        title: 'Claims PDF/A but is not',
        creator: 'Paperwing test corpus',
        description: 'Fake PDF/A claim',
        pdfa: '<pdfaid:part>1</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>',
      })
    );
    d.catalog.set(
      N('OpenAction'),
      js(d, 'console.println("JavaScript is not allowed in PDF/A");')
    );
    d.getPage(0).drawRectangle({
      x: 60,
      y: 300,
      width: 200,
      height: 100,
      color: rgb(0.9, 0.2, 0.2),
      opacity: 0.4,
    });
    c.write(
      'structure/fake-pdfa-claim.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'XMP claims PDF/A-1b, but the file breaks the rules (non-embedded Helvetica, no OutputIntent, JavaScript, transparency). For PDF/A validators and detectors.',
        tools: ['PDF/A validation (must fail)', 'convert to PDF/A (fix it)'],
        expect: { pages: 1, js: true },
      }
    );
  }

  // 5. Tagged vs untagged
  {
    const p = prose(909);
    const body = `<h1>Accessible document</h1><p>${p.paragraph(3, 4)}</p><h2>A list</h2><ul><li>First item</li><li>Second item with <a href="https://example.com/a11y">a link</a></li><li>Third item</li></ul><h2>A table</h2><table><caption>Table 1. Results</caption><thead><tr><th scope="col">Region</th><th scope="col">Q1</th><th scope="col">Q2</th></tr></thead><tbody><tr><th scope="row">North</th><td>420</td><td>510</td></tr><tr><th scope="row">South</th><td>380</td><td>400</td></tr></tbody></table><h2>An image</h2><img src="${(await photo({ w: 400, h: 260, seed: 4242 })).dataUrl}" alt="Green hills under an orange sky (generated image)" style="width:3in"><h2>Reading order</h2><p>${p.paragraph(3, 4)}</p>`;
    const html = htmlDoc(body, { title: 'Accessible document' });
    c.write(
      'structure/tagged-structure.pdf',
      await htmlToPdf(html, {
        tagged: true,
        meta: { title: 'Accessible document (tagged)' },
      }),
      {
        desc: 'Tagged PDF (structure tree from Chromium): headings, list, table with header cells and caption, image with alt text, link; bookmarks from headings.',
        tools: [
          'accessibility check',
          'read aloud (reading order)',
          'PDF to Word (structure)',
          'reflow',
          'compare with untagged-same-content.pdf',
        ],
        expect: { pages: 1, outline: 3 },
      }
    );
    c.write(
      'structure/untagged-same-content.pdf',
      await htmlToPdf(html, {
        tagged: false,
        outline: false,
        meta: { title: 'Accessible document (untagged)' },
      }),
      {
        desc: 'Exactly the same page as tagged-structure.pdf but without a structure tree or bookmarks.',
        tools: ['accessibility check (should flag)', 'auto-tag', 'read aloud'],
        expect: { pages: 1 },
      }
    );
  }

  // 6. Revisions
  {
    const { d } = await textDoc('Three revisions', [
      'Revision 1 is this page. Revision 2 (an incremental update) adds a sticky note. Revision 3 changes the title in the metadata and adds a stamp-like box.',
    ]);
    d.setTitle('Revision 1 title');
    const r1 = await d.save({ useObjectStreams: false });
    const r2 = await incrementalUpdate(r1, async (doc) => {
      addAnnot(doc, doc.getPage(0), {
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [500, 700, 520, 720],
        Contents: T('Added in revision 2'),
        T: T('Reviewer'),
        Name: 'Comment',
        F: 4,
        M: S('D:20260106100000Z'),
      });
    });
    const r3 = await incrementalUpdate(r2, async (doc) => {
      doc.setTitle('Revision 3 title');
      doc.setModificationDate(new Date(Date.UTC(2026, 0, 7)));
      const page = doc.getPage(0);
      const helv = doc.context.register(
        doc.context.obj({
          Type: 'Font',
          Subtype: 'Type1',
          BaseFont: 'Helvetica-Bold',
        })
      );
      const ap = xobject(
        doc,
        [0, 0, 180, 40],
        '0 0.5 0 RG 3 w 2 2 176 36 re S BT /H 18 Tf 0 0.5 0 rg 14 13 Td (REVISION 3) Tj ET',
        { Font: { H: helv } }
      );
      addAnnot(doc, page, {
        Type: 'Annot',
        Subtype: 'Stamp',
        Rect: [360, 560, 540, 600],
        Name: 'Approved',
        Contents: T('Added in revision 3'),
        F: 4,
        AP: { N: ap },
      });
    });
    c.write('structure/incremental-updates-3-revisions.pdf', r3, {
      desc: 'One page saved three times with incremental updates (three %%EOF markers): revision 2 adds a note, revision 3 changes the title and adds a stamp.',
      tools: [
        'revisions / version history',
        'save (full rewrite vs incremental)',
        'sanitize (remove old revisions)',
        'repair',
        'compare revisions',
      ],
      expect: { pages: 1, revisions: 3, annotations: 2 },
    });
  }

  // 7. xref forms and linearization
  {
    const report = readFileSync(c.path('documents/business-report.pdf'));
    const doc = await PDFLib.PDFDocument.load(report, {
      updateMetadata: false,
    });
    c.write(
      'structure/xref-stream-object-streams.pdf',
      await doc.save({ useObjectStreams: true }),
      {
        desc: 'The business report saved with a cross-reference stream and compressed object streams (PDF 1.5+).',
        tools: [
          'open (modern xref)',
          'repair',
          'compress',
          'merge with classic files',
        ],
        expect: { outline: 8 },
      }
    );
    c.write(
      'structure/xref-classic-table.pdf',
      await doc.save({ useObjectStreams: false }),
      {
        desc: 'The same report saved with a classic "xref" table and no object streams.',
        tools: [
          'open (classic xref)',
          'compress (object streams save space)',
          'compare file sizes',
        ],
        expect: { outline: 8 },
      }
    );
    const lin = await qpdf(['--linearize', '{in}', '{out}'], report);
    c.write('structure/linearized-fast-web-view.pdf', lin.bytes, {
      desc: 'The business report linearized by qpdf ("Fast Web View"): first page can display before the whole file downloads.',
      tools: [
        'linearize (already)',
        'open over network',
        'save (keeps or drops linearization)',
        'document properties',
      ],
      expect: { outline: 8 },
    });
    const qdf = await qpdf(
      ['--qdf', '--object-streams=disable', '{in}', '{out}'],
      readFileSync(c.path('basic/text-only-12-pages.pdf'))
    );
    c.write('structure/qdf-human-readable.pdf', qdf.bytes, {
      desc: 'A 12-page text file rewritten by qpdf in QDF mode: uncompressed, one object per line block, with comments. Opens normally; readable in a text editor.',
      tools: ['compress (lots to gain)', 'repair', 'debugging'],
      expect: { pages: 12, textPages: [0] },
    });
  }

  // 8. Viewer preferences
  {
    const d = await newDoc({ title: 'Viewer preferences' });
    const font = await d.embedFont(StandardFonts.HelveticaBold);
    for (let i = 1; i <= 6; i++)
      d.addPage(SIZES.Letter).drawText(`Page ${i}`, {
        x: 220,
        y: 400,
        size: 48,
        font,
      });
    d.getPage(0).drawText(
      'Should open on page 3, fitted, two-up (odd pages on the right), with thumbnails shown.',
      { x: 40, y: 700, size: 10, font }
    );
    d.catalog.set(N('PageLayout'), N('TwoColumnRight'));
    d.catalog.set(N('PageMode'), N('UseThumbs'));
    d.catalog.set(N('OpenAction'), d.context.obj([d.getPage(2).ref, N('Fit')]));
    d.catalog.set(
      N('ViewerPreferences'),
      d.context.obj({
        HideToolbar: false,
        HideMenubar: false,
        FitWindow: true,
        CenterWindow: true,
        DisplayDocTitle: true,
        NonFullScreenPageMode: 'UseThumbs',
        PrintScaling: 'None',
        Duplex: 'DuplexFlipLongEdge',
        NumCopies: 2,
        PickTrayByPDFSize: true,
      })
    );
    c.write(
      'structure/viewer-preferences-open-page-3.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Six pages that ask the viewer to open at page 3 (Fit), two-up with odd pages on the right, thumbnails panel, window title from the document title, and print presets (no scaling, duplex long edge, 2 copies).',
        tools: [
          'open (honours OpenAction/PageLayout/PageMode?)',
          'print dialog presets',
          'document properties (initial view)',
          'edit initial view',
        ],
        expect: { pages: 6 },
      }
    );
  }

  // 9. Bloated file
  {
    const d = await newDoc({ title: 'Bloated file' });
    const jpg = (await photo({ w: 1600, h: 1000, seed: 31337, quality: 0.97 }))
      .bytes;
    const fonts = [];
    for (let i = 0; i < 6; i++) {
      const page = d.addPage(SIZES.Letter);
      const img = await d.embedJpg(jpg); // the same image as a new object every page
      const f = await d.embedFont(StandardFonts.Helvetica); // a duplicate font per page
      fonts.push(f);
      const name = page.node.newXObject('Im', img.ref);
      const fname = page.node.newFontDictionary('F', f.ref);
      let ops = `q 532 0 0 333 40 400 cm /${name.asString().slice(1)} Do Q\n`;
      for (let k = 0; k < 40; k++)
        ops += `BT /${fname.asString().slice(1)} 9 Tf 40 ${380 - k * 8.5} Td (Uncompressed text line ${k + 1} on page ${i + 1}: the quick brown fox jumps over the lazy dog.) Tj ET\n`;
      page.node.set(N('Contents'), d.context.register(d.context.stream(ops)));
    }
    for (let i = 0; i < 30; i++)
      d.context.register(
        d.context.stream(
          '% unused object, referenced by nothing\n' + 'x'.repeat(4000)
        )
      );
    setXmp(
      d,
      xmp({
        title: 'Bloated file',
        creator: 'Paperwing test corpus',
        description:
          'Duplicate images, duplicate fonts, uncompressed streams, orphan objects',
      }).replace(' '.repeat(1500), ' '.repeat(60000))
    );
    c.write(
      'structure/bloated-duplicates-uncompressed.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Deliberately wasteful: the same high-quality photo stored 6 times as separate objects, 6 copies of the same font dictionary, uncompressed content streams, 30 orphan objects, a 60 KB padded XMP packet. Compression should shrink it a lot without visible change.',
        tools: [
          'compress (dedupe, remove unused objects)',
          'optimise / clean up',
          'compare sizes',
        ],
        expect: { pages: 6, textPages: [0] },
      }
    );
    void fonts;
  }
  void PDFHexString;
}
