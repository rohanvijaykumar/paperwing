/**
 * Tool catalogue for the desktop shell: BentoPDF's tools (src/js/config/tools.ts)
 * regrouped by task, plus actions that run in the
 * built-in viewer (comment, redact...).
 */
import { categories } from '../js/config/tools';
import { desktop } from './desktop';

export type ViewerAction =
  | 'comment'
  | 'redact'
  | 'certificate'
  | 'measure'
  | 'request';

export interface AppTool {
  id: string;
  name: string;
  /** Phosphor icon name without the `ph-` prefix */
  icon: string;
  color: string;
  desc: string;
  /** Upstream tool page, e.g. "/compress-pdf.html" */
  href?: string;
  /** Runs inside the viewer instead of opening a tool page */
  action?: ViewerAction;
  /** Needs the whole document area rather than the side panel */
  full?: boolean;
  /** One of Paperwing's own (scanning: app.ts runs it) */
  paperwing?: PaperwingTool;
}

export type PaperwingTool = 'scan' | 'scan-ocr' | 'enhance-scan';

export interface ToolGroup {
  name: string;
  tools: AppTool[];
}

const C = {
  edit: '#d6336c',
  create: '#e5322d',
  export: '#12805c',
  organize: '#2d9d78',
  optimize: '#e34850',
  protect: '#7e4bf3',
  sign: '#a24cd8',
  review: '#e68619',
  ai: '#6b5bed',
};

/** Upstream category name -> Paperwing's group name + colour */
const GROUPS: Record<string, { name: string; color: string }> = {
  'Edit & Annotate': { name: 'Edit', color: C.edit },
  'Convert to PDF': { name: 'Create a PDF', color: C.create },
  'Convert from PDF': { name: 'Export a PDF', color: C.export },
  'Organize & Manage': { name: 'Organize & manage', color: C.organize },
  'Optimize & Repair': { name: 'Optimize & repair', color: C.optimize },
  'Secure PDF': { name: 'Protect', color: C.protect },
};

/** Tools whose UI needs a full page canvas, not a narrow side panel */
const FULL = new Set([
  'edit-pdf',
  'edit-pdf-text',
  'pdf-multi-tool',
  'pdf-workflow',
  'form-creator',
  'form-filler',
  'compare-pdfs',
  'organize-pdf',
  'sign-pdf',
  'crop-pdf',
  'add-watermark',
  'bookmark',
  'add-stamps',
  'markdown-to-pdf',
  'header-footer',
  'pdf-layers',
  'overlay-pdf',
  'delete-pages',
  'extract-pages',
  'rotate-pdf',
  'digital-sign-pdf',
]);

const slug = (href: string) =>
  (href.split('/').pop() || '').replace(/\.html$/, '');

/** Paperwing's names for BentoPDF's tools: sentence case, British
 *  spelling, the words its panels use (review/tool-audit/PLACEMENT.md) */
