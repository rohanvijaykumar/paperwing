import { defineTool } from '../spec';

/** N-up (src/pages/n-up-pdf.html, logic/n-up-pdf-page.ts): a new document
 *  with several pages on each sheet */
export default defineTool({
  id: 'n-up-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'perSheet',
          label: 'Pages per sheet',
          default: '4',
          options: [
            { value: '2', label: '2 (side by side)' },
            { value: '4', label: '4 (2 × 2)' },
            { value: '9', label: '9 (3 × 3)' },
            { value: '16', label: '16 (4 × 4)' },
          ],
          bento: '#pages-per-sheet',
        },
        {
          kind: 'select',
          key: 'sheetSize',
          label: 'Sheet size',
          default: 'Letter',
          options: [
            { value: 'Letter', label: 'Letter (8.5 × 11 in)' },
            { value: 'A4', label: 'A4' },
            { value: 'Legal', label: 'Legal' },
            { value: 'A3', label: 'A3' },
          ],
          bento: '#output-page-size',
        },
        {
          kind: 'select',
          key: 'orientation',
          label: 'Orientation',
          default: 'auto',
          options: [
            { value: 'auto', label: 'Auto' },
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' },
          ],
          bento: '#output-orientation',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'checkbox',
          key: 'margins',
          label: 'Margins',
          hint: 'Adds a 0.5 in margin and a small gap between pages.',
          default: false,
          bento: '#add-margins',
        },
        {
          kind: 'checkbox',
          key: 'border',
          label: 'Border',
          default: false,
          bento: '#add-border',
        },
        {
          kind: 'color',
          key: 'borderColor',
          label: 'Border colour',
          default: '#000000',
          bento: '#border-color',
          when: (v) => v.border === true,
        },
      ],
    },
  ],
  action: {
    label: 'Create N-up PDF',
    busy: 'Creating N-up PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Created N-up PDF',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // Border reveals its colour
  sequence: ['border'],
});
