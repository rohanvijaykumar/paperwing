/**
 * The viewer's own side panels (Comments, Find text) live in its shadow
 * tree, drawn in its own look: big rounded cards, a large input with a
 * square send button, small square checkboxes. This paints them as
 * Paperwing's side panels (app.css's #side-panel, tools/redactions-panel):
 * a 44px head with the panel's name, Paperwing's fields, checkboxes on the
 * right of their labels, flat rows that light up on hover. Tokens only.
 */

/** A panel: beside the pages, or, with the viewer under 768px wide (a
 *  small window, or the tools panel open in one under ~1100 wide), a sheet
 *  from the bottom with the same panel in it. The sheet was left in the
 *  viewer's own look: its font, its tabs, checkboxes on the left */
const P = `:is(.border-l.flex.flex-col, [data-sidebar-id])`;
/** The Comments panel (it alone asks who's commenting) */
const C = `${P}:has(input[aria-label='Commenting as'])`;
/** Page thumbnails and Bookmarks: one panel with a tab for each */
const B = `${P}:has(> .min-h-0 > .flex.h-full > [role='tablist'])`;
/** Annotation style: its own title on top, or, with nothing selected, a
 *  note alone */
const A = `${P}:has(> .min-h-0 > .h-full.overflow-y-auto.p-4 > h2)`;
const A0 = `${P}:has(> .min-h-0 > .text-fg-muted.items-center)`;
/** The Find text panel (a search field over results) */
const S = `${P}:has(> .min-h-0 > .flex.h-full.flex-col > .p-4 > .relative > input)`;

const FIELD = `
  height: 32px !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
  border: 1px solid var(--border-strong) !important;
  border-radius: 4px !important;
  background: var(--surface) !important;
  color: var(--text) !important;
  font: inherit !important;
  font-size: 14px !important;
  box-shadow: none !important;`;
const FOCUS = `
  border-color: var(--accent) !important;
  outline: none !important;
  box-shadow: 0 0 0 1px var(--accent) !important;`;

