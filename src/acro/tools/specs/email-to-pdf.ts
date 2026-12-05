import { defineTool } from '../spec';

/** Email to PDF (src/pages/email-to-pdf.html, logic/email-to-pdf-page.ts).
 *  One email makes one PDF; several make a ZIP of PDFs. */
export default defineTool({
  id: 'email-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Emails',
          hint: 'EML or MSG. Each email becomes one PDF.',
          default: [],
          accept: '.eml,.msg,message/rfc822,application/vnd.ms-outlook',
          multiple: true,
          min: 1,
          bento: '#file-input',
        },
      ],
    },
    {
      title: 'Conversion options',
      fields: [
        {
          kind: 'segmented',
          key: 'pageSize',
          label: 'Page size',
          default: 'a4',
          options: [
            { value: 'a4', label: 'A4' },
            { value: 'letter', label: 'Letter' },
            { value: 'legal', label: 'Legal' },
          ],
          bento: '#page-size',
        },
        {
          kind: 'checkbox',
          key: 'ccBcc',
          label: 'Include CC and BCC',
          default: true,
          bento: '#include-cc-bcc',
        },
        {
          kind: 'checkbox',
          key: 'attachments',
          label: 'List attachments',
          default: true,
          bento: '#include-attachments',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Converting…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
  },
});
