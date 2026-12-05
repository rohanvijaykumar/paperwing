import { defineTool } from '../spec';

/**
 * PUB to PDF (src/pages/pub-to-pdf.html, logic/pub-to-pdf-page.ts):
 * Publisher files, converted by LibreOffice. Starts empty. One file: a new
 * tab; several: the engine's ZIP of PDFs.
 */
export default defineTool({
  id: 'pub-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Publisher files',
          default: [],
          accept: '.pub',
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
