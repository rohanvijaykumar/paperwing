import { defineTool, type Field, type Values } from '../spec';

/** The page's custom field rows (addCustomFieldRow): no ids, so each is
 *  reached by its place in the container */
const ROW = '#custom-fields-container > div';
const row = (n: number, input: string) =>
  `@${ROW}:nth-child(${n}) > input.${input}`;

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
 *  logic/edit-metadata-page.ts). Every field starts as the document has it,
 *  read from the page; the custom fields are the page's key / value rows. */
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
        {
          kind: 'datetime',
          key: 'created',
          label: 'Created',
          hint: 'Empty leaves it as it is.',
          default: '',
          fromPage: true,
          bento: '#meta-creation-date',
        },
        {
          kind: 'datetime',
          key: 'modified',
          label: 'Modified',
          hint: 'Empty is now.',
          default: '',
          fromPage: true,
          bento: '#meta-mod-date',
        },
      ],
    },
    {
      title: 'Custom fields',
      fields: [
        {
          // The document's own keys, read from the rows the page fills in;
          // written back as the page saves them (every custom key replaced
          // by the rows; a row without a key or value is left out)
          kind: 'repeat',
          key: 'custom',
          label: 'Custom field',
          add: 'Add custom field',
          compact: true,
          default: [],
          fromPage: true,
          rows: {
            each: ROW,
            fields: {
              key: 'input.custom-meta-key',
              value: 'input.custom-meta-value',
            },
          },
          fields: [
            {
              kind: 'text',
              key: 'key',
              label: 'Key',
              default: '',
              placeholder: 'Key, e.g. Department',
            },
            {
              kind: 'text',
              key: 'value',
              label: 'Value',
              default: '',
              placeholder: 'Value, e.g. Marketing',
            },
          ],
          // The page's rows (one per key the document has) all go, then a
          // row is added for each of the panel's and filled in
          bento: (v) => {
            const rows = (v as Values[]) ?? [];
            const fill: Values = {};
            rows.forEach((r, i) => {
              fill[row(i + 1, 'custom-meta-key')] = r.key ?? '';
              fill[row(i + 1, 'custom-meta-value')] = r.value ?? '';
            });
            return [
              { [`@@${ROW} > button`]: true },
              ...(rows.length
                ? [{ '#add-custom-field': rows.length }, fill]
                : []),
            ];
          },
        },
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
  },
  // (the rows go and come back before they're filled in)
  sequence: ['custom'],
});
