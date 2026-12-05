import { defineTool } from '../spec';

/** Repair PDF (src/pages/repair-pdf.html, logic/repair-pdf-page.ts,
 *  repair-pdf.ts): qpdf rewrites each file. The open document is repaired;
 *  extra PDFs can be added and are repaired too. With extras the page makes
 *  a ZIP: the document's copy (repaired-<name>.pdf, else the first)
 *  replaces it, the others open as tabs. */
export default defineTool({
  id: 'repair-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to repair',
          hint: 'Add more to repair them all at once.',
          default: [],
          accept: '.pdf',
          multiple: true,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Repair',
    busy: 'Repairing…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Repaired the document',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
