import { defineTool, type Values } from '../spec';

/** Pages on one side of a sheet, by layout (getGridDimensions) */
const PER_SIDE: Record<string, number> = {
  '1x2': 2,
  '2x2': 4,
  '2x4': 8,
  '4x4': 16,
};

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** What the booklet will be (the page's preview line, worked out as it
 *  does): a 1×2 booklet pads the pages to a multiple of 4 and prints
 *  both sides of each sheet */
function sheetsLine(v: Values, pages: number): string {
  if (pages < 1) return '';
  const sides =
    v.layout === '1x2'
      ? Math.ceil(pages / 4) * 2
      : Math.ceil(pages / (PER_SIDE[String(v.layout)] ?? 2));
  return `${plural(pages, 'page')} → ${
    v.layout === '1x2' ? plural(sides, 'sheet side') : plural(sides, 'sheet')
  }`;
}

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
          // (grouped as on the page: US, A series, B series, C envelopes)
          kind: 'select',
          key: 'paper',
          label: 'Paper size',
          default: 'Letter',
          options: [
            {
              value: 'Letter',
              label: 'Letter (8.5 × 11 in)',
              group: 'US sizes',
            },
            { value: 'Legal', label: 'Legal (8.5 × 14 in)', group: 'US sizes' },
            {
              value: 'Tabloid',
              label: 'Tabloid (11 × 17 in)',
              group: 'US sizes',
            },
            {
              value: 'Ledger',
              label: 'Ledger (17 × 11 in)',
              group: 'US sizes',
            },
            {
              value: 'Executive',
              label: 'Executive (7.25 × 10.5 in)',
              group: 'US sizes',
            },
            { value: 'Folio', label: 'Folio (8.5 × 13 in)', group: 'US sizes' },
            { value: '4A0', label: '4A0 (1682 × 2378 mm)', group: 'A series' },
            { value: '2A0', label: '2A0 (1189 × 1682 mm)', group: 'A series' },
            { value: 'A0', label: 'A0 (841 × 1189 mm)', group: 'A series' },
            { value: 'A1', label: 'A1 (594 × 841 mm)', group: 'A series' },
            { value: 'A2', label: 'A2 (420 × 594 mm)', group: 'A series' },
            { value: 'A3', label: 'A3 (297 × 420 mm)', group: 'A series' },
            { value: 'A4', label: 'A4 (210 × 297 mm)', group: 'A series' },
            { value: 'A5', label: 'A5 (148 × 210 mm)', group: 'A series' },
            { value: 'A6', label: 'A6 (105 × 148 mm)', group: 'A series' },
            { value: 'B0', label: 'B0 (1000 × 1414 mm)', group: 'B series' },
            { value: 'B1', label: 'B1 (707 × 1000 mm)', group: 'B series' },
            { value: 'B2', label: 'B2 (500 × 707 mm)', group: 'B series' },
            { value: 'B3', label: 'B3 (353 × 500 mm)', group: 'B series' },
            { value: 'B4', label: 'B4 (250 × 353 mm)', group: 'B series' },
            { value: 'B5', label: 'B5 (176 × 250 mm)', group: 'B series' },
            {
              value: 'C0',
              label: 'C0 (917 × 1297 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C1',
              label: 'C1 (648 × 917 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C2',
              label: 'C2 (458 × 648 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C3',
              label: 'C3 (324 × 458 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C4',
              label: 'C4 (229 × 324 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C5',
              label: 'C5 (162 × 229 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C6',
              label: 'C6 (114 × 162 mm)',
              group: 'C series (envelopes)',
            },
            {
              value: 'C7',
              label: 'C7 (81 × 114 mm)',
              group: 'C series (envelopes)',
            },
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
        {
          kind: 'note',
          key: 'sheets',
          label: '',
          default: '',
          text: (v, ctx) => sheetsLine(v, ctx.pageCount),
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
  // (the page's "Booklet created with 6 sheets!")
  done: (_v, run) => {
    const said = run.messages
      .map((m) => /created with (\d+) sheets?/i.exec(m.text ?? ''))
      .find(Boolean);
    return said
      ? `Created a booklet: ${plural(Number(said[1]), 'sheet')}`
      : 'Created a booklet';
  },
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
