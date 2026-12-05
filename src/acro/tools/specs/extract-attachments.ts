import { defineTool } from '../spec';

/** Extract attachments (src/pages/extract-attachments.html,
 *  logic/extract-attachments-page.ts): every attachment of every file, in
 *  one ZIP. A new pick replaces the page's list, so the open document is
 *  given as one row of the list, with the other files, all at once. */
export default defineTool({
  id: 'extract-attachments',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'Every attachment of every file is saved.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 1,
          includeDoc: true,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Extract attachments',
    busy: 'Extracting attachments…',
    bento: '#process-btn',
  },
  // (its worker's errors are written there, not alerted)
  status: '#status-message',
  result: 'files',
  done: 'Extracted attachments',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
