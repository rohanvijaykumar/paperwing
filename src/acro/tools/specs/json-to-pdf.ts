import { defineTool } from '../spec';

/** JSON to PDF (src/pages/json-to-pdf.html, logic/json-to-pdf.ts): each
 *  file becomes its own PDF, always returned in a ZIP (unpacked into tabs) */
export default defineTool({
  id: 'json-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label: 'Only JSON files made by PDF to JSON work here.',
          default: '',
        },
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'JSON files',
          default: [],
          accept: 'application/json',
          multiple: true,
          min: 1,
          bento: '#jsonFiles',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Converting…',
    bento: '#convertBtn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  // (no loader or alert on this page: progress and errors are written here)
  status: '#status-message',
  ignore: {},
});
