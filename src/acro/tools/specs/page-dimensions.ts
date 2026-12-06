import { defineTool } from '../spec';

/**
 * Page dimensions (src/pages/page-dimensions.html,
 * logic/page-dimensions-page.ts). No button: the page analyses the
 * document as soon as it has it, and redraws the table when the units
 * change. So it runs as the tool opens, the run presses nothing that acts
 * (the units list itself) and ends after the quiet time; the summary and
 * table are then read back.
 */
export default defineTool({
  id: 'page-dimensions',
  runOnOpen: true,
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'units',
          label: 'Units',
          default: 'pt',
          options: [
            { value: 'pt', label: 'Points' },
            { value: 'in', label: 'Inches' },
            { value: 'mm', label: 'Millimetres' },
            { value: 'px', label: 'Pixels (96 DPI)' },
          ],
          bento: '#units-select',
        },
      ],
    },
  ],
  action: {
    label: 'Show page sizes',
    busy: 'Reading page sizes…',
    bento: '#units-select',
  },
  extra: [
    {
      // page-dimensions.csv, all 8 columns, in the chosen units
      label: 'Save as CSV…',
      busy: 'Saving CSV…',
      bento: '#export-csv-btn',
      result: 'files',
    },
  ],
  result: 'info',
  info: '#dimensions-results',
  // Seven columns don't fit the panel: one card per page
  infoTableCards: true,
  infoRows: true,
  infoWords: (t) =>
    ({
      'Page #': 'Page',
      'Standard Size': 'Size',
      'Aspect Ratio': 'Aspect ratio',
      'Total Pages': 'Pages',
      'Unique Page Sizes': 'Different sizes',
      'Document Type': 'Sizes',
      Uniform: 'All the same',
      'Mixed Sizes': 'Mixed',
      'Mixed Page Sizes Detected': 'Pages of different sizes',
    })[t] ??
    // "612.00 x 792.00 pt" -> "612 × 792 pt"
    // and "• A4 (Landscape): 1 page": the list draws its own bullet
    t
      .replace(/^•\s*/, '')
      .replace(/(\d)\.00\b/g, '$1')
      .replace(/(\d) x (\d)/g, '$1 × $2'),
  done: 'Read the page sizes',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
