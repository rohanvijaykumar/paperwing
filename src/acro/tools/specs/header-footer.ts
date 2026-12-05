import { defineTool } from '../spec';

/** Header & footer (src/pages/header-footer.html,
 *  logic/header-footer-page.ts): Helvetica, 40 pt from the edges (fixed) */
export default defineTool({
  id: 'header-footer',
  groups: [
    {
      fields: [
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          default: '',
          bento: '#page-range',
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
          default: 10,
          min: 6,
          max: 24,
          unit: 'pt',
          bento: '#font-size',
        },
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          default: '#000000',
          bento: '#font-color',
        },
      ],
    },
    {
      title: 'Header',
      fields: [
        {
          kind: 'text',
          key: 'headerLeft',
          label: 'Left',
          default: '',
          bento: '#header-left',
        },
        {
          kind: 'text',
          key: 'headerCenter',
          label: 'Centre',
          default: '',
          bento: '#header-center',
        },
        {
          kind: 'text',
          key: 'headerRight',
          label: 'Right',
          default: '',
          bento: '#header-right',
        },
      ],
    },
    {
      title: 'Footer',
      fields: [
        {
          kind: 'text',
          key: 'footerLeft',
          label: 'Left',
          default: '',
          bento: '#footer-left',
        },
        {
          kind: 'text',
          key: 'footerCenter',
          label: 'Centre',
          default: '',
          bento: '#footer-center',
        },
        {
          kind: 'text',
          key: 'footerRight',
          label: 'Right',
          default: '',
          bento: '#footer-right',
        },
        {
          kind: 'note',
          key: 'placeholders',
          label:
            'Use {page} for the page number and {total} for the number of pages.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Add header & footer',
    busy: 'Adding header & footer…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added header & footer',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
