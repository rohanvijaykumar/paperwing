import { defineTool } from '../spec';

/**
 * Pages to PDF (src/pages/pages-to-pdf.html, logic/pages-to-pdf-page.ts):
 * Apple Pages files, converted by LibreOffice. Starts empty. One file: a
 * new tab; several: the engine's ZIP of PDFs.
 */
export default defineTool({
  id: 'pages-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Pages files',
          default: [],
          accept: '.pages',
          multiple: true,
          min: 1,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Converting to PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
