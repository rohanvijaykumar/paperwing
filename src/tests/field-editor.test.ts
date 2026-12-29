/** Fields being prepared while the document's pages are copied or added */
import { describe, expect, it } from 'vitest';
import { withAdded } from '../acro/tools/custom/field-editor';
import type { PrepField } from '../acro/tools/custom/form-creator-model';

const field = (over: Partial<PrepField>) =>
  ({
    id: `${over.name}-${over.pageIndex}`,
    type: 'text',
    origin: 'doc',
    pageIndex: 0,
    ...over,
  }) as PrepField;
const on = (...pages: number[]) => {
  const added = new Set(pages);
  return (page: number) => added.has(page);
};

describe('withAdded', () => {
  it('keeps the fields as they were changed here, not as the document has them', () => {
    const here = [field({ name: 'A', hint: 'Your full name', required: true })];
    const read = [field({ name: 'A', required: false })];
    expect(withAdded(here, read, new Set(['A']), on())).toEqual(here);
  });

  it("doesn't bring back a field deleted or renamed here", () => {
    const here = [field({ name: 'Renamed' })];
    const read = [field({ name: 'A' }), field({ name: 'B' })];
    const names = withAdded(here, read, new Set(['A', 'B']), on()).map(
      (f) => f.name
    );
    expect(names).toEqual(['Renamed']);
  });

  it('links a copied page’s field to the one it copies, with its signer', () => {
    const here = [field({ name: 'A', signer: 1, role: 'name' })];
    const read = [
      field({ name: 'A', linkId: 'link1' }),
      field({ name: 'A', linkId: 'link1', pageIndex: 1 }),
    ];
    const all = withAdded(here, read, new Set(['A']), on(1));
    expect(all.map((f) => f.pageIndex)).toEqual([0, 1]);
    expect(all[1]).toMatchObject({ signer: 1, role: 'name' });
    expect(all[0].linkId).toBeTruthy();
    expect(all[1].linkId).toBe(all[0].linkId);
  });

  it('adds the fields of pages from another document, linked only to each other', () => {
    const here = [field({ name: 'A', linkId: 'link1' })];
    const read = [
      field({ name: 'A', linkId: 'link2' }),
      field({ name: 'New', linkId: 'link1', pageIndex: 1 }),
      field({ name: 'New', linkId: 'link1', pageIndex: 2 }),
    ];
    const all = withAdded(here, read, new Set(['A']), on(1, 2));
    expect(all.map((f) => f.name)).toEqual(['A', 'New', 'New']);
    expect(all[1].linkId).toBe(all[2].linkId);
    expect(all[1].linkId).not.toBe(all[0].linkId);
  });
});
