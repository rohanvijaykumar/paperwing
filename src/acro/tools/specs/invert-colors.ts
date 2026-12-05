import { defineTool } from '../spec';

/** Invert colours (src/pages/invert-colors.html, logic/invert-colors-page.ts):
 *  every page is rendered at 1.5× and inverted. Moves to Edit, with a live
 *  preview on the page (built separately). */
export default defineTool({
  id: 'invert-colors',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'about',
          label:
            "Inverts every colour on every page. Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Invert colours',
    busy: 'Inverting colours…',
    bento: '#process-btn',
  },
  // The pages shown so while it's open (as BentoPDF's 255 - value per channel)
  preview: { filter: () => 'invert(1)' },
  result: 'apply',
  done: 'Inverted colours',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
