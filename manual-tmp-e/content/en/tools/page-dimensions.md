---
title: "Page dimensions"
summary: "See the size and orientation of every page in a PDF, find pages of different sizes, and save the list as a spreadsheet."
tools: [page-dimensions]
keywords: [page size, dimensions, paper size, measure page, A4, letter, orientation, mixed sizes, page sizes list, CSV]
options:
  units: "The unit the sizes are shown (and saved) in: **Points** (72 to an inch, the unit PDFs use), **Inches**, **Millimetres**, or **Pixels (96 DPI)** (the size at 100% on a usual screen). The list changes as soon as you pick one."
---

Page dimensions lists the size of every page of the open document. It shows
straight away when you open the tool: how many pages there are, how many
different sizes, and, for each page, its size, the standard paper size it
matches (such as A4 or Letter), whether it's portrait or landscape, its
aspect ratio and how far it's turned. Nothing in the document changes.

## When to use it

- A print shop asks what size your PDF is.
- A document prints oddly and you suspect one page is a different size.
- You want to check that every page is A4 before sending a file that must be.

## How to use it

1. Open the PDF.
2. Choose **Page dimensions** in **All tools ▸ Optimize & repair**, or search
   for "page size".
3. Read the summary at the top: the number of pages, the number of different
   sizes, and whether they're **All the same** or **Mixed**. With mixed sizes,
   a list shows each size and how many pages have it.
4. Scroll down for a card per page.
5. Change **Units** to see the sizes in inches, millimetres or pixels.
6. To keep the list, click **Save as CSV…**: Paperwing asks where to save
   page-dimensions.csv, which opens in any spreadsheet app.

## Options

{{options}}

## Limits

- It shows each page's full sheet, before any turn: a landscape page made by
  turning a portrait page 90° is listed as portrait, with 90° as its
  rotation. A cropped page shows its size before cropping.
- Sizes that don't match a standard paper size are listed as Custom.

## Tips

- To make every page the same size, use [Fix page size](tool:fix-page-size),
  or click **Resize** on the note that [Organize pages](tool:pdf-multi-tool)
  shows for mixed sizes.
- **Document properties** {{key properties}} shows the size of the page you're
  on.

## Related tools

- [](tool:fix-page-size): make every page one size.
- [](tool:pdf-multi-tool): resize chosen pages with the **Page size** task.
- [](tool:crop-pdf): trim pages.
