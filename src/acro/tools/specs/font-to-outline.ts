import { defineTool } from '../spec';

/** Font to outline (src/pages/font-to-outline.html,
 *  logic/font-to-outline-page.ts, Ghostscript). The open
 *  document first; extra PDFs are added after it (each pick appends), and
 *  open beside it. */
export default defineTool({
  id: 'font-to-outline',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to convert',
          hint: 'Add more to convert them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
        {
          kind: 'note',
          key: 'about',
          label:
            "Turns all text into shapes, so it looks the same everywhere and needs no fonts. Text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to outlines',
    busy: 'Converting to outlines…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Converted text to outlines',
  ignore: {
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
