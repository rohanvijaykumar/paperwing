import { defineTool } from '../spec';

/** View metadata (src/pages/view-metadata.html, logic/view-metadata-page.ts):
 *  the info dictionary, form fields and XMP metadata, read with pdf.js. No
 *  options and no button in BentoPDF: it reads on opening. So the run
 *  starts on opening; the action presses the closed alert's OK (which does
 *  nothing), and `then` waits until the loader has closed and the sections
 *  show. */
export default defineTool({
  id: 'view-metadata',
  runOnOpen: true,
  groups: [],
  action: {
    label: 'Read metadata',
    busy: 'Reading metadata…',
    bento: '#alert-ok',
    // The sections, once the loader has closed (clicking does nothing)
    then: '@body:has(#loader-modal.hidden) #metadata-display > *',
  },
  extra: [
    {
      // BentoPDF copies the info dictionary only, as JSON: the hidden page
      // writes it, and the app puts that same text on the clipboard
      label: 'Copy as JSON',
      busy: 'Copying…',
      bento: '#copy-metadata',
      result: 'copy',
      done: 'Copied the metadata as JSON',
    },
  ],
  result: 'info',
  info: '#metadata-display',
  done: 'Read the metadata',
  ignore: {
    '#file-input': 'the open document, given by the shell',
  },
});
