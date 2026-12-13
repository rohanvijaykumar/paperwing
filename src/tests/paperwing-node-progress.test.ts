import { afterEach, describe, expect, it, vi } from 'vitest';
import { nodeProgress, ToolEngine, type Progress } from '../acro/tools/engine';

describe('nodeProgress (a page progress message, as a node step shows it)', () => {
  it('gives the words and percent while the page works', () => {
    expect(
      nodeProgress({
        type: 'acro:progress',
        text: 'Converting page 2 of 4...',
        percent: 25,
        note: true,
      })
    ).toEqual({ text: 'Converting page 2 of 4...', percent: 25 });
    expect(
      nodeProgress({ type: 'acro:progress', text: 'Loading…', percent: NaN })
    ).toEqual({ text: 'Loading…', percent: undefined });
  });
  it('gives empty words once the loader is gone', () => {
    expect(nodeProgress({ type: 'acro:progress', done: true })).toEqual({
      text: '',
    });
  });
  it('ignores other messages', () => {
    expect(nodeProgress({ type: 'acro:download' })).toBeUndefined();
  });
});

describe('ToolEngine.node', () => {
  let engine: ToolEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it("forwards the page's progress to onProgress", async () => {
    // The page: answers 'ready', then a node run with progress first
    const say = (source: Window, data: Record<string, unknown>) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data,
          origin: location.origin,
          source,
        })
      );
    const append = Element.prototype.append;
    const appended = vi
      .spyOn(HTMLElement.prototype, 'append')
      .mockImplementation(function (this: HTMLElement, ...nodes) {
        append.call(this, ...nodes);
        const frame = nodes[0];
        if (!(frame instanceof HTMLIFrameElement)) return;
        const page = frame.contentWindow!;
        page.postMessage = ((m: Record<string, unknown>) => {
          if (m.type !== 'acro:node') return;
          queueMicrotask(() => {
            say(page, {
              type: 'acro:progress',
              text: 'Converting page 1 of 2...',
              percent: 0,
              note: true,
            });
            say(page, {
              type: 'acro:progress',
              text: 'Converting page 2 of 2...',
              percent: 50,
              note: true,
            });
            say(page, { type: 'acro:progress', done: true });
            say(page, { type: 'acro:node', id: m.id, files: [] });
          });
        }) as typeof page.postMessage;
        setTimeout(() => say(page, { type: 'acro:ready' }));
      });
    engine = await ToolEngine.open('pdf-workflow.html', []);
    appended.mockRestore();

    const seen: Progress[] = [];
    const made = await engine.node('PdfToImagesNode', {}, [], {
      onProgress: (p) => seen.push(p),
    });
    expect(made).toEqual([]);
    expect(seen).toEqual([
      { text: 'Converting page 1 of 2...', percent: 0 },
      { text: 'Converting page 2 of 2...', percent: 50 },
      { text: '' },
    ]);
  });
});

describe('PDF to Images node progress', () => {
  it('says which page (and file) it converts, with the percent done', async () => {
    const { PdfToImagesNode } =
      await import('../js/workflow/nodes/pdf-to-images-node');
    const node = new PdfToImagesNode();
    const seen: [string, number | undefined][] = [];
    node.onProgress = (text, percent) => seen.push([text, percent]);
    const report = (
      node as unknown as {
        reportPage: (i: number, l: number, n: number, p: number) => void;
      }
    ).reportPage.bind(node);
    report(0, 1, 3, 4);
    report(1, 2, 3, 4);
    expect(seen).toEqual([
      ['Converting page 3 of 4...', 50],
      ['File 2/2: Page 3/4', 75],
    ]);
  });
});
