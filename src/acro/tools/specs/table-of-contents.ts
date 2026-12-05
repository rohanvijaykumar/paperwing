import { defineTool } from '../spec';

/** Table of contents (src/pages/table-of-contents.html,
 *  logic/table-of-contents.ts, workers/table-of-contents.worker.js): a
 *  contents page built from the bookmarks, added at the front (CoherentPDF).
 *  This page has no process-btn, loader or alert: it reports in its status
 *  line (errors included), and the download ends a run. */
export default defineTool({
  id: 'table-of-contents',
  // (its contents come from the bookmarks: BentoPDF's worker fails without)
  blocked: (ctx) =>
    ctx.bookmarks === 0
      ? 'This document has no bookmarks. Add some in Bookmarks first.'
      : null,
  groups: [
    {
      fields: [
        {
          kind: 'text',
          key: 'title',
          label: 'Title',
          default: '',
          placeholder: 'Table of contents',
          bento: '#toc-title',
        },
        {
          kind: 'select',
          key: 'size',
          label: 'Font size',
          default: '12',
          options: [
            { value: '10', label: '10 pt' },
            { value: '11', label: '11 pt' },
            { value: '12', label: '12 pt' },
            { value: '14', label: '14 pt' },
            { value: '16', label: '16 pt' },
            { value: '18', label: '18 pt' },
            { value: '20', label: '20 pt' },
            { value: '22', label: '22 pt' },
            { value: '24', label: '24 pt' },
            { value: '26', label: '26 pt' },
            { value: '30', label: '30 pt' },
            { value: '36', label: '36 pt' },
            { value: '42', label: '42 pt' },
            { value: '48', label: '48 pt' },
            { value: '60', label: '60 pt' },
            { value: '72', label: '72 pt' },
          ],
          bento: '#font-size',
        },
        {
          kind: 'select',
          key: 'font',
          label: 'Font',
          default: '4',
          options: [
            { value: '0', label: 'Times Roman' },
            { value: '1', label: 'Times Bold' },
            { value: '2', label: 'Times Italic' },
            { value: '3', label: 'Times Bold Italic' },
            { value: '4', label: 'Helvetica' },
            { value: '5', label: 'Helvetica Bold' },
            { value: '6', label: 'Helvetica Oblique' },
            { value: '7', label: 'Helvetica Bold Oblique' },
            { value: '8', label: 'Courier' },
            { value: '9', label: 'Courier Bold' },
            { value: '10', label: 'Courier Oblique' },
            { value: '11', label: 'Courier Bold Oblique' },
          ],
          bento: '#font-family',
        },
        {
          kind: 'checkbox',
          key: 'addBookmark',
          label: 'Add a bookmark for the contents page',
          default: true,
          bento: '#add-bookmark',
        },
      ],
    },
  ],
  action: {
    label: 'Add table of contents',
    busy: 'Adding table of contents…',
    bento: '#generate-btn',
  },
  status: '#status-message',
  result: 'apply',
  done: 'Added a table of contents',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#wasm-modal-cancel':
      '"Advanced Feature Required" (no CoherentPDF): the shared engine toast',
    '#wasm-modal-configure':
      '"Advanced Feature Required" (no CoherentPDF): the shared engine toast',
  },
});
