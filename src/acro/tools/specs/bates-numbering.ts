import { defineTool } from '../spec';
import type { PreviewContext, Values } from '../spec';
import {
  PREVIEW_CSS,
  batesTextFor,
  cornerTextPosition,
  cssColor,
  drawTexts,
  intOr,
  textWidth,
  type StandardFontName,
} from '../preview-draw';

/** The open document's name, for [FILENAME] (its extension dropped, as
 *  applyBatesNumbers does). PreviewContext doesn't carry it yet (see
 *  preview-notes.md): until then, "document". */
function fileName(ctx: PreviewContext): string {
  const name = ctx.docName();
  return name ? name.replace(/\.pdf$/i, '') : 'document';
}

/** The presets' templates (bates-numbering-page.ts STYLE_PRESETS: the key
 *  gives the padding) */
const TEMPLATES: Record<string, string> = {
  full: 'Exhibit [FILE] Case XYZ [BATES] Page [PAGE]',
  'no-page': 'Exhibit [FILE] Case XYZ [BATES]',
  case: 'Case XYZ [BATES]',
  bates: '[BATES]',
};
const templateOf = (style: unknown): string | undefined =>
  TEMPLATES[String(style).replace(/-\d+$/, '')];

/** Bates numbering (src/pages/bates-numbering.html,
 *  logic/bates-numbering-page.ts). The open document is numbered first;
 *  the extra files follow, in list order (each pick appends to the page's
 *  list). */
export default defineTool({
  id: 'bates-numbering',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'PDFs to number',
          hint: 'Numbered in this order, from the first file.',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          order: true,
          bento: '#file-input',
          loaded: '#file-list > div',
        },
      ],
    },
    {
      title: 'Number',
      fields: [
        {
          kind: 'select',
          key: 'style',
          label: 'Style',
          default: 'bates-6',
          options: [
            { value: 'bates-6', label: '000001, 000002, 000003' },
            { value: 'bates-5', label: '00001, 00002, 00003' },
            { value: 'bates-4', label: '0001, 0002, 0003' },
            { value: 'bates-3', label: '001, 002, 003' },
            { value: 'bates-0', label: '1, 2, 3' },
            { value: 'case-6', label: 'Case XYZ 000001' },
            { value: 'case-5', label: 'Case XYZ 00001' },
            { value: 'case-4', label: 'Case XYZ 0001' },
            { value: 'case-3', label: 'Case XYZ 001' },
            { value: 'case-0', label: 'Case XYZ 1' },
            { value: 'no-page-6', label: 'Exhibit 1 Case XYZ 000001' },
            { value: 'no-page-5', label: 'Exhibit 1 Case XYZ 00001' },
            { value: 'no-page-4', label: 'Exhibit 1 Case XYZ 0001' },
            { value: 'no-page-3', label: 'Exhibit 1 Case XYZ 001' },
            { value: 'no-page-0', label: 'Exhibit 1 Case XYZ 1' },
            { value: 'full-6', label: 'Exhibit 1 Case XYZ 000001 Page 1' },
            { value: 'full-5', label: 'Exhibit 1 Case XYZ 00001 Page 1' },
            { value: 'full-4', label: 'Exhibit 1 Case XYZ 0001 Page 1' },
            { value: 'full-3', label: 'Exhibit 1 Case XYZ 001 Page 1' },
            { value: 'full-0', label: 'Exhibit 1 Case XYZ 1 Page 1' },
            { value: 'custom', label: 'Custom' },
          ],
          // (typing in the page's template switches its style to Custom,
          // so the template and padding go only with Custom; a preset
          // fills the page's template itself)
          bento: (style, v) =>
            style === 'custom'
              ? {
                  '#style-preset': 'custom',
                  '#bates-template': v.template,
                  '#bates-padding': v.padding,
                }
              : { '#style-preset': style },
        },
        {
          // Always shown, as on the page: a preset's template, read-only,
          // or Custom's own
          kind: 'text',
          key: 'template',
          label: 'Template',
          hint: 'Placeholders: [BATES] [PAGE] [FILE] [FILENAME]',
          default: '[BATES]',
          readOnly: (v) => v.style !== 'custom',
        },
        {
          kind: 'select',
          key: 'padding',
          label: 'Padding',
          default: '6',
          options: [
            { value: '6', label: '6 digits (000001)' },
            { value: '5', label: '5 digits (00001)' },
            { value: '4', label: '4 digits (0001)' },
            { value: '3', label: '3 digits (001)' },
            { value: '0', label: 'None (1)' },
          ],
          when: (v) => v.style === 'custom',
        },
        {
          kind: 'number',
          key: 'start',
          label: 'Start at',
          default: 1,
          min: 0,
          step: 1,
          bento: '#bates-start',
        },
        {
          kind: 'number',
          key: 'fileStart',
          label: 'File counter starts at',
          default: 1,
          min: 1,
          step: 1,
          bento: '#file-start',
        },
      ],
    },
    {
      title: 'Text',
      fields: [
        {
          kind: 'select',
          key: 'position',
          label: 'Position',
          default: 'bottom-center',
          options: [
            { value: 'top-left', label: 'Header left' },
            { value: 'top-center', label: 'Header centre' },
            { value: 'top-right', label: 'Header right' },
            { value: 'bottom-left', label: 'Footer left' },
            { value: 'bottom-center', label: 'Footer centre' },
            { value: 'bottom-right', label: 'Footer right' },
          ],
          bento: '#position',
        },
        {
          kind: 'select',
          key: 'font',
          label: 'Font',
          default: 'Helvetica',
          options: [
            { value: 'Helvetica', label: 'Helvetica' },
            { value: 'TimesRoman', label: 'Times New Roman' },
            { value: 'Courier', label: 'Courier' },
          ],
          bento: '#font-family',
        },
        {
          kind: 'number',
          key: 'size',
          label: 'Size',
          default: 10,
          min: 6,
          max: 72,
          step: 1,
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
    {
      title: 'Preview',
      fields: [
        {
          // The page's own preview: the first and last numbers of each
          // file, read from the hidden page as the options change
          kind: 'note',
          key: 'numbers',
          label: '',
          default: '',
          live: '#preview-content',
        },
      ],
    },
  ],
  // A preset shows its template, as the page does
  link: (changed, v): Values | void => {
    if (changed !== null && changed !== 'style') return;
    const template = templateOf(v.style);
    if (template !== undefined) return { template };
  },
  action: {
    label: 'Add Bates numbers',
    busy: 'Numbering…',
    bento: '#process-btn',
  },
  // The open document's numbers (it's the first file), where
  // applyBatesNumbers puts them (bates-numbering-page.ts calculatePosition)
  preview: {
    draw: (page, v, ctx) => {
      const text = batesTextFor(v, page.index, fileName(ctx));
      if (!text) return;
      const font: StandardFontName =
        v.font === 'TimesRoman' || v.font === 'Courier' ? v.font : 'Helvetica';
      // (parseInt(...) || 10)
      const size = intOr(v.size, 10);
      const { x, y } = cornerTextPosition(
        page.width,
        page.height,
        textWidth(text, size, font) ?? 0,
        size,
        String(v.position)
      );
      drawTexts(page, [{ text, x, y, size, color: cssColor(v.color), font }]);
    },
    css: PREVIEW_CSS,
  },
  result: 'apply',
  done: 'Added Bates numbers',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-more-btn': "the page's own Add files: the Files field adds them",
    '#clear-files-btn': "the page's own Clear all: the Files field clears",
  },
  // (the extra PDFs are read one by one before they're listed; the style
  // fills the template and shows Padding for Custom)
  sequence: ['files', 'style'],
});
