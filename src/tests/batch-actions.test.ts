// Batch actions (src/acro/batch/): the action model (saving, checking,
// export and import, versions), the step registry (every Workflow Builder
// node has a step; what's saved and what's asked each run), file naming,
// and the runner (files one by one, a step on all of them, passwords,
// failures, Stop) with steps that don't need a tool page
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ActionFileError,
  FORMAT,
  VERSION,
  check,
  copyAction,
  exportAction,
  freeActionName,
  importAction,
  instructionStep,
  loadActions,
  moveStep,
  newAction,
  readAction,
  saveActions,
  toolStep,
  type BatchAction,
} from '../acro/batch/model';
import {
  acceptedTypes,
  askedFields,
  batchFilesField,
  catalog,
  cleanValues,
  converterFor,
  editSpec,
  registerStep,
  runSpec,
  stepDef,
  allSteps,
  accepts,
  isEncrypted,
  type StepDef,
} from '../acro/batch/steps';
import { builtInActions } from '../acro/batch/builtins';
import {
  RunNames,
  cleanName,
  folderOf,
  numbered,
  outputName,
  overwriteRisk,
  pathKey,
  splitName,
} from '../acro/batch/naming';
import {
  BatchRun,
  NO_LIMITS,
  NO_PASSWORD,
  STEP_STOPPED,
  endsProtected,
  matchNames,
  uniqueNames,
  type MadeFrom,
  type RunHooks,
} from '../acro/batch/runner';
import { confirmNote } from '../acro/batch/steps';
import { ZipWriter, crc32 } from '../acro/batch/zip';
import JSZip from 'jszip';
import { fieldsOf } from '../acro/tools/spec';
import { nativeSpec } from '../acro/tools/registry';

const pdf = (name: string, text = name) =>
  new File([`%PDF-1.7 ${text}`], name, { type: 'application/pdf' });

function action(steps: BatchAction['steps'], name = 'Test'): BatchAction {
  return { ...newAction(name), steps };
}

