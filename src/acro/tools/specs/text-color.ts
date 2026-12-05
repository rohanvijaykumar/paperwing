import { defineTool } from '../spec';

/** Change text colour (src/pages/text-color.html, logic/text-color-page.ts):
 *  every pixel darker than 120 in R, G and B takes the colour, and pages
 *  become images. The live preview on the page isn't expressible here: see
 *  spec-notes-D.md. */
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
            'Pages become images: text can no longer be selected or searched.',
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
  result: 'apply',
  done: 'Changed the text colour',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
