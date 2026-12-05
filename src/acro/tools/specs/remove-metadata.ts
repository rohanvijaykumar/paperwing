import { defineTool } from '../spec';

/** Remove metadata (src/pages/remove-metadata.html,
 *  logic/remove-metadata-page.ts): no options */
export default defineTool({
  id: 'remove-metadata',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            "What's removed: title, author, subject and keywords; creator and producer; creation and modification dates; XMP metadata; document IDs; private app data (PieceInfo).",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Remove metadata',
    busy: 'Removing metadata…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Removed the metadata',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
