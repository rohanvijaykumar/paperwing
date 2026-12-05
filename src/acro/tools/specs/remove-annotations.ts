import { defineTool } from '../spec';

/** Remove annotations (src/pages/remove-annotations.html,
 *  logic/remove-annotations-page.ts): every annotation on every page goes
 *  (BentoPDF has no per-type or per-page choice) */
export default defineTool({
  id: 'remove-annotations',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            'Removes every annotation on every page, including links and form fields.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Remove annotations',
    busy: 'Removing annotations…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Removed all annotations',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#remove-file':
      "the file card's remove: the open document isn't shown as a file",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
