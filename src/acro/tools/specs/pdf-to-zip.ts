import { defineTool } from '../spec';

/**
 * PDFs to ZIP (src/pages/pdf-to-zip.html, logic/pdf-to-zip-page.ts). On a
 * document, the open document is the list's first row (as Alternate & mix
 * has it); on its own it starts empty (Paperwing's STARTS_EMPTY list). It
 * zips the PDFs as they are. The ZIP is the product, so it's saved, not
 * unpacked.
 */
export default defineTool({
  id: 'pdf-to-zip',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 1,
          includeDoc: true,
          bento: '#file-input',
        },
        {
          kind: 'note',
          key: 'note',
          label: 'Puts all the files into one ZIP, with their names.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Create ZIP',
    busy: 'Creating ZIP…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Created the ZIP',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
