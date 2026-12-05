import { defineTool } from '../spec';

/**
 * PDF to JSON (src/pages/pdf-to-json.html, logic/pdf-to-json.ts). Its own
 * shell: each pick *replaces* the page's list, so the open document is a
 * row of the Files list and every file goes in at once (includeDoc).
 * cpdf's JSON flags are fixed in the worker: no options.
 */
export default defineTool({
  id: 'pdf-to-json',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 1,
          includeDoc: true,
          bento: '#pdfFiles',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to JSON',
    busy: 'Converting to JSON…',
    bento: '#convertBtn',
  },
  result: 'files',
  done: 'Converted to JSON',
  // No alert or loader on this page: its status box says everything
  status: '#status-message',
  ignore: {},
});
