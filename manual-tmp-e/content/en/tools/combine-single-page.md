---
title: "Combine to single page"
summary: "Join all the pages of a PDF into one long page, one below the other or side by side, like a single scroll."
tools: [combine-single-page]
keywords: [single page, one page, long page, scroll, stitch pages, join pages, continuous page, infographic, combine pages]
options:
  direction: "**Top to bottom** puts each page below the one before, making one tall page. **Left to right** puts them side by side, making one wide page."
  spacing: The gap between pages, in points (72 points are an inch, about 2.5 cm). 0 puts them edge to edge.
  background: The colour behind the pages, which shows in the gaps and around pages of different widths. White draws no background.
  separator: Draws a line between pages.
  thickness: How thick the separator lines are, in points. Shown when **Separator lines** is on.
  lineColor: The colour of the separator lines. Shown when **Separator lines** is on.
---

Combine to single page makes a new PDF with just one page, holding all the
pages of the open document in a row or a column. The result opens in a new,
unsaved tab; your document isn't changed.

## When to use it

- You want a long receipt or chat export that was split into pages as one
  continuous page.
- You're making one image-like page to post or share, from several pages.
- You want to see a short document all at once, without page breaks.

## How to use it

1. Open the PDF.
2. Choose **Combine to single page** in **All tools ▸ Organize & manage**, or
   search for "single page".
3. Choose the **Direction**, and set **Spacing** and **Background** if you
   want gaps between the pages.
4. Turn on **Separator lines** for a line between pages.
5. Click **Combine pages**.
6. The single page opens in a new tab. Save it with **Save as…**
   {{key saveAs}}.

## Options

{{options}}

## Limits

- The pages become pictures: text can't be selected, searched or copied
  afterwards, and links, comments and form fields are lost. Run
  [OCR PDF](tool:ocr-pdf) on the result if you need searchable text.
- The pictures are made at twice the pages' size on screen (about 144 DPI),
  so small print may look soft when you zoom in a long way.
- A very long document makes a huge page, which some apps and printers can't
  handle. Combine a few pages at a time if that happens.

## Tips

- To print several pages on one sheet of paper, use [N-up](tool:n-up-pdf)
  instead: it keeps text as text.
- To save the long page as a picture, use [PDF to JPG](tool:pdf-to-jpg) on the
  result.

## Related tools

- [](tool:n-up-pdf): several pages per sheet, in a grid.
- [](tool:merge-pdf): join files, page after page.
- [](tool:pdf-to-jpg): turn pages into pictures.
