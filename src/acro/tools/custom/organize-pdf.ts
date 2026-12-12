/**
 * Duplicate & organize (BentoPDF's organize-pdf: src/pages/organize-pdf.html,
 * logic/organize-pdf-page.ts) is Organize pages (pdf-multi-tool.ts) opened
 * at its Page order task. Where things go: review/tool-audit/PLACEMENT.md,
 * "Duplicate & organize (`organize-pdf`)".
 *
 * The two were already one page grid (organize-pdf-grid.ts: drag to
 * reorder, duplicate, rotate, delete, insert, zoom with the viewer's zoom,
 * the full rail); Duplicate & organize's left panel had only the typed
 * page order. Sharing Organize pages' panel gives it the rest (the tasks,
 * starting from files in an empty workspace, the mixed-size notice,
 * Extract as images) and keeps the two from drifting apart again. The
 * entry keeps its name and place (All tools ▸ Organize & manage, search).
 *
 * BentoPDF's Page order is kept, fixed: it uses the current page numbers
 * (BentoPDF expected the original ones after a delete, and couldn't work
 * at all after a duplicate); errors show under the field, not in alerts.
 */
import type { CustomTool } from '../custom';
import { MultiToolSession } from './pdf-multi-tool';

const tool: CustomTool = {
  id: 'organize-pdf',
  // (as Organize pages: in an empty workspace the files chosen open here)
  startsEmpty: true,
  mount: (host) => new MultiToolSession(host, { start: 'order' }),
};
export default tool;
