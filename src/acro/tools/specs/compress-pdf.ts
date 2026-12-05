import { defineTool, type Field } from '../spec';

const custom = (v: Record<string, unknown>) => v.level === 'custom';

/** One of the page's Hyper Compress switches (`#hyper-opt-<key>`). Most
 *  are sent only with level Custom: a level fills them with its own values
 *  on the page. The few the page keeps across levels are always sent. */
function option(
  key: string,
  label: string,
  def: boolean,
  hint?: string,
  keptAcrossLevels = false
): Field {
  return {
    kind: 'checkbox',
    key,
    label,
    hint,
    default: def,
    bento: `#hyper-opt-${key}`,
    when: keptAcrossLevels ? undefined : custom,
  };
}

/** Target sizes: the six SEO pages (compress-pdf-to-100kb… and -for-email)
 *  are this page with a target filled in, level Medium */
const TARGETS: Record<string, [string, 'kb' | 'mb']> = {
  none: ['', 'mb'],
  '100kb': ['100', 'kb'],
  '200kb': ['200', 'kb'],
  '500kb': ['500', 'kb'],
  '1mb': ['1', 'mb'],
  '2mb': ['2', 'mb'],
  email: ['10', 'mb'],
};

/** Compress a PDF (src/pages/compress-pdf.html with
 *  partials/compress-options.html, logic/compress-pdf-page.ts). The open
 *  document is compressed; extra PDFs are added after it (each pick
 *  appends). One file makes one PDF; several make a ZIP. */
