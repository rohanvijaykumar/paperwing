import { defineTool } from '../spec';

/** Page numbers (src/pages/page-numbers.html, logic/page-numbers-page.ts) */
export default defineTool({
  id: 'page-numbers',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'position',
          label: 'Position',
          default: 'bottom-center',
          options: [
            { value: 'bottom-center', label: 'Bottom centre' },
            { value: 'bottom-left', label: 'Bottom left' },
            { value: 'bottom-right', label: 'Bottom right' },
            { value: 'top-center', label: 'Top centre' },
            { value: 'top-left', label: 'Top left' },
            { value: 'top-right', label: 'Top right' },
          ],
          bento: '#position',
        },
        {
          kind: 'segmented',
          key: 'format',
          label: 'Format',
          default: 'page_only',
          options: [
            { value: 'page_only', label: '1, 2, 3' },
            { value: 'page_x_of_y', label: '1 / 5, 2 / 5' },
          ],
          bento: '#number-format',
        },
      ],
    },
    {
      title: 'Text',
      fields: [
        {
          kind: 'number',
          key: 'size',
          label: 'Font size',
          default: 12,
          min: 6,
          max: 72,
          unit: 'pt',
          bento: '#font-size',
        },
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          default: '#000000',
          bento: '#text-color',
        },
      ],
    },
  ],
  action: {
    label: 'Add page numbers',
    busy: 'Adding page numbers…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added page numbers',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
