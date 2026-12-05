import { defineTool } from '../spec';

/** Extract images (src/pages/extract-images.html,
 *  logic/extract-images-page.ts): every image on every page of the open
 *  document and any PDFs added. The page shows them in a gallery (built
 *  natively, separately); its Download all makes the ZIP. */
export default defineTool({
  id: 'extract-images',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'More PDFs',
          hint: 'Images are taken from the open document and these files.',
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
    label: 'Extract images',
    busy: 'Extracting images…',
    bento: '#process-btn',
    // (the run only fills the gallery: its Download all makes the ZIP)
    then: '#download-all-btn',
  },
  result: 'files',
  done: 'Extracted images',
  ignore: {
    '#add-more-btn': "the panel's Files list adds files",
    '#clear-files-btn': "the panel's Files list removes files",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
