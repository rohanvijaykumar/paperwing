import { defineTool } from '../spec';

/** Duplex collate (src/pages/duplex-collate.html,
 *  logic/duplex-collate-page.ts). The open document holds all the fronts,
 *  then all the backs. */
export default defineTool({
  id: 'duplex-collate',
  groups: [
    {
      fields: [
        {
          // (the page sets half the pages when it loads: read from it)
          kind: 'number',
          key: 'split',
          label: 'Fronts end after page',
          default: 1,
          min: 1,
          step: 1,
          fromPage: true,
          bento: '#split-page',
        },
        {
          kind: 'segmented',
          key: 'backOrder',
          label: 'Back pages',
          hint: 'Reverse suits a stack that was flipped over to scan the backs.',
          default: 'reverse',
          options: [
            { value: 'reverse', label: 'Reverse' },
            { value: 'keep', label: 'Keep as scanned' },
          ],
          bento: '#back-order',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'grouped',
          label: 'Split into documents',
          default: false,
          bento: '#export-grouped',
        },
        {
          kind: 'number',
          key: 'perDocument',
          label: 'Pages per document',
          hint: 'Saves one PDF per document.',
          default: 2,
          min: 1,
          step: 1,
          bento: '#pages-per-document',
          when: (v) => v.grouped === true,
        },
      ],
    },
  ],
  action: {
    label: 'Collate',
    busy: 'Collating…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Collated pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#auto-split-btn':
      'Use half: the field starts at half, read from the page (a reset button is a gap, notes)',
    '#confirm-cancel':
      "the page's Uneven blocks dialog: the engine asks it as a Paperwing dialog",
    '#confirm-proceed':
      "the page's Uneven blocks dialog: the engine asks it as a Paperwing dialog",
  },
});
