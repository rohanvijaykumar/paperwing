import { defineTool } from '../spec';

/**
 * PDFs to ZIP (src/pages/pdf-to-zip.html, logic/pdf-to-zip-page.ts). Takes
 * several PDFs, not the open document: it starts empty (as in Paperwing's
 * STARTS_EMPTY list) and zips the PDFs added, as they are. The ZIP is the
 * product, so it's saved, not unpacked.
 */
export default defineTool({
  id: 'pdf-to-zip',
  input: 'none',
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
