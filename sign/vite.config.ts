/**
 * Builds the signing page (paperwingapp.com/sign) into dist-sign/, static
 * files the website serves:
 *
 *   npm run build:sign
 *
 * It's a page of its own, apart from the app: README.md here says why and
 * how it's served.
 */
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { CSP } from './csp.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'dist-sign');
const PDFJS = resolve(ROOT, 'node_modules/pdfjs-dist');

/** The fonts signatures are typed in (sign-pdf-ink.ts, SIGN_FONTS) */
const SIGN_FONTS = ['AlexBrush', 'Allura', 'Handlee', 'Kalam', 'Sacramento'];

function signPage(): Plugin {
  return {
    name: 'paperwing-sign-page',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<!-- %CSP% -->',
        `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`
      ),
    closeBundle() {
      // What PDF.js loads when a PDF needs it
      for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
        cpSync(resolve(PDFJS, dir), resolve(OUT, 'pdfjs', dir), {
          recursive: true,
        });
      const fonts = 'pdfjs-viewer/standard_fonts';
      mkdirSync(resolve(OUT, fonts), { recursive: true });
      for (const name of SIGN_FONTS)
        cpSync(
          resolve(ROOT, 'public', fonts, `${name}.ttf`),
          resolve(OUT, fonts, `${name}.ttf`)
        );
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  base: '/sign/',
  publicDir: false,
  plugins: [signPage()],
  resolve: {
    alias: [
      // (phones and computers a few years old can't run the modern build)
      {
        find: /^pdfjs-dist$/,
        replacement: resolve(PDFJS, 'legacy/build/pdf.mjs'),
      },
    ],
  },
  build: {
    outDir: OUT,
    emptyOutDir: true,
    target: ['chrome109', 'firefox115', 'safari16.4'],
    // (no data: fonts or scripts: the page's policy doesn't allow them)
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // (.js, not .mjs: every server sends that as a script)
        assetFileNames: (a) =>
          a.names.some((n) => n.endsWith('.mjs'))
            ? 'assets/[name]-[hash].js'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