const NAMES: Record<string, string> = {
  'add-attachments': 'Add attachments',
  'add-blank-page': 'Add blank page',
  'add-page-labels': 'Add page labels',
  'add-stamps': 'Add stamps',
  'add-watermark': 'Add watermark',
  'adjust-colors': 'Adjust colours',
  'alternate-merge': 'Alternate & mix pages',
  'background-color': 'Background colour',
  'bates-numbering': 'Bates numbering',
  'bmp-to-pdf': 'BMP to PDF',
  bookmark: 'Edit bookmarks',
  'cbz-to-pdf': 'CBZ to PDF',
  'change-permissions': 'Change permissions',
  'combine-single-page': 'Combine to single page',
  'compare-pdfs': 'Compare files',
  'compress-pdf': 'Compress a PDF',
  'crop-pdf': 'Crop PDF',
  'csv-to-pdf': 'CSV to PDF',
  'delete-pages': 'Delete pages',
  'deskew-pdf': 'Deskew PDF',
  'digital-sign-pdf': 'Use a certificate',
  'divide-pages': 'Divide pages',
  'duplex-collate': 'Duplex collate',
  'edit-attachments': 'Edit attachments',
  'edit-metadata': 'Edit metadata',
  'edit-pdf': 'Annotate & draw',
  'edit-pdf-text': 'Edit text & images',
  'email-to-pdf': 'Email to PDF',
  'epub-to-pdf': 'EPUB to PDF',
  'excel-to-pdf': 'Excel to PDF',
  'extract-attachments': 'Extract attachments',
  'extract-images': 'Extract images',
  'extract-pages': 'Extract pages',
  'extract-tables': 'Extract PDF tables',
  'fb2-to-pdf': 'FB2 to PDF',
  'fix-page-size': 'Fix page size',
  'flatten-pdf': 'Flatten PDF',
  'font-to-outline': 'Font to outline',
  'form-creator': 'Prepare a form',
  'form-filler': 'Fill a form',
  'header-footer': 'Header & footer',
  'heic-to-pdf': 'HEIC to PDF',
  'image-to-pdf': 'Images to PDF',
  'invert-colors': 'Invert colours',
  'jpg-to-pdf': 'JPG to PDF',
  'json-to-pdf': 'JSON to PDF',
  'linearize-pdf': 'Linearize PDF',
  'markdown-to-pdf': 'Markdown to PDF',
  'merge-pdf': 'Combine files',
  'mobi-to-pdf': 'MOBI to PDF',
  'n-up-pdf': 'N-up',
  'ocr-pdf': 'OCR PDF',
  'odg-to-pdf': 'ODG to PDF',
  'odp-to-pdf': 'ODP to PDF',
  'ods-to-pdf': 'ODS to PDF',
  'odt-to-pdf': 'ODT to PDF',
  'organize-pdf': 'Duplicate & organize',
  'overlay-pdf': 'PDF overlay',
  'page-dimensions': 'Page dimensions',
  'page-numbers': 'Page numbers',
  'pages-to-pdf': 'Pages to PDF',
  'pdf-booklet': 'PDF booklet',
  'pdf-layers': 'Layers',
  'pdf-to-bmp': 'PDF to BMP',
  'pdf-to-cbz': 'PDF to CBZ',
  'pdf-to-csv': 'PDF to CSV',
  'pdf-to-excel': 'PDF to Excel',
  'pdf-to-greyscale': 'PDF to greyscale',
  'pdf-to-jpg': 'PDF to JPG',
  'pdf-to-json': 'PDF to JSON',
  'pdf-to-markdown': 'PDF to Markdown',
  'pdf-to-pdfa': 'PDF to PDF/A',
  'pdf-to-png': 'PDF to PNG',
  'pdf-to-svg': 'PDF to SVG',
  'pdf-to-text': 'PDF to text',
  'pdf-to-tiff': 'PDF to TIFF',
  'pdf-to-webp': 'PDF to WebP',
  'pdf-to-word': 'PDF to Word',
  'pdf-to-zip': 'PDFs to ZIP',
  'pdf-workflow': 'Batch actions',
  'png-to-pdf': 'PNG to PDF',
  'posterize-pdf': 'Posterize PDF',
  'powerpoint-to-pdf': 'PowerPoint to PDF',
  'prepare-pdf-for-ai': 'Prepare PDF for AI',
  'protect-pdf': 'Protect PDF',
  'psd-to-pdf': 'PSD to PDF',
  'pub-to-pdf': 'PUB to PDF',
  'rasterize-pdf': 'Rasterize PDF',
  'remove-annotations': 'Remove annotations',
  'remove-blank-pages': 'Remove blank pages',
  'remove-metadata': 'Remove metadata',
  'remove-restrictions': 'Remove restrictions',
  'repair-pdf': 'Repair PDF',
  'reverse-pages': 'Reverse pages',
  'rotate-custom': 'Rotate by custom degrees',
  'rotate-pdf': 'Rotate PDF',
  'rtf-to-pdf': 'RTF to PDF',
  'sanitize-pdf': 'Sanitize PDF',
  'scanner-effect': 'Scanner effect',
  'sign-pdf': 'Fill & Sign',
  'split-pdf': 'Split PDF',
  'svg-to-pdf': 'SVG to PDF',
  'table-of-contents': 'Table of contents',
  'text-color': 'Change text colour',
  'tiff-to-pdf': 'TIFF to PDF',
  'timestamp-pdf': 'Add a timestamp',
  'txt-to-pdf': 'Text to PDF',
  'unlock-pdf': 'Unlock PDF',
  'validate-signature-pdf': 'Validate signatures',
  'view-metadata': 'View metadata',
  'vsd-to-pdf': 'VSD to PDF',
  'wasm-settings': 'Engine settings',
  'webp-to-pdf': 'WebP to PDF',
  'word-to-pdf': 'Word to PDF',
  'wpd-to-pdf': 'WPD to PDF',
  'wps-to-pdf': 'WPS to PDF',
  'xml-to-pdf': 'XML to PDF',
  'xps-to-pdf': 'XPS to PDF',
};

