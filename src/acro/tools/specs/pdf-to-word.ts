import { defineTool } from '../spec';

/**
 * PDF to Word (src/pages/pdf-to-word.html, logic/pdf-to-word-page.ts). The
 * open document is loaded first; extra PDFs are added after it (the page
 * appends every pick, and ignores an empty one).
 */
export default defineTool({
  id: 'pdf-to-word',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'More PDFs',
          hint: 'The open document is always converted first.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to Word',
    busy: 'Converting to Word…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to Word',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
