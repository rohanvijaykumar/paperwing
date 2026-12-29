/**
 * Pages cut or copied, for Paste: in Organize pages' grid and in Page
 * thumbnails' right-click menu, in any open document. Paperwing's own, not
 * the system's clipboard.
 */
export interface HeldPages {
  /** A PDF of them */
  bytes: ArrayBuffer;
  count: number;
}

let held: HeldPages | null = null;

export const heldPages = (): HeldPages | null => held;

export function holdPages(bytes: ArrayBuffer, count: number): void {
  held = { bytes, count };
}
