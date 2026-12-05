import { defineTool } from '../spec';

/** Flatten PDF (src/pages/flatten-pdf.html, logic/flatten-pdf-page.ts):
 *  forms and comments are always both flattened. The open
 *  document first; extra PDFs are added after it (each pick appends), and
 *  open beside it. */
export default defineTool({
  id: 'flatten-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to flatten',
          hint: 'Add more to flatten them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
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
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
