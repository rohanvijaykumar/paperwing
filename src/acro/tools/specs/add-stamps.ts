import { defineTool } from '../spec';

/** Add stamps (src/pages/add-stamps.html, logic/add-stamps.ts). Picking,
 *  creating and placing stamps happens in the page's annotation viewer
 *  (an iframe); natively that's the floating toolbar and the page, built
 *  separately (spec-notes-A.md). The panel keeps the page's one option. */
export default defineTool({
  id: 'add-stamps',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'how',
          label: 'Pick a stamp in the toolbar, then click the page.',
          default: '',
        },
        {
          kind: 'text',
          key: 'username',
          label: 'Name on stamps',
          hint: 'Used where a stamp shows your name. Empty is Unknown user.',
          default: '',
          placeholder: 'Your name',
          bento: '#stamp-username',
        },
      ],
    },
  ],
  action: {
    label: 'Add stamps',
    busy: 'Adding stamps…',
    bento: '#save-stamped-btn',
  },
  result: 'apply',
  done: 'Added stamps',
  ignore: {
    '#pdfFile': 'the open document, given by the shell',
  },
});
