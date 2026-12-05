import { defineTool } from '../spec';

/** Duplex collate (src/pages/duplex-collate.html,
 *  logic/duplex-collate-page.ts). The open document holds all the fronts,
 *  then all the backs. Collated pages replace it; split into documents,
 *  each opens in its own tab. The page's own banner, summary and warning
 *  are read from it as the options change. */
export default defineTool({
  id: 'duplex-collate',
  groups: [
    {
      fields: [
        {
          // An odd page count (the page's banner)
          kind: 'note',
          key: 'oddPages',
          label: '',
          default: '',
          live: '#odd-page-banner',
        },
        {
          // (the page sets half the pages when it loads: read from it)
          kind: 'number',
          key: 'split',
          label: 'Fronts end after page',
          default: 1,
          min: 1,
          step: 1,
          maxPageCount: true,
          fromPage: true,
          bento: '#split-page',
          // (the page's Use half: Math.ceil(total / 2))
          reset: {
            label: 'Use half',
            value: (ctx) => Math.max(1, Math.ceil(ctx.pageCount / 2)),
          },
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
        {
          kind: 'note',
          key: 'summary',
          label: '',
          default: '',
          live: '#duplex-preview-summary',
        },
        {
          kind: 'note',
          key: 'mismatch',
          label: '',
          default: '',
          live: '#duplex-warning',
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
  // (split into documents, each is a file of its own)
  result: (v) => (v.grouped === true ? 'tab' : 'apply'),
  done: 'Collated pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#auto-split-btn':
      "Use half: the field's own Use half button, which works it out the same way",
    '#confirm-cancel':
      "the page's Uneven blocks dialog: the engine asks it as a Paperwing dialog",
    '#confirm-proceed':
      "the page's Uneven blocks dialog: the engine asks it as a Paperwing dialog",
  },
});
