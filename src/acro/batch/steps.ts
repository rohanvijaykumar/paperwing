/**
 * The steps a batch action can have: Paperwing's own tools, each with the
 * options its panel has (its spec, src/acro/tools/specs/), done by the same
 * engine (its BentoPDF page, hidden: tools/engine.ts). Nothing is done
 * again here: a step is a tool run on one file (or, for Combine files, on
 * all of them).
 *
 * Everything the Workflow Builder's nodes do has a step (batch-actions.test.ts
 * fails for a node without one). Three of its nodes do something no
 * tool page does (redacting text or an area, cropping by margins, pages as
 * images at a resolution): those steps run the node's own code, in the
 * Workflow Builder's page (ToolEngine.node).
 *
 * Adding a step later (pattern redaction, say) is one registerStep() call:
 * an id, a name and group, a spec for its options (drawn by panel.ts, as
 * every tool's), and run(), given the file and the values, giving back
 * what it made. See registerStep's comment.
 */
import { getTool } from '../catalog';
import {
  bentoSteps,
  defaults,
  defineTool,
  fieldsOf,
  loadsDoc,
  optionalKeys,
  resultOf,
  type Field,
  type ToolSpec,
  type Values,
} from '../tools/spec';
import { nativeSpec } from '../tools/registry';
import { toolOutputs, unwrapLone } from '../tools/outputs';
import type { ToolEngine } from '../tools/engine';
import type { Finish, StepCatalog } from './model';
import { wholeBuffer } from './naming';
import type { MergeMessage, MergeResponse } from '@/types';
import { workerReason } from '../tools/custom/merge-pdf-jobs';
import {
  MARKDOWN_SPEC,
  markdownOptions,
} from '../tools/custom/markdown-to-pdf';

/** The groups the step list shows, in the All tools order of groups */
export const STEP_GROUPS = [
  'Create a PDF',
  'Organize pages',
  'Edit',
  'Optimize & repair',
  'Protect',
  'Export a PDF',
] as const;
export type StepGroup = (typeof STEP_GROUPS)[number];

/** What a step's run has to hand */
export interface StepContext {
  /** A tool's hidden page (one per tool, kept for the whole run) */
  engine(href: string): Promise<ToolEngine>;
  /** What it's doing ("Compressing… 40%") */
  progress(text: string, percent?: number): void;
  /** A locked file's password the person gave for this run, if any */
  password(name: string): string | null;
}

/** What a step made */
export interface StepResult {
  /** PDFs: the next step works on them */
  pdfs: File[];
  /** Other files (an export, extracted images): saved as they are */
  files: File[];
  /** What the tool said */
  messages: string[];
}

export interface StepDef {
  id: string;
  label: string;
  /** One line about it (the step list) */
  desc: string;
  group: StepGroup;
  /** A Phosphor icon name and colour, as the tool lists use */
  icon: string;
  color: string;
  /** Its options, as the panel draws them (none: no options) */
  spec?: ToolSpec;
  /** It takes other files (Word, images…) and makes PDFs: these types
   *  (an <input accept>); other files pass by it untouched */
  converts?: string;
  /** It works on all the files at once (Combine files, Bates numbering:
   *  its numbers run on from one file to the next) */
  all?: boolean;
  /** Where it may stand (model.ts: protecting, signing, exporting last) */
  finish?: Finish;
  /** It makes parts of the file (Split): each part is named as a part,
   *  even when there's only one */
  parts?: boolean;
  /** Values it always runs with, not shown (a choice a batch can't make:
   *  per-page settings follow the page shown in the viewer) */
  fixed?: Values;
  run(ctx: StepContext, files: File[], values: Values): Promise<StepResult>;
}

const steps = new Map<string, StepDef>();

/**
 * Adds a step. `spec` gives its options (its fields' `bento` are only
 * used by run(), so they can be anything); run() is given the files (one,
 * unless `all`) and the step's values, and gives back PDFs to go on with
 * and other files to save. For example, a redaction step:
 *
 *   registerStep({
 *     id: 'redact-patterns', label: 'Redact (find text & patterns)',
 *     desc: 'Remove text that matches words or patterns.', group: 'Protect',
 *     icon: 'eraser', color: '#d6336c', spec: REDACT_SPEC,
 *     run: async (_ctx, [file], v) => ({
 *       pdfs: [await redactPatterns(file, v)], files: [], messages: [],
 *     }),
 *   });
 */
