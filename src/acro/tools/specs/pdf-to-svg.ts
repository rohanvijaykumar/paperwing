import { defineTool } from '../spec';

/**
 * PDF to SVG (src/pages/pdf-to-svg.html, logic/pdf-to-svg-page.ts). The
 * open document is loaded first; extra PDFs are added after it (the page
 * appends later picks, and ignores an empty one).
 */
export default defineTool({
  id: 'pdf-to-svg',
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
    label: 'Convert to SVG',
    busy: 'Converting to SVG…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to SVG',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
