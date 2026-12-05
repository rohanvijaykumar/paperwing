import { defineTool } from '../spec';

/** PDF to WebP (src/pages/pdf-to-webp.html, logic/pdf-to-webp-page.ts) */
export default defineTool({
  id: 'pdf-to-webp',
  groups: [
    {
      fields: [
        {
          // Shown as a percentage; the page's slider is 0.1-1.0, step 0.01
          kind: 'range',
          key: 'quality',
          label: 'Image quality',
          hint: 'Higher quality makes larger files.',
          default: 85,
          min: 10,
          max: 100,
          step: 1,
          unit: '%',
          bento: (v) => ({ '#webp-quality': Number(v) / 100 }),
        },
      ],
    },
  ],
  action: {
    label: 'Convert to WebP',
    busy: 'Converting to WebP…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to WebP',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
