/**
 * Paperwing's own actions, as Acrobat's built-in guided actions, made of
 * what Paperwing can actually do (CHECKLIST.md says which of Acrobat's it
 * can't: Make accessible needs tagging and an accessibility check). They
 * can be run, copied and exported, not changed.
 *
 * Only jobs of several steps: a one-step job is the tool itself, run on
 * many files by an action of one step. First the jobs people repeat most
 * (one numbered PDF of many files, scans made one searchable PDF, a
 * confidential or draft copy, documents for court), then Acrobat's own
 * guided actions. A step with Prompt user shows its options when the
 * action starts (a watermark's words, the Bates numbers' style), so one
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
    // (ids apart even when a tool comes twice: a run's answers go by id)
    steps: steps.map((s, i) => ({ ...s, id: `${s.id}-${i + 1}` })),
    output: { ...defaultOutput(), suffix },
    builtIn: true,
    created: 0,
    modified: 0,
  };
}

export function builtInActions(): BatchAction[] {
  return [
    builtIn(
      'combine-numbered',
      'Combine files into one numbered PDF',
      'Put all the files into one PDF, in the order they’re listed (Word, Excel, pictures and other files are converted first), number its pages “1 / 12”, then make it smaller.',
      [
        step('merge-pdf'),
        step('page-numbers', { format: 'page_x_of_y' }),
        step('compress-pdf'),
      ],
      ''
    ),
    builtIn(
      'combine-scans-searchable',
      'Combine scans into one searchable PDF',
      'Put scanned pages or photos of pages into one PDF, in the order they’re listed, straighten them, recognize their text (OCR) so it can be searched and copied, then make the file smaller.',
      [
        step('merge-pdf'),
        step('deskew-pdf'),
        step('ocr-pdf'),
        step('compress-pdf'),
      ],
      ''
    ),
    builtIn(
      'send-confidential-copy',
      'Send a confidential copy',
      'Put CONFIDENTIAL across every page, make form fields and comments part of the page, then protect the files with a password. Asks for the words and the password when it starts.',
      [
        step('add-watermark', { text: 'CONFIDENTIAL' }, true),
        step('flatten-pdf'),
        step('protect-pdf'),
      ],
      '_confidential'
    ),
    builtIn(
      'draft-for-review',
      'Mark as draft for review',
      'Put DRAFT across every page and “Page 1 of 12” at the foot of each, so reviewers can say which page they mean. Asks for the words when it starts.',
      [
        step('add-watermark', { text: 'DRAFT' }, true),
        step('header-footer', { footerCenter: 'Page {page} of {total}' }),
      ],
      '_draft'
    ),
    builtIn(
      'prepare-for-court',
      'Prepare documents for court',
      'Make form fields and comments part of the page, remove the document properties, add Bates numbers that run on from one file to the next, then convert to PDF/A-2b for filing. Asks for the Bates style and first number when it starts.',
      [
        step('flatten-pdf'),
        step('remove-metadata'),
        step('bates-numbering', {}, true),
        step('pdf-to-pdfa', { level: 'PDF/A-2b' }),
      ],
      '_bates'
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
      'Add a description (author, subject, keywords: asked when it starts; blank keeps each file’s own), make form fields and comments part of the page, then convert to PDF/A-2b, for keeping for the long term.',
      [
        step('edit-metadata', {}, true),
        step('flatten-pdf'),
        step('pdf-to-pdfa', { level: 'PDF/A-2b' }),
      ],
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
      'publish-sensitive-information',
      'Publish sensitive information',
      'Flatten and remove hidden information, then protect the files with a password (asked for when it starts).',
      [step('flatten-pdf'), step('sanitize-pdf'), step('protect-pdf')],
      '_protected'
    ),
  ];
}
