/**
 * Paperwing's own actions, as Acrobat's built-in guided actions, made of
 * what Paperwing can actually do (CHECKLIST.md says which of Acrobat's it
 * can't: Make accessible needs tagging and an accessibility check). They
 * can be run, copied and exported, not changed.
 */
import {
  defaultOutput,
  defaultSources,
  type BatchAction,
  type Step,
} from './model';

const step = (tool: string, values: Record<string, unknown> = {}): Step => ({
  id: `builtin-${tool}`,
  type: 'tool',
  tool,
  values,
  prompt: false,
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