describe('the action model', () => {
  beforeEach(() => localStorage.clear());

  it('checks a name, steps, and finishing steps last', () => {
    expect(check(action([], ''), catalog).map((p) => p.message)).toEqual([
      'Give the action a name.',
      'Add at least one step.',
    ]);
    expect(check(action([toolStep('compress-pdf')]), catalog)).toEqual([]);
    // Protecting has to come last (the Workflow Builder's encrypt order)
    const late = check(
      action([toolStep('protect-pdf'), toolStep('compress-pdf')]),
      catalog
    );
    expect(late).toHaveLength(1);
    expect(late[0].step).toBe(1);
    expect(late[0].message).toMatch(/can't come after Protect PDF/);
    // A timestamp may follow a signature; nothing follows an export
    expect(
      check(
        action([toolStep('digital-sign-pdf'), toolStep('timestamp-pdf')]),
        catalog
      )
    ).toEqual([]);
    expect(
      check(
        action([toolStep('pdf-to-word'), toolStep('compress-pdf')]),
        catalog
      )
    ).toHaveLength(1);
    // Instructions don't count as steps, and may stand anywhere
    expect(
      check(action([toolStep('pdf-to-text'), instructionStep('Done')]), catalog)
    ).toEqual([]);
    expect(check(action([instructionStep('x')]), catalog)).toHaveLength(1);
  });

  it('says a step this version lacks, and a folder not chosen', () => {
    const a = action([toolStep('no-such-tool')]);
    a.output.saveTo = 'folder';
    const msgs = check(a, catalog).map((p) => p.message);
    expect(msgs[0]).toMatch(/isn't available/);
    expect(msgs[1]).toBe('Choose the folder to save the files in.');
  });

  it('keeps only what a step really has (no passwords, files or junk)', () => {
    const a = readAction(
      {
        name: '  Secure  ',
        steps: [
          {
            type: 'tool',
            tool: 'protect-pdf',
            values: { userPassword: 'secret', bogus: 1 },
            prompt: 'yes',
          },
          {
            type: 'tool',
            tool: 'compress-pdf',
            values: { level: 'not-a-level', imageQuality: 'high' },
          },
          { type: 'tool', tool: 'compress-pdf', values: { level: 'high' } },
          { type: 'instruction', text: 'Check the stamp', pause: false },
          'junk',
        ],
        output: { saveTo: 'nowhere', prefix: 7, suffix: '_x', overwrite: 1 },
      },
      catalog
    );
    expect(a.name).toBe('Secure');
    expect(a.steps).toHaveLength(4);
    const [protect, badCompress, compress, note] = a.steps;
    expect(protect.type === 'tool' && protect.values).toEqual({});
    expect(protect.type === 'tool' && protect.prompt).toBe(false);
    expect(badCompress.type === 'tool' && badCompress.values).toEqual({});
    expect(compress.type === 'tool' && compress.values).toEqual({
      level: 'high',
    });
    expect(note).toMatchObject({
      type: 'instruction',
      text: 'Check the stamp',
      pause: false,
    });
    expect(a.output).toMatchObject({
      saveTo: 'same',
      prefix: '',
      suffix: '_x',
      overwrite: false,
    });
  });

  it('exports and imports, as a new action without paths', () => {
    const a = action(
      [toolStep('compress-pdf', { level: 'high' }, true)],
      'Shrink'
    );
    a.description = 'Make them small';
    a.sources = {
      open: true,
      ask: false,
      files: ['C:/a.pdf'],
      folders: [{ path: 'C:/in', subfolders: false }],
    };
    a.output = {
      saveTo: 'folder',
      folder: 'C:/out',
      prefix: 'p_',
      suffix: '',
      overwrite: true,
      zip: true,
    };
    const text = exportAction(a);
    const data = JSON.parse(text);
    expect(data.format).toBe(FORMAT);
    expect(data.version).toBe(VERSION);
    expect(data.action.sources.files).toEqual([]);
    expect(data.action.output.folder).toBe('');
    const b = importAction(text, catalog);
    expect(b.id).not.toBe(a.id);
    expect(b.name).toBe('Shrink');
    expect(b.description).toBe('Make them small');
    expect(b.steps).toHaveLength(1);
    expect(b.steps[0]).toMatchObject({
      tool: 'compress-pdf',
      prompt: true,
      values: { level: 'high' },
    });
    // ("A specific folder" means nothing elsewhere: it asks)
    expect(b.output).toMatchObject({
      saveTo: 'ask',
      prefix: 'p_',
      overwrite: true,
      zip: true,
    });
    expect(b.sources.open).toBe(true);
  });

  it('refuses files that are not actions, newer versions and unknown steps', () => {
    const bad = (text: string) => () => importAction(text, catalog);
    expect(bad('not json')).toThrow(ActionFileError);
    expect(bad('{"format":"something-else","version":1}')).toThrow(
      /isn't a batch action/
    );
    expect(
      bad(JSON.stringify({ format: FORMAT, version: VERSION + 1, action: {} }))
    ).toThrow(/newer version/);
    expect(
      bad(JSON.stringify({ format: FORMAT, version: 1, action: { steps: [] } }))
    ).toThrow(/no name/);
    expect(
      bad(
        JSON.stringify({
          format: FORMAT,
          version: 1,
          action: {
            name: 'X',
            steps: [{ type: 'tool', tool: 'teleport-pdf' }],
          },
        })
      )
    ).toThrow(/doesn't have \(teleport-pdf\)/);
    expect(bad('x'.repeat(2 * 1024 * 1024))).toThrow(/too big/);
  });

  it('saves and loads actions, skipping built-in and broken ones', () => {
    const mine = action([toolStep('rotate-pdf')], 'Turn');
    saveActions([...builtInActions(), mine]);
    const stored = JSON.parse(localStorage.getItem('paperwing:batch-actions')!);
    expect(stored.version).toBe(VERSION);
    expect(stored.actions).toHaveLength(1);
    stored.actions.push({ name: '' }, 42);
    localStorage.setItem('paperwing:batch-actions', JSON.stringify(stored));
    const back = loadActions(catalog);
    expect(back.map((a) => a.name)).toEqual(['Turn']);
    expect(back[0].id).toBe(mine.id);
    localStorage.setItem('paperwing:batch-actions', '{oops');
    expect(loadActions(catalog)).toEqual([]);
  });

  it('names copies and new actions apart; moves steps', () => {
    const list = [action([], 'Print'), action([], 'Print (2)')];
    expect(freeActionName('Print', list)).toBe('Print (3)');
    expect(freeActionName('print', list, list[0].id)).toBe('print');
    const a = action([toolStep('rotate-pdf'), toolStep('compress-pdf')], 'A');
    const c = copyAction({ ...a, builtIn: true });
    expect(c.builtIn).toBeUndefined();
    expect(c.name).toBe('Copy of A');
    expect(c.steps[0].id).not.toBe(a.steps[0].id);
    const moved = moveStep(a.steps, 1, 0);
    expect(moved.map((s) => s.type === 'tool' && s.tool)).toEqual([
      'compress-pdf',
      'rotate-pdf',
    ]);
    expect(moveStep(a.steps, 5, 0)).toBe(a.steps);
  });

  it('built-in actions are made of steps Paperwing has, and are valid', () => {
    for (const a of builtInActions()) {
      expect(a.builtIn).toBe(true);
      expect(check(a, catalog), a.name).toEqual([]);
      for (const s of a.steps)
        if (s.type === 'tool')
          expect(s.values, `${a.name}: ${s.tool}`).toEqual(
            catalog.clean(s.tool, s.values)
          );
    }
  });

  it('built-in actions are jobs of several steps, each its own', () => {
    const list = builtInActions();
    expect(list.map((a) => a.id)).toEqual([
      'builtin:combine-numbered',
      'builtin:combine-scans-searchable',
      'builtin:send-confidential-copy',
      'builtin:draft-for-review',
      'builtin:prepare-for-court',
      'builtin:prepare-for-distribution',
      'builtin:archive-documents',
      'builtin:optimize-scanned-documents',
      'builtin:optimize-for-web',
      'builtin:publish-sensitive-information',
    ]);
    const tools = (a: BatchAction) =>
      a.steps.flatMap((s) => (s.type === 'tool' ? [s.tool] : []));
    for (const a of list) {
      // (a one-step job is the tool itself: no built-in action for it)
      expect(tools(a).length, a.name).toBeGreaterThanOrEqual(2);
      expect(new Set(a.steps.map((s) => s.id)).size, a.name).toBe(
        a.steps.length
      );
      expect(a.description.length, a.name).toBeGreaterThan(40);
    }
    // (no two do the same: names and step lists apart)
    expect(new Set(list.map((a) => a.name)).size).toBe(list.length);
    expect(new Set(list.map((a) => tools(a).join())).size).toBe(list.length);
    // What changes from run to run is asked when it starts
    const asked = (id: string) =>
      list
        .find((a) => a.id === `builtin:${id}`)!
        .steps.flatMap((s) => (s.type === 'tool' && s.prompt ? [s.tool] : []));
    expect(asked('send-confidential-copy')).toEqual(['add-watermark']);
    expect(asked('draft-for-review')).toEqual(['add-watermark']);
    expect(asked('prepare-for-court')).toEqual(['bates-numbering']);
    expect(asked('archive-documents')).toEqual(['edit-metadata']);
    // (its description asked when it starts says what blank does)
    const title = fieldsOf(runSpec(stepDef('edit-metadata')!)!).find(
      (f) => f.key === 'title'
    );
    expect(title?.hint).toMatch(/Blank leaves what each file has/);
    // (Protect asks its password every run, Prompt user or not)
    for (const id of [
      'send-confidential-copy',
      'publish-sensitive-information',
    ])
      expect(
        list
          .find((a) => a.id === `builtin:${id}`)!
          .steps.some(
            (s) =>
              s.type === 'tool' &&
              askedFields(stepDef(s.tool)!, s.values).some(
                (f) => f.kind === 'password'
              )
          ),
        id
      ).toBe(true);
  });

  it('a copy of a built-in action that is no longer built in stays', () => {
    // (2.2.0's test builds had one-step built-ins, Reduce file size among
    // them: a copy made of one is the person's own, kept as it is)
    localStorage.setItem(
      'paperwing:batch-actions',
      JSON.stringify({
        version: VERSION,
        actions: [
          {
            id: 'k3h1x0a9',
            name: 'Copy of Reduce file size',
            description: 'Make the files smaller.',
            sources: { open: false, ask: true, files: [], folders: [] },
            steps: [
              {
                id: 'q1',
                type: 'tool',
                tool: 'compress-pdf',
                values: { level: 'high' },
                prompt: false,
              },
            ],
            output: { saveTo: 'same', suffix: '_compressed' },
            created: 1,
            modified: 2,
          },
        ],
      })
    );
    const back = loadActions(catalog);
    expect(back.map((a) => a.name)).toEqual(['Copy of Reduce file size']);
    expect(back[0].builtIn).toBeUndefined();
    expect(back[0].steps).toMatchObject([
      { tool: 'compress-pdf', values: { level: 'high' } },
    ]);
    expect(builtInActions().some((a) => a.name === 'Reduce file size')).toBe(
      false
    );
  });
});

describe('the step registry', () => {
  /** Every node of the Workflow Builder (src/js/workflow/nodes/registry.ts)
   *  and the step that keeps what it does (CHECKLIST.md) */
  const NODES: Record<string, string | null> = {
    PDFInputNode: null, // the files to process
    ImageInputNode: 'image-to-pdf',
    WordToPdfNode: 'word-to-pdf',
    ExcelToPdfNode: 'excel-to-pdf',
    PowerPointToPdfNode: 'powerpoint-to-pdf',
    TextToPdfNode: 'txt-to-pdf',
    SvgToPdfNode: 'svg-to-pdf',
    EpubToPdfNode: 'epub-to-pdf',
    EmailToPdfNode: 'email-to-pdf',
    XpsToPdfNode: 'xps-to-pdf',
    MobiToPdfNode: 'mobi-to-pdf',
    Fb2ToPdfNode: 'fb2-to-pdf',
    CbzToPdfNode: 'cbz-to-pdf',
    MarkdownToPdfNode: 'markdown-to-pdf',
    JsonToPdfNode: 'json-to-pdf',
    XmlToPdfNode: 'xml-to-pdf',
    WpdToPdfNode: 'wpd-to-pdf',
    WpsToPdfNode: 'wps-to-pdf',
    PagesToPdfNode: 'pages-to-pdf',
    OdgToPdfNode: 'odg-to-pdf',
    PubToPdfNode: 'pub-to-pdf',
    VsdToPdfNode: 'vsd-to-pdf',
    MergeNode: 'merge-pdf',
    AlternateMergeNode: 'alternate-merge',
    SplitNode: 'split-pdf',
    ExtractPagesNode: 'extract-pages',
    RotateNode: 'rotate-pdf',
    DeletePagesNode: 'delete-pages',
    ReversePagesNode: 'reverse-pages',
    AddBlankPageNode: 'add-blank-page',
    DividePagesNode: 'divide-pages',
    NUpNode: 'n-up-pdf',
    FixPageSizeNode: 'fix-page-size',
    CombineSinglePageNode: 'combine-single-page',
    BookletNode: 'pdf-booklet',
    OverlayNode: 'overlay-pdf',
    PosterizeNode: 'posterize-pdf',
    EditMetadataNode: 'edit-metadata',
    TableOfContentsNode: 'table-of-contents',
    OCRNode: 'ocr-pdf',
    CropNode: 'crop-margins',
    GreyscaleNode: 'pdf-to-greyscale',
    InvertColorsNode: 'invert-colors',
    ScannerEffectNode: 'scanner-effect',
    AdjustColorsNode: 'adjust-colors',
    BackgroundColorNode: 'background-color',
    WatermarkNode: 'add-watermark',
    PageNumbersNode: 'page-numbers',
    HeaderFooterNode: 'header-footer',
    RemoveBlankPagesNode: 'remove-blank-pages',
    RemoveAnnotationsNode: 'remove-annotations',
    CompressNode: 'compress-pdf',
    RasterizeNode: 'rasterize-pdf',
    LinearizeNode: 'linearize-pdf',
    DeskewNode: 'deskew-pdf',
    PdfToPdfANode: 'pdf-to-pdfa',
    FontToOutlineNode: 'font-to-outline',
    RepairNode: 'repair-pdf',
    EncryptNode: 'protect-pdf',
    DecryptNode: 'unlock-pdf',
    SanitizeNode: 'sanitize-pdf',
    FlattenNode: 'flatten-pdf',
    DigitalSignNode: 'digital-sign-pdf',
    TimestampNode: 'timestamp-pdf',
    RedactNode: 'redact-text',
    DownloadNode: null, // Save to
    DownloadPDFNode: null,
    DownloadZipNode: null, // Save to ▸ one ZIP file
    PdfToImagesNode: 'pdf-to-images',
    PdfToTextNode: 'pdf-to-text',
    PdfToDocxNode: 'pdf-to-word',
    PdfToXlsxNode: 'pdf-to-excel',
    PdfToCsvNode: 'pdf-to-csv',
    PdfToSvgNode: 'pdf-to-svg',
    PdfToMarkdownNode: 'pdf-to-markdown',
    ExtractImagesNode: 'extract-images',
  };

  it('has a step for every Workflow Builder node', () => {
    // (read as text: loading the registry pulls in every converter, and
    // some of those need a real browser)
    const src = readFileSync(
      resolve(__dirname, '../js/workflow/nodes/registry.ts'),
      'utf8'
    );
    const body = src.slice(src.indexOf('export const nodeRegistry'));
    const types = [...body.matchAll(/^ {2}(\w+Node): \{/gm)].map((m) => m[1]);
    expect(types.length).toBeGreaterThan(70);
    for (const type of types) {
      expect(type in NODES, `${type} is mapped`).toBe(true);
      const id = NODES[type];
      if (id) expect(stepDef(id), `${type} -> ${id}`).toBeTruthy();
    }
  });

  it('never saves passwords or files; asks for them each run', () => {
    for (const def of allSteps()) {
      const spec = editSpec(def);
      if (!spec) continue;
      for (const f of fieldsOf(spec))
        expect(
          f.kind === 'password' || f.kind === 'files',
          `${def.id}.${f.key}`
        ).toBe(false);
    }
    const protect = stepDef('protect-pdf')!;
    expect(askedFields(protect, {}).map((f) => f.kind)).toContain('password');
    expect(cleanValues(protect, { userPassword: 'x' })).toEqual({});
    // A watermark's image only when it's an image watermark
    const mark = stepDef('add-watermark')!;
    expect(askedFields(mark, { type: 'text' })).toEqual([]);
    expect(askedFields(mark, { type: 'image' }).map((f) => f.key)).toEqual([
      'image',
    ]);
    // The overlay is asked for; the batch fills Compress's own file list
    expect(askedFields(stepDef('overlay-pdf')!, {}).map((f) => f.key)).toEqual([
      'overlay',
    ]);
    expect(batchFilesField(nativeSpec('compress-pdf')!)?.key).toBe('files');
    expect(batchFilesField(nativeSpec('merge-pdf')!)?.includeDoc).toBe(true);
    expect(batchFilesField(nativeSpec('overlay-pdf')!)).toBeUndefined();
    expect(runSpec(stepDef('overlay-pdf')!)!.groups.length).toBeGreaterThan(0);
  });

  it('leaves blank document texts to each file, and per-page settings out', () => {
    const meta = editSpec(stepDef('edit-metadata')!)!;
    const title = fieldsOf(meta).find((f) => f.key === 'title');
    expect(title?.hint).toMatch(/Blank leaves what each file has/);
    const mark = editSpec(stepDef('add-watermark')!)!;
    expect(fieldsOf(mark).some((f) => f.key === 'allPages')).toBe(false);
    expect(mark.perPage).toBeUndefined();
  });

  it('knows its finishing, all-file and converting steps', () => {
    expect(stepDef('merge-pdf')).toMatchObject({
      label: 'Combine files',
      all: true,
    });
    expect(stepDef('bates-numbering')?.all).toBe(true);
    expect(stepDef('protect-pdf')?.finish).toBe('protect');
    expect(stepDef('pdf-to-word')?.finish).toBe('export');
    expect(stepDef('pdf-to-images')?.finish).toBe('export');
    expect(stepDef('word-to-pdf')?.converts).toMatch(/\.docx/);
    expect(converterFor('Letter.DOCX')?.id).toBe('word-to-pdf');
    expect(converterFor('notes.md')?.id).toBe('markdown-to-pdf');
    expect(converterFor('scan.jpg')?.converts).toBeTruthy();
    expect(converterFor('a.pdf')).toBeUndefined();
    expect(converterFor('a.zip')).toBeUndefined();
    expect(acceptedTypes().split(',')).toEqual(
      expect.arrayContaining(['.pdf', '.docx', '.md', '.jpg'])
    );
  });

  it('takes a new step with one call (as pattern redaction will)', () => {
    registerStep({
      id: 'test-redact-patterns',
      label: 'Redact (find text & patterns)',
      desc: 'Test',
      group: 'Protect',
      icon: 'eraser',
      color: '#000',
      run: async (_ctx, [file]) => ({ pdfs: [file], files: [], messages: [] }),
    });
    expect(catalog.has('test-redact-patterns')).toBe(true);
    expect(check(action([toolStep('test-redact-patterns')]), catalog)).toEqual(
      []
    );
  });
});

describe('file names', () => {
  const naming = { prefix: 'pre_', suffix: '_post' };

  it('adds before and after, with the made file’s type', () => {
    expect(outputName('Report.pdf', 'Report.pdf', naming)).toBe(
      'pre_Report_post.pdf'
    );
    expect(
      outputName('Report.pdf', 'Report.docx', { prefix: '', suffix: '' })
    ).toBe('Report.docx');
    expect(outputName('Report.PDF', 'whatever.ZIP', naming)).toBe(
      'pre_Report_post.zip'
    );
    // One became several: each keeps the step's name
    expect(outputName('Report.pdf', 'Report_1-3.pdf', naming, true)).toBe(
      'pre_Report_1-3_post.pdf'
    );
    expect(outputName('a.pdf', 'b.pdf', { prefix: 'x/y:', suffix: '' })).toBe(
      'x_y_a.pdf'
    );
    // (a part named without its file's name gets it: Split's "page-1")
    expect(outputName('Report.pdf', 'page-1.pdf', naming, true)).toBe(
      'pre_Report_page-1_post.pdf'
    );
    expect(
      outputName('Scan.pdf', 'page-1.pdf', { prefix: '', suffix: '' }, true)
    ).toBe('Scan_page-1.pdf');
  });

  it('splits and cleans names as file systems need', () => {
    expect(splitName('v1.2 draft')).toEqual({ base: 'v1.2 draft', ext: '' });
    expect(splitName('a.tar.gz')).toEqual({ base: 'a.tar', ext: '.gz' });
    expect(splitName('.hidden')).toEqual({ base: '.hidden', ext: '' });
    expect(cleanName(' ..con.pdf ')).toBe('_con.pdf');
    expect(cleanName('a\u0001b?.pdf')).toBe('a_b_.pdf');
    expect(numbered('Report.pdf', 3)).toBe('Report (3).pdf');
    expect(folderOf('C:\\Docs\\a.pdf')).toBe('C:\\Docs');
    expect(folderOf('/home/x/a.pdf')).toBe('/home/x');
  });

  it('never gives two files of one run the same name in a folder', () => {
    const names = new RunNames();
    expect(names.claim('C:/out', 'a.pdf')).toBe('a.pdf');
    expect(names.claim('c:/OUT', 'A.pdf')).toBe('A (2).pdf');
    expect(names.claim('C:/other', 'a.pdf')).toBe('a.pdf');
    expect(names.claim('C:/out', 'a.pdf')).toBe('a (3).pdf');
  });

  it('never names a made file as another file of the run (or its own, unless kept)', () => {
    expect(pathKey('C:\\Docs\\A.pdf')).toBe('c:/docs/a.pdf');
    expect(pathKey('/Home/x/')).toBe('/home/x');
    const names = new RunNames([
      'C:\\Docs\\Report.pdf',
      'C:/Docs/Report.docx',
      'C:/Docs/b_x.pdf',
    ]);
    // Report.docx made a PDF: Report.pdf is another input, so it isn't used
    expect(names.claim('C:/Docs', 'Report.pdf', 'C:/Docs/Report.docx')).toBe(
      'Report (2).pdf'
    );
    // A file replacing its own original (Replace said yes) keeps its name
    const own = new RunNames(['C:\\Docs\\Report.pdf']);
    expect(own.claim('c:\\docs', 'Report.pdf', 'C:/Docs/Report.pdf')).toBe(
      'Report.pdf'
    );
    // A suffix that makes another input's name doesn't take it
    expect(names.claim('C:\\Docs\\', 'B_x.pdf', 'C:/Docs/b.pdf')).toBe(
      'B_x (2).pdf'
    );
    // Not kept (no Replace, or it would lose a password): a number
    expect(new RunNames(['/d/a.pdf']).claim('/d', 'a.pdf')).toBe('a (2).pdf');
    // Slashes either way are one folder
    const one = new RunNames();
    expect(one.claim('C:\\out', 'a.pdf')).toBe('a.pdf');
    expect(one.claim('C:/out/', 'a.pdf')).toBe('a (2).pdf');
  });

  it('asks before replacing, and says when it’s the originals', () => {
    const o = { saveTo: 'same', prefix: '', suffix: '', overwrite: true };
    expect(overwriteRisk(o)).toBe('originals');
    expect(overwriteRisk({ ...o, suffix: '_x' })).toBe('maybe');
    expect(overwriteRisk({ ...o, overwrite: false })).toBe('none');
    expect(overwriteRisk({ ...o, saveTo: 'tabs' })).toBe('none');
  });
});

describe('the ZIP file', () => {
  it('has the standard checksum', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('writes each file as it comes, and opens as a ZIP', async () => {
    const chunks: Uint8Array[] = [];
    const zip = new ZipWriter(async (c) => {
      chunks.push(c.slice());
    });
    const big = new Uint8Array(300_000).map((_, i) => i % 251);
    await zip.add('Report.pdf', new TextEncoder().encode('%PDF-1.7 a'));
    // (the file's bytes went out already, not kept for the end)
    expect(chunks.some((c) => c.length === 10)).toBe(true);
    await zip.add('Ünïcode – é.pdf', big);
    expect(zip.files).toBe(2);
    await zip.finish();
    const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.length;
    }
    const read = await JSZip.loadAsync(all, { checkCRC32: true });
    expect(Object.keys(read.files)).toEqual(['Report.pdf', 'Ünïcode – é.pdf']);
    expect(await read.file('Report.pdf')!.async('string')).toBe('%PDF-1.7 a');
    expect(await read.file('Ünïcode – é.pdf')!.async('uint8array')).toEqual(
      big
    );
  });
});

describe('running an action', () => {
  /** Steps that work on the text in a fake PDF */
  const fake = (
    id: string,
    run: StepDef['run'],
    extra: Partial<StepDef> = {}
  ) =>
    registerStep({
      id,
      label: id,
      desc: '',
      group: 'Edit',
      icon: 'x',
      color: '#000',
      run,
      ...extra,
    });
  const text = (f: File) => f.text();
  fake('t-upper', async (_c, [f]) => ({
    pdfs: [
      new File([(await text(f)).toUpperCase()], f.name, {
        type: 'application/pdf',
      }),
    ],
    files: [],
    messages: [],
  }));
  fake('t-fail-b', async (_c, [f]) => {
    if (f.name.startsWith('b')) throw new Error('Worker Error: b is bad');
    return { pdfs: [f], files: [], messages: [] };
  });
  fake('t-split', async (_c, [f]) => ({
    pdfs: [pdf(`${f.name}-1.pdf`), pdf(`${f.name}-2.pdf`)],
    files: [],
    messages: [],
  }));
  fake(
    't-join',
    async (_c, files) => ({
      pdfs: [pdf('merged.pdf', (await Promise.all(files.map(text))).join('+'))],
      files: [],
      messages: [],
    }),
    { all: true }
  );
  fake(
    't-export',
    async () => ({
      pdfs: [],
      files: [new File(['x'], 'out.txt')],
      messages: [],
    }),
    { finish: 'export' }
  );
  let gate: (() => void) | null = null;
  fake('t-slow', async (_c, [f]) => {
    await new Promise<void>((r) => (gate = r));
    return { pdfs: [f], files: [], messages: [] };
  });

  function hooks(over: Partial<RunHooks> = {}) {
    const saved: { file: File; from: MadeFrom }[] = [];
    const asked: string[] = [];
    const h: RunHooks = {
      engine: () => Promise.reject(new Error('no pages in tests')),
      probe: async (f) =>
        f.name.startsWith('locked')
          ? { kind: 'locked' }
          : f.name.startsWith('broken')
            ? { kind: 'broken', reason: 'no header' }
            : { kind: 'ok' },
      unlock: async (f, pw) => (pw === 'pw' ? pdf(f.name, 'unlocked') : null),
      askPassword: async (name, wrong) => {
        asked.push(`${name}${wrong ? ' (wrong)' : ''}`);
        return wrong ? 'pw' : 'nope';
      },
      instruction: async () => true,
      save: async (file, from) => {
        saved.push({ file, from });
        return { name: file.name, where: 'disk' };
      },
      onUpdate: () => {},
      ...over,
    };
    return { h, saved, asked };
  }
  const inputs = (...names: string[]) =>
    names.map((n) => ({ name: n, path: `/in/${n}`, load: async () => pdf(n) }));
  fake(
    't-conv',
    async (_c, [f]) => ({
      pdfs: [
        pdf(f.name.replace(/\.tconv$/, '.pdf'), `made from ${await f.text()}`),
      ],
      files: [],
      messages: [],
    }),
    { converts: '.tconv' }
  );
  fake(
    't-protect',
    async (_c, [f]) => ({ pdfs: [f], files: [], messages: [] }),
    {
      finish: 'protect',
    }
  );

  it('says a file that had a password was saved without it (unless it ends with Protect)', async () => {
    const { h, saved } = hooks({ askPassword: async () => 'pw' });
    const run = new BatchRun(
      action([toolStep('t-upper')]),
      inputs('locked1.pdf', 'a.pdf'),
      new Map(),
      h
    );
    const st = await run.run();
    expect(saved[0].from.unlocked).toBe(true);
    expect(saved[1].from.unlocked).toBeFalsy();
    expect(st.rows[0].detail).toContain(NO_PASSWORD);
    expect(st.rows[1].detail ?? '').not.toContain(NO_PASSWORD);
    // (the password goes with the run)
    expect((run as unknown as { passwords: string[] }).passwords).toEqual([]);
    expect((run as unknown as { current: string | null }).current).toBeNull();
    const prot = action([toolStep('t-upper'), toolStep('t-protect')]);
    expect(endsProtected(prot)).toBe(true);
    expect(endsProtected(action([toolStep('t-upper')]))).toBe(false);
    const again = hooks({ askPassword: async () => 'pw' });
    const st2 = await new BatchRun(
      prot,
      inputs('locked1.pdf'),
      new Map(),
      again.h
    ).run();
    expect(st2.rows[0].detail ?? '').not.toContain(NO_PASSWORD);
    // Combined from a locked file: it too had a password
    const joined = hooks({ askPassword: async () => 'pw' });
    await new BatchRun(
      action([toolStep('t-join')]),
      inputs('locked1.pdf', 'a.pdf'),
      new Map(),
      joined.h
    ).run();
    expect(joined.saved[0].from.unlocked).toBe(true);
  });

  it('makes files PDFs before a step on all of them, even as the first step', async () => {
    const { h, saved } = hooks();
    const st = await new BatchRun(
      action([toolStep('t-join')]),
      [
        {
          name: 'notes.tconv',
          path: '/in/notes.tconv',
          load: async () => new File(['hi'], 'notes.tconv'),
        },
        ...inputs('b.pdf'),
        { name: 'a.zip', load: async () => new File(['x'], 'a.zip') },
      ],
      new Map(),
      h
    ).run();
    expect(st.rows.map((r) => r.status)).toEqual([
      'done',
      'done',
      'failed',
      'done',
    ]);
    expect(st.rows[2].detail).toMatch(/can't make a PDF from a\.zip/);
    expect(await saved[0].file.text()).toBe(
      '%PDF-1.7 %PDF-1.7 made from hi+%PDF-1.7 b.pdf'
    );
  });

  it('Stop during a save: the file written is said as saved', async () => {
    let release: (() => void) | null = null;
    const { h, saved } = hooks({
      save: async (file, from) => {
        await new Promise<void>((r) => (release = r));
        saved.push({ file, from });
        return { name: file.name, where: 'disk' };
      },
    });
    const run = new BatchRun(
      action([toolStep('t-split')]),
      inputs('a.pdf', 'b.pdf'),
      new Map(),
      h
    );
    const done = run.run();
    while (!release) await new Promise((r) => setTimeout(r, 1));
    run.stop();
    release!();
    const st = await done;
    expect(saved).toHaveLength(1);
    expect(st.rows[0].status).toBe('stopped');
    expect(st.rows[0].outputs.map((o) => o.name)).toEqual(['a.pdf-1.pdf']);
    expect(st.rows[0].detail).toMatch(
      /a\.pdf-1\.pdf was saved before it stopped/
    );
    expect(st.rows[1].detail).toBe('Not processed: the action was stopped.');
  });

  it('Stop on a stuck step: that file fails as stopped, the run goes on', async () => {
    fake('t-stuck-a', async (_c, [f]) => {
      // (the first file never finishes, as a converter that stalls)
      if (f.name.startsWith('a')) await new Promise(() => {});
      return { pdfs: [f], files: [], messages: [] };
    });
    const { h, saved } = hooks();
    const run = new BatchRun(
      action([toolStep('t-stuck-a')]),
      inputs('a.pdf', 'b.pdf'),
      new Map(),
      h
    );
    const done = run.run();
    while (run.state.rows[0].status !== 'running' || !run.state.rows[0].doing)
      await new Promise((r) => setTimeout(r, 1));
    await new Promise((r) => setTimeout(r, 5));
    run.stopStep();
    const st = await done;
    expect(st.rows.map((r) => r.status)).toEqual(['failed', 'done']);
    expect(st.rows[0].detail).toBe(STEP_STOPPED);
    expect(st.stopped).toBe(false);
    expect(saved.map((s) => s.from.original)).toEqual(['b.pdf']);
  });

  it('says a question a tool asked, instead of answering it silently', () => {
    expect(confirmNote('Uneven pages', 'Proceed anyway?')).toBe(
      'Asked "Uneven pages: Proceed anyway?": went on.'
    );
    expect(confirmNote('', '')).toBe('A question was asked: went on.');
  });

  it('runs each file through the steps, going on past one that fails', async () => {
    const { h, saved } = hooks();
    const run = new BatchRun(
      action([toolStep('t-upper'), toolStep('t-fail-b')]),
      inputs('a.pdf', 'b.pdf', 'c.pdf'),
      new Map(),
      h
    );
    const st = await run.run();
    expect(st.rows.map((r) => r.status)).toEqual(['done', 'failed', 'done']);
    expect(st.rows[1].detail).toBe('b is bad');
    expect(saved.map((s) => s.from.original)).toEqual(['a.pdf', 'c.pdf']);
    expect(await saved[0].file.text()).toBe('%PDF-1.7 A.PDF');
    expect(st.percent).toBe(100);
  });

  it('asks a locked file’s password once, tries it on the next, skips a damaged one', async () => {
    const { h, saved, asked } = hooks();
    const st = await new BatchRun(
      action([toolStep('t-upper')]),
      inputs('locked1.pdf', 'locked2.pdf', 'broken.pdf'),
      new Map(),
      h
    ).run();
    expect(asked).toEqual(['locked1.pdf', 'locked1.pdf (wrong)']);
    expect(st.rows.map((r) => r.status)).toEqual(['done', 'done', 'failed']);
    expect(st.rows[2].detail).toMatch(/damaged.*no header/);
    expect(await saved[1].file.text()).toBe('%PDF-1.7 UNLOCKED');
  });

  it('skips every locked file when asked to', async () => {
    const { h } = hooks({ askPassword: async () => 'skip-all' });
    const st = await new BatchRun(
      action([toolStep('t-upper')]),
      inputs('locked1.pdf', 'a.pdf', 'locked2.pdf'),
      new Map(),
      h
    ).run();
    expect(st.rows.map((r) => r.status)).toEqual([
      'skipped',
      'done',
      'skipped',
    ]);
    expect(st.rows[2].detail).toMatch(/locked files were skipped/);
  });

  it('lets Repair take a damaged file', async () => {
    fake('repair-pdf', async (_c, [f]) => ({
      pdfs: [f],
      files: [],
      messages: [],
    }));
    const { h } = hooks();
    const st = await new BatchRun(
      action([toolStep('repair-pdf')]),
      inputs('broken.pdf'),
      new Map(),
      h
    ).run();
    expect(st.rows[0].status).toBe('done');
  });

  it('joins the files for a step on all of them, then goes on', async () => {
    const { h, saved } = hooks();
    const st = await new BatchRun(
      action([toolStep('t-upper'), toolStep('t-join'), toolStep('t-split')]),
      inputs('a.pdf', 'b.pdf'),
      new Map(),
      h
    ).run();
    expect(st.rows.map((r) => r.name)).toEqual(['a.pdf', 'b.pdf', 't-join']);
    expect(st.rows.map((r) => r.status)).toEqual(['done', 'done', 'done']);
    // One file became two: each keeps its own name; saved beside the first
    expect(saved).toHaveLength(2);
    expect(
      saved.every((s) => s.from.several && s.from.path === '/in/a.pdf')
    ).toBe(true);
  });

  it('names a combined file "Combined" and saves exports as they come', async () => {
    const { h, saved } = hooks();
    await new BatchRun(
      action([toolStep('t-join')]),
      inputs('a.pdf', 'b.pdf'),
      new Map(),
      h
    ).run();
    expect(saved[0].from.original).toBe('Combined.pdf');
    expect(await saved[0].file.text()).toBe(
      '%PDF-1.7 %PDF-1.7 a.pdf+%PDF-1.7 b.pdf'
    );
    const out = hooks();
    await new BatchRun(
      action([toolStep('t-export')]),
      inputs('a.pdf'),
      new Map(),
      out.h
    ).run();
    expect(
      out.saved.map((s) => [s.file.name, s.from.original, s.from.several])
    ).toEqual([['out.txt', 'a.pdf', false]]);
  });

  it('stops midway: what was saved stays, the rest isn’t processed', async () => {
    const { h, saved } = hooks();
    const run = new BatchRun(
      action([toolStep('t-slow')]),
      inputs('a.pdf', 'b.pdf', 'c.pdf'),
      new Map(),
      h
    );
    const done = run.run();
    while (!gate) await new Promise((r) => setTimeout(r, 1));
    gate();
    gate = null;
    while (!gate) await new Promise((r) => setTimeout(r, 1));
    run.stop();
    const st = await done;
    expect(st.stopped).toBe(true);
    expect(st.rows.map((r) => r.status)).toEqual([
      'done',
      'stopped',
      'stopped',
    ]);
    expect(saved).toHaveLength(1);
  });

  it('an instruction answered Stop stops the run', async () => {
    const { h, saved } = hooks({ instruction: async () => false });
    const st = await new BatchRun(
      action([instructionStep('Check first'), toolStep('t-upper')]),
      inputs('a.pdf', 'b.pdf'),
      new Map(),
      h
    ).run();
    expect(st.stopped).toBe(true);
    expect(saved).toHaveLength(0);
  });

  it('uses the values asked for when it started', async () => {
    let seen: unknown = null;
    fake('t-values', async (_c, [f], v) => {
      seen = v;
      return { pdfs: [f], files: [], messages: [] };
    });
    const s = toolStep('t-values', { a: 1 });
    const { h } = hooks();
    await new BatchRun(
      action([s]),
      inputs('a.pdf'),
      new Map([[s.id, { a: 2, pw: 'x' }]]),
      h
    ).run();
    expect(seen).toEqual({ a: 2, pw: 'x' });
  });

  it('a file that isn’t a PDF with no converter fails with a reason', async () => {
    const { h } = hooks();
    const st = await new BatchRun(
      action([toolStep('t-upper')]),
      [{ name: 'a.zip', load: async () => new File(['x'], 'a.zip') }],
      new Map(),
      h
    ).run();
    expect(st.rows[0].status).toBe('failed');
    expect(st.rows[0].detail).toMatch(/can't make a PDF from a\.zip/);
  });
  it('an Unlock step’s password opens the locked files: asked once, when it starts', async () => {
    const { h, asked } = hooks();
    const s = toolStep('unlock-pdf');
    const st = await new BatchRun(
      action([s]),
      inputs('locked1.pdf', 'a.pdf', 'locked2.pdf'),
      new Map([[s.id, { password: 'pw' }]]),
      h
    ).run();
    expect(asked).toEqual([]);
    // (taking passwords off is what it's for: nothing to warn about)
    expect(st.rows.map((r) => [r.status, r.detail])).toEqual([
      ['done', ''],
      ['done', ''],
      ['done', ''],
    ]);
  });

  it('a file every step passes by isn’t saved again; one no step takes is skipped', async () => {
    const { h, saved } = hooks();
    const st = await new BatchRun(
      action([toolStep('t-conv')]),
      [
        ...inputs('a.pdf'),
        {
          name: 'notes.tconv',
          path: '/in/notes.tconv',
          load: async () => new File(['hi'], 'notes.tconv'),
        },
        { name: 'a.zip', load: async () => new File(['x'], 'a.zip') },
      ],
      new Map(),
      h
    ).run();
    expect(st.rows.map((r) => r.status)).toEqual(['done', 'done', 'skipped']);
    expect(st.rows[0].detail).toBe('Already a PDF: left as it is.');
    expect(st.rows[2].detail).toMatch(
      /None of the steps takes this kind of file/
    );
    expect(saved.map((x) => x.file.name)).toEqual(['notes.pdf']);
  });

  it('Convert to PDF takes any file a converter takes, and leaves PDFs', () => {
    const def = stepDef('convert-to-pdf')!;
    expect(def.group).toBe('Create a PDF');
    for (const name of ['a.docx', 'b.xlsx', 'c.png', 'd.txt', 'e.md', 'f.epub'])
      expect(accepts(def.converts!, name), name).toBe(true);
    expect(accepts(def.converts!, 'a.pdf')).toBe(false);
    // (it never picks itself as a file's converter)
    expect(converterFor('a.docx')?.id).toBe('word-to-pdf');
    expect(converterFor('a.png')?.id).not.toBe('convert-to-pdf');
  });

  it('gives a step on all the files names of their own, and matches what it makes', async () => {
    let got: string[] = [];
    fake(
      't-each',
      async (_c, files) => {
        got = files.map((f) => f.name);
        // (made in another order, named as the tool names them)
        return {
          pdfs: [...files]
            .reverse()
            .map((f) => pdf(f.name.replace('.pdf', '_n.pdf'), f.name)),
          files: [],
          messages: [],
        };
      },
      { all: true }
    );
    const { h, saved } = hooks();
    await new BatchRun(
      action([toolStep('t-each')]),
      [
        {
          name: 'Report.pdf',
          path: '/a/Report.pdf',
          load: async () => pdf('Report.pdf'),
        },
        {
          name: 'Report.pdf',
          path: '/b/Report.pdf',
          load: async () => pdf('Report.pdf'),
        },
        {
          name: 'notes.tconv',
          path: '/a/notes.tconv',
          load: async () => new File(['hi'], 'notes.tconv'),
        },
      ],
      new Map(),
      h
    ).run();
    expect(got).toEqual(['Report.pdf', 'Report (2).pdf', 'notes.pdf']);
    expect(saved.map((x) => x.from.path).sort()).toEqual([
      '/a/Report.pdf',
      '/a/notes.tconv',
      '/b/Report.pdf',
    ]);
    expect(
      uniqueNames([pdf('a.pdf'), pdf('A.pdf')]).map((f) => f.name)
    ).toEqual(['a.pdf', 'A (2).pdf']);
    expect(
      matchNames(
        ['Report.pdf', 'Report (2).pdf'],
        ['Report (2)_x.pdf', 'Report_x.pdf']
      )
    ).toEqual([1, 0]);
    expect(matchNames(['a.pdf', 'b.pdf'], ['x.pdf', 'y.pdf'])).toEqual([0, 1]);
  });

  it('takes limits on printing and copying off to process a file, and says so', async () => {
    const { h, saved } = hooks({
      unrestrict: async (f) =>
        f.name.startsWith('limited') ? pdf(f.name, 'open') : null,
    });
    const st = await new BatchRun(
      action([toolStep('t-upper')]),
      inputs('limited.pdf', 'a.pdf'),
      new Map(),
      h
    ).run();
    expect(saved[0].from.restricted).toBe(true);
    expect(await saved[0].file.text()).toBe('%PDF-1.7 OPEN');
    expect(st.rows[0].detail).toBe(NO_LIMITS);
    expect(st.rows[1].detail).toBe('');
    // (Convert to PDF does nothing to PDFs: they aren't even opened)
    const conv = hooks();
    const st2 = await new BatchRun(
      action([toolStep('t-conv')]),
      inputs('locked1.pdf'),
      new Map(),
      conv.h
    ).run();
    expect(conv.asked).toEqual([]);
    expect(st2.rows[0].detail).toBe('Already a PDF: left as it is.');
  });

  it('knows an encrypted PDF (an open password, or only limits)', () => {
    const enc = new TextEncoder();
    expect(
      isEncrypted(enc.encode('%PDF-1.7 ... trailer << /Encrypt 5 0 R >>'))
    ).toBe(true);
    expect(
      isEncrypted(enc.encode('%PDF-1.7 ... trailer << /Root 1 0 R >>'))
    ).toBe(false);
    const big = new Uint8Array(600 * 1024).fill(32);
    big.set(enc.encode('/Encrypt'), big.length - 100);
    expect(isEncrypted(big)).toBe(true);
  });

  it('a file a step makes nothing of fails, as the tool said it; "done" words aren’t news', async () => {
    fake('t-nothing', async (_c, [f]) => ({
      pdfs: [],
      files: [],
      messages: f.name.startsWith('quiet') ? [] : ['No text found.'],
    }));
    fake('t-chatty', async (_c, [f]) => ({
      pdfs: [f],
      files: [],
      messages: ['PDF has been sanitized.', 'Deskewed 1 file(s).'],
    }));
    const { h, saved } = hooks();
    const run = new BatchRun(
      action([toolStep('t-nothing')]),
      inputs('a.pdf', 'quiet.pdf'),
      new Map(),
      h
    );
    await run.run();
    expect(saved).toEqual([]);
    expect(run.state.rows.map((r) => [r.status, r.detail])).toEqual([
      ['failed', 'No text found.'],
      ['failed', 'The step made nothing of this file.'],
    ]);
    const chatty = new BatchRun(
      action([toolStep('t-chatty')]),
      inputs('a.pdf'),
      new Map(),
      hooks().h
    );
    await chatty.run();
    expect(chatty.state.rows[0]).toMatchObject({ status: 'done', detail: '' });
  });
});
