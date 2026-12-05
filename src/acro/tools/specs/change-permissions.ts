import { defineTool } from '../spec';

const withOwner = (v: Record<string, unknown>) => !!v.ownerPassword;

/** Change permissions (src/pages/change-permissions.html,
 *  logic/change-permissions-page.ts). Both passwords empty removes all
 *  protection. The permissions apply only with a permissions password.
 *  BentoPDF starts them all on every time (not the document's current
 *  permissions), so they aren't remembered either. */
export default defineTool({
  id: 'change-permissions',
  groups: [
    {
      title: 'Passwords',
      fields: [
        {
          kind: 'password',
          key: 'userPassword',
          label: 'Password to open',
          default: '',
          bento: '#new-user-password',
        },
        {
          kind: 'password',
          key: 'ownerPassword',
          label: 'Permissions password',
          hint: 'Needed to set permissions or an open password. Leave both empty to remove all protection.',
          default: '',
          bento: '#new-owner-password',
        },
      ],
    },
    {
      title: 'Permissions',
      fields: [
        {
          kind: 'checkbox',
          key: 'printing',
          label: 'Allow printing',
          default: true,
          remember: false,
          bento: '#allow-printing',
          when: withOwner,
        },
        {
          // (both of the page's boxes set the same qpdf flag)
          kind: 'checkbox',
          key: 'copying',
          label: 'Allow copying text and extracting pages',
          default: true,
          remember: false,
          bento: (v) => ({
            '#allow-copying': v,
            '#allow-page-extraction': v,
          }),
          when: withOwner,
        },
        {
          kind: 'checkbox',
          key: 'modifying',
          label: 'Allow changes',
          default: true,
          remember: false,
          bento: '#allow-modifying',
          when: withOwner,
        },
        {
          kind: 'checkbox',
          key: 'annotating',
          label: 'Allow comments',
          default: true,
          remember: false,
          bento: '#allow-annotating',
          when: withOwner,
        },
        {
          kind: 'checkbox',
          key: 'forms',
          label: 'Allow filling forms',
          default: true,
          remember: false,
          bento: '#allow-filling-forms',
          when: withOwner,
        },
        {
          kind: 'checkbox',
          key: 'assembly',
          label: 'Allow assembling pages',
          default: true,
          remember: false,
          bento: '#allow-document-assembly',
          when: withOwner,
        },
      ],
    },
  ],
  action: {
    label: (v) =>
      v.userPassword || v.ownerPassword
        ? 'Change permissions'
        : 'Remove protection',
    busy: 'Applying…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Changed permissions',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#current-password':
      'the document arrives unlocked (the shell asked for its password on opening)',
  },
});