export function registerStep(def: StepDef): void {
  steps.set(def.id, def);
}

export function stepDef(id: string): StepDef | undefined {
  return steps.get(id);
}

export function allSteps(): StepDef[] {
  return [...steps.values()];
}

/* ------------------------------------------------------------------ */
/* Options: what's kept, what's asked each run                         */
/* ------------------------------------------------------------------ */

/** A spec's file list that holds the files being worked on (the batch
 *  fills it): "PDFs to compress", a converter's files, Combine's list */
export function batchFilesField(
  spec: ToolSpec
): Extract<Field, { kind: 'files' }> | undefined {
  return fieldsOf(spec).find(
    (f): f is Extract<Field, { kind: 'files' }> =>
      f.kind === 'files' &&
      f.key === 'files' &&
      (spec.input === 'none' || !!f.includeDoc || (f.min ?? 0) === 0)
  );
}

/** Asked for each time the action starts, never saved: passwords, and
 *  files the step needs (an overlay, a watermark image, an ID file) */
export function asksEachRun(f: Field): boolean {
  return f.kind === 'password' || f.kind === 'files';
}

/** Notes worked out from the document or read from the tool's page mean
 *  nothing without a document */
const docNote = (f: Field) =>
  f.kind === 'note' && (!!f.live || !!f.text || !f.label);

/** A text left blank that the tool fills from the document (a title, the
 *  dates, custom properties): blank leaves the document's own */
const blank = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && !v.length);

function withoutFields(
  spec: ToolSpec,
  drop: (f: Field) => boolean,
  map: (f: Field) => Field = (f) => f
): ToolSpec {
  return {
    ...spec,
    groups: spec.groups
      .map((g) => ({ ...g, fields: g.fields.filter((f) => !drop(f)).map(map) }))
      .filter((g) => g.fields.length),
  };
}

/** A text the tool fills from the document says what blank does */
const blankHint = (f: Field): Field =>
  f.fromPage
    ? {
        ...f,
        hint: [f.hint, 'Blank leaves what each file has.']
          .filter(Boolean)
          .join(' '),
      }
    : f;

/** The step's options as the action editor shows them: what's saved */
export function editSpec(def: StepDef): ToolSpec | undefined {
  const spec = def.spec;
  if (!spec) return undefined;
  const own = batchFilesField(spec);
  const fixed = Object.keys(def.fixed ?? {});
  const out = withoutFields(
    spec,
    (f) =>
      f === own ||
      asksEachRun(f) ||
      docNote(f) ||
      !!f.openOnly ||
      fixed.includes(f.key),
    blankHint
  );
  return { ...out, blocked: undefined, perPage: undefined, preview: undefined };
}

/** The options asked for when the action starts (Prompt user, and what's
 *  never saved), with the saved ones */
export function runSpec(def: StepDef): ToolSpec | undefined {
  const spec = def.spec;
  if (!spec) return undefined;
  const own = batchFilesField(spec);
  const fixed = Object.keys(def.fixed ?? {});
  const out = withoutFields(
    spec,
    (f) => f === own || docNote(f) || !!f.openOnly || fixed.includes(f.key),
    blankHint
  );
  return { ...out, blocked: undefined, perPage: undefined, preview: undefined };
}

/** Fields asked for each run that these values show (a watermark's image
 *  only when it's an image watermark) */
export function askedFields(def: StepDef, values: Values): Field[] {
  const spec = runSpec(def);
  if (!spec) return [];
  const v = { ...defaults(spec), ...values };
  return fieldsOf(spec).filter((f) => asksEachRun(f) && (!f.when || f.when(v)));
}

/** A step's saved values made safe: only its own fields, of the right
 *  type, choices it still offers; never passwords or files */
export function cleanValues(def: StepDef, raw: unknown): Values {
  const spec = editSpec(def);
  if (!spec) return {};
  const src =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Values)
      : {};
  const out: Values = {};
  for (const f of fieldsOf(spec)) {
    if (f.kind === 'note' || asksEachRun(f)) continue;
    const v = src[f.key];
    if (v === undefined) continue;
    if (f.kind === 'multi') {
      if (Array.isArray(v))
        out[f.key] = v.filter(
          (x) => typeof x === 'string' && f.options.some((o) => o.value === x)
        );
      continue;
    }
    if (f.kind === 'repeat') {
      if (!Array.isArray(v)) continue;
      out[f.key] = v
        .slice(0, 100)
        .filter((r): r is Values => !!r && typeof r === 'object')
        .map((r) =>
          Object.fromEntries(
            f.fields
              .filter((x) => typeof r[x.key] === typeof x.default)
              .map((x) => [x.key, r[x.key]])
          )
        );
      continue;
    }
    if ('options' in f && !f.options.some((o) => o.value === v)) continue;
    if (typeof v !== typeof f.default) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[f.key] = typeof v === 'string' ? v.slice(0, 2000) : v;
  }
  return out;
}

