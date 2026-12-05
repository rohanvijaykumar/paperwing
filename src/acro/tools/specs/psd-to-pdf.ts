import { defineTool } from '../spec';

/**
 * PSD to PDF (src/pages/psd-to-pdf.html, logic/psd-to-pdf-page.ts):
 * PyMuPDF. Starts empty. One file: one PDF; several: one merged PDF
 * (psd_to_pdf.pdf), in the list's order.
 */
export default defineTool({
  id: 'psd-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PSD files',
          hint: 'Several files make one PDF, in this order.',
          default: [],
          accept: '.psd',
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
    busy: 'Converting to PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
