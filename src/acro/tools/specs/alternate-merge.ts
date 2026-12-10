import { defineTool } from '../spec';

/** Alternate & mix pages (src/pages/alternate-merge.html,
 *  logic/alternate-merge-page.ts). The open document is an ordinary row in
 *  the file list and can be moved (decided). Every file reaches the page's
 *  input in one pick, in the list's order, since a pick replaces the list. */
export default defineTool({
  id: 'alternate-merge',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'Files',
          hint: 'Pages are taken in turns, in this order.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 2,
          includeDoc: true,
          order: true,
          bento: '#file-input',
          // (it reads them one by one, a row for each: the button waits
          // for every row, or it mixes only the files read so far)
          loaded: '#file-list > li',
        },
      ],
    },
    {
      title: 'Options',
      fields: [
        {
          kind: 'checkbox',
          key: 'keepLabels',
          label: "Keep each file's page labels",
          hint: 'Off: the result is numbered 1 to N.',
          default: false,
          bento: '#retain-page-labels',
        },
      ],
    },
  ],
  action: {
    label: 'Mix pages',
    busy: 'Mixing pages…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Mixed pages',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // (the page reads the PDFs asynchronously and only then lists them and
  // shows its options: they must be in before the button)
  sequence: ['files'],
});
