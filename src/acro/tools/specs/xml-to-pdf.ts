import { defineTool } from '../spec';

/** XML to PDF (src/pages/xml-to-pdf.html, logic/xml-to-pdf-page.ts):
 *  laid out as tables on landscape A4 (fixed), no options. Each file
 *  becomes its own PDF (several come back as a ZIP) */
export default defineTool({
  id: 'xml-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'XML files',
          default: [],
          accept: '.xml',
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
