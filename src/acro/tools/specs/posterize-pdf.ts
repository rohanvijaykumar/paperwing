import { defineTool } from '../spec';

/**
 * Posterize PDF (src/pages/posterize-pdf.html, logic/posterize-page.ts).
 * Each page in the range becomes rows × columns pages; pages outside the
 * range are left out. The tile grid preview on the page (built
 * separately) is drawn by Paperwing's viewer from these values: the page's
 * own canvas and pager aren't used.
 */
export default defineTool({
  id: 'posterize-pdf',
  groups: [
    {
      title: 'Grid layout',
      fields: [
        {
          kind: 'number',
          key: 'rows',
          label: 'Rows',
          default: 1,
          min: 1,
          bento: '#posterize-rows',
        },
        {
          kind: 'number',
          key: 'cols',
          label: 'Columns',
          default: 2,
          min: 1,
          bento: '#posterize-cols',
        },
      ],
    },
    {
      title: 'Output page',
      fields: [
        {
          kind: 'select',
          key: 'pageSize',
          label: 'Page size',
          default: 'A4',
          options: [
            { value: 'A4', label: 'A4' },
            { value: 'Letter', label: 'Letter' },
            { value: 'Legal', label: 'Legal' },
            { value: 'A3', label: 'A3' },
            { value: 'A5', label: 'A5' },
          ],
          bento: '#output-page-size',
        },
        {
          kind: 'select',
          key: 'orientation',
          label: 'Orientation',
          default: 'auto',
          options: [
            { value: 'auto', label: 'Auto, follows each page' },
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
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          hint: 'Pages outside the range are left out of the result.',
          default: '',
          bento: '#page-range',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'segmented',
          key: 'scaling',
          label: 'Content scaling',
          default: 'fit',
          options: [
            { value: 'fit', label: 'Fit' },
            { value: 'fill', label: 'Fill' },
          ],
          hint: 'Fit keeps everything but may add margins. Fill fills the page but may crop.',
          bento: (v) => ({ ['scaling-mode=' + v]: true }),
        },
        {
          kind: 'number',
          key: 'overlap',
          label: 'Overlap',
          hint: 'For putting the tiles together.',
          default: 0,
          min: 0,
          bento: '#overlap',
        },
        {
          kind: 'select',
          key: 'overlapUnits',
          label: 'Overlap units',
          default: 'pt',
          options: [
            { value: 'pt', label: 'pt' },
            { value: 'in', label: 'in' },
            { value: 'mm', label: 'mm' },
          ],
          bento: '#overlap-units',
        },
      ],
    },
  ],
  action: {
    label: 'Posterize',
    busy: 'Posterizing…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Posterized the PDF',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#prev-preview-page':
      "the page's own preview pager: Paperwing's page navigation",
    '#next-preview-page':
      "the page's own preview pager: Paperwing's page navigation",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
