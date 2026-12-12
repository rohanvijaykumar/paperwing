/**
 * links-and-navigation/: links, actions, destinations and outlines.
 */
import { PDFLib, SIZES, newDoc } from '../lib/common.mjs';
import { htmlToPdf } from '../lib/electron.mjs';
import { doc, footerPageNum } from '../lib/html.mjs';
import { esc, prose } from '../lib/text.mjs';
import {
  N,
  S,
  T,
  addAnnot,
  buildOutline,
  js,
  namedDests,
} from '../lib/pdfutil.mjs';

const { StandardFonts, rgb, degrees } = PDFLib;

export async function build(c) {
  // 1. Chromium: TOC, anchors, URLs, mailto, tel
  {
    const p = prose(606);
    const secs = [
      'Getting started',
      'Internal links',
      'External links',
      'Email and phone links',
      'Links on images',
      'Long links that wrap',
      'Footnotes with back-links',
      'Summary',
    ];
    let body = `<h1>Links and navigation</h1><h2 id="toc">Table of contents</h2><ol>${secs.map((s, i) => `<li><a href="#sec${i + 1}">${s}</a></li>`).join('')}</ol>`;
    secs.forEach((s, i) => {
      body += `<section class="break"><h2 id="sec${i + 1}">${i + 1}. ${s}</h2><p>${esc(p.paragraph(3, 5))}</p>`;
      if (i === 1)
        body += `<p>Jump to <a href="#sec5">section 5</a>, to <a href="#sec8">the summary</a>, to <a href="#fig-target">a figure in the middle of a page</a>, or <a href="#toc">back to the contents</a>.</p>${'<p>' + esc(p.paragraph(5, 7)) + '</p>'}<h3 id="fig-target">A deep target</h3><p>${esc(p.paragraph(3, 4))}</p>`;
      if (i === 2)
        body += `<ul><li><a href="https://example.com/">https://example.com/</a></li><li><a href="https://www.example.org/docs/page?id=42&amp;lang=en#section-3">A URL with a query string and fragment</a></li><li><a href="http://example.net/plain-http">Plain http link</a></li><li><a href="https://example.com/%E2%9C%93/unicode-%C3%A9">Percent-encoded Unicode path</a></li><li><a href="ftp://ftp.example.com/pub/file.txt">ftp link</a></li></ul><p>A bare URL that is not a link annotation: https://not-a-link.example.com/just-text (link detection should find it).</p>`;
      if (i === 3)
        body += `<ul><li><a href="mailto:support@example.com">support@example.com</a></li><li><a href="mailto:sales@example.com?subject=Quote%20request&amp;body=Hello">mailto with subject and body</a></li><li><a href="mailto:a@example.com,b@example.com?cc=c@example.com">mailto to two people with cc</a></li><li><a href="tel:+12125550147">Call +1 212 555 0147</a></li><li><a href="sms:+12125550148">Text +1 212 555 0148</a></li></ul>`;
      if (i === 4)
        body += `<p><a href="https://example.com/gallery"><svg width="220" height="90"><rect width="220" height="90" rx="10" fill="#2f6fdf"/><text x="110" y="52" fill="#fff" text-anchor="middle" font-size="18" font-family="Segoe UI">Linked SVG button</text></svg></a></p>`;
      if (i === 5)
        body += `<p style="width:2.4in">This sentence contains <a href="https://example.com/a/very/long/path/that/wraps/onto/another/line/in/the/document?with=query">a long link whose text wraps across two lines in a narrow column</a> to test multi-rectangle links.</p>`;
      if (i === 6)
        body += `<p>A claim that needs a citation.<sup><a href="#fn1" id="ref1">1</a></sup> Another one.<sup><a href="#fn2" id="ref2">2</a></sup></p><hr><p id="fn1" class="small">1. The source. <a href="#ref1">↩ back</a></p><p id="fn2" class="small">2. Another source. <a href="#ref2">↩ back</a></p>`;
      body += `<p>${esc(p.paragraph(4, 6))}</p></section>`;
    });
    const bytes = await htmlToPdf(
      doc(body, { title: 'Links and navigation' }),
      {
        footer: footerPageNum('Links and navigation'),
        margins: { bottom: 0.7 },
        meta: { title: 'Links and navigation (Chromium)' },
      }
    );
    c.write('links-and-navigation/links-toc-urls-mailto.pdf', bytes, {
      desc: 'Chromium-made: linked table of contents, internal anchor links (named destinations), deep link to mid-page heading, external https/http/ftp URLs, mailto with subject/cc, tel:, sms:, a linked SVG, a link wrapping two lines, footnote back-links, a bare URL that is only text. Bookmarks from headings.',
      tools: [
        'click links',
        'remove links',
        'edit links',
        'detect URLs (make links)',
        'bookmarks',
        'split (links survive?)',
        'merge (dests survive?)',
        'flatten',
      ],
      expect: { links: 20, outline: 8 },
    });
  }

  // 2. pdf-lib: every link/action type
  {
    const d = await newDoc({ title: 'Link and action types' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const pages = [];
    const panel = d.addPage(SIZES.Letter);
    pages.push(panel);
    for (let i = 1; i <= 6; i++) {
      const pg = d.addPage(SIZES.Letter);
      pg.drawText(`Target page ${i + 1}`, {
        x: 72,
        y: 700,
        size: 36,
        font: bold,
      });
      pg.drawText(
        i === 3
          ? 'Named destination "chapter-2" points to the middle of this page.'
          : 'Use the panel on page 1 to come here.',
        { x: 72, y: 660, size: 12, font }
      );
      if (i === 3)
        pg.drawText('<- "chapter-2" lands here (y = 400)', {
          x: 72,
          y: 400,
          size: 14,
          font: bold,
          color: rgb(0.8, 0.1, 0.1),
        });
      if (i === 4)
        pg.drawRectangle({
          x: 300,
          y: 200,
          width: 200,
          height: 150,
          borderColor: rgb(0, 0.6, 0),
          borderWidth: 2,
        });
      if (i === 4)
        pg.drawText('FitR target rectangle', {
          x: 310,
          y: 330,
          size: 11,
          font,
        });
      pages.push(pg);
    }
    pages[5].setRotation(degrees(90));
    namedDests(d, {
      'chapter-2': [3, 400],
      appendix: [6, 792],
      'Ünïcödé-dest': [2, 792],
    });
    // legacy /Dests dictionary in the catalog (PDF 1.1 style named dests)
    d.catalog.set(
      N('Dests'),
      d.context.obj({ 'legacy-dest': d.context.obj([pages[5].ref, N('Fit')]) })
    );

    panel.drawText('Link and action test panel', {
      x: 50,
      y: 740,
      size: 20,
      font: bold,
    });
    panel.drawText(
      'Each box is a link annotation. The text says what clicking it should do.',
      { x: 50, y: 718, size: 10, font }
    );
    const items = [
      [
        'GoTo page 3 (explicit /Dest, XYZ)',
        { Dest: d.context.obj([pages[2].ref, N('XYZ'), null, 792, null]) },
      ],
      ['GoTo page 2, /Fit', { Dest: d.context.obj([pages[1].ref, N('Fit')]) }],
      [
        'GoTo page 4, /FitH top 400',
        { Dest: d.context.obj([pages[3].ref, N('FitH'), 400]) },
      ],
      [
        'GoTo page 5, /FitR rectangle',
        { Dest: d.context.obj([pages[4].ref, N('FitR'), 300, 200, 500, 350]) },
      ],
      [
        'Named destination "chapter-2" (string, name tree)',
        { Dest: S('chapter-2') },
      ],
      [
        'Legacy named destination /legacy-dest (catalog /Dests)',
        { Dest: N('legacy-dest') },
      ],
      [
        'GoTo action /S /GoTo /D "appendix"',
        { A: d.context.obj({ S: 'GoTo', D: S('appendix') }) },
      ],
      ['Unicode named destination "Ünïcödé-dest"', { Dest: T('Ünïcödé-dest') }],
      [
        'URI https://example.com/paperwing?ref=corpus#top',
        {
          A: d.context.obj({
            S: 'URI',
            URI: S('https://example.com/paperwing?ref=corpus#top'),
          }),
        },
      ],
      [
        'URI mailto:support@example.com?subject=Link test',
        {
          A: d.context.obj({
            S: 'URI',
            URI: S('mailto:support@example.com?subject=Link%20test'),
          }),
        },
      ],
      [
        'URI tel:+12125550147',
        { A: d.context.obj({ S: 'URI', URI: S('tel:+12125550147') }) },
      ],
      [
        'Launch action: open readme.txt (should warn / be blocked)',
        { A: d.context.obj({ S: 'Launch', F: S('readme.txt') }) },
      ],
      [
        'GoToR: page 1 of other.pdf (remote file, missing)',
        {
          A: d.context.obj({
            S: 'GoToR',
            F: S('other.pdf'),
            D: d.context.obj([0, N('Fit')]),
          }),
        },
      ],
      [
        'Named action NextPage',
        { A: d.context.obj({ S: 'Named', N: 'NextPage' }) },
      ],
      [
        'Named action LastPage',
        { A: d.context.obj({ S: 'Named', N: 'LastPage' }) },
      ],
      [
        'Named action FirstPage (stays here)',
        { A: d.context.obj({ S: 'Named', N: 'FirstPage' }) },
      ],
      [
        'JavaScript: app.alert("Link JavaScript ran")',
        { A: js(d, 'app.alert("Link JavaScript ran");') },
      ],
      [
        'Broken: named destination that does not exist',
        { Dest: S('no-such-destination') },
      ],
      [
        'Visible border, push highlight (/H /P), red',
        {
          Dest: d.context.obj([pages[1].ref, N('Fit')]),
          Border: [0, 0, 2],
          C: [1, 0, 0],
          H: 'P',
        },
      ],
      [
        'GoTo page 6 (that page has /Rotate 90)',
        { Dest: d.context.obj([pages[5].ref, N('XYZ'), null, null, null]) },
      ],
    ];
    let y = 690;
    for (const [label, extra] of items) {
      panel.drawRectangle({
        x: 50,
        y: y - 6,
        width: 470,
        height: 22,
        color: rgb(0.93, 0.95, 1),
        borderColor: rgb(0.6, 0.7, 0.9),
        borderWidth: 0.6,
      });
      panel.drawText(label, { x: 58, y, size: 10.5, font });
      addAnnot(d, panel, {
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [50, y - 6, 520, y + 16],
        Border: [0, 0, 0],
        ...extra,
      });
      y -= 28;
    }
    // multi-line link with QuadPoints
    panel.drawText('A link over two lines (QuadPoints):', {
      x: 50,
      y: y - 4,
      size: 10,
      font: bold,
    });
    panel.drawText('first line of the link text ...', {
      x: 260,
      y: y - 4,
      size: 10,
      font,
      color: rgb(0.1, 0.3, 0.9),
    });
    panel.drawText('... second line of the link text', {
      x: 50,
      y: y - 18,
      size: 10,
      font,
      color: rgb(0.1, 0.3, 0.9),
    });
    addAnnot(d, panel, {
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [50, y - 22, 400, y + 8],
      Border: [0, 0, 0],
      QuadPoints: [
        260,
        y + 8,
        400,
        y + 8,
        260,
        y - 7,
        400,
        y - 7,
        50,
        y - 7,
        210,
        y - 7,
        50,
        y - 22,
        210,
        y - 22,
      ],
      A: d.context.obj({
        S: 'URI',
        URI: S('https://example.com/two-line-link'),
      }),
    });
    buildOutline(d, [
      { title: 'Link panel', page: 0, bold: true },
      {
        title: 'Targets',
        page: 1,
        children: [
          { title: 'Page 2 (Fit)', page: 1, fit: 'Fit' },
          { title: 'Page 3', page: 2, color: [0.8, 0, 0] },
          { title: 'Named dest chapter-2', dest: 'chapter-2', italic: true },
          {
            title: 'Closed group',
            page: 4,
            open: false,
            children: [
              { title: 'Page 5', page: 4 },
              { title: 'Page 6 (rotated)', page: 5 },
            ],
          },
        ],
      },
      { title: 'Web: example.com (URI action)', url: 'https://example.com/' },
      {
        title: 'Appendix (page 7)',
        page: 6,
        color: [0, 0.5, 0],
        bold: true,
        italic: true,
      },
    ]);
    d.catalog.set(N('PageMode'), N('UseOutlines'));
    c.write(
      'links-and-navigation/link-and-action-types.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '7 pages. Page 1 is a panel of 21 link annotations: explicit /XYZ /Fit /FitH /FitR destinations, string and legacy name destinations, Unicode dest, GoTo action, URI (https, mailto, tel), Launch, GoToR, named actions, JavaScript, a broken destination, a visible red border, a link to a rotated page, and a two-line QuadPoints link. Outline with colours, bold/italic, a closed group and a URI item; opens with bookmarks shown.',
        tools: [
          'links (click each)',
          'remove/edit links',
          'security warnings (Launch, JavaScript)',
          'bookmarks panel',
          'split/merge keeps destinations',
          'sanitize (remove actions/JS)',
        ],
        expect: { pages: 7, links: 21, outline: 10, js: true },
      }
    );
  }

  // 3. Deep, wide, Unicode bookmarks
  {
    const d = await newDoc({ title: 'Deep bookmarks' });
    const font = await d.embedFont(StandardFonts.HelveticaBold);
    for (let i = 0; i < 30; i++) {
      const pg = d.addPage(SIZES.A4);
      pg.drawText(`Page ${i + 1}`, { x: 60, y: 760, size: 32, font });
    }
    const level = (depth, start, prefix) =>
      depth > 5
        ? []
        : Array.from({ length: depth === 1 ? 6 : 3 }, (_, i) => {
            const pageIdx = Math.min(
              29,
              start + i * Math.max(1, Math.floor(10 / depth))
            );
            return {
              title: `${prefix}${i + 1} Level ${depth} → page ${pageIdx + 1}`,
              page: pageIdx,
              open: depth < 3,
              children: level(depth + 1, pageIdx, `${prefix}${i + 1}.`),
            };
          });
    const items = level(1, 0, '');
    items.push({ title: 'हिन्दी बुकमार्क — पृष्ठ 2', page: 1 });
    items.push({ title: '日本語のしおり — ページ3', page: 2 });
    items.push({ title: 'العربية — الصفحة 4', page: 3 });
    items.push({ title: 'Emoji 📌 bookmark ✅', page: 4 });
    items.push({
      title:
        'A very long bookmark title that goes on and on to test truncation and wrapping in the bookmarks panel, well past what fits in a narrow sidebar, page 6',
      page: 5,
    });
    items.push({
      title: 'Bookmark with (parentheses) \\ backslash and "quotes"',
      page: 6,
    });
    buildOutline(d, items);
    c.write(
      'links-and-navigation/bookmarks-deep-unicode.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '30 A4 pages; 726 bookmarks nested five levels deep (some open, some closed), plus Hindi, Japanese, Arabic, emoji, very long, and escaped-character titles.',
        tools: [
          'bookmarks panel',
          'edit bookmarks',
          'split by bookmark (level choice)',
          'merge (bookmarks combined)',
          'export bookmarks',
        ],
        expect: { pages: 30, outline: 300 },
      }
    );
  }
}
