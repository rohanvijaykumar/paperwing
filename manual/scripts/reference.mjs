/**
 * The manual's reference data, read from the app's own code so it can't
 * drift: every tool (src/acro/catalog.ts) with its panel's options
 * (src/acro/tools/specs/*.ts), the keyboard shortcuts (keymap.ts), the
 * settings in Preferences and every menu item (read from the source with
 * TypeScript's parser), the organization policies (desktop/policy.cjs) and
 * every piece of text the interface shows (to check the manual's UI labels
 * still exist).
 *
 *   import { loadReference } from './reference.mjs';
 *   const ref = await loadReference();
 *
 * The TypeScript modules are loaded through Vite (as the app is built), so
 * import.meta.glob and extensionless imports work as they do in the app.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rel = (p) => relative(ROOT, p).split('\\').join('/');

/* ------------------------------------------------------------------ */
/* TypeScript modules through Vite                                     */
/* ------------------------------------------------------------------ */

async function withVite(fn) {
  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: false,
    root: ROOT,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  // (a few modules look for a browser while they load: none is needed for
  // the data read here)
  const g = globalThis;
  const had = { window: g.window, localStorage: g.localStorage };
  g.window ??= g;
  g.localStorage ??= {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };
  try {
    return await fn((id) => server.ssrLoadModule(id));
  } finally {
    await server.close();
    if (had.window === undefined) delete g.window;
    if (had.localStorage === undefined) delete g.localStorage;
  }
}

/* ------------------------------------------------------------------ */
/* Tools and their options                                             */
/* ------------------------------------------------------------------ */

/** A value as the panel shows it */
function shownValue(f, value) {
  switch (f.kind) {
    case 'select':
    case 'segmented':
      return f.options.find((o) => o.value === value)?.label ?? String(value);
    case 'checkbox':
      return value ? 'On' : 'Off';
    case 'number':
    case 'range':
      return `${value}${f.unit ? ` ${f.unit}` : ''}`;
    case 'pages':
      return value ? String(value) : 'All pages';
    case 'text':
    case 'textarea':
    case 'password':
      return value ? String(value) : 'Empty';
    case 'color':
      return String(value).toUpperCase();
    case 'datetime':
      return value ? String(value) : 'None';
    case 'multi':
      return (value ?? [])
        .map((v) => f.options.find((o) => o.value === v)?.label ?? v)
        .join(', ');
    case 'files':
      return 'None';
    case 'repeat':
      return `${(value ?? []).length} ${(value ?? []).length === 1 ? 'row' : 'rows'}`;
    default:
      return value === undefined || value === '' ? '' : String(value);
  }
}

/** The values another field can take, to see what shows a field */
function trialValues(g) {
  if (g.kind === 'select' || g.kind === 'segmented')
    return g.options.map((o) => o.value);
  if (g.kind === 'checkbox') return [true, false];
  return null;
}

/**
 * When a field is shown, in words, worked out by trying the other fields'
 * values on its `when`: "Target size is Custom". Null when it's always
 * shown; '' when no single field decides it.
 */
function shownWhen(f, fields, defaults) {
  if (!f.when) return null;
  const test = (v) => {
    try {
      return !!f.when(v);
    } catch {
      return false;
    }
  };
  const base = test(defaults);
  for (const g of fields) {
    if (g === f) continue;
    const trials = trialValues(g);
    if (!trials) continue;
    const shown = trials.filter((x) => test({ ...defaults, [g.key]: x }));
    if (shown.length === trials.length || (shown.length === 0 && !base))
      continue;
    if (shown.length === 0) continue;
    const say = (x) => shownValue(g, x);
    if (g.kind === 'checkbox')
      return { field: g.key, label: g.label, values: [shown[0] ? 'On' : 'Off'] };
    return { field: g.key, label: g.label, values: shown.map(say) };
  }
  return { field: null, label: null, values: [], always: base };
}

