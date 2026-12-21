/**
 * Builds the manual into dist/manual/ for the app (and for the PDF and the
 * website, which start from what's written here):
 *
 *   <slug>.html        each page, with the contents, search and pager
 *   search.json        the search index (the manual's search, and the
 *                      app's command search)
 *   help-map.json      what F1 and each tool panel's ? open
 *   manual.json        every page rendered, for the website (sync-website.mjs)
 *   print.html         the whole manual as one document, for the PDF
 *                      (desktop/scripts/build-manual-pdf.mjs)
 *   assets/, images/   styles, script, fonts, screenshots
 *
 *   node manual/scripts/build.mjs [--out <dir>] [--target web] [--no-in-app-help]
 *
 * --target web: the copy for paperwingapp.com/manual (Ctrl+F stays the
 * browser's own find; in the app's Help window it searches the manual).
 * --no-in-app-help: leaves out opening the manual from inside the app (F1,
 * Help ▸ Paperwing manual), for a website copy describing a release without it.
 *
 * desktop/scripts/build-web.mjs runs it after Vite, so every build of the
 * app has the manual of its own version.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadReference } from './reference.mjs';
import { MANUAL, ROOT, finish, loadManual, uiIconSvg } from './render.mjs';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Fonts and scripts the pages need, from where the repository has them */
const ASSETS = [
  ['manual/theme/manual.css', 'manual.css'],
  ['manual/theme/manual.js', 'manual.js'],
  ['manual/theme/print.css', 'print.css'],
  ['node_modules/minisearch/dist/umd/index.js', 'minisearch.js'],
  ['public/paperwing.svg', 'paperwing.svg'],
  ['manual/theme/fonts/cal-sans-latin.woff2', 'fonts/cal-sans-latin.woff2'],
  ['manual/theme/fonts/geist-mono-latin.woff2', 'fonts/geist-mono-latin.woff2'],
  ['src/reskin/fonts/source-sans-3-latin-400-normal.woff2', 'fonts/source-sans-3-latin-400-normal.woff2'],
  ['src/reskin/fonts/source-sans-3-latin-600-normal.woff2', 'fonts/source-sans-3-latin-600-normal.woff2'],
  ['src/reskin/fonts/source-sans-3-latin-700-normal.woff2', 'fonts/source-sans-3-latin-700-normal.woff2'],
];

/** The search index: each page, and each tool on a page about several */
export function searchIndex(manual) {
  const docs = [];
  for (const slug of manual.order) {
    const p = manual.pages.get(slug);
    docs.push({
      id: slug,
      t: p.title,
      s: p.summary,
      c: p.chapterTitle ?? '',
      k: [...p.keywords, ...p.tools.map((id) => manual.tools.get(id)?.name ?? '')].join(' '),
      h: p.headings.map((h) => h.text).join(' '),
      x: `${p.summary} ${p.text}`.slice(0, 2400),
    });
    if (p.tools.length > 1)
      for (const id of p.tools) {
        const t = manual.tools.get(id);
        if (t)
          docs.push({
            id: `${slug}#${id}`,
            t: t.name,
            s: t.desc,
            c: p.title,
            k: id.replace(/-/g, ' '),
            h: '',
            x: t.desc,
          });
      }
  }
  return docs;
}

/** The contents (chapters and their pages) as the sidebar draws them */
export function sidebarHtml(manual, current, href) {
  const s = manual.strings;
  const home = manual.pages.get('index');
  return `${home ? `<a class="m-side-home" href="${href('index')}"${current === 'index' ? ' aria-current="page"' : ''}>${uiIconSvg('home', 18) ?? ''}<span>${esc(s.home ?? 'Manual home')}</span></a>` : ''}${manual.toc
    .map((c) => {
      const isCurrent = c.pages.includes(current);
      return `<details class="m-ch${isCurrent ? ' is-current' : ''}"${isCurrent ? ' open' : ''}><summary><span class="m-ch-n">${c.number}</span><span>${esc(c.title)}</span></summary><ul>${c.pages
        .map((slug) => {
          const p = manual.pages.get(slug);
          return `<li><a href="${href(slug)}"${slug === current ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`;
        })
        .join('')}</ul></details>`;
    })
    .join('')}`;
}

