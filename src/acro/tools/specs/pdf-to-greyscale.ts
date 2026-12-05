import { defineTool } from '../spec';

/**
 * PDF to greyscale (src/pages/pdf-to-greyscale.html,
 * logic/pdf-to-greyscale-page.ts). Moved to Edit: it changes the open
 * document, with a live greyscale preview in the viewer while the tool is
 * open (Paperwing's own drawing, not the engine).
 */
export default defineTool({
  id: 'pdf-to-greyscale',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'note',
          label:
            "Pages become images: text can't be selected or searched afterwards, and the file may get bigger.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Convert to greyscale',
    busy: 'Converting to greyscale…',
    bento: '#process-btn',
  },
  // The pages shown so while it's open (BentoPDF weighs the channels 0.299/0.587/0.114; the browser's filter is a near match)
  preview: { filter: () => 'grayscale(1)' },
  result: 'apply',
  done: 'Converted to greyscale',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
