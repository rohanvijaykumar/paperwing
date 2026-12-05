import { defineTool } from '../spec';

/** PDF to Excel (src/pages/pdf-to-excel.html, logic/pdf-to-excel-page.ts) */
export default defineTool({
  id: 'pdf-to-excel',
  // No options: one sheet per table PyMuPDF finds
  groups: [],
  action: {
    label: 'Convert to Excel',
    busy: 'Converting to Excel…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to Excel',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
