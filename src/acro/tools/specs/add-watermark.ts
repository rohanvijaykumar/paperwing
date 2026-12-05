import { defineTool } from '../spec';
import { PREVIEW_CSS } from '../preview-draw';
import { drawWatermark, watermarkOnPage } from '../preview-watermark';

const percent = (id: string) => (v: unknown) => ({ [id]: Number(v) / 100 });

/** The page's nine Position buttons (data-pos: x,y of the centre) */
const PRESETS = [
  '0.15,0.15',
  '0.5,0.15',
  '0.85,0.15',
  '0.15,0.5',
  '0.5,0.5',
  '0.85,0.5',
  '0.15,0.85',
  '0.5,0.85',
  '0.85,0.85',
];

/** What each page keeps its own of with "Apply to all pages" off (the
 *  page's PageWatermarkConfig) */
const PER_PAGE = [
  'type',
  'layout',
  'text',
  'fontSize',
  'color',
  'opacityText',
  'angleText',
  'image',
  'scale',
  'opacityImage',
  'angleImage',
  'position',
  'gapX',
  'gapY',
];

/** Add watermark (src/pages/add-watermark.html,
 *  logic/add-watermark-page.ts). The live preview, dragging and resizing
 *  the watermark, and the tile preview are on the page (preview-watermark.ts)
 *  (spec-notes-A.md). Type, Layout and Position are buttons on the page:
 *  setting one to true clicks it. */
