import { defineTool } from '../spec';

/** Combine files (src/pages/merge-pdf.html, logic/merge-pdf-page.ts,
 *  workers/merge.worker.js): the open document is one row of the list, and
 *  can be moved (decided). Page mode's page order and each file's page
 *  range need more than the spec has: see spec-notes-B. */
export default defineTool({
  id: 'merge-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'Combined in this order.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 2,
          includeDoc: true,
          order: true,
          bento: '#file-input',
        },
        {
          // BentoPDF's File Mode / Page Mode buttons, pressed (its page
          // grid, to put the pages in order, is built natively)
          kind: 'segmented',
          key: 'mode',
          label: 'Mode',
          hint: 'Pages: put the pages of all the files in any order.',
          default: 'file',
          options: [
            { value: 'file', label: 'Files' },
            { value: 'page', label: 'Pages' },
          ],
          bento: (v) => ({ ['#' + v + '-mode-btn']: true }),
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'retainLabels',
          label: "Keep each file's page labels",
          hint: 'Off: pages are numbered 1 to N. On: each file keeps its own labels (some may repeat).',
          default: false,
          bento: '#retain-page-labels',
        },
        {
          kind: 'checkbox',
          key: 'removeDuplicateFonts',
          label: 'Remove duplicate fonts',
          default: false,
          bento: '#remove-duplicate-fonts',
        },
      ],
    },
  ],
  action: {
    label: 'Combine',
    busy: 'Combining…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Combined files',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // The files first (the page draws its list and mode buttons for them),
  // then the mode (Page mode draws its grid)
  sequence: ['files', 'mode'],
});
