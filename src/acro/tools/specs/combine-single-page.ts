import { defineTool } from '../spec';

/** Combine to single page (src/pages/combine-single-page.html,
 *  logic/combine-single-page-page.ts) */
export default defineTool({
  id: 'combine-single-page',
  groups: [
    {
      fields: [
        {
          kind: 'segmented',
          key: 'direction',
          label: 'Direction',
          default: 'vertical',
          options: [
            { value: 'vertical', label: 'Top to bottom' },
            { value: 'horizontal', label: 'Left to right' },
          ],
          bento: '#combine-orientation',
        },
        {
          kind: 'number',
          key: 'spacing',
          label: 'Spacing',
          default: 0,
          min: 0,
          step: 1,
          unit: 'pt',
          bento: '#page-spacing',
        },
        {
          kind: 'color',
          key: 'background',
          label: 'Background',
          hint: 'White draws no background.',
          default: '#FFFFFF',
          bento: '#background-color',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'checkbox',
          key: 'separator',
          label: 'Separator lines',
          default: false,
          bento: '#add-separator',
        },
        {
          kind: 'number',
          key: 'thickness',
          label: 'Line thickness',
          default: 0.5,
          min: 0.5,
          step: 0.5,
          unit: 'pt',
          bento: '#separator-thickness',
          when: (v) => v.separator === true,
        },
        {
          kind: 'color',
          key: 'lineColor',
          label: 'Line colour',
          default: '#000000',
          bento: '#separator-color',
          when: (v) => v.separator === true,
        },
        {
          kind: 'note',
          key: 'raster',
          label:
            "Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Combine pages',
    busy: 'Combining pages…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Combined pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
