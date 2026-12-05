import { describe, expect, it } from 'vitest';
import {
  checkRange,
  fileKey,
  fileModeJobs,
  moveItem,
  pageModeJobs,
  runsToJobs,
  syncOrder,
  workerReason,
  type FileRow,
} from '../acro/tools/custom/merge-pdf-jobs';

const rows: FileRow[] = [
  { id: 0, name: 'a.pdf', pages: 3, range: '' },
  { id: 5, name: 'b.pdf', pages: 4, range: '2-3, 1' },
];

describe('Combine files: page ranges', () => {
  it('reads blank as every page', () => {
    expect(checkRange('  ', 5)).toEqual({ ok: true, pages: [], error: null });
  });
  it('reads Paperwing ranges in the order typed', () => {
    expect(checkRange('3-4, 1, 9-', 10).pages).toEqual([2, 3, 0, 8, 9]);
  });
  it('reads the CoherentPDF words odd, even and end', () => {
    expect(checkRange('odd', 5).pages).toEqual([0, 2, 4]);
    expect(checkRange('even', 5).pages).toEqual([1, 3]);
    expect(checkRange('1, end', 5).pages).toEqual([0, 4]);
  });
  it('says what is wrong instead of using every page', () => {
    const r = checkRange('2-9', 4);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/past the end/);
    expect(checkRange('x', 4).ok).toBe(false);
  });
});

describe('Combine files: jobs', () => {
  it('joins runs of pages as BentoPDF does', () => {
    expect(runsToJobs('k', [0, 1, 2, 5, 4])).toEqual([
      { fileName: 'k', rangeType: 'range', startPage: 1, endPage: 3 },
      { fileName: 'k', rangeType: 'single', pageIndex: 5 },
      { fileName: 'k', rangeType: 'single', pageIndex: 4 },
    ]);
  });
  it('File mode: every page, or the range, in list order', () => {
    const { jobs, keys } = fileModeJobs(rows);
    expect(keys.get(0)).toBe(fileKey(0, 'a.pdf'));
    expect(keys.get(5)).toBe('1_b.pdf');
    expect(jobs).toEqual([
      { fileName: '0_a.pdf', rangeType: 'all' },
      { fileName: '1_b.pdf', rangeType: 'range', startPage: 2, endPage: 3 },
      { fileName: '1_b.pdf', rangeType: 'single', pageIndex: 0 },
    ]);
  });
  it('File mode: a wrong range stops it', () => {
    expect(() =>
      fileModeJobs([{ id: 1, name: 'c.pdf', pages: 2, range: '5' }])
    ).toThrow(/c\.pdf/);
  });
  it('Page mode: the grid order, neighbours joined', () => {
    const { jobs, keys } = pageModeJobs(rows, [
      { file: 5, index: 0 },
      { file: 5, index: 1 },
      { file: 0, index: 2 },
      { file: 5, index: 3 },
    ]);
    expect(jobs).toEqual([
      { fileName: '1_b.pdf', rangeType: 'range', startPage: 1, endPage: 2 },
      { fileName: '0_a.pdf', rangeType: 'single', pageIndex: 2 },
      { fileName: '1_b.pdf', rangeType: 'single', pageIndex: 3 },
    ]);
    expect([...keys.values()].sort()).toEqual(['0_a.pdf', '1_b.pdf']);
  });
});

describe('Combine files: the grid follows the files', () => {
  it('starts in list order', () => {
    expect(syncOrder([], rows).map((p) => `${p.file}:${p.index}`)).toEqual([
      '0:0',
      '0:1',
      '0:2',
      '5:0',
      '5:1',
      '5:2',
      '5:3',
    ]);
  });
  it('keeps the order made, drops removed pages, adds new ones at the end', () => {
    const order = [
      { file: 5, index: 3 },
      { file: 0, index: 1 },
      { file: 9, index: 0 },
    ];
    const next = syncOrder(order, [
      { id: 0, name: 'a.pdf', pages: 2, range: '' },
      { id: 5, name: 'b.pdf', pages: 4, range: '' },
    ]);
    expect(next.slice(0, 2)).toEqual([
      { file: 5, index: 3 },
      { file: 0, index: 1 },
    ]);
    expect(next).toHaveLength(6);
    expect(next.some((p) => p.file === 9)).toBe(false);
  });
});

describe('Combine files: helpers', () => {
  it('moves an item', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
  it('reads the CoherentPDF error', () => {
    expect(workerReason('Exception Pdf.PDFError("Bad xref")')).toBe('Bad xref');
    expect(workerReason('')).toBe('unknown error');
  });
});
