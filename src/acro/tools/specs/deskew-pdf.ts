import { defineTool } from '../spec';

/** Deskew PDF (src/pages/deskew-pdf.html, logic/deskew-pdf-page.ts). The
 *  open document is straightened; extra PDFs are added after it (each pick
 *  appends) and each is downloaded on its own. */
export default defineTool({
  id: 'deskew-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to straighten',
          hint: 'Add more to straighten them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
      ],
    },
    {
      title: 'Options',
      fields: [
        {
          kind: 'select',
          key: 'threshold',
          label: 'Sensitivity',
          hint: 'Pages tilted less than this are left alone.',
          default: '0.5',
          options: [
            { value: '0.1', label: '0.1° (very sensitive)' },
            { value: '0.5', label: '0.5°' },
            { value: '1.0', label: '1.0°' },
            { value: '2.0', label: '2.0° (less sensitive)' },
          ],
          bento: '#deskew-threshold',
        },
        {
          kind: 'select',
          key: 'dpi',
          label: 'Quality',
          hint: 'Also the resolution of the result.',
          default: '150',
          options: [
            { value: '100', label: '100 DPI (fast)' },
            { value: '150', label: '150 DPI' },
            { value: '200', label: '200 DPI' },
            { value: '300', label: '300 DPI' },
          ],
          bento: '#deskew-dpi',
        },
        {
          kind: 'note',
          key: 'raster',
          label:
            "Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Deskew',
    busy: 'Deskewing…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Deskewed',
  // (per-page angles: shown in the page after a run, for the last file)
  info: '#results-area',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
  },
});
