// Dragging pages: what a drag means (page-drag.ts), the pages it copies
// (organize-pdf-ops.ts) and the files dropped among pages
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import {
  PageDrag,
  TAB_HOVER_MS,
  copiesInto,
  dragLabel,
  draggingPages,
  endDragFrom,
  installPageDrag,
  outside,
  type DragSource,
  type DropPlace,
  type PageDragHooks,
} from '../acro/page-drag';
import { added, moved, placesOf, removed, takenBack } from '../acro/page-moves';
import { heldPages, holdPages } from '../acro/page-clipboard';
import {
  copyPagesTo,
  filesToInsert,
  readPageLabels,
} from '../acro/tools/custom/organize-pdf-ops';
import spec from '../acro/tools/specs/extract-pages';
import { editSpec, runSpec } from '../acro/batch/steps';
import { fieldsOf } from '../acro/tools/spec';

const N = PDFName.of;
const ab = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** Page i is (300 + i) points wide */
async function make(
  count: number,
  extra?: (doc: PDFDocument) => void
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++) doc.addPage([300 + i, 400]);
  extra?.(doc);
  return ab(await doc.save());
}
const widths = (doc: PDFDocument) =>
  doc.getPages().map((p) => Math.round(p.getWidth()) - 300);

const none = { ctrlKey: false, shiftKey: false, altKey: false };
const source: DragSource = { tabId: 'a', pages: [1], label: 'Page 2' };

describe('what a drag means', () => {
  it('moves within a document, copies with Ctrl (Option on a Mac)', () => {
    expect(copiesInto(true, none, false)).toBe(false);
    expect(copiesInto(true, { ...none, ctrlKey: true }, false)).toBe(true);
    expect(copiesInto(true, { ...none, altKey: true }, false)).toBe(false);
    expect(copiesInto(true, { ...none, altKey: true }, true)).toBe(true);
    expect(copiesInto(true, { ...none, ctrlKey: true }, true)).toBe(false);
  });
  it('copies into another document, moves with Shift', () => {
    for (const mac of [false, true]) {
      expect(copiesInto(false, none, mac)).toBe(true);
      expect(copiesInto(false, { ...none, shiftKey: true }, mac)).toBe(false);
    }
  });
  it('says so by the pointer', () => {
    const pages: DropPlace = { kind: 'pages', tabId: 'a', before: 0 };
    expect(dragLabel(source, null, false)).toBe('Page 2');
    expect(dragLabel(source, pages, false)).toBe('Page 2');
    expect(dragLabel(source, pages, true)).toBe('Copy page 2');
    const other: DropPlace = { kind: 'tab', tabId: 'b' };
    expect(dragLabel(source, other, true)).toBe('Copy page 2');
    expect(dragLabel(source, other, false)).toBe('Move page 2');
    const several = { ...source, label: '3 pages' };
    expect(dragLabel(several, { kind: 'new' }, true)).toBe(
      'New document from 3 pages'
    );
    expect(dragLabel(several, { kind: 'new' }, false)).toBe(
      'Move 3 pages to a new document'
    );
  });
  it('is outside past any edge of the window', () => {
    expect(outside(0, 0, 800, 600)).toBe(false);
    expect(outside(799, 599, 800, 600)).toBe(false);
    expect(outside(-1, 5, 800, 600)).toBe(true);
    expect(outside(5, 600, 800, 600)).toBe(true);
    expect(outside(800, 5, 800, 600)).toBe(true);
  });
});

