---
title: "Duplex collate"
summary: "Put a two-sided scan back in order when the scanner gave you all the front sides first and then all the back sides."
tools: [duplex-collate]
keywords: [duplex, two-sided, double-sided, scan both sides, fronts and backs, collate, interleave, reorder scan, back sides reversed, single-sided scanner]
options:
  split: "The last page of the front sides: the pages up to here are fronts, the pages after it are backs. It starts at half the pages; the **Use half** button sets it back to half."
  backOrder: "**Reverse** suits the usual way of scanning: you turned the whole stack over to scan the backs, so they came out last page first. **Keep as scanned** is for backs that are already in the same order as the fronts."
  grouped: "Off puts the collated pages back into the open document. On cuts them into separate documents, for a scan of several documents of the same length."
  perDocument: "How many pages each document has, after collating (fronts and backs together: a stack of 2-sided letters is 2). Each document opens in its own new tab. Shown when **Split into documents** is on."
---

Many scanners scan only one side of the paper. To scan both sides, you scan
the stack, turn it over and scan it again, which gives you all the fronts
followed by all the backs, often in reverse order. Duplex collate puts the
pages back in order: front 1, back 1, front 2, back 2, and so on. See
[duplex scan](glossary:duplex-scan).

The collated pages replace the open document's pages; take it back with
**Undo** {{key undo}}.

## When to use it

- You scanned a 10-sheet double-sided contract on a scanner without a duplex
  feeder, so the PDF has 10 fronts and then 10 backs.
- The backs came out last page first because you turned the stack over.
- You scanned a pile of two-page forms in one go and want each form as its
  own file.

## How to use it

1. Open the scanned PDF: all the fronts, then all the backs.
2. Choose **Duplex collate** in **All tools ▸ Organize & manage**, or search
   for "duplex".
3. Check **Fronts end after page**. It starts at half the pages, which is
   right when every sheet has two sides. A line under the options shows how
   many fronts, backs and pages you'll get.
4. Choose **Back pages**: **Reverse** if you turned the stack over to scan the
   backs (the usual way), **Keep as scanned** otherwise.
5. Click **Collate**.
6. The document's pages are now in front, back order. Check a few pages, then
   save with **Save** {{key save}}.

### Split a pile of documents

If the scan holds several documents with the same number of pages (say,
twenty 2-page forms), open **More options**, turn on
**Split into documents** and set **Pages per document**. Each document then
opens in its own new tab instead, and the open document isn't changed.

## Options

{{options}}

## Limits

- If the document has an odd number of pages, a note warns you: a page was
  probably scanned twice or missed. If the fronts and backs don't have the
  same number of pages, Paperwing asks before collating, and puts the extra
  pages at the end.
- It can't tell where the fronts end on its own: if there are blank backs that
  the scanner skipped, the halves won't match. Remove extra pages or add
  missing ones first.
- This tool builds the document again in the new order. Bookmarks, the
  document's properties (such as its title) and fillable form fields may not
  survive (a fresh scan rarely has any).
- With **Split into documents**, up to 12 documents open as tabs; any more are
  saved as files, and Paperwing asks where.

## Tips

- If you scanned the fronts and backs into two separate files, use
  [Alternate & mix pages](tool:alternate-merge) instead (reverse the backs
  file first if needed).
- After collating, [Remove blank pages](tool:remove-blank-pages) clears out
  the empty backs of single-sided sheets.

## Related tools

- [](tool:alternate-merge): mix two files page by page.
- [](tool:remove-blank-pages): remove empty back sides.
- [](tool:reverse-pages): turn a document's page order round.
- [Scanner](tool:scanner): scan straight into Paperwing.
