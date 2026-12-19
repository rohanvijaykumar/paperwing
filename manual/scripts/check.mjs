/**
 * Fails when the manual and the app disagree:
 *  - a tool, an option of a tool's panel, a menu item, a setting in
 *    Preferences, a keyboard shortcut or an organization policy has no
 *    entry in the manual
 *  - the manual names an interface word (**bold**), a tool, a shortcut, a
 *    setting, a menu item or a policy the app no longer has
 *  - a link goes nowhere: a page, a heading, a tool, a glossary entry, an
 *    image (--online also asks each website linked to)
 *  - a tool page leaves out a part of the template, or F1 has nowhere to
 *    go from a place in the app
 *  - a word the manual never uses (other PDF apps' names)
 *
 *   node manual/scripts/check.mjs [--draft] [--online] [--stats]
 *
 * --draft: missing screenshots and option descriptions are warnings (while
 * pages are being written). CI runs it without (tests.yml).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import MarkdownIt from 'markdown-it';
import YAML from 'yaml';
import { loadReference, ROOT } from './reference.mjs';
import { loadManual, MANUAL, readData } from './render.mjs';

const args = new Set(process.argv.slice(2));
const draft = args.has('--draft');
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => (draft ? warnings : errors).push(msg);

const ref = await loadReference();
const manual = await loadManual({ ref });
for (const p of manual.problems) fail(p);

const readYaml = (file, fallback) => {
  try {
    return YAML.parse(readFileSync(file, 'utf8')) ?? fallback;
  } catch {
    return fallback;
  }
};
const data = resolve(MANUAL, 'data', 'en');

/* Tools ------------------------------------------------------------ */
const TEMPLATE = ['When to use it', 'How to use it', 'Options', 'Limits', 'Tips', 'Related tools'];
let optionsTotal = 0;
let optionsDescribed = 0;
for (const t of ref.tools) {
  if (!manual.toolPage.has(t.id)) {
    fail(`tool ${t.id} (${t.name}) has no page: add it to a page's tools:`);
    continue;
  }
  const [slug, at] = manual.toolPage.get(t.id).split('#');
  const page = manual.pages.get(slug);
  if (at && !page.ids.has(at)) fail(`${page.file}: no {{tool-card ${t.id}}} (the ? button for ${t.name} lands on it)`);
  if (t.spec) {
    if (!page.env.optionTables.includes(t.id)) fail(`${page.file}: no {{options ${t.id}}} for ${t.name}`);
    // option descriptions in the page that no longer match an option
    const known = new Set();
    const keys = (fields, prefix = '') =>
      fields.forEach((f) => {
        known.add(prefix + f.key);
        optionsTotal++;
        if (f.fields) keys(f.fields, `${prefix}${f.key}.`);
      });
    t.spec.groups.forEach((g) => keys(g.fields));
    const own = page.tools.length > 1 ? (page.options?.[t.id] ?? {}) : page.options ?? {};
    for (const k of Object.keys(own))
      if (!known.has(k) && !(page.tools.length > 1 && manual.tools.has(k)))
        fail(`${page.file}: options: ${t.id} has no option "${k}"`);
  }
}
for (const p of manual.pages.values()) {
  for (const o of p.env.missingOptions) warn(`${p.file}: option ${o} isn't described (options: in the front matter)`);
  if (!p.tools.length) continue;
  const h2 = new Set(p.headings.filter((h) => h.level === 2).map((h) => h.text.trim()));
  for (const want of TEMPLATE) if (!h2.has(want)) fail(`${p.file}: tool page without "## ${want}"`);
  for (const id of p.tools) {
    const t = manual.tools.get(id);
    if (t && !t.spec && !h2.has('Options')) fail(`${p.file}: ${t.name} has no options panel to read: describe its options under ## Options`);
  }
}
const missingOptionCount = [...manual.pages.values()].reduce((n, p) => n + p.env.missingOptions.length, 0);
optionsDescribed = optionsTotal - missingOptionCount;

/* Pages ------------------------------------------------------------ */
for (const p of manual.pages.values()) {
  if (!p.fm.title) fail(`${p.file}: no title`);
  if (!p.summary && p.slug !== 'index') fail(`${p.file}: no summary`);
  for (const s of p.env.missingShots) warn(`${p.file}: screenshot ${s} hasn't been taken (desktop/scripts/gen-manual-screenshots.mjs)`);
}

/* Shortcuts -------------------------------------------------------- */
const shortcutsPage = [...manual.pages.values()].find((p) => /\{\{\s*shortcuts\s*\}\}/.test(p.source));
if (!shortcutsPage) fail('no page has {{shortcuts}}: every shortcut needs its entry');

