import { describe, expect, it, vi } from 'vitest';
import { createReview, type ReviewPage } from '../acro/scan-review';

const actions = {
  rotate: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  rescan: vi.fn(),
  keep: vi.fn(),
};
const page = (id: number, more: Partial<ReviewPage> = {}): ReviewPage => ({
  id,
  url: `blob:${id}`,
  rotation: 0,
  blank: false,
  keep: false,
  canRescan: false,
  ...more,
});

describe("the scan window's pages", () => {
  const review = createReview(actions);
  document.body.append(review.el);
  const cards = () => [...review.el.querySelectorAll<HTMLElement>('.sr-page')];
  const ids = () => cards().map((c) => Number(c.dataset.id));
  const labels = () => cards().map((c) => c.getAttribute('aria-label'));

  it('a new page adds a card and leaves the others as they are', () => {
    review.render([page(1), page(2)], '');
    const before = cards();
    review.render([page(1), page(2), page(3)], '');
    expect(ids()).toEqual([1, 2, 3]);
    expect(cards().slice(0, 2)).toEqual(before);
    expect(cards()[0]).toBe(before[0]);
  });

  it('a page that changed is made anew, in its place', () => {
    const before = cards();
    review.render([page(1), page(2, { rotation: 90 }), page(3)], '');
    expect(ids()).toEqual([1, 2, 3]);
    expect(cards()[0]).toBe(before[0]);
    expect(cards()[1]).not.toBe(before[1]);
    expect(cards()[2]).toBe(before[2]);
    expect(labels()[1]).toBe('Page 2, turned 90°');
  });

  it('moved and deleted pages: their order and numbers follow', () => {
    review.render([page(3), page(1), page(2)], '');
    expect(ids()).toEqual([3, 1, 2]);
    expect(labels()).toEqual(['Page 1', 'Page 2', 'Page 3']);
    review.render([page(3), page(2)], '');
    expect(ids()).toEqual([3, 2]);
    expect(labels()).toEqual(['Page 1', 'Page 2']);
    // (a card's buttons act on its page wherever it is now)
    cards()[1].querySelector<HTMLElement>('[aria-label^="Delete"]')!.click();
    expect(actions.remove).toHaveBeenCalledWith(2);
    review.render([], 'None yet');
    expect(ids()).toEqual([]);
  });

  it('any order to any other comes out right', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 60; round++) {
      const next = Array.from({ length: 12 }, (_, k) => k + 1)
        .filter(() => rand() < 0.7)
        .sort(() => rand() - 0.5)
        .map((id) => page(id, { rotation: rand() < 0.3 ? 90 : 0 }));
      review.render(next, '');
      expect(ids()).toEqual(next.map((p) => p.id));
      expect(labels().every((l, k) => l!.startsWith(`Page ${k + 1}`))).toBe(
        true
      );
    }
  });
});
