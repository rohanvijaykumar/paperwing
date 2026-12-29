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
 *  or a function giving several controls their values. A function may give
 *  a list instead: each is set in turn, with a pause after each (press Add
 *  rule three times, then fill the cards). */
export type BentoMap =
  | string
  | ((value: unknown, all: Values) => Values | Values[]);

export interface Choice {
  value: string;
  label: string;
  /** The heading it's listed under (a select's option groups: "A series") */
  group?: string;
}

/** What computed text and limits know of the open document */
export interface DocContext {
  /** Its page count (0 with no document) */
  pageCount: number;
  /** How many top-level bookmarks it has (undefined: not known yet) */
  bookmarks?: number;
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
  /** Shown, but can't be changed while this says so (a preset's own
   *  template or characters, as BentoPDF shows them) */
  readOnly?: (v: Values) => boolean;
  /** About the document that's open (what happens to its pages after):
   *  batch actions, which work on files, leave it out */
  openOnly?: true;
  /** The page may not have this control (the desktop app's only): when
   *  it's missing, it's skipped instead of failing the run */
  optional?: boolean;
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
      /** Its maximum is the document's page count (as the page sets it) */
      maxPageCount?: boolean;
      /** A select field drawn inside this one's row as its unit, one
       *  control (Overlap with pt / in / mm). That field keeps its own key
       *  and bento; it isn't drawn on its own. */
      unitField?: string;
      /** A small button beside it giving a value worked out from the
       *  document (duplex's "Use half") */
      reset?: { label: string; value: (ctx: DocContext) => number };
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
      /** What the open document and the picked file are to the tool, shown
       *  in their rows (Overlay: ['Base', 'Overlay']) */
      roles?: [string, string];
      /** The page's rows for the files it has read (Bates numbering's
       *  list): a batch waits for one per file before pressing the
       *  button, as the page reads them one by one */
      loaded?: string;
    })
  /** A date and time, as BentoPDF's datetime-local inputs give it
   *  ('2026-12-04T09:30'; blank for none) */
  | (Base & { kind: 'datetime'; default: string })
  /** Read-only text in the panel (a note BentoPDF shows). Its words are
   *  the label, or worked out from the values and the document (`text`),
   *  or read from the hidden page as the options change (`live`: a
   *  selector; BentoPDF's own summary or warning). Hidden while empty. */
  | (Base & {
      kind: 'note';
      default: '';
      text?: (v: Values, ctx: DocContext) => string;
      live?: string;
    })
  /**
   * Any number of the same set of fields (BentoPDF's rule cards, its
   * custom metadata rows): its value is a list of rows, each a Values of
   * `fields`. Its bento function gets the whole list.
   */
  | (Base & {
      kind: 'repeat';
      /** One row's fields (keys within the row; their own `bento` is
       *  unused: the repeat's bento places them) */
      fields: Field[];
      default: Values[];
      /** Fewest rows (the remove button is disabled at it) */
      min?: number;
      /** A row's title, numbered ("Rule" → "Rule 1"); none when compact */
      item?: string;
      /** The add button's words ("Add a rule") */
      add: string;
      /** Each row is one line of controls without labels (key and value) */
      compact?: boolean;
      /** With fromPage: where the page keeps its rows, read as the tool
       *  opens. `each` selects every row; `fields` gives each row field's
       *  control inside a row (a selector). */
      rows?: { each: string; fields: Record<string, string> };
    })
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

/** What a done toast knows of the run */
export interface DoneInfo {
  /** What the tool said ("Booklet created with 6 sheets!") */
  messages: { title: string; text: string; kind: string }[];
  /** The open document's page count before the run */
  pageCount: number;
  /** How many files it made */
  files: number;
}

