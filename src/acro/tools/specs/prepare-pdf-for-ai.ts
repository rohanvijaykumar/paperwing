import { defineTool } from '../spec';

/**
 * Prepare PDF for AI (src/pages/prepare-pdf-for-ai.html,
 * logic/prepare-pdf-for-ai-page.ts). The open document is loaded first;
 * extra PDFs are added after it (the page appends every pick, and ignores
 * an empty one).
 */
export default defineTool({
  id: 'prepare-pdf-for-ai',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to prepare',
          hint: 'Add more to prepare them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
        {
          kind: 'note',
          key: 'note',
          label:
            'Saves each PDF as JSON: text, metadata and extra info, ready for AI tools.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Extract for AI',
    busy: 'Extracting for AI…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Extracted for AI',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
