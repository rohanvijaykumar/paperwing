import { defineTool } from '../spec';

/** ODT to PDF (src/pages/odt-to-pdf.html, logic/odt-to-pdf-page.ts): each file becomes
 *  its own PDF (several come back as a ZIP) */
export default defineTool({
  id: 'odt-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'ODT files',
          default: [],
          accept: '.odt,application/vnd.oasis.opendocument.text',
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
