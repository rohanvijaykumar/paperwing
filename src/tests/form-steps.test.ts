/** Fill mode's form Undo and Redo (form-steps.ts), and which checkbox an
 *  imported value ticks (form-data.ts) */
import { describe, it, expect } from 'vitest';
import { takeFormStep } from '../acro/form-steps';
import { checkedBoxes } from '../acro/form-data';

interface Change {
  name: string;
  before: string;
  after: string;
  group?: number;
}

/** Undoes or redoes as app.ts does: each change's before or after, in
 *  the order given */
function step(
  values: Map<string, string>,
  from: Change[],
  to: Change[],
  action: 'undo' | 'redo'
) {
  const s = takeFormStep(from, action);
  if (!s) return false;
  for (const c of s.apply)
    values.set(c.name, action === 'undo' ? c.before : c.after);
  to.push(...s.keep);
  return true;
}

describe('form undo and redo', () => {
  it('redoes an import that names a field twice to its last value', () => {
    // (an import is one step: a group of changes, in the order made)
    const undo: Change[] = [
      { name: 'a', before: '', after: 'first', group: 1 },
      { name: 'b', before: '', after: 'x', group: 1 },
      { name: 'a', before: 'first', after: 'second', group: 1 },
    ];
    const redo: Change[] = [];
    const values = new Map([
      ['a', 'second'],
      ['b', 'x'],
    ]);
    expect(step(values, undo, redo, 'undo')).toBe(true);
    expect(values.get('a')).toBe('');
    expect(values.get('b')).toBe('');
    expect(undo).toEqual([]);
    expect(step(values, redo, undo, 'redo')).toBe(true);
    expect(values.get('a')).toBe('second');
    expect(values.get('b')).toBe('x');
    // and back again, as many times as asked
    step(values, undo, redo, 'undo');
    step(values, redo, undo, 'redo');
    expect(values.get('a')).toBe('second');
    expect(undo.map((c) => c.after)).toEqual(['first', 'x', 'second']);
  });

  it('takes one change at a time when it has no group', () => {
    const undo: Change[] = [
      { name: 'a', before: '', after: '1', group: 3 },
      { name: 'a', before: '1', after: '2' },
    ];
    const s = takeFormStep(undo, 'undo')!;
    expect(s.apply.map((c) => c.after)).toEqual(['2']);
    expect(undo).toHaveLength(1);
    expect(takeFormStep([], 'redo')).toBeNull();
  });
});

describe('checkbox values', () => {
  it('ticks only the box whose export value it is', () => {
    expect(checkedBoxes('Yes', [undefined])).toEqual([true]);
    expect(checkedBoxes('Yes', ['Yes'])).toEqual([true]);
    for (const off of ['No', '0', 'false', 'Off', ''])
      expect(checkedBoxes(off, ['Yes']), off).toEqual([false]);
    // (boxes of one name: the one with the value)
    expect(checkedBoxes('F', ['M', 'F'])).toEqual([false, true]);
    expect(checkedBoxes('X', ['M', 'F'])).toEqual([false, false]);
  });
});
