import { defineTool } from '../spec';

/** BMP to PDF (src/pages/bmp-to-pdf.html, logic/bmp-to-pdf-page.ts) */
export default defineTool({
  id: 'bmp-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'BMP images',
          hint: 'One page per image, in this order.',
          default: [],
          accept: 'image/bmp,.bmp',
          multiple: true,
          min: 1,
          order: true,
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