/** What the model needs of the registry */
export const catalog: StepCatalog = {
  has: (id) => steps.has(id),
  label: (id) => steps.get(id)?.label ?? id,
  finish: (id) => steps.get(id)?.finish,
  all: (id) => !!steps.get(id)?.all,
  clean: (id, v) => {
    const def = steps.get(id);
    return def ? cleanValues(def, v) : {};
  },
};

/** One line saying what a step's options are ("Medium (recommended)") */
export function summary(def: StepDef, values: Values): string {
  const spec = editSpec(def);
  if (!spec) return '';
  const v = { ...defaults(spec), ...values };
  const parts: string[] = [];
  for (const f of fieldsOf(spec)) {
    if (parts.length >= 3) break;
    if (f.when && !f.when(v)) continue;
    const x = v[f.key];
    if ((f.kind === 'select' || f.kind === 'segmented') && x !== f.default)
      parts.push(f.options.find((o) => o.value === x)?.label ?? String(x));
    else if (
      (f.kind === 'text' || f.kind === 'textarea' || f.kind === 'pages') &&
      typeof x === 'string' &&
      x.trim()
    )
      parts.push(`${f.label}: ${x.trim().slice(0, 40)}`);
    else if (f.kind === 'checkbox' && x !== f.default)
      parts.push(`${f.label}: ${x ? 'on' : 'off'}`);
    else if ((f.kind === 'number' || f.kind === 'range') && x !== f.default)
      parts.push(`${f.label}: ${x}${f.unit ? ` ${f.unit}` : ''}`);
  }
  return parts.join(' · ');
}

/* ------------------------------------------------------------------ */
/* Running a tool's step                                               */
/* ------------------------------------------------------------------ */

const hrefOf = (id: string) =>
  getTool(id)?.href ?? `${import.meta.env.BASE_URL}${id}.html`;

const asFile = (blob: Blob, name: string) =>
  new File([blob], name, { type: blob.type || typeOf(name) });

function typeOf(name: string): string {
  return /\.pdf$/i.test(name) ? 'application/pdf' : '';
}

/** The values the tool's page is given: blank document texts left out
 *  (the page keeps each file's own), the fixed ones in */
function sendSpec(def: StepDef, spec: ToolSpec): ToolSpec {
  return {
    ...spec,
    groups: spec.groups.map((g) => ({
      ...g,
      fields: g.fields.map((f) =>
        f.fromPage
          ? {
              ...f,
              when: (v: Values) => (!f.when || f.when(v)) && !blank(v[f.key]),
            }
          : f
      ),
    })),
  };
}

/** A question a tool asked, as said on the file's line */
export function confirmNote(title: string, text: string): string {
  const q = [title, text]
    .map((t) => t.trim())
    .filter(Boolean)
    .join(': ');
  return q ? `Asked "${q}": went on.` : 'A question was asked: went on.';
}

