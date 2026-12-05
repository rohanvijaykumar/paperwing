import { defineTool } from '../spec';

/** Linearize PDF (src/pages/linearize-pdf.html, logic/linearize-pdf-page.ts,
 *  qpdf): the open document and any PDFs added, always in a ZIP. Saved,
 *  not applied: Paperwing's Save would undo the linearization. */
export default defineTool({
  id: 'linearize-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            'Makes PDFs open faster on the web: the first page shows while the rest loads. Also called Fast Web View.',
          default: '',
        },
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to linearize',
          hint: 'Add more to linearize them all at once.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
      ],
    },
  ],
  action: {
    label: 'Linearize',
    busy: 'Linearizing…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Linearized',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
