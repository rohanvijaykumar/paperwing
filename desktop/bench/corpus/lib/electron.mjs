/**
 * Electron helpers: HTML to PDF through Chromium's printer (system fonts,
 * CSS, SVG, links, outlines, tagging) and a canvas "painter" window for
 * procedural images and scanned pages. Every window stays hidden.
 */
import { app, BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFLib, FIXED_DATE, here } from './common.mjs';

let printWin;
let paintWin;
let tmpDir;
let seq = 0;

/** Call before the app is ready (synchronously, at start-up) */
export function prepareElectron() {
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  app.disableHardwareAcceleration();
  app.on('window-all-closed', () => {});
  return app.whenReady();
}

/** Call once the app is ready */
export async function startElectron(outDir) {
  tmpDir = join(outDir, '.tmp');
  mkdirSync(tmpDir, { recursive: true });
  const prefs = { sandbox: true, contextIsolation: true, spellcheck: false };
  printWin = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: prefs,
  });
  paintWin = new BrowserWindow({
    show: false,
    width: 400,
    height: 300,
    webPreferences: prefs,
  });
  await paintWin.loadURL('about:blank');
  await paintWin.webContents.executeJavaScript(
    readFileSync(join(here, 'paint-renderer.js'), 'utf8')
  );
}

export function stopElectron(code = 0) {
  printWin?.destroy();
  paintWin?.destroy();
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  app.exit(code);
}

/**
 * Prints an HTML document to PDF.
 * opts: pageSize ('Letter' | 'A4' | {width, height} in inches),
 *       landscape, margins {top,bottom,left,right} in inches,
 *       header/footer (HTML templates), outline, tagged, css page size,
 *       meta {title, author, subject, keywords} (stamped with fixed dates;
 *       raw: true keeps Chromium's file untouched)
 */
export async function htmlToPdf(html, opts = {}) {
  const file = join(tmpDir, `p${++seq}.html`);
  writeFileSync(file, html);
  await printWin.loadFile(file);
  await printWin.webContents.executeJavaScript(
    `Promise.all([document.fonts.ready, ...Array.from(document.images).map(i => i.decode().catch(() => 0))]).then(() => 1)`
  );
  const m = { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6, ...opts.margins };
  const header = opts.header || '<span></span>';
  const footer = opts.footer || '<span></span>';
  const pdf = await printWin.webContents.printToPDF({
    printBackground: true,
    landscape: !!opts.landscape,
    pageSize: opts.pageSize || 'Letter',
    margins: m,
    preferCSSPageSize: !!opts.cssPageSize,
    displayHeaderFooter: !!(opts.header || opts.footer),
    headerTemplate: header,
    footerTemplate: footer,
    generateDocumentOutline: opts.outline !== false,
    // Chromium only writes the outline for a tagged PDF
    generateTaggedPDF: opts.tagged ?? opts.outline !== false,
  });
  rmSync(file, { force: true });
  if (opts.raw) return new Uint8Array(pdf);
  const doc = await PDFLib.PDFDocument.load(pdf, { updateMetadata: false });
  stampPrinted(doc, opts.meta || {});
  if (opts.post) await opts.post(doc);
  return doc.save({ useObjectStreams: opts.objectStreams ?? false });
}

/** Fixed dates and the given metadata on a printed PDF */
export function stampPrinted(doc, meta) {
  doc.setCreationDate(FIXED_DATE);
  doc.setModificationDate(FIXED_DATE);
  doc.setCreator('Paperwing test corpus (Chromium print)');
  if (meta.title) doc.setTitle(meta.title, { showInWindowTitleBar: true });
  if (meta.author) doc.setAuthor(meta.author);
  if (meta.subject) doc.setSubject(meta.subject);
  if (meta.keywords)
    doc.setKeywords(
      Array.isArray(meta.keywords)
        ? meta.keywords
        : meta.keywords.split(/[,;]\s*/)
    );
}

const call = (fn, arg) =>
  paintWin.webContents.executeJavaScript(
    `Promise.resolve(window.__paint.${fn}(${JSON.stringify(arg)}))`
  );

/** Decoded bytes in their own ArrayBuffer (pdf-lib's JPEG reader ignores
 *  a Buffer's offset into Node's shared pool) */
export const dataUrlBytes = (u) => {
  const b = Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
  const out = Buffer.alloc(b.length);
  b.copy(out);
  return out.byteOffset === 0 ? out : new Uint8Array(b);
};

/** A seeded landscape photo: { bytes, dataUrl } */
export async function photo(o) {
  const dataUrl = await call('photo', o);
  return { dataUrl, bytes: dataUrlBytes(dataUrl) };
}
export async function logo(o) {
  const dataUrl = await call('logo', o);
  return { dataUrl, bytes: dataUrlBytes(dataUrl) };
}
export async function pattern(o) {
  const dataUrl = await call('pattern', o);
  return { dataUrl, bytes: dataUrlBytes(dataUrl) };
}
/** A handwritten-style signature image (PNG bytes) */
export async function signatureImage(o) {
  return dataUrlBytes(await call('signature', o));
}
/** A scanned page: { bytes, width, height, dpi, lines } */
export async function scan(o) {
  const res = await call('scan', o);
  return { ...res, bytes: dataUrlBytes(res.dataUrl) };
}
/** Re-encodes an image data URL (e.g. to image/webp) */
export async function convertImage(dataUrl, type, quality) {
  const out = await paintWin.webContents.executeJavaScript(
    `window.__paint.convert(${JSON.stringify(dataUrl)}, ${JSON.stringify(type)}, ${quality ?? 0.9})`
  );
  return dataUrlBytes(out);
}