async function runToolStep(
  def: StepDef,
  spec: ToolSpec,
  ctx: StepContext,
  files: File[],
  values: Values
): Promise<StepResult> {
  const engine = await ctx.engine(hrefOf(spec.id));
  const v: Values = { ...defaults(spec), ...values, ...def.fixed };
  const own = batchFilesField(spec);
  // The files go where the tool takes them: Combine's list holds them
  // all; a converter's list, its one file; "PDFs to compress" holds the
  // rest of them (the first is the document)
  const doc = loadsDoc(spec) ? files.slice(0, 1) : [];
  if (own)
    v[own.key] =
      own.includeDoc || spec.input === 'none' ? files : files.slice(1);
  // (a question the page asks is answered as Continue would be, and said
  // on the file's line: none of the tools' questions deletes anything)
  const asked: string[] = [];
  const made = await engine.perform(
    doc,
    bentoSteps(sendSpec(def, spec), v),
    spec.action.bento,
    {
      before: spec.action.before,
      then: spec.action.then,
      status: spec.status,
      reveal: spec.reveal?.(v),
      optional: optionalKeys(spec, v),
      onConfirm: async (title, text) => {
        asked.push(confirmNote(title, text));
        return true;
      },
      onPassword: async (name) => ctx.password(name),
      onProgress: (p) => ctx.progress(p.text, p.percent),
      // (the open document is one of the page's rows too)
      loaded:
        own?.kind === 'files' && own.loaded && files.length > 1
          ? { selector: own.loaded, count: files.length }
          : undefined,
    }
  );
  const messages = [
    ...asked,
    ...made.messages
      .filter((m) => m.kind !== 'info')
      .map((m) => m.text || m.title)
      .filter(Boolean),
  ];
  const result = resultOf(spec, v);
  if (def.finish === 'export') {
    // (a ZIP of one file is that file; images stay zipped, as the tool
    // gives them)
    const out = await unwrapLone(made.files);
    return {
      pdfs: [],
      files: out.map((f) => asFile(f.blob, f.name)),
      messages,
    };
  }
  const { pdfs, others } = await toolOutputs(made.files);
  if (!pdfs.length)
    throw new Error(
      made.messages.find((m) => m.kind === 'error')?.text ||
        'The step made no PDF'
    );
  if (result === 'apply' && !def.all) {
    // The document's own result (by its name, else the first), as the
    // tool's panel takes it; anything else it made is saved beside it
    const name = files[0].name;
    const own =
      pdfs.find((p) => p.name === name) ??
      pdfs.find((p) => p.name.startsWith(name.replace(/\.pdf$/i, ''))) ??
      pdfs[0];
    return {
      pdfs: [asFile(own.blob, name)],
      files: [...pdfs.filter((p) => p !== own), ...others].map((f) =>
        asFile(f.blob, f.name)
      ),
      messages,
    };
  }
  return {
    pdfs: pdfs.map((p) => asFile(p.blob, p.name)),
    files: others.map((f) => asFile(f.blob, f.name)),
    messages,
  };
}

/** A step that's one of Paperwing's tools, with its spec and engine */
function toolStepDef(
  id: string,
  group: StepGroup,
  extra: Partial<StepDef> = {}
): StepDef | null {
  const spec = nativeSpec(id);
  const tool = getTool(id);
  if (!spec) return null;
  const own = batchFilesField(spec);
  const def: StepDef = {
    id,
    label: tool?.name ?? id,
    desc: tool?.desc ?? '',
    group,
    icon: tool?.icon ?? 'file',
    color: tool?.color ?? '#6b5bed',
    spec,
    converts: spec.input === 'none' ? own?.accept : undefined,
    run: (ctx, files, values) => runToolStep(def, spec, ctx, files, values),
    ...extra,
  };
  return def;
}

/* ------------------------------------------------------------------ */
/* The steps                                                           */
/* ------------------------------------------------------------------ */

const CONVERTERS = [
  'image-to-pdf',
  'jpg-to-pdf',
  'png-to-pdf',
  'webp-to-pdf',
  'bmp-to-pdf',
  'heic-to-pdf',
  'tiff-to-pdf',
  'svg-to-pdf',
  'psd-to-pdf',
  'word-to-pdf',
  'excel-to-pdf',
  'powerpoint-to-pdf',
  'odt-to-pdf',
  'ods-to-pdf',
  'odp-to-pdf',
  'odg-to-pdf',
  'rtf-to-pdf',
  'pages-to-pdf',
  'pub-to-pdf',
  'vsd-to-pdf',
  'wpd-to-pdf',
  'wps-to-pdf',
  'txt-to-pdf',
  'csv-to-pdf',
  'json-to-pdf',
  'xml-to-pdf',
  'email-to-pdf',
  'epub-to-pdf',
  'mobi-to-pdf',
  'fb2-to-pdf',
  'cbz-to-pdf',
  'xps-to-pdf',
];

const ORGANIZE = [
  'merge-pdf',
  'alternate-merge',
  'split-pdf',
  'extract-pages',
  'delete-pages',
  'rotate-pdf',
  'rotate-custom',
  'reverse-pages',
  'add-blank-page',
  'remove-blank-pages',
  'duplex-collate',
  'divide-pages',
  'n-up-pdf',
  'pdf-booklet',
  'posterize-pdf',
  'combine-single-page',
  'fix-page-size',
  'overlay-pdf',
  'add-page-labels',
  'table-of-contents',
  'add-attachments',
  'edit-metadata',
];

