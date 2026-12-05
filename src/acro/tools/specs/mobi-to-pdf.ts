import { defineTool } from '../spec';

/** MOBI to PDF (src/pages/mobi-to-pdf.html, logic/mobi-to-pdf-page.ts): each file becomes
 *  its own PDF (several come back as a ZIP) */
export default defineTool({
  id: 'mobi-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'MOBI files',
          default: [],
          accept: '.mobi,application/x-mobipocket-ebook',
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
