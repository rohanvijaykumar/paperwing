/**
 * The floating toolbar's own sets for tools used on the page
 * (review/tool-audit/RULES.md): while Fill & Sign or Prepare a form is open,
 * the toolbar shows that tool's set (Text, Check, Signature… or Text field,
 * Checkbox, Radio…) instead of the comment tools. Pick one, then use it on
 * the page; Select goes back to selecting.
 *
 * A tool sets its mode on a tab while it's open (setQuickMode) and clears it
 * when it closes. app.ts draws the toolbar from it.
 */
import type { IconName } from '../icons';

export interface QuickModeTool {
  id: string;
  label: string;
  icon: IconName;
  /** Shown in its tooltip, as "Text field (T)" */
  key?: string;
}

export interface QuickMode {
  id: string;
  /** The tool's name ("Prepare a form"), for the toolbar's label */
  label: string;
  tools: QuickModeTool[];
  /** The picked tool, or null while selecting */
  active(): string | null;
  /** A tool was picked (null: Select) */
  pick(toolId: string | null): void;
  /** Close the tool (the toolbar's Close button) */
  close?(): void;
}

const modes = new Map<string, QuickMode>();
let redraw: (tabId: string) => void = () => {};

/** app.ts: how to draw the toolbar again */
export function onQuickModeChange(fn: (tabId: string) => void): void {
  redraw = fn;
}

export function setQuickMode(tabId: string, mode: QuickMode | null): void {
  if (mode) modes.set(tabId, mode);
  else modes.delete(tabId);
  redraw(tabId);
}

export function quickModeOf(tabId: string): QuickMode | undefined {
  return modes.get(tabId);
}

/** The picked tool changed (from the page, Escape…): draw it again */
export function refreshQuickMode(tabId: string): void {
  if (modes.has(tabId)) redraw(tabId);
}
