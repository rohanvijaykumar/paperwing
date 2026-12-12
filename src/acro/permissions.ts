/**
 * What an encrypted document's owner allows (its /P permissions, as the
 * viewer reads them). /P is a signed 32-bit number: the reserved bits above
 * the twelfth are set, so it's below 0 whenever it's there, and only the
 * bits themselves say what's allowed.
 */

/** The permission bits (PDF 32000-1, table 22) */
export const PERMISSION = {
  modifyContents: 0x8,
  modifyAnnotations: 0x20,
  fillForms: 0x100,
} as const;

export interface Permissions {
  isEncrypted?: boolean | number;
  isOwnerUnlocked?: boolean | number;
  permissions?: number | null;
}

/** True if the document allows any of `bits` (all of them with `all`).
 *  Unencrypted documents, and ones opened with the owner's password,
 *  allow everything; no permissions read means none are restricted. */
export function allows(
  doc: Permissions | null | undefined,
  bits: number,
  all = false
): boolean {
  if (!doc || !doc.isEncrypted || doc.isOwnerUnlocked) return true;
  const p = doc.permissions;
  if (typeof p !== 'number' || !Number.isFinite(p)) return true;
  return all ? (p & bits) === bits : (p & bits) !== 0;
}
