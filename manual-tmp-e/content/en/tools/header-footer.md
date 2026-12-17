---
title: "Header & footer"
summary: "Add a line of text at the top and bottom of your pages, on the left, in the centre or on the right, with page numbers if you like."
tools: [header-footer]
keywords: [header, footer, running head, top of page, bottom of page, page x of y, document title on every page, date on every page]
options:
  pages: Which pages get the header and footer, such as 1-5 or 2, 4, 6. Empty means every page. Pages you select in the page thumbnails fill this in.
  size: How big the text is, from 6 to 24 points. The same size is used for all six places.
  color: The colour of all the text.
  headerLeft: Text at the top left of the page.
  headerCenter: Text at the top centre of the page.
  headerRight: Text at the top right of the page.
  footerLeft: Text at the bottom left of the page.
  footerCenter: Text at the bottom centre of the page.
  footerRight: Text at the bottom right of the page.
---

Header & footer writes text in up to six places on each page: the top left,
centre and right, and the bottom left, centre and right. Type `{page}` for the
page's number and `{total}` for the number of pages, so "Page {page} of
{total}" becomes "Page 3 of 12". You see the text on the pages as you type.

## When to use it

- Put the document's title, your name or "Confidential" at the top of every
  page.
- Add "Page 3 of 12" at the bottom.
- Add a date or version number to a report before sending it.

## How to use it

1. Open the PDF.
2. Choose **Header & footer** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**.
3. Type your text in any of the boxes under **Header** and **Footer**. Leave a
   box empty to put nothing there. The text shows on the pages as you type.
4. Set the **Font size** and **Colour**.
5. To use only some pages, type them in **Pages**, or select them in the page
   thumbnails.
6. Click **Add header & footer**. The text goes into the document as one step
   that **Undo** {{key undo}} takes back.
7. Save the document with **Save** {{key save}}.

{{shot tool-header-footer | Header & footer with a footer previewed on the page.}}

## Options

Use `{page}` and `{total}` in any box: they're replaced by the page's number
and the number of pages.

{{options}}

## Limits

- The text is always in Helvetica, about 1.4 cm (40 points) from the edges of
  the page. You can't choose another font or move it.
- Only letters from Western European languages can be written. Text in other
  scripts (such as Greek, Cyrillic, Arabic or Chinese) makes the tool stop with
  an error.
- `{page}` counts from the first page of the document, even if you only add the
  footer to some pages, and it doesn't follow page labels such as i, ii, iii.
- The text is drawn on top of what's already there. If the page has text near
  its edges, they may overlap.

## Tips

- To number pages without any other text, [](tool:page-numbers) is quicker.
- Combine both: page numbers in the footer centre and the title in the header.
- Check a page with text close to the edges before you add the header.

## Related tools

- [](tool:page-numbers): just the page numbers, in a corner or centre you choose.
- [](tool:bates-numbering): legal numbering across several files.
- [](tool:add-watermark): text or a logo across the page.
- [](tool:add-page-labels): set how page numbers show in Paperwing (i, ii, 1, 2…).
