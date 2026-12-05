import { defineTool } from '../spec';

/** PDF to CSV (src/pages/pdf-to-csv.html, logic/pdf-to-csv-page.ts) */
export default defineTool({
  id: 'pdf-to-csv',
  // No options: every table PyMuPDF finds goes into one CSV
  groups: [],
  action: {
    label: 'Convert to CSV',
    busy: 'Converting to CSV…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to CSV',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
