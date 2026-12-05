import { defineTool } from '../spec';

/** Unlock PDF (src/pages/unlock-pdf.html, logic/unlock-pdf-page.ts,
 *  utils/pdf-decrypt.ts): the open document saved without its password.
 *  Extra PDFs can be added and are unlocked too, with the same password
 *  (the page takes one password for all). With extras the page makes a ZIP:
 *  the document's copy (same name) replaces it, the others open as tabs. */
export default defineTool({
  id: 'unlock-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'password',
          key: 'password',
          label: 'Password',
          hint: 'The password that protects the document.',
          default: '',
          placeholder: 'Enter the PDF password',
          required: true,
          bento: '#password-input',
        },
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to unlock',
          hint: 'Added files are unlocked with the same password.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Remove password',
    busy: 'Removing password…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Removed the password. Save to keep the change.',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
