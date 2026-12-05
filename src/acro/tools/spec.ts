/**
 * Native tools: each BentoPDF tool described once, and drawn by Paperwing
 * (panel.ts) with its own controls. The tool's page still does the work,
 * hidden (engine.ts): every field says which of the page's controls it sets.
 *
 * Rules (review/tool-audit/RULES.md): what BentoPDF does is kept exactly;
 * only the look changes. Every control on a tool's page is either mapped
 * here or listed in `ignore` with the reason (tests check both).
 */

export type Values = Record<string, unknown>;

/** How a field reaches the page: a control's key ('#id' or 'name=value'),
 *  or a function giving several controls their values */
export type BentoMap = string | ((value: unknown, all: Values) => Values);

export interface Choice {
  value: string;
  label: string;
}

interface Base {
  key: string;
  label: string;
  hint?: string;
  bento?: BentoMap;
  /** Shown (and sent) only when this says so */
  when?: (v: Values) => boolean;
  /** Not kept for next time (something private, or about one document) */
  remember?: false;
  /** Its first value is what the page shows once it has the document (the
   *  document's title, its current permissions…): read from the page when
   *  the tool opens, and never remembered */
  fromPage?: boolean;
  /** The button waits until this is filled in (a blank range would mean
   *  something else to the page) */
  required?: boolean;
}

export type Field =
  | (Base & { kind: 'select'; options: Choice[]; default: string })
  | (Base & { kind: 'segmented'; options: Choice[]; default: string })
  | (Base & {
      kind: 'number';
      default: number;
      min?: number;
      max?: number;
      step?: number;
      unit?: string;
    })
  | (Base & {
      kind: 'range';
      default: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
    })
  | (Base & {
      kind: 'text' | 'textarea' | 'password';
      default: string;
      placeholder?: string;
    })
  | (Base & { kind: 'checkbox'; default: boolean })
  | (Base & { kind: 'color'; default: string })
  /** A page range: blank is every page */
  | (Base & { kind: 'pages'; default: string })
  /** Files the tool needs besides the open document (or, for a tool that
   *  starts empty, all its files). Not remembered between uses. */
  | (Base & {
      kind: 'files';
      default: [];
      /** File types, as an <input accept> ('.pdf', 'image/*', '.docx,.doc') */
      accept: string;
      multiple: boolean;
      /** Fewest needed before the button works (counting the open
       *  document when it's in the list) */
      min?: number;
      /** The open document is the list's first row and can be moved, as in
       *  BentoPDF, where it's just another file (Merge, Alternate & mix) */
      includeDoc?: boolean;
      /** The files can be put in order (their order matters) */
      order?: boolean;
    })
  /** Read-only text in the panel (a note BentoPDF shows) */
  | (Base & { kind: 'note'; default: '' })
  /** Several choices at once, as a list of checkboxes (searchable when
   *  long): OCR's languages. Its value is the chosen values. */
  | (Base & { kind: 'multi'; options: Choice[]; default: string[] });

export interface Group {
  title?: string;
  /** Under "More options", closed at first */
  more?: boolean;
  fields: Field[];
}

/** What becomes of what the tool makes */
export type ResultKind =
  /** Replaces the open document (Ctrl+Z undoes it) */
  | 'apply'
  /** Opens in a new tab */
  | 'tab'
  /** Saved to a folder */
  | 'files'
  /** Shown in the panel */
  | 'info';

export interface ToolSpec {
  id: string;
  /** What it works on: the open document (the default), or nothing, for a
   *  tool that starts empty and takes its files from a 'files' field
   *  (converters to PDF) */
  input?: 'doc' | 'none';
  groups: Group[];
  action: {
    /** The button's words (or words that follow the options: "Apply
     *  underlay") */
    label: string | ((v: Values) => string);
    /** Said in the button while it works ("Adding page numbers…") */
    busy: string;
    /** The page's button that does it */
    bento: string;
    /** The page's buttons pressed first, each once the page is quiet
     *  again (Generate preview, then Create) */
    before?: string[];
    /** A second button the page shows once the work is done, pressed to
     *  get the result (OCR's "Download searchable PDF") */
    then?: string;
  };
  /** Other things the tool does with the same options (Save as CSV,
   *  Copy as JSON): quieter buttons above the main one */
  extra?: {
    label: string;
    busy: string;
    bento: string;
    result: 'files' | 'info';
    /** For 'info': the page's element holding it */
    info?: string;
  }[];
  /** A status line the page writes instead of alerting (its errors) */
  status?: string;
  /** Runs as soon as it opens (a tool that only shows something) */
  runOnOpen?: boolean;
  /** What it shows on the open document's pages while it's open, before
   *  it's applied (PLACEMENT "On page: live preview"); see preview.ts */
  preview?: ToolPreview;
  result: ResultKind;
  /** The toast once it's done (apply: with Undo) */
  done: string;
  /** The page's controls deliberately not drawn, with why: the file input
   *  the shell fills, the alert's OK, its own Download… */
  ignore: Record<string, string>;
  /** Information the tool shows in its page after a run, read back and
   *  shown in the panel (result 'info'): the page's element holding it */
  info?: string;
  /** Before the button: values the page needs set first, in order, with a
   *  pause after each (a choice that makes other controls appear) */
  sequence?: string[];
}

