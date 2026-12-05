import { defineTool } from '../spec';

/** Add blank page (src/pages/add-blank-page.html,
 *  logic/add-blank-page-page.ts) */
export default defineTool({
  id: 'add-blank-page',
  groups: [
    {
      fields: [
        {
          kind: 'number',
          key: 'after',
          label: 'Insert after page',
          hint: "0 puts them before page 1, the last page's number at the end. Blank pages match page 1's size.",
          default: 0,
          min: 0,
          step: 1,
          bento: '#page-position',
        },
        {
          kind: 'number',
          key: 'count',
          label: 'Number of pages',
          default: 1,
          min: 1,
          step: 1,
          bento: '#page-count',
        },
      ],
    },
  ],
  action: {
    label: (v) =>
      Number(v.count) > 1 ? `Add ${v.count} blank pages` : 'Add blank page',
    busy: 'Adding pages…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added blank pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