/** "On this page": the page's h2s and h3s */
export function tocHtml(manual, page, href) {
  const hs = page.headings.filter((h) => h.level === 2 || h.level === 3);
  if (hs.length < 2) return '';
  return `<p>${esc(manual.strings.onThisPage ?? 'On this page')}</p><ul>${hs
    .map((h) => `<li class="lvl-${h.level}"><a href="${href(page.slug, h.id)}">${esc(h.text)}</a></li>`)
    .join('')}</ul>`;
}

export function pagerHtml(manual, page, href) {
  const s = manual.strings;
  const link = (slug, cls, label) => {
    if (!slug) return '';
    const p = manual.pages.get(slug);
    return `<a class="${cls}" href="${href(slug)}"><small>${esc(label)}</small><b>${esc(p.title)}</b></a>`;
  };
  return `<nav class="m-pager" aria-label="${esc(s.pager ?? 'Previous and next pages')}">${link(page.prev, 'prev', s.previous ?? 'Previous')}${link(page.next, 'next', s.next ?? 'Next')}</nav>`;
}

/** The title block: chapter, number, title and summary */
export function headHtml(manual, page, href) {
  const ch = manual.toc.find((c) => c.id === page.chapter);
  const crumb = ch
    ? `<p class="m-crumb"><span class="m-num">${esc(page.number)}</span><a href="${href(ch.pages[0])}">${esc(ch.title)}</a></p>`
    : '';
  return `${crumb}<h1 id="top">${esc(page.title)}</h1>${page.summary ? `<p class="m-lead">${esc(page.summary)}</p>` : ''}`;
}

const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const MENU_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
/** (website copy) back to the site's downloads */
const DOWNLOAD_ICON =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
const PDF_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></svg>';

/** A page of the app's manual (the Help window) */
function appPage(manual, page, { hasPdf, target = 'app' }) {
  const depth = page.slug.split('/').length - 1;
  const root = depth ? '../'.repeat(depth) : './';
  const fromDir = depth ? posix.dirname(page.slug) : '.';
  const href = (slug, anchor = null) =>
    `${posix.relative(fromDir, slug || 'index')}.html${anchor ? `#${anchor}` : ''}`;
  const img = (file) => `${root}images/${file}`;
  const s = manual.strings;
  const isHome = page.slug === 'index';
  const content = finish(page.html, { page: href, img });
  const head = isHome ? '' : headHtml(manual, page, href);
  return `<!doctype html>
<html lang="${manual.lang}" class="pwm" data-target="${target}" data-root="${root}" data-page-url="{root}{slug}.html">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(isHome ? s.title ?? 'Paperwing Manual' : `${page.title} · ${s.title ?? 'Paperwing Manual'}`)}</title>
<meta name="description" content="${esc(page.summary)}">
<link rel="icon" href="${root}assets/paperwing.svg">
<link rel="stylesheet" href="${root}assets/manual.css">
<script>document.documentElement.dataset.os=/Mac|iPhone|iPad/.test(navigator.platform)?'mac':'win'</script>
</head>
<body class="pwm-body">
<div class="pwm-orbs"></div>
<a class="skip" href="#main">${esc(s.skip ?? 'Skip to the page')}</a>
<header class="m-top">
<button type="button" class="m-icon-btn m-menu" aria-label="${esc(s.contents ?? 'Contents')}" aria-expanded="false">${MENU_ICON}</button>
<a class="m-brand" href="${href('index')}"><img src="${root}assets/paperwing.svg" alt=""><span>Paperwing <b>${esc(s.manual ?? 'Manual')}</b></span></a>
<div class="m-search" role="search">${SEARCH_ICON}<input type="search" placeholder="${esc(s.search ?? 'Search the manual')}" aria-label="${esc(s.search ?? 'Search the manual')}" autocomplete="off" spellcheck="false"><div class="m-results" data-empty="${esc(s.noResults ?? 'No pages match. Try other words.')}"></div></div>
<div class="m-actions">${target === 'web' ? `<a class="m-pill" href="/download/" title="${esc(s.downloadTitle ?? 'Download Paperwing')}">${DOWNLOAD_ICON}<span class="m-pill-label">${esc(s.download ?? 'Download')}</span></a>` : ''}${hasPdf ? `<a class="m-pill" href="${root}paperwing-manual.pdf" data-pdf title="${esc(s.pdfTitle ?? 'The whole manual as a PDF')}">${PDF_ICON}<span class="m-pill-label">PDF</span></a>` : ''}</div>
</header>
<div class="m-layout">
<div class="m-scrim"></div>
<nav class="m-side" aria-label="${esc(s.contents ?? 'Contents')}"><div class="m-side-head"><span>${esc(s.contents ?? 'Contents')}</span><button type="button" class="m-icon-btn m-side-close" aria-label="${esc(s.close ?? 'Close')}">${CLOSE_ICON}</button></div>${sidebarHtml(manual, page.slug, href)}</nav>
<main id="main" class="m-main">
<article class="m-article">
${head}
${content}
${pagerHtml(manual, page, href)}
<footer class="m-foot"><span>${esc((s.footer ?? 'Paperwing {version} · User manual').replace('{version}', manual.version))}</span></footer>
</article>
<aside class="m-toc">${tocHtml(manual, page, href)}</aside>
</main>
</div>
<script src="${root}assets/minisearch.js" defer></script>
<script src="${root}assets/manual.js" defer></script>
</body>
</html>
`;
}

