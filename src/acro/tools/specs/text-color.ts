import { defineTool } from '../spec';
import { PREVIEW_CSS, hexToRgb } from '../preview-draw';
import { drawPixels, showImageData } from '../preview-pixels';

/** Change text colour (src/pages/text-color.html, logic/text-color-page.ts):
 *  every pixel darker than 120 in R, G and B takes the colour, and pages
 *  become images. The live preview recolours the viewer's own image of the
 *  page the same way (preview-pixels.ts). */
export default defineTool({
  id: 'text-color',
  groups: [
    {
      fields: [
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          default: '#0000ff',
          bento: '#text-color-input',
        },
        {
          kind: 'note',
          key: 'images',
          label:
            "Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Change text colour',
    busy: 'Changing text colour…',
    bento: '#process-btn',
  },
  // The page shown, recoloured as changeTextColor does (text-color-page.ts:
  // every pixel below 120 in R, G and B takes the colour), on the viewer's
  // own image of the page (preview-pixels.ts)
  preview: {
    pages: (_v, index, ctx) => index === ctx.currentPage - 1,
    draw: (page, v) => {
      const { r, g, b } = hexToRgb(String(v.color ?? ''));
      const darknessThreshold = 120;
      drawPixels(page, (source, out) => {
        const data = source.data;
        for (let j = 0; j < data.length; j += 4) {
          if (
            data[j] < darknessThreshold &&
            data[j + 1] < darknessThreshold &&
            data[j + 2] < darknessThreshold
          ) {
            data[j] = r * 255;
            data[j + 1] = g * 255;
            data[j + 2] = b * 255;
          }
        }
        showImageData(out, source);
      });
    },
    css: PREVIEW_CSS,
  },
  result: 'apply',
  done: 'Changed the text colour',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
