/**
 * merge-split/: inputs for merge, split, organise, delete/extract pages,
 * remove blanks, dedupe, reorder and duplex interleave. Every page carries a
 * large label so results can be checked at a glance.
 */
import { PDFLib, SIZES, newDoc, rng } from '../lib/common.mjs';
import { prose } from '../lib/text.mjs';
import { buildOutline } from '../lib/pdfutil.mjs';
import { wrap } from './basic.mjs';

const { StandardFonts, rgb } = PDFLib;
const HUES = [
  rgb(0.85, 0.3, 0.25),
  rgb(0.2, 0.55, 0.3),
  rgb(0.2, 0.4, 0.8),
  rgb(0.75, 0.5, 0.1),
  rgb(0.55, 0.3, 0.7),
  rgb(0.1, 0.55, 0.6),
];

async function fonts(d) {
  return {
    font: await d.embedFont(StandardFonts.Helvetica),
    bold: await d.embedFont(StandardFonts.HelveticaBold),
  };
}

/** A page with a coloured band, a big label, a sub-label and some body text */
function labelled(
  d,
  f,
  size,
  { big, sub, color = HUES[0], seed = 1, body = true, corner }
) {
  const page = d.addPage(size);
  const { width: W, height: H } = page.getSize();
  page.drawRectangle({ x: 0, y: H - 50, width: W, height: 50, color });
  page.drawText(sub, {
    x: 30,
    y: H - 33,
    size: 16,
    font: f.bold,
    color: rgb(1, 1, 1),
  });
  const bs = Math.min(
    110,
    (W - 60) / Math.max(1, f.bold.widthOfTextAtSize(big, 1))
  );
  page.drawText(big, {
    x: (W - f.bold.widthOfTextAtSize(big, bs)) / 2,
    y: H / 2 + 20,
    size: bs,
    font: f.bold,
    color,
  });
  if (body) {
    const p = prose(seed);
    let y = H / 2 - 40;
    for (const l of wrap(p.paragraph(4, 6), f.font, 10, W - 80)) {
      if (y < 60) break;
      page.drawText(l, {
        x: 40,
        y,
        size: 10,
        font: f.font,
        color: rgb(0.25, 0.25, 0.25),
      });
      y -= 13;
    }
  }
  if (corner)
    page.drawText(corner, {
      x: W - 30 - f.font.widthOfTextAtSize(corner, 10),
      y: 25,
      size: 10,
      font: f.font,
    });
  return page;
}

