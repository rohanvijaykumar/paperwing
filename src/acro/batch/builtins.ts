/**
 * Paperwing's own actions, as Acrobat's built-in guided actions, made of
 * what Paperwing can actually do (CHECKLIST.md says which of Acrobat's it
 * can't: Make accessible needs tagging and an accessibility check). They
 * can be run, copied and exported, not changed.
 *
 * First the jobs people batch most (make files smaller or searchable,
 * combine, number, watermark, lock or unlock them), then Acrobat's own
 * guided actions. A step with Prompt user shows its options when the
 * action starts (a watermark's words, where the numbers go), so one
 * built-in action does for every choice.
 */
import {
  defaultOutput,
  defaultSources,
  type BatchAction,
  type Step,
} from './model';

const step = (
  tool: string,
  values: Record<string, unknown> = {},
  prompt = false
): Step => ({
  id: `builtin-${tool}`,
  type: 'tool',
  tool,
  values,
  prompt,
});

function builtIn(
  id: string,
  name: string,
  description: string,
  steps: Step[],
  suffix: string
): BatchAction {
  return {
    id: `builtin:${id}`,
    name,
    description,
    sources: defaultSources(),
    steps,
    output: { ...defaultOutput(), suffix },
    builtIn: true,
    created: 0,
    modified: 0,
  };
}

export function builtInActions(): BatchAction[] {
  return [
    builtIn(
      'reduce-file-size',
      'Reduce file size',
      'Make the files smaller (medium compression: they look as they did).',
      [step('compress-pdf')],
      '_compressed'
    ),
    builtIn(
      'make-searchable',
      'Make scanned files searchable',
      'Recognize the text of scanned pages (OCR), so it can be searched and copied. Asks for the language when it starts.',
      [step('ocr-pdf', {}, true)],
      '_searchable'
    ),
    builtIn(
      'convert-to-pdf',
      'Convert files to PDF',
      'Make a PDF of each file: Word, Excel, PowerPoint, images, text and more. PDFs are copied as they are.',
      [step('convert-to-pdf')],
      ''
    ),
    builtIn(
      'combine-files',
      'Combine files into one PDF',
      'Put all the files into one PDF, in the order they’re listed (files that aren’t PDFs are converted first).',
      [step('merge-pdf')],
      ''
    ),
    builtIn(
      'split-pages',
      'Split into single pages',
      'Save every page of each file as a PDF of its own.',
      [step('split-pdf', { mode: 'all' })],
      ''
    ),
    builtIn(
      'add-page-numbers',
      'Add page numbers',
      'Number the pages of each file. Asks where and how when it starts.',
      [step('page-numbers', {}, true)],
      '_numbered'
    ),
    builtIn(
      'add-watermark',
      'Add a watermark',
      'Put words such as CONFIDENTIAL or DRAFT across every page. Asks for the words and look when it starts.',
      [step('add-watermark', { text: 'CONFIDENTIAL' }, true)],
      '_watermarked'
    ),
    builtIn(
      'add-bates-numbers',
      'Add Bates numbers',
      'Number every page of every file, the numbers running on from one file to the next. Asks for the style when it starts.',
      [step('bates-numbering', {}, true)],
      '_bates'
    ),
    builtIn(
      'protect-with-password',
      'Protect with a password',
      'Encrypt the files, so a password is needed to open them (asked for when it starts).',
      [step('protect-pdf')],
      '_protected'
    ),
    builtIn(
      'remove-passwords',
      'Remove passwords',
      'Save copies of password-protected files that open without one. The password is asked for when it starts.',
      [step('unlock-pdf')],
      '_unlocked'
    ),
    builtIn(
      'flatten-forms-comments',
      'Flatten forms and comments',
      'Make form fields and comments part of the page, so they can’t be changed.',
      [step('flatten-pdf')],
      '_flattened'
    ),
    builtIn(
      'prepare-for-distribution',
      'Prepare for distribution',
      'Remove the document properties and hidden information (scripts, attached files, layers, links, comments), then make the files smaller.',
      [step('remove-metadata'), step('sanitize-pdf'), step('compress-pdf')],
      '_distributed'
    ),
    builtIn(
      'archive-documents',
      'Archive documents',
      'Convert the files to PDF/A-2b, for keeping for the long term.',
      [step('pdf-to-pdfa', { level: 'PDF/A-2b' })],
      '_archived'
    ),
    builtIn(
      'optimize-scanned-documents',
      'Optimize scanned documents',
      'Straighten scanned pages, recognize their text so it can be searched and copied, and make the files smaller.',
      [step('deskew-pdf'), step('ocr-pdf'), step('compress-pdf')],
      '_optimized'
    ),
    builtIn(
      'optimize-for-web',
      'Optimize for web and mobile',
      'Make the files smaller, then save them for fast web view (the first page shows while the rest downloads).',
      [step('compress-pdf'), step('linearize-pdf')],
      '_web'
    ),
    builtIn(
      'remove-hidden-information',
      'Remove hidden information',
      'Remove everything that isn’t on the page: document properties, scripts, attached files, layers, links, comments and form data (flattened).',
      [
        step('flatten-pdf'),
        // (every kind of hidden content: the tool's defaults)
        step('sanitize-pdf'),
        step('remove-metadata'),
      ],
      '_clean'
    ),
    builtIn(
      'publish-sensitive-information',
      'Publish sensitive information',
      'Flatten and remove hidden information, then protect the files with a password (asked for when it starts).',
      [step('flatten-pdf'), step('sanitize-pdf'), step('protect-pdf')],
      '_protected'
    ),
  ];
}
