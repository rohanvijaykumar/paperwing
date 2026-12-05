import { defineTool } from '../spec';

/** Background colour (src/pages/background-color.html,
 *  logic/background-color-page.ts) */
export default defineTool({
  id: 'background-color',
  groups: [
    {
      fields: [
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          hint: 'Shows only where a page has no fill of its own.',
          default: '#FFFFCC',
          bento: '#background-color',
        },
      ],
    },
  ],
  action: {
    label: 'Change background',
    busy: 'Changing background…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Changed background',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