export async function build(c) {
  // 1. Five chapters of different sizes and lengths
  const chapters = [
    { n: 1, title: 'Getting Started', size: SIZES.Letter, pages: 3 },
    { n: 2, title: 'Configuration', size: SIZES.A4, pages: 7 },
    {
      n: 3,
      title: 'Wide Tables',
      size: SIZES.Legal.slice().reverse(),
      pages: 2,
    },
    { n: 4, title: 'Field Guide', size: SIZES.A5, pages: 12 },
    { n: 5, title: 'Appendix', size: SIZES.Letter, pages: 1 },
  ];
  for (const ch of chapters) {
    const d = await newDoc({
      title: `Chapter ${ch.n}: ${ch.title}`,
      author: 'Paperwing test corpus',
    });
    const f = await fonts(d);
    for (let i = 0; i < ch.pages; i++)
      labelled(d, f, ch.size, {
        big: `Ch ${ch.n} · p${i + 1}`,
        sub: `Chapter ${ch.n}: ${ch.title}`,
        color: HUES[ch.n - 1],
        seed: ch.n * 100 + i,
        corner: `Chapter ${ch.n} — page ${i + 1} of ${ch.pages}`,
      });
    const items = [
      { title: `Chapter ${ch.n}: ${ch.title}`, page: 0, children: [] },
    ];
    for (let i = 0; i < ch.pages; i += Math.max(1, Math.ceil(ch.pages / 3)))
      items[0].children.push({
        title: `Section ${ch.n}.${items[0].children.length + 1}`,
        page: i,
      });
    buildOutline(d, items);
    const sizeName = {
      1: 'Letter',
      2: 'A4',
      3: 'Legal landscape',
      4: 'A5',
      5: 'Letter',
    }[ch.n];
    c.write(
      `merge-split/chapter-${ch.n}-${ch.title.toLowerCase().replace(/\s+/g, '-')}.pdf`,
      await d.save({ useObjectStreams: false }),
      {
        desc: `Chapter ${ch.n} of 5: ${ch.pages} ${sizeName} page${ch.pages > 1 ? 's' : ''} in colour ${ch.n}, with its own bookmarks. Merge all five (25 pages) and check order, sizes and bookmarks.`,
        tools: [
          'merge',
          'merge (keep bookmarks)',
          'merge (mixed page sizes)',
          'alternate & mix',
        ],
        expect: {
          pages: ch.pages,
          textPages: [0],
          outline: items[0].children.length + 1,
        },
      }
    );
  }

  // 2. Sections with bookmarks (split by bookmarks)
  {
    const lens = [3, 7, 4, 6, 2, 8];
    const names = [
      'Overview',
      'Market Analysis',
      'Operations',
      'Financials',
      'Risks',
      'Appendices',
    ];
    const d = await newDoc({ title: 'Report with six bookmarked sections' });
    const f = await fonts(d);
    const items = [];
    let pg = 0;
    lens.forEach((len, s) => {
      const item = { title: `${s + 1}. ${names[s]}`, page: pg, children: [] };
      for (let i = 0; i < len; i++) {
        labelled(d, f, SIZES.Letter, {
          big: `${s + 1}.${i + 1}`,
          sub: `Section ${s + 1}: ${names[s]} (page ${i + 1} of ${len})`,
          color: HUES[s],
          seed: 500 + pg,
          corner: `Page ${pg + 1} of 30`,
        });
        if (i % 2 === 0)
          item.children.push({
            title: `${s + 1}.${item.children.length + 1} Topic`,
            page: pg,
          });
        pg++;
      }
      items.push(item);
    });
    buildOutline(d, items);
    c.write(
      'merge-split/sections-with-bookmarks-30-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '30 pages in six colour-coded sections of different lengths (3, 7, 4, 6, 2, 8 pages) with a top-level bookmark per section and nested topic bookmarks. Split by bookmarks should give six files with those page counts.',
        tools: [
          'split by bookmarks',
          'split by ranges (1-3, 4-10, ...)',
          'extract pages',
          'organise pages',
        ],
        expect: { pages: 30, outline: 6 + 16 },
      }
    );
  }

  // 3. Numbered pages for split every N / odd-even / ranges
  {
    const d = await newDoc({ title: 'Numbered pages 1-24' });
    const f = await fonts(d);
    for (let i = 1; i <= 24; i++)
      labelled(d, f, SIZES.Letter, {
        big: String(i),
        sub: `Page ${i} of 24 (${i % 2 ? 'odd' : 'even'}, group ${Math.ceil(i / 4)} of 6 when split every 4)`,
        color: HUES[Math.floor((i - 1) / 4)],
        seed: 900 + i,
        body: false,
        corner: `${i} / 24`,
      });
    c.write(
      'merge-split/numbered-pages-24.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '24 pages with a huge page number; colour changes every 4 pages. For split every N, odd/even, ranges, extract, delete, reverse, N-up and page-number checks.',
        tools: [
          'split every N pages',
          'split odd/even',
          'extract / delete pages',
          'reverse pages',
          'N-up',
          'add page numbers',
        ],
        expect: { pages: 24, textPages: 'all' },
      }
    );
  }

  // 4. Duplicate pages
  {
    const d = await newDoc({ title: 'Duplicate pages' });
    const f = await fonts(d);
    const order = ['A', 'B', 'C', 'B', 'D', 'E', 'F', 'G', 'B', 'H', 'F', 'I'];
    const seen = {};
    order.forEach((k, i) => {
      const idx = k.charCodeAt(0) - 65;
      seen[k] = (seen[k] || 0) + 1;
      labelled(d, f, SIZES.Letter, {
        big: `Page ${k}`,
        sub: `Unique content ${k}`,
        color: HUES[idx % HUES.length],
        seed: 1300 + idx,
        corner: '',
      });
      void i;
    });
    c.write(
      'merge-split/duplicate-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '12 pages, 9 unique: page B appears at positions 2, 4 and 9; page F at 7 and 11 (pixel- and text-identical). Remove duplicates should leave 9 pages: A B C D E F G H I.',
        tools: ['remove duplicate pages', 'compare pages', 'organise pages'],
        expect: { pages: 12, textPages: 'all' },
      }
    );
  }

  // 5. Blank pages interspersed
  {
    const d = await newDoc({ title: 'Blank pages interspersed' });
    const f = await fonts(d);
    const plan = [
      'c',
      'c',
      'blank',
      'c',
      'c',
      'blank',
      'blank',
      'c',
      'speck',
      'c',
      'c',
      'white-rect',
      'c',
      'faint',
      'c',
      'blank',
    ];
    let k = 0;
    plan.forEach((t, i) => {
      if (t === 'c') {
        k++;
        labelled(d, f, SIZES.Letter, {
          big: `Content ${k}`,
          sub: `Real page ${k} (position ${i + 1})`,
          color: HUES[k % HUES.length],
          seed: 1700 + k,
        });
        return;
      }
      const page = d.addPage(SIZES.Letter);
      if (t === 'speck')
        page.drawCircle({
          x: 300,
          y: 400,
          size: 0.6,
          color: rgb(0.3, 0.3, 0.3),
        });
      if (t === 'white-rect')
        page.drawRectangle({
          x: 50,
          y: 50,
          width: 512,
          height: 692,
          color: rgb(1, 1, 1),
        });
      if (t === 'faint')
        page.drawRectangle({
          x: 0,
          y: 0,
          width: 612,
          height: 792,
          color: rgb(0.985, 0.98, 0.97),
        });
    });
    const blanks = plan
      .map((t, i) => (t === 'c' ? -1 : i))
      .filter((i) => i >= 0);
    c.write(
      'merge-split/blank-pages-interspersed.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: '16 pages: 9 with content, 4 truly empty (positions 3, 6, 7, 16) and 3 near-blank: a single tiny dot (9), a white rectangle drawn on white (12) and a faint off-white fill (14). A blank-page remover should remove 4 to 7 pages depending on its threshold.',
        tools: [
          'remove blank pages (threshold)',
          'organise pages',
          'scan cleanup',
        ],
        expect: { pages: 16, noTextPages: blanks },
      }
    );
  }

  // 6. Out of order
  {
    const r = rng(2024);
    const order = r.shuffle([...Array(10).keys()].map((i) => i + 1));
    const d = await newDoc({ title: 'Pages out of order' });
    const f = await fonts(d);
    for (const n of order)
      labelled(d, f, SIZES.Letter, {
        big: `Page ${n}`,
        sub: `This is page ${n} of 10`,
        color: HUES[n % HUES.length],
        seed: 2100 + n,
        corner: `printed page number ${n}`,
      });
    c.write(
      'merge-split/out-of-order-10-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: `Ten pages stored in the wrong order: ${order.join(', ')}. Reorder so the big numbers read 1 to 10.`,
        tools: [
          'organise / reorder pages',
          'drag and drop thumbnails',
          'sort pages',
        ],
        expect: { pages: 10, textPages: 'all' },
        order,
      }
    );
  }

  // 7. Duplex scans: fronts and reversed backs
  {
    for (const side of ['fronts', 'backs-reversed']) {
      const d = await newDoc({ title: `Duplex ${side}` });
      const f = await fonts(d);
      const nums = side === 'fronts' ? [1, 3, 5, 7, 9] : [10, 8, 6, 4, 2];
      for (const n of nums)
        labelled(d, f, SIZES.Letter, {
          big: `Sheet ${Math.ceil(n / 2)} ${n % 2 ? 'front' : 'back'}`,
          sub: `Page ${n} of 10`,
          color: HUES[Math.ceil(n / 2) % HUES.length],
          seed: 2500 + n,
          corner: `page ${n}`,
        });
      c.write(
        `merge-split/duplex-${side}.pdf`,
        await d.save({ useObjectStreams: false }),
        {
          desc:
            side === 'fronts'
              ? 'Odd pages 1, 3, 5, 7, 9 (the fronts of five sheets, as a simplex scanner produces them). Interleave with duplex-backs-reversed.pdf.'
              : 'Even pages in reverse order 10, 8, 6, 4, 2 (the backs, scanned after flipping the stack). "Alternate & mix" with reverse should give 1-10.',
          tools: ['alternate & mix / interleave', 'reverse pages', 'merge'],
          expect: { pages: 5, textPages: 'all' },
        }
      );
    }
  }

  // 8. Mixed orientation for N-up / merge
  {
    const d = await newDoc({ title: 'Mixed orientations' });
    const f = await fonts(d);
    const sizes = [
      SIZES.Letter,
      SIZES.Letter.slice().reverse(),
      SIZES.A4,
      SIZES.A4.slice().reverse(),
      SIZES.A5,
      SIZES.Tabloid.slice().reverse(),
      [400, 400],
      [300, 900],
    ];
    sizes.forEach((s, i) =>
      labelled(d, f, s, {
        big: `${i + 1}`,
        sub: `${Math.round(s[0])} x ${Math.round(s[1])} pt`,
        color: HUES[i % HUES.length],
        seed: 2900 + i,
        body: false,
      })
    );
    c.write(
      'merge-split/mixed-orientations-8-pages.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Eight pages: portrait, landscape, square and a tall strip, at Letter/A4/A5/Tabloid sizes. For N-up, page resizing, merging into one size, and fit-to-page printing.',
        tools: ['N-up', 'resize pages / fit to size', 'merge', 'print (fit)'],
        expect: { pages: 8, textPages: 'all' },
      }
    );
  }
}
