import { defineTool } from '../spec';

/** "1-3, 5" -> "1, 2, 3, 5": every range as single pages, so BentoPDF's
 *  "one PDF per range" makes one PDF per page (what its visual mode does);
 *  parts that aren't a forward range are passed on as they are */
function singles(text: string): string {
  return text
    .split(',')
    .map((part) => {
      const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(part);
      if (!m || Number(m[1]) > Number(m[2])) return part.trim();
      const out: number[] = [];
      for (let n = Number(m[1]); n <= Number(m[2]); n++) out.push(n);
      return out.join(', ');
    })
    .filter(Boolean)
    .join(', ');
}

/** Split PDF (src/pages/split-pdf.html, logic/split-pdf-page.ts,
 *  utils/split-pdf-helpers.ts). BentoPDF's "Select pages visually" mode is
 *  merged into By page range (decided): Paperwing's Page thumbnails fill
 *  Pages, and its "one PDF per page" output is Output = One PDF per page,
 *  sent as range mode with the range split into single pages. */
export default defineTool({
  id: 'split-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'mode',
          label: 'Split',
          default: 'range',
          options: [
            { value: 'range', label: 'By page range' },
            { value: 'even-odd', label: 'Even or odd pages' },
            { value: 'all', label: 'Every page' },
            { value: 'bookmarks', label: 'By bookmarks' },
            { value: 'n-times', label: 'Every N pages' },
          ],
          bento: '#split-mode',
        },
        {
          kind: 'note',
          key: 'aboutRange',
          label:
            'Type pages and ranges, like 1-5, 8, 11-13, or select pages in Page thumbnails.',
          default: '',
          when: (v) => v.mode === 'range',
        },
        {
          kind: 'note',
          key: 'aboutEvenOdd',
          label: 'Makes one PDF of the even or the odd pages.',
          default: '',
          when: (v) => v.mode === 'even-odd',
        },
        {
          kind: 'note',
          key: 'aboutAll',
          label: 'Makes one PDF per page.',
          default: '',
          when: (v) => v.mode === 'all',
        },
        {
          kind: 'note',
          key: 'aboutBookmarks',
          label: 'Starts a new PDF at each bookmark of the chosen level.',
          default: '',
          when: (v) => v.mode === 'bookmarks',
        },
        {
          kind: 'note',
          key: 'aboutN',
          label: 'Makes PDFs of N pages each.',
          default: '',
          when: (v) => v.mode === 'n-times',
        },
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          default: '',
          bento: (v, all) => ({
            '#page-range':
              all.output === 'per-page'
                ? singles(String(v ?? ''))
                : String(v ?? ''),
          }),
          // (BentoPDF stops with "Please enter a page range" otherwise)
          required: true,
          when: (v) => v.mode === 'range',
        },
        {
          kind: 'segmented',
          key: 'evenOdd',
          label: 'Pages',
          default: 'odd',
          options: [
            { value: 'odd', label: 'Odd' },
            { value: 'even', label: 'Even' },
          ],
          bento: (v) => ({ ['#split-' + v]: true }),
          when: (v) => v.mode === 'even-odd',
        },
        {
          kind: 'select',
          key: 'bookmarkLevel',
          label: 'Bookmark level',
          default: 'all',
          options: [
            { value: 'all', label: 'All levels' },
            { value: '0', label: 'Top level only' },
            { value: '1', label: 'Level 1' },
            { value: '2', label: 'Level 2' },
            { value: '3', label: 'Level 3' },
          ],
          bento: '#bookmark-level',
          when: (v) => v.mode === 'bookmarks',
        },
        {
          kind: 'number',
          key: 'n',
          label: 'Pages per file',
          default: 5,
          min: 1,
          step: 1,
          bento: '#split-n-value',
          when: (v) => v.mode === 'n-times',
        },
        {
          // The page's warning when the pages don't divide evenly
          kind: 'note',
          key: 'remainder',
          label: '',
          default: '',
          when: (v) => v.mode === 'n-times',
          text: (v, ctx) => {
            const n = parseInt(String(v.n)) || 5;
            const left = ctx.pageCount % n;
            if (!ctx.pageCount || n < 1 || !left) return '';
            return `The document has ${ctx.pageCount} pages, which don't divide evenly by ${n}. The last file will have ${left} ${left === 1 ? 'page' : 'pages'}.`;
          },
        },
        {
          kind: 'segmented',
          key: 'output',
          label: 'Output',
          default: 'combine',
          options: [
            { value: 'combine', label: 'One PDF' },
            { value: 'separate', label: 'One PDF per range' },
            { value: 'per-page', label: 'One PDF per page' },
          ],
          bento: (v) =>
            v === 'combine'
              ? { '#output-combine': true }
              : { '#output-separate': true },
          when: (v) => v.mode === 'range',
        },
      ],
    },
  ],
  action: {
    label: 'Split',
    busy: 'Splitting…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Split the document',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#wasm-modal-cancel':
      '"Advanced Feature Required" (no CoherentPDF): the shared engine toast',
    '#wasm-modal-configure':
      '"Advanced Feature Required" (no CoherentPDF): the shared engine toast',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  sequence: ['mode'],
});
