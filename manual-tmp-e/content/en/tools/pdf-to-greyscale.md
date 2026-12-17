---
title: "PDF to greyscale"
summary: "Turn every page of a PDF into shades of grey, for black-and-white printing or a plain look."
tools: [pdf-to-greyscale]
keywords: [greyscale, grayscale, black and white, remove colour, monochrome, grey, print black and white]
---

PDF to greyscale removes all colour from the document, turning every page into
shades of grey. While the tool is open, the pages show what they'll look like,
before anything changes.

To do this, Paperwing redraws each page as a picture: text can no longer be
selected or searched afterwards, and the file may get bigger.

## When to use it

- You need to send or print a black-and-white version of a document.
- A form or submission must be in greyscale.
- You want to check how a colourful document reads without colour.

## How to use it

1. Open the PDF.
2. Choose **PDF to greyscale** in **All tools** ▸ **Export a PDF**, or in the
   **Convert** panel tab under **Export PDF to**. The pages shown turn grey to
   preview the result.
3. Click **Convert to greyscale**. Every page is redrawn in grey, as one step
   that **Undo** {{key undo}} takes back.
4. Save the document with **Save as…** {{key saveAs}}, so you keep the colour
   original.

{{shot tool-pdf-to-greyscale | PDF to greyscale, with the pages previewed in grey.}}

## Options

This tool has no settings: it converts every page.

{{options}}

## Limits

- Pages become pictures: text can't be selected, searched or copied
  afterwards, and links and form fields stop working. Run [](tool:ocr-pdf)
  afterwards if you need searchable text.
- The file often gets bigger, especially for documents that were mostly text.
- Every page is converted. There's no page range.
- Colours that look different but are equally bright (such as red and green)
  turn into the same grey.

## Tips

- To print in black and white only, you don't need this tool: set **Colour**
  to **Black and white** when you print instead, and the file keeps its colour and real text.
  See [Printing](page:getting-started/print).
- To make the file smaller as well, [](tool:compress-pdf) has a setting that
  turns pictures grey while keeping text as text.
- Keep the colour original: use **Save as…** rather than **Save**.

## Related tools

- [](tool:compress-pdf): make the file smaller, optionally with grey pictures.
- [](tool:adjust-colors): lower **Saturation** for muted rather than grey colours.
- [](tool:invert-colors): swap light and dark.
- [](tool:scanner-effect): make a PDF look scanned, in grey if you like.
