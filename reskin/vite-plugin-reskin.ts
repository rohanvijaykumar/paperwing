/**
 * Acrobat-style desktop shell for BentoPDF.
 *
 * - Adds `app.html` (the Acrobat-style shell, code in src/acro/) as a build
 *   entry, so upstream's hardcoded page list doesn't need editing.
 * - Injects the light theme + embed helper (src/reskin/) into every upstream
 *   tool page, so they look native when the shell hosts them in a frame.
 *
 * No upstream page files are edited.
 */
import type { Plugin } from 'vite';
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
// (shared with desktop/scripts/build-web.mjs)
import { rebrand, rebrandCode, rebrandStrings } from './brand.mjs';
// The desktop app's words (desktop build only; desktop-words.mjs)
import {
  desktopCode,
  desktopHtml,
  desktopStrings,
  isDesktopBuild,
} from './desktop-words.mjs';
// zgapdfsigner's patches (shared with the unit tests)
import { applyPatches, signerPatchesFor } from './signer-patches';
// The viewer's patches (shared with the unit tests)
import { VIEWER_PATCHES, viewerPatchesSkipped } from './viewer-patches';

const APP_ENTRY = 'app.html';

/** Tool pages whose file input takes several files (for batch runs) */
function multiFilePages(root: string): string[] {
  const dir = resolve(root, 'src', 'pages');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.html'))
    .filter((f) => {
      const html = readFileSync(resolve(dir, f), 'utf8');
      const input = /<input[^>]*id="file-input"[^>]*>/s.exec(html)?.[0];
      return !!input && /\bmultiple\b/.test(input);
    });
}

/** The interface strings the pages import (English, bundled): Paperwing's
 * name, before they become code (brand.mjs), and in the desktop app its
 * words (desktop-words.mjs) */
const brandStringsPlugin: Plugin = {
  name: 'paperwing-name-in-strings',
  enforce: 'pre',
  transform(code, id) {
    const file = id.replace(/\\/g, '/').split('?')[0];
    if (!/\/locales\/.+\.json$/.test(file)) return;
    const desktop = isDesktopBuild() && /\/locales\/en\//.test(file);
    if (!desktop && !code.includes('BentoPDF')) return;
    let json = JSON.parse(code);
    if (code.includes('BentoPDF')) json = rebrandStrings(json);
    if (desktop) json = desktopStrings(json);
    return { code: JSON.stringify(json), map: null };
  },
};

export function reskinPlugin(): Plugin[] {
  return [brandStringsPlugin, pagesPlugin()];
}

function pagesPlugin(): Plugin {
  // Inlined into each tool page's <head> so it runs before the first paint
  // (see src/reskin/boot.js)
  let bootScript = '';
  // The viewer's patches: which applied, which no longer fit. A build stops
  // if one of them didn't apply (the dev server only warns)
  let building = false;
  let viewerSeen = false;
  const viewerApplied = new Set<string>();
  const viewerMissed = new Set<string>();
  return {
    name: 'acrobat-reskin',

    configResolved(config) {
      building = config.command === 'build';
    },

    buildStart() {
      viewerSeen = false;
      viewerApplied.clear();
      viewerMissed.clear();
    },

    buildEnd(error) {
      // (only a build that bundled the viewer)
      if (!building || error || !viewerSeen) return;
      const skipped = viewerPatchesSkipped();
      const broken = VIEWER_PATCHES.map((p) => p.name).filter(
        (name) =>
          !skipped.includes(name) &&
          (viewerMissed.has(name) || !viewerApplied.has(name))
      );
      if (broken.length)
        this.error(
          `The viewer (bentopdf-viewer) changed: ${broken
            .map((n) => `"${n}"`)
            .join(', ')} no longer ${broken.length > 1 ? 'fit' : 'fits'}. ` +
            'Update reskin/viewer-patches.ts (docs/BUILDING.md, ' +
            '"Updating BentoPDF"), or build without it: ' +
            'PAPERWING_VIEWER_SKIP="name,name"'
        );
    },

    config(config) {
      const root = config.root || process.cwd();
      bootScript = readFileSync(
        resolve(root, 'src', 'reskin', 'boot.js'),
        'utf8'
      ).trim();
      const { version } = JSON.parse(
        readFileSync(resolve(root, 'package.json'), 'utf8')
      );
      const input = config.build?.rollupOptions?.input;
      if (input && typeof input === 'object' && !Array.isArray(input)) {
        (input as Record<string, string>).app = resolve(root, APP_ENTRY);
      }
      const desktopPkg = JSON.parse(
        readFileSync(resolve(root, 'desktop', 'package.json'), 'utf8')
      );
      return {
        define: {
          __APP_VERSION__: JSON.stringify(version),
          __PAPERWING_VERSION__: JSON.stringify(desktopPkg.version),
          __PAPERWING_REPO__: JSON.stringify(desktopPkg.paperwing.repository),
          __PAPERWING_MULTI_FILE_PAGES__: JSON.stringify(multiFilePages(root)),
          __PAPERWING_DESKTOP__: JSON.stringify(isDesktopBuild()),
        },
      };
    },

    transform(code, id) {
      const file = id.replace(/\\/g, '/');
      // BentoPDF's own code: Paperwing's name where it shows its own
      // (brand.mjs), and in the desktop app its words (desktop-words.mjs)
      if (/\/src\/js\/.*\.[jt]s$/.test(file.split('?')[0])) {
        let out = rebrandCode(code);
        if (isDesktopBuild()) out = desktopCode(out, file.split('?')[0]);
        return out === code ? undefined : { code: out, map: null };
      }
      if (file.includes('/bentopdf-viewer/dist/')) {
        viewerSeen = true;
        const result = applyPatches(
          code,
          VIEWER_PATCHES,
          viewerPatchesSkipped()
        );
        for (const name of result.applied) viewerApplied.add(name);
        for (const name of result.missed) {
          viewerMissed.add(name);
          console.warn(
            `[reskin] viewer changed: "${name}" patch doesn't fit (${id})`
          );
        }
        return result.applied.length
          ? { code: result.code, map: null }
          : undefined;
      }
      // zgapdfsigner: always (the desktop app's certificate signing needs
      // them), each still checked
      const signer = signerPatchesFor(file);
      if (!signer) return;
      const result = applyPatches(code, signer);
      for (const name of result.missed)
        console.warn(`[reskin] zgapdfsigner changed: "${name}" patch skipped`);
      return result.applied.length
        ? { code: result.code, map: null }
        : undefined;
    },

    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.filename.replace(/\\/g, '/').endsWith('/' + APP_ENTRY)) {
          return html;
        }
        const page = rebrand(html);
        return (isDesktopBuild() ? desktopHtml(page) : page)
          .replace(
            '</head>',
            // (a function, so "$" in the script isn't read as a pattern)
            () =>
              '  <link rel="stylesheet" href="/src/reskin/reskin.css" />\n' +
              `  <script>\n${bootScript}\n  </script>\n  </head>`
          )
          .replace(/<body([^>]*)>/, (_m, attrs: string) =>
            /\bclass\s*=\s*"/.test(attrs)
              ? `<body${attrs.replace(/\bclass\s*=\s*"/, 'class="rs-theme ')}>`
              : `<body${attrs} class="rs-theme">`
          )
          .replace(
            '</body>',
            '  <script type="module" src="/src/reskin/reskin.ts"></script>\n  </body>'
          );
      },
    },
  };
}
