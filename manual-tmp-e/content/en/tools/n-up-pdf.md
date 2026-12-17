---
title: "N-up"
summary: "Put several pages, made smaller, on each sheet, such as 2 or 4 pages per sheet, to save paper or make handouts."
tools: [n-up-pdf]
keywords: [n-up, 2-up, 4-up, pages per sheet, multiple pages per page, handout, save paper, print several pages, thumbnails sheet, imposition]
options:
  perSheet: "How many pages go on each sheet: **2 (side by side)**, **4 (2 × 2)**, **9 (3 × 3)** or **16 (4 × 4)**. Pages are placed left to right, then top to bottom."
  sheetSize: The paper size of the new sheets.
  orientation: "**Portrait** (tall) or **Landscape** (wide) sheets. **Auto** uses landscape only when the pages are landscape and you put 2 per sheet; otherwise portrait."
  margins: Adds a 0.5 in (about 13 mm) margin round the sheet and a small gap between the pages. Off, the pages fill the sheet.
  border: Draws a thin line round each page on the sheet.
  borderColor: The colour of the border. Shown when **Border** is on.
---

N-up makes a new PDF where each sheet holds several pages of the open
document, scaled down to fit. See [N-up](glossary:n-up). The result opens in a
new, unsaved tab; your document isn't changed.

## When to use it

- You're printing slides as handouts, 4 or 9 to a page.
- You want to print a long document on fewer sheets of paper.
- You want a one-sheet overview of a whole document.

## How to use it

1. Open the PDF.
2. Choose **N-up** in **All tools ▸ Organize & manage**, or search for
   "pages per sheet".
3. Choose **Pages per sheet** and the **Sheet size**.
4. Leave **Orientation** on **Auto**, or choose one.
5. Turn on **Margins** or **Border** if you like.
6. Click **Create N-up PDF**.
7. The new PDF opens in a new tab. Check it, then save it with **Save as…**
   {{key saveAs}} or print it.

## Options

{{options}}

## Limits

- Each page keeps its shape: pages are scaled to fit their space and centred,
  so pages of a different shape from the space leave white gaps.
- Text stays text and can be searched, but links, comments and form fields
  aren't carried over to the sheets.
- The sheet sizes are Letter, A4, Legal and A3 only.

## Tips

- If you only want to print several pages per sheet once, you don't need a new
  file: the print dialog can do that too. See
  [Printing](page:getting-started/print).
- For a booklet you can fold, use [PDF booklet](tool:pdf-booklet), which puts
  the pages in the right order for folding.

## Related tools

- [](tool:pdf-booklet): pages arranged for a folded booklet.
- [](tool:combine-single-page): all pages on one long page.
- [](tool:posterize-pdf): the opposite, one page over several sheets.