/** Every page in one document, for the PDF: anchors are page-slug--id */
export function printHtml(manual) {
  const s = manual.strings;
  const anchor = (slug, id) => `p-${slug.replace(/\//g, '--')}${id ? `--${id}` : ''}`;
  const href = (slug, id = null) => `#${anchor(slug || 'index', id && id !== 'top' ? id : null)}`;
  const img = (file) => `images/${file}`;
  const pages = manual.order.filter((slug) => slug !== 'index');
  const contents = manual.toc
    .map(
      (c) =>
        `<li class="pc-ch"><a href="${href(c.pages[0])}"><span class="pc-n">${c.number}</span><span class="pc-t">${esc(c.title)}</span><span class="pc-p" data-ref="${anchor(c.pages[0])}">000</span></a><ul>${c.pages
          // (the chapter's own page is the chapter's line)
          .slice(1)
          .map((slug) => {
            const p = manual.pages.get(slug);
            return `<li><a href="${href(slug)}"><span class="pc-n">${esc(p.number)}</span><span class="pc-t">${esc(p.title)}</span><span class="pc-p" data-ref="${anchor(slug)}">000</span></a></li>`;
          })
          .join('')}</ul></li>`
    )
    .join('');
  const body = manual.toc
    .map((c) => {
      const inner = c.pages
        .map((slug) => {
          const p = manual.pages.get(slug);
          // (ids within a page become page--id, so they're unique)
          let html = finish(p.html, { page: href, img }).replace(/ id="([\w-]+)"/g, (_, id) => ` id="${anchor(slug, id)}"`);
          // the index has page numbers in the PDF
          html = html.replace(/<a class="idx-ref" href="#([\w-]+)"[^>]*>[^<]*<\/a>/g, (_, id) => `<a class="idx-ref" href="#${id}"><span class="pc-p" data-ref="${id}">000</span></a>`);
          // (the welcome page isn't in the PDF: its index entries go, and
          // terms left with no page)
          html = html
            .replace(/ ?<a class="idx-ref" href="#p-index"><span class="pc-p" data-ref="p-index">000<\/span><\/a>/g, '')
            .replace(/<li><span class="idx-term">[^<]*<\/span>\s*<\/li>/g, '');
          // A tall picture that can't float where it is (a table or heading
          // follows) goes up beside the steps before it
          for (let guard = 0; guard < 50; guard++) {
            const m = /<\/ol>\s*(<figure class="shot[^"]* no-float"(?:(?!<\/figure>)[\s\S])*<\/figure>)/.exec(html);
            if (!m) break;
            const fig = m[1].replace(' no-float', '');
            // the list's start (lists can nest)
            let depth = 0;
            let i = m.index;
            for (; i >= 0; i--) {
              if (html.startsWith('</ol>', i)) depth++;
              else if (/^<ol[\s>]/.test(html.slice(i, i + 4)) && --depth === 0) break;
            }
            const rest = html.slice(m.index + m[0].length);
            html = i < 0 ? html.slice(0, m.index) + '</ol>' + m[1].replace(' no-float', ' no-float kept') + rest : html.slice(0, i) + fig + html.slice(i, m.index) + '</ol>' + rest;
          }
          // (a chapter's own page has the chapter's title already)
          const head = slug === c.pages[0] && p.title === c.title ? '' : `<p class="pp-num">${esc(p.number)}</p><h2 class="pp-title">${esc(p.title)}</h2>`;
          return `<section class="pp${head ? '' : ' pp-chapter'}" id="${anchor(slug)}" data-chapter="${esc(c.title)}">${head}${p.summary ? `<p class="m-lead">${esc(p.summary)}</p>` : ''}${html.replace(/<(\/?)h([1-5])([ >])/g, (_, close, n, rest) => `<${close}h${Math.min(6, Number(n) + 1)}${rest}`)}</section>`;
        })
        .join('');
      return `<div class="pch" data-chapter="${esc(c.title)}"><h1 class="pch-title"><span>${esc(s.chapter ?? 'Chapter')} ${c.number}</span>${esc(c.title)}</h1>${inner}</div>`;
    })
    .join('');
  return `<!doctype html>
<html lang="${manual.lang}" class="pwm pwm-print" data-scheme="light" data-os="both">
<head>
<meta charset="utf-8">
<title>${esc(s.title ?? 'Paperwing Manual')}</title>
<link rel="stylesheet" href="assets/manual.css">
<link rel="stylesheet" href="assets/print.css">
</head>
<body class="pwm-body">
<section class="cover">
<div class="cover-art"></div>
<img class="cover-logo" src="assets/paperwing.svg" alt="">
<h1 class="cover-title">Paperwing</h1>
<p class="cover-sub">${esc(s.coverSubtitle ?? 'User manual')}</p>
<p class="cover-tag">${esc(s.coverTag ?? 'The free, open-source PDF app for Windows, macOS and Linux.')}</p>
<p class="cover-ver">${esc((s.coverVersion ?? 'For Paperwing {version}').replace('{version}', manual.version))}</p>
<p class="cover-site">paperwingapp.com/manual</p>
</section>
<nav class="pcontents"><h1 class="pch-title">${esc(s.contentsTitle ?? 'Contents')}</h1><ol>${contents}</ol></nav>
${body}
</body>
</html>
`;
}

