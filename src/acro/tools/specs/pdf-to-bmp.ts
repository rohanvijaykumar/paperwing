import { defineTool } from '../spec';

/** PDF to BMP (src/pages/pdf-to-bmp.html, logic/pdf-to-bmp-page.ts) */
export default defineTool({
  id: 'pdf-to-bmp',
  // No options: every page is rendered at scale 2.0
  groups: [],
  action: {
    label: 'Convert to BMP',
    busy: 'Converting to BMP…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to BMP',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