export function defineTool(spec: ToolSpec): ToolSpec {
  return spec;
}

/** The button's words for these values */
export function actionLabel(spec: ToolSpec, v: Values): string {
  const l = spec.action.label;
  return typeof l === 'function' ? l(v) : l;
}

/** Every field of a spec */
export function fieldsOf(spec: ToolSpec): Field[] {
  return spec.groups.flatMap((g) => g.fields);
}

/** The defaults, as values (files start empty) */
export function defaults(spec: ToolSpec): Values {
  return Object.fromEntries(
    fieldsOf(spec).map((f): [string, unknown] => [
      f.key,
      f.kind === 'files' ? [] : f.default,
    ])
  );
}

/** What to set on the page for these values (fields that aren't shown
 *  aren't sent: the page keeps its own default) */
export function bentoValues(spec: ToolSpec, values: Values): Values {
  const out: Values = {};
  for (const f of fieldsOf(spec)) {
    if (!f.bento || (f.when && !f.when(values))) continue;
    const v = values[f.key] ?? f.default;
    if (typeof f.bento === 'string') out[f.bento] = v;
    else Object.assign(out, f.bento(v, values));
  }
  return out;
}

/** The values in the order they're set: each of the spec's `sequence`
 *  fields alone first (the page draws more options for it), then the rest */
export function bentoSteps(spec: ToolSpec, values: Values): Values[] {
  const first = spec.sequence ?? [];
  const steps = first.map((key) =>
    bentoValues(
      {
        ...spec,
        groups: [{ fields: fieldsOf(spec).filter((f) => f.key === key) }],
      },
      values
    )
  );
  const rest = bentoValues(
    {
      ...spec,
      groups: [
        { fields: fieldsOf(spec).filter((f) => !first.includes(f.key)) },
      ],
    },
    values
  );
  return [...steps.filter((v) => Object.keys(v).length), rest];
}

/** The open document isn't loaded on its own when it's a row of a file
 *  list, or when the tool starts empty */
export function loadsDoc(spec: ToolSpec): boolean {
  return (
    spec.input !== 'none' &&
    !fieldsOf(spec).some((f) => f.kind === 'files' && f.includeDoc)
  );
}

/** Every page control a spec accounts for (mapped or ignored), for the
 *  coverage test. Functions are asked with each choice to see what they set. */
export function coveredKeys(spec: ToolSpec): Set<string> {
  const keys = new Set<string>(Object.keys(spec.ignore));
  keys.add(spec.action.bento);
  for (const b of spec.action.before ?? []) keys.add(b);
  if (spec.action.then) keys.add(spec.action.then);
  for (const x of spec.extra ?? []) keys.add(x.bento);
  const all = defaults(spec);
  for (const f of fieldsOf(spec)) {
    if (!f.bento) continue;
    if (typeof f.bento === 'string') {
      keys.add(f.bento);
      continue;
    }
    const tries: unknown[] =
      f.kind === 'multi'
        ? [f.options.map((o) => o.value)]
        : 'options' in f
          ? f.options.map((o) => o.value)
          : [f.default, !f.default];
    for (const t of tries)
      for (const k of Object.keys(f.bento(t, all))) keys.add(k);
  }
  return keys;
}

/** The document a preview is drawn on */
export interface PreviewContext {
  pageCount: number;
  /** 1-based */
  currentPage: number;
  /** Each page's size in PDF points, unrotated */
  pageSizes: { width: number; height: number }[];
  /** Changes options from the page (dragging a watermark writes its
   *  position; resizing it, its size): the panel shows them and the
   *  preview is drawn again */
  setValues(v: Values): void;
}

/**
 * A tool's live preview. Each page shown gets a layer the size of the page
 * (unrotated), where 1 PDF point is `page.scale` px, measured from the
 * page's top left. It's drawn again as the options change, the page shown
 * changes, and the pages scroll or zoom.
 */
export interface ToolPreview {
  /** Whether this page (0-based) shows it; default: every page */
  pages?: (v: Values, index: number, ctx: PreviewContext) => boolean;
  /** A CSS backdrop-filter over the page (greyscale, invert, colours) */
  filter?: (v: Values, ctx: PreviewContext) => string | null;
  /** A colour multiplied over the page: white becomes it, black stays
   *  (a background colour) */
  tint?: (v: Values, ctx: PreviewContext) => string | null;
  /** Draws on the page's layer (absolutely placed elements, SVG…) */
  draw?: (
    page: import('./page-overlay').OverlayPage,
    v: Values,
    ctx: PreviewContext
  ) => void;
  /** Styles for what draw() makes (the pages are in the viewer's shadow
   *  root: the app's styles don't reach, its tokens do) */
  css?: string;
}
