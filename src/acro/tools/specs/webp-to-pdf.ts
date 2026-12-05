import { defineTool } from '../spec';

/** WebP to PDF (src/pages/webp-to-pdf.html, logic/webp-to-pdf-page.ts): every image
 *  becomes a page of one PDF (from_webps.pdf), in the list's order */
export default defineTool({
  id: 'webp-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'WebP images',
          default: [],
          accept: 'image/webp',
          multiple: true,
          min: 1,
          order: true,
          bento: '#file-input',
        },
        {
          kind: 'select',
          key: 'quality',
          label: 'Quality',
          hint: 'How much images are compressed in the PDF.',
          default: 'medium',
          options: [
            { value: 'high', label: 'High (larger file)' },
            { value: 'medium', label: 'Medium (balanced)' },
            { value: 'low', label: 'Low (smaller file)' },
          ],
          bento: '#jpg-pdf-quality',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Creating the PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
