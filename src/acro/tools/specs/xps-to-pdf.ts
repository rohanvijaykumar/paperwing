import { defineTool } from '../spec';

/** XPS to PDF (src/pages/xps-to-pdf.html, logic/xps-to-pdf-page.ts):
 *  PyMuPDF, no options. Each file becomes its own PDF (several come back as
 *  a ZIP) */
export default defineTool({
  id: 'xps-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'XPS, OXPS files',
          default: [],
          accept: '.xps,.oxps,application/vnd.ms-xpsdocument,application/oxps',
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
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
