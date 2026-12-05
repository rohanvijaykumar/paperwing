import { defineTool } from '../spec';

/** Add attachments (src/pages/add-attachments.html,
 *  logic/add-attachments-page.ts) */
export default defineTool({
  id: 'add-attachments',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'attachments',
          label: 'Files to attach',
          hint: 'Any type of file.',
          default: [],
          accept: '',
          multiple: true,
          min: 1,
          bento: '#attachment-files-input',
        },
      ],
    },
    {
      title: 'Options',
      fields: [
        {
          kind: 'segmented',
          key: 'level',
          label: 'Attach to',
          default: 'document',
          options: [
            { value: 'document', label: 'Document' },
            { value: 'page', label: 'Pages' },
          ],
          bento: (v) => ({ ['attachment-level=' + v]: true }),
        },
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          hint: 'Each file is attached to every page listed.',
          default: '',
          required: true,
          bento: '#attachment-page-range',
          when: (v) => v.level === 'page',
        },
      ],
    },
  ],
  action: {
    label: 'Add attachments',
    busy: 'Attaching…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added attachments',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // (the level and pages controls appear once there's a file)
  sequence: ['attachments'],
});
