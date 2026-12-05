import { defineTool } from '../spec';

/** Remove restrictions (src/pages/remove-restrictions.html,
 *  logic/remove-restrictions-page.ts): qpdf --decrypt
 *  --remove-restrictions, with the owner password when one is given */
export default defineTool({
  id: 'remove-restrictions',
  groups: [
    {
      fields: [
        {
          kind: 'password',
          key: 'ownerPassword',
          label: 'Owner password (optional)',
          hint: 'Leave empty if the document has no owner password.',
          default: '',
          placeholder: 'Enter the owner password if needed',
          bento: '#owner-password-remove',
        },
        {
          kind: 'note',
          key: 'about',
          label:
            "What's removed: password protection; printing, editing and copying restrictions; other security limits.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Remove restrictions',
    busy: 'Removing restrictions…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Removed the restrictions',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