/* Settings, policies ----------------------------------------------- */
const settingsDoc = readYaml(resolve(data, 'settings.yml'), []);
for (const s of ref.settings)
  if (!settingsDoc.some((x) => x.label === s.label)) fail(`data/en/settings.yml: no entry for the setting "${s.label}"`);
for (const s of settingsDoc)
  if (!s.extra && !ref.settings.some((x) => x.label === s.label)) fail(`data/en/settings.yml: "${s.label}" isn't in Preferences any more`);
if (![...manual.pages.values()].some((p) => /\{\{\s*settings\s*\}\}/.test(p.source))) fail('no page has {{settings}}');
const policiesDoc = readYaml(resolve(data, 'policies.yml'), []);
for (const p of ref.policies)
  if (!policiesDoc.some((x) => x.name === p.name)) fail(`data/en/policies.yml: no entry for the policy ${p.name}`);
for (const p of policiesDoc)
  if (!ref.policies.some((x) => x.name === p.name)) fail(`data/en/policies.yml: ${p.name} isn't a policy any more`);
if (![...manual.pages.values()].some((p) => /\{\{\s*policies\s*\}\}/.test(p.source))) fail('no page has {{policies}}');
// (the templates admins use say the same)
for (const f of ['desktop/policy/windows/Paperwing.admx', 'desktop/policy/linux/policies.json']) {
  const text = readFileSync(resolve(ROOT, f), 'utf8');
  for (const p of ref.policies) if (!text.includes(p.name)) fail(`${f} doesn't have the policy ${p.name}`);
}

/* Menus ------------------------------------------------------------ */
const menusDoc = readYaml(resolve(data, 'menus.yml'), { menus: [], ignore: {} });
const documented = new Map();
for (const m of menusDoc.menus ?? [])
  for (const it of m.items ?? []) {
    if (!it.text) fail(`data/en/menus.yml: ${m.title} ▸ ${it.label} has no description`);
    documented.set(it.label, m.title);
  }
const ignored = menusDoc.ignore ?? {};
const extracted = new Map();
for (const m of ref.menus) if (!extracted.has(m.label)) extracted.set(m.label, m);
for (const [label, m] of extracted)
  if (!documented.has(label) && !(label in ignored))
    fail(`menu item "${label}" (${m.file}:${m.line}, in ${m.in}) has no entry in data/en/menus.yml (or ignore: with the reason)`);
for (const [label, menu] of documented) {
  const it = (menusDoc.menus.find((m) => m.title === menu)?.items ?? []).find((x) => x.label === label);
  if (!extracted.has(label) && !it?.dynamic && !it?.system)
    fail(`data/en/menus.yml: ${menu} ▸ "${label}" isn't a menu item in the app any more`);
}
for (const label of Object.keys(ignored))
  if (!extracted.has(label)) fail(`data/en/menus.yml: ignore: "${label}" isn't in the app any more`);
if (![...manual.pages.values()].some((p) => /\{\{\s*menus\s*\}\}/.test(p.source))) fail('no page has {{menus}}');

/* Interface words -------------------------------------------------- */
const labelsDoc = readData(data, 'labels', {});
const outside = new Set(Object.keys(labelsDoc.outside ?? {}));
const norm = (s) =>
  String(s)
    .replace(/\s+/g, ' ')
    .replace(/[…]|\.\.\.$/g, '')
    .replace(/[:.]$/, '')
    .replace(/[’]/g, "'")
    .trim()
    .toLowerCase();
const strings = new Set([...ref.strings].map(norm));
const stringList = [...strings];
const wordRe = (s) => new RegExp(`(^|[^\\p{L}\\p{N}])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u');
const cache = new Map();
function known(label) {
  const n = norm(label);
  if (!n || strings.has(n)) return true;
  if (cache.has(n)) return cache.get(n);
  const re = wordRe(n);
  const ok = stringList.some((s) => s.length < 400 && re.test(s));
  cache.set(n, ok);
  return ok;
}
// (also the menus and settings files' labels)
for (const it of (menusDoc.menus ?? []).flatMap((m) => m.items ?? []))
  if (it.system && !outside.has(it.label)) {
    /* the system's own menu items (macOS): listed as such */
  }
const md = new MarkdownIt({ html: true });
const unknownLabels = new Map();
for (const p of manual.pages.values()) {
  const src = p.source.replace(/^:::.*$/gm, '').replace(/\{\{[^}]*\}\}/g, '');
  const walk = (tokens) => {
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.children) walk(t.children);
      if (t.type !== 'strong_open') continue;
      let text = '';
      for (let j = i + 1; j < tokens.length && tokens[j].type !== 'strong_close'; j++) text += tokens[j].type === 'softbreak' || tokens[j].type === 'hardbreak' ? ' ' : (tokens[j].content ?? '');
      for (const part of text.split('▸').map((x) => x.trim()).filter(Boolean))
        if (!outside.has(part) && !known(part)) {
          if (!unknownLabels.has(part)) unknownLabels.set(part, new Set());
          unknownLabels.get(part).add(p.file);
        }
    }
  };
  walk(md.parse(src, {}));
  // (options written for a tool, menus and settings use these words too)
}
for (const [label, files] of unknownLabels)
  fail(`"${label}" isn't a word the app shows (${[...files].join(', ')}): fix it, or list it in data/en/labels.yml under outside: with where it comes from`);
for (const label of outside)
  if (known(label) && !(labelsDoc.outside?.[label] ?? '').startsWith('!'))
    warnings.push(`data/en/labels.yml: "${label}" is in the app after all: it can come off the outside: list`);

/* F1 --------------------------------------------------------------- */
// Every help context the app asks for (helpContext('x') in src/acro)
const contexts = new Set();
const walkSrc = (dir) => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walkSrc(p);
    else if (/\.ts$/.test(n))
      for (const m of readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/helpContext\(\s*'([\w-]+)'/g)) contexts.add(m[1]);
  }
};
walkSrc(resolve(ROOT, 'src', 'acro'));
for (const c of contexts) if (!manual.helpMap.contexts[c]) fail(`F1 in "${c}" has no page: add help: [${c}] to one`);
for (const c of Object.keys(manual.helpMap.contexts))
  if (!contexts.has(c)) fail(`help context "${c}" isn't one the app asks for (helpContext('${c}') in src/acro)`);

