import { defineTool } from '../spec';

/** CSV to PDF (src/pages/csv-to-pdf.html, logic/csv-to-pdf-page.ts). No
 *  options: an A4 landscape table, first row as the header. One CSV makes
 *  one PDF; several make a ZIP of PDFs. */
export default defineTool({
  id: 'csv-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'CSV files',
          hint: 'Each file becomes one PDF, with the first row as the header.',
          default: [],
          accept: '.csv,text/csv',
          multiple: true,
          min: 1,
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
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
  },
});
