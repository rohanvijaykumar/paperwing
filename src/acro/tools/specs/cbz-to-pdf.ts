import { defineTool } from '../spec';

/** CBZ to PDF (src/pages/cbz-to-pdf.html, logic/cbz-to-pdf-page.ts).
 *  One archive makes one PDF; several make a ZIP of PDFs. */
export default defineTool({
  id: 'cbz-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Comic archives',
          hint: 'CBZ or CBR. Each archive becomes one PDF.',
          default: [],
          accept:
            '.cbz,.cbr,application/x-cbz,application/x-cbr,application/vnd.comicbook+zip,application/vnd.comicbook-rar',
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
