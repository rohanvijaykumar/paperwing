import { defineTool } from '../spec';

/** pdf.js's info keys and BentoPDF's headings, in Paperwing's words */
const METADATA_WORDS: Record<string, string> = {
  'Info Dictionary': 'Document info',
  'Interactive Form Fields': 'Form fields',
  'XMP Metadata': 'XMP metadata',
  PDFFormatVersion: 'PDF version',
  Language: 'Language',
  EncryptFilterName: 'Encryption',
  IsLinearized: 'Fast web view',
  IsAcroFormPresent: 'Has a form',
  IsXFAPresent: 'Has an XFA form',
  IsCollectionPresent: 'Is a portfolio',
  IsSignaturesPresent: 'Has signatures',
  CreationDate: 'Created',
  ModDate: 'Modified',
  Creator: 'Made with',
  Producer: 'PDF made by',
  Trapped: 'Trapped',
  Custom: 'Custom',
  '- Not Set -': 'Not set',
  true: 'Yes',
  false: 'No',
};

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
  infoRows: true,
  infoWords: (t) => METADATA_WORDS[t] ?? t.replace(/^- (.*) -$/, '$1'),
  done: 'Read the metadata',
  ignore: {
    '#file-input': 'the open document, given by the shell',
  },
});
