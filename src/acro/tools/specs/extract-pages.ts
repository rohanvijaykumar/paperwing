import { defineTool } from '../spec';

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
      ],
    },
  ],
  action: {
    label: 'Extract pages',
    busy: 'Extracting pages…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Extracted pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
