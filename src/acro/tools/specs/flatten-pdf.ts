import { defineTool } from '../spec';

/** Flatten PDF (src/pages/flatten-pdf.html, logic/flatten-pdf-page.ts):
 *  forms and comments are always both flattened. The open document only
 *  (decided): the page's extra files aren't offered. */
export default defineTool({
  id: 'flatten-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            "Turns form fields, comments and other interactive parts into plain page content. They can't be edited afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Flatten',
    busy: 'Flattening…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Flattened',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#add-more-btn': 'extra files: the open document only (decided)',
    '#clear-files-btn': 'extra files: the open document only (decided)',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
