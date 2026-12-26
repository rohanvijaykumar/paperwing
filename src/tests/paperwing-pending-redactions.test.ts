// Redaction marks not applied yet, before a document is saved or a copy of
// it goes out (custom/edit-pdf-save.ts, the marks faked): it asks about that
// tab's own marks, in words that fit, and a mark that can't be applied stops
// it. And what was redacted is cleaned from a copy's properties.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const { marks, commit, clean } = vi.hoisted(() => ({
  clean: vi.fn(),
  marks: {} as Record<string, number>,
  commit: vi.fn(),
}));
vi.mock('../acro/tools/redact-marks', () => ({
  pendingMarks: (tabId: string) => Array(marks[tabId] ?? 0).fill({}),
  commitMarks: commit,
}));

// (it needs an engine; check-share.mjs runs the real one)
vi.mock('../js/utils/redact-document-data.js', () => ({
  redactDocumentData: clean,
}));

import {
  applyPendingRedactions,
  cleanRedacted,
  type GoingOut,
} from '../acro/tools/custom/edit-pdf-save';

/** The dialog, answered with the button called `press` */
function asks(press: string) {
  const said: { message: string; labels: string[] }[] = [];
  const ask = async <T>(
    _title: string,
    message: string,
    choices: { label: string; value: T }[]
  ): Promise<T> => {
    said.push({ message, labels: choices.map((c) => c.label) });
    return choices.find((c) => c.label === press)!.value;
  };
  return { ask, said };
}

beforeEach(() => {
  for (const k of Object.keys(marks)) delete marks[k];
  commit.mockReset().mockResolvedValue('applied');
  clean.mockReset();
});

describe('applyPendingRedactions', () => {
  it("asks nothing without marks, or about another tab's", async () => {
    marks.other = 1;
    const { ask, said } = asks('Cancel');
    expect(await applyPendingRedactions('a', ask, vi.fn())).toBe(true);
    expect(said).toEqual([]);
    expect(commit).not.toHaveBeenCalled();
  });

  it('asks in words that fit what comes next', async () => {
    marks.a = 2;
    for (const to of ['save', 'share', 'export', 'continue'] as GoingOut[]) {
      const { ask, said } = asks(`Apply and ${to}`);
      expect(await applyPendingRedactions('a', ask, vi.fn(), to)).toBe(true);
      expect(said[0].labels).toEqual(['Cancel', `Apply and ${to}`]);
    }
    expect(commit.mock.calls).toEqual([['a'], ['a'], ['a'], ['a']]);
  });

  it("names a document that isn't the one shown", async () => {
    marks.a = 1;
    const { ask, said } = asks('Cancel');
    await applyPendingRedactions('a', ask, vi.fn(), 'export', 'Pay.pdf');
    expect(said[0].message).toMatch(/^In Pay\.pdf, 1 mark isn't applied yet/);
  });

  it('applies nothing when cancelled', async () => {
    marks.a = 1;
    const { ask } = asks('Cancel');
    expect(await applyPendingRedactions('a', ask, vi.fn(), 'share')).toBe(
      false
    );
    expect(commit).not.toHaveBeenCalled();
  });

  it("stops, and says so, when a mark couldn't be applied", async () => {
    marks.a = 2;
    for (const how of ['left', 'not-ready']) {
      commit.mockResolvedValue(how);
      const error = vi.fn();
      const { ask } = asks('Apply and share');
      expect(await applyPendingRedactions('a', ask, error, 'share')).toBe(
        false
      );
      expect(error).toHaveBeenCalledWith(
        "Some marks couldn't be applied, so the file wasn't shared."
      );
    }
  });
});

describe('cleanRedacted', () => {
  const pdf = async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const out = await doc.save();
    return out.buffer.slice(
      out.byteOffset,
      out.byteOffset + out.byteLength
    ) as ArrayBuffer;
  };

  it('cleans the words that were redacted, each line once', async () => {
    clean.mockResolvedValue(new Uint8Array([1, 2, 3]));
    const { ask, said } = asks('Cancel');
    const out = await cleanRedacted(
      await pdf(),
      ['Kestrel', 'kestrel ', 'two\nlines long'],
      ask,
      vi.fn(),
      'share'
    );
    expect([...new Uint8Array(out!)]).toEqual([1, 2, 3]);
    expect(clean.mock.calls[0][1]).toEqual(['lines long', 'Kestrel', 'two']);
    expect(said).toEqual([]);
  });

  it('leaves the bytes alone when nothing was redacted', async () => {
    const bytes = await pdf();
    const { ask } = asks('Cancel');
    expect(await cleanRedacted(bytes, [], ask, vi.fn())).toBe(bytes);
    // (an area mark has no text)
    expect(await cleanRedacted(bytes, [''], ask, vi.fn())).toBe(bytes);
    expect(clean).not.toHaveBeenCalled();
  });

  it("gives nothing, and says so, when it couldn't be cleaned", async () => {
    clean.mockRejectedValue(new Error('no'));
    const error = vi.fn();
    const { ask } = asks('Cancel');
    expect(
      await cleanRedacted(await pdf(), ['Kestrel'], ask, error, 'share')
    ).toBeNull();
    expect(error.mock.calls[0][0]).toMatch(/so the file wasn't shared\.$/);
  });
});
