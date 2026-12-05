import { defineTool } from '../spec';

/** Reverse pages (src/pages/reverse-pages.html,
 *  logic/reverse-pages-page.ts): the open document's pages, last first.
 *  Extra PDFs can be added and are reversed too. With extras the page makes
 *  a ZIP: the document's copy (same name) replaces it, the others open as
 *  tabs. */
export default defineTool({
  id: 'reverse-pages',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label: 'Reverses the page order: the first page becomes the last.',
          default: '',
        },
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to reverse',
          hint: 'Add more to reverse them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Reverse pages',
    busy: 'Reversing…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Reversed the pages',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
