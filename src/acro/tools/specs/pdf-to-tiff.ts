import { defineTool } from '../spec';

/** PDF to TIFF (src/pages/pdf-to-tiff.html, logic/pdf-to-tiff-page.ts) */
export default defineTool({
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
          // compression's change), so it isn't sent then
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
          when: (v) => v.compression !== 'ccittfax4',
        },
        {
          kind: 'note',
          key: 'bwNote',
          label: 'CCITT Group 4 saves in black & white.',
          default: '',
          when: (v) => v.compression === 'ccittfax4',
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
    label: 'Convert',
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