export const VIEWER_PANELS_SKIN = `
  :is(${C}, ${S}, ${B}, ${A}, ${A0}) {
    border-left: 1px solid var(--border) !important;
    background: var(--surface) !important;
    box-shadow: none !important;
    color: var(--text);
    font-family: var(--font, 'Source Sans 3', 'Segoe UI', system-ui, sans-serif);
    font-size: 13px;
  }
  /* The sheet: Paperwing's floating surface, its grip as the panel's
     grips, the panel's name under it */
  /* (as specific as the panels' rule above, and then some: it wins) */
  :is(${C}, ${S}, ${B}, ${A}, ${A0})[data-sidebar-id] {
    border-left: 0 !important;
    border-top: 1px solid var(--border) !important;
    border-radius: 12px 12px 0 0 !important;
    background: var(--surface) !important;
    box-shadow: var(--float-shadow) !important;
  }
  [data-sidebar-id] > .cursor-grab {
    order: 0;
    padding: 6px 0 !important;
  }
  [data-sidebar-id] > .cursor-grab > div {
    width: 36px !important;
    height: 4px !important;
    background: var(--grip) !important;
  }
  [data-sidebar-id]::before {
    order: 1;
  }
  [data-sidebar-id] > .min-h-0 {
    order: 2;
  }
  /* The head: the panel's name, as Paperwing's side panels have it */
  :is(${C}, ${S}, ${B}, ${A0})::before {
    flex: none;
    display: flex;
    align-items: center;
    height: 44px;
    padding: 0 14px;
    border-bottom: 1px solid var(--border);
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
  }
  ${C}::before {
    content: 'Comments';
  }
  ${S}::before {
    content: 'Find text';
  }
  ${B}::before {
    content: 'Page thumbnails';
  }
  ${B}:has([role='tablist'] > [role='tab']:nth-child(2).bg-accent)::before {
    content: 'Bookmarks';
  }
  ${A0}::before {
    content: 'Annotation style';
  }
  /* Annotation style's own title ("Rectangle style") as the head */
  ${A} > .min-h-0 > .p-4 {
    padding: 0 16px 16px !important;
  }
  ${A} > .min-h-0 > .p-4 > h2 {
    display: flex;
    align-items: center;
    height: 44px;
    margin: 0 -16px 12px !important;
    padding: 0 14px;
    border-bottom: 1px solid var(--border);
    font-size: 15px !important;
    font-weight: 700 !important;
    color: var(--text);
  }
  ${A} section {
    margin-bottom: 18px !important;
  }
  ${A} section > label {
    margin-bottom: 8px !important;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  ${A} section .text-fg-muted.text-xs {
    color: var(--text-3) !important;
    font-size: 12px !important;
  }
  /* A panel with nothing to show yet: a soft icon and a short note, as
     Paperwing's empty panels (Redactions' "No marks yet") */
  .flex.flex-col.items-center.gap-2.p-4.text-fg-muted {
    padding: 28px 16px 12px !important;
    color: var(--text-3) !important;
  }
  .flex.flex-col.items-center.gap-2.p-4.text-fg-muted > svg {
    width: 48px !important;
    height: 48px !important;
    opacity: 0.8;
  }
  .flex.flex-col.items-center.gap-2.p-4.text-fg-muted > div {
    max-width: 200px !important;
    color: var(--text-3) !important;
    font-size: 14px !important;
    line-height: 1.4;
  }
  /* (the rail has a button for each tab: viewer.ts picks the tab) */
  ${B} [role='tablist'] {
    display: none !important;
  }
  ${B} > .min-h-0 > .flex.h-full > .min-h-0 {
    padding-top: 8px;
  }
  /* Bookmarks: rows as Paperwing's lists */
  ${B} .outline-tree {
    padding: 0 8px 12px;
  }
  ${B} .outline-tree .cursor-pointer {
    min-height: 30px;
    padding: 4px 8px !important;
    border-radius: 4px;
  }
  ${B} .outline-tree .cursor-pointer:hover {
    background: var(--hover-soft) !important;
  }
  ${B} .outline-tree .text-sm {
    color: var(--text) !important;
    font-size: 13px !important;
  }
  :is(${C}, ${S}) input::placeholder {
    color: var(--text-3) !important;
    opacity: 1;
  }

  /* Comments ---------------------------------------------------------- */

  /* "Commenting as": a field with its label above, as in the tool panels */
  ${C} .border-b.px-3.py-2:has(input[aria-label='Commenting as']) {
    padding: 12px 16px !important;
    border-bottom: 1px solid var(--border) !important;
    background: var(--surface) !important;
  }
  ${C} label:has(+ input[aria-label='Commenting as']) {
    margin-bottom: 6px !important;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  ${C} input[aria-label='Commenting as'] {
    ${FIELD}
    padding: 0 10px !important;
  }
  ${C} input[aria-label='Commenting as']:focus {
    ${FOCUS}
  }
  ${C} .space-y-6.p-3 {
    padding: 4px 16px 16px !important;
  }
  ${C} .space-y-6.p-3 > * + * {
    margin-top: 12px !important;
  }
  ${C} .space-y-3 > * + * {
    margin-top: 8px !important;
  }
  /* A page's heading: "Page 1", then how many comments, small */
  ${C} .sticky.top-0 {
    padding: 0 !important;
    background: var(--surface) !important;
  }
  ${C} .sticky.top-0 > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 0 6px !important;
    border-bottom: 0 !important;
  }
  ${C} .sticky.top-0 h3 {
    margin: 0;
    font-size: 13px !important;
    font-weight: 700 !important;
    color: var(--text) !important;
  }
  ${C} .sticky.top-0 p {
    margin: 0;
    font-size: 12px !important;
    color: var(--text-3) !important;
  }
  ${C} .space-y-3.px-1 {
    padding: 0 !important;
  }
  /* A comment: a flat card, lit on hover, the accent's tint when it's the
     one selected on the page */
  ${C} .rounded-lg.border.cursor-pointer {
    border: 1px solid var(--border) !important;
    border-radius: 6px !important;
    background: var(--surface) !important;
    box-shadow: none !important;
    transition: background-color 0.12s, border-color 0.12s !important;
  }
  ${C} .rounded-lg.border.cursor-pointer:hover {
    background: var(--hover-soft) !important;
    box-shadow: none !important;
  }
  ${C} .rounded-lg.border.cursor-pointer.border-accent {
    border-color: var(--accent) !important;
    background: var(--accent-tint) !important;
    --tw-ring-shadow: 0 0 #0000 !important;
    box-shadow: none !important;
  }
  ${C} .rounded-lg.border.cursor-pointer > .p-4 {
    padding: 10px 10px 10px 12px !important;
  }
  ${C} .rounded-lg.border.cursor-pointer .space-x-3 > * + * {
    margin-left: 10px !important;
  }
  /* (the markup's icon: smaller, in a soft round) */
  ${C} .rounded-full.h-8.w-8 {
    width: 28px !important;
    height: 28px !important;
    background: var(--hover) !important;
  }
  ${C} .rounded-full.h-8.w-8 svg {
    width: 16px !important;
    height: 16px !important;
  }
  ${C} :is(h4, h5) {
    font-size: 13px !important;
    font-weight: 700 !important;
    color: var(--text) !important;
  }
  ${C} :is(h4, h5) + span,
  ${C} .text-fg-disabled.text-xs {
    font-size: 12px !important;
    color: var(--text-3) !important;
  }
  /* Replies: under a line, each with its writer's initial */
  ${C} .border-t.space-y-4 {
    margin-top: 10px !important;
    padding-top: 10px !important;
    border-top: 1px solid var(--border) !important;
  }
  ${C} .border-t.space-y-4 > * + * {
    margin-top: 10px !important;
  }
  ${C} .rounded-full.text-white.h-8.w-8 {
    width: 28px !important;
    height: 28px !important;
    background: var(--accent) !important;
    color: var(--on-accent, #fff) !important;
    font-size: 12px !important;
    font-weight: 700 !important;
  }
  ${C} p.mt-2 {
    margin-top: 4px !important;
  }
  /* The text a markup marks isn't repeated on its card or its replies'
     (as in Acrobat: it crowded the comment itself) */
  ${C} .rounded-lg.border.cursor-pointer div.text-fg-muted.text-sm.mt-2,
  ${C} .rounded-lg.border.cursor-pointer div.text-fg-muted.text-sm.mt-1 {
    display: none !important;
  }
  /* The comment's own text, and its replies */
  ${C} .rounded-lg.border.cursor-pointer p,
  ${C} .rounded-lg.border.cursor-pointer .text-sm:not(h4):not(button) {
    font-size: 13px !important;
    line-height: 1.45 !important;
    color: var(--text) !important;
  }
  /* (the ⋯ menu button: Paperwing's small icon button) */
  ${C} .relative > button.rounded-md.p-1 {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0 !important;
    border-radius: 4px !important;
    color: var(--text-2) !important;
  }
  ${C} .relative > button.rounded-md.p-1:hover {
    background: var(--hover) !important;
    color: var(--text) !important;
  }
  /* Reply: a field and Paperwing's round accent send button */
  ${C} form.border-t {
    align-items: center !important;
    gap: 6px;
    margin-top: 10px !important;
    padding-top: 10px !important;
    border-top: 1px solid var(--border) !important;
  }
  ${C} form.border-t > * + * {
    margin-left: 0 !important;
  }
  ${C} form input[type='text'],
  ${C} form textarea {
    ${FIELD}
    padding: 0 10px !important;
  }
  ${C} form textarea {
    height: auto !important;
    min-height: 32px;
    padding: 6px 10px !important;
  }
  ${C} form :is(input, textarea):focus {
    ${FOCUS}
  }
  ${C} form button[type='submit'] {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0 !important;
    border-radius: 50% !important;
    background: var(--accent) !important;
    color: var(--on-accent, #fff) !important;
  }
  ${C} form button[type='submit']:hover:not(:disabled) {
    background: var(--accent-hover) !important;
  }
  ${C} form button[type='submit']:disabled {
    background: var(--active) !important;
    color: var(--text-3) !important;
  }
  ${C} form button[type='submit'] svg {
    width: 16px !important;
    height: 16px !important;
  }
  /* Editing a comment: Paperwing's fields, then its pills */
  ${C} .rounded-lg.border.cursor-pointer :is(input[type='text'], textarea):not(form *) {
    ${FIELD}
    padding: 0 10px !important;
  }
  ${C} .rounded-lg.border.cursor-pointer textarea:not(form *) {
    height: auto !important;
    min-height: 64px;
    padding: 6px 10px !important;
    line-height: 1.4 !important;
  }
  ${C} .rounded-lg.border.cursor-pointer :is(input, textarea):not(form *):focus {
    ${FOCUS}
  }
  /* Editing a comment: its buttons as Paperwing's pills */
  ${C} .rounded-lg.border.cursor-pointer button:not([type='submit']):not(.p-1):is(.bg-accent, [class*='border']) {
    height: 28px;
    padding: 0 14px !important;
    border-radius: 14px !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  ${C} .rounded-lg.border.cursor-pointer button.bg-accent:not([type='submit']) {
    border: 0 !important;
    background: var(--accent) !important;
    color: var(--on-accent, #fff) !important;
  }
  ${C} .rounded-lg.border.cursor-pointer button[class*='border']:not(.bg-accent):not([type='submit']):not(.p-1) {
    border: 2px solid var(--text-2) !important;
    background: var(--surface) !important;
    color: var(--text) !important;
  }

  /* Find text -------------------------------------------------------- */

  ${S} > .min-h-0 > .flex.h-full.flex-col > .p-4 {
    padding: 12px 16px 0 !important;
  }
  /* The field: Paperwing's search box (app.css's .lp-search) */
  ${S} .p-4 > .relative > input {
    ${FIELD}
    padding: 0 30px 0 32px !important;
  }
  ${S} .p-4 > .relative > input:focus {
    ${FOCUS}
  }
  ${S} .p-4 > .relative > .absolute.left-0 {
    padding-left: 10px !important;
  }
  ${S} .p-4 > .relative svg {
    color: var(--text-3) !important;
  }
  ${S} .p-4 > .relative > .absolute.right-0 {
    padding-right: 8px !important;
  }
  /* Case sensitive, Whole word: the label left, the box right, as in the
     tool panels */
  ${S} .mt-3.flex.flex-col {
    gap: 4px !important;
    margin-top: 10px !important;
  }
  ${S} .mt-3 > label {
    position: relative;
    display: flex !important;
    flex-direction: row-reverse;
    justify-content: space-between;
    min-height: 30px;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  ${S} .mt-3 > label > input[type='checkbox'] {
    width: 18px !important;
    height: 18px !important;
    border: 1.5px solid var(--text-3) !important;
    border-radius: 3px !important;
    background: var(--surface) !important;
  }
  ${S} .mt-3 > label > input[type='checkbox']:checked {
    border-color: var(--accent) !important;
    background: var(--accent) !important;
  }
  ${S} .mt-3 > label > input[type='checkbox']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  ${S} .mt-3 > label > svg {
    top: 50%;
    right: 2px;
    margin-top: -7px;
    transform: none !important;
    --tw-translate-x: 0 !important;
    --tw-translate-y: 0 !important;
    color: var(--on-accent, #fff) !important;
  }
  ${S} hr {
    margin: 10px 0 4px !important;
    border-color: var(--border) !important;
  }
  /* "3 results found", then previous / next as Paperwing's icon buttons */
  ${S} .text-fg-muted.text-xs {
    color: var(--text-3) !important;
    font-size: 13px !important;
  }
  ${S} .h-\\[32px\\] button {
    width: 32px !important;
    height: 32px !important;
    border-radius: 4px !important;
    color: var(--text-2) !important;
  }
  ${S} .h-\\[32px\\] button:hover {
    background: var(--hover) !important;
    color: var(--text) !important;
  }
  /* Results, under their pages: flat rows, as the Redactions list */
  ${S} .overflow-y-auto.px-4 {
    gap: 0 !important;
    padding: 0 16px 16px !important;
  }
  ${S} .overflow-y-auto.px-4 > div {
    margin-top: 6px !important;
  }
  ${S} .overflow-y-auto.px-4 .backdrop-blur {
    padding: 8px 0 4px !important;
    background: var(--surface) !important;
    backdrop-filter: none !important;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  ${S} .overflow-y-auto.px-4 .flex.flex-col.gap-2 {
    gap: 2px !important;
  }
  ${S} .overflow-y-auto.px-4 button {
    padding: 6px 8px !important;
    border: 0 !important;
    border-radius: 4px !important;
    background: transparent !important;
    color: var(--text-2) !important;
    font-size: 13px !important;
    line-height: 1.45 !important;
  }
  ${S} .overflow-y-auto.px-4 button:hover {
    background: var(--hover-soft) !important;
    color: var(--text) !important;
  }
  ${S} .overflow-y-auto.px-4 button.border-accent {
    background: var(--accent-tint) !important;
    color: var(--text) !important;
  }
  ${S} .overflow-y-auto.px-4 button .text-accent {
    color: var(--accent) !important;
    font-weight: 700 !important;
  }

  /* Dialogs ---------------------------------------------------------- */

  /* Tabs drawn as underlined words (Insert link's URL / Page):
     Paperwing's segmented control (tools/panel.css's .tp-seg) */
  .flex.border-b:has(> button.border-b-2) {
    display: flex;
    padding: 0 !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 8px;
    overflow: hidden;
  }
  .flex.border-b > button.border-b-2 {
    flex: 1;
    min-height: 30px;
    height: auto !important;
    padding: 4px 6px !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    color: var(--text-2) !important;
    font-size: 13px !important;
    font-weight: 600 !important;
    box-shadow: none !important;
  }
  .flex.border-b > button.border-b-2 + button.border-b-2 {
    border-left: 1px solid var(--border-strong) !important;
  }
  .flex.border-b > button.border-b-2:hover {
    background: var(--hover-soft) !important;
  }
  .flex.border-b > button.border-b-2.border-b-accent {
    background: var(--accent) !important;
    color: var(--on-accent, #fff) !important;
  }
  .flex.border-b > button.border-b-2:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  /* (a field's grey well: just the field, as in Paperwing's dialogs) */
  .fixed.inset-0.z-50 form .bg-bg-muted.rounded-lg {
    background: transparent !important;
  }
  .fixed.inset-0.z-50 form.space-y-6 > * + * {
    margin-top: 16px !important;
  }
  .fixed.inset-0.z-50 form label.mb-2 {
    margin-bottom: 6px !important;
    color: var(--text) !important;
    font-size: 13px !important;
    font-weight: 700 !important;
  }
  .fixed.inset-0.z-50 form :is(input[type='url'], input[type='text'], input[type='number'], input:not([type])) {
    ${FIELD}
    padding: 0 10px !important;
  }
  .fixed.inset-0.z-50 form :is(input[type='url'], input[type='text'], input[type='number'], input:not([type])):focus {
    ${FOCUS}
  }
  /* What a field still needs (viewer.ts shows it instead of the system's
     bubble) */
  .pw-invalid {
    margin: 6px 0 0;
    color: var(--brand);
    font-size: 13px;
  }
  .fixed.inset-0.z-50 form :is(input, textarea)[aria-invalid='true'] {
    border-color: var(--brand) !important;
  }
`;
