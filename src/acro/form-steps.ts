/**
 * Ctrl+Z and Ctrl+Shift+Z through a form's changes (app.ts's stepForm):
 * the last change, or all of an import's changes at once, in the order to
 * apply them, and the order to keep them in for the other way.
 */

export interface GroupedChange {
  /** Changes made together (Import data) share a group */
  group?: number;
}

/**
 * Takes the next step off `from` (the undo or the redo list). `apply`:
 * undone last first, redone in the order they were made (so a field set
 * twice ends on its last value either way). `keep`: in the order they
 * were made, for the other list. Null when there's nothing to take.
 */
export function takeFormStep<T extends GroupedChange>(
  from: T[],
  action: 'undo' | 'redo'
): { apply: T[]; keep: T[] } | null {
  const last = from.pop();
  if (!last) return null;
  // (newest first, as they come off the list)
  const taken = [last];
  while (last.group !== undefined && from.at(-1)?.group === last.group)
    taken.push(from.pop()!);
  const made = [...taken].reverse();
  return { apply: action === 'undo' ? taken : made, keep: made };
}
