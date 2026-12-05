import { defineTool } from '../spec';

/** FB2 to PDF (src/pages/fb2-to-pdf.html, logic/fb2-to-pdf-page.ts): each file becomes
 *  its own PDF (several come back as a ZIP) */
export default defineTool({
  id: 'fb2-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'FB2 files',
          default: [],
          accept: '.fb2,application/x-fictionbook+xml,text/xml',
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