describe('a drag', () => {
  let place: DropPlace | null;
  let hooks: PageDragHooks;
  const out = {
    blocked: vi.fn((): (() => void) | null => null),
    later: vi.fn(() => false),
    prepare: vi.fn(async () => ({ id: '1', file: '/tmp/a.pdf' })),
    start: vi.fn(async () => ({ ended: true })),
    discard: vi.fn(),
    tooSoon: vi.fn(),
    failed: vi.fn(),
    pathOf: vi.fn(() => ''),
  };
  const at = (x: number, y: number, over: Partial<PointerEvent> = {}) =>
    ({
      clientX: x,
      clientY: y,
      pointerType: 'mouse',
      ...none,
      ...over,
    }) as PointerEvent;
  const settle = () => new Promise((r) => setTimeout(r));

  beforeEach(() => {
    vi.useRealTimers();
    for (const f of Object.values(out)) f.mockClear();
    out.blocked.mockReturnValue(null);
    out.later.mockReturnValue(false);
    place = { kind: 'pages', tabId: 'a', before: 3 };
    hooks = {
      mac: false,
      place: vi.fn(() => place),
      unplace: vi.fn(),
      scroll: vi.fn(() => false),
      open: vi.fn(() => true),
      drop: vi.fn(),
      back: vi.fn(),
      out,
    };
    installPageDrag(hooks);
    // (over from the test before: a pointer with no button down)
    window.dispatchEvent(new MouseEvent('pointerdown'));
  });

  it('drops where it is let go, and tells its source first', () => {
    const ended = vi.fn(() => expect(hooks.drop).not.toHaveBeenCalled());
    const d = new PageDrag(source, at(10, 10), ended);
    expect(document.querySelector('.page-drag-ghost')?.textContent).toBe(
      'Page 2'
    );
    d.drop(at(20, 20));
    expect(ended).toHaveBeenCalledTimes(1);
    expect(hooks.drop).toHaveBeenCalledWith(source, place, false);
    expect(document.querySelector('.page-drag-ghost')).toBeNull();
    expect(draggingPages()).toBe(false);
    // (within its own pages, no copy is made ready)
    expect(out.prepare).not.toHaveBeenCalled();
  });

  it('copies with Ctrl held as it is let go', () => {
    const d = new PageDrag(source, at(10, 10), () => {});
    d.drop(at(20, 20, { ctrlKey: true }));
    expect(hooks.drop).toHaveBeenCalledWith(source, place, true);
  });

  it('Esc cancels it, before anything else hears the key', () => {
    const heard = vi.fn();
    window.addEventListener('keydown', heard, true);
    const d = new PageDrag(source, at(10, 10), () => {});
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(heard).not.toHaveBeenCalled();
    expect(hooks.back).toHaveBeenCalledTimes(1);
    d.drop(at(20, 20));
    expect(hooks.drop).not.toHaveBeenCalled();
    window.removeEventListener('keydown', heard, true);
  });

  it('keys that could change the document wait; showing another does not', () => {
    const heard: string[] = [];
    const hear = (e: Event) => heard.push((e as KeyboardEvent).key);
    window.addEventListener('keydown', hear, true);
    const send = (key: string, more = {}) =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key, ...more }));
    const d = new PageDrag(source, at(10, 10), () => {});
    send('z', { ctrlKey: true });
    send('Delete');
    send('Tab', { ctrlKey: true });
    send('Shift', { shiftKey: true });
    expect(heard).toEqual(['Tab', 'Shift']);
    d.cancel();
    send('z', { ctrlKey: true });
    expect(heard).toEqual(['Tab', 'Shift', 'z']);
    window.removeEventListener('keydown', hear, true);
  });

  it('ends when its document gets other pages, not when another does', () => {
    const d = new PageDrag(source, at(10, 10), () => {});
    endDragFrom('b');
    expect(draggingPages()).toBe(true);
    endDragFrom('a');
    expect(draggingPages()).toBe(false);
    d.drop(at(20, 20));
    expect(hooks.drop).not.toHaveBeenCalled();
  });

  it('a copy that changes the document is made only once they leave', async () => {
    out.later.mockReturnValue(true);
    place = { kind: 'new' };
    const d = new PageDrag(source, at(10, 10), () => {});
    await settle();
    expect(out.prepare).not.toHaveBeenCalled();
    d.move(at(-20, 10));
    await settle();
    expect(out.prepare).toHaveBeenCalledTimes(1);
    expect(out.start).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new MouseEvent('pointerdown'));
  });

  it('goes on when where to drop can not be told', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = new PageDrag(source, at(10, 10), () => {});
    hooks.place = () => {
      throw new Error('no');
    };
    d.move(at(20, 20));
    d.drop(at(30, 30));
    expect(hooks.drop).not.toHaveBeenCalled();
    expect(draggingPages()).toBe(false);
  });

  it('opens a document its tab is held over, not one passed over', () => {
    vi.useFakeTimers();
    place = { kind: 'tab', tabId: 'b' };
    const d = new PageDrag(source, at(10, 10), () => {});
    vi.advanceTimersByTime(TAB_HOVER_MS - 50);
    place = { kind: 'tab', tabId: 'c' };
    d.move(at(60, 10));
    vi.advanceTimersByTime(TAB_HOVER_MS - 50);
    expect(hooks.open).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60);
    expect(hooks.open).toHaveBeenCalledTimes(1);
    expect(hooks.open).toHaveBeenCalledWith('c');
    d.cancel();
  });

  it('out of the window, hands a copy to the system once', async () => {
    const ended = vi.fn();
    const d = new PageDrag(source, at(10, 10), ended);
    d.move(at(-20, 10));
    d.move(at(-60, 10));
    expect(ended).not.toHaveBeenCalled();
    await settle();
    expect(out.prepare).toHaveBeenCalledTimes(1);
    expect(out.start).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(draggingPages()).toBe(true);
    // (it's over once the page has a pointer with no button down)
    window.dispatchEvent(new MouseEvent('pointermove', { buttons: 0 }));
    expect(draggingPages()).toBe(false);
    d.drop(at(-60, 10));
    expect(hooks.drop).not.toHaveBeenCalled();
    expect(out.tooSoon).not.toHaveBeenCalled();
  });

  it('let go outside before the copy is ready, says so and keeps it', async () => {
    const d = new PageDrag(source, at(10, 10), () => {});
    d.move(at(-20, 10));
    d.drop(at(-20, 10));
    expect(out.tooSoon).toHaveBeenCalledTimes(1);
    await settle();
    expect(out.start).not.toHaveBeenCalled();
    expect(out.discard).not.toHaveBeenCalled();
  });

  it('back in the window before the copy is ready, stays there', async () => {
    const d = new PageDrag(source, at(10, 10), () => {});
    d.move(at(-20, 10));
    d.move(at(30, 10));
    await settle();
    expect(out.start).not.toHaveBeenCalled();
    d.drop(at(30, 10));
    expect(hooks.drop).toHaveBeenCalledTimes(1);
    expect(out.discard).toHaveBeenCalledTimes(1);
  });

  it('pages that may not leave are asked about, once the drag is over', () => {
    const ask = vi.fn();
    out.blocked.mockReturnValue(ask);
    const d = new PageDrag(source, at(10, 10), () => {});
    d.move(at(-20, 10));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(draggingPages()).toBe(false);
    expect(out.prepare).not.toHaveBeenCalled();
  });

  it('a copy that fails is said only when it is needed', async () => {
    out.prepare.mockRejectedValueOnce(new Error('no'));
    place = { kind: 'new' };
    const d = new PageDrag(source, at(10, 10), () => {});
    await settle();
    expect(out.failed).not.toHaveBeenCalled();
    d.move(at(-20, 10));
    await settle();
    expect(out.failed).toHaveBeenCalledTimes(1);
    expect(draggingPages()).toBe(false);
  });

  it('a touch never leaves the window', async () => {
    const d = new PageDrag(
      source,
      at(10, 10, { pointerType: 'touch' }),
      () => {}
    );
    d.move(at(-20, 10));
    await settle();
    expect(out.prepare).not.toHaveBeenCalled();
    d.drop(at(-20, 10));
    expect(out.tooSoon).not.toHaveBeenCalled();
    expect(hooks.back).toHaveBeenCalledTimes(1);
  });
});

