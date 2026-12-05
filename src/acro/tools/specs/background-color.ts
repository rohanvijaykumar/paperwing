import { defineTool } from '../spec';
import { cssColor } from '../preview-draw';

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
  // The colour behind the page's content: drawn over the page, multiplied
  // (white becomes the colour, black stays), close to the engine's coloured
  // rectangle under the page; see preview-notes.md for where it differs
  preview: { tint: (v) => cssColor(v.color || '#FFFFCC') },
  result: 'apply',
  done: 'Changed background',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