function fieldInfo(f, fields, defaults) {
  const info = {
    key: f.key,
    kind: f.kind,
    label: f.label,
    hint: f.hint ?? null,
    default: f.kind === 'files' ? [] : f.default,
    shownDefault: shownValue(f, f.default),
    required: !!f.required,
    remember: f.remember !== false && !f.fromPage,
    fromPage: !!f.fromPage,
  };
  if ('options' in f && f.options)
    info.options = f.options.map((o) => ({
      value: o.value,
      label: o.label,
      group: o.group ?? null,
    }));
  for (const k of ['min', 'max', 'step', 'unit', 'placeholder', 'accept'])
    if (f[k] !== undefined) info[k] = f[k];
  if (f.kind === 'files') {
    info.multiple = !!f.multiple;
    info.includeDoc = !!f.includeDoc;
    info.order = !!f.order;
    if (f.min !== undefined) info.min = f.min;
  }
  if (f.maxPageCount) info.maxPageCount = true;
  if (f.unitField) info.unitField = f.unitField;
  if (f.reset) info.reset = f.reset.label;
  if (f.kind === 'repeat') {
    const rowDefaults = Object.fromEntries(
      f.fields.map((x) => [x.key, x.default])
    );
    info.item = f.item ?? null;
    info.add = f.add;
    info.fields = f.fields.map((x) => fieldInfo(x, f.fields, rowDefaults));
  }
  const when = shownWhen(f, fields, defaults);
  if (when) info.when = when;
  return info;
}

function specInfo(spec, { actionLabel, resultOf, defaults, fieldsOf }) {
  const all = fieldsOf(spec);
  const values = defaults(spec);
  const ctx = { pageCount: 12, bookmarks: 0 };
  let action;
  try {
    action = actionLabel(spec, values, ctx);
  } catch {
    action = typeof spec.action.label === 'string' ? spec.action.label : '';
  }
  let result;
  try {
    result = resultOf(spec, values);
  } catch {
    result = 'tab';
  }
  // (a result that depends on the options: each kind it can be)
  const results = new Set([result]);
  if (typeof spec.result === 'function')
    for (const f of all)
      for (const x of trialValues(f) ?? [])
        try {
          results.add(spec.result({ ...values, [f.key]: x }));
        } catch {
          /* not for this value */
        }
  return {
    input: spec.input ?? 'doc',
    action,
    busy: spec.action.busy,
    result,
    results: [...results],
    extras: (spec.extra ?? []).map((x) => ({ label: x.label, result: x.result })),
    runOnOpen: !!spec.runOnOpen,
    preview: !!spec.preview,
    perPage: !!spec.perPage,
    groups: spec.groups.map((g) => ({
      title: g.title ?? null,
      more: !!g.more,
      fields: g.fields
        .filter((f) => f.kind !== 'note')
        .map((f) => fieldInfo(f, all, values)),
    })),
    notes: all
      .filter((f) => f.kind === 'note' && f.label)
      .map((f) => f.label),
  };
}

/** Where each tool is listed: All tools' sections and the Edit, Convert
 *  and E-Sign panels, under the name each uses */
function placesOf(catalog) {
  const places = new Map();
  const add = (id, where, name) => {
    if (!places.has(id)) places.set(id, []);
    const list = places.get(id);
    if (!list.some((p) => p.where === where && p.name === name))
      list.push({ where, name });
  };
  catalog.quickTools().forEach((t) => add(t.id, 'All tools', t.name));
  for (const [panel, groups] of [
    ['Edit', catalog.editTools()],
    ['Convert', catalog.convertTools()],
    ['E-Sign', catalog.signTools()],
  ])
    for (const g of groups)
      for (const t of g.tools)
        if (t) add(t.id, `${panel} ▸ ${g.name}`, t.name);
  for (const g of catalog.groups)
    for (const t of g.tools) add(t.id, `All tools ▸ ${g.name}`, t.name);
  return places;
}

/* ------------------------------------------------------------------ */
/* Source reading (TypeScript's parser)                                */
/* ------------------------------------------------------------------ */

function listFiles(dir, re) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (re.test(n)) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}

let ts;
async function parser() {
  ts ??= (await import('typescript')).default;
  return ts;
}

/** The text(s) an expression can give: both sides of a ?:, template
 *  literals with … for what's filled in. Null when it's worked out */
function texts(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
    return [n.text];
  if (ts.isTemplateExpression(n))
    return [
      n.head.text + n.templateSpans.map((s) => `…${s.literal.text}`).join(''),
    ];
  if (ts.isConditionalExpression(n)) {
    const a = texts(n.whenTrue);
    const b = texts(n.whenFalse);
    return a || b ? [...(a ?? []), ...(b ?? [])] : null;
  }
  if (ts.isParenthesizedExpression(n)) return texts(n.expression);
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    return texts(n.right);
  return null;
}