const EDIT = [
  'add-watermark',
  'header-footer',
  'page-numbers',
  'bates-numbering',
  'background-color',
  'text-color',
  'adjust-colors',
  'invert-colors',
  'pdf-to-greyscale',
  'scanner-effect',
  'remove-annotations',
];

const OPTIMIZE = [
  'compress-pdf',
  'ocr-pdf',
  'deskew-pdf',
  'pdf-to-pdfa',
  'linearize-pdf',
  'rasterize-pdf',
  'font-to-outline',
  'repair-pdf',
];

const PROTECT = [
  'remove-metadata',
  'sanitize-pdf',
  'flatten-pdf',
  'unlock-pdf',
  'remove-restrictions',
  'protect-pdf',
  'change-permissions',
  'digital-sign-pdf',
  'timestamp-pdf',
];

const EXPORT = [
  'pdf-to-word',
  'pdf-to-excel',
  'pdf-to-csv',
  'pdf-to-text',
  'pdf-to-markdown',
  'pdf-to-json',
  'prepare-pdf-for-ai',
  'pdf-to-jpg',
  'pdf-to-png',
  'pdf-to-webp',
  'pdf-to-bmp',
  'pdf-to-tiff',
  'pdf-to-svg',
  'pdf-to-cbz',
  'extract-images',
  'extract-tables',
  'extract-attachments',
];

/** Steps' own settings, beyond the tool's */
const EXTRA: Record<string, Partial<StepDef>> = {
  'merge-pdf': {
    label: 'Combine files',
    desc: 'Combine all the files into one PDF, in the order they’re listed.',
    all: true,
    // (Pages mode puts pages in order by hand: a batch has no hand)
    fixed: { mode: 'file' },
  },
  'alternate-merge': {
    desc: 'Mix the pages of all the files into one PDF, taking them in turns.',
    all: true,
  },
  'bates-numbering': {
    desc: 'Number every page of every file, the numbers running on from one file to the next.',
    all: true,
  },
  'split-pdf': { parts: true },
  'protect-pdf': { finish: 'protect' },
  'change-permissions': { finish: 'protect' },
  'digital-sign-pdf': { label: 'Sign with an ID file', finish: 'sign' },
  'timestamp-pdf': { finish: 'timestamp' },
  // (per-page settings follow the page shown in the viewer: a batch has
  // none, so the settings are every page's)
  'add-watermark': { fixed: { allPages: true } },
  // (a converter's text comes from its files)
  'txt-to-pdf': { fixed: { source: 'files' } },
};

for (const [group, ids] of [
  ['Create a PDF', CONVERTERS],
  ['Organize pages', ORGANIZE],
  ['Edit', EDIT],
  ['Optimize & repair', OPTIMIZE],
  ['Protect', PROTECT],
  ['Export a PDF', EXPORT],
] as [StepGroup, string[]][])
  for (const id of ids) {
    const def = toolStepDef(id, group, {
      ...(group === 'Export a PDF' ? { finish: 'export' as const } : {}),
      ...EXTRA[id],
    });
    if (def) registerStep(def);
  }

/* Markdown to PDF: Paperwing's own tool (its renderer and its PDF) ----- */

registerStep({
  id: 'markdown-to-pdf',
  label: getTool('markdown-to-pdf')?.name ?? 'Markdown to PDF',
  desc: 'Turn Markdown files into PDFs.',
  group: 'Create a PDF',
  icon: getTool('markdown-to-pdf')?.icon ?? 'markdown-logo',
  color: getTool('markdown-to-pdf')?.color ?? '#e5322d',
  converts: '.md,.markdown',
  // (its options, as the tool's panel: the preset and four switches)
  spec: MARKDOWN_SPEC,
  async run(ctx, [file], values) {
    const { createRenderer, makePdf } =
      await import('../tools/custom/markdown-to-pdf-render');
    ctx.progress('Making the PDF…');
    const renderer = await createRenderer();
    const { preset, options } = markdownOptions(values);
    renderer.configure(preset, options);
    const frag = await renderer.render(await file.text());
    const box = document.createElement('div');
    if (frag) box.append(frag);
    const data = await makePdf(renderer.styledHtml(box.innerHTML));
    const name = file.name.replace(/\.(md|markdown)$/i, '') + '.pdf';
    return {
      pdfs: [new File([wholeBuffer(data)], name, { type: 'application/pdf' })],
      files: [],
      messages: [],
    };
  },
});

