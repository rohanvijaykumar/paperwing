import { defineTool } from '../spec';

/** EPUB to PDF (src/pages/epub-to-pdf.html, logic/epub-to-pdf-page.ts): each file becomes
 *  its own PDF (several come back as a ZIP) */
export default defineTool({
  id: 'epub-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'EPUB files',
          default: [],
          accept: '.epub,application/epub+zip',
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
