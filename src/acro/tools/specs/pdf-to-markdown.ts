import { defineTool } from '../spec';

/**
 * PDF to Markdown (src/pages/pdf-to-markdown.html,
 * logic/pdf-to-markdown-page.ts). The open document is loaded first; extra
 * PDFs are added after it (the page appends every pick, and ignores an
 * empty one).
 */
export default defineTool({
  id: 'pdf-to-markdown',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'More PDFs',
          hint: 'The open document is always converted first.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
        {
          kind: 'checkbox',
          key: 'images',
          label: 'Include images',
          hint: 'Embeds images in the file as base64.',
          default: false,
          bento: '#include-images',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to Markdown',
    busy: 'Converting to Markdown…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to Markdown',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