/* The Workflow Builder's own nodes ------------------------------------ */

/** Runs a node of the Workflow Builder on the file, in its page */
function nodeStep(
  node: string,
  def: Omit<StepDef, 'run'>,
  toControls: (v: Values) => Record<string, unknown>
): StepDef {
  return {
    ...def,
    async run(ctx, files, values) {
      const engine = await ctx.engine(hrefOf('pdf-workflow'));
      ctx.progress(`${def.label}…`);
      const v = { ...(def.spec ? defaults(def.spec) : {}), ...values };
      const made = await engine.node(node, toControls(v), files, {
        // (the page's words while it says any, the step's own between)
        onProgress: (p) => ctx.progress(p.text || `${def.label}…`, p.percent),
      });
      const { pdfs, others } = await toolOutputs(made);
      if (def.finish === 'export') {
        const base = files[0].name.replace(/\.pdf$/i, '');
        return {
          pdfs: [],
          files: [...pdfs, ...others].map((f) =>
            asFile(f.blob, f.name === 'images.zip' ? `${base}.zip` : f.name)
          ),
          messages: [],
        };
      }
      if (!pdfs.length) throw new Error('The step made no PDF');
      return {
        pdfs: pdfs.map((p, i) =>
          asFile(p.blob, pdfs.length === 1 ? files[0].name : p.name || `${i}`)
        ),
        files: others.map((f) => asFile(f.blob, f.name)),
        messages: [],
      };
    },
  };
}

const num = (
  key: string,
  label: string,
  def: number,
  min: number,
  max: number,
  unit?: string,
  when?: (v: Values) => boolean
): Field => ({
  kind: 'number',
  key,
  label,
  default: def,
  min,
  max,
  step: 1,
  unit,
  bento: key,
  when,
});

const REDACT_SPEC = defineTool({
  id: 'redact-node',
  groups: [
    {
      fields: [
        {
          kind: 'segmented',
          key: 'redactMode',
          label: 'Redact',
          default: 'text',
          options: [
            { value: 'text', label: 'Text' },
            { value: 'area', label: 'An area' },
          ],
          bento: 'redactMode',
        },
        {
          kind: 'text',
          key: 'text',
          label: 'Text to remove',
          hint: 'Every place it appears, on every page.',
          default: '',
          placeholder: 'Words to find',
          bento: 'text',
          when: (v) => v.redactMode !== 'area',
        },
        num(
          'x0',
          'From the left',
          0,
          0,
          14400,
          'pt',
          (v) => v.redactMode === 'area'
        ),
        num(
          'y0',
          'From the top',
          0,
          0,
          14400,
          'pt',
          (v) => v.redactMode === 'area'
        ),
        num(
          'x1',
          'To the left edge at',
          200,
          0,
          14400,
          'pt',
          (v) => v.redactMode === 'area'
        ),
        num(
          'y1',
          'To the top edge at',
          50,
          0,
          14400,
          'pt',
          (v) => v.redactMode === 'area'
        ),
        {
          kind: 'color',
          key: 'fillColor',
          label: 'Fill colour',
          default: '#000000',
          bento: 'fillColor',
        },
      ],
    },
  ],
  action: { label: 'Redact', busy: 'Redacting…', bento: 'run' },
  result: 'apply',
  done: '',
  ignore: {},
});

registerStep(
  nodeStep(
    'RedactNode',
    {
      id: 'redact-text',
      label: 'Redact text or an area',
      desc: 'Remove a word or an area from every page, for good.',
      group: 'Protect',
      icon: 'eraser',
      color: '#d6336c',
      spec: REDACT_SPEC,
    },
    (v) => ({
      redactMode: v.redactMode === 'area' ? 'area' : 'text',
      text: String(v.text ?? ''),
      x0: Number(v.x0),
      y0: Number(v.y0),
      x1: Number(v.x1),
      y1: Number(v.y1),
      fillColor: String(v.fillColor ?? '#000000'),
    })
  )
);

const CROP_SPEC = defineTool({
  id: 'crop-node',
  groups: [
    {
      title: 'Margins to remove',
      fields: [
        num('top', 'Top', 0, 0, 14400, 'pt'),
        num('bottom', 'Bottom', 0, 0, 14400, 'pt'),
        num('left', 'Left', 0, 0, 14400, 'pt'),
        num('right', 'Right', 0, 0, 14400, 'pt'),
      ],
    },
  ],
  action: { label: 'Crop', busy: 'Cropping…', bento: 'run' },
  result: 'apply',
  done: '',
  ignore: {},
});

