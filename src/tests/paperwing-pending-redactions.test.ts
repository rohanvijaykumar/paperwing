// Redaction marks not applied yet, before a document is saved or shared
// (custom/edit-pdf-save.ts with a fake viewer): it asks about that tab's own
// marks, in words that fit, and a mark that can't be applied stops it.
import { describe, expect, it, vi } from 'vitest';
import { applyPendingRedactions } from '../acro/tools/custom/edit-pdf-save';
import type { Viewer } from '../acro/viewer';

/** A viewer with these marks pending by document; applying leaves `left` */
function fakeViewer(marks: Record<string, number>, left = 0) {
  const committed: string[] = [];
  const viewer = {
    docIdOf: (tabId: string) => (tabId in marks ? `doc-${tabId}` : undefined),
    cap: () => ({
      forDocument: (docId: string) => {
        const tabId = docId.slice(4);
        return {
          getState: () => ({ pendingCount: marks[tabId] }),
          commitAllPending: () => ({
            toPromise: async () => {
              committed.push(tabId);
              marks[tabId] = left;
              return true;
            },
          }),
        };
      },
    }),
  };
  return { viewer: viewer as unknown as Viewer, committed };
}

/** The dialog, answered with the button called `press` */
function asks(press: string) {
  const labels: string[][] = [];
  const ask = async <T>(
    _title: string,
    _message: string,
    choices: { label: string; value: T }[]
  ): Promise<T> => {
    labels.push(choices.map((c) => c.label));
    return choices.find((c) => c.label === press)!.value;
  };
  return { ask, labels };
}

describe('applyPendingRedactions', () => {
  it('asks nothing without marks, or for a tab with no document', async () => {
    const { viewer } = fakeViewer({ a: 0 });
    const { ask, labels } = asks('Cancel');
    expect(await applyPendingRedactions(viewer, 'a', ask, vi.fn())).toBe(true);
    expect(await applyPendingRedactions(viewer, 'gone', ask, vi.fn())).toBe(
      true
    );
    expect(labels).toEqual([]);
  });

  it('asks in the words of saving or of sharing', async () => {
    for (const [to, label] of [
      ['save', 'Apply and save'],
      ['share', 'Apply and share'],
    ] as const) {
      const { viewer, committed } = fakeViewer({ a: 2 });
      const { ask, labels } = asks(label);
      expect(await applyPendingRedactions(viewer, 'a', ask, vi.fn(), to)).toBe(
        true
      );
      expect(labels).toEqual([['Cancel', label]]);
      expect(committed).toEqual(['a']);
    }
  });

  it('applies nothing when cancelled', async () => {
    const { viewer, committed } = fakeViewer({ a: 1 });
    const { ask } = asks('Cancel');
    expect(
      await applyPendingRedactions(viewer, 'a', ask, vi.fn(), 'share')
    ).toBe(false);
    expect(committed).toEqual([]);
  });

  it("is about that tab's marks, whichever is in front", async () => {
    const { viewer, committed } = fakeViewer({ front: 0, behind: 1 });
    const { ask, labels } = asks('Apply and share');
    await applyPendingRedactions(viewer, 'front', ask, vi.fn(), 'share');
    expect(labels).toEqual([]);
    await applyPendingRedactions(viewer, 'behind', ask, vi.fn(), 'share');
    expect(committed).toEqual(['behind']);
  });

  it("stops, and says so, when a mark couldn't be applied", async () => {
    const { viewer } = fakeViewer({ a: 2 }, 1);
    const error = vi.fn();
    const { ask } = asks('Apply and share');
    expect(await applyPendingRedactions(viewer, 'a', ask, error, 'share')).toBe(
      false
    );
    expect(error).toHaveBeenCalledWith(
      "Some marks couldn't be applied, so the file wasn't shared."
    );
  });
});
