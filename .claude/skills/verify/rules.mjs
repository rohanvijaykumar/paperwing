/**
 * Which app checks (desktop/bench/check-*.mjs) go with which part of the
 * code. `node .claude/skills/verify/run.mjs --self-check` fails when a bench
 * is in none of these lists, so a new bench gets its place here.
 */

/** Always run when the app itself changed: opening, saving, the viewer */
export const SMOKE = ['save-bytes', 'open-running', 'viewer', 'shell'];

const VIEWER = [
  'viewer',
  'view',
  'engine',
  'everyday',
  'zoom',
  'page-display',
  'drag-select',
  'copy-text',
  'copy-comments',
  'comments',
  'note-picture',
  'foreign-markups',
  'viewer-popups',
  'forms',
  'links',
  'measure',
];
const SAVING = [
  'save-bytes',
  'save-locked',
  'large-save',
  'large-files',
  'recovery',
  'everyday',
];
const SCAN = ['scan', 'scan-more', 'scan-output', 'scan-network', 'scan-real'];
const CERTS = [
  'cert-sign',
  'cert-placement',
  'cert-results',
  'rc-interactions',
  'custom-tsa',
  'save-bytes',
];
const LOOK = [
  'controls',
  'ui-sweep',
  'ui12',
  'small-window',
  'scrollbars',
  'viewer-popups',
];
const REPORT = ['report', 'report-replies'];
const TOOLS = ['tools', 'tools-panel', 'parity', 'results', 'stuck-run'];
const OCR = ['ocr', 'ocr-stamps', 'background-work', 'read-aloud'];
const FORMS = ['form-authoring', 'form-prepare', 'form-actions', 'forms'];
const REQUEST = [
  'request-signature',
  'request-email',
  'request-return',
  'request-signers',
];
const EDIT = [
  'edit-arrange',
  'edit-zoom',
  'copy-objects',
  'everyday',
  'crop-undo',
];
const ORGANIZE = [
  'organize-zoom',
  'organize-duplicate',
  'page-ops',
  'page-drag',
  'page-drag-mix',
  'page-labels',
];

