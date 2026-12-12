/**
 * qpdf and Ghostscript, the WebAssembly builds the app itself ships, run
 * in Node: qpdf for encryption, linearization and object streams;
 * Ghostscript for a PDF/A conversion.
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot } from './common.mjs';

const nm = (p) => join(repoRoot, 'node_modules', p);

/** Runs qpdf: qpdf(args with '{in}' / '{out}', inputBytes) -> output bytes */
export async function qpdf(args, input) {
  const { default: create } = await import(
    pathToFileURL(nm('@neslinesli93/qpdf-wasm/dist/qpdf.js')).href
  );
  const out = [];
  const q = await create({
    locateFile: () => nm('@neslinesli93/qpdf-wasm/dist/qpdf.wasm'),
    print: (t) => out.push(t),
    printErr: (t) => out.push(t),
  });
  q.FS.writeFile('/in.pdf', input);
  const argv = args.map((a) =>
    a === '{in}' ? '/in.pdf' : a === '{out}' ? '/out.pdf' : a
  );
  let code;
  try {
    code = q.callMain(argv);
  } catch (e) {
    code = e?.status ?? -1;
  }
  // 0 = ok, 3 = ok with warnings
  if (code !== 0 && code !== 3)
    throw new Error(
      `qpdf ${args.join(' ')} failed (${code}): ${out.join('\n')}`
    );
  let bytes;
  try {
    bytes = q.FS.readFile('/out.pdf');
  } catch {
    bytes = null;
  }
  return { bytes, log: out.join('\n'), code };
}

/** Converts a PDF to PDF/A-2b with Ghostscript (the app's own recipe) */
export async function ghostscriptPdfA(input, level = 2) {
  const { default: create } = await import(
    pathToFileURL(nm('@bentopdf/gs-wasm/assets/gs.js')).href
  );
  const log = [];
  const gs = await create({
    locateFile: () => nm('@bentopdf/gs-wasm/assets/gs.wasm'),
    print: (t) => log.push(t),
    printErr: (t) => log.push(t),
  });
  const icc = readFileSync(
    join(repoRoot, 'public/sRGB_IEC61966-2-1_no_black_scaling.icc')
  );
  gs.FS.mkdir('/work');
  gs.FS.writeFile('/work/in.pdf', input);
  gs.FS.writeFile('/tmp/pdfa.icc', icc);
  const hex = icc.toString('hex');
  gs.FS.writeFile(
    '/work/pdfa.ps',
    `%!
[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark
[{icc_PDFA} << /N 3 >> /PUT pdfmark
[{icc_PDFA} <${hex}> /PUT pdfmark
[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark
[{OutputIntent_PDFA} << /Type /OutputIntent /S /GTS_PDFA /DestOutputProfile {icc_PDFA}
  /OutputConditionIdentifier (sRGB IEC61966-2.1) /Info (sRGB IEC61966-2.1)
  /RegistryName (http://www.color.org) >> /PUT pdfmark
[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark
`
  );
  const code = gs.callMain([
    '-dSAFER',
    '-dBATCH',
    '-dNOPAUSE',
    '-sDEVICE=pdfwrite',
    `-dPDFA=${level}`,
    '-dPDFACompatibilityPolicy=1',
    '-dCompatibilityLevel=1.7',
    '-sColorConversionStrategy=RGB',
    '-sProcessColorModel=DeviceRGB',
    '-sICCProfilesDir=/tmp/',
    '-sOutputICCProfile=/tmp/pdfa.icc',
    '-sDefaultRGBProfile=/tmp/pdfa.icc',
    '-sBlendColorProfile=/tmp/pdfa.icc',
    '-dCompressPages=true',
    '-dWriteObjStms=false',
    '-dWriteXRefStm=false',
    '-dEmbedAllFonts=true',
    '-dSubsetFonts=true',
    '-dAutoRotatePages=/None',
    '-sOutputFile=/work/out.pdf',
    '/work/pdfa.ps',
    '/work/in.pdf',
  ]);
  if (code !== 0) throw new Error(`gs failed (${code}): ${log.join('\n')}`);
  return { bytes: gs.FS.readFile('/work/out.pdf'), log: log.join('\n') };
}

/** Ghostscript pdfwrite with a preset (e.g. /ebook) — an "already compressed" file */
export async function ghostscriptCompress(input, preset = '/ebook') {
  const { default: create } = await import(
    pathToFileURL(nm('@bentopdf/gs-wasm/assets/gs.js')).href
  );
  const log = [];
  const gs = await create({
    locateFile: () => nm('@bentopdf/gs-wasm/assets/gs.wasm'),
    print: (t) => log.push(t),
    printErr: (t) => log.push(t),
  });
  gs.FS.mkdir('/work');
  gs.FS.writeFile('/work/in.pdf', input);
  const code = gs.callMain([
    '-dSAFER',
    '-dBATCH',
    '-dNOPAUSE',
    '-sDEVICE=pdfwrite',
    `-dPDFSETTINGS=${preset}`,
    '-dCompatibilityLevel=1.5',
    '-sOutputFile=/work/out.pdf',
    '/work/in.pdf',
  ]);
  if (code !== 0) throw new Error(`gs failed (${code}): ${log.join('\n')}`);
  return gs.FS.readFile('/work/out.pdf');
}