describe('where pages go (tools keep their work with its page)', () => {
  /** The same change made to a list of page names */
  const after = (places: number[], has: number) => {
    const out = new Array<number | null>(has).fill(null);
    places.forEach((to, from) => to >= 0 && (out[to] = from));
    return out;
  };
  it('moved, added and removed', () => {
    expect(after(placesOf(moved([1, 3], 0), 5, 5), 5)).toEqual([1, 3, 0, 2, 4]);
    expect(after(placesOf(moved([0, 1], 4), 5, 5), 5)).toEqual([2, 3, 0, 1, 4]);
    expect(after(placesOf(moved([2], 5), 5, 5), 5)).toEqual([0, 1, 3, 4, 2]);
    expect(after(placesOf(added(2), 3, 5), 5)).toEqual([0, 1, null, null, 2]);
    expect(after(placesOf(added(3), 3, 4), 4)).toEqual([0, 1, 2, null]);
    expect(placesOf(removed([0, 2]), 4, 2)).toEqual([-1, 0, -1, 1]);
  });
  it('and taken back by Undo', () => {
    const there = placesOf(moved([1, 3], 0), 5, 5);
    const back = takenBack(there, 5);
    expect(there.map((p) => back[p])).toEqual([0, 1, 2, 3, 4]);
    // (what was put on an added page goes with it)
    expect(takenBack(placesOf(added(1), 3, 4), 4)).toEqual([0, -1, 1, 2]);
    expect(takenBack([-1, 0, 1], 2)).toEqual([1, 2]);
  });
});

