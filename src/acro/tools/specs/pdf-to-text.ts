import { defineTool } from '../spec';

/**
 * PDF to text (src/pages/pdf-to-text.html, logic/pdf-to-text-page.ts). The
 * open document is loaded first; extra PDFs are added after it (the page
 * appends every pick, and ignores an empty one).
 */
export default defineTool({
  id: 'pdf-to-text',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to convert',
          hint: 'Add more to convert them all at once.',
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
            'Works only with PDFs that have text. For scanned pages, use Scan & OCR.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Extract text',
    busy: 'Extracting text…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Extracted the text',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
