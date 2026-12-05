import { defineTool } from '../spec';

/** Sanitize PDF (src/pages/sanitize-pdf.html, logic/sanitize-pdf-page.ts,
 *  utils/sanitize.ts): each box is one of sanitizePdf's options */
export default defineTool({
  id: 'sanitize-pdf',
  groups: [
    {
      title: 'Remove',
      fields: [
        {
          kind: 'checkbox',
          key: 'flattenForms',
          label: 'Flatten forms',
          default: true,
          bento: '#flatten-forms',
        },
        {
          kind: 'checkbox',
          key: 'metadata',
          label: 'Metadata',
          default: true,
          bento: '#remove-metadata',
        },
        {
          kind: 'checkbox',
          key: 'annotations',
          label: 'Annotations',
          default: true,
          bento: '#remove-annotations',
        },
        {
          kind: 'checkbox',
          key: 'javascript',
          label: 'JavaScript',
          default: true,
          bento: '#remove-javascript',
        },
        {
          kind: 'checkbox',
          key: 'embeddedFiles',
          label: 'Embedded files',
          default: true,
          bento: '#remove-embedded-files',
        },
        {
          kind: 'checkbox',
          key: 'layers',
          label: 'Layers',
          default: true,
          bento: '#remove-layers',
        },
        {
          kind: 'checkbox',
          key: 'links',
          label: 'Links',
          default: true,
          bento: '#remove-links',
        },
      ],
    },
    {
      title: 'Remove',
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'structureTree',
          label: 'Structure tree',
          default: true,
          bento: '#remove-structure-tree',
        },
        {
          kind: 'checkbox',
          key: 'markInfo',
          label: 'MarkInfo',
          default: true,
          bento: '#remove-markinfo',
        },
        {
          kind: 'checkbox',
          key: 'fonts',
          label: 'Embedded fonts',
          default: false,
          bento: '#remove-fonts',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'note',
          key: 'warning',
          label:
            'Removed content is gone for good once you save. Some options can change how pages look.',
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Sanitize',
    busy: 'Sanitizing…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Sanitized the document',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