export async function buildManual({ out = resolve(ROOT, 'dist', 'manual'), ref = null, manual = null, quiet = false, target = 'app', inAppHelp = true } = {}) {
  ref ??= await loadReference();
  manual ??= await loadManual({ ref, inAppHelp });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(resolve(out, 'assets', 'fonts'), { recursive: true });
  mkdirSync(resolve(out, 'images'), { recursive: true });
  for (const [from, to] of ASSETS) {
    const src = resolve(ROOT, from);
    if (existsSync(src)) copyFileSync(src, resolve(out, 'assets', to));
    else if (!quiet) console.warn(`manual: missing ${from}`);
  }
  const imgDir = resolve(MANUAL, 'images');
  if (existsSync(imgDir))
    for (const f of readdirSync(imgDir)) if (/\.(webp|avif|png|svg)$/.test(f)) copyFileSync(resolve(imgDir, f), resolve(out, 'images', f));
  // The PDF, when it's been built (release builds; build-manual-pdf.mjs
  // writes it here after this)
  const hasPdf = !!process.env.PAPERWING_MANUAL_PDF || existsSync(resolve(out, 'paperwing-manual.pdf'));
  for (const slug of manual.order) {
    const page = manual.pages.get(slug);
    const file = resolve(out, `${slug}.html`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, appPage(manual, page, { hasPdf, target }));
  }
  writeFileSync(resolve(out, 'search.json'), JSON.stringify(searchIndex(manual)));
  writeFileSync(resolve(out, 'help-map.json'), JSON.stringify(manual.helpMap));
  writeFileSync(
    resolve(out, 'manual.json'),
    JSON.stringify({
      version: manual.version,
      lang: manual.lang,
      strings: manual.strings,
      toc: manual.toc,
      order: manual.order,
      pages: manual.order.map((slug) => {
        const p = manual.pages.get(slug);
        return {
          slug,
          title: p.title,
          summary: p.summary,
          number: p.number ?? null,
          chapter: p.chapter ?? null,
          chapterTitle: p.chapterTitle ?? null,
          keywords: p.keywords,
          tools: p.tools,
          headings: p.headings,
          prev: p.prev,
          next: p.next,
          html: p.html,
        };
      }),
      search: searchIndex(manual),
      helpMap: manual.helpMap,
    })
  );
  writeFileSync(resolve(out, 'print.html'), printHtml(manual));
  if (!quiet)
    console.log(
      `Manual: ${manual.order.length} pages for Paperwing ${manual.version}${manual.problems.length ? `, ${manual.problems.length} problems (node manual/scripts/check.mjs)` : ''}`
    );
  return { ref, manual };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const out = arg('--out');
  await buildManual({ ...(out ? { out: resolve(out) } : {}), target: arg('--target') === 'web' ? 'web' : 'app', inAppHelp: !process.argv.includes('--no-in-app-help') });
}
