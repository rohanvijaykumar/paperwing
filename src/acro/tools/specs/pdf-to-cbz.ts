import { defineTool, type Values } from '../spec';

const withMetadata = (v: Values) => !!v.metadata;

/** PDF to CBZ (src/pages/pdf-to-cbz.html, logic/pdf-to-cbz-page.ts) */
export default defineTool({
  id: 'pdf-to-cbz',
  groups: [
    {
      fields: [
        {
          kind: 'select',
          key: 'format',
          label: 'Image format',
          default: 'jpeg',
          options: [
            { value: 'jpeg', label: 'JPEG' },
            { value: 'png', label: 'PNG' },
            { value: 'webp', label: 'WebP' },
          ],
          bento: '#cbz-format',
        },
        {
          // The page hides its quality slider for PNG
          kind: 'range',
          key: 'quality',
          label: 'Image quality',
          hint: 'Higher quality makes larger files.',
          default: 85,
          min: 50,
          max: 100,
          step: 1,
          unit: '%',
          bento: '#cbz-quality',
          when: (v) => v.format !== 'png',
        },
        {
          kind: 'range',
          key: 'scale',
          label: 'Scale',
          hint: 'A higher scale looks better on sharp screens.',
          default: 2,
          min: 1,
          max: 4,
          step: 0.1,
          unit: '×',
          bento: '#cbz-scale',
        },
        {
          kind: 'checkbox',
          key: 'greyscale',
          label: 'Greyscale',
          default: false,
          bento: '#cbz-grayscale',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'manga',
          label: 'Manga (right to left)',
          default: false,
          bento: '#cbz-manga',
        },
        {
          kind: 'checkbox',
          key: 'metadata',
          label: 'Add ComicInfo metadata',
          default: true,
          bento: '#cbz-metadata',
        },
        {
          // The page fills it with the document's name (blank: the same)
          kind: 'text',
          key: 'title',
          label: 'Title',
          default: '',
          placeholder: "The document's name",
          fromPage: true,
          bento: '#cbz-title',
          when: withMetadata,
        },
        {
          kind: 'text',
          key: 'series',
          label: 'Series',
          default: '',
          bento: '#cbz-series',
          when: withMetadata,
        },
        {
          // Text, not number: blank leaves it out of the metadata (the
          // page's number input: min 0, step 0.1)
          kind: 'text',
          key: 'number',
          label: 'Number',
          hint: '0 or more, in steps of 0.1.',
          default: '',
          placeholder: '1',
          bento: '#cbz-number',
          when: withMetadata,
        },
        {
          // (the page's number input: min 1, step 1)
          kind: 'text',
          key: 'volume',
          label: 'Volume',
          hint: 'A whole number, 1 or more.',
          default: '',
          placeholder: '1',
          bento: '#cbz-volume',
          when: withMetadata,
        },
        {
          kind: 'text',
          key: 'author',
          label: 'Authors',
          default: '',
          bento: '#cbz-author',
          when: withMetadata,
        },
        {
          kind: 'text',
          key: 'publisher',
          label: 'Publisher',
          default: '',
          bento: '#cbz-publisher',
          when: withMetadata,
        },
        {
          kind: 'text',
          key: 'tags',
          label: 'Tags or genre',
          default: '',
          placeholder: 'Action, Adventure, Sci-Fi',
          bento: '#cbz-tags',
          when: withMetadata,
        },
        {
          // (the page's number input: 1900-2100, step 1)
          kind: 'text',
          key: 'year',
          label: 'Year',
          hint: 'Between 1900 and 2100.',
          default: '',
          placeholder: '2024',
          bento: '#cbz-year',
          when: withMetadata,
        },
        {
          // (the page's number input: 0-5, step 0.5)
          kind: 'text',
          key: 'rating',
          label: 'Rating',
          hint: '0 to 5, in steps of 0.5.',
          default: '',
          bento: '#cbz-rating',
          when: withMetadata,
        },
      ],
    },
  ],
  action: {
    label: 'Convert to CBZ',
    busy: 'Converting to CBZ…',
    bento: '#process-btn',
  },
  result: 'files',
  done: 'Converted to CBZ',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
