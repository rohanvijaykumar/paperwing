import { describe, expect, it } from 'vitest';
import { allows, PERMISSION } from '../acro/permissions';
import { findShortcut } from '../acro/keymap';

/** /P as a file has it: the reserved high bits set (a negative number) */
const P = (bits: number) => 0xfffff0c0 | bits | 0;

describe('permissions', () => {
  it('reads the bits of a real /P (always below 0)', () => {
    // print only (-1340 style): no forms, no markups, no changes
    const locked = { isEncrypted: true, permissions: P(0x4) };
    expect(locked.permissions).toBeLessThan(0);
    expect(allows(locked, PERMISSION.fillForms)).toBe(false);
    expect(allows(locked, PERMISSION.modifyAnnotations)).toBe(false);
    expect(
      allows(locked, PERMISSION.fillForms | PERMISSION.modifyAnnotations)
    ).toBe(false);
    // fill forms only
    const forms = { isEncrypted: true, permissions: P(0x4 | 0x100) };
    expect(
      allows(forms, PERMISSION.fillForms | PERMISSION.modifyAnnotations)
    ).toBe(true);
    expect(allows(forms, PERMISSION.modifyAnnotations)).toBe(false);
    // changes but no markups: both needed
    const contents = { isEncrypted: true, permissions: P(0x8) };
    expect(
      allows(
        contents,
        PERMISSION.modifyContents | PERMISSION.modifyAnnotations,
        true
      )
    ).toBe(false);
    expect(
      allows(
        { isEncrypted: true, permissions: P(0x8 | 0x20) },
        PERMISSION.modifyContents | PERMISSION.modifyAnnotations,
        true
      )
    ).toBe(true);
  });

  it('allows everything unencrypted, owner-unlocked or unread', () => {
    expect(allows({ isEncrypted: false, permissions: P(0) }, 0x20)).toBe(true);
    expect(
      allows(
        { isEncrypted: true, isOwnerUnlocked: true, permissions: P(0) },
        0x20
      )
    ).toBe(true);
    expect(allows({ isEncrypted: true }, 0x20)).toBe(true);
    expect(allows(null, 0x20)).toBe(true);
    expect(allows({ isEncrypted: true, permissions: -1 }, 0x100)).toBe(true);
  });
});

describe('redo keys', () => {
  const key = (k: string, o: Partial<KeyboardEvent> = {}) =>
    ({
      key: k,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      ...o,
    }) as KeyboardEvent;
  it('takes Ctrl+Y as Redo on Windows and Linux, not on a Mac', () => {
    expect(findShortcut(key('y', { ctrlKey: true }), false, true)?.id).toBe(
      'redo'
    );
    expect(
      findShortcut(key('Z', { ctrlKey: true, shiftKey: true }), false, true)?.id
    ).toBe('redo');
    expect(findShortcut(key('y', { metaKey: true }), true, true)?.id).not.toBe(
      'redo'
    );
    expect(
      findShortcut(key('Z', { metaKey: true, shiftKey: true }), true, true)?.id
    ).toBe('redo');
  });
  it('moves Zoom to off Ctrl+Y on Windows and Linux (⌘Y on a Mac)', () => {
    expect(
      findShortcut(key('Y', { ctrlKey: true, shiftKey: true }), false, true)?.id
    ).toBe('zoomTo');
    expect(findShortcut(key('y', { metaKey: true }), true, true)?.id).toBe(
      'zoomTo'
    );
  });
});
