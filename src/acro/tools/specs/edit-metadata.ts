import { defineTool, type Field } from '../spec';

/** A field the page fills from the document when it loads: read back into
 *  the panel as the tool opens (fromPage) */
function text(
  key: string,
  label: string,
  id: string,
  extra: Partial<{ hint: string; placeholder: string }> = {}
): Field {
  return {
    kind: 'text',
    key,
    label,
    ...extra,
    default: '',
    fromPage: true,
    bento: id,
  };
}

/** Edit metadata (src/pages/edit-metadata.html,
 *  logic/edit-metadata-page.ts). Custom fields (key / value rows) are a gap:
 *  spec-notes-A.md. */
export default defineTool({
  id: 'edit-metadata',
  groups: [
    {
      fields: [
        text('title', 'Title', '#meta-title'),
        text('author', 'Author', '#meta-author'),
        text('subject', 'Subject', '#meta-subject'),
        text('keywords', 'Keywords', '#meta-keywords', {
          hint: 'Separate them with commas.',
        }),
        text('creator', 'Creator', '#meta-creator'),
        text('producer', 'Producer', '#meta-producer'),
      ],
    },
    {
      title: 'Dates',
      fields: [
        text('created', 'Created', '#meta-creation-date', {
          hint: 'Date and time, as 2026-12-04T09:30. Empty leaves it as it is.',
          placeholder: 'YYYY-MM-DDTHH:MM',
        }),
        text('modified', 'Modified', '#meta-mod-date', {
          hint: 'Empty is now.',
          placeholder: 'YYYY-MM-DDTHH:MM',
        }),
      ],
    },
  ],
  action: {
    label: 'Apply changes',
    busy: 'Updating…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Updated metadata',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-custom-field':
      'adds a custom field row; the rows are a gap in the spec format (notes)',
  },
});
