import { defineTool } from '../spec';

const hasFiles = (v: Record<string, unknown>) =>
  ((v.files as unknown[]) ?? []).length > 0;

/** Images to PDF (src/pages/image-to-pdf.html, logic/image-to-pdf-page.ts):
 *  all images go into one PDF, one page each, in list order */
export default defineTool({
  id: 'image-to-pdf',
  input: 'none',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Images',
          hint: 'JPG, PNG, BMP, GIF, TIFF, PNM, PGM, PBM, PPM, PAM, JXR, JPX, JP2, PSD, SVG, HEIC, WebP',
          default: [],
          accept:
            '.jpg,.jpeg,.png,.bmp,.gif,.tiff,.tif,.pnm,.pgm,.pbm,.ppm,.pam,.jxr,.jpx,.jp2,.psd,.svg,.heic,.heif,.webp',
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