export interface ToolSpec {
  id: string;
  /** Why the tool can't run on this document now (a notice in the panel,
   *  and the button waits), or null when it can */
  blocked?: (ctx: DocContext) => string | null;
  /** What it works on: the open document (the default), or nothing, for a
   *  tool that starts empty and takes its files from a 'files' field
   *  (converters to PDF) */
  input?: 'doc' | 'none';
  groups: Group[];
  action: {
    /** The button's words (or words that follow the options: "Apply
     *  underlay") */
    /** (worked out from the values, and the document: "Delete 4 pages") */
    label: string | ((v: Values, ctx: DocContext) => string);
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
    /** 'copy': what the page puts on the clipboard is copied by the app
     *  (the hidden page can't reach the clipboard) */
    result: 'files' | 'info' | 'copy';
    /** For 'info': the page's element holding it */
    info?: string;
    /** Its toast once done (else the tool's) */
    done?: string;
  }[];
  /** A status line the page writes instead of alerting (its errors) */
  status?: string;
  /** Pages (0-based) that leave the open document once the files made of
   *  them are saved (Extract pages ▸ Delete the pages afterwards) */
  removes?: (v: Values, ctx: DocContext) => number[];
  /** Runs as soon as it opens (a tool that only shows something) */
  runOnOpen?: boolean;
  /** Fields whose change runs it again once it has run, as its page does
   *  (Validate signatures checks again when the trusted certificate or
   *  the system trust box changes) */
  rerunOn?: string[];
  /** What it shows on the open document's pages while it's open, before
   *  it's applied (PLACEMENT "On page: live preview"); see preview.ts */
  preview?: ToolPreview;
  /** What becomes of the result: one kind, or one for these values
   *  (duplex: the document reordered, or documents in new tabs) */
  result: ResultKind | ((v: Values) => ResultKind);
  /** The toast once it's done (apply: with Undo); a function words it
   *  from the values and the run ("Posterized 3 pages into 6") */
  done: string | ((v: Values, run: DoneInfo) => string);
  /** The page's controls deliberately not drawn, with why: the file input
   *  the shell fills, the alert's OK, its own Download… */
  ignore: Record<string, string>;
  /** Information the tool shows in its page after a run, read back and
   *  shown in the panel: the page's element holding it. With result
   *  'info' it's the result; with another, it's shown beside it (deskew's
   *  angles, OCR's text). */
  info?: string;
  /** The info is text (a text box's value): shown as text with Copy and
   *  Save as…, under this title, saved as `<document>.<ext>` */
  infoText?: { title: string; ext: string; type: string };
  /** What the tool shows, in Paperwing's words (each text, trimmed) */
  infoWords?: (text: string) => string;
  /** What the tool shows has a wide table: one card per row */
  infoTableCards?: boolean;
  /** What the tool shows pairs labels with values: shown side by side */
  infoRows?: boolean;
  /**
   * Fields that follow each other, as BentoPDF's do: called when a value
   * changes (with its key), and once as the panel opens (null). Gives the
   * other values that change with it (a compression level fills its
   * switches; editing a switch moves the level to its preset or Custom).
   */
  link?: (changed: string | null, v: Values) => Values | void;
  /** Parts of the page drawn only once scrolled to (lazy thumbnails) that
   *  these values need: selectors of the placeholders, drawn first */
  reveal?: (v: Values) => string[];
  /**
   * Settings each page keeps its own of, as BentoPDF's per-page mode
   * (watermark with "Apply to all pages" off). While `when` says so, the
   * panel's `keys` follow the page shown in Paperwing's viewer, and the run
   * shows each page in the hidden page (`nav`, its page box, set to the
   * page's number) and sets that page's values there.
   */
  perPage?: {
    when: (v: Values) => boolean;
    keys: string[];
    nav: string;
  };
  /** Before the button: values the page needs set first, in order, with a
   *  pause after each (a choice that makes other controls appear) */
  sequence?: string[];
  /**
   * Work the app does before the page runs, with what it shouldn't see (a
   * custom timestamp server's login goes to the app, never to the page).
   * `error` stops the run and is said instead; `note` is said beside it.
   */
  prepare?: (v: Values) => Promise<{ error?: string | null; note?: string }>;
  /** A failed run in better words, for these values (null: as it is) */
  explain?: (v: Values) => Promise<string | null>;
}

/** Two values the same: lists item by item (files by identity), the rest
 *  as they are */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

/**
 * The steps for a per-page run (spec.perPage): page 1's values with the
 * rest of the options (turning "Apply to all pages" off copies them to
 * every page, as on BentoPDF's page), then for each page whose settings
 * differ, its page shown and its own values set. Pages are 1-based.
 */
