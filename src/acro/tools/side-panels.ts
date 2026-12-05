/**
 * Panels beside the document, on the right, for what a tool shows about the
 * document or the selected object (review/tool-audit/RULES.md): Layers,
 * Attachments, Compare, the form being prepared. They sit where Form fields
 * does, and only one of them is open at a time. Each has a button on the
 * right rail while it's available.
 *
 * A panel registers once (registerSidePanel); app.ts draws the rail buttons
 * and the open panel, and calls refreshSidePanel when something it shows
 * changes.
 */
import type { IconName } from '../icons';

export interface SidePanelDef {
  id: string;
  /** Its title, and its rail button's name */
  label: string;
  icon: IconName;
  /** Whether it can open for this tab now (its rail button shows) */
  available(tabId: string): boolean;
  /** Its content, under the title (drawn again by refreshSidePanel) */
  render(tabId: string): HTMLElement;
  /** Buttons beside the title, before Close */
  actions?(tabId: string): HTMLElement[];
  /** It was closed (by its Close, its rail button, or another panel) */
  onClose?(tabId: string): void;
  /** Panel width in px (default 300, as Form fields) */
  width?: number;
  /** While it's available, its button takes the place of this rail
   *  button (one "Bookmarks", one "Annotation style", one "Form fields"):
   *  'sidebar-panel:outline', 'annotation-panel' or 'form' */
  replaces?: 'sidebar-panel:outline' | 'annotation-panel' | 'form';
}

const defs = new Map<string, SidePanelDef>();
/** The open panel of each tab */
const open = new Map<string, string>();
let redraw: (tabId: string) => void = () => {};

export function registerSidePanel(def: SidePanelDef): void {
  defs.set(def.id, def);
}

export function sidePanels(): SidePanelDef[] {
  return [...defs.values()];
}

export function sidePanel(id: string): SidePanelDef | undefined {
  return defs.get(id);
}

/** app.ts: how to draw the panels again (the rail and the open panel) */
export function onSidePanelsChange(fn: (tabId: string) => void): void {
  redraw = fn;
}

export function openSidePanelId(tabId: string): string | undefined {
  const id = open.get(tabId);
  if (id && !defs.get(id)?.available(tabId)) {
    open.delete(tabId);
    defs.get(id)?.onClose?.(tabId);
    return undefined;
  }
  return id;
}

export function openSidePanel(tabId: string, id: string): void {
  const before = open.get(tabId);
  if (before === id) return redraw(tabId);
  if (before) defs.get(before)?.onClose?.(tabId);
  open.set(tabId, id);
  redraw(tabId);
}

export function closeSidePanel(tabId: string, id?: string): void {
  const now = open.get(tabId);
  if (!now || (id && now !== id)) return;
  open.delete(tabId);
  defs.get(now)?.onClose?.(tabId);
  redraw(tabId);
}

export function toggleSidePanel(tabId: string, id: string): void {
  if (open.get(tabId) === id) closeSidePanel(tabId, id);
  else openSidePanel(tabId, id);
}

/** What a panel shows changed: draw it again if it's open */
export function refreshSidePanel(tabId: string, id?: string): void {
  if (!id || open.get(tabId) === id) redraw(tabId);
}

/** The tab closed */
export function forgetSidePanel(tabId: string): void {
  const now = open.get(tabId);
  open.delete(tabId);
  if (now) defs.get(now)?.onClose?.(tabId);
}
