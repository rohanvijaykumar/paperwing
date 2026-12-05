import { defineTool } from '../spec';

/** RTF to PDF (src/pages/rtf-to-pdf.html, logic/rtf-to-pdf-page.ts):
 *  LibreOffice, no options. Each file becomes its own PDF (several come
 *  back as a ZIP) */
export default defineTool({
  id: 'rtf-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'RTF files',
          default: [],
          accept: '.rtf,text/rtf,application/rtf',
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