export function perPageSteps(
  spec: ToolSpec,
  values: Values,
  pages: Map<number, Values>
): Values[] {
  const per = spec.perPage;
  if (!per) return bentoSteps(spec, values);
  const first = pages.get(1) ?? {};
  const steps = bentoSteps(spec, { ...values, ...first });
  const own: ToolSpec = {
    ...spec,
    groups: [
      { fields: fieldsOf(spec).filter((f) => per.keys.includes(f.key)) },
    ],
  };
  for (const [page, v] of [...pages].sort((a, b) => a[0] - b[0])) {
    if (page === 1 || per.keys.every((k) => sameValue(v[k], first[k])))
      continue;
    steps.push(
      { [per.nav]: page },
      ...bentoSteps(own, { ...values, ...v }).filter(
        (s) => Object.keys(s).length
      )
    );
  }
  return steps;
}

export function defineTool(spec: ToolSpec): ToolSpec {
  return spec;
}

/** The button's words for these values */
export function actionLabel(
  spec: ToolSpec,
  v: Values,
  ctx: DocContext = { pageCount: 0 }
): string {
  const l = spec.action.label;
  return typeof l === 'function' ? l(v, ctx) : l;
}

/** What becomes of the result for these values */
export function resultOf(spec: ToolSpec, v: Values): ResultKind {
  return typeof spec.result === 'function' ? spec.result(v) : spec.result;
}

/** The done toast for these values and this run */
export function doneText(spec: ToolSpec, v: Values, run: DoneInfo): string {
  return typeof spec.done === 'function' ? spec.done(v, run) : spec.done;
}

/** Every field of a spec */
export function fieldsOf(spec: ToolSpec): Field[] {
  return spec.groups.flatMap((g) => g.fields);
}

/** A repeat field's new row: its fields' defaults */
export function rowDefaults(f: Extract<Field, { kind: 'repeat' }>): Values {
  return Object.fromEntries(f.fields.map((x) => [x.key, x.default]));
}

/** The defaults, as values (files start empty) */
export function defaults(spec: ToolSpec): Values {
  return Object.fromEntries(
    fieldsOf(spec).map((f): [string, unknown] => [
      f.key,
      f.kind === 'files'
        ? []
        : f.kind === 'repeat'
          ? f.default.map((r) => ({ ...r }))
          : f.default,
    ])
  );
}

/** One field's settings on the page: one step, or several in turn */
function mapped(f: Field, values: Values): Values[] {
  if (!f.bento || (f.when && !f.when(values))) return [];
  const v = values[f.key] ?? f.default;
  if (typeof f.bento === 'string') return [{ [f.bento]: v }];
  const out = f.bento(v, values);
  return Array.isArray(out) ? out : [out];
}

/** What to set on the page for these values (fields that aren't shown
 *  aren't sent: the page keeps its own default), all at once */
export function bentoValues(spec: ToolSpec, values: Values): Values {
  return Object.assign(
    {},
    ...fieldsOf(spec).flatMap((f) => mapped(f, values))
  ) as Values;
}

/** The values in the order they're set: each of the spec's `sequence`
 *  fields alone first (the page draws more options for it), then the
 *  steps of a field that gives several (each alone), then the rest */
export function bentoSteps(spec: ToolSpec, values: Values): Values[] {
  const first = spec.sequence ?? [];
  const all = fieldsOf(spec);
  const steps: Values[] = [];
  for (const key of first) {
    const f = all.find((x) => x.key === key);
    if (f) steps.push(...mapped(f, values));
  }
  const rest: Values = {};
  for (const f of all) {
    if (first.includes(f.key)) continue;
    const m = mapped(f, values);
    if (m.length > 1) steps.push(...m);
    else Object.assign(rest, m[0]);
  }
  return [...steps.filter((v) => Object.keys(v).length), rest];
}

/** Keys the page may not have (optional fields): skipped when missing */
export function optionalKeys(spec: ToolSpec, values: Values): string[] {
  return fieldsOf(spec)
    .filter((f) => f.optional)
    .flatMap((f) => mapped(f, values).flatMap((s) => Object.keys(s)));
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
  // (what the tool shows, read back after a run: OCR's text box)
  if (spec.info) keys.add(spec.info);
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
        : f.kind === 'repeat'
          ? // (as it starts, and with two more rows)
            [f.default, [...f.default, rowDefaults(f), rowDefaults(f)]]
          : 'options' in f
            ? f.options.map((o) => o.value)
            : [f.default, !f.default];
    for (const t of tries) {
      const out = f.bento(t, all);
      for (const step of Array.isArray(out) ? out : [out])
        for (const k of Object.keys(step)) keys.add(k);
    }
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
  /** The open document's name (Bates' [FILENAME]) */
  docName(): string;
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
