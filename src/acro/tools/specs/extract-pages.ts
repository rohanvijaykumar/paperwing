import { defineTool } from '../spec';
import { parsePageRange } from '../page-select';

/** Extract pages (src/pages/extract-pages.html, logic/extract-pages-page.ts):
 *  one PDF per chosen page, in a ZIP. The pages are also picked on Page
 *  thumbnails (built separately), which fills this range. */
export default defineTool({
  id: 'extract-pages',
  groups: [
    {
      fields: [
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          hint: 'e.g. 2, 4-6, 9',
          default: '',
          // (blank isn't every page here: the page asks for pages)
          required: true,
          bento: '#pages-to-extract',
        },
        // (Paperwing's own: the page only makes the files)
        {
          kind: 'checkbox',
          key: 'deleteAfter',
          label: 'Delete the pages afterwards',
          hint: "They leave this document once they're saved. Undo brings them back.",
          default: false,
          remember: false,
          openOnly: true,
        },
      ],
    },
  ],
  action: {
    label: 'Extract pages',
    busy: 'Extracting pages…',
    bento: '#process-btn',
  },
  result: 'files',
  removes: (v, ctx) =>
    v.deleteAfter
      ? parsePageRange(String(v.pages ?? ''), ctx.pageCount).pages
      : [],
  done: 'Extracted pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