registerStep(
  nodeStep(
    'CropNode',
    {
      id: 'crop-margins',
      label: 'Crop margins',
      desc: 'Trim the same margins off every page (72 pt is an inch).',
      group: 'Organize pages',
      icon: 'crop',
      color: '#2d9d78',
      spec: CROP_SPEC,
    },
    (v) => ({
      top: Number(v.top),
      bottom: Number(v.bottom),
      left: Number(v.left),
      right: Number(v.right),
    })
  )
);

const IMAGES_SPEC = defineTool({
  id: 'images-node',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'format',
          label: 'Format',
          default: 'jpg',
          options: [
            { value: 'jpg', label: 'JPG' },
            { value: 'png', label: 'PNG' },
            { value: 'webp', label: 'WebP' },
            { value: 'svg', label: 'SVG' },
          ],
          bento: 'format',
        },
        {
          kind: 'range',
          key: 'quality',
          label: 'Image quality',
          default: 90,
          min: 10,
          max: 100,
          step: 1,
          unit: '%',
          bento: 'quality',
          when: (v) => v.format === 'jpg' || v.format === 'webp',
        },
        num(
          'dpi',
          'Resolution',
          150,
          72,
          600,
          'DPI',
          (v) => v.format !== 'svg'
        ),
      ],
    },
  ],
  action: { label: 'Save as images', busy: 'Saving images…', bento: 'run' },
  result: 'files',
  done: '',
  ignore: {},
});

registerStep(
  nodeStep(
    'PdfToImagesNode',
    {
      id: 'pdf-to-images',
      label: 'PDF to images',
      desc: 'Every page as an image, at the resolution you choose (in a ZIP).',
      group: 'Export a PDF',
      icon: 'file-image',
      color: '#12805c',
      spec: IMAGES_SPEC,
      finish: 'export',
    },
    (v) => ({
      format: String(v.format ?? 'jpg'),
      quality: Number(v.quality),
      dpi: Number(v.dpi),
    })
  )
);

/* Unlock, in a batch ---------------------------------------------------- */

/** The PDF is encrypted: an open password, or only an owner password that
 *  limits printing and copying (its /Encrypt is in the trailer, at the
 *  end, or near the start in a file saved for fast web view) */
export function isEncrypted(bytes: Uint8Array): boolean {
  const n = 256 * 1024;
  const look = (b: Uint8Array) => {
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000)
      s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return s.includes('/Encrypt');
  };
  return bytes.length <= 2 * n
    ? look(bytes)
    : look(bytes.subarray(0, n)) || look(bytes.subarray(bytes.length - n));
}

// The run has already opened each locked file with the password given
// (this step's own is tried first: runner.ts), so what reaches the step
// opens without one; but it may still be encrypted with an owner password
// (printing or copying limited). That's taken off too, with the password
// given, else none (an owner-only file's open password is blank). A file
// that isn't encrypted passes as it is, so a folder of mixed files works.
{
  const unlock = steps.get('unlock-pdf');
  if (unlock)
    registerStep({
      ...unlock,
      desc: 'Save files without their passwords (and without limits on printing or copying).',
      async run(ctx, [file], values) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!isEncrypted(bytes))
          return { pdfs: [file], files: [], messages: [] };
        ctx.progress('Removing the password…');
        // (qpdf first, as Combine files does: CoherentPDF's copy of an
        // AES-256 file keeps lengths qpdf-based steps after this refuse)
        const { unlockPdf } = await import('../tools/custom/merge-pdf-unlock');
        const given = String(values.password ?? '');
        let out: ArrayBuffer | null = null;
        for (const pw of given ? [given, ''] : ['']) {
          out =
            (await unlockPdf(wholeBuffer(bytes), pw).catch((): null => null))
              ?.bytes ?? null;
          if (out) break;
        }
        if (!out) throw new Error('The password isn’t right for this file.');
        return {
          pdfs: [
            new File([out], file.name, {
              type: 'application/pdf',
            }),
          ],
          files: [],
          messages: [],
        };
      },
    });
}

