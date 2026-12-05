import { defineTool } from '../spec';

/** Extract PDF tables (src/pages/extract-tables.html,
 *  logic/extract-tables-page.ts): every table on every page; one table is
 *  one file, several come back as a ZIP */
export default defineTool({
  id: 'extract-tables',
  groups: [
    {
      fields: [
        {
          kind: 'segmented',
          key: 'format',
          label: 'Format',
          default: 'csv',
          options: [
            { value: 'csv', label: 'CSV' },
            { value: 'json', label: 'JSON' },
            { value: 'markdown', label: 'Markdown' },
          ],
          // (radios without ids: the chosen one is checked)
          bento: (v) => ({ ['export-format=' + v]: true }),
        },
      ],
    },
  ],
  action: {
    label: 'Extract tables',
    busy: 'Extracting tables…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Extracted tables',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
