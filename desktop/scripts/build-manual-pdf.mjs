/**
 * The manual as a PDF: dist/manual/print.html (manual/scripts/build.mjs),
 * printed by Chrome into dist/manual/paperwing-manual.pdf, which Help ▸
 * Paperwing manual offers to save, and the website links to.
 *
 *   node manual/scripts/build.mjs && node desktop/scripts/build-manual-pdf.mjs [--out <file>]
 *
 * Two passes: the first finds the page each link target is on (Chrome names
 * a destination after each id a link points at), the second prints with the
 * contents' and index's page numbers filled in. The cover's glow is drawn
 * as a picture first: PDF viewers built on pdf.js, Paperwing among them,
 * can't draw the gradients Chrome writes for it. Set CHROME_PATH if Chrome
 * isn't found.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { findChrome } from './shots-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..', '..');
const DIR = resolve(ROOT, 'dist', 'manual');
const SOURCE = resolve(DIR, 'print.html');
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? resolve(process.argv[outArg + 1]) : resolve(DIR, 'paperwing-manual.pdf');
if (!existsSync(SOURCE)) throw new Error('No dist/manual/print.html: run node manual/scripts/build.mjs first');
const version = /For Paperwing ([\w.-]+)/.exec(readFileSync(SOURCE, 'utf8'))?.[1] ?? '';

/** Every named destination's page (1-based) */
async function destinationPages(pdf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), isEvalSupported: false }).promise;
  const pages = {};
  for (const [name, dest] of Object.entries(await doc.getDestinations()))
    if (dest?.[0]) pages[name] = (await doc.getPageIndex(dest[0])) + 1;
  const count = doc.numPages;
  await doc.destroy();
  return { pages, count };
}

const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--allow-file-access-from-files'] });
try {
  const page = await browser.newPage();
  // A4 at 96 dpi, drawn at 2× (the cover's picture)
  await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(SOURCE).href, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMediaType('print');

  // The cover's glow as a picture
  const art = await page.$('.cover-art');
  if (art) {
    await page.evaluate(() => {
      const cover = document.querySelector('.cover');
      for (const el of cover.children) if (!el.classList.contains('cover-art')) el.style.visibility = 'hidden';
    });
    const png = (await page.screenshot({ clip: await (await page.$('.cover')).boundingBox(), type: 'jpeg', quality: 90 })).toString('base64');
    await page.evaluate((png) => {
      const cover = document.querySelector('.cover');
      for (const el of cover.children) el.style.visibility = '';
      const art = cover.querySelector('.cover-art');
      art.style.cssText = `background: url(data:image/jpeg;base64,${png}) center / cover no-repeat;`;
      art.classList.add('is-picture');
    }, png);
  }
  // The screenshots as JPEG, at print size: Chrome keeps a JPEG as it is but
  // stores other pictures uncompressed-ish (a WebP page grows ~5×). 1200 px
  // over the text width is about 190 dpi on A4. (Dark versions aren't printed.)
  const shots = await page.evaluate(async () => {
    const MAX = 1200;
    document.querySelectorAll('img.shot-dark').forEach((i) => i.remove());
    const imgs = [...document.querySelectorAll('img.shot-light, .pp img')];
    let n = 0;
    for (const img of imgs) {
      img.loading = 'eager';
      try {
        await img.decode();
      } catch {
        continue;
      }
      if (!img.naturalWidth) continue;
      const k = Math.min(1, MAX / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      img.src = c.toDataURL('image/jpeg', 0.85);
      await img.decode().catch(() => {});
      n++;
    }
    return n;
  });
  console.log(`Pictures for print: ${shots}`);
  if (version)
    await page.addStyleTag({ content: `@page { @bottom-left { content: "Paperwing manual · ${version}"; } }` });
  // (the dotted grid over the glow is in the picture now)
  await page.addStyleTag({ content: '.cover-art.is-picture::after { display: none; }' });

  const print = () => page.pdf({ printBackground: true, preferCSSPageSize: true, outline: true, tagged: true });
  const mode = (m) => page.evaluate((m) => document.documentElement.classList.add(m), m);

  // The cover, full bleed, on its own
  await mode('print-cover');
  const noMargins = await page.addStyleTag({
    content: '@page { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }',
  });
  const cover = await page.pdf({ printBackground: true, preferCSSPageSize: true, pageRanges: '1' });
  await page.evaluate((el) => el.remove(), noMargins);
  await page.evaluate(() => document.documentElement.classList.remove('print-cover'));

  // Everything else, numbered from the contents
  await mode('print-body');
  const first = await print();
  const { pages } = await destinationPages(first);
  const missing = await page.evaluate((pages) => {
    let missing = 0;
    for (const p of document.querySelectorAll('.pc-p[data-ref]')) {
      const n = pages[p.dataset.ref];
      if (n) p.textContent = String(n);
      else missing++;
    }
    return missing;
  }, pages);
  if (missing) console.warn(`manual PDF: ${missing} page references have no page number`);
  const body = await print();

  // The cover goes in front, and the pages are labelled as printed: Cover,
  // then 1, 2, 3… (so a viewer's page box shows the number on the page)
  const { PDFDocument, PDFName, PDFNumber, PDFString } = await import('pdf-lib');
  const doc = await PDFDocument.load(body, { updateMetadata: false });
  const [front] = await doc.copyPages(await PDFDocument.load(cover), [0]);
  doc.insertPage(0, front);
  const ctx = doc.context;
  doc.catalog.set(
    PDFName.of('PageLabels'),
    ctx.obj({
      Nums: [PDFNumber.of(0), ctx.obj({ P: PDFString.of('Cover') }), PDFNumber.of(1), ctx.obj({ S: PDFName.of('D'), St: PDFNumber.of(1) })],
    })
  );
  doc.setTitle(`Paperwing manual${version ? ` (${version})` : ''}`);
  doc.setAuthor('Paperwing');
  doc.setSubject('The user manual for Paperwing, the free, open-source PDF app');
  doc.setLanguage('en');
  const pdf = await doc.save();
  writeFileSync(OUT, pdf);
  console.log(`Manual PDF: ${OUT} (${doc.getPageCount()} pages, ${(pdf.length / 1048576).toFixed(1)} MB)`);
} finally {
  await browser.close();
}
