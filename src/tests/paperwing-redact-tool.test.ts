// The Redact tool's results list against marks and documents that change
// (custom/redact.ts with a fake viewer): partly covered results stay open,
// "Marked" follows the marks, results of a replaced or closed document go.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../acro/tools/redactions-panel', () => ({
  showRedactionsPanel: () => {},
}));
vi.mock('../acro/tools/custom/edit-pdf-save', () => ({
  installRedactionTracking: () => {},
}));

import tool from '../acro/tools/custom/redact';
import { installRedactMarks } from '../acro/tools/redact-marks';
import type { Rect } from '../acro/redact-find';

/** One page: these lines, each letter 6 wide (the box 4 of it), lines 20
 *  apart, PDFium's gaps at the line breaks */
function fakeEngine(lines: string[]) {
  const glyphs: any[] = [];
  let text = '';
  lines.forEach((line, li) => {
    if (li) {
      glyphs.length += 2;
      text += '\r\n';
    }
    [...line].forEach((c, k) => {
      glyphs.push({
        origin: { x: 10 + k * 6, y: 100 + li * 20 },
        size: { width: 6, height: 16 },
        tightOrigin: { x: 11 + k * 6, y: 103 + li * 20 },
        tightSize: { width: 4, height: 10 },
      });
      text += c;
    });
  });
  return {
    getPageGlyphs: () => ({ toPromise: async () => glyphs }),
    getTextSlices: (
      _d: unknown,
      slices: { charIndex: number; charCount: number }[]
    ) => ({
      toPromise: async () =>
        slices.map((s) => text.substr(s.charIndex, s.charCount)),
    }),
  };
}

/** A mark's box over letters `from`..`to` (inclusive) of a line */
const box = (line: number, from: number, to: number): Rect => ({
  origin: { x: 11 + from * 6, y: 100 + line * 20 },
  size: { width: (to - from) * 6 + 4, height: 16 },
});

type Mark = {
  id: string;
  page: number;
  kind: string;
  rect: Rect;
  rects: Rect[];
};

/** The viewer as far as the tool and redact-marks use it */
function fakeViewer(lines: string[]) {
  const engine = fakeEngine(lines);
  const docs = new Map([['t1', 'd1']]);
  let pending: Mark[] = [];
  const pendingFns = new Set<() => void>();
  const swapFns = new Set<(tabId: string, closed: boolean) => void>();
  const created: unknown[] = [];
  const redaction = {
    onPendingChange: (fn: () => void) => {
      pendingFns.add(fn);
      return () => pendingFns.delete(fn);
    },
    onStateChange: () => () => {},
    onRedactionEvent: () => () => {},
    forDocument: () => ({
      getState: () => ({ pending: { 0: pending } }),
      isRedactActive: () => true,
      enableRedact() {},
      endRedact() {},
    }),
  };
  const v = {
    docIdOf: (tabId: string) => docs.get(tabId),
    tabOf: () => 't1',
    engineDoc: (tabId: string) =>
      docs.get(tabId) ? { engine, doc: { pages: [{ index: 0 }] } } : null,
    onMode: () => () => {},
    onDocSwap: (fn: (tabId: string, closed: boolean) => void) => {
      swapFns.add(fn);
      return () => swapFns.delete(fn);
    },
    cap(name: string) {
      if (name === 'redaction') return redaction;
      if (name === 'annotation')
        return {
          setToolDefaults() {},
          forDocument: () => ({
            createAnnotation: (page: number, a: any) => {
              created.push(a);
              pending.push({
                id: a.id,
                page,
                kind: 'text',
                rect: a.rect,
                rects: a.segmentRects,
              });
            },
          }),
        };
      if (name === 'history')
        return {
          forDocument: () => ({
            beginTransaction() {},
            endTransaction() {},
          }),
        };
      if (name === 'document-manager')
        return { getDocument: () => ({ permissions: -1 }) };
      throw new Error(`no ${name}`);
    },
  };
  return {
    viewer: v as any,
    created,
    /** Sets the marks, as the viewer tells of a change */
    setMarks(marks: Mark[]) {
      pending = marks;
      pendingFns.forEach((fn) => fn());
    },
    marks: () => pending,
    swap(tabId: string, closed: boolean) {
      if (closed) docs.delete(tabId);
      else docs.set(tabId, `${docs.get(tabId)}+`);
      swapFns.forEach((fn) => fn(tabId, closed));
    },
    /** A new version without telling (the guard on marking) */
    quietSwap() {
      docs.set('t1', 'd9');
    },
  };
}

const mark = (id: string, rects: Rect[]): Mark => ({
  id,
  page: 0,
  kind: 'text',
  rect: rects[0],
  rects,
});

let mounted: { el: HTMLElement; dispose(): void } | null = null;
const toasts: string[] = [];

function mount(lines: string[]) {
  const fv = fakeViewer(lines);
  installRedactMarks(fv.viewer, {
    change: async () => false,
    docs: () => [{ tabId: 't1', name: 'a.pdf' }],
    show() {},
    toast: (m) => toasts.push(m),
    error: (m) => toasts.push(m),
  });
  const host = {
    tabId: 't1',
    viewer: fv.viewer,
    docName: () => 'a.pdf',
    pageCount: () => 1,
    goToPage() {},
    toast: (m: string) => toasts.push(m),
    popover() {},
    onDocChanged: () => () => {},
  };
  mounted = tool.mount(host as any);
  document.body.append(mounted.el);
  return { fv, el: mounted.el };
}

async function search(el: HTMLElement, phrase: string) {
  const input = el.querySelector<HTMLInputElement>('.rf-mode input')!;
  input.value = phrase;
  input.dispatchEvent(new Event('input'));
  el.querySelector<HTMLButtonElement>('.rf-search')!.click();
  await vi.waitFor(() =>
    expect(
      el.querySelector('.rf-summary, p.rf-error') &&
        !el.querySelector('.rf-search[aria-busy]')
    ).toBeTruthy()
  );
}

