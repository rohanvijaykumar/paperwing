import { defineTool } from '../spec';

const hasFiles = (v: Record<string, unknown>) =>
  ((v.files as unknown[]) ?? []).length > 0;

/** JPG to PDF (src/pages/jpg-to-pdf.html, logic/jpg-to-pdf-page.ts): all
 *  images go into one PDF, one page each, in list order */
export default defineTool({
  id: 'jpg-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Images',
          hint: 'JPG, JPEG, JP2, JPX images',
          default: [],
          accept: 'image/jpeg, image/jpg, image/jp2, .jp2, .jpx, .jpeg, .jpg',
          multiple: true,
          min: 1,
          order: true,
          bento: '#file-input',
        },
        {
          kind: 'select',
          key: 'quality',
          label: 'Quality',
          hint: 'Lower quality makes a smaller file.',
          default: 'medium',
          options: [
            { value: 'high', label: 'High (original images)' },
            { value: 'medium', label: 'Medium (balanced)' },
            { value: 'low', label: 'Low (smallest file)' },
          ],
          bento: '#jpg-pdf-quality',
          // (the page shows it once there's a file)
          when: hasFiles,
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
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
