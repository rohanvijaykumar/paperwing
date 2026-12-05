import { defineTool } from '../spec';

/**
 * PowerPoint to PDF (src/pages/powerpoint-to-pdf.html,
 * logic/powerpoint-to-pdf-page.ts): .ppt, .pptx and .odp, converted by
 * LibreOffice. Starts empty. One file: a new tab; several: the engine's
 * ZIP of PDFs.
 */
export default defineTool({
  id: 'powerpoint-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Presentations',
          default: [],
          accept:
            '.ppt,.pptx,.odp,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation',
          multiple: true,
          min: 1,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF',
    busy: 'Converting to PDF…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