/** A changed file → the checks of what it does */
export const FILES = [
  [/^src\/acro\/(viewer|pages|page-(store|structure))/, VIEWER],
  [/^src\/reskin\/(engine|frames|edit-text-bridge|fast-blobs)/, TOOLS],
  [/^reskin\/viewer-patches/, VIEWER],
  [/^vendor\//, [...VIEWER, ...EDIT]],
  [/^src\/acro\/(wheel-zoom|zoom-reserve)/, ['zoom', 'edit-zoom', 'view']],
  [/^src\/acro\/page-display/, ['page-display', 'view']],
  [/^src\/acro\/drag-scroll/, ['drag-select', 'copy-text']],
  [/^src\/acro\/comment-/, ['comments', 'note-picture', 'print-comments']],
  [/^src\/acro\/links/, ['links']],
  [/^src\/acro\/measure\//, ['measure', 'measure-use', 'viewer-popups']],
  [/^src\/acro\/form|^src\/acro\/scripts/, FORMS],
  [/^src\/acro\/tools\/custom\/form-/, FORMS],
  [/^src\/acro\/(page-labels|page-structure|pages)/, ORGANIZE],
  [/^src\/acro\/tools\/custom\/organize-/, ORGANIZE],
  [
    /^src\/acro\/tools\/custom\/(edit-|stamps|add-stamps)|^src\/js\/editcore/,
    EDIT,
  ],
  [/^src\/acro\/tools\/custom\/crop/, ['crop-undo', 'page-ops']],
  [
    /^src\/acro\/tools\/custom\/sign-pdf/,
    ['sign-image', 'signatures', 'sign-page'],
  ],
  [
    /^(src\/)?sign\/|sign-request|^src\/acro\/form-layer/,
    ['sign-page', 'sign-attack', 'request-return', 'request-signers'],
  ],
  [
    /sign-request|custom\/(request-|field-editor|form-)|^desktop\/(requests|share)/,
    REQUEST,
  ],
  [/custom\/field-editor/, FORMS],
  [/^src\/acro\/(tools\/)?(custom\/)?redact|redactions/, ['redact-find']],
  [/bates/, ['bates-files']],
  [/ocr|tesseract/i, OCR],
  [/^src\/acro\/(read-aloud)|reading-order/, ['read-aloud', 'drag-select']],
  [/^src\/acro\/tools\/(?!specs|batch|custom)/, [...TOOLS, 'ui-sweep']],
  [/^src\/acro\/tools\/(specs|custom)\//, ['tools', 'parity', 'ui-sweep']],
  [
    /^src\/acro\/(tools\/)?batch|^desktop\/batch|batch-actions/,
    ['batch', 'batch-actions'],
  ],
  [/^src\/acro\/(scan|unread-scans)/, SCAN],
  [/^desktop\/(scan|escl|sane|jpeg|mdns|native\/.*(scan|twain))/, SCAN],
  [/^src\/acro\/print|^desktop\/print/, ['print', 'print-comments']],
  [
    /^src\/acro\/certs|^desktop\/(certs|tsa|native\/.*certs)|signer-patches/,
    CERTS,
  ],
  [/^src\/reskin\/system-trust|timestamp/, ['custom-tsa', 'cert-results']],
  [/^src\/acro\/report\/|^desktop\/report|^relay\//, REPORT],
  [/^desktop\/share|native\/win-share/, ['share']],
  [/default-app/, ['default-app']],
  [/policy/, ['policy']],
  [/^src\/acro\/(updates|whats-new)/, ['update', 'shell', 'edition']],
  [/^src\/acro\/edition\//, ['edition', 'ui12', 'small-window']],
  [/pieces|save-file|keep-storage/, SAVING],
  [/^src\/acro\/(keymap|present)/, ['shell', 'quit', 'qol']],
  [/^src\/acro\/(recent|prefs|split-view|tab)/, ['qol', 'shell', 'view']],
  [/^src\/acro\/(help|tour)|^manual\//, ['manual']],
  [
    /^src\/(acro|reskin)\/.*\.css$|dropdowns|tooltip|scrollbars|modal|skin/,
    LOOK,
  ],
  [/^app\.html$/, [...LOOK, 'qol']],
  [
    /^reskin\/(brand|desktop-words|vite-plugin)|^public\/locales/,
    ['branding', 'wording'],
  ],
  [/^src\/(js|pages|partials)\/|^public\//, ['tools', 'branding', 'wording']],
];

/** app.ts, main.cjs and preload.cjs do a bit of everything: what the changed
 *  lines (and the function names around them) say picks the checks */
export const BIG =
  /^(src\/acro\/(app|desktop|viewer)\.ts|desktop\/(main|preload)\.cjs)$/;
export const WORDS = [
  [/quit|before-?close|requestClose|askingToClose/i, ['quit', 'recovery']],
  [/save|dirty|unsaved/i, SAVING],
  [/recover|crash/i, ['recovery', 'report']],
  [/open-?file|second-instance|openPath/i, ['open-running', 'qol']],
  [/\btabs?\b|recent|session/i, ['qol', 'view']],
  [/zoom/i, ['zoom', 'edit-zoom', 'organize-zoom']],
  [/print/i, ['print', 'print-comments']],
  [/scan/i, SCAN],
  [/cert|signature/i, CERTS],
  [/share/i, ['share']],
  [/default-?app/i, ['default-app']],
  [/policy|managed/i, ['policy']],
  [/update/i, ['update']],
  [/report|repl(y|ies)/i, REPORT],
  [/minimi[sz]e|background|throttl/i, ['background-work']],
  [/full-?screen|read-?mode|presenting/i, ['shell']],
  [/annotation|markup|comment/i, ['comments', 'foreign-markups', 'everyday']],
  [/tools-panel|toolsPanel/i, ['tools-panel']],
  [/undo|redo|timeline/i, ['crop-undo', 'page-ops', 'everyday']],
  [/link/i, ['links']],
  [/menu|dialog|toast|tooltip/i, ['controls', 'small-window']],
  [/clipboard|copy|paste/i, ['copy-text', 'copy-comments', 'copy-objects']],
];

/** Timed, or needing the whole computer: run by themselves, after the rest */
export const ALONE = new Set([
  'viewer',
  'zoom',
  'edit-zoom',
  'large-files',
  'print',
  'small-window',
  'background-work',
  'drag-select',
  'scan-more',
  'stuck-run',
]);

/** Many minutes each: started first */
export const LONG = [
  'tools',
  'ui-sweep',
  'batch-actions',
  'scan-output',
  'measure',
];

/** Unit tests that fail on this system whatever the change, and why */
export const SKIPPED_TESTS =
  process.platform === 'win32'
    ? {
        'src/tests/ui-text-i18n.test.ts':
          'compares paths written with /, so it fails on Windows (CI runs it)',
      }
    : {};

/** Checks that can't run everywhere, and why */
export const NEEDS = {
  'cert-sign': 'PW_TEST_CERTS',
  'cert-placement': 'PW_TEST_CERTS',
  'cert-results': 'PW_TEST_CERTS',
  'rc-interactions': 'PW_TEST_CERTS',
  'scan-real': 'a scanner attached to this computer (run it by hand)',
  'linux-app': 'an installed Linux package (CI runs it)',
  'page-drag-real':
    "the computer's own mouse, which it takes over (CI runs it)",
};
