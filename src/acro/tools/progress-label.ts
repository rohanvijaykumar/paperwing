/**
 * Words for work in progress with its percentage: "Compressing… 40%",
 * and "Processing page 6 of 34 · 15%" where the words end in a number, so
 * the page and the percentage don't run together.
 */
export function withPercent(text: string, percent?: number): string {
  if (percent === undefined || !Number.isFinite(percent)) return text;
  const pct = `${Math.round(percent)}%`;
  return /\d$/.test(text) ? `${text} · ${pct}` : `${text} ${pct}`;
}
