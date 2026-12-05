import { defineTool } from '../spec';

const hasOverlay = (v: Record<string, unknown>) =>
  ((v.overlay as unknown[]) ?? []).length > 0;

/** PDF overlay (src/pages/overlay-pdf.html, logic/overlay-pdf-page.ts,
 *  qpdf): the open document is the base (the shell gives it to
 *  #base-file-input, the page's first file input) */
export default defineTool({
  id: 'overlay-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'overlay',
          label: 'PDFs',
          hint: 'Choose the PDF to put on (or behind) the open document.',
          roles: ['Base', 'Overlay'],
          default: [],
          accept: 'application/pdf',
          multiple: false,
          min: 1,
          bento: '#overlay-file-input',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'segmented',
          key: 'mode',
          label: 'Mode',
          default: 'overlay',
          options: [
            { value: 'overlay', label: 'Overlay: on top' },
            { value: 'underlay', label: 'Underlay: behind' },
          ],
          bento: '#mode-select',
          when: hasOverlay,
        },
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          hint: 'The pages of this document to apply it to.',
          default: '',
          bento: '#page-range',
          when: hasOverlay,
        },
        {
          kind: 'checkbox',
          key: 'repeat',
          label: 'Repeat the overlay if the base is longer',
          default: true,
          bento: '#repeat-toggle',
          when: hasOverlay,
        },
      ],
    },
  ],
  action: {
    label: (v) => (v.mode === 'underlay' ? 'Apply underlay' : 'Apply overlay'),
    busy: 'Applying…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: (v) =>
    v.mode === 'underlay' ? 'Applied the underlay' : 'Applied the overlay',
  ignore: {
    '#base-file-input': 'the open document (the base), given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // The overlay file reveals the options
  sequence: ['overlay'],
});
