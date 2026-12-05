import { defineTool } from '../spec';

/**
 * Protect PDF (src/pages/protect-pdf.html, logic/protect-pdf-page.ts):
 * qpdf, 256-bit AES. The encrypted PDF replaces the open document. With an
 * owner password every permission is denied at once (BentoPDF has no
 * per-permission choices). The passwords must never be stored or logged.
 */
export default defineTool({
  id: 'protect-pdf',
  groups: [
    {
      fields: [
        {
          // (blank, the page would say "Please enter a user password.")
          kind: 'password',
          key: 'userPassword',
          label: 'Password to open',
          required: true,
          default: '',
          placeholder: 'Needed to open the PDF',
          bento: '#user-password-input',
        },
        {
          kind: 'password',
          key: 'ownerPassword',
          label: 'Owner password',
          hint: 'Uses 256-bit AES. With an owner password, printing, copying and editing are all blocked; without one, there are no limits.',
          default: '',
          placeholder: 'Optional',
          bento: '#owner-password-input',
        },
      ],
    },
  ],
  action: {
    label: 'Protect',
    busy: 'Protecting…',
    bento: '#process-btn',
  },
  result: 'apply',
  // (PLACEMENT: without an owner password nothing is restricted, so it says so)
  done: (v) =>
    String(v.ownerPassword ?? '')
      ? 'Password added. Save to keep it.'
      : 'Password added. Save to keep it. There are no limits on printing or copying.',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
