import { defineTool } from '../spec';

/** Divide pages (src/pages/divide-pages.html, logic/divide-pages-page.ts) */
export default defineTool({
  id: 'divide-pages',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'how',
          label:
            'Each chosen page becomes two: left and right halves, or top and bottom.',
          default: '',
        },
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          default: '',
          bento: '#page-range',
        },
        {
          kind: 'segmented',
          key: 'split',
          label: 'Split',
          default: 'vertical',
          options: [
            { value: 'vertical', label: 'Left and right' },
            { value: 'horizontal', label: 'Top and bottom' },
          ],
          bento: '#split-type',
        },
      ],
    },
  ],
  action: {
    label: 'Divide pages',
    busy: 'Dividing pages…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Divided pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
