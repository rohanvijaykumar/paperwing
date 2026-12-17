---
title: "Posterize PDF"
summary: "Cut a large page into tiles on ordinary sheets of paper, to print a poster or plan on a home printer and tape it together."
tools: [posterize-pdf]
keywords: [poster, posterize, tile, tiles, large print, banner, print big, split page into sheets, plan, map, enlarge]
options:
  rows: How many tiles high each page is cut into.
  cols: How many tiles wide each page is cut into. Each page makes rows × columns pages.
  pageSize: The paper size of each tile.
  orientation: "Which way round the tiles are. **Auto, follows each page** makes them landscape for wide pages and portrait for tall ones."
  pages: The pages to make into posters. Leave it blank for every page. Pages outside the range are left out of the result.
  scaling: "How each piece is fitted on its sheet. **Fit** shows all of it, which may leave white margins. **Fill** fills the sheet, which may cut a little off the edges."
  overlap: How much neighbouring tiles share, so you can glue or tape them with an overlap and nothing goes missing at the joins. 0 means no overlap.
  overlapUnits: The unit of **Overlap**, in points (**pt**), inches (**in**) or millimetres (**mm**).
---

Posterize PDF cuts each page into a grid of tiles, and makes each tile a page
of its own at a paper size you choose. Print the tiles and put them together
to get one big poster. While the tool is open, the page you're on shows
where it will be cut. The result opens in a new, unsaved tab; your document
isn't changed.

## When to use it

- You want an A1 poster but only have an A4 printer.
- A floor plan or map needs to be printed large enough to read.
- You're making a banner from several sheets.

## How to use it

1. Open the PDF and go to the page you want as a poster.
2. Choose **Posterize PDF** in **All tools ▸ Organize & manage**, or search
   for "poster".
3. Set **Rows** and **Columns**, such as 2 and 2 for a poster four sheets big.
   Lines on the page show where it will be cut.
4. Choose the **Page size** of your paper.
5. In **Pages**, type the pages to use, or leave it blank for all of them.
6. For taping the sheets together, open **More options** and set an
   **Overlap**, such as 10 mm. Shaded bands on the page show the shared
   parts.
7. Click **Posterize**. A message says how many pages it made, and the tiles
   open in a new tab, left to right, then top to bottom.
8. Print them at 100% (actual size), then trim and tape them together.

## Options

{{options}}

## Limits

- The tiles are pictures of the page, made at twice its size on screen
  (about 144 DPI of the original). Blown up to a big poster, fine detail and
  small text get soft, and text can't be searched or copied.
- Each tile has the same paper size; you can't mix sizes.
- Links, comments and form fields aren't carried over.

## Tips

- Print with scaling off ("actual size" or 100%) so tiles line up.
- A small overlap (5 to 10 mm) makes joining easier and hides gaps if your
  printer can't print to the edge.
- For a sharp poster from a vector drawing, keep the number of tiles small.

## Related tools

- [](tool:divide-pages): cut pages simply in half.
- [](tool:n-up-pdf): the opposite, several pages on one sheet.
- [](tool:fix-page-size): change pages to a paper size without cutting them.
