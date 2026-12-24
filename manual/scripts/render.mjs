/**
 * The manual, read and rendered once for every place it's shown: the app
 * (build.mjs), the PDF (desktop/scripts/build-manual-pdf.mjs) and the
 * website (sync-website.mjs). Pages are Markdown in manual/content/<lang>/,
 * in the order of _toc.yml, with a few additions of Paperwing's own
 * (docs/BUILDING.md, "The user manual"):
 *
 *   {{options}}            the tool's options, from its panel's own code
 *   {{options tool-id}}    another tool's (a page about several tools)
 *   {{tool-card tool-id}}  where to find a tool, its button and result
 *   {{shot name | caption}} a screenshot, light and dark, with callouts
 *   {{diagram name | caption}} an SVG diagram from manual/diagrams/
 *   {{key id}}             a shortcut from keymap.ts, for the reader's OS
 *   {{kbd Ctrl+S}}         keys, shown the Mac's way on a Mac
 *   {{icon name}}          one of the app's interface icons (icons.ts)
 *   {{shortcuts}} {{settings}} {{policies}} {{menus}} {{tools-list}}
 *   {{glossary}} {{index}} {{chapter-pages}}   generated reference
 *   ::: tip|note|warning|privacy|windows|mac|linux [Title] … :::
 *   [](tool:id) [](page:slug#anchor) [term](glossary:id)   checked links
 *   **Label**, **Menu ▸ Item**   interface words, checked against the app
 *   ## Heading {#id}       a heading's anchor
 *
 * Links and images come out as placeholders (@@page:slug#a, @@img:file),
 * which each target turns into its own addresses (finish()).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import YAML from 'yaml';

export const MANUAL = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = resolve(MANUAL, '..');

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Single-key shortcuts that open a tool (keymap.ts id → tool id) */
const TOOL_SHORTCUTS = {
  toolRedact: 'redact',
  toolEditText: 'edit-pdf-text',
  toolCrop: 'crop-pdf',
};

/** What the manual's own HTML says, without its tags */
const withoutTags = (html, between = '') => html.split(/<[^>]+>/).join(between);

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"' };