/* Words the manual doesn't use ------------------------------------- */
// (other PDF apps and their makers, kept as ROT13 so this file doesn't
// name them either)
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.toLowerCase().charCodeAt(0) - 97 + 13) % 26) + (c === c.toLowerCase() ? 97 : 65)));
const BANNED = new RegExp(
  `\\b(${['nqbor', 'npebong', 'sbkvg', 'avgeb ?cqs', 'cqsryrzrag', 'fznyycqs', 'vybircqs', 'frwqn', 'cqs-kpunatr', 'oyhrornz', 'nooll', 'cqstrne', 'fhzngen ?cqs', 'cncrejvatcqs'].map(rot13).join('|')})\\b`,
  'i'
);
const walkText = (dir) => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walkText(p);
    else if (/\.(md|yml|yaml|json|svg|mjs|css|js|txt)$/.test(n) && !/OFL/.test(n)) {
      const lines = readFileSync(p, 'utf8').split(/\r?\n/);
      lines.forEach((l, i) => {
        if (BANNED.test(l)) fail(`${p.slice(ROOT.length + 1)}:${i + 1}: names another PDF app or company ("${l.match(BANNED)[0]}"): the manual describes Paperwing only`);
      });
    }
  }
};
walkText(MANUAL);

/* External links --------------------------------------------------- */
const external = new Map();
for (const p of manual.pages.values())
  for (const href of p.env.external) {
    if (!/^https:|^mailto:/.test(href)) fail(`${p.file}: ${href}: links are https`);
    if (!external.has(href)) external.set(href, p.file);
  }
if (args.has('--online')) {
  await Promise.all(
    [...external].map(async ([href, file]) => {
      if (href.startsWith('mailto:')) return;
      try {
        const r = await fetch(href, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'manual-link-check' } });
        if (r.status >= 400) fail(`${file}: ${href} answers ${r.status}`);
      } catch (e) {
        fail(`${file}: ${href}: ${e.message}`);
      }
    })
  );
}

/* Report ----------------------------------------------------------- */
const shots = new Set([...manual.pages.values()].flatMap((p) => p.env.shots));
const stats = {
  pages: manual.pages.size,
  tools: `${ref.tools.filter((t) => manual.toolPage.has(t.id)).length}/${ref.tools.length}`,
  options: `${optionsDescribed}/${optionsTotal}`,
  shortcuts: `${shortcutsPage ? ref.shortcuts.length : 0}/${ref.shortcuts.length}`,
  settings: `${ref.settings.filter((s) => settingsDoc.some((x) => x.label === s.label)).length}/${ref.settings.length}`,
  policies: `${ref.policies.filter((p) => policiesDoc.some((x) => x.name === p.name)).length}/${ref.policies.length}`,
  menuItems: `${[...extracted.keys()].filter((l) => documented.has(l)).length} documented + ${[...extracted.keys()].filter((l) => l in ignored).length} not menu items / ${extracted.size}`,
  helpContexts: `${[...contexts].filter((c) => manual.helpMap.contexts[c]).length}/${contexts.size}`,
  screenshots: shots.size,
  externalLinks: external.size,
};
if (args.has('--stats') || !errors.length) console.log('Manual coverage:', JSON.stringify(stats, null, 1));
for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\nThe manual check found ${errors.length} problem${errors.length === 1 ? '' : 's'}.`);
  process.exit(1);
}
console.log('The manual covers the app.');
