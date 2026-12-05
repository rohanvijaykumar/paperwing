import { defineTool } from '../spec';

/** Rotate PDF (src/pages/rotate-pdf.html, logic/rotate-pdf-page.ts):
 *  Left / Right turn every page by 90° (one press each), and each page's
 *  thumbnail has its own Left / Right (no ids). The per-page part is built
 *  separately on Paperwing's Page thumbnails. */
export default defineTool({
  id: 'rotate-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'segmented',
          key: 'direction',
          label: 'Direction',
          default: 'right',
          options: [
            { value: 'left', label: 'Counterclockwise 90°' },
            { value: 'right', label: 'Clockwise 90°' },
          ],
          // The page's Left / Right buttons: pressed once
          bento: (v) => ({ ['#rotate-all-' + v]: true }),
        },
      ],
    },
  ],
  action: {
    label: 'Rotate',
    busy: 'Rotating…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Rotated the pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
