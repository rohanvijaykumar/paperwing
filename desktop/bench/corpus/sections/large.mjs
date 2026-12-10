/**
 * large/: size and performance files.
 */
import { PDFLib, SIZES, newDoc, rng } from '../lib/common.mjs';
import { htmlToPdf, photo } from '../lib/electron.mjs';
import { doc, footerPageNum } from '../lib/html.mjs';
import { esc, prose } from '../lib/text.mjs';
import { N, buildOutline, pageLabels } from '../lib/pdfutil.mjs';

const { StandardFonts, rgb } = PDFLib;

export async function build(c) {
  // 1. A 500+ page book with chapters, sections and subsections
  {
    const p = prose(1984);
    const CHAPTERS = 26;
    const chapterTitles = Array.from(
      { length: CHAPTERS },
      (_, i) => `Chapter ${i + 1}: ${p.title()}`
    );
    let body = `<section style="height:9.5in;display:flex;flex-direction:column;justify-content:center;text-align:center"><div style="font-size:40pt;font-family:Georgia">The Long Manual</div><div style="font-size:16pt;margin-top:12pt" class="muted">A very long book for testing</div><div style="margin-top:60pt">Paperwing Test Press · 2026</div></section>
    <section class="break"><p style="margin-top:6in" class="small muted">Copyright © 2026 Paperwing test corpus. All text is generated and fictional.<br>First edition, January 2026. ISBN 978-0-00-000000-0 (not a real ISBN).</p></section>
    <section class="break"><div style="font-size:20pt;font-weight:bold;margin-bottom:10pt">Contents</div><ol style="list-style:none;padding:0;line-height:1.55;font-size:10.5pt">${chapterTitles.map((t, i) => `<li><a href="#ch${i + 1}">${esc(t)}</a></li>`).join('')}</ol></section>`;
    for (let ch = 0; ch < CHAPTERS; ch++) {
      body += `<h1 id="ch${ch + 1}" class="break">${esc(chapterTitles[ch])}</h1>`;
      for (let s = 0; s < 4; s++) {
        body += `<h2>${ch + 1}.${s + 1} ${esc(p.title())}</h2>`;
        for (let k = 0; k < 2; k++) {
          body += `<h3>${ch + 1}.${s + 1}.${k + 1} ${esc(p.title())}</h3>`;
          for (let q = 0; q < 16; q++)
            body += `<p>${esc(p.paragraph(5, 8))}</p>`;
        }
      }
    }
    const bytes = await htmlToPdf(
      doc(body, {
        title: 'The Long Manual',
        css: 'body{font-family:Georgia,serif;font-size:11pt;line-height:1.5} h1{font-size:24pt;margin-top:1in} p{text-indent:1.5em;text-align:justify}',
      }),
      {
        footer: footerPageNum('The Long Manual'),
        margins: { top: 0.9, bottom: 0.9, left: 1, right: 1 },
        meta: {
          title: 'The Long Manual',
          author: 'Paperwing test corpus',
          subject: 'A 500+ page book',
        },
        post: (d) =>
          pageLabels(d, [
            { start: 0, style: 'r' },
            { start: 3, style: 'D' },
          ]),
      }
    );
    c.write('large/book-500-plus-pages.pdf', bytes, {
      desc: `A book of 500+ Letter pages: title page, copyright, linked contents, ${CHAPTERS} chapters with sections and subsections, bookmarks three levels deep (generated from headings), page labels i-iii then 1, 2, 3.`,
      tools: [
        'performance (open/scroll/thumbnails)',
        'split by bookmark / every N pages',
        'extract pages',
        'search across many pages',
        'compress',
        'add page numbers',
        'print ranges',
        'organise',
      ],
      expect: { outline: CHAPTERS * 4, links: 26, textPages: [3, 400] },
    });
  }

  // 2. 2000 lightweight pages
  {
    const d = await newDoc({ title: '2000 pages' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const TOTAL = 2000;
    for (let i = 0; i < TOTAL; i++) {
      const page = d.addPage(SIZES.Letter);
      const part = Math.floor(i / 100) + 1;
      page.drawText(`Part ${part}`, {
        x: 72,
        y: 730,
        size: 12,
        font: bold,
        color: rgb(0.2, 0.3, 0.6),
      });
      page.drawText(`Page ${i + 1} of ${TOTAL}`, {
        x: 72,
        y: 690,
        size: 28,
        font: bold,
      });
      page.drawText(
        `Record ${String(i + 1).padStart(5, '0')} · batch ${part}-${Math.floor((i % 100) / 10) + 1}`,
        { x: 72, y: 660, size: 12, font }
      );
      page.drawRectangle({
        x: 72,
        y: 600,
        width: 468 * ((i + 1) / TOTAL),
        height: 10,
        color: rgb(0.18, 0.44, 0.87),
      });
    }
    buildOutline(
      d,
      Array.from({ length: 20 }, (_, k) => ({
        title: `Part ${k + 1} (pages ${k * 100 + 1}-${k * 100 + 100})`,
        page: k * 100,
        open: k === 0,
        children: Array.from({ length: 10 }, (_, j) => ({
          title: `Pages ${k * 100 + j * 10 + 1}-${k * 100 + j * 10 + 10}`,
          page: k * 100 + j * 10,
        })),
      }))
    );
    c.write(
      'large/lightweight-2000-pages.pdf',
      await d.save({ useObjectStreams: true }),
      {
        desc: '2000 small text-only pages ("Page N of 2000", a progress bar), 20 bookmarks with 10 children each; compressed object streams.',
        tools: [
          'performance (page count, thumbnails, scrolling)',
          'split every N',
          'delete/extract ranges',
          'page numbers',
          'merge',
          'go to page',
        ],
        expect: { pages: 2000, outline: 220, textPages: [0, 1999] },
      }
    );
  }

  // 3. Image-heavy (~90 MB)
  {
    const d = await newDoc({ title: 'Image-heavy photo book' });
    const font = await d.embedFont(StandardFonts.HelveticaBold);
    const TARGET = 90 * 1048576;
    let total = 0;
    let n = 0;
    while (total < TARGET && n < 60) {
      const img = await photo({
        w: 3000,
        h: 2000,
        seed: 5000 + n,
        quality: 0.95,
        grain: 32,
      });
      total += img.bytes.length;
      const jpg = await d.embedJpg(img.bytes);
      const page = d.addPage([792, 540]);
      page.drawImage(jpg, { x: 0, y: 0, width: 792, height: 528 });
      page.drawText(
        `Photo ${n + 1} · 3000 x 2000 px JPEG · ${(img.bytes.length / 1048576).toFixed(1)} MB`,
        { x: 12, y: 529, size: 8, font }
      );
      n++;
    }
    c.write(
      'large/image-heavy-90mb.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: `${n} landscape pages, each one unique 3000x2000 grainy JPEG (quality 95), ~90 MB in total.`,
        tools: [
          'compress (big savings expected)',
          'performance (open/scroll/memory)',
          'extract images',
          'PDF to images',
          'split by size',
          'merge large files',
          'print',
        ],
        expect: { pages: n, textPages: [0] },
      }
    );
  }

  // 4. Heavy vector pages
  {
    const d = await newDoc({ title: 'Heavy vector pages' });
    const font = await d.embedFont(StandardFonts.HelveticaBold);
    const r = rng(77);
    const PAGES = 40;
    for (let i = 0; i < PAGES; i++) {
      const page = d.addPage(SIZES.Letter);
      let ops = '';
      for (let k = 0; k < 6000; k++) {
        const x = r() * 612;
        const y = r() * 792;
        ops += `${r().toFixed(3)} ${r().toFixed(3)} ${r().toFixed(3)} RG ${(0.2 + r()).toFixed(2)} w ${x.toFixed(1)} ${y.toFixed(1)} m ${(x + (r() - 0.5) * 80).toFixed(1)} ${(y + (r() - 0.5) * 80).toFixed(1)} ${(x + (r() - 0.5) * 80).toFixed(1)} ${(y + (r() - 0.5) * 80).toFixed(1)} ${(x + (r() - 0.5) * 60).toFixed(1)} ${(y + (r() - 0.5) * 60).toFixed(1)} c S\n`;
      }
      const stream = d.context.register(d.context.flateStream(ops));
      page.drawText(`Vector page ${i + 1}: 6,000 stroked Bezier curves`, {
        x: 40,
        y: 760,
        size: 14,
        font,
      });
      const existing = page.node.get(N('Contents'));
      const arr = d.context.obj([stream]);
      if (existing instanceof PDFLib.PDFArray)
        existing.asArray().forEach((x) => arr.push(x));
      else if (existing) arr.push(existing);
      page.node.set(N('Contents'), arr);
    }
    c.write(
      'large/heavy-vector-40-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '40 pages, each with 6,000 coloured Bezier strokes (240,000 paths): slow to render, small on disk.',
        tools: [
          'render performance',
          'thumbnails',
          'PDF to image',
          'flatten',
          'compress (little to gain)',
          'print',
        ],
        expect: { pages: PAGES, textPages: [0] },
      }
    );
  }
}
