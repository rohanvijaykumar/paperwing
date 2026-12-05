import { defineTool } from '../spec';

/** Font to outline (src/pages/font-to-outline.html,
 *  logic/font-to-outline-page.ts, Ghostscript). The open document only
 *  (decided): the page's extra files aren't offered. */
export default defineTool({
  id: 'font-to-outline',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            "Turns all text into shapes, so it looks the same everywhere and needs no fonts. Text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to outlines',
    busy: 'Converting to outlines…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Converted text to outlines',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#add-more-btn': 'extra files: the open document only (decided)',
    '#clear-files-btn': 'extra files: the open document only (decided)',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
