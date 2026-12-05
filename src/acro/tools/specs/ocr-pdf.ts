import { tesseractLanguages } from '../../../js/config/tesseract-languages';
import { defineTool } from '../spec';

/** The page's language list (populateLanguageList): every Tesseract
 *  language, in that file's order (the desktop build limits none) */
const LANGUAGES = Object.entries(tesseractLanguages).map(([value, label]) => ({
  value,
  label,
}));

/** A language's checkbox (no id or name: '@' and a selector) */
const langBox = (code: string) =>
  `@#lang-list input.lang-checkbox[value="${code}"]`;

/** OCR PDF (src/pages/ocr-pdf.html, logic/ocr-pdf-page.ts, utils/ocr.ts):
 *  the searchable PDF replaces the open document (decided). The run makes
 *  no download: its "Download searchable PDF" is pressed once it shows.
 *  The recognised text can't be read back yet: see spec-notes-B. */
export default defineTool({
  id: 'ocr-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            'Finds the text in scanned pages and makes it searchable and selectable.',
          default: '',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'multi',
          key: 'languages',
          label: 'Languages',
          // (English is chosen to start with, as on the page)
          default: ['eng'],
          options: LANGUAGES,
          required: true,
          bento: (v) =>
            Object.fromEntries(
              LANGUAGES.map((l) => [
                langBox(l.value),
                ((v as string[]) ?? []).includes(l.value),
              ])
            ),
        },
        {
          kind: 'note',
          key: 'languagesNote',
          label:
            'Languages other than English are downloaded the first time (needs internet).',
          default: '',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'select',
          key: 'resolution',
          label: 'Resolution',
          default: '3.0',
          options: [
            { value: '2.0', label: 'Standard (192 DPI)' },
            { value: '3.0', label: 'High (288 DPI)' },
            { value: '4.0', label: 'Ultra (384 DPI)' },
          ],
          bento: '#ocr-resolution',
        },
        {
          kind: 'checkbox',
          key: 'binarize',
          label: 'Sharpen contrast for clean scans',
          default: false,
          bento: '#ocr-binarize',
        },
        {
          kind: 'checkbox',
          key: 'embedFullFonts',
          label: 'Embed full fonts',
          hint: 'Larger file, works in more readers.',
          default: false,
          bento: '#ocr-embed-full-fonts',
        },
        {
          kind: 'select',
          key: 'preset',
          label: 'Characters',
          hint: 'Only these characters will be recognised.',
          default: '',
          options: [
            { value: '', label: 'All' },
            { value: 'alphanumeric', label: 'Letters and numbers' },
            { value: 'numbers-currency', label: 'Numbers and currency' },
            { value: 'letters-only', label: 'Letters only' },
            { value: 'numbers-only', label: 'Numbers only' },
            { value: 'invoice', label: 'Invoice or receipt' },
            { value: 'forms', label: 'Forms' },
            { value: 'custom', label: 'Custom' },
          ],
          // (a preset fills in its characters on the page)
          bento: '#whitelist-preset',
        },
        {
          kind: 'text',
          key: 'whitelist',
          label: 'Custom characters',
          default: '',
          placeholder: 'e.g. abcdefghijklmnopqrstuvwxyz0123456789$.,',
          bento: '#ocr-whitelist',
          when: (v) => v.preset === 'custom',
        },
      ],
    },
  ],
  action: {
    label: 'Start OCR',
    busy: 'Running OCR…',
    bento: '#process-btn',
    then: '#download-searchable-pdf',
  },
  result: 'apply',
  done: 'Recognised text',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#lang-search':
      "searches the language list: the Languages field's own search",
    '#ocr-text-output': 'the recognised text (a result): see spec-notes-B',
    '#copy-text-btn': "the recognised text's Copy: see spec-notes-B",
    '#download-txt-btn': "the recognised text's Save as: see spec-notes-B",
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // The preset fills in (or clears) the characters before Custom's are set
  sequence: ['preset'],
});
