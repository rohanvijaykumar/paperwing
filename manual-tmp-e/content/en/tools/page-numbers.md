---
title: "Page numbers"
summary: "Number every page of a PDF, in the corner or centre you choose, as 1, 2, 3 or 1 / 5, 2 / 5."
tools: [page-numbers]
keywords: [page numbers, number pages, paginate, pagination, page x of y, footer number, folio]
options:
  position: Where the number goes on each page, at the top or bottom, left, centre or right.
  format: "**1, 2, 3** shows just the number. **1 / 5, 2 / 5** adds the number of pages."
  size: How big the numbers are, from 6 to 72 points.
  color: The colour of the numbers.
---

Page numbers writes a number on every page of the open document, starting at
1 on the first page. You see the numbers on the pages as you change the
options, before anything is added.

## When to use it

- A report, thesis or manual needs numbered pages before you print or share it.
- You've combined several files and want one run of numbers through them all.
- People will refer to pages in a meeting ("see page 12").

## How to use it

1. Open the PDF.
2. Choose **Page numbers** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**.
3. Pick a **Position** and a **Format**. The numbers show on the pages.
4. Set the **Font size** and **Colour** if you like.
5. Click **Add page numbers**. They go into the document as one step that
   **Undo** {{key undo}} takes back.
6. Save the document with **Save** {{key save}}.

{{shot tool-page-numbers | Page numbers, previewed at the bottom centre of each page.}}

## Options

{{options}}

## Limits

- Every page is numbered, and numbering always starts at 1 on the first page.
  To skip a cover page or start at another number, use
  [](tool:header-footer) on the pages you want (its `{page}` still counts from
  the first page), or [](tool:bates-numbering), which can start at any number.
- The numbers are in Helvetica. You can't choose another font.
- The numbers are drawn on top of what's already there. If the page has text in
  that spot, they overlap.
- The numbers don't follow page labels (i, ii, iii…). To change how Paperwing
  shows page numbers without writing them on the pages, use
  [](tool:add-page-labels).

## Tips

- Bottom centre is the usual place for printed documents; bottom right suits
  documents read on screen.
- Add the numbers last, after you've added, deleted or moved pages, so they
  come out in order.
- If the numbers clash with a footer already on the page, try another position
  or a smaller size.

## Related tools

- [](tool:header-footer): text and page numbers at the top and bottom, with "Page 3 of 12".
- [](tool:bates-numbering): numbers for legal documents, across several files.
- [](tool:add-page-labels): page labels such as i, ii, iii for the front matter.
- [](tool:organize-pdf): put the pages in order first.
