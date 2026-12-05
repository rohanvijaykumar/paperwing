import { defineTool } from '../spec';

/**
 * Rasterize PDF (src/pages/rasterize-pdf.html, logic/rasterize-pdf-page.ts).
 * The open document is loaded first; extra PDFs are added after it (the
 * page appends every pick, and ignores an empty one). JPEG quality is fixed
 * at 95.
 */
export default defineTool({
  id: 'rasterize-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to rasterize',
          hint: 'Add more to rasterize them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
        {
          kind: 'select',
          key: 'dpi',
          label: 'Resolution',
          default: '150',
          options: [
            { value: '72', label: '72 DPI, screen' },
            { value: '150', label: '150 DPI' },
            { value: '200', label: '200 DPI, good' },
            { value: '300', label: '300 DPI, print' },
            { value: '600', label: '600 DPI, high quality' },
          ],
          bento: '#rasterize-dpi',
        },
        {
          kind: 'select',
          key: 'format',
          label: 'Image format',
          default: 'png',
          options: [
            { value: 'png', label: 'PNG, lossless' },
            { value: 'jpeg', label: 'JPEG, smaller files' },
          ],
          bento: '#rasterize-format',
        },
        {
          kind: 'checkbox',
          key: 'greyscale',
          label: 'Greyscale',
          default: false,
          bento: '#rasterize-grayscale',
        },
      ],
    },
  ],
  action: {
    label: 'Rasterize',
    busy: 'Rasterizing…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Rasterized',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