export function slugify(text) {
  return withoutTags(String(text).toLowerCase())
    .replace(/&[a-z]+;/g, '')
    .replace(/[‘’'"“”`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

let phosphor;
/** A tool's icon (Phosphor duotone, as the app shows it) as inline SVG */
export function toolIconSvg(name, color, size = 24) {
  phosphor ??= (() => {
    const file = resolve(ROOT, 'node_modules', '@phosphor-icons', 'web', 'src', 'duotone', 'selection.json');
    const map = new Map();
    for (const i of JSON.parse(readFileSync(file, 'utf8')).icons)
      map.set(i.properties.name.replace(/-duotone$/, ''), i);
    return map;
  })();
  const i = phosphor.get(name);
  if (!i) return '';
  const paths = i.icon.paths
    .map((d, k) => {
      const op = i.icon.attrs?.[k]?.opacity;
      return `<path d="${d}"${op !== undefined ? ` opacity="${op}"` : ''}/>`;
    })
    .join('');
  return `<svg class="tool-svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" fill="${esc(color)}" aria-hidden="true">${paths}</svg>`;
}

let lucide;
let iconNames;
/** One of the app's interface icons (icons.ts: lucide), as inline SVG */
export async function loadUiIcons() {
  lucide ??= await import('lucide');
  iconNames ??= (() => {
    const src = readFileSync(resolve(ROOT, 'src', 'acro', 'icons.ts'), 'utf8');
    const body = src.slice(src.indexOf('const ICONS'));
    const map = new Map();
    for (const m of body.matchAll(/^\s+([A-Za-z0-9]+):\s*([A-Za-z0-9]+),/gm)) map.set(m[1], m[2]);
    return map;
  })();
}
export function uiIconSvg(name, size = 16) {
  const node = lucide?.[iconNames?.get(name) ?? ''];
  if (!node) return null;
  const inner = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`)
    .join('');
  return `<svg class="ui-ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

/** A key combo as Windows/Linux has it, and the Mac's way */
function macCombo(combo) {
  // keymap.ts's own formatting when it's one of its shortcuts; for keys
  // written in a page: Ctrl → ⌘, Shift → ⇧, Alt → ⌥
  const parts = combo.split('+').map((p) => p.trim());
  const sym = { Ctrl: '⌘', Cmd: '⌘', Shift: '⇧', Alt: '⌥', Option: '⌥', Control: '⌃' };
  const mods = [];
  const keys = [];
  for (const p of parts) (sym[p] ? mods : keys).push(sym[p] ?? p);
  // (the Mac's order: ⌃ ⌥ ⇧ ⌘)
  const order = ['⌃', '⌥', '⇧', '⌘'];
  mods.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return mods.join('') + keys.join('+');
}
const kbdHtml = (combo) =>
  `<span class="kc">${combo
    .split(/(?<=[^+])\+(?=.)/)
    .map((k) => `<kbd>${esc(k)}</kbd>`)
    .join('<span class="kplus">+</span>')}</span>`;
const macKbdHtml = (combo) => {
  // ⇧⌘S as separate keys: ⇧ ⌘ S
  const m = /^([⌃⌥⇧⌘]*)(.*)$/.exec(combo);
  const keys = [...(m[1] ?? '')].concat(m[2] ? [m[2]] : []);
  return `<span class="kc">${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span>`;
};
/** Keys for both: the page shows the reader's (manual.js), the PDF both */
export function keysHtml(win, mac) {
  const w = win.map(kbdHtml).join('<span class="kor"> or </span>');
  const m = mac.map(macKbdHtml).join('<span class="kor"> or </span>');
  if (w === m) return `<span class="keys">${w}</span>`;
  return `<span class="keys"><span class="k-win">${w}</span><span class="k-mac">${m}</span></span>`;
}

/* ------------------------------------------------------------------ */
/* Reading the content                                                 */
/* ------------------------------------------------------------------ */

function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  return { data: YAML.parse(m[1]) ?? {}, body: text.slice(m[0].length) };
}

function listMarkdown(dir, base = '') {
  const out = [];
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    if (n.name.startsWith('_')) continue;
    const p = join(dir, n.name);
    if (n.isDirectory()) out.push(...listMarkdown(p, posix.join(base, n.name)));
    else if (n.name.endsWith('.md')) out.push(posix.join(base, n.name));
  }
  return out;
}

const readYaml = (file, fallback) =>
  existsSync(file) ? (YAML.parse(readFileSync(file, 'utf8')) ?? fallback) : fallback;

/** A data file and the files in its folder of the same name, merged
 *  (glossary.yml + glossary/*.yml): lists joined, maps combined */
export function readData(dir, name, fallback) {
  let value = readYaml(resolve(dir, `${name}.yml`), fallback);
  const sub = resolve(dir, name);
  if (existsSync(sub))
    for (const f of readdirSync(sub).filter((n) => n.endsWith('.yml')).sort()) {
      const more = readYaml(resolve(sub, f), fallback);
      if (Array.isArray(value)) value = [...value, ...(more ?? [])];
      else
        for (const [k, v] of Object.entries(more ?? {}))
          value[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(value[k] ?? {}), ...v } : v;
    }
  return value;
}

/* ------------------------------------------------------------------ */
/* The manual                                                          */
/* ------------------------------------------------------------------ */

/**
 * Reads and renders the whole manual.
 * @param {object} o
 * @param {object} o.ref     loadReference()'s data
 * @param {string} [o.lang]  'en'
 */
/**
 * Text about opening the manual from inside the app (F1, Help for this tool,
 * Help ▸ Paperwing manual) is marked <!-- in-app help --> … <!-- /in-app help -->
 * in pages, and inAppHelp: true in menus.yml. inAppHelp: false leaves it out,
 * for a copy of the manual describing a released version that doesn't have it.
 */
const IN_APP_HELP = /^<!-- in-app help -->\r?\n([\s\S]*?)^<!-- \/in-app help -->\r?\n/gm;

export async function loadManual({ ref, lang = 'en', inAppHelp = true }) {
  await loadUiIcons();
  const dir = resolve(MANUAL, 'content', lang);
  const data = resolve(MANUAL, 'data', lang);
  const strings = readYaml(resolve(dir, '_strings.yml'), {});
  const tocSrc = readYaml(resolve(dir, '_toc.yml'), []);
  const glossary = readData(data, 'glossary', []);
  const menus = readYaml(resolve(data, 'menus.yml'), { menus: [], ignore: {} });
  const settings = readYaml(resolve(data, 'settings.yml'), []);
  const policies = readYaml(resolve(data, 'policies.yml'), []);
  const problems = [];
  const problem = (where, msg) => problems.push(`${where}: ${msg}`);
  const tools = new Map(ref.tools.map((t) => [t.id, t]));

  // Pages: every .md file, in _toc.yml's order
  const files = listMarkdown(dir);
  const pages = new Map();
  for (const f of files) {
    const slug = f.replace(/\.md$/, '');
    const { data: fm, body } = frontMatter(readFileSync(join(dir, f), 'utf8'));
    pages.set(slug, {
      slug,
      file: posix.join('manual', 'content', lang, f),
      title: fm.title ?? slug,
      summary: fm.summary ?? '',
      tools: fm.tools ?? (fm.tool ? [fm.tool] : []),
      keywords: fm.keywords ?? [],
      help: fm.help ?? [],
      options: fm.options ?? {},
      fm,
      source: body.replace(IN_APP_HELP, inAppHelp ? '$1' : ''),
    });
  }
  const toc = [];
  const placed = new Set();
  for (const [i, ch] of tocSrc.entries()) {
    const chapter = { id: ch.id, title: ch.title, number: i + 1, pages: [] };
    for (const slug of ch.pages ?? []) {
      if (!pages.has(slug)) problem('_toc.yml', `no page ${slug}`);
      else if (placed.has(slug)) problem('_toc.yml', `${slug} is listed twice`);
      else {
        placed.add(slug);
        chapter.pages.push(slug);
      }
    }
    toc.push(chapter);
  }
  const home = pages.has('index') ? 'index' : null;
  for (const slug of pages.keys())
    if (!placed.has(slug) && slug !== home) problem(`${slug}.md`, 'not in _toc.yml');
  const order = [...(home ? [home] : []), ...toc.flatMap((c) => c.pages)];
  for (const c of toc)
    c.pages.forEach((slug, k) => {
      const p = pages.get(slug);
      p.chapter = c.id;
      p.chapterTitle = c.title;
      p.number = k === 0 && slug.endsWith('/index') ? `${c.number}` : `${c.number}.${k}`;
    });
  order.forEach((slug, k) => {
    const p = pages.get(slug);
    p.prev = order[k - 1] ?? null;
    p.next = order[k + 1] ?? null;
  });

  // Where each tool is described: page#anchor (its own page, or its
  // section of a page about several tools)
  const toolPage = new Map();
  for (const p of pages.values())
    p.tools.forEach((id, k) => {
      if (!tools.has(id)) problem(p.file, `no tool ${id}`);
      if (toolPage.has(id)) problem(p.file, `tool ${id} is also on ${toolPage.get(id)}`);
      toolPage.set(id, k === 0 && p.tools.length === 1 ? p.slug : `${p.slug}#${id}`);
    });
  const glossaryById = new Map(glossary.map((g) => [g.id, g]));

  const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
  // Headings: an id from {#id} or the text, unique on the page
  md.core.ruler.push('heading_ids', (state) => {
    const used = state.env.ids;
    const t = state.tokens;
    for (let i = 0; i < t.length; i++) {
      if (t[i].type !== 'heading_open') continue;
      const inline = t[i + 1];
      let id;
      const m = /\s*\{#([\w-]+)\}\s*$/.exec(inline.content);
      if (m) {
        id = m[1];
        inline.content = inline.content.slice(0, m.index);
        const last = inline.children[inline.children.length - 1];
        if (last?.type === 'text') last.content = last.content.replace(/\s*\{#[\w-]+\}\s*$/, '');
      } else id = slugify(inline.content) || 'section';
      // (a tool card on the page already has its tool's id)
      let unique = id;
      for (let n = 2; used.has(unique) || state.env.cardIds.has(unique); n++) unique = `${id}-${n}`;
      used.add(unique);
      t[i].attrSet('id', unique);
      state.env.headings.push({
        id: unique,
        level: Number(t[i].tag.slice(1)),
        text: inline.content.replace(/\*\*|`/g, ''),
      });
    }
  });
  // Links: tool:, page:, glossary: and .md files become placeholders
  const linkTarget = (href, env) => {
    if (/^(https?:|mailto:)/.test(href)) return { href, external: true };
    if (href.startsWith('#')) return { href: `@@page:${env.slug}${href}` };
    let m;
    if ((m = /^tool:([\w-]+)$/.exec(href))) {
      const at = toolPage.get(m[1]);
      if (!tools.has(m[1])) problem(env.file, `link to unknown tool ${m[1]}`);
      else if (!at) problem(env.file, `tool ${m[1]} has no page`);
      return { href: `@@page:${at ?? ''}`, text: tools.get(m[1])?.name };
    }
    if ((m = /^page:([\w/-]+)(#[\w-]+)?$/.exec(href))) {
      if (!pages.has(m[1])) problem(env.file, `link to unknown page ${m[1]}`);
      else if (m[2]) env.anchors.push([m[1], m[2].slice(1)]);
      return { href: `@@page:${m[1]}${m[2] ?? ''}`, text: pages.get(m[1])?.title };
    }
    if ((m = /^glossary:([\w-]+)$/.exec(href))) {
      const g = glossaryById.get(m[1]);
      if (!g) problem(env.file, `unknown glossary entry ${m[1]}`);
      return { href: `@@page:reference/glossary#${m[1]}`, title: g?.def, text: g?.term, cls: 'gloss' };
    }
    if ((m = /^([\w./-]+)\.md(#[\w-]+)?$/.exec(href))) {
      const slug = posix.normalize(posix.join(posix.dirname(env.slug), m[1]));
      if (!pages.has(slug)) problem(env.file, `link to unknown page ${href}`);
      else if (m[2]) env.anchors.push([slug, m[2].slice(1)]);
      return { href: `@@page:${slug}${m[2] ?? ''}`, text: pages.get(slug)?.title };
    }
    problem(env.file, `link ${href} isn't one the manual knows (use tool:, page:, glossary:, a .md file or https:)`);
    return { href };
  };
  md.core.ruler.push('links', (state) => {
    const walk = (tokens) => {
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.children) walk(tok.children);
        if (tok.type !== 'link_open') continue;
        const target = linkTarget(tok.attrGet('href') ?? '', state.env);
        tok.attrSet('href', target.href);
        if (target.external) {
          tok.attrSet('rel', 'noopener');
          tok.attrSet('class', 'ext');
          state.env.external.push(target.href);
        }
        if (target.title) tok.attrSet('title', target.title);
        if (target.cls) tok.attrSet('class', target.cls);
        // [](tool:x): the tool's name as the link's words
        if (tokens[i + 1]?.type === 'link_close' && target.text) {
          const text = new state.Token('text', '', 0);
          text.content = target.text;
          tokens.splice(i + 1, 0, text);
        }
      }
    };
    walk(state.tokens);
  });
  // Tables scroll sideways on a narrow screen; interface words are marked
  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';
  md.renderer.rules.strong_open = () => '<b class="ui">';
  md.renderer.rules.strong_close = () => '</b>';
  md.renderer.rules.image = (tokens, i) => {
    const t = tokens[i];
    return `<img src="@@img:${esc(t.attrGet('src'))}" alt="${esc(t.content)}" loading="lazy">`;
  };

  const inline = (text, env) => md.renderInline(String(text ?? ''), env);

  /* Generated parts ------------------------------------------------- */

  const shownWhenHtml = (f, env) => {
    if (!f.when) return '';
    if (f.when.field)
      return `Shown when <b class="ui">${esc(f.when.label)}</b> is ${f.when.values
        .map((v) => `<b class="ui">${esc(v)}</b>`)
        .join(' or ')}.`;
    return '';
  };
  const rangeText = (f) => {
    if (f.kind !== 'number' && f.kind !== 'range') return '';
    if (f.maxPageCount) return `From ${f.min ?? 1} to the number of pages.`;
    if (f.min !== undefined && f.max !== undefined) return `From ${f.min} to ${f.max}${f.unit ? ` ${f.unit}` : ''}.`;
    if (f.min !== undefined) return `At least ${f.min}${f.unit ? ` ${f.unit}` : ''}.`;
    return '';
  };
  const choicesText = (f) => {
    if (!f.options || (f.kind !== 'select' && f.kind !== 'segmented')) return '';
    if (f.options.length > 14) return `${f.options.length} choices.`;
    return `Choices: ${f.options.map((o) => `<b class="ui">${esc(o.label)}</b>`).join(', ')}.`;
  };
  const kindText = {
    checkbox: 'Switch',
    select: 'List',
    segmented: 'Choice',
    number: 'Number',
    range: 'Slider',
    text: 'Text',
    textarea: 'Text',
    password: 'Password',
    color: 'Colour',
    pages: 'Pages',
    files: 'Files',
    datetime: 'Date and time',
    multi: 'Choices',
    repeat: 'List of rows',
  };
  function optionRows(tool, fields, page, env, prefix = '') {
    let html = '';
    for (const f of fields) {
      const own =
        page.options?.[tool.id]?.[f.key] ??
        (page.tools.length <= 1 || page.tools[0] === tool.id ? page.options?.[prefix + f.key] : undefined) ??
        page.options?.[`${tool.id}.${prefix}${f.key}`];
      const text = typeof own === 'object' && own ? own.text : own;
      const when = typeof own === 'object' && own?.when ? inline(own.when, env) : shownWhenHtml(f, env);
      const desc = text ? inline(text, env) : f.hint ? esc(f.hint) : '';
      if (!desc) env.missingOptions.push(`${tool.id}.${prefix}${f.key}`);
      const meta = [when, rangeText(f), choicesText(f), f.required ? 'Needed before you can run the tool.' : '']
        .filter(Boolean)
        .join(' ');
      const def =
        f.kind === 'files' ? '—' : f.fromPage ? 'From the document' : esc(f.shownDefault || '—');
      html += `<tr><td><b class="ui">${esc(f.label)}</b><span class="opt-kind">${kindText[f.kind] ?? ''}</span></td><td>${def}</td><td>${desc || '<span class="missing">Not described yet.</span>'}${meta ? ` <span class="opt-meta">${meta}</span>` : ''}</td></tr>`;
      if (f.kind === 'repeat' && f.fields?.length)
        html += `<tr class="opt-sub"><td colspan="3"><span class="opt-sub-title">Each ${esc((f.item ?? 'row').toLowerCase())} has:</span><table class="opt-inner"><tbody>${optionRows(tool, f.fields, page, env, `${f.key}.`)}</tbody></table></td></tr>`;
    }
    return html;
  }
  function optionsTable(id, page, env) {
    const tool = tools.get(id);
    if (!tool) {
      problem(env.file, `{{options ${id}}}: no such tool`);
      return '';
    }
    if (!tool.spec) {
      problem(env.file, `{{options ${id}}}: ${tool.name} has no options panel to read (write its options by hand)`);
      return '';
    }
    env.optionTables.push(id);
    const s = strings;
    let body = '';
    for (const g of tool.spec.groups) {
      if (!g.fields.length) continue;
      const title = [g.more ? (s.moreOptions ?? 'More options') : '', g.title ?? ''].filter(Boolean).join(' ▸ ');
      if (title) body += `<tr class="opt-group"><th colspan="3">${esc(title)}</th></tr>`;
      body += optionRows(tool, g.fields, page, env);
    }
    if (!body) return `<p class="opt-none">${esc(s.noOptions ?? 'This tool has no options: it works on the whole document.')}</p>`;
    return `<div class="table-wrap options"><table><thead><tr><th>${esc(s.option ?? 'Option')}</th><th>${esc(s.default ?? 'Default')}</th><th>${esc(s.whatItDoes ?? 'What it does')}</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }
  const RESULT = {
    apply: 'Changes the open document. **Undo** takes it back.',
    tab: 'Opens the result in a new tab, not saved yet.',
    files: 'Saves the files it makes in a folder you choose.',
    info: 'Shows what it finds in the panel.',
  };
  function toolCard(id, env) {
    const t = tools.get(id);
    if (!t) {
      problem(env.file, `{{tool-card ${id}}}: no such tool`);
      return '';
    }
    const where = [...new Map(t.places.map((p) => [p.where, p])).values()];
    const chips = where
      .map((p) => `<span class="chip">${esc(p.where)}${p.name !== t.name ? ` ▸ ${esc(p.name)}` : ''}</span>`)
      .join('');
    const sc = ref.shortcuts.find((s) => TOOL_SHORTCUTS[s.id] === id);
    const facts = [];
    if (t.spec?.action) facts.push(`<span><span class="fact-k">${esc(strings.button ?? 'Button')}</span> <b class="ui">${esc(t.spec.action)}</b></span>`);
    if (t.spec) {
      const results = t.spec.results.map((r) => inline(RESULT[r], env)).join(' Or: ');
      facts.push(`<span><span class="fact-k">${esc(strings.result ?? 'Result')}</span> ${results}</span>`);
    }
    if (sc) facts.push(`<span><span class="fact-k">${esc(strings.shortcut ?? 'Shortcut')}</span> ${keysHtml(sc.win, sc.mac)}</span>`);
    return `<div class="tool-card" id="${id}"><span class="tool-ic" style="--tool:${esc(t.color)}">${toolIconSvg(t.icon, t.color, 26)}</span><div class="tool-card-body"><p class="tool-name">${esc(t.name)}</p><p class="tool-desc">${esc(t.desc)}</p>${chips ? `<p class="tool-where"><span class="fact-k">${esc(strings.findIt ?? 'Find it in')}</span> ${chips}</p>` : ''}${facts.length ? `<p class="tool-facts">${facts.join('')}</p>` : ''}</div></div>`;
  }
  function shotHtml(name, caption, env) {
    const meta = resolve(MANUAL, 'images', `${name}.json`);
    const has = existsSync(resolve(MANUAL, 'images', `${name}-light.webp`));
    if (!has) {
      env.missingShots.push(name);
      return `<figure class="shot shot-missing"><div class="shot-frame"><p>${esc(caption || name)}</p></div>${caption ? `<figcaption>${inline(caption, env)}</figcaption>` : ''}</figure>`;
    }
    env.shots.push(name);
    const info = existsSync(meta) ? JSON.parse(readFileSync(meta, 'utf8')) : {};
    const w = info.width ?? 1600;
    const hgt = info.height ?? 1000;
    const dark = existsSync(resolve(MANUAL, 'images', `${name}-dark.webp`));
    const alt = esc(info.alt ?? caption ?? '');
    const marks = (info.callouts ?? [])
      .map((c) => {
        const r = Math.max(14, Math.round(w / 70));
        const box = c.w
          ? `<rect class="co-box" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${Math.min(12, c.h / 2)}"/>`
          : '';
        // the number sits at the box's corner (or where it says)
        // (kept whole inside the picture)
        const clamp = (v, max) => Math.min(Math.max(v, r + 2), max - r - 2);
        const cx = clamp(c.nx ?? (c.w ? c.x + c.w : c.x), w);
        const cy = clamp(c.ny ?? c.y, hgt);
        return `${box}<g class="co-num"><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy}" dy="0.36em" font-size="${Math.round(r * 1.15)}">${esc(c.n)}</text></g>`;
      })
      .join('');
    const overlay = marks
      ? `<svg class="co" viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>`
      : '';
    // At most its size on screen (taken at 1.5×), and never taller than a
    // screen (web) or most of a page (print, at 3/4 size)
    const cw = w / 1.5;
    const ch = hgt / 1.5;
    const mw = Math.round(Math.min(cw, (720 * cw) / ch));
    const pmw = Math.round(Math.min(cw * 0.75, (640 * cw) / ch));
    return `<figure class="shot${info.kind ? ` shot-${info.kind}` : ''}${hgt > w * 1.25 ? ' shot-tall' : ''}" style="--mw:${mw}px;--pmw:${pmw}px"><div class="shot-frame" style="aspect-ratio:${w}/${hgt}"><img class="shot-light" src="@@img:${name}-light.webp" alt="${alt}" width="${w}" height="${hgt}" loading="lazy" decoding="async">${dark ? `<img class="shot-dark" src="@@img:${name}-dark.webp" alt="${alt}" width="${w}" height="${hgt}" loading="lazy" decoding="async">` : ''}${overlay}</div>${caption ? `<figcaption>${inline(caption, env)}</figcaption>` : ''}</figure>`;
  }
  function diagramHtml(name, caption, env) {
    const file = resolve(MANUAL, 'diagrams', `${name}.svg`);
    if (!existsSync(file)) {
      problem(env.file, `{{diagram ${name}}}: no manual/diagrams/${name}.svg`);
      return '';
    }
    const svg = readFileSync(file, 'utf8').replace(/<\?xml[^>]*>\s*/, '').replace(/\n\s*\n/g, '\n');
    return `<figure class="diagram">${svg.replace(/\n/g, ' ')}${caption ? `<figcaption>${inline(caption, env)}</figcaption>` : ''}</figure>`;
  }
  function shortcutsHtml() {
    const groups = [...new Set(ref.shortcuts.map((s) => s.group))];
    return groups
      .map(
        (g) =>
          `<h3 id="keys-${slugify(g)}">${esc(g)}</h3><div class="table-wrap"><table class="keys-table"><thead><tr><th>${esc(strings.action ?? 'Action')}</th><th>${esc(strings.keys ?? 'Keys')}</th></tr></thead><tbody>${ref.shortcuts
            .filter((s) => s.group === g && (inAppHelp || s.id !== 'help'))
            .map((s) => `<tr><td>${esc(s.label)}</td><td>${keysHtml(s.win, s.mac)}</td></tr>`)
            .join('')}</tbody></table></div>`
      )
      .join('');
  }
  function settingsHtml(env) {
    const known = new Map(settings.map((s) => [s.label, s]));
    let html = '';
    let group = null;
    const rows = [];
    for (const s of ref.settings) {
      const mine = known.get(s.label);
      if (!mine) problem('data/settings.yml', `no description for the setting ${s.label}`);
      if (s.group !== group) {
        group = s.group;
        rows.push(`<tr class="opt-group"><th colspan="3">${esc(group)}</th></tr>`);
      }
      rows.push(
        `<tr><td><b class="ui">${esc(s.label)}</b></td><td>${esc(mine?.default ?? '')}</td><td>${inline(mine?.text ?? s.hint ?? '', env)}${s.options?.length > 1 ? ` <span class="opt-meta">Choices: ${s.options.map((o) => `<b class="ui">${esc(o)}</b>`).join(', ')}.</span>` : ''}</td></tr>`
      );
    }
    for (const s of settings)
      if (s.extra)
        rows.push(`<tr><td><b class="ui">${esc(s.label)}</b></td><td>${esc(s.default ?? '')}</td><td>${inline(s.text, env)}</td></tr>`);
    html += `<div class="table-wrap options"><table><thead><tr><th>${esc(strings.setting ?? 'Setting')}</th><th>${esc(strings.default ?? 'Default')}</th><th>${esc(strings.whatItDoes ?? 'What it does')}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    for (const s of settings)
      if (!s.extra && !ref.settings.some((x) => x.label === s.label))
        problem('data/settings.yml', `the setting ${s.label} isn't in Preferences any more`);
    return html;
  }
  function policiesHtml(env) {
    const known = new Map(policies.map((p) => [p.name, p]));
    for (const p of policies)
      if (!ref.policies.some((x) => x.name === p.name))
        problem('data/policies.yml', `the policy ${p.name} doesn't exist any more`);
    return `<div class="table-wrap options"><table><thead><tr><th>${esc(strings.policy ?? 'Policy')}</th><th>${esc(strings.value ?? 'Value')}</th><th>${esc(strings.whenOn ?? 'When it’s on')}</th></tr></thead><tbody>${ref.policies
      .map((p) => {
        const mine = known.get(p.name);
        if (!mine) problem('data/policies.yml', `no description for the policy ${p.name}`);
        return `<tr id="policy-${p.name}"><td><code>${esc(p.name)}</code></td><td>${inline(mine?.value ?? p.type, env)}</td><td>${inline(mine?.text ?? '', env)}</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
  }
  function menusHtml(env) {
    return (menus.menus ?? [])
      .map(
        (m) =>
          `<h3 id="menu-${slugify(m.id ?? m.title)}">${inline(m.title, env)}</h3>${m.intro ? `<p>${inline(m.intro, env)}</p>` : ''}<div class="table-wrap"><table class="menu-table"><thead><tr><th>${esc(strings.item ?? 'Item')}</th><th>${esc(strings.whatItDoes ?? 'What it does')}</th></tr></thead><tbody>${(m.items ?? [])
            .filter((it) => inAppHelp || !it.inAppHelp)
            .map((it) => {
              const sc = it.key ? ref.shortcuts.find((s) => s.id === it.key) : null;
              if (it.key && !sc) problem('data/menus.yml', `unknown shortcut ${it.key}`);
              return `<tr><td><b class="ui">${esc(it.label)}</b>${sc ? ` <span class="menu-key">${keysHtml(sc.win, sc.mac)}</span>` : ''}</td><td>${inline(it.text ?? '', env)}</td></tr>`;
            })
            .join('')}</tbody></table></div>`
      )
      .join('');
  }
  function toolsListHtml(env) {
    const groups = new Map();
    for (const t of ref.tools) {
      const g = t.groups[0] ?? 'Paperwing';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(t);
    }
    return [...groups]
      .map(
        ([g, list]) =>
          `<h3 id="tools-${slugify(g)}">${esc(g)}</h3><ul class="tool-list">${list
            .map((t) => {
              const at = toolPage.get(t.id);
              return `<li><a href="@@page:${at ?? ''}"><span class="tool-ic sm" style="--tool:${esc(t.color)}">${toolIconSvg(t.icon, t.color, 18)}</span><span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span></a></li>`;
            })
            .join('')}</ul>`
      )
      .join('');
  }
  function glossaryHtml(env) {
    return `<dl class="glossary">${[...glossary]
      .sort((a, b) => a.term.localeCompare(b.term))
      .map((g) => `<dt id="${esc(g.id)}">${esc(g.term)}</dt><dd>${inline(g.def, env)}${g.more ? ` ${inline(g.more, env)}` : ''}</dd>`)
      .join('')}</dl>`;
  }
  function chapterPagesHtml(page) {
    const ch = toc.find((c) => c.id === page.chapter);
    if (!ch) return '';
    return `<div class="cards">${ch.pages
      .filter((s) => s !== page.slug)
      .map((s) => {
        const p = pages.get(s);
        const t = p.tools.length ? tools.get(p.tools[0]) : null;
        return `<a class="card" href="@@page:${s}">${t ? `<span class="tool-ic sm" style="--tool:${esc(t.color)}">${toolIconSvg(t.icon, t.color, 18)}</span>` : ''}<span><b>${esc(p.title)}</b><small>${esc(p.summary)}</small></span></a>`;
      })
      .join('')}</div>`;
  }

  /* Rendering a page ------------------------------------------------ */

  const BLOCK = /^\{\{\s*([\w-]+)(?:\s+([^|}]*?))?\s*(?:\|\s*([^}]*?))?\s*\}\}\s*$/;
  function preprocess(page, env) {
    const out = [];
    const lines = page.source.split(/\r?\n/);
    let fence = false;
    const block = (html) => out.push('', html.replace(/\n\s*\n/g, '\n'), '');
    let cards = null;
    const endCards = () => {
      if (cards) block(`<div class="cards">${cards.join('')}</div>`);
      cards = null;
    };
    for (const line of lines) {
      let c;
      if (!fence && (c = /^\{\{\s*card\s+(\S+)\s*\|\s*([^|}]*?)\s*(?:\|\s*([^}]*?))?\s*\}\}\s*$/.exec(line))) {
        // {{card tool:id | Title | What it's for}}: a grid of cards
        const target = linkTarget(c[1], env);
        const id = /^tool:([\w-]+)$/.exec(c[1])?.[1];
        const t = id ? tools.get(id) : null;
        (cards ??= []).push(
          `<a class="card" href="${esc(target.href)}">${t ? `<span class="tool-ic sm" style="--tool:${esc(t.color)}">${toolIconSvg(t.icon, t.color, 18)}</span>` : ''}<span><b>${inline(c[2] || target.text || '', env)}</b>${c[3] ? `<small>${inline(c[3], env)}</small>` : ''}</span></a>`
        );
        continue;
      }
      if (cards && line.trim()) endCards();
      if (/^\s*```/.test(line)) fence = !fence;
      if (fence) {
        out.push(line);
        continue;
      }
      let m;
      if ((m = /^:::\s*(tip|note|warning|privacy|windows|mac|linux|important)(?:\s+(.*))?$/.exec(line))) {
        const title = m[2] ?? strings[`callout_${m[1]}`] ?? '';
        out.push('', `<div class="callout callout-${m[1]}">${title ? `<p class="callout-title">${inline(title, env)}</p>` : ''}`, '');
        continue;
      }
      if (/^:::\s*$/.test(line)) {
        out.push('', '</div>', '');
        continue;
      }
      if ((m = BLOCK.exec(line))) {
        const [, name, arg = '', caption = ''] = m;
        const a = arg.trim();
        switch (name) {
          case 'options':
            block(optionsTable(a || page.tools[0], page, env));
            continue;
          case 'tool-card':
            block(toolCard(a, env));
            env.cardIds.add(a);
            continue;
          case 'shot':
            block(shotHtml(a, caption, env));
            continue;
          case 'diagram':
            block(diagramHtml(a, caption, env));
            continue;
          case 'shortcuts':
            block(shortcutsHtml());
            continue;
          case 'settings':
            block(settingsHtml(env));
            continue;
          case 'policies':
            block(policiesHtml(env));
            continue;
          case 'menus':
            block(menusHtml(env));
            continue;
          case 'tools-list':
            block(toolsListHtml(env));
            continue;
          case 'glossary':
            block(glossaryHtml(env));
            continue;
          case 'chapter-pages':
            block(chapterPagesHtml(page));
            continue;
          case 'index':
            block('@@index@@');
            continue;
          case 'chapters':
            block(
              `<div class="cards m-chapters">${toc
                .map((c) => {
                  const first = pages.get(c.pages[0]);
                  return `<a class="card" href="@@page:${c.pages[0]}"><span class="m-ch-n">${c.number}</span><span><b>${esc(c.title)}</b><small>${esc(first?.summary ?? '')}</small></span></a>`;
                })
                .join('')}</div>`
            );
            continue;
          default:
            problem(page.file, `unknown {{${name}}}`);
            continue;
        }
      }
      out.push(
        line.replace(/\{\{\s*(key|kbd|icon|tool-icon)\s+([^}]+?)\s*\}\}/g, (all, kind, arg) => {
          if (kind === 'key') {
            const s = ref.shortcuts.find((x) => x.id === arg);
            if (!s) {
              problem(page.file, `{{key ${arg}}}: no such shortcut in keymap.ts`);
              return arg;
            }
            env.keys.push(arg);
            return keysHtml(s.win, s.mac);
          }
          if (kind === 'kbd') return keysHtml([arg], [macCombo(arg)]);
          if (kind === 'icon') {
            const svg = uiIconSvg(arg);
            if (!svg) problem(page.file, `{{icon ${arg}}}: no such icon in icons.ts`);
            return svg ?? '';
          }
          const t = tools.get(arg);
          if (!t) problem(page.file, `{{tool-icon ${arg}}}: no such tool`);
          return t ? `<span class="tool-ic xs" style="--tool:${esc(t.color)}">${toolIconSvg(t.icon, t.color, 14)}</span>` : '';
        })
      );
    }
    endCards();
    if (fence) problem(page.file, 'a ``` block is never closed');
    return out.join('\n');
  }

  /** Upright screenshots one after another (panels, menus) sit side by side */
  function rowShots(html) {
    const fig = /<figure class="shot[^"]*" style="[^"]*"><div class="shot-frame" style="aspect-ratio:(\d+)\/(\d+)">(?:(?!<\/figure>)[\s\S])*<\/figure>/;
    const run = new RegExp(`${fig.source}(?:\\s*${fig.source})+`, 'g');
    return html.replace(run, (m) => {
      const figs = m.match(new RegExp(fig.source, 'g'));
      const upright = figs.every((f) => {
        const [, w, h] = fig.exec(f);
        return Number(w) < Number(h) * 1.1;
      });
      return upright && figs.length <= 3 ? `<div class="shot-row">${figs.join('')}</div>` : m;
    }).replace(/ shot-tall(?="[^>]*>(?:(?!<\/figure>)[\s\S])*<\/figure>\s*<(?:div class="table-wrap|table|h\d))/g, ' shot-tall no-float')
      // (text can wrap beside a tall picture; a table or a heading can't)
      // A sentence that leads into a list ("…the same way:") stays with it in print
      .replace(/<p>((?:(?!<\/p>)[\s\S])*):<\/p>(\s*<[uo]l[\s>])/g, '<p class="lead-in">$1:</p>$2');
  }

  for (const page of pages.values()) {
    const env = {
      slug: page.slug,
      file: page.file,
      ids: new Set(['top']),
      headings: [],
      anchors: [],
      external: [],
      optionTables: [],
      missingOptions: [],
      missingShots: [],
      shots: [],
      keys: [],
      cardIds: new Set(),
    };
    let src = preprocess(page, env);
    // A tool page starts with where to find the tool (unless it places its
    // tools' cards itself)
    const lead =
      page.tools.length === 1 && !env.cardIds.has(page.tools[0]) ? toolCard(page.tools[0], env) : '';
    if (lead) env.cardIds.add(page.tools[0]);
    page.html = (lead ? `${lead}\n` : '') + rowShots(md.render(src, env));
    page.env = env;
    page.headings = env.headings;
    // (each entity once: "&amp;lt;" is the text "&lt;")
    page.text = withoutTags(page.html.replace(/<svg[\s\S]*?<\/svg>/g, ' '), ' ')
      .replace(/&(nbsp|amp|lt|gt|quot);/g, (_, name) => ENTITIES[name])
      .replace(/\s+/g, ' ')
      .trim();
    page.ids = env.ids;
    for (const id of env.cardIds) if (id) page.ids.add(id);
  }
  // Anchors linked to exist
  for (const page of pages.values())
    for (const [slug, id] of page.env.anchors)
      if (!pages.get(slug)?.ids.has(id)) problem(page.file, `link to ${slug}#${id}: no such heading`);

  // The index: tools, glossary terms, keywords and page titles
  const index = new Map();
  const addIndex = (term, href) => {
    const key = term.trim();
    if (!key) return;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(href);
  };
  for (const t of ref.tools) if (toolPage.has(t.id)) addIndex(t.name, toolPage.get(t.id));
  for (const g of glossary) addIndex(g.term, `reference/glossary#${g.id}`);
  for (const p of pages.values()) {
    if (p.slug !== 'index' && !p.slug.endsWith('/index')) addIndex(p.title, p.slug);
    for (const k of p.keywords) addIndex(k.charAt(0).toUpperCase() + k.slice(1), p.slug);
  }
  const indexEntries = [...index]
    .map(([term, hrefs]) => ({ term, hrefs: [...hrefs] }))
    .sort((a, b) => a.term.localeCompare(b.term, lang, { sensitivity: 'base' }));
  const indexHtml = (() => {
    const letters = new Map();
    for (const e of indexEntries) {
      const L = e.term.charAt(0).toUpperCase().replace(/[^A-Z]/, '#');
      if (!letters.has(L)) letters.set(L, []);
      letters.get(L).push(e);
    }
    return `<nav class="index-letters">${[...letters.keys()].map((L) => `<a href="#idx-${L === '#' ? 'num' : L}">${L}</a>`).join('')}</nav><div class="index">${[...letters]
      .map(
        ([L, list]) =>
          `<section><h3 id="idx-${L === '#' ? 'num' : L}">${L}</h3><ul>${list
            .map(
              (e) =>
                `<li><span class="idx-term">${esc(e.term)}</span>${e.hrefs
                  .map((h) => {
                    const p = pages.get(h.split('#')[0]);
                    return ` <a class="idx-ref" href="@@page:${h}" data-title="${esc(p?.title ?? '')}">${esc(p?.number ?? p?.title ?? '')}</a>`;
                  })
                  .join('')}</li>`
            )
            .join('')}</ul></section>`
      )
      .join('')}</div>`;
  })();
  for (const p of pages.values()) if (p.html.includes('@@index@@')) p.html = p.html.replace(/<p>@@index@@<\/p>|@@index@@/, indexHtml);

  // F1: what each place in the app opens (tools by id, other contexts by
  // the names pages give in `help:`)
  const helpMap = { tools: Object.fromEntries(toolPage), contexts: {} };
  for (const p of pages.values())
    for (const h of p.help) {
      const [ctx, anchor] = String(h).split('#');
      if (helpMap.contexts[ctx]) problem(p.file, `help context ${ctx} is also on ${helpMap.contexts[ctx]}`);
      helpMap.contexts[ctx] = anchor ? `${p.slug}#${anchor}` : p.slug;
    }

  return {
    lang,
    version: ref.version,
    strings,
    toc,
    pages,
    order,
    tools,
    toolPage,
    glossary,
    menus,
    settings,
    policies,
    indexEntries,
    helpMap,
    problems,
  };
}

/**
 * Turns a page's placeholders into a target's addresses.
 * @param {string} html
 * @param {(slug: string, anchor: string|null) => string} page
 * @param {(file: string) => string} img
 */
export function finish(html, { page, img }) {
  return html
    .replace(/@@page:([\w/-]*)(?:#([\w-]+))?/g, (_, slug, anchor) => page(slug, anchor ?? null))
    .replace(/@@img:([\w./-]+)/g, (_, file) => img(file));
}
