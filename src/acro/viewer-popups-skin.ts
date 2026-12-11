/**
 * The viewer's own pop-ups that come up partway through a task, in its
 * shadow tree, painted as Paperwing's (desktop/bench/check-viewer-popups.mjs
 * checks them in both themes, in a normal and the smallest window):
 *  - Calibrate's box (its words and the pw-cal classes come from the patch
 *    "calibrate in Paperwing words", reskin/viewer-patches-measure.ts): a
 *    popover with a title, a muted line, a field and the dialog pills
 *  - the line Calibrate draws on the page: Paperwing's accent, dashed, with
 *    a halo, so it stands apart from measurements (solid, red by default)
 *    even drawn over one
 *  - number fields everywhere in the viewer: no spinner arrows, as
 *    Paperwing's own number fields (text fields) have none
 *  - the hint shown when a box is to be dragged (a scale area, a zoom
 *    box): Paperwing's toast, not a black bubble
 * Tokens only (app.css), so both themes follow.
 */

/** Calibrate's box */
const CAL = `[data-floating][aria-label='Calibrate']`;

export const VIEWER_POPUPS_SKIN = `
  /* Number fields: no spinner arrows */
  input[type='number'] {
    appearance: textfield;
  }
  input[type='number']::-webkit-inner-spin-button,
  input[type='number']::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }

  /* The viewer's other popovers (the menu over a picked markup…), already
     Paperwing's in viewer.ts: its font and text colour too */
  .bg-bg-elevated.shadow-lg {
    color: var(--text);
    font-family: var(--font, 'Source Sans 3', 'Segoe UI', system-ui, sans-serif);
  }

  /* Calibrate: Paperwing's popover, kept on the window */
  ${CAL} {
    max-width: calc(100vw - 16px);
    border: 0 !important;
    border-radius: 8px !important;
    background: var(--surface) !important;
    color: var(--text) !important;
    box-shadow: var(--shadow-pop) !important;
    font-family: var(--font, 'Source Sans 3', 'Segoe UI', system-ui, sans-serif);
    user-select: none;
  }
  ${CAL} > div {
    padding: 0 !important;
  }
  ${CAL} .pw-cal-pop {
    box-sizing: border-box;
    width: max-content;
    max-width: 100%;
    padding: 10px 8px 10px 14px;
    color: var(--text) !important;
    font-size: 14px;
  }
  ${CAL} .pw-cal-pop:has(.pw-cal) {
    width: 280px;
    padding: 12px 14px 14px;
  }
  ${CAL} .pw-cal-head {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  ${CAL} .pw-cal-title {
    font-size: 14px;
    font-weight: 700;
  }
  ${CAL} .pw-cal-line {
    color: var(--text-3);
    font-size: 13px;
  }
  ${CAL} .pw-cal {
    gap: 12px;
  }
  ${CAL} .pw-cal-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  ${CAL} .pw-cal-label {
    font-size: 13px;
    font-weight: 600;
  }
  ${CAL} .pw-cal-inputs {
    gap: 6px !important;
  }
  ${CAL} .pw-cal-inputs input {
    flex: 1 1 auto;
    min-width: 0;
    width: auto !important;
  }
  ${CAL} .pw-cal-inputs > :last-child {
    flex: none;
    width: 84px;
  }
  ${CAL} :is(input, select) {
    box-sizing: border-box;
    height: 32px !important;
    border: 1px solid var(--border-strong) !important;
    border-radius: 4px !important;
    background: var(--surface) !important;
    color: var(--text) !important;
    font: inherit !important;
    font-size: 14px !important;
    box-shadow: none !important;
  }
  ${CAL} input {
    padding: 0 10px !important;
  }
  ${CAL} :is(input, select):focus {
    outline: 2px solid var(--accent) !important;
    outline-offset: -1px;
  }
  /* (as the dialogs' pills, app.css's .accent-btn and .pill-btn) */
  ${CAL} button.bg-accent {
    height: 32px !important;
    min-width: 0 !important;
    padding: 0 18px !important;
    border: 0 !important;
    border-radius: 17px !important;
    background: var(--accent) !important;
    color: var(--on-accent, #fff) !important;
    font-size: 14px !important;
    font-weight: 700 !important;
  }
  ${CAL} button.bg-accent:not(:disabled):hover {
    background: var(--accent-hover) !important;
  }
  ${CAL} button.border-border-default {
    height: 32px !important;
    min-width: 0 !important;
    padding: 0 16px !important;
    border: 2px solid var(--text-2) !important;
    border-radius: 16px !important;
    background: var(--surface) !important;
    color: var(--text) !important;
    font-size: 14px !important;
    font-weight: 700 !important;
  }
  ${CAL} button.border-border-default:hover {
    border-color: var(--text) !important;
    background: var(--hover-soft) !important;
  }
  /* (its ×, while the ends are clicked: a round icon button) */
  ${CAL} button[aria-label='Cancel calibration'] {
    width: 28px !important;
    height: 28px !important;
    border-radius: 50% !important;
    color: var(--text-2) !important;
  }
  ${CAL} button[aria-label='Cancel calibration']:hover {
    background: var(--hover-soft) !important;
    color: var(--text) !important;
  }
  ${CAL} button:focus-visible {
    outline: 2px solid var(--accent) !important;
    outline-offset: 2px;
  }
  ${CAL} [role='alert'] {
    color: var(--text) !important;
    font-size: 13px !important;
  }

  /* The line Calibrate draws: the accent, dashed, with a halo */
  svg.pw-calibration-line {
    filter: drop-shadow(0 0 1px rgb(255 255 255 / 0.95))
      drop-shadow(0 0 1px rgb(255 255 255 / 0.95));
  }
  svg.pw-calibration-line :is(line, path) {
    stroke: var(--accent) !important;
    stroke-width: 2px !important;
  }
  svg.pw-calibration-line line {
    stroke-dasharray: 7 4 !important;
  }
  svg.pw-calibration-line text {
    fill: var(--accent) !important;
    font-weight: 700 !important;
    paint-order: stroke;
    stroke: #fff;
    stroke-width: 3px;
    stroke-linejoin: round;
  }

  /* Drag a box (a scale area, a zoom box): the hint as Paperwing's toast */
  .hint-overlay .hint-text {
    padding: 10px 16px !important;
    border-radius: 8px !important;
    background: var(--toast-bg) !important;
    color: var(--toast-fg) !important;
    font: 600 14px/1.3 var(--font, 'Source Sans 3', 'Segoe UI', system-ui, sans-serif) !important;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
  }
  .hint-overlay .drag-demo > div:not(.cursor-demo) {
    border-color: var(--accent) !important;
  }
  .hint-overlay .animated-rect {
    background-color: color-mix(in srgb, var(--accent) 15%, transparent) !important;
  }
`;
