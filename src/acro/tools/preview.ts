/**
 * A native tool's live preview on the open document's pages, while it's
 * open and before it's applied (review/tool-audit/PLACEMENT.md, "On page:
 * live preview"): the watermark, page numbers, header and footer drawn
 * where the engine will put them; the pages shown in greyscale, inverted or
 * recoloured.
 *
 * A spec says what it shows (ToolSpec.preview); this draws it on a
 * PageOverlay as the options change and the pages scroll, and hides it once
 * the tool has applied (the document shows the real thing then) until an
 * option changes again.
 */
import type { Viewer } from '../viewer';
import { PageOverlay, type OverlayPage } from './page-overlay';
import type { PreviewContext, ToolSpec, Values } from './spec';

const BASE_CSS = `
.pv-filter { position: absolute; inset: 0; pointer-events: none; }
.pv-tint { position: absolute; inset: 0; pointer-events: none;
  mix-blend-mode: multiply; }
`;

export class ToolPreviewer {
  private overlay: PageOverlay;
  private values: Values = {};
  private hidden = false;

  constructor(
    viewer: Viewer,
    tabId: string,
    private spec: ToolSpec,
    private context: () => PreviewContext
  ) {
    this.overlay = new PageOverlay(viewer, tabId, {
      // (one class: the overlay finds its layers by it)
      className: `pv-${spec.id}`,
      css:
        `.pv-${spec.id} { overflow: hidden; }` +
        BASE_CSS +
        (spec.preview?.css ?? ''),
      // (under the form fields: a preview is part of the page's look)
      z: 2,
      draw: (page) => this.draw(page),
    });
  }

  private draw(page: OverlayPage) {
    page.layer.replaceChildren();
    const pv = this.spec.preview;
    if (!pv || this.hidden) return;
    const ctx = this.context();
    try {
      if (pv.pages && !pv.pages(this.values, page.index, ctx)) return;
      const filter = pv.filter?.(this.values, ctx);
      if (filter) {
        const d = document.createElement('div');
        d.className = 'pv-filter';
        d.style.backdropFilter = filter;
        page.layer.append(d);
      }
      const tint = pv.tint?.(this.values, ctx);
      if (tint) {
        const d = document.createElement('div');
        d.className = 'pv-tint';
        d.style.background = tint;
        page.layer.append(d);
      }
      pv.draw?.(page, this.values, ctx);
    } catch (err) {
      // (a preview that can't be drawn never stops the tool)
      console.error(err);
    }
  }

  /** The options changed: shown again, as they are now */
  update(values: Values): void {
    this.values = { ...values };
    this.hidden = false;
    this.overlay.refresh();
  }

  /** The page shown changed (previews that follow it) */
  refresh(): void {
    this.overlay.refresh();
  }

  /** Applied: the document shows it now */
  hide(): void {
    this.hidden = true;
    this.overlay.refresh();
  }

  destroy(): void {
    this.overlay.destroy();
  }
}
