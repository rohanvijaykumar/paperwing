import { defineTool } from '../spec';

/**
 * PDF to PDF/A (src/pages/pdf-to-pdfa.html, logic/pdf-to-pdfa-page.ts).
 * The open document is loaded first; extra PDFs are added after it (the
 * page appends every pick, and ignores an empty one).
 */
export default defineTool({
  id: 'pdf-to-pdfa',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'More PDFs',
          hint: 'The open document is always converted first.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
        {
          kind: 'select',
          key: 'level',
          label: 'PDF/A version',
          default: 'PDF/A-2b',
          options: [
            { value: 'PDF/A-1b', label: 'PDF/A-1b, strict, no transparency' },
            { value: 'PDF/A-2b', label: 'PDF/A-2b, recommended' },
            { value: 'PDF/A-3b', label: 'PDF/A-3b, allows attachments' },
          ],
          bento: '#pdfa-level',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          // BentoPDF applies it only when one file is converted
          // (pdf-to-pdfa-page.ts: the several-files branch skips it)
          kind: 'checkbox',
          key: 'flatten',
          label: 'Flatten first',
          hint: "Turns pages into images first. Use it if the normal conversion doesn't pass validation.",
          default: false,
          bento: '#pre-flatten',
          when: (v) => !((v.files as unknown[] | undefined) ?? []).length,
        },
      ],
    },
  ],
  action: {
    label: 'Convert to PDF/A',
    busy: 'Converting to PDF/A…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Converted to PDF/A',
  ignore: {
    '#add-more-btn': "the Files list's Add files",
    '#clear-files-btn': "the Files list's Clear all",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