export default defineTool({
  id: 'add-watermark',
  groups: [
    {
      fields: [
        {
          kind: 'segmented',
          key: 'type',
          label: 'Type',
          default: 'text',
          options: [
            { value: 'text', label: 'Text' },
            { value: 'image', label: 'Image' },
          ],
          bento: (v) => ({ ['#type-' + v + '-btn']: true }),
        },
        {
          kind: 'segmented',
          key: 'layout',
          label: 'Layout',
          hint: 'Tiled repeats it across the page.',
          default: 'single',
          options: [
            { value: 'single', label: 'Single' },
            { value: 'tile', label: 'Tiled' },
          ],
          bento: (v) => ({ ['#layout-' + v + '-btn']: true }),
        },
      ],
    },
    {
      title: 'Text',
      fields: [
        {
          kind: 'text',
          key: 'text',
          label: 'Text',
          // (filled in, as the preview shows it: an empty box behind a
          // CONFIDENTIAL placeholder left the button off with no reason)
          default: 'CONFIDENTIAL',
          placeholder: 'Watermark text',
          required: true,
          bento: '#watermark-text',
          when: (v) => v.type === 'text',
        },
        {
          kind: 'number',
          key: 'fontSize',
          label: 'Font size',
          default: 72,
          min: 10,
          max: 200,
          step: 1,
          unit: 'pt',
          bento: '#font-size',
          when: (v) => v.type === 'text',
        },
        {
          kind: 'color',
          key: 'color',
          label: 'Colour',
          default: '#888888',
          bento: '#text-color',
          when: (v) => v.type === 'text',
        },
        {
          kind: 'range',
          key: 'opacityText',
          label: 'Opacity',
          default: 30,
          min: 5,
          max: 100,
          step: 5,
          unit: '%',
          bento: percent('#opacity-text'),
          when: (v) => v.type === 'text',
        },
        {
          kind: 'range',
          key: 'angleText',
          label: 'Angle',
          default: -45,
          min: -90,
          max: 90,
          step: 1,
          unit: '°',
          bento: '#angle-text',
          when: (v) => v.type === 'text',
        },
      ],
    },
    {
      title: 'Image',
      fields: [
        {
          kind: 'files',
          key: 'image',
          label: 'Image',
          hint: 'One PNG or JPEG.',
          default: [],
          accept: 'image/png, image/jpeg',
          multiple: false,
          min: 1,
          bento: '#image-watermark-input',
          when: (v) => v.type === 'image',
        },
        {
          kind: 'range',
          key: 'scale',
          label: 'Scale',
          default: 100,
          min: 10,
          max: 200,
          step: 5,
          unit: '%',
          bento: '#image-scale',
          when: (v) => v.type === 'image',
        },
        {
          kind: 'range',
          key: 'opacityImage',
          label: 'Opacity',
          default: 30,
          min: 5,
          max: 100,
          step: 5,
          unit: '%',
          bento: percent('#opacity-image'),
          when: (v) => v.type === 'image',
        },
        {
          kind: 'range',
          key: 'angleImage',
          label: 'Angle',
          default: 0,
          min: -90,
          max: 90,
          step: 1,
          unit: '°',
          bento: '#angle-image',
          when: (v) => v.type === 'image',
        },
      ],
    },
    {
      title: 'Placement',
      fields: [
        {
          kind: 'segmented',
          key: 'position',
          label: 'Position',
          hint: 'Drag it on the page to place it exactly.',
          default: '0.5,0.5',
          options: [
            { value: '0.15,0.15', label: 'Top left' },
            { value: '0.5,0.15', label: 'Top' },
            { value: '0.85,0.15', label: 'Top right' },
            { value: '0.15,0.5', label: 'Left' },
            { value: '0.5,0.5', label: 'Centre' },
            { value: '0.85,0.5', label: 'Right' },
            { value: '0.15,0.85', label: 'Bottom left' },
            { value: '0.5,0.85', label: 'Bottom' },
            { value: '0.85,0.85', label: 'Bottom right' },
          ],
          // A preset presses its button; a dragged position ("x,y", the
          // box's centre as fractions of the page from its top left, as
          // the page keeps it) drags the page's own box there
          bento: (v) => {
            const pos = String(v);
            if (PRESETS.includes(pos))
              return { [`@.pos-preset-btn[data-pos="${pos}"]`]: true };
            const [x, y] = pos.split(',').map(Number);
            return Number.isFinite(x) && Number.isFinite(y)
              ? {
                  'drag:#watermark-box': {
                    x,
                    y,
                    within: '#preview-container',
                  },
                }
              : {};
          },
          when: (v) => v.layout === 'single',
        },
        {
          kind: 'range',
          key: 'gapX',
          label: 'Horizontal gap',
          default: 25,
          min: 0,
          max: 200,
          step: 5,
          unit: '%',
          bento: '#tile-gap-x',
          when: (v) => v.layout === 'tile',
        },
        {
          kind: 'range',
          key: 'gapY',
          label: 'Vertical gap',
          default: 75,
          min: 0,
          max: 200,
          step: 5,
          unit: '%',
          bento: '#tile-gap-y',
          when: (v) => v.layout === 'tile',
        },
      ],
    },
    {
      title: 'Pages',
      fields: [
        {
          kind: 'checkbox',
          key: 'allPages',
          label: 'Apply to all pages',
          hint: 'Off: the settings follow the page shown, so each page can have its own.',
          default: true,
          bento: '#apply-all-pages',
        },
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          default: '',
          // (blank is every page: the page's word for that is "all")
          bento: (v) => ({
            '#page-range-input': String(v ?? '').trim() || 'all',
          }),
          when: (v) => v.allPages === true,
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'flatten',
          label: 'Flatten watermark',
          hint: 'Turns every page into an image. Text, links and form fields stop working.',
          default: false,
          bento: '#flatten-watermark',
        },
      ],
    },
  ],
  action: {
    label: 'Add watermark',
    busy: 'Adding watermark…',
    bento: '#process-btn',
  },
  // On every page it goes on, as the engine places it; Single can be
  // dragged to one of the nine positions and resized by its corners
  // (preview-watermark.ts)
  preview: { pages: watermarkOnPage, draw: drawWatermark, css: PREVIEW_CSS },
  result: 'apply',
  done: 'Added watermark',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#editor-back-btn': 'Change file: the shell owns the document',
    '#prev-page-btn': "the preview's page navigation: Paperwing's viewer",
    '#page-num-input': "the preview's page navigation: Paperwing's viewer",
    '#next-page-btn': "the preview's page navigation: Paperwing's viewer",
  },
  // With "Apply to all pages" off, each page has its own settings: they
  // follow the page shown, and the run shows each page in the hidden page
  // (its page box) and sets them there, as BentoPDF keeps them per page
  perPage: {
    when: (v) => v.allPages === false,
    keys: PER_PAGE,
    nav: '#page-num-input',
  },
  // (Type and Layout show and hide the page's options, so they're clicked
  // first. Apply to all pages is set after the watermark's settings, as the
  // groups are ordered: turning it off copies the settings shown to every
  // page.)
  sequence: ['type', 'layout'],
});
