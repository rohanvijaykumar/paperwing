import { tesseractLanguages } from '../../../js/config/tesseract-languages';
import { defineTool, type Values } from '../spec';

/** The page's language list (populateLanguageList): every Tesseract
 *  language, in that file's order (the desktop build limits none) */
const LANGUAGES = Object.entries(tesseractLanguages).map(([value, label]) => ({
  value,
  label,
}));

/** A language's checkbox (no id or name: '@' and a selector) */
const langBox = (code: string) =>
  `@#lang-list input.lang-checkbox[value="${code}"]`;

/** The presets' characters (ocr-pdf-page.ts whitelistPresets) */
const CHARACTERS: Record<string, string> = {
  alphanumeric:
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-\'"',
  'numbers-currency': '0123456789$€£¥.,- ',
  'letters-only': 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ',
  'numbers-only': '0123456789',
  invoice: '0123456789$.,/-#: ',
  forms:
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,()-_/@#:',
};

/** A preset's characters are fixed (the page disables its box); All and
 *  Custom leave them to type */
const fixed = (v: Values) => v.preset !== '' && v.preset !== 'custom';

/** OCR PDF (src/pages/ocr-pdf.html, logic/ocr-pdf-page.ts, utils/ocr.ts):
 *  the searchable PDF replaces the open document (decided). The run makes
 *  no download: its "Download searchable PDF" is pressed once it shows.
 *  The recognised text the run leaves on the page is shown in the panel,
 *  with Copy and Save as… (the same run: OCR isn't done twice). */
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
          // (off: pages with text are left as they are, ocr.ts isOwnTextEnough)
          kind: 'checkbox',
          key: 'redoTextPages',
          label: 'Redo OCR on pages that already have text',
          hint: 'Their text may then be in the file twice.',
          default: false,
          bento: '#ocr-redo-text-pages',
        },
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
          // Always shown, as on the page: a preset's characters, read-only;
          // All clears them, and with All or Custom they're typed (and sent)
          kind: 'text',
          key: 'whitelist',
          label: 'Allowed characters',
          hint: 'Blank recognises every character.',
          default: '',
          placeholder: 'e.g. abcdefghijklmnopqrstuvwxyz0123456789$.,',
          readOnly: fixed,
          bento: (chars, v) => (fixed(v) ? {} : { '#ocr-whitelist': chars }),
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
  // (the page says how many pages it skipped: they already had text; and
  // which it couldn't read)
  done: (_v, run) => {
    const said = run.messages.map((m) => m.text).join(' ');
    if (/every page already has text/i.test(said))
      return 'Every page already has text, so no text was added';
    const n = Number(/skipped (\d+) pages?/i.exec(said)?.[1] ?? 0);
    const unread = /pages? [\d, ]+ couldn't be read|\d+ pages couldn't be read/i
      .exec(said)?.[0]
      .replace(/^p/, 'P');
    return [
      'Recognised text',
      n === 1
        ? 'Skipped 1 page that already has text'
        : n > 1
          ? `Skipped ${n} pages that already have text`
          : '',
      unread ?? '',
    ]
      .filter(Boolean)
      .join('. ');
  },
  // The recognised text, shown in the panel with Copy and Save as…
  info: '#ocr-text-output',
  infoText: { title: 'Recognised text', ext: 'txt', type: 'text/plain' },
  // As the page: a preset fills in its characters, All clears them
  link: (changed, v): Values | void => {
    if (changed !== null && changed !== 'preset') return;
    if (v.preset === '')
      return changed === null ? undefined : { whitelist: '' };
    const chars = CHARACTERS[String(v.preset)];
    if (chars !== undefined) return { whitelist: chars };
  },
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#lang-search':
      "searches the language list: the Languages field's own search",
    '#copy-text-btn':
      "the recognised text's Copy: the panel's own Copy, beside the text",
    '#download-txt-btn':
      "the recognised text's Download: the panel's own Save as…",
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // The preset fills in (or clears) the characters before Custom's are set
  sequence: ['preset'],
});