const byId = new Map<string, AppTool>();

export const groups: ToolGroup[] = categories
  .filter((c) => GROUPS[c.name])
  .map((c) => {
    const g = GROUPS[c.name];
    return {
      name: g.name,
      tools: c.tools.map((t) => {
        const id = slug(t.href);
        const tool: AppTool = byId.get(id) ?? {
          id,
          name: NAMES[id] ?? t.name,
          icon: t.icon.replace(/^ph-/, ''),
          color: g.color,
          desc: t.subtitle ?? '',
          href: t.href,
          full: FULL.has(id),
        };
        byId.set(id, tool);
        return tool;
      }),
    };
  });

// Batch actions (src/acro/batch/): BentoPDF's Workflow Builder made a
// native tool, guided actions as a list of steps; its page is
// the engine for the steps only a workflow node does
const workflowHref = categories
  .flatMap((c) => c.tools)
  .find((t) => slug(t.href) === 'pdf-workflow')?.href;
if (workflowHref) {
  const batch: AppTool = {
    id: 'pdf-workflow',
    name: 'Batch actions',
    icon: 'list-checks',
    color: C.organize,
    desc: 'Run saved steps (guided actions) on many files at once: compress, protect, number, convert and more.',
    href: workflowHref,
    full: true,
  };
  byId.set(batch.id, batch);
  groups.find((g) => g.name === 'Organize & manage')?.tools.push(batch);
}

const viewerTools: AppTool[] = [
  {
    id: 'comment',
    name: 'Add comments',
    icon: 'chat-centered-text',
    color: C.review,
    desc: 'Add sticky notes, highlights and drawings to the document.',
    action: 'comment',
  },
  {
    id: 'redact',
    name: 'Redact a PDF',
    icon: 'eraser',
    color: C.edit,
    desc: 'Permanently remove sensitive text and images.',
    action: 'redact',
  },
  // (tools/custom/measure.ts)
  {
    id: 'measure',
    name: 'Measure',
    icon: 'ruler',
    color: C.review,
    desc: "Measure distances, perimeters and areas at the drawing's scale, and export them to CSV.",
    action: 'measure',
  },
  // (tools/custom/request-signature.ts)
  {
    id: 'request-signature',
    name: 'Request signature',
    icon: 'paper-plane-tilt',
    color: C.sign,
    desc: 'Mark where someone signs and email them the PDF. They sign it in their browser.',
    action: 'request',
  },
];
viewerTools.forEach((t) => byId.set(t.id, t));

// In the desktop app, Use a certificate signs inside the document
// (src/acro/certs/), with the IDs installed on the computer;
// in a browser it stays BentoPDF's page (a certificate file)
const certificate = byId.get('digital-sign-pdf');
if (certificate && desktop?.certs) certificate.action = 'certificate';

export function getTool(id: string): AppTool | undefined {
  return byId.get(id);
}

/** Export a PDF's formats (every "Export PDF to" tool), by kind, named by
 *  what they make: the picker at the top of each export tool's panel */
export const EXPORT_FORMATS: {
  group: string;
  items: [id: string, label: string][];
}[] = [
  {
    group: 'Documents',
    items: [
      ['pdf-to-word', 'Word (.docx)'],
      ['pdf-to-excel', 'Excel (.xlsx)'],
      ['pdf-to-csv', 'CSV (tables)'],
      ['pdf-to-text', 'Text (.txt)'],
      ['pdf-to-markdown', 'Markdown (.md)'],
      ['pdf-to-json', 'JSON'],
    ],
  },
  {
    group: 'Images',
    items: [
      ['pdf-to-jpg', 'JPG'],
      ['pdf-to-png', 'PNG'],
      ['pdf-to-webp', 'WebP'],
      ['pdf-to-bmp', 'BMP'],
      ['pdf-to-tiff', 'TIFF'],
      ['pdf-to-svg', 'SVG'],
      ['extract-images', 'Images in the PDF (extract)'],
    ],
  },
  {
    group: 'Other',
    items: [
      ['pdf-to-cbz', 'Comic book (.cbz)'],
      ['pdf-to-greyscale', 'Greyscale PDF'],
      ['prepare-pdf-for-ai', 'For AI tools (LlamaIndex JSON)'],
    ],
  },
];

export const isExportTool = (id: string): boolean =>
  EXPORT_FORMATS.some((g) => g.items.some(([x]) => x === id));

