import { defineTool } from '../spec';

/**
 * PNG to PDF (src/pages/png-to-pdf.html, logic/png-to-pdf-page.ts). Starts
 * empty; one page per image, in the list's order.
 */
export default defineTool({
  id: 'png-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Images',
          hint: 'Page order follows the list.',
          default: [],
          accept: 'image/png',
          multiple: true,
          min: 1,
          order: true,
          bento: '#file-input',
        },
        {
          kind: 'select',
          key: 'quality',
          label: 'Quality',
          default: 'medium',
          options: [
            { value: 'high', label: 'High, larger file' },
            { value: 'medium', label: 'Medium, balanced' },
            { value: 'low', label: 'Low, smaller file' },
          ],
          bento: '#jpg-pdf-quality',
        },
      ],
    },
  ],
  action: {
    label: 'Create PDF',
    busy: 'Creating PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Created a PDF',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
