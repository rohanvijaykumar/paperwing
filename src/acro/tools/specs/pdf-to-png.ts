import { defineTool } from '../spec';

/** PDF to PNG (src/pages/pdf-to-png.html, logic/pdf-to-png-page.ts) */
export default defineTool({
  id: 'pdf-to-png',
  groups: [
    {
      fields: [
        {
          kind: 'range',
          key: 'scale',
          label: 'Image scale',
          hint: 'A higher scale gives sharper, larger images.',
          default: 2,
          min: 1,
          max: 3,
          step: 0.1,
          unit: '×',
          bento: '#png-scale',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PNG',
    busy: 'Converting to PNG…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to PNG',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