describe('copies of pages elsewhere in the document', () => {
  it('go before the page given, in order', async () => {
    const bytes = await make(5);
    const to = async (pages: number[], before: number) =>
      widths(await PDFDocument.load(await copyPagesTo(bytes, pages, before)));
    expect(await to([1], 4)).toEqual([0, 1, 2, 3, 1, 4]);
    expect(await to([3, 1], 0)).toEqual([1, 3, 0, 1, 2, 3, 4]);
    expect(await to([4], 5)).toEqual([0, 1, 2, 3, 4, 4]);
    expect(await to([0], 99)).toEqual([0, 1, 2, 3, 4, 0]);
    expect(await to([9], 1)).toEqual([0, 1, 2, 3, 4]);
  });
  it('a copy put before its page leaves links on the page itself', async () => {
    const bytes = await make(3, (doc) => {
      const [first, , third] = doc.getPages();
      first.node.set(
        N('Annots'),
        doc.context.obj([
          doc.context.register(
            doc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [0, 0, 10, 10],
              Dest: [third.ref, 'Fit'],
            })
          ),
        ])
      );
    });
    const doc = await PDFDocument.load(await copyPagesTo(bytes, [2], 0));
    expect(widths(doc)).toEqual([2, 0, 1, 2]);
    const annots = doc.getPage(1).node.lookup(N('Annots'), PDFArray);
    const dest = annots.lookup(0, PDFDict).lookup(N('Dest'), PDFArray);
    expect(dest.get(0)).toBe(doc.getPage(3).ref);
  });
  it('carry on the page labels before them; the rest keep theirs', async () => {
    const bytes = await make(4, (doc) => {
      doc.catalog.set(
        N('PageLabels'),
        doc.context.obj({
          Nums: [0, { S: 'r' }, 2, { S: 'D', P: PDFString.of('A-') }],
        })
      );
    });
    const doc = await PDFDocument.load(await copyPagesTo(bytes, [3], 2));
    expect(widths(doc)).toEqual([0, 1, 3, 2, 3]);
    expect(readPageLabels(doc)).toEqual(['i', 'ii', 'iii', 'A-1', 'A-2']);
  });
});

describe('files dropped among pages', () => {
  it('come as PDFs in the order given, the failed ones named', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const one = new File([await make(2)], 'One.pdf');
    const locked = await PDFDocument.create();
    locked.addPage();
    locked.context.trailerInfo.Encrypt = locked.context.register(
      locked.context.obj({ Filter: 'Standard' })
    );
    const { parts, failed } = await filesToInsert([
      one,
      new File(
        [ab(await locked.save({ useObjectStreams: false }))],
        'Shut.pdf'
      ),
      new File(['not a PDF'], 'Broken.pdf'),
      new File(['words'], 'Notes.txt'),
      new File([await make(1)], 'Two.pdf'),
    ]);
    expect(parts.map((p) => [p.name, p.count])).toEqual([
      ['One.pdf', 2],
      ['Two.pdf', 1],
    ]);
    expect(failed).toEqual(['Shut.pdf (password-protected)', 'Broken.pdf']);
  });
});

describe('the page clipboard', () => {
  it('holds what was cut or copied last', async () => {
    const a = await make(1);
    const b = await make(2);
    holdPages(a, 1);
    holdPages(b, 2);
    expect(heldPages()).toEqual({ bytes: b, count: 2 });
  });
});

describe('Extract pages ▸ Delete the pages afterwards', () => {
  const removes = (v: Record<string, unknown>) =>
    spec.removes!(v, { pageCount: 6 });
  it('takes the pages typed, only when ticked', () => {
    expect(removes({ pages: '2, 4-5', deleteAfter: true })).toEqual([1, 3, 4]);
    expect(removes({ pages: '2, 4-5', deleteAfter: false })).toEqual([]);
    expect(removes({ pages: '9', deleteAfter: true })).toEqual([]);
  });
  it('is off each time, and not offered in batch actions', () => {
    const field = fieldsOf(spec).find((f) => f.key === 'deleteAfter')!;
    expect(field.default).toBe(false);
    expect(field.remember).toBe(false);
    const def = { id: 'extract-pages', label: 'Extract pages', spec } as never;
    for (const s of [editSpec(def)!, runSpec(def)!])
      expect(fieldsOf(s).map((f) => f.key)).toEqual(['pages']);
  });
});
