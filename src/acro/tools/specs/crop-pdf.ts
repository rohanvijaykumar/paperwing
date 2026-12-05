import { defineTool } from '../spec';

/** Crop PDF (src/pages/crop-pdf.html, logic/crop-pdf-page.ts). The crop
 *  box (drawn, moved and resized on each page) is on the page, built
 *  separately (spec-notes-A.md); the panel holds the page's two options. */
export default defineTool({
  id: 'crop-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'how',
          label: 'Draw a box on each page you want to crop.',
          default: '',
        },
        {
          kind: 'checkbox',
          key: 'allPages',
          label: 'Use this box on all pages',
          hint: 'Off: only pages with a box are cropped.',
          default: false,
          bento: '#apply-to-all-toggle',
        },
        {
          kind: 'checkbox',
          key: 'flatten',
          label: 'Flatten crop',
          hint: "Cuts away what's outside, turning cropped pages into images.",
          default: false,
          bento: '#destructive-crop-toggle',
        },
      ],
    },
  ],
  action: {
    label: 'Crop',
    busy: 'Cropping…',
    bento: '#crop-button',
  },
  result: 'apply',
  done: 'Cropped',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#prev-page': "the page's own page navigation: Paperwing's page box",
    '#next-page': "the page's own page navigation: Paperwing's page box",
  },
});
