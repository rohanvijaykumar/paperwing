import { defineTool } from '../spec';

/** PDF to TIFF (src/pages/pdf-to-tiff.html, logic/pdf-to-tiff-page.ts) */
export default defineTool({
  // CCITT Group 4 sets black & white, as the page does
  link: (changed, v) =>
    (changed === null || changed === 'compression') &&
    v.compression === 'ccittfax4'
      ? { colour: 'bw' }
      : undefined,
  id: 'pdf-to-tiff',
  groups: [
    {
      fields: [
        {
          kind: 'range',
          key: 'dpi',
          label: 'Resolution',
          hint: 'Higher DPI is better for printing but makes larger files.',
          default: 300,
          min: 72,
          max: 600,
          step: 1,
          unit: 'DPI',
          bento: '#tiff-dpi',
        },
        {
          kind: 'select',
          key: 'compression',
          label: 'Compression',
          hint: 'LZW and Deflate are lossless. CCITT Group 4 suits black-and-white scans.',
          default: 'lzw',
          options: [
            { value: 'lzw', label: 'LZW, lossless' },
            { value: 'deflate', label: 'Deflate, lossless' },
            { value: 'ccittfax4', label: 'CCITT Group 4, black & white' },
            { value: 'jpeg', label: 'JPEG, lossy' },
            { value: 'packbits', label: 'PackBits' },
            { value: 'none', label: 'None' },
          ],
          bento: '#tiff-compression',
        },
        {
          // With CCITT Group 4 the page sets black & white itself (on the
          // compression's change); the panel shows it set and locked
          kind: 'select',
          key: 'colour',
          label: 'Colour',
          default: 'rgb',
          options: [
            { value: 'rgb', label: 'Colour' },
            { value: 'greyscale', label: 'Greyscale' },
            { value: 'bw', label: 'Black & white' },
          ],
          bento: '#tiff-color-mode',
          readOnly: (v) => v.compression === 'ccittfax4',
        },
        {
          kind: 'checkbox',
          key: 'multiPage',
          label: 'Save as one multi-page TIFF',
          default: false,
          bento: '#tiff-multipage',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to TIFF',
    busy: 'Converting to TIFF…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to TIFF',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