const EXPORT_KEY = 'paperwing:export-format';

/** The export format used last (Word the first time) */
export function lastExportFormat(): string {
  try {
    const id = localStorage.getItem(EXPORT_KEY);
    if (id && isExportTool(id) && byId.has(id)) return id;
  } catch {
    /* storage unavailable */
  }
  return 'pdf-to-word';
}

export function noteExportFormat(id: string): void {
  if (!isExportTool(id)) return;
  try {
    localStorage.setItem(EXPORT_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

/** Scanning (desktop app): Paperwing's own tools, not BentoPDF's pages */
let scanning = false;

/** Adds the scanning tools: Create a PDF ▸ Scanner (so also Convert ▸
 *  Create PDF from), Scan & OCR's start page, Enhance scanned pages */
export function enableScanning(): void {
  if (scanning) return;
  scanning = true;
  const scanner: AppTool = {
    id: 'scanner',
    name: 'Scanner',
    icon: 'scan',
    color: C.create,
    desc: 'Scan paper documents into a PDF, with a flatbed or document feeder.',
    paperwing: 'scan',
  };
  const scanOcr: AppTool = {
    id: 'scan-ocr',
    name: 'Scan & OCR',
    icon: byId.get('ocr-pdf')?.icon ?? 'scan',
    color: byId.get('ocr-pdf')?.color ?? C.optimize,
    desc: 'Scan a document or select a file to recognize text, or enhance scanned pages.',
    paperwing: 'scan-ocr',
  };
  const enhance: AppTool = {
    id: 'enhance-scan',
    name: 'Enhance scanned pages',
    icon: 'magic-wand',
    color: C.optimize,
    desc: 'Straighten, clean up and sharpen pages that were scanned.',
    paperwing: 'enhance-scan',
  };
  for (const t of [scanner, scanOcr, enhance]) byId.set(t.id, t);
  groups.find((g) => g.name === 'Create a PDF')?.tools.unshift(scanner);
  groups.find((g) => g.name === 'Optimize & repair')?.tools.push(enhance);
}

/** All tools ▸ Scan & OCR: the start page with scanning, else OCR alone */
const scanAndOcr = (): AppTool =>
  scanning
    ? byId.get('scan-ocr')!
    : alias(
        'ocr-pdf',
        'Scan & OCR',
        'Make scanned documents searchable and editable.'
      );

/** Override a tool's name and description */
function alias(id: string, name: string, desc?: string): AppTool {
  const t = byId.get(id)!;
  return { ...t, name, desc: desc ?? t.desc };
}

/** "All tools" list in the left panel, in Paperwing's order */
export const quickTools = (): AppTool[] => [
  alias(
    'pdf-to-word',
    'Export a PDF',
    'Convert PDFs to Word, Excel, images and more.'
  ),
  alias(
    'edit-pdf-text',
    'Edit a PDF',
    'Edit text and images right in your PDF.'
  ),
  alias(
    'image-to-pdf',
    'Create a PDF',
    'Create PDFs from images, Office files and more.'
  ),
  alias(
    'merge-pdf',
    'Combine files',
    'Merge multiple files into a single PDF.'
  ),
  alias(
    'pdf-multi-tool',
    'Organize pages',
    'Reorder, rotate, insert and delete pages.'
  ),
  byId.get('comment')!,
  byId.get('measure')!,
  scanAndOcr(),
  alias('protect-pdf', 'Protect a PDF', 'Add a password to restrict access.'),
  byId.get('redact')!,
  alias(
    'compress-pdf',
    'Compress a PDF',
    'Reduce file size while keeping quality.'
  ),
  alias('form-creator', 'Prepare a form', 'Create fillable form fields.'),
  alias('sign-pdf', 'Fill & Sign', 'Fill in forms and add your signature.'),
  byId.get('request-signature')!,
  // (desktop app: signing with installed Digital IDs)
  ...(desktop?.certs
    ? [
        alias(
          'digital-sign-pdf',
          'Use a certificate',
          'Sign with a Digital ID from your computer, a smart card or a file.'
        ),
      ]
    : []),
  alias(
    'compare-pdfs',
    'Compare files',
    'See the differences between two PDFs.'
  ),
  // ("Use guided actions")
  ...(byId.has('pdf-workflow') ? [byId.get('pdf-workflow')!] : []),
];

/** Left panel lists for the Edit / Convert / E-Sign global tabs */
export const editTools = (): ToolGroup[] => [
  {
    name: 'Edit',
    tools: [
      alias('edit-pdf-text', 'Edit text & images'),
      byId.get('comment')!,
      byId.get('redact')!,
      alias('edit-pdf', 'Annotate & draw'),
      byId.get('measure')!,
      ...[
        'add-watermark',
        'header-footer',
        'page-numbers',
        'bates-numbering',
        'add-stamps',
        'crop-pdf',
        'bookmark',
        'table-of-contents',
        'background-color',
        'text-color',
        'remove-annotations',
        'edit-metadata',
      ].map((id) => byId.get(id)!),
    ],
  },
];

export const convertTools = (): ToolGroup[] => {
  const g = (name: string) => groups.find((x) => x.name === name)!;
  return [
    { name: 'Export PDF to', tools: g('Export a PDF').tools },
    { name: 'Create PDF from', tools: g('Create a PDF').tools },
  ];
};

export const signTools = (): ToolGroup[] => [
  {
    name: 'E-Sign',
    tools: [
      alias('sign-pdf', 'Fill & Sign'),
      byId.get('request-signature')!,
      alias('form-filler', 'Fill a form'),
      alias('digital-sign-pdf', 'Use a certificate'),
      alias('validate-signature-pdf', 'Validate signatures'),
      alias('timestamp-pdf', 'Add a timestamp'),
      alias('form-creator', 'Prepare a form'),
    ],
  },
];

/** Cards on the Home view */
export const recommendedTools = (): AppTool[] => [
  alias(
    'edit-pdf-text',
    'Edit a PDF',
    'Edit text and images in your document.'
  ),
  alias('merge-pdf', 'Combine files', 'Merge files into a single PDF.'),
  alias('compress-pdf', 'Compress a PDF', 'Make large PDFs smaller.'),
  alias('pdf-to-word', 'Export a PDF', 'Convert a PDF to Word.'),
];

/** Every tool, the All tools sections first: the order tool search ranks
 *  results in */
export const allToolGroups = (): ToolGroup[] => [
  {
    name: 'Edit',
    tools: [
      alias('edit-pdf-text', 'Edit a PDF'),
      alias('pdf-multi-tool', 'Organize pages'),
      byId.get('comment')!,
      byId.get('measure')!,
      alias('form-creator', 'Prepare a form'),
    ],
  },
  {
    name: 'Convert',
    tools: [
      alias('image-to-pdf', 'Create a PDF'),
      alias('pdf-to-word', 'Export a PDF'),
      alias('merge-pdf', 'Combine files'),
      scanAndOcr(),
      alias('compress-pdf', 'Compress a PDF'),
    ],
  },
  {
    name: 'E-Sign',
    tools: [
      alias('sign-pdf', 'Fill & Sign'),
      byId.get('request-signature')!,
      alias('digital-sign-pdf', 'Use a certificate'),
    ],
  },
  {
    name: 'Protect',
    tools: [
      alias('protect-pdf', 'Protect a PDF'),
      byId.get('redact')!,
      alias('compare-pdfs', 'Compare files'),
    ],
  },
  ...groups,
];

/** Pick a "create PDF" tool for a dropped non-PDF file */
export function toolForFile(file: File): AppTool | undefined {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    jpg: 'jpg-to-pdf',
    jpeg: 'jpg-to-pdf',
    png: 'png-to-pdf',
    webp: 'webp-to-pdf',
    svg: 'svg-to-pdf',
    bmp: 'bmp-to-pdf',
    heic: 'heic-to-pdf',
    heif: 'heic-to-pdf',
    tif: 'tiff-to-pdf',
    tiff: 'tiff-to-pdf',
    txt: 'txt-to-pdf',
    md: 'markdown-to-pdf',
    json: 'json-to-pdf',
    csv: 'csv-to-pdf',
    rtf: 'rtf-to-pdf',
    odt: 'odt-to-pdf',
    doc: 'word-to-pdf',
    docx: 'word-to-pdf',
    xls: 'excel-to-pdf',
    xlsx: 'excel-to-pdf',
    ppt: 'powerpoint-to-pdf',
    pptx: 'powerpoint-to-pdf',
    epub: 'epub-to-pdf',
    xps: 'xps-to-pdf',
    eml: 'email-to-pdf',
    msg: 'email-to-pdf',
    xml: 'xml-to-pdf',
  };
  return map[ext] ? byId.get(map[ext]) : undefined;
}