export default defineTool({
  id: 'compress-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'files',
          label: 'More PDFs to compress',
          default: [],
          accept: 'application/pdf',
          multiple: true,
          min: 0,
          bento: '#file-input',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'select',
          key: 'target',
          label: 'Target size',
          hint: 'Finds the best quality that fits.',
          default: 'none',
          options: [
            { value: 'none', label: 'None' },
            { value: '100kb', label: '100 KB' },
            { value: '200kb', label: '200 KB' },
            { value: '500kb', label: '500 KB' },
            { value: '1mb', label: '1 MB' },
            { value: '2mb', label: '2 MB' },
            { value: 'email', label: '10 MB (email)' },
            { value: 'custom', label: 'Custom' },
          ],
          bento: (v) => {
            const t = TARGETS[String(v)];
            return t ? { '#target-size': t[0], '#target-size-unit': t[1] } : {};
          },
        },
        {
          kind: 'number',
          key: 'size',
          label: 'Size',
          default: 1,
          min: 0.01,
          step: 0.01,
          bento: '#target-size',
          when: (v) => v.target === 'custom',
        },
        {
          kind: 'segmented',
          key: 'unit',
          label: 'Unit',
          default: 'mb',
          options: [
            { value: 'kb', label: 'KB' },
            { value: 'mb', label: 'MB' },
          ],
          bento: '#target-size-unit',
          when: (v) => v.target === 'custom',
        },
        {
          kind: 'select',
          key: 'level',
          label: 'Level',
          hint: 'Recompresses images, subsets fonts and strips dead weight. Text, links and forms keep working.',
          default: 'medium',
          options: [
            { value: 'low', label: 'Low (best quality)' },
            { value: 'medium', label: 'Medium (recommended)' },
            { value: 'high', label: 'High (smallest)' },
            { value: 'lossless', label: 'Lossless' },
            { value: 'custom', label: 'Custom' },
          ],
          bento: '#compression-level',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'override',
          label: 'Override content protection',
          hint: 'Compresses signed PDFs (removes the signature) and lets Rasterize turn text pages into images.',
          default: false,
          bento: '#override-protection',
        },
      ],
    },
    {
      title: 'Images',
      more: true,
      fields: [
        {
          kind: 'number',
          key: 'imageQuality',
          label: 'Image quality',
          default: 50,
          min: 20,
          max: 100,
          step: 1,
          bento: '#hyper-opt-imageQuality',
          when: custom,
        },
        {
          kind: 'select',
          key: 'maxDpi',
          label: 'Maximum resolution',
          hint: 'Images above it are resampled down.',
          default: '150',
          options: [
            { value: '0', label: 'None' },
            { value: '72', label: '72 DPI' },
            { value: '96', label: '96 DPI' },
            { value: '144', label: '144 DPI' },
            { value: '150', label: '150 DPI' },
            { value: '200', label: '200 DPI' },
            { value: '300', label: '300 DPI' },
          ],
          bento: '#hyper-opt-maxDpi',
          when: custom,
        },
        option('forceDownsample', 'Always resample', false),
        option(
          'grayscale',
          'Greyscale',
          false,
          'Removes colour to save space.',
          true
        ),
        option('reduceColor', 'Reduce colour complexity', true),
        option('clipImages', 'Clip invisible parts', true),
        option('removeAlternates', 'Remove alternate images', false),
        option('flattenIcc', 'Simplify colour profiles', true),
        option('preferJpx', 'Prefer JPEG 2000', true),
        option(
          'lossless',
          'Lossless (no image re-encoding)',
          false,
          'Turns off quality, resolution and the other lossy steps.'
        ),
      ],
    },
    {
      title: 'Fonts',
      more: true,
      fields: [
        option('subsetFonts', 'Subset fonts', true),
        option('mergeFonts', 'Merge duplicate fonts', true),
        option('removeStandardFonts', 'Unembed standard fonts', false),
        option('unembedAliasedFonts', 'Unembed look-alikes', false),
      ],
    },
    {
      title: 'Content',
      more: true,
      fields: [
        option('removeAnnots', 'Flatten annotations', false),
        option('flattenForms', 'Flatten form fields', false),
        option('flattenLinks', 'Flatten links', false),
      ],
    },
    {
      title: 'Cleanup',
      more: true,
      fields: [
        option('removeThumbnails', 'Remove page thumbnails', true),
        option('removeAppData', 'Remove application data', true),
        option('removeThreads', 'Remove article threads', false),
        option('removeSpiderInfo', 'Remove web capture info', false),
        option(
          'removeStructTree',
          'Remove structure tree',
          false,
          'Screen readers need it.'
        ),
        option('removeOutputIntents', 'Remove output intents', false),
      ],
    },
    {
      title: 'Rasterize',
      more: true,
      fields: [
        option(
          'rasterizePages',
          'Rasterize pages',
          false,
          'For scans: skipped when a page has text, unless Override content protection is on.'
        ),
        {
          kind: 'number',
          key: 'rasterizeDpi',
          label: 'Resolution',
          default: 150,
          min: 36,
          max: 600,
          step: 1,
          unit: 'DPI',
          bento: '#hyper-opt-rasterizeDpi',
          when: (v) => custom(v) && v.rasterizePages === true,
        },
        {
          kind: 'number',
          key: 'rasterizeQuality',
          label: 'Quality',
          default: 50,
          min: 1,
          max: 100,
          step: 1,
          bento: '#hyper-opt-rasterizeQuality',
          when: (v) => custom(v) && v.rasterizePages === true,
        },
      ],
    },
    {
      title: 'Output',
      more: true,
      fields: [
        option('preserveConformance', 'Preserve PDF/A', false, undefined, true),
        option(
          'brotli',
          'Brotli (PDF 2.0)',
          false,
          'Only some readers can open it.',
          true
        ),
      ],
    },
  ],
  action: {
    label: 'Compress',
    busy: 'Compressing…',
    bento: '#process-btn',
  },
  result: 'tab',
  done: 'Compressed',
  ignore: {
    '#alert-ok': "the page's alert, answered by the engine",
    '#add-more-btn': 'never shown by the page; the Files field adds files',
    '#clear-files-btn': 'never shown by the page; the Files field clears',
    '#toggle-custom-settings':
      'opens the Custom settings section: the panel shows its own More options',
  },
  // (the extra PDFs are checked before they're listed; a level replaces
  // the switches with its values, so it goes before them)
  sequence: ['files', 'level'],
});
