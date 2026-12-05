import { defineTool } from '../spec';

/**
 * PDF booklet (src/pages/pdf-booklet.html, logic/pdf-booklet-page.ts).
 * The new tab is the preview. The page keeps Create Booklet
 * (#download-btn) disabled until Generate Preview (#preview-btn) has
 * drawn every sheet, so the run presses Generate Preview, waits until
 * Create Booklet is enabled (`then`), and presses it. (`before` would only
 * wait for 1.5 s of quiet, and the preview posts nothing while it draws.)
 */
export default defineTool({
  id: 'pdf-booklet',
  groups: [
    {
      fields: [
        {
          // (the page groups these: US, A series, B series, C envelopes)
          kind: 'select',
          key: 'paper',
          label: 'Paper size',
          default: 'Letter',
          options: [
            { value: 'Letter', label: 'Letter (8.5 × 11 in)' },
            { value: 'Legal', label: 'Legal (8.5 × 14 in)' },
            { value: 'Tabloid', label: 'Tabloid (11 × 17 in)' },
            { value: 'Ledger', label: 'Ledger (17 × 11 in)' },
            { value: 'Executive', label: 'Executive (7.25 × 10.5 in)' },
            { value: 'Folio', label: 'Folio (8.5 × 13 in)' },
            { value: '4A0', label: '4A0 (1682 × 2378 mm)' },
            { value: '2A0', label: '2A0 (1189 × 1682 mm)' },
            { value: 'A0', label: 'A0 (841 × 1189 mm)' },
            { value: 'A1', label: 'A1 (594 × 841 mm)' },
            { value: 'A2', label: 'A2 (420 × 594 mm)' },
            { value: 'A3', label: 'A3 (297 × 420 mm)' },
            { value: 'A4', label: 'A4 (210 × 297 mm)' },
            { value: 'A5', label: 'A5 (148 × 210 mm)' },
            { value: 'A6', label: 'A6 (105 × 148 mm)' },
            { value: 'B0', label: 'B0 (1000 × 1414 mm)' },
            { value: 'B1', label: 'B1 (707 × 1000 mm)' },
            { value: 'B2', label: 'B2 (500 × 707 mm)' },
            { value: 'B3', label: 'B3 (353 × 500 mm)' },
            { value: 'B4', label: 'B4 (250 × 353 mm)' },
            { value: 'B5', label: 'B5 (176 × 250 mm)' },
            { value: 'C0', label: 'C0 envelope (917 × 1297 mm)' },
            { value: 'C1', label: 'C1 envelope (648 × 917 mm)' },
            { value: 'C2', label: 'C2 envelope (458 × 648 mm)' },
            { value: 'C3', label: 'C3 envelope (324 × 458 mm)' },
            { value: 'C4', label: 'C4 envelope (229 × 324 mm)' },
            { value: 'C5', label: 'C5 envelope (162 × 229 mm)' },
            { value: 'C6', label: 'C6 envelope (114 × 162 mm)' },
            { value: 'C7', label: 'C7 envelope (81 × 114 mm)' },
          ],
          bento: '#paper-size',
        },
        {
          kind: 'segmented',
          key: 'layout',
          label: 'Layout',
          default: '1x2',
          options: [
            { value: '1x2', label: '1×2 booklet' },
            { value: '2x2', label: '2×2' },
            { value: '2x4', label: '2×4' },
            { value: '4x4', label: '4×4' },
          ],
          bento: (v) => ({ ['grid-mode=' + v]: true }),
        },
        {
          kind: 'segmented',
          key: 'orientation',
          label: 'Orientation',
          hint: 'Auto is landscape for 1×2, portrait otherwise.',
          default: 'auto',
          options: [
            { value: 'auto', label: 'Auto' },
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' },
          ],
          bento: (v) => ({ ['orientation=' + v]: true }),
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'select',
          key: 'rotation',
          label: 'Rotate pages',
          default: 'none',
          options: [
            { value: 'none', label: 'No rotation' },
            { value: '90cw', label: 'Clockwise' },
            { value: '90ccw', label: 'Anticlockwise' },
            {
              value: 'alternate',
              label: 'Alternate: odd clockwise, even anticlockwise',
            },
          ],
          bento: (v) => ({ ['rotation=' + v]: true }),
        },
      ],
    },
  ],
  action: {
    label: 'Create booklet',
    busy: 'Creating booklet…',
    bento: '#preview-btn',
    then: '#download-btn',
  },
  result: 'tab',
  done: 'Created a booklet',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