/** The name of the function (or listener) an AST node is in */
function enclosing(n) {
  for (let p = n.parent; p; p = p.parent) {
    if (ts.isFunctionDeclaration(p) && p.name) return p.name.text;
    if (ts.isMethodDeclaration(p) && p.name) return p.name.getText();
    if (
      (ts.isArrowFunction(p) || ts.isFunctionExpression(p)) &&
      ts.isVariableDeclaration(p.parent)
    )
      return p.parent.name.getText();
    if (
      (ts.isArrowFunction(p) || ts.isFunctionExpression(p)) &&
      ts.isCallExpression(p.parent) &&
      p.parent.expression.getText().endsWith('addEventListener')
    ) {
      const target = p.parent.expression.getText().replace(/\.addEventListener$/, '');
      return `${target} ${p.parent.arguments[0]?.getText() ?? ''}`.trim();
    }
  }
  return '(top level)';
}

const MENU_KEYS = ['onClick', 'run', 'toggle', 'shortcut', 'click'];

/**
 * Every menu item in the interface: object literals with a label and an
 * action (onClick / run / toggle / shortcut), in src/acro and the macOS
 * menu bar (desktop/main.cjs). Labels worked out at run time (a tool's
 * name, a layout's) aren't items of their own: what fills them in is
 * documented where it comes from.
 */