// Combine files: as the tool's own panel combines them (its merge worker,
// in this window), not through BentoPDF's page, whose list fills in while
// it checks each file for a password and may be empty still when pressed
// (6 files or more: "No files or pages selected to merge")
{
  const merge = steps.get('merge-pdf');
  if (merge)
    registerStep({
      ...merge,
      async run(ctx, files, values) {
        ctx.progress('Combining…');
        const { WasmProvider } = await import('../../js/utils/wasm-provider');
        const base = WasmProvider.isConfigured('cpdf')
          ? WasmProvider.getUrl('cpdf')
          : undefined;
        if (!base)
          throw new Error('CoherentPDF isn’t set up (see Engine settings)');
        const cpdfUrl =
          (base.endsWith('/') ? base : `${base}/`) +
          'coherentpdf.browser.min.js';
        const named = await Promise.all(
          files.map(async (f, i) => ({
            name: `${i}_${f.name}`,
            data: await f.arrayBuffer(),
          }))
        );
        const out = await mergeInWorker({
          command: 'merge',
          files: named,
          jobs: named.map((f) => ({ fileName: f.name, rangeType: 'all' })),
          cpdfUrl,
          retainPageLabels: values.retainLabels === true,
          removeDuplicateFonts: values.removeDuplicateFonts === true,
        });
        return {
          pdfs: [new File([out], 'Combined.pdf', { type: 'application/pdf' })],
          files: [],
          messages: [],
        };
      },
    });
}

/** One merge in a worker of its own (gone when it's done) */
function mergeInWorker(message: MergeMessage): Promise<ArrayBuffer> {
  const worker = new Worker(
    import.meta.env.BASE_URL + 'workers/merge.worker.js'
  );
  return new Promise<ArrayBuffer>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<MergeResponse>) => {
      if (e.data.status === 'success') resolve(e.data.pdfBytes);
      else reject(new Error(workerReason(e.data.message)));
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      reject(new Error(e.message || 'the merge worker stopped'));
    };
    worker.postMessage(
      message,
      message.files.map((f) => f.data)
    );
  }).finally(() => worker.terminate());
}

/* Convert to PDF: whatever the file is ---------------------------------- */

{
  const types = new Set<string>();
  for (const def of steps.values())
    for (const a of (def.converts ?? '').split(','))
      if (a.trim()) types.add(a.trim().toLowerCase());
  registerStep({
    id: 'convert-to-pdf',
    label: 'Convert to PDF',
    desc: 'Make a PDF of each file that isn’t one: Word, Excel, PowerPoint, images, text and more. PDFs pass by.',
    group: 'Create a PDF',
    icon: getTool('word-to-pdf')?.icon ?? 'file-pdf',
    color: getTool('word-to-pdf')?.color ?? '#e5322d',
    converts: [...types].join(','),
    // (each file by the converter for its type, with its usual options)
    async run(ctx, [file]) {
      const def = converterFor(file.name);
      if (!def)
        throw new Error(`Paperwing can't make a PDF from ${file.name}.`);
      return def.run(ctx, [file], {});
    },
  });
}

/** The converter for a file nothing in the action converts
 *  (whatever it's given is converted), else undefined */
export function converterFor(name: string): StepDef | undefined {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return undefined;
  for (const def of steps.values()) {
    if (!def.converts) continue;
    if (def.id === 'image-to-pdf' || def.id === 'convert-to-pdf') continue;
    if (accepts(def.converts, name)) return def;
  }
  return steps.get('image-to-pdf') &&
    accepts(steps.get('image-to-pdf')!.converts ?? '', name)
    ? steps.get('image-to-pdf')
    : undefined;
}

/** A file fits an <input accept> list ('.docx,.doc', 'image/*') */
export function accepts(accept: string, name: string, type = ''): boolean {
  const ext = `.${(name.split('.').pop() || '').toLowerCase()}`;
  return accept
    .split(',')
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .some((a) =>
      a.startsWith('.')
        ? a === ext
        : a.endsWith('/*')
          ? type.startsWith(a.slice(0, -1)) ||
            /\.(jpe?g|png|webp|gif|bmp|tiff?|heic|heif|svg|psd)$/i.test(name)
          : a === type
    );
}

/** Every file type some step takes (the file pickers' accept) */
export function acceptedTypes(): string {
  const all = new Set<string>(['.pdf']);
  for (const def of steps.values())
    for (const a of (def.converts ?? '').split(','))
      if (a.trim().startsWith('.')) all.add(a.trim().toLowerCase());
  for (const x of ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff'])
    all.add(x);
  return [...all].join(',');
}
