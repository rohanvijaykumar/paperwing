import { defineTool } from '../spec';

/** Fix page size (src/pages/fix-page-size.html, logic/fix-page-size-page.ts,
 *  utils/pdf-operations.ts fixPageSize) */
export default defineTool({
  id: 'fix-page-size',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'size',
          label: 'Page size',
          default: 'A4',
          options: [
            { value: 'A4', label: 'A4 (210 × 297 mm)' },
            { value: 'Letter', label: 'Letter (8.5 × 11 in)' },
            { value: 'Legal', label: 'Legal (8.5 × 14 in)' },
            { value: 'A3', label: 'A3 (297 × 420 mm)' },
            { value: 'A5', label: 'A5 (148 × 210 mm)' },
            { value: 'Tabloid', label: 'Tabloid (11 × 17 in)' },
            { value: 'Custom', label: 'Custom' },
          ],
          bento: '#target-size',
        },
        {
          kind: 'number',
          key: 'width',
          label: 'Width',
          default: 8.5,
          min: 0.1,
          step: 0.01,
          bento: '#custom-width',
          when: (v) => v.size === 'Custom',
        },
        {
          kind: 'number',
          key: 'height',
          label: 'Height',
          default: 11,
          min: 0.1,
          step: 0.01,
          bento: '#custom-height',
          when: (v) => v.size === 'Custom',
        },
        {
          kind: 'segmented',
          key: 'units',
          label: 'Units',
          default: 'in',
          options: [
            { value: 'in', label: 'Inches' },
            { value: 'mm', label: 'Millimetres' },
          ],
          bento: '#custom-units',
          when: (v) => v.size === 'Custom',
        },
        {
          kind: 'select',
          key: 'orientation',
          label: 'Orientation',
          default: 'auto',
          options: [
            { value: 'auto', label: "Auto: keep each page's" },
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' },
          ],
          bento: '#orientation',
        },
      ],
    },
    {
      title: 'Content',
      fields: [
        {
          kind: 'segmented',
          key: 'scaling',
          label: 'Content scaling',
          hint: 'Fit keeps all content and may add margins. Fill fills the page and may crop content.',
          default: 'fit',
          options: [
            { value: 'fit', label: 'Fit' },
            { value: 'fill', label: 'Fill' },
          ],
          // (radios without ids: the chosen one is checked)
          bento: (v) => ({ ['scaling-mode=' + v]: true }),
        },
        {
          kind: 'color',
          key: 'background',
          label: 'Margin colour',
          hint: 'Colour of any margins Fit adds.',
          default: '#ffffff',
          bento: '#background-color',
        },
      ],
    },
  ],
  action: {
    label: 'Fix page size',
    busy: 'Fixing page size…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Fixed page size',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // Custom reveals the width, height and units
  sequence: ['size'],
});