async function readMenus() {
  await parser();
  const items = [];
  const files = [
    ...listFiles(resolve(ROOT, 'src', 'acro'), /\.ts$/).filter(
      (f) => !f.endsWith('.d.ts') && !/\.worker\.ts$/.test(f)
    ),
    resolve(ROOT, 'desktop', 'main.cjs'),
  ];
  for (const file of files) {
    const src = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.cjs') ? ts.ScriptKind.JS : ts.ScriptKind.TS
    );
    const mac = file.endsWith('main.cjs');
    const visit = (n) => {
      if (ts.isObjectLiteralExpression(n)) {
        const names = n.properties
          .map((p) => (p.name ? p.name.getText() : null))
          .filter(Boolean);
        if (names.includes('label') && names.some((x) => MENU_KEYS.includes(x))) {
          const lp = n.properties.find((p) => p.name?.getText() === 'label');
          const found = ts.isPropertyAssignment(lp) ? texts(lp.initializer) : null;
          for (const label of found ?? [])
            items.push({
              label,
              file: rel(file),
              in: enclosing(n),
              mac,
              line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1,
            });
        }
      }
      // (main.cjs: item('Label', accelerator, command))
      if (
        mac &&
        ts.isCallExpression(n) &&
        n.expression.getText() === 'item' &&
        n.arguments[0]
      ) {
        for (const label of texts(n.arguments[0]) ?? [])
          items.push({
            label,
            file: rel(file),
            in: 'macOS menu bar',
            mac,
            line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1,
          });
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  return items;
}

/**
 * Preferences, as showPreferences() in app.ts draws it: its headings and,
 * under each, the settings with their hints. The engine addresses under
 * Advanced come from engine-settings.ts.
 */
async function readSettings() {
  await parser();
  const file = resolve(ROOT, 'src', 'acro', 'app.ts');
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  let fn;
  const find = (n) => {
    if (ts.isFunctionDeclaration(n) && n.name?.text === 'showPreferences') fn = n;
    else ts.forEachChild(n, find);
  };
  find(src);
  if (!fn) throw new Error('showPreferences not found in app.ts');
  const settings = [];
  let group = null;
  const isH = (n, tag) =>
    ts.isCallExpression(n) &&
    n.expression.getText() === 'h' &&
    ts.isStringLiteral(n.arguments[0]) &&
    n.arguments[0].text === tag;
  const classOf = (n) => {
    const props = n.arguments[1];
    if (!props || !ts.isObjectLiteralExpression(props)) return '';
    const c = props.properties.find((p) => p.name?.getText() === 'class');
    return c && ts.isPropertyAssignment(c) ? (texts(c.initializer) ?? []).join(' ') : '';
  };
  const visit = (n) => {
    if (isH(n, 'div') && /pref-group/.test(classOf(n))) {
      group = texts(n.arguments[2])?.[0] ?? group;
      return;
    }
    if (ts.isCallExpression(n) && n.expression.getText() === 'toggle') {
      const label = texts(n.arguments[0])?.[0];
      const hint = texts(n.arguments[1]) ?? [];
      settings.push({
        group,
        label,
        kind: 'switch',
        hint: hint.filter((x) => x !== 'MANAGED').pop() ?? null,
        managed: n.arguments.length > 4,
      });
      return;
    }
    if (isH(n, 'label') && /pref-row/.test(classOf(n))) {
      // h('label', {class}, h('span', {}, h('b', {}, Label), h('small', {}, hint)), select)
      let label = null;
      let hint = null;
      let options = [];
      const inner = (m) => {
        if (isH(m, 'b')) label ??= texts(m.arguments[2])?.[0];
        else if (isH(m, 'small')) hint ??= texts(m.arguments[2])?.[0];
        else if (isH(m, 'option')) {
          const t = texts(m.arguments[2]);
          if (t) options.push(t[0]);
        }
        ts.forEachChild(m, inner);
      };
      inner(n);
      // (a select made before the row: themeSelect)
      for (const a of n.arguments.slice(2))
        if (ts.isIdentifier(a)) {
          let decl;
          const look = (m) => {
            if (decl) return;
            if (ts.isVariableDeclaration(m) && m.name.getText() === a.text) decl = m;
            else ts.forEachChild(m, look);
          };
          // (the nearest: the IIFE the row is built in, else the function)
          for (let p = n.parent; p && !decl; p = p.parent)
            if (ts.isBlock(p)) look(p);
          if (decl) inner(decl);
        }
      if (label) settings.push({ group, label, kind: options.length ? 'choice' : 'row', hint, options });
      return;
    }
    // a row built inside an IIFE: look inside
    ts.forEachChild(n, visit);
  };
  visit(fn.body);
  return settings;
}

/* ------------------------------------------------------------------ */
/* Every piece of text the interface shows                             */
/* ------------------------------------------------------------------ */

/**
 * Text from the app's source: string literals and template parts in
 * src/acro, src/reskin, reskin/, desktop/*.cjs, and the text, titles and
 * labels in app.html. The manual's UI labels are checked against it.
 */
async function readStrings() {
  await parser();
  const set = new Set();
  const add = (s) => {
    const t = String(s).replace(/\s+/g, ' ').trim();
    if (t) set.add(t);
  };
  const files = [
    ...listFiles(resolve(ROOT, 'src', 'acro'), /\.ts$/),
    ...listFiles(resolve(ROOT, 'src', 'reskin'), /\.(ts|js|mjs)$/),
    ...listFiles(resolve(ROOT, 'reskin'), /\.(ts|mjs|js)$/),
    // (the Report a problem form's questions come from the relay)
    ...listFiles(resolve(ROOT, 'relay', 'src'), /\.ts$/),
    ...readdirSync(resolve(ROOT, 'desktop'))
      .filter((n) => n.endsWith('.cjs'))
      .map((n) => resolve(ROOT, 'desktop', n)),
  ];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
    const visit = (n) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text);
      else if (ts.isTemplateExpression(n)) {
        add(n.head.text);
        n.templateSpans.forEach((s) => add(s.literal.text));
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  const { JSDOM } = await import('jsdom');
  const { document, NodeFilter } = new JSDOM(readFileSync(resolve(ROOT, 'app.html'), 'utf8')).window;
  for (const el of document.querySelectorAll('script, style')) el.remove();
  for (const name of ['title', 'aria-label', 'placeholder'])
    for (const el of document.querySelectorAll(`[${name}]`)) add(el.getAttribute(name));
  const texts = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) add(texts.currentNode.data);
  return set;
}

/* ------------------------------------------------------------------ */
/* Everything                                                          */
/* ------------------------------------------------------------------ */

export async function loadReference() {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'desktop', 'package.json'), 'utf8'));
  const data = await withVite(async (load) => {
    const catalog = await load('/src/acro/catalog.ts');
    const registry = await load('/src/acro/tools/registry.ts');
    const spec = await load('/src/acro/tools/spec.ts');
    const keymap = await load('/src/acro/keymap.ts');
    // (the desktop app's tools: scanning, and Use a certificate in the
    // document: the manual describes the desktop app)
    catalog.enableScanning();
    const places = placesOf(catalog);
    const specs = new Map(registry.nativeSpecs().map((s) => [s.id, s]));
    const tools = new Map();
    const note = (t, group) => {
      if (!t) return;
      const known = tools.get(t.id);
      if (known) {
        if (group && !known.groups.includes(group)) known.groups.push(group);
        return;
      }
      const s = specs.get(t.id);
      tools.set(t.id, {
        id: t.id,
        name: catalog.getTool(t.id)?.name ?? t.name,
        desc: catalog.getTool(t.id)?.desc ?? t.desc,
        icon: t.icon,
        color: t.color,
        groups: group ? [group] : [],
        places: places.get(t.id) ?? [],
        kind: s
          ? 'panel'
          : t.action
            ? 'viewer'
            : t.paperwing
              ? 'scan'
              : 'custom',
        full: !!t.full,
        spec: s ? specInfo(s, spec) : null,
      });
    };
    for (const g of catalog.groups) for (const t of g.tools) note(t, g.name);
    for (const g of catalog.allToolGroups()) for (const t of g.tools) note(t, null);
    for (const id of ['comment', 'redact', 'measure', 'scanner', 'scan-ocr', 'enhance-scan'])
      note(catalog.getTool(id), null);
    // (Engine settings is a section of Preferences, not a tool of its own)
    tools.delete('wasm-settings');
    // Use a certificate signs in the document in the desktop app (its panel
    // spec is the browser's page)
    const cert = tools.get('digital-sign-pdf');
    if (cert) cert.kind = 'viewer';
    const shortcuts = keymap.SHORTCUTS.map((s) => ({
      id: s.id,
      group: s.group,
      label: s.label,
      singleKey: !!s.singleKey,
      win: keymap.keysFor(s, false).map((k) => keymap.formatCombo(k, false)),
      mac: keymap.keysFor(s, true).map((k) => keymap.formatCombo(k, true)),
    }));
    return {
      tools: [...tools.values()].sort((a, b) => a.name.localeCompare(b.name)),
      exportFormats: catalog.EXPORT_FORMATS,
      shortcuts,
    };
  });
  const { POLICIES } = require(resolve(ROOT, 'desktop', 'policy.cjs'));
  const [menus, settings, strings] = await Promise.all([
    readMenus(),
    readSettings(),
    readStrings(),
  ]);
  // (the tools' own words count as interface text too)
  for (const t of data.tools) {
    strings.add(t.name);
    for (const p of t.places) strings.add(p.name);
    for (const g of t.spec?.groups ?? []) {
      if (g.title) strings.add(g.title);
      const each = (f) => {
        strings.add(f.label);
        f.options?.forEach((o) => strings.add(o.label));
        f.fields?.forEach(each);
        if (f.add) strings.add(f.add);
      };
      g.fields.forEach(each);
    }
    if (t.spec?.action) strings.add(t.spec.action);
    t.spec?.extras.forEach((x) => strings.add(x.label));
  }
  for (const s of data.shortcuts) strings.add(s.label);
  return {
    version: pkg.version,
    ...data,
    policies: Object.entries(POLICIES).map(([name, type]) => ({ name, type })),
    menus,
    settings,
    strings,
  };
}

// node manual/scripts/reference.mjs [--json]: a summary (or all of it)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ref = await loadReference();
  if (process.argv.includes('--json'))
    console.log(JSON.stringify({ ...ref, strings: [...ref.strings] }, null, 2));
  else {
    const options = ref.tools.reduce(
      (n, t) => n + (t.spec?.groups.reduce((m, g) => m + g.fields.length, 0) ?? 0),
      0
    );
    console.log(`Paperwing ${ref.version}`);
    console.log(`${ref.tools.length} tools, ${options} options`);
    console.log(`${ref.shortcuts.length} shortcuts, ${ref.settings.length} settings, ${ref.policies.length} policies`);
    console.log(`${new Set(ref.menus.map((m) => m.label)).size} menu items, ${ref.strings.size} interface strings`);
  }
}