const rows = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('.rf-row')].map((r) => ({
    text: r.querySelector('mark')?.textContent,
    open: !r.querySelector<HTMLInputElement>('input')!.disabled,
    checked: r.querySelector<HTMLInputElement>('input')!.checked,
    tag: r.querySelector('.rf-tag')?.textContent ?? '',
  }));

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
  toasts.length = 0;
});
afterEach(() => {
  mounted?.dispose();
  mounted?.el.remove();
  mounted = null;
});

describe('Find text & redact: results against marks', () => {
  it('a result only partly marked stays open (John marked, John Smith found)', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    fv.setMarks([mark('m1', [box(0, 5, 8)])]); // "John"
    await search(el, 'John Smith');
    expect(rows(el)[0].open).toBe(true);
    // most of it isn't enough either ("h" would stay)
    fv.setMarks([mark('m1', [box(0, 5, 13)])]);
    await tick();
    expect(rows(el)).toEqual([
      { text: 'John Smith', open: true, checked: true, tag: '' },
    ]);
    // marked, the whole of it goes under a mark of its own
    el.querySelector<HTMLButtonElement>('.rf-mark')!.click();
    expect(fv.created).toHaveLength(1);
    expect((fv.created[0] as any).segmentRects[0]).toEqual(box(0, 5, 14));
  });

  it('a result across two lines needs both lines covered', async () => {
    const { fv, el } = mount(['Dear Jane', 'Doe, hello']);
    // a mark over the first line only (and wide enough to span the find's
    // overall box): not enough
    fv.setMarks([mark('m1', [box(0, 0, 8)])]);
    await search(el, 'Jane Doe');
    expect(rows(el)[0].open).toBe(true);
    fv.setMarks([mark('m1', [box(0, 0, 8)]), mark('m2', [box(1, 0, 2)])]);
    await tick();
    expect(rows(el)[0]).toMatchObject({ open: false, tag: 'Marked' });
  });

  it('"Marked" follows the marks: removed, it can be marked again', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    fv.setMarks([mark('m1', [box(0, 5, 14)])]);
    await search(el, 'John Smith');
    expect(rows(el)[0]).toMatchObject({ open: false, tag: 'Marked' });
    fv.setMarks([]);
    await tick();
    expect(rows(el)[0]).toMatchObject({ open: true, checked: true, tag: '' });
    // and back (Undo of the removal)
    fv.setMarks([mark('m1', [box(0, 5, 14)])]);
    await tick();
    expect(rows(el)[0]).toMatchObject({ open: false, tag: 'Marked' });
  });

  it('marks that meet cover a result together; a gap between them doesn’t', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    const r = (x0: number, x1: number): Rect => ({
      origin: { x: x0, y: 100 },
      size: { width: x1 - x0, height: 16 },
    });
    // (“John Smith” spans 41 to 99)
    fv.setMarks([mark('m1', [r(41, 66)]), mark('m2', [r(65, 99)])]);
    await search(el, 'John Smith');
    expect(rows(el)[0]).toMatchObject({ open: false, tag: 'Marked' });
    fv.setMarks([mark('m1', [r(41, 63)]), mark('m2', [r(70, 99)])]);
    await tick();
    expect(rows(el)[0]).toMatchObject({ open: true, tag: '' });
  });
});

describe('Find text & redact: documents that change', () => {
  it('a new version of the document clears its results', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    await search(el, 'John');
    expect(rows(el)).toHaveLength(1);
    fv.swap('t1', false);
    expect(rows(el)).toHaveLength(0);
    expect(el.textContent).toContain('changed, so its results were cleared');
  });

  it('a closed document’s results go, with a word', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    await search(el, 'John');
    fv.swap('t1', true);
    expect(rows(el)).toHaveLength(0);
    expect(el.textContent).toContain('was closed, so its results were cleared');
  });

  it('results of an older version are never marked', async () => {
    const { fv, el } = mount(['Call John Smith now']);
    await search(el, 'John');
    fv.quietSwap();
    el.querySelector<HTMLButtonElement>('.rf-mark')!.click();
    expect(fv.created).toHaveLength(0);
    expect(rows(el)).toHaveLength(0);
  });
});

describe('Find text & redact: options', () => {
  it('Part of it starts off each time', async () => {
    localStorage.setItem(
      'paperwing:redact-find',
      JSON.stringify({ partial: true, partCount: 4 })
    );
    const { el } = mount(['Card 4111 1111 1111 1111']);
    const part = el.querySelector<HTMLElement>(
      '[role="radiogroup"][aria-label="Mark"] [data-value="part"]'
    )!;
    expect(part.getAttribute('aria-checked')).toBe('false');
  });

  it('says so when results are marked in part', async () => {
    const { el } = mount(['Call John Smith now']);
    el.querySelector<HTMLElement>(
      '[role="radiogroup"][aria-label="Mark"] [data-value="part"]'
    )!.click();
    await search(el, 'John');
    expect(el.textContent).toContain('Marking part of each result');
  });

  it('a custom pattern without a worker is not searched here', async () => {
    localStorage.setItem(
      'paperwing:redact-find',
      JSON.stringify({ mode: 'patterns', regexOn: true, regex: 'J\\w+' })
    );
    const { el } = mount(['Call John Smith now']);
    el.querySelector<HTMLButtonElement>('.rf-search')!.click();
    await vi.waitFor(() =>
      expect(el.querySelector('p.rf-error')?.textContent).toContain(
        "Custom patterns can't be searched right now"
      )
    );
    expect(el.dataset.searchIn).toBe('none');
  });
});
