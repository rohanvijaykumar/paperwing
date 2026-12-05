import { defineTool } from '../spec';

/** Remove blank pages (src/pages/remove-blank-pages.html,
 *  logic/remove-blank-pages-page.ts). Two steps in BentoPDF: Detect finds
 *  the blank pages (shown as thumbnails, all chosen, click to keep one),
 *  then Remove deletes the chosen ones. Detect is pressed first; reviewing
 *  the pages found before removing isn't expressible: see spec-notes-D.md. */
export default defineTool({
  id: 'remove-blank-pages',
  groups: [
    {
      fields: [
        {
          kind: 'range',
          key: 'sensitivity',
          label: 'Sensitivity',
          hint: 'Higher finds only fully blank pages. Lower also finds pages with a little on them.',
          default: 80,
          min: 0,
          max: 100,
          step: 5,
          unit: '%',
          bento: '#sensitivity-slider',
        },
      ],
    },
  ],
  action: {
    label: 'Remove pages',
    busy: 'Removing pages…',
    bento: '#process-btn',
    // Detect Blank Pages: finds them and marks them all to be removed
    before: ['#detect-btn'],
  },
  result: 'apply',
  done: 'Removed the blank pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#remove-file':
      "the file card's remove: the open document isn't shown as a file",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
