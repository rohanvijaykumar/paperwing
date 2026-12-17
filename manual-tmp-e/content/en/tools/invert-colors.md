---
title: "Invert colours"
summary: "Make a \"dark mode\" version of a PDF, with light text on a dark background, by swapping every colour for its opposite."
tools: [invert-colors]
keywords: [invert colours, invert colors, dark mode, negative, white on black, night mode, reverse colours]
---

Invert colours swaps every colour on every page for its opposite: white
becomes black, black becomes white, blue becomes orange, and so on. Black text
on white paper turns into white text on black, which some people find easier
to read on screen at night. While the tool is open, the pages show what they'll
look like.

To do this, Paperwing redraws each page as a picture: text can no longer be
selected or searched afterwards.

## When to use it

- You want a dark version of a document to read on screen in the evening.
- You need white-on-black pages for a presentation or a screen reader setup.
- You want the negative of a scanned film, X-ray or drawing.

## How to use it

1. Open the PDF.
2. Choose **Invert colours** in **All tools** ▸ **Edit**. The pages shown
   preview the result.
3. Click **Invert colours**. Every page is redrawn inverted, as one step that
   **Undo** {{key undo}} takes back.
4. Save the document with **Save as…** {{key saveAs}}, so you keep the
   original with its real text.

{{shot tool-invert-colors | Invert colours, with the pages previewed white on black.}}

## Options

This tool has no settings: it inverts every page completely.

{{options}}

## Limits

- Pages become pictures: text can't be selected, searched or copied
  afterwards, and links and form fields stop working. Run [](tool:ocr-pdf)
  afterwards if you need searchable text.
- Photos turn into negatives too.
- The pages are drawn at a modest resolution, so text may look soft when you
  zoom in a long way, and the file may get bigger.
- Every page is inverted. There's no page range.
- Printing an inverted document uses a lot of ink.

## Tips

- Run the tool again on the result to get the normal colours back (as
  pictures).
- Keep the original file: use **Save as…** rather than **Save**.
- For a softer look than pure black, try [](tool:adjust-colors) after
  inverting, lowering the **Contrast** a little.

## Related tools

- [](tool:adjust-colors): brightness, contrast and more.
- [](tool:background-color): a coloured background behind the page.
- [](tool:pdf-to-greyscale): remove colour.
- [](tool:text-color): recolour the text.
