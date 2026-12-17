/**
 * Builds the web app (repository root) into ../dist for the desktop shell.
 *
 * Runs Vite directly instead of `npm run build` because upstream's build
 * script uses POSIX-only syntax and also generates SEO/sitemap assets the
 * desktop app doesn't need.
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { engineInfo } from './engine-info.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(root, 'dist');

if (!existsSync(resolve(root, 'node_modules'))) {
  console.error('Install dependencies in the repository root first: npm ci');
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });

// The PDF engines some tools load at run time (PyMuPDF, Ghostscript,
// coherentpdf, Tesseract) ship with the app instead of coming from a CDN, so
// the tools work offline (OCR in languages other than English downloads
// them once). They're copied into dist/engines/ after the build;
// the tools find them through these (src/js/utils/wasm-provider.ts).
const ENGINES = {
  pymupdf: {
    url: '/engines/pymupdf/',
    copy: [
      ['@bentopdf/pymupdf-wasm/dist', 'dist'],
      ['@bentopdf/pymupdf-wasm/assets', 'assets'],
    ],
  },
  gs: { url: '/engines/gs/', copy: [['@bentopdf/gs-wasm/assets', '.']] },
  cpdf: {
    url: '/engines/cpdf/',
    copy: [
      [
        'coherentpdf/dist/coherentpdf.browser.min.js',
        'coherentpdf.browser.min.js',
      ],
    ],
  },
  // OCR: the worker, the LSTM builds of the core (the tools only use
  // LSTM) and English. Other languages download once, on first use.
  tesseract: {
    url: '/engines/tesseract/',
    copy: [
      ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
      ...[
        'tesseract-core-lstm',
        'tesseract-core-simd-lstm',
        'tesseract-core-relaxedsimd-lstm',
      ].flatMap((core) =>
        ['.wasm', '.wasm.js'].map((ext) => [
          `tesseract.js-core/${core}${ext}`,
          `core/${core}${ext}`,
        ])
      ),
      [
        '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
        'lang/eng.traineddata.gz',
      ],
    ],
  },
};

const env = {
  ...process.env,
  VITE_WASM_PYMUPDF_URL: ENGINES.pymupdf.url,
  VITE_WASM_GS_URL: ENGINES.gs.url,
  VITE_WASM_CPDF_URL: ENGINES.cpdf.url,
  VITE_TESSERACT_WORKER_URL: `${ENGINES.tesseract.url}worker.min.js`,
  VITE_TESSERACT_CORE_URL: `${ENGINES.tesseract.url}core`,
  VITE_TESSERACT_LANG_URL: `${ENGINES.tesseract.url}lang`,
  VITE_TESSERACT_BUNDLED_LANGUAGES: 'eng',
  // The font for OCR's text layer on Latin text
  VITE_OCR_BUNDLED_FONTS: 'Noto Sans',
  VITE_OCR_BUNDLED_FONT_BASE_URL: '/engines/ocr-fonts',
  // Timestamp and certificate servers are reached through the desktop
  // app's relay (main.cjs). Absolute, so requests already relayed are
  // recognised as such.
  VITE_CORS_PROXY_URL: 'app://tools/__relay',
  SIMPLE_MODE: 'true',
  // Tool pages in the desktop app's words (reskin/desktop-words.mjs)
  PAPERWING_DESKTOP: '1',
  VITE_BRAND_NAME: 'Paperwing',
  DISABLE_GITHUB_STARS: 'true',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=6144']
    .filter(Boolean)
    .join(' '),
};

const vite = resolve(root, 'node_modules', 'vite', 'bin', 'vite.js');
const result = spawnSync(process.execPath, [vite, 'build'], {
  cwd: root,
  env,
  stdio: 'inherit',
});

if (result.status !== 0) process.exit(result.status ?? 1);
if (!existsSync(resolve(dist, 'app.html'))) {
  console.error('Build finished but dist/app.html is missing.');
  process.exit(1);
}
// The build also writes .br/.gz copies of most files for web servers. The
// desktop app serves files itself, so drop the copies (but keep real .gz
// sources such as LibreOffice's, which have no uncompressed sibling).
let removed = 0;
let saved = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (
      /\.(br|gz)$/.test(name) &&
      existsSync(p.replace(/\.(br|gz)$/, ''))
    ) {
      saved += statSync(p).size;
      rmSync(p);
      removed++;
    }
  }
};
walk(dist);
console.log(
  `Removed ${removed} pre-compressed copies (${(saved / 1048576).toFixed(1)} MB)`
);

// Paperwing's name in the interface strings where BentoPDF's shows
// (reskin/brand.mjs; its pages and code are done during the build)
const { rebrandStrings } = await import(
  pathToFileURL(resolve(root, 'reskin', 'brand.mjs')).href
);
let branded = 0;
const brandStrings = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) brandStrings(p);
    else if (name.endsWith('.json')) {
      const text = readFileSync(p, 'utf8');
      if (!text.includes('BentoPDF')) continue;
      writeFileSync(
        p,
        JSON.stringify(rebrandStrings(JSON.parse(text)), null, 2)
      );
      branded++;
    }
  }
};
if (existsSync(resolve(dist, 'locales')))
  brandStrings(resolve(dist, 'locales'));
console.log(`Paperwing's name in ${branded} interface string files`);

// The desktop app's words in the English strings: nothing is uploaded or
// downloaded, and it isn't a browser (reskin/desktop-words.mjs; its pages
// and code are done during the build)
const { desktopStrings } = await import(
  pathToFileURL(resolve(root, 'reskin', 'desktop-words.mjs')).href
);
const english = resolve(dist, 'locales', 'en');
let worded = 0;
if (existsSync(english))
  for (const name of readdirSync(english).filter((n) => n.endsWith('.json'))) {
    const p = join(english, name);
    const text = readFileSync(p, 'utf8');
    const out = JSON.stringify(desktopStrings(JSON.parse(text)), null, 2);
    if (out !== JSON.stringify(JSON.parse(text), null, 2)) {
      writeFileSync(p, out);
      worded++;
    }
  }
console.log(`The desktop app's words in ${worded} English string files`);

// The bundled engines
for (const { url, copy } of Object.values(ENGINES)) {
  for (const [from, to] of copy) {
    const src = resolve(root, 'node_modules', from);
    if (!existsSync(src)) {
      console.error(
        `Engine missing: ${from}. Run npm ci in the repository root.`
      );
      process.exit(1);
    }
    cpSync(src, resolve(dist, '.' + url, to), { recursive: true });
  }
}
// OCR's text-layer font for Latin text: the Noto Sans the viewer ships
cpSync(
  resolve(root, 'src/acro/fonts/NotoSans-Regular.ttf'),
  resolve(dist, 'engines/ocr-fonts/NotoSans-Regular.ttf')
);
console.log(
  'Bundled the PyMuPDF, Ghostscript, coherentpdf and Tesseract (English) engines'
);

// Manifest of engine files downloaded on first use (see main.cjs)
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(
  resolve(here, '..', 'engines.json'),
  JSON.stringify(engineInfo(), null, 2)
);

// The user manual (manual/), into dist/manual: Help ▸ Manual, F1, each tool
// panel's ? and the command search read it, so each build has the manual
// of its own version (the PDF is added by build-manual-pdf.mjs)
const { buildManual } = await import(
  pathToFileURL(resolve(root, 'manual', 'scripts', 'build.mjs')).href
);
await buildManual({ out: resolve(dist, 'manual') });

console.log('\nWeb app built into dist/');
