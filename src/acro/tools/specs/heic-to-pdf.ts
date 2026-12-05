import { defineTool } from '../spec';

/** HEIC to PDF (src/pages/heic-to-pdf.html, logic/heic-to-pdf-page.ts): all
 *  images go into one PDF, one page each, in list order */
export default defineTool({
  id: 'heic-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Images',
          hint: 'HEIC/HEIF images, one page each, in this order',
          default: [],
          accept: '.heic,.heif',
          multiple: true,
          min: 1,
          order: true,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Converting…',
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
