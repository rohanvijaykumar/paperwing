import { defineTool } from '../spec';
import {
  PREVIEW_CSS,
  cornerTextPosition,
  cssColor,
  drawTexts,
  intOr,
  pageNumberText,
  textWidth,
} from '../preview-draw';

/** Page numbers (src/pages/page-numbers.html, logic/page-numbers-page.ts) */
export default defineTool({
  id: 'page-numbers',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'position',
          label: 'Position',
          default: 'bottom-center',
          options: [
            { value: 'bottom-center', label: 'Bottom centre' },
            { value: 'bottom-left', label: 'Bottom left' },
            { value: 'bottom-right', label: 'Bottom right' },
            { value: 'top-center', label: 'Top centre' },
            { value: 'top-left', label: 'Top left' },
            { value: 'top-right', label: 'Top right' },
          ],
          bento: '#position',
        },
        {
          kind: 'segmented',
          key: 'format',
          label: 'Format',
          default: 'page_only',
          options: [
            { value: 'page_only', label: '1, 2, 3' },
            { value: 'page_x_of_y', label: '1 / 5, 2 / 5' },
          ],
          bento: '#number-format',
        },
      ],
    },
    {
      title: 'Text',
      fields: [
        {
          kind: 'number',
          key: 'size',
          label: 'Font size',
          default: 12,
          min: 6,
          max: 72,
          unit: 'pt',
          bento: '#font-size',
        },
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          default: '#000000',
          bento: '#text-color',
        },
      ],
    },
  ],
  action: {
    label: 'Add page numbers',
    busy: 'Adding page numbers…',
    bento: '#process-btn',
  },
  // Each page's number where addPageNumbers puts it (pdf-operations.ts:438)
  preview: {
    draw: (page, v, ctx) => {
      // (page-numbers-page.ts: parseInt(...) || 12)
      const size = intOr(v.size, 12);
      const text = pageNumberText(page.index, ctx.pageCount, String(v.format));
      const { x, y } = cornerTextPosition(
        page.width,
        page.height,
        textWidth(text, size) ?? 0,
        size,
        String(v.position)
      );
      drawTexts(page, [
        { text, x, y, size, color: cssColor(v.color), font: 'Helvetica' },
      ]);
    },
    css: PREVIEW_CSS,
  },
  result: 'apply',
  done: 'Added page numbers',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
