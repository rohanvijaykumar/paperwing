---
title: Rasterize PDF
summary: Turn every page into a picture inside a new PDF, so its text can't be selected, copied or edited and it looks the same everywhere.
tools: [rasterize-pdf]
keywords: [flatten, image pdf, pages to images, remove text layer, prevent copying, lock content, burn in, printable]
options:
  files: The open document is always rasterized. Add more PDFs to rasterize them in the same run. Each one opens rasterized in its own tab.
  dpi: How sharp the page pictures are. **72 DPI, screen** is small and a little soft. **150 DPI** is fine for reading on screen. **200 DPI, good** and **300 DPI, print** are for printing. **600 DPI, high quality** is very sharp and makes very large files.
  format: "**PNG, lossless** keeps text and lines perfectly crisp. **JPEG, smaller files** makes much smaller files, best for pages that are mostly photos; text edges may look slightly fuzzy up close."
  greyscale: Makes the pages shades of grey, which also makes the file smaller.
---

Rasterize PDF draws each page as a picture and makes a new PDF of those
pictures. Everything on the page (text, drawings, comments, form fields, form
entries) becomes part of the picture. The result looks exactly like the
original, but nothing in it can be selected, copied, searched or changed.

## When to use it

- You want to share a document so its text can't easily be copied or edited.
- A page draws wrongly or differently in other apps or on a printer, and you
  want it to look the same everywhere.
- You want comments, stamps and filled-in forms fixed into the page for good.
- A system you upload to has trouble with complex PDFs.

## How to use it

1. Open the PDF.
2. Choose **Rasterize PDF** in **All tools**, under **Optimize & repair**.
3. Choose a **Resolution**: 150 DPI for the screen, 300 DPI for printing.
4. Choose the **Image format**, and **Greyscale** if you like.
5. Click **Rasterize**.
6. The new PDF opens in a new tab. Check it, then save it with **Save as…**
   {{key saveAs}}. Your original isn't changed.

## Options

{{options}}

## Limits

- The text is gone: you can't search, select or copy it, and screen readers
  can't read it. Links, bookmarks and form fields stop working.
- Rasterizing isn't secure redaction: the words are still visible in the
  picture, and text recognition can read them back. To remove information,
  use [](tool:redact).
- The file is usually much larger than the original, especially at high
  resolutions with PNG.
- Pictures always look a little less crisp than real text when you zoom in
  far.

## Tips

- To get searchable text back later, run [OCR PDF](tool:ocr-pdf) on the
  rasterized copy.
- For smaller files, choose **JPEG, smaller files**, or compress the result
  with [](tool:compress-pdf).
- To fix only comments and form fields into the page, while keeping the text,
  use [](tool:flatten-pdf) instead.

## Related tools

- [](tool:flatten-pdf): fixes comments and forms into the page but keeps the text.
- [](tool:font-to-outline): turns text into shapes, which stay sharp.
- [](tool:redact): removes information for good.
- [](tool:pdf-to-images): see [PDF to images](page:tools/pdf-to-images) to save the pages as separate pictures.
