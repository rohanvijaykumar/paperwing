---
title: "Divide pages"
summary: "Cut pages in half, left and right or top and bottom, so each page becomes two, such as a scanned book spread."
tools: [divide-pages]
keywords: [divide, split page in half, cut page, two pages, book spread, scanned book, halves, left and right, top and bottom, separate spread]
options:
  pages: "The pages to cut in two, such as `1-10`. Leave it blank to cut every page. Selecting pages in Page thumbnails fills it."
  split: "**Left and right** cuts each page down the middle into a left and a right page. **Top and bottom** cuts it across the middle into a top and a bottom page."
---

Divide pages cuts each chosen page into two pages, down the middle or across
it. The left (or top) half comes first, then the right (or bottom) half.
Pages you don't choose stay as they are. The open document changes; take it
back with **Undo** {{key undo}}.

## When to use it

- You scanned an open book two pages at a time and want one page per page.
- A landscape page holds two A5 pages side by side.
- A tall page holds two receipts, one above the other.

## How to use it

1. Open the PDF.
2. Choose **Divide pages** in **All tools ▸ Organize & manage**, or search for
   "divide".
3. In **Pages**, type the pages to cut, or leave it blank for every page.
4. Choose **Left and right** or **Top and bottom** in **Split**.
5. Click **Divide pages**. Each chosen page is now two.
6. Save the document with **Save** {{key save}}.

## Options

{{options}}

## Limits

- Pages are always cut exactly in the middle. If a book spread isn't centred,
  trim it first with [Crop PDF](tool:crop-pdf).
- Each half is the whole page with the other half out of view: the hidden half
  is still in the file, and its text can still be found by a search. To get
  rid of it, use [Redact](tool:redact) or [Rasterize PDF](tool:rasterize-pdf).
- The file grows, as each cut page is stored twice.
- This tool builds the document again from its pages. Bookmarks, the
  document's properties (such as its title) and fillable form fields may not
  survive.

## Tips

- For a scanned book, divide the pages first, then run [OCR PDF](tool:ocr-pdf)
  so each page's text is recognized on its own.
- Pages that come out in the wrong order (right before left, for a book read
  right to left) can be fixed in [Organize pages](tool:pdf-multi-tool).

## Related tools

- [](tool:crop-pdf): trim the edges of pages.
- [](tool:posterize-pdf): cut a page into more than two tiles, at a paper size.
- [](tool:n-up-pdf): the opposite, several pages on one sheet.
