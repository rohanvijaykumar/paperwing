/**
 * Builds the Paperwing test corpus: PDFs of every kind (and a few inputs
 * for the convert-to-PDF tools) with an INDEX.md and a manifest.json that
 * verify-corpus.mjs checks.
 *
 *   cd desktop
 *   npx electron bench/corpus/make-corpus.mjs <outDir> [section ...]
 *
 * Sections: see SECTIONS below; name some to rebuild only those (the rest
 * of the manifest is kept). Electron windows stay hidden.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Corpus, PDFLib, log } from './lib/common.mjs';
import {
  prepareElectron,
  startElectron,
  stopElectron,
} from './lib/electron.mjs';
import { writeIndex } from './lib/index-md.mjs';

const SECTIONS = [
  'basic',
  'documents',
  'text-and-search',
  'large',
  'links-and-navigation',
  'annotations',
  'forms',
  'security',
  'signatures',
  'scanned',
  'images-and-graphics',
  'structure',
  'compare',
  'merge-split',
  'broken',
  'batch',
  'convert-inputs',
];

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const outArg = args.shift() || process.env.PW_CORPUS;
if (!outArg) {
  console.error(
    'usage: electron bench/corpus/make-corpus.mjs <outDir> [section ...]'
  );
  process.exit(2);
}
const outDir = resolve(outArg);
const wanted = args.length ? args : SECTIONS;
for (const s of wanted)
  if (!SECTIONS.includes(s)) {
    console.error(`unknown section ${s}; one of ${SECTIONS.join(', ')}`);
    process.exit(2);
  }

const corpus = new Corpus(outDir);
const manifestPath = join(outDir, 'manifest.json');
if (args.length && existsSync(manifestPath)) {
  const old = JSON.parse(readFileSync(manifestPath, 'utf8'));
  corpus.entries = old.entries.filter((e) => !wanted.includes(e.section));
}

process.on('unhandledRejection', (e) => {
  console.error(e);
  process.exit(1);
});

// No top-level await: Electron holds back "ready" until the entry
// module's top-level awaits finish.
prepareElectron().then(run);

async function run() {
  const t0 = Date.now();
  await startElectron(outDir);
  let failed = false;
  try {
    for (const name of wanted) {
      const t = Date.now();
      log(`section ${name}...`);
      const mod = await import(`./sections/${name}.mjs`);
      corpus.entries = corpus.entries.filter((e) => e.section !== name);
      // Start the section folder afresh so renamed outputs do not linger
      rmSync(join(outDir, name), { recursive: true, force: true });
      await mod.build(corpus);
      const n = corpus.entries.filter((e) => e.section === name).length;
      log(
        `section ${name}: ${n} files in ${((Date.now() - t) / 1000).toFixed(1)}s`
      );
    }
  } catch (e) {
    console.error(e);
    failed = true;
  }
  // Page counts for the index (pdf-lib; encrypted files too)
  for (const e of corpus.entries) {
    if (!wanted.includes(e.section) || !/\.pdf$/i.test(e.file)) continue;
    if (e.expect?.opens === false || e.expect?.opens === 'maybe') continue;
    try {
      const d = await PDFLib.PDFDocument.load(
        readFileSync(join(outDir, e.file)),
        {
          ignoreEncryption: true,
          updateMetadata: false,
          throwOnInvalidObject: false,
        }
      );
      e.pages = d.getPageCount();
    } catch {
      e.pages = null;
    }
  }
  const order = (e) => SECTIONS.indexOf(e.section);
  corpus.entries.sort(
    (a, b) => order(a) - order(b) || a.file.localeCompare(b.file)
  );
  writeFileSync(
    manifestPath,
    JSON.stringify(
      { generated: new Date().toISOString(), entries: corpus.entries },
      null,
      1
    )
  );
  writeIndex(outDir, corpus.entries);
  log(
    `done in ${((Date.now() - t0) / 1000).toFixed(0)}s: ${corpus.entries.length} files -> ${outDir}`
  );
  stopElectron(failed ? 1 : 0);
}
